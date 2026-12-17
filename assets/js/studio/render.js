/* ─────────────────────────────────────────────────────────────
   studio/render.js — 캔버스에 배경·영상·글자를 그린다 (브라우저)
   · 영상을 넣지 않아도 9:16 샘플 배경 위에 제목·자막이 보이도록 샘플 배경을 직접 그린다.
   · 글자 배치는 studio/title-layout.js 의 같은 계산을 쓴다(DOM 미리보기와 내보내기 캔버스가 일치).
   · 좌표는 '기준 캔버스'(1080×1920)로 계산하고, 내보낼 때만 배율(예: 4K=×2)을 곱한다.
   ───────────────────────────────────────────────────────────── */
import { layoutTextBlock, TEXT_REF } from './title-layout.js';
import { TITLE_TOP_SAFE_PCT, TITLE_TOP_SAFE_GAP_PCT, CAPTION_BOTTOM_SAFE_PCT, CAPTION_BOTTOM_SAFE_GAP_PCT, CAPTION_TITLE_GAP_PCT } from './defaults.js';
import { fontFamily, FALLBACK_STACK, nearestWeight } from './fonts.js';

/* 글자 폭 측정기 — 같은 ctx 로 재고, 같은 ctx 로 그리므로 DOM/캔버스가 같은 값을 쓴다 */
export function createMeasure(ctx, { family, weight }){
  const fam = `"${family}", ${FALLBACK_STACK}`;
  return (text, { fontSize, letterSpacing = 0 }) => {
    ctx.save();
    const ls = Number(letterSpacing) || 0;
    if ('letterSpacing' in ctx){
      ctx.letterSpacing = ls + 'px';
      ctx.font = `${weight} ${fontSize}px ${fam}`;
      const w = ctx.measureText(text).width;
      ctx.restore();
      return w;
    }
    ctx.font = `${weight} ${fontSize}px ${fam}`;
    const chars = [...String(text)];
    let w = 0;
    chars.forEach((ch, i) => { w += ctx.measureText(ch).width + (i ? ls : 0); });
    ctx.restore();
    return w;
  };
}

/* 스타일 → 배치 계산
   titleTopSafe: 제목·자막 모두 상단 안전선(릴스 14% + 1.5%) 아래로 잡는다.
   예은님 피드백(2026-12-15) — 미리보기·표지·내보내기가 같은 계산을 쓴다.
   captionBottomSafe(최예은 님 확정 v47): 자막은 하단 안전선(틱톡 하단 30% → 70% 선 - 2% 여유) 위로 올린다. */
export function layoutFor(ctx, style, text, { width = TEXT_REF.w, height = TEXT_REF.h, maxLines, topSafePct = TITLE_TOP_SAFE_PCT, topSafeGapPct = TITLE_TOP_SAFE_GAP_PCT, bottomSafePct = 0, bottomSafeGapPct = 0, minTopPx = 0 } = {}){
  const family = fontFamily(style.font);
  const weight = nearestWeight(style.font, style.weight);
  const measure = createMeasure(ctx, { family, weight });
  return layoutTextBlock({
    lines: text, width, height, measure,
    fontSizePct: style.sizePct, lineHeightPct: style.lineHeightPct, letterSpacingPct: style.letterSpacingPct,
    align: style.align, yPct: style.yPct, safeMarginPct: style.safeMarginPct, boxPadPct: style.boxPadPct,
    boxOn: style.boxOn, maxLines: maxLines || style.maxLines,
    topSafePct, topSafeGapPct, bottomSafePct, bottomSafeGapPct, minTopPx
  });
}

/* 위 위치 자막의 상단 하한(px) — 제목 박스 아래 + 간격(v48 교차검수 P2)
   제목이 없거나 '아래' 위치면 0(상단 안전선만 지킨다). */
export function captionMinTopPx(titleLayout, height = TEXT_REF.h, gapPct = CAPTION_TITLE_GAP_PCT){
  if (!titleLayout || !titleLayout.ok || !titleLayout.box) return 0;
  const H = Number(height) || TEXT_REF.h;
  return titleLayout.box.y + titleLayout.box.h + H * (Number(gapPct) || 0) / 100;
}

