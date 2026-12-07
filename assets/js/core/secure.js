/* ─────────────────────────────────────────────────────────────
   core/secure.js — /secure 비공개 영역 읽기·쓰기 (허용 계정만)
   ─────────────────────────────────────────────────────────────
   · 읽기: core/store.js 의 once()/watch() 를 그대로 쓴다(RTDB SDK).
   · 쓰기: 기존 미발행 원고 화면과 같은 방식 — ID 토큰을 붙인 REST 요청.
     (/office 는 공개, /secure 는 로그인한 허용 계정만)
   · 실패하면 사유를 그대로 돌려준다. 저장하지 못했는데 저장했다고 말하지 않는다.
   · 이 기기에만 두는 값(만다라트 토글)은 localStorage 를 함께 쓴다 — 새로고침 유지.
   ───────────────────────────────────────────────────────────── */
import { DB_URL, SECURE_ROOT, idToken } from './fb.js';

async function tokenOrThrow(){
  const t = await idToken();
  if (!t) throw new Error('로그인이 필요합니다');
  return t;
}
function url(path){
  const p = String(path || '').replace(/^\/+/, '');
  return DB_URL + '/' + SECURE_ROOT + '/' + p + '.json';
}

export async function secureGet(path, { cache = 'no-store' } = {}){
  const t = await tokenOrThrow();
  const r = await fetch(url(path) + '?auth=' + encodeURIComponent(t), { cache });
  if (!r.ok) throw new Error('읽지 못했습니다(' + r.status + ')');
  const j = await r.json();
  return j == null ? null : j;
}

export async function securePut(path, value){
  const t = await tokenOrThrow();
  const r = await fetch(url(path) + '?auth=' + encodeURIComponent(t), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json;charset=utf-8' },
    body: JSON.stringify(value == null ? null : value)
  });
  if (!r.ok){
    let msg = '';
    try { msg = await r.text(); } catch (e) { /* */ }
    throw new Error('저장하지 못했습니다(' + r.status + ')' + (msg && msg.length < 120 ? ' · ' + msg : ''));
  }
  return true;
}
export async function securePatch(path, obj){
  const t = await tokenOrThrow();
  const r = await fetch(url(path) + '?auth=' + encodeURIComponent(t), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json;charset=utf-8' },
    body: JSON.stringify(obj || {})
  });
  if (!r.ok) throw new Error('저장하지 못했습니다(' + r.status + ')');
  return true;
}
export async function secureDelete(path){
  const t = await tokenOrThrow();
  const r = await fetch(url(path) + '?auth=' + encodeURIComponent(t), { method: 'DELETE' });
  if (!r.ok) throw new Error('삭제하지 못했습니다(' + r.status + ')');
  return true;
}

/* ── 이 기기 저장(만다라트·임시값) ── */
export function localLoad(key, fallback = null){
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch (e) { return fallback; }
}
export function localSave(key, value){
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
export function localRemove(key){
  try { localStorage.removeItem(key); } catch (e) { /* */ }
}
