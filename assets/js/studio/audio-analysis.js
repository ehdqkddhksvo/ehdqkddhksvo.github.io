/* ─────────────────────────────────────────────────────────────
   studio/audio-analysis.js — 소리 세기로 말한 구간·숨소리·쉼을 찾는다 (순수 함수)
   대표님 지시(2026-12-15 #132): "대본이 없으면 자동 전사", "문장 사이 쉼은 완전히 제거, 숨소리 제거".
   브라우저에서는 Web Audio 로 20ms 마다 세기(RMS)를 모으고, 판정은 여기서 한다(DOM 없음).
   서버·Whisper 없이도 '어디서 말했는지'는 이 계산으로 충분하고, 글자는 Web Speech/Whisper/대본이 채운다.
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
export const HOP_MS = 20;

/* dBFS — 무음은 -100 으로 바닥을 둔다 */
export function dbOf(rms){
  const v = Math.max(0, num(rms, 0));
  return v <= 1e-5 ? -100 : Math.max(-100, 20 * Math.log10(v));
}

/* 샘플(Float32 모노) → 프레임 [{t, rms, db}] */
export function framesFromSamples(samples, sampleRate, hopMs = HOP_MS){
  const sr = Math.max(1000, num(sampleRate, 48000));
  const hop = Math.max(1, Math.round(sr * Math.max(5, num(hopMs, HOP_MS)) / 1000));
  const out = [];
  for (let i = 0; i + hop <= samples.length; i += hop){
    let sum = 0;
    for (let j = 0; j < hop; j++){ const v = samples[i + j]; sum += v * v; }
    const rms = Math.sqrt(sum / hop);
    out.push({ t: i / sr, rms, db: dbOf(rms) });
  }
  return out;
}

export function percentile(values, p){
  const a = (values || []).filter(v => Number.isFinite(v)).slice().sort((x, y) => x - y);
  if (!a.length) return 0;
  const i = Math.min(a.length - 1, Math.max(0, Math.round((p / 100) * (a.length - 1))));
  return a[i];
}

/**
 * 세기 흐름 → 구간 목록 [{start,end,kind:'speech'|'breath'|'silence'}]
 * @param {{t:number, db:number}[]} frames
 * @param {object} o  minSpeechMs · minSilenceMs · noiseMarginDb · breathMaxMs · hopMs
 */
export function analyzeSegments(frames, o = {}){
  const f = (Array.isArray(frames) ? frames : []).filter(x => x && Number.isFinite(x.db));
  if (!f.length) return { segments: [], noiseDb: -100, speechDb: -100, thresholdDb: -100, stats: { speechSec: 0, silenceSec: 0, breathCount: 0, speechCount: 0 } };
  const hopMs = Math.max(5, num(o.hopMs, HOP_MS));
  const minSpeechMs = Math.max(40, num(o.minSpeechMs, 140));
  const minSilenceMs = Math.max(40, num(o.minSilenceMs, 180));
  const noiseMarginDb = num(o.noiseMarginDb, 6);
  const breathMaxMs = Math.max(60, num(o.breathMaxMs, 380));
  const dbs = f.map(x => x.db);
  const noiseDb = percentile(dbs, 15);
  const speechDb = percentile(dbs, 90);
  const thresholdDb = Math.max(noiseDb + noiseMarginDb, speechDb - 26);

  /* 말하는 프레임의 연속 구간 */
  const runs = [];
  let cur = null;
  for (const x of f){
    if (x.db >= thresholdDb){
      if (!cur) cur = { start: x.t, end: x.t + hopMs / 1000, peak: x.db, sum: x.db, n: 1 };
      else { cur.end = x.t + hopMs / 1000; cur.peak = Math.max(cur.peak, x.db); cur.sum += x.db; cur.n++; }
    } else if (cur){ runs.push(cur); cur = null; }
  }
  if (cur) runs.push(cur);

  /* 붙이기 — 짧은 틈은 같은 말로 본다 */
  const merged = [];
  for (const r of runs){
    const prev = merged[merged.length - 1];
    if (prev && (r.start - prev.end) * 1000 < minSilenceMs){
      prev.end = Math.max(prev.end, r.end);
      prev.peak = Math.max(prev.peak, r.peak);
      prev.sum += r.sum; prev.n += r.n;
    } else merged.push({ ...r });
  }

  const segments = [];
  let cursor = 0;
  for (const r of merged){
    const durMs = (r.end - r.start) * 1000;
    if (durMs < minSpeechMs) continue;               /* 기침·딸깍 같은 짧은 소리는 말로 치지 않는다 */
    if (r.start > cursor + 0.001) segments.push({ start: cursor, end: r.start, kind: 'silence' });
    const mean = r.sum / Math.max(1, r.n);
    const kind = (durMs <= breathMaxMs && r.peak < speechDb - 10 && mean < thresholdDb + 3) ? 'breath' : 'speech';
    segments.push({ start: r.start, end: r.end, kind, peakDb: Math.round(r.peak * 10) / 10 });
    cursor = r.end;
  }
  const last = f[f.length - 1];
  const total = last.t + hopMs / 1000;
  if (cursor < total - 0.001) segments.push({ start: cursor, end: total, kind: 'silence' });

  const speechSec = segments.filter(s => s.kind === 'speech').reduce((n, s) => n + (s.end - s.start), 0);
  const breathSegs = segments.filter(s => s.kind === 'breath');
  return {
    segments,
    total,
    noiseDb: Math.round(noiseDb * 10) / 10,
    speechDb: Math.round(speechDb * 10) / 10,
    thresholdDb: Math.round(thresholdDb * 10) / 10,
    stats: {
      speechSec: Math.round(speechSec * 10) / 10,
      silenceSec: Math.round((total - speechSec - breathSegs.reduce((n, s) => n + (s.end - s.start), 0)) * 10) / 10,
      breathCount: breathSegs.length,
      speechCount: segments.filter(s => s.kind === 'speech').length
    }
  };
}