/* 소자막이 차지하는 세로 자리(px) — 위 위치에서 큰 자막을 이만큼 내려 소자막이 '큰 자막 바로 위'에 앉을 수 있게 한다.
   (교차검수 P2: 자리가 모자라 소자막이 큰 자막을 덮었다) */
export function subReservePx(ctx, subStyle, subText, { width = TEXT_REF.w, height = TEXT_REF.h, gapPct } = {}){
  const text = String(subText == null ? '' : subText);
  if (!subStyle || !text.trim()) return 0;
  const H = Number(height) || TEXT_REF.h;
  const gap = H * (gapPct == null ? (Number(subStyle.gapPct) || 0) : Number(gapPct)) / 100;
  const one = layoutFor(ctx, subStyle, text, {
    width, height, maxLines: Math.max(1, Number(subStyle.maxLines) || 1),
    topSafePct: TITLE_TOP_SAFE_PCT, topSafeGapPct: TITLE_TOP_SAFE_GAP_PCT
  });
  return one && one.ok ? one.box.h + gap : 0;
}

/* 자막 전용 배치 — 상단·하단 안전선을 함께 지킨다(미리보기·표지·내보내기 공통)
   v48: style.zone 이 'top' 이면 상단 안전영역(립스 14% + 1.5%) 아래에, 아니면 하단 안전선(틱톡 70% - 2%) 위에 앉힌다.
   v48 교차검수 P2: 위 위치에서 제목이 있으면(opts.titleLayout) 제목 박스 아래로 내려 겹침 0. */
export function layoutForCaption(ctx, style, text, opts = {}){
  const zone = style && style.zone === 'top' ? 'top' : 'bottom';
  if (zone === 'top'){
    const H = Number(opts.height) || TEXT_REF.h;
    const topSafePct = opts.topSafePct == null ? TITLE_TOP_SAFE_PCT : opts.topSafePct;
    const topSafeGapPct = opts.topSafeGapPct == null ? TITLE_TOP_SAFE_GAP_PCT : opts.topSafeGapPct;
    const reserve = Math.max(0, Number(opts.reserveTopPx) || 0);
    const titleFloor = opts.minTopPx != null ? Number(opts.minTopPx) : captionMinTopPx(opts.titleLayout, H, opts.titleGapPct);
    /* 소자막이 보이면 그 자리(높이+간격)를 위에 비워 둔다 — 제목이 있으면 제목 아래에서부터 */
    const baseFloor = Math.max(titleFloor || 0, reserve ? H * (topSafePct + topSafeGapPct) / 100 : 0);
    const minTopPx = baseFloor + reserve;
    return layoutFor(ctx, style, text, {
      ...opts,
      topSafePct,
      topSafeGapPct,
      bottomSafePct: opts.bottomSafePct == null ? 0 : opts.bottomSafePct,
      bottomSafeGapPct: opts.bottomSafeGapPct == null ? 0 : opts.bottomSafeGapPct,
      minTopPx
    });
  }
  return layoutFor(ctx, style, text, {
    ...opts,
    bottomSafePct: opts.bottomSafePct == null ? CAPTION_BOTTOM_SAFE_PCT : opts.bottomSafePct,
    bottomSafeGapPct: opts.bottomSafeGapPct == null ? CAPTION_BOTTOM_SAFE_GAP_PCT : opts.bottomSafeGapPct
  });
}

/* Ⅴ48 — 자막 외곽선 두께(px)
   확정: "외곽선 획 두께 1~1.5px 로 얇게 기본값 조정". style.strokePx 는 기준 캔버스(1080×1920) px 이고,
   글자 크기(・배율・자동 축소)에 비례해 같은 비율로 굵어진다 — 4K 내보내기에서 2배가 된다.
   strokePx 가 없거나 0 이면 옛 값(strokePct — 글자 크기의 %)으로 돌아간다. */
export function strokeWidthFor(style, fontSize){
  const px = Number(style && style.strokePx);
  const fs = Number(fontSize) || 0;
  if (Number.isFinite(px) && px > 0){
    const refFont = TEXT_REF.h * Math.max(0.5, Number(style && style.sizePct) || 5) / 100;
    return px * fs / Math.max(1e-6, refFont);
  }
  return Math.max(0, Number(style && style.strokePct) || 0) / 100 * fs;
}

