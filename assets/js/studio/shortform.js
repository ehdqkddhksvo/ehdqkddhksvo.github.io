/* ─────────────────────────────────────────────────────────────
   studio/shortform.js — 숏폼 규격(1080×1920) · 15~30초 길이 · 빠른 컷 템포 (순수 함수)
   최예은 님 확정(v48 · 2026-12-15):
     "1080×1920(9:16 세로), 15~30초 내외 빠른 컷 전환 기본값/프리셋 지원
      (예: 기본 숏폼 15~30초 목표·빠른 템포 컷 프리셋 등, 기존 4K/세로 옵션과 충돌 없이 깔끔하게 선택 가능)"
   · 프리셋은 규격(가로×세로·fps)과 길이 목표(min~max·목표·컷 길이)를 한 번에 정한다.
   · 영상이 목표보다 길면 컷을 짧게 나눠 **시간축에 고르게** 덜어 낸다(앞부분만 남기지 않는다).
   · 자막은 덜어 낸 타임라인에 다시 맞춘다(remapCaptionsToProgram) — 사라진 구간의 자막은 버린다.
   · 목표보다 짧은 영상은 억지로 늘리지 않는다(같은 장면 반복은 숏폼에서 어색하다) — 화면에 그대로 적는다.
   모든 함수는 DOM 없이 돌아가고, 화면(views/studio.js)이 같은 값을 그대로 쓴다.
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/* 숏폼 프리셋 — 기존 4K/세로 옵션과 나란히 고를 수 있다(같은 select 안에서 섞지 않고 따로 둔다) */
export const SHORTFORM_PRESETS = Object.freeze([
  {
    id: 'shortform-15-30',
    label: '숏폼 1080×1920 · 15~30초(빠른 컷)',
    note: 'v48 기본 · 9:16 세로 · 목표 20초 · 컷 1.5초',
    w: 1080, h: 1920, fps: 30,
    minSec: 15, maxSec: 30, targetSec: 20, cutSec: 1.5
  },
  {
    id: 'shortform-15-30-4k',
    label: '숏폼 세로 4K · 15~30초(빠른 컷)',
    note: '2160×3840 · 목표 20초 · 컷 1.5초 · 인코딩이 오래 걸립니다',
    w: 2160, h: 3840, fps: 30,
    minSec: 15, maxSec: 30, targetSec: 20, cutSec: 1.5
  },
  {
    id: 'shortform-30',
    label: '숏폼 1080×1920 · 30초까지(여유 있는 컷)',
    note: '목표 30초 · 컷 2.2초 — 설명이 필요한 영상',
    w: 1080, h: 1920, fps: 30,
    minSec: 15, maxSec: 30, targetSec: 30, cutSec: 2.2
  },
  {
    id: 'full-length',
    label: '길이 제한 없음(토킹헤드 전체)',
    note: '덜어 내지 않고 편집한 길이 그대로',
    w: 1080, h: 1920, fps: 30,
    minSec: 0, maxSec: 0, targetSec: 0, cutSec: 2.2
  }
]);

export const DEFAULT_SHORTFORM_PRESET = 'shortform-15-30';
export const SHORTFORM_SEC_RANGE = Object.freeze([15, 30]);
export const SHORTFORM_CUT_RANGE = Object.freeze([1.0, 3.0]);

export function shortformById(id){
  return SHORTFORM_PRESETS.find(p => p.id === id) || SHORTFORM_PRESETS[0];
}

/* 어떤 값이 들어와도 화면이 기대하는 모양으로 */
export function normalizeShortform(src){
  const s = src && typeof src === 'object' ? src : {};
  const preset = shortformById(String(s.presetId || DEFAULT_SHORTFORM_PRESET));
  const minSec = clamp(num(s.minSec, preset.minSec), 0, 60);
  const maxSec = Math.max(minSec, clamp(num(s.maxSec, preset.maxSec), 0, 180));
  return {
    on: s.on !== false,
    presetId: preset.id,
    minSec,
    maxSec,
    targetSec: clamp(num(s.targetSec, preset.targetSec), minSec, maxSec || 180),
    cutSec: clamp(num(s.cutSec, preset.cutSec), SHORTFORM_CUT_RANGE[0], SHORTFORM_CUT_RANGE[1])
  };
}

