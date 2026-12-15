/* ─────────────────────────────────────────────────────────────
   studio/exporter.js — 브라우저 안에서 완성본(WebM/MP4) · SRT · 지침 파일로 내보내기
   정적 사이트(GitHub Pages)에는 FFmpeg·Whisper 서버가 없다. 그래서:
     · 영상: canvas.captureStream + MediaRecorder 로 '실시간' 인코딩한다(캔버스에 그린 그림이 그대로 영상이 된다).
       Chrome 계열은 MP4(H.264)를 MediaRecorder 로 지원하지 않아 WebM 으로 저장된다 — 지원되면 MP4 로 저장한다.
     · 세로 4K(2160×3840)는 기기에 따라 프레임이 떨어질 수 있다 → 지침 JSON/FFmpeg 명령으로 PC·서버에서 정확히 뽑는다.
   ───────────────────────────────────────────────────────────── */
import { drawBackdrop, drawTextBlock, layoutFor } from './render.js';
import { chainFor, recordDest, audioCtx, resume } from './audiobus.js';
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

/**
 * 편집한 타임라인을 실제 영상으로 만든다.
 * @param {object} o
 * @param {{clipIndex:number,srcStart:number,srcEnd:number,outStart:number,duration:number}[]} o.program
 * @param {(i:number)=>HTMLVideoElement|null} o.getVideo
 * @param {number} o.width @param {number} o.height @param {number} o.fps
 * @param {{text:string, style:object}} o.title
 * @param {(t:number)=>object|null} o.captionAt
 * @param {object} o.captionStyle
 * @param {'auto'|'mp4'|'webm'} o.format
 * @param {{mode:'mix'|'replace'|'original', originalGain:number, voiceGain:number, voiceEl:HTMLAudioElement|null}} o.audio
 * @param {(p:number, label:string)=>void} o.onProgress
 */
