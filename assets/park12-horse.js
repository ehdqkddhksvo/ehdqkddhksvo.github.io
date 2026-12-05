/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v13 7마리 공식 외형 — 실사 8각도 갤롭 (1024 셀 · 6프레임)
   `assets/v13-horses/` 의 공식 에셋(sheets·idle·portraits)을 그대로 쓴다.

   · 셀 1024×1024 × 6프레임(가로 1열, 시트 6144×1024), 투명 PNG 원본. 앵커 = 발굽 접지점(0.5, 0.9150).
   · WebP 재인코딩 금지 — 알파 경계 압축 노이즈가 어두운 모래 위에서 테두리로 보인다.
   · 그리기 배율 = 화면 ppm ÷ cell_px_per_meter (말·각도마다 다르다 — meta 의 horses[].angles 값).
   · 좌향은 `_L` 시트(수평 반전본)를 쓴다(ctx.scale(-1,1) 금지). 극성은 PNG 픽셀 실측값이다.
   · 각도 경계 ±4° 히스테리시스로 시트가 떨리지 않게 한다.
   · 몸통 바운스(lift_m)는 시트에 구워져 있으므로 런타임 bob·피치·흔들림을 더하지 않는다.
   · 갤롭 템포 9.5fps — 13fps 는 머리 흔들림이 과해 보인다는 대표님 프리뷰 피드백(2026-12-03).
   시트 목록·앵커·px/m 값의 원본: assets/v13-horses/sprites-meta.json
   ───────────────────────────────────────────────────────────── */

export const FRAMES = 6;
export const CELL = 1024;   /* v12f: 1024 셀 · 6프레임 */
export const RES = 1.25;                 /* 스프라이트 레이어 기본 해상도 배율(DPR 계산의 하한) */

/* 8각도 시트 키 */
export const ANGLES = ['front', 'front_3q', 'front_3q_L', 'side', 'side_L', 'back_3q', 'back_3q_L', 'back'];
/* 각도 계열(좌우 반전 전) */
export const ART_ANGLES = ['front', 'front_3q', 'side', 'back_3q', 'back'];

/* sprites-meta.json §angles 의 기본값 — anchor_uv(셀 안 발굽 접지점), cell_px_per_meter.
   v13 은 세대 공통값이 아니라 **말·각도별** 값이라 아래 V13_PPM 표를 기본값으로 두고,
   meta 가 도착하면 applySheetMeta() 가 같은 키를 덮어쓴다(둘은 같은 출처의 값). */
export const SPEC = {
  front:      { anchor: [0.5, 0.9150], ppm: 368.5, azimuth: 0,    refW: 1024 },
  front_3q:   { anchor: [0.5, 0.9150], ppm: 352.7, azimuth: 38,   refW: 1024 },
  front_3q_L: { anchor: [0.5, 0.9150], ppm: 365.4, azimuth: -38,  refW: 1024 },
  side:       { anchor: [0.5, 0.9150], ppm: 244.3, azimuth: 90,   refW: 1024 },
  side_L:     { anchor: [0.5, 0.9150], ppm: 250.4, azimuth: -90,  refW: 1024 },
  back_3q:    { anchor: [0.5, 0.9150], ppm: 351.5, azimuth: 142,  refW: 1024 },
  back_3q_L:  { anchor: [0.5, 0.9150], ppm: 368.3, azimuth: -142, refW: 1024 },
  back:       { anchor: [0.5, 0.9150], ppm: 364.2, azimuth: 180,  refW: 1024 }
};

/* v13 앱 키 ↔ 공식 에셋 id */
export const HORSE_ID = {
  popo: '01_popo', piti: '02_piti', shushu: '03_shushu', shudi: '04_shudi',
  pepe: '05_pepe', cocoball: '06_cocoball', dot: '07_dot', gungdi: '08_gungdi'
};
const KEY_OF_ID = Object.fromEntries(Object.entries(HORSE_ID).map(([k, v]) => [v, k]));

/* 말·각도별 cell_px_per_meter (sprites-meta.json horses[].angles 실측값 그대로).
   meta fetch 가 늦거나 실패해도 첫 프레임부터 정확한 크기로 그리기 위한 기본값이다. */
const V13_PPM = {
  popo:      { front: 346.1, front_3q: 339.1, front_3q_L: 355.0, side: 237.2, side_L: 260.7, back_3q: 358.1, back_3q_L: 380.8, back: 382.1 },
  piti:      { front: 412.1, front_3q: 294.9, front_3q_L: 317.6, side: 245.4, side_L: 245.8, back_3q: 336.9, back_3q_L: 357.6, back: 398.1 },
  shushu:    { front: 360.6, front_3q: 339.3, front_3q_L: 368.6, side: 233.5, side_L: 238.5, back_3q: 375.8, back_3q_L: 396.7, back: 369.7 },
  shudi:     { front: 382.6, front_3q: 371.5, front_3q_L: 348.4, side: 260.6, side_L: 261.6, back_3q: 369.9, back_3q_L: 394.5, back: 354.6 },
  pepe:      { front: 352.8, front_3q: 307.9, front_3q_L: 317.4, side: 240.7, side_L: 250.1, back_3q: 318.4, back_3q_L: 330.1, back: 305.5 },
  cocoball:  { front: 346.5, front_3q: 362.1, front_3q_L: 372.8, side: 257.3, side_L: 256.1, back_3q: 330.3, back_3q_L: 351.7, back: 386.1 },
  dot:       { front: 379.1, front_3q: 354.1, front_3q_L: 377.8, side: 235.7, side_L: 239.8, back_3q: 367.2, back_3q_L: 366.5, back: 352.9 },
  /* 08_gungdi — 슈슈 납품 sprites-meta.json 실측값. side 좌우 극성은 다른 말과 동일
     (알파 실측: side 무게중심 x=484, side_L=539 = 수평 반전, 차이 0px). */
  gungdi:    { front: 411.9, front_3q: 313.0, front_3q_L: 313.0, side: 263.9, side_L: 263.9, back_3q: 337.7, back_3q_L: 337.7, back: 381.7 }
};
/* 마구간 정지 이미지의 cell_px_per_meter (idle/*_idle.png, meta horses[].idle) */
export const V13_IDLE_PPM = {
  popo: 409.9, piti: 412.4, shushu: 424.0, shudi: 413.2, pepe: 423.1, cocoball: 412.4, dot: 411.6, gungdi: 402.5
};
/* 마구간 정지 이미지에서 머리(귀 끝·정수리)가 셀의 어디에 있는지 — 7장 픽셀 실측.
   hx·hy = 귀 끝의 셀 비율, anchor = 발굽 접지점(아래 기준).
   chin = 턱·입술 아래(머리가 끝나는) 셀 비율 — 마방 문 윗선에 코끝을 맞출 때 쓴다(v13-QA 대표 피드백). */
