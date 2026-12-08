/* ─────────────────────────────────────────────────────────────
   content/apptech.js — 콘텐츠 > 수익: 부수입·앱테크 현황 계산 (순수 함수)
   ─────────────────────────────────────────────────────────────
   대표님 지시(2026-12-08, 회의실 -mxehdmd7ceczz "콘텐츠관리 수익 에서 보자")
   · 부수입·앱테크 = 설문조사 패널 12곳 포인트 + 경품·퀴즈 응모 기록의 현황판.
   · 화면(DOM)·네트워크 없이 계산만 한다 → node --test 로 검증한다.
   · 원본: /secure/dashboard.revenue 는 읽기만 한다(기존 수익 표시 보존 · 쓰기 금지).
     화면에서 입력한 값은 /secure/content/appTech 에만 저장한다
     (blogPrepState · shortsState 와 같은 securePut 규칙).
   · 없는 값은 만들지 않는다: 포인트·출금 기준·점검일이 없으면 null 로 두고
     화면은 0/미입력으로 표시한다. 포인트→원 환율을 지어내지 않는다
     (원 환산 금액은 패널별로 직접 입력한 won 값만 더한다).
   ───────────────────────────────────────────────────────────── */

export const APPTECH_PATH = 'content/appTech';    /* ← /secure/content/appTech */
export const APPTECH_VERSION = '35';

/* 설문조사 패널 12곳 — 2026-12-08 대표님 지시에 적힌 순서 그대로.
   사이트 주소는 가입 추천 코드(referrer)를 뺀 기본 주소만 둔다
   — 이 사이트의 JS 는 누구나 내려받을 수 있어 추천 코드·초대 링크를 싣지 않는다. */
export const PANELS = [
  { id: 'gallup', name: '한국갤럽패널', url: 'https://panel.gallup.co.kr' },
  { id: 'heypoll', name: '헤이폴', url: 'https://www.heypoll.co.kr' },
  { id: 'kiwi', name: '키위서베이', url: 'https://kiwisurvey.kr' },
  { id: 'nown', name: '나우앤서베이', url: 'https://www.nownsurvey.com' },
  { id: 'tpanel', name: '티패널', url: 'https://www.tpanel.kr' },
  { id: 'queen', name: '패널퀸', url: 'http://www.panel-queen.com:7458' },
  { id: 'dooit', name: '두잇서베이', url: 'http://dooit.co.kr' },
  { id: 'embrain', name: '엠브레인 패널파워', url: 'https://www.panel.co.kr' },
  { id: 'rakuten', name: '라쿠텐 인사이트', url: 'https://member.insight.rakuten.kr' },
  { id: 'panelnow', name: '패널나우', url: 'https://www.panelnow.co.kr' },
  { id: 'hrc', name: '한국리서치', url: 'https://www.hrc-ms.com' },
  { id: 'rpanel', name: 'R패널', url: 'https://panel.randr.co.kr' }
];

/* 출금 수단 — 현금 계좌 우선, 상품권만 되는 곳은 네이버페이 포인트 */
export const PAYOUTS = ['현금 계좌', '네이버페이'];
/* 응모 상태 */
export const EVENT_STATUS = ['응모완료', '당첨', '미당첨', '제외'];
/* 포인트 단위 — 패널마다 P 또는 원 */
export const UNITS = ['P', '원'];

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (v == null ? '' : String(v)).trim();
const num = v => {
  if (v == null || v === '') return null;
  const s = String(v).replace(/[,\s원P]/g, '');
  if (!s || !isFinite(Number(s))) return null;
  const n = Number(s);
  return n < 0 ? null : n;
};
const bool = v => v === true;

