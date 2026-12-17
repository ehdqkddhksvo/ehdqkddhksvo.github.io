/* ─────────────────────────────────────────────────────────────
   studio/title-layout.js — 제목·자막 글자 배치 계산 (순수 함수)
   대표님 지시(2026-12-15 #132) 그대로:
     · 제목 두 줄은 글자 크기를 바꿀 때 같은 크기로 같이 커진다 → 두 줄이 fontSize 하나를 공유한다.
     · 배경 박스는 줄마다 따라가지 않고 가장 긴 줄 기준 하나의 직사각형 → 박스는 rect 하나.
     · 글씨가 박스나 화면(안전 여백) 밖으로 삐져나오면 두 줄을 같은 비율로 줄여 넣는다 → 같은 배율.
   DOM 없이 테스트하려고 글자 폭은 measure(text, {fontSize, letterSpacing}) 로 주입받는다.
   좌표 단위는 '기준 캔버스'(TEXT_REF = 1080×1920) px 이고, 미리보기·내보내기는 배율만 곱한다.
   ───────────────────────────────────────────────────────────── */

export const TEXT_REF = Object.freeze({ w: 1080, h: 1920 });

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/* 줄 나누기 — 빈 줄은 버리고, 최대 줄 수까지만 (제목 2줄 · 자막 1줄) */
export function normalizeLines(input, maxLines = 2){
  const raw = Array.isArray(input)
    ? input
    : String(input == null ? '' : input).split(/\r?\n/);
  const out = [];
  for (const r of raw){
    const t = String(r == null ? '' : r).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    out.push(t);
    if (out.length >= Math.max(1, maxLines)) break;
  }
  return out;
}

/* 계단식 축소 — 폭이 fontSize 에 정확히 비례하지 않는 폰트(힌팅·커닝)도 들어오도록 반복 계산 */
const SHRINK_STEPS = 10;

/**
 * 글자 블록 하나(제목 또는 자막)를 배치한다.
 * @param {object} o
 * @param {string[]|string} o.lines         줄 목록(또는 '\n' 포함 문자열)
 * @param {number} o.width                  캔버스 폭(기준 px)
 * @param {number} o.height                 캔버스 높이(기준 px)
 * @param {(text:string, m:{fontSize:number,letterSpacing:number})=>number} o.measure  글자 폭 측정
 * @param {number} o.fontSizePct            글자 크기 — 캔버스 높이의 %
 * @param {number} o.lineHeightPct          줄 높이 — 글자 크기의 배수
 * @param {number} o.letterSpacingPct       자간 — 글자 크기의 %
 * @param {'left'|'center'|'right'} o.align 정렬(박스 위치도 함께 정렬)
 * @param {number} o.yPct                   블록 세로 중심 — 캔버스 높이의 %
 * @param {number} o.topSafePct             상단 안전선 — 캔버스 높이의 % (0 = 적용 안 함). 예은님 피드백(2026-12-15): 제목이 릴스·틱톡·클립 상단 UI 밴드에 걸리지 않게
 * @param {number} o.topSafeGapPct          상단 안전선과 배경 박스 사이 최소 간격 — 캔버스 높이의 %
 * @param {number} o.minTopPx               박스 위쪽의 하한(px) — 제목 박스 아래로 밀어 겹치지 않게 할 때(v48 교차검수 P2).
 *                                          상단 안전선보다 아래면 그쪽을 따른다.
 * @param {number} o.bottomSafePct          하단 안전선 — 캔버스 높이의 % (0 = 적용 안 함). 예은님 확정(v47, 2026-12-15 17:2x): 자막이 틱톡·릴스 하단 UI 밴드(최대 30%)에 걸리지 않게
 * @param {number} o.bottomSafeGapPct       하단 안전선과 배경 박스 사이 최소 간격 — 캔버스 높이의 %
 * @param {number} o.safeMarginPct          안전 여백 — 캔버스 폭의 %
 * @param {number} o.boxPadPct              배경 박스 여백 — 글자 크기의 %
 * @param {boolean} o.boxOn                 배경 박스 사용
 * @param {number} o.maxLines               최대 줄 수
 * @param {boolean} o.shrink                화면·박스 밖으로 나가면 같은 비율로 줄인다
 * @param {number} o.minFontPct             자동 축소 하한 — 캔버스 높이의 %
 */
