/* ─────────────────────────────────────────────────────────────
   data/office.js — 실제 데이터 해석 (계산·추정 없음)
   ─────────────────────────────────────────────────────────────
   · 업무(/office/tasks): 화면에 필요한 만큼만 최근 순으로 읽는다(orderBy at, limit).
   · 리뷰·키워드·숏폼(/secure/dashboard): 있는 필드만 그대로 보여준다.
   · 근무표(/secure/weeklySchedules): 주 시작일 키 중 최신 1주. 부릉·대행비·근무자N·장재희 같은
     더미·정산 줄은 예전 저장값에 있어도 화면·집계에서 빼고 출근 인원을 다시 센다.
   · 값이 없으면 null → 화면은 '미연동' 또는 '빈 상태'. 만들어 넣지 않는다.
   ───────────────────────────────────────────────────────────── */
import { msOf, normStatus, progressOf, firstLine, short, kstDate, mmdd, mondayOf, shiftDate } from '../core/format.js';
import { isExcludedName } from '../hr/exclusions.js';

export const TASK_WINDOW = { briefing: 20, summary: 60, detail: 60 };

export function normTask(id, raw){
  const o = raw && typeof raw === 'object' ? raw : {};
  const title = String(o.title || '').trim();
  if (!title) return null;
  const status = normStatus(o.status);
  return {
    id,
    title,
    owner: String(o.owner || o.assigneeName || o.assignee || '').trim(),
    status,
    progress: progressOf(o.progress != null ? o.progress : o.percent),
    detail: String(o.detail || '').trim(),
    result: String(o.resultSummary || o.result || '').trim(),
    note: String(o.note || '').trim(),
    at: msOf(o.at),
    updatedAt: msOf(o.updatedAt || o.completedAt || o.at),
    completedAt: msOf(o.completedAt || (status === '완료' ? o.updatedAt : 0)),
    source: String(o.source || ''),
    issueNumber: o.issueNumber || null,
    parent: String(o.parentTask || ''),
    subTasks: Array.isArray(o.subTasks) ? o.subTasks.length : 0
  };
}

export function taskList(val){
  const out = [];
  if (!val || typeof val !== 'object') return out;
  for (const [id, raw] of Object.entries(val)){
    const t = normTask(id, raw);
    if (t) out.push(t);
  }
  return out.sort((a, b) => (b.updatedAt || b.at) - (a.updatedAt || a.at));
}

export function resultText(t){
  return firstLine(t.result || t.note || '', 160);
}

const HOUR = 3600 * 1000;

/** 확인 필요 — 근거가 있는 것만. 없으면 빈 배열(지어내지 않음). */
export function confirmReason(t, now = Date.now()){
  if (!t || t.status === '완료') return '';
  const title = t.title.toLowerCase();
  const hay = (t.title + ' ' + t.detail).toLowerCase();
  if (/오류|실패|에러|error|failed/.test(hay)) return '오류·재시도 필요';
  if (/권한|접근\s*불가|permission|로그인\s*필요/.test(title)) return '권한 문제';
  if (/승인|결재/.test(title)) return '대표 승인 대기';
  if (!t.owner) return '담당 미지정';
  if (t.status === '진행중' && t.updatedAt && now - t.updatedAt > 72 * HOUR) return '3일 넘게 진행중';
  if (t.status === '보류') return '보류됨';
  return '';
}

