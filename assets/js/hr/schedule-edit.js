/* ─────────────────────────────────────────────────────────────
   hr/schedule-edit.js — 근무표 화면에서 고친 값을 다시 계산하는 순수 함수 (DOM 없음)
   ─────────────────────────────────────────────────────────────
   v33 · 2026-12-08 대표 지시 "근무표 수정 버튼 만들어줘"
   · 셀 값은 저장 형식(schedule-import.js 의 days) 그대로 다룬다.
       ''        휴무
       'O'       10:30–22:00 (기본 근무)
       'R'/'Y'   휴
       'G'       근무 불가
       'HH:MM-HH:MM'  출근–퇴근
       'HH:MM-'       출근만 있고 퇴근 미기록
   · 실근무 시간 = 출근–퇴근 차이의 합(분). 원본 엑셀 R열 값과 같은 규칙임을 실제 원본으로 확인했다
     (2026-06-15주 최예은 56.5h = 5일 합 3,390분, 이수정 57h = 3,420분).
   · 보건증 만료일(certExpiry)은 건드리지 않는다 — 수정 저장은 /secure/hr/certificates 를 쓰지 않는다.
   · '부릉'(배달대행)·대행비·근무자N·장재희 같은 더미·정산 줄은 저장할 때도 남기지 않는다(hr/exclusions.js).
   ───────────────────────────────────────────────────────────── */
import { isExcludedName, normTime, WEEKDAYS } from './schedule-import.js';

export const SHIFT_OPEN = '10:30-22:00';
export const OPEN_IN = '10:30';
export const OPEN_OUT = '22:00';

/* 편집 화면의 빠른 선택 — 값은 저장 형식 그대로 */
export const EDIT_PRESETS = [
  { value: 'O', label: '10:30–22:00', hint: '기본 근무' },
  { value: 'R', label: '휴', hint: '휴무(휴)' },
  { value: 'G', label: '불가', hint: '근무 불가' },
  { value: '', label: '휴무', hint: '근무 없음' }
];

/** 화면·툴팁용 — 값 → {main, sub, cls, text, hours} (원본 표기를 그대로 보여 준다) */
export function formatShift(day){
  const v = day == null ? '' : String(day);
  if (!v) return { main: '·', sub: '', cls: 'offday', text: '휴무', hours: 0 };
  if (v === 'O' || v === 'o') return { main: OPEN_IN, sub: OPEN_OUT, cls: 'work', text: '10:30–22:00', hours: hoursOf(690) };
  if (v === 'R' || v === 'Y') return { main: '휴', sub: '', cls: 'off', text: '휴', hours: 0 };
  if (v === 'G') return { main: '불가', sub: '', cls: 'no', text: '근무 불가', hours: 0 };
  const span = shiftSpan(v);
  if (span) return { main: span.in, sub: span.out, cls: 'work', text: span.in + '–' + span.out, hours: hoursOf(span.minutes) };
  const one = /^(\d{2}:\d{2})-?$/.exec(v);
  if (one) return { main: one[1], sub: '', cls: 'no', text: one[1] + ' 퇴근 미기록', hours: 0 };
  return { main: v.slice(0, 6), sub: '', cls: '', text: v, hours: 0 };
}

/** 값 → {in, out, minutes} | null. 'O' 는 기본 근무(10:30–22:00)로 본다. */
export function shiftSpan(day){
  const v = day == null ? '' : String(day).trim();
  if (v === 'O' || v === 'o') return { in: OPEN_IN, out: OPEN_OUT, minutes: 690 };
  const m = /^(\d{1,2}):(\d{2})\s*[-~–—]\s*(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const inH = Number(m[1]), inM = Number(m[2]), outH = Number(m[3]), outM = Number(m[4]);
  if (inH > 24 || outH > 24 || inM > 59 || outM > 59) return null;
  const a = inH * 60 + inM, b = outH * 60 + outM;
  if (a === b) return null;
  const minutes = b > a ? b - a : b + 1440 - a;      /* 자정을 넘는 근무도 이어서 센다 */
  const pad = n => String(n).padStart(2, '0');
  return { in: pad(inH) + ':' + pad(inM), out: pad(outH) + ':' + pad(outM), minutes };
}

/** 하루 실근무 분 — 근무가 없거나 미완성이면 0 */
export function dayMinutes(day){
  const span = shiftSpan(day);
  return span ? span.minutes : 0;
}

/** 분 → 시간(시간 단위, 소수 1자리) */
export function hoursOf(minutes){
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n / 6) / 10;
}