export function layoutTextBlock(o = {}){
  const W = Math.max(1, num(o.width, TEXT_REF.w));
  const H = Math.max(1, num(o.height, TEXT_REF.h));
  const maxLines = Math.max(1, Math.round(num(o.maxLines, 2)));
  const lines = normalizeLines(o.lines, maxLines);
  const align = ['left', 'center', 'right'].includes(o.align) ? o.align : 'center';
  const yPct = clamp(num(o.yPct, 15), 0, 100);
  const topSafePct = clamp(num(o.topSafePct, 0), 0, 100);
  const topSafeGapPct = clamp(num(o.topSafeGapPct, 0), 0, 100);
  const bottomSafePct = clamp(num(o.bottomSafePct, 0), 0, 100);
  const bottomSafeGapPct = clamp(num(o.bottomSafeGapPct, 0), 0, 100);
  const safeMarginPct = clamp(num(o.safeMarginPct, 5), 0, 20);
  const boxOn = o.boxOn !== false;
  const boxPadPct = clamp(num(o.boxPadPct, 28), 0, 120);
  const lineHeightPct = clamp(num(o.lineHeightPct, 1.15), 0.8, 3);
  const fontSizePct = clamp(num(o.fontSizePct, 9), 0.5, 40);
  const letterSpacingPct = clamp(num(o.letterSpacingPct, 0), -20, 40);
  const minFontPct = clamp(num(o.minFontPct, 1.2), 0.2, 40);
  const shrink = o.shrink !== false;
  const measure = typeof o.measure === 'function' ? o.measure : ((t, m) => t.length * m.fontSize * 0.6);

  const margin = W * safeMarginPct / 100;
  const availW = Math.max(1, W - margin * 2);
  const availH = Math.max(1, H - margin * 2);
  const baseFontSize = H * fontSizePct / 100;

  const block = (fontSize) => {
    const letterSpacing = fontSize * letterSpacingPct / 100;
    const pad = boxOn ? fontSize * boxPadPct / 100 : 0;
    const lineHeight = fontSize * lineHeightPct;
    const widths = lines.map(t => Math.max(0, num(measure(t, { fontSize, letterSpacing }), 0)));
    const contentW = widths.reduce((m, w) => Math.max(m, w), 0);
    const contentH = lineHeight * Math.max(lines.length, 1);
    return { fontSize, letterSpacing, pad, lineHeight, widths,
      boxW: contentW + pad * 2, boxH: contentH + pad * 2 };
  };

  let m = block(baseFontSize);
  let scaled = false;
  if (shrink && lines.length){
    for (let i = 0; i < SHRINK_STEPS; i++){
      if (m.boxW <= availW + 0.5 && m.boxH <= availH + 0.5) break;
      const k = Math.min(availW / Math.max(m.boxW, 1e-6), availH / Math.max(m.boxH, 1e-6));
      const next = Math.max(H * minFontPct / 100, m.fontSize * k);
      if (next >= m.fontSize - 0.05) break;
      const nm = block(next);
      if (nm.boxW > m.boxW + 0.01 || nm.boxH > m.boxH + 0.01) break;  /* 더 커지면 멈춘다 */
      m = nm;
      scaled = true;
    }
  }

  const fits = lines.length > 0 && m.boxW <= availW + 0.5 && m.boxH <= availH + 0.5;
  const anchorY = H * yPct / 100;
  let boxY = anchorY - m.boxH / 2;
  const maxY = H - margin - m.boxH;
  /* 상단 안전선(릴스 상단 14% + 여유) — 배경 박스 위쪽이 여기보다 올라가지 않는다.
     기본값을 내려도 글자 크기·줄 수에 따라 다시 올라올 수 있어, 그리기 단계에서 한 번 더 막는다.
     v48 교차검수 P2 — minTopPx 는 '이미 제목이 앉은 자리'로, 자막을 제목 아래로 내릴 때 쓴다. */
  const minTopPx = Math.max(0, num(o.minTopPx, 0));
  const topLimitBase = topSafePct > 0 ? Math.max(margin, H * (topSafePct + topSafeGapPct) / 100) : margin;
  const topLimit = Math.max(topLimitBase, minTopPx);
  const wantY = boxY;
  boxY = clamp(boxY, Math.min(topLimit, maxY), Math.max(topLimit, maxY));
  const topPushed = boxY > wantY + 0.01;                      /* 안전선 때문에 아래로 밀림 */
  const topClamped = (topSafePct > 0 || minTopPx > 0) && boxY <= topLimit + 0.01; /* 안전선에 붙어 있음 */
  /* 하단 안전선(틱톡 하단 30% → 70% 선 - 여유) — 배경 박스 아래쪽이 이 선을 넘지 않는다.
     자막을 아래로 내리거나 글자를 크게 해도 하단 UI 밴드에 걸리지 않게 그리기 단계에서 막는다. */
  const bottomLimit = bottomSafePct > 0 ? Math.min(maxY + m.boxH, H * (100 - bottomSafePct - bottomSafeGapPct) / 100) : H - margin;
  const wantBottomY = boxY;
  if (bottomSafePct > 0){
    const maxBoxY = bottomLimit - m.boxH;                    /* 박스 하단이 안전선 위 */
    /* 상단 안전선 아래는 지킨다 — 둘 다 걸리면 상단을 우선(위로 올리지 않는다) */
    boxY = Math.max(Math.min(boxY, maxBoxY), Math.min(boxY, topLimit));
  }
  const bottomPushed = bottomSafePct > 0 && boxY < wantBottomY - 0.01;   /* 안전선 때문에 위로 올려짐 */
  const bottomClamped = bottomSafePct > 0 && boxY + m.boxH >= bottomLimit - 0.01; /* 안전선에 붙어 있음 */
  let boxX;
  if (align === 'left') boxX = margin;
  else if (align === 'right') boxX = W - margin - m.boxW;
  else boxX = (W - m.boxW) / 2;
  boxX = clamp(boxX, 0, Math.max(0, W - m.boxW));

  const items = lines.map((text, i) => {
    const width = m.widths[i];
    let x;
    if (align === 'left') x = boxX + m.pad;
    else if (align === 'right') x = boxX + m.boxW - m.pad - width;
    else x = boxX + (m.boxW - width) / 2;
    const top = boxY + m.pad + i * m.lineHeight;
    return { text, width, x, top, height: m.lineHeight, centerY: top + m.lineHeight / 2 };
  });

  const warnings = [];
  if (scaled) warnings.push('auto-shrink');
  if (!fits && lines.length) warnings.push('overflow');
  if (topPushed) warnings.push('top-safe-zone');
  if (bottomPushed) warnings.push('bottom-safe-zone');

  return {
    ok: lines.length > 0,
    lines: items,
    text: items.map(l => l.text).join('\n'),
    fontSize: m.fontSize,
    baseFontSize,
    scale: baseFontSize ? m.fontSize / baseFontSize : 1,
    autoShrunk: scaled,
    letterSpacing: m.letterSpacing,
    lineHeight: m.lineHeight,
    padding: m.pad,
    /* 하나의 직사각형 — 줄마다 따로 그리지 않는다 */
    box: { x: boxX, y: boxY, w: m.boxW, h: m.boxH },
    blockWidth: m.boxW,
    blockHeight: m.boxH,
    align,
    yPct,
    anchorY,
    /* 상단 안전선 — 미리보기·내보내기가 같은 값을 쓴다 */
    topSafe: { pct: topSafePct, gapPct: topSafeGapPct, y: topLimit, baseY: topLimitBase, minTopPx, pushed: topPushed, atLimit: topClamped },
    /* 하단 안전선 — 자막이 틱톡·릴스 하단 UI 밴드에 걸리지 않게 */
    bottomSafe: { pct: bottomSafePct, gapPct: bottomSafeGapPct, y: bottomLimit, pushed: bottomPushed, atLimit: bottomClamped },
    availWidth: availW,
    availHeight: availH,
    fits,
    overflow: { w: Math.max(0, m.boxW - availW), h: Math.max(0, m.boxH - availH) },
    warnings,
    maxLines
  };
}

