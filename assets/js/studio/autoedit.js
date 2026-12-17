/* ─────────────────────────────────────────────────────────────
   studio/autoedit.js — 원클릭 자동편집의 순수 계산 (v47 · 2026-12-15 최예은 님 확정 스펙)
   · 한 줄 키워드/상황 설명 → 숏폼 대본(훅·본문·마무리) + 세이프존 안전 제목 + 10자 자막 예산
     (유료 API 없음 — 브라우저 안의 규칙·템플릿 조합만 쓴다)
   · 말 없는 브이로그/클립: 캔버스 프레임 변화(모션·장면 전환) 점수 → 지루한 정지·흔들리는 앞뒤를 잘라내고
     핵심 컷(1.5~3초)만 선별 (여기서는 이미 뽑아 둔 격자 밝기 샘플만 받는다 — DOM 없음)
   · BGM 박자(또는 일정 템포 120BPM)에 컷 경계를 맞춘다
   · 음성 길이에 영상 컷을 맞춘다(음성 파일·VoiceStudio 생성 음성 공통)
   모든 함수는 DOM·fetch 없이 돌아가고, 화면(views/studio.js)이 같은 값을 그대로 쓴다.
   ───────────────────────────────────────────────────────────── */

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
const chars = s => [...String(s == null ? '' : s)].length;

/* 기본값 — 화면 기본값(defaults.js autoedit)과 같은 뜻 */
export const AUTO_DEFAULTS = Object.freeze({
  motionFps: 3,          /* 프레임 샘플 초당 수 */
  maxSamples: 160,       /* 클립 하나에서 뽑는 최대 샘플 수 */
  cutSec: 2.2,           /* 핵심 컷 길이(1.5~3초) */
  minCutSec: 1.5,
  maxCutSec: 3,
  keepRatio: 0.55,       /* 말 없는 클립에서 남길 비율 */
  staticDiff: 0.012,     /* 이보다 변화가 작으면 정지 화면 */
  sceneDiff: 0.30,       /* 이보다 크면 장면 전환 */
  shakeMin: 0.05,        /* 흔들림 후보 최소 변화 */
  bpm: 120,              /* BGM 박자를 못 재면 일정 템포 */
  charsPerSec: 7,        /* 대본 1초에 넣는 글자 수(한 줄 10자 ≈ 1.4초) */
  titleMaxChars: 12,     /* 제목 한 줄 최대 글자 수(안전 여백 안에 들어오게) */
  /* v48 — 흔들림 가드: 이보다 흔들리는 창(shake 비율)은 '목표 유지 비율' 채우기에 쓰지 않는다 */
  shakeKeepMax: 0.25
});

/* ── 1. 한 줄 키워드 → 대본 재료 ───────────────────────────── */

const INTENT_LABEL = Object.freeze({
  new: '신메뉴 공개',
  taste: '한 입 후기',
  review: '솔직 리뷰',
  promo: '지금 할인',
  visit: '매장 위치',
  howto: '이렇게 하세요'
});

/* 조사·서술어 꼬리 — 제목·대본에 그대로 쓰면 어색한 말은 떼어 낸다 */
const TAIL_VERBS = /(시식|시식회|먹방|먹어보기|먹어봤|리뷰|후기|소개|홍보|광고|촬영|브이로그|영상|클립)$/;
const TAIL_PARTICLES = /(을|를|이|가|은|는|의|에|에서|으로|로|와|과|도|만)$/;

function clean(s){
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
}

function stripTail(s){
  let t = clean(s);
  for (let i = 0; i < 3; i++){
    const next = t.replace(TAIL_VERBS, '').replace(/\s+/g, ' ').trim();
    if (next === t) break;
    t = next;
  }
  return t || clean(s);
}

/**
 * 한 줄 키워드·상황 설명 → 대본 재료
 * 예: "도미노 피자 신메뉴 시식, 바삭한 도우 강조"
 *   → { topic:'도미노 피자 신메뉴', headline:'도미노 피자 신메뉴', emphasis:['바삭한 도우'], intent:'taste', clauses:[...] }
 */