/* 소자막 배치 — 큰 자막 박스 바로 위(같은 계산을 미리보기·내보내기·표지가 같이 쓴다)
   v48 교차검수 P2 — 큰 자막이 상단 안전선에 붙어 있어 위로 올릴 자리가 없으면(제목이 있으면 그 아래도 막힘)
   큰 자막 박스 **아래**로 내려 겹침을 없앤다. 어느 쪽에 앉았는지는 layout.placement('above'|'below') 로 알린다. */
export function layoutSubCaption(ctx, style, text, { width = TEXT_REF.w, height = TEXT_REF.h, mainLayout = null, gapPct, titleLayout = null } = {}){
  const lines = String(text == null ? '' : text);
  if (!lines.trim()) return null;
  const H = Number(height) || TEXT_REF.h;
  const gap = H * (gapPct == null ? (Number(style && style.gapPct) || 0) : Number(gapPct)) / 100;
  const minTopPx = titleLayout ? captionMinTopPx(titleLayout, H) : 0;
  const opts = {
    width, height, maxLines: Math.max(1, Number(style && style.maxLines) || 1),
    topSafePct: TITLE_TOP_SAFE_PCT, topSafeGapPct: TITLE_TOP_SAFE_GAP_PCT, minTopPx
  };
  const placeAt = (topPx) => {
    const yPct = Math.max(0, Math.min(100, (topPx + (first.box.h / 2)) / H * 100));
    return layoutFor(ctx, { ...style, yPct }, lines, opts);
  };
  const first = layoutFor(ctx, style, lines, opts);
  if (!first.ok) return first;
  if (!mainLayout || !mainLayout.ok){ first.placement = 'free'; return first; }
  /* ① 큰 자막 바로 위 */
  const aboveTop = mainLayout.box.y - gap - first.box.h;
  const above = placeAt(aboveTop);
  const clearsMain = above && above.ok && (above.box.y + above.box.h) <= mainLayout.box.y - gap * 0.5;
  const clearsTop = aboveTop >= Math.max(minTopPx, H * (TITLE_TOP_SAFE_PCT + TITLE_TOP_SAFE_GAP_PCT) / 100) - 0.75;
  if (clearsMain && clearsTop){ above.placement = 'above'; return above; }
  /* ② 자리가 모자라면 큰 자막 아래 */
  const belowTop = mainLayout.box.y + mainLayout.box.h + gap;
  const below = placeAt(belowTop);
  if (below && below.ok && below.box.y >= mainLayout.box.y + mainLayout.box.h - 0.75){
    below.placement = 'below';
    return below;
  }
  above.placement = 'above-clamped';
  return above;
}

export function drawSubCaption(ctx, layout, style, scale = 1){
  if (!layout || !layout.ok) return;
  drawTextBlock(ctx, layout, style, scale);
}

export function hexToRgba(hex, alpha = 1){
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  const a = Math.min(1, Math.max(0, Number(alpha)));
  if (!m) return `rgba(0,0,0,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* 글자 블록 그리기 — 배경 박스는 하나의 직사각형 */
export function drawTextBlock(ctx, layout, style, scale = 1){
  if (!layout || !layout.ok) return;
  const s = layout;
  const px = v => v * scale;
  const family = fontFamily(style.font);
  const weight = nearestWeight(style.font, style.weight);
  if (style.boxOn && style.boxOpacity > 0){
    ctx.save();
    ctx.fillStyle = hexToRgba(style.boxColor, style.boxOpacity);
    const r = Math.min(px(s.padding) * 0.6, px(s.box.h) / 2);
    const { x, y, w, h } = s.box;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(px(x), px(y), px(w), px(h), r);
    else ctx.rect(px(x), px(y), px(w), px(h));
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.font = `${weight} ${px(s.fontSize)}px "${family}", ${FALLBACK_STACK}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = px(s.letterSpacing) + 'px';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = style.color;
  const strokePx = strokeWidthFor(style, s.fontSize);
  if (strokePx > 0){
    ctx.strokeStyle = style.strokeColor;
    ctx.lineWidth = px(strokePx) * 2;    /* CSS -webkit-text-stroke 와 같은 모양(가운데 기준) */
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
  }
  for (const line of s.lines){
    const y = px(line.centerY);
    const skew = style.italic ? -0.1405 : 0;   /* CSS skewX(-8deg) 와 같은 기울기 */
    ctx.save();
    if (skew){
      const cx = px(line.x) + px(line.width) / 2;
      ctx.translate(cx, y);          /* 줄 중심을 기준으로 기울인다(DOM transform-origin 과 같게) */
      ctx.transform(1, 0, skew, 1, 0, 0);
      ctx.translate(-cx, -y);
    }
    if (strokePx > 0) ctx.strokeText(line.text, px(line.x), y);
    ctx.fillText(line.text, px(line.x), y);
    ctx.restore();
  }
  ctx.restore();
}

