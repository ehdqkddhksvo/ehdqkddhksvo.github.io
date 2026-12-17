/* ─────────────────────────────────────────────────────────────
   studio/exporter.js — 브라우저 안에서 완성본(WebM/MP4) · SRT · 표지 PNG · 지침 파일로 내보내기
   정적 사이트(GitHub Pages)에는 FFmpeg·Whisper 서버가 없다. 그래서:
     · 영상: canvas.captureStream + MediaRecorder 로 '실시간' 인코딩한다(캔버스에 그린 그림이 그대로 영상이 된다).
       Chrome 계열은 MP4(H.264)를 MediaRecorder 로 지원하지 않아 WebM 으로 저장된다 — 지원되면 MP4 로 저장한다.
     · 세로 4K(2160×3840)는 기기에 따라 프레임이 떨어질 수 있다 → 지침 JSON/FFmpeg 명령으로 PC·서버에서 정확히 뽑는다.
   v46(Issue #44) 추가: 구간 배속 · PIP/B-roll · 로고 워터마크 · 엔딩 CTA 카드 · 크로마키 · 키워드 색 강조 ·
     내 사운드 보관함(BGM/SFX) + 덕킹·잡음 제거·게이트·-14 LUFS 근사 음량 맞춤 · 표지(커버) PNG 저장.
     세이프존 가이드는 **여기서 그리지 않는다**(미리보기 전용 — 내보내기에 절대 넣지 않는다).
   ───────────────────────────────────────────────────────────── */
import {
  drawBackdrop, drawTextBlock, drawRichTextLine, drawRichCaption, layoutFor, layoutForCaption,
  layoutSubCaption, drawSubCaption, subReservePx,
  drawWatermark, drawOverlayMedia, drawCtaCard, drawChromaVideo
} from './render.js';
import { chainFor, recordDest, resume, audioCtx } from './audiobus.js';
import { buildVoiceChain, scheduleDucking, scheduleCutGains, gatePoints, dbToGain } from './audiomix.js';
import { captionRuns, captionLines } from './captions.js';
import { TEXT_REF } from './title-layout.js';