export const IDLE_HEAD = { hx: 0.335, hy: 0.039, chin: 0.33, anchor: [0.5, 0.9150] };

/* ── 시트 규격 상태 (v12f: 고해상도 시트 자동 수용) ─────────────────────
   프레임 크기를 코드에 하드코딩하지 않는다. 규격은 두 겹으로 읽는다.
   1) sprites-meta.json: cell(w/h)·frame_count·각도별 cell_px_per_meter
   2) 실제 로드된 이미지: naturalWidth ÷ frames 로 셀 px 실측
   그려지는 폭 = 셀 px × (화면 ppm ÷ 셀 ppm) 이고, 셀 ppm 은
   metaPpm × (실측 셀 px ÷ meta 셀 px) 이므로 셀이 512→1024 로 커져도
   화면에서의 말 크기(1.6m × ppm)는 정확히 같다. */
export const SHEET = { cellW: CELL, cellH: CELL, frames: FRAMES, source: 'default', metaVersion: null };

const num = v => (v == null || v === '' || isNaN(Number(v))) ? null : Number(v);
const cellWOf = c => !c ? null : (Array.isArray(c) ? num(c[0]) : num(c.w));
const cellHOf = c => !c ? null : (Array.isArray(c) ? num(c[1]) : num(c.h));

/** sprites-meta.json 을 현재 시트 규격으로 반영한다(1024·2048 셀도 그대로 수용). */
export function applySheetMeta(meta){
  if (!meta || typeof meta !== 'object') return SHEET;
  const gw = cellWOf(meta.cell), gh = cellHOf(meta.cell);
  if (gw) SHEET.cellW = gw;
  if (gh) SHEET.cellH = gh;
  const fc = Math.round(num(meta.frame_count) || SHEET.frames);
  SHEET.frames = Math.max(1, fc || FRAMES);
  SHEET.metaVersion = meta.version || null;
  SHEET.source = 'meta';
  const angles = meta.angles || {};
  ANGLES.forEach(a => {
    const e = angles[a];
    if (!e) return;
    const sp = SPEC[a];
    const aw = cellWOf(e.cell) || gw;
    if (aw) sp.refW = aw;
    if (Array.isArray(e.anchor_uv) && e.anchor_uv.length === 2){
      const ax = num(e.anchor_uv[0]), ay = num(e.anchor_uv[1]);
      if (ax != null && ay != null) sp.anchor = [ax, ay];
    }
    const az = num(e.azimuth_deg);
    if (az != null) sp.azimuth = az;
  });
  /* v13: cell_px_per_meter 는 각도 공통값이 아니라 **말·각도별** 값이다. */
  (meta.horses || []).forEach(h => {
    const key = KEY_OF_ID[h.id];
    if (!key) return;
    Object.entries(h.angles || {}).forEach(([a, e]) => {
      if (!ANGLES.includes(a)) return;
      const ppm = num(e && e.cell_px_per_meter);
      if (ppm) V13_PPM[key][a] = ppm;
      if (h.idle && num(h.idle.cell_px_per_meter)) V13_IDLE_PPM[key] = num(h.idle.cell_px_per_meter);
      if (h.portrait) PORTRAIT[key] = 'assets/v13-horses/' + h.portrait.file;
      if (h.portrait_front) PORTRAIT_FRONT[key] = 'assets/v13-horses/' + h.portrait_front.file;
      if (h.idle) IDLE_SRC[key] = 'assets/v13-horses/' + h.idle.file;
    });
  });
  return SHEET;
}

/* 초상화·정지 이미지 경로 — meta 가 오면 공식 파일명으로 덮어쓴다. */
export const PORTRAIT = {};        /* 3/4 얼굴 — 클럽하우스·운영본부·프로필 */
export const PORTRAIT_FRONT = {};  /* 정면 — 상세 카드·마방 */
export const IDLE_SRC = {};        /* 마구간 정지 전신 */

/** meta 로드 — 실패해도 기존 기본값으로 계속 동작한다(비동기, 화면을 막지 않음). */
export const sheetMetaReady = (async () => {
  try{
    const url = new URL('v13-horses/sprites-meta.json', import.meta.url);
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return null;
    return applySheetMeta(await r.json());
  }catch(e){ return null; }
})();

/** 현재 프레임 수 */
export function frameCount(){ return SHEET.frames || FRAMES; }

/** 말·각도 규격(meta 반영 후). ppm 은 그 말·그 각도의 cell_px_per_meter. */
export function specFor(key, angle){
  const a = ANGLES.includes(angle) ? angle : 'side';
  const sp = SPEC[a];
  const per = V13_PPM[key] || V13_PPM.popo;
  return { ...sp, ppm: per[a] != null ? per[a] : sp.ppm };
}

