/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · 데이터 계층
   Firebase Realtime Database(/office) 실시간 구독 + 실제 업무 데이터 파생
   — 움직임·상태 계산은 전부 이 파일의 순수 JavaScript. AI 호출 0회.
   — 진행률은 저장된 값(progress/subTasks)만 사용한다. 시간이 지났다고
     진행률을 올리지 않는다. 값이 없으면 '미확인'으로 남긴다.
   ───────────────────────────────────────────────────────────── */
export const DB_URL = 'https://yeeun-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
export const ROOT = 'office';
export const SECURE_ROOT = 'secure';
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

/* ── 출전 명단 (중복 생성 금지: 이 배열이 유일한 원본)
   슈슈 「비서 6인 시각 아이덴티티 & 연출 모션 가이드 v1.0」 §2 팔레트 그대로 ──
   2026-12-03 Issue #5: 닷(dot)을 정식 7번째 비서로 추가한다. 6인은 그대로 유지하고,
   배열 길이를 세는 코드(트랙 레인·마방·카운트)는 모두 이 배열에서 파생한다.
   2026-12-05 v14: 궁디(gungdi)를 정식 8번째 비서로 추가한다(공식 시트 08_gungdi · 벅스킨).
   명단 길이를 쓰는 코드(경마장 대형·마구간 마방·운영본부 모니터·패독 자리)는 전부
   이 배열에서 파생하므로, 여기 한 건을 더하면 화면 전체가 8인으로 따라온다. ── */
export const CHARS = [
  { key:'popo', name:'포포', horse:'King', no:1, emoji:'🐣',
    primary:'#F2B705', deep:'#1E2A4A', accent:'#FFF7DB',
    silk:'#1E2A4A', silkAlt:'#F2B705', silkFg:'#FFFFFF', plate:{ bg:'#1E2A4A', fg:'#F2B705' },
    coat:'#E3C07A', mane:'#F7E7C4', hoof:'#141414', sock:null,
    tack:{ saddle:'#1E2A4A', pad:'#1E2A4A', stitch:'#F2B705' },
    sig:'square', build:1.08, neck:1.10, division:'비서실',
    role:'비서실장 · 총괄', duties:'전체 업무 배분·우선순위 · 비서별 진행상황 · 자동화·토큰 관리' },
  { key:'shushu', name:'슈슈', horse:'Story', no:2, emoji:'✨',
    primary:'#8B5CF6', deep:'#5B21B6', accent:'#C4B5FD',
    /* 이름표 배경은 Deep(#5B21B6) — Primary 배경은 흰 글자와 4.24:1로 4.5:1 미달 */
    silk:'#8B5CF6', silkAlt:'#C4B5FD', silkFg:'#FFFFFF', plate:{ bg:'#5B21B6', fg:'#FFFFFF' },
    coat:'#BDB6DC', mane:'#4C3A78', hoof:'#2E2547', sock:null,
    tack:{ saddle:'#4C1D95', pad:'#C4B5FD', stitch:'#FFFFFF' },
    sig:'braid', build:0.95, neck:0.92, division:'콘텐츠',
    role:'작가 · 영상', duties:'원고 작성 · 쇼츠 기획·대본 · 영상 제작' },
  { key:'shudi', name:'슈디', horse:'Build', no:3, emoji:'🫛',
    primary:'#475569', deep:'#1E293B', accent:'#22D3EE',
    silk:'#475569', silkAlt:'#22D3EE', silkFg:'#FFFFFF', plate:{ bg:'#1E293B', fg:'#22D3EE' },
    coat:'#8A94A6', mane:'#2F3A4A', hoof:'#222B36', sock:null,
    tack:{ saddle:'#1E293B', pad:'#475569', stitch:'#22D3EE' },
    sig:'crop', build:0.98, neck:1.0, division:'개발',
    role:'개발·디자인 · 품질검수', duties:'GitHub 개발 · 사무실 디자인 · Firebase·자동화 · 원고·이미지 검수' },
  { key:'piti', name:'피티', horse:'Bubble', no:4, emoji:'🫧',
    primary:'#34D399', deep:'#047857', accent:'#ECFDF5',
    /* 흰 배경에서 안 보이던 #F4F1EA → 가이드의 에메랄드(배지) / 민트(보조). 대비 5.2:1 */
    silk:'#047857', silkAlt:'#34D399', silkFg:'#ECFDF5', plate:{ bg:'#ECFDF5', fg:'#047857' },
    coat:'#F4F1EA', mane:'#8EE8C4', hoof:'#5B564B', sock:null,
    tack:{ saddle:'#059669', pad:'#F4F1EA', stitch:'#34D399' },
    sig:'white', build:0.93, neck:0.95, division:'전략기획본부',
    role:'ChatGPT 콘텐츠 · 분석', duties:'키워드·순위 분석 · 원고·이미지 생성 · 콘텐츠 기획' },
  { key:'pepe', name:'페페', horse:'Check', no:5, emoji:'✅',
    primary:'#F2545B', deep:'#B0202E', accent:'#FFE8E0',
    silk:'#F2545B', silkAlt:'#FFE8E0', silkFg:'#FFFFFF', plate:{ bg:'#B0202E', fg:'#FFE8E0' },
    coat:'#A65A3A', mane:'#7A3E27', hoof:'#1A1210', sock:null,
    tack:{ saddle:'#B0202E', pad:'#F2545B', stitch:'#FFE8E0' },
    sig:'check', build:1.0, neck:1.08, division:'운영',
    role:'COO · 비서실 부실장', duties:'일정·발행·성과 관리 · 순위 측정 · 비서실장 대행' },
  { key:'cocoball', name:'코코볼', horse:'Coco', no:6, emoji:'🟠',
    primary:'#F97316', deep:'#6B4226', accent:'#FFF3E0',
    silk:'#F97316', silkAlt:'#6B4226', silkFg:'#2A1608', plate:{ bg:'#FFF3E0', fg:'#6B4226' },
    coat:'#5A3A24', mane:'#241610', hoof:'#141010', sock:'#F5F0E6',
    tack:{ saddle:'#6B4226', pad:'#F97316', stitch:'#FFF3E0' },
    sig:'socks', build:1.06, neck:1.12, division:'경영생활관리팀',
    role:'경영생활관리팀장',
    duties:'매장 경영(도미노피자 금촌점) · 인사·근태·채용·교육 · 급여·정산 · 재무·손익·가계부 · 개인·가족 일정 · 여행(항공·숙소·교통) · 생활용품 최저가 · 이메일·환불·예약 행정' },
  /* 7번째 비서 — 전략기획본부. 피티와 협업하되 조사는 중복하지 않고,
     지속 조사·자료 축적·독립 교차검증·업무 추적을 맡는다.
     색: 기존 6인(금·라벤더·청회·에메랄드·적·주황)과 겹치지 않는 흑백 모노크롬 '잉크' 톤. */
  { key:'dot', name:'닷', horse:'Dot', no:7, emoji:'⚫',
    primary:'#0F172A', deep:'#020617', accent:'#F1F5F9',
    silk:'#111827', silkAlt:'#F1F5F9', silkFg:'#FFFFFF', plate:{ bg:'#0B1220', fg:'#FFFFFF' },
    coat:'#26292F', mane:'#0D0E12', hoof:'#08090B', sock:null,
    tack:{ saddle:'#0B1220', pad:'#EDF1F6', stitch:'#FFFFFF' },
    sig:'pinto', build:1.02, neck:1.04, division:'전략기획본부',
    role:'전략기획본부 · 조사·교차검증',
    duties:'지속 조사 · 자료 축적 · 독립 교차검증 · 업무 추적 (신규 자영업 수익사업 조사 우선)',
    worksWith:['피티'],
    /* 업무 전달 경로 — 연결만으로 자동 실행된다고 가정하지 않는다(실증 전 수동 전달). */
    dispatch:{ channel:'회의실 멘션(@닷 · @dot)', auto:false, github:'미실증' } },
  /* 8번째 비서 — 실행지원팀. 키링(모바일 AI 비서 앱) 기반으로 전화·예약·문의·해지 같은
     **외부 실행**을 맡는다. 2026-12-05 대표님이 모색 1안(벅스킨)을 확정했고 공식 시트
     `08_gungdi` 가 v13h 로 납품되어 경마장·마구간에 그대로 세운다.
     색: 기존 7인(금·라벤더·청회·에메랄드·적·주황·잉크)과 겹치지 않는 청록(teal).
     v13m 클럽하우스 칩에서 쓰던 색을 그대로 이어 가 두 화면의 인상이 어긋나지 않게 한다.
     (build 1.02 — 앞줄에 서도 옆 말을 덮지 않는 크기. 프리플라이트 실측 권고 ≤1.06) */
  { key:'gungdi', name:'궁디', horse:'Gungdi', no:8, emoji:'🔑',
    primary:'#0D9488', deep:'#0F766E', accent:'#CCFBF1',
    silk:'#0D9488', silkAlt:'#CCFBF1', silkFg:'#FFFFFF', plate:{ bg:'#0F766E', fg:'#CCFBF1' },
    coat:'#C69A5C', mane:'#141210', hoof:'#0A0A0A', sock:null,
    tack:{ saddle:'#0F766E', pad:'#0D9488', stitch:'#CCFBF1' },
    sig:'buckskin', build:1.02, neck:1.04, division:'실행지원팀',
    role:'실행지원팀장',
    duties:'전화·예약·문의·해지 등 외부 업무 실행 · 업체·기관 연락 및 일정 조율 · 실행 결과 보고',
    /* 업무 전달 경로 — 키링 앱 수신 연동 전이므로 자동 실행이 아니다(수동 전달). */
    dispatch:{ channel:'키링 앱(수신 연동 전)', auto:false, github:'미연동' } }
];
/* ── 8번째 비서 궁디의 클럽하우스 연동 (Issue #4 · v20) ─────────────────────
   v20(2026-12-05 최예은 님 비서실 요청): 궁디(`08_gungdi`)도 클럽하우스 멘션·호출 대상에서
   다른 7인과 **같은 정식 구성원**으로 둔다 — `@궁디` 버튼은 '연동 전' 표시 없이 눌러서 호출하고,
   멘션 라우팅(@궁디 · @gungdi)도 같은 경로로 보낸다.
   다만 **없는 확인을 만들지는 않는다**: 수신 확인은 궁디가 실제 처리하며 남긴 ack 이벤트로만
   집계되고(기록이 없으면 '미확인'), 자동 실행 여부(dispatch.auto)는 별개로 여전히 미실증이다. */
export const GUNGDI = Object.assign({}, CHARS.find(c => c.key === 'gungdi'), { ackLinked:true, integrated:true });
/* 클럽하우스 멘션·수신 확인의 8인 명단 — 순서는 경마공원 명단(1~8)과 같다. */
export const MENTION_ROSTER = CHARS.map(c => ({ ...c, ackLinked:true, integrated:true }));
export const ROSTER_BY_NAME = Object.fromEntries(MENTION_ROSTER.map(c => [c.name, c]));
export const ROSTER_BY_KEY = Object.fromEntries(MENTION_ROSTER.map(c => [c.key, c]));
export function rosterOf(v){
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  return ROSTER_BY_NAME[s] || ROSTER_BY_KEY[s.toLowerCase()] || null;
}
export const allTargetNames = () => MENTION_ROSTER.map(c => c.name);
export const CHARS_BY_NAME = Object.fromEntries(CHARS.map(c => [c.name, c]));

