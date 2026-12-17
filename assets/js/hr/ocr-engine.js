/* ─────────────────────────────────────────────────────────────
   hr/ocr-engine.js — 브라우저 무료 OCR 엔진 어댑터 (Tesseract.js 지연 로드)
   ─────────────────────────────────────────────────────────────
   v49 · 유료 OCR API 를 쓰지 않는다. 사진은 브라우저 밖으로 나가지 않는다.
     · Tesseract.js(오픈소스, Apache-2.0)를 **누를 때만** CDN 에서 받아 쓴다.
       (index.html 정적 참조 없음 → 첫 화면 용량 예산 밖. 실패 시 두 번째 CDN 재시도.)
     · 언어는 kor+eng — 한글 이름·'휴무'와 숫자 시각을 함께 읽는다.
     · 엔진은 갈아 끼울 수 있게 어댑터로 분리했다:
         - 실제 엔진: tesseract
         - 테스트·오프라인: window.__hrOcrMock (같은 모양의 결과를 돌려준다)
       그래서 네트워크가 없는 검증 환경에서도 미리보기·반영 경로를 그대로 시험할 수 있다.
   · 반환 모양(정규화): { text, lines:[{ text, conf, bbox, words }], engine, ms, lang }
     해석은 hr/schedule-ocr.js 가 한다(이 파일은 글자만 가져온다).
   ───────────────────────────────────────────────────────────── */
import { OCR_LANGS } from './schedule-ocr.js';
import { levelPixels } from './ocr-preprocess.js';

export const OCR_ENGINE = 'tesseract';
export const OCR_ENGINE_LABEL = 'Tesseract.js 5 (오픈소스 · 한국어+영어 · 브라우저 안에서만)';
export const OCR_CDN = [
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  'https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js'
];
/** 한 장에 너무 오래 매달리지 않는다(모바일에서 90초) */
export const OCR_TIMEOUT_MS = 90000;

/* 테스트·오프라인용 모의 결과(같은 모양) — 배포 화면에는 영향이 없다 */
export function mockResult(){
  const g = typeof globalThis !== 'undefined' ? globalThis : null;
  if (!g) return null;
  const m = g.__hrOcrMock || g.HR_OCR_MOCK;
  if (!m) return null;
  if (typeof m === 'string') return { text: m, lines: [], engine: 'mock', ms: 0, lang: OCR_LANGS };
  return Object.assign({ engine: 'mock', ms: 0, lang: OCR_LANGS }, m);
}

let loading = null;
/** Tesseract.js 를 CDN 에서 한 번만 받는다(스크립트 태그 주입 → window.Tesseract) */
export function loadTesseract(){
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  if (g.Tesseract) return Promise.resolve(g.Tesseract);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    if (typeof document === 'undefined'){ reject(new Error('브라우저에서만 OCR 을 쓸 수 있습니다')); return; }
    const tryAt = i => {
      if (i >= OCR_CDN.length){ loading = null; reject(new Error('OCR 엔진을 받지 못했습니다 — 인터넷 연결을 확인해 주세요')); return; }
      const s = document.createElement('script');
      s.src = OCR_CDN[i];
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = () => { if (g.Tesseract) resolve(g.Tesseract); else tryAt(i + 1); };
      s.onerror = () => { s.remove(); tryAt(i + 1); };
      document.head.appendChild(s);
    };
    tryAt(0);
  });
  return loading;
}

/** tesseract 결과 → { text, lines } (blocks > paragraphs > lines > words) */
export function normalizeTesseract(data, engine = OCR_ENGINE){
  const out = { text: String((data && data.text) || ''), lines: [], engine, ms: 0, lang: OCR_LANGS };
  const pickup = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.lines)){
      for (const l of node.lines){
        if (!l || !String(l.text || '').trim()) continue;
        out.lines.push({
          text: String(l.text).trim(),
          conf: l.confidence == null ? null : Number(l.confidence),
          bbox: l.bbox || null,
          words: Array.isArray(l.words) ? l.words.filter(w => w && String(w.text || '').trim()).map(w => ({
            text: String(w.text).trim(),
            conf: w.confidence == null ? null : Number(w.confidence),
            bbox: w.bbox || null
          })) : []
        });
      }
      return;
    }
    if (Array.isArray(node.paragraphs)){ for (const p of node.paragraphs) pickup(p); return; }
    if (Array.isArray(node.blocks)){ for (const b of node.blocks) pickup(b); }
  };
  pickup(data);
  if (!out.lines.length && out.text){
    out.lines = out.text.split('\n').map(x => x.trim()).filter(Boolean).map(text => ({ text, conf: null, bbox: null, words: [] }));
  }
  return out;
}

