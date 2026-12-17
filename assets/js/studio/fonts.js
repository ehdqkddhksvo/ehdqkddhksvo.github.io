/* ─────────────────────────────────────────────────────────────
   studio/fonts.js — 상업용 무료(라이선스 확인) 한글 폰트 목록 + 실제 로드 + 사용자 폰트 파일
   대표님 지시(2026-12-15 #132):
     "폰트는 라이선스 확인된 것만 넣고, 이름만 말하면 확인해서 추가해줘",
     "폰트 목록 샘플이 실제 폰트 모양으로 보여야 해", "폰에서 열어도 폰트 모양이 실제로 바뀌는지 확인".
   최예은 님 확정(v48): 사용자가 직접 .ttf/.otf/.woff2 를 첨부해 FontFace 로 즉시 등록.
   · 여기 있는 폰트는 모두 SIL Open Font License 1.1 (구글 폰트 ofl/ 저장소 · Pretendard OFL) 이다.
     라이선스가 확인되지 않은 폰트(Gmarket Sans 등 자체 배포 조건)는 넣지 않는다 — UI 에 '확인 후 추가' 안내만 둔다.
   · 웹폰트는 CDN(font-display: swap)으로만 받는다(저장소 용량 예산 유지). 로드 실패·오프라인에서는 시스템 폰트로 대체된다.
   ───────────────────────────────────────────────────────────── */
import { idbPut, idbGet, idbDelete, STORES } from './db.js';

export const FALLBACK_STACK = 'system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
const OFL = { license: 'SIL Open Font License 1.1', licenseUrl: 'https://openfontlicense.org', commercial: '상업적 사용 무료(OFL 1.1)' };
const gf = (slug, extra) => ({ ...OFL, ...extra, source: `https://github.com/google/fonts/tree/main/ofl/${slug}` });

