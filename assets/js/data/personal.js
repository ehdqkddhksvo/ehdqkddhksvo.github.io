/* ─────────────────────────────────────────────────────────────
   data/personal.js — 개인 > 복권 · 일정 · 여행 (순수 함수)
   ─────────────────────────────────────────────────────────────
   · 자동이체는 v37(2026-12-09 대표 지시)으로 화면 탭이 빠졌다. 이미 저장된 기록
     (/secure/personal/autopay)을 지우지 않도록 저장 형식(순수 함수)만 내부에 남긴다.
   · 복권은 회차·번호 6개·보너스·당첨여부를 사용자가 적은 값 그대로 저장한다.
     당첨 결과는 계산·추측하지 않는다(확인되지 않은 당첨을 만들어 넣지 않는다).
   · 가족 ID 하나로 일정·여행을 연결한다.
   · 값이 없으면 만들지 않는다(빈 문자열 유지). 중복 입력은 키로 막는다.
   · 저장 위치는 /secure/personal/... 비공개 영역만 — 공개 저장소·시트에 쓰지 않는다.
   ───────────────────────────────────────────────────────────── */

export const RELATIONS = ['배우자', '자녀', '부모', '형제·자매', '조부모', '기타'];
export const HEALTH_KINDS = ['진료', '검사', '복용약', '건강기록'];   /* v36 — 화면 탭에서는 빠졌고 원본(/secure/personal/health) 기록 형식만 남긴다. */

export function newKey(prefix = 'p'){
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
const str = (v, n = 200) => String(v == null ? '' : v).trim().slice(0, n);
const day = v => {
  const s = String(v || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};
const time = v => {
  const s = String(v || '').trim();
  return /^\d{2}:\d{2}$/.test(s) ? s : '';
};
export function phoneOk(v){
  const s = String(v || '').replace(/[^\d]/g, '');
  return s.length >= 7 && s.length <= 15;
}

/* ── 가족 구성원 ── */
export function normFamily(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const name = str(o.name, 30);
  if (!name) return null;
  return {
    id: id || o.id || newKey('fam'),
    name,
    relation: RELATIONS.includes(o.relation) ? o.relation : (str(o.relation, 20) || '기타'),
    birth: day(o.birth),
    phone: str(o.phone, 20),
    anniversary: day(o.anniversary),
    memo: str(o.memo, 200),
    at: Number(o.at) || 0
  };
}
export function familyList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normFamily(raw, id);
    if (r) out.push(r);
  }
  return out.sort((a, b) => (a.birth || '9999').localeCompare(b.birth || '9999') || a.name.localeCompare(b.name, 'ko'));
}
export function validateFamily(rec){
  const errs = [];
  if (!rec.name) errs.push('이름을 입력해 주세요');
  if (!RELATIONS.includes(rec.relation)) errs.push('관계를 골라 주세요');
  if (rec.birth && !day(rec.birth)) errs.push('생년월일을 날짜로 입력해 주세요');
  if (rec.anniversary && !day(rec.anniversary)) errs.push('기념일을 날짜로 입력해 주세요');
  if (rec.phone && !phoneOk(rec.phone)) errs.push('연락처를 숫자로 입력해 주세요');
  return errs;
}
export function familyDuplicate(list, rec){
  return (list || []).some(f => f.id !== rec.id && f.name === rec.name && f.birth === rec.birth);
}
export function familyName(list, id){
  const f = (list || []).find(x => x.id === id);
  return f ? f.name : '';
}
export function familyNames(list, ids){
  return (Array.isArray(ids) ? ids : []).map(id => familyName(list, id) || id).filter(Boolean);
}

/* ── 자동이체 (v32 — 개인 > 가족 대신 추가 · v37 화면 탭 제거, 저장 형식만 유지) ──
   매월 같은 날 빠져나가는 고정 지출을 비공개 저장소(/secure/personal/autopay)에 적던 형식이다.
   화면·저장 호출은 없앴지만 이미 적힌 기록을 해석할 수 있도록 순수 함수는 그대로 둔다.
   값이 없으면 0/'—'로 두고, 금액을 추정해 채우지 않는다. */
