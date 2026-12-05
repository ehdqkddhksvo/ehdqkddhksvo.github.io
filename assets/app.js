
/* ─────────────────────────────────────────────────────────────
   대표님 비서실 · 데이터 층
   Firebase Realtime Database (REST .json 으로 다른 피클도 접근 가능)
   ※ DB는 대표님 구글 계정 + office-bot 계정만 읽고 쓸 수 있습니다.
     워크스페이스에서는 ./office-db.sh get|put|patch|post /office/....json
   ───────────────────────────────────────────────────────────── */
const DB_URL = 'https://yeeun-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
const ROOT = 'office';
const SECURE_ROOT = 'secure';   /* 업무 대시보드(리뷰·쇼츠·발행·수익·키워드)는 로그인 필수 노드 */
const PATHS = ['assistants','messages','tasks','notes','limits','presence','meta','handover','changelog','collab'];
  /* collab = 협업/회의 상태(오피스 3D 씬 연동: office/collab) */

const FIREBASE_CFG = {
  apiKey: 'AIzaSyBNpqJoYUod3dEVKM_hRohbserqNHcXRy4',
  authDomain: 'yeeun-pickle-office.firebaseapp.com',
  databaseURL: DB_URL,
  projectId: 'yeeun-pickle-office',
  messagingSenderId: '815672913889'
};
const ALLOW_EMAILS = [
  'ehdqkddhksvo@gmail.com',   /* 최예은 (대표) */
  'sar0608zzz@gmail.com',     /* 아라 @ala90 */
  'shinay0520@gmail.com'      /* 아영 @ayeong99 */
];

const S = {assistants:{}, messages:{}, tasks:{}, notes:{}, limits:{}, presence:{}, meta:{}, dashboard:{}, collab:null};
const PREVIEW_ASSIST = [{name:'포포'},{name:'슈슈'},{name:'슈디'},{name:'피티'},{name:'페페'},{name:'코코볼'},{name:'닷'},{name:'궁디'}];
let db = null, auth = null, useSDK = false, connected = false, lastPollOk = false;
let pollTimer = null, beatTimer = null, started = false, secureTimer = null;
/* v9k(지시 -mx34il2ytccpl "오피스 화면 업데이트 안되는데 자동 업데이트되게 수정해"):
   배포 후 자동 갱신용 상태 — 마지막 데이터 반영 시각·버전 감시 타이머 */
let lastRootAt = 0, verTimer = null, dataWatchTimer = null, verPending = '';
async function authQs(){
  try{
    const u = auth && auth.currentUser;
    if (!u) return '';
    const t = await u.getIdToken();
    return '?auth=' + encodeURIComponent(t);
  }catch(e){ return ''; }
}

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nowMs = () => Date.now();
const newId = () => '-' + nowMs().toString(36) + Math.random().toString(36).slice(2,7);
const num = v => (v === 0 || v) ? String(v) : '—';

function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(()=>t.classList.remove('show'), 1900); }
function timeAgo(ms){
  if(!ms) return '';
  const d = Math.max(0, nowMs() - Number(ms)), m = Math.floor(d/60000);
  if(m < 1) return '방금';
  if(m < 60) return m + '분 전';
  const h = Math.floor(m/60); if(h < 24) return h + '시간 전';
  return Math.floor(h/24) + '일 전';
}
function hhmm(ms){
  if(!ms) return '';
  const d = new Date(Number(ms));
  return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
}

/* ── 내 이름 ── */
let me = localStorage.getItem('pickleOfficeMe') || '대표님';
function setMe(v){
  me = (v || '').trim() || '대표님';
  localStorage.setItem('pickleOfficeMe', me);
  $('#meInput').value = me;
  beat();
}

