/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v12a 하이브리드 시작점
   실사 플레이트(L0) + 투명 WebGL 말 스프라이트(L2) + DOM 라벨/히트박스(L3)
   — 비서 8인(v14: 닷·궁디 포함)도 명단(D.CHARS)에서 그대로 들어온다.
   로그인 게이트·데모 모드·실시간 데이터 계약은 v11 그대로 유지한다.
   ───────────────────────────────────────────────────────────── */
import * as D from './park-data.js?v=24';
import { HybridScene } from './park-hybrid.js?v=24';
import { pickHorseAngle, pickAngleStable, pickCourseAngle, ANGLES as HORSE_ANGLES, horseImage, spriteWidthForCell, spriteMetrics, spriteWidth, portraitFile, idleFile, HORSE_ID, IDLE_HEAD, HEAD_DIR, specFor, imageLoadStats } from './park12-horse.js?v=24';
import { ParkUI } from './park-ui.js?v=24';
import * as CL from './collab.js?v=24';
import { BlogPrepView } from './blog-prep-view.js?v=24';
import { laneOffsets, courseLaneOffsets, STABLE_STALLS, stableOnFor, COURSE_TUNE, COURSE_FORMATION,
  courseRows, courseFrontLanes, courseBackLanes } from './park12-data.js?v=24';

const APP_VER = '24';
const qs = new URLSearchParams(location.search);
const DEMO = qs.get('demo') === '1';
const TOD = qs.get('tod') || 'auto';
const HOUR_QS = qs.has('hour') ? (Number(qs.get('hour')) || 0) + (Number(qs.get('minute')) || 0) / 60 : null;
let hourOverride = HOUR_QS;

const $ = id => document.getElementById(id);
const els = {
  loginChip: $('loginChip'), loginBtn: $('googleLogin'), gate: $('gate'), gateClose: $('gateClose'),
  gateMsg: $('gateMsg'), demoBadge: $('demoBadge'), hint: $('hint'), conn: $('connNote'),
  stage: $('stage'), labels: $('flabels'), hits: $('hits'), iview: $('iview'), ivstage: $('ivstage'),
  backdrop: $('backdrop'), mainPlates: $('mainPlates'), interiorPlate: $('interiorPlate')
};

/* ── 히어로 플레이트 3장 (낮·노을·밤 크로스페이드) ────────────────────────
   v15 경량화: 메인 L0 는 3D 대신 **달리는 말 1~2마리가 들어간 정적 이미지**를 쓴다.
   (합성: tools/bake_hero_v15.py — v13 공식 시트 프레임을 항공 플레이트에 얹었다.)
   · 지금 시간대 한 장만 먼저 받고, 나머지 두 장은 첫 화면이 뜬 뒤 유휴 시간에 받는다.
   · 이미지 1장 약 240~330KB — 예전 상시 3D(말 시트 170MB대)와 비교할 수 없는 무게다. */
const PLATES = {
  day: 'assets/plates/hero-day.webp',
  golden: 'assets/plates/hero-golden.webp',
  night: 'assets/plates/hero-night.webp'
};
const plateEls = {};
Object.entries(PLATES).forEach(([k, src]) => {
  const img = document.createElement('img');
  img.className = 'plate';
  img.dataset.tod = k;
  img.dataset.src = src;       /* 실제 src 는 setPlate 가 그 시간대에 걸어 준다 */
  img.alt = '';
  img.decoding = 'async';
  els.mainPlates.appendChild(img);
  plateEls[k] = img;
});
plateEls.golden.classList.add('on');
els.backdrop.style.backgroundImage = "url('assets/plates/blur-golden.webp')";
/* 나머지 시간대 플레이트는 첫 그림 뒤에 한 장씩만 미리 받아 둔다 */
function preloadOtherPlates(){
  const rest = Object.entries(plateEls).filter(([, el]) => !el.getAttribute('src'));
  if (!rest.length) return;
  const el = rest[0][1];
  el.addEventListener('load', () => setTimeout(preloadOtherPlates, 400), { once: true });
  el.addEventListener('error', () => setTimeout(preloadOtherPlates, 900), { once: true });
  el.src = el.dataset.src;
}

