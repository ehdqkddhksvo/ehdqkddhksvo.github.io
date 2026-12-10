/* ─────────────────────────────────────────────────────────────
   core/chat-attach.js — 톡톡 사진·파일 첨부 (v39)
   ─────────────────────────────────────────────────────────────
   대표님 지시(2026-12-09): "톡톡에 사진 파일 올릴 수 있게 해줘 / 끌어오기,
   업로드, 복사붙여넣기 모두 가능하게".

   · 저장은 기존 톡톡 메시지 스키마 그대로다:
       /office/messages/{id}/attachments = [{ name, type, size, dataUrl, w?, h? }]
     이미 저장된 비서들의 사진·파일과 100% 호환된다(data/chat.js attachmentList).
   · Firebase Storage 버킷이 없다(FIREBASE_CFG 에 storageBucket 없음 · compat SDK 는
     app/auth/database 만 부른다). 그래서 파일은 RTDB 한 건 안에 담는다.
   · 사진은 브라우저 canvas 로 긴 변 1280px 까지 줄이고 WebP(없으면 JPEG)로 다시 인코딩해
     RTDB 한 메시지 용량을 줄인다. 이미 작은 사진은 원본 그대로 둔다(품질 손실 없음).
   · 일반 파일은 원본 그대로(재인코딩 없음) 담고 크기 상한만 지킨다.
   · 여기 있는 순수 함수는 DOM 없이 node --test 로 검증한다.
     브라우저 전용 함수(prepareAttachment)는 document 가 있을 때만 동작한다.
   ───────────────────────────────────────────────────────────── */

/* 한 메시지에 붙일 수 있는 개수·크기 — 화면 안내 문구와 같은 값을 쓴다. */
export const MAX_FILES = 6;
export const MAX_IMAGE_EDGE = 1280;             /* 사진 긴 변 상한(px) */
export const MAX_IMAGE_BYTES = 900 * 1024;      /* 다시 인코딩한 사진 한 장 상한 */
export const MAX_RAW_IMAGE_BYTES = 2 * 1024 * 1024; /* 압축할 수 없는 사진(gif·svg) 상한 */
export const MAX_DOC_BYTES = 2 * 1024 * 1024;   /* 일반 파일 한 개 상한 */
export const MAX_TOTAL_BYTES = 3 * 1024 * 1024; /* 한 메시지 첨부 합계 상한 */
export const IMAGE_QUALITY = [0.82, 0.72, 0.6, 0.5];
export const KEEP_ORIGINAL_BYTES = 200 * 1024;  /* 이보다 작고 크기도 작으면 원본 유지 */

export const ACCEPT_ATTR = 'image/*,.pdf,.xlsx,.xls,.csv,.txt,.doc,.docx,.hwp,.hwpx,.zip';

/* 파일 선택창이 받는 확장자 — MIME 이 비어 오는 경우(한글·윈도우)에도 확장자로 판정한다. */
const DOC_EXT = ['pdf', 'xlsx', 'xls', 'csv', 'txt', 'doc', 'docx', 'hwp', 'hwpx', 'zip'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'heic', 'heif'];
/* canvas 로 다시 인코딩할 수 있는 형식 — 애니메이션 gif·벡터 svg·heic 는 원본 유지. */
const RESIZABLE = ['image/jpeg', 'image/png', 'image/webp', 'image/bmp'];
const MIME_BY_EXT = {
  pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel', csv: 'text/csv', txt: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  hwp: 'application/x-hwp', hwpx: 'application/hwp+zip', zip: 'application/zip',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml'
};

export function humanSize(bytes){
  const n = Number(bytes) || 0;
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + 'KB';
  return (n / 1024 / 1024).toFixed(1) + 'MB';
}

export function extensionOf(name){
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(name || '').trim());
  return m ? m[1].toLowerCase() : '';
}

export function mimeFromName(name){
  return MIME_BY_EXT[extensionOf(name)] || '';
}