/* ── 연결 ── */
function setConn(ok){
  connected = ok;
  const b = $('#connBadge');
  b.classList.toggle('off', !ok);
  b.innerHTML = ok ? '<span class="dot"></span>실시간' : '<span class="dot" style="background:#e7a13c"></span>연결 중';
  $('#footInfo').innerHTML = 'DB <code>' + esc(DB_URL.replace(/^https:\/\//,'')) + '</code> · ' + (useSDK ? 'Realtime SDK' : 'REST 폴링') + (ok ? ' · 연결됨' : ' · 끊김');
}

function applyRoot(val){
  const root = val || {};
  lastRootAt = Date.now();
  PATHS.forEach(p => { S[p] = root[p] || {}; });
  renderAll();
}

function init(){
  if (window.firebase && firebase.database){
    try{
      db = (firebase.apps && firebase.apps.length) ? firebase.apps[0].database() : firebase.database();
      useSDK = true;
      db.ref('.info/connected').on('value', s => setConn(!!s.val()));
      db.ref(ROOT).on('value', s => applyRoot(s.val()), err => { console.warn(err); startPolling(); });
      /* v9k: 구독이 조용히 실패해 첫 데이터가 안 오면 8초 뒤 REST 폴링으로 따라잡는다 */
      setTimeout(() => { if (started && !lastRootAt) startPolling(); }, 8000);
      /* 업무 대시보드: 로그인한 대표님만 읽을 수 있는 /secure 노드 */
      db.ref(SECURE_ROOT + '/dashboard').on('value', s => {
        S.dashboard = s.val() || {};
        try{ renderReviews(); renderShorts(); renderDash(); renderDesks(); }catch(e){}
      }, err => { console.warn('secure', err); loadSecure(); });
      setTimeout(seedIfEmpty, 1200);
      return;
    }catch(e){ console.warn('SDK init failed', e); }
  }
  startPolling();
}

/* 로그인 상태에서만 읽는 보안 대시보드 (REST 폴백 포함) */
async function loadSecure(){
  if (!auth || !auth.currentUser) return;
  if (useSDK && db){
    try{
      const s = await db.ref(SECURE_ROOT + '/dashboard').once('value');
      S.dashboard = s.val() || {};
      renderReviews(); renderShorts(); renderDash(); renderDesks();
      return;
    }catch(e){ console.warn('secure sdk', e && e.message); }
  }
  try{
    const r = await fetch(DB_URL + '/' + SECURE_ROOT + '/dashboard.json' + await authQs(), {cache:'no-store'});
    if(!r.ok) throw new Error(r.status);
    S.dashboard = (await r.json()) || {};
    renderReviews(); renderShorts(); renderDash(); renderDesks();
  }catch(e){ console.warn('secure rest', e && e.message); }
}

/* v19 — 블로그 발행 준비 화면의 연동 주소를 **로그인한 사람에게만** 내려 주는 노드에서 읽는다.
   (/secure 는 RTDB 규칙상 auth != null 전용.) 비로그인·401·오프라인이면 빈 문자열을 돌려주고
   호출부(blog-prep-view.js)는 '연동 대기'로 안전하게 폴백한다. 주소는 저장소에 두지 않는다. */
window.pickleEndpointFromSecure = async () => {
  try {
    const r = await fetch(DB_URL + '/' + SECURE_ROOT + '/blogPrepConfig.json' + await authQs(), { cache: 'no-store' });
    if (!r.ok) return '';
    const j = await r.json() || {};
    return String(j.endpoint || '').trim();
  } catch (e) { return ''; }
};

function startPolling(){
  if (pollTimer) return;
  useSDK = false;
  setConn(false);
  const tick = async () => {
    try{
      const r = await fetch(DB_URL + '/' + ROOT + '.json' + await authQs(), {cache:'no-store'});
      if(!r.ok) throw new Error(r.status);
      const v = await r.json();
      applyRoot(v);
      lastPollOk = true; setConn(true);
      seedIfEmpty();
    }catch(e){ lastPollOk = false; setConn(false); }
  };
  tick();
  pollTimer = setInterval(tick, 3000);
}

/* ── 쓰기 ── */
async function write(path, val){
  const full = ROOT + '/' + path;
  if (useSDK && db){ await db.ref(full).set(val); return; }
  const r = await fetch(DB_URL + '/' + full + '.json' + await authQs(), {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify(val)});
  if(!r.ok) throw new Error('write ' + r.status);
}
async function patch(path, val){
  const full = ROOT + '/' + path;
  if (useSDK && db){ await db.ref(full).update(val); return; }
  const r = await fetch(DB_URL + '/' + full + '.json' + await authQs(), {method:'PATCH', headers:{'Content-Type':'application/json'}, body: JSON.stringify(val)});
  if(!r.ok) throw new Error('patch ' + r.status);
}
async function remove(path){
  const full = ROOT + '/' + path;
  if (useSDK && db){ await db.ref(full).remove(); return; }
  const r = await fetch(DB_URL + '/' + full + '.json' + await authQs(), {method:'DELETE'});
  if(!r.ok) throw new Error('delete ' + r.status);
}
/* /secure 노드 쓰기 (로그인 토큰 필요) */
async function patchSec(path, val){
  const full = SECURE_ROOT + '/' + path;
  if (useSDK && db){ await db.ref(full).update(val); return; }
  const r = await fetch(DB_URL + '/' + full + '.json' + await authQs(), {method:'PATCH', headers:{'Content-Type':'application/json'}, body: JSON.stringify(val)});
  if(!r.ok) throw new Error('patch ' + r.status);
}
async function putSec(path, val){
  const full = SECURE_ROOT + '/' + path;
  if (useSDK && db){ await db.ref(full).set(val); return; }
  const r = await fetch(DB_URL + '/' + full + '.json' + await authQs(), {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify(val)});
  if(!r.ok) throw new Error('put ' + r.status);
}
async function delSec(path){
  const full = SECURE_ROOT + '/' + path;
  if (useSDK && db){ await db.ref(full).remove(); return; }
  const r = await fetch(DB_URL + '/' + full + '.json' + await authQs(), {method:'DELETE'});
  if(!r.ok) throw new Error('delete ' + r.status);
}

/* ── 첫 시드 (이미 채워진 DB에는 아무 일도 하지 않음) ── */
let seeded = false;
async function seedIfEmpty(){
  if (seeded) return;
  if (S.meta && S.meta.seeded) { seeded = true; return; }
  await write('meta/seededAt', nowMs());
  seeded = true;
  if (S.meta && S.meta.seeded) return;
  const t = nowMs();
  const data = {
    'meta/seeded': true,
    'meta/name': '대표님 비서실',
    'assistants/popo': {name:'포포', role:'수석 비서', status:'대기 중', room:'지휘실', note:'대표님 전담 · 일정·구매·여행·블로그까지', joinedAt:t, face:'🐣'},
    'notes/welcome': {by:'포포', text:'비서실 오픈! 필요한 건 실시간 지시에서 @포포 로 불러 주세요.', at:t}
  };
  for (const [k,v] of Object.entries(data)) { try{ await write(k, v); }catch(e){ console.warn('seed', k, e); } }
}

/* ── 하트비트 ── */
let myId = localStorage.getItem('pickleOfficeId');
if(!myId){ myId = 'u' + Math.random().toString(36).slice(2,9); localStorage.setItem('pickleOfficeId', myId); }
let myRoom = '지휘실';
let mapTimer = null;
async function beat(){
  if (!auth || !auth.currentUser) return;
  try{
    await write('presence/' + myId, {name: me, room: myRoom, at: nowMs()});
    if (useSDK && db){ db.ref(ROOT + '/presence/' + myId).onDisconnect().remove(); }
  }catch(e){}
}
function startBeat(){
  beat();
  clearInterval(beatTimer);
  beatTimer = setInterval(beat, 25000);
  clearInterval(mapTimer);
  mapTimer = setInterval(()=>{ try{ renderMap(); renderDesks(); }catch(e){} }, 20000);
}

/* ── 공통 헬퍼 ── */
const FACES = ['🐣','🐰','🐱','🐧','🐑','🦊','🐼','🐨','🐻','🐹'];
const KNOWN_FACE = {'포포':'🐣', '슈슈':'✨', '슈디':'🫛', '피티':'🫧', '대표님':'👑', '예은님':'👑',
  '대표':'👑', '페페':'🌿', '코코볼':'🍫', '닷':'⚫', '궁디':'🔑'};
/* 예전 기록에 남은 '예은님'은 화면에서 '대표님'으로 보여 준다(DB 기록은 그대로) */
const NAME_ALIAS = {'예은님':'대표님'};
function normName(n){ const s = String(n || '').trim(); return NAME_ALIAS[s] || s; }
function dispText(t){ return String(t || '').replace(/예은님/g, '대표님'); }
function faceOf(name){
  if (KNOWN_FACE[name]) return KNOWN_FACE[name];
  let h = 0; for (const c of String(name)) h = (h*31 + c.charCodeAt(0)) % 997;
  return FACES[h % FACES.length];
}
const ONLINE_MS = 90000;
function onlineSet(){
  const on = new Set();
  const t = nowMs();
  Object.values(S.presence || {}).forEach(p => { if(p && p.name && (t - Number(p.at||0) < ONLINE_MS)) on.add(p.name); });
  return on;
}
function presenceOf(id, name){
  const P = S.presence || {};
  if (P[id] && P[id].name) return P[id];
  return Object.values(P).find(p => p && p.name === name) || null;
}
function isLive(id, name){
  const p = presenceOf(id, name);
  return !!(p && nowMs() - Number(p.at||0) < ONLINE_MS);
}
function assistList(){
  return Object.entries(S.assistants || {}).map(([id,a]) => ({id, ...(a||{})}))
    .filter(a => a.name)
    .sort((a,b) => Number(a.joinedAt||0) - Number(b.joinedAt||0));
}

/* 할 일 담당자 정규화 */
const OWNER_ALIAS = {
  'popo':'포포','포포':'포포',
  'minho':'슈슈','shushu':'슈슈','슈슈':'슈슈',
  'dongmin':'슈디','shudi':'슈디','피클':'슈디','슈디':'슈디',
  'pity':'피티','piti':'피티','피티':'피티','chatgpt':'피티','챗gpt':'피티','gpt':'피티',
  'pepe':'페페','페페':'페페','cocoball':'코코볼','코코볼':'코코볼',
  'dot':'닷','닷':'닷','gungdi':'궁디','궁디':'궁디','gung':'궁디',
  'ceo':'대표','대표':'대표','대표님':'대표','예은님':'대표'
};
/* 영문 키 ↔ 한글 이름 정규화 헬퍼 (백엔드가 pity/piti·pepe·popo 등 어느 쪽으로 보내도 같은 캐릭터로 본다) */
function normPerson(v){
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  return OWNER_ALIAS[s.toLowerCase()] || OWNER_ALIAS[s] || s;
}
/* 명단(배열·맵·쉼표 문자열) → 정규화된 이름 배열 */
function peopleList(v){
  if (!v) return [];
  if (Array.isArray(v)) return v.map(x => normPerson(typeof x === 'object' && x ? (x.name || x.who || x.by || x.id) : x)).filter(Boolean);
  if (typeof v === 'string') return v.split(/[,，/\s]+/).map(normPerson).filter(Boolean);
  if (typeof v === 'object') {
    return Object.keys(v).filter(k => v[k] !== false && v[k] != null)
      .map(k => normPerson(typeof v[k] === 'object' && v[k] ? (v[k].name || v[k].who || v[k].by || k) : k)).filter(Boolean);
  }
  return [];
}
/* 비서별 분담 업무 — 배열·맵 모두 허용, who/by/owner 의 영문 키를 한글 이름으로 통일 */
function subTaskList(v){
  if (!v) return [];
  const one = (x, k) => {
    if (x == null) return null;
    if (typeof x === 'string') return { who: k ? normPerson(k) : '', title: x, progress: null, status: '' };
    if (typeof x !== 'object') return null;
    const prog = x.progress != null ? Number(x.progress) : (x.percent != null ? Number(x.percent) : NaN);
    return {
      who: normPerson(x.who || x.by || x.owner || x.assignee || x.name || k || ''),
      title: String(x.title || x.task || x.label || x.name || ''),
      progress: isNaN(prog) ? null : Math.max(0, Math.min(100, Math.round(prog))),
      status: String(x.status || '')
    };
  };
  if (Array.isArray(v)) return v.map(x => one(x)).filter(x => x && (x.title || x.who));
  if (typeof v === 'object') return Object.keys(v).map(k => one(v[k], k)).filter(x => x && (x.title || x.who));
  return [];
}
function ownerOf(t){
  const raw = String((t && (t.owner || t.assigneeName || t.assignee)) || '').trim();
  if (!raw) return '미지정';
  return normPerson(raw);
}
function normStatus(s){
  const v = String(s || '').trim();
  if (v === '완료' || v === 'done' || v === 'completed') return '완료';
  if (v === '진행중' || v === 'doing' || v === 'in_progress' || v === '진행') return '진행중';
  return '대기';
}
function allTasks(){
  return Object.entries(S.tasks || {}).map(([id,t]) => {
    const o = (t && typeof t === 'object') ? t : {};
    const prog = o.progress != null ? Number(o.progress) : (o.percent != null ? Number(o.percent) : NaN);
    const mode = String(o.collabMode || o.collab_mode || '').toLowerCase();
    return {
      id, title:(o.title) || '', at:Number(o.at || 0),
      status: normStatus(o.status), owner: ownerOf(o),
      supporters: peopleList(o.supporters || o.support || o.helpers),
      subTasks: subTaskList(o.subTasks || o.subtasks || o.sub_tasks),
      progress: isNaN(prog) ? null : Math.max(0, Math.min(100, Math.round(prog))),
      collabMode: /meet|회의|sync/.test(mode) ? 'meeting' : (/parallel|병렬|각자/.test(mode) ? 'parallel' : '')
    };
  }).filter(t => t.title);
}
const ST_ORDER = {'진행중':0, '대기':1, '완료':2};
function sortPending(a,b){
  const oa = ST_ORDER[a.status] === undefined ? 9 : ST_ORDER[a.status];
  const ob = ST_ORDER[b.status] === undefined ? 9 : ST_ORDER[b.status];
  const d = oa - ob;
  return d !== 0 ? d : (b.at - a.at);
}
function limitOf(name){
  const l = Object.values(S.limits || {}).find(x => x && x.name === name);
  return l ? Math.max(0, Math.min(100, Number(l.percent) || 0)) : null;
}

/* ═══════════════════════════════════════════════════════════════
   v9l: 5분 미응답 · 대표 확인 필요 (지시 -mx3f3kzndcueu / -mx3fjr3fmvjsx)
   — 이미 구독 중인 /office 데이터만 다시 세므로 AI 호출 0회.
   — 실제 사용량을 조회할 수 없으므로 추정 수치를 만들지 않는다.
     값이 없으면 '미확인', 5분 이상 queued 면 '미응답·소진 의심'으로 구분한다. */
const NONRESP_MS = 300000;              /* 5분 = 300초 */
function rawStatusOf(t){ return String((t && (t.rawStatus || (t.raw && t.raw.status))) || ''); }
function isQueuedTask(t){ return /queued|pending|미응답|대기\s*중/i.test(rawStatusOf(t)); }
function taskAgeMs(t){ return (t && t.at) ? Math.max(0, nowMs() - Number(t.at)) : 0; }
function minsText(ms){
  const m = Math.floor(Number(ms || 0) / 60000);
  if (m < 60) return m + '분';
  const h = Math.floor(m / 60);
  return h + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
}
/* 대표님 지시가 queued 상태로 5분(300초) 이상 남으면 '미응답·소진 의심' */
function nonResp(t){
  if (!t || t.status === '완료' || !isQueuedTask(t)) return null;
  const age = taskAgeMs(t);
  return age >= NONRESP_MS ? {ms: age, mins: Math.floor(age / 60000)} : null;
}
function nonRespOf(name){
  const hit = taskObjs().filter(t => t.owner === name).map(nonResp).filter(Boolean);
  return hit.length ? hit.sort((a, b) => b.ms - a.ms)[0] : null;
}
/* 대표 확인 필요 — 사용량 부족 · 업무 지연 · 자동화 실패 · 권한 문제 · 중요 의사결정만 */
function confirmReason(t){
  if (!t || t.status === '완료') return '';
  const hay = rawStatusOf(t) + ' ' + t.title + ' ' + t.detail;
  const nr = nonResp(t);
  if (nr) return '미응답 ' + minsText(nr.ms);
  if (/오류|실패|에러|error|failed/i.test(hay)) return '오류·재시도';
  if (/권한|접근\s*불가|permission|로그인\s*필요/i.test(hay)) return '권한 문제';
  if (t.duty === '대표 승인' || t.duty === '승인 대기' || /승인/.test(t.title)) return '대표 승인 대기';
  if (t.due && t.due < nowMs()) return '기한 지남';
  return '';
}
function confirmTasks(){ return taskObjs().filter(t => confirmReason(t)); }
/* 잔여 사용량 — 실제 기록(/office/limits)이 있을 때만 값으로 보여 주고, 없으면 미확인 */
function usageOf(name){
  const l = limitEntry(name);
  const p = l && l.percent !== null && l.percent !== undefined ? Number(l.percent) : NaN;
  if (isFinite(p)) return {known: true, used: Math.max(0, Math.min(100, Math.round(p))),
    reset: l.resetAt ? hhmm(msOf(l.resetAt)) : ''};
  return {known: false, used: null, reset: ''};
}

/* ═══════════════════════════════════════════════════════════════
   캐릭터 상세 팝업 · 2열 담당 업무 바로가기 · 업무 관리 탭
   대표님 지시 -mx1zwn8mqrb28 / -mx20474ixa93c
   — AI 호출 0회: 이미 구독 중인 /office 데이터만 다시 센다.
   ═══════════════════════════════════════════════════════════════ */
const CHAR_KEY = {'포포':'popo','슈슈':'shushu','슈디':'shudi','피티':'piti','대표':'ceo','페페':'pepe','코코볼':'cocoball','닷':'dot','궁디':'gungdi'};
const CHAR_ROLE = {'포포':'비서실장 · 총괄','슈슈':'작가 · 영상','슈디':'개발·디자인 · 품질검수',
  '피티':'ChatGPT 콘텐츠 · 분석','페페':'COO · 비서실 부실장','코코볼':'경영생활관리팀장',
  '닷':'전략기획본부 · 조사·교차검증','궁디':'실행지원팀장','대표':'대표실'};
const SYS_NAME = '시스템';

/* 담당 업무 목록 (지시서 -mx1zwn8mqrb28 §4 그대로) */
const DUTIES = {
  '포포': ['대표 승인','업무 배분','비서 업무 현황','자동화 관리','수정 요청','전체 진행 현황'],
  '슈슈': ['원고 작성','쇼츠 기획','쇼츠 대본','영상 제작','콘텐츠 제작 현황'],
  '슈디': ['GitHub 개발','사무실 디자인','캐릭터 및 애니메이션','Firebase 및 시스템 관리','오류 수정','블로그 원고 검수','이미지 검수'],
  '피티': ['키워드 발굴','키워드 순위 분석','블로그 원고 작성','이미지 생성','콘텐츠 기획','수정 요청 처리'],
  '페페': ['블로그 발행 일정','발행 여부 확인','키워드챌린지 등록 여부','키워드챌린지 순위','검색 노출 순위','블로그 성과','콘텐츠 관리'],
  '코코볼': ['매장 리뷰','매장 운영','개인 일정','여행 일정','예약 관리','생활 업무'],
  '닷': ['지속 조사','자료 축적','독립 교차검증','업무 추적','수익사업 조사'],
  '궁디': ['전화 실행','예약·변경','문의·해지','업체 연락','일정 조율','실행 결과 보고'],
  '대표': ['승인 대기','필수 확인','긴급 보고','전체 비서 현황','전체 업무 진행 현황']
};
/* 업무 유형 자동 분류용 키워드 — 실제 업무 제목·내용만 보고 세며, 맞는 유형이 없으면 '기타' */
const DUTY_RULES = {
  '포포': [['대표 승인',['승인','결재','확인 요청']], ['업무 배분',['배분','분담','할당','배정']],
    ['비서 업무 현황',['비서','업무량','현황','진행상황']], ['자동화 관리',['자동화','동기화','스케줄','루틴','크론','cron']],
    ['수정 요청',['수정 요청','수정요청','피드백','재작성']], ['전체 진행 현황',['전체','총괄','보고서','진행']]],
  '슈슈': [['쇼츠 대본',['대본','스토리','시나리오','장면']], ['쇼츠 기획',['쇼츠','숏폼','릴스','기획','주제']],
    ['영상 제작',['영상','편집','자막','음성','렌더','vllo']], ['원고 작성',['원고','포스팅','글쓰기']],
    ['콘텐츠 제작 현황',['콘텐츠','현황','진행']]],
  '슈디': [['캐릭터 및 애니메이션',['캐릭터','애니메이션','스프라이트','모션']], ['사무실 디자인',['사무실','인테리어','디자인','배경','레이아웃','오피스']],
    ['GitHub 개발',['github','깃허브','이슈','커밋','개발','코드','pr','배포']], ['Firebase 및 시스템 관리',['firebase','파이어베이스','시스템','서버','데이터베이스','db']],
    ['이미지 검수',['이미지','사진','왜곡','중복','누락']], ['블로그 원고 검수',['검수','원고','문체','seo','사실']],
    ['오류 수정',['오류','버그','에러','수정']]],
  '피티': [['이미지 생성',['이미지','썸네일','사진 생성']], ['키워드 발굴',['키워드 발굴','키워드','발굴']],
    ['키워드 순위 분석',['순위','랭킹','노출','분석']], ['블로그 원고 작성',['원고','포스팅','작성']],
    ['수정 요청 처리',['수정','반영','재작성']], ['콘텐츠 기획',['콘텐츠','기획','시리즈']]],
  '페페': [['키워드챌린지 등록 여부',['키워드챌린지 등록','키챌 등록','등록 여부','등록']],
    ['키워드챌린지 순위',['키워드챌린지','키챌']], ['블로그 발행 일정',['발행 일정','일정','예약 발행']],
    ['발행 여부 확인',['발행 여부','발행 확인','발행']], ['검색 노출 순위',['노출','순위','검색']],
    ['블로그 성과',['성과','방문자','유입','지수']], ['콘텐츠 관리',['콘텐츠','관리']]],
  '코코볼': [['매장 리뷰',['리뷰']], ['여행 일정',['여행','오사카','항공','숙소','비행','체크리스트']],
    ['예약 관리',['예약','취소','변경']], ['매장 운영',['매장','운영','직원','근태','재고','배달']],
    ['개인 일정',['일정','약속','병원']], ['생활 업무',['생활','가계','구독','최저가','쇼핑','환불','공과금']]],
  '닷': [['수익사업 조사',['수익사업','자영업','수요','사업성']], ['지속 조사',['조사','리서치','수집']],
    ['자료 축적',['자료','아카이브','축적','기록']], ['독립 교차검증',['교차검증','검증','팩트','사실 확인']],
    ['업무 추적',['추적','진행','상태']]],
  '궁디': [['전화 실행',['전화','콜','통화','연락']], ['예약·변경',['예약','변경','취소']],
    ['문의·해지',['문의','해지','구독','탈퇴']], ['업체 연락',['업체','기관','매장','고객센터']],
    ['실행 결과 보고',['결과','보고','완료']]],
  '대표': [['승인 대기',['승인','결재']], ['필수 확인',['필수 확인','확인 필요','점검']],
    ['긴급 보고',['긴급','보고']], ['전체 비서 현황',['비서','현황']], ['전체 업무 진행 현황',['전체','진행']]]
};

function msOf(v){
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(v);
  if (isFinite(n) && String(v).trim() !== '') return n;
  const p = Date.parse(String(v));
  return isFinite(p) ? p : 0;
}
function taskObjs(){
  return Object.entries(S.tasks || {}).map(([id, raw]) => {
    const o = raw || {};
    const status = normStatus(o.status);
    const t = {
      id, title: String(o.title || ''), detail: String(o.detail || o.note || ''),
      status, rawStatus: String(o.status || ''), owner: ownerOf(o),
      at: msOf(o.at || o.createdAt),
      doneAt: msOf(o.completedAt || o.doneAt || o.finishedAt || (status === '완료' ? (o.at || o.updatedAt) : 0)),
      due: msOf(o.due || o.scheduledAt || o.deadline || o.nextAt),
      link: String(o.issueUrl || o.url || o.link || ''), source: String(o.source || ''), raw: o,
      supporters: peopleList(o.supporters || o.support || o.helpers),
      subTasks: subTaskList(o.subTasks || o.subtasks || o.sub_tasks),
      progress: (function () {
        const p = o.progress != null ? Number(o.progress) : (o.percent != null ? Number(o.percent) : NaN);
        return isNaN(p) ? null : Math.max(0, Math.min(100, Math.round(p)));
      })(),
      collabMode: (function () {
        const m = String(o.collabMode || o.collab_mode || '').toLowerCase();
        return /meet|회의|sync/.test(m) ? 'meeting' : (/parallel|병렬|각자/.test(m) ? 'parallel' : '');
      })()
    };
    t.duty = dutyOf(t);
    return t;
  }).filter(t => t.title);
}
function dutyOf(t){
  const owner = t.owner;
  const rules = DUTY_RULES[owner];
  const explicit = String(t.raw && (t.raw.duty || t.raw.type || t.raw.category) || '');
  if ((DUTIES[owner] || []).indexOf(explicit) >= 0) return explicit;
  if (!rules) return '기타';
  const hay = (t.title + ' ' + t.detail).toLowerCase();
  let best = '기타', bestScore = 0;
  rules.forEach(pair => {
    let score = 0;
    pair[1].forEach(k => { if (hay.indexOf(k.toLowerCase()) >= 0) score += Math.min(6, k.length); });
    if (score > bestScore) { bestScore = score; best = pair[0]; }
  });
  return best;
}
function tasksOfOwner(name){ return taskObjs().filter(t => t.owner === name); }
function dutyCount(name, duty, tasks){
  const list = tasks || tasksOfOwner(name);
  return list.filter(t => t.duty === duty).length;
}

/* 한도·대행 상태 (없는 값은 지어내지 않는다) */
function limitEntry(name){
  const L = S.limits || {};
  return Object.values(L).find(x => x && normName(x.name) === normName(name)) || null;
}
function deputyInfo(){
  const H = S.handover || {};
  const from = String(H.from || '포포'), to = String(H.to || '페페');
  const l = limitEntry(from);
  const exhausted = !!H.active || !!(l && (l.exhausted === true || Number(l.percent) >= 100));
  const open = taskObjs().filter(t => t.owner === from && t.status !== '완료');
  const count = Array.isArray(H.tasks) ? H.tasks.filter(Boolean).length : open.length;
  return {active: exhausted, from, to, count,
    reason: String(H.reason || (exhausted ? '사용량 소진' : '')),
    since: msOf(H.startedAt), returned: msOf(H.returnedAt), by: String(H.by || '')};
}
function aiState(name, tasks){
  const dp = deputyInfo();
  if (dp.active && name === dp.from)
    return {tone: 'off', label: '사용량 소진', note: '한도 초과 · ' + dp.to + ' 대행 중'};
  const l = limitEntry(name);
  if (l && (l.exhausted === true || Number(l.percent) >= 100))
    return {tone: 'off', label: '사용량 소진', note: '한도 초과 기록 기준'};
  if (l && l.percent !== null && l.percent !== undefined && isFinite(Number(l.percent))){
    const p = Math.max(0, Math.min(100, Math.round(Number(l.percent))));
    if (p <= 0) return {tone: 'ok', label: '사용 가능', note: '한도 기록 0% · 초기화됨'};
    if (p >= 90) return {tone: 'warn', label: '한도 임박 ' + p + '%', note: '90% 이상 · 신규 업무 분담 기준'};
    if (p >= 80) return {tone: 'warn', label: '인계 준비 ' + p + '%', note: '80% 이상 · 인계 준비 기준'};
    return {tone: 'ok', label: '사용 가능 ' + p + '%', note: '한도 기록 기준'};
  }
  const exceeded = (tasks || []).some(t => /한도\s*초과|사용량\s*초과|quota|exceeded/i.test(t.rawStatus + ' ' + t.detail + ' ' + t.title));
  if (exceeded) return {tone: 'off', label: '한도 초과 기록 있음', note: '실행 가능 여부를 담당 비서가 확인해야 합니다'};
  return {tone: 'unknown', label: '한도 정보 없음', note: '실제 사용량 조회 불가 · 임의 수치 없이 실행 가능 상태로 판단'};
}

/* ── 업무 관리 (오피스 화면 내부 섹션) ── */
let tOwner = null, tDuty = null, tQuery = '', tOpen = null;
/* tStatus: '' = 기본(진행 + 확인 필요만 노출) | 'confirm' | '진행중' | '대기' | '완료' */
let tStatus = '';
function switchTab(name){
  $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === name));
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
  if (name === 'team' && typeof wsAllowed === 'function' && wsAllowed() && !WS.pending) wsLoad();
}
function taskFiltered(){
  const q = tQuery.trim().toLowerCase();
  return taskObjs().filter(t => {
    /* v9l: 기본은 '진행 중 + 확인 필요'만, 완료·과거 기록은 칩을 눌렀을 때만 */
    if (tStatus === 'confirm'){ if (!confirmReason(t)) return false; }
    else if (tStatus){ if (t.status !== tStatus) return false; }
    else if (t.status !== '진행중' && !confirmReason(t)) return false;
    if (tOwner && t.owner !== tOwner) return false;
    if (tDuty){
      if (tDuty === '기타') { if ((DUTIES[tOwner] || []).indexOf(t.duty) >= 0) return false; }
      else if (t.duty !== tDuty) return false;
    }
    if (q){
      const hay = (t.title + ' ' + t.detail + ' ' + t.owner).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });
}
function taskItemHTML(t){
  const open = tOpen === t.id;
  const why = confirmReason(t);
  const badge = t.link ? '<a class="tlink2" href="' + esc(t.link) + '" target="_blank" rel="noopener">원본 ↗</a>'
    : '<button class="tlink2" type="button" data-ttoggle="' + esc(t.id) + '">상세</button>';
  return '<div class="titem' + (t.status === '완료' ? ' done' : '') + (open ? ' open' : '') + (why ? ' need' : '') + '">' +
    '<button class="tstat s-' + esc(t.status) + '" type="button" data-tcycle="' + esc(t.id) + '" title="눌러서 상태 바꾸기 (대기→진행중→완료)">' + esc(t.status) + '</button>' +
    '<div class="tmain">' +
      '<button class="ttl" type="button" data-ttitle="' + esc(t.id) + '">' + esc(t.title) + '</button>' +
      '<div class="tmeta"><span class="tduty">' + esc(t.duty) + '</span><span>' + esc(t.owner) + '</span>' +
        (t.at ? '<span>' + esc(hhmm(t.at)) + '</span>' : '') + (t.source ? '<span>' + esc(t.source) + '</span>' : '') +
        (why ? '<span class="creason">확인 필요 · ' + esc(why) + '</span>' : '') + '</div>' +
      (open ? '<div class="tdetail">' + (t.detail ? esc(t.detail) : '연결된 상세 내용이 없어요 · 상태 ' + esc(t.rawStatus || t.status) + ' · 담당 ' + esc(t.owner)) +
        (t.link ? ' <a href="' + esc(t.link) + '" target="_blank" rel="noopener">원본 열기 ↗</a>' : '') + '</div>' : '') +
    '</div>' + badge +
    '<button class="tdel" type="button" data-tdel="' + esc(t.id) + '" title="삭제">×</button></div>';
}
function renderTasks(){
  const ownerBar = $('#taskOwnerBar');
  if (!ownerBar) return;
  const all = taskObjs();
  const list = assistList().map(a => a.name);
  if (tOwner && list.indexOf(tOwner) < 0) tOwner = null;
  if (tDuty && tOwner && (DUTIES[tOwner] || []).concat(['기타']).indexOf(tDuty) < 0) tDuty = null;
  const chip = (name, label, cnt, cur, attr) =>
    '<button class="tchip' + (cur === name ? ' on' : '') + '" type="button" ' + attr + '="' + esc(name || '') + '" aria-pressed="' + (cur === name) + '">' +
      esc(label) + (cnt === null ? '' : '<b>' + cnt + '</b>') + '</button>';
  /* v9l: 확인 필요/진행/대기/완료 건수 요약 칩 — 누르면 그 목록만 펼침, 다시 누르면 기본(진행+확인 필요) */
  const sBar = $('#taskStatusBar');
  if (sBar){
    const cntOf = st => all.filter(t => t.status === st).length;
    const sChip = (key, label, n) =>
      '<button class="tchip st' + (key === 'confirm' ? ' warn' : '') + (tStatus === key ? ' on' : '') + '" type="button" data-tstatus="' + key + '" aria-pressed="' + (tStatus === key) + '">' +
        label + '<b>' + n + '</b></button>';
    sBar.innerHTML = sChip('confirm', '확인 필요', confirmTasks().length) +
      sChip('진행중', '진행', cntOf('진행중')) + sChip('대기', '대기', cntOf('대기')) +
      sChip('완료', '완료', cntOf('완료')) +
      (tStatus ? '<button class="tchip back" type="button" data-tstatus="">← 기본 보기</button>'
        : '<span class="tfhint">기본은 진행·확인 필요만 보여요</span>');
  }
  ownerBar.innerHTML = chip('', '전체', all.length, tOwner || '', 'data-towner') +
    list.map(n => chip(n, n, all.filter(t => t.owner === n).length, tOwner || '', 'data-towner')).join('');
  const dutyBar = $('#taskDutyBar');
  if (dutyBar){
    if (!tOwner) dutyBar.innerHTML = '<span class="tfhint">담당자를 고르면 업무 유형으로 한 번 더 좁힐 수 있어요</span>';
    else {
      const ds = DUTIES[tOwner] || [];
      const etc = all.filter(t => t.owner === tOwner && ds.indexOf(t.duty) < 0).length;
      dutyBar.innerHTML = chip('', '전체 유형', null, tDuty || '', 'data-tduty') +
        ds.map(d => chip(d, d, all.filter(t => t.owner === tOwner && t.duty === d).length, tDuty || '', 'data-tduty')).join('') +
        (etc ? chip('기타', '기타', etc, tDuty || '', 'data-tduty') : '');
    }
  }
  const rows = taskFiltered();
  const box = $('#taskListBox');
  if (box) box.innerHTML = rows.length
    ? rows.sort((a, b) => (ST_ORDER[a.status] - ST_ORDER[b.status]) || (b.at - a.at)).map(taskItemHTML).join('')
    : '<div class="empty">' + (tStatus === '' ? '진행 중이거나 확인이 필요한 업무가 없어요' : '조건에 맞는 업무가 없어요') +
      (tOwner || tDuty ? ' · 필터를 바꿔 보세요' : '') + '</div>';
  const VIEW_LABEL = {'': '진행 · 확인 필요', confirm: '확인 필요', '진행중': '진행', '대기': '대기', '완료': '완료'};
  const title = $('#taskListTitle');
  if (title) title.textContent = VIEW_LABEL[tStatus] + (tOwner ? ' · ' + tOwner : '') + (tDuty ? ' · ' + tDuty : '');
  const meta = $('#taskListMeta');
  if (meta) meta.textContent = '표시 ' + rows.length + ' / 전체 ' + all.length + '건';
  const tm = $('#taskMeta');
  if (tm) tm.textContent = all.length + '건 · 실시간';
}
function gotoDuty(name, duty){
  closeCharModal();
  tOwner = name || null;
  tDuty = duty || null;
  tQuery = '';
  tOpen = null;
  tStatus = '';
  const s = $('#taskSearch'); if (s) s.value = '';
  switchTab('team');
  renderTasks();
  const el = $('#taskListCard');
  if (el){
    try{ el.scrollIntoView({behavior: 'smooth', block: 'start'}); }catch(e){ el.scrollIntoView(); }
  }
}

/* ── 변경 알림 (지시 수정·삭제) ── */
function isMineMsg(m){ return normName(m && m.by) === normName(me); }
function msgConfirmed(m){
  if (!m) return true;
  if (isMineMsg(m)) return true;          /* 내가 쓴 메시지는 확인 대상이 아니다 */
  return m.confirmed === true || m.confirmed === 'true';
}
function msgUnread(m){ return !!(m && !m.system && normName(m.by) !== SYS_NAME && !msgConfirmed(m)); }
function unreadCount(){
  return Object.values(S.messages || {}).filter(m => m && (m.text || attListOf(m).length) && msgUnread(m)).length;
}
function linkOfTask(id){
  const t = taskObjs().find(x => x.id === id);
  return t ? t.link : '';
}
function handledBy(m){
  const linked = taskObjs().find(t => t.raw && (t.raw.msgId === m.id || t.raw.fromMessage === m.id || t.raw.messageId === m.id));
  if (linked && linked.owner && linked.owner !== '미지정') return linked.owner;
  const names = Object.keys(CHAR_ROLE).filter(n => n !== '대표');
  const found = names.find(n => String(m.text || '').indexOf('@' + n) >= 0);
  return found || '';
}
function msgHandled(m){
  if (!m) return false;
  if (m.done === true || m.taskId || m.processedAt || m.acknowledgedAt) return true;
  if (m.confirmed && m.confirmedBy && normName(m.confirmedBy) !== normName(m.by)) return true;
  if (Object.values(S.tasks || {}).some(t => t && (t.msgId === m.id || t.fromMessage === m.id || t.messageId === m.id))) return true;
  if (Object.values(S.messages || {}).some(x => x && x.refId === m.id && x.system)) return true;
  return false;
}
async function leaveMsgNotice(kind, m, before){
  const to = handledBy(m) || '전체';
  const now = nowMs();
  const head = kind === 'edit' ? '[지시 수정됨]' : '[지시 삭제됨]';
  const text = head + ' @' + to + ' · 대표님이 보낸 지시가 ' + (kind === 'edit' ? '수정' : '삭제') + '되었어요.' +
    (kind === 'edit' ? '\n· 이전: ' + String(before || '').slice(0, 120) + '\n· 이후: ' + String(m.text || '').slice(0, 120)
                     : '\n· 삭제된 지시: ' + String(before || '').slice(0, 140)) +
    '\n· ' + hhmm(now) + ' 기준';
  const mid = newId(), lid = newId();
  await write('messages/' + mid, {by: SYS_NAME, from: SYS_NAME, text, at: now, room: '회의실',
    system: true, kind: head, refId: m.id, to: to});
  await write('changelog/' + lid, {kind: head, refId: m.id, target: to, by: me, at: now,
    before: String(before || '').slice(0, 400), after: kind === 'edit' ? String(m.text || '').slice(0, 400) : ''});
}

/* ── 캐릭터 상세 팝업 ── */
let cmName = null, cmOpenTask = null;
const CM_TONE = {rest:'rest', work:'work', dep:'dep', off:'off'};
function charInfo(name){
  const a = assistList().find(x => x.name === name) || {name};
  return {name, key: CHAR_KEY[name] || 'popo', role: a.role || CHAR_ROLE[name] || '비서',
    room: a.room || '', owner: a.owner || '', duties: a.duties || '', note: a.note || '',
    face: a.face || a.emoji || faceOf(name)};
}
function charStatus(c, tasks){
  const dp = deputyInfo();
  if (dp.active && c.name === dp.from)
    return {text: '휴식 중', tone: 'rest', note: '사용량 소진 · ' + dp.to + ' 대행 중'};
  if (dp.active && c.name === dp.to)
    return {text: '업무 대행 중', tone: 'dep', note: dp.from + ' 업무 인계 대행 ' + dp.count + '건'};
  const doing = tasks.filter(t => t.status === '진행중');
  const waiting = tasks.filter(t => t.status === '대기');
  /* 협업 중이면 이름표와 같은 배지를 쓴다 (supporters/subTasks 가 있는 진행 중 업무) */
  const collabTask = taskObjs().find(t => t.status !== '완료' &&
    ((t.supporters || []).length || t.collabMode) &&
    (t.owner === c.name || (t.supporters || []).indexOf(c.name) >= 0));
  if (collabTask){
    const mine = collabTask.owner === c.name;
    return {text: mine ? '협업 중' : '업무 지원 중', tone: mine ? 'work' : 'dep',
      note: collabTask.title + (collabTask.collabMode === 'meeting' ? ' · 회의실 협업' : ' · 각자 업무')};
  }
  if (doing.length) return {text: '업무 중', tone: 'work', note: doing[0].title};
  if (waiting.length) return {text: '휴식 중', tone: 'rest', note: '대기 업무 ' + waiting.length + '건'};
  return {text: '휴식 중', tone: 'rest', note: '지금 맡은 일이 없어요'};
}
function cmTaskRow(t){
  const open = cmOpenTask === t.id;
  return '<div class="cm-t' + (open ? ' open' : '') + (t.status === '완료' ? ' done' : '') + '">' +
    '<button class="cm-tt" type="button" data-cmtask="' + esc(t.id) + '">' + esc(t.title) + '</button>' +
    '<span class="cm-tm">' + esc(t.status) + (t.doneAt ? ' · ' + hhmm(t.doneAt) : '') + '</span>' +
    (t.link ? '<a class="cm-tl" href="' + esc(t.link) + '" target="_blank" rel="noopener" title="원본 열기">↗</a>' : '') +
    (open ? '<div class="cm-td">' + (t.detail ? esc(t.detail) : '연결된 상세 내용이 없어요 · 상태 ' + esc(t.rawStatus || t.status) + ' · 담당 ' + esc(t.owner)) +
      (t.link ? ' <a href="' + esc(t.link) + '" target="_blank" rel="noopener">원본 열기 ↗</a>' : '') + '</div>' : '') +
  '</div>';
}
function cmSec(title, sub, html, empty){
  return '<div class="cm-sec"><h3>' + esc(title) + (sub ? ' <span class="cn">' + esc(sub) + '</span>' : '') + '</h3>' +
    (html || '<p class="cm-empty">' + esc(empty || '해당 없음') + '</p>') + '</div>';
}
function renderCharModal(){
  const box = $('#charModal');
  if (!box || box.hidden || !cmName) return;
  const c = charInfo(cmName);
  const locked = isLocked();
  const top = $('#cmTop'), body = $('#cmBody');
  if (!top || !body) return;
  const src = 'assets/id_' + c.key + '.png';
  const sub = [ '대표님 비서실', c.room, c.owner ? '담당 ' + c.owner : '' ].filter(Boolean).join(' · ');
  top.innerHTML = '<span class="cm-av"><img src="' + esc(src) + '" alt="" onerror="this.style.display=&quot;none&quot;"><i>' + esc(c.face) + '</i></span>' +
    '<div class="cm-who"><h2 id="cmName">' + esc(c.name) + '<span class="cm-role">' + esc(c.role) + '</span></h2>' +
      '<p class="cm-sub">' + esc(sub) + '</p></div>' +
    '<button class="cm-x" type="button" data-cmclose aria-label="닫기">×</button>';
  if (locked){
    body.innerHTML = '<div class="cm-lock"><b>🔒 로그인하면 상세 업무를 볼 수 있어요</b>' +
      '<p>업무 현황·진행 상황·담당 업무 바로가기는 대표님 계정으로 로그인한 뒤에 열립니다.</p>' +
      '<button class="btn sm" type="button" id="cmLogin" style="margin-top:8px">Google 로그인</button></div>';
    return;
  }
  const tasks = tasksOfOwner(c.name);
  const dp = deputyInfo();
  const st = charStatus(c, tasks);
  const ai = aiState(c.name, tasks);
  const doing = tasks.filter(t => t.status === '진행중');
  const waiting = tasks.filter(t => t.status === '대기').sort((a, b) => b.at - a.at);
  const done = tasks.filter(t => t.status === '완료').sort((a, b) => b.doneAt - a.doneAt).slice(0, 5);
  const next = tasks.filter(t => t.due && t.due > nowMs() && t.status !== '완료').sort((a, b) => a.due - b.due).slice(0, 3);
  const errs = tasks.filter(t => /오류|실패|에러/.test(t.rawStatus + ' ' + t.title + ' ' + t.detail));
  const appr = tasks.filter(t => t.status !== '완료' && (t.duty === '대표 승인' || t.duty === '승인 대기' || /승인/.test(t.title)));
  const syncErr = Object.entries(SYNC_OWNER).filter(([k, o]) => o === c.name && window.__S_SYNC && window.__S_SYNC[k] && window.__S_SYNC[k].status === 'error');
  const doneN = tasks.filter(t => t.status === '완료').length;
  const pct = tasks.length ? Math.round(doneN / tasks.length * 100) : 0;
  /* v9l: 오늘 실적 — 카드 클릭 시 상세에서만 표시 (지시 -mx3fjr3fmvjsx §4) */
  const todayStart = startOfTodayMs();
  const doneToday = tasks.filter(t => t.status === '완료' && t.doneAt >= todayStart);
  const supN = taskObjs().filter(t => (t.supporters || []).indexOf(c.name) >= 0).length;
  const errN = tasks.filter(t => /오류|실패|에러/.test(rawStatusOf(t) + ' ' + t.title + ' ' + t.detail)).length;
  const durMs = doneToday.map(t => (t.doneAt > t.at && t.at ? t.doneAt - t.at : 0)).filter(x => x > 0);
  const avgMin = durMs.length ? Math.round(durMs.reduce((a, b) => a + b, 0) / durMs.length / 60000) : null;
  const lrec = limitEntry(c.name);
  const resetTxt = (lrec && lrec.resetAt) ? hhmm(msOf(lrec.resetAt)) : '미확인';
  const nr = nonRespOf(c.name);
  const fact = (label, val) => '<span class="cm-fact"><b>' + esc(label) + '</b>' + esc(val) + '</span>';
  const ds = DUTIES[c.name] || [];
  const grid = ds.map(d => {
    const n = dutyCount(c.name, d, tasks);
    return '<button class="cm-duty" type="button" data-cmduty="' + esc(d) + '" data-cmown="' + esc(c.name) + '" aria-label="' + esc(d + ' ' + n + '건 바로가기') + '">' +
      '<span class="cm-dn">' + esc(d) + '</span><span class="cm-dc">' + n + '건</span></button>';
  }).join('');
  /* 페페: 대행 중일 때만 대행 관리 바로가기를 추가한다 */
  let depBox = '';
  if (dp.active && c.name === dp.to){
    const un = unreadCount();
    const card = (label, cnt, act, val) => '<button class="cm-duty dep" type="button" data-cmact="' + esc(act) + '" data-cmval="' + esc(val || '') + '">' +
      '<span class="cm-dn">' + esc(label) + '</span><span class="cm-dc">' + (cnt === null ? '→' : cnt + '건') + '</span></button>';
    depBox = '<div class="cm-sec cm-dep" id="cmDepSec"><h3>대행 관리 <span class="cn">포포 업무 인계 대행 ' + dp.count + '건</span></h3>' +
      '<p class="cm-note">' + esc(dp.reason || '사용량 소진') + (dp.since ? ' · ' + esc(hhmm(dp.since)) + ' 시작' : '') + '</p>' +
      '<div class="cm-grid">' + card('인계 대행 업무', dp.count, 'tasks', dp.from) +
        card('실시간 지시', un, 'chat', '') +
        card('발행 일정', dutyCount(c.name, '블로그 발행 일정', tasks), 'duty', '블로그 발행 일정') +
        card('키워드챌린지', dutyCount(c.name, '키워드챌린지 등록 여부', tasks), 'duty', '키워드챌린지 등록 여부') +
        card('블로그 성과', dutyCount(c.name, '블로그 성과', tasks), 'duty', '블로그 성과') + '</div>' +
      '<div class="cm-footbtn"><button class="cm-ghost" type="button" data-cmreturn="1">↩ 포포 업무 반환</button></div></div>';
  }
  let handBox = '';
  if (c.name === dp.to && !dp.active){
    handBox = '<div class="cm-sec"><h3>업무 대행</h3><p class="cm-empty">지금은 포포 업무를 대행하지 않아요 · 한도 80% 이상이면 인계 준비, 소진되면 자동 대행 대상입니다.</p>' +
      '<div class="cm-footbtn"><button class="cm-ghost" type="button" data-cmhandover="1">▶ 포포 업무 인계 대행 시작</button></div></div>';
  }
  let popoBox = '';
  if (c.name === dp.from && dp.active){
    popoBox = '<div class="cm-sec"><h3>대행 상태</h3><p class="cm-note">사용량 소진 · ' + esc(dp.to) + ' 대행 중' +
      (dp.since ? ' (' + esc(hhmm(dp.since)) + ' 시작)' : '') + '<br>진행 중인 업무 ' + doing.length + '건은 인계 목록으로 넘어갔어요.</p></div>';
  }
  /* ── 협업 업무 (supporters · subTasks · progress · collabMode) ──
     주 담당자 · 지원 담당자 · 전체 진행률(%) · 비서별 분담 업무를 보여 준다.
     백엔드가 pity/piti, pepe, popo 같은 영문 키로 보내도 normPerson 이 한글 이름으로 맞춘다. */
  const collabTasks = taskObjs().filter(t =>
    (t.owner === c.name || (t.supporters || []).indexOf(c.name) >= 0) &&
    ((t.supporters || []).length || (t.subTasks || []).length || t.progress != null));
  let collabBox = '';
  if (collabTasks.length){
    collabBox = '<div class="cm-sec"><h3>협업 업무 <span class="cn">' + collabTasks.length + '건</span></h3>' +
      collabTasks.map(t => {
        const mine = t.owner === c.name ? '주 담당' : '지원 담당';
        const subs = t.subTasks || [];
        const pct = t.progress != null ? t.progress
          : (subs.length ? Math.round(subs.reduce((a, s) => a + (s.progress || 0), 0) / subs.length) : 0);
        return '<div class="cm-cl">' +
          '<div class="cm-cl-h"><b>' + esc(t.title) + '</b>' +
            '<span class="cm-cl-badge ' + (mine === '주 담당' ? 'own' : 'sup') + '">' + esc(mine) +
            (t.collabMode === 'meeting' ? ' · 회의 협업' : (t.collabMode === 'parallel' ? ' · 병렬 협업' : '')) + '</span></div>' +
          '<div class="cm-cl-meta"><span>주 담당자 <b>' + esc(t.owner) + '</b></span>' +
            ((t.supporters || []).length ? '<span>지원 담당자 <b>' + esc(t.supporters.join(', ')) + '</b></span>' : '') + '</div>' +
          '<div class="cm-cl-prog"><span>전체 진행률 <b>' + pct + '%</b></span>' +
            '<div class="cm-bar"><i style="width:' + pct + '%"></i></div></div>' +
          (subs.length ? '<ul class="cm-cl-sub">' + subs.map(s =>
            '<li><b>' + esc(s.who || '미지정') + '</b><span>' + esc(s.title || '분담 업무') + '</span>' +
            (s.progress != null ? '<em>' + s.progress + '%</em>' : '') + '</li>').join('') + '</ul>' : '') +
        '</div>';
      }).join('') + '</div>';
  }
  body.innerHTML =
    '<div class="cm-chips">' +
      '<span class="cm-chip ' + CM_TONE[st.tone] + '">' + esc(st.text) + '</span>' +
      '<span class="cm-chip ai-' + esc(ai.tone) + '" title="' + esc(ai.note) + '">⚡ ' + esc(ai.label) + '</span>' +
      '<span class="cm-chip">📋 전체 ' + tasks.length + '건</span>' +
      (doing.length ? '<span class="cm-chip work">진행 ' + doing.length + '건</span>' : '') +
      (nr ? '<span class="cm-chip warn" title="queued 상태로 ' + esc(minsText(nr.ms)) + ' 경과 · 실제 사용량 조회 불가">미응답·소진 의심 ' + esc(minsText(nr.ms)) + '</span>' : '') +
    '</div>' +
    (c.duties ? '<p class="cm-desc">' + esc(c.duties) + '</p>' : '') +
    (st.note && st.tone !== 'rest' ? '<p class="cm-note">' + esc(st.note) + '</p>' : '') +
    (ai.tone === 'unknown' ? '<p class="cm-tiny">' + esc(ai.note) + '</p>' : '') +
    cmSec('오늘 실적', '카드에서만 보이는 상세', '<div class="cm-facts">' +
      fact('오늘 완료', doneToday.length + '건') + fact('다른 비서 지원', supN + '회') +
      fact('오류·재시도', errN + '건') + fact('평균 처리', avgMin === null ? '미확인' : avgMin + '분') +
      fact('초기화 시각', resetTxt) + '</div>') +
    collabBox +
    '<div class="cm-sec"><h3>담당 업무 바로가기 <span class="cn">2열 · 실제 건수</span></h3><div class="cm-grid">' + grid + '</div>' +
      (tasks.filter(t => ds.indexOf(t.duty) < 0).length ? '<p class="cm-tiny">분류 전 ' + tasks.filter(t => ds.indexOf(t.duty) < 0).length + '건은 오피스 화면 업무 관리에서 전체로 보입니다.</p>' : '') + '</div>' +
    popoBox + depBox + handBox +
    cmSec('업무 진행 상황', doneN + '/' + tasks.length + '건 완료',
      '<div class="cm-bar"><i style="width:' + pct + '%"></i></div>') +
    cmSec('현재 수행 중', doing.length + '건', doing.map(cmTaskRow).join(''), '진행 중인 업무가 없어요') +
    cmSec('대기 업무', waiting.length + '건', waiting.slice(0, 5).map(cmTaskRow).join('') +
      (waiting.length > 5 ? '<p class="cm-tiny">외 ' + (waiting.length - 5) + '건</p>' : ''), '대기 중인 업무가 없어요') +
    cmSec('다음 예정 업무', next.length + '건', next.map(cmTaskRow).join(''), '등록된 예정 업무가 없어요') +
    cmSec('최근 완료 업무', done.length + '건 · 최신순', done.map(cmTaskRow).join(''), '완료된 업무가 없어요') +
    cmSec('오류 및 승인 대기', (errs.length + appr.length + syncErr.length) + '건',
      errs.map(t => '<div class="cm-alert err"><b>오류</b> ' + esc(t.title) + (t.detail ? ' · ' + esc(String(t.detail).slice(0, 60)) : '') + '</div>').join('') +
      syncErr.map(([k]) => '<div class="cm-alert err"><b>동기화 오류</b> ' + esc(String((window.__S_SYNC[k] || {}).error || SYNC_LABEL[k] || k)) + '</div>').join('') +
      appr.map(t => '<div class="cm-alert wait"><b>승인 대기</b> ' + esc(t.title) + '</div>').join(''), '오류·승인 대기 없음');
}
function openCharModal(name){
  const box = $('#charModal');
  if (!box || !name) return;
  cmName = name; cmOpenTask = null;
  box.hidden = false;
  document.body.classList.add('cmopen');
  renderCharModal();
  const x = box.querySelector('.cm-x');
  if (x) x.focus();
}
function closeCharModal(){
  const box = $('#charModal');
  if (!box) return;
  box.hidden = true;
  document.body.classList.remove('cmopen');
  cmName = null; cmOpenTask = null;
}
window.openCharModal = openCharModal;

/* 동기화 대상 · 담당 (장면(scene)동기화 버튼과 같은 8영역) */
const SYNC_OWNER = {reviews:'포포', shorts:'피티', s01:'포포', s02:'슈슈', s03:'포포', s04:'슈슈', s05:'슈슈', s06:'피티'};
const SYNC_LABEL = {reviews:'매장 리뷰', shorts:'헬로호기 쇼츠', s01:'필수 확인', s02:'정기 루틴',
  s03:'체험단·일정', s04:'블로그 지수', s05:'키챌 레이더', s06:'원고 누적'};
const SYNC_KEYS = Object.keys(SYNC_OWNER);
async function setHandover(active){
  const now = nowMs();
  try{
    await patch('handover', active
      ? {active: true, from: '포포', to: '페페', reason: '포포 사용량 소진(대표님 수동 인계)', startedAt: now, returnedAt: null, by: me}
      : {active: false, returnedAt: now, by: me});
    if (!active){
      /* 업무 반환 → 포포 한도도 함께 풀어 준다 (한도 초기화) */
      const key = Object.keys(S.limits || {}).find(k => S.limits[k] && normName(S.limits[k].name) === '포포') || 'popo';
      try{ await patch('limits/' + key, {name: '포포', percent: 0, exhausted: false, resetAt: now}); }catch(e){}
    }
    toast(active ? '페페에게 포포 업무 인계를 시작했어요' : '포포 업무를 반환했어요');
    renderAll();
  }catch(e){ toast('저장하지 못했어요 · 연결을 확인해 주세요'); }
}

/* ── 렌더 ── */
let filter = null;
let mapSig = '', deskSig = '', filterSig = '', dashSig = '', quickSig = '';

function renderAll(){
  try{ window.__DEPUTY = deputyInfo(); }catch(e){}
  [renderQuick, renderMap, renderFilters, renderDesks, renderReviews, renderShorts, renderDash, renderChat, renderTasks, renderCharModal].forEach(fn => {
    try{ fn(); }catch(e){ console.warn('render failed', fn.name, e); }
  });
}
function setFilter(name){
  filter = (filter === name) ? null : name;
  renderAll();
}

/* 오피스 맵 캐릭터 좌표 (%) */
const CHAR_SPOT = {
  '포포': {x:21.5, y:64.0},
  '슈슈': {x:28.5, y:56.0},
  '슈디': {x:85.0, y:72.0},
  '피티': {x:72.5, y:57.0}
};
const LOUNGE_SPOT = [{x:46, y:42}, {x:39, y:50}, {x:53, y:50}, {x:46, y:57}];

/* 빠른 점프 칩 */
const QUICK = [
  ['@ws', '📅', '주간 근무표'],
  ['reviews', '🍕', '매장 리뷰'], ['shorts', '🎬', '헬로호기'],
  ['s01', '01', '필수 확인'], ['s02', '02', '루틴'], ['s03', '03', '체험단'],
  ['s04', '04', '지수·방문자'], ['s05', '05', '키챌 레이더'], ['s06', '06', '원고 누적']
];
function renderQuick(){
  const host = $('#quickbar');
  if (!host) return;
  const html = QUICK.map(([id, n, label]) =>
    '<button class="qchip" type="button" data-jump="' + id + '"><b>' + n + '</b>' + esc(label) + '</button>').join('');
  if (html !== quickSig){ quickSig = html; host.innerHTML = html; }
}

function renderMap(){
  const host = $('#mapChars');
  if (!host) return;
  if (isLocked()){
    /* 로그인 전: 사무실 디오라마 위에 이름표만 (업무·상태 데이터 없음) */
    const prev = PREVIEW_ASSIST.map((a, i) => {
      const spot = CHAR_SPOT[a.name] || LOUNGE_SPOT[i % LOUNGE_SPOT.length];
      return '<button class="mapchar" type="button" data-name="' + esc(a.name) + '"' +
        ' style="left:' + spot.x + '%;top:' + spot.y + '%" title="' + esc(a.name) + ' · 로그인하면 업무 현황을 볼 수 있어요">' +
        '<span>' + esc(a.name) + '</span></button>';
    }).join('');
    if (prev !== mapSig){ mapSig = prev; host.innerHTML = prev; }
    return;
  }
  let spare = 0;
  const tasks = allTasks();
  const html = assistList().map(a => {
    const live = isLive(a.id, a.name);
    const hasTask = tasks.some(t => t.owner === a.name && t.status !== '완료');
    const working = hasTask || String(a.status || '').includes('작업');
    const spot = CHAR_SPOT[a.name] || LOUNGE_SPOT[(spare++) % LOUNGE_SPOT.length];
    const stat = live ? 'on' : (working ? 'work' : 'idle');
    const reset = a.reset ? String(a.reset) : '—';
    /* 에너지바: 실제 토큰 잔량이 아니라 활동 상태를 보여 주는 참고용 게이지 */
    const hp = live ? 88 : (working ? 62 : 30);
    const cls = 'mapchar' + (filter === a.name ? ' sel' : '') + (filter && filter !== a.name ? ' dim' : '');
    return '<button class="' + cls + '" type="button" data-name="' + esc(a.name) + '"' +
      ' style="left:' + spot.x + '%;top:' + spot.y + '%"' +
      ' aria-pressed="' + (filter === a.name) + '"' +
      ' title="' + esc(a.name + ' · ' + (live ? '접속 중' : (working ? '작업 중' : '대기')) + ' (게이지는 활동 상태 참고용 · 실제 토큰 잔량 아님 · ' + (a.reset ? '리셋 ' + a.reset : '리셋 시간 미확인') + ')') + '">' +
      '<i class="st ' + stat + '" aria-hidden="true"></i><span>' + esc(a.name) + '</span>' +
      '<span class="hp" aria-hidden="true"><i class="' + stat + '" style="width:' + hp + '%"></i></span>' +
      (a.reset ? '<span class="rs">' + esc(a.reset) + '</span>' : '') + '</button>';
  }).join('');
  if (html !== mapSig){ mapSig = html; host.innerHTML = html; }
}

function renderFilters(){
  const host = $('#filters');
  if (!host) return;
  const on = onlineSet();
  const chip = (name, label, live) =>
    '<button class="fchip' + (filter === name ? ' on' : '') + '" type="button" data-name="' + esc(name || '') + '">' +
    (live !== null ? '<i class="st' + (live ? ' on' : '') + '" aria-hidden="true"></i>' : '') + esc(label) + '</button>';
  const html = chip('', '전체', null) + assistList().map(a => chip(a.name, a.name, on.has(a.name))).join('');
  if (html !== filterSig){ filterSig = html; host.innerHTML = html; }
  const all = $('#allBtn');
  if (all){ all.hidden = !filter; }
}

function taskRow(t){
  return '<li class="trow' + (t.status === '완료' ? ' done' : '') + '" data-id="' + esc(t.id) + '">' +
    '<button class="tstat s-' + esc(t.status) + '" type="button" data-cycle title="눌러서 상태 바꾸기 (대기→진행중→완료)">' + esc(t.status) + '</button>' +
    '<span class="ttx">' + esc(t.title) + '</span>' +
    '<button class="tdel" type="button" data-del title="삭제">×</button>' +
  '</li>';
}

/* ── 통합 비서 현황 (v9l · 지시 -mx3fababh8wae) ────────────────────
   기본 카드 = 캐릭터 얼굴 · 이름 · 현재 상태 · 진행 중인 업무 · HP(잔여 사용량)만.
   상세 업무·협업 현황·오늘 실적·초기화 시각은 카드를 누르면 캐릭터 상세 팝업에서 본다.
   (구 '오늘의 데스크' 카드와 '비서 현황' 카드를 하나로 합친 것 — 데이터·기능은 그대로) */
function deskHTML(a, tasks, live, idx, ghost){
  const pend = tasks.filter(t => t.status !== '완료').sort(sortPending);
  const doing = tasks.filter(t => t.status === '진행중').sort((x, y) => y.at - x.at);
  const nr = ghost ? null : nonRespOf(a.name);
  const st = ghost ? {text: '담당 미지정'} : charStatus(charInfo(a.name), tasks);
  const use = ghost ? {known: false, used: null, reset: ''} : usageOf(a.name);
  const tag = ghost ? '<span class="ptag num">미지정</span>'
    : nr ? '<span class="ptag warn" title="queued 상태로 ' + esc(minsText(nr.ms)) + ' 경과 · 실제 사용량을 확인할 수 없어 \'소진 의심\'으로 표시">미응답·소진 의심</span>'
    : live ? '<span class="ptag on">' + esc(st.text) + '</span>'
    : '<span class="ptag">' + esc(st.text) + '</span>';
  const face = a.face || a.emoji || (ghost ? '📌' : faceOf(a.name));
  const key = ghost ? '' : (CHAR_KEY[a.name] || '');
  const av = key
    ? '<img class="dfp" src="assets/id_' + key + '.png" alt="' + esc(a.name) + ' 증명사진" loading="lazy">'
    : '<span class="dfe" aria-hidden="true">' + esc(face) + '</span>';
  const sum = doing.length
    ? (doing[0].title + (doing.length > 1 ? ' 외 ' + (doing.length - 1) + '건' : ''))
    : ghost ? '담당이 아직 정해지지 않은 일'
    : (pend.length ? '진행 중 업무 없음 · 대기 ' + pend.length + '건' : '지금 맡은 일이 없어요');
  /* HP 게이지: 실제 사용량 기록이 있을 때만 채우고, 없으면 '미확인' + 마지막 조회 시각 */
  const hp = use.known
    ? '<span class="dhp-b" title="사용 ' + use.used + '%"><i style="width:' + use.used + '%"></i></span>' +
      '<span class="dhp-t">사용 ' + use.used + '%' + (use.reset ? ' · 초기화 ' + use.reset : '') + '</span>'
    : '<span class="dhp-unk" title="실제 잔여 사용량을 조회할 수 없어 추정치를 넣지 않습니다">⚡ 사용량 미확인' +
      (lastRootAt ? ' · ' + hhmm(lastRootAt) + ' 조회' : '') + '</span>';
  const cls = 'desk' + (filter === a.name ? ' sel' : '') + (filter && filter !== a.name ? ' dim' : '');
  const role = ghost ? '' : (a.role || CHAR_ROLE[a.name] || '비서');
  return '<div class="' + cls + '" data-pick="' + esc(ghost ? '' : a.name) + '"' +
    (ghost ? '' : ' role="button" tabindex="0" aria-label="' + esc(a.name + ' 상세 보기') + '"') +
    ' title="' + esc(ghost ? '담당 미지정' : (a.name + ' · ' + role + ' · 눌러서 상세 보기')) + '">' +
    '<div class="df' + (key ? ' ph' : '') + '">' + av + '<i class="b' + (live ? ' on' : '') + '"></i></div>' +
    '<div class="dm">' +
      '<div class="dn">' + esc(a.name) + ' ' + tag + '</div>' +
      '<div class="dsum">' + esc(sum) + '</div>' +
      '<div class="dhp">' + hp + '</div>' +
    '</div></div>';
}

function renderDesks(){
  const host = $('#rosterList');
  if (!host) return;
  const list = assistList();
  const on = onlineSet();
  const byOwner = {};
  allTasks().forEach(t => { (byOwner[t.owner] = byOwner[t.owner] || []).push(t); });
  if (!list.length){ host.innerHTML = '<div class="empty">아직 등록된 비서가 없어요</div>'; return; }
  const shown = filter ? list.filter(a => a.name === filter) : list;
  let html = shown.map(a => deskHTML(a, byOwner[a.name] || [], on.has(a.name), list.indexOf(a) + 1)).join('');
  if (!filter && byOwner['미지정'] && byOwner['미지정'].some(t => t.status !== '완료')){
    html += deskHTML({name:'담당 미지정', face:'📌'}, byOwner['미지정'], false, 0, true);
  }
  if (html !== deskSig){ deskSig = html; host.innerHTML = html; }
  const meta = $('#teamMeta');
  if (meta){
    const nrN = list.filter(a => nonRespOf(a.name)).length;
    const cfN = confirmTasks().length;
    meta.textContent = list.length + '명 · 실시간' + (nrN ? ' · 미응답 ' + nrN : '') + (cfN ? ' · 확인 필요 ' + cfN : '');
  }
  renderKpis();
}

function renderKpis(){
  const host = $('#kpis');
  if (!host) return;
  const k = (S.dashboard && S.dashboard.kpi) || [];
  /* v9l: KPI 데이터가 없으면 빈 상자를 그리지 않는다(중복·불필요 여백 제거) */
  host.hidden = !k.length;
  host.innerHTML = k.length
    ? k.map(x => '<div class="kpi"><div class="kv">' + esc(x.n) + '<small>' + esc(x.unit || '') + '</small></div><div class="kl">' + esc(x.label) + '</div></div>').join('')
    : '';
}

/* 🍕 매장 리뷰 현황판 */
let revSig = '';
function starText(avg){
  if (avg === null || avg === undefined || avg === '') return '';
  const a = Number(avg);
  if (!isFinite(a)) return '';
  const full = Math.round(a);
  let s = '';
  for (let i = 0; i < 5; i++) s += (i < full ? '★' : '☆');
  return s + ' ' + a.toFixed(1);
}
function renderReviews(){
  const host = $('#reviewSect');
  if (!host) return;
  const D = (S.dashboard && S.dashboard.reviews) || null;
  if (!D || !D.channels){
    if (revSig !== 'none'){ revSig = 'none'; host.innerHTML = ''; }
    return;
  }
  const chans = D.channels.map(c => {
    const waiting = (c.count === null || c.count === undefined);
    const cnt = waiting ? '확인 중' : (Number(c.count) + '<small>건</small>');
    const star = waiting ? '<div class="rvs none">별점 확인 중</div>'
      : (c.avg === null || c.avg === undefined ? '<div class="rvs none">별점 —</div>' : '<div class="rvs">' + starText(c.avg) + '</div>');
    const tot = (c.total !== null && c.total !== undefined)
      ? '<div class="rvt2">누적 ' + Number(c.total).toFixed(1) + '점' + (c.totalCount ? ' · ' + c.totalCount + '건' : '') + '</div>'
      : '<div class="rvt2 dim">누적 평균 —</div>';
    const un = (c.unanswered === null || c.unanswered === undefined) ? ''
      : '<div class="rvu' + (Number(c.unanswered) > 0 ? ' hot' : '') + '">미답변 ' + c.unanswered + '</div>';
    return '<div class="rv' + (waiting ? ' wait' : '') + '">' +
      '<div class="rvn">' + esc(c.name) + '</div>' +
      '<div class="rvc"' + (waiting ? ' style="font-size:13px;padding:4px 0"' : '') + '>' + cnt + '</div>' +
      star + tot + un +
      '<div class="rvnote">' + esc(c.note || '') + '</div>' +
    '</div>';
  }).join('');
  const o = D.overall || {};
  const total = '<div class="rvtotal"><span>총 평균 별점</span><b>' +
      (o.avg === null || o.avg === undefined ? '—' : '★ ' + Number(o.avg).toFixed(1)) + '</b>' +
      '<span class="rvt">' + esc(o.basis || '') + '</span></div>';
  const html = '<section class="sect" id="reviews">' +
    '<div class="shead"><span class="snum">🍕</span>' +
      '<div class="st1"><h3>매장 리뷰 현황판</h3><p class="ssub">' + esc(D.store || '') + ' · ' + esc(D.dayLabel || '') + '</p></div>' +
      '<span class="badge real">' + esc(D.source ? '10시 점검' : '실데이터') + '</span>' +
    '</div>' + '<div class="rvgrid">' + chans + '</div>' + total +
    '<p class="foot">' + esc(D.avgNote || '') + '</p></section>';
  if (html !== revSig){ revSig = html; host.innerHTML = html; }
}

/* 🎬 헬로호기 쇼츠 진행상황판 */
let shortSig = '';
function markCell(v){
  const done = String(v || '') === 'O' || String(v || '') === '✓';
  return '<span class="mk' + (done ? ' ok' : '') + '">' + (done ? '✓' : '·') + '</span>';
}
function renderShorts(){
  const host = $('#shortsSect');
  if (!host) return;
  const D = (S.dashboard && S.dashboard.shorts) || null;
  if (!D || !D.items){
    if (shortSig !== 'none'){ shortSig = 'none'; host.innerHTML = ''; }
    return;
  }
  const sum = D.summary || {};
  const rows = D.items.map(it =>
    '<div class="srow"><div class="snm"><b>' + esc(it.no) + '편</b>' + esc(it.title) + '</div>' +
      markCell(it.video) + markCell(it.audio) + markCell(it.final) + markCell(it.upload) + '</div>').join('');
  const html = '<section class="sect" id="shorts">' +
    '<div class="shead"><span class="snum" style="font-size:15px">🎬</span>' +
      '<div class="st1"><h3>헬로호기 쇼츠 진행상황판</h3><p class="ssub">' + esc(D.series) + ' · ' + esc(D.sub || '') + '</p></div>' +
      '<span class="badge real">실데이터</span>' +
    '</div>' +
    '<div class="shead2"><span class="sh1">영상</span><span>소리</span><span>완성본</span><span>업로드</span></div>' +
    rows +
    '<div class="ssum">영상 ' + esc(sum.video) + '편 · 소리 입힌 편 ' + esc(sum.audio) + ' · 완성본 ' + esc(sum.final) + ' · 업로드 ' + esc(sum.upload) + '편</div>' +
  '</section>';
  if (html !== shortSig){ shortSig = html; host.innerHTML = html; }
}

/* ───── 실데이터 6종 렌더 ───── */
function sectShell(id, n, title, sub, badge){
  const cls = badge === '실데이터' ? 'real' : (badge === '기록값' ? 'rec' : 'est');
  return '<section class="sect" id="' + id + '">' +
    '<div class="shead"><span class="snum">' + n + '</span>' +
    '<div class="st1"><h3>' + esc(title) + '</h3><p class="ssub">' + esc(sub) + '</p></div>' +
    (badge ? '<span class="badge ' + cls + '">' + esc(badge) + '</span>' : '') +
    '</div>';
}

function rS01(d){
  if (!d) return '';
  const counts = (d.counts || []).map((c, i) =>
    '<div class="tile"><div class="tv ' + (i === 0 ? 'rose' : i === 1 ? 'blue' : 'amber') + '">' + esc(c.n) + '</div><div class="tl">' + esc(c.label) + '</div></div>').join('');
  const items = (d.items || []).map((it, i) => {
    const tagCls = it.tag === '확인 필요' ? 'wait' : (it.tag === '발행 대기' ? 'pub' : '');
    const approved = !!it.approved;
    return '<div class="aitem">' +
      '<div class="atop"><span class="atag ' + tagCls + '">' + esc(it.tag) + '</span>' +
        '<span class="atitle">' + esc(it.title) + '</span></div>' +
      '<p class="anote">' + esc(it.note) + '</p>' +
      '<div class="afoot"><span class="awho">' + esc(it.who) + '</span>' +
        '<span class="add">' + esc(it.dday || '') + '</span>' +
        '<button class="approve' + (approved ? ' done' : '') + '" type="button" data-approve="' + i + '">' +
          (approved ? '전달됨 ✓' : (it.tag === '발행 대기' ? '확인' : '승인')) + '</button>' +
      '</div></div>';
  }).join('');
  return sectShell('s01', '01', d.title, d.sub, d.badge) +
    '<div class="tiles">' + counts + '</div>' + items +
    '<p class="foot">' + esc(d.foot || '') + '</p></section>';
}

function rS02(d){
  if (!d) return '';
  const rows = (d.routines || []).map(r =>
    '<div class="rt' + (r.status === '정상' ? '' : ' warn') + '">' +
      '<div class="rtop"><span class="rtime">' + esc(r.time) + '</span>' +
        '<span class="rstat' + (r.status === '정상' ? '' : ' warn') + '">' + esc(r.status) + '</span></div>' +
      '<div class="rtitle">' + esc(r.title) + ' <span class="ptag">' + esc(r.who) + '</span></div>' +
      '<div class="rnote">' + esc(r.note) + '</div>' +
      '<div class="rfoot"><span class="last">마지막 ' + esc(r.last) + (r.dur && r.dur !== '—' ? ' · ' + esc(r.dur) : '') + '</span></div>' +
    '</div>').join('');
  const broken = Number(d.broken || 0);
  const ok = '<div class="okbox"><span class="ic">✓</span><span>' +
    (broken === 0 ? '막힌 루틴이 없습니다 — 모든 루틴이 정상입니다' : '막힌 루틴 ' + broken + '건 — 담당 비서가 재로그인/재실행하면 풀립니다') +
    '</span></div>';
  return sectShell('s02', '02', d.title, d.sub, d.badge) + rows + ok + '</section>';
}

function rS03(d){
  if (!d) return '';
  const rows = (d.deadlines || []).map(x => {
    const hot = /D-([0-5])$|D-DAY/.test(x.dday || '');
    return '<div class="dl">' +
      '<div class="dtop"><span class="dday' + (hot ? ' hot' : '') + '">' + esc(x.dday) + '</span>' +
      '<span class="dtitle">' + esc(x.title) + '</span></div>' +
      '<div class="dkind">' + esc(x.kind) + '</div>' +
      '<div class="dfoot"><span class="awho">' + esc(x.who) + '</span><span>마감 ' + esc(x.date) + (x.est ? ' (추정)' : '') + '</span></div>' +
      '<div class="dnote">' + esc(x.note) + '</div>' +
    '</div>';
  }).join('');
  const nw = d.newest || {};
  const newest = '<div class="okbox"><span class="ic">＋</span><span>신규 체험단 ' +
    (nw.n === null || nw.n === undefined ? '확인 불가' : nw.n + '건') + ' · ' + esc(nw.note) + '</span></div>';
  return sectShell('s03', '03', d.title, d.sub, d.badge) + rows + newest + '</section>';
}

function rS04(d){
  if (!d) return '';
  const blogs = (d.blogs || []).map(b => {
    const pct = Math.max(0, Math.min(100, Number(b.index) || 0));
    const chips = (b.chips || []).slice(0, 3).map(c => '<span class="c2 ' + esc(c.tone || '') + '">' + esc(c.k) + ' ' + esc(c.v) + '</span>').join('');
    return '<div class="blog">' +
      '<div class="btop"><div class="bf">🐻</div><div><div class="bn">' + esc(b.name) + '</div>' +
        '<div class="bh">' + esc(b.handle) + ' · ' + esc(b.owner) + '</div></div></div>' +
      '<div class="idxbox"><span class="idxv">' + esc(b.index) + '<small> /100</small></span>' +
        '<span class="idxg">' + esc(b.grade) + ' · ' + esc(b.rank) + '</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="vis">' +
        '<div class="v"><div class="vv">' + esc(b.visitors7) + '명</div><div class="vl">최근 7일 방문자</div></div>' +
        '<div class="v"><div class="vv">' + esc(b.growth) + '</div><div class="vl">직전 주 ' + esc(b.visitorsPrev) + '명 대비</div></div>' +
      '</div>' +
      '<div class="chips2">' + chips + '</div>' +
      '<div class="basis">목표 ' + esc(b.goal || '—') + ' · ' + esc(b.basis || '') + '</div>' +
    '</div>';
  }).join('');
  return sectShell('s04', '04', d.title, d.sub, d.badge) + blogs + '</section>';
}

function rS05(d){
  if (!d) return '';
  const maxAll = Math.max(1, ...(d.topics || []).map(t => Number(t.all) || 0));
  const topics = (d.topics || []).map(t => {
    const pct = Math.round((Number(t.n) || 0) / maxAll * 100);
    return '<div class="tbar"><span class="tn">' + esc(t.topic) + '</span>' +
      '<span class="tb"><i style="width:' + pct + '%"></i></span>' +
      '<span class="tv">' + esc(t.n) + ' / ' + esc(t.all) + '</span></div>';
  }).join('');
  const radar = (d.radar || []).slice(0, 3).map((r, i) =>
    '<div class="rrow"><span class="rk">' + (i + 1) + '</span>' +
      '<span class="rkw">' + esc(r.kw) + '</span>' +
      '<span class="c2">' + esc(r.field) + '</span>' +
      '<span class="rrank">' + esc(r.rank) + '<small>위</small></span></div>').join('');
  const old = (d.radar || []).every(r => String(r.date || '') < '2026-11-25');
  return sectShell('s05', '05', d.title, d.sub, d.badge) +
    '<div class="tiles"><div class="tile"><div class="tv">' + esc(d.thisWeek) + '</div><div class="tl">이번 주 참여 후보</div></div>' +
    '<div class="tile"><div class="tv blue">' + esc(d.confirmed) + '</div><div class="tl">공식 등록 확인</div></div>' +
    '<div class="tile"><div class="tv amber">' + esc(d.total) + '</div><div class="tl">시트 전체 키워드</div></div></div>' +
    topics +
    '<div class="radar"><div class="rhead">키챌 레이더 · 상위 유지 키워드 <span class="badge ' + (old ? 'est' : 'real') + '">' + (old ? '재확인 필요' : '실데이터') + '</span></div>' +
      radar + '</div></section>';
}

function rS06(d){
  if (!d) return '';
  const days = d.days || [];
  const maxN = Math.max(1, ...days.map(x => Number(x.n) || 0));
  const chart = days.map(x => {
    const h = Math.round((Number(x.n) || 0) / maxN * 62) + 3;
    return '<div class="dcol"><span class="dv">' + (x.n || 0) + '</span>' +
      '<div class="db' + ((x.n || 0) === 0 ? ' zero' : '') + '" style="height:' + h + 'px"></div>' +
      '<span class="dl2">' + esc(x.d) + (x.date ? '<br>' + esc(x.date) : '') + '</span></div>';
  }).join('');
  const cats = (d.categories || []).map(c => {
    const pct = Math.round((Number(c.pub) || 0) / Math.max(1, Number(c.n) || 1) * 100);
    return '<div class="cat"><span class="cn">' + esc(c.name) + '</span>' +
      '<span class="cb"><i style="width:' + pct + '%"></i></span>' +
      '<span class="cv">' + esc(c.n) + '편 · 발행 ' + esc(c.pub) + '</span></div>';
  }).join('');
  const pct = Math.round((Number(d.published) || 0) / Math.max(1, Number(d.total) || 1) * 100);
  return sectShell('s06', '06', d.title, d.sub, d.badge) +
    '<div class="subline"><span class="b"></span>이번 주 발행 <span class="cnt">' + esc(d.weekPublish) + '편</span></div>' +
    '<div class="dchart">' + chart + '</div>' +
    '<div class="tiles"><div class="tile"><div class="tv">' + esc(d.total) + '</div><div class="tl">누적 원고</div></div>' +
    '<div class="tile"><div class="tv blue">' + esc(d.published) + '</div><div class="tl">발행 완료</div></div>' +
    '<div class="tile"><div class="tv rose">' + esc(d.pending) + '</div><div class="tl">보유·미발행</div></div></div>' +
    '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
    '<div class="subline" style="margin-top:14px"><span class="b"></span>주제별 보유·발행</div>' +
    cats + '</section>';
}

function renderDash(){
  const host = $('#dashSections');
  if (!host) return;
  const D = S.dashboard || {};
  const html = rS01(D.s01) + rS02(D.s02) + rS03(D.s03) + rS04(D.s04) + rS05(D.s05) + rS06(D.s06);
  if (html !== dashSig){
    dashSig = html;
    host.innerHTML = html || '<div class="card"><div class="empty">대시보드 데이터를 불러오는 중이에요</div></div>';
  }
}

/* 회의실 */
function mentionize(txt){
  return esc(txt).replace(/(@[가-힣A-Za-z0-9_]+)/g, m => '<span class="mention">' + m + '</span>');
}
let chatTopId = null;
function fmtBytes(n){
  n = Number(n) || 0;
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + 'KB';
  return (n / 1024 / 1024).toFixed(1) + 'MB';
}
function attListOf(m){
  return Array.isArray(m && m.attachments) ? m.attachments.filter(a => a && a.dataUrl) : [];
}
function attachmentsHTML(list){
  const imgs = list.map((a, i) => ({ a, i })).filter(x => /^image\//.test(String(x.a.type || '')));
  const files = list.map((a, i) => ({ a, i })).filter(x => !/^image\//.test(String(x.a.type || '')));
  let h = '';
  if (imgs.length){
    h += '<div class="atts imgs">' + imgs.map(x =>
      '<button class="att-img" type="button" data-full="' + x.i + '" title="' + esc(x.a.name || '사진') + '">' +
      '<img src="' + x.a.dataUrl + '" alt="' + esc(x.a.name || '사진') + '" loading="lazy"></button>').join('') + '</div>';
  }
  if (files.length){
    h += '<div class="atts files">' + files.map(x =>
      '<a class="att-file" href="' + x.a.dataUrl + '" download="' + esc(x.a.name || 'file') + '">' +
      '<span class="fi">📄</span><span class="fn">' + esc(x.a.name || 'file') + '</span>' +
      '<span class="fs">' + fmtBytes(x.a.size) + '</span></a>').join('') + '</div>';
  }
  return h;
}
/* ───── 실시간 지시: 확인 관리·필터·검색·더 보기 / 메시지 수정·삭제 ───── */
const CHAT_PAGE = 20;
let chatStatus = 'all';        /* all | unread(미확인) | read(확인 완료) */
let chatPeriod = 'all';        /* all(전체 기간) | today(오늘만) */
let chatQuery = '';
let chatLimit = CHAT_PAGE;
let editingId = null;

function msgList(){
  return Object.entries(S.messages || {}).map(([id,m]) => ({id, ...(m||{})}))
    .filter(m => m.text || attListOf(m).length)
    .sort((a,b) => Number(b.at||0) - Number(a.at||0));
}
function msgDone(m){
  return !!(m && (m.done === true || m.done === 'true' || String(m.status || '') === '완료'));
}
function startOfTodayMs(){
  const d = new Date(); d.setHours(0,0,0,0); return d.getTime();
}
function chatBase(){
  const q = chatQuery.trim().toLowerCase();
  const today = startOfTodayMs();
  return msgList().filter(m => {
    if (chatPeriod === 'today' && Number(m.at || 0) < today) return false;
    if (q){
      const hay = (String(m.text || '') + ' ' + String(normName(m.by) || '')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });
}
function chatFiltered(){
  return chatBase().filter(m => {
    if (chatStatus === 'unread') return msgUnread(m);
    if (chatStatus === 'read') return !m.system && msgConfirmed(m);
    return true;
  });
}
function chatCounts(){
  const base = chatBase();
  return {unread: base.filter(msgUnread).length, read: base.filter(m => !m.system && msgConfirmed(m)).length};
}
function syncChatFilterBar(){
  const c = chatCounts();
  $$('#chatFilters [data-st]').forEach(b => {
    const key = b.getAttribute('data-st');
    const on = key === chatStatus;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const lb = b.getAttribute('data-lb') || b.textContent;
    b.textContent = key === 'unread' ? '미확인 (' + c.unread + ')' : lb;
  });
  $$('#chatFilters [data-pd]').forEach(b => {
    const on = b.getAttribute('data-pd') === chatPeriod;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const s = $('#chatSearch');
  if (s && s.value !== chatQuery) s.value = chatQuery;
}
function setChatCounter(shown, total){
  const c = $('#chatCount');
  if (c) c.textContent = '표시 ' + shown + ' / 전체 ' + total + '건';
  const b = $('#chatMoreBtn');
  if (b){
    const rest = Math.max(0, total - shown);
    b.hidden = rest <= 0;
    b.textContent = '↑ 이전 대화 더 보기 +' + Math.min(CHAT_PAGE, rest) + '건';
  }
}
function msgHTML(m, first){
  const who = normName(m.by);
  const mine = isMineMsg(m);
  const sys = !!m.system;
  const atts = attListOf(m);
  const confirmed = msgConfirmed(m);
  const editing = editingId === m.id;
  const mid = m.id;
  const body = editing
    ? '<form class="editform" data-eform="' + esc(mid) + '">' +
        '<textarea data-etext rows="2" aria-label="메시지 수정">' + esc(m.text || '') + '</textarea>' +
        '<div class="ebtns"><button class="btn sm" type="submit">저장</button>' +
        '<button class="actbtn" type="button" data-ecancel="' + esc(mid) + '">취소</button></div>' +
      '</form>'
    : ((m.text ? '<div class="tx">' + mentionize(dispText(m.text)) + '</div>' : '') +
       (atts.length ? attachmentsHTML(atts) : ''));
  let acts = '';
  if (!editing && !sys){
    acts = mine
      ? '<button class="actbtn" type="button" data-mdedit="' + esc(mid) + '" title="메시지 수정">수정</button>' +
        '<button class="actbtn del" type="button" data-mddel="' + esc(mid) + '" title="메시지 삭제">삭제</button>'
      : '<button class="actbtn cf' + (confirmed ? ' on' : '') + '" type="button" data-mdconf="' + esc(mid) + '" title="' +
          (confirmed ? '미확인으로 되돌리기' : '이 메시지를 확인 완료로 표시') + '">' + (confirmed ? '되돌리기' : '확인 완료') + '</button>';
  }
  const cls = 'msg' + (mine ? ' me' : '') + (sys ? ' sys' : '') +
    (!mine && !sys && confirmed ? ' read' : '') + (!mine && !sys && !confirmed ? ' unread' : '');
  return '<div class="' + cls + '" data-mid="' + esc(mid) + '">' +
    '<div class="avatar">' + (sys ? '🔔' : faceOf(who)) + '</div>' +
    '<div class="bubble"><div class="nm">' + esc(sys ? '변경 알림 · ' + String(m.kind || '시스템') : (who || '비서')) +
      (m.editedAt ? '<span class="edtag">수정됨</span>' : '') +
      (!mine && !sys && confirmed ? '<span class="edtag ok">확인</span>' : '') +
      (first && msgUnread(m) ? '<span class="newtag">최근</span>' : '') + '</div>' +
      body +
      '<div class="ts">' + hhmm(m.at) + (acts ? '<span class="acts">' + acts + '</span>' : '') + '</div></div></div>';
}
function renderChat(force){
  const box = $('#chatbox');
  if (!box) return;
  syncChatFilterBar();
  /* 최신 메시지가 맨 위로 오도록(at 내림차순) 정렬 */
  const list = msgList();
  if (!list.length){
    chatTopId = null; editingId = null;
    box.innerHTML = '<div class="empty">아직 대화가 없어요. 첫 마디를 남겨 보세요 🐼</div>';
    setChatCounter(0, 0);
    return;
  }
  /* 수정 중에는 목록을 다시 그리지 않아 입력 중인 내용을 지킨다 */
  if (!force && editingId && box.querySelector('[data-eform]')) return;
  if (editingId && !S.messages[editingId]) editingId = null;
  const filtered = chatFiltered();
  const total = filtered.length;
  const shown = filtered.slice(0, Math.max(CHAT_PAGE, chatLimit));
  box.innerHTML = shown.length
    ? shown.map((m, i) => msgHTML(m, i === 0)).join('')
    : '<div class="empty">조건에 맞는 대화가 없어요 · 필터나 검색어를 바꿔 보세요</div>';
  setChatCounter(shown.length, total);
  /* 새 메시지가 오면 맨 위(최신)로 올려 바로 보이게 */
  if (shown.length && chatTopId !== shown[0].id){ chatTopId = shown[0].id; box.scrollTop = 0; }
}
function focusEditBox(){
  const ta = $('#chatbox').querySelector('[data-eform] textarea');
  if (!ta) return;
  ta.focus();
  try{ ta.setSelectionRange(ta.value.length, ta.value.length); }catch(e){}
}
async function saveMsgEdit(id){
  const m = S.messages[id];
  const ta = $('#chatbox').querySelector('[data-eform] textarea');
  if (!m){ editingId = null; renderChat(); return; }
  const text = ta ? ta.value.trim() : '';
  if (!text && !attListOf(m).length){ toast('내용을 적어 주세요'); return; }
  const before = String(m.text || '');
  const boss = normName(m.by) === '대표님';
  const hadHandled = boss && msgHandled(m);
  try{
    if (hadHandled) await leaveMsgNotice('edit', {id: m.id, text: text, by: m.by}, before);
    await patch('messages/' + id, {text: text, editedAt: nowMs()});
    m.text = text; m.editedAt = nowMs();
    editingId = null; renderChat(); toast(hadHandled ? '수정했고 담당 비서에게 알림을 남겼어요' : '메시지를 수정했어요');
  }catch(e){ toast('수정하지 못했어요 · 연결을 확인해 주세요'); }
}
async function delMsg(id){
  const m = S.messages[id];
  if (!m) return;
  if (!confirm('이 메시지를 삭제할까요? 되돌릴 수 없어요.')) return;
  const preview = String(m.text || '').slice(0, 24);
  const before = String(m.text || '');
  const boss = normName(m.by) === '대표님';
  try{
    if (boss && msgHandled(m)){
      try{ await leaveMsgNotice('del', m, before); }
      catch(err){ toast('변경 알림을 남기지 못해 삭제를 멈췄어요 · 잠시 뒤 다시 시도해 주세요'); return; }
    }
    await remove('messages/' + id);
    delete S.messages[id];
    if (editingId === id) editingId = null;
    renderChat(); toast(preview ? '「' + preview + '…」 메시지를 삭제했어요' : '메시지를 삭제했어요');
  }catch(e){ toast('삭제하지 못했어요 · 연결을 확인해 주세요'); }
}
async function toggleMsgConfirmed(id){
  const m = S.messages[id];
  if (!m) return;
  const next = !msgConfirmed(m);
  try{
    await patch('messages/' + id, {confirmed: next, confirmedAt: next ? nowMs() : null, confirmedBy: next ? me : null});
    m.confirmed = next;
    if (next){ m.confirmedAt = nowMs(); m.confirmedBy = me; }
    else { delete m.confirmedAt; delete m.confirmedBy; }
    renderChat(); toast(next ? '확인 완료로 표시했어요' : '미확인으로 되돌렸어요');
  }catch(e){ toast('바꾸지 못했어요 · 연결을 확인해 주세요'); }
}

/* ── 주간 근무표 (/secure/weeklySchedules/[주 시작일]) ── */
const WS = {pending:null, seq:0};
const WS_DAYS = ['월','화','수','목','금','토','일'];
const WS_TEXT = {R:'휴무', Y:'휴무', G:'불가', O:'10:30–22:00'};
function wsEl(id){ return document.getElementById(id); }
function wsMonday(v){
  const d = new Date(v + 'T12:00:00Z');
  if (!Number.isFinite(+d)) throw Error('날짜 오류');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0,10);
}
function wsShift(v, n){
  const d = new Date(v + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0,10);
}
function wsToday(){ return new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date()); }
function wsAllowed(){ return !!(auth && auth.currentUser && ALLOW_EMAILS.includes(String(auth.currentUser.email || '').toLowerCase())); }
function wsMask(n){
  const a = Array.from(String(n == null ? '' : n).trim());
  if (!a.length) return '';
  return a.length >= 3 ? a[0] + '*'.repeat(a.length - 2) + a[a.length - 1] : a[0] + '*';
}
function wsValidate(x){
  if (!x || typeof x.week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.week) || wsMonday(x.week) !== x.week
      || !Array.isArray(x.rows) || !x.rows.length || x.rows.length > 100) throw Error('근무표 형식 오류');
  return {
    week: x.week,
    events: (Array.isArray(x.events) ? x.events : []).slice(0, 30).map(v => String(v).slice(0, 120)),
    rows: x.rows.map(r => {
      if (!r.name || !Array.isArray(r.days) || r.days.length !== 7
          || !r.days.every(v => typeof v === 'string' && /^(R|Y|G|O|\d{2}:\d{2}[–-]\d{2}:\d{2})$/.test(v))
          || !Number.isFinite(r.hours) || r.hours < 0 || r.hours > 168) throw Error('직원 근무시간 형식 오류');
      return {
        name: wsMask(r.name),
        role: ['대표','부점장','직원'].includes(r.role) ? r.role : '직원',
        hours: r.hours,
        days: r.days
      };
    }),
    counts: Array.isArray(x.counts) && x.counts.length === 7 && x.counts.every(n => Number.isFinite(n) && n >= 0) ? x.counts : []
  };
}
function wsRender(x){
  const view = wsEl('wsView'), meta = wsEl('wsMeta'), ev = wsEl('wsEvents');
  if (!view) return;
  view.innerHTML = '';
  if (ev) ev.innerHTML = '';
  if (!x){ if (meta) meta.textContent = '—'; wsBoard(null); return; }
  if (ev) ev.innerHTML = x.events.length
    ? x.events.map(e => '<span class="wsev">' + esc(e) + '</span>').join('')
    : '<span class="wsev none">등록된 행사 없음</span>';
  let h = '<table><thead><tr><th>이름</th>'
    + WS_DAYS.map((l, i) => '<th>' + l + '<span class="wshd">' + wsShift(x.week, i).slice(5).replace('-', '/') + '</span></th>').join('')
    + '<th>시간</th></tr></thead><tbody>';
  for (const r of x.rows){
    h += '<tr><td>' + esc(r.name) + '<small>' + esc(r.role) + '</small></td>'
      + r.days.map(v => '<td class="shift ' + (['R','Y','G','O'].includes(v) ? v : '') + '">' + esc(WS_TEXT[v] || v) + '</td>').join('')
      + '<td>' + r.hours + 'h</td></tr>';
  }
  if (x.counts.length) h += '<tr class="wscount"><th>출근 인원</th>' + x.counts.map(n => '<td>' + n + '</td>').join('') + '<td></td></tr>';
  view.innerHTML = h + '</tbody></table>';
  if (meta) meta.textContent = x.week.slice(5).replace('-', '/') + '~' + wsShift(x.week, 6).slice(5).replace('-', '/')
    + ' · ' + x.rows.length + '명' + (x.counts.length ? ' · 출근 ' + x.counts.join('·') + '명' : '');
  wsBoard(x);
}
/* 오피스 벽면 전광판(#wallBoard) 의 주간 근무표 미니 보드 */
function wsBoard(x){
  const g = wsEl('wbGrid'), r = wsEl('wbRange'), f = wsEl('wbFoot');
  if (!g) return;
  if (!wsAllowed()){
    g.innerHTML = '<span class="wb-lock">🔒 로그인하면 근무표가 열려요</span>';
    if (r) r.textContent = '';
    if (f) f.textContent = '';
    return;
  }
  if (!x){
    g.innerHTML = '<span class="wb-lock">등록된 근무표가 없어요</span>';
    if (r) r.textContent = '';
    if (f) f.textContent = '';
    return;
  }
  let h = '<span class="wb-h"></span>' + WS_DAYS.map(l => '<span class="wb-h">' + l + '</span>').join('');
  for (const row of x.rows){
    h += '<span class="wb-nm">' + esc(row.name) + '</span>'
      + row.days.map(v => '<span class="wb-c ' + (['R','Y','G','O'].includes(v) ? v : '') + '"></span>').join('');
  }
  g.innerHTML = h;
  if (r) r.textContent = x.week.slice(5).replace('-', '/') + '~' + wsShift(x.week, 6).slice(5).replace('-', '/');
  if (f) f.innerHTML = x.counts.length ? '출근 <b>' + x.counts.join('·') + '</b>명' : '';
}
async function wsRequest(week, method, data){
  if (!wsAllowed()) throw Error('로그인 필요');
  const opt = {method: method || 'GET', cache: 'no-store'};
  if (method === 'PUT'){ opt.headers = {'Content-Type':'application/json'}; opt.body = JSON.stringify(data); }
  const res = await fetch(DB_URL + '/' + SECURE_ROOT + '/weeklySchedules/' + week + '.json' + await authQs(), opt);
  if (!res.ok) throw Error('저장소 접근 실패 (' + res.status + ')');
  return res.json();
}
async function wsLoad(week){
  const n = ++WS.seq; WS.pending = null;
  const view = wsEl('wsView'), status = wsEl('wsStatus'), save = wsEl('wsSave'), date = wsEl('wsDate');
  if (!view || !status || !date) return;
  if (save) save.disabled = true;
  view.innerHTML = '';
  if (!wsAllowed()){ status.textContent = '로그인하면 근무표가 열려요.'; return; }
  try{ date.value = wsMonday(week || date.value || wsToday()); }
  catch(e){ date.value = wsToday(); }
  status.textContent = '불러오는 중…';
  try{
    const x = await wsRequest(date.value);
    if (n !== WS.seq || !wsAllowed()) return;
    wsRender(x ? wsValidate(x) : null);
    status.textContent = x ? '저장된 근무표' : '등록된 근무표가 없습니다.';
  }catch(e){
    if (n === WS.seq){ status.textContent = e.message; wsRender(null); }
  }
}
function wsReset(){
  ++WS.seq; WS.pending = null;
  const v = wsEl('wsView'); if (v) v.innerHTML = '';
  const s = wsEl('wsStatus'); if (s) s.textContent = '';
  const m = wsEl('wsMeta'); if (m) m.textContent = '—';
  const b = wsEl('wsSave'); if (b) b.disabled = true;
  wsBoard(null);
}
/* ── 주간 근무표 확대 모달 ── */
function wsOpen(){
  const m = wsEl('wsModal');
  if (!m) return;
  if (!wsAllowed()){ toast('로그인하면 주간 근무표를 볼 수 있어요'); return; }
  m.hidden = false;
  document.body.classList.add('wsopen');
  if (!WS.pending) wsLoad();
  const c = wsEl('wsClose'); if (c) c.focus();
}
function wsClose(){
  const m = wsEl('wsModal');
  if (!m) return;
  m.hidden = true;
  document.body.classList.remove('wsopen');
}
function wsInit(){
  const date = wsEl('wsDate'), file = wsEl('wsFile'), save = wsEl('wsSave'), status = wsEl('wsStatus'), view = wsEl('wsView');
  if (!date || !file || !save || !status || !view) return;
  date.value = wsMonday(wsToday());
  date.addEventListener('change', () => wsLoad());
  const prev = wsEl('wsPrev'), next = wsEl('wsNext'), tdy = wsEl('wsToday'), meta = wsEl('wsMeta');
  if (prev) prev.addEventListener('click', () => { date.value = wsShift(wsMonday(date.value || wsToday()), -7); wsLoad(); });
  if (next) next.addEventListener('click', () => { date.value = wsShift(wsMonday(date.value || wsToday()), 7); wsLoad(); });
  if (tdy) tdy.addEventListener('click', () => { date.value = wsMonday(wsToday()); wsLoad(); });
  if (meta) meta.textContent = '—';
  wsBoard(null);
  const spot = wsEl('wallSpot');
  if (spot){
    spot.addEventListener('click', wsOpen);
    spot.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); wsOpen(); } });
  }
  const mEl = wsEl('wsModal'), cBtn = wsEl('wsClose');
  if (mEl) mEl.addEventListener('click', e => { if (e.target === mEl) wsClose(); });
  if (cBtn) cBtn.addEventListener('click', wsClose);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && mEl && !mEl.hidden) wsClose(); });
  file.addEventListener('change', async () => {
    try{
      if (!wsAllowed()) return;
      const f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 200000) throw Error('파일 크기 초과');
      const x = wsValidate(JSON.parse(await f.text()));
      if (!wsAllowed()) return;
      ++WS.seq; WS.pending = x;
      date.value = x.week;
      wsRender(x);
      save.disabled = false;
      status.textContent = '미리보기 · 아직 저장되지 않았습니다.';
    }catch(e){
      WS.pending = null; save.disabled = true;
      status.textContent = e.message || '파일을 읽지 못했어요';
    }finally{ file.value = ''; }
  });
  save.addEventListener('click', async () => {
    if (!WS.pending || !wsAllowed()) return;
    const x = WS.pending;
    save.disabled = true;
    try{
      const old = await wsRequest(x.week);
      if (old && !confirm('이 주차의 기존 근무표를 교체할까요?')){ save.disabled = false; return; }
      await wsRequest(x.week, 'PUT', x);
      date.value = x.week;
      await wsLoad(x.week);
      toast('근무표를 저장했어요');
    }catch(e){
      status.textContent = e.message;
      save.disabled = false;
    }
  });
}
wsInit();

