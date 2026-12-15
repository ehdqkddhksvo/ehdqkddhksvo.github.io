/* ─────────────────────────────────────────────────────────────
   boot.js — 셸·라우터·로그인. (v37 · Issue #8)
   · 첫 화면은 HTML+CSS+이 파일뿐. 화면 모듈은 import() 로 그때 불러온다.
   · 해시 라우팅: #/ (오늘 브리핑) · #/a/{영역} · #/a/{영역}/{탭}
     안드로이드 뒤로가기·새로고침 복원이 브라우저 기본 동작으로 동작한다.
   · 관리센터 화면에서는 상단 좌측 🏠 홈 버튼으로 메인(#/)에 바로 간다(뒤로가기와 구분).
     미저장 입력(dirty)이 있을 때만 이탈 확인을 띄운다.
   · Firebase SDK·데이터는 첫 페인트 뒤에 붙인다(첫 화면 200KB 예산).
   ───────────────────────────────────────────────────────────── */
import { loadSdk, initAuth, authState, setUser, allowed, signIn, signOutNow, getRedirect } from './core/fb.js';
import { releaseAll, clearCache, activeCount, activeKeys, stats } from './core/store.js';
import './core/office.js';
import { toast } from './ui/toast.js';

const APP_VER = '47';
const $ = s => document.querySelector(s);
const state = { user: null, route: null, view: null, sdkError: '', sdkReady: false, lastVer: '' };

/* ── 테마 ── */
function themeNow(){ return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
function applyTheme(t){
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('pickleTheme', t); } catch (e) { /* */ }
  const b = $('#themeBtn');
  if (b) b.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#101613' : '#12352A');
}
function toggleTheme(){ applyTheme(themeNow() === 'dark' ? 'light' : 'dark'); }

