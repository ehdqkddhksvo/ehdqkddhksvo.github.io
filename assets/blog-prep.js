/* ─────────────────────────────────────────────────────────────
   관리센터 · 블로그 발행 준비 — 순수 규칙 모듈 (Issue #5 · #7430872253 / #7430885961)
   ─────────────────────────────────────────────────────────────
   이 파일은 DOM·Firebase·네트워크에 의존하지 않는다. 원고 목록을 받아
   ① 기발행 자동 제외 ② 중복 원고 ID 병합 ③ 이미지 누락 '준비 중' 구분
   ④ 복사 payload ⑤ 6장 파일명 ⑥ 순수 JS ZIP 바이트 를 만든다.
   Node 테스트(tests/blog-prep.test.mjs)가 같은 파일을 그대로 import 한다.

   데이터 계약(콘텐츠관리 Google Sheets → Apps Script Web App JSON)
     { updatedAt: '2026-12-05T15:20:00+09:00',
       header: ['원고ID','날짜','제목','본문','해시태그','검수 상태','발행 상태','발행 URL','발행 완료','대표이미지','이미지1'..'이미지5'],
       rows: [ [...], [...] ] }        ← 시트를 그대로 넘기는 형식
     또는 { updatedAt, items: [ {원고ID, 제목, 본문, ...}, ... ] }
   헤더 이름은 아래 FIELD_ALIASES 별칭으로 흡수한다. 값은 전부 문자열로 본다.
   ───────────────────────────────────────────────────────────── */

export const BLOG_PREP_VERSION = '45';
export const NAVER_BLOG_URL = 'https://blog.naver.com/';
export const IMAGE_SLOTS = ['00', '01', '02', '03', '04', '05'];

/* 화면 상태 — published 만 기본 목록에서 빠진다. unclear 는 '임의 완료 처리' 없이 별도 표시. */
export const ST = {
  READY: 'ready',          /* 미발행 + 검수 완료 + 이미지 6장 → 기본 표시 */
  RESERVED: 'reserved',    /* 대표님이 화면에서 '예약저장'으로 체크 → 목록에 남기고 상태만 표시 */
  PREPARING: 'preparing',  /* 미발행 + 검수 완료지만 이미지/본문 누락 → '준비 중' */
  PUBLISHED: 'published',  /* 발행 완료(상태·URL·대표 체크·화면 체크) → 기본 제외, 기록 유지 */
  UNREVIEWED: 'unreviewed',/* 발행 상태는 미발행이지만 검수 완료가 아님 → 기본 제외 */
  UNCLEAR: 'unclear'       /* 근거가 서로 어긋나거나 발행 상태가 비어 있음 → 완료로 단정하지 않음 */
};
export const ST_LABEL = {
  ready: '발행 준비',
  reserved: '예약저장',
  preparing: '준비 중',
  published: '발행 완료',
  unreviewed: '검수 전',
  unclear: '확인 필요'
};

/* ── 대표님 화면 체크 (v23 · 발행완료 / 예약저장 / 숨기기) ─────────────
   시트 원본은 읽기 전용 그대로 두고, 대표님이 화면에서 남긴 표시만
   RTDB `/secure/blogPrepState/{safeId}` 또는 이 브라우저 저장소에 둔다.
   상태 값은 두 가지뿐이며 서로 배타적이고, 같은 값을 다시 누르면 해제('')된다. */
export const PREP_MARK = { DONE: '발행완료', RESERVED: '예약저장', NONE: '' };
export const PREP_STATE_PATH = 'secure/blogPrepState';
export const PREP_MARK_LABEL = { '발행완료': '발행완료', '예약저장': '예약저장', '': '미체크' };

