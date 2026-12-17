/* ─────────────────────────────────────────────────────────────
   hr/table-grid.js — 근무표 사진에서 표의 격자(행·열)를 찾는다 (순수 함수 · DOM 없음)
   ─────────────────────────────────────────────────────────────
   v49.1 · 2026-12-16 대표님 실제 도미노 주간 근무표(942×648)를 실측하며 추가했다.
   · 왜 필요한가: 이 양식은 요일마다 [출근 | 퇴근] 두 칸으로 나뉘고, 휴무 칸은 글자 없이
     빨강·노랑·회색으로만 칠해져 있다. 글자만 읽으면(O CR 평문) 빈 칸 때문에 어느 숫자가
     무슨 요일 칸인지 밀린다. 그래서 표의 검은 선을 픽셀에서 직접 찾아 칸 경계를 정하고,
     칸 하나씩만 잘라 읽으면 밀림이 생기지 않는다.
   · 이 파일은 픽셀(RGBA)만 본다 — OCR 도 하지 않고, 글자를 해석하지도 않는다.
     (해석은 hr/schedule-ocr.js 의 parseTableCells 가 한다. 그래서 Node 테스트로 둘 다 검증된다.)
   · 나이브한 접근을 피한다: 사진마다 표 위치·크기가 달라도 ① 긴 가로선 ② 긴 세로선
     ③ 같은 간격으로 늘어선 세로선(요일 칸) 순서로 찾으므로 크기·여백에 영향받지 않는다.
   ───────────────────────────────────────────────────────────── */

/** 선(표 테두리)으로 볼 밝기 — 색이 있는 칸도 배경은 밝게 잡히도록 RGB 최대값을 쓴다 */
export const GRID_LUM_DARK = 150;
/** 글자(잉크)로 볼 밝기 — 칸에 글자가 있는지 없는지(색칠 휴무 칸) 판정 */
export const GRID_INK_DARK = 120;
/** 가로선 판정 — 사진 너비의 이 비율 이상이 어두워야 선으로 본다 */
export const GRID_ROW_RATIO = 0.45;
/** 세로선 판정 — 표 높이의 이 비율 이상 */
export const GRID_COL_RATIO = 0.5;
/** 이보다 얇은 줄은 글자 줄로 보고 버린다(px, 전처리 후) */
export const GRID_MIN_BAND = 8;
/** 요일 칸 하나의 최소 너비(px) */
export const GRID_MIN_DAY = 20;
/** 요일 칸 간격이 같다고 볼 오차(±비율) */
export const GRID_DAY_TOL = 0.18;
/** 요일 칸 수 허용 범위 — 5일 근무표부터 8칸까지 */
export const GRID_DAYS_MIN = 5;
export const GRID_DAYS_MAX = 8;

function num(v, d){ const n = Number(v); return Number.isFinite(n) ? n : d; }

/** RGBA 픽셀 → 밝기(0~255). 색칠 배경을 흰색으로 만들기 위해 최대 채널을 쓴다 */
export function lumAt(data, i){ return Math.max(data[i], data[i + 1], data[i + 2]); }

/** 사진 → 어두운 픽셀 표시(1/0). 선·글자 판정의 공통 바탕 */
export function darkMask(img, threshold){
  const w = Math.max(0, Math.round(num(img && img.width, 0)));
  const h = Math.max(0, Math.round(num(img && img.height, 0)));
  const data = img && img.data;
  const t = num(threshold, GRID_LUM_DARK);
  if (!w || !h || !data || data.length < w * h * 4) return null;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++){
    const row = y * w;
    for (let x = 0; x < w; x++){
      const i = (row + x) * 4;
      mask[row + x] = Math.max(data[i], data[i + 1], data[i + 2]) < t ? 1 : 0;
    }
  }
  return { width: w, height: h, mask };
}

/** 사진 가장자리의 선(액자·스캔 테두리)은 표의 선이 아니다 — 안쪽 선만 남긴다 */
function insideEdges(list, limit){
  const edge = Math.max(3, Math.round(num(limit, 3)));
  return list.filter(v => v > edge);
}

/** 한 줄(x 또는 y)별 어두운 픽셀 수 — lines 의 세로/가로 투영 */
function project(mask, axis, from, to){
  const { width: w, height: h, mask: m } = mask;
  const out = new Int32Array(axis === 'y' ? h : w);
  if (axis === 'y'){
    for (let y = 0; y < h; y++){
      let n = 0;
      const row = y * w;
      for (let x = from; x < to; x++) n += m[row + x];
      out[y] = n;
    }
  } else {
    for (let x = 0; x < w; x++) out[x] = 0;
    for (let y = from; y < to; y++){
      const row = y * w;
      for (let x = 0; x < w; x++) if (m[row + x]) out[x] += 1;
    }
  }
  return out;
}

