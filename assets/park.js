/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · 시작점
   로그인 게이트(대표님 구글 계정)는 기존 오피스와 동일하게 유지한다.
   로그인 전에는 공원만 보이고 업무 데이터는 읽지 않는다.
   ───────────────────────────────────────────────────────────── */
import * as D from './park-data.js';
import { ParkScene } from './park-scene.js';
import { ParkUI } from './park-ui.js';

const APP_VER = '11c';
const qs = new URLSearchParams(location.search);
const DEMO = qs.get('demo') === '1';
const TOD = qs.get('tod') || 'auto';
/* ?hour=2&minute=30 — 실제 파주 시각 대신 특정 시각으로 재현(검증·시연용, 기본은 실제 KST) */
const HOUR_QS = qs.has('hour') ? (Number(qs.get('hour')) || 0) + (Number(qs.get('minute')) || 0) / 60 : null;
let hourOverride = HOUR_QS;

const els = {
  loginChip: document.getElementById('loginChip'),
  loginBtn: document.getElementById('googleLogin'),
  gate: document.getElementById('gate'),
  gateClose: document.getElementById('gateClose'),
  gateMsg: document.getElementById('gateMsg'),
  demoBadge: document.getElementById('demoBadge'),
  hint: document.getElementById('hint'),
  conn: document.getElementById('connNote')
};

const heads = Object.fromEntries(['popo','shushu','shudi','piti','pepe','cocoball','ceo'].map(k => [k, `assets/heads/${k}.png`]));

const scene = new ParkScene(document.getElementById('park'));
await scene.init();
scene.setDataHook(() => ({ chars: D.deriveCharacters(), tasks: D.taskView() }));
scene.addCharacters(D.CHARS, { ...heads, ceo: heads.ceo });
const initialView = qs.get('view');
if (initialView && (initialView === 'course' || (initialView !== 'main' && scene.ensureInteriors() && scene.interiors[initialView]))){
  scene.setView(initialView, { instant: true });
}
scene.start();

const ui = new ParkUI({ scene, onLogin: () => openGate() });
/* ── 관리센터 · 기록실 미리보기 패널 (park-ui.js 미수정 · 가상 데이터) ── */
const EXTRA = {
  manage: { kicker: 'MANAGEMENT CENTER', title: '관리센터' },
  records: { kicker: 'ARCHIVE', title: '기록실' }
};
const MANAGE_MENUS = [
  { t: '매장경영', v: '오늘 주문 128 · 매출 1,284,000원', s: '리뷰 4.8 · 재고 경고 2' },
  { t: '인사관리', v: '근무 6명 · 이번 주 42시간', s: '휴무 2명 · 교육 예정 1' },
  { t: '콘텐츠', v: '이번 주 발행 5건', s: '예약 3건 · 노출 18,400' },
  { t: '자산', v: '장비 24점 · 점검 예정 2', s: '감가 3년 · 보험 만료 D-21' },
  { t: '개인생활', v: '일정 3 · 할 일 5', s: '생활 결산 D-6' },
  { t: '목표', v: '주간 78% · 월간 64%', s: '분기 41% · 연간 28%' }
];
const ARCHIVE_ROWS = [
  { d: '12.02', k: '지시', t: '경마공원 그래픽 전면 재작업', who: '대표님' },
  { d: '12.02', k: '업무', t: '12월 쇼츠 3편 대본 · 편집', who: '슈슈' },
  { d: '12.01', k: '회의', t: '오사카 출장 정산 확인', who: '코코볼' },
  { d: '11.30', k: '업무', t: '키워드 순위 분석 · 원고 2편', who: '피티' },
  { d: '11.29', k: '인계', t: '3D 구현 → 검수 인계', who: '슈디 → 페페' },
  { d: '11.28', k: '지시', t: '연말 프로모션 기획', who: '대표님' }
];
function openExtra(key){
  scene.follow = null;
  scene.setView('main', { instant: true });
  ui.view = { type: 'facility', key };
  document.getElementById('dKicker').textContent = EXTRA[key].kicker;
  document.getElementById('dTitle').textContent = EXTRA[key].title;
  const body = document.getElementById('dBody');
  if (key === 'manage'){
    body.innerHTML = `<p class="p-desc">매장·인사·콘텐츠·자산·생활·목표 6개 영역을 한눈에 보는 미리보기입니다.</p>
      <div class="xgrid">${MANAGE_MENUS.map(m => `<div class="xcard"><b>${m.t}</b><span>${m.v}</span><i>${m.s}</i></div>`).join('')}</div>
      <p class="p-note">가상 데이터 미리보기입니다. 실제 기록과 연결되기 전까지는 수치가 변하지 않습니다.</p>`;
  } else {
    body.innerHTML = `<p class="p-desc">지시·업무·회의·인계 기록을 한곳에서 찾는 통합 검색 미리보기입니다.</p>
      <input class="xsearch" type="search" placeholder="기록 검색 (예: 쇼츠, 인계)" aria-label="기록 검색">
      <div class="xrows">${ARCHIVE_ROWS.map(r => `<div class="xrow" data-q="${r.t} ${r.k} ${r.who}"><span class="xd">${r.d}</span><i class="xk">${r.k}</i><b>${r.t}</b><span class="xw">${r.who}</span></div>`).join('')}</div>
      <p class="p-note">가상 데이터 미리보기입니다. 검색은 이 화면 안에서만 동작합니다.</p>`;
    const input = body.querySelector('.xsearch');
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      body.querySelectorAll('.xrow').forEach(r => { r.hidden = !!q && !r.dataset.q.toLowerCase().includes(q); });
    });
  }
  const drawer = document.getElementById('drawer');
  drawer.hidden = false;
  document.body.classList.add('has-drawer', 'drawer-open');
  requestAnimationFrame(() => drawer.classList.add('in'));
  document.getElementById('overviewBtn').hidden = false;
}
const _openFacility = ui.openFacility.bind(ui);
ui.openFacility = key => {
  if (EXTRA[key]){ openExtra(key); return; }
  _openFacility(key);
  const t = { course: ['RACE COURSE', '경마장'], stable: ['STABLE', '마구간'], hq: ['OPERATIONS', '운영본부'], club: ['CLUBHOUSE', '클럽하우스'] }[key];
  if (t){
    document.getElementById('dKicker').textContent = t[0];
    document.getElementById('dTitle').textContent = t[1];
  }
};