/**
 * 로드된 시트 한 장의 셀 크기·프레임 수.
 * meta 의 frame_count 로 나눈 셀이 정사각이 아니면 실제 가로/세로비로 프레임 수를 다시 센다.
 * (메타가 5프레임 512 기준인데 시트만 1024 로 먼저 도착해도 정확히 읽힌다)
 */
export function sheetCell(img, angle, key){
  const spec = specFor(key, angle);
  const natW = (img && img.naturalWidth) || 0;
  const natH = (img && img.naturalHeight) || 0;
  let frames = frameCount();
  if (!natW || !natH) return { w: spec.refW || SHEET.cellW, h: SHEET.cellH, frames, measured: false };
  let w = natW / frames;
  const square = (a, b) => Math.abs(a - b) <= Math.max(1.5, b * 0.02);
  if (!square(w, natH)){
    const n2 = Math.round(natW / natH);
    if (n2 >= 1 && square(natW / n2, natH)){ frames = n2; w = natW / n2; }
  }
  return { w, h: natH, frames, measured: true };
}

/**
 * 말 한 장을 그릴 때의 실효 규격.
 * ppmCell = meta ppm × (실측 셀 px ÷ meta 셀 px) — 셀 해상도가 커져도 월드 크기는 불변.
 */
export function spriteMetrics(key, angle){
  const spec = specFor(key, angle);
  const img = horseImage(key, angle);
  const cell = sheetCell(img, angle, key);
  const refW = spec.refW || SHEET.cellW;
  const hiRes = cell.measured ? cell.w / refW : 1;
  return { spec, cell, refW, hiRes, ppmCell: spec.ppm * hiRes };
}

/** 순수 계산 — 셀 px·메타 ppm 이 바뀌어도 화면 폭이 같아지는지 검증할 수 있게 분리한 식.
    폭 = 셀px × (화면ppm ÷ 실효셀ppm), 실효셀ppm = metaPpm × (셀px ÷ refPx). */
export function spriteWidthForCell(cellPx, ppm, metaPpm, refPx = CELL){
  const eff = metaPpm * (cellPx / (refPx || CELL));
  return cellPx * (ppm / eff);
}

/** 화면 ppm 일 때 스프라이트가 차지하는 폭(스테이지 px) — 목책 클램프·더티렉트 공용 */
export function spriteWidth(key, angle, ppm){
  const m = spriteMetrics(key, angle);
  return spriteWidthForCell(m.cell.w, ppm, m.spec.ppm, m.refW);
}

/* 말 키(m) — 크기 기준. 화면 높이 = 1.6m × 화면 ppm */
export const HORSE_H_M = 1.6;

/* v13 공식 에셋 경로 — 질주 56장은 `sheets/{id}_{angle}.png`.
   (구버전 `public/assets/horses/horse_*` 시트는 더 이상 쓰지 않는다.) */
const IMG = {};

/* ── 시트 로더 (v13-QA P1-2) ───────────────────────────────────────────
   56장 PNG 원본(장당 2.2~4.4MB, 합 171.7MB)은 재인코딩·축소하지 않는다(화질 유지 요구).
   대신 **내려받는 순서와 시점**을 정한다: 지금 이 프레임에 그리는 각도만 즉시 받고,
   곧 쓸 각도(경계 10° 앞)는 유휴 시간에 한 장씩 미리 받는다. 그 사이 각도는 필요할 때 받는다.
   · 한 번 받은 시트는 IMG 캐시에서 재사용한다(같은 장을 두 번 받지 않음).
   · 첫 화면에서 그리지 않는 각도는 요청 자체를 미룬다 — 데모/모바일 데이터 보호. */
export const PRI_NOW = 0;      /* 지금 그리는 각도 */
export const PRI_IDLE = 5;     /* 유휴 시간 선반입 */
const QUEUE = new Map();       /* src → 우선순위(작을수록 먼저) */
const STARTED = new Set();     /* src → 이미 img.src 를 걸었다 */
let inflight = 0;
const MAX_INFLIGHT = 3;
let idleTimer = null;
let firstPaintAt = 0;

/** 첫 화면이 실제로 그려진 시각 — 선반입은 그 뒤 유휴 시간에만 시작한다. */
export function markFirstPaint(){ if (!firstPaintAt) firstPaintAt = performance.now(); }

function slot(key, angle, pri){
  const src = sheetFile(key, angle);
  let img = IMG[src];
  if (!img){ img = new Image(); img.decoding = 'async'; img.alt = ''; IMG[src] = img; }
  if (STARTED.has(src)) return { src, img };
  const done = img.complete && img.naturalWidth > 0;
  if (done){ STARTED.add(src); QUEUE.delete(src); return { src, img }; }
  const q = QUEUE.get(src);
  if (q == null || pri < q) QUEUE.set(src, pri);
  return { src, img };
}

function startLoad(src){
  const img = IMG[src];
  if (!img || STARTED.has(src)) return;
  STARTED.add(src);
  inflight++;
  let fin = false;
  const done = () => { if (fin) return; fin = true; inflight--; pump(); pumpIdle(); };
  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });
  img.src = src;
  if (img.complete) done();          /* 캐시 적중 — load 가 오지 않을 수 있다 */
}

function pick(maxPri){
  let best = null;
  for (const [src, pri] of QUEUE){
    if (pri > maxPri) continue;
    if (!best || pri < best[1]) best = [src, pri];
  }
  return best;
}

