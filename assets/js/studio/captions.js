/* ─────────────────────────────────────────────────────────────
   studio/captions.js — 대본·전사 → 자막(한 줄 7~8자 · 최대 2줄 블록) → SRT (순수 함수)
   대표님 지시(2026-12-15 #132): "대본이 없으면 자동 전사하고, 있으면 전사를 교정해줘",
   "자막은 흰 글씨+검정 테두리, 한 줄씩, 인물 턱 바로 아래".
   대표님 지시(2026-12-15 16:09, Issue #44): "자막은 띄어쓰기 포함 10자로하세요"
   최예은 님 확정(v48 · 2026-12-15): "자막은 기존 10자 → **7~8자**, **최대 2줄**까지만 표시.
     말이 길면 다음 컷/다음 자막 블록으로 자동 분할."
   → 한 줄은 띄어쓰기를 포함해 **8자(기본)** 를 넘지 않는다. 같은 문장 안의 줄 두 개를 한 블록으로 묶어
     화면에는 최대 2줄까지만 보여 준다(짧은 문장은 한 줄 블록 그대로).
   → 블록의 text 는 첫 줄, text2 는 둘째 줄 — 한 줄 길이 검사는 text 로 그대로 한다(기존 검증·SRT 호환).
   → 시간은 말한 구간(spans)에 글자 수 비례로 나눈다(글자 수는 코드포인트 기준).
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
/* 자막 한 줄 = 띄어쓰기 포함 8자 (v48 최예은 님 확정 · 7~8자) */
export const CAPTION_MAX_CHARS = 8;
/* 자막 한 블록 = 최대 2줄 (v48) */
export const CAPTION_MAX_LINES = 2;

/* 문장 나누기 — 마침표·물음표·느낌표·줄바꿈 뒤에서 끊는다(한국어 문장부호 포함) */
export function splitSentences(text){
  return String(text == null ? '' : text)
    .replace(/\r/g, '')
    .split(/\n+/)
    .flatMap(line => line.split(/(?<=[.!?…。！？])\s*/))
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/* 한 줄 자막으로 쪼개기 — 띄어쓰기에서 끊고, 한 낱말이 너무 길면 글자로 끊는다 */
export function chunkText(text, maxChars = CAPTION_MAX_CHARS){
  const max = Math.max(4, Math.round(num(maxChars, CAPTION_MAX_CHARS)));
  const src = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!src) return [];
  if ([...src].length <= max) return [src];
  const words = src.split(' ');
  const out = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const w of words){
    const wlen = [...w].length;
    if (wlen > max){
      /* 낱말 하나가 10자보다 길면(붙여 쓴 문장·주소) 문장부호 뒤 → 글자 순으로 끊는다 */
      push();
      const parts = splitLongWord(w, max);
      for (let k = 0; k < parts.length - 1; k++) out.push(parts[k]);
      cur = parts[parts.length - 1] || '';
      continue;
    }
    const next = cur ? cur + ' ' + w : w;
    if ([...next].length > max) { push(); cur = w; }
    else cur = next;
  }
  push();
  /* 마지막 조각이 한두 글자면 고아 자막이 된다 — 앞 줄의 마지막 낱말을 넘겨받아 채우고,
     그래도 안 되면 앞 줄에 붙인다. 어느 쪽이든 **한 줄은 max 를 넘지 않는다**(10자 기준). */
  if (out.length > 1 && [...out[out.length - 1]].length <= 2){
    const prevWords = out[out.length - 2].split(' ');
    if (prevWords.length > 1){
      const moved = prevWords[prevWords.length - 1];
      const carried = moved + ' ' + out[out.length - 1];
      if ([...carried].length <= max){
        out[out.length - 2] = prevWords.slice(0, -1).join(' ');
        out[out.length - 1] = carried;
      }
    }
    if ([...out[out.length - 1]].length <= 2
        && [...out[out.length - 2] + ' ' + out[out.length - 1]].length <= max){
      const merged = out[out.length - 2] + ' ' + out[out.length - 1];
      out.pop();
      out[out.length - 1] = merged;
    }
  }
  return out;
}

