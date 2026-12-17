/* ─────────────────────────────────────────────────────────────
   studio/captiongen.js — 키워드 → 피드 캡션 & 20초 더빙 대본 (순수 함수 · 네트워크 없음)
   최예은 님 확정(v48 · 2026-12-15):
     "키워드만 입력하면 유료 API 없이 브라우저 내에서 재치 있는 구어체로 대본·캡션을 자동 생성"
     · 말투: 친한 친구한테 썰 푸는 듯한 밝고 솔직한 구어체 — **딱딱한 설명조 절대 금지**
     · 피드 캡션: 첫 줄 후킹 + 본문 1~2줄마다 줄바꿈 + 저장 유도 + 핵심 해시태그 5개
     · 20초 더빙 대본: 컷 호흡에 맞는 20초 분량 구어체 대본(자막/대본 칸에 1클릭 적용)
   · 같은 키워드면 언제나 같은 결과(키워드로 고른 문장 순서) — 광고 API·외부 전송 없음.
   · 대표님 매장(메가엠지씨커피 파주금화초점) 문맥의 낱말(신메뉴·시식·가격·매장)을 자연스럽게 엮는다.
   ───────────────────────────────────────────────────────────── */

import { parseKeyword } from './autoedit.js';

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;
const chars = s => [...String(s == null ? '' : s)].length;

export const DUB_DEFAULT_SEC = 20;
export const DUB_SEC_RANGE = Object.freeze([15, 30]);
/* 말로 1초에 하는 글자 수 — 한국어 구어 기준(자막 7~8자 한 줄 ≈ 1.4초) */
export const DUB_CHARS_PER_SEC = 5.6;
export const HASHTAG_COUNT = 5;

/* 문장 고르기 — 키워드 해시로 순서를 정해 같은 입력이면 같은 문장 */
function pick(list, seed, offset = 0){
  if (!Array.isArray(list) || !list.length) return '';
  const h = [...String(seed || '')].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 100003, 7);
  return list[(h + offset) % list.length];
}
function rotate(list, seed){
  if (!Array.isArray(list) || !list.length) return [];
  const h = [...String(seed || '')].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 100003, 7);
  const k = h % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

/* ── 문장 은행 — 친한 친구에게 말하듯 ─────────────────────────── */

const HOOKS = Object.freeze({
  new: [
    '있잖아, {t} 드디어 나왔어',
    '아 {t} 이번에 진짜 나왔는데',
    '{t}, 이건 일단 봐봐'
  ],
  taste: [
    '{t} 먹어봤는데 이건 진짜 말이 안 돼',
    '아 {t} 첫 입 먹고 좀 놀랐어',
    '{t} 한 입 먹여줄게, 이거 물건이야'
  ],
  review: [
    '솔직히 말할게, {t} 어땠냐면',
    '{t} 광고 하나 없이 느낀 대로 말할게',
    '{t} 며칠 써보고 진짜 솔직하게 말해줄게'
  ],
  promo: [
    '{t} 지금 이 기간에만 이래',
    '{t} 할인한다길래 바로 달려왔어',
    '이번엔 진짜 싸게 나왔어, {t}'
  ],
  visit: [
    '{t} 찾아왔는데 여기 진짜 좋더라',
    '{t} 위치가 여기야, 한 번 봐봐',
    '오늘 {t} 다녀왔어'
  ],
  howto: [
    '{t} 이렇게 하면 진짜 쉬워',
    '{t} 딱 한 번만 보면 돼',
    '{t} 순서만 알면 금방 해'
  ]
});

const BODY = Object.freeze({
  new: [
    '{e} 이건 인정할 수밖에 없어',
    '첫 모금부터 {e} 느껴져',
    '이번엔 {e} 제대로 챙겼더라',
    '사진으로는 다 안 담기더라'
  ],
  taste: [
    '{e} 이건 진짜 인정이야',
    '{e} 살아 있는 게 느껴져',
    '내 기준 제일 좋았던 건 {e}',
    '한 번 먹으면 또 생각나'
  ],
  review: [
    '좋았던 건 {e}',
    '아쉬운 건 딱 하나, 양이 금방 없어',
    '가격 생각하면 이 정도면 괜찮아',
    '다음에 또 살 것 같아'
  ],
  promo: [
    '{e} 이 가격이면 바로 가야 해',
    '이 기간 지나면 원래 가격이야',
    '{e} 챙길 수 있을 때 챙겨',
    '줄 서기 전에 가는 게 좋아'
  ],
  visit: [
    '{e} 이 자리가 제일 좋더라',
    '주차는 근처에 하면 돼',
    '사람 많은 시간은 피하는 게 좋아',
    '직원분들도 친절했어'
  ],
  howto: [
    '{e} 이 순서가 핵심이야',
    '처음엔 이것만 기억해',
    '한 번 해보면 금방 익어',
    '두 번째부터는 눈 감고도 해'
  ]
});

