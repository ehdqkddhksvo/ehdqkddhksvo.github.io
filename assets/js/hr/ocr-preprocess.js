/* ─────────────────────────────────────────────────────────────
   hr/ocr-preprocess.js — 근무표 사진 전처리 (Canvas · 브라우저 전용)
   ─────────────────────────────────────────────────────────────
   v49 · 무료 OCR 인식률을 올리기 위해 사진을 표 읽기에 좋은 상태로 만든다.
     · 해상도 업스케일 — 긴 변이 작으면 표의 작은 글자가 뭉개진다(기본 목표 1800px).
     · 그레이스케일 — 종이 사진의 노란 조명·색 번짐을 없앤다.
     · 대비 보정 — 표의 연한 회색 선·글자를 진하게 만든다(S 자 커브, 흰 배경은 그대로).
   · 계산(plan)은 순수 함수라 Node 테스트로 검증하고, 픽셀 처리는 브라우저에서만 돈다.
   · 원본 사진은 저장하지 않는다. 화면에 그릴 canvas 만 만들고, 반영 시 원본 파일은
     기존 엑셀과 같은 Drive 보관 경로(/secure/driveConfig)로만 보낸다(설정된 경우).
   ───────────────────────────────────────────────────────────── */

/** 전처리 방식 — 미리보기 시트의 '다시 인식' 선택지 */
export const PREPROCESS_MODES = [
  { id: 'auto', label: '자동', hint: '업스케일 + 그레이스케일 + 대비 보정' },
  { id: 'strong', label: '강한 대비', hint: '흐리거나 그림자가 진 사진' },
  { id: 'raw', label: '원본', hint: '사진 상태 그대로' }
];

export const PREPROCESS_MAX_EDGE = 2400;
export const PREPROCESS_TARGET_EDGE = 1800;
export const PREPROCESS_MIN_EDGE = 1000;

/** 대상 긴 변(px) — 방식별 */
export function targetEdgeFor(mode){
  if (mode === 'raw') return 0;
  if (mode === 'strong') return 2200;
  return PREPROCESS_TARGET_EDGE;
}

/**
 * 사진 크기 + 방식 → 처리 계획(순수)
 *   { mode, scale, width, height, grayscale, contrast, sharpen, label }
 * 확대는 2.5배까지만(메모리·속도), 원본이 충분히 크면 축소하지 않는다.
 */
export function preprocessPlan(size, mode = 'auto'){
  const w = Math.max(1, Math.round(Number(size && size.width) || 0));
  const h = Math.max(1, Math.round(Number(size && size.height) || 0));
  const m = PREPROCESS_MODES.some(x => x.id === mode) ? mode : 'auto';
  const target = targetEdgeFor(m);
  const longEdge = Math.max(w, h);
  let scale = 1;
  if (target && longEdge > 0){
    scale = target / longEdge;
    if (scale > 2.5) scale = 2.5;
    if (scale < 0.5) scale = 0.5;               /* 아주 큰 사진은 절반까지만 줄인다 */
  }
  const nb = PREPROCESS_MODES.find(x => x.id === m) || PREPROCESS_MODES[0];
  return {
    mode: m,
    scale: Math.round(scale * 100) / 100,
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    grayscale: m !== 'raw',
    contrast: m === 'raw' ? 1 : (m === 'strong' ? 1.65 : 1.28),
    sharpen: m === 'strong',
    label: nb.label,
    why: m === 'raw' ? '사진 그대로 — 글자가 또렷하면 이쪽이 낫습니다'
      : (scale > 1.02 ? `긴 변 ${target}px 로 키우고 ` : '') + (m === 'strong' ? '대비를 강하게' : '회색조·대비 보정')
  };
}

/**
 * 대비 보정 곡선(S 자) — amount 1 = 그대로. 128 근처만 벌리고 흰색·검정은 살짝만 민다.
 * 반환은 256칸 Uint8Array(픽셀 값 → 새 값).
 */
export function contrastCurve(amount){
  const a = Number.isFinite(Number(amount)) ? Number(amount) : 1;
  const k = Math.max(0, Math.min(3, a));
  const curve = new Uint8Array(256);
  for (let i = 0; i < 256; i++){
    const x = (i - 128) / 128;                     /* -1 ~ 1 */
    const y = k === 1 ? x : Math.sign(x) * Math.pow(Math.abs(x), 1 / k);
    const v = Math.round(128 + y * 127);
    curve[i] = Math.max(0, Math.min(255, v));
  }
  return curve;
}

/** 사진 크기 → 처리 후 크기 */
export function scaledSize(size, plan){
  const p = plan || preprocessPlan(size, 'auto');
  return { width: p.width, height: p.height };
}

