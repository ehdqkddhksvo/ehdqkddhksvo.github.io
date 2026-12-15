/* ─────────────────────────────────────────────────────────────
   studio/voicestudio.js — 로컬 VoiceStudio 서버(선택) 연동
   · debpalash/VoiceStudio 를 대표님 PC 에서 직접 띄워 두면, 자동 생성한 대본을
     OpenAI 호환 /v1/audio/speech 로 보내 음성 파일을 받아 바로 컷·자막 싱크에 붙인다.
   · 원격 음성 서비스가 아니다 — 주소를 넣지 않으면 아무 데도 요청하지 않는다(기본 끔).
   · 실패·미연결·모바일에서는 조용히 '올린 음성 파일 → BGM → 무음'으로 폴백하고 이유를 화면에 남긴다.
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

export const VS_DEFAULT_URL = 'http://localhost:8000';
export const VS_SPEECH_PATH = '/v1/audio/speech';
export const VS_VOICES_PATH = '/v1/audio/voices';
export const VS_MIME = Object.freeze({ wav: 'audio/wav', mp3: 'audio/mpeg', opus: 'audio/ogg', flac: 'audio/flac' });

/* 주소 정리 — 스킴이 없으면 http:// 를 붙이고, http(s) 가 아니면 빈 값(끔) */
export function normalizeVoiceStudioUrl(raw){
  let s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (!/^[a-z]+:\/\//i.test(s)) s = 'http://' + s;
  let u;
  try { u = new URL(s); } catch (e){ return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  if (!u.hostname) return '';
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.protocol}//${u.host}${path}`;
}

/* 이 PC 안에서만 도는 서버인지 — 화면 안내 문구를 바꾼다 */
export function isLoopbackUrl(raw){
  const s = normalizeVoiceStudioUrl(raw);
  if (!s) return false;
  try {
    const h = new URL(s).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local');
  } catch (e){ return false; }
}

export function speechEndpoint(base){
  const b = normalizeVoiceStudioUrl(base);
  return b ? b + VS_SPEECH_PATH : '';
}

export function voicesEndpoint(base){
  const b = normalizeVoiceStudioUrl(base);
  return b ? b + VS_VOICES_PATH : '';
}

/* OpenAI 호환 요청 — 모델·음성 이름이 비면 서버 기본값에 맡긴다(보내지 않는다) */
export function buildSpeechRequest({ base, text, voice = '', model = '', format = 'wav', speed = 1, language = 'ko' } = {}){
  const url = speechEndpoint(base);
  const body = { input: String(text == null ? '' : text) };
  if (voice) body.voice = String(voice);
  if (model) body.model = String(model);
  body.response_format = VS_MIME[format] ? format : 'wav';
  const sp = num(speed, 1);
  if (sp !== 1) body.speed = Math.max(0.5, Math.min(2, sp));
  if (language) body.language = String(language);
  return {
    url,
    ok: !!url && !!body.input.trim(),
    init: {
      method: 'POST',
      mode: 'cors',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    }
  };
}

/**
 * 음성 생성 — 실패해도 예외를 던지지 않고 결과 객체로 돌려준다(폴백 판단은 화면이 한다).
 * @returns {Promise<{ok:boolean, blob?:Blob, bytes?:number, mime?:string, ms:number, status?:number, message:string, endpoint:string}>}
 */
export async function synthesizeSpeech({
  base, text, voice = '', model = '', format = 'wav', speed = 1,
  fetchImpl = (typeof fetch === 'function' ? fetch : null), timeoutMs = 20000, signal = null
} = {}){
  const started = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const elapsed = () => Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - started));
  const req = buildSpeechRequest({ base, text, voice, model, format, speed });
  if (!req.ok){
    return { ok: false, ms: 0, message: !req.url ? 'VoiceStudio 주소가 없습니다' : '대본이 비어 음성을 만들지 않았습니다', endpoint: req.url };
  }
  if (typeof fetchImpl !== 'function'){
    return { ok: false, ms: elapsed(), message: '이 브라우저에서는 요청을 보낼 수 없습니다', endpoint: req.url };
  }
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  const onAbort = () => { try { ctrl && ctrl.abort(); } catch (e){ /* */ } };
  if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort, { once: true });
  if (ctrl) timer = setTimeout(() => { try { ctrl.abort(); } catch (e){ /* */ } }, Math.max(2000, num(timeoutMs, 20000)));
  try {
    const res = await fetchImpl(req.url, ctrl ? { ...req.init, signal: ctrl.signal } : req.init);
    if (!res || !res.ok){
      const status = res ? res.status : 0;
      let detail = '';
      try { detail = String(await res.text()).slice(0, 160); } catch (e){ /* */ }
      const why = status === 404 ? '주소가 맞지 않습니다(/v1/audio/speech 확인)'
        : status === 0 ? '연결하지 못했습니다(서버가 켜져 있는지 확인)'
        : `응답 ${status}`;
      return { ok: false, ms: elapsed(), status, message: `${why}${detail ? ' · ' + detail : ''}`, endpoint: req.url };
    }
    const blob = await res.blob();
    if (!blob || !blob.size){
      return { ok: false, ms: elapsed(), status: res.status, message: '음성이 비어 있습니다(0바이트)', endpoint: req.url };
    }
    const mime = blob.type || VS_MIME[format] || 'audio/wav';
    return { ok: true, blob, bytes: blob.size, mime, ms: elapsed(), status: res.status, message: `음성 ${(blob.size / 1024).toFixed(0)}KB 받았습니다`, endpoint: req.url };
  } catch (e){
    const aborted = e && (e.name === 'AbortError' || /abort/i.test(String(e.message || '')));
    return {
      ok: false, ms: elapsed(),
      message: aborted ? `응답이 없습니다(${Math.round(Math.max(2000, num(timeoutMs, 20000)) / 1000)}초 초과)`
        : `연결 실패 — ${String(e && e.message ? e.message : e).slice(0, 120)}`,
      endpoint: req.url
    };
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
  }
}