/* 그리기 경로 — 즉시(PRI_NOW) 대기열을 비운다 */
function pump(){
  while (inflight < MAX_INFLIGHT){
    const it = pick(PRI_NOW);
    if (!it) break;
    QUEUE.delete(it[0]);
    startLoad(it[0]);
  }
}

/* 선반입 — 화면에 필요한 장이 하나도 안 떠 있을 때만, 첫 화면 뒤 유휴 콜백에서 한 장 */
function pumpIdle(){
  if (idleTimer || inflight > 0) return;
  if (!firstPaintAt || performance.now() - firstPaintAt < 1200) return;
  if (!pick(PRI_IDLE)) return;
  const fire = () => {
    idleTimer = null;
    if (inflight > 0) return;
    const it = pick(PRI_IDLE);
    if (!it) return;
    QUEUE.delete(it[0]);
    startLoad(it[0]);
  };
  idleTimer = (typeof requestIdleCallback === 'function')
    ? requestIdleCallback(fire, { timeout: 3000 })
    : setTimeout(fire, 900);
}

/** 그리는 말의 시트 — 없으면 PRI_NOW 로 대기열에 올리고 지금 받기 시작한다. */
export function horseImage(key, angle = 'side'){
  const { img } = slot(key, angle, PRI_NOW);
  pump();
  return img;
}

/** 곧 필요할 각도(경계 10° 앞 등) — 유휴 시간 선반입. 이미 있는 장은 건드리지 않는다. */
export function prefetchHorseAngle(key, angle){
  if (!ANGLES.includes(angle)) return;
  slot(key, angle, PRI_IDLE);
  pumpIdle();
}

/** 대기 중인 선반입 취소(뷰를 떠났을 때) */
export function clearPrefetch(){
  for (const [src, pri] of [...QUEUE]) if (pri >= PRI_IDLE) QUEUE.delete(src);
}

/** 검증용 — 로더 상태 */
export function imageLoadStats(){
  const srcs = Object.keys(IMG);
  return {
    entries: srcs.length,
    loaded: srcs.filter(s => IMG[s].naturalWidth > 0).length,
    started: srcs.filter(s => STARTED.has(s)).length,
    queued: QUEUE.size,
    inflight,
    pending: [...QUEUE.keys()].map(s => s.split('/').pop())
  };
}

export function sheetFile(key, angle){
  const id = HORSE_ID[key] || HORSE_ID.popo;
  const a = ANGLES.includes(angle) ? angle : 'side';
  /* Issue #6 6순위 — 시트를 WebP 무손실로 바꿨다(204.9MB → 141.3MB, 픽셀·알파 동일).
     파일 이름만 같고 내용은 무손실 WebP — 경로는 `sheets/{id}_{angle}.webp`. */
  return `assets/v13-horses/sheets/${id}_${a}.webp`;
}

/** 마구간 정지 전신 (idle/{id}_idle.png) — 애니메이션 없이 1장 */
export function idleFile(key){ return IDLE_SRC[key] || `assets/v13-horses/idle/${HORSE_ID[key] || HORSE_ID.popo}_idle.png`; }
/* 마구간 빼꼼용 머리 크롭 — idle 원본에서 머리·목만 잘라 512² 로 구운 이미지(같은 원본의 부분).
   전신을 크게 키우면 목·등이 복도로 길게 뻗어 나와 '지나가는 말 등'처럼 보였다(대표 피드백 후 확인).
   크롭 비율: x 0.17~0.57 · y 0.01~0.41 (머리 0.22~0.45 · 턱 0.33 포함). */
export const IDLE_HEAD_CROP = { x0: 0.17, x1: 0.57, y0: 0.01, y1: 0.41 };
export function idleHeadFile(key){ return `assets/v13-horses/idle-head/${HORSE_ID[key] || HORSE_ID.popo}_head.png`; }
/* v13f 마구간 빼꼼 — idle 원본과 **같은 1024² 좌표계**에서 등·엉덩이만 지운 컷아웃.
   문 위로 목과 얼굴만 나오고 몸통은 문 뒤(마방 안쪽 그늘)로 들어간다(대표 피드백
   "너무 이미지 잘라붙여넣은 것 같다"). tools/make_stable_peek.py 가 굽는다. */
export function peekFile(key){ return `assets/v13-horses/peek/${HORSE_ID[key] || HORSE_ID.popo}_peek.webp?v=18`; }

/** 초상화 — front=false 3/4(클럽하우스·운영본부·프로필), front=true 정면(상세 카드) */
export function portraitFile(key, front = false){
  const id = HORSE_ID[key] || HORSE_ID.popo;
  if (front) return PORTRAIT_FRONT[key] || `assets/v13-horses/portraits/${id}_face_front.png`;
  return PORTRAIT[key] || `assets/v13-horses/portraits/${id}_face.png`;
}

const IDLE_IMG = {};
/** 마구간 정지 이미지 객체 (캐시) */
export function idleImage(key){
  const src = idleFile(key);
  if (!IDLE_IMG[src]){
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    IDLE_IMG[src] = img;
  }
  return IDLE_IMG[src];
}

/* 진단용 — 현재 시트 규격과 실측 셀 크기(검증·스티어링 대응) */
export function sheetInfo(){
  const files = {};
  Object.entries(IMG).forEach(([src, img]) => {
    files[src.split('/').pop()] = { natW: img.naturalWidth, natH: img.naturalHeight, complete: img.complete };
  });
  const sample = Object.keys(IMG)[0];
  const img = sample ? IMG[sample] : null;
  const cell = sheetCell(img, 'front', 'popo');
  return { cellW: SHEET.cellW, cellH: SHEET.cellH, frames: SHEET.frames, source: SHEET.source,
    metaVersion: SHEET.metaVersion, measuredCellW: cell.w, measuredCellH: cell.h, measured: cell.measured,
    ppmByHorse: Object.fromEntries(Object.keys(HORSE_ID).map(k => [k, Object.fromEntries(ANGLES.map(a => [a, +specFor(k, a).ppm.toFixed(3)]))])),
    ppm: Object.fromEntries(ANGLES.map(a => [a, +specFor('popo', a).ppm.toFixed(3)])), files };
}

