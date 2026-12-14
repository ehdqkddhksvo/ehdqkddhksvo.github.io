/* ─────────────────────────────────────────────────────────────
   core/autosync.js — 화면 자동 재동기화 (공용)
   ─────────────────────────────────────────────────────────────
   2026-12-13 대표님 지시(-mxlwxo7sz32dw): "인사관리, 매장관리, 개인관리, 콘텐츠 관리
   업데이트 자동으로 되게 설정해놔" — 콘텐츠 > 블로그 발행 준비(PR #37)에 들어간 방식을
   인사·매장·개인 화면에도 같은 규칙으로 쓴다.

   · 화면이 열려 있고 탭이 보일 때(!document.hidden) 60초마다 refresh 를 부른다.
   · 브라우저 탭으로 돌아올 때(visibilitychange·focus) 마지막 동기화에서 15초 이상 지났으면 부른다.
   · 숨은 탭에서는 60초 타이머를 건너뛴다 — 보이거나 집중될 때 다시 읽는다.
   · 화면을 떠날 때(destroy) 타이머·이벤트 리스너를 반드시 정리한다(누수 0).
   · 원본에는 쓰지 않는다 — refresh 는 읽기만 한다.
   · 타이머·document·window·시계는 opts 로 갈아끼울 수 있다(Node 테스트는 가짜 구현을 넣는다).
   ───────────────────────────────────────────────────────────── */

export const SYNC_EVERY_MS = 60000;   /* 화면이 열려 있는 동안의 백그라운드 재동기화 간격 */
export const SYNC_MIN_MS = 15000;     /* 탭 복귀 재동기화의 최소 간격 */

export const SYNC_NOTE_ATTR = 'data-syncnote';

/** 지금 시각을 hh:mm:ss 로 (기기 시간대). 값이 이상하면 빈 문자열. */
export function syncClock(ms){
  const v = ms === undefined ? Date.now() : Number(ms);
  if (!Number.isFinite(v)) return '';
  try {
    const d = new Date(v);
    if (!Number.isFinite(d.getTime())) return '';
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
  } catch (e) { return ''; }
}

/** 탭이 숨겨져 있는지 — document 가 없으면(None) 숨김이 아니다. */
export function isHidden(doc){
  if (!doc) return false;
  return doc.hidden === true || doc.visibilityState === 'hidden';
}

/**
 * 동기화 상태 한 줄만 제자리에서 바꿔 쓴다(전체를 다시 그리지 않는다).
 * @returns {boolean} 화면에 [data-syncnote] 자리가 있었는지
 */
export function paintSyncNote(host, text){
  if (!host || typeof host.querySelector !== 'function') return false;
  try {
    const el = host.querySelector(`[${SYNC_NOTE_ATTR}]`);
    if (!el) return false;
    el.textContent = String(text == null ? '' : text);
    return true;
  } catch (e) { return false; }
}

/**
 * 자동 재동기화를 만든다. start() 를 부르면 타이머·리스너가 걸리고,
 * 화면을 닫을 때 stop()/destroy() 로 정리한다.
 *
 * opts.refresh(reason) — 실제 다시 읽기. { changed } 를 돌려주면 안내 문구에 반영한다.
 *   reason: 'manual'(새로고침 버튼·최초) · 'timer'(60초) · 'visible'(탭 복귀) · 'focus'(창 집중)
 * opts.onNote(text) — 안내 문구가 바뀔 때마다 호출(화면의 data-syncnote 를 갱신).
 * opts.onError(err, reason) — 실패를 화면에 알린다. 실패해도 자동 동기화는 계속 돈다.
 */