/* ── 샘플 배경 ── */
const BOKEH = [
  { x: 0.18, y: 0.22, r: 0.10, a: 0.20 }, { x: 0.82, y: 0.14, r: 0.07, a: 0.16 },
  { x: 0.72, y: 0.30, r: 0.05, a: 0.14 }, { x: 0.28, y: 0.10, r: 0.045, a: 0.18 },
  { x: 0.88, y: 0.46, r: 0.08, a: 0.12 }, { x: 0.10, y: 0.42, r: 0.06, a: 0.13 },
  { x: 0.50, y: 0.08, r: 0.035, a: 0.12 }
];

export function drawSampleBackground(ctx, w, h, { mode = 'talk', t = 0, label = true } = {}){
  const g = ctx.createLinearGradient(0, 0, w * 0.35, h);
  if (mode === 'vlog'){
    g.addColorStop(0, '#2A3F52'); g.addColorStop(0.45, '#3E5A63'); g.addColorStop(1, '#1B2A33');
  } else {
    g.addColorStop(0, '#24413A'); g.addColorStop(0.5, '#2F5B4C'); g.addColorStop(1, '#152722');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  /* 보케(빛망울) — 시간에 따라 아주 천천히 움직인다 */
  ctx.save();
  const drift = Math.sin(t * 0.6) * 0.006;
  for (const b of BOKEH){
    const rg = ctx.createRadialGradient(w * (b.x + drift), h * b.y, 0, w * (b.x + drift), h * b.y, w * b.r);
    rg.addColorStop(0, `rgba(255,238,200,${b.a})`);
    rg.addColorStop(1, 'rgba(255,238,200,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(w * (b.x + drift), h * b.y, w * b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (mode === 'talk'){
    /* 인물 구도 가이드 — 어깨·머리 실루엣 */
    ctx.save();
    const cxm = w / 2;
    const headR = w * 0.19;
    const headY = h * 0.40;
    const body = ctx.createLinearGradient(0, h * 0.55, 0, h);
    body.addColorStop(0, 'rgba(9,20,17,0.55)');
    body.addColorStop(1, 'rgba(9,20,17,0.15)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(cxm, h * 1.02, w * 0.62, h * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(9,20,17,0.5)';
    ctx.beginPath();
    ctx.arc(cxm, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    /* 브이로그 — 바닥·창가 느낌 */
    ctx.save();
    ctx.fillStyle = 'rgba(10,22,28,0.45)';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = Math.max(1, w * 0.004);
    for (let i = 1; i < 6; i++){
      ctx.beginPath();
      ctx.moveTo(0, h * (0.62 + i * 0.075));
      ctx.lineTo(w, h * (0.62 + i * 0.075));
      ctx.stroke();
    }
    ctx.restore();
  }

  if (label){
    /* 안내는 아래쪽에 작게 — 제목·자막 자리를 가리지 않는다 */
    ctx.save();
    ctx.font = `600 ${Math.round(w * 0.024)}px ${FALLBACK_STACK}`;
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('샘플 배경 · 영상을 넣으면 이 자리에 영상이 그려집니다', Math.round(w * 0.04), Math.round(h * 0.975));
    ctx.restore();
  }
}

/* 인물 턱선 가이드 — 자막 기본 위치(턱 바로 아래)를 눈으로 맞출 때 */
export function drawChinGuide(ctx, w, h, { yPct = 64, label = true } = {}){
  const y = h * yPct / 100;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,209,102,0.75)';
  ctx.lineWidth = Math.max(1, w * 0.0035);
  ctx.setLineDash([w * 0.02, w * 0.014]);
  ctx.beginPath();
  ctx.moveTo(w * 0.06, y);
  ctx.lineTo(w * 0.94, y);
  ctx.stroke();
  ctx.setLineDash([]);
  if (label){
    ctx.font = `600 ${Math.round(w * 0.024)}px ${FALLBACK_STACK}`;
    ctx.fillStyle = 'rgba(255,209,102,0.9)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('자막 기준선(턱 바로 아래)', w * 0.06, y - h * 0.006);
  }
  ctx.restore();
}

/* 영상 한 프레임 — 9:16 을 꽉 채우고, 토킹헤드는 인물이 위쪽에 오도록 조금 올린다 */
export function drawVideoCover(ctx, video, w, h, { mode = 'talk' } = {}){
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  if (!vw || !vh) return false;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (w - dw) / 2;
  const focus = mode === 'talk' ? 0.5 : 0.42;
  const dy = (h - dh) * focus;
  ctx.drawImage(video, dx, dy, dw, dh);
  return true;
}

/* 미리보기/내보내기 공통 프레임 — 배경(영상 또는 샘플) */
export function drawBackdrop(ctx, { width = TEXT_REF.w, height = TEXT_REF.h, video = null, mode = 'talk', t = 0, label = true }){
  ctx.clearRect(0, 0, width, height);
  let drew = false;
  if (video && video.readyState >= 2){
    try { drew = drawVideoCover(ctx, video, width, height, { mode }); } catch (e){ drew = false; }
  }
  if (!drew) drawSampleBackground(ctx, width, height, { mode, t, label });
  return drew;
}

/* ── v46: 로고 워터마크 · PIP/B-roll · 엔딩 CTA · 크로마키 · 키워드 색 강조 ── */

/* 워터마크 자리 — 기준 캔버스 px (position: tl/tr/bl/br) */
export function watermarkRect(image, { width = TEXT_REF.w, height = TEXT_REF.h, sizePct = 16, marginPct = 4, position = 'br' } = {}){
  const iw = (image && (image.naturalWidth || image.width)) || 1;
  const ih = (image && (image.naturalHeight || image.height)) || 1;
  const w = Math.max(8, width * Math.max(2, Number(sizePct) || 16) / 100);
  const h = w * ih / Math.max(1, iw);
  const m = width * Math.max(0, Number(marginPct) || 0) / 100;
  const x = position === 'tl' || position === 'bl' ? m : width - w - m;
  const y = position === 'tl' || position === 'tr' ? m : height - h - m;
  return { x, y, w, h };
}

/* 로고 워터마크 그리기 — 투명 PNG 를 투명도·위치·크기대로 */
export function drawWatermark(ctx, image, opts = {}){
  if (!image) return false;
  const { width = TEXT_REF.w, height = TEXT_REF.h, opacity = 0.9, scale = 1 } = opts;
  const r = watermarkRect(image, opts);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, Number(opacity) || 0.9));
  ctx.drawImage(image, r.x * scale, r.y * scale, r.w * scale, r.h * scale);
  ctx.restore();
  return true;
}

/* PIP/B-roll 사진·영상 한 컷 — rect 는 캔버스 대비 0~1 비율 */
export function drawOverlayMedia(ctx, media, { width = TEXT_REF.w, height = TEXT_REF.h, rect = {}, opacity = 1, scale = 1, border = true } = {}){
  if (!media) return false;
  const mw = media.naturalWidth || media.videoWidth || media.width || 1;
  const mh = media.naturalHeight || media.videoHeight || media.height || 1;
  const x = (Number(rect.x) || 0) * width * scale;
  const y = (Number(rect.y) || 0) * height * scale;
  const w = Math.max(8, (Number(rect.w) || 0.4) * width * scale);
  const h = Math.max(8, (Number(rect.h) || 0.3) * height * scale);
  /* 원본 비율 유지(잘라 채움) */
  const k = Math.max(w / mw, h / mh);
  const dw = mw * k;
  const dh = mh * k;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, Number(opacity) || 1));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.05);
  else ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(media, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
  if (border){
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, width * scale * 0.004);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.05);
    else ctx.rect(x, y, w, h);
    ctx.stroke();
    ctx.restore();
  }
  return true;
}