/* ── 씬 ── */
const scene = new HybridScene($('park'), {
  stage: els.stage, labels: els.labels, hits: els.hits, iview: els.iview, ivstage: $('ivstage'),
  ground: $('ground'), backdrop: els.backdrop
});
scene.plateEls = plateEls;
scene.mainPlatesEl = els.mainPlates;
scene.interiorPlateEl = els.interiorPlate;
scene.ivStageEl = $('ivstage');
await scene.init();
/* v17-QA P2-A: 운영본부 하단 LIVE 바와 상단 건수가 같은 출처를 쓰도록 hq 카운트를 넘긴다.
   상단(.cl-counters)은 협업 스레드 상태(taskState) 기준 — LIVE 바도 같은 값을 쓴다. */
scene.setDataHook(() => ({ chars: D.deriveCharacters(), tasks: D.taskView(), messages: D.messagesView(), handoffs: D.handoffsList(), hq: CL.hqCounts() }));
scene.addCharacters(D.CHARS);
scene.start();          /* v15: 상시 루프 없음 — 정적 L0 자리(라벨·히트박스)만 한 번 잡는다 */
const bootPlate = plateEls[scene.tod] || plateEls.golden;
/* 다른 시간대 2장은 첫 화면 정착 뒤(20초)에 한 장씩 받는다 — 첫 진입 전송량을 지키면서
   시간대 크로스페이드도 미리 준비한다. */
const kickPreload = () => setTimeout(() => (window.requestIdleCallback || ((f) => setTimeout(f, 200)))(preloadOtherPlates, { timeout: 6000 }), 20000);
if (bootPlate && bootPlate.complete && bootPlate.naturalWidth) kickPreload();
else if (bootPlate) bootPlate.addEventListener('load', kickPreload, { once: true });
else kickPreload();

const initialView = qs.get('view');
if (initialView && initialView !== 'main') scene.setView(initialView, { instant: true });

/* ── UI(드로어·회의실·지시) ── */
const ui = new ParkUI({ scene, onLogin: () => openGate() });

/* 운영본부 — 모니터를 누르면 그 비서의 지시 화면(드로어)이 열린다(v14).
   모니터는 내부 뷰(#iview)에 그려지므로 드로어 핸들러와 별개로 위임한다. */
$('iview').addEventListener('click', e => {
  const st = e.target.closest('.stall[data-char]');
  if (st){ e.preventDefault(); openStableChar(st); return; }
  const b = e.target.closest('.mon12[data-char]');
  if (!b) return;
  e.preventDefault();
  ui.focusMonitor(b.dataset.char);
});
$('iview').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const b = e.target.closest('.mon12[data-char]');
  if (!b) return;
  e.preventDefault();
  ui.focusMonitor(b.dataset.char);
});

/* v13g 마구간 — 마방의 말을 누르면 그 말의 상세 카드가 열린다(마구간 화면에 머문 채로).
   히트박스는 패치의 place.uvPct 상자 그대로다. */
function openStableChar(el){
  const key = el && el.dataset && el.dataset.char;
  if (!key) return false;
  ui.openChar(key, { stay: true });
  return true;
}
$('ivstage').addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.stallh[data-char]');
  if (b) openStableChar(b);
});

/* Issue #5 — 블로그 발행 준비 화면. 드로어를 다시 열 때마다 새로 만들지 않고
   마지막 화면을 그대로 쓰되, 데이터는 열 때 한 번씩 다시 읽는다(시트 갱신 반영).
   v23 — 발행완료/예약저장/숨기기 체크는 로그인 상태에서 RTDB `/secure/blogPrepState`,
   비로그인·데모는 localStorage 에 남긴다(상태 저장 경로는 park-data 의 DB 주소를 쓴다). */
let blogPrep = null, blogPrepHost = null;
function ensureBlogPrep(host){
  if (!blogPrep || blogPrepHost !== host){
    if (blogPrep) blogPrep.destroy();
    blogPrep = new BlogPrepView({
      host,
      toast: msg => ui.toast(msg),
      deps: {
        stateRoot: D.DB_URL + '/' + D.SECURE_ROOT + '/blogPrepState',
        statePath: D.SECURE_ROOT + '/blogPrepState',
        idToken: D.idToken
      }
    });
    blogPrepHost = host;
    if (window.__park) window.__park.blogPrep = blogPrep;
    blogPrep.load();
  } else {
    blogPrep.load();
  }
  return blogPrep;
}