export const AUTOPAY_CYCLES = ['매월'];
export function toDayOfMonth(v){
  const n = Math.trunc(Number(String(v == null ? '' : v).replace(/[^\d]/g, '')));
  return Number.isFinite(n) && n >= 1 && n <= 31 ? n : 0;
}
export function normAutopay(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const name = str(o.name || o.title, 60);
  if (!name) return null;
  return {
    id: id || o.id || newKey('ap'),
    name,
    day: toDayOfMonth(o.day || o.payDay),
    amount: Math.max(0, Math.round(Number(o.amount) || 0)),
    account: str(o.account, 80),
    cycle: AUTOPAY_CYCLES.includes(o.cycle) ? o.cycle : '매월',
    memo: str(o.memo, 200),
    at: Number(o.at) || 0
  };
}
export function autopayList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normAutopay(raw, id);
    if (r) out.push(r);
  }
  /* 출금일 오름차순 — 날짜 없는 항목은 뒤로 */
  return out.sort((a, b) => (a.day || 99) - (b.day || 99) || a.name.localeCompare(b.name, 'ko'));
}
export function validateAutopay(rec){
  const errs = [];
  if (!rec.name) errs.push('항목명을 입력해 주세요');
  if (!rec.day) errs.push('출금일을 1~31 사이 숫자로 입력해 주세요');
  if (rec.amount != null && (Number.isNaN(Number(rec.amount)) || Number(rec.amount) < 0)) errs.push('금액은 0 이상이어야 합니다');
  return errs;
}
export function autopayDuplicate(list, rec){
  return (list || []).some(a => a.id !== rec.id && a.name === rec.name && a.day === rec.day && a.account === rec.account);
}
/** 월 합계 — 금액이 적힌 항목만 더한다(비어 있으면 0) */
export function autopayMonthlyTotal(list){
  return (Array.isArray(list) ? list : []).reduce((s, a) => s + (Number(a.amount) || 0), 0);
}

/* ── 복권 ──
   v36 · 2026-12-08 대표 지시(개인에 건강 빼고 복권 번호·당첨여부).
   · 당첨여부는 사용자가 적은 값만 쓴다. 번호로 당첨을 계산하거나 추측하지 않는다. */
export const LOTTERY_COUNT = 6;
export const LOTTERY_MIN = 1;
export const LOTTERY_MAX = 45;
export const LOTTERY_PRIZES = ['미추첨', '미확인', '낙첨', '5등', '4등', '3등', '2등', '1등'];
export const LOTTERY_WIN_PRIZES = ['5등', '4등', '3등', '2등', '1등'];

/** 번호 문자열·배열 → 숫자 배열. 하나라도 1~45 밖이면 null(잘못된 입력). 빈 값은 []. */
export function parseLotteryNumbers(v){
  const raw = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[^0-9]+/).filter(Boolean);
  const out = [];
  for (const x of raw){
    const n = Number(String(x).trim());
    if (!Number.isInteger(n) || n < LOTTERY_MIN || n > LOTTERY_MAX) return null;
    out.push(n);
  }
  return out;
}
/** 화면 표기 — 03 · 07 · 12 · 23 · 31 · 44 */
export function lotteryText(list){
  return (Array.isArray(list) ? list : []).map(n => String(n).padStart(2, '0')).join(' · ');
}
export function normLottery(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const numbers = parseLotteryNumbers(o.numbers);
  const bonusNum = o.bonus == null || String(o.bonus).trim() === '' ? null : Number(o.bonus);
  return {
    id: id || o.id || newKey('lt'),
    round: str(o.round, 12),
    numbers: numbers || [],
    bonus: Number.isInteger(bonusNum) && bonusNum >= LOTTERY_MIN && bonusNum <= LOTTERY_MAX ? bonusNum : null,
    prize: LOTTERY_PRIZES.includes(o.prize) ? o.prize : '미확인',
    memo: str(o.memo, 200),
    at: Number(o.at) || 0
  };
}
export function lotteryList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normLottery(raw, id);
    if (r) out.push(r);
  }
  /* 최신 회차 먼저 — 회차가 없는 기록은 뒤로 */
  const rank = r => (/^\d+$/.test(r.round) ? Number(r.round) : -1);
  return out.sort((a, b) => rank(b) - rank(a) || b.at - a.at);
}
export function validateLottery(rec){
  const errs = [];
  if (!rec.numbers || rec.numbers.length !== LOTTERY_COUNT) errs.push(`번호 ${LOTTERY_COUNT}개를 1~${LOTTERY_MAX} 사이 숫자로 입력해 주세요`);
  else if (new Set(rec.numbers).size !== rec.numbers.length) errs.push('같은 번호를 두 번 넣을 수 없습니다');
  if (rec.round && !/^\d{1,4}$/.test(rec.round)) errs.push('회차는 숫자로 입력해 주세요');
  if (rec.bonus != null && (rec.bonus < LOTTERY_MIN || rec.bonus > LOTTERY_MAX)) errs.push(`보너스 번호는 ${LOTTERY_MIN}~${LOTTERY_MAX} 사이여야 합니다`);
  if (!LOTTERY_PRIZES.includes(rec.prize)) errs.push('당첨여부를 골라 주세요');
  return errs;
}
export function lotteryDuplicate(list, rec){
  return (list || []).some(x => x.id !== rec.id && !!rec.round && x.round === rec.round
    && x.numbers.join(',') === rec.numbers.join(','));
}
/** 요약 — 적힌 값만 센다(미확인을 당첨·낙첨으로 바꾸지 않는다). */
export function lotterySummary(list){
  const arr = Array.isArray(list) ? list : [];
  return {
    total: arr.length,
    win: arr.filter(x => LOTTERY_WIN_PRIZES.includes(x.prize)).length,
    lose: arr.filter(x => x.prize === '낙첨').length,
    unchecked: arr.filter(x => x.prize === '미확인' || x.prize === '미추첨').length
  };
}