/* 명단에 없는 비서도 크래시 없이 렌더 (슈슈 가이드 §2 FALLBACK) */
export const FALLBACK = {
  key:'fallback', name:'비서', horse:'', no:0, emoji:'',
  primary:'#9CA3AF', deep:'#374151', accent:'#E5E7EB',
  silk:'#9CA3AF', silkAlt:'#E5E7EB', silkFg:'#1F2937', plate:{ bg:'#374151', fg:'#FFFFFF' },
  coat:'#9A9A9A', mane:'#3F3F3F', hoof:'#1A1A1A', sock:null,
  tack:{ saddle:'#374151', pad:'#E5E7EB', stitch:'#9CA3AF' },
  sig:'plain', build:1.0, neck:1.0, role:'', duties:''
};
export function charOf(name){
  const n = normPerson(name);
  const hit = MENTION_ROSTER.find(c => c.name === n || c.key === String(name || '').toLowerCase());
  return hit || Object.assign({}, FALLBACK, { name: n || FALLBACK.name });
}

const OWNER_ALIAS = {
  'popo':'포포','포포':'포포',
  'minho':'슈슈','shushu':'슈슈','슈슈':'슈슈',
  'dongmin':'슈디','shudi':'슈디','피클':'슈디','슈디':'슈디',
  'pity':'피티','piti':'피티','피티':'피티','chatgpt':'피티','gpt':'피티',
  'pepe':'페페','페페':'페페','cocoball':'코코볼','코코볼':'코코볼',
  /* 7번째 — 앱 키(dot)와 한글 이름(닷), 영문 표기(Dot)를 같은 사람으로 본다. */
  'dot':'닷','닷':'닷',
  /* 8번째 — 궁디(키링). 영문 키/이름 표기 모두 같은 비서. */
  'gungdi':'궁디','궁디':'궁디','gung':'궁디',
  'ceo':'대표','대표':'대표','대표님':'대표','예은님':'대표'
};
export function normPerson(v){
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  return OWNER_ALIAS[s.toLowerCase()] || OWNER_ALIAS[s] || s;
}
export function normName(n){ const s = String(n || '').trim(); return s === '예은님' ? '대표님' : s; }
export function dispText(t){ return String(t || '').replace(/예은님/g, '대표님'); }

/* ═══════════════════════════════════════════════════════════════
   멘션 — 회의실·클럽하우스에서 @이름 / @key 로 지목한다.
   '@닷' 과 '@dot' 은 같은 비서다(대소문자·영문 키 허용). '@전체' 는 전원.
   순수 함수라 AI 호출 없이 검증할 수 있다(tools/e2e_dot7.py).
   ═══════════════════════════════════════════════════════════════ */
export function parseMentions(text){
  const raw = String(text || '').match(/@[0-9A-Za-z가-힣_]+/g) || [];
  const names = [];
  let all = false;
  raw.forEach(tok => {
    const body = tok.slice(1);
    const lower = body.toLowerCase();
    if (lower === '전체' || lower === '모두' || lower === 'all' || lower === 'everyone') { all = true; return; }
    const hit = rosterOf(body) || MENTION_ROSTER.find(c => normPerson(body) === c.name);
    if (hit && !names.includes(hit.name)) names.push(hit.name);
  });
  return { all, names, text: raw.join(' ') };
}
/* 지목된 비서 이름(들). '@전체'면 8인 전원. */
export function mentionTargets(text){
  const m = parseMentions(text);
  return m.all ? allTargetNames() : m.names;
}
/* 본문에서 '@토큰' 을 이름표 span 으로 감싼다(HTML 이스케이프 후). */
export function highlightMentions(text){
  return String(text == null ? '' : text)
    .replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(/@([0-9A-Za-z가-힣_]+)/g, (m0, body) => {
      const lower = body.toLowerCase();
      const c = rosterOf(body) || MENTION_ROSTER.find(x => normPerson(body) === x.name);
      const isAll = ['전체', '모두', 'all', 'everyone'].includes(lower);
      if (!c && !isAll) return m0;
      const color = c ? c.primary : '#334155';
      const who = c ? c.name : '전체';
      return `<span class="ment" data-mention="${who}" style="--mc:${color}">@${body}</span>`;
    });
}
function peopleList(v){
  if (!v) return [];
  if (Array.isArray(v)) return v.map(x => normPerson(typeof x === 'object' && x ? (x.name || x.who || x.by) : x)).filter(Boolean);
  if (typeof v === 'string') return v.split(/[,，/\s]+/).map(normPerson).filter(Boolean);
  if (typeof v === 'object') return Object.keys(v).filter(k => v[k] !== false && v[k] != null)
    .map(k => normPerson(typeof v[k] === 'object' && v[k] ? (v[k].name || v[k].who || v[k].by || k) : k)).filter(Boolean);
  return [];
}
function subTaskList(v){
  if (!v) return [];
  const one = (x, k) => {
    if (x == null) return null;
    if (typeof x === 'string') return { who: k ? normPerson(k) : '', title: x, progress: null, status: '' };
    if (typeof x !== 'object') return null;
    const p = x.progress != null ? x.progress : (x.percent != null ? x.percent : null);
    return {
      who: normPerson(x.who || x.by || x.owner || x.assignee || x.name || k || ''),
      title: String(x.title || x.task || x.label || ''),
      progress: normProgress(p),
      status: String(x.status || '')
    };
  };
  if (Array.isArray(v)) return v.map(x => one(x)).filter(x => x && (x.title || x.who));
  if (typeof v === 'object') return Object.keys(v).map(k => one(v[k], k)).filter(x => x && (x.title || x.who));
  return [];
}
export const nowMs = () => Date.now();
export function msOf(v){
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(v);
  if (isFinite(n) && String(v).trim() !== '') return n;
  const p = Date.parse(String(v));
  return isFinite(p) ? p : 0;
}
/* 진행률 계약: 0~100 과 0~1 을 모두 안전하게 0~100 으로 맞춘다 */
export function normProgress(v){
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!isFinite(n)) return null;
  return n <= 1 ? Math.max(0, Math.min(100, Math.round(n * 100))) : Math.max(0, Math.min(100, Math.round(n)));
}
export function normStatus(s){
  const v = String(s || '').trim().toLowerCase();
  if (v === '완료' || v === 'done' || v === 'completed') return '완료';
  if (v === '진행중' || v === 'doing' || v === 'in_progress' || v === '진행') return '진행중';
  return '대기';
}
export function timeAgo(ms){
  if (!ms) return '';
  const d = Math.max(0, nowMs() - Number(ms)), m = Math.floor(d / 60000);
  if (m < 1) return '방금';
  if (m < 60) return m + '분 전';
  const h = Math.floor(m / 60); if (h < 24) return h + '시간 전';
  return Math.floor(h / 24) + '일 전';
}
export function hhmm(ms){
  if (!ms) return '';
  return new Date(Number(ms)).toLocaleTimeString('ko-KR', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Seoul' });
}
export function minsText(ms){
  const m = Math.floor(Number(ms || 0) / 60000);
  if (m < 60) return m + '분';
  const h = Math.floor(m / 60);
  return h + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
}

/* ══════════════════════════════════════════════════════════════
   닷 업무 전달 — Issue #6(자동 업무 실행·인계·결과 회신) 연계
   · 고유 업무 ID = dot:{repo}:{issue}#{comment} — 댓글 단위로 하나만 생긴다(중복 실행 방지).
   · 자동 감지·자동 실행은 실증 전이다. 지금은 '수동 전달'이 기본값이며,
     이 값은 화면·기록에 그대로 드러난다(연결됨 = 자동 실행 아님).
   ══════════════════════════════════════════════════════════════ */
export const DOT_DISPATCH = { auto: false, channel: '수동 전달(회의실 멘션 @닷 · @dot)', github: '미실증' };
export function dotTaskId({ repo, issue, comment }){
  const r = String(repo || '').trim().toLowerCase();
  const i = String(issue == null ? '' : issue).trim();
  const c = String(comment == null ? '' : comment).trim();
  if (!i || !c) return '';
  return 'dot:' + (r || 'repo') + ':' + i + '#' + c;
}
/* 같은 댓글로 두 번 배정되지 않게 — 목록에서 고유 ID 첫 건만 남긴다. */
export function dotDedupe(list){
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach(x => {
    if (!x) return;
    const id = x.dotId || dotTaskId(x);
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ ...x, dotId: id });
  });
  return out;
}

/* ── 상태 그릇 ── */
export const S = {
  assistants:{}, tasks:{}, messages:{}, notes:{}, limits:{}, presence:{}, usage:{},
  meta:{}, collab:null, handover:null, changelog:{}, handoffs:{}
};
export const store = {
  mode: 'locked',          /* locked | live | demo */
  connected: false,
  authEmail: '',
  me: localStorage.getItem('pickleOfficeMe') || '대표님',
  lastAt: 0,
  dataAt: 0,
  demoNote: ''
};
export function setMe(v){ store.me = (v || '').trim() || '대표님'; localStorage.setItem('pickleOfficeMe', store.me); }

const bus = {};
export function on(evt, fn){ (bus[evt] ||= []).push(fn); return () => { bus[evt] = (bus[evt] || []).filter(f => f !== fn); }; }
export function emit(evt, data){ (bus[evt] || []).forEach(f => { try{ f(data); }catch(e){ console.warn(e); } }); }

/* ── Firebase ──
   v17(6순위) RTDB 경량화 — 예전에는 `office` 루트를 on('value') 한 번으로 전부 받았다.
   2026-12-05 감사 실측: 로그인 1회 33.27MB(그중 messages 33.19MB, 첨부 base64 80건 32.3MB).
   이제는 **노드별 구독** + **메시지 최근 N건 창**으로 나눈다.
   · messages: orderByChild('at') & limitToLast(30). 규칙에 `.indexOn:["at"]` 이 없으면
     listen 이 에러를 돌려주므로 **$key 순 limitToLast** 로 폴백한다(색인 없이도 동작, 푸시 키는 시간순).
   · 더 보기: 창을 30건씩 넓혀 다시 구독한다(페이지네이션).
   · startLive 중복 호출 가드 · 로그아웃 goOffline · 탭 숨김 goOffline + 복귀 시 1회 보정. */
let db = null, useSDK = false, pollTimer = null, beatTimer = null;
let liveStarted = false, visBound = false, emitTimer = null;
const liveRefs = [];                 /* 끊어야 할 SDK 리스너(query, event, cb) */
const MSG_WINDOW_DEFAULT = 30;       /* 초기 구독·표시 메시지 수 */
const MSG_PAGE = 30;                 /* '더 보기' 한 페이지 */
const PRESENCE_MS = 240000;          /* 접속 하트비트 45초 → 4분 */
let msgWindow = MSG_WINDOW_DEFAULT, msgHasMore = false, msgByKeyFallback = false, msgQuery = null;
/* 색인(.indexOn:["at"]) 준비 상태 — null=아직 모름, true=orderBy(at) 사용 가능, false=없음 */
let atIndexOk = null, atProbedAt = 0;
let msgWanted = false, msgPollTimer = null;
/* v20 — 색인 자동 감지 + 상수 on.
   2026-12-05 예은님 비서실이 라이브 RTDB `office/messages`·`office/tasks` 에 `.indexOn:["at"]` 를
   배포했다(main cec0a4f 핫픽스와 같은 값: AT_INDEX_ENABLED = true). 그 위에서 이 브랜치는
   상수를 손으로 바꾸지 않아도 되게 REST 1회(`orderBy="at"&limitToLast=1`)로 색인을 확인한다 —
   200이면 시간순 질의, 400(Index not defined)이면 키 패밀리 창으로 폴백. 결과는 AT_PROBE_TTL 캐시.
   색인 없이 SDK orderByChild('at') 를 그냥 쓰면 노드 전체(33MB)를 내려받으므로 이 확인을 거친다. */