export function parseKeyword(raw){
  const text = clean(raw);
  const clauses = text
    .split(/[,·、;/\n]+|\s{2,}|\s+(?:그리고|및|랑|하고)\s+/)
    .map(clean)
    .filter(Boolean);
  const emphasis = [];
  const intents = [];
  const has = re => re.test(text);
  if (has(/시식|먹방|먹어|맛보|한\s*입/)) intents.push('taste');
  if (has(/할인|이벤트|쿠폰|행사|프로모션|증정/)) intents.push('promo');
  if (has(/리뷰|후기|솔직/)) intents.push('review');
  if (has(/신메뉴|신상|출시|새로|오픈|런칭/)) intents.push('new');
  if (has(/매장|가게|방문|위치|찾아오|오시는\s*길/)) intents.push('visit');
  if (has(/방법|하는\s*법|레시피|따라\s*하/)) intents.push('howto');
  for (const c of clauses){
    const m = /^(.+?)\s*(?:를|을)?\s*(?:강조|부각|포인트|살려|어필|보여\s*줘)/.exec(c);
    if (m) emphasis.push(stripTail(m[1]));
  }
  const first = clauses[0] || text;
  const topic = stripTail(first);
  const headline = topic || stripTail(text) || text;
  const intent = intents[0] || (emphasis.length ? 'taste' : 'new');
  return {
    text,
    empty: !text,
    clauses,
    topic,
    headline,
    emphasis: [...new Set(emphasis.filter(Boolean))].slice(0, 3),
    intent,
    intentLabel: INTENT_LABEL[intent] || INTENT_LABEL.new,
    /* 색 강조 후보 — 강조어 + 브랜드/제품 낱말 */
    keywords: [...new Set([...emphasis, ...headline.split(' ').filter(w => chars(w) >= 2)])].slice(0, 8)
  };
}

/* 제목 두 줄 — 세이프존 안전(한 줄 12자 이내) */
export function titleFromBrief(brief, { maxChars = AUTO_DEFAULTS.titleMaxChars } = {}){
  const b = brief && typeof brief === 'object' ? brief : parseKeyword(brief);
  const max = clamp(Math.round(num(maxChars, AUTO_DEFAULTS.titleMaxChars)), 4, 30);
  const fit = (s) => {
    const words = clean(s).split(' ').filter(Boolean);
    let out = '';
    for (const w of words){
      const next = out ? out + ' ' + w : w;
      if (chars(next) > max) break;
      out = next;
    }
    if (out) return out;
    return [...clean(s)].slice(0, max).join('');   /* 한 낱말이 너무 길면 글자로 자른다 */
  };
  const line1 = fit(b.headline || b.text || '오늘의 영상');
  const line2src = b.emphasis[0] ? `${b.emphasis[0]} 강조` : (b.intentLabel || '짧은 영상');
  const line2 = fit(line2src);
  return line2 ? [line1, line2] : [line1];
}

/* 대본에 넣을 글자 수 — 영상/음성 길이에 맞춘다(10자 자막이 약 1.4초씩 지나가게) */
export function captionBudget(targetSec, { charsPerSec = AUTO_DEFAULTS.charsPerSec, min = 18, max = 420 } = {}){
  const sec = Math.max(0, num(targetSec, 0));
  const cps = clamp(num(charsPerSec, AUTO_DEFAULTS.charsPerSec), 3, 20);
  return clamp(Math.round(sec * cps), min, max);
}

const HOOKS = Object.freeze({
  new: ['새로 나온', '먼저 보여드릴게요', '이번에 딱 나왔어요'],
  taste: ['먹어봤습니다', '한 입부터 갑니다', '맛부터 보세요'],
  review: ['솔직하게 말합니다', '광고 없이 봤어요', '장단점 다 말해요'],
  promo: ['지금이 제일 쌉니다', '오늘까지만이에요', '이 기간에만'],
  visit: ['여기 있습니다', '위치는 여기예요', '찾아오시는 길'],
  howto: ['딱 한 번에 알려드려요', '순서대로 따라오세요', '이렇게 하면 됩니다']
});

const OUTROS = Object.freeze({
  new: ['다음 신메뉴도 기대해 주세요', '궁금하면 저장해 두세요'],
  taste: ['한 번 드셔 보세요', '저장해 두고 가세요'],
  review: ['도움이 됐다면 저장해 주세요', '다음 편에서 또 봐요'],
  promo: ['기간 놓치지 마세요', '매장에서 확인하세요'],
  visit: ['매장에서 만나요', '가까우면 들러 보세요'],
  howto: ['따라 하시면 됩니다', '필요할 때 다시 보세요']
});

/* 고정 문장이 아니라 키워드에 따라 순서를 바꾼다(같은 키워드면 언제나 같은 대본) */
function pick(list, seed, offset = 0){
  if (!Array.isArray(list) || !list.length) return '';
  const h = [...String(seed || '')].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 100003, 7);
  return list[(h + offset) % list.length];
}

/**
 * 키워드 → 숏폼 대본(훅 / 본문 / 마무리) + 10자 자막 조각
 * @param {object|string} brief  parseKeyword 결과 또는 한 줄 키워드
 * @param {object} o  { duration, mode:'talk'|'vlog', place, brand }
 */