/* ── 회의실 첨부 (사진 리사이즈·압축 · 작은 파일 Base64) ── */
const ATT_MAX = 5;                       /* 메시지당 첨부 개수 */
const ATT_IMG_BYTES = 340 * 1024;        /* 사진 1장 상한(축소 후) */
const ATT_FILE_BYTES = 180 * 1024;       /* 일반 파일 1개 상한(원본) */
const ATT_TOTAL_BYTES = 900 * 1024;      /* 메시지 1건 전체 상한 */
let pendingAtts = [];

function dataUrlBytes(u){
  const s = String(u || '');
  const i = s.indexOf(',');
  return i < 0 ? 0 : Math.round((s.length - i - 1) * 0.75);
}
function resizeImageDataUrl(file){
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      try{
        let w = im.naturalWidth, h = im.naturalHeight;
        const max = 1200;
        const k = Math.min(1, max / Math.max(w, h));
        w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
        let cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(im, 0, 0, w, h);
        let type = 'image/webp', q = 0.86;
        let data = cv.toDataURL(type, q);
        if (/^data:image\/webp/.test(data) === false){ type = 'image/jpeg'; data = cv.toDataURL(type, q); }
        let guard = 0;
        while (dataUrlBytes(data) > ATT_IMG_BYTES && q > 0.52 && guard++ < 8){
          q -= 0.07;
          data = cv.toDataURL(type, q);
        }
        while (dataUrlBytes(data) > ATT_IMG_BYTES && guard++ < 14){
          const cv2 = document.createElement('canvas');
          cv2.width = Math.max(1, Math.round(w * 0.82));
          cv2.height = Math.max(1, Math.round(h * 0.82));
          cv2.getContext('2d').drawImage(cv, 0, 0, cv2.width, cv2.height);
          w = cv2.width; h = cv2.height;
          cv = cv2; data = cv.toDataURL(type, q);
        }
        URL.revokeObjectURL(url);
        resolve({
          name: (file.name || 'photo').replace(/\.[^.]+$/, '') + '.' + (type === 'image/webp' ? 'webp' : 'jpg'),
          type, size: dataUrlBytes(data), dataUrl: data
        });
      }catch(e){ URL.revokeObjectURL(url); reject(e); }
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지 읽기 실패')); };
    im.src = url;
  });
}
function readFileDataUrl(file){
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('파일 읽기 실패'));
    r.readAsDataURL(file);
  });
}
async function fileToAttachment(file){
  if (/^image\//.test(file.type || '')) return resizeImageDataUrl(file);
  if (file.size > ATT_FILE_BYTES){
    throw new Error('파일이 너무 커요 · 무료 요금제라 일반 파일은 ' + fmtBytes(ATT_FILE_BYTES) + '까지 올릴 수 있어요');
  }
  const data = await readFileDataUrl(file);
  return { name: file.name || 'file', type: file.type || 'application/octet-stream', size: file.size || dataUrlBytes(data), dataUrl: data };
}
function renderAttTray(){
  const tray = $('#attTray');
  if (!tray) return;
  tray.hidden = !pendingAtts.length;
  tray.innerHTML = pendingAtts.map((a, i) =>
    '<span class="attchip' + (/^image\//.test(a.type) ? ' pic' : '') + '">' +
    (/^image\//.test(a.type) ? '<img src="' + a.dataUrl + '" alt="">' : '<i>📄</i>') +
    '<b>' + esc(a.name) + '</b><em>' + fmtBytes(a.size) + '</em>' +
    '<button type="button" data-att-del="' + i + '" title="빼기">×</button></span>').join('');
  $$('[data-att-del]', tray).forEach(b => b.addEventListener('click', () => {
    pendingAtts.splice(Number(b.getAttribute('data-att-del')), 1);
    renderAttTray();
  }));
}
async function addFiles(files){
  const list = Array.from(files || []).filter(Boolean);
  if (!list.length) return;
  if (pendingAtts.length >= ATT_MAX){ toast('한 메시지에 ' + ATT_MAX + '개까지 첨부할 수 있어요'); return; }
  const room = ATT_MAX - pendingAtts.length;
  if (list.length > room) toast('한 메시지에 ' + ATT_MAX + '개까지라 ' + room + '개만 첨부했어요');
  for (const f of list.slice(0, room)){
    try{
      const att = await fileToAttachment(f);
      const total = pendingAtts.reduce((s, a) => s + (a.size || 0), 0) + (att.size || 0);
      if (total > ATT_TOTAL_BYTES){ toast('메시지 하나에 담을 수 있는 용량(' + fmtBytes(ATT_TOTAL_BYTES) + ')을 넘었어요 · 조금 줄여 주세요'); break; }
      pendingAtts.push(att);
      renderAttTray();
    }catch(err){ toast(err && err.message ? err.message : '파일을 읽지 못했어요'); }
  }
}
async function sendChat(){
  const input = $('#chatInput');
  const text = input.value.trim();
  const atts = pendingAtts.slice(0, ATT_MAX);
  if(!text && !atts.length) return;
  input.value = '';
  pendingAtts = [];
  renderAttTray();
  try{
    const msg = {by: me, from: me, text, at: nowMs(), room: '회의실'};
    if (atts.length) msg.attachments = atts.map(a => ({ name: a.name, type: a.type, size: a.size, dataUrl: a.dataUrl }));
    await write('messages/' + newId(), msg);
    if (atts.length) toast('첨부 ' + atts.length + '개를 함께 보냈어요');
  }
  catch(e){ toast('저장 실패 · 연결을 확인해 주세요'); }
}
function openAttLightbox(src, name){
  let lb = $('#attLightbox');
  if (!lb){
    lb = document.createElement('div');
    lb.id = 'attLightbox'; lb.className = 'attLightbox';
    lb.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure>';
    document.body.appendChild(lb);
    lb.addEventListener('click', () => { lb.classList.remove('on'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.classList.remove('on'); });
  }
  lb.querySelector('img').src = src;
  lb.querySelector('figcaption').textContent = name || '';
  lb.classList.add('on');
}

/* 첨부 이벤트 연결 */
(function wireAttachments(){
  const btn = $('#attBtn'), inp = $('#attInput'), card = $('#composer');
  if (!btn || !inp || !card) return;
  btn.addEventListener('click', () => inp.click());
  inp.addEventListener('change', () => { addFiles(inp.files); inp.value = ''; });
  const veil = $('#dropVeil');
  let dragDepth = 0;
  ['dragenter', 'dragover'].forEach(ev => card.addEventListener(ev, e => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault(); dragDepth++;
    if (veil) veil.classList.add('on');
  }));
  card.addEventListener('dragleave', e => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth && veil) veil.classList.remove('on');
  });
  card.addEventListener('drop', e => {
    if (!e.dataTransfer) return;
    e.preventDefault(); dragDepth = 0;
    if (veil) veil.classList.remove('on');
    addFiles(e.dataTransfer.files);
  });
  $('#chatInput').addEventListener('paste', e => {
    const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
    const files = items.filter(it => it.kind === 'file').map(it => it.getAsFile()).filter(Boolean);
    if (files.length){ e.preventDefault(); addFiles(files); }
  });
  document.addEventListener('click', e => {
    const im = e.target.closest('.att-img');
    if (im){
      const img = im.querySelector('img');
      if (img) openAttLightbox(img.getAttribute('src'), img.getAttribute('alt'));
    }
  });
})();

/* 승인 → 담당 비서에게 실시간 지시로 전달 */
async function approveItem(i){
  const d = S.dashboard || {};
  const item = ((d.s01 || {}).items || [])[i];
  if (!item) return;
  try{
    await write('messages/' + newId(), {
      by: me,
      text: '@' + item.who + ' 「' + item.title + '」 승인했어. 다음 단계로 넘어가줘.',
      at: nowMs()
    });
    await patchSec('dashboard/s01/items/' + i, {approved: true, approvedAt: nowMs()});
    toast(item.who + '에게 승인을 전달했어요');
  }catch(e){ toast('전달 실패 · 연결을 확인해 주세요'); }
}

/* ── 이벤트 ── */
$$('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

$('#quickbar').addEventListener('click', e => {
  const b = e.target.closest('[data-jump]'); if (!b) return;
  if (b.dataset.jump === '@ws'){ wsOpen(); return; }
  const el = document.getElementById(b.dataset.jump);
  if (el) el.scrollIntoView({behavior:'smooth', block:'start'});
});

$('#mapChars').addEventListener('click', e => {
  const b = e.target.closest('.mapchar'); if (!b) return;
  if (isLocked()){ toast('로그인하면 ' + (b.dataset.name || '담당자') + ' 업무를 볼 수 있어요'); return; }
  setFilter(b.dataset.name || null);
});
$('#filters').addEventListener('click', e => {
  const b = e.target.closest('.fchip'); if (!b) return;
  filter = b.dataset.name ? b.dataset.name : null;
  renderAll();
});
$('#allBtn').addEventListener('click', () => { filter = null; renderAll(); });

$('#rosterList').addEventListener('click', async e => {
  const delBtn = e.target.closest('[data-del]');
  const cyc = e.target.closest('[data-cycle]');
  if (delBtn || cyc){
    const row = e.target.closest('.trow'); if (!row) return;
    const id = row.dataset.id;
    if (delBtn){
      if(!confirm('이 일을 지울까요?')) return;
      try{ await remove('tasks/' + id); }catch(err){ toast('삭제 실패'); }
      return;
    }
    const t = S.tasks[id]; if(!t) return;
    const cur = normStatus(t.status);
    const next = cur === '대기' ? '진행중' : cur === '진행중' ? '완료' : '대기';
    try{ await patch('tasks/' + id, {status: next, movedAt: nowMs()}); }catch(err){ toast('변경 실패'); }
    return;
  }
  /* v9l: 카드를 누르면 상세(업무·협업·오늘 실적·초기화) 팝업 — 지시 -mx3fababh8wae */
  const pick = e.target.closest('[data-pick]');
  if (pick && pick.dataset.pick){ openCharModal(pick.dataset.pick); return; }
});
$('#rosterList').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const pick = e.target.closest('[data-pick]');
  if (pick && pick.dataset.pick){ e.preventDefault(); openCharModal(pick.dataset.pick); }
});

