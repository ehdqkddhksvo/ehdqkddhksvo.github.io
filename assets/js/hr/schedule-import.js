/* ─────────────────────────────────────────────────────────────
   hr/schedule-import.js — 금촌점 주간 근무표 엑셀 해석 (순수 함수 · DOM 없음)
   ─────────────────────────────────────────────────────────────
   검증된 원본 양식(코코볼 2026-12-07 · `0-금촌점 스케줄.xlsx`) 기준:
   · 주간 근무표 시트만 읽는다 — 'Mon' 헤더 + '시간'/'보건증 만료일' 열이 있는 시트.
     보조 시트(배달대행비·객단가·직영시급정리·Sheet2)는 무시한다.
   · 주차는 시트명이 아니라 셀 L6(연) N6/O6(시작 월/일) Q6/R6(종료 월/일) 과
     요일 헤더(E12:Q12)로 정한다.
   · 직군 섹션(근무 인원 명단=관리자 / 직원 / C.S.R / 신입), 직원 1인 = 메인 행 + 보조 행.
     A=이름, B=근무일수, C=성년/미성년, D~Q=요일별 출근·퇴근, R=시간,
     S=보건증 만료일, T=시급, U/W=급여(참고값). 보조 행 E,G,…=요일별 실근무시간, R=식대.
   · 대행비·근무자N 같은 자리표시자, 장재희 더미·중복 행, 부릉 정산 줄은 건너뛴다(hr/exclusions.js).
   · 빈 S열이 기존 보건증 만료일을 덮어쓰지 않는다(mergeWeekUpload).
   · 값은 원본 그대로 — 근무시간을 다시 계산해 덮어쓰지 않는다.
   ───────────────────────────────────────────────────────────── */
import { isExcludedName, EXCLUDED_LABEL } from './exclusions.js';

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];
export const SECTION_LABEL = {
  '근무 인원 명단': '관리자', '관리자': '관리자', '직원': '직원', 'C.S.R': 'C.S.R', 'CSR': 'C.S.R', '신입': '신입'
};
const PLACEHOLDER = /^(대행비|근무자\s*\d*|직원|관리자|신입|C\.?S\.?R\.?|출근인원수|합계|소계)$/i;
/* 직원 이름이 아닌 집계·정산 줄(인건비·근무인원·부릉/쿠팡 정산·LABOR·%) */
const NOT_NAME = /(인건비|인원|LABOR|합계|소계|%)/i;
const NUM_ERR = /^#(VALUE|REF|DIV\/0|N\/A|NAME\?|NUM!|NULL!)/i;
/* 전달·표시 제외 항목 — 대표 지시(2026-12-08). 목록은 hr/exclusions.js 한 곳에서 관리한다:
   부릉(배달대행)·대행비·근무자N·집계 줄, 장재희(신입) 더미·중복 행은 이름·섹션 어느 쪽에 있어도 뺀다. */
export { isExcludedName, EXCLUDED_LABEL } from './exclusions.js';
function nameOk(s){
  const t = String(s || '').trim();
  if (!t || t.length > 20) return false;
  if (NOT_NAME.test(t) || t.includes(',')) return false;
  if (!/[가-힣A-Za-z]/.test(t)) return false;
  return !/^[\d\s.,%]+$/.test(t);
}