export const FONTS = Object.freeze([
  {
    id: 'pretendard', name: '프리텐다드', latin: 'Pretendard',
    family: 'Pretendard Variable', stack: '"Pretendard Variable",Pretendard,system-ui,sans-serif',
    weights: [400, 600, 700, 800, 900], defaultWeight: 900,
    css: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css',
    ...OFL,
    source: 'https://github.com/orioncactus/pretendard',
    note: '본문·자막 기본값. 굵은 굵기(900)까지 한 파일'
  },
  {
    id: 'noto-sans', name: '노토 산스', latin: 'Noto Sans KR', google: 'Noto Sans KR',
    family: 'Noto Sans KR', stack: '"Noto Sans KR",sans-serif',
    weights: [400, 500, 700, 900], defaultWeight: 900,
    ...gf('notosanskr'), note: '가장 무난한 고딕. 자막 가독성 좋음'
  },
  {
    id: 'noto-serif', name: '노토 세리프', latin: 'Noto Serif KR', google: 'Noto Serif KR',
    family: 'Noto Serif KR', stack: '"Noto Serif KR",serif',
    weights: [400, 700, 900], defaultWeight: 900,
    ...gf('notoserifkr'), note: '차분한 명조. 감성 브이로그 제목'
  },
  {
    id: 'black-han', name: '블랙 한 산스', latin: 'Black Han Sans', google: 'Black Han Sans',
    family: 'Black Han Sans', stack: '"Black Han Sans",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('blackhansans'), note: '아주 굵은 제목용(굵기 하나)'
  },
  {
    id: 'do-hyeon', name: '도현', latin: 'Do Hyeon', google: 'Do Hyeon',
    family: 'Do Hyeon', stack: '"Do Hyeon",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('dohyeon'), note: '굵고 각진 제목용'
  },
  {
    id: 'jua', name: '주아', latin: 'Jua', google: 'Jua',
    family: 'Jua', stack: '"Jua",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('jua'), note: '동글동글한 제목용'
  },
  {
    id: 'gowun-dodum', name: '고운 돋움', latin: 'Gowun Dodum', google: 'Gowun Dodum',
    family: 'Gowun Dodum', stack: '"Gowun Dodum",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('gowundodum'), note: '부드러운 고딕'
  },
  {
    id: 'gowun-batang', name: '고운 바탕', latin: 'Gowun Batang', google: 'Gowun Batang',
    family: 'Gowun Batang', stack: '"Gowun Batang",serif',
    weights: [400, 700], defaultWeight: 700,
    ...gf('gowunbatang'), note: '부드러운 명조'
  },
  {
    id: 'song-myung', name: '송명', latin: 'Song Myung', google: 'Song Myung',
    family: 'Song Myung', stack: '"Song Myung",serif',
    weights: [400], defaultWeight: 400,
    ...gf('songmyung'), note: '붓 느낌 명조'
  },
  {
    id: 'nanum-gothic', name: '나눔 고딕', latin: 'Nanum Gothic', google: 'Nanum Gothic',
    family: 'Nanum Gothic', stack: '"Nanum Gothic",sans-serif',
    weights: [400, 700, 800], defaultWeight: 800,
    ...gf('nanumgothic'), note: '익숙한 고딕'
  },
  {
    id: 'nanum-myeongjo', name: '나눔 명조', latin: 'Nanum Myeongjo', google: 'Nanum Myeongjo',
    family: 'Nanum Myeongjo', stack: '"Nanum Myeongjo",serif',
    weights: [400, 700, 800], defaultWeight: 800,
    ...gf('nanummyeongjo'), note: '읽기 편한 명조'
  },
  {
    id: 'gothic-a1', name: '고딕 A1', latin: 'Gothic A1', google: 'Gothic A1',
    family: 'Gothic A1', stack: '"Gothic A1",sans-serif',
    weights: [400, 700, 900], defaultWeight: 900,
    ...gf('gothica1'), note: '깔끔한 고딕'
  },
  {
    id: 'ibm-plex-kr', name: 'IBM 플렉스', latin: 'IBM Plex Sans KR', google: 'IBM Plex Sans KR',
    family: 'IBM Plex Sans KR', stack: '"IBM Plex Sans KR",sans-serif',
    weights: [400, 600, 700], defaultWeight: 700,
    ...gf('ibmplexsanskr'), note: '정돈된 정보형 고딕'
  }
]);

/* 이름만 말한 폰트 — 라이선스를 확인한 뒤 추가한다(지금은 넣지 않음) */
export const PENDING_FONTS = Object.freeze([
  { name: 'Gmarket Sans', reason: '자체 배포 라이선스(무료 사용이나 재배포 조건 별도) — 출처·조건 확인 후 추가' },
  { name: '카페24 폰트', reason: '폰트별 라이선스가 달라 개별 확인 필요' }
]);

export const SAMPLE_TEXT = '가나다 한글 자막 제목 Aa';

/* ── v48 — 사용자가 직접 올린 폰트 파일(.ttf/.otf/.woff2) ──────────────
   최예은 님 확정: "기본 제공 폰트 외에 사용자가 직접 폰트 파일을 첨부해 FontFace API 로
   즉시 등록·미리보기·내보내기 캔버스에 1:1 적용할 수 있도록 지원(IndexedDB 또는 메모리/프로젝트 저장 연동)."
   · 파일 바이트는 이 브라우저(IndexedDB assets)에만 두고, 목록(이름·크기)은 localStorage 에 남긴다.
   · family 이름은 파일마다 겹치지 않게 `PICKLE-<slug>` 로 짓는다(같은 이름이면 브라우저가 먼저 것을 쓴다).
   · 라이선스: 올린 파일의 라이선스는 올린 사람 책임이다 — 화면에 그 문장을 둔다. */

export const CUSTOM_FONTS_KEY = 'pickleStudioCustomFonts.v1';
export const CUSTOM_FONT_PREFIX = 'custom:';
export const CUSTOM_FONT_EXTS = Object.freeze(['ttf', 'otf', 'woff2']);
export const CUSTOM_FONT_MAX_BYTES = 12 * 1024 * 1024;   /* 12MB */
export const CUSTOM_FONT_NOTE = '올린 폰트는 이 브라우저(IndexedDB)에만 저장됩니다. 폰트 사용 권한(라이선스)은 올린 사람이 확인해야 합니다.';

