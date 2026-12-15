/* ─────────────────────────────────────────────────────────────
   studio/transcribe.js — 소리 분석(브라우저) · Whisper 요청 · 마이크 받아쓰기
   · 정적 GitHub Pages 에는 Whisper 서버가 없다. 그래서 '말한 때'는 브라우저가 소리 세기로 직접 찾고,
     '무슨 말'은 ① 대본 ② 마이크 받아쓰기(Web Speech) ③ Whisper(사용자가 넣은 주소·키) ④ 붙여넣기 중 하나로 채운다.
   · Whisper 는 파일을 사용자가 지정한 주소로 직접 보낸다(키는 이 브라우저에만 저장). 실패하면 이유를 그대로 보여 준다.
   ───────────────────────────────────────────────────────────── */
import { framesFromSamples, analyzeSegments, dbOf } from './audio-analysis.js';
import { chainFor, audioCtx } from './audiobus.js';

const AC = () => window.AudioContext || window.webkitAudioContext;

function nowSec(){ return performance.now() / 1000; }

/* 오디오 파일 → 정확한 파형(빠름) */
export async function analyzeAudioFile(file, { onProgress } = {}){
  const Ctor = AC();
  if (!Ctor) throw new Error('이 브라우저는 Web Audio 를 지원하지 않습니다');
  const ctx = new Ctor();
  try {
    const buf = await file.arrayBuffer();
    const audio = await ctx.decodeAudioData(buf.slice(0));
    const ch = audio.numberOfChannels > 1 ? mixDown(audio) : audio.getChannelData(0);
    const frames = framesFromSamples(ch, audio.sampleRate, 20);
    if (onProgress) onProgress(1);
    return { frames, duration: audio.duration, source: 'decode' };
  } finally {
    try { ctx.close(); } catch (e){ /* */ }
  }
}

function mixDown(audio){
  const n = audio.length;
  const out = new Float32Array(n);
  for (let c = 0; c < audio.numberOfChannels; c++){
    const data = audio.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += data[i] / audio.numberOfChannels;
  }
  return out;
}

/* 영상/오디오 요소를 실제로 재생하며 20ms 마다 세기를 모은다(영상 길이의 1/속도 만큼 걸린다) */
export async function analyzeMediaElement(media, { onProgress, rate = 2, signal } = {}){
  const ch = chainFor(media);
  const ctx = audioCtx();
  if (!ch || !ctx) throw new Error('이 브라우저는 Web Audio 를 지원하지 않습니다');
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  const probe = ctx.createGain();
  probe.gain.value = 0;
  ch.source.connect(analyser);
  analyser.connect(probe);
  probe.connect(ctx.destination);
  const wasGain = ch.gain.gain.value;
  ch.gain.gain.value = 0;        /* 분석 중에는 스피커로 내보내지 않는다 */

  const buf = new Float32Array(analyser.fftSize);
  const frames = [];
  const wasRate = media.playbackRate;
  const wasMuted = media.muted;
  const wasTime = media.currentTime;
  let raf = 0;
  let done = false;

  const sample = () => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    frames.push({ t: media.currentTime, db: dbOf(Math.sqrt(sum / buf.length)) });
    if (onProgress) onProgress(Math.min(1, media.duration ? media.currentTime / media.duration : 0));
    if (!done) raf = requestAnimationFrame(sample);
  };

  try {
    await ctx.resume();
    media.muted = false;
    media.playbackRate = Math.min(2, Math.max(1, rate));
    media.currentTime = 0;
    await media.play();
    raf = requestAnimationFrame(sample);
    await new Promise((resolve) => {
      const finish = () => { try { media.pause(); } catch (e){ /* */ } resolve(); };
      media.addEventListener('ended', finish, { once: true });
      if (signal){
        if (signal.aborted) finish();
        else signal.addEventListener('abort', finish, { once: true });
      }
    });
  } finally {
    done = true;
    cancelAnimationFrame(raf);
    try { media.pause(); } catch (e){ /* */ }
    media.playbackRate = wasRate || 1;
    media.muted = wasMuted;
    media.currentTime = wasTime || 0;
    ch.gain.gain.value = wasGain;
    try { analyser.disconnect(); probe.disconnect(); ch.source.disconnect(analyser); } catch (e){ /* */ }
  }
  const silentFrames = frames.filter(f => f.db <= -99).length;
  return {
    frames,
    duration: media.duration || 0,
    source: 'realtime',
    noAudio: frames.length > 0 && silentFrames === frames.length
  };
}