/* ── 값 정규화 ── */
export function cell(rows, r, c){
  const row = rows && rows[r];
  const v = row ? row[c] : undefined;
  return v == null ? '' : v;
}
export function isNumErr(v){ return typeof v === 'string' && NUM_ERR.test(v.trim()); }
export function numOrNull(v){
  if (v === '' || v == null || isNumErr(v)) return null;
  const n = Number(String(v).replace(/[,\s원₩]/g, ''));
  return Number.isFinite(n) ? n : null;
}
/** 10.5 → '10:30' (0~1 은 하루 비율, 1~24 는 십진 시간), '10:30' 은 그대로 */
export function normTime(v){
  if (v === '' || v == null || isNumErr(v)) return '';
  if (typeof v === 'number' && Number.isFinite(v)){
    let h = v;
    if (v > 0 && v < 1) h = v * 24;
    if (h < 0 || h > 24) return '';
    let hh = Math.floor(h);
    let mm = Math.round((h - hh) * 60);
    if (mm === 60){ hh += 1; mm = 0; }
    if (hh > 24) return '';
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }
  const s = String(v).trim();
  const m = /^(\d{1,2})\s*[:.]\s*(\d{2})/.exec(s);
  if (m) return String(Number(m[1])).padStart(2, '0') + ':' + m[2];
  const n = Number(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && s !== '' ? normTime(n) : '';
}
function pad2(n){ return String(n).padStart(2, '0'); }
function daysInMonth(y, m){ return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
/** '26.09.11' · '2026-09-11' · 엑셀 시리얼 → 'YYYY-MM-DD' (읽지 못하면 '') */
export function normDate(v, baseYear = 2000){
  if (v === '' || v == null || isNumErr(v)) return '';
  if (typeof v === 'number' && Number.isFinite(v)){
    if (v < 1 || v > 90000) return '';
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
  }
  const s = String(v).trim();
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s);
  if (m){
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return '';
    return `${y}-${pad2(mo)}-${pad2(d)}`;
  }
  m = /^(\d{2})[-./](\d{1,2})[-./](\d{1,2})/.exec(s);
  if (m){
    const y = baseYear + Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return '';
    return `${y}-${pad2(mo)}-${pad2(d)}`;
  }
  return '';
}
/** '최예은 사장' → {name:'최예은', role:'사장'} */
export function splitName(raw){
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return { name: '', role: '' };
  let role = '';
  const paren = /[(\[]\s*(사장|부사장|부점장|점장|실장|매니저|신입|아르바이트|알바)\s*[)\]]\s*$/.exec(s);
  if (paren){ role = paren[1]; s = s.slice(0, paren.index).trim(); }
  else {
    const tail = /(사장|부사장|부점장|점장|실장|매니저|신입)\s*$/.exec(s);
    if (tail){ role = tail[1]; s = s.slice(0, tail.index).trim(); }
  }
  return { name: s, role };
}
function iso(d){ return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
function parseIso(s){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s) || '');
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/* ── 시트 판별 ── */
export function looksLikeScheduleSheet(rows){
  if (!Array.isArray(rows) || !rows.length) return false;
  return rows.some(r => r && String(r[3] || '').trim() === 'Mon' && String(r[17] || '').trim() === '시간');
}
export function scheduleHeaderRow(rows){
  for (let i = 0; i < rows.length; i++){
    const r = rows[i];
    if (r && String(r[3] || '').trim() === 'Mon') return i;
  }
  return -1;
}
/** L6(연) N6/O6(시작) Q6/R6(종료) → {week, weekEnd} */
export function weekFromSheet(rows){
  const r = rows && rows[5] ? rows[5] : [];
  const year = numOrNull(r[11]);
  const sm = numOrNull(r[13]), sd = numOrNull(r[14]);
  const em = numOrNull(r[16]), ed = numOrNull(r[17]);
  if (!year || !sm || !sd || !em || !ed) return { week: '', weekEnd: '', why: '시트의 날짜 칸(L6·N6·O6·Q6·R6)을 읽지 못했습니다' };
  const y = Math.round(year);
  if (sm < 1 || sm > 12 || em < 1 || em > 12) return { week: '', weekEnd: '', why: '시작·종료 월이 올바르지 않습니다' };
  if (sd < 1 || sd > daysInMonth(y, sm) || ed < 1 || ed > daysInMonth(y, em)) return { week: '', weekEnd: '', why: '시작·종료 일이 올바르지 않습니다' };
  const start = new Date(Date.UTC(y, sm - 1, sd));
  let endYear = y;
  if (em < sm) endYear = y + 1;
  const end = new Date(Date.UTC(endYear, em - 1, ed));
  if (end < start) return { week: '', weekEnd: '', why: '종료일이 시작일보다 빠릅니다' };
  return { week: iso(start), weekEnd: iso(end) };
}
export function weekLabel(week, weekEnd){
  if (!week) return '';
  const f = s => s.slice(5).replace('-', '.');
  return f(week) + (weekEnd ? '~' + f(weekEnd) : '');
}
/* 월~일 순서 확인 — 헤더의 요일 글자 */
export function weekdayHeaderOk(rows, h){
  const r = rows[h] || [];
  const got = [];
  for (let i = 0; i < 7; i++) got.push(String(r[3 + i * 2] || '').trim());
  return got.every((g, i) => g === ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]) ? got : null;
}