/* 메모리에 등록된 사용자 폰트(이 페이지가 살아 있는 동안) */
const CUSTOM = new Map();

export function isCustomFontId(id){
  return typeof id === 'string' && id.startsWith(CUSTOM_FONT_PREFIX);
}

export function fontFileExt(name = ''){
  const m = /\.([a-z0-9]{2,5})$/i.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

/* 이 파일을 폰트로 받을 수 있는지 — 확장자·크기 */
export function acceptsFontFile(file){
  if (!file) return { ok: false, reason: '파일이 없습니다' };
  const ext = fontFileExt(file.name);
  if (!CUSTOM_FONT_EXTS.includes(ext)) return { ok: false, reason: `.ttf/.otf/.woff2 파일만 넣을 수 있습니다(${ext ? '.' + ext : '확장자 없음'})` };
  if (Number(file.size || 0) > CUSTOM_FONT_MAX_BYTES) return { ok: false, reason: `파일이 너무 큽니다(최대 ${Math.round(CUSTOM_FONT_MAX_BYTES / 1048576)}MB)` };
  return { ok: true, ext };
}

/* 파일 이름 → 보여 줄 이름 */
export function fontDisplayName(name = ''){
  const base = String(name).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (base || '내 폰트').slice(0, 40);
}

/* family 이름 — 글자·숫자만 남긴 slug */
export function customFontFamily(id){
  const slug = String(id).replace(CUSTOM_FONT_PREFIX, '').replace(/[^A-Za-z0-9]+/g, '').slice(0, 40) || 'font';
  return `PICKLE-${slug}`;
}

export function normalizeCustomFont(rec){
  if (!rec || typeof rec !== 'object' || !rec.id) return null;
  const id = String(rec.id).startsWith(CUSTOM_FONT_PREFIX) ? String(rec.id) : CUSTOM_FONT_PREFIX + String(rec.id);
  return {
    id,
    name: String(rec.name || '내 폰트').slice(0, 40),
    family: String(rec.family || customFontFamily(id)),
    ext: String(rec.ext || 'ttf').toLowerCase(),
    size: Math.max(0, Number(rec.size) || 0),
    at: String(rec.at || new Date(0).toISOString()),
    custom: true,
    license: '사용자 올림(라이선스는 올린 사람 확인)',
    memo: String(rec.memo || '').slice(0, 120)
  };
}

export function listCustomFonts(storage){
  try {
    const raw = storage && storage.getItem(CUSTOM_FONTS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return (Array.isArray(arr) ? arr : []).map(normalizeCustomFont).filter(Boolean);
  } catch (e){ return []; }
}

export function writeCustomFonts(storage, list){
  const out = (list || []).map(normalizeCustomFont).filter(Boolean).slice(0, 20);
  try { storage && storage.setItem(CUSTOM_FONTS_KEY, JSON.stringify(out)); } catch (e){ /* */ }
  return out;
}

/* 등록된(이 페이지에서 실제로 쓸 수 있는) 사용자 폰트 */
export function registeredCustomFonts(){
  return [...CUSTOM.values()].map(f => ({ ...f }));
}

function customFontEntry(meta){
  return {
    ...meta,
    custom: true,
    latin: '내 폰트',
    stack: `"${meta.family}",${FALLBACK_STACK}`,
    weights: [400, 700, 900],
    defaultWeight: 700,
    css: '',
    source: '',
    note: '내가 올린 폰트 파일',
    license: meta.license
  };
}

/* 기본 목록 + 이 브라우저에 올린 폰트 */
export function allFonts(){
  return [...FONTS, ...[...CUSTOM.values()].map(customFontEntry)];
}

/* 폰트 하나 찾기 — 사용자 폰트도 같은 id 로 */
export function fontById(id){
  if (isCustomFontId(id)){
    const meta = CUSTOM.get(id);
    if (meta) return customFontEntry(meta);
    return { ...FONTS[0], id, name: '올린 폰트(이 기기에 없음)', missing: true };
  }
  return FONTS.find(f => f.id === id) || FONTS[0];
}

export function fontStack(id){
  const f = fontById(id);
  return f.stack || FALLBACK_STACK;
}

export function fontFamily(id){
  return fontById(id).family;
}

export function weightsOf(id){
  const f = fontById(id);
  return f.weights && f.weights.length ? f.weights : [400];
}

/* 폰트가 가진 굵기 중 가장 가까운 값 */
export function nearestWeight(id, weight){
  const ws = weightsOf(id);
  const w = Number(weight) || ws[0];
  return ws.reduce((best, v) => (Math.abs(v - w) < Math.abs(best - w) ? v : best), ws[0]);
}

function googleUrl(font, text){
  if (!font.google) return '';
  const fam = font.google.replace(/ /g, '+') + (font.weights.length > 1 ? ':wght@' + font.weights.join(';') : '');
  return 'https://fonts.googleapis.com/css2?family=' + fam + '&display=swap' + (text ? '&text=' + encodeURIComponent(text) : '');
}

/* 폰트 하나의 전체 CSS(임의 글자) */
export function fontCssUrl(id){
  const f = fontById(id);
  return f.css || googleUrl(f, '');
}

/* 목록 샘플용 — 샘플 글자만 담아 아주 작은 CSS 로 모두 받는다 */
export function sampleCssUrl(){
  const names = FONTS.filter(f => f.google).map(f => f.name + ' ' + f.latin).join(' ');
  const text = (names + ' ' + SAMPLE_TEXT).replace(/\s+/g, ' ').trim();
  const fams = FONTS.filter(f => f.google).map(f => {
    const fam = f.google.replace(/ /g, '+');
    return 'family=' + fam + (f.weights.length > 1 ? ':wght@' + f.weights.join(';') : '');
  });
  return 'https://fonts.googleapis.com/css2?' + fams.join('&') + '&display=swap&text=' + encodeURIComponent(text);
}

/* ── 브라우저 로더 (Node 테스트에서는 쓰지 않는다) ── */
const linkIds = new Set();

function hasDom(){ return typeof document !== 'undefined'; }

function ensureLink(href, key){
  if (!hasDom() || !href) return Promise.resolve(false);
  if (linkIds.has(key)) return Promise.resolve(true);
  const found = document.querySelector(`link[data-studio-font="${key}"]`);
  if (found){ linkIds.add(key); return Promise.resolve(true); }
  return new Promise(resolve => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.setAttribute('data-studio-font', key);
    l.onload = () => { linkIds.add(key); resolve(true); };
    l.onerror = () => { linkIds.add(key); resolve(false); };
    document.head.appendChild(l);
    setTimeout(() => resolve(linkIds.has(key)), 6000);
  });
}

/* 목록 샘플 폰트 — 화면을 열 때 한 번(작은 CSS 하나) */
let samplePromise = null;
export function loadSampleFonts(){
  if (!hasDom()) return Promise.resolve(false);
  if (!samplePromise) samplePromise = ensureLink(sampleCssUrl(), 'sample');
  return samplePromise;
}

/* 선택한 폰트를 실제로 받아온다 — Canvas·DOM 이 같은 글자 모양을 쓰도록 document.fonts.load 까지 기다린다 */
export async function ensureFont(id, text = SAMPLE_TEXT, weight){
  if (!hasDom()) return false;
  const f = fontById(id);
  const w = nearestWeight(id, weight || f.defaultWeight);
  if (isCustomFontId(id)){
    /* 사용자 폰트는 고르기 전에 이미 FontFace 로 등록돼 있다 */
    try { if (document.fonts && document.fonts.load) await document.fonts.load(`${w} 40px "${f.family}"`, text); } catch (e){ /* */ }
    return fontReady(id, text);
  }
  if (f.missing) return false;
  await ensureLink(fontCssUrl(id), 'full:' + id);
  try {
    if (document.fonts && document.fonts.load){
      await Promise.all([
        document.fonts.load(`${w} 40px "${f.family}"`, text),
        document.fonts.load(`${w} 40px "${f.family}"`, SAMPLE_TEXT)
      ]);
    }
  } catch (e){ /* 로드 실패 → 시스템 폰트로 대체 */ }
  return fontReady(id);
}

/* 그 폰트가 실제로 이 기기에 로드됐는지 */
export function fontReady(id, text = SAMPLE_TEXT){
  if (!hasDom() || !document.fonts || !document.fonts.check) return false;
  const f = fontById(id);
  try { return document.fonts.check(`400 40px "${f.family}"`, text) || document.fonts.check(`900 40px "${f.family}"`, text); }
  catch (e){ return false; }
}

/* 화면 표시용 상태 */
export function licenseLine(font){
  return `${font.license} · ${font.source}`;
}

/* ── 사용자 폰트 등록(브라우저) ── */

function customSlug(name = ''){
  const base = String(name).replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12);
  return base || 'font';
}