/** 오늘 브리핑 3블록 — 실제 데이터에서만. */
export function buildBriefing(tasks, schedule, now = Date.now()){
  const list = Array.isArray(tasks) ? tasks : [];
  const confirm = list
    .map(t => ({ t, why: confirmReason(t, now) }))
    .filter(x => x.why)
    .sort((a, b) => (b.t.updatedAt || 0) - (a.t.updatedAt || 0))
    .map(x => ({ id: x.t.id, title: x.t.title, owner: x.t.owner, why: x.why, area: guessArea(x.t) }));

  const results = list
    .filter(t => t.status === '완료' && (t.result || t.note))
    .sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt))
    .slice(0, 6)
    .map(t => ({ id: t.id, title: t.title, owner: t.owner, when: t.completedAt || t.updatedAt, text: resultText(t) }));

  const important = [];
  if (schedule && schedule.week){
    const evs = Array.isArray(schedule.events) ? schedule.events.filter(Boolean) : [];
    for (const e of evs.slice(0, 5)){
      important.push({ title: String(e), meta: weekLabel(schedule.week), area: guessAreaText(String(e)) });
    }
  }
  return {
    important,
    confirm,
    results,
    scheduleLinked: !!(schedule && schedule.week),
    basis: {
      tasks: list.length,
      scheduleWeek: schedule && schedule.week ? schedule.week : ''
    }
  };
}

export function weekLabel(week){
  if (!week) return '';
  const end = shiftDate(week, 6);
  return week.slice(5).replace('-', '.') + '~' + end.slice(5).replace('-', '.');
}

/* ── v32 홈 브리핑 정리 ────────────────────────────────────
   · 같은 제목·결과는 한 번만(중복 업무 결과 제거)
   · 확인 필요는 같은 업무 id(없으면 제목+사유)로 중복 제거
   값은 그대로 두고 화면에 보일 목록만 줄인다. */
export function tidyBriefing(briefing){
  const b = briefing && typeof briefing === 'object' ? briefing : {};
  const seenResult = new Set();
  const results = (Array.isArray(b.results) ? b.results : []).filter(r => {
    const k = String(r.title || '') + '|' + String(r.text || '');
    if (seenResult.has(k)) return false;
    seenResult.add(k);
    return true;
  });
  /* 확인 필요 — 같은 제목·사유·담당이면 한 줄로(키가 달라도 화면에 같은 줄이 두 번 나오지 않게) */
  const seenConfirm = new Set();
  const confirm = (Array.isArray(b.confirm) ? b.confirm : []).filter(c => {
    const k = [c.title, c.why, c.owner].map(v => String(v || '')).join('|');
    if (seenConfirm.has(k)) return false;
    seenConfirm.add(k);
    return true;
  });
  const seenEvent = new Set();
  const important = (Array.isArray(b.important) ? b.important : []).filter(x => {
    const k = String(x.title || '').trim();
    if (!k || seenEvent.has(k)) return false;
    seenEvent.add(k);
    return true;
  });
  return { ...b, results, confirm, important };
}

/* 지난 주 일정인가 — 주 마지막 날(일요일)이 오늘보다 앞서면 지난 일정으로 본다.
   (행사 항목에는 날짜가 없으므로 주차 기준으로만 판단한다 — 화면에서 임의 날짜를 만들지 않음) */
export function scheduleIsPast(schedule, todayKst){
  if (!schedule || !schedule.week) return false;
  const end = schedule.weekEnd || shiftDate(schedule.week, 6);
  const today = String(todayKst || kstDate(new Date()));
  return !!end && end < today;
}

/* 업무 → 영역 추정: 화면 이동에만 쓴다(데이터 가공·표시 아님).
   '교육'은 인사 > 교육 탭이 없어진 뒤에도 교육 업무를 인사 화면으로 보내는 이동용 낱말일 뿐이다.
   v32 — 자산·신규사업 영역 제거로 그 두 줄을 뺐다. 그 주제의 업무는 영역 없음('')이 되어
   홈 카드 건수에 잠기지 않는다(브리핑 '확인 필요'에는 그대로 나온다). */
const AREA_WORDS = [
  ['store', ['매출', '리뷰', '배민', '요기요', '도미노', '정산', '메뉴', '푸드코스트', '손익']],
  ['people', ['근무', '급여', '연차', '상여', '보건증', '교육', '채용', '직원', '인사']],
  ['content', ['블로그', '원고', '키워드', '쇼츠', '숏폼', '릴스', '영상', '발행', '콘텐츠', '호기']],
  ['life', ['여행', '가족', '건강', '복권', '로또', '당첨', '오사카', '만다라트', '비발디', '생활']]
];
export function guessArea(t){
  const hay = (t.title + ' ' + (t.detail || '')).toLowerCase();
  for (const [area, words] of AREA_WORDS){
    if (words.some(w => hay.includes(w))) return area;
  }
  return '';
}
export function guessAreaText(text){ return guessArea({ title: text, detail: '' }); }