function withTimeout(promise, ms, onTimeout){
  let timer = null;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => { if (onTimeout) onTimeout(); reject(new Error('글자 인식이 오래 걸립니다 — 사진을 작게 자르거나 다시 시도해 주세요')); }, ms); })
  ]).finally(() => { if (timer) clearTimeout(timer); });
}

/**
 * 사진(canvas · ImageBitmap · Blob) → 정규화된 OCR 결과
 *   opts: { onProgress(0~1, 상태문구), lang, timeoutMs, worker }
 *   모의 결과(window.__hrOcrMock)가 있으면 네트워크 없이 그 값을 돌려준다.
 */
export async function recognize(image, opts = {}){
  const mock = mockResult();
  if (mock){
    if (opts.onProgress) opts.onProgress(1, '모의 결과 사용');
    return Object.assign({ lines: [], text: '', ms: 0, lang: OCR_LANGS }, mock);
  }
  const t0 = Date.now();
  const lang = opts.lang || OCR_LANGS;
  const T = await loadTesseract();
  const logger = m => {
    if (!opts.onProgress || !m) return;
    const p = Number.isFinite(m.progress) ? m.progress : 0;
    const label = m.status === 'recognizing text' ? '글자 읽는 중' : (m.status || '준비 중');
    opts.onProgress(p, label);
  };
  let worker = opts.worker || null;
  let own = false;
  const make = async () => {
    if (typeof T.createWorker !== 'function') throw new Error('OCR 엔진을 시작하지 못했습니다');
    try { return await T.createWorker(lang, 1, { logger }); }        /* v5 · v6 */
    catch (e){ return await T.createWorker({ lang, oem: 1, logger }); } /* 구버전 인자 */
  };
  try {
    if (!worker){ worker = await make(); own = true; }
    const res = await withTimeout(worker.recognize(image), Number(opts.timeoutMs) || OCR_TIMEOUT_MS);
    const data = res && (res.data || res);
    const out = normalizeTesseract(data);
    out.ms = Date.now() - t0;
    out.lang = lang;
    if (opts.onProgress) opts.onProgress(1, '다 읽었습니다');
    return out;
  } finally {
    if (own && worker && typeof worker.terminate === 'function'){
      try { await worker.terminate(); } catch (e) { /* 정리 실패는 무시 */ }
    }
  }
}

/** 화면 표기용 — 지금 어떤 엔진으로 도는지 */
export function engineLabel(){
  return mockResult() ? '모의 OCR 결과(검증 환경)' : OCR_ENGINE_LABEL;
}

/** 검증 환경(모의 결과)이 켜져 있는지 — 칸별 읽기는 픽셀이 필요하므로 이때는 쓰지 않는다 */
export function mockActive(){
  return !!mockResult();
}

/* ── 칸별 읽기 (표 사진용) ─────────────────────────────────────
   2026-12-16 대표님 실제 도미노 주간 근무표(942×648)를 실측하며 추가했다.
   · 표 전체를 한 번에 읽으면 ① 색칠한 빈 휴무 칸 ② 점선으로 나뉜 [출근|퇴근] 칸
     ③ 가운데 워터마크 때문에 숫자가 엉뚱한 칸으로 밀린다(실측: 7명 중 이름 2명만 읽힘).
   · 그래서 표의 선을 찾아(hr/table-grid.js) 칸 하나만 잘라 읽는다. 칸 안에는 숫자
     두어 자뿐이라, 숫자만 읽게 하고(화이트리스트) 한 줄 모드(psm 7)로 돌리면 오인식이 줄어든다.
   · 칸 이미지는 메모리에서만 만들고(서버 전송 없음) 읽고 나면 버린다.
   · 워커는 한 번만 띄워 칸마다 재사용한다(칸마다 워커를 만들면 100배 느리다).
   ───────────────────────────────────────────────────────────── */