/** 하루 실근무 시간 */
export function dayHours(day){ return hoursOf(dayMinutes(day)); }

/** 한 주 실근무 시간 합계 */
export function weekMinutes(days){
  return (Array.isArray(days) ? days : []).reduce((s, d) => s + dayMinutes(d), 0);
}
export function weekHours(days){ return hoursOf(weekMinutes(days)); }

/** 화면 표기 — 11.5 / 57 */
export function hoursLabel(hours){
  const n = Number(hours);
  if (!Number.isFinite(n)) return '—';
  return String(Math.round(n * 10) / 10);
}

/* '1030' 네 자리도 시각으로 읽는다(10:30) */
function timeOf(raw){
  const digits = String(raw == null ? '' : raw).replace(/[^0-9]/g, '');
  if (digits.length === 3) return normTime(digits.slice(0, 1) + ':' + digits.slice(1));
  if (digits.length === 4) return normTime(digits.slice(0, 2) + ':' + digits.slice(2));
  return normTime(raw);
}

/**
 * 사용자가 친 값 → 저장 형식. 읽을 수 없으면 null(저장하지 않고 화면이 알린다).
 *   ''            → ''            (휴무)
 *   O / R / Y / G → 그대로
 *   휴 / 휴무 / 불가 같은 말도 받아 준다
 *   10:30-22:00, 10:30~22:00, 1030-2200, 10.30-22.00 → 'HH:MM-HH:MM'
 *   10:30-        → '10:30-'      (퇴근 미기록)
 */
export function normalizeShiftValue(raw){
  const s = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ');
  if (!s) return '';
  const compact = s.replace(/\s/g, '').toUpperCase();
  if (compact === 'O') return 'O';
  if (compact === 'R' || compact === 'Y') return compact;
  if (compact === 'G') return 'G';
  if (/^(휴|휴무|휴일|오프|OFF|쉼)$/i.test(s)) return compact === '휴' ? 'R' : '';
  if (/^(불가|근무불가|엑스|X)$/i.test(s)) return 'G';
  const full = /^(\d{1,2}[:.]?\d{2})\s*[-~–—]\s*(\d{1,2}[:.]?\d{2})$/.exec(s);
  if (full){
    const a = timeOf(full[1]), b = timeOf(full[2]);
    if (!a || !b) return null;
    const span = shiftSpan(a + '-' + b);
    return span ? span.in + '-' + span.out : null;
  }
  const lone = /^(\d{1,2}[:.]?\d{2})\s*-?$/.exec(s);
  if (lone){
    const a = timeOf(lone[1]);
    return a ? a + '-' : null;
  }
  return null;
}

/** 요일별 출근 인원 — 근무표 파서와 같은 규칙(출근 시각이 있으면 출근) */
export function countsOf(rows){
  const list = Array.isArray(rows) ? rows : [];
  const out = [];
  for (let i = 0; i < 7; i++){
    out.push(list.filter(r => {
      const v = r && Array.isArray(r.days) ? String(r.days[i] == null ? '' : r.days[i]) : '';
      return v === 'O' || v === 'o' || /^\d{2}:\d{2}/.test(v);
    }).length);
  }
  return out;
}

/** 행 전체의 hours 를 요일 값에서 다시 계산 (다른 값은 그대로) */
export function recalcRows(rows){
  return (Array.isArray(rows) ? rows : []).map(r => {
    const days = (Array.isArray(r && r.days) ? r.days.slice(0, 7) : []).map(v => String(v == null ? '' : v));
    while (days.length < 7) days.push('');
    return Object.assign({}, r, { days, hours: weekHours(days) });
  });
}

/** 한 셀만 바꾼 새 행 배열 — 원본은 건드리지 않는다(certExpiry·role·section 보존) */
export function applyDayEdit(rows, rowIndex, dayIndex, value){
  const list = (Array.isArray(rows) ? rows : []).map(r => ({
    ...r, days: (Array.isArray(r && r.days) ? r.days.slice(0, 7) : []).map(v => String(v == null ? '' : v))
  }));
  const row = list[rowIndex];
  if (!row || dayIndex < 0 || dayIndex > 6) return { rows: list, changed: false };
  while (row.days.length < 7) row.days.push('');
  const next = String(value == null ? '' : value);
  if (row.days[dayIndex] === next) return { rows: list, changed: false };
  row.days[dayIndex] = next;
  row.hours = weekHours(row.days);
  return { rows: list, changed: true };
}