/* 관리센터·기록실은 v11 과 동일한 드로어 미리보기를 유지한다 */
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
  $('dKicker').textContent = EXTRA[key].kicker;
  $('dTitle').textContent = EXTRA[key].title;
  const body = $('dBody');
  if (key === 'manage'){
    /* Issue #5 — 관리센터 블로그 영역에 '발행 준비' 탭을 붙인다(기존 6영역 미리보기는 그대로). */
    body.innerHTML = `<div class="bp-tabs" role="tablist" aria-label="관리센터 화면">
        <button type="button" class="bp-tab on" role="tab" aria-selected="true" data-bp-tab="overview">영역 미리보기</button>
        <button type="button" class="bp-tab" role="tab" aria-selected="false" data-bp-tab="blog">블로그 발행 준비</button>
      </div>
      <div class="bp-pane" id="bpPane" role="tabpanel" aria-label="블로그 발행 준비" hidden></div>
      <div id="bpOverview">
        <p class="p-desc">매장·인사·콘텐츠·자산·생활·목표 6개 영역을 한눈에 보는 미리보기입니다.</p>
        <div class="xgrid">${MANAGE_MENUS.map(m => `<div class="xcard"${m.t === '콘텐츠' ? ' data-bp-goto="blog" role="button" tabindex="0" style="cursor:pointer"' : ''}><b>${m.t}</b><span>${m.v}</span><i>${m.s}${m.t === '콘텐츠' ? ' · 발행 준비 열기 →' : ''}</i></div>`).join('')}</div>
        <p class="p-note">가상 데이터 미리보기입니다. 실제 기록과 연결되기 전까지는 수치가 변하지 않습니다. ‘콘텐츠’ 카드를 누르면 발행 준비 화면이 열립니다.</p>
      </div>`;
    const pane = body.querySelector('#bpPane');
    const overview = body.querySelector('#bpOverview');
    const tabs = [...body.querySelectorAll('[data-bp-tab]')];
    const showTab = name => {
      tabs.forEach(t => { const on = t.dataset.bpTab === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); });
      overview.hidden = name !== 'overview';
      pane.hidden = name !== 'blog';
      if (name === 'blog') ensureBlogPrep(pane);
    };
    tabs.forEach(t => t.addEventListener('click', () => showTab(t.dataset.bpTab)));
    const goto = body.querySelector('[data-bp-goto="blog"]');
    if (goto){
      goto.addEventListener('click', () => showTab('blog'));
      goto.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); showTab('blog'); } });
    }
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
  /* 모바일은 실사 먼저 + 하단 축소 바, PC는 드로어 — 판단은 ParkUI 가 한다 */
  ui.lastFacilityKey = key;
  ui.presentView();
}
const _openFacility = ui.openFacility.bind(ui);
ui.openFacility = key => {
  if (EXTRA[key]){ openExtra(key); return; }
  _openFacility(key);
  const t = { course: ['RACE COURSE', '경마장'], stable: ['STABLE', '마구간'], hq: ['OPERATIONS', '운영본부'], club: ['CLUBHOUSE', '클럽하우스'] }[key];
  if (t){
    $('dKicker').textContent = t[0];
    $('dTitle').textContent = t[1];
  }
};
/* 내부 뷰 채팅(클럽하우스) 전송 */
scene.onInteriorSend = form => {
  const input = form.querySelector('input[name="text"]');
  const text = String(input && input.value || '').trim();
  if (!text) return;
  if (D.store.mode === 'demo'){ ui.toast('데모 모드에서는 저장되지 않습니다'); return; }
  D.sendMessage(text, []).then(() => {
    input.value = '';
    ui.toast('회의실로 보냈습니다');
  }).catch(() => ui.toast('보내지 못했습니다 · 연결을 확인해 주세요'));
};

/* ── 상태 반영 ── */
function sync(){
  scene.applyStates(D.deriveCharacters());
  if (ui && ui.view && ui.view.type === 'char') scene.setSelected(ui.view.key);
  scene.refreshInterior();
}
D.on('data', () => { sync(); processEvents(); scheduleWeatherSoon(); });
D.on('mode', () => { sync(); });

/* ── 이벤트 중복 방지(새로고침·재접속) ── */
const seenDone = new Set(JSON.parse(localStorage.getItem('park:done') || '[]'));
const seenToss = new Set(JSON.parse(localStorage.getItem('park:toss') || '[]'));
let bootstrapped = false;
const celebQueue = [];
let celebTimer = null, celebLastStart = 0;
function pumpCelebration(){
  if (celebTimer || !celebQueue.length) return;
  const wait = 500 - (Date.now() - celebLastStart);
  if (wait > 0){ celebTimer = setTimeout(() => { celebTimer = null; pumpCelebration(); }, wait); return; }
  const item = celebQueue.shift();
  celebLastStart = Date.now();
  scene.celebrate(item.key);
  if (celebQueue.length) setTimeout(pumpCelebration, 500);
}
function enqueueCelebration(name){
  const c = D.deriveCharacters().find(x => x.name === name);
  if (!c) return;
  celebQueue.push({ key: c.key });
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
  if (bootstrapped) fresh.forEach(t => enqueueCelebration(t.owner));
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
}

