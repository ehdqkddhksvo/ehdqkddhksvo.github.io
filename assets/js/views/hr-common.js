/* ─────────────────────────────────────────────────────────────
   views/hr-common.js — 인사 화면 공용 (직원 이름 모으기 · 주차 표기)
   ─────────────────────────────────────────────────────────────
   직원 목록은 근무표 원본에서만 만든다(지어내지 않음).
   · /secure/hr/schedules  (이 화면에서 올린 구조화 근무표)
   · /secure/weeklySchedules (기존 원본 — 비어 있을 때만 참고)
   v36 · 2026-12-08 — 화면에 보이는 직원 이름 마스킹은 core/format.js 의 maskName 을 쓴다
     (저장 값·키는 원본 이름 그대로, 부릉·장재희 같은 제외 판단도 마스킹 전 원본 이름으로 먼저).
   ───────────────────────────────────────────────────────────── */
import { once } from '../core/store.js';
import { isExcludedName } from '../hr/schedule-import.js';

export async function loadSchedules(){
  let v = null, err = '';
  try { v = await once('hrSchedules', 'secure/hr/schedules', 60 * 1000); }
  catch (e){ err = e.message || String(e); }
  const weeks = [];
  if (v && typeof v === 'object'){
    for (const [week, rec] of Object.entries(v)){
      if (!rec || typeof rec !== 'object' || !Array.isArray(rec.rows)) continue;
      weeks.push(normalizeWeek(week, rec, 'hr'));
    }
  }
  if (!weeks.length){
    try {
      const old = await once('schedule', 'secure/weeklySchedules', 60 * 1000);
      if (old && typeof old === 'object'){
        for (const [week, rec] of Object.entries(old)){
          if (!rec || typeof rec !== 'object' || !Array.isArray(rec.rows)) continue;
          weeks.push(normalizeWeek(week, rec, 'legacy'));
        }
      }
    } catch (e){ if (!err) err = e.message || String(e); }
  }
  weeks.sort((a, b) => (a.week < b.week ? -1 : 1));
  return { weeks, err, source: weeks.length && weeks[0].source === 'legacy' ? 'legacy' : (weeks.length ? 'hr' : '') };
}

export function normalizeWeek(week, rec, source){
  const stored = Array.isArray(rec.rows) ? rec.rows : [];
  /* 부릉·대행비·근무자N·장재희 같은 더미·정산 줄은 예전에 저장된 기록에 있어도 화면·집계·전달·저장에서 뺀다.
     목록은 hr/exclusions.js 한 곳에 있다. */
  const kept = stored.filter(r => r && r.name && !isExcludedName(r.name) && !isExcludedName(r.section) && !isExcludedName(r.role));
  const rows = kept.map(r => ({
    name: String(r.name),
    role: r.role || '',
    section: r.section || '직원',
    days: (Array.isArray(r.days) ? r.days.slice(0, 7) : []).map(v => String(v == null ? '' : v)),
    hours: r.hours == null ? null : Number(r.hours),
    certExpiry: String(r.certExpiry || ''),
    wage: r.wage == null ? null : Number(r.wage)
  }));
  const counts = Array.isArray(rec.counts) && rec.counts.length === 7 && kept.length === stored.length ? rec.counts
    : [0, 1, 2, 3, 4, 5, 6].map(i => rows.filter(r => isWorking(r.days[i])).length);
  return {
    week, weekEnd: rec.weekEnd || weekEndOf(week), rows, counts,
    source, events: Array.isArray(rec.events) ? rec.events.filter(Boolean) : [],
    uploadedAt: rec.uploadedAt || '', sourceFile: rec.sourceFile || '', sourceSheet: rec.sourceSheet || '',
    editedAt: rec.editedAt || '', editedBy: rec.editedBy || ''
  };
}
export function isWorking(v){
  if (!v) return false;
  if (v === 'O' || v === 'o') return true;
  return /^\d{2}:\d{2}/.test(v);
}
export function weekEndOf(week){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(week || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 6));
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'UTC' }).format(d);
}
export function weekRange(week, weekEnd){
  if (!week) return '';
  const f = s => String(s).slice(5).replace('-', '.');
  return f(week) + (weekEnd ? '~' + f(weekEnd) : '');
}
/** 근무표에 나온 직원 이름(최신 주 먼저) */
export function employeeNamesOf(weeks){
  const seen = new Map();
  for (const w of [...(weeks || [])].sort((a, b) => b.week.localeCompare(a.week))){
    for (const r of w.rows) if (!seen.has(r.name)) seen.set(r.name, r.role || '');
  }
  return [...seen.entries()].map(([name, role]) => ({ name, role }));
}
export function todayKst(){
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
}