/** 사진인가 — MIME 우선, MIME 이 비면 확장자로. */
export function isImageType(type, name = ''){
  const mime = String(type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return IMAGE_EXT.includes(extensionOf(name));
}

/** 첨부를 받아도 되는 형식인가. 받을 수 없으면 false. */
export function isAllowedFile(file){
  const type = String(file && file.type || '').toLowerCase();
  const name = String(file && file.name || type);
  if (isImageType(type, name)) return true;
  if (DOC_EXT.includes(extensionOf(name))) return true;
  /* hwp 는 브라우저가 MIME 을 비우거나 application/octet-stream 으로 준다 — 이름으로 이미 통과. */
  return false;
}

export function unsupportedMessage(file){
  const name = cleanName(file && file.name) || '이 파일';
  return `${name} · 지원하지 않는 형식입니다. 사진·PDF·엑셀·문서·한글·CSV·TXT·ZIP 만 보낼 수 있습니다.`;
}

/** 파일 이름 정리 — 경로·제어문자 제거, 120자 제한. 화면에는 textContent 로만 그린다. */
export function cleanName(name){
  const raw = String(name == null ? '' : name)
    .replace(/[\\/]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  const dot = raw.lastIndexOf('.');
  if (dot > 0 && dot > raw.length - 10){
    const stem = raw.slice(0, dot).slice(0, 116);
    return stem + raw.slice(dot);
  }
  return raw.slice(0, 120);
}

export function withExtension(name, ext){
  const base = cleanName(name) || '사진';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return stem.slice(0, 116) + '.' + ext;
}

/** dataURL 의 실제 바이트 수(base64 기준). */
export function dataUrlBytes(dataUrl){
  const s = String(dataUrl || '');
  const comma = s.indexOf(',');
  if (comma < 0 || !/;base64/i.test(s.slice(0, comma))) return 0;
  const body = s.slice(comma + 1);
  if (!body) return 0;
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor(body.length * 3 / 4) - padding);
}

export function totalBytes(list){
  return (Array.isArray(list) ? list : []).reduce((sum, item) => sum + (Number(item && item.size) || 0), 0);
}

/** 긴 변을 maxEdge 까지 줄인 크기(비율 유지, 정수). */
export function fitSize(width, height, maxEdge = MAX_IMAGE_EDGE){
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const edge = Math.max(1, Math.round(Number(maxEdge) || MAX_IMAGE_EDGE));
  const long = Math.max(w, h);
  if (long <= edge) return { width: w, height: h };
  const scale = edge / long;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** 줄이지 않고 원본을 그대로 써도 되는 사진인가. */
export function keepOriginal(file, size){
  const bytes = Number(file && file.size) || 0;
  if (bytes > KEEP_ORIGINAL_BYTES) return false;
  return Math.max(Number(size && size.width) || 0, Number(size && size.height) || 0) <= MAX_IMAGE_EDGE;
}

/** 붙여넣은 스크린샷처럼 이름이 없는 파일에 붙일 이름. */
export function pastedName(at, type){
  const date = new Date(Number(at) || Date.now());
  const pad = n => String(n).padStart(2, '0');
  const stamp = date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) +
    '-' + pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds());
  const fromMime = /^image\/([a-z0-9.+-]+)$/i.exec(String(type || ''));
  const ext = fromMime ? fromMime[1].toLowerCase().replace('jpeg', 'jpg') : 'png';
  return `붙여넣은-사진-${stamp}.${ext}`;
}

/** 여러 개를 한꺼번에 붙일 때 개수·합계 상한을 먼저 본다. 넘으면 이유를 던진다. */
export function checkAddable(files, pending = []){
  const incoming = (Array.isArray(files) ? files : []).filter(Boolean);
  const held = (Array.isArray(pending) ? pending : []).filter(item => item && item.status !== 'error');
  if (!incoming.length) return;
  if (held.length + incoming.length > MAX_FILES){
    throw new Error(`한 번에 사진·파일 ${MAX_FILES}개까지 첨부할 수 있습니다. (지금 ${held.length}개)`);
  }
  /* 사진은 원본이 커도 다시 인코딩해 줄이므로 미리 거르지 않는다(합계는 준비 뒤 실제 크기로 다시 본다).
     압축하지 않는 일반 파일만 원본 크기로 합계를 본다. */
  const docsOf = list => list.filter(item => !isImageType(item && item.type, item && item.name));
  const sum = totalBytes(docsOf(held)) + docsOf(incoming).reduce((n, file) => n + (Number(file.size) || 0), 0);
  if (sum > MAX_TOTAL_BYTES){
    throw new Error(`첨부 합계는 한 메시지 ${humanSize(MAX_TOTAL_BYTES)}까지입니다. (지금 ${humanSize(sum)})`);
  }
}