export function createAutoSync(opts = {}){
  const refresh = typeof opts.refresh === 'function' ? opts.refresh : null;
  const everyMs = Number.isFinite(opts.everyMs) ? Number(opts.everyMs) : SYNC_EVERY_MS;
  const minMs = Number.isFinite(opts.minMs) ? Number(opts.minMs) : SYNC_MIN_MS;
  const doc = Object.prototype.hasOwnProperty.call(opts, 'doc')
    ? opts.doc : (typeof document !== 'undefined' ? document : null);
  const win = Object.prototype.hasOwnProperty.call(opts, 'win')
    ? opts.win : (typeof window !== 'undefined' ? window : null);
  const timers = opts.timers || null;
  const now = typeof opts.now === 'function' ? opts.now : (() => Date.now());
  const onNote = typeof opts.onNote === 'function' ? opts.onNote : null;
  const onError = typeof opts.onError === 'function' ? opts.onError : null;

  let destroyed = false;
  let timer = null;
  let listeners = null;
  let hasLast = false;        /* 한 번이라도 동기화했는지(0ms 도 유효한 시각으로 본다) */

  const ctl = {
    running: false,      /* refresh 가 도는 중인지(겹쳐 부르지 않는다) */
    lastAt: 0,           /* 마지막 동기화 시각(ms) */
    count: 0,            /* 성공한 동기화 횟수 */
    note: '',            /* 화면에 보여 줄 안내 한 줄 */
    lastError: '',
    everyMs,
    minMs
  };

  function setNote(text){
    ctl.note = String(text == null ? '' : text);
    if (onNote){ try { onNote(ctl.note); } catch (e) { /* */ } }
  }

  function _setInterval(fn, ms){
    const t = timers && typeof timers.setInterval === 'function'
      ? timers.setInterval(fn, ms)
      : (typeof setInterval === 'function' ? setInterval(fn, ms) : null);
    /* Node 테스트에서 타이머가 프로세스를 붙잡지 않게 한다 */
    if (t && typeof t.unref === 'function') t.unref();
    return t;
  }

  function _clearInterval(t){
    if (!t) return;
    const clear = timers && typeof timers.clearInterval === 'function'
      ? timers.clearInterval
      : (typeof clearInterval === 'function' ? clearInterval : null);
    if (clear) clear(t);
  }

  ctl.hidden = () => isHidden(doc);

  /** 타이머·리스너를 건다(이미 걸려 있으면 먼저 정리). */
  ctl.start = () => {
    ctl.stop();
    if (destroyed || !refresh) return false;
    if (everyMs > 0) timer = _setInterval(() => { ctl.syncNow('timer'); }, everyMs);
    const onVis = () => {
      /* 숨겨질 때는 건너뛰고, 보이는 순간에만 다시 읽는다 */
      if (isHidden(doc)) return;
      ctl.syncNow('visible');
    };
    const onFocus = () => { ctl.syncNow('focus'); };
    listeners = { onVis, onFocus };
    try { if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVis); } catch (e) { /* */ }
    try { if (win && typeof win.addEventListener === 'function') win.addEventListener('focus', onFocus); } catch (e) { /* */ }
    return true;
  };

  /** 타이머·리스너 정리 — 여러 번 불러도 안전하다. */
  ctl.stop = () => {
    if (timer){ _clearInterval(timer); timer = null; }
    const L = listeners;
    if (L){
      try { if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', L.onVis); } catch (e) { /* */ }
      try { if (win && typeof win.removeEventListener === 'function') win.removeEventListener('focus', L.onFocus); } catch (e) { /* */ }
      listeners = null;
    }
    return true;
  };

  /** 화면을 떠날 때 — 정리하고 이후 호출을 모두 무시한다. */
  ctl.destroy = () => {
    destroyed = true;
    ctl.stop();
    return true;
  };

  /** 바깥(수동 새로고침 버튼 등)에서 이미 다시 읽었을 때 최소 간격 기준 시각만 맞춘다. */
  ctl.markSynced = (at) => {
    ctl.lastAt = Number.isFinite(at) ? at : now();
    hasLast = true;
    return ctl.lastAt;
  };

  /**
   * 지금 한 번 다시 읽는다. 겹쳐 부르면 'busy', 숨은 탭의 타이머면 'hidden',
   * 최소 간격(기본 15초) 안이면 'too-soon' 으로 건너뛴다.
   * 실패해도 예외를 던지지 않는다(자동 동기화가 멈추면 안 된다).
   */
  ctl.syncNow = async (reason = 'manual') => {
    const why = String(reason || 'manual');
    if (destroyed) return { ok: false, reason: 'destroyed', note: ctl.note };
    if (!refresh) return { ok: false, reason: 'no-refresh', note: ctl.note };
    if (ctl.running) return { ok: false, reason: 'busy', note: ctl.note };
    if (why === 'timer' && isHidden(doc)) return { ok: false, reason: 'hidden', note: ctl.note };
    const t = now();
    if (why !== 'manual' && hasLast && t - ctl.lastAt < minMs){
      return { ok: false, reason: 'too-soon', note: ctl.note };
    }
    ctl.running = true;
    ctl.lastAt = t;
    hasLast = true;
    let result = null;
    try {
      result = await refresh(why);
      ctl.count++;
      ctl.lastError = '';
      const changed = result && typeof result === 'object' ? result.changed : undefined;
      const own = result && typeof result === 'object' && result.note ? String(result.note) : '';
      const stamp = syncClock(t);
      const tail = own || (changed === false ? '변동 없음' : '새 값 반영');
      setNote(`${stamp ? stamp + ' ' : ''}자동 동기화 · ${tail}`);
      return { ok: true, reason: why, changed, at: t, note: ctl.note };
    } catch (e){
      ctl.lastError = String((e && e.message) || e || '동기화 실패');
      const stamp = syncClock(t);
      setNote(`${stamp ? stamp + ' ' : ''}자동 동기화 실패 · ${ctl.lastError.slice(0, 60)}`);
      if (onError){ try { onError(e, why); } catch (e2) { /* */ } }
      return { ok: false, reason: 'refresh', error: ctl.lastError, at: t, note: ctl.note };
    } finally {
      ctl.running = false;
    }
  };

  return ctl;
}

/**
 * 화면 모듈이 쓰는 지름길 — host 의 [data-syncnote] 에 안내를 그리고,
 * 타이머·리스너·정리를 한 번에 맡긴다. 반환값은 createAutoSync 컨트롤러.
 */
export function startAutoSync(host, refresh, opts = {}){
  const paint = opts.paint !== false;
  const ctl = createAutoSync({
    ...opts,
    refresh,
    onNote: text => {
      if (paint) paintSyncNote(host, text);
      if (typeof opts.onNote === 'function'){ try { opts.onNote(text); } catch (e) { /* */ } }
    }
  });
  ctl.start();
  return ctl;
}
