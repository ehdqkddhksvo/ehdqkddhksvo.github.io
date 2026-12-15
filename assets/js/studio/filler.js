/* ─────────────────────────────────────────────────────────────
   studio/filler.js — 전사문에서 간투사('어, 음, 그')를 찾아 그 구간을 함께 잘라낸다 (순수 함수)
   대표님 확정 스펙(Issue #44 · 2026-12-15 16:22):
     "자동 전사된 텍스트에서 불필요한 말이나 간투사('어, 음')를 지우면 해당 영상 구간이 같이 잘리게"
   · 한국어 형태소 분석기 없이 '낱말 하나가 간투사와 같을 때'만 찾는다(오탐을 줄이려 기본 목록을 좁게 둔다).
   · 찾은 것은 지우기 전에 화면에 보여 주고 체크박스로 고른다(스펙의 '확인 방식').
   · 잘라낼 시간은 자막 한 줄 안에서 글자 위치에 비례로 나눈다(단어별 실제 발화 시각이 없기 때문 — 기술적 한계).
   ───────────────────────────────────────────────────────────── */

export const DEFAULT_FILLERS = Object.freeze(['어', '음', '으', '아', '엄', '어우']);
export const FILLER_HINTS = Object.freeze(['어', '음', '으', '아', '그', '저', '막', '약간', '뭐']);

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/* '어,' '음…' 처럼 문장부호가 붙은 낱말도 같은 간투사로 본다 */
function bareWord(w){
  return String(w == null ? '' : w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

export function normalizeFillerWords(raw){
  const list = (Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[,\s;]+/))
    .map(w => bareWord(w))
    .filter(Boolean)
    .filter((w, i, a) => a.indexOf(w) === i);
  return list.slice(0, 20);
}

export function isFillerWord(word, words = DEFAULT_FILLERS){
  const w = bareWord(word);
  if (!w) return false;
  return (words || []).some(f => f && bareWord(f) === w);
}

/**
 * 한 줄 글자에서 간투사 위치를 찾는다.
 * @returns {{word:string, charStart:number, charEnd:number, before:boolean}[]}
 *          charStart/charEnd 는 코드포인트 기준 위치(그 낱말이 차지하는 구간)
 */
export function findFillers(text, { words = DEFAULT_FILLERS } = {}){
  const src = String(text == null ? '' : text);
  const out = [];
  const re = /[^\s]+/g;
  let m;
  let cp = 0;                      /* 지금까지 지나온 코드포인트 수 */
  let last = 0;
  while ((m = re.exec(src))){
    /* 매치 앞부분의 코드포인트 길이를 더해 위치를 코드포인트 기준으로 맞춘다 */
    cp += [...src.slice(last, m.index)].length;
    last = m.index;
    const token = m[0];
    const len = [...token].length;
    if (isFillerWord(token, words)){
      out.push({ word: bareWord(token), charStart: cp, charEnd: cp + len });
    }
    cp += len;
    last = m.index + token.length;
  }
  return out;
}

/* 간투사를 뺀 글자 — 낱말 사이 공백이 겹치지 않게 정리한다 */
export function cleanCaptionText(text, found = []){
  const chars = [...String(text == null ? '' : text)];
  if (!found.length) return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  const drop = new Set();
  for (const f of found) for (let i = f.charStart; i < f.charEnd; i++) drop.add(i);
  let out = '';
  for (let i = 0; i < chars.length; i++) if (!drop.has(i)) out += chars[i];
  return out.replace(/\s+/g, ' ').replace(/^[\s,.;:!?…、·]+|[\s]+$/g, '').trim();
}

/**
 * 자막 목록에서 간투사를 찾아 (① 지운 글자 ② 잘라낼 시간) 을 만든다.
 * 자막은 '컷편집 전(원본) 시간' 상태여야 한다 — 이 함수 뒤에 retimeCaptions 를 적용한다.
 * @returns {{captions:object[], removals:{captionIndex:number,word:string,start:number,end:number,charStart:number,charEnd:number}[], dropped:number}}
 */
export function detectFillerRemovals(captions, { words = DEFAULT_FILLERS, enabled = true } = {}){
  const list = Array.isArray(captions) ? captions : [];
  if (!enabled) return { captions: list.slice(), removals: [], dropped: 0 };
  const out = [];
  const removals = [];
  let dropped = 0;
  list.forEach((c, idx) => {
    const text = String(c.text || '');
    const found = findFillers(text, { words });
    if (!found.length){ out.push({ ...c }); return; }
    const totalChars = Math.max(1, [...text].length);
    const start = num(c.start, 0);
    const dur = Math.max(0.001, num(c.end, start) - start);
    for (const f of found){
      const a = start + dur * f.charStart / totalChars;
      const b = start + dur * f.charEnd / totalChars;
      removals.push({
        captionIndex: idx,
        word: f.word,
        start: round(a), end: round(b),
        charStart: f.charStart, charEnd: f.charEnd
      });
    }
    const cleaned = cleanCaptionText(text, found);
    if (cleaned){
      /* 남은 글자가 있으면 자막 줄은 유지하고, 잘라낸 시간만큼 줄어든 구간을 쓴다 */
      const firstKeep = found[0];
      const newStart = round(start + dur * 0 / totalChars);
      out.push({ ...c, text: cleaned, start: newStart, filler: found.map(f => f.word) });
    } else {
      dropped++;
      out.push({ ...c, text: '', start, end: start, filler: found.map(f => f.word) });
    }
  });
  return {
    captions: out,
    removals,
    dropped,
    /* 화면에 보여 줄 요약 */
    line: removals.length
      ? `간투사 ${removals.length}개(${[...new Set(removals.map(r => r.word))].join(', ')}) — 이 구간을 영상에서도 자릅니다`
      : '간투사를 찾지 못했습니다'
  };
}

/* 잘라낼 시간(removal)을 남길 구간(keep)에서 빼기 — cutplan.subtractRanges 를 쓴다 */
export function fillerRemovalRanges(removals){
  return (removals || [])
    .filter(r => r && num(r.end, 0) > num(r.start, 0))
    .map(r => ({ start: round(num(r.start, 0)), end: round(num(r.end, 0)), kind: 'filler', word: r.word }))
    .sort((a, b) => a.start - b.start);
}