/* 프리셋 하나 → 출력 규격 + 길이 설정(화면이 output·shortform 에 함께 쓴다) */
export function applyShortformPreset(id){
  const p = shortformById(id);
  return {
    output: { preset: p.w === 2160 ? '4k' : p.w === 720 ? '720' : '1080', width: p.w, height: p.h, fps: p.fps },
    shortform: { on: p.maxSec > 0, presetId: p.id, minSec: p.minSec, maxSec: p.maxSec, targetSec: p.targetSec, cutSec: p.cutSec }
  };
}

/* ── 타임라인 덜어 내기 ─────────────────────────────────────── */

function durationOf(item){ return Math.max(0, num(item && item.duration, 0)); }

/* 구간 하나를 cutSec 이하 조각으로 나눈다(같은 길이로) — 컷 전환이 규칙적이 된다.
   조각마다 fromStart/fromEnd(덜어 내기 전 출력 시간)를 남겨 자막을 다시 맞출 수 있게 한다. */
export function splitProgram(program, cutSec = 1.5){
  const cut = clamp(num(cutSec, 1.5), 0.4, 10);
  const out = [];
  for (const p of program || []){
    const d = durationOf(p);
    if (d <= 0.02) continue;
    const base = num(p.outStart, 0);
    const n = Math.max(1, Math.ceil(d / cut - 1e-6));
    const each = d / n;
    for (let i = 0; i < n; i++){
      const a = round(i * each);
      const b = round(i === n - 1 ? d : (i + 1) * each);
      if (b - a < 0.05) continue;
      out.push({
        ...p,
        srcStart: round(num(p.srcStart, 0) + a),
        srcEnd: round(num(p.srcStart, 0) + b),
        duration: round(b - a),
        fromStart: round(base + a),
        fromEnd: round(base + b)
      });
    }
  }
  return out;
}

/* 조각들을 시간순으로 다시 이어 붙인다(outStart 재계산 · fromStart/fromEnd 는 그대로) */
export function retimeProgram(pieces){
  let acc = 0;
  const out = [];
  for (const p of pieces || []){
    const d = durationOf(p);
    if (d <= 0.02) continue;
    const fromStart = num(p.fromStart, num(p.outStart, acc));
    out.push({ ...p, outStart: round(acc), outEnd: round(acc + d), duration: round(d), fromStart: round(fromStart), fromEnd: round(fromStart + d) });
    acc += d;
  }
  return out;
}

export function programDuration(program){
  return round((program || []).reduce((n, p) => n + durationOf(p), 0));
}

/**
 * 목표 길이(15~30초)에 맞춰 컷을 고르게 덜어 낸다.
 *  · 목표 이하(짧음): 그대로 — 억지로 늘리지 않는다(반복 재생은 숏폼에서 어색하다).
 *  · 목표 초과: cutSec 조각으로 나누고, 시간축에 고르게 목표 길이만큼 고른다.
 * @returns {{program:object[], stats:object}}
 */
