/* ─────────────────────────────────────────────────────────────
   studio/audiomix.js — 사운드 보관함 소리 · 오디오 덕킹 · 잡음 제거 · 음량 자동 맞춤 (순수 계산 + Web Audio 체인)
   대표님 확정 스펙(Issue #44 · 2026-12-15 16:22):
     "말소리 구간에는 BGM 볼륨이 자동으로 낮아지게(오디오 덕킹)",
     "주변 잡음 제거", "클립별 음량 자동 맞춤(-14 LUFS 기준)"
   · 정적 사이트라 서버·ML 이 없다. 잡음 제거는 Web Audio 의 하이패스·노치·컴프레서(3단)이고,
     음량은 ITU-R BS.1770 의 K-weighting 필터와 게이팅을 순수 JS 로 옮겨 '근사 LUFS' 를 잰다(정밀 측정기 아님).
   · 덕킹은 말한 구간(spans)에서 BGM GainNode 를 6~12dB 낮추고 0.15초/0.45초 램프로 돌아온다(캡컷 방식).
   ───────────────────────────────────────────────────────────── */

export const TARGET_LUFS = -14;
export const DUCK_MIN_DB = 6;
export const DUCK_MAX_DB = 12;

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

export function dbToGain(db){ return Math.pow(10, num(db, 0) / 20); }
export function gainToDb(gain){ const g = Math.max(1e-9, num(gain, 1)); return 20 * Math.log10(g); }

/* ── v48 — 컷(구간)별 음량 균일화 ───────────────────────────
   최예은 님 확정: "Web Audio API/오디오 분석 기반으로 각 컷의 음량(RMS/피크)을 측정해 컷별 게인을
   균일화하고, 현장 소리를 날리지 않고 살린 채(필요 시 노이즈 억제/덕킹과 조화) 미리보기 및 내보내기 오디오에 반영."
   · 클립 단위(-14 LUFS 근사)는 이미 있고, 여기서는 **컷마다** 잰다 — 컷 사이 음량 차이를 줄인다.
   · 기준은 컷들의 중간값(median)이다. 목표 LUFS 로 통째로 올리는 일은 클립 게인이 맡는다(이중 상승 방지).
   · 올리고 내리는 폭은 ±maxDb(기본 6dB)로 제한한다 — 말소리가 갑자기 커졌다 작아지는 '펌핑'을 막는다.
   · 현장 소리는 없애지 않는다(원본 소리를 0으로 두지 않는 설정과 함께 쓴다). */

/* 프레임(20ms 세기) 중 [a,b) 구간만 */
export function framesInRange(frames, a, b){
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return (Array.isArray(frames) ? frames : []).filter(f => f && Number.isFinite(f.db) && f.t >= lo - 1e-6 && f.t < hi);
}

