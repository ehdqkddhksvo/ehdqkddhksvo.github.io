/* ─────────────────────────────────────────────────────────────
   hr/profit-drive.js — 손익계산파일 Drive 읽기 전용 클라이언트 (Issue #8 3차)
   ─────────────────────────────────────────────────────────────
   · /secure/driveConfig 의 endpoint·key 를 런타임에 읽어(하드코딩 없음) POST 로만 호출한다.
     GET 은 서버가 BAD_REQUEST 로 거절한다(key 가 URL·프록시 로그에 남지 않게).
   · readProfitLossMeta → modifiedTime 확인 → 메모리 캐시가 같으면 readProfitLoss 생략.
   · readProfitLoss 응답 base64 → atob → Uint8Array → readWorkbookBytes(bytes, res.name).
   · 실패는 코드(FORBIDDEN·NOT_FOUND·DRIVE_ERROR·TOO_LARGE·BAD_REQUEST·INTERNAL)로 남기고
     자동 반복 호출을 막는다 — 5분이 지나거나 사용자가 새로고침(force)할 때만 다시 시도한다.
   · 원본은 읽기만 한다. 수정·덮어쓰기·재업로드·수동 입력 경로는 만들지 않는다.
   · base64·매출·급여 값은 메모리 밖으로 내보내지 않는다(localStorage·sessionStorage 저장 없음).
   ───────────────────────────────────────────────────────────── */
import { secureGet } from '../core/secure.js';
import { readWorkbookBytes } from './xlsx.js';
import { parseProfitLoss } from './profit-loss.js';

export const APP_CLIENT = 'pickle-office/29';
export const RETRY_AFTER_MS = 5 * 60 * 1000;

export const DRIVE_ERROR_TEXT = {
  NOT_CONFIGURED: '보관 위치가 설정되지 않았습니다',
  CONFIG: '연결 설정을 읽지 못했습니다 · 로그인 상태를 확인해 주세요',
  FORBIDDEN: '연결 설정을 확인해 주세요',
  NOT_FOUND: '손익 파일을 찾을 수 없습니다',
  DRIVE_ERROR: 'Drive 일시 오류 — 잠시 후 다시 시도해 주세요',
  TOO_LARGE: '파일이 8MB를 넘어 표시할 수 없습니다',
  BAD_REQUEST: '요청 형식 오류(POST 전용)',
  INTERNAL: '스크립트 오류 — 잠시 후 다시 시도해 주세요',
  NETWORK: '연결하지 못했습니다 — 네트워크를 확인해 주세요'
};
const RETRYABLE = new Set(['DRIVE_ERROR', 'INTERNAL', 'NETWORK']);

export class DriveError extends Error {
  constructor(code, message){
    super(message || DRIVE_ERROR_TEXT[code] || '손익 자료를 읽지 못했습니다');
    this.name = 'DriveError';
    this.code = code || 'INTERNAL';
  }
}

/* 메모리 캐시 — 이 탭이 살아 있는 동안만. 저장소에 쓰지 않는다. */
const cache = { modifiedTime: '', name: '', size: 0, parsed: null, meta: null, at: 0, error: null };

export function cacheState(){
  return { modifiedTime: cache.modifiedTime, name: cache.name, size: cache.size, parsed: !!cache.parsed, at: cache.at, error: cache.error };
}
export function resetProfitLossCache(){
  cache.modifiedTime = ''; cache.name = ''; cache.size = 0; cache.parsed = null; cache.meta = null; cache.at = 0; cache.error = null;
}

/** /secure/driveConfig — endpoint·key. store.js 의 세션 캐시를 거치지 않는다(값을 저장소에 남기지 않음). */
export async function loadDriveConfig(){
  const cfg = await secureGet('driveConfig');
  if (!cfg || typeof cfg !== 'object') return null;
  return { endpoint: String(cfg.endpoint || '').trim(), key: String(cfg.key || '') };
}

async function post(cfg, action, fetchImpl){
  const body = JSON.stringify({ action, key: cfg.key || '', client: APP_CLIENT });
  let res;
  try {
    res = await fetchImpl(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      cache: 'no-store'
    });
  } catch (e){
    throw new DriveError('NETWORK', DRIVE_ERROR_TEXT.NETWORK + (e && e.message ? ' (' + e.message + ')' : ''));
  }
  if (!res || res.ok === false) throw new DriveError('DRIVE_ERROR', 'HTTP ' + (res && res.status ? res.status : '오류'));
  let j;
  try { j = await res.json(); }
  catch (e){ throw new DriveError('INTERNAL', '응답을 읽지 못했습니다'); }
  if (!j || j.ok === false){
    const code = String((j && (j.code || j.error)) || 'INTERNAL');
    throw new DriveError(code, j && j.error ? String(j.error) : DRIVE_ERROR_TEXT[code]);
  }
  return j;
}

/** 일시 오류는 1회만 다시 시도한다(자동 반복 금지). */
async function call(cfg, action, fetchImpl){
  try {
    return await post(cfg, action, fetchImpl);
  } catch (e){
    if (e instanceof DriveError && RETRYABLE.has(e.code)){
      return await post(cfg, action, fetchImpl);
    }
    throw e;
  }
}

