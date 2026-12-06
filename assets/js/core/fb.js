/* ─────────────────────────────────────────────────────────────
   core/fb.js — Firebase Auth + RTDB 접근 한 곳.
   · SDK는 첫 페인트 뒤에 불러온다(로그인 화면·세션 확인). 첫 화면 무게에서 뺀다.
   · 계정 허용 목록은 기존 사이트와 같다(대표·아라·아영). 그 외는 즉시 로그아웃.
   · 저장소에 비밀값을 두지 않는다: apiKey는 공개 식별자, Apps Script 주소는 /secure 에만.
   · 테스트 하네스가 window.__officeFakeFirebase 를 심으면 그것을 쓴다(같은 코드 경로).
   ───────────────────────────────────────────────────────────── */

export const DB_URL = 'https://yeeun-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
export const FIREBASE_CFG = {
  apiKey: 'AIzaSyBNpqJoYUod3dEVKM_hRohbserqNHcXRy4',
  authDomain: 'yeeun-pickle-office.firebaseapp.com',
  databaseURL: DB_URL,
  projectId: 'yeeun-pickle-office',
  messagingSenderId: '815672913889'
};
export const ALLOW_EMAILS = [
  'ehdqkddhksvo@gmail.com',   /* 최예은 (대표) */
  'sar0608zzz@gmail.com',     /* 아라 */
  'shinay0520@gmail.com'      /* 아영 */
];
export const SECURE_ROOT = 'secure';
export const OFFICE_ROOT = 'office';

const SDK_BASE = 'https://www.gstatic.com/firebasejs/10.12.2/';
const SDK_FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-database-compat.js'];

let fb = null, auth = null, ready = null;
let current = null;           /* { email, name, uid } */
let tokenCache = { at: 0, value: '' };

export function createdAt(){ return Date.now(); }

function fake(){
  return typeof window !== 'undefined' && window.__officeFakeFirebase ? window.__officeFakeFirebase : null;
}

function loadScript(src){
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = false; s.crossOrigin = 'anonymous';
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('SDK 불러오기 실패: ' + src.split('/').pop())); };
    document.head.appendChild(s);
  });
}

/** SDK 준비 — 여러 번 불러도 한 번만. 실패하면 다음 시도에서 다시 시도한다. */
export function loadSdk(){
  if (ready) return ready;
  const f = fake();
  if (f){ fb = f; ready = Promise.resolve(f); return ready; }
  if (window.firebase && window.firebase.initializeApp){ fb = window.firebase; ready = Promise.resolve(fb); return ready; }
  ready = (async () => {
    for (const f of SDK_FILES){ await loadScript(SDK_BASE + f); }
    if (!window.firebase) throw new Error('SDK 초기화 실패');
    fb = window.firebase;
    return fb;
  })().catch(e => { ready = null; throw e; });
  return ready;
}

export function sdk(){ return fb || fake() || (typeof window !== 'undefined' ? window.firebase || null : null); }
export function db(){ const f = sdk(); if (!f || !f.database) throw new Error('데이터베이스 미준비'); return f.database(); }

/** 인증 초기화 + 세션 확인. 호출 전에 loadSdk() 결과를 기다린다. */
export async function initAuth(){
  const f = await loadSdk();
  if (!auth){
    if (!f.apps || f.apps.length === 0) f.initializeApp(FIREBASE_CFG);
    auth = f.auth();
    try { await auth.setPersistence(f.auth.Auth.Persistence.LOCAL); } catch (e) { /* 기본값 사용 */ }
  }
  return auth;
}

export function authState(cb){
  const f = sdk();
  if (!auth || !f || !f.auth) return () => {};
  const un = auth.onAuthStateChanged(user => cb(normalizeUser(user)));
  return un;
}

export function normalizeUser(u){
  if (!u || !u.email) return null;
  return { email: String(u.email).toLowerCase(), name: u.displayName || String(u.email).split('@')[0], uid: u.uid || '', raw: u };
}
export function user(){ return current; }
export function setUser(u){ current = u; tokenCache = { at: 0, value: '' }; }
export function allowed(email){ return ALLOW_EMAILS.includes(String(email || '').toLowerCase()); }

export async function idToken(){
  if (tokenCache.value && Date.now() - tokenCache.at < 50 * 60 * 1000) return tokenCache.value;
  try {
    const u = auth && auth.currentUser;
    if (!u) return '';
    const t = await u.getIdToken();
    tokenCache = { at: Date.now(), value: String(t || '') };
    return tokenCache.value;
  } catch (e) { return ''; }
}

function authError(e){
  const code = String((e && (e.code || e.message)) || e);
  if (/popup-blocked|popup_closed_by_user/.test(code)) return '로그인 창이 닫혔거나 차단되었습니다 · 다시 눌러 주세요';
  if (/unauthorized-domain/.test(code)) return '이 주소는 Firebase 승인 도메인이 아닙니다';
  if (/network-request-failed/.test(code)) return '네트워크에 연결하지 못했습니다 · 연결을 확인해 주세요';
  if (/operation-not-supported/.test(code)) return '이 브라우저에서는 팝업 로그인이 막혀 있습니다 · 리디렉션으로 다시 시도합니다';
  return '로그인하지 못했습니다 · ' + code.replace(/^auth\//, '');
}

/** Google 로그인 — 팝업 → 실패 시 리디렉션 */
export async function signIn(){
  await initAuth();
  const f = sdk();
  const provider = new f.auth.GoogleAuthProvider();
  try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) { /* */ }
  try {
    return await auth.signInWithPopup(provider);
  } catch (e) {
    const code = String((e && (e.code || e.message)) || '');
    if (/popup-blocked|operation-not-supported|popup_closed/.test(code)){
      try { await auth.signInWithRedirect(provider); return null; }
      catch (e2) { throw new Error(authError(e2)); }
    }
    throw new Error(authError(e));
  }
}

export async function getRedirect(){
  try { await initAuth(); return await auth.getRedirectResult(); } catch (e) { return null; }
}

export async function signOutNow(){
  try { if (auth) await auth.signOut(); } catch (e) { /* */ }
  current = null; tokenCache = { at: 0, value: '' };
  try { sessionStorage.removeItem('pickleOfficeCache'); } catch (e) { /* */ }
  try { localStorage.removeItem('pickleBlogPrepState'); } catch (e) { /* */ }
}

/* blog-prep-view.js 가 쓰는 기존 전역 훅 — 같은 동작을 이어 준다. */
if (typeof window !== 'undefined'){
  window.pickleIdToken = () => idToken();
  window.pickleEndpointFromSecure = async () => {
    try {
      const t = await idToken();
      if (!t) return '';
      const r = await fetch(DB_URL + '/' + SECURE_ROOT + '/blogPrepConfig/endpoint.json?auth=' + encodeURIComponent(t), { cache: 'no-store' });
      if (!r.ok) return '';
      const v = await r.json();
      return String(v || '').trim();
    } catch (e) { return ''; }
  };
}