/* ── 한 주 읽기 ── */
export function parseSheetWeek(rows, sheetName){
  const out = { sheet: sheetName, week: '', weekEnd: '', rows: [], sections: [], counts: [0, 0, 0, 0, 0, 0, 0], warnings: [], errors: [], skipped: [] };
  const h = scheduleHeaderRow(rows);
  if (h < 0){ out.errors.push('주간 근무표 헤더(Mon~Sun)를 찾지 못했습니다'); return out; }
  const wd = weekdayHeaderOk(rows, h);
  if (!wd) out.warnings.push('요일 헤더가 월~일 순서가 아닙니다');
  const wk = weekFromSheet(rows);
  out.week = wk.week;
  out.weekEnd = wk.weekEnd;
  if (!wk.week) out.errors.push(wk.why || '주차 날짜를 읽지 못했습니다');
  else {
    const d = parseIso(wk.week);
    if (d && d.getUTCDay() !== 1) out.warnings.push('주 시작일(' + wk.week + ')이 월요일이 아닙니다');
    const e = parseIso(wk.weekEnd);
    if (d && e && Math.round((e - d) / 86400000) !== 6) out.warnings.push('주차 기간이 7일이 아닙니다(' + wk.week + '~' + wk.weekEnd + ')');
  }

  const headers = [];
  for (let i = h; i < rows.length; i++){
    const r = rows[i];
    if (r && String(r[3] || '').trim() === 'Mon' && String(r[17] || '').trim() === '시간') headers.push(i);
  }
  if (headers[0] !== h) headers.unshift(h);

  const seen = new Map();
  for (let hi = 0; hi < headers.length; hi++){
    const start = headers[hi];
    const end = hi + 1 < headers.length ? headers[hi + 1] : rows.length;
    const label = String(cell(rows, start, 0) || '').trim();
    const section = SECTION_LABEL[label] || label || '직원';
    if (isExcludedName(section)){ out.skipped.push({ row: start + 1, name: label, why: EXCLUDED_LABEL }); continue; }
    if (!out.sections.includes(section)) out.sections.push(section);
    for (let r = start + 2; r < end; r++){
      const rawName = String(cell(rows, r, 0) || '').trim();
      if (!rawName) continue;
      /* 제외 대상(부릉·대행비·근무자N·장재희 등)은 자리표시자보다 먼저 뺀다 */
      if (isExcludedName(rawName)){ out.skipped.push({ row: r + 1, name: rawName, why: EXCLUDED_LABEL }); continue; }
      if (PLACEHOLDER.test(rawName.replace(/\s+/g, ''))){ out.skipped.push({ row: r + 1, name: rawName, why: '자리표시자 행' }); continue; }
      if (String(cell(rows, r, 3) || '').trim() === 'Mon') continue;
      const { name, role } = splitName(rawName);
      if (!name || !nameOk(name)) continue;
      if (isExcludedName(name)){ out.skipped.push({ row: r + 1, name, why: EXCLUDED_LABEL }); continue; }
      /* 메인 행: A=이름 / 보조 행(다음 행): C='휴식제외 전체근무시간' */
      const helper = String(cell(rows, r + 1, 2) || '').replace(/\s+/g, '');
      const days = [];
      const errs = [];
      for (let i = 0; i < 7; i++){
        const inT = normTime(cell(rows, r, 3 + i * 2));
        const outT = normTime(cell(rows, r, 4 + i * 2));
        if (!inT && !outT){ days.push(null); continue; }
        if (inT && !outT) errs.push(WEEKDAYS[i] + '요일 출근만 있고 퇴근이 없습니다');
        else if (!inT && outT) errs.push(WEEKDAYS[i] + '요일 퇴근만 있고 출근이 없습니다');
        else if (inT >= outT) errs.push(WEEKDAYS[i] + '요일 퇴근(' + outT + ')이 출근(' + inT + ')보다 빠릅니다');
        days.push(inT && outT ? { in: inT, out: outT } : { in: inT || '', out: outT || '' });
      }
      const hours = numOrNull(cell(rows, r, 17));
      const certRaw = cell(rows, r, 18);
      const certExpiry = normDate(certRaw);
      if (certRaw !== '' && !certExpiry) out.warnings.push(name + ' · 보건증 만료일 형식 오류(' + String(certRaw).slice(0, 20) + ') — 기존 값을 유지합니다');
      const wage = numOrNull(cell(rows, r, 19));
      const dayCount = numOrNull(cell(rows, r, 1));
      const adult = /성년|미성년/.test(String(cell(rows, r, 2) || ''));
      const shiftCount = days.filter(d => d && d.in && d.out).length;
      const hoursOk = hours != null && hours >= 0 && hours <= 168;   /* 한 주 168시간 초과 = 근무시간 값이 아님 */
      const hasValue = shiftCount > 0 || !!certExpiry || (hoursOk && hours > 0) || (wage != null && wage > 0) || (dayCount != null && adult);
      const rec = {
        name, role, section,
        days, hours,
        certExpiry,
        wage,
        rest: helper.includes('휴식제외') ? [4, 6, 8, 10, 12, 14, 16].map(c => numOrNull(cell(rows, r + 1, c))) : null,
        meal: helper.includes('휴식제외') ? numOrNull(cell(rows, r + 1, 17)) : null,
        shiftCount,
        errors: errs
      };
      if (!hasValue){ out.skipped.push({ row: r + 1, name, why: '이름만 있고 근무·보건증 값이 없음' }); continue; }
      const prev = seen.get(name);
      if (prev){
        /* 같은 이름이 두 번 — 출퇴근 값이 있는 행만 남긴다. 둘 다 근무가 있으면 오류 */
        if (prev.rec.shiftCount === 0 && rec.shiftCount > 0){
          out.warnings.push('중복 이름 ' + name + ' — 근무가 있는 ' + (r + 1) + '행을 사용했습니다');
          out.rows[prev.idx] = rec;
          seen.set(name, { idx: prev.idx, rec, row: r });
        } else if (rec.shiftCount === 0){
          /* 근무가 없는 중복 행(예: 신입 섹션의 빈 등록 행)은 무시한다 */
          out.skipped.push({ row: r + 1, name, why: '근무 없는 중복 행' });
        } else {
          out.errors.push('중복 이름 ' + name + ' — 출퇴근 값이 있는 행이 2개 이상입니다(' + (prev.row + 1) + '행·' + (r + 1) + '행). 어느 행이 맞는지 확인해 주세요');
          out.rows[prev.idx].errors.push('중복 이름');
        }
        continue;
      }
      seen.set(name, { idx: out.rows.length, rec, row: r });
      out.rows.push(rec);
    }
  }
  /* 요일별 출근 인원 — 원본 값에서 센다(추정 없음) */
  for (let i = 0; i < 7; i++) out.counts[i] = out.rows.filter(r => r.days[i] && r.days[i].in).length;
  for (const r of out.rows) for (const e of r.errors) out.errors.push(r.name + ' · ' + e);
  return out;
}