/* ── v19 — 로그인 전용 노드의 블로그 연동 주소 ──────────────────────────
   블로그 발행 준비 화면(blog-prep-view.js)이 저장소의 공개 설정 파일보다 먼저 이 헬퍼를
   부른다. /secure 는 RTDB 규칙상 auth != null 전용이므로, 구글 로그인 상태에서만 주소가
   돌아오고 비로그인(401)·오프라인·값 없음은 빈 문자열 → 화면은 '연동 대기'로 폴백한다.
   (레거시 대시보드 public/assets/app.js 의 같은 이름 헬퍼와 계약이 같다.) */
window.pickleEndpointFromSecure = async () => {
  try {
    const tok = await D.idToken();
    /* v20 P2-A: 비로그인 상태에서는 /secure 가 401 이다 — 익명 요청을 보내지 않고 바로 빈 값.
       (관리센터 → 블로그 발행 준비를 로그인 없이 열 때 콘솔에 401 이 남던 것을 없앤다.) */
    if (!tok) return '';
    const r = await fetch(D.DB_URL + '/' + D.SECURE_ROOT + '/blogPrepConfig.json' + (tok ? '?auth=' + encodeURIComponent(tok) : ''), { cache: 'no-store' });
    if (!r.ok) return '';
    const j = await r.json() || {};
    return String(j.endpoint || '').trim();
  } catch (e) { return ''; }
};

/* ── 로그인 게이트 ── */
let auth = null;
function openGate(){ els.gate.hidden = false; els.gateMsg.textContent = ''; }
function closeGate(){ els.gate.hidden = true; }
els.gateClose.addEventListener('click', closeGate);
els.gate.addEventListener('click', e => { if (e.target === els.gate) closeGate(); });
els.loginBtn.addEventListener('click', signIn);
els.loginChip.addEventListener('click', openGate);
const gear = $('hudGear');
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
      setTimeout(sync, 600);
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

/* ── 파주 시간·날씨 → 플레이트·조명 ── */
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
  }catch(e){
    applySky();
  }
}
function scheduleWeatherSoon(){
  if (wxTimer) return;
  wxTimer = setTimeout(() => { wxTimer = null; loadWeather(); }, 1200);
}