/** 사진의 한 칸을 확대해 잘라 낸 canvas (화면에 붙이지 않는다)
 *  opts.level 이면 그 칸만 명암 재매김을 한다(워터마크·색칠 배경 제거 — 글자 칸에만) */
export function cropCanvas(src, box, zoom = 3, opts = {}){
  if (typeof document === 'undefined' || !src || !box) return null;
  const sw = Math.max(1, Math.round(box.x1 - box.x0));
  const sh = Math.max(1, Math.round(box.y1 - box.y0));
  const k = Math.max(1, Math.min(6, Number(zoom) || 3));
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(sw * k));
  c.height = Math.max(8, Math.round(sh * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, box.x0, box.y0, sw, sh, 0, 0, c.width, c.height);
  if (opts.level){
    try {
      const data = ctx.getImageData(0, 0, c.width, c.height);
      const flat = new Uint8ClampedArray(c.width * c.height * 4);
      for (let i = 0; i < flat.length; i += 4){ flat[i] = data.data[i]; flat[i + 1] = data.data[i + 1]; flat[i + 2] = data.data[i + 2]; flat[i + 3] = 255; }
      const lv = levelPixels({ width: c.width, height: c.height, data: flat }, opts.lo, opts.hi);
      const img2 = ctx.createImageData(c.width, c.height);
      img2.data.set(lv.data);
      ctx.putImageData(img2, 0, 0);
    } catch (e){ /* 레벨을 못 해도 원본 crop 으로 계속 읽는다 */ }
  }
  return c;
}

/**
 * 칸 목록을 하나씩 읽는다 — jobs: [{ id, box, psm, whitelist }]
 *   opts: { onProgress(0~1, 문구), zoom, worker }
 * 반환: { texts:{ [id]: { text, conf } }, done, total, ms, engine }
 */
export async function recognizeCells(canvas, jobs, opts = {}){
  const list = (Array.isArray(jobs) ? jobs : []).filter(j => j && j.box);
  const out = { texts: {}, done: 0, total: list.length, ms: 0, engine: 'tesseract' };
  if (!list.length) return out;
  const t0 = Date.now();
  const T = await loadTesseract();
  const logger = () => {};
  let worker = opts.worker || null;
  const own = !worker;
  const make = async () => {
    if (typeof T.createWorker !== 'function') throw new Error('OCR 엔진을 시작하지 못했습니다');
    try { return await T.createWorker(OCR_LANGS, 1, { logger }); }
    catch (e){ return await T.createWorker({ lang: OCR_LANGS, oem: 1, logger }); }
  };
  try {
    if (!worker) worker = await make();
    let lastParams = '';
    for (const job of list){
      const crop = cropCanvas(canvas, job.box, job.zoom || opts.zoom || 3, { level: !!job.level, lo: job.lo, hi: job.hi });
      if (!crop){ out.texts[job.id] = { text: '', conf: null }; continue; }
      const psm = String(job.psm || '7');
      const wl = job.whitelist || '';
      const key = psm + '|' + wl;
      if (key !== lastParams){
        try {
          await worker.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: wl });
          lastParams = key;
        } catch (e){ /* 파라미터를 못 바꿔도 계속 읽는다 */ }
      }
      try {
        const res = await worker.recognize(crop);
        const data = (res && res.data) || {};
        out.texts[job.id] = {
          text: String(data.text || '').replace(/\s+/g, ' ').trim(),
          conf: data.confidence == null ? null : Number(data.confidence)
        };
      } catch (e){
        out.texts[job.id] = { text: '', conf: null };
      }
      out.done += 1;
      if (opts.onProgress) opts.onProgress(out.done / out.total, `칸 읽는 중 ${out.done}/${out.total}`);
    }
    out.ms = Date.now() - t0;
    return out;
  } finally {
    if (own && worker && typeof worker.terminate === 'function'){
      try { await worker.terminate(); } catch (e) { /* 정리 실패는 무시 */ }
    }
  }
}
