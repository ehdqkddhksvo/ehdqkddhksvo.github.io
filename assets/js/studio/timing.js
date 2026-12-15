/* ─────────────────────────────────────────────────────────────
   studio/timing.js — 구간 배속(0.8~1.5x)과 자막·프로그램 시간 재계산 (순수 함수)
   대표님 확정 스펙(Issue #44 · 2026-12-15 16:22):
     "구간별 배속(0.8~1.5x, preservesPitch 음정 유지) 및 자막/SRT 시간 재계산"
   · 배속 구간은 '컷편집이 끝난 편집 타임라인' 위의 초 구간이다. 예: 3.0~6.0초를 1.25배.
   · 영상 원본은 그대로 두고, 재생할 때 playbackRate(0.8~1.5) + preservesPitch=true 로 속도만 바꾼다.
   · 출력 시간은 구간마다 (길이 ÷ 배속) 으로 줄어드므로, 자막·프로그램·SRT 시간을 여기서 다시 계산한다.
   ───────────────────────────────────────────────────────────── */

export const SPEED_MIN = 0.8;
export const SPEED_MAX = 1.5;
export const SPEED_PRESETS = Object.freeze([0.8, 0.9, 1, 1.1, 1.25, 1.5]);

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/* 배속 구간 목록 정리 — 0.8~1.5 로 자르고, 겹치면 뒤 구간을 잘라 낸다 */
export function normalizeSpeedSegments(list, { duration = 0 } = {}){
  const total = Math.max(0, num(duration, 0));
  const src = (Array.isArray(list) ? list : [])
    .filter(s => s && Number.isFinite(Number(s.start)) && Number.isFinite(Number(s.end)))
    .map(s => ({
      start: Math.max(0, num(s.start, 0)),
      end: Math.max(0, num(s.end, 0)),
      rate: Math.round(clamp(num(s.rate, 1), SPEED_MIN, SPEED_MAX) * 100) / 100
    }))
    .filter(s => s.end > s.start + 0.05)
    .filter(s => total <= 0 || s.start < total)
    .map(s => ({ ...s, end: total > 0 ? Math.min(s.end, total) : s.end }))
    .sort((a, b) => a.start - b.start);
  const out = [];
  for (const s of src){
    const prev = out[out.length - 1];
    if (prev && s.start < prev.end){
      /* 겹치면 앞 구간을 이긴다 — 뒤 구간은 앞 구간이 끝난 뒤부터 */
      if (s.end <= prev.end + 0.05) continue;
      out.push({ ...s, start: prev.end });
    } else out.push(s);
  }
  return out.filter(s => s.end > s.start + 0.05);
}

/* 한 시점의 배속 */
export function speedAt(t, segments){
  const x = num(t, 0);
  for (const s of segments || []) if (x >= s.start - 1e-6 && x < s.end - 1e-6) return s.rate;
  return 1;
}

/**
 * 배속 시간 지도 — 컷편집 타임라인(초) ↔ 배속 적용 출력(초)
 * @param {{start:number,end:number,rate:number}[]} segments
 * @param {number} duration 컷편집 타임라인 전체 길이(초)
 */