/* ── HUD 시계·날씨 ── */
function hudTick(){
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  const el = $('hudDate');
  if (el) el.textContent = `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}(${wd}) ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const t = scene.envInfo ? scene.envInfo.temp : null;
  const w = $('hudWx');
  if (w){
    const p = scene.envInfo || {};
    const icon = p.snow ? '❄︎' : p.rain ? '☂︎' : (p.tod === 'night' ? '☾' : (p.cloud > 65 ? '☁︎' : '☀︎'));
    w.textContent = `${icon} 파주 ${t == null || isNaN(t) ? '—' : Math.round(t)}°C`;
  }
  setTimeout(hudTick, 20000);
}
hudTick();

/* ── 자동 업데이트 ── */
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

/* ── 힌트 ── */
setTimeout(() => els.hint && els.hint.classList.add('fade'), 9000);
window.addEventListener('pointerdown', () => els.hint && els.hint.classList.add('fade'), { once: true });

/* ── 데모 ── */
if (DEMO){
  D.loadDemo();
  els.demoBadge.hidden = false;
  document.body.classList.add('demo');
  sync();
} else {
  initAuth();
}

sync();
applySky();
loadWeather();
setInterval(() => { if (!document.hidden) loadWeather(); }, 10 * 60 * 1000);
/* 시간대가 바뀌면 플레이트도 따라간다 */
setInterval(() => {
  if (document.hidden) return;
  const p = scene.envInfo || {};
  applySky({ code: p.code, precip: p.precip, cloud: p.cloud, temp: p.temp });
}, 60 * 1000);

/* ── 검증·디버그용 읽기 전용 핸들 ── */
window.__park = {
  version: APP_VER,
  /* v15: 첫 화면(L0 정적) 준비 완료 — 테스트 대기 조건.
     frames 는 경마장 상세에서만 증가한다(상시 루프 제거). */
  ready: true,
  /* v15 경량화 진단 — 3D 엔진이 언제 세워졌는지 */
  gl: () => ({ ready: !!scene.glReady, loop: !!scene._loop, failed: !!scene.glFailed, frames: scene.frames }),
  scene, ui, data: D,
  view: key => scene.setView(key),
  labels: () => Object.fromEntries(scene.labels.map(l => [l.key, l.text])),
  weatherText: () => ($('hudWx') || {}).textContent,
  state: () => scene.getState(),
  /* v12d/e 검증용: 각도 선택 순수 함수(8각도·코스 전용)와 스프라이트 프리로드 */
  angleFor: (phiDeg) => pickHorseAngle(phiDeg),
  angleStable: (phiDeg, prev) => pickAngleStable(phiDeg, prev),
  angleCourse: (phiDeg, prev) => pickCourseAngle(phiDeg, prev),
  preloadAngles: () => Promise.all(HORSE_ANGLES.flatMap(a =>
    D.CHARS.map(c => c.key).map(k => new Promise(res => {
      const im = horseImage(k, a);
      if (im.complete && im.naturalWidth) return res({ k, a, ok: true, w: im.naturalWidth });
      im.addEventListener('load', () => res({ k, a, ok: im.naturalWidth > 0, w: im.naturalWidth }), { once: true });
      im.addEventListener('error', () => res({ k, a, ok: false }), { once: true });
    })))),
  angleAssets: () => HORSE_ANGLES.slice(),
  /* v13-QA P1-2: 시트 로더 상태(첫 화면에 몇 장을 받았는지) */
  loadStats: () => imageLoadStats(),
  /* Issue #5 검증용 — 인원수에서 파생되는 레인(순수 함수)·명단·멘션 파서 */
  lanes: (n) => laneOffsets(Number(n) || D.CHARS.length),
  courseLanes: (n) => courseLaneOffsets(Number(n) || D.CHARS.length),
  /* v13-QA P1-3/P1-B: 코스 근경 레인·크기 튜닝값(회귀 검증용) — 실제로 지금 적용되는 값(compact 분기 포함) */
  courseTuning: () => { const compact = window.innerWidth <= 860;
    const t = compact ? COURSE_TUNE.compact : COURSE_TUNE.pc;
    const f = compact ? COURSE_FORMATION.compact : COURSE_FORMATION.pc;
    return { lanePitch: t.lanePitch, sizeK: t.sizeK, compact,
             maxFront: f.maxFront, rowGap: f.rowGap, deepExtra: f.deepExtra, deepNudge: f.deepNudge }; },
  /* v13i 검증용 — 인원수별 코스 대형 배치(줄 나누기·레인)를 그대로 돌려준다 */
  coursePackPlan: (n) => { const compact = window.innerWidth <= 860;
    const f = compact ? COURSE_FORMATION.compact : COURSE_FORMATION.pc;
    const rows = courseRows(Number(n) || 1, f.maxFront);
    return { maxFront: f.maxFront, rows, lanes: rows.map((c, i) => (i === 0 ? courseFrontLanes(c) : courseBackLanes(rows[0] ? courseFrontLanes(rows[0]) : [0], c))) }; },
  /* v13j 검증용 — 오른쪽 흰 목책(몸통 아래 기준) 클램프 값과 지금 대형의 말별 자리 */
  courseFence: (v, ppm) => scene.courseFence ? scene.courseFence(Number(v), ppm == null ? null : Number(ppm)) : null,
  /* v13l 검증용 — 실루엣 전 높이 기준 중심 상한 · 흰 목책 윗선 x */
  courseFenceCenter: (v, ppm) => scene.courseFenceCenter ? scene.courseFenceCenter(Number(v), ppm == null ? null : Number(ppm)) : null,
  railX: (v) => scene.courseRailX ? scene.courseRailX(Number(v)) : null,
  courseSlots: () => Object.fromEntries(Array.from((scene._pack && scene._pack.map) || new Map())
    .map(([k, s]) => [k, { row: s.row, lane: s.lane, v: Math.round(s.v), u: Math.round(s.u), sep: Math.round(s.sep), deep: !!s.deep }])),
  chars: () => D.CHARS.map(c => ({ key: c.key, name: c.name, no: c.no, division: c.division || '', role: c.role, worksWith: c.worksWith || [], dispatch: c.dispatch || null })),
  mentions: (t) => D.parseMentions(t),
  mentionTargets: (t) => D.mentionTargets(t),
  /* Issue #4 검증용 — 8인 명단·메시지별 수신 확인·확인 이벤트 helper */
  roster: () => D.MENTION_ROSTER.map(c => ({ key:c.key, name:c.name, no:c.no, role:c.role, ackLinked:c.ackLinked !== false })),
  messageTargets: id => D.messageTargets((D.S.messages || {})[id]),
  receipt: id => D.receiptOf((D.S.messages || {})[id]),
  ack: (id, who, state, meta) => D.recordAck(id, who, state, meta || {}),
  /* Issue #6 연계 — 닷 업무 고유 ID·중복 방지(순수 함수) */
  dotTaskId: (o) => D.dotTaskId(o || {}),
  dotDedupe: (l) => D.dotDedupe(l),
  dotDispatch: () => D.DOT_DISPATCH,
  /* v12f: 시트 규격(셀·프레임·px/m)·DPR 스프라이트 레이어 진단 */
  sheet: () => scene.sheetDebug(),
  /* v12f: 512·1024 셀에서 화면 폭이 동일한지 검증하는 순수 식 */
  spriteWidthCell: (cellPx, ppm, metaPpm, refPx) => spriteWidthForCell(cellPx, ppm, metaPpm, refPx),
  spriteMetrics: (key, angle) => { const m = spriteMetrics(key, angle);
    return { cellW: m.cell.w, cellH: m.cell.h, frames: m.cell.frames, measured: m.cell.measured,
      refW: m.refW, ppm: m.spec.ppm, ppmCell: m.ppmCell, hiRes: m.hiRes, wAt187: spriteWidth(key, angle, 187) }; },
  /* v13: 공식 에셋 경로·마구간 마방·8각도 머리 극성(검증용) */
  sheetSrc: (key, angle) => horseImage(key, angle).src.split('/').slice(-3).join('/'),
  idleSrc: key => idleFile(key),
  portraitSrc: (key, front) => portraitFile(key, front),
  horseId: key => HORSE_ID[key] || null,
  specOf: (key, angle) => { const s = specFor(key, angle); return { ppm: s.ppm, anchor: s.anchor, azimuth: s.azimuth }; },
  /* v13g 마구간 — 7마방 패치 좌표·ON/OFF 규칙(검증용) */
  stableStalls: () => STABLE_STALLS.map(s => ({ ...s })),
  stableOnFor: (status, demo) => stableOnFor(status, !!demo),
  stableShown: () => [...document.querySelectorAll('#ivstage .stallh')].map(e => e.dataset.char),
  /* QA·시연용 강제 ON(없으면 상태·데모 규칙). null 로 되돌린다. */
  stableON: keys => { scene.stableON = (keys && keys.length) ? keys.slice() : null; scene.refreshInterior(); return scene.stableON; },
  idleHead: () => ({ ...IDLE_HEAD }),
  headDir: () => ({ ...HEAD_DIR }),
  framing: () => scene.facilityFraming(),
  facilityBoxes: () => scene.facilityBoxesInFrame(),
  envState: () => ({ ...scene.envInfo, tod: scene.tod, exposure: scene.renderer.toneMappingExposure,
    sunI: scene.sun.intensity, hemiI: scene.hemi.intensity }),
  setHour: h => { hourOverride = Number(h); applySky({ code: (scene.envInfo || {}).code, precip: (scene.envInfo || {}).precip, cloud: (scene.envInfo || {}).cloud, temp: (scene.envInfo || {}).temp }); },
  setTod: t => { scene.setPlate(t); scene.tod = t; },
  fps: (ms = 1500) => new Promise(res => { let n = 0; const t0 = performance.now(); const loop = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else res(Math.round(n / ((performance.now() - t0) / 1000))); }; requestAnimationFrame(loop); }),
  uiState: () => ({ mode: D.store.mode, locked: document.body.classList.contains('locked'), drawer: !$('drawer').hidden, view: ui.view }),
  focusFacility: key => ui.openFacility(key),
  focusChar: key => ui.openChar(key),
  reset: () => ui.close(),
  celebrate: key => scene.celebrate(key),
  screenOf: (kind, key) => scene.screenOf(kind, key),
  openExtra: key => openExtra(key),
  demoToss: async () => {
    const c = D.deriveCharacters().find(x => x.task && x.task.status === '진행중');
    if (!c) return null;
    const to = D.pickReceiver(c.name);
    return D.tossTask({ from: c.name, to: to.name, taskId: c.task.id, title: c.task.title, progress: c.progress, reason: '데모 인계', persist: false });
  }
};