export function buildScript(brief, { duration = 15, mode = 'talk', place = '', brand = '' } = {}){
  const b = brief && typeof brief === 'object' ? brief : parseKeyword(brief);
  const seed = b.text || '자동편집';
  const budget = captionBudget(duration);
  const hook = `${b.headline} ${pick(HOOKS[b.intent] || HOOKS.new, seed)}`.trim();
  const body = [];
  for (const c of b.clauses.slice(1)){
    const t = stripTail(c);
    if (!t || t === b.headline) continue;
    if (b.emphasis.some(e => t.includes(e))) continue;   /* 강조어는 아래에서 한 번만 말한다 */
    body.push(t);
  }
  for (const e of b.emphasis) body.push(`${e} 살렸습니다`);
  const placeWord = clean(place);
  if (placeWord) body.push(`${placeWord}에서 만나요`);
  if (brand) body.push(`${clean(brand)} 준비했습니다`);
  const outro = pick(OUTROS[b.intent] || OUTROS.new, seed, 1);
  const lines = [hook, ...body, outro].filter(Boolean);

  /* 글자 예산에 맞춰 자른다 — 마무리는 남기고 가운데(본문)부터 줄인다 */
  const keep = [];
  let used = 0;
  const push = (s) => {
    const t = clean(s);
    if (!t) return false;
    if (used + chars(t) > budget && keep.length >= 2) return false;
    keep.push(t);
    used += chars(t) + 1;
    return true;
  };
  push(lines[0]);
  for (const l of lines.slice(1, -1)) if (used + chars(l) <= budget - chars(outro) - 1 || keep.length < 2) push(l);
  if (outro && (used + chars(outro) <= budget || keep.length < 2)) push(outro);
  /* 예산이 넉넉한데 문장이 모자라면 본문을 한 줄 더 붙인다 */
  if (used + 12 < budget){
    const extra = mode === 'vlog' ? '장면마다 담았습니다' : '자세히 보여드릴게요';
    push(extra);
  }
  const script = keep.join(' ');
  return {
    hook: keep[0] || '',
    body: keep.slice(1, Math.max(1, keep.length - 1)),
    outro: keep.length > 1 ? keep[keep.length - 1] : '',
    lines: keep,
    script,
    chars: chars(script),
    budget,
    title: titleFromBrief(b),
    keywords: b.keywords
  };
}

/* ── 2. 화면(모션) 분석 — 격자 밝기 샘플 → 컷 후보 ───────────── */

const mean = arr => (arr && arr.length ? arr.reduce((n, v) => n + v, 0) / arr.length : 0);

/* v48 — 이보다 흔들리는 창(shake 비율)은 차분한 구간으로 치지 않는다 */
export const SHAKE_KEEP_MAX = AUTO_DEFAULTS.shakeKeepMax;

/* 샘플 한 쌍의 차이 — 전체 평균 변화 + 격자별 변화의 방향(되돌림) */
export function frameDelta(a, b){
  const ca = (a && a.cells) || [];
  const cb = (b && b.cells) || [];
  const n = Math.min(ca.length, cb.length);
  if (!n) return { diff: 0, dmean: 0, delta: [] };
  const delta = [];
  let sum = 0;
  for (let i = 0; i < n; i++){
    const d = num(cb[i], 0) - num(ca[i], 0);
    delta.push(d);
    sum += Math.abs(d);
  }
  return { diff: sum / n, dmean: Math.abs(num(b.mean, 0) - num(a.mean, 0)), delta };
}

/* 두 변화 벡터의 상관 — 카메라 흔들림은 방향이 곧바로 뒤집힌다(음수) */
export function deltaCorrelation(d1, d2){
  const n = Math.min((d1 || []).length, (d2 || []).length);
  if (!n) return 0;
  let dot = 0, n1 = 0, n2 = 0;
  for (let i = 0; i < n; i++){
    dot += d1[i] * d2[i];
    n1 += d1[i] * d1[i];
    n2 += d2[i] * d2[i];
  }
  const den = Math.sqrt(n1 * n2);
  return den > 1e-9 ? dot / den : 0;
}

/* 창 하나가 '제자리로 돌아오는' 정도 — 1 에 가까우면 흔들림(간 변화가 상쇄), 0 에 가까우면 한 방향 이동·장면 변화.
   v48 교차검수 P2: ±120~180px 큰 흔들림은 프레임별 방향 되돌림만으로는 절반쯤만 잡혀 창 평균 shake 가 0.25 아래로
   떨어졌다. 창 전체의 상쇄율을 함께 보면 큰 흔들림도 확실하게 걸린다(합성 실측: 흔들리는 창 0.71~0.97 · 차분한 창 0.12~0.16). */