const CLOSES = Object.freeze([
  '궁금하면 저장해 두고 가봐',
  '친구한테도 알려줘',
  '다음에 갈 땐 같이 가자',
  '매장에서 보면 인사해',
  '궁금한 건 댓글로 물어봐'
]);

const SAVE_LINES = Object.freeze([
  '나중에 또 보고 싶으면 저장해 둬',
  '저장해 두면 다음에 찾기 쉬워',
  '이건 저장해 두고 천천히 봐',
  '필요할 때 다시 보려면 저장'
]);

/* 말 잇기 — 컷 사이를 메우는 짧은 구어(20초를 자연스럽게 채운다) */
const BRIDGES = Object.freeze([
  '여기 봐봐',
  '이거 진짜야',
  '잠깐만',
  '이게 다야',
  '한 번 더 볼까',
  '이건 좀 봐',
  '진짜 이래',
  '이 부분 중요해'
]);

/* 예산이 남을 때 채우는 짧은 구어 — 설명조 대신 감상·권유 */
const FILLERS = Object.freeze([
  '한 번 보면 알아',
  '말로 다 못 해',
  '생각보다 괜찮아',
  '이건 좀 다르더라',
  '다음에 또 올게',
  '궁금하면 와서 봐'
]);

const STOPWORDS = new Set(['그리고', '그래서', '진짜', '정말', '너무', '강조', '시식', '리뷰', '후기', '영상', '브이로그', '신메뉴', '오늘', '이번', '매장', '가게']);
function clean(s){
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
}

/* "달콤함 강조" 처럼 대본에 그대로 쓰면 어색한 꼬리를 떼어 낸다 */
const TAIL = /(?:\x00)?(?:강조|부각|포인트|살려|어필|보여\s*줘|보여줘|시식|리뷰|후기|홍보)$/;
function stripTail(s){
  let t = clean(s);
  for (let i = 0; i < 3; i++){
    const next = t.replace(TAIL, '').replace(/\s+/g, ' ').trim();
    if (next === t) break;
    t = next;
  }
  return t || clean(s);
}

/* 낱말 경계를 지키며 max 글자까지 — 후킹이 너무 길 때 주제만 줄인다 */
function fitWords(s, max){
  const words = clean(s).split(' ').filter(Boolean);
  let out = '';
  for (const w of words){
    const next = out ? out + ' ' + w : w;
    if (chars(next) > max) break;
    out = next;
  }
  return out || [...clean(s)].slice(0, max).join('');
}

/* 키워드·강조어·낱말에서 해시태그 후보 */
function tagWords(brief, { place = '', brand = '' } = {}){
  const words = [];
  const push = (w) => {
    const t = clean(w).replace(/[^\p{L}\p{N}]/gu, '');
    if (!t) return;
    if (chars(t) < 2 || chars(t) > 12) return;
    if (STOPWORDS.has(t)) return;
    if (/^(그|이|저|것|거|수|때|좀|더|안|못|왜|뭐)$/.test(t)) return;
    if (!words.includes(t)) words.push(t);
  };
  for (const w of String(brief.headline || '').split(' ')) push(w);
  for (const e of brief.emphasis || []) for (const w of String(e).split(' ')) push(w);
  for (const w of String(place || '').split(' ')) push(w);
  for (const w of String(brand || '').split(' ')) push(w);
  for (const c of brief.clauses || []) for (const w of clean(c).split(' ')) push(w);
  return words;
}

const INTENT_TAGS = Object.freeze({
  new: ['신메뉴', '신상'],
  taste: ['먹스타그램', '맛집'],
  review: ['솔직리뷰', '내돈내산'],
  promo: ['할인', '이벤트'],
  visit: ['매장위치', '카페투어'],
  howto: ['꿀팁', '레시피']
});

/**
 * 핵심 해시태그 5개 — 키워드 낱말 → 장소 → 의도 태그 → 기본 태그 순으로 채운다.
 * @returns {string[]} '#신메뉴' 형태 5개(중복 0)
 */