/* ── 각도 선택 (가이드 §13.3) ─────────────────────────────────────────
   v12f: 시트별 좌우 극성을 **새 PNG 아트 픽셀**로 다시 확인해 데이터로 분리했다
   (scratch/v12f/angles-base-frame0.png — 각 시트 frame 0 을 잘라 8각도로 나열).
   앱의 φ 는 화면 좌표(아래가 +)에서 `hs − 90` 이므로 **φ<0 = 화면 오른쪽으로 질주**다.
     · front_3q : 비반전 = 머리 왼쪽 → 왼쪽 달리기(φ>0)에 비반전
     · side     : 비반전 = 머리 오른쪽 → 오른쪽 달리기(φ<0)에 비반전
     · back_3q  : 비반전 = 머리 오른쪽 (v12f 아트도 side 와 같은 극성) → 오른쪽 달리기에 비반전
     · 정면·정후면: 좌우 대칭이라 반전 없음
   c69afe4 는 back_3q 를 side 와 반대로 알고 있어 후면 3/4 구간에서 말이 진행 반대를 봤다. */
const ANGLE_BINS = [
  { max: 22.5,  art: 'front' },
  { max: 67.5,  art: 'front_3q' },
  { max: 112.5, art: 'side' },
  { max: 157.5, art: 'back_3q' },
  { max: 180.1, art: 'back' }
];
/* v13: 시트별 머리 방향을 공식 PNG 픽셀로 다시 쟀다(각도×7마리×6프레임).
   비반전 시트의 머리 방향 −1 = 왼쪽, +1 = 오른쪽, 0 = 대칭(정면·정후면):
     · front_3q : 왼쪽  · side : 왼쪽  · back_3q : 오른쪽
   앱의 φ 는 `hs − 90` 이므로 φ<0 = 화면 오른쪽 질주다. 그래서 머리가 왼쪽인
   front_3q·side 는 φ<0 에서 `_L`, 머리가 오른쪽인 back_3q 는 반전 없이 쓴다.
   (v12f 는 side 를 오른쪽 머리로 알고 반대로 골랐다 — v13 시트에서 달리기 반대를 봄) */
export const HEAD_DIR = { front: 0, front_3q: -1, side: -1, back_3q: +1, back: 0 };

/** 계열 art 와 φ 에서 `_L` 시트를 써야 하는지 — 달리는 방향과 머리 방향을 맞춘다. */
export function mirrorFor(art, phiDeg){
  const head = HEAD_DIR[art] || 0;
  if (!head) return false;
  const want = phiDeg < 0 ? +1 : -1;   /* φ<0 = 화면 오른쪽 */
  return head !== want;
}

/** φ → {art, key, mirrored}. mirrored면 `_L` 시트를 쓴다. */
export function pickHorseAngle(phiDeg){
  const a = Math.abs(phiDeg);
  const bin = ANGLE_BINS.find(b => a <= b.max) || ANGLE_BINS[ANGLE_BINS.length - 1];
  const mirrored = mirrorFor(bin.art, phiDeg);
  return { art: bin.art, key: bin.art + (mirrored ? '_L' : ''), mirrored };
}

/* ── 코스(근경) 전용 각도 — 트랙 시점과 주행 방향 정합 (v12e) ───────────
   코스 플레이트는 커브를 돌아 카메라로 달려오는 1인칭 시점이다. 전경에서
   말이 side/side_L(측면)로 빠지면 트랙을 가로질러 달리는 것처럼 보이므로,
   코스에서는 정면(front)·반정면(front_3q/_L) 계열만 쓴다.
   · 이전 각도가 측면 계열(메인 뷰에서 넘어온 값)이면 히스테리시스로 물려받지 않는다. */
export const ART_FRONT = ['front'];
export const COURSE_FRONT_EDGE = 20;     /* (호환 유지) 정면 ↔ 반정면 경계(도) */

/* v13h 대표 피드백 "대각선이 아니라 정면으로 뛰어오는 느낌":
   코스에서는 **전 구간 순수 front 시트로 고정**한다. front_3q/_L(반정면)은 말이 비스듬히 달리는
   것처럼 보여 대각선 느낌의 원인이었다 — φ 가 어떻든 정면 한 장만 쓴다.
   (φ 는 계측·디버그용으로 계속 넘기지만 시트 선택에는 쓰지 않는다.) */
export function pickCourseAngle(phiDeg, prevArt){
  return { art: 'front', key: 'front', mirrored: false };
}

/* 경계 히스테리시스 — '이전 계열 ↔ 새 계열' 경계에서만 건다(각 계열이 실제로 접하는 경계표).
   v12d 버그: 22.5° 경계에서도 이전 계열을 유지해서, φ −19~−26° 에서 side 계열이
   front_3q 로 넘어가지 못하고 side_L 에 고착됐다(angleStable(-25,'side') === 'side_L').
   이제 side 는 67.5°/112.5° 근처에서만 유지된다. */
const ART_EDGES = {
  front:     [22.5],
  front_3q:  [22.5, 67.5],
  side:      [67.5, 112.5],
  back_3q:   [112.5, 157.5],
  back:      [157.5]
};