/* RTDB 키에는 . # $ [ ] / 와 제어문자를 쓸 수 없다 — 원고 ID 를 그대로 키로 쓰지 않는다. */
export function safeStateId(key){
  const s = String(key == null ? '' : key).trim();
  if (!s) return 'row';
  let out = encodeURIComponent(s).replace(/[.!~*'()]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  if (out.length > 200) out = out.slice(0, 200);
  return out || 'row';
}

export function blankPrepMark(id){
  return { id: String(id || ''), status: '', hidden: false, updatedAt: '', updatedBy: '' };
}

/* 저장된 1건 → 표준 레코드 (모르는 status 는 버린다) */
export function normalizePrepMark(raw, fallbackId){
  if (!raw || typeof raw !== 'object') return null;
  const id = clean(raw.id || fallbackId || '');
  const status = raw.status === PREP_MARK.DONE || raw.status === PREP_MARK.RESERVED ? raw.status : '';
  const hidden = raw.hidden === true || keyOf(raw.hidden) === 'true';
  if (!id && !status && !hidden) return null;
  return { id, status, hidden, updatedAt: clean(raw.updatedAt || ''), updatedBy: clean(raw.updatedBy || '') };
}

/** 저장본(객체 맵 또는 배열) → Map(itemKey → mark) */
export function normalizePrepState(raw){
  const out = new Map();
  if (!raw) return out;
  if (Array.isArray(raw)) {
    raw.forEach(rec => {
      const m = normalizePrepMark(rec);
      if (m && m.id) out.set(m.id, m);
    });
    return out;
  }
  if (typeof raw !== 'object') return out;
  Object.keys(raw).forEach(k => {
    const m = normalizePrepMark(raw[k], k);
    if (m) out.set(m.id || k, m);
  });
  return out;
}

/** Map → 저장용 객체(safeId 키) */
export function prepStateObject(marks){
  const out = {};
  const m = marks instanceof Map ? marks : normalizePrepState(marks);
  m.forEach((rec, key) => { out[safeStateId(key)] = { ...blankPrepMark(rec.id || key), ...rec }; });
  return out;
}

/* 같은 값을 다시 누르면 해제 · 다른 값은 갈아탄다(상호 배타) */
export function nextMarkStatus(current, clicked){
  const v = String(clicked || '');
  if (v !== PREP_MARK.DONE && v !== PREP_MARK.RESERVED) return '';
  return String(current || '') === v ? '' : v;
}

/* 화면에서 본 상태 — 화면 체크가 시트 판정보다 우선한다 */
export function prepViewState(item, mark){
  const status = mark && mark.status;
  if (status === PREP_MARK.DONE) return ST.PUBLISHED;
  if (status === PREP_MARK.RESERVED) return ST.RESERVED;
  return (item && item.state) || ST.UNCLEAR;
}

/* 목록 순서 — 준비 → 예약저장 → 준비 중 → 발행 완료 → 그 밖 */
export const PREP_RANK = { ready: 0, reserved: 1, preparing: 2, published: 3, unreviewed: 4, unclear: 5 };

/**
 * 화면 목록 — 필터와 정렬을 한 곳에서 계산한다(순수 · DOM 없음).
 *  · 기본: 발행 준비 + 예약저장 + 준비 중
 *  · onlyReserved: 예약저장을 직접 누른 원고만(잘못 누른 것을 찾아 해제하는 보기)
 *  · showPublished / showOthers / showHidden: 각각 토글로만 포함
 */
export function filterPrepItems(items, marks, opts = {}){
  const showPublished = !!opts.showPublished;
  const showOthers = !!opts.showOthers;
  const showHidden = !!opts.showHidden;
  const onlyReserved = !!opts.onlyReserved;
  return applyPrepState(items, marks).filter(it => {
    if (it.hidden && !showHidden) return false;
    const st = it.viewState;
    if (onlyReserved) return st === ST.RESERVED;
    if (st === ST.PUBLISHED) return showPublished;
    if (st === ST.UNREVIEWED || st === ST.UNCLEAR) return showOthers;
    return st === ST.READY || st === ST.RESERVED || st === ST.PREPARING;
  }).sort((a, b) => (PREP_RANK[a.viewState] - PREP_RANK[b.viewState])
    || String(b.date || '').localeCompare(String(a.date || ''))
    || String(a.title || '').localeCompare(String(b.title || ''), 'ko'));
}

/** 원고 목록 + 저장본 → 화면 목록(불변 · 원본 items 는 건드리지 않는다) */
export function applyPrepState(items, marks){
  const m = marks instanceof Map ? marks : normalizePrepState(marks);
  return (items || []).map(it => {
    const rec = m.get(it.key) || blankPrepMark(it.id || it.key);
    return { ...it, mark: rec, hidden: !!rec.hidden, viewState: prepViewState(it, rec) };
  });
}

/** 화면 카운터 — 화면 체크 반영(원고 삭제 없음) */
export function summarizePrep(items){
  const c = { total: 0, ready: 0, reserved: 0, preparing: 0, published: 0, other: 0, hidden: 0 };
  (items || []).forEach(it => {
    c.total++;
    const st = it.viewState || it.state;
    if (st === ST.READY) c.ready++;
    else if (st === ST.RESERVED) c.reserved++;
    else if (st === ST.PREPARING) c.preparing++;
    else if (st === ST.PUBLISHED) c.published++;
    else c.other++;
    if (it.mark && it.mark.hidden) c.hidden++;
  });
  return c;
}

/* Apps Script doPost 로 보낼 본문 — 시트 `콘텐츠관리` 행에 상태를 남기는 훅 */
export function statusPostBody({ id, rowIndex, status, hidden, updatedAt }){
  const row = (rowIndex == null || rowIndex === '') ? null : Number(rowIndex);
  return JSON.stringify({
    action: 'updateBlogStatus',
    id: String(id == null ? '' : id),
    rowIndex: Number.isFinite(row) ? row : null,
    status: String(status == null ? '' : status),
    hidden: !!hidden,
    updatedAt: String(updatedAt == null ? '' : updatedAt)
  });
}

/* ── 헤더 별칭 (시트 표기가 바뀌어도 같은 열로 본다) ── */
export const FIELD_ALIASES = {
  id: ['원고id', '원고 id', '원고아이디', '고유id', '고유 id', 'id', '글id', 'articleid', 'postid'],
  date: ['날짜', '작성일', '작성 날짜', '원고날짜', '원고 날짜', '발행예정일', 'date', 'created'],
  title: ['제목', '원고명', '원고제목', '제목(원고명)', 'title'],
  body: ['본문', '본문전체', '본문 전체', '본문(전체)', '내용', 'body'],
  hashtags: ['해시태그', '해시태그(태그)', '태그', 'hashtags', 'tags'],
  review: ['검수 상태', '검수상태', '검수', '검수결과', 'review', 'reviewstatus'],
  status: ['발행 상태', '발행상태', '발행여부', '게시 상태', '게시상태', 'status', 'publishstatus'],
  url: ['발행 url', '발행url', '발행 링크', '발행링크', '네이버 url', '네이버url', 'blogurl', 'url'],
  check: ['발행 완료', '발행완료', '발행 완료 체크', '대표 발행 완료', '대표발행완료', '대표 체크', '완료 체크', 'published', 'publishedcheck'],
  images: ['이미지', '이미지url', '이미지 url', '이미지목록', 'images', 'imageurls']
};

const IMG_HEADER = [
  ['대표이미지', '대표 이미지', '대표이미지url', '대표 이미지 url', 'image00', '이미지00', '이미지 00'],
  ['이미지1', '이미지 1', '본문이미지1', '본문 이미지 1', 'image01', '이미지01', '이미지 01'],
  ['이미지2', '이미지 2', '본문이미지2', '본문 이미지 2', 'image02', '이미지02', '이미지 02'],
  ['이미지3', '이미지 3', '본문이미지3', '본문 이미지 3', 'image03', '이미지03', '이미지 03'],
  ['이미지4', '이미지 4', '본문이미지4', '본문 이미지 4', 'image04', '이미지04', '이미지 04'],
  ['이미지5', '이미지 5', '본문이미지5', '본문 이미지 5', 'image05', '이미지05', '이미지 05']
];

/* ── 상태 표기 사전 ─────────────────────────────────────────
   콘텐츠관리 시트는 발행 상태 칸에 '미발행'만 쓰지 않는다. 실제로는 원고 단계 표기
   (`원고작성` → `원고준비` → `원고완료`/`작성완료`)와 발행 직전 표기(`발행대기`)가 섞여 들어온다.
   이 표기가 사전에 없으면 발행 여부를 단정하지 못해(ST.UNCLEAR) 기본 목록 밖으로 밀리므로,
   미발행 계열로 분명히 읽어 원고가 화면에서 사라지지 않게 한다(2026-12-13 대표님 지시 -mxlwtc8hcg0d4).
   · 모르는 표기는 여전히 null — 발행/미발행 어느 쪽으로도 단정하지 않는다(기존 계약 유지). */
export const PUB_STATUS = ['발행완료', '발행 완료', '발행됨', '게시완료', '게시 완료', '공개완료', 'posted', 'published', 'live', 'done'];
export const UNPUB_STATUS = ['미발행', '발행전', '발행 전', '미게시', '발행예정', '발행 예정', '작성중', '작성 중', '초안', 'draft', 'unpublished', 'none', 'no',
  /* 원고 단계 표기 — 미발행이 분명하다 */
  '원고준비', '원고 준비', '원고작성', '원고 작성', '원고완료', '원고 완료', '작성완료', '작성 완료',
  /* 발행 직전 표기 — 아직 발행되지 않았다 */
  '발행대기', '발행 대기'];
/* 검수 칸 표기 — 통과로 보는 것만. '원고작성'(작성 중)은 넣지 않는다: 검수 전 원고를
   '발행 준비'로 끌어올리면 검수 안 된 원고를 발행대에 세우는 셈이 된다. */
export const REVIEW_OK = ['검수완료', '검수 완료', '검수통과', '검수 통과', '승인', '대표승인', '대표 승인', '확인완료', '확인 완료', 'ok', 'approved', 'done',
  '원고준비', '원고 준비', '원고완료', '원고 완료'];

const clean = v => String(v == null ? '' : v).replace(/\uFEFF/g, '').trim();
const keyOf = v => clean(v).toLowerCase().replace(/\s+/g, ' ');

/* ── 원고 1행 → 표준 레코드 ─────────────────────────────── */
export function normalizeRecord(row, header) {
  if (row == null) return null;
  let src = row;
  if (Array.isArray(row)) {
    src = {};
    (header || []).forEach((h, i) => { src[String(h)] = row[i]; });
  }
  const rec = { raw: src, images: [], extra: {} };
  const used = new Set();
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const k of Object.keys(src)) {
      if (used.has(k)) continue;
      if (aliases.includes(keyOf(k))) { rec[field] = clean(src[k]); used.add(k); break; }
    }
    if (rec[field] == null) rec[field] = '';
  }
  /* 이미지 — 목록 열 우선, 없으면 슬롯 열 00~05 */
  const imgList = [];
  if (rec.images) {
    const raw = rec.images;
    let list = [];
    if (Array.isArray(raw)) list = raw;
    else {
      const s = clean(raw);
      if (s.startsWith('[')) { try { list = JSON.parse(s); } catch (e) { list = []; } }
      else list = s.split(/\s*[,\n|]\s*/);
    }
    list.forEach(v => {
      const o = (v && typeof v === 'object') ? v : { url: clean(v) };
      const url = clean(o.url || o.src || o.href || o['링크'] || '');
      if (url) imgList.push({ url, name: clean(o.name || o.filename || o['파일명'] || '') });
    });
  }
  IMG_HEADER.forEach((aliases, idx) => {
    if (imgList[idx]) return;
    for (const k of Object.keys(src)) {
      if (aliases.includes(keyOf(k))) {
        const url = clean(src[k]);
        if (url) imgList[idx] = { url, name: '' };
        break;
      }
    }
  });
  rec.images = IMAGE_SLOTS.map((slot, i) => imgList[i] ? { slot, ...imgList[i] } : { slot, url: '', name: '' });
  /* 표기하지 않은 여분 열은 버리지 않고 남긴다(디버그·보고용) */
  Object.keys(src).forEach(k => { if (!used.has(k)) rec.extra[k] = clean(src[k]); });
  rec.id = rec.id || '';
  rec.title = rec.title || '';
  rec.body = String(rec.body || '').replace(/\r\n?/g, '\n');
  rec.hashtags = parseTags(rec.hashtags);
  rec.date = normDate(rec.date);
  rec.statusNorm = normPublishStatus(rec.status);
  rec.reviewOk = REVIEW_OK.includes(keyOf(rec.review)) || REVIEW_OK.includes(keyOf(rec.review).replace(/\s+/g, ''));
  rec.checkTrue = isTrue(rec.check);
  rec.checkFalse = isFalse(rec.check);
  rec.url = clean(rec.url);
  return rec;
}