$('#dashSections').addEventListener('click', e => {
  const b = e.target.closest('[data-approve]'); if (!b) return;
  approveItem(Number(b.dataset.approve));
});

$('#meInput').addEventListener('change', e => setMe(e.target.value));
$('#chatSend').addEventListener('click', sendChat);
$('#chatInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });

/* 실시간 지시: 필터·검색·더 보기 */
$('#chatFilters').addEventListener('click', e => {
  const b = e.target.closest('[data-st],[data-pd]');
  if (!b) return;
  const st = b.getAttribute('data-st'), pd = b.getAttribute('data-pd');
  if (st) chatStatus = st;
  if (pd) chatPeriod = pd;
  chatLimit = CHAT_PAGE; editingId = null;
  syncChatFilterBar(); renderChat();
});
$('#chatSearch').addEventListener('input', e => {
  chatQuery = e.target.value || '';
  chatLimit = CHAT_PAGE;
  renderChat();
});
$('#chatMoreBtn').addEventListener('click', () => {
  chatLimit += CHAT_PAGE;
  renderChat();
});

/* 실시간 지시: 메시지 수정·삭제·완료 표시 */
$('#chatbox').addEventListener('submit', e => {
  const f = e.target.closest('[data-eform]');
  if (!f) return;
  e.preventDefault();
  saveMsgEdit(f.getAttribute('data-eform'));
});
$('#chatbox').addEventListener('click', e => {
  const ed = e.target.closest('[data-mdedit]');
  if (ed){ editingId = ed.getAttribute('data-mdedit'); renderChat(true); focusEditBox(); return; }
  const cn = e.target.closest('[data-ecancel]');
  if (cn){ editingId = null; renderChat(); return; }
  const dl = e.target.closest('[data-mddel]');
  if (dl){ delMsg(dl.getAttribute('data-mddel')); return; }
  const cf = e.target.closest('[data-mdconf]');
  if (cf){ toggleMsgConfirmed(cf.getAttribute('data-mdconf')); return; }
});
$('#chatbox').addEventListener('keydown', e => {
  if (e.key === 'Escape' && e.target.closest('[data-eform]')){
    e.preventDefault(); editingId = null; renderChat();
  }
});

/* 업무 관리 목록 도구(필터·검색·상세) */
function cycleTask(id){
  const t = S.tasks[id]; if (!t) return;
  const cur = normStatus(t.status);
  const next = cur === '대기' ? '진행중' : cur === '진행중' ? '완료' : '대기';
  const body = {status: next, movedAt: nowMs()};
  if (next === '완료') body.completedAt = nowMs();
  return patch('tasks/' + id, body).catch(() => toast('변경 실패'));
}
$('#taskStatusBar').addEventListener('click', e => {
  const b = e.target.closest('[data-tstatus]'); if (!b) return;
  const key = b.getAttribute('data-tstatus') || '';
  tStatus = (key && tStatus !== key) ? key : '';
  tOpen = null;
  renderTasks();
});
$('#taskOwnerBar').addEventListener('click', e => {
  const b = e.target.closest('[data-towner]'); if (!b) return;
  tOwner = b.getAttribute('data-towner') || null;
  tDuty = null; tOpen = null;
  renderTasks();
});
$('#taskDutyBar').addEventListener('click', e => {
  const b = e.target.closest('[data-tduty]'); if (!b) return;
  tDuty = b.getAttribute('data-tduty') || null;
  tOpen = null;
  renderTasks();
});
$('#taskSearch').addEventListener('input', e => { tQuery = e.target.value || ''; renderTasks(); });
$('#taskListBox').addEventListener('click', async e => {
  const cy = e.target.closest('[data-tcycle]');
  if (cy){ cycleTask(cy.getAttribute('data-tcycle')); return; }
  const del = e.target.closest('[data-tdel]');
  if (del){
    if (!confirm('이 일을 지울까요?')) return;
    try{ await remove('tasks/' + del.getAttribute('data-tdel')); }catch(err){ toast('삭제 실패'); }
    return;
  }
  const tg = e.target.closest('[data-ttoggle]');
  if (tg){
    const id = tg.getAttribute('data-ttoggle');
    tOpen = tOpen === id ? null : id;
    renderTasks();
    return;
  }
  const tt = e.target.closest('[data-ttitle]');
  if (tt){
    const id = tt.getAttribute('data-ttitle');
    const link = linkOfTask(id);
    if (link) window.open(link, '_blank', 'noopener');
    else { tOpen = tOpen === id ? null : id; renderTasks(); }
    return;
  }
});

/* 캐릭터 상세 팝업 */
(function wireCharModal(){
  const box = $('#charModal');
  if (!box) return;
  box.addEventListener('click', e => {
    if (e.target === box){ closeCharModal(); return; }
    if (e.target.closest('[data-cmclose]')){ closeCharModal(); return; }
    if (e.target.closest('#cmLogin')){
      closeCharModal();
      const g = $('#googleLogin'); if (g) g.click();
      return;
    }
    const duty = e.target.closest('[data-cmduty]');
    if (duty){ gotoDuty(duty.getAttribute('data-cmown'), duty.getAttribute('data-cmduty')); return; }
    const act = e.target.closest('[data-cmact]');
    if (act){
      const k = act.getAttribute('data-cmact'), v = act.getAttribute('data-cmval');
      if (k === 'tasks') gotoDuty(v || null, null);
      else if (k === 'duty') gotoDuty(cmName, v || null);
      else if (k === 'chat'){ closeCharModal(); switchTab('chat'); const c = $('#chatbox'); if (c) c.scrollIntoView({behavior:'smooth', block:'start'}); }
      return;
    }
    const tk = e.target.closest('[data-cmtask]');
    if (tk){
      const id = tk.getAttribute('data-cmtask');
      const link = linkOfTask(id);
      if (link) window.open(link, '_blank', 'noopener');
      else { cmOpenTask = cmOpenTask === id ? null : id; renderCharModal(); }
      return;
    }
    if (e.target.closest('[data-cmhandover]')){
      if (confirm('페페가 포포 업무를 대행하도록 인계할까요?')) setHandover(true);
      return;
    }
    if (e.target.closest('[data-cmreturn]')){
      if (confirm('포포 업무를 반환하고 대행을 끝낼까요?')) setHandover(false);
      return;
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !box.hidden) closeCharModal();
  });
})();

$$('[data-mention]').forEach(b => b.addEventListener('click', () => {
  const i = $('#chatInput');
  i.value = (i.value ? i.value.trim() + ' ' : '') + b.dataset.mention + ' ';
  i.focus();
}));

/* ─────────────── 로그인 게이트 (대표님 구글 계정 전용) ─────────────── */
const authMsgEl = () => $('#authMsg');
function gateMsg(text, ok){
  const el = authMsgEl(); if(!el) return;
  el.textContent = text || '';
  el.classList.toggle('ok', !!ok);
}
function isLocked(){ return document.body.classList.contains('locked'); }
function lockOffice(msg){
  /* 로그인 전: 사무실 디오라마만 공개, 업무 데이터는 아예 읽지 않는다 */
  document.body.classList.add('locked');
  $('#shell').hidden = false;
  const lb = $('#lockBar'); if (lb) lb.hidden = false;
  const cb = $('#connBadge'); if (cb) cb.hidden = true;
  $('#whoEmail').textContent = '둘러보기 중 · 로그인하면 업무 현황이 열려요';
  if (msg) gateMsg(msg);
  try{ renderMap(); }catch(e){}
}
function showOffice(){
  document.body.classList.remove('locked');
  $('#shell').hidden = false;
  const lb = $('#lockBar'); if (lb) lb.hidden = true;
  const cb = $('#connBadge'); if (cb) cb.hidden = false;
  $('#whoEmail').textContent = (auth.currentUser && auth.currentUser.email) || '';
  gateMsg('');
}
function startOffice(){
  if (started) return;
  started = true;
  setConn(false);
  init();
  startBeat();
  loadSecure();
  wsLoad();   /* v6j: 주간 근무표가 오피스 탭 안으로 들어와 로그인 직후 바로 읽습니다 */
  clearInterval(secureTimer);
  secureTimer = setInterval(() => { loadSecure(); }, 60000);
  startVersionWatch();      /* v9k: 새 버전 자동 감지·자동 새로고침 */
  startDataWatch();         /* v9k: 실시간 연결이 끊긴 채 남으면 REST 로 되살림 */
}
function stopOffice(){
  started = false;
  closeCharModal();
  clearInterval(beatTimer); beatTimer = null;
  clearInterval(mapTimer); mapTimer = null;
  clearInterval(pollTimer); pollTimer = null;
  clearInterval(secureTimer); secureTimer = null;
  clearInterval(verTimer); verTimer = null;
  clearInterval(dataWatchTimer); dataWatchTimer = null;
  try{ if (db){ db.ref(ROOT).off(); db.ref('.info/connected').off(); } }catch(e){}
  PATHS.forEach(p => { S[p] = {}; });
  S.dashboard = {};
  window.__DEPUTY = null;
  wsReset();
  mapSig = deskSig = filterSig = dashSig = quickSig = revSig = shortSig = '';
}
/* ══ v9k: 자동 업데이트 ═══════════════════════════════════
   지시 -mx34il2ytccpl "오피스 화면 업데이트 안되는데 자동 업데이트되게 수정해"
   · 새 버전 감지 : public/version.json 을 60초마다 확인 → 버전이 다르면 자동 새로고침
     (단, 입력창에 작성 중인 내용이 있으면 건드리지 않고 기다렸다가 창을 떠날 때/입력이 끝났을 때)
   · 데이터 자동 갱신 : 실시간 소켓이 끊긴 채로 남으면 REST 폴링으로 되살리고,
     탭으로 돌아오거나(visibilitychange) 네트워크가 복구되면 즉시 다시 읽는다 */
const APP_VER = '20';
function typingNow(){
  const el = document.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || '').toLowerCase();
  const editing = tag === 'input' || tag === 'textarea' || el.isContentEditable;
  return editing && String(el.value || '').trim().length > 0;
}
function applyPendingVersion(){
  if (!verPending || typingNow()) return false;
  const v = verPending; verPending = '';
  /* 같은 버전으로 이미 새로고침을 시도했다면 반복 새로고침하지 않는다
     (배포 직후 자산 캐시(max-age 300)가 남아 version.json 만 새 값일 때 무한 새로고침 방지) */
  let tried = '';
  try{ tried = sessionStorage.getItem('verReload') || ''; }catch(e){}
  if (tried === v){
    try{ toast('새 버전(' + v + ')은 다음 방문 때 적용돼요'); }catch(e){}
    return false;
  }
  try{ sessionStorage.setItem('verReload', v); }catch(e){}
  try{ toast('새 버전(' + v + ')으로 업데이트할게요…'); }catch(e){}
  setTimeout(() => { try{ location.reload(); }catch(e){} }, 700);
  return true;
}
async function checkVersion(){
  try{
    const r = await fetch('version.json?_=' + Date.now(), {cache: 'no-store'});
    if (!r.ok) return;
    const j = await r.json();
    const v = String((j && (j.v || j.version)) || '').trim();
    if (v && v !== APP_VER){ verPending = v; applyPendingVersion(); }
  }catch(e){ /* 오프라인이거나 파일이 없으면 그냥 넘긴다 */ }
}
function startVersionWatch(){
  clearInterval(verTimer);
  checkVersion();
  verTimer = setInterval(checkVersion, 60000);
}
/* 실시간 구독이 조용히 끊긴 경우/탭 복귀·네트워크 복구 → 지금 한 번 다시 읽는다 */
async function resyncNow(){
  try{ loadSecure(); }catch(e){}
  if (useSDK && db){
    try{
      const s = await db.ref(ROOT).once('value');
      applyRoot(s.val());
      if (!pollTimer) setConn(true);
      return;
    }catch(e){ startPolling(); return; }
  }
  if (!pollTimer) startPolling();
  else { try{ renderAll(); }catch(e){} }
}
function startDataWatch(){
  clearInterval(dataWatchTimer);
  dataWatchTimer = setInterval(() => {
    if (document.hidden) return;
    /* SDK 를 쓰는데 연결 표시가 끊긴 채로 남으면 폴링으로 따라잡는다 */
    if (useSDK && !connected && started) startPolling();
  }, 45000);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (started) resyncNow();
  checkVersion();
  applyPendingVersion();
});
document.addEventListener('focusout', () => { setTimeout(applyPendingVersion, 400); });
window.addEventListener('online', () => { if (started) resyncNow(); });

