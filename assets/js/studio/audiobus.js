/* ─────────────────────────────────────────────────────────────
   studio/audiobus.js — 한 페이지에 하나뿐인 AudioContext 와 요소별 소리 연결
   · createMediaElementSource 는 한 요소에 한 번만 만들 수 있고, 한 번 만들면 그 요소의 소리는
     그 그래프로만 흐른다. 분석·미리보기·내보내기가 같은 연결을 나눠 써야 소리가 사라지지 않는다.
   ───────────────────────────────────────────────────────────── */

const AC = () => (typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null);
let ctx = null;
const chains = new WeakMap();

export function supported(){
  return !!AC();
}

export function audioCtx(){
  const C = AC();
  if (!C) return null;
  if (!ctx || ctx.state === 'closed') ctx = new C();
  return ctx;
}

export async function resume(){
  const c = audioCtx();
  if (c && c.state === 'suspended') { try { await c.resume(); } catch (e){ /* */ } }
  return c;
}

/* 요소(el) → { source, gain } — gain 은 스피커로 나가는 소리 크기 */
export function chainFor(el){
  const c = audioCtx();
  if (!c) return null;
  let ch = chains.get(el);
  if (!ch){
    const source = c.createMediaElementSource(el);
    const gain = c.createGain();
    source.connect(gain);
    gain.connect(c.destination);
    ch = { source, gain };
    chains.set(el, ch);
  }
  return ch;
}

/* 녹음용 목적지 — 내보내기에서 소리를 모은다 */
export function recordDest(){
  const c = audioCtx();
  if (!c) return null;
  return c.createMediaStreamDestination();
}