export function buildSpeedMap(segments, duration){
  const total = Math.max(0, num(duration, 0));
  const segs = normalizeSpeedSegments(segments, { duration: total });
  /* 구간 경계로 나눈 조각들 — 각 조각은 배속이 일정하다 */
  const pieces = [];
  let cursor = 0;
  for (const s of segs){
    if (s.start > cursor + 1e-6) pieces.push({ start: cursor, end: s.start, rate: 1 });
    pieces.push({ start: s.start, end: s.end, rate: s.rate });
    cursor = s.end;
  }
  if (total > cursor + 1e-6) pieces.push({ start: cursor, end: total, rate: 1 });
  let acc = 0;
  for (const p of pieces){
    p.outStart = acc;
    p.duration = (p.end - p.start) / p.rate;
    p.outEnd = acc + p.duration;
    acc += p.duration;
  }
  const mapped = acc;

  const toOut = (t) => {
    const x = num(t, 0);
    if (x <= 0) return 0;
    for (const p of pieces){
      if (x <= p.end + 1e-6) return round(p.outStart + Math.max(0, x - p.start) / p.rate);
    }
    return round(mapped);
  };
  const toSrc = (outT) => {
    const x = Math.max(0, num(outT, 0));
    for (const p of pieces){
      if (x <= p.outEnd + 1e-6) return round(p.start + Math.max(0, x - p.outStart) * p.rate);
    }
    return round(total);
  };
  return {
    segments: segs,
    pieces,
    duration: round(total),
    outDuration: round(mapped),
    speedSegments: segs.length,
    toOut,
    toSrc,
    /* 화면에 보여 줄 요약 — 1x 구간은 빼고 적는다 */
    line: segs.length
      ? segs.map(s => `${round(s.start)}–${round(s.end)}초 ×${s.rate}`).join(' · ')
      : '배속 없음(전 구간 1x)'
  };
}

/**
 * 프로그램(컷편집 결과)에 배속을 적용 — 조각을 배속 구간 경계에서 나누고 rate 를 붙인다.
 * 결과의 outStart/duration 은 배속이 적용된 최종 출력 시간이다.
 */
export function applySpeedToProgram(program, segments){
  const list = Array.isArray(program) ? program : [];
  const preTotal = list.reduce((n, p) => n + Math.max(0, num(p.duration, 0)), 0);
  const segs = normalizeSpeedSegments(segments, { duration: preTotal });
  const out = [];
  let acc = 0;
  for (const p of list){
    const dur = Math.max(0, num(p.duration, 0));
    if (!dur) continue;
    const pStart = num(p.outStart, 0);
    const pEnd = pStart + dur;
    const cuts = [pStart, pEnd];
    for (const s of segs){
      if (s.start > pStart + 1e-6 && s.start < pEnd - 1e-6) cuts.push(s.start);
      if (s.end > pStart + 1e-6 && s.end < pEnd - 1e-6) cuts.push(s.end);
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++){
      const a = cuts[i];
      const b = cuts[i + 1];
      if (b - a <= 1e-6) continue;
      const rate = speedAt((a + b) / 2, segs);
      const outDur = (b - a) / rate;
      out.push({
        ...p,
        srcStart: round(num(p.srcStart, 0) + (a - pStart)),
        srcEnd: round(num(p.srcStart, 0) + (b - pStart)),
        outStart: round(acc),
        outEnd: round(acc + outDur),
        duration: round(outDur),
        rate,
        speedFrom: round(a),
        speedTo: round(b)
      });
      acc += outDur;
    }
  }
  return out;
}

/* 자막 시간을 배속 출력 시간으로 옮긴다(SRT·미리보기가 같은 값을 쓴다) */
export function retimeCaptionsForSpeed(captions, segments, { duration = 0 } = {}){
  const list = Array.isArray(captions) ? captions : [];
  if (!list.length) return [];
  const total = duration || list.reduce((m, c) => Math.max(m, num(c.end, 0)), 0);
  const map = buildSpeedMap(segments, total);
  if (!map.speedSegments) return list.slice();
  return list.map((c, i) => {
    const start = map.toOut(num(c.start, 0));
    const end = Math.max(start + 0.12, map.toOut(num(c.end, start + 0.12)));
    return { ...c, start: round(start), end: round(end), index: i + 1 };
  }).sort((a, b) => a.start - b.start).map((c, i) => ({ ...c, index: i + 1 }));
}

/* 배속 구간 한 줄 요약(화면·계획 JSON 공용) */
export function speedLine(segments){
  const segs = normalizeSpeedSegments(segments, {});
  if (!segs.length) return '배속 없음(전 구간 1x)';
  return segs.map(s => `${round(s.start)}–${round(s.end)}초 ×${s.rate}`).join(' · ');
}