export function wobbleRatio(samples, start, n, { minActiveShare = 0.6 } = {}){
  const list = samples || [];
  const k = list[start] && Array.isArray(list[start].cells) ? list[start].cells.length : 0;
  if (!k || n < 2) return 0;
  const net = new Array(k).fill(0), tot = new Array(k).fill(0);
  for (let i = start; i < start + n - 1 && i + 1 < list.length; i++){
    const d = frameDelta(list[i], list[i + 1]);
    for (let c = 0; c < k; c++){ net[c] += d.delta[c]; tot[c] += Math.abs(d.delta[c]); }
  }
  /* 화면 '전체'가 함께 흔들려야 카메라 흔들림이다 — 일부 칸만 움직이면 피사체 움직임·깜박임이므로 흔들림으로 보지 않는다 */
  const activeMin = 0.02 * Math.max(1, n - 1);
  const active = tot.filter(v => v > activeMin).length;
  if (active / k < Math.max(0, Math.min(1, minActiveShare))) return 0;
  let num = 0, den = 0;
  for (let c = 0; c < k; c++){ num += Math.abs(net[c]); den += tot[c]; }
  return den > 1e-9 ? round(1 - num / den, 3) : 0;
}

/* 창 상쇄율이 이 이상이면 흔들리는 창으로 본다 */
export const WOBBLE_SHAKE_MIN = 0.45;

/**
 * 프레임 샘플 시계열 → 변화 점수 시계열
 * @param {{t:number, cells:number[], mean?:number}[]} samples
 * @param {object} o { staticDiff, sceneDiff, shakeMin }
 */
export function motionSeries(samples, o = {}){
  const list = (Array.isArray(samples) ? samples : []).filter(s => s && Array.isArray(s.cells) && s.cells.length);
  const staticDiff = num(o.staticDiff, AUTO_DEFAULTS.staticDiff);
  const sceneDiff = num(o.sceneDiff, AUTO_DEFAULTS.sceneDiff);
  const shakeMin = num(o.shakeMin, AUTO_DEFAULTS.shakeMin);
  if (list.length < 2) return [];
  const deltas = [];
  for (let i = 1; i < list.length; i++) deltas.push(frameDelta(list[i - 1], list[i]));
  const out = [];
  for (let i = 0; i < deltas.length; i++){
    const d = deltas[i];
    const prev = deltas[i - 1];
    const next = deltas[i + 1];
    /* 흔들림 — 변화가 크고, 바로 앞·뒤 변화가 방향을 되돌린다(카메라 흔들림은 다음 프레임에 반대로 간다).
       v48 교차검수 P2: 큰 흔들림(±120~180px)은 화면 전체 평균 밝기도 함께 흔들려 dmean 이 0.06 을 넘고,
       예전 `dmean < 0.06` 조건에서 통째로 빠져 장면 전환(scene)으로 둔갑했다.
       → 방향 되돌림을 1차 근거로 삼고, dmean 은 '변화 크기에 비례한' 느슨한 상한으로만 둔다. */
    const nextCorr = next && next.diff >= shakeMin ? deltaCorrelation(d.delta, next.delta) : 0;
    const prevCorr = prev ? deltaCorrelation(prev.delta, d.delta) : 0;
    const corr = Math.min(nextCorr, prevCorr);
    const reversed = corr < -0.15;
    const dmeanLimit = Math.max(0.06, 0.6 * d.diff);
    let shake = 0;
    if (d.diff >= shakeMin && d.dmean <= dmeanLimit && reversed){
      shake = clamp((d.diff - shakeMin) / 0.15, 0, 1) * clamp(-corr, 0, 1);
    }
    out.push({
      t: round(num(list[i + 1].t, 0)),
      from: round(num(list[i].t, 0)),
      diff: round(d.diff, 4),
      dmean: round(d.dmean, 4),
      /* 장면 전환 — 큰 변화이면서 방향이 되돌아오지 않는다(흔들림을 장면 전환으로 세지 않는다) */
      scene: d.diff >= sceneDiff && !reversed,
      still: d.diff <= staticDiff,
      shake: round(shake, 3),
      wobble: round(reversed ? clamp(-corr, 0, 1) : 0, 3)
    });
  }
  return out;
}

/**
 * 말 없는 클립 → 핵심 컷(1.5~3초) 선별
 * @param {{t:number, cells:number[], mean?:number}[]} samples
 * @param {object} o { duration, cutSec, minCutSec, maxCutSec, keepRatio, bpm, snap, staticDiff, sceneDiff, shakeMin }
 * @returns {{windows:{start:number,end:number,score:number}[], stats:object}}
 */