/* ── 라우터 ── */
export function parseHash(hash){
  const h = String(hash || '').replace(/^#/, '');
  if (/^\/chat\/?$/.test(h)) return { name: 'chat' };
  if (/^\/studio\/?$/.test(h)) return { name: 'studio' };   /* v45 — 영상 편집 공간 */
  const m = h.match(/^\/a\/([a-z]+)(?:\/([a-z0-9-]+))?\/?$/i);
  if (m) return { name: 'area', area: m[1].toLowerCase(), tab: (m[2] || '').toLowerCase() };
  return { name: 'home' };
}
/* ── 홈 버튼 · 미저장 입력(dirty) ──
   화면이 입력을 만들면 setDirty(fn) 으로 알려 준다. 홈으로 나갈 때만 확인을 띄운다. */
let dirtyFn = null;
export function setDirty(fn){ dirtyFn = typeof fn === 'function' ? fn : null; }
function isDirty(){
  try { return dirtyFn ? !!dirtyFn() : false; } catch (e) { return false; }
}
function goHome(){
  if (parseHash(location.hash).name === 'home') return;
  if (isDirty() && !window.confirm('저장하지 않은 입력이 있습니다. 홈으로 이동할까요?')) return;
  navigate({ name: 'home' });
}
function syncHomeBtn(route){
  const b = $('#homeBtn');
  if (b) b.hidden = !(route && route.name !== 'home');
  const t = $('#toktokBtn');
  if (t){
    const on = !!(route && route.name === 'chat');
    t.setAttribute('aria-pressed', on ? 'true' : 'false');
    t.setAttribute('aria-current', on ? 'page' : 'false');
  }
}

function hrefFor(route){
  if (route.name === 'chat') return '#/chat';
  if (route.name === 'studio') return '#/studio';
  if (route.name === 'area') return '#/a/' + route.area + (route.tab ? '/' + route.tab : '');
  return '#/';
}
function navigate(route, { replace = false } = {}){
  const h = hrefFor(route);
  if (location.hash === h){ render(); return; }
  if (replace) history.replaceState(null, '', h);
  else location.hash = h;
  if (replace) render();
}
/* ── 셸 ── */
function authButton(){
  const b = $('#authBtn');
  if (!b) return;
  if (state.user){
    b.textContent = '로그아웃';
    b.setAttribute('aria-label', state.user.email + ' 로그아웃');
  } else {
    b.textContent = '로그인';
    b.setAttribute('aria-label', '로그인');
  }
}

function footer(){
  const f = $('#foot');
  if (!f) return;
  const off = typeof navigator !== 'undefined' && navigator.onLine === false;
  f.innerHTML = `<span>PICKLE OFFICE v${APP_VER}</span>
    <a href="credits.html">크레딧</a>
    ${off ? '<span data-offline style="color:var(--warn);font-weight:700">오프라인 · 저장된 값</span>' : ''}
    <span id="footSync">${state.user ? '로그인 ' + state.user.email : '로그인 전'}</span>`;
}

/* ── 모달 ── */
function closeModal(){
  const m = $('#modal');
  if (!m) return;
  m.hidden = true; m.innerHTML = '';
  $('#authBtn')?.setAttribute('aria-expanded', 'false');
  document.documentElement.style.removeProperty('overflow');
  document.removeEventListener('keydown', onModalKey);
}
function onModalKey(e){ if (e.key === 'Escape') closeModal(); }
function openModal(html){
  const m = $('#modal');
  if (!m) return;
  m.innerHTML = `<div class="scrim" data-close="1"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="mTitle">${html}</div>`;
  m.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  $('#authBtn')?.setAttribute('aria-expanded', 'true');
  m.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', onModalKey);
  const first = m.querySelector('button, a');
  if (first) first.focus({ preventScroll: true });
}

function loginSheet(msg = ''){
  openModal(`
    <button class="close" type="button" data-close="1" aria-label="닫기">×</button>
    <h2 id="mTitle">대표님 로그인</h2>
    <p>업무·매출·원고 데이터는 허용된 구글 계정으로만 열립니다.<br>로그인 전에는 화면 구조만 볼 수 있어요.</p>
    <div class="err" id="loginErr" role="alert">${msg}</div>
    <button class="btn primary" id="googleLogin" type="button">Google 로그인</button>
    <p class="footnote">허용 계정 · 대표·아라·아영 (그 외 계정은 자동 로그아웃)</p>`);
  const btn = $('#googleLogin');
  if (btn) btn.addEventListener('click', doLogin);
}
async function doLogin(){
  const err = $('#loginErr');
  const btn = $('#googleLogin');
  if (btn){ btn.disabled = true; btn.textContent = '로그인 중…'; }
  try {
    await signIn();
    /* 성공하면 authState 콜백이 화면을 갱신한다 */
    closeModal();
  } catch (e) {
    if (err) err.textContent = e.message || '로그인하지 못했습니다';
    if (btn){ btn.disabled = false; btn.textContent = 'Google 로그인'; }
  }
}
function accountSheet(){
  const u = state.user;
  openModal(`
    <button class="close" type="button" data-close="1" aria-label="닫기">×</button>
    <h2 id="mTitle">로그인 상태</h2>
    <div class="who">${u.email}${u.name ? ' · ' + u.name : ''}</div>
    <p>로그아웃하면 이 화면의 저장된 데이터(캐시·발행 표시)를 즉시 지웁니다. 원본 시트·DB는 건드리지 않습니다.</p>
    <button class="btn" id="logoutBtn" type="button">로그아웃</button>`);
  $('#logoutBtn')?.addEventListener('click', doLogout);
}
async function doLogout(){
  closeModal();
  try { await signOutNow(); } catch (e) { /* */ }
  releaseAll(); clearCache();
  state.user = null;
  setUser(null);
  authButton();
  render();
  toast('로그아웃했습니다 · 이 기기의 표시를 지웠습니다');
}

/* ── 화면 렌더 ──
   인증 콜백·해시 변경·온라인 전환이 겹칠 수 있어 한 번에 하나씩 순서대로 그린다.
   (겹치면 로그인 전 화면이 로그인 후 화면을 덮어쓰는 경합이 생긴다) */
let renderQueue = Promise.resolve();
function render(){
  renderQueue = renderQueue.then(doRender, doRender);
  return renderQueue;
}
async function doRender(){
  const main = $('#main');
  if (!main) return;
  if (state.view && state.view.destroy){
    try { state.view.destroy(); } catch (e) { /* */ }
  }
  state.view = null;
  releaseAll();                    /* 화면을 떠나면 구독을 모두 끊는다 */
  setDirty(null);                  /* 화면이 끝나면 이전 화면의 미저장 입력 판정도 함께 끝난다 */

  const route = parseHash(location.hash);
  state.route = route;
  syncHomeBtn(route);
  const ctx = {
    user: state.user,
    route,
    navigate,
    toast,
    login: doLogin,
    logout: doLogout,
    setDirty,
    appVersion: APP_VER,
    offline: typeof navigator !== 'undefined' && navigator.onLine === false
  };

  let mod;
  try {
    if (route.name === 'chat') mod = await import('./views/chat.js');
    else if (route.name === 'studio') mod = await import('./views/studio.js?v=' + APP_VER);
    else mod = route.name === 'area' ? await import('./views/area.js') : await import('./views/briefing.js');
  } catch (e) {
    main.innerHTML = `<div class="state error"><span class="k">화면을 불러오지 못했습니다</span><p>${String(e.message || e)}</p></div>`;
    return;
  }
  main.innerHTML = '';
  try {
    state.view = await mod.mount(main, ctx);
  } catch (e) {
    main.innerHTML = `<div class="state error"><span class="k">화면을 그리지 못했습니다</span><p>${String(e.message || e)}</p></div>`;
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
  document.documentElement.setAttribute('data-ready', '1');
  window.dispatchEvent(new CustomEvent('office:route', { detail: route }));
  syncMetrics();
}

function syncMetrics(){
  window.__office = Object.assign(window.__office || {}, {
    version: APP_VER,
    user: state.user ? state.user.email : null,
    route: state.route,
    subs: { active: activeCount(), keys: activeKeys(), stats: { ...stats } },
    ready: true
  });
}

/* ── 시작 ── */
function boot(){
  applyTheme(themeNow());
  authButton();
  footer();
  $('#themeBtn')?.addEventListener('click', toggleTheme);
  $('#homeBtn')?.addEventListener('click', goHome);
  /* v32 — 톡톡은 홈 카드가 아니라 상단 헤더에서 한 번에 연다 */
  $('#toktokBtn')?.addEventListener('click', () => {
    if (isDirty() && !window.confirm('저장하지 않은 입력이 있습니다. 톡톡으로 이동할까요?')) return;
    navigate({ name: 'chat' });
  });
  $('#authBtn')?.addEventListener('click', () => {
    if (state.user) accountSheet();
    else if (state.sdkError) loginSheet(state.sdkError);
    else loginSheet('');
  });
  window.addEventListener('hashchange', render);
  function updateNetwork(offline){
    document.body.classList.toggle('offline', offline);
    footer();
    if (parseHash(location.hash).name !== 'chat') render();
  }
  window.addEventListener('online', () => updateNetwork(false));
  window.addEventListener('offline', () => updateNetwork(true));
  window.addEventListener('scroll', () => {
    const bar = document.querySelector('.topbar');
    if (bar) bar.classList.toggle('stuck', window.scrollY > 4);
  }, { passive: true });

  const initial = parseHash(location.hash);
  syncHomeBtn(initial);
  if (location.hash && initial.name === 'home') history.replaceState(null, '', '#/');
  /* v32 — 자산·신규사업 영역 제거: 정의에 없는 영역 해시는 홈으로 되돌린다 */
  if (initial.name === 'area' && !['store', 'people', 'content', 'life'].includes(initial.area)){
    history.replaceState(null, '', '#/');
  }
  render();

  /* SDK·세션은 첫 페인트 뒤에 */
  const kick = () => { startAuth(); };
  if ('requestIdleCallback' in window) requestIdleCallback(kick, { timeout: 1500 });
  else setTimeout(kick, 300);

  /* 새 버전 감지 — 5분마다, 화면이 보일 때만 */
  setInterval(() => { if (!document.hidden) checkVersion(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
}

async function startAuth(){
  try {
    await loadSdk();
    state.sdkReady = true;
    await initAuth();
    authState(handleAuth);
    await getRedirect();
  } catch (e) {
    state.sdkError = '로그인 서비스를 불러오지 못했습니다 · ' + String(e.message || e);
    window.__office = Object.assign(window.__office || {}, { sdkError: state.sdkError });
  }
}

function handleAuth(u){
  if (u && !allowed(u.email)){
    state.sdkError = '접근 권한이 없는 계정입니다';
    signOutNow().then(() => { state.user = null; setUser(null); authButton(); footer(); render(); });
    toast('접근 권한이 없는 계정입니다 · 허용 계정으로 로그인해 주세요', 3200);
    return;
  }
  const changed = (u && u.email) !== (state.user && state.user.email);
  state.user = u;
  setUser(u);
  authButton(); footer();
  if (changed) render();
  window.__office = Object.assign(window.__office || {}, { authReady: true });
}

async function checkVersion(){
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    const v = String(j.v || '');
    if (v && v !== APP_VER && state.lastVer !== v){
      state.lastVer = v;
      toast('새 버전(' + v + ')이 배포되었습니다 · 새로고침합니다', 2600);
      setTimeout(() => location.reload(), 1800);
    }
  } catch (e) { /* 오프라인 */ }
}

/* QA·디버그용 */
window.__officeApp = {
  version: APP_VER, state, parseHash, render, navigate, goHome, setDirty, isDirty,
  theme: { get: themeNow, set: applyTheme, toggle: toggleTheme },
  login: doLogin, logout: doLogout,
  subs: () => ({ active: activeCount(), stats: { ...stats } })
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