/* ── 상태 반영 ── */
function sync(){
  scene.applyStates(D.deriveCharacters());
  if (ui && ui.view && ui.view.type === 'char') scene.setSelected(ui.view.key);
}
D.on('data', () => { sync(); processEvents(); scheduleWeatherSoon(); });
D.on('mode', () => { sync(); });

/* ── 이벤트 중복 방지(새로고침·재접속) ─
   완료 세리머니는 finishedAt(completedAt), 토스는 handoff.id 변화로만 1회 재생하고
   처리한 키를 localStorage 에 남긴다. */
const seenDone = new Set(JSON.parse(localStorage.getItem('park:done') || '[]'));
const seenToss = new Set(JSON.parse(localStorage.getItem('park:toss') || '[]'));
let bootstrapped = false;
/* 세리머니 큐: 동시 2마리까지, 나머지는 500ms 간격 대기(최대 3초) — 누락 없이 모두 재생 */
const celebQueue = [];
let celebTimer = null, celebLastStart = 0;
/* 지금 연출 중(또는 결승선 주행 대기 중)인 마리 수 */
function celebBusy(){
  return Object.values(scene.racers).filter(r => r.celebrateT != null || r.pendingCelebrate).length;
}
function pumpCelebration(){
  if (celebTimer || !celebQueue.length) return;
  const item = celebQueue[0];
  const wait = 500 - (Date.now() - celebLastStart);
  if (wait > 0){
    celebTimer = setTimeout(() => { celebTimer = null; pumpCelebration(); }, wait);
    return;
  }
  const stale = Date.now() - item.at > 3000;
  if (celebBusy() >= 2 && !stale){
    celebTimer = setTimeout(() => { celebTimer = null; pumpCelebration(); }, 250);
    return;
  }
  celebQueue.shift();
  celebLastStart = Date.now();
  scene.celebrate(item.key);
  if (celebQueue.length) setTimeout(pumpCelebration, 500);
}
function enqueueCelebration(name, at){
  const c = D.deriveCharacters().find(x => x.name === name);
  if (!c) return;
  celebQueue.push({ key: c.key, at: at || Date.now() });
  pumpCelebration();
}
function saveSeen(){
  try{
    localStorage.setItem('park:done', JSON.stringify([...seenDone].slice(-120)));
    localStorage.setItem('park:toss', JSON.stringify([...seenToss].slice(-120)));
  }catch(e){}
}
function processEvents(){
  const now = Date.now();
  const fresh = [];
  D.taskObjs().forEach(t => {
    if (t.status !== '완료' || !t.doneAt) return;
    const key = t.id + ':' + t.doneAt;
    if (seenDone.has(key)) return;
    seenDone.add(key);
    if (bootstrapped) fresh.push(t);
  });
  if (bootstrapped && fresh.length){
    fresh.forEach(t => enqueueCelebration(t.owner, t.doneAt || now));
  }
  D.handoffsList().forEach(h => {
    if (seenToss.has(h.id)) return;
    seenToss.add(h.id);
    if (!bootstrapped) return;
    if (now - (h.at || 0) > 20 * 60 * 1000) return;
    scene.playToss(h);
    ui.toast(`${h.from} → ${h.to} 업무 토스`);
  });
  saveSeen();
  bootstrapped = true;
  scheduleWeatherSoon();
}