export function buildHashtags(brief, { place = '', brand = '', intent } = {}){
  const b = brief && typeof brief === 'object' ? brief : parseKeyword(brief);
  const words = tagWords(b, { place, brand });
  const base = ['#숏폼', '#일상기록', '#오늘의한컷', '#카페', '#파주'];
  const out = [];
  const add = (w) => {
    const t = String(w || '').replace(/^#+/, '').replace(/\s+/g, '');
    if (!t || chars(t) < 2) return;
    const tag = '#' + t;
    if (out.includes(tag)) return;
    out.push(tag);
  };
  for (const w of words) add(w);
  for (const t of INTENT_TAGS[intent || b.intent] || INTENT_TAGS.new) add(t);
  for (const t of base) add(t);
  return out.slice(0, HASHTAG_COUNT);
}

/* ── 피드 캡션 ──────────────────────────────────────────────── */

/**
 * 키워드 → 피드 캡션(첫 줄 후킹 · 본문 1~2줄마다 줄바꿈 · 저장 유도 · 해시태그 5개)
 * @param {object|string} brief  parseKeyword 결과 또는 한 줄 키워드
 * @param {{seconds?:number, place?:string, brand?:string}} o
 */
export function buildFeedCaption(brief, { seconds = DUB_DEFAULT_SEC, place = '', brand = '' } = {}){
  const b = brief && typeof brief === 'object' ? brief : parseKeyword(brief);
  const seed = b.text || '캡션';
  const t = b.headline || b.topic || '오늘의 영상';
  const e = (b.emphasis && b.emphasis[0]) || t;
  const hooks = HOOKS[b.intent] || HOOKS.new;
  const hook = pick(hooks, seed).replace(/\{t\}/g, t);
  /* 본문 — 문장 2~3개를 줄마다 하나씩(1~2줄마다 줄바꿈) */
  const bodyPool = rotate(BODY[b.intent] || BODY.new, seed);
  const body = [];
  let emphasisUsed = 0;
  for (const tpl of bodyPool){
    if (body.length >= 3) break;
    const line = tpl.replace(/\{e\}/g, e);
    if (body.includes(line)) continue;
    if (chars(line) < 6) continue;
    /* 같은 강조어를 두 번 이상 반복하지 않는다 */
    const usesEmphasis = tpl.includes('{e}');
    if (usesEmphasis && emphasisUsed >= 1) continue;
    body.push(line);
    if (usesEmphasis) emphasisUsed++;
  }
  /* 키워드에 적힌 다른 포인트도 한 줄 넣는다(있으면) */
  const extra = (b.clauses || []).slice(1).map(stripTail).find(c => c && c !== b.headline && !!c);
  if (extra && body.length < 3 && !body.some(l => l.includes(extra))) body.push(`${extra}도 같이 봐`);
  const placeWord = clean(place);
  if (placeWord && body.length < 3) body.push(`📍 ${placeWord}`);
  const save = pick(SAVE_LINES, seed, 1);
  const close = pick(CLOSES, seed, 2);
  const tags = buildHashtags(b, { place, brand });
  const text = [hook, '', body.join('\n'), '', `${save} · ${close}`, '', tags.join(' ')].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    keyword: b.text,
    intent: b.intent,
    intentLabel: b.intentLabel,
    hook,
    body,
    save: `${save} · ${close}`,
    tags,
    text,
    chars: chars(text),
    seconds: round(clamp(num(seconds, DUB_DEFAULT_SEC), DUB_SEC_RANGE[0], DUB_SEC_RANGE[1])),
    tone: '구어체(친구에게 말하듯)'
  };
}

/* ── 20초 더빙 대본 ─────────────────────────────────────────── */

/**
 * 컷 호흡에 맞는 20초 구어체 더빙 대본.
 *  · 글자 예산(초 × 5.6자) 안에서 문장을 채운다 — 말로 20초에 자연스러운 양.
 *  · 각 줄은 컷 하나에 얹히는 큐(cue: start·end)를 가진다.
 * @returns {{seconds:number, chars:number, budget:number, cutSec:number, lines:{text,start,end}[], text:string, cuts:number}}
 */