/* 미리보기 배율 — 기준 캔버스(1080×1920) 좌표를 화면 px 로 */
export function scaleLayout(layout, factor){
  const f = num(factor, 1);
  if (!layout || !f || f === 1) return layout;
  const s = v => v * f;
  return {
    ...layout,
    lines: layout.lines.map(l => ({ ...l, x: s(l.x), width: s(l.width), top: s(l.top), height: s(l.height), centerY: s(l.centerY) })),
    fontSize: s(layout.fontSize),
    letterSpacing: s(layout.letterSpacing),
    lineHeight: s(layout.lineHeight),
    padding: s(layout.padding),
    box: { x: s(layout.box.x), y: s(layout.box.y), w: s(layout.box.w), h: s(layout.box.h) }
  };
}

/* 화면에 그대로 쓰는 한 줄 요약 */
export function layoutSummary(layout, { scale = 1 } = {}){
  if (!layout || !layout.ok) return '글자 없음';
  const lines = layout.lines.length;
  const box = `${Math.round(layout.box.w * scale)}×${Math.round(layout.box.h * scale)}px`;
  const shrunk = layout.autoShrunk ? ` · 자동 축소 ${Math.round(layout.scale * 100)}%` : '';
  const top = layout.topSafe && layout.topSafe.atLimit && layout.topSafe.pushed
    ? ` · 상단 ${layout.topSafe.pct}% 안전선 아래로 내림` : '';
  const bottom = layout.bottomSafe && layout.bottomSafe.atLimit && layout.bottomSafe.pushed
    ? ` · 하단 ${layout.bottomSafe.pct}% 안전선 위로 올림` : '';
  return `${lines}줄 · 박스 ${box}${shrunk}${top}${bottom}${layout.fits ? '' : ' · 화면 밖'}`;
}
