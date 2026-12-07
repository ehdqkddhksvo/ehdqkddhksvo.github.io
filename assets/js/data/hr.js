/* ─────────────────────────────────────────────────────────────
   data/hr.js — 인사 > 연차 · 상여 계산 (순수 함수 · 화면/DB 없이 테스트 가능)
   ─────────────────────────────────────────────────────────────
   · 연차: 확정 부여일수 + 조정/이월 − 사용일수 = 잔여.
     부여 기록이 하나도 없으면 잔여는 '미확인'(0으로 만들지 않는다).
     법정/자체 구분은 기록에 적힌 값만 쓰고, 법정 발생량을 추정하지 않는다.
   · 상여: 지급 유형은 설날·추석·보너스 3종, 지급수단은 현금(계좌이체 포함)·상품권.
     합계는 실제 지급(지급완료) 기준, 지급 예정은 따로 센다. 급여/손익과 이중 계산하지 않는다.
   · 기존 미분류·미확인 과거 기록은 임의로 분류하지 않는다(값이 없으면 빈 값 유지).
   ───────────────────────────────────────────────────────────── */

export const LEAVE_KINDS = ['부여', '사용', '조정', '이월'];
export const LEAVE_BASIS = ['법정', '자체', ''];
export const BONUS_TYPES = ['설날', '추석', '보너스'];
export const BONUS_METHODS = ['현금', '상품권'];
export const BONUS_STATUS = ['지급완료', '지급예정'];