/** 한 파일의 형식·크기 검사. 통과하면 null, 아니면 사용자에게 보여 줄 문구. */
export function fileError(file){
  if (!file) return '첨부할 파일이 없습니다.';
  if (!isAllowedFile(file)) return unsupportedMessage(file);
  const size = Number(file.size) || 0;
  const name = cleanName(file.name) || '파일';
  if (isImageType(file.type, name)){
    const resizable = RESIZABLE.includes(String(file.type || '').toLowerCase()) || !file.type;
    if (!resizable && size > MAX_RAW_IMAGE_BYTES){
      return `${name} · 이 형식은 자동 압축을 할 수 없어 ${humanSize(MAX_RAW_IMAGE_BYTES)}까지 보낼 수 있습니다.`;
    }
    return null;
  }
  if (size > MAX_DOC_BYTES) return `${name} · 파일은 ${humanSize(MAX_DOC_BYTES)}까지 보낼 수 있습니다. (현재 ${humanSize(size)})`;
  return null;
}

/* 전송 직전 한 번 더 거르는 정규화 — core/office.js 가 쓴다.
   화면을 거치지 않은 호출(QA·비상 전달)도 같은 규칙을 지나게 한다. */
export function chatAttachmentList(input){
  const raw = Array.isArray(input) ? input : input && typeof input === 'object' ? Object.values(input) : [];
  const list = raw.filter(item => item && typeof item === 'object');
  if (!list.length) return [];
  if (list.length > MAX_FILES) throw new Error(`한 번에 사진·파일 ${MAX_FILES}개까지 첨부할 수 있습니다.`);
  let sum = 0;
  const out = [];
  for (const item of list){
    const dataUrl = String(item.dataUrl || '');
    if (!/^data:[^;,]*;base64,/i.test(dataUrl)) throw new Error('첨부파일 형식이 올바르지 않습니다.');
    const size = Number(item.size) > 0 ? Number(item.size) : dataUrlBytes(dataUrl);
    sum += size;
    if (sum > MAX_TOTAL_BYTES) throw new Error(`첨부 합계는 한 메시지 ${humanSize(MAX_TOTAL_BYTES)}까지입니다.`);
    const record = {
      name: cleanName(item.name) || '첨부파일',
      type: String(item.type || 'application/octet-stream').slice(0, 80),
      size,
      dataUrl
    };
    const w = Math.round(Number(item.w) || 0);
    const h = Math.round(Number(item.h) || 0);
    if (w > 0 && h > 0) Object.assign(record, { w, h });
    out.push(record);
  }
  return out;
}

/* ── 브라우저 전용 ───────────────────────────────────────────── */

function readDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      if (/^data:[^;,]*;base64,/i.test(url)) resolve(url);
      else reject(new Error(`${cleanName(file && file.name) || '파일'} · 읽지 못했습니다.`));
    };
    reader.onerror = () => reject(new Error(`${cleanName(file && file.name) || '파일'} · 읽지 못했습니다.`));
    reader.readAsDataURL(file);
  });
}

async function decodeImage(file){
  if (typeof createImageBitmap === 'function'){
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { /* 아래 Image 경로로 */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('사진을 열지 못했습니다.'));
      img.src = url;
    });
  } finally {
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* */ } }, 0);
  }
}

let webpOk = null;
function supportsWebp(){
  if (webpOk != null) return webpOk;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    webpOk = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch (e) { webpOk = false; }
  return webpOk;
}