/** 투영값 → 선 위치 배열. ratio 이상인 줄을 모으고 gap px 이내는 한 줄로 합친다 */
export function linesFromProfile(profile, minCount, gap = 3){
  const out = [];
  const n = profile ? profile.length : 0;
  for (let i = 0; i < n; i++){
    if (profile[i] < minCount) continue;
    const last = out[out.length - 1];
    if (last && i - last.to <= gap){
      last.to = i;
      if (profile[i] > profile[last.at]) last.at = i;
      continue;
    }
    out.push({ from: i, to: i, at: i, count: profile[i] });
  }
  return out.map(l => ({ from: l.from, to: l.to, at: l.at, count: l.count }));
}

/**
 * 같은 간격으로 늘어선 세로선 묶음(요일 칸) 찾기.
 *   도미노 양식은 요일 칸 7개가 88px 씩 붙어 있고, 그 오른쪽 [시간]·[보건증] 칸은 폭이 달라
 *   간격이 끊긴다. 그래서 "가장 길게 이어지는 같은 간격 구간"을 요일 칸으로 본다.
 * 반환: { blocks:[{x0,x1}], first, last } | null
 */
export function dayColumnsFromLines(vlines, opts = {}){
  const lines = (Array.isArray(vlines) ? vlines : []).map(v => num(v, NaN)).filter(Number.isFinite).sort((a, b) => a - b);
  if (lines.length < GRID_DAYS_MIN + 1) return null;
  const minGap = num(opts.minGap, GRID_MIN_DAY);
  const tol = num(opts.tol, GRID_DAY_TOL);
  const maxDays = num(opts.maxDays, GRID_DAYS_MAX);
  const gaps = [];
  for (let i = 0; i + 1 < lines.length; i++) gaps.push(lines[i + 1] - lines[i]);
  const runs = [];
  for (let start = 0; start < gaps.length; start++){
    const base = gaps[start];
    if (base < minGap) continue;
    let end = start;
    while (end + 1 < gaps.length
      && Math.abs(gaps[end + 1] - base) <= tol * base
      && (end + 2 - start) < maxDays) end += 1;
    const n = end - start + 1;
    if (n < GRID_DAYS_MIN) continue;
    let dev = 0;
    for (let k = start; k <= end; k++) dev += Math.abs(gaps[k] - base);
    runs.push({ start, end, n, base, dev });
  }
  if (!runs.length) return null;
  /* 칸 수가 많은 구간 → 간격이 고른 구간 → 왼쪽 구간 순.
     (이름 칸 폭이 요일 칸과 비슷해도 고른 쪽을 요일로 고른다) */
  runs.sort((a, b) => (b.n - a.n) || (a.dev - b.dev) || (a.start - b.start));
  const best = runs[0];
  const blocks = [];
  for (let k = 0; k < best.n; k++){
    blocks.push({ x0: lines[best.start + k], x1: lines[best.start + k + 1], mid: Math.round((lines[best.start + k] + lines[best.start + k + 1]) / 2) });
  }
  return { blocks, first: blocks[0].x0, last: blocks[blocks.length - 1].x1 };
}

/**
 * 사진 → 표 격자. 실패하면 { ok:false, why } (호출부는 기존 글자 파서로 되돌아간다).
 * 반환:
 *   { ok, width, height, hlines:[y], vlines:[x], bands:[{y0,y1}],
 *     days:[{x0,x1,mid}], nameCol:{x0,x1}, cols:[{x0,x1}]  ← 요일 오른쪽 칸(시간·보건증 등)
 *     title:{x0,y0,x1,y1} | null }
 */