function friendlyAuthError(e){
  const c = (e && e.code) || '';
  if (c === 'auth/popup-closed-by-user') return '로그인이 취소되었어요. 다시 시도해 주세요.';
  if (c === 'auth/operation-not-allowed') return 'Google 로그인이 아직 켜지지 않았어요. (auth/operation-not-allowed)';
  if (c === 'auth/unauthorized-domain') return '이 주소는 Firebase 승인 도메인에 없어요. (auth/unauthorized-domain)';
  if (c === 'auth/network-request-failed') return '네트워크 문제로 로그인하지 못했어요. (auth/network-request-failed)';
  if (c === 'auth/too-many-requests') return '시도가 너무 많았어요. 잠시 뒤 다시 해주세요.';
  if (c === 'auth/web-storage-unsupported' || c === 'auth/third-party-cookie-blocked')
    return '브라우저가 쿠키·저장소를 막고 있어요. Chrome 앱에서 열어 주세요. (' + c + ')';
  if (c === 'auth/cancelled-popup-request') return '';
  return '로그인하지 못했어요. (' + (c || 'unknown') + ')';
}

function isInAppBrowser(){
  const ua = navigator.userAgent || '';
  return /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp|wv\)/i.test(ua);
}

async function signInWithGoogle(){
  const btn = $('#googleLogin');
  gateMsg('');
  btn.disabled = true;
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  try{
    /* 리다이렉트로 떨어져도 로그인 상태가 남도록 로컬 저장소 사용 */
    try{ await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL); }catch(pe){}
    /* 1) 팝업을 먼저 시도 (안드로이드 Chrome·삼성인터넷에서 가장 잘 동작) */
    await auth.signInWithPopup(provider);
  }catch(e){
    const c = (e && e.code) || '';
    /* 2) 팝업이 막혔거나 지원되지 않으면 자동으로 리다이렉트 로그인 */
    if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment'){
      gateMsg('팝업이 막혀 있어요. 잠시 후 로그인 화면으로 이동합니다…', true);
      try{ await auth.signInWithRedirect(provider); return; }
      catch(e2){ gateMsg(friendlyAuthError(e2)); }
    } else if (c === 'auth/cancelled-popup-request'){
      gateMsg('');
    } else {
      gateMsg(friendlyAuthError(e));
    }
  }finally{ btn.disabled = false; }
}