export function parseTags(v) {
  if (Array.isArray(v)) return v.map(t => clean(t).replace(/^#+/, '')).filter(Boolean);
  return clean(v).split(/[\s,]+/).map(t => t.replace(/^#+/, '')).filter(Boolean);
}

export function normDate(v) {
  const s = clean(v);
  if (!s) return '';
  let m = s.match(/(\d{4})[-.\/년]\s*(\d{1,2})[-.\/월]\s*(\d{1,2})/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-.\/](\d{1,2})$/);   /* 12.05 → 올해로 보정하지 않고 그대로 둔다 */
  if (m) return `${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  return s;
}

function normPublishStatus(v) {
  const s = keyOf(v);
  if (!s) return null;                       /* 비어 있음 = 미기록 */
  if (PUB_STATUS.includes(s)) return true;
  if (UNPUB_STATUS.includes(s)) return false;
  return null;                               /* 모르는 표기 = 단정하지 않음 */
}

export function isTrue(v) {
  const s = keyOf(v);
  return ['true', 'y', 'yes', 'o', '체크', '완료', '1', '✓', '✔', '☑'].includes(s);
}
export function isFalse(v) {
  const s = keyOf(v);
  return ['false', 'n', 'no', 'x', '-', '0', '', '미완료', '미체크'].includes(s);
}

/* ── 상태 판정 ───────────────────────────────────────────
   근거가 서로 어긋나면(예: 발행 URL은 있는데 상태는 '미발행') 완료로 단정하지 않고
   '확인 필요'로 남긴다. 시트에 되쓰지 않는다(읽기 전용). */
export function classify(rec) {
  const reasons = [];
  const urlPresent = !!rec.url;
  const byStatus = rec.statusNorm === true;
  const byCheck = rec.checkTrue === true;
  const conflict = (urlPresent && rec.statusNorm === false) || (byCheck && rec.statusNorm === false);

  if (conflict) {
    reasons.push(urlPresent && rec.statusNorm === false ? '발행 URL은 있으나 상태가 미발행' : '대표 완료 체크는 있으나 상태가 미발행');
    return { state: ST.UNCLEAR, reasons, published: false, notPublished: false };
  }
  if (byStatus) { reasons.push('발행 상태: ' + rec.status); return { state: ST.PUBLISHED, reasons, published: true, notPublished: false }; }
  if (byCheck) { reasons.push('대표 발행 완료 체크'); return { state: ST.PUBLISHED, reasons, published: true, notPublished: false }; }
  if (urlPresent) { reasons.push('발행 URL 기록'); return { state: ST.PUBLISHED, reasons, published: true, notPublished: false }; }
  if (rec.statusNorm === false) {
    reasons.push('발행 상태: ' + rec.status);
    if (!rec.reviewOk) { reasons.push('검수 완료 아님(' + (rec.review || '미기록') + ')'); return { state: ST.UNREVIEWED, reasons, published: false, notPublished: true }; }
    const missing = rec.images.filter(i => !i.url).map(i => i.slot);
    if (missing.length) { reasons.push('이미지 누락 ' + missing.map(m => m + '번').join('·')); return { state: ST.PREPARING, reasons, published: false, notPublished: true }; }
    if (!rec.body.replace(/\s+/g, '')) { reasons.push('본문 없음'); return { state: ST.PREPARING, reasons, published: false, notPublished: true }; }
    if (!rec.title) { reasons.push('제목 없음'); return { state: ST.PREPARING, reasons, published: false, notPublished: true }; }
    return { state: ST.READY, reasons, published: false, notPublished: true };
  }
  /* 발행 상태가 비었거나 모르는 표기 — 미발행으로도 발행으로도 단정하지 않는다 */
  reasons.push(rec.status ? '발행 상태를 알아볼 수 없음(' + rec.status + ')' : '발행 상태 미기록');
  return { state: ST.UNCLEAR, reasons, published: false, notPublished: false };
}

function completeness(rec) {
  return (rec.images.filter(i => i.url).length * 10) + (rec.body.replace(/\s+/g, '').length ? 5 : 0) + (rec.title ? 2 : 0) + (rec.hashtags.length ? 1 : 0);
}

/* ── 목록 만들기: 중복 원고 ID 병합 + 기발행 제외 ───────── */
export function buildPrepList(payload, opts = {}) {
  const { includePublished = true } = opts;   /* items 는 항상 전부 돌려준다(필터는 화면 몫) */
  const { records, header, updatedAt, rejected } = toRecords(payload);
  void includePublished;
  const groups = new Map();
  const order = [];
  records.forEach((rec, i) => {
    const idKey = rec.id || ('__row' + i);
    if (!groups.has(idKey)) { groups.set(idKey, []); order.push(idKey); }
    groups.get(idKey).push(rec);
  });
  const items = [];
  const dupIds = [];
  for (const idKey of order) {
    const group = groups.get(idKey);
    const judged = group.map(rec => ({ rec, verdict: classify(rec) }));
    /* 같은 원고 ID 안에 발행 완료 근거가 하나라도 있으면 중복 발행을 막기 위해 완료로 본다 */
    const pub = judged.filter(j => j.verdict.published);
    const best = (pub.length ? pub : judged).slice().sort((a, b) => completeness(b.rec) - completeness(a.rec))[0];
    const rec = best.rec;
    let verdict = best.verdict;
    const dupCount = group.length - 1;
    if (dupCount > 0) {
      dupIds.push(idKey);
      if (pub.length && judged.some(j => !j.verdict.published)) verdict = { ...verdict, reasons: [...verdict.reasons, '같은 원고 ID의 다른 행이 미발행으로 기록됨'] };
    }
    const comp = IMAGE_SLOTS.map((slot, i) => {
      const img = rec.images[i] || { slot, url: '' };
      return { slot, url: img.url, name: img.name || '', missing: !img.url };
    });
    const missing = comp.filter(x => x.missing).map(x => x.slot);
    items.push({
      key: rec.id || idKey,
      id: rec.id || '',
      title: rec.title,
      body: rec.body,
      hashtags: rec.hashtags,
      date: rec.date,
      review: rec.review,
      status: rec.status,
      publishedUrl: rec.url,
      publishedCheck: rec.check,
      state: verdict.state,
      reasons: verdict.reasons,
      rowIndex: rec.rowIndex == null ? null : rec.rowIndex,
      images: comp,
      missingImages: missing,
      imageCount: comp.length - missing.length,
      dupCount,
      source: rec.raw
    });
  }
  /* 발행 준비 → 준비 중 → 그 밖 순서, 같은 상태 안에서는 최신 날짜 먼저.
     (이전 날짜 미발행 원고도 같은 규칙으로 뒤에 남는다.) */
  const rank = { ready: 0, preparing: 1, published: 2, unreviewed: 3, unclear: 4 };
  items.sort((a, b) => (rank[a.state] - rank[b.state])
    || (b.date || '').localeCompare(a.date || '')
    || a.title.localeCompare(b.title, 'ko'));
  const counts = { ready: 0, preparing: 0, published: 0, unreviewed: 0, unclear: 0, dupIds: dupIds.length };
  items.forEach(it => { counts[it.state] = (counts[it.state] || 0) + 1; });
  return { items, counts, updatedAt: updatedAt || '', header: header || [], rejected: rejected || [] };
}

export function toRecords(payload) {
  const out = { records: [], header: [], updatedAt: '', rejected: [] };
  if (!payload) return out;
  let rows = null, header = [], updatedAt = '';
  if (Array.isArray(payload)) rows = payload;
  else if (typeof payload === 'object') {
    updatedAt = clean(payload.updatedAt || payload.updated_at || payload.at || '');
    if (Array.isArray(payload.items)) {
      payload.items.forEach((it, i) => {
        if (!it || typeof it !== 'object') { out.rejected.push('items[' + i + '] 형식 오류'); return; }
        const rec = normalizeRecord(it);
        if (!rec || (!rec.id && !rec.title)) { out.rejected.push('items[' + i + '] 원고 ID·제목 없음'); return; }
        rec.rowIndex = null;   /* items 형식에는 시트 행 번호가 없다 */
        out.records.push(rec);
      });
      return { ...out, updatedAt };
    }
    if (Array.isArray(payload.header)) header = payload.header.map(clean);
    if (Array.isArray(payload.rows)) rows = payload.rows;
    else if (Array.isArray(payload.values)) {   /* Sheets API values */
      header = (payload.values[0] || []).map(clean); rows = payload.values.slice(1);
    }
  }
  if (!Array.isArray(rows)) return { ...out, header, updatedAt };
  if (!header.length && rows.length && Array.isArray(rows[0]) && rows[0].every(v => typeof v === 'string' && /[가-힣a-zA-Z]/.test(v || ''))) {
    /* 헤더 행을 준 경우: 첫 행이 '원고'/'제목' 같은 이름이면 헤더로 본다 */
    const cand = rows[0].map(clean);
    if (cand.some(h => FIELD_ALIASES.title.includes(keyOf(h)) || FIELD_ALIASES.id.includes(keyOf(h)))) {
      header = cand; rows = rows.slice(1);
    }
  }
  rows.forEach((row, i) => {
    if (row == null) return;
    if (Array.isArray(row) && row.every(v => clean(v) === '')) return;
    const rec = normalizeRecord(row, header);
    if (!rec || (!rec.id && !rec.title)) { out.rejected.push('row ' + (i + 1) + ' 원고 ID·제목 없음'); return; }
    /* 시트 실제 행 번호(머리글 1행) — Apps Script doPost 가 이 행을 고칠 수 있게 넘긴다 */
    rec.rowIndex = (header.length ? 2 : 1) + i;
    out.records.push(rec);
  });
  return { ...out, header, updatedAt };
}

/* ── 복사 payload ───────────────────────────────────────── */
export function copyPayload(item, kind) {
  if (!item) return '';
  if (kind === 'title') return item.title || '';
  if (kind === 'body') return item.body || '';
  if (kind === 'hashtags') return (item.hashtags || []).map(t => '#' + t).join(' ');
  return '';
}

/* ── 파일명 ─────────────────────────────────────────────── */
export function safeBaseName(s, max = 48) {
  let t = String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|#%&{}$!'@`=+~^\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if ([...t].length > max) t = [...t].slice(0, max).join('').trim();
  return t || '원고';
}

export function extOf(url, mime) {
  const m = clean(mime).toLowerCase();
  if (m.includes('svg')) return 'svg';
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  const u = clean(url);
  const dm = u.match(/^data:image\/([a-zA-Z0-9.+-]+)/);
  if (dm) return dm[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg');
  const em = u.split(/[?#]/)[0].match(/\.([a-zA-Z0-9]{2,5})$/);
  if (em) return em[1].toLowerCase();
  if (/^https?:/.test(u)) return 'jpg';       /* Drive 프록시 기본값 */
  return 'bin';
}

export function imageFileName(slot, title, ext) {
  return `${slot}_${safeBaseName(title)}.${ext || 'jpg'}`;
}

export function zipNameFor(title) {
  return `${safeBaseName(title)}_이미지6장.zip`;
}

/* ── 순수 JS ZIP (무압축 store · UTF-8 파일명) ──────────────
   외부 라이브러리·유료 API 없이 브라우저에서 바로 만든다.
   한글 파일명은 general purpose flag bit 11(UTF-8)을 세워 표기한다. */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const utf8 = s => new TextEncoder().encode(s);

function dosDateTime(d) {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31),
    date: (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31)
  };
}

/** files: [{ name, data: Uint8Array|ArrayBuffer, date?: Date }] → Uint8Array (ZIP) */
export function buildZip(files, when) {
  const dt = dosDateTime(when instanceof Date ? when : new Date());
  const locals = [], centrals = [];
  let offset = 0;
  files.forEach(f => {
    const nameBytes = utf8(String(f.name));
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const crc = crc32(data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);          /* version needed */
    lv.setUint16(6, 0x0800, true);      /* UTF-8 파일명 */
    lv.setUint16(8, 0, true);           /* store */
    lv.setUint16(10, dt.time, true);
    lv.setUint16(12, dt.date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    locals.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);          /* version made by */
    cv.setUint16(6, 20, true);          /* version needed */
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dt.time, true);
    cv.setUint16(14, dt.date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centrals.push(ch);
    offset += lh.length + data.length;
  });
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);
  const total = offset + cdSize + end.length;
  const out = new Uint8Array(total);
  let p = 0;
  locals.forEach(b => { out.set(b, p); p += b.length; });
  centrals.forEach(b => { out.set(b, p); p += b.length; });
  out.set(end, p);
  return out;
}

/* ── 데이터 출처 ────────────────────────────────────────── */
export async function fetchSheetPayload(url, fetchImpl) {
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!f) return { ok: false, error: 'fetch 없음' };
  try {
    const r = await f(url, { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) return { ok: false, error: 'HTTP ' + r.status };
    const text = await r.text();
    const data = JSON.parse(text);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 160) };
  }
}

/* ── 데모 데이터 (데모 모드에서만 쓴다 · 실제 시트 아님) ──── */
function demoImg(slot, title, hue) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="hsl(${hue},26%,88%)"/>`
    + `<rect x="10" y="10" width="300" height="220" fill="none" stroke="hsl(${hue},30%,55%)" stroke-width="2" stroke-dasharray="6 5"/>`
    + `<text x="24" y="52" font-family="sans-serif" font-size="30" fill="hsl(${hue},30%,34%)">${slot}</text>`
    + `<text x="24" y="200" font-family="sans-serif" font-size="14" fill="hsl(${hue},20%,40%)">데모 이미지 · 발행 준비 화면 확인용</text>`
    + `<text x="24" y="222" font-family="sans-serif" font-size="11" fill="hsl(${hue},16%,48%)">${title}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const demoTags = t => t.split(' ').filter(Boolean);
const demoBody = (title, p1, p2) => `${title}\n\n${p1}\n\n${p2}\n\n` + '이 글은 발행 준비 화면 검증용 데모 원고입니다. 실제 발행 원고가 아닙니다.';

function demoImages(title, hue, skip) {
  return IMAGE_SLOTS.map((slot, i) => (slot === skip ? '' : demoImg(slot, title, hue + i * 12)));
}

export const DEMO_ROWS = [
  {
    header: ['원고ID', '날짜', '제목', '본문', '해시태그', '검수 상태', '발행 상태', '발행 URL', '발행 완료', '대표이미지', '이미지1', '이미지2', '이미지3', '이미지4', '이미지5'],
    rows: [
      ['NM-20261205-01', '2026-12-05', '파주 금촌 겨울 카페 5곳 — 창가 자리와 주차 팁',
        demoBody('파주 금촌 겨울 카페 5곳 — 창가 자리와 주차 팁',
          '첫 문단입니다. 금촌동에서 걸어 갈 수 있는 곳부터 차로 10분 거리까지 순서대로 정리했습니다.',
          '두 번째 문단입니다.\n줄을 바꾼 문장은 모바일에서도 그대로 유지되어야 합니다.'),
        '#파주카페 #금촌동 #겨울카페 #주차팁 #카페투어', '검수 완료', '미발행', '', 'X',
        ...demoImages('파주 금촌 겨울 카페', 28)],
      /* 같은 원고 ID의 중복 행 — 이미지가 비어 있어도 준비 상태를 끌어내리지 않는다 */
      ['NM-20261205-01', '2026-12-05', '파주 금촌 겨울 카페 5곳 — 창가 자리와 주차 팁', '', '', '검수 완료', '미발행', '', '',
        '', '', '', '', '', ''],
      ['NM-20261204-02', '2026-12-04', '메가커피 오뎅 6종 — 매장 소분 보관법',
        demoBody('메가커피 오뎅 6종 — 매장 소분 보관법',
          '이전 날짜에 검수만 끝나고 발행되지 않은 원고입니다. 기본 목록에서 빠지면 안 됩니다.',
          '보관 용기 규격과 소분 단위를 표로 정리했습니다.'),
        '#메가커피 #오뎅 #소분 #매장관리', '검수 완료', '미발행', '', 'X',
        ...demoImages('메가커피 오뎅', 40)],
      ['NM-20261202-09', '2026-12-02', '파주 아울렛 연말 세일 — 주차 요금과 동선',
        demoBody('파주 아울렛 연말 세일 — 주차 요금과 동선', '사흘 전 원고도 미발행이면 남겨 둡니다.', '동선은 1층부터 시계 방향으로 정리했습니다.'),
        '#파주아울렛 #연말세일 #주차요금', '검수 완료', '미발행', '', 'X',
        ...demoImages('파주 아울렛', 92)],
      ['NM-20261205-03', '2026-12-05', '겨울 지난 김장 배추 활용 반찬 3가지',
        demoBody('겨울 지난 김장 배추 활용 반찬 3가지', '이미지 03번이 아직 올라오지 않은 원고입니다.', '이미지가 6장이 아니면 본문에 빈 자리가 생깁니다.'),
        '#김장배추 #반찬 #자취요리', '검수 완료', '미발행', '', 'X',
        ...demoImages('김장 배추 반찬', 120, '03')],
      ['NM-20261205-04', '2026-12-05', '금촌동 소상공인 지원금 12월 마감 정리',
        demoBody('금촌동 소상공인 지원금 12월 마감 정리', '이미 네이버에 발행된 원고입니다.', '기본 목록에서 자동 제외되어야 합니다.'),
        '#소상공인지원금 #파주시 #12월마감', '검수 완료', '발행완료', 'https://blog.naver.com/example/223998877001', 'O',
        ...demoImages('소상공인 지원금', 200)],
      ['NM-20261204-05', '2026-12-04', '도미노피자 금촌점 연말 세트 비교',
        demoBody('도미노피자 금촌점 연말 세트 비교', '발행 상태만 완료로 기록된 원고입니다(URL 미기록).', '발행 상태만으로도 완료로 봅니다.'),
        '#도미노피자 #금촌점 #연말세트', '검수 완료', '발행 완료', '', '',
        ...demoImages('도미노피자 세트', 8)],
      ['NM-20261205-06', '2026-12-05', '연말 쇼츠 대본 3편 묶음',
        demoBody('연말 쇼츠 대본 3편 묶음', '검수가 아직 끝나지 않은 원고입니다.', '검수 완료 전에는 기본 목록에 올리지 않습니다.'),
        '#쇼츠 #대본 #연말', '검수 중', '미발행', '', '',
        ...demoImages('연말 쇼츠 대본', 220)],
      ['NM-20261205-07', '2026-12-05', '파주 아울렛 주차 요금 정리(상태 미기록)',
        demoBody('파주 아울렛 주차 요금 정리', '발행 상태 칸이 비어 있는 원고입니다.', '발행 여부를 단정하지 않고 확인 필요로 둡니다.'),
        '#파주 #주차', '검수 완료', '', '', '',
        ...demoImages('아울렛 주차', 168)],
      ['NM-20261203-08', '2026-12-03', '금촌 시장 겨울 간식 리스트(근거 충돌)',
        demoBody('금촌 시장 겨울 간식 리스트', '발행 URL은 있는데 상태는 미발행으로 적힌 원고입니다.', '어긋난 근거는 완료로 단정하지 않습니다.'),
        '#금촌시장 #겨울간식', '검수 완료', '미발행', 'https://blog.naver.com/example/223998877002', '',
        ...demoImages('금촌 시장 간식', 76)]
    ]
  }
];

export function demoPayload() {
  return { updatedAt: '데모', header: DEMO_ROWS[0].header, rows: DEMO_ROWS[0].rows };
}

/* 데모에서 기대하는 값 — 테스트·문서가 같은 숫자를 본다 */
export const DEMO_EXPECT = {
  total: 9,               /* 행 10개 · 중복 1행 병합 → 원고 9건 */
  ready: 3, preparing: 1, published: 2, unreviewed: 1, unclear: 2, dupIds: 1
};