/* ── 건강 ── */
export function normHealth(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const title = str(o.title, 60);
  const memberId = str(o.familyId, 40);
  if (!title && !memberId) return null;
  return {
    id: id || o.id || newKey('hl'),
    familyId: memberId,
    memberName: str(o.memberName, 30),   /* 가족 삭제 뒤에도 남는 표기 */
    kind: HEALTH_KINDS.includes(o.kind) ? o.kind : '건강기록',
    title: title || (HEALTH_KINDS.includes(o.kind) ? o.kind : '건강기록'),
    date: day(o.date),
    value: str(o.value, 40),
    memo: str(o.memo, 300),
    at: Number(o.at) || 0
  };
}
export function healthList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normHealth(raw, id);
    if (r) out.push(r);
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at);
}
export function validateHealth(rec){
  const errs = [];
  if (!rec.familyId) errs.push('가족을 선택해 주세요');
  if (!rec.title) errs.push('진료·검사·약 이름을 입력해 주세요');
  if (!rec.date) errs.push('날짜를 입력해 주세요');
  return errs;
}
export function healthDuplicate(list, rec){
  return (list || []).some(h => h.id !== rec.id && h.familyId === rec.familyId
    && h.kind === rec.kind && h.title === rec.title && h.date === rec.date);
}

/* ── 일정 ── */
export function normPersonalSchedule(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const title = str(o.title, 80);
  if (!title) return null;
  return {
    id: id || o.id || newKey('ps'),
    title,
    date: day(o.date),
    time: time(o.time),
    place: str(o.place, 80),
    familyIds: Array.isArray(o.familyIds) ? o.familyIds.map(x => str(x, 40)).filter(Boolean)
      : (o.familyId ? [str(o.familyId, 40)] : []),
    memo: str(o.memo, 300),
    at: Number(o.at) || 0
  };
}
export function personalScheduleList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normPersonalSchedule(raw, id);
    if (r) out.push(r);
  }
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || ''));
}
export function validatePersonalSchedule(rec){
  const errs = [];
  if (!rec.title) errs.push('제목을 입력해 주세요');
  if (!rec.date) errs.push('날짜를 입력해 주세요');
  if (rec.time && !time(rec.time)) errs.push('시간을 HH:MM 으로 입력해 주세요');
  return errs;
}
export function scheduleDuplicate(list, rec){
  return (list || []).some(s => s.id !== rec.id && s.title === rec.title && s.date === rec.date && s.time === rec.time);
}

/* ── 여행 ── */
export function normTravel(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const place = str(o.place, 80);
  if (!place) return null;
  return {
    id: id || o.id || newKey('tr'),
    place,
    from: day(o.from || o.start),
    to: day(o.to || o.end),
    companions: Array.isArray(o.companions) ? o.companions.map(x => str(x, 40)).filter(Boolean)
      : (o.companions ? [str(o.companions, 40)] : []),
    booking: str(o.booking, 200),
    budget: Number(o.budget) || 0,
    spent: Number(o.spent) || 0,
    memo: str(o.memo, 300),
    at: Number(o.at) || 0
  };
}
export function travelList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normTravel(raw, id);
    if (r) out.push(r);
  }
  return out.sort((a, b) => (a.from || '9999').localeCompare(b.from || '9999'));
}
export function validateTravel(rec){
  const errs = [];
  if (!rec.place) errs.push('여행지를 입력해 주세요');
  if (rec.from && !day(rec.from)) errs.push('시작일을 날짜로 입력해 주세요');
  if (rec.to && !day(rec.to)) errs.push('종료일을 날짜로 입력해 주세요');
  if (rec.from && rec.to && rec.from > rec.to) errs.push('종료일이 시작일보다 빠릅니다');
  if (rec.budget != null && rec.budget < 0) errs.push('예산은 0 이상이어야 합니다');
  return errs;
}
export function travelDuplicate(list, rec){
  return (list || []).some(t => t.id !== rec.id && t.place === rec.place && t.from === rec.from && t.to === rec.to);
}
export function travelDays(rec){
  if (!rec || !rec.from || !rec.to) return null;
  const a = Date.parse(rec.from + 'T00:00:00Z'), b = Date.parse(rec.to + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 86400000) + 1;
}
/** 가족 목록에서 선택한 ID만 남긴다(삭제된 가족 연결 정리) */
export function pruneFamilyLinks(families, ids){
  const known = new Set((families || []).map(f => f.id));
  return (Array.isArray(ids) ? ids : []).filter(id => known.has(id));
}