/** 직원 이름으로 행 찾기(중복 이름은 첫 행) */
export function rowIndexByName(rows, name){
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) if (list[i] && list[i].name === name) return i;
  return -1;
}

/** 수정 전후 차이 — 미리보기에 쓰는 요약 */
export function diffRows(prevRows, nextRows){
  const prev = Array.isArray(prevRows) ? prevRows : [];
  const next = Array.isArray(nextRows) ? nextRows : [];
  const changed = [];
  let cells = 0;
  for (const r of next){
    if (!r || !r.name) continue;
    const old = prev.find(p => p && p.name === r.name) || null;
    const oldDays = old && Array.isArray(old.days) ? old.days : [];
    const cellsOf = [];
    for (let i = 0; i < 7; i++){
      const a = String(oldDays[i] == null ? '' : oldDays[i]);
      const b = String((r.days || [])[i] == null ? '' : r.days[i]);
      if (a !== b) cellsOf.push({ day: WEEKDAYS[i], from: a, to: b });
    }
    if (cellsOf.length || !old){ changed.push({ name: r.name, cells: cellsOf, added: !old }); cells += cellsOf.length; }
  }
  const removed = prev.filter(p => p && p.name && !next.some(r => r && r.name === p.name)).map(p => p.name);
  /* 합계는 줄에 저장된 시간(표의 시간 열·휴게 차감) 기준 — 고친 줄은 applyDayEdit 이 다시 계산해 둔다 */
  return { changed, cells, removed, hoursFrom: totalHours(prev), hoursTo: totalHours(next) };
}

/**
 * 저장할 주차 레코드 — 기존 값(주차·이벤트·원본 파일·업로드 시각·보건증 만료일)을 그대로 두고
 * 요일 값·실근무 합계·출근 인원만 새로 쓴다. 제외 대상(부릉·대행비·근무자N·장재희 등) 줄은 남기지 않는다.
 */
export function buildEditedRecord(prev, rows, meta = {}){
  const base = prev && typeof prev === 'object' ? prev : {};
  const prevRows = Array.isArray(base.rows) ? base.rows : [];
  const kept = (Array.isArray(rows) ? rows : [])
    .filter(r => r && r.name && !isExcludedName(r.name) && !isExcludedName(r.section) && !isExcludedName(r.role))
    .map(r => {
      const days = (Array.isArray(r.days) ? r.days.slice(0, 7) : []).map(v => String(v == null ? '' : v));
      while (days.length < 7) days.push('');
      /* 요일을 고치지 않은 줄은 저장된 시간(표의 시간 열·휴게 차감)을 그대로 둔다 — 고친 줄만 다시 계산 */
      const old = prevRows.find(p => p && p.name === String(r.name)) || null;
      const sameDays = !!old && Array.isArray(old.days) && old.days.slice(0, 7).join('|') === days.join('|');
      const keepHours = sameDays && old.hours != null && Number.isFinite(Number(old.hours));
      return {
        name: String(r.name),
        role: r.role || '',
        section: r.section || '직원',
        days,
        hours: keepHours ? Number(old.hours) : weekHours(days),
        certExpiry: String(r.certExpiry || '')          /* 보건증 만료일은 덮어쓰지 않는다 */
      };
    });
  const out = Object.assign({}, base, {
    week: base.week || meta.week || '',
    weekEnd: base.weekEnd || meta.weekEnd || '',
    rows: kept,
    counts: countsOf(kept),
    editedAt: meta.at || new Date().toISOString(),
    editedBy: meta.by || ''
  });
  if (!Array.isArray(out.sections)) out.sections = [];
  return out;
}

/** 주차 전체 실근무 합계 — 줄에 저장된 시간(표의 시간 열·휴게 차감)이 있으면 그 값을 합한다 */
export function totalHours(rows){
  const minutes = (Array.isArray(rows) ? rows : []).reduce((s, r) => {
    if (!r) return s;
    if (r.hours != null && r.hours !== '' && Number.isFinite(Number(r.hours))) return s + Math.round(Number(r.hours) * 60);
    return s + (Array.isArray(r.days) ? weekMinutes(r.days) : 0);
  }, 0);
  return hoursOf(minutes);
}