function drawTo(canvas, source, width, height, opaque){
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('사진을 줄이지 못했습니다. (canvas 없음)');
  if (opaque){
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** 사진 한 장을 긴 변 1280px·품질 단계별로 다시 인코딩해 상한 안으로 넣는다.
    source 를 이미 풀어 두었으면 다시 열지 않는다(큰 사진 두 번 해독 방지). */
export async function resizeImage(file, source = null){
  const decoded = source || await decodeImage(file);
  const width = Number(decoded.width || decoded.naturalWidth) || 0;
  const height = Number(decoded.height || decoded.naturalHeight) || 0;
  if (!width || !height) throw new Error(`${cleanName(file.name) || '사진'} · 사진 크기를 읽지 못했습니다.`);
  const type = supportsWebp() ? 'image/webp' : 'image/jpeg';
  const opaque = type === 'image/jpeg';
  let edge = MAX_IMAGE_EDGE;
  let best = null;
  for (let attempt = 0; attempt < 4; attempt++){
    const size = fitSize(width, height, edge);
    const canvas = drawTo(document.createElement('canvas'), decoded, size.width, size.height, opaque);
    for (const quality of IMAGE_QUALITY){
      const dataUrl = canvas.toDataURL(type, quality);
      if (!dataUrl.startsWith('data:' + type)) break;
      const bytes = dataUrlBytes(dataUrl);
      if (!best || bytes < best.size) best = { dataUrl, width: size.width, height: size.height, type, size: bytes };
      if (bytes <= MAX_IMAGE_BYTES) return best;
    }
    edge = Math.max(320, Math.round(edge * 0.72));
    if (size.width <= 320 && size.height <= 320) break;
  }
  if (best && best.size <= MAX_IMAGE_BYTES) return best;
  throw new Error(`${cleanName(file.name) || '사진'} · 사진을 ${humanSize(MAX_IMAGE_BYTES)} 이하로 줄이지 못했습니다.`);
}

/**
 * 파일 하나 → 저장할 첨부 레코드.
 * 반환: { name, type, size, dataUrl, w?, h? }
 */
export async function prepareAttachment(file, { name } = {}){
  if (typeof document === 'undefined' || typeof FileReader === 'undefined'){
    throw new Error('이 브라우저에서는 첨부를 준비할 수 없습니다.');
  }
  const problem = fileError(file);
  if (problem) throw new Error(problem);
  const label = cleanName(name || file.name) || pastedName(Date.now(), file.type);
  const type = isImageType(file.type, label) ? (file.type || mimeFromName(label) || 'image/png') : (file.type || mimeFromName(label) || 'application/octet-stream');

  if (isImageType(type, label)){
    const resizable = RESIZABLE.includes(String(type).toLowerCase());
    if (resizable){
      const source = await decodeImage(file);
      const w = Number(source.width || source.naturalWidth) || 0;
      const h = Number(source.height || source.naturalHeight) || 0;
      if (keepOriginal(file, { width: w, height: h })){
        return { name: label, type, size: Number(file.size) || 0, dataUrl: await readDataUrl(file), w, h };
      }
      const out = await resizeImage(file, source);
      const ext = out.type === 'image/webp' ? 'webp' : 'jpg';
      return {
        name: withExtension(label, ext),
        type: out.type,
        size: out.size,
        dataUrl: out.dataUrl,
        w: out.width,
        h: out.height
      };
    }
    return { name: label, type, size: Number(file.size) || 0, dataUrl: await readDataUrl(file) };
  }

  return { name: label, type, size: Number(file.size) || 0, dataUrl: await readDataUrl(file) };
}

/** 클립보드(붙여넣기)에서 파일만 꺼낸다 — 글자는 건드리지 않는다. */
export function clipboardFiles(dataTransfer){
  if (!dataTransfer) return [];
  const out = [];
  try {
    for (const item of dataTransfer.items || []){
      if (item && item.kind === 'file' && typeof item.getAsFile === 'function'){
        const file = item.getAsFile();
        if (file) out.push(file);
      }
    }
  } catch (e) { /* items 없는 브라우저 */ }
  if (out.length) return out;
  try { return [...(dataTransfer.files || [])]; } catch (e) { return []; }
}

/** 드래그 이벤트가 파일을 들고 있는가. */
export function dragHasFiles(dataTransfer){
  if (!dataTransfer) return false;
  try {
    const types = [...(dataTransfer.types || [])];
    if (types.includes('Files')) return true;
    return [...(dataTransfer.items || [])].some(item => item && item.kind === 'file');
  } catch (e) { return false; }
}

/** 첨부 요약 한 줄 — 미리보기 아래·말풍선에 쓴다. */
export function attachSummary(list){
  const rows = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!rows.length) return '';
  return `첨부 ${rows.length}개 · ${humanSize(totalBytes(rows))}`;
}
