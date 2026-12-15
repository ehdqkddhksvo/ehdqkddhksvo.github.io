/* ─────────────────────────────────────────────────────────────
   studio/captions.js — 대본·전사 → 자막(한 줄) → SRT (순수 함수)
   대표님 지시(2026-12-15 #132): "대본이 없으면 자동 전사하고, 있으면 전사를 교정해줘",
   "자막은 흰 글씨+검정 테두리, 한 줄씩, 인물 턱 바로 아래".
   대표님 지시(2026-12-15 16:09, Issue #44): "자막은 띄어쓰기 포함 10자로하세요"
   → 자막은 언제나 '한 줄' 단위로 쪼갠다(maxChars). 시간은 말한 구간(spans)에 글자 수 비례로 나눈다.
   → 한 줄은 **띄어쓰기를 포함해 10자**를 넘지 않는다(글자 수는 코드포인트 기준).
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
/* 자막 한 줄 = 띄어쓰기 포함 10자 (대표님 확정, 2026-12-15) */
export const CAPTION_MAX_CHARS = 10;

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
      push();
      let rest = [...w];
      while (rest.length > max){ out.push(rest.slice(0, max).join('')); rest = rest.slice(max); }
      cur = rest.join('');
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

/* 대본 → 한 줄 자막 조각들 (문장 순서 유지) */
export function scriptChunks(script, maxChars = CAPTION_MAX_CHARS){
  return splitSentences(script).flatMap(s => chunkText(s, maxChars));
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
  const lens = chunks.map(c => Math.max(1, [...String(c)].length));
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
export function scriptToCaptions(script, { spans = [], duration = 0, maxChars = CAPTION_MAX_CHARS } = {}){
  const chunks = scriptChunks(script, maxChars);
  if (!chunks.length) return [];
  const useSpans = Array.isArray(spans) && spans.length ? spans : [{ start: 0, end: Math.max(0.2, num(duration, 0)) }];
  const caps = distributeOverSpans(chunks, useSpans);
  return caps.map((c, i) => ({ index: i + 1, ...c, end: Math.max(c.end, c.start + 0.12) }));
}

/* 자동 전사 결과 — [{text,start,end}] (Web Speech · Whisper · 직접 입력) */
export function transcriptToCaptions(items, { maxChars = CAPTION_MAX_CHARS } = {}){
  const src = (Array.isArray(items) ? items : [])
    .filter(it => it && String(it.text || '').trim())
    .map(it => ({ text: String(it.text).trim(), start: Math.max(0, num(it.start, 0)), end: Math.max(0, num(it.end, 0)) }))
    .filter(it => it.end > it.start)
    .sort((a, b) => a.start - b.start);
  const out = [];
  let n = 0;
  for (const it of src){
    const chunks = chunkText(it.text, maxChars);
    if (!chunks.length) continue;
    const total = [...chunks.join('')].length || 1;
    let acc = 0;
    for (const c of chunks){
      const len = [...c].length;
      const t0 = it.start + (it.end - it.start) * acc / total;
      acc += len;
      const t1 = it.start + (it.end - it.start) * acc / total;
      out.push({ index: ++n, text: c, start: t0, end: Math.max(t1, t0 + 0.12) });
    }
  }
  return out;
}

/* 화면에 지금 보여 줄 자막 한 줄 */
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

export function toSrt(captions){
  const list = (Array.isArray(captions) ? captions : [])
    .filter(c => c && String(c.text || '').trim())
    .slice()
    .sort((a, b) => a.start - b.start);
  return list.map((c, i) => {
    const text = String(c.text).replace(/\r?\n/g, ' ').trim();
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
    out.push({ start: toSec(a), end: toSec(z), text: lines.slice(idx + 1).join(' ').trim() });
  }
  return out;
}

/* 자막 요약 — 화면 표시용 */
export function captionSummary(captions){
  const n = (captions || []).length;
  if (!n) return '자막 없음';
  const last = (captions || []).reduce((m, c) => Math.max(m, c.end), 0);
  return `${n}줄 · ${last.toFixed(1)}초`;
}