/* 관리센터(피클오피스) 자체를 만들고 검수하는 업무는 영역 업무가 아니다.
   본문에 '콘텐츠·매장' 같은 영역 이름이 들어가면 주제어 매칭에 걸려 모든 카드에 붙는다.
   낱말 하나('전수 QA' 등)로는 거르지 않는다 — 원고 전수 점검 같은 실제 영역 업무가 있다.
   - 제목이 앱·센터를 직접 가리키는 경우(피클오피스·통합 관리센터·초경량·Issue #n)
   - 이슈에서 파생된 업무 키(gh_issue_N · sub_issueN_* — GitHub 이슈 브리지가 만드는 개발 업무) */
const META_TASK_RE = /(피클오피스|통합\s*관리센터|관리센터|초경량|pickle\s*office|issue\s*#?\s*\d+|이슈\s*#?\s*\d+)/i;
const META_TASK_ID_RE = /^(gh_issue|sub_issue)/i;

export function isMetaTask(task){
  if (!task) return false;
  return META_TASK_RE.test(task.title || '') || META_TASK_ID_RE.test(task.id || '');
}

/* 하위 탭에서 빠진 주제의 업무는 그 영역 '관련 업무 결과'에 다시 붙이지 않는다.
   - 매장: 비용·재고·단체주문 탭 제거(2026-12-07). 매장 화면은 섹션을 아예 쓰지 않지만 홈 카드 업무 건수는 같은 기준을 쓴다.
   - 인사: 숙련도·교육 메뉴 제거(2026-12-07). 인사 화면의 관련 업무 결과는 유지된다.
   화면 필터일 뿐 — /office/tasks 원본과 다른 영역은 건드리지 않는다.
   (본문(detail)까지 보면 '급여 명세 교육비' 같은 실제 업무가 같이 빠지므로 제목만 본다) */
export const RETIRED_AREA_WORDS = {
  store: ['비용', '재고', '단체주문'],
  people: ['숙련', '교육']
};
export function isRetiredTabTask(areaId, task){
  const words = RETIRED_AREA_WORDS[areaId];
  if (!words || !task) return false;
  /* "단체 주문"처럼 띄어쓰기가 달라도 같은 주제로 본다 */
  const title = String(task.title || '').replace(/\s+/g, '');
  return words.some(w => title.includes(w));
}

/* ── 매장 순익 — 비용 원본 내부 연동 ─────────────────────────
   비용 탭은 화면에서 제거했지만 그 원본(정산 시트 「비용」)은 순익 계산의 입력으로 남긴다.
   계산은 값이 있을 때만: 순익 = 매출 − 비용 합계. 값이 없으면 null(지어내지 않음). */
function money(v){
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v == null ? '' : v).replace(/[,\s원₩]/g, ''));
  return String(v == null ? '' : v).trim() !== '' && Number.isFinite(n) ? n : null;
}
export function profitOf(sales, costs){
  const revenue = money(sales);
  const items = (Array.isArray(costs) ? costs : [])
    .map(c => ({ name: String((c && (c.name || c.item)) || ''), amount: money(c && (c.amount != null ? c.amount : c.value)) }))
    .filter(x => x.amount !== null);
  if (revenue === null && !items.length) return null;
  const cost = items.reduce((s, x) => s + x.amount, 0);
  const profit = revenue === null ? null : revenue - cost;
  return { revenue, cost, profit, items, margin: revenue ? (revenue - cost) / revenue : null };
}