/* ── 로그인 게이트 ── */
let auth = null;
function openGate(){
  els.gate.hidden = false;
  els.gateMsg.textContent = '';
}
function closeGate(){ els.gate.hidden = true; }
els.gateClose.addEventListener('click', closeGate);
els.gate.addEventListener('click', e => { if (e.target === els.gate) closeGate(); });
els.loginBtn.addEventListener('click', signIn);
els.loginChip.addEventListener('click', openGate);
const gear = document.getElementById('hudGear');
if (gear) gear.addEventListener('click', openGate);

function allowed(email){ return D.ALLOW_EMAILS.includes(String(email || '').toLowerCase()); }
function lockGate(msg){
  document.body.classList.add('locked');
  els.loginChip.hidden = false;
  if (msg) els.gateMsg.textContent = msg;
}
function unlock(){
  document.body.classList.remove('locked');
  els.loginChip.hidden = true;
  closeGate();
}

function initAuth(){
  if (!window.firebase || !window.firebase.auth){
    lockGate('로그인 모듈을 불러오지 못했어요. 새로고침해 주세요.');
    return;
  }
  D.initFirebase();
  auth = window.firebase.auth();
  auth.getRedirectResult().catch(() => {});
  auth.onAuthStateChanged(user => {
    if (user && allowed(user.email)){
      D.store.authEmail = user.email;
      D.store.me = '대표님';
      unlock();
      D.startLive();
      D.startPresence();
      setTimeout(() => { sync(); }, 600);
    } else {
      if (user && !allowed(user.email)){
        els.gateMsg.textContent = '접근 권한이 없는 계정입니다.';
        try{ auth.signOut(); }catch(e){}
      }
      D.store.authEmail = '';
      D.stopLive();
      lockGate();
    }
  });
}

async function signIn(){
  if (!auth){ els.gateMsg.textContent = '로그인 모듈을 불러오지 못했어요. 새로고침해 주세요.'; return; }
  els.gateMsg.textContent = '';
  els.loginBtn.disabled = true;
  const provider = new window.firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try{
    try{ await auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL); }catch(e){}
    await auth.signInWithPopup(provider);
  }catch(e){
    const c = (e && e.code) || '';
    if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment'){
      els.gateMsg.textContent = '로그인 화면으로 이동합니다…';
      try{ await auth.signInWithRedirect(provider); return; }catch(e2){}
    }
    els.gateMsg.textContent = c === 'auth/cancelled-popup-request' ? '' : '로그인하지 못했어요. (' + c + ')';
  }finally{ els.loginBtn.disabled = false; }
}

/* ── 파주 시간·날씨 → 3D 환경 ── */
const WX_API = 'https://api.open-meteo.com/v1/forecast?latitude=37.7599&longitude=126.7800' +
  '&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day&timezone=Asia%2FSeoul&forecast_days=1';