const AT_INDEX_ENABLED = true;
const AT_PROBE_TTL = 5 * 60 * 1000;
/* 색인 없는 환경의 폴백 창 — 키 패밀리마다 limitToLast(msgWindow) 를 받아 at 으로 합친다.
   (구) 단일 `$key` 창은 아래 MSG_KEY_WINDOW 로만 남긴다: shallow 키 목록까지 못 받았을 때의 바닥값. */
const MSG_KEY_WINDOW = 60;
/* 패밀리별 창 상태 — fam -> {key:msg}, fam -> SDK query */
let msgFamilies = [], msgParts = new Map(), msgStreams = new Map();
let msgTotalKeys = 0, msgSeenKeys = null;

/* 장면이 실제로 그리는 노드만 따로 구독한다(office/dashboard·zz_probe 같은 미사용 노드는 받지 않는다). */
/* v22: `usage`(상태 3값·자기보고·동의 원장·04:10 핑)를 구독 목록에 넣는다. */
export const LIVE_NODES = ['assistants', 'tasks', 'collab', 'meta', 'presence', 'notes', 'limits', 'usage', 'changelog', 'handoffs', 'handover'];

export function firebaseReady(){ return !!(window.firebase && window.firebase.database); }

export function initFirebase(){
  if (db) return db;
  if (!firebaseReady()) return null;
  try{
    if (!(window.firebase.apps && window.firebase.apps.length)) window.firebase.initializeApp(FIREBASE_CFG);
    db = window.firebase.database();
  }catch(e){ console.warn('firebase init', e); db = null; }
  return db;
}

/* 여러 노드 값이 연달아 오면 렌더는 한 번만(60ms 묶음) — 예전엔 노드마다 applyRoot 가 돌았다. */
function scheduleDataEmit(){
  if (emitTimer) return;
  emitTimer = setTimeout(() => {
    emitTimer = null;
    store.lastAt = nowMs();
    emit('data');
    scheduleAutoToss();
  }, 60);
}

function applyNode(key, val){
  if (key === 'collab') S.collab = val || null;
  else if (key === 'handover') S.handover = val || null;
  else S[key] = val || {};
  store.dataAt = nowMs();
  scheduleDataEmit();
}
export function applyNodes(obj){
  Object.entries(obj || {}).forEach(([k, v]) => applyNode(k, v));
}

export function applyRoot(val){
  const root = val || {};
  ['assistants','tasks','messages','notes','limits','usage','presence','meta','changelog','handoffs'].forEach(k => { S[k] = root[k] || {}; });
  S.collab = root.collab || null;
  S.handover = root.handover || null;
  msgHasMore = Object.keys(S.messages || {}).length >= msgWindow;
  store.lastAt = nowMs();
  store.dataAt = nowMs();
  emit('data');
  scheduleAutoToss();
}

/* ── 메시지 창(구독·페이지네이션) ──
   · 회의실 메시지는 **클럽하우스를 열 때만** 구독한다(첫 화면 L0 는 구독하지 않는다).
   · 색인(.indexOn:["at"])이 있으면 orderBy("at")&limitToLast(30) — 시간순 정확, 서버가 걸러 준다.
   · 색인이 없으면 SDK 가 **노드 전체를 내려받아 클라이언트에서 거른다**(경고만 남기고 성공 처리) =
     그게 33MB 다운로드다. 그래서 색인이 없으면 `$key` 창으로 제한하고, shallow 키 비교로
     **창 밖에서 생긴 새 메시지**(영수증·비푸시 키 포함)를 20초마다 확인해 개별로 받아 온다.
     → 어떤 키 규칙으로 쓰인 새 지시도 누락되지 않는다. */
export function messageWindow(){
  return { size: msgWindow, hasMore: msgHasMore, byKeyFallback: msgByKeyFallback, atIndex: atIndexOk,
           families: msgFamilies.slice(), streams: msgStreams.size, total: msgTotalKeys,
           watched: msgWanted, loaded: Object.keys(S.messages || {}).length };
}
/* 검증용 — 지금 살아 있는 SDK 리스너 수·구독 모드(중복 구독 가드 확인) */
export function liveInfo(){
  return { started: liveStarted, sdk: useSDK, refs: liveRefs.length, msgListener: !!msgQuery,
           msgStreams: msgStreams.size, messages: messageWindow(), connected: !!store.connected, mode: store.mode };
}
export function hasMoreMessages(){ return msgHasMore; }
export function loadMoreMessages(n = MSG_PAGE){
  msgWindow += Math.max(1, Number(n) || MSG_PAGE);
  if (msgWanted && liveStarted && db && useSDK) subscribeMessages();
  return msgWindow;
}
/* 클럽하우스를 열 때 호출 — 회의실 메시지 구독을 켠다(한 번 켜면 세션 동안 유지). */
export function watchMessages(){
  if (msgWanted && (msgQuery || store.mode !== 'live')) { msgWanted = true; return false; }
  msgWanted = true;
  if (!liveStarted || !db || !useSDK) return false;   /* 데모·로그인 전 — 로컬 데이터만 쓴다 */
  subscribeMessages();
  startMsgPoll();
  return true;
}
function mergeMessages(val){
  const obj = val || {};
  S.messages = obj;
  /* 창을 꽉 채워 받았으면 더 있을 수 있다(정확한 총계는 shallow 로 따로 세지 않는다). */
  msgHasMore = Object.keys(obj).length >= msgWindow;
  store.dataAt = nowMs();
  scheduleDataEmit();
}

/* ═══════════════════════════════════════════════════════════════
   v20 — 색인 없는 환경의 **안전 폴백: 키 패밀리 창**
   ───────────────────────────────────────────────────────────────
   왜 키 패밀리인가:
     RTDB 의 `$key` 정렬은 문자열(ASCII) 비교다. 회의실 키는 두 생산자가 만든다.
       · 이 화면/앱: newId() = '-' + Date.now().toString(36) + 난수  → `-mx…`(소문자 m)
       · 비서·자동화 쪽: Firebase push()                          → `-P84…`(대문자 P)
     ASCII 에서 'P'(80) < 'm'(109) 이므로 두 계열은 **시간과 무관하게** 갈라진다.
     그래서 노드 전체에 limitToLast(30) 을 걸면 뒤쪽(소문자) 계열만 남고 비서 답변(-P…)이
     통째로 잘렸다(2026-12-05 대표님: "너네가 답변한건 왜안보여").
   해법:
     같은 패밀리(접두사) 안에서는 키 순서 = 시간 순서다(푸시 키 접두도 base64 ASCII 순,
     base36 타임스탬프도 ASCII 순). 그래서 **패밀리마다 최근 msgWindow 건 창을 따로** 받아
     at 으로 합치면, 전체 최근 msgWindow 건은 반드시 각자의 패밀리 창 안에 들어온다 —
     누락 0. (창 밖에서 생긴 새 키는 아래 shallow 폴링이 개별로 보정한다.)
   ═══════════════════════════════════════════════════════════════ */

/* 키 → 패밀리 접두사.
   · '-P84…' 나 '-mx…' 처럼 '-' 로 시작하는 키(푸시 키·타임스탬프 키)는 앞 2자.
     (푸시 키 난수부에도 '_' 가 섞이므로 '_' 를 구분자로 쓰지 않는다 — -P7QrI_Re… 같은 키가
      제각각 패밀리로 쪼개져 질의가 폭증했다.)
   · 'receipt_-mx…' · 'task_…' 처럼 이름 접두사가 붙은 키는 '_' 앞까지.
   · 'm1' 처럼 짧은 수동 키는 숫자 앞까지. */
export function keyFamilyOf(key){
  const k = String(key == null ? '' : key);
  if (!k) return '';
  if (k.charAt(0) === '-') return k.slice(0, 2);
  const u = k.indexOf('_');
  if (u > 0 && u <= 12) return k.slice(0, u + 1);
  const d = k.search(/[0-9]/);
  return d > 0 ? k.slice(0, d + 1) : k.slice(0, 2);
}
/* 키 목록 → 패밀리 목록(건수 많은 순, 최대 cap). 정렬해 돌려주므로 재구독 판단이 쉽다. */
export function keyFamiliesOf(keys, cap = 8){
  const count = new Map();
  (Array.isArray(keys) ? keys : Object.keys(keys || {})).forEach(k => {
    const f = keyFamilyOf(k);
    count.set(f, (count.get(f) || 0) + 1);
  });
  return [...count.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1))
    .slice(0, Math.max(1, cap)).map(([f]) => f).sort();
}
function msgFamilyLimit(){ return Math.max(MSG_WINDOW_DEFAULT, msgWindow); }

/* 패밀리 창들을 하나로 합쳐 S.messages 에 넣는다(화면은 at 으로 다시 정렬해 그린다). */
function pushMsgParts(){
  const out = {};
  msgParts.forEach(part => { Object.keys(part).forEach(k => { out[k] = part[k]; }); });
  S.messages = out;
  const loaded = Object.keys(out).length;
  msgHasMore = msgTotalKeys ? loaded < msgTotalKeys
    : [...msgParts.values()].some(p => Object.keys(p).length >= msgFamilyLimit());
  store.dataAt = nowMs();
  scheduleDataEmit();
}
function applyMsgPart(fam, val){
  msgParts.set(fam, val || {});
  pushMsgParts();
}
function mergeMessageChild(id, val){
  if (!id || !val) return;
  S.messages = S.messages || {};
  S.messages[id] = val;
  store.dataAt = nowMs();
  scheduleDataEmit();
}
function dropMsgStreams(){
  msgStreams.forEach(q => { try{ q.off(); }catch(e){} });
  msgStreams.clear();
  if (msgQuery){ try{ msgQuery.off(); }catch(e){} msgQuery = null; }
}
function onAtError(err){
  console.warn('messages orderBy(at) 실패 — 키 패밀리 창으로 폴백', err && err.message);
  atIndexOk = false;
  msgByKeyFallback = true;
  subscribeMessages();
}
function useKeyWindow(){
  /* 마지막 바닥값 — shallow 키 목록도 못 받았을 때만 쓴다(패밀리 구분 없이 노드 꼬리). */
  msgByKeyFallback = true;
  const base = db.ref(ROOT + '/messages');
  try{
    msgQuery = base.limitToLast(Math.max(MSG_KEY_WINDOW, msgWindow));
    msgQuery.on('value', s => mergeMessages(s.val()), e => console.warn('messages listen', e && e.message));
  }catch(e){ console.warn('messages listen', e); }
}
/* 패밀리마다 최근 창을 건다 — 이 한 벌이 초기 창과 실시간 수신을 같이 맡는다. */
function subscribeFamilies(){
  const limit = msgFamilyLimit();
  msgParts = new Map();
  msgFamilies.forEach(fam => {
    const base = db.ref(ROOT + '/messages');
    try{
      const q = base.orderByKey().startAt(fam).endAt(fam + '\uf8ff').limitToLast(limit);
      q.on('value', s => applyMsgPart(fam, s.val()), e => console.warn('messages ' + fam + ' window', e && e.message));
      msgStreams.set(fam, q);
      msgQuery = q;   /* liveInfo().msgListener 호환 */
    }catch(e){ console.warn('messages ' + fam + ' window', e); }
  });
  startMsgPoll();
}
async function subscribeKeyFamilies(){
  msgByKeyFallback = true;
  const keys = await shallowKeys();
  if (!msgWanted || !liveStarted || !db || atIndexOk === true) return;
  if (!keys){ useKeyWindow(); startMsgPoll(); return; }
  msgTotalKeys = keys.length;
  msgSeenKeys = new Set(keys);
  msgFamilies = keyFamiliesOf(keys);
  subscribeFamilies();
}
function subscribeMessages(){
  if (!db) return;
  dropMsgStreams();
  if (atIndexOk === true){
    msgByKeyFallback = false;
    try{
      msgQuery = db.ref(ROOT + '/messages').orderByChild('at').limitToLast(msgWindow);
      msgQuery.on('value', s => mergeMessages(s.val()), onAtError);
    }catch(e){ onAtError(e); }
    return;
  }
  subscribeKeyFamilies();
  /* 색인이 배포되면 자동으로 시간순 질의로 올라간다 — 400 한 줄을 남기고 창은 그대로 유지. */
  if (AT_INDEX_ENABLED) probeAtIndex();
}
/* 색인 확인 — orderBy="at"&limitToLast=1 REST 조회. 200=있음, 400=없음, 그 외(401/403)=판단 보류. */
export async function probeAtIndex(force = false){
  if (!force && atIndexOk !== null && Date.now() - atProbedAt < AT_PROBE_TTL) return atIndexOk;
  atProbedAt = Date.now();
  const sep = await authQuery();
  try{
    const r = await fetch(DB_URL + '/' + ROOT + '/messages.json' + (sep || '?') + (sep ? '&' : '') + 'orderBy=%22at%22&limitToLast=1', { cache: 'no-store' });
    atIndexOk = r.ok ? true : (r.status === 400 ? false : null);
  }catch(e){ atIndexOk = null; }
  if (atIndexOk === true && liveStarted && msgWanted) subscribeMessages();
  return atIndexOk;
}
/* ── 색인 없는 환경의 누락 방지 — shallow 키 목록과 비교해 새 키만 개별로 받는다 ──
   키 정렬에 의존하지 않으므로 영수증(receipt_*)·수동 키·push 키 모두 잡힌다. */