export function pickAngleStable(phiDeg, prevArt){
  const a = Math.abs(phiDeg);
  const prev = ART_ANGLES.includes(prevArt) ? prevArt : null;
  const nearOwnEdge = prev ? ART_EDGES[prev].some(e => Math.abs(a - e) < 4) : false;
  const art = nearOwnEdge ? prev : pickHorseAngle(phiDeg).art;
  const mirrored = mirrorFor(art, phiDeg);      /* v12f: 계열별 극성(side 는 반대) */
  return { art, key: art + (mirrored ? '_L' : ''), mirrored };
}

/* ── φ 계산 ──────────────────────────────────────────────────────────
   0° = 카메라로 정면 돌진, −90° = 화면 오른쪽으로 질주(side 시트), +90° = 왼쪽(side_L), ±180° = 정후면.
   경마장 근경은 낮은 카메라(지면 압축)라서 화면 방향을 그대로 쓰면 각도가
   측면으로 쏠린다. 지면의 수직 성분을 원근 계수 k로 풀어 실제 진행 방향끼리
   비교한다(가이드 §13.2 의 3D 식을 2D 플레이트에서 쓰는 근사). */
export function headingAngle2D(u, v, headDeg, camU, camV, horizonY, focalPx = 1400){
  const D = Math.PI / 180;
  const k = focalPx / Math.max(30, v - horizonY);   /* 지면 세로 압축 해제 */
  const hx = Math.cos(headDeg * D), hy = Math.sin(headDeg * D) * k;   /* 말의 진행 방향 */
  const tx = camU - u, ty = (camV - v) * k;                            /* 말 → 카메라 */
  return Math.atan2(tx * hy - ty * hx, tx * hx + ty * hy) / D;
}

/** 접지 그림자 — 시간대별로 색온도를 구운 부드러운 라디얼 그라데이션 2장(외곽 번짐 + 접지 코어).
    매 프레임 합성 모드를 바꾸지 않고 텍스처 자체가 낮·노을·밤 톤을 갖게 해 비용을 줄인다. */
const SHADOW = {};
const SHADOW_CORE = {};
const SHADOW_INK = {
  day:    ['24,18,12', '18,13,9'],
  golden: ['36,24,15', '26,17,11'],
  night:  ['14,20,38', '10,14,26']
};
function softEllipse(w, h, ink){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.min(w, h) / 2);
  [[0, .92], [.30, .66], [.58, .30], [.80, .09], [1, 0]].forEach(([o, a]) => gr.addColorStop(o, `rgba(${ink},${a})`));
  g.save();
  g.translate(w / 2, h / 2); g.scale(1, h / w); g.translate(-w / 2, -h / 2);
  g.fillStyle = gr;
  g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); g.fill();
  g.restore();
  return c;
}
function coreEllipse(w, h, ink){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.min(w, h) / 2);
  [[0, .95], [.42, .55], [.74, .16], [1, 0]].forEach(([o, a]) => gr.addColorStop(o, `rgba(${ink},${a})`));
  g.save();
  g.translate(w / 2, h / 2); g.scale(1, h / w); g.translate(-w / 2, -h / 2);
  g.fillStyle = gr;
  g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); g.fill();
  g.restore();
  return c;
}

export function shadowImage(tod = 'day'){
  const k = SHADOW_INK[tod] ? tod : 'day';
  if (!SHADOW[k]) SHADOW[k] = softEllipse(256, 128, SHADOW_INK[k][0]);
  return SHADOW[k];
}
export function shadowCoreImage(tod = 'day'){
  const k = SHADOW_INK[tod] ? tod : 'day';
  if (!SHADOW_CORE[k]) SHADOW_CORE[k] = coreEllipse(128, 64, SHADOW_INK[k][1]);
  return SHADOW_CORE[k];
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/* v13d: 각도 전환 크로스페이드 시간(초)과 이징 */
const ART_FADE = 0.16;
const EASE_T = t => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** 말 스프라이트 한 장을 (x,y)=발굽 접지점, ppm=화면 1m당 px 로 그린다 (가이드 §13.4)
   고해상도 시트: 셀 px 은 이미지에서, 셀 ppm 은 meta×배율에서 온다. */
export function drawHorseSprite(ctx, key, angle, frame, x, y, ppm){
  const img = horseImage(key, angle);
  if (!img || !img.complete || !img.naturalWidth) return false;
  const m = spriteMetrics(key, angle);
  const cw = m.cell.w, ch = m.cell.h, F = m.cell.frames;
  const s = ppm / m.ppmCell;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (frame % F) * cw, 0, cw, ch,
    x - cw * s * 0.5, y - ch * s * m.spec.anchor[1], cw * s, ch * s);
  return true;
}

export class HorseSprite {
  constructor(scene, id){
    this.scene3 = scene;
    this.id = id;
    this.key = id.key;
    this.cfg = { name: id.name, no: id.no, primary: id.primary, horse: id.horse };
    this.data = null;
    this.status = 'wait';
    this.progress = null;
    this.visible = false;
    this.u = 0; this.v = 0;
    this.hgt = 20;                 /* 화면 말 키(px) = 1.6m × ppm */
    this.ppm = 12;                 /* 화면 1m당 px */
    this.face = 1;                 /* +1 오른쪽, -1 왼쪽(라벨 방향용) */
    this.tilt = 0;                 /* 화면 기준 기울기(rad) */
    this.angle = null;             /* 현재 시트 키 — 데이터가 오기 전에는 null(그리지 않음) */
    this.angleArt = null;          /* 좌우 반전 전 각도 계열 */
    this.prevAngle = null;         /* 직전 시트 키 — 전환 크로스페이드용 */
    this.transT = 99;              /* 각도 전환 후 경과(초) */
    this.phi = 0;
    this.phase = Math.random() * FRAMES;
    /* v12f 갤롭 템포 — 실제 경주마 질주 리듬(초당 2.4~3.0보 × 5프레임 = 12~15fps).
       이동거리 기반으로만 돌리면 화면 속도(≈100px/s)에 묶여 0.8fps 로 기어가
       ‘스티커가 미끄러지는’ 느낌이 난다. 프레임 전환은 템포로, 발 미끄러짐은
       로컬 좌우 흔들림으로 가린다. */
    /* v13 갤롭 템포 — 9.5fps(9~10). 13fps 는 6프레임이 빠르게 넘어가 머리가 떨리는
       것처럼 보인다는 대표님 프리뷰 피드백(2026-12-03)으로 낮췄다. */
    this.tempo = 9.5 + Math.random() * 0.4;
    this.racing = false;
    this.speed = 0;
    this.contact = -1;             /* 마지막으로 발이 닿은 프레임 */
    this.hover = false;
    this.selected = false;
    this.nodT = null;
    this.hopT = null;
  }