/* 엔딩 CTA 카드 — 마지막에 덧붙이는 정지 카드(제목·문구). 내장 음원·폰트 없음 */
export function drawCtaCard(ctx, { width = TEXT_REF.w, height = TEXT_REF.h, text = '', sub = '', style = {} } = {}){
  const g = ctx.createLinearGradient(0, 0, width * 0.3, height);
  g.addColorStop(0, '#12352A');
  g.addColorStop(1, '#0A1B15');
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  const main = String(text || '').trim();
  const small = String(sub || '').trim();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxW = width * 0.86;
  let size = Math.round(height * (Number(style.sizePct) || 7) / 100);
  /* 긴 문구는 두 줄로 나누고, 그래도 넘치면 글자를 줄여 화면 안에 넣는다 */
  let lines = main.split(/\n/).filter(Boolean).slice(0, 2);
  if (!lines.length) lines = [''];
  const fontOf = sz => `800 ${sz}px "Pretendard", system-ui, sans-serif`;
  const widthOf = (t, sz) => { ctx.font = fontOf(sz); return ctx.measureText(t).width; };
  if (lines.length === 1 && widthOf(lines[0], size) > maxW && lines[0].includes(' ')){
    const words = lines[0].split(' ');
    let best = null;
    for (let i = 1; i < words.length; i++){
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const w = Math.max(widthOf(a, size), widthOf(b, size));
      if (!best || w < best.w) best = { a, b, w };
    }
    if (best) lines = [best.a, best.b];
  }
  const widest = Math.max(...lines.map(l => widthOf(l, size)));
  if (widest > maxW) size = Math.max(18, Math.floor(size * maxW / widest));
  ctx.fillStyle = style.color || '#FFFFFF';
  ctx.font = fontOf(size);
  const lineH = size * 1.18;
  lines.forEach((l, i) => ctx.fillText(l, width / 2, height * 0.48 + (i - (lines.length - 1) / 2) * lineH));
  if (small){
    let ssize = Math.round(size * 0.42);
    while (ssize > 14 && widthOf(small, ssize) > maxW) ssize -= 2;
    ctx.font = `600 ${ssize}px "Pretendard", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillText(small, width / 2, height * 0.48 + (lines.length - 1) / 2 * lineH + size * 1.1);
  }
  ctx.restore();
}

/* ── 크로마키 — 단색 배경(초록)을 빼고 영상을 얹는다. ML 없이 픽셀 거리로만 판정 ── */
let chromaCanvas = null;
function hexRgb(hex){
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return { r: 0, g: 255, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * 영상 한 프레임을 크로마키로 그린다.
 * @param {number} tolerance 0.05~0.9 (키 색과의 RGB 거리 허용치)
 * @param {number} softness 가장자리 부드럽게(0~1)
 */
export function drawChromaVideo(ctx, video, { width = TEXT_REF.w, height = TEXT_REF.h, key = '#00FF00', tolerance = 0.32, softness = 0.18, mode = 'talk' } = {}){
  const vw = video && video.videoWidth;
  const vh = video && video.videoHeight;
  if (!vw || !vh) return false;
  const maxW = 960;
  const scale = Math.min(1, maxW / vw);
  const cw = Math.max(2, Math.round(vw * scale));
  const ch = Math.max(2, Math.round(vh * scale));
  if (!chromaCanvas){
    chromaCanvas = document.createElement('canvas');
  }
  if (chromaCanvas.width !== cw || chromaCanvas.height !== ch){
    chromaCanvas.width = cw;
    chromaCanvas.height = ch;
  }
  const cctx = chromaCanvas.getContext('2d', { willReadFrequently: true });
  cctx.clearRect(0, 0, cw, ch);
  cctx.drawImage(video, 0, 0, cw, ch);
  let data;
  try { data = cctx.getImageData(0, 0, cw, ch); } catch (e){ return false; }
  const px = data.data;
  const k = hexRgb(key);
  const tol = Math.max(0.02, Number(tolerance) || 0.32) * 441.67;   /* RGB 거리 최대 √(3·255²) */
  const soft = Math.max(1, tol * (1 + Math.max(0, Number(softness) || 0)));
  for (let i = 0; i < px.length; i += 4){
    const dr = px[i] - k.r;
    const dg = px[i + 1] - k.g;
    const db = px[i + 2] - k.b;
    const d = Math.sqrt(dr * dr + dg * dg + db * db);
    if (d < tol) px[i + 3] = 0;
    else if (d < soft) px[i + 3] = Math.round(255 * (d - tol) / Math.max(1, soft - tol));
  }
  cctx.putImageData(data, 0, 0);
  /* 9:16 채우기(잘라 채움) */
  const s = Math.max(width / cw, height / ch);
  const dw = cw * s;
  const dh = ch * s;
  const focus = mode === 'talk' ? 0.5 : 0.42;
  ctx.drawImage(chromaCanvas, (width - dw) / 2, (height - dh) * focus, dw, dh);
  return true;
}

/* 글자 폭 재기 — createMeasure 와 같은 방식(자간 포함) */
function widthOf(ctx, text, { fontSize, letterSpacing = 0 }){
  const ls = Number(letterSpacing) || 0;
  if ('letterSpacing' in ctx){
    const was = ctx.letterSpacing;
    ctx.letterSpacing = ls + 'px';
    const w = ctx.measureText(String(text)).width;
    ctx.letterSpacing = was;
    return w;
  }
  let w = 0;
  [...String(text)].forEach((ch, i) => { w += ctx.measureText(ch).width + (i ? ls : 0); });
  return w;
}

/* 키워드 색 강조 줄 그리기 — 배치는 layoutFor 그대로, 낱말별 색만 바꾼다.
   v48: 자막이 최대 2줄이므로 줄별 runs 를 받는다.
   @param {Array<Array<{text,emphasis}>>|Array<{text,emphasis}>} runsPerLine  줄별 runs (한 줄이면 runs 하나) */
export function drawRichCaption(ctx, layout, style, runsPerLine, { scale = 1, emphasisColor } = {}){
  if (!layout || !layout.ok || !layout.lines.length) return;
  const px = v => v * scale;
  const family = fontFamily(style.font);
  const weight = nearestWeight(style.font, style.weight);
  const strokePx = strokeWidthFor(style, layout.fontSize);
  const perLine = (Array.isArray(runsPerLine) && runsPerLine.length && Array.isArray(runsPerLine[0]))
    ? runsPerLine
    : [Array.isArray(runsPerLine) && runsPerLine.length ? runsPerLine : []];
  layout.lines.forEach((line, i) => {
    const runs = perLine[i] || [];
    ctx.save();
    ctx.font = `${weight} ${px(layout.fontSize)}px "${family}", ${FALLBACK_STACK}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = px(layout.letterSpacing) + 'px';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (strokePx > 0){
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = px(strokePx) * 2;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
    }
    const y = line.centerY;
    if (style.italic){
      const skew = -0.1405;
      const cx = px(line.x) + px(line.width) / 2;
      ctx.translate(cx, px(y));
      ctx.transform(1, 0, skew, 1, 0, 0);
      ctx.translate(-cx, -px(y));
    }
    let x = line.x;
    const list = runs.length ? runs : [{ text: line.text, emphasis: false }];
    for (const r of list){
      const t = r.text;
      if (!t) continue;
      if (strokePx > 0) ctx.strokeText(t, px(x), px(y));
      ctx.fillStyle = r.emphasis ? (emphasisColor || style.emphasisColor || '#FFF3A8') : style.color;
      ctx.fillText(t, px(x), px(y));
      x += widthOf(ctx, t, { fontSize: px(layout.fontSize), letterSpacing: px(layout.letterSpacing) }) / scale;
    }
    ctx.restore();
  });
}

/* 옛 이름 — 한 줄 강조 그리기(내보내기·다른 곳 호환) */
export function drawRichTextLine(ctx, layout, style, runs, opts = {}){
  drawRichCaption(ctx, layout, style, runs, opts);
}