const MIME_CANDIDATES = [
  { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
  { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9)' },
  { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
  { mime: 'video/webm', ext: 'webm', label: 'WebM' }
];

export function recorderSupport(){
  const has = typeof MediaRecorder !== 'undefined';
  return MIME_CANDIDATES.map(c => ({ ...c, ok: has && MediaRecorder.isTypeSupported(c.mime) }));
}

/* 요청 형식(자동/MP4/WebM)에 맞는 실제 인코더를 고른다 */
export function pickRecorder(format = 'auto'){
  const list = recorderSupport();
  if (format === 'mp4'){
    const mp4 = list.find(c => c.ext === 'mp4' && c.ok);
    if (mp4) return { ...mp4, requested: 'mp4', fallback: false };
  }
  const webm = list.find(c => c.ext === 'webm' && c.ok) || list.find(c => c.ok);
  if (!webm) return { mime: '', ext: 'webm', label: '지원 없음', ok: false, requested: format, fallback: true };
  return { ...webm, requested: format, fallback: format === 'mp4' };
}

export function saveBlob(blob, name){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

export function downloadText(text, name, mime = 'text/plain;charset=utf-8'){
  saveBlob(new Blob([text], { type: mime }), name);
}

const wait = (ms) => new Promise(res => setTimeout(res, ms));

/**
 * 영상의 '다음 프레임이 그려질 때까지' 기다린다 — 반드시 끝난다(교차검수 P2).
 * `requestVideoFrameCallback` 은 새 프레임이 제출될 때만 부르므로, 같은 위치에서 표지를 두 번째로
 * 저장하면(currentTime 이 이미 그 자리라 seek 도 일어나지 않는다) 영영 오지 않아 표지 저장이 멈췄다.
 *  · rVFC 가 오면 그 뒤 두 프레임(requestAnimationFrame 2회)만 기다린다.
 *  · rVFC 가 없거나 `timeoutMs` 안에 오지 않으면 그대로 끝내고 **지금 프레임**을 그린다.
 * @returns {Promise<'frame'|'raf'|'timeout'|'none'>} 어떻게 끝났는지(검증·로그용)
 */
export function nextVideoFrame(video, { timeoutMs = 700, rafMs = 160, raf = null } = {}){
  const after = raf || (typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (cb) => setTimeout(cb, 16));
  if (!video) return Promise.resolve('none');
  return new Promise(resolve => {
    let done = false;
    let timer = 0;
    const finish = (how) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(how);
    };
    timer = setTimeout(() => finish('timeout'), Math.max(30, Number(timeoutMs) || 700));
    const drawNow = (how) => after(() => after(() => finish(how)));
    if (typeof video.requestVideoFrameCallback === 'function'){
      try { video.requestVideoFrameCallback(() => drawNow('frame')); }
      catch (e){ setTimeout(() => drawNow('raf'), 0); }
    } else {
      setTimeout(() => drawNow('raf'), Math.max(0, Number(rafMs) || 160));
    }
  });
}

function seek(video, t){
  return new Promise(resolve => {
    if (!video) return resolve();
    const target = Math.max(0, Math.min(t, (video.duration || t) - 0.02));
    if (Math.abs(video.currentTime - target) < 0.015) return resolve();
    const done = () => { video.removeEventListener('seeked', done); resolve(); };
    video.addEventListener('seeked', done);
    try { video.currentTime = target; } catch (e){ video.removeEventListener('seeked', done); resolve(); }
    setTimeout(done, 1500);
  });
}

/* 컷 전환 미세 줌 — 컷(구간) 시작 0.35초 동안 1+z 에서 1 로 돌아온다 */
export function zoomAt(localSec, { enabled = false, zoomPct = 4, window = 0.35 } = {}){
  if (!enabled) return 1;
  const z = Math.max(0, Number(zoomPct) || 0) / 100;
  if (!z) return 1;
  const x = Math.max(0, Number(localSec) || 0);
  if (x >= window) return 1;
  return 1 + z * (1 - x / window);
}

/* 한 프레임을 그리는 함수 — 미리보기와 내보내기가 같은 render.js 계산을 쓴다 */
export function createFrameRenderer(o = {}){
  const { width = 2160, height = 3840, mode = 'talk' } = o;
  const canvas = o.canvas || (() => {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    return c;
  })();
  const ctx = canvas.getContext('2d', { alpha: false });
  const scale = width / TEXT_REF.w;
  const titleLayout = o.title && o.title.text
    ? layoutFor(ctx, o.title.style, o.title.text, { width, height, maxLines: 2 })
    : null;
  const capCache = new Map();
  const captionMaxLines = Math.max(1, Number(o.captionMaxLines) || 2);
  /* v48 — 소자막(큰 자막 바로 위) — 같은 계산으로 미리보기·내보내기·표지가 1:1 */
  const subStyle = o.subCaption && o.subCaption.style ? o.subCaption.style : null;
  const subText = o.subCaption ? String(o.subCaption.text || '') : '';
  const subWhen = (o.subCaption && o.subCaption.when) || 'caption';
  /* 교차검수 P2 — 위 위치에서는 소자막이 앉을 자리를 비워 두고 큰 자막을 내린다 */
  const subReserve = subReservePx(ctx, subStyle, subText, { width, height });
  const captionLayout = (text) => {
    const lines = Array.isArray(text) ? text : String(text || '').split('\n');
    if (!lines.filter(Boolean).length) return null;
    const key = lines.join('\n');
    if (!capCache.has(key)) capCache.set(key, layoutForCaption(ctx, o.captionStyle, lines, { width, height, maxLines: captionMaxLines, titleLayout, reserveTopPx: subReserve }));
    return capCache.get(key);
  };
  const subCache = new Map();
  const subLayout = (mainLayout) => {
    if (!subStyle || !String(subText).trim()) return null;
    const key = `${mainLayout ? Math.round(mainLayout.box.y) : 'none'}`;
    if (!subCache.has(key)) subCache.set(key, layoutSubCaption(ctx, subStyle, subText, { width, height, mainLayout, gapPct: subStyle.gapPct, titleLayout }));
    return subCache.get(key);
  };
  const keywords = (o.keywords || []).slice();
  const emphasisColor = o.emphasisColor;

  const drawFrame = (video, outT, extra = {}) => {
    const zoom = extra.zoom || 1;
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    if (zoom !== 1){
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-width / 2, -height / 2);
    }
    let drew = false;
    if (video && o.chroma && o.chroma.on){
      try { drew = drawChromaVideo(ctx, video, { width, height, key: o.chroma.color, tolerance: o.chroma.tolerance, mode }); }
      catch (e){ drew = false; }
      if (!drew) drawBackdrop(ctx, { width, height, video: null, mode, t: outT, label: false });
    } else {
      /* 내보내기에는 '샘플 배경' 안내 글자를 넣지 않는다 */
      drew = drawBackdrop(ctx, { width, height, video, mode, t: outT, label: false });
    }
    ctx.restore();

    /* PIP/B-roll — 구간에 맞는 사진·영상만 얹는다 */
    for (const ov of o.overlays || []){
      if (outT < (ov.start || 0) - 0.001 || outT >= (ov.end || 0) + 0.001) continue;
      if (ov.media) drawOverlayMedia(ctx, ov.media, { width, height, rect: ov.rect || {}, opacity: ov.opacity == null ? 1 : ov.opacity, border: ov.border !== false });
    }

    if (titleLayout) drawTextBlock(ctx, titleLayout, o.title.style, 1);

    const cap = o.captionAt ? o.captionAt(outT) : null;
    const capLines = cap ? captionLines(cap) : [];
    const cl = capLines.length ? captionLayout(capLines) : null;
    if (cl){
      const runsPerLine = capLines.map(line => captionRuns(line, { keywords, emphasizeNumbers: o.emphasizeNumbers !== false, emphasizeEnglish: o.emphasizeEnglish !== false }));
      if (runsPerLine.some(runs => runs.some(r => r.emphasis))) drawRichCaption(ctx, cl, o.captionStyle, runsPerLine, { scale: 1, emphasisColor });
      else drawTextBlock(ctx, cl, o.captionStyle, 1);
    }
    /* 소자막 — 큰 자막 바로 위(자막이 없을 땐 제목·얼굴 자리를 피해 화면 가운데 위) */
    if (subStyle && (subWhen === 'always' || cl)){
      const sl = subLayout(cl);
      if (sl) drawSubCaption(ctx, sl, subStyle, 1);
    }
    if (o.watermarkImage && o.watermark && o.watermark.on !== false){
      drawWatermark(ctx, o.watermarkImage, { width, height, ...o.watermark });
    }
    return drew;
  };

  const drawCta = (cta) => {
    drawCtaCard(ctx, { width, height, text: cta && cta.text, sub: cta && cta.sub, style: { ...(o.title && o.title.style), ...(cta && cta.style) } });
    if (o.watermarkImage && o.watermark && o.watermark.on !== false){
      drawWatermark(ctx, o.watermarkImage, { width, height, ...o.watermark });
    }
  };

  return { canvas, ctx, width, height, scale, titleLayout, drawFrame, drawCta, captionLayout, subLayout };
}

/**
 * 편집한 타임라인을 실제 영상으로 만든다.
 * @param {object} o
 * @param {{clipIndex:number,srcStart:number,srcEnd:number,outStart:number,duration:number,rate?:number}[]} o.program
 * @param {(i:number)=>HTMLVideoElement|null} o.getVideo
 * @param {number} o.width @param {number} o.height @param {number} o.fps
 * @param {{text:string, style:object}} o.title
 * @param {(t:number)=>object|null} o.captionAt
 * @param {object} o.captionStyle
 * @param {'auto'|'mp4'|'webm'} o.format
 * @param {{mode:'mix'|'replace'|'original'|'mute', originalGain:number, voiceGain:number, voiceEl:HTMLAudioElement|null,
 *          clipGains?:object, denoise?:string, gate?:object, sounds?:object[]}} o.audio
 * @param {{enabled:boolean, zoomPct:number}} [o.zoom]
 * @param {{on:boolean,text:string,sub:string,sec:number}} [o.cta]
 * @param {{on:boolean,color:string,tolerance:number}} [o.chroma]
 * @param {object[]} [o.overlays]
 * @param {HTMLImageElement|null} [o.watermarkImage] @param {object} [o.watermark]
 * @param {(p:number, label:string)=>void} o.onProgress
 */
export async function exportProgram(o = {}){
  const { width = 2160, height = 3840, fps = 30 } = o;
  const program = (o.program || []).filter(p => p.duration > 0.02);
  const intoCta = o.cta && o.cta.on && Number(o.cta.sec) > 0.2;
  const ctaSec = intoCta ? Math.min(8, Math.max(0.5, Number(o.cta.sec))) : 0;
  const total = program.reduce((n, p) => n + p.duration, 0) + ctaSec;
  if (!total) throw new Error('내보낼 구간이 없습니다');
  const rec = pickRecorder(o.format || 'auto');
  if (!rec.ok) throw new Error('이 브라우저는 영상 녹화(MediaRecorder)를 지원하지 않습니다');

  const renderer = createFrameRenderer({ ...o, width, height });
  const canvas = renderer.canvas;
  const ctx = renderer.ctx;

  /* 첫 프레임 — 녹화 전에 한 장 그려 둔다 */
  renderer.drawFrame(null, 0);
  const posterCanvas = document.createElement('canvas');
  posterCanvas.width = 540; posterCanvas.height = 960;
  posterCanvas.getContext('2d').drawImage(canvas, 0, 0, 540, 960);
  const posterFirst = posterCanvas.toDataURL('image/jpeg', 0.72);

  const vStream = canvas.captureStream(fps);
  const audio = o.audio || {};
  const aDest = audio.mode === 'mute' ? null : recordDest();
  const hooked = [];
  const cutNodes = [];
  const playing = [];
  const voiceChains = [];
  /* v48 교차검수 P1 — GainNode 자동화(컷별 게인·게이트·덕킹)는 '내보내기 시작 시각'을 기준으로 걸어야 한다.
     AudioContext 는 페이지에 하나(공유)라 분석·미리보기로 currentTime 이 이미 흘러 있고, 0초 기준으로 걸면
     모든 예약이 과거 시각이 되어 마지막 값 하나로 붕괴한다(= 내보낸 파일에 컷별 게인이 반영되지 않던 원인).
     그래서 노드를 만들 때는 '무엇을 걸지'만 모아 두고, 녹음이 시작된 뒤 실제 시각을 붙여 한꺼번에 건다. */
  const automation = [];
  let audioUsed = false;          /* 소리가 하나도 안 붙으면 오디오 트랙을 빼고 녹화한다(빈 오디오로 인코더가 멈추는 것 방지) */

  /* 원본 소리 — 클립마다 음량 자동 맞춤(-14 LUFS 근사)과 잡음 제거·게이트를 건다.
     v48 — 컷(구간)별 음량 균일화: 클립마다 GainNode 하나를 더 두고 컷 경계에서 게인을 바꾼다. */
  const cutGains = audio.cutGains && audio.cutGains.length ? audio.cutGains : [];
  if (aDest && audio.mode !== 'replace' && audio.mode !== 'mute'){
    const seen = new Set();
    for (const p of program){
      const v = o.getVideo ? o.getVideo(p.clipIndex) : null;
      if (!v || seen.has(v)) continue;
      seen.add(v);
      const ch = chainFor(v);
      if (!ch) continue;
      const gainDbValue = Number((audio.clipGains || {})[p.clipIndex] || 0);
      let out = ch.gain;
      let denoiseNode = null;
      if (audio.denoise && audio.denoise !== 'off'){
        const ac = audioCtx();
        const limit = ac ? buildVoiceChain(ac, { denoise: audio.denoise, gainDb: gainDbValue }) : null;
        if (limit){
          try { ch.source.disconnect(); } catch (e){ /* */ }
          ch.source.connect(limit.input);
          limit.output.connect(ch.gain);
          out = limit.gain;
          denoiseNode = limit;
          voiceChains.push(limit);
        }
      }
      ch.gain.gain.value = Math.max(0, Math.min(1, (audio.originalGain == null ? 1 : audio.originalGain) * dbToGain(gainDbValue)));
      /* 게이트 — 분석한 20ms 세기로 임계값 아래를 줄인다(내보내기에서만) */
      const gate = audio.gate && audio.gate[p.clipIndex];
      if (gate && gate.length && out){
        automation.push({ kind: 'gate', param: out.gain, points: gate, duration: Math.max(0.001, Number(audio.duration) || 0) });
      }
      /* v48 — 컷별 게인(게이트·잡음 제거와 부딪히지 않게 별도 GainNode) */
      if (cutGains.length){
        const ac = audioCtx();
        const cutNode = ac ? ac.createGain() : null;
        if (cutNode){
          const upstream = denoiseNode ? denoiseNode.output : ch.source;
          try { upstream.disconnect(); } catch (e){ /* */ }
          upstream.connect(cutNode);
          cutNode.connect(ch.gain);
          automation.push({ kind: 'cut', param: cutNode.gain, gains: cutGains, attack: 0.03 });
          cutNodes.push(cutNode);
        }
      }
      ch.gain.connect(aDest);
      hooked.push(ch.gain);
      audioUsed = true;
    }
  }

  /* 보이스오버 */
  if (aDest && audio.voiceEl && (audio.mode === 'replace' || audio.mode === 'mix')){
    const ch = chainFor(audio.voiceEl);
    if (ch){
      ch.gain.gain.value = Math.max(0, Math.min(1, audio.voiceGain == null ? 1 : audio.voiceGain));
      ch.gain.connect(aDest);
      hooked.push(ch.gain);
      audioUsed = true;
    }
  }

  /* 내 사운드 보관함 — BGM·효과음(말한 구간 덕킹 포함) */
  if (aDest){
    for (const s of audio.sounds || []){
      if (!s || !s.el) continue;
      const ch = chainFor(s.el);
      if (!ch) continue;
      ch.gain.gain.value = Math.max(0, Math.min(1, dbToGain(s.gainDb == null ? -6 : s.gainDb)));
      if (s.duck) automation.push({
        kind: 'duck', param: ch.gain.gain, spans: s.spans || [],
        depthDb: s.duckDb == null ? 9 : s.duckDb, duration: s.duration || 0, baseMs: s.baseMs || 0
      });
      ch.gain.connect(aDest);
      hooked.push(ch.gain);
      audioUsed = true;
    }
  }

  const tracks = [...vStream.getVideoTracks(), ...(aDest && audioUsed ? aDest.stream.getAudioTracks() : [])];
  const stream = new MediaStream(tracks);
  const bitrate = Math.max(2_000_000, Math.min(24_000_000, Math.round(width * height * fps * 0.12)));
  const recorder = new MediaRecorder(stream, { mimeType: rec.mime, videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  const started = performance.now();
  recorder.start(400);

  await resume();
  /* v48 교차검수 P1 — 녹음이 시작된 지금의 AudioContext 시각을 기준점으로 자동화를 건다.
     (녹화 시작과 첫 재생 사이의 짧은 틈은 앞당김 50ms 로 흡수한다 — 컷 경계 오차 0.2초 이내) */
  const clock = audioCtx();
  const startAt = clock ? clock.currentTime + 0.05 : 0;
  for (const job of automation){
    try {
      if (job.kind === 'cut'){
        scheduleCutGains(job.param, job.gains, { attack: job.attack, offset: startAt });
      } else if (job.kind === 'duck'){
        scheduleDucking(job.param, job.spans, {
          depthDb: job.depthDb, duration: job.duration, baseMs: job.baseMs, offset: startAt
        });
      } else if (job.kind === 'gate' && job.points.length){
        const pts = job.points;
        job.param.cancelScheduledValues(0);
        job.param.setValueAtTime(pts[0].gain, startAt);
        for (const pt of pts) job.param.linearRampToValueAtTime(Math.max(0.001, pt.gain), startAt + Math.max(0, pt.t));
        job.param.setValueAtTime(pts[pts.length - 1].gain, startAt + job.duration);
      }
    } catch (e){ /* 자동화 미지원 브라우저 — 소리 크기는 그대로 */ }
  }
  if (audio.voiceEl && (audio.mode === 'replace' || audio.mode === 'mix')){
    try { audio.voiceEl.currentTime = 0; await audio.voiceEl.play(); playing.push(audio.voiceEl); } catch (e){ /* */ }
  }

  let outBase = 0;
  let outT = 0;
  const report = (label) => { if (o.onProgress) o.onProgress(Math.min(0.995, total ? outT / total : 0), label); };
  const startSoundsAt = (t) => {
    for (const s of audio.sounds || []){
      if (!s || !s.el || s._started) continue;
      const at = Number(s.playAt == null ? 0 : s.playAt);
      if (t + 1e-3 >= at){
        s._started = true;
        try {
          s.el.currentTime = Math.max(0, Number(s.offset || 0) + (t - at));
          s.el.play().then(() => {}).catch(() => {});
          playing.push(s.el);
        } catch (e){ /* */ }
      }
    }
  };
  const stopSounds = () => { for (const el of playing){ try { el.pause(); } catch (e){ /* */ } } };

  try {
    for (let i = 0; i < program.length; i++){
      const p = program[i];
      const rate = Math.max(0.5, Math.min(2, Number(p.rate) || 1));
      const v = o.getVideo ? o.getVideo(p.clipIndex) : null;
      const zoom = o.zoom && o.zoom.enabled && i > 0 ? { enabled: true, zoomPct: o.zoom.zoomPct } : { enabled: false };
      if (v){
        await seek(v, p.srcStart);
        try { v.preservesPitch = true; v.webkitPreservesPitch = true; v.playbackRate = rate; } catch (e){ /* */ }
        startSoundsAt(outBase);
        try { await v.play(); } catch (e){ /* 자동재생 차단 — 그려진 프레임으로 계속 */ }
        playing.push(v);
        await new Promise(resolve => {
          let raf = 0;
          const step = () => {
            const local = Math.min(p.duration, Math.max(0, (v.currentTime - p.srcStart) / rate));
            outT = outBase + local;
            startSoundsAt(outT);
            renderer.drawFrame(v, outT, { zoom: zoomAt(local, zoom) });
            report(`${i + 1}/${program.length} 구간`);
            if (local >= p.duration - 0.02 || v.ended){ cancelAnimationFrame(raf); resolve(); return; }
            raf = requestAnimationFrame(step);
          };
          step();
        });
        try { v.pause(); } catch (e){ /* */ }
      } else {
        /* 영상 없이(샘플 배경) — 시간만 흘려 그린다 */
        const t0 = performance.now();
        await new Promise(resolve => {
          const step = () => {
            const local = Math.min(p.duration, (performance.now() - t0) / 1000);
            outT = outBase + local;
            startSoundsAt(outT);
            renderer.drawFrame(null, outT, { zoom: zoomAt(local, zoom) });
            report(`${i + 1}/${program.length} 구간`);
            if (local >= p.duration - 0.02) resolve();
            else requestAnimationFrame(step);
          };
          step();
        });
      }
      outBase += p.duration;
      outT = outBase;
    }
    /* 엔딩 CTA 카드(선택) — 정지 화면으로 ctaSec 만큼 */
    if (intoCta){
      const t0 = performance.now();
      await new Promise(resolve => {
        const step = () => {
          const local = Math.min(ctaSec, (performance.now() - t0) / 1000);
          outT = outBase + local;
          renderer.drawCta(o.cta);
          report('엔딩 카드');
          if (local >= ctaSec - 0.02) resolve();
          else requestAnimationFrame(step);
        };
        step();
      });
    }
  } finally {
    stopSounds();
    for (const g of hooked){ try { g.disconnect(aDest); } catch (e){ /* */ } }
    for (const ch of voiceChains){ try { ch.output.disconnect(); } catch (e){ /* */ } }
    for (const v of program.map(p => o.getVideo ? o.getVideo(p.clipIndex) : null).filter(Boolean)){
      try { v.playbackRate = 1; } catch (e){ /* */ }
    }
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    for (const t of tracks){ try { t.stop(); } catch (e){ /* */ } }
    for (const n of cutNodes){ try { n.disconnect(); } catch (e){ /* */ } }
  }

  const blob = new Blob(chunks, { type: rec.mime.split(';')[0] });
  const elapsed = (performance.now() - started) / 1000;
  return {
    blob,
    mime: rec.mime,
    ext: rec.ext,
    label: rec.label,
    requested: rec.requested,
    fallback: rec.fallback,
    duration: Math.round(total * 10) / 10,
    elapsed: Math.round(elapsed * 10) / 10,
    poster: posterFirst,
    width, height, fps,
    ctaSec,
    size: blob.size
  };
}

/**
 * 표지(커버) 프레임 + 제목 → PNG — 세이프존은 넣지 않는다.
 * @param {object} o createFrameRenderer 와 같은 옵션 + {video, time}
 */
export async function exportCover(o = {}){
  const width = o.width || 1080;
  const height = o.height || 1920;
  const renderer = createFrameRenderer({ ...o, width, height });
  const video = o.video || null;
  let frameHow = 'none';
  if (video){
    await seek(video, Math.max(0, Number(o.time) || 0));
    try { video.pause(); } catch (e){ /* */ }
    /* seek 뒤 첫 프레임이 그려질 때까지 한두 프레임 기다린다(표지가 샘플 배경으로 나가지 않게)
       — rVFC 가 오지 않아도(nextVideoFrame 타임아웃) 지금 프레임을 그려 저장이 멈추지 않는다 */
    frameHow = await nextVideoFrame(video, { timeoutMs: 700 });
  }
  renderer.drawFrame(video, Math.max(0, Number(o.time) || 0), { zoom: 1 });
  const blob = await new Promise((resolve, reject) => {
    try { renderer.canvas.toBlob(b => (b ? resolve(b) : reject(new Error('PNG 를 만들지 못했습니다'))), 'image/png'); }
    catch (e){ reject(e); }
  });
  return { blob, width, height, time: Math.round((Number(o.time) || 0) * 10) / 10, size: blob.size, frame: frameHow };
}

/* 내보내기 한계 안내 — 화면과 보고서에 같은 문장 */
export function exportLimitLines(){
  const sup = recorderSupport();
  const mp4 = sup.find(c => c.ext === 'mp4');
  return [
    mp4 && mp4.ok
      ? 'MP4(H.264) 저장이 가능한 브라우저입니다.'
      : '이 브라우저의 MediaRecorder 는 MP4(H.264)를 지원하지 않아 WebM 으로 저장됩니다. MP4 가 필요하면 아래 지침 JSON + FFmpeg 명령을 PC·서버에서 실행하세요.',
    '내보내기는 실시간 녹화입니다 — 결과 길이만큼 시간이 걸리고, 세로 4K는 기기에 따라 프레임이 떨어질 수 있습니다(1080 권장).',
    '잡음 제거는 Web Audio 필터(하이패스·노치·컴프레서)와 세기 기반 게이트입니다 — AI/ML 잡음 분리보다 약합니다(말소리가 먹먹해질 수 있음).',
    '음량 자동 맞춤은 ITU-R BS.1770 의 K-weighting·게이팅을 옮긴 근사 LUFS 입니다 — 정밀 측정기(±0.1 LU)가 아닙니다.',
    '컷별 음량 균일화는 컷마다 잰 근사 LUFS 의 중간값에 맞춰 ±6dB 안에서 고릅니다 — 현장 소리를 없애지 않고 그대로 살립니다.',
    '소자막은 앱 내보내기(캔버스)에 1:1로 그려집니다. FFmpeg 지침의 자막 굽기는 큰 자막만 굽습니다.',
    '표지 PNG 에는 세이프존 가이드가 들어가지 않습니다. 세이프존은 미리보기 전용입니다.'
  ];
}

export { wait };