/* ── 표 칸용 명암 재매김(레벨) ──────────────────────────────────
   2026-12-16 실측: 엑셀 '1 페이지' 워터마크(연회색)가 숫자 위를 지나면 '22' 를 '72' 로 읽었다.
   워터마크·색칠 배경은 밝고 글자는 어두우므로, lo 아래는 검정·hi 위는 흰색으로 펴면
   글자 가장자리의 회색은 남기고 워터마크만 지워진다(이진화처럼 가장자리를 없애지 않는다). */
export const LEVEL_LO = 35;
export const LEVEL_HI = 145;

/** RGBA 픽셀 → 레벨 재매김 (순수). img 를 직접 고치지 않고 새 배열을 돌려준다 */
export function levelPixels(img, lo = LEVEL_LO, hi = LEVEL_HI){
  const w = Math.max(0, Math.round(Number(img && img.width) || 0));
  const h = Math.max(0, Math.round(Number(img && img.height) || 0));
  const src = img && img.data;
  const out = new Uint8ClampedArray(w * h * 4);
  if (!src) return { width: w, height: h, data: out };
  const a = Math.max(0, Math.min(200, Number(lo)));
  const b = Math.max(a + 1, Math.min(255, Number(hi)));
  const k = 255 / (b - a);
  for (let i = 0; i < out.length; i += 4){
    const v = src[i];
    const n = v <= a ? 0 : (v >= b ? 255 : Math.round((v - a) * k));
    out[i] = n; out[i + 1] = n; out[i + 2] = n; out[i + 3] = 255;
  }
  return { width: w, height: h, data: out };
}

/** 화면 안내 한 줄 */
export function planLabel(plan){
  const p = plan || {};
  const bits = [];
  if (p.scale && p.scale !== 1) bits.push(`×${p.scale}`);
  if (p.grayscale) bits.push('회색조');
  if (p.contrast && p.contrast !== 1) bits.push(`대비 ${p.contrast}`);
  if (p.sharpen) bits.push('선명하게');
  return (p.label || '자동') + (bits.length ? ' · ' + bits.join(' · ') : ' · 원본 그대로');
}

/* ── 브라우저 픽셀 처리 (Node 테스트에서는 부르지 않는다) ── */

/** 파일 → ImageBitmap(없는 브라우저는 Image) */
export async function loadImage(file){
  if (typeof createImageBitmap === 'function'){
    try { return await createImageBitmap(file); } catch (e) { /* 아래 Image 로 재시도 */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('사진을 열지 못했습니다'));
      img.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

/**
 * 파일 → 처리된 canvas. 실패하면 원본 그대로의 canvas 를 돌려준다(인식은 계속).
 * 반환: { canvas, width, height, plan, ms, degraded }
 */
export async function preprocessImage(file, mode = 'auto'){
  const t0 = Date.now();
  const img = await loadImage(file);
  const srcW = img.width || img.naturalWidth || 0;
  const srcH = img.height || img.naturalHeight || 0;
  const plan = preprocessPlan({ width: srcW, height: srcH }, mode);
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas, width: plan.width, height: plan.height, plan, ms: Date.now() - t0, degraded: true };
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (typeof img.close === 'function') img.close();
  if (!plan.grayscale && !plan.sharpen) return { canvas, width: canvas.width, height: canvas.height, plan, ms: Date.now() - t0, degraded: false };
  try {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    const curve = contrastCurve(plan.contrast);
    for (let i = 0; i < px.length; i += 4){
      /* 회색조는 최대 채널로 — 색칠한 칸(빨강·노랑·초록)은 밝게, 검정 글자는 그대로 어둡게.
         밝기 가중평균(0.299·0.587·0.114)을 쓰면 빨강 칸이 76 으로 떨어져 글자와 구분이 안 된다. */
      const gray = Math.max(px[i], px[i + 1], px[i + 2]);
      const v = curve[gray];
      px[i] = v; px[i + 1] = v; px[i + 2] = v;
    }
    ctx.putImageData(data, 0, 0);
    if (plan.sharpen) sharpen(ctx, canvas.width, canvas.height);
    return { canvas, width: canvas.width, height: canvas.height, plan, ms: Date.now() - t0, degraded: false };
  } catch (e){
    return { canvas, width: canvas.width, height: canvas.height, plan, ms: Date.now() - t0, degraded: true };
  }
}

/* 3x3 샤프닝(가운데 5, 상하좌우 -1) — 표의 얇은 선을 살린다 */
function sharpen(ctx, w, h){
  if (w < 3 || h < 3) return;
  const src = ctx.getImageData(0, 0, w, h);
  const out = ctx.createImageData(w, h);
  const a = src.data, b = out.data;
  for (let y = 1; y < h - 1; y++){
    for (let x = 1; x < w - 1; x++){
      const i = (y * w + x) * 4;
      const c = a[i] * 5 - a[i - 4] - a[i + 4] - a[i - w * 4] - a[i + w * 4];
      const v = c < 0 ? 0 : (c > 255 ? 255 : c);
      b[i] = b[i + 1] = b[i + 2] = v;
      b[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}