async function handleUser(user){
  if (!user){
    stopOffice();
    lockOffice();
    return;
  }
  const email = String(user.email || '').toLowerCase();
  if (!ALLOW_EMAILS.includes(email)){
    stopOffice();
    try{ await auth.signOut(); }catch(e){}
    lockOffice('접근 권한이 없는 계정입니다.');
    return;
  }
  gateMsg('');
  showOffice();
  startOffice();
}

function initAuth(){
  gateMsg('');
  if (!window.firebase || !firebase.auth){
    lockOffice('로그인 모듈을 불러오지 못했어요. 새로고침해 주세요.');
    return;
  }
  try{ firebase.initializeApp(FIREBASE_CFG); }
  catch(e){ console.warn('app init', e); }
  auth = firebase.auth();
  $('#googleLogin').addEventListener('click', signInWithGoogle);
  $('#signOutBtn').addEventListener('click', async () => {
    try{ await auth.signOut(); }catch(e){}
    gateMsg('로그아웃되었어요. 다음에 또 봬요 👋', true);
  });
  auth.getRedirectResult().catch(e => { console.warn('redirect result', e); gateMsg(friendlyAuthError(e)); });
  auth.onAuthStateChanged(handleUser);
  setTimeout(() => { if (!auth.currentUser) $('#googleLogin').disabled = false; }, 100);
}