export function diffMessageKeys(allKeys, knownKeys){
  const known = new Set(knownKeys || []);
  return (allKeys || []).filter(k => !known.has(k));
}
/* 전체 키 목록(키만 — 값은 받지 않는다). 904키 ≈ 30KB. 실패하면 null. */
async function shallowKeys(){
  const sep = await authQuery();
  try{
    const r = await fetch(DB_URL + '/' + ROOT + '/messages.json?shallow=true' + (sep ? '&' + sep.slice(1) : ''), { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || typeof j !== 'object') return [];
    return Object.keys(j).filter(k => k !== '.priority');
  }catch(e){ return null; }
}
async function pollNewMessageKeys(){
  if (!msgWanted || !liveStarted || store.mode !== 'live' || !db) return 0;
  if (!msgByKeyFallback) return 0;      /* 색인 질의는 서버가 새 메시지를 바로 밀어 준다 */
  const keys = await shallowKeys();
  if (!keys) return 0;
  msgTotalKeys = keys.length;
  /* 처음 보는 접두사(패밀리)가 생기면 그 계열은 리스너 밖이다 — 창을 다시 건다. */
  const fams = keyFamiliesOf(keys);
  const changed = fams.length !== msgFamilies.length || fams.some((f, i) => f !== msgFamilies[i]);
  const prev = msgSeenKeys;
  msgSeenKeys = new Set(keys);
  if (!prev) return 0;                  /* 첫 스냅사로는 기준만 잡는다(처음부터 전부 개별 조회하지 않는다) */
  if (changed){ subscribeMessages(); return 0; }
  const fresh = diffMessageKeys(keys, [...prev]);
  if (!fresh.length) return 0;
  /* 새 키가 한꺼번에 많이 생겼다(창이 비었거나 오래 쉬었거나) — 창을 다시 받는 편이 낫다. */
  if (fresh.length > msgFamilyLimit()){ subscribeMessages(); return fresh.length; }
  const sep = await authQuery();
  for (const k of fresh.slice(-msgFamilyLimit())){
    try{
      const rr = await fetch(DB_URL + '/' + ROOT + '/messages/' + encodeURIComponent(k) + '.json' + sep, { cache: 'no-store' });
      if (rr.ok) mergeMessageChild(k, await rr.json());
    }catch(e){}
  }
  pushMsgParts();
  return fresh.length;
}
function startMsgPoll(){
  if (msgPollTimer) return;
  msgPollTimer = setInterval(() => { pollNewMessageKeys(); }, 20000);
}

export function startLive(){
  store.mode = 'live';
  /* 중복 호출 가드 — onAuthStateChanged 가 여러 번 불러도 리스너·렌더가 겹치지 않는다. */
  if (liveStarted){ if (db) db.goOnline(); return true; }
  bindVisibility();
  const database = initFirebase();
  if (database){
    useSDK = true;
    try{
      database.goOnline();
      LIVE_NODES.forEach(key => {
        const r = database.ref(ROOT + '/' + key);
        const cb = s => { store.connected = true; applyNode(key, s.val()); };
        r.on('value', cb);
        liveRefs.push({ ref: r, event: 'value', cb });
      });
      /* 회의실 메시지는 클럽하우스를 열 때만 구독한다(watchMessages) — 첫 화면·L0 는 메시지 0B. */
      if (msgWanted) subscribeMessages();
      const info = database.ref('.info/connected');
      const ccb = s => { store.connected = !!s.val(); emit('conn'); };
      info.on('value', ccb);
      liveRefs.push({ ref: info, event: 'value', cb: ccb });
      liveStarted = true;
      return true;
    }catch(e){ console.warn(e); }
  }
  startPolling();
  return false;
}

export function stopLive(){
  store.mode = 'locked';
  liveRefs.forEach(({ ref, event, cb }) => { try{ ref.off(event, cb); }catch(e){} });
  liveRefs.length = 0;
  dropMsgStreams();
  msgParts = new Map();
  msgFamilies = [];
  msgSeenKeys = null;
  if (msgPollTimer){ clearInterval(msgPollTimer); msgPollTimer = null; }
  if (pollTimer){ clearInterval(pollTimer); pollTimer = null; }
  if (beatTimer){ clearInterval(beatTimer); beatTimer = null; }
  if (emitTimer){ clearTimeout(emitTimer); emitTimer = null; }
  liveStarted = false;
  /* 로그아웃·권한 없는 계정 — 연결까지 닫는다(감사 지적: 리스너만 끊고 소켓이 남았다). */
  try{ if (db) db.goOffline(); }catch(e){}
  store.connected = false;
  emit('conn');
}

/* 탭이 숨겨지면 연결을 닫아 백그라운드 수신을 멈추고, 돌아오면 다시 붙여 1회 보정한다. */
function bindVisibility(){
  if (visBound) return;
  visBound = true;
  document.addEventListener('visibilitychange', () => {
    if (!liveStarted || !db || store.mode !== 'live') return;
    try{
      if (document.hidden){ db.goOffline(); }
      else { db.goOnline(); refreshOnce(); }
    }catch(e){}
  });
}

/* 놓친 변경을 한 번에 보정 — 노드별 REST(수 KB)만 읽는다. 실패하면 다음 구독 이벤트를 믿는다. */
export async function refreshOnce(){
  try{
    applyNodes(await fetchNodes());
    if (msgWanted) applyRootMessages(await fetchMessages());
    store.connected = true;
    emit('conn');
    return true;
  }catch(e){ return false; }
}

async function authQuery(){
  const tok = await idToken();
  return tok ? '?auth=' + encodeURIComponent(tok) : '';
}
async function fetchNodes(){
  const q = await authQuery();
  const out = {};
  await Promise.all(LIVE_NODES.map(async key => {
    const r = await fetch(DB_URL + '/' + ROOT + '/' + key + '.json' + q, { cache: 'no-store' });
    if (!r.ok) throw new Error(key + ' ' + r.status);
    out[key] = await r.json();
  }));
  return out;
}
async function fetchMessages(){
  const sep = await authQuery();
  /* 색인이 있으면 시간순 창 하나로 충분하다. */
  if (atIndexOk === true){
    const r = await fetch(DB_URL + '/' + ROOT + '/messages.json' + (sep || '?') + (sep ? '&' : '') + 'orderBy=%22at%22&limitToLast=' + msgWindow, { cache: 'no-store' });
    if (!r.ok) throw new Error('messages ' + r.status);
    return await r.json();
  }
  /* 색인 없음 — 패밀리마다 최근 창을 받아 합친다(단일 $key 창은 계열이 갈라져 비서 답변이 잘린다). */
  const fams = msgFamilies.length ? msgFamilies : null;
  if (!fams){
    const r = await fetch(DB_URL + '/' + ROOT + '/messages.json' + (sep || '?') + (sep ? '&' : '') + 'orderBy=%22%24key%22&limitToLast=' + Math.max(MSG_KEY_WINDOW, msgWindow), { cache: 'no-store' });
    if (!r.ok) throw new Error('messages ' + r.status);
    return await r.json();
  }
  const out = {};
  const q = (sep || '?') + (sep ? '&' : '');
  /* RTDB REST 의 startAt/endAt 값은 JSON 스칼라다 — 문자열은 따옴표로 감싸야 한다. */
  const jq = v => '%22' + encodeURIComponent(v) + '%22';
  await Promise.all(fams.map(async fam => {
    try{
      const r = await fetch(DB_URL + '/' + ROOT + '/messages.json' + q
        + 'orderBy=%22%24key%22&startAt=' + jq(fam)
        + '&endAt=' + jq(fam + '\uf8ff') + '&limitToLast=' + msgFamilyLimit(), { cache: 'no-store' });
      if (!r.ok) return;
      Object.assign(out, await r.json() || {});
    }catch(e){}
  }));
  return out;
}
function applyRootMessages(val){
  mergeMessages(val);
}

export function startPolling(){
  if (pollTimer) return;
  useSDK = false;
  /* SDK 구독이 실패했을 때의 폴백 — 예전엔 office.json 전체(33MB)를 10초마다 다시 받았다.
     이제는 노드별(수 KB) + 메시지 창만 읽는다. */
  const tick = async () => {
    try{
      applyNodes(await fetchNodes());
      if (msgWanted) applyRootMessages(await fetchMessages());
      store.connected = true;
    }catch(e){ store.connected = false; }
    emit('conn');
  };
  tick();
  pollTimer = setInterval(tick, 10000);
}

export function dbRef(path){
  const database = initFirebase();
  return database ? database.ref(ROOT + '/' + path) : null;
}
/* ═══════════════════════════════════════════════════════════════
   데모/미로그인 쓰기 가드 (v10e · QA P0)
   — ?demo=1 또는 store.mode==='demo' 이면 실제 Firebase 로 절대 쓰지 않는다.
     대신 브라우저 메모리(S)에만 반영해(로컬 에코) 데모 체험은 그대로 둔다:
     보내기·답장·확인·업무 상태 변경이 데모 화면에서 정상 동작하고,
     운영 office/messages 에는 한 건도 남지 않는다.
   — 로그인 전(mode==='locked')도 원격 쓰기를 거부한다(운영 경로 보호).
   ═══════════════════════════════════════════════════════════════ */
function demoUrl(){
  try{ return new URLSearchParams(location.search).get('demo') === '1'; }catch(e){ return false; }
}
export function demoMode(){ return store.mode === 'demo' || demoUrl(); }
function demoNode(path, create){
  const segs = String(path || '').split('/').filter(Boolean);
  if (!segs.length) return null;
  let node = S;
  for (let i = 0; i < segs.length - 1; i++){
    const k = segs[i];
    if (!node[k] || typeof node[k] !== 'object'){ if (!create) return null; node[k] = {}; }
    node = node[k];
  }
  return { node, key: segs[segs.length - 1] };
}
function demoTouch(path){
  store.dataAt = nowMs();
  emit('data');
  emit('demoWrite', { path });
}
function demoSet(path, val){
  const hit = demoNode(path, true); if (!hit) return;
  hit.node[hit.key] = val;
  demoTouch(path);
}
function demoPatch(path, val){
  const hit = demoNode(path, true); if (!hit) return;
  const cur = hit.node[hit.key];
  hit.node[hit.key] = Object.assign({}, (cur && typeof cur === 'object') ? cur : {}, val || {});
  demoTouch(path);
}
function demoDel(path){
  const hit = demoNode(path, false); if (!hit) return;
  delete hit.node[hit.key];
  demoTouch(path);
}

/* 원격 쓰기는 로그인 후 'live' 상태에서만 */
/* ── REST 폴백의 인증 토큰 (Issue #3 · v14) ────────────────────────────
   SDK 없이 도는 폴백(`fetch`)은 예전에 `?auth=` 를 붙이지 않아, RTDB 보안 규칙이
   `auth != null` 로 조여지면 401 로 조용히 실패하게 된다. 쓰기·삭제·읽기 폴백 모두
   로그인 사용자의 ID 토큰을 붙인다(토큰이 없으면 예전과 같이 익명 요청).
   ※ 보안 규칙 자체는 이번에 배포하지 않는다 — 준비만 해 둔다. */
export async function idToken(){
  try{
    const fb = window.firebase;
    const u = fb && fb.auth && fb.auth().currentUser;
    if (!u) return '';
    return await u.getIdToken();
  }catch(e){ return ''; }
}
export async function restUrl(path){
  const tok = await idToken();
  return DB_URL + '/' + ROOT + '/' + path + '.json' + (tok ? '?auth=' + encodeURIComponent(tok) : '');
}

export async function write(path, val){
  if (demoMode()){ demoSet(path, val); return; }
  if (store.mode !== 'live') throw new Error('write blocked (' + store.mode + ')');
  const r = dbRef(path);
  if (r){ await r.set(val); return; }
  const res = await fetch(await restUrl(path), { method:'PUT', body: JSON.stringify(val) });
  if (!res.ok) throw new Error('write ' + res.status);
}
export async function patch(path, val){
  if (demoMode()){ demoPatch(path, val); return; }
  if (store.mode !== 'live') throw new Error('patch blocked (' + store.mode + ')');
  const r = dbRef(path);
  if (r){ await r.update(val); return; }
  const res = await fetch(await restUrl(path), { method:'PATCH', body: JSON.stringify(val) });
  if (!res.ok) throw new Error('patch ' + res.status);
}
export async function remove(path){
  if (demoMode()){ demoDel(path); return; }
  if (store.mode !== 'live') throw new Error('remove blocked (' + store.mode + ')');
  const r = dbRef(path);
  if (r){ await r.remove(); return; }
  const res = await fetch(await restUrl(path), { method:'DELETE' });
  if (!res.ok) throw new Error('remove ' + res.status);
}
export const newId = () => '-' + nowMs().toString(36) + Math.random().toString(36).slice(2, 7);

/* ── 접속 표시(대표님 자리) ──
   v17(6순위): 45초 → 4분. 이 사이트는 presence 를 그리지 않지만 다른 소비자(구 오피스 화면·
   자동화)가 읽으므로 기록은 남긴다. 값이 바뀌면 즉시 한 번 더 쓰고, 그 외에는 하트비트만. */
export function startPresence(){
  const id = localStorage.getItem('picklePresenceId') || ('p' + Math.random().toString(36).slice(2, 10));
  localStorage.setItem('picklePresenceId', id);
  let last = null;
  const beat = async (force) => {
    const payload = { name: store.me, room: '지휘실', at: nowMs() };
    const changed = !last || last.name !== payload.name || last.room !== payload.room;
    if (!force && !changed && last && (payload.at - last.at) < PRESENCE_MS) return;
    try{
      await write('presence/' + id, payload);
      last = payload;
      if (db && useSDK){
        /* 창을 닫으면 내 자리를 지운다(남은 유령 접속 방지) */
        try{ db.ref(ROOT + '/presence/' + id).onDisconnect().remove(); }catch(e){}
      }
    }catch(e){}
  };
  beat(true);
  if (!beatTimer) beatTimer = setInterval(() => beat(false), PRESENCE_MS);
}

/* ═══════════════════════════════════════════════════════════════
   업무 데이터 → 캐릭터 상태
   실제 저장값만 사용. 없으면 null(미확인).
   ═══════════════════════════════════════════════════════════════ */
/* assistants 키 정합성 (Issue #3 ⑧) — 예전에 만들어진 중복 키를 정식 키로 본다.
   minho→shushu, pity→piti. 같은 이름의 레코드가 둘 이상이면 **정식 키 레코드**를 고른다
   (사전순으로 minho 가 먼저 잡혀 shushu 갱신이 화면에 안 보이던 문제). */
export const ASSISTANT_KEY_ALIAS = { minho:'shushu', pity:'piti' };
export function assistantKeyOf(k){
  const s = String(k == null ? '' : k).toLowerCase();
  return ASSISTANT_KEY_ALIAS[s] || s;
}
export function assistantOf(name){
  const rows = Object.entries(S.assistants || {})
    .filter(([k, a]) => a && normPerson(a.name) === name)
    .map(([k, a]) => ({ key: assistantKeyOf(k), canonical: assistantKeyOf(k) === String(k).toLowerCase(), a }));
  if (!rows.length) return null;
  rows.sort((x, y) => (Number(y.canonical) - Number(x.canonical)) || (msOf(y.a.updatedAt) - msOf(x.a.updatedAt)));
  return rows[0].a;
}
export function ownerOf(t){
  const raw = String((t && (t.owner || t.assigneeName || t.assignee)) || '').trim();
  return raw ? normPerson(raw) : '미지정';
}
export function taskObjs(){
  return Object.entries(S.tasks || {}).map(([id, raw]) => {
    const o = raw || {};
    const status = normStatus(o.status);
    return {
      id, title: String(o.title || ''), detail: String(o.detail || o.note || ''),
      status, rawStatus: String(o.status || ''), owner: ownerOf(o),
      at: msOf(o.at || o.createdAt),
      doneAt: msOf(o.completedAt || o.doneAt || o.finishedAt || (status === '완료' ? (o.at || o.updatedAt) : 0)),
      updatedAt: msOf(o.updatedAt || o.movedAt || o.at),
      progress: normProgress(o.progress != null ? o.progress : o.percent),
      supporters: peopleList(o.supporters || o.support || o.helpers),
      subTasks: subTaskList(o.subTasks || o.subtasks || o.sub_tasks),
      collabMode: String(o.collabMode || o.collab_mode || ''),
      link: String(o.issueUrl || o.url || o.link || ''), msgId: String(o.msgId || ''),
      handoff: (o.handoff && typeof o.handoff === 'object') ? o.handoff : null,
      raw: o
    };
  }).filter(t => t.title);
}
export function limitOf(name){
  return Object.values(S.limits || {}).find(x => x && normPerson(x.name) === name) || null;
}
export function handoverInfo(){
  const H = S.handover || {};
  return { active: !!H.active, from: normPerson(H.from || '포포') || '포포', to: normPerson(H.to || '페페') || '페페',
    reason: String(H.reason || ''), since: msOf(H.startedAt), count: Array.isArray(H.tasks) ? H.tasks.length : null };
}
/* 협업 신호 만료 (Issue #3 ①) — `office/collab.json` 의 active:true 만 보면,
   시작한 지 5일 지난 협업이 계속 '협업 중'으로 남아 **진행·대기 건수보다 우선**했다.
   (업무 0건인 비서까지 트랙에 세우고, 0% 말이 달리는 원인)
   → 시작 시각에서 24시간이 지난 신호는 화면(주행·칩)에 반영하지 않는다.
     데이터를 지우지는 않는다(읽기만). 만료 사실은 collabInfo().stale 로 따로 돌려준다. */
export const COLLAB_TTL_MS = 24 * 3600 * 1000;
export function collabInfo(){
  const c = S.collab || {};
  const raw = !!c.active && (!!c.host || (Array.isArray(c.participants) && c.participants.length > 0));
  const since = msOf(c.startedAt);
  const ageMs = since ? Math.max(0, nowMs() - since) : null;
  const stale = raw && ageMs != null && ageMs > COLLAB_TTL_MS;
  return { active: raw && !stale, stale, rawActive: raw, ageMs,
    host: normPerson(c.host || ''), participants: peopleList(c.participants), topic: String(c.topic || ''), since };
}
export function tokenOf(name){
  const l = limitOf(name);
  const p = l && l.percent != null && l.percent !== '' ? Number(l.percent) : NaN;
  const exhausted = !!(l && (l.exhausted === true || (isFinite(p) && p >= 100)));
  const hand = handoverInfo();
  if (hand.active && hand.from === name) return { known: isFinite(p), pct: isFinite(p) ? Math.round(p) : null, exhausted: true, note: hand.to + ' 대행 중' + (hand.reason ? ' · ' + hand.reason : '') };
  return { known: isFinite(p), pct: isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null, exhausted, note: '' };
}
const DONE_CELEBRATE_MS = 75000;   /* 완료 기록이 이 안이면 결승선 세리머니 */

export function deriveCharacters(){
  const now = nowMs();
  const hand = handoverInfo();
  const collab = collabInfo();
  const tasks = taskObjs();
  return CHARS.map(c => {
    const a = assistantOf(c.name) || {};
    const mine = tasks.filter(t => t.owner === c.name && t.status !== '완료');
    const doing = mine.filter(t => t.status === '진행중').sort((x, y) => (y.at || 0) - (x.at || 0));
    const waiting = mine.filter(t => t.status === '대기').sort((x, y) => (y.at || 0) - (x.at || 0));
    const doneRecent = tasks.filter(t => t.owner === c.name && t.status === '완료' && (now - t.doneAt) >= 0 && (now - t.doneAt) < DONE_CELEBRATE_MS)
      .sort((x, y) => y.doneAt - x.doneAt)[0] || null;
    const task = doing[0] || waiting[0] || doneRecent || null;
    const sub = task ? (task.subTasks.find(s => s.who === c.name && s.progress != null) || null) : null;
    let progress = task ? (task.progress != null ? task.progress : (sub ? sub.progress : null)) : null;
    if (task && task.status === '완료') progress = 100;
    const token = tokenOf(c.name);
    const inCollab = collab.active && collab.participants.includes(c.name);

    let status = 'wait', label = '출발 대기';
    if (token.exhausted || (hand.active && hand.from === c.name)){
      status = 'exhausted'; label = '토큰 소진';
    } else if (inCollab){
      status = 'collab'; label = '협업 중';
    } else if (doneRecent){
      status = 'done'; label = '업무 완료';
    } else if (doing.length && progress != null){
      status = 'work'; label = '업무 진행';
    } else if (doing.length){
      /* 진행률 기록이 없으면 좌표를 임의로 만들지 않는다 → 마구간 대기 */
      status = 'wait'; label = '진행률 미확인';
    } else if (waiting.length){
      status = 'wait'; label = '출발 준비';
    } else if (!a.name){
      status = 'wait'; label = '대기';
    } else if (/휴식|rest/i.test(String(a.status || '') + ' ' + String(a.room || ''))){
      status = 'rest'; label = '휴식';
    }
    if (hand.active && hand.to === c.name && !token.exhausted){ label = '업무 대행'; }

    return {
      ...c,
      status, label,
      progress,
      progressKnown: progress != null,
      progressText: progress == null ? '미확인' : progress + '%',
      task: task ? {
        id: task.id, title: dispText(task.title), detail: dispText(task.detail), status: task.status,
        at: task.at, doneAt: task.doneAt, link: task.link,
        subTasks: task.subTasks.map(s => ({ ...s, title: dispText(s.title) })),
        mySub: sub ? { ...sub, title: dispText(sub.title) } : null
      } : null,
      token,
      tokenText: token.known ? token.pct + '%' : '미확인',
      doing: doing.length, waiting: waiting.length,
      room: String(a.room || ''),
      /* Issue #3 ② — 최근 갱신은 **실제 업무 갱신 시각**과 비교해 더 최근 것을 쓴다.
         예전엔 assistants.updatedAt 이 있으면 그 값만 썼고(11-30), 업무가 12-05 에 갱신돼도
         '5일 전'으로 보였다. 동기화 시각(store.dataAt)은 여기 섞지 않는다. */
      updatedAt: Math.max(msOf(a.updatedAt) || 0, task ? (msOf(task.updatedAt) || task.at || 0) : 0),
      collabTopic: (inCollab || (collab.stale && collab.participants.includes(c.name))) ? dispText(collab.topic) : '',
      /* 24시간을 넘긴 협업 신호는 주행·칩에 쓰지 않고, 카드에만 만료 사실을 적는다. */
      collabStale: !!(collab.stale && collab.participants.includes(c.name)),
      collabSince: collab.since,
      handover: hand
    };
  });
}

export function messagesView(){
  return Object.entries(S.messages || {}).map(([id, m]) => ({ id, ...(m || {}) }))
    .filter(m => m && (m.text || (m.attachments && m.attachments.length)))
    .map(m => ({ ...m, byName: normName(m.by || m.from), text: dispText(m.text || '') }))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}
export function taskView(){
  const order = { '진행중':0, '대기':1, '완료':2 };
  return taskObjs().map(t => ({ ...t, title: dispText(t.title), detail: dispText(t.detail) }))
    .sort((a, b) => (order[a.status] - order[b.status]) || (b.at - a.at));
}
export function nonRespOf(t){
  if (!t || t.status === '완료') return null;
  if (!/queued|pending|미응답|대기\s*중/i.test(t.rawStatus)) return null;
  const age = nowMs() - (t.at || 0);
  return age >= 300000 ? age : null;
}
export function confirmReason(t){
  if (!t || t.status === '완료') return '';
  const nr = nonRespOf(t);
  if (nr) return '미응답 ' + minsText(nr);
  const hay = t.rawStatus + ' ' + t.title + ' ' + t.detail;
  if (/오류|실패|에러|error|failed/i.test(hay)) return '오류·재시도';
  if (/권한|접근\s*불가|permission|로그인\s*필요/i.test(hay)) return '권한 문제';
  if (/승인/.test(t.title)) return '대표 승인 대기';
  return '';
}

/* ═══════════════════════════════════════════════════════════════
   회의실(지시) 쓰기 — 기존 오피스와 같은 경로·형태를 그대로 쓴다.
   ═══════════════════════════════════════════════════════════════ */
const SYS_NAME = '시스템';
export function isMineMsg(m){ return normName(m && m.by) === normName(store.me); }
export function msgConfirmed(m){ if (!m) return true; if (isMineMsg(m)) return true; return m.confirmed === true || m.confirmed === 'true'; }

/* ═══════════════════════════════════════════════════════════════
   Issue #4 — 멘션 대상 스냅샷 · 수신 확인(receipt) · 확인 이벤트
   ───────────────────────────────────────────────────────────────
   · 발송 순간의 호출 대상을 messages/{id}/targets 에 이름 배열로 고정한다.
     @전체 = 8인 전원, 개별/복수 = 선택한 이름만, 멘션 없는 일반 대화 = 회의실 8인.
   · 확인은 오직 비서가 실제 처리하면서 남긴 이벤트(messages/{id}/acks/{key})로만
     집계한다. check.sh 폴링·DB GET·온라인 상태로 읽음/착수를 추정하지 않는다.
   · ackLinked:false 인 비서가 생기면 수신 확인은 '확인 불가'로 남긴다. 없는 확인을 만들지 않는다.
   ═══════════════════════════════════════════════════════════════ */
function uniqueNames(list){
  const out = [];
  (list || []).forEach(v => {
    const a = rosterOf(v);
    if (a && !out.includes(a.name)) out.push(a.name);
  });
  return out;
}
/* 메시지에 저장된 발송 당시 대상 스냅샷. 없으면(구 메시지) 본문 멘션에서 복원한다. */
export function messageTargets(m){
  if (!m) return [];
  const raw = m.targets;
  let names = [];
  if (Array.isArray(raw)) names = raw;
  else if (raw && typeof raw === 'object') names = Object.keys(raw).filter(k => raw[k] != null && raw[k] !== false)
    .map(k => (typeof raw[k] === 'object' && raw[k] ? (raw[k].name || raw[k].who || k) : k));
  names = uniqueNames(names);
  if (names.length) return names;
  const parsed = parseMentions(m.text || '');
  if (parsed.all) return allTargetNames();
  if (parsed.names.length) return parsed.names;
  return allTargetNames();   /* 멘션 없는 일반 대화는 회의실 전원이 수신 대상 */
}
export function isWorkMessage(m){
  if (!m) return false;
  if (m.kind === 'work' || m.kind === '업무') return true;
  if (m.kind === 'chat' || m.kind === '일반') return false;
  const p = parseMentions(m.text || '');
  return !!(p.all || p.names.length);
}
const ACK_RANK = { '미확인':0, '확인':1, '진행 중':2, '보류·실패':2, '완료':3 };
export function normAckState(v){
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  if (['확인','읽음','read','seen','ack','acked'].includes(s)) return '확인';
  if (['진행','진행 중','진행중','착수','시작','started','working','in_progress','progress'].includes(s)) return '진행 중';
  if (['완료','done','complete','completed','finished'].includes(s)) return '완료';
  if (['보류','실패','보류·실패','blocked','failed','fail','error'].includes(s)) return '보류·실패';
  return null;
}
function ackRec(acks, a){
  if (!acks || !a) return null;
  const v = acks[a.key] != null ? acks[a.key] : acks[a.name];
  if (!v) return null;
  if (typeof v === 'string') return { state: normAckState(v) || '확인', at: 0 };
  if (typeof v !== 'object') return null;
  const state = normAckState(v.state || v.status || v.ack);
  if (!state) return null;
  return { ...v, state };
}
/* 대표 메시지의 파란 체크/인원수와 상세 팝오버용 집계.
   일반 대화는 읽음(확인)만, 업무 메시지는 연결된 실제 task 상태를 우선한다. */
export function receiptOf(m){
  const targetNames = messageTargets(m);
  const work = isWorkMessage(m);
  const acks = (m && m.acks) || {};
  const tasks = taskObjs();
  const rows = targetNames.map(name => {
    const a = rosterOf(name);
    if (!a) return null;
    const base = { key:a.key, name:a.name, no:a.no, color:a.primary, linked:a.ackLinked !== false };
    if (a.ackLinked === false){
      return { ...base, state:'확인 불가', unlinked:true, taskId:'', times:{} };
    }
    const rec = ackRec(acks, a);
    let state = rec ? rec.state : '미확인';
    const taskId = String((rec && rec.taskId) || (m && m.taskId) || '');
    const task = taskId ? tasks.find(t => t.id === taskId) : null;
    if (work && task){
      state = task.status === '완료' ? '완료' : task.status === '진행중' ? '진행 중' : (state === '확인' ? '확인' : '미확인');
    } else if (!work && rec){
      state = '확인';   /* 일반 대화는 읽음만 */
    }
    const confirmedAt = msOf(rec && (rec.confirmedAt || rec.readAt || rec.at)) || (state !== '미확인' ? msOf(rec && rec.at) : 0);
    const startedAt = msOf(rec && (rec.startedAt || rec.startAt)) ||
      (task && (task.status === '진행중' || task.status === '완료') ? (task.updatedAt || task.at) : 0);
    const completedAt = msOf(rec && (rec.completedAt || rec.doneAt)) || (task && task.status === '완료' ? task.doneAt : 0);
    return { ...base, state, taskId: task ? taskId : '', title: task ? task.title : '',
      times:{ confirmedAt, startedAt, completedAt } };
  }).filter(Boolean);
  /* 읽고 반응한 인원 — 보류·실패도 메시지를 확인한 뒤의 상태이므로 포함한다. */
  const confirmed = rows.filter(r => ['확인', '진행 중', '완료', '보류·실패'].includes(r.state)).length;
  return { total: rows.length, confirmed, rows, work, all: parseMentions((m && m.text) || '').all };
}
/* 비서가 실제로 메시지를 받아 처리할 때 부르는 확인 이벤트 기록 helper.
   - 대상 스냅샷에 없는 비서·미연동 비서·없는 메시지는 거부한다.
   - 같은 상태의 중복 호출은 새 이벤트를 만들지 않고 기존 기록을 돌려준다.
   - 낮은 단계로 되돌리지 않는다(완료 → 확인 등).
   사용 예: await recordAck(msgId, '피티', '진행 중', { taskId:'-abc' })
   ※ 자동 폴링/DB 조회로 부르지 말 것. 비서의 실제 처리 시점에만 부른다. */
export async function recordAck(msgId, assistant, state, meta = {}){
  const a = rosterOf(assistant);
  if (!a) return { ok:false, reason:'unknown-assistant' };
  if (a.ackLinked === false) return { ok:false, reason:'unlinked' };
  /* 호출자가 주장한 이름과 대상 비서가 다르면 거부(비서별 쓰기 신원 확인의 최소선).
     실제 서버 인증은 RTDB 보안 규칙이 담당한다 — docs/issue4-clubhouse.md 참고. */
  if (meta && meta.by && normPerson(meta.by) !== a.name) return { ok:false, reason:'identity-mismatch' };
  const m = (S.messages || {})[msgId];
  if (!m) return { ok:false, reason:'no-message' };
  const targets = messageTargets(m);
  if (targets.length && !targets.includes(a.name)) return { ok:false, reason:'not-target' };
  const st = (state == null || state === '') ? '확인' : normAckState(state);
  if (!st) return { ok:false, reason:'invalid-state' };
  const now = nowMs();
  const taskId = String(meta.taskId || m.taskId || '');
  const task = taskId ? (S.tasks || {})[taskId] : null;
  const cleanTaskId = task ? taskId : '';
  const build = (prev) => {
    const p = prev && typeof prev === 'object' ? prev : {};
    return {
      by: a.name, key: a.key, state: st,
      at: msOf(p.at) || now,
      confirmedAt: msOf(p.confirmedAt) || (st === '확인' || st === '진행 중' || st === '완료' || st === '보류·실패' ? now : 0) || null,
      startedAt: msOf(p.startedAt) || ((st === '진행 중' || st === '완료') ? now : 0) || null,
      completedAt: msOf(p.completedAt) || (st === '완료' ? now : 0) || null,
      taskId: cleanTaskId || p.taskId || null,
      source: 'assistant'
    };
  };
  if (demoMode()){
    const prev = ackRec(m.acks || {}, a);
    if (prev && ACK_RANK[prev.state] >= ACK_RANK[st]){
      return { ok:true, deduped:true, state:prev.state, rec:prev };
    }
    const next = build(prev);
    demoSet('messages/' + msgId + '/acks/' + a.key, next);
    return { ok:true, deduped:false, state:st, rec:next };
  }
  if (store.mode !== 'live') return { ok:false, reason:'not-live' };
  const path = 'messages/' + msgId + '/acks/' + a.key;
  const ref = dbRef(path);
  if (ref && typeof ref.transaction === 'function'){
    let wrote = false, nextVal = null;
    const res = await ref.transaction(cur => {
      const prev = cur && typeof cur === 'object'
        ? { ...cur, state: normAckState(cur.state || cur.status) }
        : null;
      if (prev && prev.state && ACK_RANK[prev.state] >= ACK_RANK[st]) return;   /* 중복·역행 → 중단 */
      wrote = true; nextVal = build(prev); return nextVal;
    });
    return { ok:true, deduped:!wrote, state:wrote ? st : (curState(res && res.snapshot && res.snapshot.val()) || st) };
  }
  /* SDK 없이 REST 폴링 모드일 때의 안전한 1회 기록(중복 방지용으로 현재 값만 확인) */
  const url = await restUrl(path);
  const cur = await fetch(url, { cache:'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  const prev = cur && typeof cur === 'object' ? { ...cur, state: normAckState(cur.state) } : null;
  if (prev && prev.state && ACK_RANK[prev.state] >= ACK_RANK[st]){
    return { ok:true, deduped:true, state:prev.state, rec:prev };
  }
  const next = build(prev);
  const res = await fetch(url, { method:'PUT', body: JSON.stringify(next) });
  if (!res.ok) return { ok:false, reason:'write-' + res.status };
  return { ok:true, deduped:false, state:st, rec:next };
}
function curState(v){ const s = v && typeof v === 'object' ? normAckState(v.state || v.status) : null; return s; }
/* 로그인한 비서 화면에서 자기 이름으로 기록할 때 */
export async function ackMessage(msgId, state, meta = {}){
  if (!ROSTER_BY_NAME[store.me]) return { ok:false, reason:'not-assistant' };
  return recordAck(msgId, store.me, state, meta);
}

export async function sendMessage(text, attachments, extra = {}){
  const body = String(text || '');
  const parsed = parseMentions(body);
  const picked = Array.isArray(extra.targets) ? uniqueNames(extra.targets) : null;
  const names = picked && picked.length ? picked
    : parsed.all ? allTargetNames()
    : parsed.names.length ? parsed.names
    : allTargetNames();
  const explicit = !!(picked && picked.length) || parsed.all || parsed.names.length > 0;
  const msg = {
    by: store.me, from: store.me, text: body, at: nowMs(), room: '회의실',
    targets: names, targetsAll: parsed.all,
    kind: extra.kind || (explicit ? 'work' : 'chat')
  };
  if (extra.taskId) msg.taskId = String(extra.taskId);
  if (attachments && attachments.length) msg.attachments = attachments;
  if (extra && extra.replyToId){
    msg.replyTo = extra.replyTo;
    msg.replyToId = extra.replyToId;
    msg.replyToAuthor = extra.replyToAuthor;
    msg.replyToText = extra.replyToText;
    msg.replyToAttachment = !!extra.replyToAttachment;
  }
  await write('messages/' + newId(), msg);
  return msg;
}
export async function editMessage(id, text, before){
  await patch('messages/' + id, { text, editedAt: nowMs() });
  await leaveMsgNotice('edit', { id, text }, before);
}
export async function deleteMessage(id, before){
  await remove('messages/' + id);
  await leaveMsgNotice('del', { id, text: '' }, before);
}
async function leaveMsgNotice(kind, m, before){
  const now = nowMs();
  const head = kind === 'edit' ? '[지시 수정됨]' : '[지시 삭제됨]';
  const text = head + ' · 대표님이 보낸 지시가 ' + (kind === 'edit' ? '수정' : '삭제') + '되었어요.' +
    (kind === 'edit' ? '\n· 이전: ' + String(before || '').slice(0, 120) + '\n· 이후: ' + String(m.text || '').slice(0, 120)
                     : '\n· 삭제된 지시: ' + String(before || '').slice(0, 140)) +
    '\n· ' + hhmm(now) + ' 기준';
  await write('messages/' + newId(), { by: SYS_NAME, from: SYS_NAME, text, at: now, room: '회의실', system: true, kind: head, refId: m.id });
  await write('changelog/' + newId(), { kind: head, refId: m.id, by: store.me, at: now,
    before: String(before || '').slice(0, 400), after: kind === 'edit' ? String(m.text || '').slice(0, 400) : '' });
}
export async function toggleConfirmed(id){
  const m = (S.messages || {})[id];
  const next = !(m && (m.confirmed === true || m.confirmed === 'true'));
  await patch('messages/' + id, { confirmed: next, confirmedAt: next ? nowMs() : null, confirmedBy: next ? store.me : null });
}
export async function cycleTask(id){
  const raw = (S.tasks || {})[id]; if (!raw) return;
  const cur = normStatus(raw.status);
  const next = cur === '대기' ? '진행중' : cur === '진행중' ? '완료' : '대기';
  const body = { status: next, movedAt: nowMs() };
  if (next === '완료') body.completedAt = nowMs();
  await patch('tasks/' + id, body);
}
export async function deleteTask(id){ await remove('tasks/' + id); }

/* ═══════════════════════════════════════════════════════════════
   데모 데이터 (?demo=1) — 실제 DB와 같은 모양. 화면 확인·검증용.
   실제 업무 데이터로 오해하지 않도록 화면에 '데모 데이터'를 표시한다.
   ═══════════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════
   업무 토스(인계) — 토큰 소진 비서 → 대기 비서
   실제 /office 데이터에 기록한다: tasks/{id} 담당 변경 + handoffs/{id} + 회의실 시스템 알림.
   ※ 토큰 정보가 없으면(미확인) 자동 토스하지 않는다. 실제 소진 기록이 있을 때만.
   ═══════════════════════════════════════════════════════════════ */
export function handoffsList(){
  const out = Object.entries(S.handoffs || {}).map(([id, h]) => ({ id, src: 'handoffs', ...(h || {}) }));
  /* tasks/{id}/handoff 형태도 같은 목록으로 합친다 (데이터 계약) */
  Object.entries(S.tasks || {}).forEach(([tid, t]) => {
    const h = t && t.handoff;
    if (!h || typeof h !== 'object' || !(h.from || h.to)) return;
    const id = String(h.id || ('task:' + tid + ':' + (msOf(h.at) || msOf(t.updatedAt) || 0)));
    if (out.some(x => x.id === id)) return;
    out.push({ src: 'task', taskId: tid, ...h, id });
  });
  return out
    .filter(h => h && h.from && h.to)
    .map(h => ({ ...h, progress: normProgress(h.progress), title: dispText(h.title || ''), reason: dispText(h.reason || '') }))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function recentHandoff(ms = 90000){
  const now = nowMs();
  return handoffsList().find(h => now - (h.at || 0) < ms) || null;
}
export function handoffFor(name, ms = 90000){
  return handoffsList().find(h => (h.to === name || h.from === name) && nowMs() - (h.at || 0) < ms) || null;
}

/* 대기 중인 비서 고르기: 진행 중 업무가 없고, 토큰 소진이 아닌 사람 (번호 순) */
export function pickReceiver(fromName){
  const chars = deriveCharacters();
  const idle = chars.filter(c => c.name !== fromName && c.status !== 'exhausted' && c.doing === 0);
  const pool = idle.length ? idle : chars.filter(c => c.name !== fromName && c.status !== 'exhausted');
  return pool[0] || null;
}

/* 토스 실행 후보: 실제 소진 기록 + 진행 중 업무 + 받을 사람이 있을 때 */
export function tossCandidate(){
  const chars = deriveCharacters();
  for (const c of chars){
    if (c.status !== 'exhausted' || !c.token.exhausted) continue;
    const t = taskObjs().find(x => x.owner === c.name && x.status === '진행중');
    if (!t) continue;
    if (handoffsList().some(h => h.taskId === t.id && h.from === c.name)) continue;
    if (t.raw && t.raw.handedFrom === c.name) continue;
    const to = pickReceiver(c.name);
    if (!to) continue;
    return { from: c.name, to: to.name, task: t };
  }
  return null;
}

export async function tossTask({ from, to, taskId, title, progress, reason, persist = true }){
  const now = nowMs();
  const hid = 'h' + now.toString(36) + Math.random().toString(36).slice(2, 5);
  const p = normProgress(progress);
  const rec = { id: hid, from, to, taskId, title: title || '', progress: p, reason: reason || '토큰 소진', at: now, by: store.me };
  S.handoffs = S.handoffs || {};
  S.handoffs[hid] = rec;
  if (S.tasks && S.tasks[taskId]){
    const t = S.tasks[taskId];
    S.tasks[taskId] = { ...t, owner: to, assigneeName: to, handedFrom: from, handoffAt: now, handoffReason: rec.reason, updatedAt: now,
      handoff: { id: hid, from, to, progress: p, at: now } };
  }
  emit('data');
  emit('toss', rec);
  if (!persist) return rec;
  try{
    await patch('tasks/' + taskId, { owner: to, assigneeName: to, handedFrom: from, handoffAt: now, handoffReason: rec.reason, updatedAt: now,
      handoff: { id: hid, from, to, progress: p, at: now } });
    await write('handoffs/' + hid, rec);
    await write('messages/' + newId(), {
      by: SYS_NAME, from: SYS_NAME, system: true, room: '회의실', at: now, kind: '[업무 토스]',
      text: '[업무 토스] ' + from + ' → ' + to + ' · 「' + String(title || '').slice(0, 80) + '」' +
        ' (진행률 ' + (p == null ? '미확인' : p + '%') + ')' +
        '\n· 사유: ' + rec.reason + ' · ' + hhmm(now) + ' 기준'
    });
  }catch(e){ console.warn('toss persist', e); }
  return rec;
}

/* ── 자동 토스 안전장치 ──
   실DB 를 자동으로 고치는 동작이므로 운영 호스트 또는 ?autotoss=1 일 때만 켠다.
   프리뷰(*.web.app 중 운영 호스트가 아닌 별칭, -- 포함 호스트)와 로컬은 기본 OFF.
   수동 '업무 토스' 버튼은 이 설정과 무관하게 동작한다.
   v14: 라이브가 Firebase Hosting(`yeeun-pickle-office.web.app`)에서 **GitHub Pages**
   (`ehdqkddhksvo.github.io`)로 옮겨 가면서, 예전 단일 상수 비교로는 어느 분기에서도
   매칭되지 않아 자동 인계가 조용히 항상 OFF 였다. 운영 호스트를 목록으로 둔다. */
export const PROD_HOSTS = ['yeeun-pickle-office.web.app', 'ehdqkddhksvo.github.io'];
export const PROD_HOST = PROD_HOSTS[0];   /* 하위 호환 */
export function autoTossAllowed(){
  let qs = null;
  try{ qs = new URLSearchParams(location.search); }catch(e){ return false; }
  const flag = qs.get('autotoss');
  if (flag === '1' || flag === 'true') return true;
  if (flag === '0' || flag === 'false') return false;
  let host = '';
  try{ host = String(location.hostname || '').toLowerCase(); }catch(e){}
  if (PROD_HOSTS.includes(host)) return true;
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') return false;
  if (host.includes('--')) return false;                 /* Firebase 프리뷰 채널 */
  if (/\.web\.app$/i.test(host)) return false;           /* 운영 호스트가 아닌 프리뷰 */
  return false;
}

/* 페이지가 데이터를 받을 때 한 번만: 실제 소진이면 자동 토스 */
let tossTimer = null;
export function scheduleAutoToss(){
  if (store.mode !== 'live') return;
  if (!autoTossAllowed()) return;
  clearTimeout(tossTimer);
  tossTimer = setTimeout(() => {
    const cand = tossCandidate();
    if (!cand) return;
    const key = 'toss:' + cand.task.id + ':' + cand.from;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    tossTask({ from: cand.from, to: cand.to, taskId: cand.task.id, title: cand.task.title, progress: cand.task.progress, reason: '토큰 소진' });
  }, 900);
}

export function loadDemo(){
  const t = nowMs();
  const mk = (name, title, status, progress, ageMin, extra = {}) => ({
    title, owner: name, status, progress, at: t - ageMin * 60000,
    createdAt: new Date(t - ageMin * 60000).toISOString(), updatedAt: t - ageMin * 60000, ...extra
  });
  const tasks = {
    'demo-1': mk('포포', 'PICKLE RACE PARK 3D 개편 총괄 · 배포 준비', '진행중', 78, 42,
      { detail:'3D 공간·캐릭터·테스트 결과를 취합해 배포 순서를 정리합니다.', subTasks:[{who:'포포',title:'개편 총괄',progress:78,status:'진행중'},{who:'페페',title:'작동 검수',progress:40,status:'진행중'}] }),
    'demo-2': mk('슈슈', '12월 쇼츠 3편 대본 · 편집', '진행중', 52, 26,
      { detail:'오사카 여행 소재 쇼츠 대본 3편을 쓰고 컷을 나눕니다.', subTasks:[{who:'슈슈',title:'대본 3편',progress:52,status:'진행중'}] }),
    'demo-3': mk('슈디', '경마공원 트랙·캐릭터 3D 구현', '진행중', 66, 18,
      { detail:'Three.js로 트랙·마구간·운영본부·클럽하우스를 만들고 비서 7인의 경주마를 세웁니다.', subTasks:[{who:'슈디',title:'3D 구현',progress:66,status:'진행중'}] }),
    'demo-4': mk('피티', '키워드 순위 분석 · 원고 2편', '진행중', 34, 12,
      { detail:'키워드챌린지 순위를 재고 원고 2편을 작성합니다.' }),
    'demo-5': mk('페페', '금일 블로그 발행 확인 · 순위 기록', '완료', 100, 8,
      { completedAt: t - 8000, completedBy:'페페', detail:'발행 2건 확인, 순위 기록 완료.' }),
    'demo-6': mk('코코볼', '오사카 귀국편 체크인 · 정산', '대기', null, 6,
      { detail:'귀국편 체크인과 카드 정산 내역을 확인합니다.' }),
    'demo-7': mk('닷', '신규 자영업 수익사업 조사 · 교차검증', '진행중', 41, 32,
      { detail:'플랫폼 실제 수요·수익 사례·공식 정책 원문을 수집하고, 피티 조사분과 독립 교차검증합니다.',
        subTasks:[{who:'닷',title:'공식 원문 수집',progress:41,status:'진행중'},{who:'피티',title:'시장조사',progress:34,status:'진행중'}] }),
    /* 8번째 — 궁디(실행지원팀). 전화·예약·문의처럼 외부에 직접 실행하는 업무. */
    'demo-8': mk('궁디', '예약·문의 전화 3건 실행 · 결과 보고', '진행중', 30, 21,
      { detail:'업체 예약 변경 1건, 시설 문의 1건, 구독 해지 1건을 전화로 실행하고 결과를 기록합니다.' })
  };
  const assistants = {};
  CHARS.forEach((c, i) => { assistants[c.key] = { name:c.name, role:c.role, duties:c.duties, owner:'대표님', status: (i === 5 || c.key === 'gungdi') ? '휴식 중' : '업무 중', room: (i === 5 || c.key === 'gungdi') ? '마구간' : '경마장' }; });
  assistants.popo.status = '업무 중';
  const limits = { pepe: { name:'페페', percent: 42 }, cocoball: { name:'코코볼', percent: null } };   /* 포포는 소진 기록이 없어 '미확인' */
  const messages = {
    'demo-m1': { by:'대표님', text:'@전체 PICKLE RACE PARK 개편 작업 즉시 진행. 실제 업무 데이터로 말이 움직이게 해줘.',
      at: t - 3600000, room:'회의실', targets: allTargetNames(), targetsAll: true, kind:'work',
      acks: {
        popo: { by:'포포', key:'popo', state:'확인', at: t - 3540000, confirmedAt: t - 3540000 },
        shudi:{ by:'슈디', key:'shudi', state:'진행 중', at: t - 3480000, confirmedAt: t - 3480000,
                 startedAt: t - 3420000, taskId:'demo-3' },
        piti: { by:'피티', key:'piti', state:'완료', at: t - 3400000, confirmedAt: t - 3400000,
                 startedAt: t - 3300000, completedAt: t - 3000000 }
      } },
    'demo-m2': { by:'포포', text:'접수했습니다. 슈디 3D 개발, 페페 검수로 진행하겠습니다.', at: t - 3500000, room:'회의실',
      targets: allTargetNames(), kind:'chat',
      acks: { popo:{ by:'포포', key:'popo', state:'확인', at:t - 3500000, confirmedAt:t - 3500000 } } },
    'demo-m3': { by:'슈디', text:'트랙·마구간·운영본부·클럽하우스 배치 끝냈고, 이제 말 7마리 움직임 붙입니다.', at: t - 600000, room:'회의실' },
    'demo-m4': { by:'대표님', text:'@닷 신규 자영업 수익사업 조사 우선으로 진행하고, @피티 조사분과 교차검증해줘. 기존 예약 조사와 중복 금지.',
      at: t - 420000, room:'회의실', targets:['닷','피티'], kind:'work',
      acks: { dot:{ by:'닷', key:'dot', state:'진행 중', at:t - 400000, confirmedAt:t - 400000,
                    startedAt:t - 390000, taskId:'demo-7' } } },
    'demo-m5': { by:'닷', text:'접수했습니다. 공식 정책 원문·수수료·정산 조건부터 축적하고, 피티 자료는 독립 교차검증으로 확인하겠습니다.', at: t - 380000, room:'회의실' }
  };
  /* Issue #6 — 데모에도 1:1 협업 스레드를 둔다(실제 Firebase 쓰기 없음 · 화면 확인용 고정 데이터).
     · demo-7(닷): 지시 → 접수 → 질문 → 답변 → 진행 까지 실제 사건 순서 그대로.
     · demo-8(궁디): 지시만 있고 접수 기록이 없어 '5분 무응답(추정)' 배지가 보인다. */
  const dk = new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const ev = (seq, at, from, to, kind, text, via) => ({ seq, at, from, to, kind, text, via: via || 'github' });
  const collab = {
    active: true, host: '포포', participants: ['포포', '페페'], topic: '3D 공원 검수 일정', startedAt: t - 900000,
    threads: {
      'demo-7': {
        taskId: 'demo-7', title: '신규 자영업 수익사업 조사 · 교차검증', issueNumber: 6,
        createdAt: t - 2400000, updatedAt: t - 600000, seq: 5, dedicated: '닷',
        delivery: { target: '닷', deliveredAt: t - 2400000, channel: 'github-comment', confirmedAt: t - 2380000 },
        events: {
          e1: ev(1, t - 2400000, '피티', '닷', 'instruction', '신규 자영업 수익사업 후보를 조사하고 공식 정책 원문을 축적해 주세요. 예약·결제 관련 업무와 겹치지 않게 중복 확인 먼저.', 'github-comment'),
          e2: ev(2, t - 2380000, '닷', '피티', 'ack', '접수했습니다. 공식 원문·수수료·정산 조건부터 확인하겠습니다.', 'github'),
          e3: ev(3, t - 2000000, '닷', '피티', 'question', '조사 범위를 2027년 상반기 개업 기준으로 볼까요?', 'github'),
          e4: ev(4, t - 1500000, '피티', '닷', 'answer', '네, 2027 상반기 기준으로. 비용은 실제 공고 기준으로만 적어 주세요.', 'github'),
          e5: ev(5, t - 600000, '닷', '피티', 'progress', '공식 원문 12건 수집 · 후보 3건 정리 중(진행률 기록 없음)', 'github')
        },
        hops: {}
      },
      'demo-8': {
        taskId: 'demo-8', title: '예약·문의 전화 3건 실행 · 결과 보고', issueNumber: 6,
        createdAt: t - 1260000, updatedAt: t - 1260000, seq: 1,
        delivery: { target: '궁디', deliveredAt: t - 1260000, channel: 'github-comment', confirmedAt: 0 },
        events: {
          e1: ev(1, t - 1260000, '피티', '궁디', 'instruction', '숙소 예약 변경 1건, 시설 문의 1건, 구독 해지 1건을 전화로 실행하고 통화 결과를 남겨 주세요.', 'github-comment')
        },
        hops: {}
      }
    },
    locks: {
      'demo-7': { owner: '닷', at: t - 2380000, expiresAt: t + 600000, claim: 'demo-claim-1' }
    },
    dot: {
      [dk]: { date: dk, topicKey: '신규자영업수익사업', title: '신규 자영업 수익사업 후보 3건 심층 조사', at: t - 2400000, by: '닷', status: '선정' }
    }
  };
  /* v22 — 사용량 상태 3값 데모: 동의 원장·자기보고·04:10 핑·리셋 경과 가정을 모두 보여 준다.
     · 슈디: 동의 + 정상 보고 → 정상 · 코코볼: 동의 + 오늘 한도 보고 → 한도 도달(확정)
     · 페페: 동의 + 어제 한도 보고 → 정상(가정 · 리셋 시각 경과)
     · 닷·포포·슈슈·피티·궁디: 동의 원장 없음 → 미확인(동의 없음) */
  const kst = new Date(t + 9 * 3600 * 1000);
  const resetBase = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), 4, 0) - 9 * 3600 * 1000;
  const lastReset = t >= resetBase ? resetBase : resetBase - 86400000;
  const usage = {
    status: {
      shudi: { key:'shudi', name:'슈디', state:'ok', at: t - 1200000, by:'대표님', source:'1탭 자기보고' },
      cocoball: { key:'cocoball', name:'코코볼', state:'limit', at: t - 3600000, by:'코코볼', source:'자기보고' },
      pepe: { key:'pepe', name:'페페', state:'limit', at: lastReset - 3600000, by:'페페', source:'자기보고' }
    },
    consent: {
      shudi: { allowed:true, at: t - 86400000, by:'슈디' },
      cocoball: { allowed:true, at: t - 86400000, by:'코코볼' },
      pepe: { allowed:true, at: t - 86400000, by:'페페' }
    },
    ping: {
      shudi: { at: lastReset + 600000, by:'슈디', source:'04:10 핑' },
      cocoball: { at: lastReset + 600000, by:'코코볼', source:'04:10 핑' }
    }
  };
  applyRoot({ tasks, assistants, limits, messages, collab, usage,
    presence: { demo1: { name:'대표님', room:'지휘실', at: t } } });
  store.mode = 'demo';
  store.connected = true;
  store.demoNote = '데모 데이터';
  emit('mode');
  emit('data');
}