export function highlightWindows(samples, o = {}){
  const list = (Array.isArray(samples) ? samples : []).filter(s => s && Array.isArray(s.cells) && s.cells.length);
  const series = motionSeries(list, o);
  const duration = Math.max(num(o.duration, list.length ? num(list[list.length - 1].t, 0) : 0), 0);
  const minCut = clamp(num(o.minCutSec, AUTO_DEFAULTS.minCutSec), 0.5, 10);
  const maxCut = clamp(num(o.maxCutSec, AUTO_DEFAULTS.maxCutSec), minCut, 12);
  const cutSec = clamp(num(o.cutSec, AUTO_DEFAULTS.cutSec), minCut, maxCut);
  const keepRatio = clamp(num(o.keepRatio, AUTO_DEFAULTS.keepRatio), 0.05, 1);
  const empty = { windows: [], stats: { cuts: 0, keptSec: 0, duration: round(duration), ratio: 0, bpm: num(o.bpm, AUTO_DEFAULTS.bpm), stillSec: 0, shakeSec: 0, best: 0, calmWindows: 0, shakyDropped: 0, shakeFallback: false } };
  if (!series.length || duration <= 0.3) return empty;

  const step = Math.max(0.05, num(list[1].t, 0) - num(list[0].t, 0) || 1 / AUTO_DEFAULTS.motionFps);
  const shakeMin = num(o.shakeMin, AUTO_DEFAULTS.shakeMin);
  const maxDiff = Math.max(0.02, ...series.map(s => s.diff));
  const total = series.length;
  const winN = Math.max(2, Math.round(cutSec / step));
  const bpm = clamp(num(o.bpm, AUTO_DEFAULTS.bpm), 40, 220);
  const beat = 60 / bpm;
  const snap = o.snap !== false;
  const snapT = t => (snap ? Math.round(t / beat) * beat : t);

  /* 겹치지 않는 점수 리스트 → 시간순 정리 */
  const scored = [];
  for (let start = 0; start + winN <= total; start++){
    const seg = series.slice(start, start + winN);
    const speed = mean(seg.map(s => s.diff)) / maxDiff;
    const stillRatio = seg.filter(s => s.still).length / seg.length;
    const frameShake = mean(seg.map(s => s.shake));
    /* 창 전체가 제자리로 돌아오면(큰 흔들림 포함) 흔들리는 창으로 본다 — 프레임별 판정이 놓친 부분을 보완 */
    const wob = wobbleRatio(list, start, winN);
    const shakeByWobble = wob >= WOBBLE_SHAKE_MIN && mean(seg.map(s => s.diff)) >= shakeMin
      ? clamp((wob - 0.35) / 0.35, 0, 1) : 0;
    const shakeRatio = Math.max(frameShake, shakeByWobble);
    /* 장면 전환 보너스는 '흔들리지 않는' 장면 전환에만 준다 — 카메라 흔들림이 만든 큰 변화
       (diff ≥ sceneDiff)가 장면 전환으로 둔갑해 흔들리는 구간이 핵심 컷으로 뽑히던 문제(v47 교차검수 P2) */
    const sceneBonus = seg.some(s => s.scene && (s.shake || 0) <= SHAKE_KEEP_MAX) ? 1 : 0;
    /* 앞뒤가 흔들리면 컷의 시작·끝으로 쓰기 나쁘다 */
    const edgeShake = (seg[0].shake + seg[seg.length - 1].shake) / 2;
    /* 흔들림 감점을 움직임 점수보다 앞세운다 — 흔들리는 창은 점수가 0 이하가 되어 뽑히지 않는다 */
    const score = 0.5 * speed + 0.25 * sceneBonus + 0.15 * (1 - shakeRatio) + 0.1 * (1 - stillRatio)
      - 0.55 * shakeRatio - 0.25 * stillRatio - 0.2 * edgeShake;
    scored.push({ start, end: start + winN, score: round(score, 4), scene: sceneBonus > 0, shake: round(shakeRatio, 3) });
  }
  /* v48 — 흔들림 구간은 '목표 유지 비율 채우기' 대상에서도 뺐다.
     (전에는 55% 를 채우려고 점수가 0 보다 큰 흔들리는 창까지 골라, 차분한 구간이 아주 짧은 영상에서
      흔들리는 구간이 결과에 남았다.) 차분한 창(shake ≤ shakeKeepMax)만 목표를 채우고,
     모든 창이 흔들리는 특수 케이스에서만 가장 덜 흔들린 창으로 안전하게 폴백한다. */
  const calm = scored.filter(c => c.shake <= SHAKE_KEEP_MAX);
  const shakeFallback = calm.length === 0 && scored.length > 0;
  const pool = shakeFallback
    ? scored.slice().sort((a, b) => (a.shake - b.shake) || (b.score - a.score))
    : calm.slice().sort((a, b) => b.score - a.score);

  const targetSec = Math.max(cutSec, duration * keepRatio);
  const picked = [];
  let keptSec = 0;
  for (const c of pool){
    if (keptSec >= targetSec) break;
    /* 점수가 0 이하인 창은 고르지 않는다 — 정지·흔들림뿐인 클립은 창이 하나도 없고,
       부르는 쪽이 클립을 통째로 그대로 둔다(문서 2절 '창을 못 고르면 통째로 유지', 교차검수 P2).
       단 모두 흔들리는 특수 케이스의 안전 폴백에서는 '가장 덜 흔들린 창'을 그대로 쓴다. */
    if (!shakeFallback && c.score <= 0) continue;
    if (picked.some(p => c.start < p.end && p.start < c.end)) continue;
    picked.push(c);
    keptSec += (c.end - c.start) * step;
  }
  picked.sort((a, b) => a.start - b.start);

  const windows = [];
  for (const c of picked){
    let start = snapT(c.start * step);
    let end = snapT(c.end * step);
    if (end - start < minCut) end = start + Math.min(maxCut, Math.max(minCut, cutSec));
    if (end - start > maxCut) end = start + maxCut;
    start = clamp(start, 0, Math.max(0, duration - 0.2));
    end = clamp(end, start + 0.2, duration);
    const prev = windows[windows.length - 1];
    if (prev && start <= prev.end + 0.001) start = Math.min(prev.end + 0.001, end - 0.2);
    if (end - start < 0.2) continue;
    windows.push({ start: round(start), end: round(end), score: c.score, shake: round(c.shake, 3) });
  }
  const kept = windows.reduce((n, w) => n + (w.end - w.start), 0);
  return {
    windows,
    stats: {
      cuts: windows.length,
      keptSec: round(kept),
      /* 창을 하나도 못 골랐다(정지·흔들림뿐) → 부르는 쪽은 클립을 통째로 남긴다 */
      noHighlight: windows.length === 0,
      duration: round(duration),
      ratio: duration ? round(kept / duration) : 0,
      bpm,
      stillSec: round(series.filter(s => s.still).length * step),
      shakeSec: round(series.filter(s => s.shake > SHAKE_KEEP_MAX).length * step),
      best: windows.length ? Math.max(...windows.map(w => w.score)) : 0,
      sceneCuts: picked.filter(c => c.scene).length,
      /* v48 — 차분한 창 몇 개로 목표를 채웠는지, 흔들려서 뺴는 창이 몇 개였는지 */
      calmWindows: calm.length,
      shakyDropped: scored.length - calm.length,
      shakeFallback,
      shakeKeepMax: SHAKE_KEEP_MAX
    }
  };
}

