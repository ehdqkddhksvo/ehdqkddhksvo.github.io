/* ─────────────────────────────────────────────────────────────
   studio/render.js — 캔버스에 배경·영상·글자를 그린다 (브라우저)
   · 영상을 넣지 않아도 9:16 샘플 배경 위에 제목·자막이 보이도록 샘플 배경을 직접 그린다.
   · 글자 배치는 studio/title-layout.js 의 같은 계산을 쓴다(DOM 미리보기와 내보내기 캔버스가 일치).
   · 좌표는 '기준 캔버스'(1080×1920)로 계산하고, 내보낼 때만 배율(예: 4K=×2)을 곱한다.
   ───────────────────────────────────────────────────────────── */
import { layoutTextBlock, TEXT_REF } from './title-layout.js';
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

/* 스타일 → 배치 계산 */
export function layoutFor(ctx, style, text, { width = TEXT_REF.w, height = TEXT_REF.h, maxLines } = {}){
  const family = fontFamily(style.font);
  const weight = nearestWeight(style.font, style.weight);
  const measure = createMeasure(ctx, { family, weight });
  return layoutTextBlock({
    lines: text, width, height, measure,
    fontSizePct: style.sizePct, lineHeightPct: style.lineHeightPct, letterSpacingPct: style.letterSpacingPct,
    align: style.align, yPct: style.yPct, safeMarginPct: style.safeMarginPct, boxPadPct: style.boxPadPct,
    boxOn: style.boxOn, maxLines: maxLines || style.maxLines
  });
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
  const strokePx = (Number(style.strokePct) || 0) / 100 * s.fontSize;
  if (strokePx > 0){
    ctx.strokeStyle = style.strokeColor;
    ctx.lineWidth = px(strokePx) * 2;    /* CSS -webkit-text-stroke 와 같은 모양(가운데 기준) */
    ctx.lineJoin = 'round';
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
export function drawChinGuide(ctx, w, h, { yPct = 74, label = true } = {}){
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