export async function exportProgram(o = {}){
  const { width = 2160, height = 3840, fps = 30 } = o;
  const program = (o.program || []).filter(p => p.duration > 0.02);
  const total = program.reduce((n, p) => n + p.duration, 0);
  if (!total) throw new Error('내보낼 구간이 없습니다');
  const rec = pickRecorder(o.format || 'auto');
  if (!rec.ok) throw new Error('이 브라우저는 영상 녹화(MediaRecorder)를 지원하지 않습니다');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  const scale = width / TEXT_REF.w;

  /* 제목·자막 배치 — 미리보기와 같은 계산(좌표만 ×2) */
  const titleLayout = o.title && o.title.text
    ? layoutFor(ctx, o.title.style, o.title.text, { width, height, maxLines: 2 })
    : null;
  const capCache = new Map();
  const captionLayout = (text) => {
    if (!text) return null;
    if (!capCache.has(text)) capCache.set(text, layoutFor(ctx, o.captionStyle, text, { width, height, maxLines: 1 }));
    return capCache.get(text);
  };

  const motion = { t: 0 };
  const drawFrame = (video, outT) => {
    drawBackdrop(ctx, { width, height, video, mode: o.mode || 'talk', t: outT, label: false });
    if (titleLayout) drawTextBlock(ctx, titleLayout, o.title.style, 1);
    const cap = o.captionAt ? o.captionAt(outT) : null;
    const cl = cap ? captionLayout(cap.text) : null;
    if (cl) drawTextBlock(ctx, cl, o.captionStyle, 1);
    motion.t = outT;
  };

  /* 첫 프레임 — 녹화 전에 한 장 그려 둔다 */
  drawFrame(null, 0);
  const posterCanvas = document.createElement('canvas');
  posterCanvas.width = 540; posterCanvas.height = 960;
  posterCanvas.getContext('2d').drawImage(canvas, 0, 0, 540, 960);
  const posterFirst = posterCanvas.toDataURL('image/jpeg', 0.72);

  const vStream = canvas.captureStream(fps);
  const audio = o.audio || {};
  let aDest = null;
  const hooked = [];
  if (audio.mode !== 'mute'){
    aDest = recordDest();
    /* 원본 소리 */
    if (audio.mode !== 'replace'){
      for (const p of program){
        const v = o.getVideo ? o.getVideo(p.clipIndex) : null;
        if (!v) continue;
        const ch = chainFor(v);
        if (!ch) continue;
        ch.gain.gain.value = Math.max(0, Math.min(1, audio.originalGain == null ? 1 : audio.originalGain));
        ch.gain.connect(aDest);
        hooked.push(ch.gain);
      }
    }
    /* 보이스오버 */
    if (audio.voiceEl && (audio.mode === 'replace' || audio.mode === 'mix')){
      const ch = chainFor(audio.voiceEl);
      if (ch){
        ch.gain.gain.value = Math.max(0, Math.min(1, audio.voiceGain == null ? 1 : audio.voiceGain));
        ch.gain.connect(aDest);
        hooked.push(ch.gain);
      }
    }
  }

  const tracks = [...vStream.getVideoTracks(), ...(aDest ? aDest.stream.getAudioTracks() : [])];
  const stream = new MediaStream(tracks);
  const bitrate = Math.max(2_000_000, Math.min(24_000_000, Math.round(width * height * fps * 0.12)));
  const recorder = new MediaRecorder(stream, { mimeType: rec.mime, videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  const started = performance.now();
  recorder.start(400);

  await resume();
  if (audio.voiceEl && (audio.mode === 'replace' || audio.mode === 'mix')){
    try { audio.voiceEl.currentTime = 0; await audio.voiceEl.play(); } catch (e){ /* */ }
  }

  let outBase = 0;
  let outT = 0;
  const report = (label) => { if (o.onProgress) o.onProgress(Math.min(0.995, total ? outT / total : 0), label); };
  try {
    for (let i = 0; i < program.length; i++){
      const p = program[i];
      const v = o.getVideo ? o.getVideo(p.clipIndex) : null;
      if (v){
        await seek(v, p.srcStart);
        try { await v.play(); } catch (e){ /* 자동재생 차단 — 그려진 프레임으로 계속 */ }
        await new Promise(resolve => {
          let raf = 0;
          const step = () => {
            const local = Math.min(p.duration, Math.max(0, v.currentTime - p.srcStart));
            outT = outBase + local;
            drawFrame(v, outT);
            report(`${i + 1}/${program.length} 구간`);
            if (local >= p.duration - 0.02 || v.ended){ cancelAnimationFrame(raf); resolve(); return; }
            raf = requestAnimationFrame(step);
          };
          step();
        });
        v.pause();
      } else {
        /* 영상 없이(샘플 배경) — 시간만 흘려 그린다 */
        const t0 = performance.now();
        await new Promise(resolve => {
          const step = () => {
            const local = Math.min(p.duration, (performance.now() - t0) / 1000);
            outT = outBase + local;
            drawFrame(null, outT);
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
  } finally {
    if (audio.voiceEl){ try { audio.voiceEl.pause(); } catch (e){ /* */ } }
    for (const g of hooked){ try { g.disconnect(aDest); } catch (e){ /* */ } }
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    for (const t of tracks){ try { t.stop(); } catch (e){ /* */ } }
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
    size: blob.size
  };
}

/* 내보내기 한계 안내 — 화면과 보고서에 같은 문장 */
export function exportLimitLines(){
  const sup = recorderSupport();
  const mp4 = sup.find(c => c.ext === 'mp4');
  return [
    mp4 && mp4.ok
      ? 'MP4(H.264) 저장이 가능한 브라우저입니다.'
      : '이 브라우저의 MediaRecorder 는 MP4(H.264)를 지원하지 않아 WebM 으로 저장됩니다. MP4 가 필요하면 아래 지침 JSON + FFmpeg 명령을 PC·서버에서 실행하세요.',
    '내보내기는 실시간 녹화입니다 — 결과 길이만큼 시간이 걸리고, 세로 4K는 기기에 따라 프레임이 떨어질 수 있습니다.',
    '자동 전사는 소리 세기로 구간만 찾습니다(서버 Whisper 없음). 글자는 대본·Whisper 키·마이크/붙여넣기로 채웁니다.',
    '브라우저가 만든 WebM 은 길이 정보가 비어 있을 수 있습니다(재생기에서 총 길이가 안 보이는 경우). MP4 가 필요하면 지침 JSON + FFmpeg 명령으로 변환하세요.'
  ];
}

export { wait };
