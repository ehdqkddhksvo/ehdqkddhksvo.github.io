/* ─────────────────────────────────────────────────────────────
   data/office.js — 실제 데이터 해석 (계산·추정 없음)
   ─────────────────────────────────────────────────────────────
   · 업무(/office/tasks): 화면에 필요한 만큼만 최근 순으로 읽는다(orderBy at, limit).
   · 리뷰·키워드·숏폼(/secure/dashboard): 있는 필드만 그대로 보여준다.
   · 근무표(/secure/weeklySchedules): 주 시작일 키 중 최신 1주.
   · 값이 없으면 null → 화면은 '미연동' 또는 '빈 상태'. 만들어 넣지 않는다.
   ───────────────────────────────────────────────────────────── */
import { msOf, normStatus, progressOf, firstLine, short, kstDate, mondayOf, shiftDate } from '../core/format.js';

export const TASK_WINDOW = { briefing: 20, area: 60 };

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

/* 업무 → 영역 추정: 화면 이동에만 쓴다(데이터 가공 아님). */
const AREA_WORDS = [
  ['store', ['매출', '리뷰', '배민', '요기요', '도미노', '정산', '메뉴', '푸드코스트', '손익']],
  ['people', ['근무', '급여', '연차', '상여', '보건증', '교육', '채용', '직원', '인사']],
  ['content', ['블로그', '원고', '키워드', '쇼츠', '숏폼', '릴스', '영상', '발행', '콘텐츠', '호기']],
  ['asset', ['계좌', '카드', '세금', '투자', '자산', '가계부']],
  ['life', ['여행', '가족', '건강', '오사카', '만다라트', '비발디', '생활']],
  ['biz', ['사업', '시장', '조사', '아이디어', '검증', '실험', '신규', '부업']]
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

/* 매장 하위 탭이 매출·순익·리뷰 3개로 줄면서 비용·재고·단체주문 탭은 화면에서 사라졌다.
   그 탭에 속한 업무가 매장 '관련 업무 결과'에 남아 보이지 않도록 매장에서만 제목으로 거른다.
   화면 필터일 뿐 — /office/tasks 원본과 다른 5개 영역은 건드리지 않는다.
   (본문(detail)까지 보면 '매출 정산 중 재고 확인' 같은 실제 매장 업무가 같이 빠지므로 제목만 본다) */
export const STORE_REMOVED_WORDS = ['비용', '재고', '단체주문'];
const STORE_REMOVED_RE = /(비용|재고|단체\s*주문)/;
export function isRemovedTabTask(areaId, task){
  if (areaId !== 'store' || !task) return false;
  return STORE_REMOVED_RE.test(task.title || '');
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

/** 영역에 붙는 업무 — 담당 또는 주제어로만 고른다(메타 업무 제외). */
export function areaTasks(area, tasks){
  if (!area) return { active: [], done: [] };
  /* 담당자만으로 묶으면 개인 업무까지 딸려 온다 — 영역 주제어가 제목·내용에 있을 때만 붙인다.
     관리센터 자체 업무(메타 업무)는 어느 영역에도 붙이지 않는다. */
  const list = (tasks || []).filter(t => {
    if (isMetaTask(t)) return false;
    if (isRemovedTabTask(area.id, t)) return false;
    const hay = ((t.title || '') + ' ' + (t.detail || '')).toLowerCase();
    return area.keywords.some(k => hay.includes(k));
  });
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
  const rows = (Array.isArray(o.rows) ? o.rows : []).filter(r => r && r.name && Array.isArray(r.days));
  if (!rows.length) return null;
  return {
    week,
    weeks: weeks.length,
    events: Array.isArray(o.events) ? o.events.filter(Boolean).map(String) : [],
    rows: rows.map(r => ({
      name: String(r.name), role: r.role || '직원', hours: r.hours === undefined ? null : Number(r.hours),
      days: r.days.map(v => String(v || ''))
    })),
    counts: Array.isArray(o.counts) ? o.counts : []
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
