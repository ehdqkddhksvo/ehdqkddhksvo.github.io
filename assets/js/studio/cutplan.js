/* ─────────────────────────────────────────────────────────────
   studio/cutplan.js — 컷편집 계획(쉼·숨소리 제거) · 클립 이어붙이기 · 내보내기 지침 (순수 함수)
   대표님 지시(2026-12-15 #132): "문장 사이 쉼은 완전히 제거, 숨소리 제거".
   · keep = 남길 구간(초). 남기지 않는 곳은 잘라내고, 결과 타임라인은 keep 을 순서대로 이어 붙인 시간이다.
   · 브이로그는 클립을 순서대로 이어 붙인 '프로그램 타임라인' 위에서 같은 계산을 한다.
   · 정적 사이트에는 FFmpeg·Whisper 서버가 없다 → 같은 계획을 FFmpeg 명령/JSON 으로도 내보낸다.
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/* 구간 합치기 — 이보다 짧은 틈은 한 덩어리로 */
export function mergeRanges(ranges, gapMs = 0){
  const list = (ranges || [])
    .filter(r => r && Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start)
    .map(r => ({ start: Math.max(0, r.start), end: Math.max(0, r.end) }))
    .sort((a, b) => a.start - b.start);
  const gap = Math.max(0, num(gapMs, 0)) / 1000;
  const out = [];
  for (const r of list){
    const prev = out[out.length - 1];
    if (prev && r.start - prev.end <= gap) prev.end = Math.max(prev.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/* 남기지 않는 구간(쉼) 목록 */
export function complementRanges(ranges, duration){
  const total = Math.max(0, num(duration, 0));
  const merged = mergeRanges(ranges, 0).filter(r => r.start < total).map(r => ({ start: r.start, end: Math.min(r.end, total) }));
  const out = [];
  let cursor = 0;
  for (const r of merged){
    if (r.start > cursor + 0.001) out.push({ start: cursor, end: r.start });
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < total - 0.001) out.push({ start: cursor, end: total });
  return out;
}

/**
 * 컷편집 계획 — 말한 구간만 남기고 쉼·숨소리를 잘라낸다.
 * @param {object} o
 * @param {{start:number,end:number,kind:string}[]} o.segments  소리 분석 결과(초)
 * @param {number} o.duration  원본 길이(초)
 * @param {object} o.cuts  { removePauses, removeBreaths, leadMs, tailMs, minGapMs }
 * @param {{start:number,end:number}[]} o.preserve  소리와 상관없이 남길 구간(프로그램 타임라인) —
 *        말소리가 없는 클립은 소리 기준으로 잘라내면 통째로 사라진다(v47 교차검수 P1).
 *        화면 모션으로 고른 핵심 컷은 부르는 쪽(restrictKeepToHighlights)이 다시 좁힌다.
 */
export function buildCutPlan({ segments = [], duration = 0, cuts = {}, preserve = [] } = {}){
  const total = Math.max(0, num(duration, 0));
  const removePauses = cuts.removePauses !== false;
  const removeBreaths = cuts.removeBreaths !== false;
  const lead = clamp(num(cuts.leadMs, 80), 0, 1000) / 1000;
  const tail = clamp(num(cuts.tailMs, 120), 0, 2000) / 1000;
  const minGap = clamp(num(cuts.minGapMs, 90), 0, 1000) / 1000;
  const kept = mergeRanges((preserve || [])
    .filter(r => r && Number.isFinite(r.start) && Number.isFinite(r.end))
    .map(r => ({ start: Math.max(0, Math.min(r.start, total)), end: Math.max(0, Math.min(r.end, total)) })), 0)
    .filter(r => r.end - r.start > 0.01);
  const preservedSec = round(kept.reduce((n, r) => n + (r.end - r.start), 0));

  if (!total) return { duration: 0, keep: [], removed: [], stats: emptyStats() };

  /* 쉼을 남기는 설정이면 원본 전체가 keep */
  if (!removePauses){
    return {
      duration: total,
      keep: [{ start: 0, end: total }],
      removed: [],
      stats: { ...emptyStats(), keepSec: total, savedSec: 0, cutCount: 0, preservedSec }
    };
  }

  const speech = (segments || [])
    .filter(s => (s.kind === 'speech' || (s.kind === 'breath' && !removeBreaths)))
    .filter(s => s.end > s.start)
    .map(s => ({ start: s.start, end: s.end }));
  /* 숨소리는 말에 붙는 짧은 틈으로 이미 사라진다 — 남길 때는 말 구간에 합쳐 둔다 */
  /* 말한 구간을 하나도 못 찾으면(무음 영상·소리 없는 클립) 전체를 그대로 쓴다 */
  if (!speech.length){
    return {
      duration: total,
      keep: [{ start: 0, end: total }],
      removed: [],
      stats: { ...emptyStats(), keepSec: total, savedSec: 0, cutCount: 0, noSpeech: true, preservedSec }
    };
  }
  const padded = speech.map(s => ({
    start: Math.max(0, s.start - lead),
    end: Math.min(total, s.end + tail)
  }));
  /* 남길 구간(말한 구간) + 소리와 상관없이 남길 구간(말 없는 클립) */
  const keep = mergeRanges([...padded, ...kept], minGap * 1000);
  const removed = complementRanges(keep, total);
  const keepSec = keep.reduce((n, r) => n + (r.end - r.start), 0);
  const breathCount = (segments || []).filter(s => s.kind === 'breath').length;
  return {
    duration: total,
    keep,
    removed,
    stats: {
      keepSec: round(keepSec),
      savedSec: round(Math.max(0, total - keepSec)),
      cutCount: removed.length,
      keepCount: keep.length,
      pauseCount: removed.length,
      noSpeech: false,
      breathCount,
      speechCount: speech.length,
      preservedSec,
      ratio: total ? round(keepSec / total) : 0
    }
  };
}

function emptyStats(){
  return { keepSec: 0, savedSec: 0, cutCount: 0, keepCount: 0, pauseCount: 0, breathCount: 0, speechCount: 0, ratio: 0 };
}

export function outputDuration(keep){
  return round((keep || []).reduce((n, r) => n + Math.max(0, r.end - r.start), 0));
}

/* 남긴 구간 위에서의 출력 시간 — 잘라낸 곳이면 null */
export function outTimeOfSource(keep, srcTime){
  let acc = 0;
  for (const r of keep || []){
    if (srcTime >= r.start - 0.0001 && srcTime <= r.end + 0.0001) return round(acc + (srcTime - r.start));
    acc += r.end - r.start;
  }
  return null;
}

/* 출력 시간 → 원본 시간 */
export function sourceTimeOfOutput(keep, outTime){
  let acc = 0;
  for (const r of keep || []){
    const d = r.end - r.start;
    if (outTime <= acc + d) return round(r.start + Math.max(0, outTime - acc));
    acc += d;
  }
  const last = (keep || [])[keep.length - 1];
  return last ? last.end : 0;
}

/* 자막 시간을 출력 타임라인으로 옮긴다(잘린 곳에 걸친 자막은 가장 많이 남은 쪽으로 붙인다) */
export function retimeCaptions(captions, keep){
  const out = [];
  for (const c of captions || []){
    let best = null;
    for (const r of keep || []){
      const a = Math.max(c.start, r.start);
      const b = Math.min(c.end, r.end);
      const overlap = b - a;
      if (overlap <= 0.001) continue;
      if (!best || overlap > best.overlap) best = { overlap, a, b, r };
    }
    if (!best) continue;
    const start = outTimeOfSource(keep, best.a);
    const end = outTimeOfSource(keep, best.b);
    if (start == null) continue;
    const dur = Math.max(0.12, (end == null ? start : end) - start);
    out.push({ ...c, start: round(start), end: round(start + dur), source: { start: round(c.start), end: round(c.end) } });
  }
  return out
    .sort((a, b) => a.start - b.start)
    .map((c, i) => ({ ...c, index: i + 1 }));
}

/* 남긴 구간(keep)에서 특정 구간(간투사·선택 해제한 무음 등)을 빼기 — 조각으로 나눌 수 있다 */
export function subtractRanges(keep, ranges, { minKeepMs = 60 } = {}){
  const minKeep = Math.max(0, num(minKeepMs, 60)) / 1000;
  const cuts = mergeRanges((ranges || []).map(r => ({ start: num(r.start, 0), end: num(r.end, 0) })), 0);
  const out = [];
  for (const k of mergeRanges(keep || [], 0)){
    let cursor = k.start;
    for (const c of cuts){
      if (c.end <= cursor + 0.0001) continue;
      if (c.start >= k.end - 0.0001) break;
      if (c.start > cursor) out.push({ start: round(cursor), end: round(Math.min(c.start, k.end)) });
      cursor = Math.max(cursor, c.end);
    }
    if (cursor < k.end - 0.0001) out.push({ start: round(cursor), end: round(k.end) });
  }
  return out.filter(r => r.end - r.start >= minKeep);
}

/* ── 브이로그: 클립 이어 붙이기 ── */

/* 클립 순서 바꾸기(위/아래) — 새 배열을 돌려준다 */
export function moveClip(clips, index, dir){
  const list = (clips || []).slice();
  const i = Math.round(num(index, -1));
  const j = i + (dir === 'up' ? -1 : 1);
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
  const [it] = list.splice(i, 1);
  list.splice(j, 0, it);
  return list;
}

/* 클립 자르기 — 시작/끝을 원본 길이 안으로 */
export function clampTrim(clip, start, end, duration){
  const d = Math.max(0.05, num(duration, num(clip && clip.duration, 0)));
  const a = clamp(num(start, 0), 0, Math.max(0, d - 0.05));
  const b = clamp(num(end, d), a + 0.05, d);
  return { start: round(a), end: round(b), duration: round(b - a) };
}

/**
 * 클립 목록(순서·자르기 반영) → 프로그램 타임라인
 * @param {{id:string,name?:string,start:number,end:number}[]} clips
 */
export function timelineOfClips(clips){
  const items = [];
  let acc = 0;
  (clips || []).forEach((c, i) => {
    const start = Math.max(0, num(c.start, 0));
    const end = Math.max(start + 0.05, num(c.end, start));
    const d = end - start;
    items.push({ clipIndex: i, clipId: c.id, name: c.name || '', srcStart: round(start), srcEnd: round(end),
      outStart: round(acc), outEnd: round(acc + d), duration: round(d) });
    acc += d;
  });
  return { total: round(acc), items };
}

/* 타임라인 시간 → 어느 클립의 어느 지점인지 */
export function locateTimeline(timeline, t){
  for (const it of timeline.items){
    if (t >= it.outStart - 0.0001 && t < it.outEnd + 0.0001){
      const src = it.srcStart + Math.max(0, t - it.outStart);
      return { clipIndex: it.clipIndex, clipId: it.clipId, srcTime: round(Math.min(src, it.srcEnd)) };
    }
  }
  const last = timeline.items[timeline.items.length - 1];
  return last ? { clipIndex: last.clipIndex, clipId: last.clipId, srcTime: last.srcEnd } : null;
}

/* keep(프로그램 타임라인) → 실제로 재생·인코딩할 조각들 */
export function buildProgram(timeline, keep){
  const out = [];
  let acc = 0;
  for (const r of keep || []){
    const from = Math.max(r.start, 0);
    const to = Math.max(r.end, from);
    for (const it of (timeline && timeline.items) || []){
      const a = Math.max(from, it.outStart);
      const b = Math.min(to, it.outEnd);
      if (b - a <= 0.001) continue;
      const dur = b - a;
      out.push({
        clipIndex: it.clipIndex,
        clipId: it.clipId,
        srcStart: round(it.srcStart + (a - it.outStart)),
        srcEnd: round(it.srcStart + (b - it.outStart)),
        outStart: round(acc),
        outEnd: round(acc + dur),
        duration: round(dur)
      });
      acc += dur;
    }
  }
  return out;
}

/* ── 내보내기 지침 ── */

const ffEsc = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "'\\''").replace(/:/g, '\\:');

/**
 * FFmpeg 명령 — 브라우저가 4K 인코딩을 감당하지 못할 때 PC/서버에서 같은 결과를 만든다.
 * @param {object} o  { program, files, output:{width,height,fps}, title:{lines,pct...}, srtName, audio }
 */
export function ffmpegCommand(o = {}){
  const program = (o.program || []).filter(p => p.duration > 0.01);
  const files = o.files || [];
  const out = o.output || {};
  const W = Math.round(num(out.width, 2160));
  const H = Math.round(num(out.height, 3840));
  const fps = Math.round(num(out.fps, 30));
  if (!program.length) return '';
  const inputs = files.map(f => `-i "${f}"`).join(' ');
  const parts = [];
  program.forEach((p, i) => {
    const idx = clamp(Math.round(num(p.clipIndex, 0)), 0, Math.max(0, files.length - 1));
    parts.push(`[${idx}:v]trim=start=${p.srcStart.toFixed(3)}:end=${p.srcEnd.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
    parts.push(`[${idx}:a]atrim=start=${p.srcStart.toFixed(3)}:end=${p.srcEnd.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
  });
  const n = program.length;
  const chains = `${program.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${n}:v=1:a=1[cv][ca]`;
  const fit = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${fps}`;
  const drawn = titleDrawtext(o.title, W, H);
  const filter = `${parts.join(';')};${chains};[cv]${fit}${drawn ? ',' + drawn : ''}[v]`;
  const cmd = [
    `ffmpeg -y ${inputs}`,
    `  -filter_complex "${filter}"`,
    `  -map "[v]" -map "[ca]"`,
    `  -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r ${fps}`,
    `  -c:a aac -b:a 192k -movflags +faststart`,
    `  "${o.outName || '편집본.mp4'}"`
  ].join(' \\\n');
  return cmd;
}

/* 제목을 FFmpeg drawtext 로 — 앱 캔버스와 같은 크기·기울임(기울임은 shear 미지원이라 굵기로 대신) */
export function titleDrawtext(title, W, H){
  const lines = (title && title.lines) || [];
  if (!lines.length) return '';
  const size = Math.round(num(title.sizePct, 9.5) / 100 * H);
  const y0 = Math.round((num(title.yPct, 15) / 100) * H - (lines.length * size * 1.14) / 2);
  const color = String((title.color || '#FFFFFF')).replace('#', '0x');
  const box = title.boxOn === false ? '' : `:box=1:boxcolor=black@${(num(title.boxOpacity, 0.38)).toFixed(2)}:boxborderw=${Math.round(size * 0.3)}`;
  return lines.map((t, i) => `drawtext=text='${ffEsc(t)}':fontsize=${size}:fontcolor=${color}${box}:x=(w-text_w)/2:y=${y0 + i * Math.round(size * 1.14)}`).join(',');
}

/* 자막 굽기 명령(SRT) — 선택 사항 */
export function ffmpegSubtitleCommand({ srtName = '자막.srt', inName = '편집본.mp4', outName = '편집본+자막.mp4', caption, output } = {}){
  const H = Math.round(num((output || {}).height, 3840));
  const size = Math.round(num((caption || {}).sizePct, 4.6) / 100 * H);
  const marginV = Math.round((1 - num((caption || {}).yPct, 64) / 100) * H);
  const style = `FontName=Pretendard,Fontsize=${size},PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=${Math.max(1, Math.round(size * 0.07))},Alignment=2,MarginV=${marginV}`;
  return `ffmpeg -y -i "${inName}" -vf "subtitles=${srtName}:force_style='${style}'" -c:a copy "${outName}"`;
}

/* 지침 JSON — 서버/PC에서 그대로 실행할 수 있게 계획 전체를 남긴다 */
export function planJson(o = {}){
  return {
    kind: 'pickle-office/video-edit-plan',
    version: 1,
    madeAt: o.madeAt || new Date().toISOString(),
    mode: o.mode || 'talk',
    note: o.note || '',
    settings: o.settings || null,
    files: o.files || [],
    clips: o.clips || [],
    timeline: o.timeline || null,
    analysis: o.analysis || null,
    cut: o.cut || null,
    program: o.program || [],
    captions: (o.captions || []).map(c => ({ index: c.index, start: round(c.start), end: round(c.end), text: c.text })),
    srt: o.srt || '',
    title: o.title || null,
    output: o.output || null,
    /* v47 — 원클릭 자동편집 초안(키워드·대본 요약)과 음성 싱크 정보 */
    auto: o.auto || null,
    voice: o.voice || null,
    /* v48 — 숏폼 규격·길이, 소자막, 컷별 음량, 키워드 캡션 */
    shortform: o.shortform || null,
    subCaption: o.subCaption || null,
    cutGains: o.cutGains || null,
    gen: o.gen || null,
    ffmpeg: o.ffmpeg || '',
    ffmpegSubtitles: o.ffmpegSubtitles || '',
    limits: [
      '브라우저 안에서 만드는 완성본은 MediaRecorder 가 지원하는 형식(대부분 WebM)입니다. MP4(H.264)는 브라우저가 지원할 때만 저장됩니다.',
      '세로 4K(2160×3840)는 실시간 인코딩이라 기기에 따라 프레임이 떨어질 수 있습니다. 정확한 4K는 이 JSON/FFmpeg 명령으로 PC·서버에서 만드세요.',
      '자동 전사는 브라우저 안에서 소리 세기로 구간만 찾습니다. 글자 전사(Whisper)는 서버가 필요해 대본·Web Speech·직접 입력으로 채웁니다.',
      ...(o.voice ? ['올린 음성·로컬 VoiceStudio 음성은 이 FFmpeg 명령에 자동으로 들어가지 않습니다 — -i 음성파일 과 amix 로 직접 넣으세요.'] : [])
    ]
  };
}