/* ─────────────── 파주 실시간 날씨 · 시간·계절 연동 창밖 배경 ─────────────── */
const WX_API = 'https://api.open-meteo.com/v1/forecast?latitude=37.7599&longitude=126.7800' +
  '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
  '&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1';
const WX_LABEL = {0:'맑음',1:'대체로 맑음',2:'구름 조금',3:'흐림',45:'안개',48:'안개',
  51:'이슬비',53:'이슬비',55:'이슬비',56:'어는 이슬비',57:'어는 이슬비',
  61:'비',63:'비',65:'강한 비',66:'어는 비',67:'어는 비',
  71:'눈',73:'눈',75:'많은 눈',77:'싸락눈',80:'소나기',81:'소나기',82:'강한 소나기',
  85:'눈 소나기',86:'눈 소나기',95:'천둥번개',96:'천둥번개',99:'천둥번개'};
const WX_ICON = {0:'☀️',1:'🌤️',2:'🌤️',3:'☁️',45:'🌫️',48:'🌫️',
  51:'🌦️',53:'🌦️',55:'🌦️',56:'🌧️',57:'🌧️',61:'🌧️',63:'🌧️',65:'🌧️',66:'🌧️',67:'🌧️',
  71:'🌨️',73:'🌨️',75:'❄️',77:'❄️',80:'🌦️',81:'🌧️',82:'⛈️',85:'🌨️',86:'🌨️',95:'⛈️',96:'⛈️',99:'⛈️'};