function metaOf(cfg, opts = {}){
  return call(cfg, 'readProfitLossMeta', opts.fetchImpl || fetch);
}

/**
 * readProfitLossMeta — 파일 메타만(이름·크기·수정시각·mimeType·소유자).
 * opts: { config, getConfig, fetchImpl }
 */
export async function readProfitLossMeta(opts = {}){
  const cfg = opts.config || await (opts.getConfig || loadDriveConfig)();
  if (!cfg || !cfg.endpoint) throw new DriveError('NOT_CONFIGURED', DRIVE_ERROR_TEXT.NOT_CONFIGURED);
  const meta = await metaOf(cfg, opts);
  return {
    fileId: String(meta.fileId || ''),
    name: String(meta.name || ''),
    size: Number(meta.size || 0),
    mimeType: String(meta.mimeType || ''),
    modifiedTime: String(meta.modifiedTime || ''),
    owner: String(meta.owner || ''),
    readOnly: meta.readOnly !== false
  };
}

export function decodeBase64(b64){
  const bin = atob(String(b64 || ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** readProfitLoss — 메타 + 엑셀 바이트(base64) → book(파싱 전) */
export async function readProfitLoss(opts = {}){
  const cfg = opts.config || await (opts.getConfig || loadDriveConfig)();
  if (!cfg || !cfg.endpoint) throw new DriveError('NOT_CONFIGURED', DRIVE_ERROR_TEXT.NOT_CONFIGURED);
  const res = await call(cfg, 'readProfitLoss', opts.fetchImpl || fetch);
  const bytes = decodeBase64(res.base64);
  const size = Number(res.size || 0);
  if (size > 0 && bytes.length !== size){
    throw new DriveError('DRIVE_ERROR', `읽은 파일 크기가 응답과 다릅니다(${bytes.length} / ${size})`);
  }
  const name = String(res.name || '');
  const book = await (opts.readBook || readWorkbookBytes)(bytes, name);
  return {
    name,
    size: bytes.length,
    modifiedTime: String(res.modifiedTime || ''),
    mimeType: String(res.mimeType || ''),
    owner: String(res.owner || ''),
    readOnly: true,
    book
  };
}

/**
 * loadProfitLoss — 화면이 쓰는 한 번의 호출.
 *  반환: { status:'ok', parsed, meta, cached } | { status:'not-configured', text } | { status:'error', code, text, detail, at, cached }
 *  opts: { force, now, fetchImpl, getConfig, readBook }
 */
export async function loadProfitLoss(opts = {}){
  const now = opts.now || (() => Date.now());
  const force = opts.force === true;
  const t = now();

  if (!force && cache.error && t - cache.error.at < RETRY_AFTER_MS){
    return Object.assign({ status: 'error', cached: true }, cache.error);
  }

  let cfg;
  try {
    cfg = opts.config || await (opts.getConfig || loadDriveConfig)();
  } catch (e){
    return { status: 'error', code: 'CONFIG', text: DRIVE_ERROR_TEXT.CONFIG, detail: String(e && e.message || e), at: t, cached: false };
  }
  if (!cfg || !cfg.endpoint) return { status: 'not-configured', text: DRIVE_ERROR_TEXT.NOT_CONFIGURED };

  const fail = (code, detail) => {
    const err = { code, text: DRIVE_ERROR_TEXT[code] || '손익 자료를 읽지 못했습니다', detail: detail || '', at: t };
    cache.error = err;
    return Object.assign({ status: 'error', cached: false }, err);
  };

  try {
    const meta = await metaOf(cfg, opts);
    if (!force && cache.parsed && cache.modifiedTime && cache.modifiedTime === String(meta.modifiedTime || '')){
      return { status: 'ok', parsed: cache.parsed, meta: cache.meta, cached: true, at: cache.at };
    }
    const res = await call(cfg, 'readProfitLoss', opts.fetchImpl || fetch);
    const bytes = decodeBase64(res.base64);
    const size = Number(res.size || 0);
    if (size > 0 && bytes.length !== size){
      return fail('DRIVE_ERROR', `읽은 파일 크기가 응답과 다릅니다(${bytes.length} / ${size})`);
    }
    const name = String(res.name || meta.name || '');
    const book = await (opts.readBook || readWorkbookBytes)(bytes, name);
    const parsed = parseProfitLoss(book);
    const metaOut = {
      fileId: String(res.fileId || meta.fileId || ''),
      name,
      size: bytes.length,
      mimeType: String(res.mimeType || meta.mimeType || ''),
      modifiedTime: String(res.modifiedTime || meta.modifiedTime || ''),
      owner: String(res.owner || meta.owner || ''),
      readOnly: true
    };
    cache.modifiedTime = metaOut.modifiedTime;
    cache.name = name;
    cache.size = bytes.length;
    cache.parsed = parsed;
    cache.meta = metaOut;
    cache.at = t;
    cache.error = null;
    return { status: 'ok', parsed, meta: metaOut, cached: false, at: t };
  } catch (e){
    return fail(e && e.code ? e.code : 'INTERNAL', String(e && (e.message || e)));
  }
}