  setState(c){
    this.data = c;
    this.status = c.status || 'wait';
    this.progress = c.progress != null ? c.progress : null;
  }

  /* 각도 교체 — 바뀌는 순간만 전환 타이머를 리셋한다(같은 각도로 매 프레임 불러도 그대로). */
  setAngleKey(key){
    if (!key || key === this.angle) return;
    this.prevAngle = this.angle;
    this.angle = key;
    this.transT = 0;
  }

  /* 각도 전환 — 경계 ±4° 히스테리시스 */
  setPhi(phiDeg){
    this.phi = phiDeg;
    const pick = pickAngleStable(phiDeg, this.angleArt);
    this.angleArt = pick.art;
    this.setAngleKey(pick.key);
  }

  /* 코스 전용 — 정면 계열만. 뷰를 옮겨 온 측면 시트는 즉시 버린다. */
  setPhiCourse(phiDeg){
    this.phi = phiDeg;
    const pick = pickCourseAngle(phiDeg, this.angleArt);
    this.angleArt = pick.art;
    this.setAngleKey(pick.key);
  }

  setAngle(angle){
    if (!ANGLES.includes(angle)) return;
    this.setAngleKey(angle);
    this.angleArt = angle.replace('_L', '');
  }

  setPpm(ppm){
    this.ppm = Math.max(2, ppm);
    this.hgt = HORSE_H_M * this.ppm;
  }

  imgFor(){
    if (!this.angle) return null;
    return horseImage(this.key, this.angle);
  }

  update(dt){
    if (this.transT < ART_FADE + 1) this.transT += dt;
    if (this.hopT != null){ this.hopT += dt; if (this.hopT > 0.9) this.hopT = null; }
    if (this.nodT != null){ this.nodT += dt; if (this.nodT > 0.5) this.nodT = null; }
  }

  playNod(){ if (this.scene3.reducedMotion) return; this.nodT = 0; }

  /* 이동 거리(px)·시간(dt)으로 다리 위상을 돌린다.
     dt 가 있으면 갤롭 템포를 쓰고(실제 질주 리듬), 없으면 거리 기반으로 돌린다. */
  advance(dist = 0, dt = 0, racing = this.racing){
    this.racing = racing;
    const F = frameCount();
    let d;
    if (dt > 0){
      /* 화면에서 작은 말(메인 항공뷰 6~18px, 코스 원경 47~80px)은 프레임이
         빠르면 진동처럼 보인다 — 키에 비례해 템포를 낮춘다. */
      const far = clamp(this.hgt / 110, 0.34, 1);
      const idle = racing ? 1 : 0.06;   /* 대기마는 제자리에서 거의 정지 */
      d = dt * this.tempo * far * idle;
    } else {
      d = (dist / Math.max(6, this.hgt * 2.35)) * F;
    }
    const before = Math.floor(this.phase);
    this.phase += d;
    const after = Math.floor(this.phase);
    if (after !== before){
      const f = ((after % F) + F) % F;
      if (this.racing && (f === 1 || f === 2)) this.contact = f;   /* strike(착지)·push = 발이 닿는 순간 */
    }
  }

  /* 갤롭 자세 — v12f 부터 몸통 바운스(lift_m 0.012/−0.004/0/0.045/0.085/0.035 m)는
     **시트에 구워져 있다**. 런타임에서 bob 을 또 더하면 상승폭이 두 배가 되어
     공중 프레임에서 말이 붕 뜬다(이중 적용). 그래서 세로 bob 은 0 으로 두고,
     아주 작은 전후 피치·진행방향 흔들림만 남긴다. */
  gallopPose(){
    /* v13: 머리 흔들림을 만드는 러타임 흔들림을 전부 없앴다.
       몸통 바운스(lift_m)는 시트에 구워져 있고, 남아 있던 미세 피치(0.006rad)와
       진행방향 샘짐(surge)·호흡 스케일이 프레임 전환과 겹춰 머리를 떨리게 했다. */
    return { bob: 0, pitch: 0, surge: 0, breath: 1 };
  }