/* ─────────────────────────────────────────────────────────────
   관련 업무 — 2026-12-07 대표 지시로 큰 카드·담당자·긴 설명을 모두 걷어냈다.
   화면에는 4개 상태(대기중·진행중·보류·완료) 건수만 한 줄로 두고,
   상세 목록은 상태 칩을 눌렀을 때만 조회·렌더한다(상시 조회·구독 없음).
   집계·목록은 /office/tasks 원본 값을 그대로 읽어 만들며 추정하지 않는다.
   ───────────────────────────────────────────────────────────── */
export const TASK_STATUSES = ['대기', '진행중', '보류', '완료'];
export const STATUS_LABEL = { '대기': '대기중', '진행중': '진행중', '보류': '보류', '완료': '완료' };

/** 같은 업무가 두 번 세어지지 않도록 중복을 뺀다(업무 키 → 제목+상태 순). */
export function dedupeTasks(list){
  const seen = new Set();
  const out = [];
  const sorted = [...(Array.isArray(list) ? list : [])]
    .sort((a, b) => (b.updatedAt || b.at || 0) - (a.updatedAt || a.at || 0));
  for (const t of sorted){
    const title = String(t.title || '').replace(/\s+/g, '') + '|' + t.status;
    if (seen.has(t.id) || seen.has(title)) continue;
    seen.add(t.id); seen.add(title);
    out.push(t);
  }
  return out;
}

/** RTDB 원본 객체({키:업무})와 이미 정규화된 배열을 모두 받는다. */
function toTaskArray(tasks){
  if (Array.isArray(tasks)) return tasks;
  if (!tasks || typeof tasks !== 'object') return [];
  return Object.entries(tasks).map(([id, raw]) => normTask(id, raw)).filter(Boolean);
}

/** 영역에 붙는 업무 전체 — 담당자만으로 묶지 않고 주제어로 고른다. 메타·제거 탭 업무는 뺀다. */
export function areaTaskList(area, tasks){
  if (!area) return [];
  const list = toTaskArray(tasks).filter(t => {
    if (isMetaTask(t)) return false;
    if (isRetiredTabTask(area.id, t)) return false;
    const hay = ((t.title || '') + ' ' + (t.detail || '')).toLowerCase();
    return area.keywords.some(k => hay.includes(k));
  });
  return dedupeTasks(list);
}

/** 한 줄 요약 — 4개 상태 건수와 기준 건수만. 상세 항목은 만들지 않는다. */
export function taskStatusCounts(area, tasks){
  const counts = { '대기': 0, '진행중': 0, '보류': 0, '완료': 0 };
  const list = areaTaskList(area, tasks);
  for (const t of list) counts[t.status] = (counts[t.status] || 0) + 1;
  const basis = Array.isArray(tasks) ? tasks.length
    : (tasks && typeof tasks === 'object' ? Object.keys(tasks).length : 0);
  return { counts, basis, total: list.length };
}

/** 칩을 눌렀을 때 그 상태의 상세 — 최근 순. */
export function tasksByStatus(area, tasks, status){
  return areaTaskList(area, tasks)
    .filter(t => t.status === status)
    .sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0));
}

/** 상세 한 줄 표기 — 업무명 · 핵심 결과 · 날짜 */
export function taskLine(t){
  return {
    title: String(t.title || ''),
    result: firstLine(t.result || t.note || '', 60),
    date: mmdd(t.completedAt || t.updatedAt || t.at)
  };
}

/** 영역에 붙는 업무 — 담당 또는 주제어로만 고른다(메타 업무 제외). */
export function areaTasks(area, tasks){
  if (!area) return { active: [], done: [] };
  const list = areaTaskList(area, tasks);
  return {
    active: list.filter(t => t.status !== '완료'),
    done: list.filter(t => t.status === '완료' && (t.result || t.note))
      .sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt))
  };
}

