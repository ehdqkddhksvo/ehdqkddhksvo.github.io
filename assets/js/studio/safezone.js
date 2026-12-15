/* ─────────────────────────────────────────────────────────────
   studio/safezone.js — 릴스·틱톡·네이버클립 UI 가림 영역(세이프존) 가이드
   대표님 확정 스펙(Issue #44 · 2026-12-15 16:22):
     "9:16 미리보기에 릴스·틱톡·네이버클립 UI 가림 영역(세이프존) 가이드를 켜고 끌 수 있게"
   · 수치(2026-12-15 예은님 비서실 확정 전달): 인스타그램 릴스 상단 14%·우측 15%·하단 28% /
     틱톡 상단 13%·우측 16%·하단 30% / 네이버 클립 상단 12%·우측 14%·하단 26%(쇼핑·장소 스티커 쓰면 하단 ~28%).
   · 화면(미리보기)에만 그리고, **내보내기 영상·표지 PNG 에는 절대 넣지 않는다**.
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

/* 세이프존 정의 — insetPct 는 화면 가장자리에서 가려지는 비율(%) */
export const SAFE_ZONES = Object.freeze([
  {
    id: 'reels',
    name: '릴스',
    color: 'rgba(255,209,102,0.95)',
    insetPct: { top: 14, right: 15, bottom: 28, left: 0 },
    estimate: false,
    note: '상단 14% · 우측 15% · 하단 28% (안전 918×1114)',
    sub: ''
  },
  {
    id: 'tiktok',
    name: '틱톡',
    color: 'rgba(120,220,255,0.95)',
    insetPct: { top: 13, right: 16, bottom: 30, left: 0 },
    estimate: false,
    note: '상단 13% · 우측 16% · 하단 30% (안전 907×1094)',
    sub: ''
  },
  {
    id: 'naverclip',
    name: '네이버클립',
    color: 'rgba(146,255,196,0.95)',
    insetPct: { top: 12, right: 14, bottom: 26, left: 0 },
    estimate: false,
    note: '상단 12% · 우측 14% · 하단 26%',
    sub: '쇼핑·장소 스티커를 쓰면 하단이 ~28%까지 올라옵니다'
  }
]);

export const SAFE_ZONE_NOTE = '세이프존 가이드는 미리보기에만 그립니다 — 내보낸 영상·표지 PNG 에는 들어가지 않습니다.';

export function safeZoneIds(list = SAFE_ZONES){ return list.map(z => z.id); }

export function normalizeSafeZones(raw){
  const ids = Array.isArray(raw) ? raw : [];
  return SAFE_ZONES.filter(z => ids.includes(z.id)).map(z => z.id);
}

export function safeZoneOf(id){
  return SAFE_ZONES.find(z => z.id === id) || null;
}

/* 세이프존 안전 사각형 — 기준 캔버스(1080×1920) px */
export function safeRect(zoneId, { width = 1080, height = 1920 } = {}){
  const z = safeZoneOf(zoneId);
  if (!z) return null;
  const w = Math.max(1, num(width, 1080));
  const h = Math.max(1, num(height, 1920));
  const left = w * z.insetPct.left / 100;
  const right = w - w * z.insetPct.right / 100;
  const top = h * z.insetPct.top / 100;
  const bottom = h - h * z.insetPct.bottom / 100;
  return {
    id: z.id,
    name: z.name,
    x: left, y: top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
    insetPct: { ...z.insetPct },
    estimate: z.estimate
  };
}

/* 미리보기 전용 그리기 — 내보내기 경로(exporter)에서는 이 함수를 부르지 않는다 */
export function drawSafeZones(ctx, width, height, ids = []){
  const list = normalizeSafeZones(ids);
  if (!list.length) return 0;
  ctx.save();
  list.forEach((id, order) => {
    const z = safeZoneOf(id);
    const r = safeRect(id, { width, height });
    if (!r) return;
    ctx.save();
    /* 가려지는 영역을 반투명으로 칠하고, 안전 영역은 점선으로 */
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, 0, width, r.y);
    ctx.fillRect(0, r.y + r.h, width, height - (r.y + r.h));
    ctx.fillRect(0, r.y, r.x, r.h);
    ctx.fillRect(r.x + r.w, r.y, width - (r.x + r.w), r.h);
    ctx.strokeStyle = z.color;
    ctx.lineWidth = Math.max(1, width * 0.0035);
    ctx.setLineDash([width * 0.018, width * 0.012]);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.setLineDash([]);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.round(width * 0.026)}px system-ui, sans-serif`;
    ctx.fillStyle = z.color;
    const labelY = r.y + height * (0.006 + order * 0.05);
    ctx.fillText(`${z.name} 세이프존`, r.x + width * 0.02, labelY);
    ctx.font = `600 ${Math.round(width * 0.019)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillText(z.note, r.x + width * 0.02, labelY + height * 0.026);
    if (z.sub){
      ctx.fillStyle = 'rgba(255,255,255,0.66)';
      ctx.fillText(z.sub, r.x + width * 0.02, labelY + height * 0.042);
      /* 스티커를 쓰면 하단이 더 올라온다 — 보조선(28%) */
      if (id === 'naverclip'){
        const y = height * (1 - 0.28);
        ctx.strokeStyle = 'rgba(146,255,196,0.5)';
        ctx.setLineDash([width * 0.01, width * 0.01]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  });
  ctx.restore();
  return list.length;
}

/* 화면에 보여 줄 요약 */
export function safeZoneLine(ids){
  const list = normalizeSafeZones(ids);
  if (!list.length) return '세이프존 가이드 꺼짐';
  return list.map(id => {
    const z = safeZoneOf(id);
    return `${z.name}(${z.insetPct.top}/${z.insetPct.right}/${z.insetPct.bottom}%)`;
  }).join(' · ') + ' — 미리보기 전용(내보내기 제외)';
}