/* 한 낱말이 max 보다 길 때 — 문장부호(, . · 、 ! ? …) 뒤를 우선 끊고, 없으면 글자로 끊는다 */
export function splitLongWord(word, maxChars = CAPTION_MAX_CHARS){
  const chars = [...String(word || '')];
  const max = Math.max(2, Math.round(num(maxChars, CAPTION_MAX_CHARS)));
  const out = [];
  let i = 0;
  while (i < chars.length){
    let end = Math.min(chars.length, i + max);
    if (end < chars.length){
      /* 앞쪽 40% 이후에 문장부호가 있으면 그 뒤에서 끊는다 — "가나다라마,바사" 처럼 */
      const window = chars.slice(i, end);
      let cut = -1;
      for (let k = 0; k < window.length; k++) if (/[,.;:!?…、·]/.test(window[k])) cut = k;
      if (cut >= Math.floor(max * 0.4)) end = i + cut + 1;
    }
    const piece = chars.slice(i, end).join('').trim();
    if (piece) out.push(piece);
    i = end;
  }
  return out.length ? out : [String(word || '')];
}

/* 대본 → 한 줄 자막 조각들 (문장 순서 유지) */
export function scriptChunks(script, maxChars = CAPTION_MAX_CHARS){
  return splitSentences(script).flatMap(s => chunkText(s, maxChars));
}

/* ── v48: 한 줄 7~8자 + 최대 2줄 블록 ─────────────────────────── */

/* 글자 수 — 줄바꿈은 세지 않는다(블록 무게 계산용) */
export function captionWeight(text){
  return [...String(text == null ? '' : text).replace(/\n/g, '')].length;
}

/* 블록의 줄 목록 — text·text2 를 한 배열로 */
export function captionLines(caption){
  if (!caption) return [];
  if (Array.isArray(caption.lines) && caption.lines.length) return caption.lines.filter(Boolean).map(String);
  return [caption.text, caption.text2].map(t => String(t == null ? '' : t).trim()).filter(Boolean);
}

/* 블록 전체 글자(줄바꿈 포함) — SRT·복사용 */
export function captionBlockText(caption){
  return captionLines(caption).join('\n');
}

/* 같은 문장에서 나온 줄들을 maxLines 줄씩 묶어 '자막 블록'으로 만든다.
   문장마다 묶으므로 짧은 문장은 한 줄 블록 그대로 남고, 긴 문장만 2줄이 된다. */
export function groupCaptionLines(lines, maxLines = CAPTION_MAX_LINES){
  const list = (Array.isArray(lines) ? lines : []).map(t => String(t == null ? '' : t).trim()).filter(Boolean);
  const per = Math.max(1, Math.round(num(maxLines, CAPTION_MAX_LINES)));
  const out = [];
  for (let i = 0; i < list.length; i += per){
    const group = list.slice(i, i + per);
    out.push({ text: group[0], text2: group[1] || '', lines: group });
  }
  return out;
}

/* 한 문장 → 줄들 → 블록들 (문장 안에서만 2줄 묶음) */
export function sentenceBlocks(sentence, { maxChars = CAPTION_MAX_CHARS, maxLines = CAPTION_MAX_LINES } = {}){
  return groupCaptionLines(chunkText(sentence, maxChars), maxLines);
}

/* 대본 → 자막 블록 목록(문장 순서 유지) + 블록별 원문 */
export function scriptBlocks(script, { maxChars = CAPTION_MAX_CHARS, maxLines = CAPTION_MAX_LINES } = {}){
  return splitSentences(script).flatMap(s => sentenceBlocks(s, { maxChars, maxLines }));
}