/** 통합 문서 전체 — 주간 근무표 시트만. */
export function parseScheduleWorkbook(sheets){
  const res = { weeks: [], ignoredSheets: [], warnings: [], errors: [] };
  for (const s of Array.isArray(sheets) ? sheets : []){
    if (!s || !Array.isArray(s.rows)) continue;
    if (!looksLikeScheduleSheet(s.rows)){
      res.ignoredSheets.push(s.name || '');
      continue;
    }
    const w = parseSheetWeek(s.rows, s.name || '');
    if (!w.rows.length){
      res.warnings.push((s.name || '시트') + ' — 직원 행을 찾지 못했습니다');
      continue;
    }
    res.weeks.push(w);
  }
  if (!res.weeks.length) res.errors.push('주간 근무표 시트를 찾지 못했습니다 — 월~일 헤더와 시간·보건증 열이 있는 시트가 필요합니다');
  /* 같은 주차가 두 번 나오면 마지막 시트를 쓴다 */
  const byWeek = new Map();
  for (const w of res.weeks){
    if (!w.week){ res.warnings.push(w.sheet + ' — 주차를 알 수 없어 반영하지 않습니다'); continue; }
    if (byWeek.has(w.week)) res.warnings.push(weekLabel(w.week, w.weekEnd) + ' 주차가 두 시트에 있어 ' + w.sheet + ' 값을 사용합니다');
    byWeek.set(w.week, w);
  }
  res.weeks = [...byWeek.values()].sort((a, b) => a.week < b.week ? -1 : 1);
  return res;
}