export function buildDubbingScript(brief, { seconds = DUB_DEFAULT_SEC, cutSec = 1.5, place = '', brand = '' } = {}){
  const b = brief && typeof brief === 'object' ? brief : parseKeyword(brief);
  const seed = b.text || '더빙';
  const sec = clamp(num(seconds, DUB_DEFAULT_SEC), DUB_SEC_RANGE[0], DUB_SEC_RANGE[1]);
  const cut = clamp(num(cutSec, 1.5), 1.0, 3.0);
  const budget = Math.round(sec * DUB_CHARS_PER_SEC);
  const t = b.headline || b.topic || '오늘의 영상';
  const e = (b.emphasis && b.emphasis[0]) || t;
  const hookTpl = pick(HOOKS[b.intent] || HOOKS.new, seed);
  /* 후킹이 너무 길면(한 컷에 못 넣을 정도) 주제를 낱말 단위로 줄인다 */
  let hook = hookTpl.replace(/\{t\}/g, t);
  if (chars(hook) > 29){
    const room = 29 - chars(hookTpl.replace(/\{t\}/g, ''));
    hook = hookTpl.replace(/\{t\}/g, fitWords(t, Math.max(4, room)));
  }
  const body = rotate(BODY[b.intent] || BODY.new, seed).map(s => s.replace(/\{e\}/g, e));
  /* 키워드 포인트를 문장으로 */
  const points = (b.clauses || []).slice(1).map(stripTail).filter(c => c && c !== b.headline).slice(0, 2);
  const close = pick(CLOSES, seed, 2);
  const placeWord = clean(place);

  const lines = [];
  const seen = new Set();
  let emphasisUsed = 0;
  const add = (s, max = 22) => {
    const v = clean(s);
    if (!v || seen.has(v)) return false;
    if (chars(v) < 4) return false;
    if (chars(v) > max) return false;        /* 한 컷에 넣기엔 긴 문장은 쓰지 않는다 */
    seen.add(v);
    lines.push(v);
    return true;
  };
  /* 후킹은 첫 줄 — 조금 길어도 넣는다 */
  add(hook, 30);
  for (const p of points) add(`${p} 이건 진짜야`, 26);
  const usedChars = () => lines.reduce((n, l2) => n + chars(l2) + 1, 0);
  for (const s of rotate(BODY[b.intent] || BODY.new, seed)){
    if (usedChars() >= budget * 0.9) break;
    const line = s.replace(/\{e\}/g, e);
    const usesEmphasis = s.includes('{e}');
    if (usesEmphasis && emphasisUsed >= 1) continue;
    /* 주제를 통째로 되풀이하는 줄은 뺸다(이미 후킹에서 말했다) */
    if (chars(b.headline) >= 5 && line.includes(b.headline)) continue;
    if (add(line) && usesEmphasis) emphasisUsed++;
  }
  /* 예산이 남으면 짧은 말·다리 문장으로 채운다 — 딱딱한 설명 대신 */
  for (const s of rotate(FILLERS, seed)){
    if (usedChars() >= budget * 0.88) break;
    add(s);
  }
  let bridges = 0;
  for (const s of rotate(BRIDGES, seed)){
    if (bridges >= 3) break;
    if (usedChars() >= budget * 0.92) break;
    if (add(s)) bridges++;
  }
  if (placeWord) add(`${placeWord}에서 만나`, 26);
  add(close, 26);
  /* 예산에 맞춰 가운데 줄을 덜어 낸다(처음 후킹과 마지막 마무리는 남긴다) */
  const used = () => lines.reduce((n, l2) => n + chars(l2) + 1, 0);
  while (used() > budget && lines.length > 3) lines.splice(Math.floor(lines.length / 2), 1);

  const text = lines.join(' ');
  /* 컷에 줄을 하나씩 — 줄이 컷보다 많으면 큐를 글자 비례로 나눈다 */
  const cues = [];
  const nLines = lines.length;
  const per = sec / Math.max(1, nLines);
  lines.forEach((line, i) => {
    cues.push({ index: i + 1, text: line, start: round(i * per, 2), end: round((i + 1) * per, 2) });
  });
  return {
    keyword: b.text,
    intent: b.intent,
    intentLabel: b.intentLabel,
    seconds: round(sec),
    cutSec: round(cut),
    budget,
    chars: chars(text),
    lines: cues,
    text,
    cuts: Math.max(1, Math.round(sec / cut)),
    tone: '구어체(친구에게 말하듯)'
  };
}

/* 대본 칸에 넣을 글 — 자막으로 쪼개도 7~8자 한 줄이 자연스럽게 나온다 */
export function dubbingScriptText(dub){
  return (dub && dub.lines ? dub.lines.map(l => l.text) : []).join(' ');
}

/* 복사 버튼용 — 피드 캡션·더빙 대본을 한 번에 */
export function captionPackText(feed, dub){
  const parts = [];
  if (feed && feed.text) parts.push(`[피드 캡션]\n${feed.text}`);
  if (dub && dub.text) parts.push(`[20초 더빙 대본 · ${dub.seconds}초]\n${dub.text}`);
  return parts.join('\n\n');
}

/* 화면 요약 한 줄 */
export function captionGenLine(feed, dub){
  const parts = [];
  if (feed) parts.push(`캡션 ${chars(feed.text)}자 · 해시태그 ${feed.tags.length}개`);
  if (dub) parts.push(`더빙 ${dub.seconds}초 · ${chars(dub.text)}자(예산 ${dub.budget}자)`);
  return parts.join(' · ');
}