/* 값 목록의 중간값 */
export function median(values){
  const a = (values || []).filter(v => Number.isFinite(v)).slice().sort((x, y) => x - y);
  if (!a.length) return NaN;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

/**
 * 컷(프로그램 구간)별 음량을 재고 균일화 게인을 낸다.
 * @param {{clipIndex:number,srcStart:number,srcEnd:number,outStart:number,duration:number}[]} program
 * @param {{clipIndex:number,frames:{t:number,db:number}[],noAudio?:boolean}[]} clipFrames  클립별 분석 프레임
 * @param {{maxDb?:number, minSec?:number}} o
 * @returns {{cuts:object[], gains:object[], line:string, spreadBefore:number, spreadAfter:number, measured:number}}
 */
export function cutLoudness(program, clipFrames, { maxDb = 6, minSec = 0.25 } = {}){
  const byClip = new Map();
  for (const cf of clipFrames || []) if (cf) byClip.set(Number(cf.clipIndex), cf);
  const max = clamp(num(maxDb, 6), 1, 12);
  const cuts = [];
  for (const p of program || []){
    const d = num(p.duration, 0);
    if (d < Math.max(0.05, num(minSec, 0.25))) continue;
    const cf = byClip.get(Number(p.clipIndex));
    const a = num(p.srcStart, 0);
    const b = num(p.srcEnd, a + d);
    const frames = cf ? framesInRange(cf.frames, a, b) : [];
    if (!frames.length){
      cuts.push({ index: cuts.length + 1, clipIndex: Number(p.clipIndex), start: round(num(p.outStart, 0)), end: round(num(p.outStart, 0) + d),
        lufs: null, rmsDb: null, peakDb: null, gainDb: 0, silent: true });
      continue;
    }
    const m = loudnessFromFrames(frames);
    const peak = frames.reduce((mx, f) => Math.max(mx, num(f.db, -100)), -100);
    cuts.push({
      index: cuts.length + 1,
      clipIndex: Number(p.clipIndex),
      start: round(num(p.outStart, 0)),
      end: round(num(p.outStart, 0) + d),
      lufs: Number.isFinite(m.lufs) ? round(m.lufs, 1) : null,
      rmsDb: round(m.rmsDb, 1),
      peakDb: round(peak, 1),
      gainDb: 0,
      silent: false
    });
  }
  const measured = cuts.filter(c => Number.isFinite(c.lufs));
  if (!measured.length){
    return { cuts, gains: cuts.map(c => ({ start: c.start, end: c.end, gainDb: 0 })), line: '컷 음량을 재지 못했습니다(소리 없음)', spreadBefore: 0, spreadAfter: 0, measured: 0 };
  }
  const mid = median(measured.map(c => c.lufs));
  for (const c of cuts){
    if (!Number.isFinite(c.lufs)){ c.gainDb = 0; continue; }
    /* 중간값에 맞춰 올리고 내리기 — 폭은 ±maxDb */
    c.gainDb = round(clamp(mid - c.lufs, -max, max), 1);
  }
  const loud = cuts.map(c => (Number.isFinite(c.lufs) ? c.lufs : null)).filter(v => v != null);
  const after = cuts.filter(c => Number.isFinite(c.lufs)).map(c => c.lufs + c.gainDb);
  const spreadBefore = round(loud.length > 1 ? Math.max(...loud) - Math.min(...loud) : 0, 1);
  const spreadAfter = round(after.length > 1 ? Math.max(...after) - Math.min(...after) : 0, 1);
  return {
    cuts,
    gains: cuts.map(c => ({ start: c.start, end: c.end, gainDb: c.gainDb })),
    line: cutGainLine({ cuts, spreadBefore, spreadAfter, measured: measured.length }),
    spreadBefore,
    spreadAfter,
    measured: measured.length
  };
}

/* 화면·보고서 한 줄 */
export function cutGainLine(res = {}){
  const cuts = (res.cuts || []).filter(c => Number.isFinite(c.lufs));
  if (!cuts.length) return '컷별 음량 없음';
  const up = cuts.filter(c => c.gainDb > 0.1).map(c => c.gainDb);
  const down = cuts.filter(c => c.gainDb < -0.1).map(c => c.gainDb);
  const range = up.length || down.length
    ? `${up.length ? '+' + round(Math.max(...up), 1) : ''}${up.length && down.length ? ' / ' : ''}${down.length ? round(Math.min(...down), 1) : ''}dB`
    : '0dB';
  return `컷 ${cuts.length}곳 음량 맞춤(보정 ${range}) · 차이 ${res.spreadBefore == null ? 0 : res.spreadBefore}dB → ${res.spreadAfter == null ? 0 : res.spreadAfter}dB`;
}

/* 컷별 게인을 GainNode 자동화로 건다(내보내기) — 컷 경계마다 짧은 램프
   offset(v48 교차검수 P1): 자동화 시각의 기준점(초). AudioContext 는 페이지 하나에 공유되어
   분석·미리보기로 이미 currentTime 이 흘러 있으므로, 0초 기준으로 걸면 모든 이벤트가 '과거'가 되어
   마지막 값 하나로 붕괴한다(내보낸 파일에서 컷별 게인이 사라지던 원인).
   내보내기는 녹음을 시작한 시각(ac.currentTime)을 offset 으로 넘긴다. */
export function scheduleCutGains(param, gains, { attack = 0.03, offset = 0 } = {}){
  if (!param) return [];
  const a = Math.max(0.005, num(attack, 0.03));
  const t0 = Math.max(0, num(offset, 0));
  try { param.cancelScheduledValues(0); } catch (e){ /* */ }
  const list = (gains || []).filter(g => g && Number.isFinite(g.start));
  let prev = list.length ? num(list[0].gainDb, 0) : 0;
  try { param.setValueAtTime(dbToGain(prev), t0); } catch (e){ /* */ }
  for (const g of list){
    const t = t0 + Math.max(0, num(g.start, 0));
    const gain = dbToGain(num(g.gainDb, 0));
    try {
      param.setValueAtTime(dbToGain(prev), Math.max(t0, t - a));
      param.linearRampToValueAtTime(gain, t);
    } catch (e){ /* 자동화 미지원 */ }
    prev = num(g.gainDb, 0);
  }
  return list;
}

/* 컷 하나의 게인(미리보기 계산용) */
export function cutGainAt(t, gains){
  let g = 0;
  for (const one of gains || []){
    if (t >= num(one.start, 0) - 1e-6) g = num(one.gainDb, 0);
    else break;
  }
  return g;
}

/* ── K-weighting (ITU-R BS.1770) — 48kHz 기준 계수를 임의 샘플레이트로 계산한다 ── */
export function kWeightingCoeffs(sampleRate = 48000){
  const sr = Math.max(8000, num(sampleRate, 48000));
  /* 1단: 고역 보정(high shelf) — G=4dB, f0≈1681.97Hz, Q≈0.7072 */
  const G = 3.999843853973347, Q1 = 0.7071752369554196, f1 = 1681.974450955533;
  const K1 = Math.tan(Math.PI * f1 / sr);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const a0 = 1 + K1 / Q1 + K1 * K1;
  const shelf = {
    b0: (Vh + Vb * K1 / Q1 + K1 * K1) / a0,
    b1: 2 * (K1 * K1 - Vh) / a0,
    b2: (Vh - Vb * K1 / Q1 + K1 * K1) / a0,
    a1: 2 * (K1 * K1 - 1) / a0,
    a2: (1 - K1 / Q1 + K1 * K1) / a0
  };
  /* 2단: 저역 차단(high pass) — f0≈38.14Hz, Q≈0.5003 */
  const Q2 = 0.5003270373238773, f2 = 38.13547087602444;
  const K2 = Math.tan(Math.PI * f2 / sr);
  const a02 = 1 + K2 / Q2 + K2 * K2;
  const hp = {
    b0: 1 / a02, b1: -2 / a02, b2: 1 / a02,
    a1: 2 * (K2 * K2 - 1) / a02,
    a2: (1 - K2 / Q2 + K2 * K2) / a02
  };
  return { shelf, hp };
}

function biquad(samples, c){
  const out = new Float64Array(samples.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++){
    const x0 = samples[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
  }
  return out;
}

/**
 * 샘플 → 근사 LUFS(모노) — 400ms 블록(75% 겹침) + -70 LUFS 절대 게이트 + -10dB 상대 게이트.
 * @param {Float32Array|number[]} samples
 * @param {number} sampleRate
 */
export function measureLoudness(samples, sampleRate = 48000){
  const src = samples && samples.length ? Float64Array.from(samples) : new Float64Array(0);
  if (!src.length) return { lufs: -Infinity, rmsDb: -100, blocks: 0, gated: 0 };
  const c = kWeightingCoeffs(sampleRate);
  const filtered = biquad(biquad(src, c.shelf), c.hp);
  const block = Math.max(1, Math.round(sampleRate * 0.4));
  const hop = Math.max(1, Math.round(block / 4));
  const powers = [];
  let rmsSum = 0;
  for (let i = 0; i + block <= filtered.length; i += hop){
    let sum = 0;
    for (let j = 0; j < block; j++){ const v = filtered[i + j]; sum += v * v; }
    powers.push(sum / block);
  }
  for (let i = 0; i < src.length; i++) rmsSum += src[i] * src[i];
  const rmsDb = round(gainToDb(Math.sqrt(rmsSum / src.length)), 1);
  if (!powers.length) return { lufs: -Infinity, rmsDb, blocks: 0, gated: 0 };
  const lufsOf = (p) => -0.691 + 10 * Math.log10(Math.max(1e-12, p));
  const abs = powers.filter(p => lufsOf(p) > -70);
  if (!abs.length) return { lufs: -Infinity, rmsDb, blocks: powers.length, gated: 0 };
  const rel = lufsOf(abs.reduce((n, p) => n + p, 0) / abs.length) - 10;
  const gated = abs.filter(p => lufsOf(p) > rel);
  const mean = (gated.length ? gated : abs).reduce((n, p) => n + p, 0) / (gated.length || abs.length);
  return { lufs: round(lufsOf(mean), 1), rmsDb, blocks: powers.length, gated: gated.length };
}

/* 20ms 세기 흐름(음수 dBFS) → 근사 LUFS — 영상 클립은 소리를 다시 읽지 않고 분석값으로 잰다 */
export function loudnessFromFrames(frames, { sampleRate = 48000 } = {}){
  const f = (Array.isArray(frames) ? frames : []).filter(x => x && Number.isFinite(x.db));
  if (!f.length) return { lufs: -Infinity, rmsDb: -100, blocks: 0, gated: 0 };
  /* 400ms(20프레임) 블록의 평균 파워 — K-weighting 없이 dBFS 근사(스펙이 허용한 '근사') */
  const blockFrames = Math.max(1, Math.round(0.4 / 0.02));
  const powers = [];
  for (let i = 0; i + blockFrames <= f.length; i += Math.max(1, Math.round(blockFrames / 4))){
    let sum = 0;
    for (let j = 0; j < blockFrames; j++){ const db = f[i + j].db; sum += db <= -99 ? 0 : Math.pow(10, db / 10); }
    powers.push(sum / blockFrames);
  }
  const rmsDb = round(gainToDb(Math.sqrt(f.reduce((n, x) => n + Math.pow(10, x.db / 10), 0) / f.length)), 1);
  if (!powers.length) return { lufs: rmsDb, rmsDb, blocks: 0, gated: 0 };
  const lufsOf = (p) => -0.691 + 10 * Math.log10(Math.max(1e-12, p));
  const abs = powers.filter(p => lufsOf(p) > -70);
  if (!abs.length) return { lufs: rmsDb, rmsDb, blocks: powers.length, gated: 0 };
  const rel = lufsOf(abs.reduce((n, p) => n + p, 0) / abs.length) - 10;
  const gated = abs.filter(p => lufsOf(p) > rel);
  const base = gated.length ? gated : abs;
  return { lufs: round(lufsOf(base.reduce((n, p) => n + p, 0) / base.length), 1), rmsDb, blocks: powers.length, gated: base.length };
}

/* 목표(-14 LUFS)까지 올리거나 내릴 dB — 너무 많이 올려 잡음을 키우지 않게 제한한다 */
export function normalizationGainDb(lufs, target = TARGET_LUFS, { maxGainDb = 15, minGainDb = -15 } = {}){
  if (!Number.isFinite(Number(lufs))) return 0;
  return round(clamp(num(target, TARGET_LUFS) - num(lufs, 0), num(minGainDb, -15), num(maxGainDb, 15)), 1);
}

export function loudnessLine(m, { target = TARGET_LUFS } = {}){
  if (!m || !Number.isFinite(Number(m.lufs))) return '음량을 재지 못했습니다(소리 없음)';
  const g = normalizationGainDb(m.lufs, target);
  return `근사 ${round(m.lufs, 1)} LUFS · ${g > 0 ? '+' : ''}${g}dB → ${target} LUFS`;
}

/* ── 오디오 덕킹 ── */

/* 말한 구간을 앞뒤 여유만큼 넓혀 겹치지 않게 합친다 */
export function duckZones(spans, { pre = 0.1, post = 0.25 } = {}){
  const list = (Array.isArray(spans) ? spans : [])
    .filter(s => s && num(s.end, 0) > num(s.start, 0))
    .map(s => ({ start: Math.max(0, num(s.start, 0) - Math.max(0, num(pre, 0.1))), end: num(s.end, 0) + Math.max(0, num(post, 0.25)) }))
    .sort((a, b) => a.start - b.start);
  const out = [];
  for (const z of list){
    const prev = out[out.length - 1];
    if (prev && z.start <= prev.end) prev.end = Math.max(prev.end, z.end);
    else out.push({ ...z });
  }
  return out;
}

/** 덕킹 게인 곡선(시간 오름차순) — 1 → depth(내려감) → 1(복귀) */
export function duckPoints(spans, { duration = 0, depthDb = 9, attack = 0.15, release = 0.45, pre = 0.1, post = 0.25 } = {}){
  const total = Math.max(0, num(duration, 0));
  const depth = dbToGain(-clamp(num(depthDb, 9), DUCK_MIN_DB, DUCK_MAX_DB));
  const a = Math.max(0.02, num(attack, 0.15));
  const r = Math.max(0.05, num(release, 0.45));
  const zones = duckZones(spans, { pre, post }).filter(z => total <= 0 || z.start < total);
  const pts = [{ t: 0, gain: 1 }];
  let last = 0;
  for (const z of zones){
    const down = Math.max(last, z.start - a);
    pts.push({ t: round(down), gain: 1 });
    pts.push({ t: round(Math.max(down, z.start)), gain: depth });
    pts.push({ t: round(z.end), gain: depth });
    const up = z.end + r;
    pts.push({ t: round(total > 0 ? Math.min(total, up) : up), gain: 1 });
    last = Math.min(up, total > 0 ? total : up);
  }
  if (total > 0) pts.push({ t: round(total), gain: 1 });
  /* 같은 시각 중복은 마지막 값만 */
  const out = [];
  for (const p of pts.sort((x, y) => x.t - y.t)){
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.t - p.t) < 1e-6) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

/* 한 시각의 덕킹 게인(미리보기 계산용) */
export function duckGainAt(t, spans, opts = {}){
  const depthDb = clamp(num(opts.depthDb, 9), DUCK_MIN_DB, DUCK_MAX_DB);
  const a = Math.max(0.02, num(opts.attack, 0.15));
  const r = Math.max(0.05, num(opts.release, 0.45));
  for (const z of duckZones(spans, opts)){
    if (t >= z.start && t <= z.end) return dbToGain(-depthDb);
    if (t >= z.start - a && t < z.start) return dbToGain(-depthDb * (1 - (z.start - t) / a));
    if (t > z.end && t <= z.end + r) return dbToGain(-depthDb * (1 - (t - z.end) / r));
  }
  return 1;
}

/* GainNode 자동화에 덕킹 곡선을 건다(미리보기·내보내기 공용)
   offset(v48 교차검수 P1): 내보내기는 녹음 시작 시각을 넘긴다(공유 AudioContext 의 currentTime 기준). */
export function scheduleDucking(param, spans, { duration = 0, depthDb = 9, attack = 0.15, release = 0.45, pre = 0.1, post = 0.25, baseMs = 0, offset = 0 } = {}){
  if (!param) return [];
  const t0 = Math.max(0, num(offset, 0)) + Math.max(0, num(baseMs, 0)) / 1000;
  const pts = duckPoints(spans, { duration, depthDb, attack, release, pre, post });
  try { param.cancelScheduledValues(t0); } catch (e){ /* */ }
  try { param.setValueAtTime(1, t0); } catch (e){ /* */ }
  for (const p of pts){
    try { param.linearRampToValueAtTime(Math.max(0, p.gain), t0 + Math.max(0, p.t)); } catch (e){ /* */ }
  }
  return pts;
}

/* ── 잡음 제거 ── */
export const DENOISE_LEVELS = Object.freeze([
  { id: 'off', label: '끔', highpassHz: 0, notchHz: 0, compressor: 0, gate: 0 },
  { id: 'low', label: '약', highpassHz: 80, notchHz: 0, compressor: 2, gate: 0.15 },
  { id: 'mid', label: '중', highpassHz: 100, notchHz: 2600, compressor: 3.5, gate: 0.28 },
  { id: 'high', label: '강', highpassHz: 120, notchHz: 3200, compressor: 5, gate: 0.4 }
]);

export function denoiseParams(level = 'mid'){
  return DENOISE_LEVELS.find(x => x.id === level) || DENOISE_LEVELS[2];
}

/* 세기 흐름 → 게이트 게인 곡선(임계값 아래는 reduction 만큼 줄인다). 내보내기에서 GainNode 로 건다 */
export function gatePoints(frames, { thresholdDb = -45, reduction = 0.3, attack = 0.03, release = 0.15, duration = 0 } = {}){
  const f = (Array.isArray(frames) ? frames : []).filter(x => x && Number.isFinite(x.db));
  if (!f.length) return [];
  const open = Math.max(0.05, 1 - clamp(num(reduction, 0.3), 0, 0.95));
  const pts = [{ t: 0, gain: 1 }];
  for (const x of f){
    const g = x.db >= num(thresholdDb, -45) ? 1 : open;
    const t = num(x.t, 0);
    if (duration > 0 && t > duration) break;
    pts.push({ t: round(t, 3), gain: g });
  }
  /* 같은 게인이 이어지면 점을 줄인다(자동화 점 수 절약) */
  const out = [];
  for (const p of pts){
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.gain - p.gain) < 1e-6) continue;
    out.push(p);
  }
  return out;
}