/* RTDB 키에 쓸 수 없는 문자만 바꾼다(. # $ [ ] /) */
export function safeStateId(key){
  return str(key).replace(/[.#$\[\]/]/g, '_').slice(0, 80) || 'item';
}

/* 오늘(KST) — YYYY-MM-DD */
export function kstToday(now = new Date()){
  try { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(now)); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
}

/** 날짜 표기 검사 — YYYY-MM-DD 만 받는다(빈 값은 허용: 선택 항목). */
export function dateOk(v){
  const s = str(v);
  if (!s) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return isFinite(t);
}

/** 달성률(%) — 기준이 없으면 null(0%로 만들지 않는다). 100 초과는 그대로 두고 막대만 100에서 멈춘다. */
export function pctOf(points, threshold){
  const p = num(points), t = num(threshold);
  if (p === null || t === null || t <= 0) return null;
  return Math.round(p / t * 100);
}
export function barWidth(pct){
  if (pct === null) return 0;
  return Math.max(0, Math.min(100, pct));
}

/* ── 패널 ──────────────────────────────────────────────────── */

const payoutOf = v => {
  const s = str(v);
  if (!s) return '';
  if (PAYOUTS.includes(s)) return s;
  if (/계좌|현금|bank/i.test(s)) return '현금 계좌';
  if (/네이버|naver/i.test(s)) return '네이버페이';
  return '';
};

export function normalizePanel(rec){
  const r = isObj(rec) ? rec : {};
  const unit = UNITS.includes(str(r.unit)) ? str(r.unit) : 'P';
  const payout = payoutOf(r.payout);
  return {
    points: num(r.points),
    threshold: num(r.threshold),
    unit,
    payout,
    checkedAt: dateOk(r.checkedAt) ? str(r.checkedAt) : '',
    won: num(r.won),
    paused: bool(r.paused),
    note: str(r.note),
    updatedAt: str(r.updatedAt),
    updatedBy: str(r.updatedBy)
  };
}

/** 패널 12곳 행 — 저장 값이 없으면 0/미입력(가짜 수치 없음). */
export function panelRows(stateVal){
  const panels = isObj(stateVal) && isObj(stateVal.panels) ? stateVal.panels : {};
  return PANELS.map(p => {
    const raw = panels[p.id];
    const rec = normalizePanel(raw);
    const exists = isObj(raw);
    const pct = pctOf(rec.points, rec.threshold);
    return {
      id: p.id,
      name: p.name,
      url: p.url,
      exists,                                  /* 이 패널에 기록이 있는가 */
      points: rec.points,
      threshold: rec.threshold,
      unit: rec.unit,
      payout: rec.payout,
      checkedAt: rec.checkedAt,
      won: rec.won,
      paused: rec.paused,
      note: rec.note,
      pct,
      bar: barWidth(pct),
      ready: pct !== null && pct >= 100,
      operating: exists && !rec.paused,
      updatedAt: rec.updatedAt,
      updatedBy: rec.updatedBy,
      record: exists ? rec : null
    };
  });
}

/** 패널 저장 레코드 — 넘긴 값만 덮어쓰고 이전 값은 남긴다. */
export function panelRecord(prev, patch, { by = '', now = new Date().toISOString() } = {}){
  const p = normalizePanel(prev);
  const n = isObj(patch) ? patch : {};
  const rec = { ...p };
  if (n.points !== undefined) rec.points = num(n.points);
  if (n.threshold !== undefined) rec.threshold = num(n.threshold);
  if (n.unit !== undefined) rec.unit = UNITS.includes(str(n.unit)) ? str(n.unit) : 'P';
  if (n.payout !== undefined) rec.payout = payoutOf(n.payout);
  if (n.checkedAt !== undefined) rec.checkedAt = dateOk(n.checkedAt) ? str(n.checkedAt) : '';
  if (n.won !== undefined) rec.won = num(n.won);
  if (n.paused !== undefined) rec.paused = !!n.paused;
  if (n.note !== undefined) rec.note = str(n.note);
  rec.updatedAt = now;
  rec.updatedBy = str(by);
  return rec;
}

/* ── 응모 이벤트 ───────────────────────────────────────────── */

export function normalizeEvent(rec){
  const r = isObj(rec) ? rec : {};
  const status = EVENT_STATUS.includes(str(r.status)) ? str(r.status) : '응모완료';
  return {
    name: str(r.name),
    host: str(r.host),
    appliedAt: dateOk(r.appliedAt) ? str(r.appliedAt) : '',
    announceAt: dateOk(r.announceAt) ? str(r.announceAt) : '',
    status,
    url: str(r.url),
    note: str(r.note),
    updatedAt: str(r.updatedAt),
    updatedBy: str(r.updatedBy)
  };
}

export function normalizeEventMap(val){
  const out = {};
  if (!isObj(val)) return out;
  for (const [k, raw] of Object.entries(val)){
    if (!isObj(raw)) continue;
    const ev = normalizeEvent(raw);
    if (!ev.name) continue;
    out[k] = ev;
  }
  return out;
}

/** 이벤트 키 — 응모일 + 이름. 같은 날 같은 이름은 한 건으로 본다(중복 응모 방지). */
export function eventKey(ev){
  const e = normalizeEvent(ev);
  const day = e.appliedAt.replace(/-/g, '') || 'nodate';
  return 'ev_' + day + '_' + safeStateId(e.name).slice(0, 32);
}

export function eventRecord(prev, patch, { by = '', now = new Date().toISOString() } = {}){
  const p = normalizeEvent(prev);
  const n = isObj(patch) ? patch : {};
  const rec = { ...p };
  if (n.name !== undefined) rec.name = str(n.name);
  if (n.host !== undefined) rec.host = str(n.host);
  if (n.appliedAt !== undefined) rec.appliedAt = dateOk(n.appliedAt) ? str(n.appliedAt) : '';
  if (n.announceAt !== undefined) rec.announceAt = dateOk(n.announceAt) ? str(n.announceAt) : '';
  if (n.status !== undefined) rec.status = EVENT_STATUS.includes(str(n.status)) ? str(n.status) : '응모완료';
  if (n.url !== undefined) rec.url = str(n.url);
  if (n.note !== undefined) rec.note = str(n.note);
  rec.updatedAt = now;
  rec.updatedBy = str(by);
  return rec;
}

/** 이벤트 입력 검사 — 이름·응모일 필수, 상태는 정해진 4가지. */
export function validateEvent(input = {}){
  const v = normalizeEvent(input);
  const errors = {};
  if (!v.name) errors.name = '이벤트명을 입력해 주세요';
  if (!v.appliedAt) errors.appliedAt = '응모일을 입력해 주세요 (YYYY-MM-DD)';
  if (str(input.appliedAt) && !dateOk(input.appliedAt)) errors.appliedAt = '응모일은 YYYY-MM-DD 형식으로 입력해 주세요';
  if (str(input.announceAt) && !dateOk(input.announceAt)) errors.announceAt = '발표일은 YYYY-MM-DD 형식으로 입력해 주세요';
  if (str(input.status) && !EVENT_STATUS.includes(str(input.status))) errors.status = '상태는 ' + EVENT_STATUS.join('·') + ' 중 하나입니다';
  if (str(input.url) && !/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(str(input.url))) errors.url = 'http(s) 주소를 입력해 주세요';
  return { ok: Object.keys(errors).length === 0, errors, value: v };
}

/** 이벤트 목록 — 최근 응모일 순. today 를 주면 오늘 응모(제외 아님) 건수를 함께 센다. */
export function eventRows(stateVal, { today = '' } = {}){
  const map = normalizeEventMap(isObj(stateVal) ? stateVal.events : null);
  const list = Object.entries(map).map(([key, ev]) => ({ key, ...ev, today: !!today && ev.appliedAt === today }));
  list.sort((a, b) => (a.appliedAt === b.appliedAt ? (a.name < b.name ? -1 : 1) : (a.appliedAt < b.appliedAt ? 1 : -1)));
  const todayList = list.filter(e => e.today);
  return {
    list,
    todayList,
    todayCount: todayList.filter(e => e.status !== '제외').length,
    excludedToday: todayList.filter(e => e.status === '제외').length
  };
}

/* ── 전체 요약 ─────────────────────────────────────────────── */

export function normalizeTotals(val){
  const v = isObj(val) ? val : {};
  return {
    won: num(v.won),            /* 누적 출금·수익(원) — 직접 입력 */
    goalWon: num(v.goalWon),    /* 목표(원) — 직접 입력 */
    updatedAt: str(v.updatedAt),
    updatedBy: str(v.updatedBy)
  };
}

export function totalsRecord(prev, patch, { by = '', now = new Date().toISOString() } = {}){
  const p = normalizeTotals(prev);
  const n = isObj(patch) ? patch : {};
  const rec = { ...p };
  if (n.won !== undefined) rec.won = num(n.won);
  if (n.goalWon !== undefined) rec.goalWon = num(n.goalWon);
  rec.updatedAt = now;
  rec.updatedBy = str(by);
  return rec;
}

/** 전체 정규화 — 저장 값 전체를 화면이 쓰는 모양으로. */
export function normalizeAppTech(val){
  const v = isObj(val) ? val : {};
  const panels = {};
  if (isObj(v.panels)){
    for (const [k, raw] of Object.entries(v.panels)){
      if (!isObj(raw)) continue;
      const rec = normalizePanel(raw);
      const empty = rec.points === null && rec.threshold === null && !rec.checkedAt && !rec.payout && !rec.note && !rec.paused;
      if (!empty) panels[k] = rec;
    }
  }
  return {
    panels,
    events: normalizeEventMap(v.events),
    totals: normalizeTotals(v.totals),
    updatedAt: str(v.updatedAt),
    updatedBy: str(v.updatedBy)
  };
}

/**
 * 상단 요약
 *  · totalWon: 직접 입력한 누적 출금·수익(원) — 없으면 null
 *  · pointsP / pointsWonUnit: 단위별 보유 합(P · 원) — 단위를 섞지 않는다
 *  · withdrawWon: 출금 기준을 넘긴 패널의 직접 입력 원 환산 금액 합(없으면 null)
 *  · goalWon / goalPct: 목표와 달성률(목표 미입력이면 null)
 *  · todayCount: 오늘 응모(제외 아님) 건수
 *  · operating: 기록이 있고 중지하지 않은 패널 수
 */
export function summarize(stateVal, { today = '' } = {}){
  const st = normalizeAppTech(stateVal);
  const rows = panelRows(st);
  let pointsP = 0, pointsPAny = false, pointsWonUnit = 0, pointsWonAny = false;
  let withdrawWon = 0, withdrawWonAny = false;
  for (const r of rows){
    if (r.points !== null){
      if (r.unit === '원'){ pointsWonUnit += r.points; pointsWonAny = true; }
      else { pointsP += r.points; pointsPAny = true; }
    }
    if (r.ready && r.won !== null){ withdrawWon += r.won; withdrawWonAny = true; }
  }
  const ready = rows.filter(r => r.ready);
  const ev = eventRows(st, { today });
  const goalWon = st.totals.goalWon;
  const totalWon = st.totals.won;
  const goalPct = goalWon && goalWon > 0 && totalWon !== null ? Math.round(totalWon / goalWon * 100) : null;
  return {
    totalWon, pointsP: pointsPAny ? pointsP : null, pointsWonUnit: pointsWonAny ? pointsWonUnit : null,
    withdrawWon: withdrawWonAny ? withdrawWon : null,
    readyCount: ready.length, readyPointsP: ready.filter(r => r.unit !== '원').reduce((n, r) => n + (r.points || 0), 0),
    goalWon: goalWon === null ? null : goalWon, goalPct,
    todayCount: ev.todayCount, excludedToday: ev.excludedToday,
    operating: rows.filter(r => r.operating).length,
    panelCount: rows.length,
    recorded: rows.filter(r => r.exists).length,
    missingThreshold: rows.filter(r => r.exists && r.threshold === null).length
  };
}

/* ── 기존 콘텐츠 수익 보존(/secure/dashboard.revenue) ───────── */

const META_KEYS = ['updatedAt', 'updatedBy', 'basis', 'note', 'source', 'title', 'sub'];
const numText = v => {
  if (v == null || v === '') return null;
  const s = String(v).replace(/[,\s]/g, '');
  if (!isFinite(Number(s))) return null;
  return Number(s);
};

/**
 * 기존 수익 원본을 화면 표시용으로만 뽑는다 — 값을 계산·환산·추정하지 않는다.
 * 받는 모양(어느 쪽이든 그대로 표시):
 *   dashboard.revenue = [ {month, channel, amount}, … ]
 *   dashboard.revenue = { items:[…], updatedAt }
 *   dashboard.revenue = { 이번달: 120000, 지난달: 98000 }
 *   dashboard.revenue = 120000
 *   dashboard.content.revenue = …
 * 반환: { has, updatedAt, items:[{label,channel,amount,amountNum}], rows:[{k,v}], total, totalLabel }
 */
export function revenueOf(dash){
  const d = isObj(dash) ? dash : {};
  let src = d.revenue;
  if (src == null && isObj(d.content)) src = d.content.revenue;
  if (src == null) src = d.contentRevenue;
  if (src == null) return { has: false, updatedAt: '', items: [], rows: [], total: null, totalLabel: '' };

  const updatedAt = str(isObj(src) ? (src.updatedAt || d.updatedAt) : d.updatedAt);
  let rawItems = null;
  if (Array.isArray(src)) rawItems = src;
  else if (isObj(src) && Array.isArray(src.items)) rawItems = src.items;

  if (rawItems){
    const items = rawItems.filter(isObj).map(it => {
      const amountNum = numText(it.amount != null ? it.amount : (it.value != null ? it.value : it.수익));
      const label = str(it.month || it.date || it.period || it.label);
      return {
        label,
        channel: str(it.channel || it.src || it.source || it.채널),
        amount: str(it.amount != null ? it.amount : (it.value != null ? it.value : it.수익)),
        amountNum
      };
    });
    const allNum = items.length > 0 && items.every(x => x.amountNum !== null);
    return {
      has: items.length > 0 || rawItems.length > 0,
      updatedAt, items, rows: [],
      total: allNum ? items.reduce((n, x) => n + x.amountNum, 0) : null,
      totalLabel: allNum ? '합계(원본 값 그대로 더함)' : ''
    };
  }

  if (isObj(src)){
    const rows = Object.entries(src)
      .filter(([k, v]) => !META_KEYS.includes(k) && !isObj(v) && !Array.isArray(v))
      .map(([k, v]) => ({ k, v: str(v) }));
    return { has: rows.length > 0, updatedAt, items: [], rows, total: null, totalLabel: '' };
  }

  if (src !== '' && numText(src) !== null){
    return { has: true, updatedAt, items: [], rows: [{ k: '수익', v: str(src) }], total: null, totalLabel: '' };
  }
  return { has: false, updatedAt: '', items: [], rows: [], total: null, totalLabel: '' };
}