/* 선택한 창을 keep(남길 구간)으로 */
export function windowsToKeep(windows){
  return (windows || [])
    .filter(w => w && Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start)
    .map(w => ({ start: round(Math.max(0, w.start)), end: round(Math.max(0, w.end)) }))
    .sort((a, b) => a.start - b.start);
}

/**
 * 말소리 없는 클립은 '핵심 컷'으로, 말이 있는 클립은 지금 계획(keep) 그대로 남긴다.
 *  · 말소리 없는 클립은 소리 기준 keep(말한 구간)과 **교집합하지 않는다** — 말이 없으니 keep 이
 *    비어 있어 교집합을 내면 클립이 통째로 사라진다(교차검수 P1). 모션 핵심 컷 창을 그대로 살리고,
 *    창을 하나도 못 고른 클립은 통째로 남긴다.
 * @param {{start:number,end:number}[]} keep      프로그램 타임라인 기준 남길 구간
 * @param {object} timeline                       timelineOfClips 결과({items:[{clipIndex,outStart,outEnd}]})
 * @param {object} windowsByClip                  { [clipIndex]: {start,end}[] }  클립 원본 시간
 * @param {number[]} silentClips                  말소리가 없는 클립 index 목록
 */
export function restrictKeepToHighlights(keep, timeline, windowsByClip, silentClips){
  const silent = new Set((silentClips || []).map(Number));
  if (!silent.size || !timeline || !Array.isArray(timeline.items)) return (keep || []).slice();
  const out = [];
  for (const it of timeline.items){
    /* 말이 있는 클립 — 소리 기준 계획에서 이 클립에 걸친 부분만 남긴다 */
    if (!silent.has(Number(it.clipIndex))){
      for (const k of keep || []){
        const s = Math.max(k.start, it.outStart);
        const e = Math.min(k.end, it.outEnd);
        if (e - s > 0.15) out.push({ start: round(s), end: round(e) });
      }
      continue;
    }
    const wins = (windowsByClip && windowsByClip[it.clipIndex]) || [];
    /* 창을 하나도 못 고른 클립은 그대로 둔다 — 화면이 정지뿐이어도 통째로 지우지는 않는다 */
    if (!wins.length){ out.push({ start: it.outStart, end: it.outEnd }); continue; }
    const offset = it.outStart - it.srcStart;
    const before = out.length;
    for (const w of wins){
      const a = Math.max(it.outStart, w.start + offset);
      const b = Math.min(it.outEnd, w.end + offset);
      if (b - a > 0.15) out.push({ start: round(a), end: round(b) });
    }
    /* 창이 클립 밖으로 나가 하나도 안 걸렸으면 클립을 지우지 말고 그대로 둔다 */
    if (out.length === before) out.push({ start: it.outStart, end: it.outEnd });
  }
  /* 시간순 정리 + 겹치면 합친다 */
  out.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const r of out){
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end + 0.001) prev.end = Math.max(prev.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

/**
 * 화면 핵심 컷이 실제로 남은 정도 — 화면 요약은 '고른 창'이 아니라 '살아남은 컷·초'로 말한다.
 * @param {{start:number,end:number}[]} keep  최종 남길 구간(프로그램 타임라인)
 * @param {object} timeline                   timelineOfClips 결과
 * @param {object} windowsByClip              { [clipIndex]: {start,end}[] }
 * @param {number[]} silentClips              말소리가 없는 클립 index 목록
 * @returns {{clips:number, windows:number, cuts:number, keptSec:number, dropped:number}}
 */
export function motionCutUse(keep, timeline, windowsByClip, silentClips){
  const silent = new Set((silentClips || []).map(Number));
  const use = { clips: 0, windows: 0, cuts: 0, keptSec: 0, dropped: 0 };
  if (!silent.size || !timeline || !Array.isArray(timeline.items)) return use;
  for (const it of timeline.items){
    if (!silent.has(Number(it.clipIndex))) continue;
    const wins = (windowsByClip && windowsByClip[it.clipIndex]) || [];
    if (!wins.length) continue;
    use.clips++;
    use.windows += wins.length;
    const offset = it.outStart - it.srcStart;
    for (const w of wins){
      const a = Math.max(it.outStart, w.start + offset);
      const b = Math.min(it.outEnd, w.end + offset);
      if (b - a <= 0.15) continue;
      let used = 0;
      for (const k of keep || []){
        const s = Math.max(k.start, a);
        const e = Math.min(k.end, b);
        if (e > s) used += e - s;
      }
      if (used > 0.05){ use.cuts++; use.keptSec += used; }
      else use.dropped++;
    }
  }
  use.keptSec = round(use.keptSec);
  return use;
}

/* ── 3. BGM 박자 · 컷 경계 맞춤 ─────────────────────────────── */

/**
 * 20ms 세기 프레임 → 온셋(소리 시작) 봉우리의 자기상관으로 BPM 추정
 * @param {{t:number, db:number}[]} frames
 */
export function tempoFromFrames(frames, { minBpm = 60, maxBpm = 180, hopMs = 20 } = {}){
  const list = (Array.isArray(frames) ? frames : []).filter(f => f && Number.isFinite(f.db));
  if (list.length < 40) return { bpm: AUTO_DEFAULTS.bpm, confidence: 0, onsets: 0 };
  const hop = Math.max(0.005, num(hopMs, 20) / 1000);
  /* 온셋 세기 — 세기가 갑자기 올라간 정도(양수 차이만) */
  const onset = [];
  for (let i = 1; i < list.length; i++) onset.push(Math.max(0, num(list[i].db, -100) - num(list[i - 1].db, -100)));
  const avg = mean(onset);
  const env = onset.map(v => Math.max(0, v - avg));
  const energy = env.reduce((n, v) => n + v * v, 0);
  if (energy <= 1e-6) return { bpm: AUTO_DEFAULTS.bpm, confidence: 0, onsets: 0 };
  const lagMin = Math.max(1, Math.round((60 / maxBpm) / hop));
  const lagMax = Math.min(env.length - 2, Math.round((60 / minBpm) / hop));
  let best = { lag: 0, score: 0 };
  for (let lag = lagMin; lag <= lagMax; lag++){
    let sum = 0;
    for (let i = 0; i + lag < env.length; i++) sum += env[i] * env[i + lag];
    const score = sum / (env.length - lag);
    if (score > best.score) best = { lag, score };
  }
  if (!best.lag) return { bpm: AUTO_DEFAULTS.bpm, confidence: 0, onsets: 0 };
  const bpm = 60 / (best.lag * hop);
  return {
    bpm: Math.round(clamp(bpm, minBpm, maxBpm) * 10) / 10,
    confidence: round(clamp(best.score / (energy / env.length + 1e-9) * 0.25, 0, 1), 3),
    onsets: env.filter(v => v > avg * 2).length
  };
}

/* 컷 경계를 박자에 붙인다 — 너무 멀면 그대로 둔다(strength 0~1) */
export function snapToBeat(t, { bpm = AUTO_DEFAULTS.bpm, phase = 0, strength = 1 } = {}){
  const beat = 60 / clamp(num(bpm, AUTO_DEFAULTS.bpm), 30, 240);
  const near = Math.round((num(t, 0) - phase) / beat) * beat + phase;
  const maxShift = beat * 0.25 * clamp(num(strength, 1), 0, 1);
  return Math.abs(near - num(t, 0)) <= maxShift ? round(Math.max(0, near)) : round(Math.max(0, num(t, 0)));
}

/* ── 4. 음성 길이에 영상 컷 맞추기 ─────────────────────────── */

/**
 * 음성(녹음·AI 음성) 총 길이에 프로그램을 맞춘다.
 *  · 영상이 더 길면 음성 끝에서 자른다.
 *  · 영상이 더 짧으면 처음부터 다시 이어 붙여(루프) 빈 화면이 생기지 않게 한다.
 * @param {object[]} program  [{clipIndex, clipId, srcStart, srcEnd, duration, ...}]
 * @param {number} duration   음성 총 길이(초)
 */
export function fitProgramToDuration(program, duration, { maxLoop = 12 } = {}){
  const list = (program || []).filter(p => p && num(p.duration, 0) > 0.02);
  const target = Math.max(0, num(duration, 0));
  if (!list.length || target <= 0) return [];
  const total = list.reduce((n, p) => n + num(p.duration, 0), 0);
  const out = [];
  let acc = 0;
  let loop = 0;
  while (acc < target - 0.02 && loop < maxLoop){
    for (const p of list){
      if (acc >= target - 0.02) break;
      const d = Math.min(num(p.duration, 0), target - acc);
      if (d <= 0.02) continue;
      out.push({
        ...p,
        duration: round(d),
        outStart: round(acc),
        outEnd: round(acc + d),
        srcEnd: round(num(p.srcStart, 0) + d),
        loop: loop > 0,
        rate: p.rate || 1
      });
      acc += d;
    }
    loop++;
    if (total <= 0) break;
  }
  return out;
}

/**
 * 말이 시작되는 구간을 음성 전체 길이 안으로 — 자막을 음성에 붙인다.
 * 발화 구간이 하나도 없으면 전체를 한 구간으로 본다.
 */
export function voiceSpans(spans, duration){
  const total = Math.max(0.2, num(duration, 0));
  const list = (Array.isArray(spans) ? spans : [])
    .filter(s => s && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .map(s => ({ start: clamp(num(s.start, 0), 0, total), end: clamp(num(s.end, 0), 0, total) }))
    .filter(s => s.end - s.start > 0.05)
    .sort((a, b) => a.start - b.start);
  if (list.length) return list;
  return [{ start: 0, end: total }];
}

/* 자막·컷이 음성과 어긋나지 않는지 — 화면·보고서에 같은 문장을 쓴다 */
export function voiceFitLine({ voice = 0, program = 0, captions = 0, source = 'none' } = {}){
  if (!voice) return '음성 없음 — 영상 소리·무음으로 진행';
  const src = source === 'voicestudio' ? 'VoiceStudio 생성 음성' : source === 'upload' ? '올린 음성 파일' : '음성';
  return `${src} ${num(voice, 0).toFixed(1)}초 · 영상 ${num(program, 0).toFixed(1)}초 · 자막 ${captions}줄을 음성에 맞춤`;
}

/* 원클릭 결과 한 줄 요약(화면·토스트·보고서) */
export function autoEditLine(draft){
  if (!draft) return '';
  const parts = [];
  if (draft.cuts) parts.push(`컷 ${draft.cuts}군데`);
  if (draft.captions) parts.push(`자막 ${draft.captions}줄(10자)`);
  if (draft.duration) parts.push(`${num(draft.duration, 0).toFixed(1)}초`);
  if (draft.voiceSec) parts.push(`음성 ${num(draft.voiceSec, 0).toFixed(1)}초`);
  if (draft.title) parts.push(`제목 "${draft.title}"`);
  return parts.join(' · ');
}