/* 세기 흐름에서 게이트 임계값을 잡는다 — 잡음 바닥(15%)에서 6dB 위 */
export function gateThresholdDb(frames){
  const f = (Array.isArray(frames) ? frames : []).filter(x => Number.isFinite(x && x.db));
  if (!f.length) return -45;
  const dbs = f.map(x => x.db).sort((a, b) => a - b);
  const noise = dbs[Math.min(dbs.length - 1, Math.max(0, Math.round(dbs.length * 0.15)))];
  return round(Math.max(-70, Math.min(-20, noise + 6)), 0);
}

/* ── 사운드 보관함 배치 ── */

/* 보관함 소리를 타임라인에 꽂은 항목 정리 — 시작·길이·덕킹·페이드 */
export function normalizePlacements(list, { duration = 0 } = {}){
  const total = Math.max(0, num(duration, 0));
  return (Array.isArray(list) ? list : [])
    .filter(p => p && p.soundId)
    .map(p => ({
      id: String(p.id || p.soundId),
      soundId: String(p.soundId),
      name: String(p.name || ''),
      kind: p.kind === 'sfx' ? 'sfx' : 'bgm',
      start: Math.max(0, num(p.start, 0)),
      duration: Math.max(0.05, num(p.duration, 0)),
      offset: Math.max(0, num(p.offset, 0)),
      gainDb: round(clamp(num(p.gainDb, -6), -40, 12), 1),
      duck: p.duck !== false,
      loop: !!p.loop,
      fadeIn: Math.max(0, num(p.fadeIn, 0.4)),
      fadeOut: Math.max(0, num(p.fadeOut, 0.6))
    }))
    .filter(p => total <= 0 || p.start < total)
    .map(p => (total > 0 && p.start + p.duration > total ? { ...p, duration: Math.max(0.05, total - p.start) } : p))
    .sort((a, b) => a.start - b.start);
}