export function newKey(prefix = 'r'){
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
export function isoKst(d = new Date()){
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(d);
}
export function yearOf(dateStr){
  const m = /^(\d{4})/.exec(String(dateStr || ''));
  return m ? Number(m[1]) : null;
}
/** '0.5' · '반차' · '1' · '종일' → 숫자 (읽지 못하면 null) */
export function parseDays(v){
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;   /* 조정은 음수도 가능 */
  const s = String(v).trim();
  if (/반차|반일|오전|오후/.test(s)) return 0.5;
  if (/종일|하루|전일|^1일$/.test(s)) return 1;
  const n = Number(s.replace(/[일\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
/** 금액 '1,000,000원' → 1000000 */
export function parseAmount(v){
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
  const n = Number(String(v).replace(/[,\s원₩]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function won(n){
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return Number(n).toLocaleString('ko-KR') + '원';
}
export function daysLabel(n){
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  return (Number.isInteger(v) ? String(v) : v.toFixed(1)) + '일';
}

/* ── 연차 ── */
export function normLeave(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  /* 구분이 없는 과거 기록을 '사용'으로 임의 분류하지 않는다 */
  const kind = LEAVE_KINDS.includes(o.kind) ? o.kind : String(o.kind || '');
  const date = String(o.date || o.usedAt || o.at || '').slice(0, 10);
  const employee = String(o.employee || o.name || '').trim();
  const amount = parseDays(o.amount != null ? o.amount : o.days);
  const rec = {
    id: id || o.id || newKey('lv'),
    employee,
    kind,
    date,
    year: Number(o.year) || yearOf(date) || null,
    amount,
    basis: LEAVE_BASIS.includes(o.basis) ? o.basis : '',
    validFrom: String(o.validFrom || '').slice(0, 10),
    validTo: String(o.validTo || '').slice(0, 10),
    memo: String(o.memo || '').trim(),
    at: Number(o.at) || 0,
    by: String(o.by || '')
  };
  if (!rec.employee) return null;
  if (rec.amount == null) return null;
  if (!rec.year) return null;
  return rec;
}
export function leaveList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normLeave(raw, id);
    if (r) out.push(r);
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at - a.at));
}
export function leaveYears(records){
  const ys = new Set((records || []).map(r => r.year).filter(Boolean));
  if (!ys.size) ys.add(Number(isoKst().slice(0, 4)));
  return [...ys].sort((a, b) => b - a);
}
/**
 * 직원 1명의 연차 요약.
 * 부여 기록이 없으면 remaining=null(미확인) — 0으로 단정하지 않는다.
 */
export function leaveSummary(records, employee, year){
  const list = (records || []).filter(r => r.employee === employee && (!year || r.year === Number(year)));
  const sum = k => list.filter(r => r.kind === k).reduce((s, r) => s + (r.amount || 0), 0);
  const granted = sum('부여');
  const used = sum('사용');
  const adjusted = sum('조정');
  const carried = sum('이월');
  const hasGrant = list.some(r => r.kind === '부여');
  const remaining = hasGrant ? Math.round((granted + adjusted + carried - used) * 100) / 100 : null;
  const unclassified = list.filter(r => !LEAVE_KINDS.includes(r.kind)).length;
  const legalGranted = list.filter(r => r.kind === '부여' && r.basis === '법정').reduce((s, r) => s + r.amount, 0);
  const ownGranted = list.filter(r => r.kind === '부여' && r.basis === '자체').reduce((s, r) => s + r.amount, 0);
  const unknownBasis = list.filter(r => r.kind === '부여' && !r.basis).length;
  return {
    employee, year: Number(year) || null,
    granted, used, adjusted, carried, remaining,
    unknown: !hasGrant,
    legalGranted: legalGranted || null,
    ownGranted: ownGranted || null,
    unknownBasis,
    unclassified,
    count: list.length
  };
}
export function leaveEmployeeNames(records, extra = []){
  const set = new Set(extra.filter(Boolean));
  for (const r of records || []) if (r.employee) set.add(r.employee);
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
}
/** 같은 직원·날짜·구분 중복 등록 방지 */
export function leaveDuplicate(records, rec){
  return (records || []).some(r => r.id !== rec.id && r.employee === rec.employee && r.date === rec.date && r.kind === rec.kind);
}
export function validateLeave(rec){
  const errs = [];
  const amt = rec.amount == null ? null : Number(rec.amount);
  if (!rec.employee) errs.push('직원을 선택해 주세요');
  if (!LEAVE_KINDS.includes(rec.kind)) errs.push('구분을 골라 주세요');
  if (!rec.date || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) errs.push('사용일을 날짜로 입력해 주세요');
  if (amt == null || !Number.isFinite(amt) || amt <= 0) errs.push('일수를 0.5 이상으로 입력해 주세요');
  else if (rec.kind === '사용' && amt > 1 && !Number.isInteger(amt)) errs.push('사용일수는 0.5 단위로 입력해 주세요');
  if (rec.validFrom && rec.validTo && rec.validFrom > rec.validTo) errs.push('유효기간 시작일이 종료일보다 늦습니다');
  return errs;
}

/* ── 상여 ── */
export function normBonus(raw, id){
  const o = raw && typeof raw === 'object' ? raw : {};
  const employee = String(o.employee || o.name || '').trim();
  if (!employee) return null;
  const amount = parseAmount(o.amount);
  if (amount == null) return null;
  const date = String(o.date || o.paidAt || '').slice(0, 10);
  /* 값이 없는 과거 기록을 임의로 '보너스·현금·지급완료'로 분류하지 않는다 */
  const type = BONUS_TYPES.includes(o.type) ? o.type : String(o.type || '');
  const method = BONUS_METHODS.includes(o.method) ? o.method : String(o.method || '');
  const status = BONUS_STATUS.includes(o.status) ? o.status : '';
  return {
    id: id || o.id || newKey('bn'),
    employee, type, method, status,
    date,
    year: Number(o.year) || yearOf(date) || null,
    amount,
    event: String(o.event || '').trim(),
    memo: String(o.memo || '').trim(),
    at: Number(o.at) || 0,
    by: String(o.by || '')
  };
}
export function bonusList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [id, raw] of Object.entries(val)){
    const r = normBonus(raw, id);
    if (r) out.push(r);
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at - a.at));
}
export function bonusYears(records){
  const ys = new Set((records || []).map(r => r.year).filter(Boolean));
  if (!ys.size) ys.add(Number(isoKst().slice(0, 4)));
  return [...ys].sort((a, b) => b - a);
}
/**
 * 상여 합계 — 기본 올해 누계.
 * 실제 지급(지급완료)과 지급 예정을 나눠 센다. 현금·상품권 모두 액면 금액 기준.
 */
export function bonusTotals(records, year){
  const list = (records || []).filter(r => !year || r.year === Number(year));
  const sum = arr => Math.round(arr.reduce((s, r) => s + (r.amount || 0), 0));
  const paid = list.filter(r => r.status === '지급완료');
  const planned = list.filter(r => r.status === '지급예정');
  const unknownStatus = list.filter(r => !r.status).length;
  const by = (arr, key) => {
    const out = {};
    for (const r of arr) out[r[key]] = Math.round(((out[r[key]] || 0) + r.amount) * 100) / 100;
    return out;
  };
  return {
    year: Number(year) || null,
    total: sum(paid),
    planned: sum(planned),
    count: paid.length,
    plannedCount: planned.length,
    unknownStatus,
    byEmployee: by(paid, 'employee'),
    byType: by(paid, 'type'),
    byMethod: { '현금': sum(paid.filter(r => r.method === '현금')), '상품권': sum(paid.filter(r => r.method === '상품권')) },
    byEmployeePlanned: by(planned, 'employee'),
    byTypePlanned: by(planned, 'type'),
    byMethodPlanned: {
      '현금': sum(planned.filter(r => r.method === '현금')),
      '상품권': sum(planned.filter(r => r.method === '상품권'))
    }
  };
}
export function bonusEmployeeNames(records, extra = []){
  const set = new Set(extra.filter(Boolean));
  for (const r of records || []) if (r.employee) set.add(r.employee);
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
}
export function validateBonus(rec){
  const errs = [];
  if (!rec.employee) errs.push('직원을 선택해 주세요');
  if (!BONUS_TYPES.includes(rec.type)) errs.push('지급 유형은 설날·추석·보너스 중 하나입니다');
  if (!BONUS_METHODS.includes(rec.method)) errs.push('지급수단은 현금·상품권 중 하나입니다');
  if (!rec.date || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) errs.push('지급일을 날짜로 입력해 주세요');
  if (rec.amount == null || rec.amount <= 0) errs.push('금액을 입력해 주세요');
  return errs;
}
/** 같은 직원·유형·지급일·수단이 겹치면 알린다(막지는 않음 — 혼합 지급 허용) */
export function bonusDuplicate(records, rec){
  return (records || []).some(r => r.id !== rec.id && r.employee === rec.employee
    && r.type === rec.type && r.date === rec.date && r.method === rec.method);
}
