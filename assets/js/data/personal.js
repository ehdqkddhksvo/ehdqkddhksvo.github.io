/* ─────────────────────────────────────────────────────────────
   data/personal.js — 개인 > 가족 구성원 · 건강 · 일정 · 여행 (순수 함수)
   ─────────────────────────────────────────────────────────────
   · 가족 ID 하나로 건강·일정·여행을 연결한다.
   · 값이 없으면 만들지 않는다(빈 문자열 유지). 중복 입력은 키로 막는다.
   · 저장 위치는 /secure/personal/... 비공개 영역만 — 공개 저장소·시트에 쓰지 않는다.
   ───────────────────────────────────────────────────────────── */

export const RELATIONS = ['배우자', '자녀', '부모', '형제·자매', '조부모', '기타'];
export const HEALTH_KINDS = ['진료', '검사', '복용약', '건강기록'];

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