/* 배치 하나가 한 시각에 내는 게인(페이드·덕킹 포함) — 미리보기·검사용 */
export function placementGainAt(t, p, { spans = [], duckDepthDb = 9 } = {}){
  if (!p || t < p.start || t > p.start + p.duration) return 0;
  let g = dbToGain(num(p.gainDb, -6));
  const local = t - p.start;
  const fin = Math.max(0.001, num(p.fadeIn, 0.4));
  const fout = Math.max(0.001, num(p.fadeOut, 0.6));
  if (local < fin) g *= local / fin;
  const left = p.duration - local;
  if (left < fout) g *= Math.max(0, left / fout);
  if (p.duck) g *= duckGainAt(t, spans, { depthDb: duckDepthDb });
  return g;
}

export function placementLine(p, spans = []){
  if (!p) return '';
  const kind = p.kind === 'sfx' ? '효과음' : 'BGM';
  const duck = p.kind === 'bgm' && p.duck ? ' · 말할 때 자동 낮춤(덕킹)' : '';
  const loop = p.loop ? ' · 반복' : '';
  return `${kind} ${p.name || p.soundId} · ${round(p.start, 1)}초부터 ${round(p.duration, 1)}초 · ${round(p.gainDb, 1)}dB${duck}${loop}`;
}