/* 말한 구간만 [{start,end}] */
export function speechSpans(segments, { includeBreath = false } = {}){
  return (segments || [])
    .filter(s => s.kind === 'speech' || (includeBreath && s.kind === 'breath'))
    .map(s => ({ start: s.start, end: s.end }))
    .sort((a, b) => a.start - b.start);
}

/* 세기 흐름에서 바로 말한 구간 — 전사 시간 정렬에 쓴다 */
export function speechSpansFromFrames(frames, opts){
  return speechSpans(analyzeSegments(frames, opts).segments);
}

export function analysisLine(res){
  if (!res || !res.stats) return '';
  const s = res.stats;
  return `말한 구간 ${s.speechCount}개 · ${s.speechSec.toFixed(1)}초 · 쉼 ${s.silenceSec.toFixed(1)}초 · 숨소리 ${s.breathCount}개`;
}

/* ── 무음 구간 검토용 웨이브폼 — 20ms 세기 흐름을 화면 폭(buckets)에 맞춰 줄인다 ── */
export function buildWaveform(frames, buckets = 480){
  const f = (Array.isArray(frames) ? frames : []).filter(x => x && Number.isFinite(x.db));
  if (!f.length) return { peaks: [], duration: 0, minDb: -100, maxDb: 0 };
  const n = Math.max(20, Math.round(num(buckets, 480)));
  const first = f[0];
  const last = f[f.length - 1];
  const dur = Math.max(0.001, (last.t || 0) - (first.t || 0) + HOP_MS / 1000);
  const peaks = [];
  for (let i = 0; i < n; i++){
    const a = (i / n) * dur + (first.t || 0);
    const b = ((i + 1) / n) * dur + (first.t || 0);
    let v = -100;
    for (const x of f){
      if (x.t < a) continue;
      if (x.t >= b) break;
      if (x.db > v) v = x.db;
    }
    peaks.push(v);
  }
  const minDb = Math.min(...peaks);
  const maxDb = Math.max(...peaks);
  return { peaks, duration: Math.round(dur * 1000) / 1000, minDb, maxDb };
}

/* 웨이브폼 꼭짓점 → 0~1 높이(화면 그리기용) */
export function waveformHeights(wave, { floorDb = -60 } = {}){
  const floor = num(floorDb, -60);
  return (wave && wave.peaks ? wave.peaks : []).map(db => {
    if (!Number.isFinite(db)) return 0;
    const t = (db - floor) / (0 - floor);
    return Math.max(0, Math.min(1, t));
  });
}