/* 말한 구간(spans, 초) 위에 글자 수 비례로 시간을 나눠 준다 */
export function distributeOverSpans(chunks, spans){
  const list = (Array.isArray(spans) ? spans : [])
    .filter(s => s && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const total = list.reduce((n, s) => n + (s.end - s.start), 0);
  if (!list.length || total <= 0 || !chunks.length) return [];
  const at = (t) => {
    let rest = Math.max(0, t);
    for (const s of list){
      const d = s.end - s.start;
      if (rest <= d) return s.start + rest;
      rest -= d;
    }
    return list[list.length - 1].end;
  };
  const lens = chunks.map(c => Math.max(1, captionWeight(c)));
  const totalChars = lens.reduce((n, v) => n + v, 0);
  let acc = 0;
  const out = [];
  for (let i = 0; i < chunks.length; i++){
    const t0 = total * acc / totalChars;
    acc += lens[i];
    const t1 = total * acc / totalChars;
    out.push({ text: chunks[i], start: at(t0), end: at(t1) });
  }
  return out;
}

/* 대본이 있을 때 — 말한 구간에 대본을 얹어 '전사를 교정'한다(시간은 실측, 글자는 대본) */
export function scriptToCaptions(script, { spans = [], duration = 0, maxChars = CAPTION_MAX_CHARS, maxLines = CAPTION_MAX_LINES } = {}){
  const blocks = scriptBlocks(script, { maxChars, maxLines });
  if (!blocks.length) return [];
  const useSpans = Array.isArray(spans) && spans.length ? spans : [{ start: 0, end: Math.max(0.2, num(duration, 0)) }];
  const caps = distributeOverSpans(blocks.map(b => b.lines.join('\n')), useSpans);
  return caps.map((c, i) => ({
    index: i + 1, ...c,
    text: blocks[i].text, text2: blocks[i].text2, lines: blocks[i].lines.slice(),
    end: Math.max(c.end, c.start + 0.12)
  }));
}

/* 자동 전사 결과 — [{text,start,end}] (Web Speech · Whisper · 직접 입력) */
export function transcriptToCaptions(items, { maxChars = CAPTION_MAX_CHARS, maxLines = CAPTION_MAX_LINES } = {}){
  const src = (Array.isArray(items) ? items : [])
    .filter(it => it && String(it.text || '').trim())
    .map(it => ({ text: String(it.text).trim(), start: Math.max(0, num(it.start, 0)), end: Math.max(0, num(it.end, 0)) }))
    .filter(it => it.end > it.start)
    .sort((a, b) => a.start - b.start);
  const out = [];
  let n = 0;
  for (const it of src){
    const blocks = groupCaptionLines(chunkText(it.text, maxChars), maxLines);
    if (!blocks.length) continue;
    const total = blocks.reduce((s, b) => s + captionWeight(b.lines.join('')), 0) || 1;
    let acc = 0;
    for (const b of blocks){
      const len = captionWeight(b.lines.join(''));
      const t0 = it.start + (it.end - it.start) * acc / total;
      acc += len;
      const t1 = it.start + (it.end - it.start) * acc / total;
      out.push({ index: ++n, text: b.text, text2: b.text2, lines: b.lines.slice(), start: t0, end: Math.max(t1, t0 + 0.12) });
    }
  }
  return out;
}

/* 화면에 지금 보여 줄 자막 한 줄 */
/* ── 자막 최소 노출 시간(minCaptionMs) — 다음 줄과 겹치지 않게 뒤 줄 시작을 미룬다 ── */
export function applyMinCaptionMs(captions, minMs = 600, { maxEnd = Infinity } = {}){
  const min = Math.min(3, Math.max(0.2, num(minMs, 600) / 1000));
  const limit = Number.isFinite(Number(maxEnd)) ? Number(maxEnd) : Infinity;
  const list = (Array.isArray(captions) ? captions : [])
    .filter(c => c && String(c.text || '').trim())
    .slice()
    .sort((a, b) => num(a.start, 0) - num(b.start, 0));
  const out = [];
  let prevEnd = 0;
  for (const c of list){
    const origStart = Math.max(0, num(c.start, 0));
    const origEnd = Math.max(origStart + 0.12, num(c.end, origStart + 0.12));
    let start = Math.max(origStart, prevEnd);
    let end = Math.max(origEnd, start + min);
    if (limit !== Infinity){
      /* 영상 끝을 넘긴 줄은 보여 줄 자리가 없다 — 시작이 끝에 붙었으면 그 줄은 뺀다(0초 자막 금지) */
      if (start >= limit - 0.02) continue;
      end = Math.min(end, limit);
      if (end < start + 0.12) end = Math.min(limit, start + 0.12);
    }
    if (end - start <= 0.001) continue;
    out.push({ ...c, start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 });
    prevEnd = end;
  }
  return out.map((c, i) => ({ ...c, index: i + 1 }));
}

/* 자막 전체를 ±0.1초 단위로 밀기 — 0 아래로는 내려가지 않고, 영상 끝을 넘기지 않는다 */
export function shiftCaptions(captions, deltaSec, { duration = 0 } = {}){
  const d = Math.round(num(deltaSec, 0) * 10) / 10;
  if (!d) return (Array.isArray(captions) ? captions : []).slice();
  const total = Math.max(0, num(duration, 0));
  const out = [];
  for (const c of (Array.isArray(captions) ? captions : [])){
    let start = num(c.start, 0) + d;
    let end = num(c.end, start + 0.12) + d;
    if (start < 0){ end -= start; start = 0; }
    if (total && end > total){ const over = end - total; start = Math.max(0, start - over); end = total; }
    if (end <= start) continue;
    out.push({ ...c, start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 });
  }
  return out.sort((a, b) => a.start - b.start).map((c, i) => ({ ...c, index: i + 1 }));
}

/* ── 특정 단어 색 강조 — 지정 단어 + 숫자·영문(자동 후보) ── */
export function normalizeKeywords(raw){
  const list = (Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[,\n;]+/))
    .map(w => String(w || '').trim().replace(/^["'“”‘’]+|[\"'“”‘’]+$/g, ''))
    .filter(Boolean)
    .filter((w, i, a) => a.indexOf(w) === i && [...w].length <= 20);
  return list.slice(0, 30);
}

export function emphasisOfWord(word, keywords = [], { numbers = true, english = true } = {}){
  const norm = String(word == null ? '' : word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!norm) return false;
  for (const k of keywords || []){
    if (k && norm.includes(String(k))) return true;
  }
  if (numbers && /[0-9]/.test(norm)) return true;
  if (english && /^[A-Za-z]{2,}$/.test(norm)) return true;
  return false;
}

/* 자막 한 줄 → 낱말 단위 조각 [{text, emphasis}] (공백도 조각으로 남겨 폭 계산에 쓴다) */
export function captionRuns(text, { keywords = [], emphasizeNumbers = true, emphasizeEnglish = true } = {}){
  const src = String(text == null ? '' : text);
  if (!src) return [];
  const parts = src.split(/(\s+)/).filter(s => s !== '');
  const runs = [];
  for (const part of parts){
    const isSpace = /^\s+$/.test(part);
    const emphasis = !isSpace && emphasisOfWord(part, keywords, { numbers: emphasizeNumbers, english: emphasizeEnglish });
    const prev = runs[runs.length - 1];
    if (prev && prev.emphasis === emphasis) prev.text += part;
    else runs.push({ text: part, emphasis });
  }
  return runs;
}

export function captionAt(captions, t){
  const list = Array.isArray(captions) ? captions : [];
  for (const c of list) if (t >= c.start - 0.001 && t < c.end) return c;
  return null;
}

export function formatSrtTime(sec){
  const t = Math.max(0, num(sec, 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const ms = Math.round((t - Math.floor(t)) * 1000);
  const pad = (v, n = 2) => String(v).padStart(n, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${String(Math.min(999, ms)).padStart(3, '0')}`;
}

/* SRT — 블록이 두 줄이면 SRT 도 두 줄로 적는다(자막 표준이 여러 줄을 허용한다) */
export function toSrt(captions){
  const list = (Array.isArray(captions) ? captions : [])
    .filter(c => c && captionLines(c).length)
    .slice()
    .sort((a, b) => a.start - b.start);
  return list.map((c, i) => {
    const text = captionLines(c).join('\n').trim();
    return `${i + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(Math.max(c.end, c.start + 0.12))}\n${text}\n`;
  }).join('\n');
}

export function srtFileName(base){
  const b = String(base || '영상').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 40) || '영상';
  return b + '.srt';
}

/* SRT 되읽기 — 자막 확인·테스트용 */
export function parseSrt(text){
  const blocks = String(text || '').replace(/\r/g, '').trim().split(/\n{2,}/);
  const out = [];
  const toSec = (s) => {
    const m = /(\d{2}):(\d{2}):(\d{2}),(\d{3})/.exec(s);
    return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000 : 0;
  };
  for (const b of blocks){
    const lines = b.split('\n');
    const idx = lines.findIndex(l => l.includes('-->'));
    if (idx < 0) continue;
    const [a, z] = lines[idx].split('-->').map(s => s.trim());
    /* 두 줄 자막은 줄바꿈을 그대로 살린다(블록 대조용) */
    out.push({ start: toSec(a), end: toSec(z), text: lines.slice(idx + 1).join('\n').trim() });
  }
  return out;
}

/* 자막 요약 — 화면 표시용(v48: 블록 수 · 두 줄 블록 수) */
export function captionSummary(captions){
  const list = (captions || []);
  const n = list.length;
  if (!n) return '자막 없음';
  const last = list.reduce((m, c) => Math.max(m, c.end), 0);
  const two = list.filter(c => captionLines(c).length >= 2).length;
  return `${n}블록${two ? `(${two}개 두 줄)` : ''} · ${last.toFixed(1)}초`;
}