export function fitToShortform(program, { minSec = 15, maxSec = 30, targetSec = 20, cutSec = 1.5 } = {}){
  const list = (program || []).filter(p => durationOf(p) > 0.02).map(p => ({
    ...p,
    fromStart: num(p.fromStart, num(p.outStart, 0)),
    fromEnd: num(p.fromEnd, num(p.fromStart, num(p.outStart, 0)) + durationOf(p))
  }));
  const total = programDuration(list);
  const min = Math.max(0, num(minSec, 15));
  const max = Math.max(min, num(maxSec, 30));
  const target = clamp(num(targetSec, 20), min || 0, max || 180);
  const stats = {
    total: round(total), target: round(target), min: round(min), max: round(max),
    cutSec: round(clamp(num(cutSec, 1.5), 0.4, 10)),
    kept: round(total), trimmed: 0, cuts: list.length, mode: 'fit', belowMin: false, pieces: 0
  };
  if (!list.length) return { program: [], stats: { ...stats, mode: 'empty', kept: 0 } };
  if (!max || total <= max + 1e-6){
    stats.belowMin = min > 0 && total < min - 1e-6;
    stats.mode = stats.belowMin ? 'short' : 'fit';
    return { program: retimeProgram(list.map(p => ({ ...p }))), stats };
  }
  /* 컷 조각으로 나눠 목표 길이만큼 고르게 고른다 */
  const pieces = splitProgram(list, stats.cutSec);
  const want = Math.min(target, max);
  const n = pieces.length;
  const avg = n ? programDuration(pieces) / n : 0;
  const k = Math.max(2, Math.min(n, Math.round(want / Math.max(0.3, avg))));
  const selected = [];
  let acc = 0;
  for (let i = 0; i < k; i++){
    /* 시간축에 고르게: 첫 조각부터 마지막 조각까지 같은 간격 */
    const idx = k === 1 ? 0 : Math.round(i * (n - 1) / (k - 1));
    const p = pieces[idx];
    if (!p || selected.includes(p)) continue;
    selected.push(p);
    acc += durationOf(p);
    if (acc >= want - 1e-6) break;
  }
  selected.sort((a, b) => num(a.fromStart, 0) - num(b.fromStart, 0));
  const fitted = retimeProgram(selected);
  const kept = programDuration(fitted);
  return {
    program: fitted,
    stats: {
      ...stats,
      kept: round(kept),
      trimmed: round(Math.max(0, total - kept)),
      cuts: fitted.length,
      mode: 'trimmed',
      pieces: n
    }
  };
}

/* ── 자막을 덜어 낸 타임라인에 다시 맞추기 ───────────────────── */

/* 옛 출력 시간 → 새 출력 시간. 덜어 낸 구간이면 null.
   프로그램 각 항목의 fromStart/fromEnd(옛 시간) → outStart(새 시간) */
export function mapOutputTime(program, t){
  for (const p of program || []){
    const a = num(p.fromStart, num(p.outStart, 0));
    const b = num(p.fromEnd, a + durationOf(p));
    if (t >= a - 1e-6 && t <= b + 1e-6) return num(p.outStart, 0) + clamp(t - a, 0, durationOf(p));
  }
  return null;
}

/**
 * 덜어 낸 뒤 프로그램을 받아 자막 시간을 새 타임라인으로 옮긴다.
 *  · 자막 시작이 사라진 구간이면 그 자막은 버린다(다른 장면 위에 글자가 남지 않게).
 *  · 자막이 컷 경계를 걸치면 남은 조각 끝까지로 줄인다.
 * @param {object[]} captions  text·text2·start·end (옛 출력 시간)
 * @param {object[]} program   덜어 낸 뒤 프로그램(outStart·duration·fromStart·fromEnd)
 */
export function remapCaptionsToProgram(captions, program, { minSec = 0.12 } = {}){
  const out = [];
  const floor = Math.max(0.05, num(minSec, 0.12));
  for (const c of captions || []){
    const start = mapOutputTime(program, num(c.start, 0));
    if (start == null) continue;
    const endAt = mapOutputTime(program, num(c.end, c.start));
    let end = endAt == null ? start + floor : endAt;
    if (end < start + floor) end = start + floor;
    out.push({ ...c, start: round(start), end: round(end) });
  }
  return out
    .sort((a, b) => a.start - b.start)
    .map((c, i) => ({ ...c, index: i + 1 }));
}

/* 화면·보고서 한 줄 */
export function shortformLine(stats, { width = 1080, height = 1920 } = {}){
  if (!stats) return '';
  const size = `${width}×${height}`;
  if (stats.mode === 'empty') return `${size} · 결과 없음`;
  if (stats.mode === 'trimmed') return `${size} · ${stats.total.toFixed(1)}초 → ${stats.kept.toFixed(1)}초(컷 ${stats.cuts}개 · ${stats.cutSec}초 간격) · 목표 ${stats.target}초`;
  if (stats.belowMin) return `${size} · ${stats.kept.toFixed(1)}초 — 목표 ${stats.min}초보다 짧아 그대로 둡니다`;
  return `${size} · ${stats.kept.toFixed(1)}초(목표 ${stats.min}~${stats.max}초 안)`;
}