/* 목소리 목록(있으면) — 서버가 지원하지 않으면 조용히 빈 목록 */
export async function listVoices({ base, fetchImpl = (typeof fetch === 'function' ? fetch : null), timeoutMs = 6000 } = {}){
  const url = voicesEndpoint(base);
  if (!url || typeof fetchImpl !== 'function') return { ok: false, voices: [], message: '주소가 없습니다' };
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e){ /* */ } }, Math.max(1000, num(timeoutMs, 6000))) : null;
  try {
    const res = await fetchImpl(url, ctrl ? { signal: ctrl.signal } : {});
    if (!res || !res.ok) return { ok: false, voices: [], message: `목소리 목록 응답 ${res ? res.status : 0}` };
    const j = await res.json();
    const arr = Array.isArray(j) ? j : (Array.isArray(j.voices) ? j.voices : []);
    const voices = arr.map(v => (typeof v === 'string' ? { id: v, name: v } : { id: String(v.id || v.name || v.voice || ''), name: String(v.name || v.id || '') }))
      .filter(v => v.id);
    return { ok: true, voices, message: `목소리 ${voices.length}개` };
  } catch (e){
    return { ok: false, voices: [], message: `목소리 목록 실패 — ${String(e && e.message ? e.message : e).slice(0, 80)}` };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 모바일(터치 위주) 환경 — VoiceStudio 호출은 PC 에서만 시도한다 */
export function isMobileEnv(win){
  const w = win || (typeof window !== 'undefined' ? window : null);
  if (!w) return false;
  try {
    const ua = String((w.navigator && w.navigator.userAgent) || '');
    if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) return true;
    if (w.matchMedia && w.matchMedia('(pointer: coarse)').matches && w.innerWidth <= 900) return true;
    if (num(w.innerWidth, 1200) <= 640) return true;
  } catch (e){ /* */ }
  return false;
}

/**
 * 음성 소스 결정 — 무엇을 쓸지, 왜 그런지 한 번에 정한다(화면·테스트 공통)
 * @param {object} o { voiceStudio:{on,url}, hasUploadedVoice, mobile, hasVoiceStudioVoice }
 * @returns {{plan:'upload'|'voicestudio'|'none', reason:string, url:string}}
 */
export function decideVoiceSource({ voiceStudio = {}, hasUploadedVoice = false, mobile = false } = {}){
  const url = normalizeVoiceStudioUrl(voiceStudio.url);
  const want = !!voiceStudio.on;
  if (want && !url){
    return { plan: hasUploadedVoice ? 'upload' : 'none', reason: 'VoiceStudio 주소가 비어 있어 끕니다 — 올린 음성/무음으로 진행', url: '' };
  }
  if (want && mobile){
    return { plan: hasUploadedVoice ? 'upload' : 'none', reason: '모바일에서는 로컬 VoiceStudio 를 부르지 않습니다 — 올린 음성/무음으로 진행', url };
  }
  if (want && url) return { plan: 'voicestudio', reason: isLoopbackUrl(url) ? '이 PC 의 로컬 VoiceStudio 로 음성을 만듭니다' : 'VoiceStudio 주소로 음성을 만듭니다', url };
  return { plan: hasUploadedVoice ? 'upload' : 'none', reason: hasUploadedVoice ? '올린 음성 파일로 싱크를 맞춥니다' : '음성 없이 영상 소리·무음으로 진행', url };
}

/* 화면에 남기는 한 줄 */
export function voiceStudioLine(result, fallback){
  if (!result) return fallback || '';
  if (result.ok) return `VoiceStudio 음성 준비 · ${(result.bytes / 1024).toFixed(0)}KB · ${(result.ms / 1000).toFixed(1)}초`;
  return `VoiceStudio 사용 안 함 — ${result.message}${fallback ? ` · ${fallback}` : ''}`;
}