let wxAt = 0, wxTimer = null;
function applySky(extra = {}){
  const now = new Date();
  const phase = (HOUR_QS == null && TOD !== 'auto') ? TOD : null;
  scene.applyEnvironment({ hour: hourOverride, phase, now, ...extra });
}
async function loadWeather(){
  if (qs.get('wx') === 'clear'){ applySky({ code: 0, precip: 0, cloud: 22, temp: 8 }); return; }
  if (Date.now() - wxAt < 9 * 60 * 1000) return;
  wxAt = Date.now();
  try{
    const r = await fetch(WX_API, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const c = j.current || {};
    applySky({ code: Number(c.weather_code ?? 0), precip: Number(c.precipitation ?? 0), cloud: Number(c.cloud_cover ?? 30), temp: c.temperature_2m });
    els.conn.textContent = '';
  }catch(e){
    applySky();
  }
}
function scheduleWeatherSoon(){
  if (wxTimer) return;
  wxTimer = setTimeout(() => { wxTimer = null; loadWeather(); }, 1200);
}

/* ── 자동 업데이트 (version.json) ── */
async function checkVersion(){
  try{
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (j && j.v && j.v !== APP_VER){
      const key = 'parkReload:' + j.v;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      location.reload();
    }
  }catch(e){}
}
setInterval(checkVersion, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

/* ── 힌트 · 첫 화면 정리 ── */
setTimeout(() => els.hint && els.hint.classList.add('fade'), 9000);
window.addEventListener('pointerdown', () => els.hint && els.hint.classList.add('fade'), { once: true });

/* ── 데모 모드 ── */
if (DEMO){
  D.loadDemo();
  els.demoBadge.hidden = false;
  document.body.classList.add('demo');
  sync();
} else {
  initAuth();
}

/* 첫 상태(데이터 없거나 데모) */
sync();
applySky();
loadWeather();
setInterval(() => { if (document.hidden) return; loadWeather(); }, 10 * 60 * 1000);
/* 시간대가 바뀌면 하늘도 따라간다 (위젯 없이 환경만) */
setInterval(() => { if (!document.hidden) applySky(scene.envInfo ? { code: scene.envInfo.code, precip: scene.envInfo.precip, cloud: scene.envInfo.cloud, temp: scene.envInfo.temp } : {}); }, 60 * 1000);
/* 앱을 다시 열면 즉시 실제 시각으로 보정(백그라운드 탭에서 멈춰 있던 동안) */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) applySky(scene.envInfo ? { code: scene.envInfo.code, precip: scene.envInfo.precip, cloud: scene.envInfo.cloud, temp: scene.envInfo.temp } : {});
});

/* ── 검증·디버그용 읽기 전용 핸들 (화면 조작과 같은 함수만 노출) ── */
window.__park = {
  version: APP_VER,
  scene, ui, data: D,
  view: key => { scene.setView(key); },
  closeDrawer: () => { document.getElementById('drawer').hidden = true; document.body.classList.remove('has-drawer','drawer-open'); },
  labels: () => Object.fromEntries(Object.entries(scene.labelEls || {}).map(([k, el]) => [k, el.textContent.trim()])),
  openExtra: key => openExtra(key),
  weatherText: () => (document.getElementById('hudWx') || {}).textContent,
  autoToss: () => D.autoTossAllowed(),
  state: () => scene.getState(),
  framing: () => scene.facilityFraming(),
  facilityBoxes: () => scene.facilityBoxesInFrame(),
  envState: () => ({ ...scene.envInfo, phase: scene.phase, skyTop: '#' + scene.skyUniforms.topColor.value.getHexString(),
    skyHor: '#' + scene.skyUniforms.horizonColor.value.getHexString(), star: scene.skyUniforms.starI.value,
    sunI: scene.sun.intensity, moonI: scene.moon.intensity, exposure: scene.renderer.toneMappingExposure,
    lamps: scene.env ? scene.env.lamps : null }),
  setHour: (h) => { hourOverride = Number(h); applySky(scene.envInfo ? { code: scene.envInfo.code, precip: scene.envInfo.precip, cloud: scene.envInfo.cloud, temp: scene.envInfo.temp } : {}); },
  fps: (ms = 1500) => new Promise(res => { let n = 0; const t0 = performance.now(); const loop = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else res(Math.round(n / ((performance.now() - t0) / 1000))); }; requestAnimationFrame(loop); }),
  uiState: () => ({ mode: D.store.mode, locked: document.body.classList.contains('locked'), drawer: !document.getElementById('drawer').hidden, view: ui.view }),
  focusFacility: key => ui.openFacility(key),
  focusChar: key => ui.openChar(key),
  reset: () => ui.close(),
  celebrate: key => scene.celebrate(key),
  celebrateQueue: () => ({ queued: celebQueue.map(q => q.key), running: celebBusy() }),
  screenOf: (kind, key) => scene.screenOf(kind, key),
  labelScreen: key => {
    const lb = scene.labels && scene.labels[key];
    if (!lb) return null;
    const v = lb.position.clone().project(scene.camera);
    const rect = scene.canvas.getBoundingClientRect();
    return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height };
  },
  demoToss: async () => {
    const c = D.deriveCharacters().find(x => x.task && x.task.status === '진행중');
    const to = D.pickReceiver(c.name);
    return D.tossTask({ from: c.name, to: to.name, taskId: c.task.id, title: c.task.title, progress: c.progress, reason: '데모 인계', persist: false });
  }
};
