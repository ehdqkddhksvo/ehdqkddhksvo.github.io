/* ─────────────────────────────────────────────────────────────
   core/format.js — 날짜·숫자·상태 문구. 화면과 데이터가 같은 규칙을 쓴다.
   값이 없으면 지어내지 않는다: 숫자는 '—', 시각은 ''.
   ───────────────────────────────────────────────────────────── */

export const KST = 'Asia/Seoul';

export function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 이름 마스킹(화면 표시용) — 3자 이상: 첫 글자 + * (길이−2) + 끝 글자 · 2자: 첫 글자 + * · 1자 이하·공백: 그대로.
    v36 · 2026-12-08 대표 지시(인사 이름 최*은). 저장 값·키는 바꾸지 않고 그리는 단계에서만 쓴다. */
export function maskName(name){
  const s = String(name == null ? '' : name).replace(/\s+/g, '');
  const chars = Array.from(s);
  if (chars.length <= 1) return s;
  if (chars.length === 2) return chars[0] + '*';
  return chars[0] + '*'.repeat(chars.length - 2) + chars[chars.length - 1];
}

/** 문장 안에 섞인 직원 이름을 가린다(업로드 미리보기·오류 문구). 긴 이름부터 바꿔 부분 겹침을 막는다. */
export function maskNamesIn(text, names){
  let s = String(text == null ? '' : text);
  const list = [...new Set((Array.isArray(names) ? names : []).map(n => String(n == null ? '' : n).trim()).filter(n => n.length >= 2))]
    .sort((a, b) => b.length - a.length);
  for (const n of list) s = s.split(n).join(maskName(n));
  return s;
}

const num = v => (v === 0 || v) && String(v).trim() !== '' && isFinite(Number(v)) ? Number(v) : null;

export function msOf(v){
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : 0;
}

export function kstDate(ms){
  if (!ms) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: KST }).format(new Date(ms));
}
export function kstDateTime(ms){
  if (!ms) return '';
  const d = new Date(ms);
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: KST }).format(d);
  const hm = new Intl.DateTimeFormat('ko-KR', { timeZone: KST, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return day.slice(5).replace('-', '.') + ' ' + hm;
}
export function hhmm(ms){
  if (!ms) return '';
  return new Intl.DateTimeFormat('ko-KR', { timeZone: KST, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
}
export function mmdd(ms){
  if (!ms) return '';
  return kstDate(ms).slice(5).replace('-', '.');
}
export function timeAgo(ms){
  if (!ms) return '';
  const d = Math.max(0, Date.now() - ms), m = Math.floor(d / 60000);
  if (m < 1) return '방금';
  if (m < 60) return m + '분 전';
  const h = Math.floor(m / 60); if (h < 24) return h + '시간 전';
  const day = Math.floor(h / 24); if (day < 30) return day + '일 전';
  return mmdd(ms);
}

/** 상태 정규화 — 한글·영문 혼재(tasks.status)를 3가지로 */
export function normStatus(s){
  const v = String(s == null ? '' : s).trim().toLowerCase();
  if (!v) return '대기';
  if (v === '완료' || v === '완료됨' || v === 'done' || v === 'completed' || v === 'complete') return '완료';
  if (v.includes('진행') || v === 'doing' || v === 'in_progress' || v === 'inprogress' || v === 'progress') return '진행중';
  if (v.includes('보류') || v.includes('hold') || v.includes('block')) return '보류';
  return '대기';
}

export function progressOf(v){
  const n = num(v);
  if (n === null) return null;
  const r = Math.max(0, Math.min(100, Math.round(n)));
  return r === 1 ? 1 : r;   /* 1%를 100%로 읽지 않는다 */
}

export function short(s, n = 90){
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  return [...t].length <= n ? t : [...t].slice(0, n).join('') + '…';
}
export function firstLine(s, n = 120){
  const t = String(s == null ? '' : s).split(/\r?\n/).map(x => x.trim()).filter(Boolean)[0] || '';
  return short(t, n);
}
export function dash(v){
  return (v === 0 || v) && String(v).trim() !== '' ? String(v) : '—';
}
/** 요일 — 근무표는 월요일 시작 */
export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];
export function mondayOf(dateStr){
  const d = new Date(String(dateStr) + 'T12:00:00Z');
  if (!isFinite(+d)) return '';
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}
export function shiftDate(dateStr, n){
  const d = new Date(String(dateStr) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function todayKst(){
  return new Intl.DateTimeFormat('sv-SE', { timeZone: KST }).format(new Date());
}