  draw(ctx, tod){
    if (!this.visible) return;
    /* v13h: 코스 랩 양끝 페이드 — 원경에서 나타나고 근경에서 사라져 루프 이음매가 보이지 않게. */
    const vis = this.alpha == null ? 1 : this.alpha;
    if (vis <= 0.02) return;
    const img = this.imgFor();
    if (!img || !img.complete || !img.naturalWidth) return;
    const m = spriteMetrics(this.key, this.angle);
    const cw = m.cell.w, ch = m.cell.h, F = m.cell.frames;
    const f = ((Math.floor(this.phase) % F) + F) % F;
    const pose = this.gallopPose();
    let bob = pose.bob;
    if (this.hopT != null) bob -= Math.sin(clamp(this.hopT / .9, 0, 1) * Math.PI) * this.hgt * .34;
    if (this.nodT != null) bob += Math.sin(clamp(this.nodT / .5, 0, 1) * Math.PI) * this.hgt * .07;
    const s = this.ppm / m.ppmCell;
    const w = cw * s, h = ch * s;
    const ang = (this.heading || 0) * Math.PI / 180;
    const sx = Math.cos(ang) * pose.surge;
    /* v13d: 대기·휴식마(패독)는 갤롭 시트 대신 **정지 전신(idle)** 을 쓴다 —
       작은 패독 안에서 제자리 갤롭을 하면 '공중에 떠서 달리는' 것처럼 보였다. */
    if (!this.racing){
      const idle = idleImage(this.key);
      if (idle && idle.complete && idle.naturalWidth){
        const ip = V13_IDLE_PPM[this.key] || 412;
        const is = this.ppm / ip;
        const iw = idle.naturalWidth * is, ih = idle.naturalHeight * is;
        ctx.save();
        ctx.translate(this.u, this.v + bob);
        if (this.face > 0) ctx.scale(-1, 1);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(idle, -iw * 0.5, -ih * IDLE_HEAD.anchor[1], iw, ih);
        ctx.restore();
        return;
      }
    }
    /* v13d: 시트가 바뀔 때 그림이 통째로 갈아 끼워져 순간이동·튐처럼 보였다. 0.16초 크로스페이드로
       두 시트를 겹쳐 그려 전환이 눈에 띄지 않게 한다(말 높이는 두 시트 모두 1.6m 로 같다). */
    const prev = this.prevAngle;
    const fading = !!(prev && prev !== this.angle && this.transT < ART_FADE);
    const k = fading ? EASE_T(this.transT / ART_FADE) : 1;
    if (!fading && prev) this.prevAngle = null;
    ctx.save();
    ctx.translate(this.u + sx, this.v + bob);
    ctx.rotate(this.tilt + pose.pitch);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';      /* v12f: 근경에서도 부드럽게(저품질 금지) */
    if (pose.breath !== 1){
      ctx.translate(0, h * m.spec.anchor[1]);
      ctx.scale(1, pose.breath);
      ctx.translate(0, -h * m.spec.anchor[1]);
    }
    const alpha0 = ctx.globalAlpha * vis;
    if (fading){
      const pm = spriteMetrics(this.key, prev);
      const pImg = horseImage(this.key, prev);
      if (pImg && pImg.complete && pImg.naturalWidth){
        const ps = this.ppm / pm.ppmCell;
        const pw = pm.cell.w * ps, ph = pm.cell.h * ps;
        const pF = pm.cell.frames;
        const pf = ((Math.floor(this.phase) % pF) + pF) % pF;
        ctx.globalAlpha = alpha0 * (1 - k);
        ctx.drawImage(pImg, pf * pm.cell.w, 0, pm.cell.w, pm.cell.h,
          -pw * 0.5, -ph * pm.spec.anchor[1], pw, ph);
        ctx.globalAlpha = alpha0 * k;
      }
    }
    ctx.globalAlpha = alpha0;
    ctx.drawImage(img, f * cw, 0, cw, ch,
      -w * 0.5, -h * m.spec.anchor[1], w, h);
    ctx.globalAlpha = alpha0;   /* ctx.restore() 가 저장 시점 값으로 되돌린다 */
    ctx.restore();
  }

  /* 접지 그림자 — 보폭·자세에 따라 형태가 호흡한다(v12f).
     6프레임 순서: 0 reach · 1 strike(몸통 최저) · 2 push · 3 fold · 4 suspension(최고) · 5 unfold.
     착지(①)에서 넓고 짙게, 부양(④)에서 작고 연하게. */
  drawShadow(ctx, tod){
    if (!this.visible) return;
    const vis = this.alpha == null ? 1 : this.alpha;
    if (vis <= 0.02) return;
    const soft = shadowImage(tod), core = shadowCoreImage(tod);
    const F = frameCount();
    const t = (((this.phase % F) + F) % F) / F;
    const stance = Math.cos((t - 1 / F) * Math.PI * 2);      /* +1 착지(strike) · −1 부양(suspension) */
    const air = this.racing ? 1 : 0.5;
    const w = this.ppm * (tod === 'golden' ? 3.25 : tod === 'night' ? 2.35 : 2.75) * (1 + 0.10 * stance);
    const h = this.ppm * (0.86 + 0.10 * stance) * air + this.ppm * 0.16;
    const dir = tod === 'golden' ? 0.55 : (tod === 'night' ? 0.15 : 0.32);
    const cx = this.u + this.hgt * dir * 0.28;
    const cy = this.v + Math.max(1.2, this.ppm * 0.03);
    const ang = (this.heading || 0) * Math.PI / 180;
    const base = tod === 'night' ? 0.50 : (tod === 'golden' ? 0.78 : 0.66);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    /* 1) 몸 전체를 덮는 부드러운 번짐 — 배경 위에 자연스럽게 스며든다 */
    ctx.globalAlpha = base * (this.racing ? (0.94 - 0.10 * stance) : 0.72) * vis;
    ctx.drawImage(soft, -w / 2, -h / 2, w, h);
    /* 2) 발밑 접지 코어 — 착지 순간 더 짙고 좁게 */
    const cw = w * (0.46 + 0.06 * (1 - stance)), chh = h * (0.52 + 0.08 * (1 - stance));
    ctx.globalAlpha = base * (0.72 + 0.22 * stance) * (this.racing ? 1 : 0.7) * vis;
    ctx.drawImage(core, -this.hgt * 0.16 - cw / 2, -chh / 2, cw, chh);
    ctx.drawImage(core, this.hgt * 0.22 - cw / 2, -chh / 2, cw * 0.82, chh * 0.86);
    ctx.restore();
  }
}