export function detectScheduleGrid(img, opts = {}){
  const mask = darkMask(img, opts.lumDark);
  if (!mask) return { ok: false, why: '사진 픽셀을 읽지 못했습니다' };
  const { width: w, height: h } = mask;

  /* ① 가로선 — 사진 너비 대부분이 어두운 줄 */
  const rowProfile = project(mask, 'y', 0, w);
  const rowMin = Math.max(60, Math.round(num(opts.rowRatio, GRID_ROW_RATIO) * w));
  const hlines = insideEdges(linesFromProfile(rowProfile, rowMin).map(l => l.at), 3);
  if (hlines.length < 3) return { ok: false, why: '표의 가로선을 찾지 못했습니다(사진이 기울었거나 표가 아닐 수 있습니다)' };

  /* ② 세로선 — 표가 있는 세로 구간만 보고 센다(위아래 여백의 잡음 제거) */
  const yTop = hlines[0], yBot = hlines[hlines.length - 1];
  const colProfile = project(mask, 'x', yTop, yBot);
  const colMin = Math.max(30, Math.round(num(opts.colRatio, GRID_COL_RATIO) * Math.max(1, yBot - yTop)));
  const vlines = insideEdges(linesFromProfile(colProfile, colMin).map(l => l.at), 3);

  /* ③ 요일 칸 — 같은 간격으로 이어진 세로선 구간 */
  const day = dayColumnsFromLines(vlines, opts);
  if (!day) return { ok: false, why: '요일 칸(같은 간격으로 나뉜 열)을 찾지 못했습니다' };

  /* ④ 요일 오른쪽 칸(시간·보건증) — 요일 구간 뒤에 남은 세로선들 */
  const after = vlines.filter(x => x > day.last + 1).sort((a, b) => a - b);
  const cols = [];
  let left = day.last;
  for (const x of after){
    if (x - left < 12) { left = x; continue; }
    cols.push({ x0: left, x1: x });
    left = x;
    if (cols.length >= 2) break;
  }
  if (cols.length < 2 && left < w - 12) cols.push({ x0: left, x1: w });

  /* ⑤ 행 띠 — 가로선 사이. 띠 안에 요일 칸 세로선이 있는지도 본다(병합 칸 판별) */
  const bands = [];
  const splitXs = day.blocks.slice(1).map(b => b.x0);
  for (let i = 0; i + 1 < hlines.length; i++){
    const y0 = hlines[i], y1 = hlines[i + 1];
    if (y1 - y0 < num(opts.minBand, GRID_MIN_BAND)) continue;
    const band = { y0, y1 };
    if (splitXs.length){
      let present = 0;
      for (const x of splitXs){
        let dark = 0;
        for (let y = y0 + 1; y < y1 - 1; y++) if (mask.mask[y * w + x]) dark += 1;
        if (dark >= (y1 - y0) * 0.45) present += 1;
      }
      band.dividers = present;
      band.merged = present * 2 < splitXs.length;        /* 세로선이 거의 없으면 병합된 넓은 칸 */
    }
    /* 이름 칸 — C.S.R 처럼 왼쪽에 [근무일수][성년/미성년] 이 더 있는 줄은
       이름이 첫 칸에만 있다. 띠 안의 안쪽 세로선을 찾아 이름 칸 끝을 정한다. */
    const inner = vlines.filter(x => x > 8 && x < day.first - 4);
    let labelX1 = day.first;
    for (const x of inner){
      let dark = 0;
      for (let y = y0 + 1; y < y1 - 1; y++) if (mask.mask[y * w + x]) dark += 1;
      if (dark >= (y1 - y0) * 0.45){ labelX1 = x; break; }
    }
    band.labelX1 = labelX1;
    bands.push(band);
  }
  if (!bands.length) return { ok: false, why: '표의 줄을 나누지 못했습니다' };

  /* ⑥ 제목·날짜 띠 — 표 첫 줄 위쪽 전체(Weekly schedule · DATE : …) */
  const title = hlines[0] >= 30 ? { x0: 0, y0: 0, x1: w, y1: Math.max(hlines[0] - 1, 1) } : null;

  return {
    ok: true, width: w, height: h, hlines, vlines, bands, days: day.blocks,
    nameCol: { x0: 0, x1: Math.max(0, day.first) },
    cols, title, why: ''
  };
}

/** 칸 상자 — 선에 글자가 붙지 않도록 안쪽으로 조금 들어간다 */
export function insetBox(box, inset){
  const pad = Math.max(1, Math.round(num(inset, 3)));
  const x0 = Math.round(num(box.x0, 0)) + pad;
  const y0 = Math.round(num(box.y0, 0)) + pad;
  const x1 = Math.round(num(box.x1, 0)) - pad;
  const y1 = Math.round(num(box.y1, 0)) - pad;
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  return { x0, y0, x1, y1 };
}

/**
 * 격자 → 읽을 칸 목록(OCR 작업 계획).
 *   kind: 'title'(제목·날짜 띠) · 'label'(이름·구분 칸) · 'day'(요일 칸) · 'col'(요일 오른쪽 칸)
 *   day/io: 요일 칸이면 요일 번호와 출근('in')·퇴근('out') 구분
 *   whitelist: 숫자만 있는 칸은 숫자·점만 읽게 해 오인식을 줄인다
 */