const WX = {key:'day', temp:null, feels:null, code:null, icon:'🌤️', short:'파주', detail:'', night:false, dim:false, at:0};
const pad2 = n => String(n).padStart(2,'0');
function kstDate(){ return new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Seoul'})); }
function parseHM(s){
  const m = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/.exec(String(s||''));
  return m ? (+m[1])*60 + (+m[2]) : null;
}
function wxPhase(nowMin, rise, set){
  if (rise == null || set == null) return (nowMin >= 7*60 && nowMin < 18*60) ? 'day' : 'night';
  if (Math.abs(nowMin - set) <= 45 || (set < rise && nowMin > set - 45)) return 'sunset';
  if (Math.abs(nowMin - rise) <= 45) return 'dawn';
  return (nowMin < rise || nowMin > set) ? 'night' : 'day';
}
function wxSeason(mon){ return (mon >= 3 && mon <= 5) ? 'spring' : ((mon >= 9 && mon <= 11) ? 'autumn' : 'winter'); }
function wxPick(code, phase, season){
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  if (snow) return {key:'snow', night:false};
  if (rain) return {key:'rain', night:false};
  if (code === 45 || code === 48) return {key:'fog', night:false};
  if (code === 3) return {key:'overcast', night:false};
  if (phase === 'night') return {key:'night', night:true};
  if (phase === 'dawn') return {key:'dawn', night:false};
  if (phase === 'sunset') return {key:'sunset', night:false};
  if (season === 'spring') return {key:'spring', night:false};
  if (season === 'autumn') return {key:'autumn', night:false};
  return {key:'day', night:false};
}
function wxRender(){
  const img = $('#mapImg');
  if (!img) return;
  const src = 'assets/office-map-v5-' + WX.key + '.jpg';
  img.classList.toggle('wxdim', !!WX.dim);
  if (img.getAttribute('data-wx') !== WX.key){
    img.setAttribute('data-wx', WX.key);
    img.style.opacity = '0';
    const pre = new Image();
    pre.onload = () => { img.src = src; img.style.opacity = '1'; };
    pre.src = src;
  }
  const ic = $('#wxIcon'), tp = $('#wxTemp'), lb = $('#wxLabel'), bd = $('#wxBadge');
  if (ic) ic.textContent = WX.icon;
  if (tp) tp.textContent = (WX.temp == null) ? '—' : Math.round(WX.temp) + '°';
  if (lb) lb.textContent = WX.short;
  if (bd) bd.title = WX.detail || '파주 실시간 날씨';
}
function wxApplyLocalFallback(){
  const d = kstDate();
  const phase = wxPhase(d.getHours()*60 + d.getMinutes(), null, null);
  const p = wxPick(0, phase, wxSeason(d.getMonth()+1));
  WX.key = p.key; WX.night = p.night; WX.dim = false;
  WX.icon = p.key === 'night' ? '🌙' : (p.key === 'dawn' ? '🌅' : (p.key === 'sunset' ? '🌇' : '🌤️'));
  WX.short = p.key === 'night' ? '밤' : (p.key === 'dawn' ? '새벽·아침' : (p.key === 'sunset' ? '노을' : '파주'));
  WX.detail = '파주 · ' + d.getFullYear() + '.' + pad2(d.getMonth()+1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' 기준';
  wxRender();
}
async function loadWeather(){
  try{
    const r = await fetch(WX_API, {cache:'no-store'});
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const cur = j.current || {};
    const d = kstDate();
    const rise = parseHM((j.daily && j.daily.sunrise && j.daily.sunrise[0]) || '');
    const set = parseHM((j.daily && j.daily.sunset && j.daily.sunset[0]) || '');
    const phase = wxPhase(d.getHours()*60 + d.getMinutes(), rise, set);
    const code = Number(cur.weather_code);
    const p = wxPick(code, phase, wxSeason(d.getMonth()+1));
    WX.key = p.key;
    WX.night = p.night;
    WX.dim = (phase === 'night' && p.key !== 'night');
    WX.temp = (cur.temperature_2m == null) ? null : Number(cur.temperature_2m);
    WX.feels = (cur.apparent_temperature == null) ? null : Number(cur.apparent_temperature);
    WX.code = isNaN(code) ? null : code;
    WX.icon = WX_ICON[code] || (p.key === 'night' ? '🌙' : '🌤️');
    WX.short = WX_LABEL[code] || '파주';
    const riseTxt = rise == null ? '—' : pad2(Math.floor(rise/60)) + ':' + pad2(rise%60);
    const setTxt = set == null ? '—' : pad2(Math.floor(set/60)) + ':' + pad2(set%60);
    WX.detail = '파주 · ' + WX.short + ' · ' + (WX.temp == null ? '—' : WX.temp.toFixed(1) + '°C') +
      ' (체감 ' + (WX.feels == null ? '—' : WX.feels.toFixed(1) + '°C') + ')' +
      ' · 일출 ' + riseTxt + ' / 일몰 ' + setTxt + ' · ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' 갱신';
    WX.at = Date.now();
    wxRender();
  }catch(e){
    console.warn('weather', e && e.message);
    if (!WX.at) wxApplyLocalFallback();
  }
}
let wxTimer = null;
function initWeather(){
  wxApplyLocalFallback();
  loadWeather();
  clearInterval(wxTimer);
  wxTimer = setInterval(loadWeather, 600000);   /* 10분마다 갱신 */
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadWeather(); });
}

/* 시작 */
$('#meInput').value = me;
lockOffice();
initAuth();
startVersionWatch();   /* v9k: 로그인 전에도 새 배포를 감지해 자동 갱신 */
/* v6: 날씨·오피스 씬은 scene.js 가 담당합니다 (구버전 initWeather 는 끕니다) */