/* ── 기존 값과 합치기 ── */
/**
 * mergeWeekUpload(parsedWeek, existingRecord)
 *  · 같은 주차는 직원 행을 교체한다(중복 생성 없음).
 *  · 새 파일에 보건증 만료일이 비어 있으면 기존 값을 유지한다.
 *  · 새 파일에 없는 직원은 지우지 않고 남긴다(원본 보존) — diff.missing 으로 알린다.
 */
export function mergeWeekUpload(parsed, existing){
  const prevRows = existing && Array.isArray(existing.rows) ? existing.rows : [];
  const diff = { added: [], updated: [], unchanged: [], missing: [], certKept: [] };
  const rows = parsed.rows.filter(r => r && !isExcludedName(r.name) && !isExcludedName(r.section) && !isExcludedName(r.role)).map(r => {
    const old = prevRows.find(p => p && p.name === r.name) || null;
    const days = r.days.map(d => d && d.in && d.out ? d.in + '-' + d.out : (d && d.in ? d.in + '-' : ''));
    /* 저장은 근무표·시간·보건증 만료일만 — 시급/급여(T·U·W열)는 급여 원본과 이중 저장하지 않는다 */
    const rec = {
      name: r.name, role: r.role || '', section: r.section || '직원',
      days, hours: r.hours == null ? null : r.hours,
      certExpiry: r.certExpiry || (old && old.certExpiry) || ''
    };
    if (!r.certExpiry && old && old.certExpiry) diff.certKept.push(r.name);
    if (!old) diff.added.push(r.name);
    else if (JSON.stringify(old.days || []) !== JSON.stringify(days) || old.hours !== rec.hours) diff.updated.push(r.name);
    else diff.unchanged.push(r.name);
    return rec;
  });
  for (const p of prevRows){
    if (!p || !p.name) continue;
    if (isExcludedName(p.name) || isExcludedName(p.section) || isExcludedName(p.role)) continue;   /* 부릉·장재희 등 제외 항목은 남기지 않는다 */
    if (parsed.rows.some(r => r.name === p.name)) continue;
    diff.missing.push(p.name);
    rows.push({
      name: p.name, role: p.role || '', section: p.section || '직원',
      days: Array.isArray(p.days) ? p.days.slice(0, 7) : ['', '', '', '', '', '', ''],
      hours: p.hours == null ? null : p.hours,
      certExpiry: p.certExpiry || '',
      kept: true
    });
  }
  const counts = [];
  for (let i = 0; i < 7; i++) counts.push(rows.filter(r => (r.days[i] || '').split('-')[0]).length);
  const record = {
    week: parsed.week,
    weekEnd: parsed.weekEnd,
    sourceSheet: parsed.sheet || '',
    sections: parsed.sections || [],
    rows,
    counts,
    uploadedAt: '',
    errors: parsed.errors || []
  };
  return { record, diff, warnings: parsed.warnings || [] };
}

/** 만료일 상태 — 오늘(한국) 기준 */
export function certStatus(expiry, todayKst){
  const e = parseIso(expiry);
  if (!e) return { state: 'none', days: null, label: '' };
  const t = parseIso(todayKst) || new Date();
  const days = Math.round((e - Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())) / 86400000);
  if (days < 0) return { state: 'expired', days, label: '만료 ' + Math.abs(days) + '일' };
  if (days <= 30) return { state: 'soon', days, label: days === 0 ? '오늘 만료' : '임박 ' + days + '일' };
  return { state: 'ok', days, label: '' };
}
export function recap(parsed){
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const latest = new Map();
  for (const w of parsed.weeks || []) for (const r of w.rows) latest.set(r.name, r);   /* 주차가 뒤인 값이 남는다 */
  const all = [...latest.values()];
  return {
    weeks: (parsed.weeks || []).length,
    employees: all.length,
    expired: all.filter(r => certStatus(r.certExpiry, today).state === 'expired').map(r => r.name),
    soon: all.filter(r => certStatus(r.certExpiry, today).state === 'soon').map(r => r.name)
  };
}