/* 오디오 설정 한 줄 — 화면·계획 JSON 공용 */
export function audioPlanLine(settings = {}){
  const a = settings || {};
  const dn = denoiseParams(a.denoise || 'mid');
  const parts = [];
  parts.push(a.duckOn === false ? '덕킹 끔' : `덕킹 ${clamp(num(a.duckDb, 9), DUCK_MIN_DB, DUCK_MAX_DB)}dB`);
  parts.push(`잡음 제거 ${dn.label}${dn.id === 'off' ? '' : `(하이패스 ${dn.highpassHz}Hz)`}`);
  parts.push(a.normalizeOn === false ? '음량 자동 맞춤 끔' : `음량 자동 맞춤 ${TARGET_LUFS} LUFS(근사)`);
  return parts.join(' · ');
}

/* ── Web Audio 체인(브라우저) ── */

/* 말소리/클립 체인 — highpass → notch → compressor → 출력 */
export function buildVoiceChain(ctx, { denoise = 'mid', gainDb = 0 } = {}){
  if (!ctx) return null;
  const p = denoiseParams(denoise);
  const hp = ctx.createBiquadFilter();
  hp.type = 'allpass';
  const notch = ctx.createBiquadFilter();
  notch.type = 'peaking';
  const comp = ctx.createDynamicsCompressor();
  const gain = ctx.createGain();
  comp.threshold.value = -24;
  comp.knee.value = 12;
  comp.ratio.value = 2;
  comp.attack.value = 0.005;
  comp.release.value = 0.2;
  gain.gain.value = dbToGain(gainDb);
  hp.connect(notch).connect(comp).connect(gain);
  const apply = (level) => {
    const q = denoiseParams(level);
    if (q.id === 'off'){
      hp.type = 'allpass';
      notch.type = 'allpass';
      comp.ratio.value = 1;
    } else {
      hp.type = 'highpass';
      hp.frequency.value = q.highpassHz;
      hp.Q.value = 0.7;
      if (q.notchHz > 0){
        notch.type = 'peaking';
        notch.frequency.value = q.notchHz;
        notch.gain.value = -q.compressor;
        notch.Q.value = 1.2;
      } else notch.type = 'allpass';
      comp.ratio.value = Math.max(1, 1 + q.compressor / 3);
      comp.threshold.value = -24;
    }
  };
  apply(denoise);
  return { input: hp, output: gain, filter: hp, notch, compressor: comp, gain, setDenoise: apply, setGainDb: (db) => { gain.gain.value = dbToGain(db); } };
}