export function cellPlan(grid, opts = {}){
  if (!grid || !grid.ok) return [];
  const out = [];
  let bandPad = 4;
  if (grid.bands.length && grid.bands[0]){
    const b0 = grid.bands[0];
    bandPad = Math.max(2, Math.round(Math.min(Math.max(1, b0.y1 - b0.y0) * 0.14, 12)));
  }
  if (grid.title && opts.title !== false){
    const box = insetBox(grid.title, Math.min(6, bandPad));
    /* 제목·날짜 띠는 글자가 이미 크다 — 더 키우면 오히려 못 읽는다(zoom 1) */
    if (box) out.push({ id: 'title', kind: 'title', band: -1, box, psm: '6', whitelist: '', zoom: 1 });
  }
  grid.bands.forEach((band, bi) => {
    const pad = Math.max(2, Math.min(bandPad, Math.round((band.y1 - band.y0) * 0.16)));
    const nameBox = insetBox({ x0: grid.nameCol.x0, y0: band.y0, x1: band.labelX1 || grid.nameCol.x1, y1: band.y1 }, pad);
    if (nameBox) out.push({ id: `b${bi}-name`, kind: 'label', band: bi, box: nameBox, psm: '7', whitelist: '' });
    /* 병합된 넓은 칸(제목·DATE·업무 안내 줄)은 요일 칸이 아니다 — 이름 칸만 읽는다 */
    if (band.merged) return;
    grid.days.forEach((d, di) => {
      const halves = [['in', d.x0, d.mid], ['out', d.mid, d.x1]];
      for (const [io, x0, x1] of halves){
        const box = insetBox({ x0, y0: band.y0, x1, y1: band.y1 }, pad);
        /* 칸에는 숫자뿐이지만 화이트리스트를 걸면 요일 머리글(Mon·Tue)까지 막힌다 —
           머리글을 읽어야 요일을 맞출 수 있으므로 글자는 그대로 두고 해석 단계에서 거른다. */
        /* 글자 칸은 워터마크를 지우고 읽는다(level) — 실측: 워터마크가 지나간 '22' 를 '72' 로 읽었다 */
        if (box) out.push({ id: `b${bi}-d${di}${io}`, kind: 'day', band: bi, day: di, io, box, psm: '7', whitelist: '', level: true });
      }
    });
    grid.cols.forEach((c, ci) => {
      const box = insetBox({ x0: c.x0, y0: band.y0, x1: c.x1, y1: band.y1 }, pad);
      if (box) out.push({ id: `b${bi}-c${ci}`, kind: 'col', band: bi, col: ci, box, psm: '7', whitelist: '' });
    });
  });
  return out;
}

/**
 * 칸 하나의 잉크(글자) 양과 색 — 글자 없는 색칠 칸(휴무)은 OCR 을 건너뛴다.
 *   ink: 어두운 픽셀 수 · colored: 채도가 높은(빨강·노랑·초록) 칸인지 · mean: 평균 밝기
 */
export function cellStats(img, box, opts = {}){
  const data = img && img.data;
  const w = Math.max(0, Math.round(num(img && img.width, 0)));
  const h = Math.max(0, Math.round(num(img && img.height, 0)));
  if (!data || !box) return { ink: 0, colored: false, mean: 255, n: 0 };
  const inkLum = num(opts.inkDark, GRID_INK_DARK);
  const x0 = Math.max(0, Math.min(w, Math.round(num(box.x0, 0))));
  const x1 = Math.max(0, Math.min(w, Math.round(num(box.x1, 0))));
  const y0 = Math.max(0, Math.min(h, Math.round(num(box.y0, 0))));
  const y1 = Math.max(0, Math.min(h, Math.round(num(box.y1, 0))));
  let ink = 0, n = 0, sum = 0, colored = 0;
  for (let y = y0; y < y1; y++){
    const row = y * w;
    for (let x = x0; x < x1; x++){
      const i = (row + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const top = Math.max(r, g, b);
      const low = Math.min(r, g, b);
      n += 1;
      sum += top;
      if (top < inkLum) ink += 1;
      if (top - low > 60 && top > 90) colored += 1;      /* 색칠된 칸(휴무 표시) */
    }
  }
  return { ink, colored: n ? colored / n > 0.25 : false, mean: n ? Math.round(sum / n) : 255, n };
}

/**
 * 계획한 칸에 잉크·색 정보를 붙이고, 읽을 가치가 없는 칸(빈 칸)에 skip 을 표시한다.
 *   · title·label 은 잉크가 없어도 계획에 남긴다(구분 칸이 비어 있을 수 있다).
 *   · day·col 은 잉크가 없으면 읽지 않는다 — 색칠 휴무 칸을 OCR 하면 엉뚱한 글자가 나온다.
 */
export function annotatePlan(img, plan, opts = {}){
  const list = Array.isArray(plan) ? plan : [];
  const minInk = num(opts.minInk, 6);
  return list.map(cell => {
    const st = cellStats(img, cell.box, opts);
    const skip = cell.kind !== 'title' && cell.kind !== 'label' && st.ink < minInk;
    return Object.assign({}, cell, { ink: st.ink, colored: st.colored, skip });
  });
}

/** 화면·보고용 한 줄 — 격자를 찾았는지, 몇 줄·몇 칸인지 */
export function gridLabel(grid){
  if (!grid || !grid.ok) return '표 격자 없음';
  return `표 격자 ${grid.bands.length}줄 × 요일 ${grid.days.length}칸`;
}