export function newCustomFontId(name = ''){
  return `${CUSTOM_FONT_PREFIX}${customSlug(name)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * 올린 폰트 파일을 FontFace 로 즉시 등록하고 IndexedDB 에 바이트를 남긴다.
 * @returns {Promise<object>} 등록된 폰트 메타({id, name, family, ...})
 */
export async function registerCustomFont(file, storage){
  const check = acceptsFontFile(file);
  if (!check.ok) throw new Error(check.reason);
  if (!hasDom() || typeof FontFace === 'undefined') throw new Error('이 브라우저는 폰트 파일 등록(FontFace)을 지원하지 않습니다');
  const id = newCustomFontId(file.name);
  const family = customFontFamily(id);
  let buffer;
  try { buffer = await file.arrayBuffer(); } catch (e){ throw new Error('폰트 파일을 읽지 못했습니다'); }
  let face;
  try {
    face = new FontFace(family, buffer, { weight: '100 900', style: 'normal' });
    await face.load();
  } catch (e){
    throw new Error('폰트 파일을 열지 못했습니다 — 손상됐거나 지원하지 않는 형식입니다');
  }
  document.fonts.add(face);
  const meta = normalizeCustomFont({
    id, name: fontDisplayName(file.name), family, ext: check.ext, size: file.size,
    at: new Date().toISOString()
  });
  CUSTOM.set(id, meta);
  try { await idbPut(STORES.assets, 'font:' + id, { meta, buffer }); } catch (e){ /* 저장 실패해도 이 페이지에서는 쓸 수 있다 */ }
  writeCustomFonts(storage, [meta, ...listCustomFonts(storage).filter(f => f.id !== id)]);
  return meta;
}

/* 화면을 다시 열었을 때 — 목록에 있는 사용자 폰트를 IndexedDB 에서 읽어 다시 등록한다 */
export async function restoreCustomFonts(storage){
  if (!hasDom()) return [];
  const out = [];
  for (const meta of listCustomFonts(storage)){
    if (CUSTOM.has(meta.id)){ out.push(meta); continue; }
    try {
      const rec = await idbGet(STORES.assets, 'font:' + meta.id);
      if (!rec || !rec.buffer) continue;
      const face = new FontFace(meta.family, rec.buffer, { weight: '100 900', style: 'normal' });
      await face.load();
      document.fonts.add(face);
      CUSTOM.set(meta.id, meta);
      out.push(meta);
    } catch (e){ /* 이 기기에 파일이 없으면 목록에서만 보이고 기본 폰트로 그린다 */ }
  }
  return out;
}

export async function removeCustomFont(storage, id){
  if (!isCustomFontId(id)) return listCustomFonts(storage);
  CUSTOM.delete(id);
  try { await idbDelete(STORES.assets, 'font:' + id); } catch (e){ /* */ }
  return writeCustomFonts(storage, listCustomFonts(storage).filter(f => f.id !== id));
}