/* 파일(영상/오디오) 하나를 분석 — 영상은 재생하며, 오디오는 파형을 바로 읽는다 */
export async function analyzeFile(file, { onProgress, signal } = {}){
  if (!file) throw new Error('파일이 없습니다');
  if (String(file.type || '').startsWith('audio/')) return analyzeAudioFile(file, { onProgress });
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.src = url; v.preload = 'auto'; v.playsInline = true;
  try {
    await new Promise((resolve, reject) => {
      v.addEventListener('loadedmetadata', resolve, { once: true });
      v.addEventListener('error', () => reject(new Error('영상을 열지 못했습니다')), { once: true });
    });
    const res = await analyzeMediaElement(v, { onProgress, signal });
    return res;
  } finally {
    try { v.removeAttribute('src'); v.load(); } catch (e){ /* */ }
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}

/* 분석 결과에 구간 판정을 붙인다 */
export function segmentsOf(frames, opts){
  return analyzeSegments(frames, opts);
}

/* ── Whisper ── */
export const WHISPER_DEFAULT_ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions';

/* 영상에서 소리만 뽑아 Whisper 로 보낼 수 있게 오디오 Blob 으로 만든다 */
export async function extractAudioBlob(media, { maxSec = 900 } = {}){
  const stream = media.captureStream ? media.captureStream() : (media.mozCaptureStream ? media.mozCaptureStream() : null);
  if (!stream || !stream.getAudioTracks().length) throw new Error('이 파일에서 소리를 뽑지 못했습니다(소리 트랙 없음)');
  const audio = new MediaStream(stream.getAudioTracks());
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  const rec = new MediaRecorder(audio, { mimeType: mime, audioBitsPerSecond: 64000 });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const wasMuted = media.muted;
  const wasRate = media.playbackRate;
  media.muted = false;
  media.currentTime = 0;
  media.playbackRate = 1;
  const done = new Promise(resolve => { rec.onstop = resolve; });
  rec.start(250);
  await media.play();
  await new Promise(resolve => {
    const stop = () => resolve();
    media.addEventListener('ended', stop, { once: true });
    setTimeout(stop, Math.min(maxSec, media.duration || maxSec) * 1000 + 500);
  });
  media.pause();
  rec.stop();
  await done;
  media.muted = wasMuted;
  media.playbackRate = wasRate;
  return new Blob(chunks, { type: mime });
}

export async function whisperTranscribe({ blob, apiKey, endpoint, language = 'ko', fileName = 'audio.webm' }){
  if (!apiKey) throw new Error('Whisper API 키가 없습니다');
  const form = new FormData();
  form.append('file', blob, fileName);
  form.append('model', 'whisper-1');
  form.append('language', language);
  form.append('response_format', 'verbose_json');
  const res = await fetch(endpoint || WHISPER_DEFAULT_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey },
    body: form
  });
  if (!res.ok){
    const t = await res.text().catch(() => '');
    throw new Error(`Whisper 응답 ${res.status} ${t.slice(0, 180)}`);
  }
  const j = await res.json();
  const items = (j.segments || []).map(s => ({ text: String(s.text || '').trim(), start: Number(s.start) || 0, end: Number(s.end) || 0 }))
    .filter(s => s.text && s.end > s.start);
  if (!items.length && j.text) items.push({ text: String(j.text).trim(), start: 0, end: 0 });
  return items;
}

/* ── 마이크 받아쓰기(Web Speech) — 파일 전사가 아니라 '말로 다시 읽는' 경로 ── */
export function micSpeechSupported(){
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startMicSpeech({ lang = 'ko-KR', onItem, onEnd, onError } = {}){
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) throw new Error('이 브라우저는 Web Speech 를 지원하지 않습니다');
  const rec = new SR();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = false;
  const t0 = nowSec();
  let last = t0;
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++){
      const r = e.results[i];
      if (!r.isFinal) continue;
      const text = String(r[0].transcript || '').trim();
      const t = nowSec();
      if (text) onItem && onItem({ text, start: Math.max(0, last - t0), end: Math.max(0, t - t0) });
      last = t;
    }
  };
  rec.onerror = (e) => onError && onError(e.error || 'speech-error');
  rec.onend = () => onEnd && onEnd();
  rec.start();
  return { stop(){ try { rec.stop(); } catch (e){ /* */ } } };
}

/* 붙여넣은 전사문을 말한 구간에 얹기 — 대본과 같은 방식(시간은 실측, 글자는 사람이 준 것) */
export function pastedTranscriptItems(text, spans){
  const lines = String(text || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) return [];
  const total = spans.reduce((n, s) => n + (s.end - s.start), 0) || lines.length;
  const out = [];
  let acc = 0;
  const lens = lines.map(l => Math.max(1, [...l].length));
  const sum = lens.reduce((a, b) => a + b, 0);
  const at = (t) => {
    let rest = t;
    for (const s of spans){ const d = s.end - s.start; if (rest <= d) return s.start + rest; rest -= d; }
    return spans.length ? spans[spans.length - 1].end : total;
  };
  lines.forEach((l, i) => {
    const t0 = total * acc / sum;
    acc += lens[i];
    const t1 = total * acc / sum;
    out.push({ text: l, start: at(t0), end: at(t1) });
  });
  return out;
}
