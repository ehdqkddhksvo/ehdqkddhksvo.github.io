/* ─────────────────────────────────────────────────────────────
   core/store.js — RTDB 읽기 한 곳.
   원칙(Issue #8): 화면에 들어올 때 필요한 노드만 읽고, 화면을 떠날 때 구독을 끊는다.
   · watch(): 필요한 경로만 orderBy/limit 로 좁혀 구독한다. 첫 값이 곧 '진입 시 1회 조회'다
     (같은 데이터를 once() 로 두 번 받지 않는다 — 전송량 30KB 예산).
   · release()/releaseAll(): off() 로 리스너를 반드시 해제한다(누수 0).
   · once(): 실시간이 필요 없는 보조 조회(대시보드·발행 상태·설정) — TTL 캐시.
   · messages 노드는 읽지 않는다(보존만).
   ───────────────────────────────────────────────────────────── */
import { db } from './fb.js';

const CACHE_KEY = 'pickleOfficeCache';
const subs = new Map();          /* key -> { ref, handler, path } */
export const stats = { on: 0, off: 0, once: 0 };
let ttlDefault = 60 * 1000;

function readCache(){
  try { return JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function writeCache(all){
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(all)); } catch (e) { /* 저장 불가 */ }
}
export function getCached(key){
  const c = readCache()[key];
  return c && Date.now() - c.at < (c.ttl == null ? ttlDefault : c.ttl) ? c.value : undefined;
}
export function putCached(key, value, ttl = ttlDefault){
  const all = readCache();
  all[key] = { at: Date.now(), ttl, value };
  /* 캐시는 최근 40개만 남긴다(용량 보호) */
  const keys = Object.keys(all);
  if (keys.length > 40){ keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - 40).forEach(k => delete all[k]); }
  writeCache(all);
}
export function invalidate(key){
  const all = readCache();
  if (Object.prototype.hasOwnProperty.call(all, key)){ delete all[key]; writeCache(all); }
}
export function clearCache(){
  try { sessionStorage.removeItem(CACHE_KEY); } catch (e) { /* */ }
}

function makeRef(path, opts = {}){
  const base = db().ref(path);
  if (opts.orderBy) {
    const q = base.orderByChild(opts.orderBy);
    return opts.limit ? q.limitToLast(opts.limit) : q;
  }
  return base;
}

/** 실시간 구독 — 첫 값이 진입 조회다. 반환값은 해제 함수. */
export function watch(key, path, opts, cb, onError){
  release(key);
  let ref;
  try { ref = makeRef(path, opts); }
  catch (e) { onError && onError(e); return () => {}; }
  const handler = snap => {
    const v = snap && typeof snap.val === 'function' ? snap.val() : null;
    putCached(key, v, opts.ttl);
    cb(v);
  };
  const errHandler = e => { onError && onError(e); };
  try {
    ref.on('value', handler, errHandler);
    stats.on++;
  } catch (e) { onError && onError(e); return () => {}; }
  subs.set(key, { ref, handler, path });
  return () => release(key);
}

export function release(key){
  const s = subs.get(key);
  if (!s) return false;
  try { s.ref.off('value', s.handler); } catch (e) { /* 이미 끊김 */ }
  subs.delete(key);
  stats.off++;
  return true;
}
export function releaseAll(){
  for (const k of [...subs.keys()]) release(k);
}
export function activeKeys(){ return [...subs.keys()]; }
export function activeCount(){ return subs.size; }

/** 1회 조회 — TTL 캐시. 실시간이 필요 없는 보조 데이터에만 쓴다.
 *  opts(orderBy/limit)를 주면 그 범위만 한 번 읽는다(관련 업무 요약·상세처럼 클릭 시에만 쓰는 경우). */
export async function once(key, path, ttl = ttlDefault, opts = {}){
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  stats.once++;
  const snap = await makeRef(path, opts).once('value');
  const v = snap && typeof snap.val === 'function' ? snap.val() : null;
  putCached(key, v, ttl);
  return v;
}