/* ── /secure/dashboard ───────────────────────────────────── */
export function reviewsOf(dash){
  const d = dash && dash.reviews;
  if (!d || !Array.isArray(d.channels)) return null;
  return {
    store: d.store || '',
    dayLabel: d.dayLabel || '',
    source: d.source || '',
    channels: d.channels.map(c => ({
      name: c.name || '',
      count: c.count === null || c.count === undefined ? null : Number(c.count),
      avg: c.avg === null || c.avg === undefined ? null : Number(c.avg),
      total: c.total === null || c.total === undefined ? null : Number(c.total),
      totalCount: c.totalCount === null || c.totalCount === undefined ? null : Number(c.totalCount),
      unanswered: c.unanswered === null || c.unanswered === undefined ? null : Number(c.unanswered),
      note: c.note || ''
    })),
    overall: d.overall || {},
    avgNote: d.avgNote || ''
  };
}

export function keywordsOf(dash){
  if (!dash) return null;
  if (Array.isArray(dash.keywords) && dash.keywords.length) return { list: dash.keywords, updatedAt: dash.updatedAt || '' };
  const s = dash.s05;
  if (!s) return null;
  const radar = Array.isArray(s.radar) ? s.radar : [];
  const topics = Array.isArray(s.topics) ? s.topics : [];
  if (!radar.length && !topics.length && !s.thisWeek && !s.total) return null;
  return {
    title: s.title || '키워드', sub: s.sub || '', thisWeek: s.thisWeek, confirmed: s.confirmed, total: s.total,
    radar, topics, updatedAt: dash.updatedAt || ''
  };
}

export function shortsOf(dash){
  const d = dash && dash.shorts;
  if (!d || !Array.isArray(d.items)) return null;
  return { series: d.series || '', sub: d.sub || '', items: d.items, summary: d.summary || {}, updatedAt: dash.updatedAt || '' };
}

export function dashboardUpdatedAt(dash){
  const v = dash && dash.updatedAt;
  if (!v) return '';
  const ms = msOf(v);
  return ms ? kstDate(ms) : String(v);
}

/* ── /secure/weeklySchedules ─────────────────────────────── */
export function latestSchedule(val){
  if (!val || typeof val !== 'object') return null;
  const weeks = Object.keys(val).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  if (!weeks.length) return null;
  const week = weeks[weeks.length - 1];
  const o = val[week] || {};
  const stored = (Array.isArray(o.rows) ? o.rows : []).filter(r => r && r.name && Array.isArray(r.days));
  /* 여기서도 제외 대상은 보여 주지 않는다 — 예전 저장값에 남아 있어도 화면·집계에 안 나온다 */
  const rows = stored.filter(r => !isExcludedName(r.name) && !isExcludedName(r.section) && !isExcludedName(r.role))
    .map(r => ({
      name: String(r.name), role: r.role || '직원', hours: r.hours === undefined ? null : Number(r.hours),
      days: r.days.map(v => String(v || ''))
    }));
  if (!rows.length) return null;
  const counts = Array.isArray(o.counts) && o.counts.length === 7 && rows.length === stored.length ? o.counts
    : [0, 1, 2, 3, 4, 5, 6].map(i => rows.filter(r => shiftClass(r.days[i]) === 'work').length);
  return {
    week,
    weeks: weeks.length,
    events: Array.isArray(o.events) ? o.events.filter(Boolean).map(String) : [],
    rows,
    counts
  };
}
export const SHIFT_TEXT = { R: '휴무', Y: '휴무', G: '불가', O: '10:30–22:00' };
export function shiftLabel(v){ return SHIFT_TEXT[v] || String(v || '—'); }
export function shiftClass(v){
  if (['R', 'Y'].includes(v)) return 'off';
  if (v === 'G') return 'no';
  if (v === 'O' || /^\d{2}:\d{2}/.test(v)) return 'work';
  return '';
}
export function scheduleTodayIndex(week){
  if (!week) return -1;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const mon = mondayOf(today);
  if (mon !== week) return -1;
  const d = new Date(today + 'T12:00:00Z');
  return (d.getUTCDay() + 6) % 7;
}
export { short };
