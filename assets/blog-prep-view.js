/* ─────────────────────────────────────────────────────────────
   관리센터 · '블로그 발행 준비' 화면 (Issue #5 · #7430872253 / #7430885961)
   ─────────────────────────────────────────────────────────────
   park12.js 의 관리센터 드로어가 이 모듈을 부른다. 규칙·파일명·ZIP 은
   blog-prep.js(순수)에 있고, 여기서는 DOM·클립보드·다운로드만 다룬다.

   · 네이버 자동 로그인·자동 입력·임시저장·자동 발행 없음 — 열기만 한다.
   · 시트에 쓰지 않는다(읽기 전용). 발행 완료로 임의 기록하지 않는다.
   · Drive 이미지·시트 조회는 Apps Script Web App(대표님 계정 실행) 하나로 받는다.
     저장소에는 비밀키·시트 ID·공개 링크를 두지 않는다.
   · 화면이 열려 있는 동안에는 시트를 알아서 다시 읽는다(2026-12-13 대표님 지시
     -mxlwtc8hcg0d4 "구글주소에 변동이 되면 알아서 동기화해야지"):
       ① 60초마다 백그라운드 재동기화(_syncTimer) ② 브라우저 탭으로 돌아올 때
       (visibilitychange·focus) 마지막 동기화에서 15초 이상 지났으면 재동기화
       ③ 상단 '지금 동기화' 버튼(data-bp-refresh)으로 즉시 확인. 시트에 쓰지 않고 읽기만 한다.
     재동기화는 목록만 바꾸고 펼친 이미지(openImgs)·필터 체크·화면 체크 표시는 그대로 둔다.
   ───────────────────────────────────────────────────────────── */
import {
  buildPrepList, copyPayload, fetchSheetPayload, demoPayload, imageFileName, zipNameFor,
  extOf, buildZip, IMAGE_SLOTS, NAVER_BLOG_URL, ST, ST_LABEL, BLOG_PREP_VERSION,
  PREP_MARK, PREP_STATE_PATH, PREP_MARK_LABEL, applyPrepState, normalizePrepState, prepStateObject,
  blankPrepMark, nextMarkStatus, summarizePrep, statusPostBody, safeStateId, filterPrepItems
} from './blog-prep.js?v=43-sync1';
/* ?v=43-sync1 — 앱 버전(43)은 그대로 두고(열려 있는 PR #36 이 v44 를 쓴다) 이 화면·규칙 파일만
   브라우저 캐시를 새로 받게 하는 표시. 다음 버전 업 때 ?v=NN 로 정리한다. */
const SYNC_MIN_MS = 15000;   /* 탭 복귀 재동기화의 최소 간격 */
const SYNC_EVERY_MS = 60000; /* 화면이 열려 있는 동안의 백그라운드 재동기화 간격 */

const LS_ENDPOINT = 'pickleBlogPrepEndpoint';
const LS_STATE = 'pickleBlogPrepState';   /* 로그인 전·데모·오프라인 폴백 저장 */
const CFG_URL = 'blog-prep.config.json';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function clip(t){
  const s = String(t || '');
  if ([...s].length <= 60) return esc(s);
  return esc([...s].slice(0, 60).join('')) + '…';
}
function shortDate(d){
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}.${m[3]}` : String(d || '');
}

export class BlogPrepView {
  constructor({ host, toast, dataUrl, deps }){
    this.host = host;
    this.toast = toast || (() => {});
    this.dataUrl = dataUrl || '';
    this.deps = deps || {};
    /* v23 — 밖에서 주입할 수 있게 열어 둔다(검증 하네스가 가짜 fetch·토큰으로 경로를 확인한다). */
    this._fetch = this.deps.fetch || ((...a) => (typeof fetch === 'function'
      ? fetch(...a) : Promise.reject(new Error('fetch 없음'))));
    this._idToken = this.deps.idToken || (() => (typeof window !== 'undefined' && window.pickleIdToken
      ? window.pickleIdToken() : Promise.resolve('')));
    this._now = this.deps.now || (() => new Date().toISOString());
    this.stateRoot = String(this.deps.stateRoot || '').replace(/\/+$/, '');   /* RTDB …/secure/blogPrepState */
    this.statePath = this.deps.statePath || PREP_STATE_PATH;
    this.who = this.deps.who || '대표님';
    this.marks = new Map();
    this.stateKind = 'none';        /* server | local | none */
    this.stateNote = '';
    this._rtRef = null; this._rtCb = null;
    this._sheetWarned = false;
    this.sheetSync = '';
    this.src = { kind: 'loading', label: '불러오는 중', rows: [] };
    this.list = buildPrepList([]);
    this.showPublished = false;
    this.showOthers = false;
    this.showHidden = false;        /* 숨긴 원고도 필요하면 다시 보고 복원 */
    this.onlyReserved = false;      /* v32 — '예약저장' 칩을 누르면 예약저장한 원고만 모아 본다 */
    this.openImgs = new Set();      /* 카드를 펼쳤을 때만 썸네일 6장을 불러온다(지연 로딩) */
    this.lastCopy = null;
    this.lastZip = null;
    this.mounted = false;
    this._zoom = null;
    this.bound = false;
    /* v43-sync — 시트 자동 동기화 */
    this.sheetEndpoint = '';
    this._syncTimer = null;        /* 60초 간격 타이머 */
    this._syncListeners = null;    /* visibilitychange · focus 리스너(정리용) */
    this._syncing = false;
    this._destroyed = false;
    this._lastSyncAt = 0;          /* 마지막 동기화 시각(ms) — 탭 복귀 시 최소 간격 판단 */
    this._syncCount = 0;
    this.syncNote = '';            /* '23:41:07 동기화 · 새 원고 2건' 같은 한 줄 */
    const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
    this.minResyncMs = num(this.deps.minResyncMs, SYNC_MIN_MS);
    this.autoSyncMs = num(this.deps.autoSyncMs, SYNC_EVERY_MS);
    this._timers = this.deps.timers || null;    /* 테스트는 가짜 타이머를 넣는다 */
    this._nowMs = this.deps.nowMs || (() => Date.now());
    this._win = this.deps.window || (typeof window !== 'undefined' ? window : null);
    this._doc = this.deps.document || (typeof document !== 'undefined' ? document : null);
  }

  /* ── 데이터 출처 결정 ── */
  async load(){
    this.src = { kind: 'loading', label: '불러오는 중', rows: [] };
    this.render();
    const qUrl = this.dataUrl || new URLSearchParams(location.search).get('blogdata') || '';
    if (qUrl){
      const r = await fetchSheetPayload(qUrl, this._fetch);
      if (r.ok) return this.apply(r.data, 'sheet', qUrl);
      return this.apply(null, 'error', r.error);
    }
    if (document.body.classList.contains('demo') || new URLSearchParams(location.search).get('demo') === '1'){
      return this.apply(demoPayload(), 'demo');
    }
    const saved = (() => { try { return localStorage.getItem(LS_ENDPOINT) || ''; } catch (e) { return ''; } })();
    let endpoint = saved;
    /* v19 — 저장소의 공개 설정 파일보다 먼저, 로그인 전용 노드(/secure/blogPrepConfig)의
       주소를 시도한다. 로그인 상태면 대표님이 화면에서 따로 입력하지 않아도 자동 연동되고,
       비로그인은 401 · 빈 값이므로 아래 config 조회 → '연동 대기'로 안전하게 폴백한다. */
    if (!endpoint && typeof window !== 'undefined' && window.pickleEndpointFromSecure){
      try { endpoint = String(await window.pickleEndpointFromSecure() || '').trim(); }
      catch (e) { endpoint = ''; }
    }
    if (!endpoint){
      try {
        const r = await fetch(CFG_URL, { cache: 'no-store' });
        if (r.ok){ const j = await r.json(); endpoint = String(j.endpoint || '').trim(); }
      } catch (e) { /* 설정 파일이 없으면 미연결로 둔다 */ }
    }
    if (!endpoint) return this.apply(null, 'unconfigured');
    const r = await fetchSheetPayload(endpoint, this._fetch);
    if (r.ok) return this.apply(r.data, 'sheet', endpoint);
    return this.apply(null, 'error', r.error);
  }

  apply(payload, kind, detail){
    this.src = { kind, label: { demo: '데모 데이터', sheet: '시트 연동', unconfigured: '연동 대기', error: '불러오기 실패' }[kind] || kind, detail: detail || '' };
    this.sheetEndpoint = kind === 'sheet' ? String(detail || '') : '';
    this.applyList(payload);
    return this.loadMarks().then(() => {
      this.render();
      this.startAutoSync();   /* 시트 연동일 때만: 60초 간격 + 탭 복귀 재동기화 */
      return this.list;
    });
  }

  /* ── 시트 자동 동기화 (2026-12-13 대표님 지시 -mxlwtc8hcg0d4) ─────────
     화면이 열려 있는 동안 시트 변동을 알아서 가져온다. 읽기 전용이며,
     목록만 갈아끼우고 펼친 이미지(openImgs)·필터 체크·화면 체크는 그대로 둔다. */
  _sheetMode(){
    return !!this.sheetEndpoint && !this._destroyed;
  }

  /* 타이머·리스너는 테스트에서 가짜 구현으로 갈아끼울 수 있게 표준 인터페이스만 쓴다. */
  _setInterval(fn, ms){
    const t = this._timers && typeof this._timers.setInterval === 'function'
      ? this._timers.setInterval(fn, ms)
      : (typeof setInterval === 'function' ? setInterval(fn, ms) : null);
    /* Node(JSDOM 아닌 테스트)에서 타이머가 프로세스를 붙잡지 않게 한다 */
    if (t && typeof t.unref === 'function') t.unref();
    return t;
  }

  _clearInterval(t){
    if (!t) return;
    const clear = (this._timers && typeof this._timers.clearInterval === 'function')
      ? this._timers.clearInterval
      : (typeof clearInterval === 'function' ? clearInterval : null);
    if (clear) clear(t);
  }

  /** 시트 연동 상태에서 자동 동기화를 건다(이미 걸려 있으면 먼저 정리). */
  startAutoSync(){
    this.stopAutoSync();
    if (this._destroyed || !this.sheetEndpoint) return false;
    if (this.autoSyncMs > 0){
      this._syncTimer = this._setInterval(() => { this.syncNow('timer'); }, this.autoSyncMs);
    }
    const doc = this._doc, win = this._win;
    const onVis = () => {
      if (!doc) return;
      /* 숨겨질 때는 건너뛰고, 보이는 순간에만 다시 읽는다 */
      if (doc.hidden === true || doc.visibilityState === 'hidden') return;
      this.syncNow('visible');
    };
    const onFocus = () => this.syncNow('focus');
    this._syncListeners = { onVis, onFocus, doc, win };
    try { if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVis); } catch (e) { /* */ }
    try { if (win && typeof win.addEventListener === 'function') win.addEventListener('focus', onFocus); } catch (e) { /* */ }
    return true;
  }

  stopAutoSync(){
    if (this._syncTimer){ this._clearInterval(this._syncTimer); this._syncTimer = null; }
    const L = this._syncListeners;
    if (L){
      try { if (L.doc && typeof L.doc.removeEventListener === 'function') L.doc.removeEventListener('visibilitychange', L.onVis); } catch (e) { /* */ }
      try { if (L.win && typeof L.win.removeEventListener === 'function') L.win.removeEventListener('focus', L.onFocus); } catch (e) { /* */ }
      this._syncListeners = null;
    }
  }

  _stamp(){
    try {
      const d = new Date(this._nowMs());
      if (!Number.isFinite(d.getTime())) return '';
      return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
    } catch (e) { return ''; }
  }

  /**
   * 시트를 다시 읽어 목록만 갈아끼운다(순수 계산은 buildPrepList).
   * @returns {{added:number, changed:number, removed:number}}
   */
  applyList(payload){
    const prev = new Map((this.list.items || []).map(it => [it.key, it]));
    const next = buildPrepList(payload || []);
    const keys = new Set(next.items.map(it => it.key));
    let added = 0, changed = 0, removed = 0;
    next.items.forEach(it => {
      const p = prev.get(it.key);
      if (!p){ added++; return; }
      if ((p.state || '') !== (it.state || '') || p.title !== it.title
        || p.imageCount !== it.imageCount || p.review !== it.review || p.status !== it.status) changed++;
    });
    prev.forEach((v, k) => { if (!keys.has(k)) removed++; });
    this.list = next;
    return { added, changed, removed };
  }

  _diffText(d){
    if (d.added) return ' · 새 원고 ' + d.added + '건';
    if (d.changed) return ' · 상태 변동 ' + d.changed + '건';
    return ' · 변동 없음';
  }

  /**
   * 시트를 다시 읽는다. reason: 'manual'(버튼) · 'timer'(60초) · 'visible'(탭 복귀) · 'focus'
   * 탭 복귀·포커스는 최소 간격(minResyncMs, 기본 15초)을 두어 잦은 호출을 막는다.
   */
  async syncNow(reason = 'manual'){
    if (this._destroyed) return { ok: false, reason: 'destroyed' };
    if (!this._sheetMode()) return { ok: false, reason: 'not-sheet' };
    if (this._syncing) return { ok: false, reason: 'busy' };
    const doc = this._doc;
    /* 숨겨진 탭에서 60초 타이머로 부르는 것은 건너뛴다 — 보일 때·집중될 때 다시 읽는다 */
    if (reason === 'timer' && doc && (doc.hidden === true || doc.visibilityState === 'hidden')){
      return { ok: false, reason: 'hidden' };
    }
    const now = this._nowMs();
    if (reason !== 'manual' && now - this._lastSyncAt < this.minResyncMs){
      return { ok: false, reason: 'too-soon' };
    }
    this._syncing = true;
    this._lastSyncAt = now;
    this._quiet = false;   /* 변동이 없으면 화면을 다시 그리지 않는다(스크롤·펼침 유지) */
    if (reason === 'manual'){
      this.syncNote = '동기화 중…';
      this.render();
    }
    try {
      const r = await fetchSheetPayload(this.sheetEndpoint, this._fetch);
      if (this._destroyed) return { ok: false, reason: 'destroyed' };
      if (!r.ok){
        this.syncNote = '동기화 실패 · ' + String(r.error || '다시 시도').slice(0, 60);
        return { ok: false, reason: 'fetch', error: r.error };
      }
      const diff = this.applyList(r.data);
      this._syncCount++;
      this.syncNote = (this._stamp() ? this._stamp() + ' ' : '') + '동기화' + this._diffText(diff);
      this._quiet = !(diff.added || diff.changed || diff.removed);
      return { ok: true, ...diff };
    } finally {
      /* 성공·실패 모두 버튼이 '동기화 중…'으로 굳지 않게 상태를 풀고,
         고칠 것이 있을 때만 전체를 다시 그린다(변동 없음이면 안내 한 줄만 교체). */
      this._syncing = false;
      if (!this._destroyed){
        if (this._quiet && this._paintNote()) { /* 변동 없음 — 목록·펼침·스크롤 그대로 */ }
        else this.render();
      }
    }
  }

  /** 동기화 안내 한 줄만 제자리에서 바꿔 쓴다(화면 전체를 다시 그리지 않음). */
  _paintNote(){
    const host = this.host;
    if (!host || typeof host.querySelector !== 'function') return false;
    try {
      const el = host.querySelector('[data-bp-syncnote]');
      if (!el) return false;
      el.textContent = this.syncNote;
      return true;
    } catch (e) { return false; }
  }

  /** '지금 동기화' 버튼 — 시트 연동이 아니면 설정을 다시 읽어 본다. */
  async refresh(){
    if (this._destroyed) return null;
    if (!this.sheetEndpoint){
      await this.load();
      this.toast('다시 불러왔습니다 · ' + this.src.label);
      return null;
    }
    const r = await this.syncNow('manual');
    if (r && r.ok){
      this.toast('시트 동기화' + (r.added ? ' · 새 원고 ' + r.added + '건' : r.changed ? ' · 상태 변동 ' + r.changed + '건' : ' · 변동 없음'));
    } else if (r && r.reason === 'busy'){
      this.toast('이미 동기화 중입니다');
    } else {
      this.toast('시트 동기화에 실패했습니다 · ' + String((r && r.error) || '잠시 뒤 다시 시도해 주세요'));
    }
    return r;
  }

  /* ── 발행 체크 상태 읽기 ─────────────────────────────────
     로그인 상태면 RTDB `/secure/blogPrepState`(auth != null 전용)를 먼저 읽고,
     비로그인·데모·오프라인은 이 브라우저(localStorage)로 폴백한다. 서버 값이 기준이며
     이 기기에만 있던 표시는 버리지 않고 남긴다. */
  async loadMarks(){
    this.marks = normalizePrepState(this._readLocalAll());
    this.stateKind = this.marks.size ? 'local' : 'none';
    this.stateNote = '';
    const tok = await this._token();
    this.loggedIn = !!tok;
    if (!tok || !this.stateRoot) return this.marks;
    try {
      const r = await this._fetch(this.stateRoot + '.json?auth=' + encodeURIComponent(tok), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const server = normalizePrepState(await r.json() || {});
      const merged = new Map(server);
      this.marks.forEach((v, k) => { if (!merged.has(k)) merged.set(k, v); });
      this.marks = merged;
      this.stateKind = 'server';
      this._bindRealtime();
    } catch (e) {
      this.stateKind = 'local';
      this.stateNote = '로그인 상태 저장소에 연결하지 못해 이 기기에 저장합니다';
    }
    return this.marks;
  }

  /* 로그인 상태에서는 같은 노드를 실시간으로 따라간다(다른 기기에서 체크한 것도 합친다). */
  _bindRealtime(){
    if (this._rtRef) return;
    const fb = typeof window !== 'undefined' ? window.firebase : null;
    if (!fb || !fb.database) return;
    try {
      const ref = fb.database().ref(this.statePath);
      const cb = snap => {
        const server = normalizePrepState(snap.val() || {});
        const merged = new Map(server);
        this.marks.forEach((v, k) => { if (!merged.has(k)) merged.set(k, v); });
        this.marks = merged;
        this.stateKind = 'server';
        this.render();
      };
      ref.on('value', cb);
      this._rtRef = ref; this._rtCb = cb;
    } catch (e) { /* 실시간 구독 불가 → REST/로컬 값으로 동작 */ }
  }

  async _token(){
    try { return String(await this._idToken() || '').trim(); } catch (e) { return ''; }
  }

  _readLocalAll(){
    try { const raw = localStorage.getItem(LS_STATE); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }

  _writeLocalAll(){
    try { localStorage.setItem(LS_STATE, JSON.stringify(prepStateObject(this.marks))); } catch (e) { /* 저장 불가 */ }
  }

  /* ── 체크 변경 ───────────────────────────────────────────
     화면 먼저 반영 → 로그인이면 RTDB 저장, 아니면 localStorage.
     Apps Script 시트 동기화(doPost)는 실패해도 조용히 안내만 한다. */
  async markItem(item, patch){
    if (!item) return null;
    const key = item.key;
    const prev = this.marks.get(key) || blankPrepMark(item.id || key);
    const status = patch.status === undefined ? prev.status : nextMarkStatus(prev.status, patch.status);
    const hidden = patch.hidden === undefined ? !!prev.hidden : !!patch.hidden;
    const rec = { id: item.id || key, status, hidden, updatedAt: this._now(), updatedBy: this.who };
    this.marks.set(key, rec);
    this.render();
    let saved = 'local';
    const tok = await this._token();
    if (tok && this.stateRoot){
      try {
        const url = this.stateRoot + '/' + encodeURIComponent(safeStateId(key)) + '.json?auth=' + encodeURIComponent(tok);
        const r = await this._fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json;charset=utf-8' }, body: JSON.stringify(rec) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        saved = 'server';
      } catch (e) { saved = 'local'; }
    }
    this._writeLocalAll();
    this.stateKind = saved;
    this.stateNote = saved === 'server' ? '' : (tok ? '서버 동기화에 실패해 이 기기에 저장했습니다' : '로그인 전이라 이 기기에만 저장했습니다');
    this._postSheet(item, rec);
    return rec;
  }

  /* Apps Script doPost — 시트 `콘텐츠관리` 행에 상태를 기록하는 훅. 배포 전·실패는 조용히 넘긴다. */
  _postSheet(item, rec){
    if (this._isDemo()) return;
    const endpoint = this.sheetEndpoint || this._endpoint();
    if (!endpoint) return;
    const body = statusPostBody({
      id: item.id || item.key, rowIndex: item.rowIndex, status: rec.status, hidden: rec.hidden, updatedAt: rec.updatedAt
    });
    let p;
    try {
      p = this._fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
    } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(r => {
      if (r && r.ok === false) throw new Error('HTTP ' + r.status);
      this.sheetSync = 'ok';
    }).catch(() => {
      this.sheetSync = 'fail';
      if (!this._sheetWarned){
        this._sheetWarned = true;
        this.toast('시트 동기화는 아직 준비 중입니다 · 화면 상태는 그대로 유지됩니다');
      }
    });
  }

  _isDemo(){
    try {
      return (typeof document !== 'undefined' && document.body.classList.contains('demo'))
        || new URLSearchParams(location.search).get('demo') === '1';
    } catch (e) { return false; }
  }

  /* ── 목록 필터 ──
     기본 = 발행 준비 + 예약저장 + 준비 중(이미지 누락을 숨기지 않는다).
     발행 완료(시트 근거 또는 화면 체크)·검수 전·확인 필요·숨긴 원고는 토글로만 보인다.
     v32 — 상단 'N 예약저장' 칩을 누르면 예약저장한 원고만 보인다(잘못 누른 것 찾아 해제). */
  visible(){
    return filterPrepItems(this.list.items, this.marks, {
      showPublished: this.showPublished, showOthers: this.showOthers,
      showHidden: this.showHidden, onlyReserved: this.onlyReserved
    });
  }

  /* 예약저장 필터에서만 쓰는 빈 상태 — 기본 빈 상태와 다른 이유를 말한다. */
  reservedEmptyHtml(){
    return `<div class="bp-empty" data-bp-empty="reserved"><b>예약저장한 원고가 없습니다.</b>
      <span>원고 카드의 ‘🕘 예약저장’을 누르면 이 목록에 모입니다. 다시 누르면 해제됩니다.</span>
      <span class="bp-need">전체 목록으로 돌아가려면 위 ‘예약저장만 보기’를 다시 누르세요.</span></div>`;
  }

  allApplied(){ return applyPrepState(this.list.items, this.marks); }

  counts(){
    const c = summarizePrep(this.allApplied());
    return {
      ready: c.ready, reserved: c.reserved, preparing: c.preparing,
      published: c.published, unreviewed: c.other, unclear: 0,
      other: c.other, hidden: c.hidden, total: c.total,
      dupIds: this.list.counts.dupIds || 0
    };
  }

  render(){
    if (!this.host) return;
    const c = this.counts();
    const rows = this.visible();
    this.host.innerHTML = `
      <div class="bp-head">
        <div class="bp-srcrow">
          <span class="bp-srcbadge k-${esc(this.src.kind)}" data-bp-source>${esc(this.src.label)}</span>
          <span class="bp-upd">${this.src.kind === 'sheet' && this.list.updatedAt ? '시트 기준 ' + esc(this.list.updatedAt) : this.src.kind === 'demo' ? '검증용 가상 원고' : ''}</span>
          ${this.syncNote ? `<span class="bp-syncnote" data-bp-syncnote>${esc(this.syncNote)}</span>` : ''}
          <button type="button" class="bp-mini bp-refresh" data-bp-refresh ${this._syncing ? 'disabled' : ''}
            title="시트를 지금 다시 읽습니다. 화면이 열려 있으면 60초마다, 탭으로 돌아오면 알아서 다시 읽습니다.">${this._syncing ? '동기화 중…' : '지금 동기화'}</button>
          <button type="button" class="bp-mini" data-bp-setting>연동 설정</button>
        </div>
        <div class="bp-counts" data-bp-counts>
          <span class="bp-cnt on"><b>${c.ready}</b> 발행 준비</span>
          <span class="bp-cnt"><b>${c.preparing}</b> 준비 중</span>
          <button type="button" class="bp-cnt2${this.onlyReserved ? ' on' : ''}" data-bp-count="reserved" data-bp-onlyreserved
            aria-pressed="${this.onlyReserved ? 'true' : 'false'}"
            title="예약저장을 누른 원고만 모아 봅니다(잘못 누른 것은 여기서 해제)"><b>${c.reserved}</b> 예약저장${this.onlyReserved ? '만 보기 ✕' : ''}</button>
          <span class="bp-cnt"><b>${c.published}</b> 발행 완료 <span class="bp-sub">기본 제외</span></span>
          <span class="bp-cnt"><b>${c.unreviewed + c.unclear}</b> 확인 필요</span>
        </div>
        <div class="bp-filters">
          <label class="bp-chk"><input type="checkbox" data-bp-filter="published" ${this.showPublished ? 'checked' : ''}> 발행 완료 포함</label>
          <label class="bp-chk"><input type="checkbox" data-bp-filter="others" ${this.showOthers ? 'checked' : ''}> 검수 전·확인 필요 포함</label>
          <label class="bp-chk"><input type="checkbox" data-bp-filter="hidden" ${this.showHidden ? 'checked' : ''}> 숨긴 항목 포함${c.hidden ? ' (' + c.hidden + ')' : ''}</label>
          <span class="bp-statenote" data-bp-statenote>${this.stateNoteHtml()}</span>
        </div>
      </div>
      <form class="bp-set" data-bp-setform ${this._setOpen ? '' : 'hidden'}>
        <label>연결 주소 (Apps Script Web App URL)</label>
        <input type="url" data-bp-endpoint placeholder="https://script.google.com/macros/s/…/exec" value="${esc(this._endpoint() || '')}" autocomplete="off">
        <div class="bp-setrow">
          <button type="submit" class="bp-btn sm primary">저장·불러오기</button>
          <button type="button" class="bp-btn sm" data-bp-clear>주소 지우기</button>
          <span class="bp-sethint">이 브라우저에만 저장됩니다 · 저장소에 비밀키를 두지 않습니다</span>
        </div>
      </form>
      ${this.emptyHtml(c, rows)}
      <div class="bp-list">${rows.map(it => this.cardHtml(it)).join('')}</div>
      <p class="bp-note" data-bp-note>${this.noteHtml()}</p>`;
    this.bind();
  }

  _endpoint(){
    try { return localStorage.getItem(LS_ENDPOINT) || ''; } catch (e) { return ''; }
  }

  emptyHtml(c, rows = []){
    if (this.src.kind === 'unconfigured'){
      return `<div class="bp-empty" data-bp-empty="unconfigured">
        <b>콘텐츠관리 시트에 아직 연결되지 않았습니다.</b>
        <span>실제 원고를 표시하려면 Apps Script Web App 주소가 필요합니다. 공개 시트로 바꾸거나 Drive 링크를 공개로 돌리지 않습니다(비공개 권한 유지).</span>
        <span class="bp-need">필요한 것 · Apps Script를 ‘나로 실행’으로 배포하고 시트·Drive를 읽어 <code>{items:[…]}</code> JSON을 돌려주는 Web App 주소 1개</span>
      </div>`;
    }
    if (this.src.kind === 'error'){
      return `<div class="bp-empty" data-bp-empty="error"><b>시트를 불러오지 못했습니다.</b><span>${esc(this.src.detail || '')} — 잠시 뒤 다시 시도해 주세요. 발행 상태를 추측해 채우지 않습니다.</span></div>`;
    }
    /* v32 — 예약저장만 보기에서는 이유를 다르게 말한다 */
    if (this.onlyReserved && !rows.length) return this.reservedEmptyHtml();
    if (!c.ready && !c.preparing && !c.reserved && !c.published && !c.unreviewed && !c.unclear){
      return `<div class="bp-empty" data-bp-empty="none"><b>발행 준비 원고가 없습니다.</b><span>미발행·검수 완료 원고가 시트에 기록되면 여기에 나타납니다.</span></div>`;
    }
    return '';
  }

  noteHtml(){
    const bits = ['네이버 자동 로그인·자동 입력·임시저장·자동 발행은 하지 않습니다. 복사한 제목·본문을 대표님이 직접 붙여넣고 발행합니다.'];
    if (this.src.kind === 'demo') bits.unshift('데모 데이터입니다 — 실제 콘텐츠관리 시트 원고가 아닙니다.');
    if (this.src.kind === 'sheet') bits.push('이 화면이 열려 있는 동안 시트를 알아서 다시 읽습니다(60초마다 · 탭으로 돌아올 때 · 「지금 동기화」 버튼). 시트에는 쓰지 않습니다.');
    if (this.counts().dupIds) bits.push('같은 원고 ID 행 ' + this.counts().dupIds + '건은 한 건으로 합쳐 표시했습니다(삭제하지 않음).');
    bits.push('발행완료·예약저장·숨기기는 이 화면의 표시만 바꿉니다. 시트 원고를 지우거나 발행하지 않습니다.');
    bits.push('위 「예약저장」 칩을 누르면 예약저장한 원고만 모아 봅니다 — 잘못 누른 원고는 거기서 바로 해제할 수 있습니다.');
    return bits.map(esc).join('<br>');
  }

  stateNoteHtml(){
    if (this.stateNote) return esc(this.stateNote);
    if (this.stateKind === 'server') return '로그인 계정에 저장 · 다른 기기와 함께 반영';
    if (this.stateKind === 'local') return '이 브라우저에 저장';
    return '';
  }

  cardHtml(it){
    const st = it.viewState || it.state;
    const dis = st === ST.PUBLISHED;
    const imgOk = it.imageCount === IMAGE_SLOTS.length;
    const badge = `<span class="bp-badge st-${st}" data-bp-state="${st}">${st === ST.PREPARING ? '준비 중 · 이미지 ' + it.imageCount + '/6' : ST_LABEL[st]}</span>`;
    const dup = it.dupCount ? `<span class="bp-dup">중복 행 ${it.dupCount}건 병합</span>` : '';
    const mk = it.mark || blankPrepMark(it.id || it.key);
    const hiddenTag = it.hidden ? '<span class="bp-hidtag" data-bp-hidtag>숨김</span>' : '';
    const imgs = it.images.map(img => {
      const ext = img.url ? extOf(img.url) : '';
      const name = img.url ? imageFileName(img.slot, it.title, ext) : '';
      if (img.missing){
        return `<figure class="bp-img miss" data-bp-img-slot="${img.slot}">
          <div class="bp-ph">${img.slot}</div>
          <figcaption><b>누락</b></figcaption></figure>`;
      }
      return `<figure class="bp-img" data-bp-img-slot="${img.slot}">
        <button type="button" class="bp-thumb" data-bp-zoom="${img.slot}" aria-label="${img.slot}번 이미지 크게 보기"><img src="${esc(img.url)}" alt="${img.slot}번 이미지" loading="lazy" decoding="async"></button>
        <figcaption><b>${img.slot}</b><span title="${esc(name)}">${esc(name)}</span>
          <span class="bp-dl"><a href="${esc(img.url)}" download="${esc(name)}" data-bp-save="${img.slot}">저장</a><a href="${esc(img.url)}" target="_blank" rel="noopener noreferrer" data-bp-open="${img.slot}">열기</a></span>
        </figcaption></figure>`;
    }).join('');
    return `<article class="bp-card${it.hidden ? ' is-hidden' : ''}" data-bp-item="${esc(it.key)}" data-bp-state="${st}" data-bp-mark="${esc(mk.status || '')}">
      <div class="bp-cardhead">
        ${badge}${dup}${hiddenTag}
        <b class="bp-title" data-bp-title>${esc(it.title)}</b>
        <span class="bp-meta">${esc(it.id || '원고ID 없음')} · ${esc(shortDate(it.date) || '날짜 없음')} · ${esc(it.review || '검수 미기록')}${it.publishedUrl ? ' · <a href="' + esc(it.publishedUrl) + '" target="_blank" rel="noopener noreferrer">발행 URL</a>' : ''}</span>
        ${it.reasons.length ? `<span class="bp-why" data-bp-why>${esc(it.reasons.join(' · '))}</span>` : ''}
      </div>
      <div class="bp-mark" data-bp-marks>
        <button type="button" class="bp-mk done${mk.status === PREP_MARK.DONE ? ' on' : ''}" data-bp-settarget="발행완료"
          aria-pressed="${mk.status === PREP_MARK.DONE ? 'true' : 'false'}" data-bp-setstatus="발행완료" title="발행을 마쳤으면 체크(다시 누르면 해제)">✓ 발행완료</button>
        <button type="button" class="bp-mk res${mk.status === PREP_MARK.RESERVED ? ' on' : ''}" data-bp-settarget="예약저장"
          aria-pressed="${mk.status === PREP_MARK.RESERVED ? 'true' : 'false'}" data-bp-setstatus="예약저장" title="예약 발행으로 저장했으면 체크(다시 누르면 해제)">🕘 예약저장</button>
        <button type="button" class="bp-mk hide" data-bp-sethidden="${it.hidden ? '0' : '1'}" data-bp-settarget="숨기기"
          title="${it.hidden ? '숨김을 풀어 목록에 다시 보이기' : '이 원고를 기본 목록에서 숨기기'}">${it.hidden ? '숨김 해제' : '목록에서 숨기기'}</button>
        <span class="bp-mkstate" data-bp-markstate>${esc(PREP_MARK_LABEL[mk.status || ''] || '미체크')}</span>
      </div>
      <div class="bp-copy">
        <button type="button" class="bp-btn" data-bp-copy="title" ${dis ? 'disabled' : ''}>제목 복사</button>
        <button type="button" class="bp-btn" data-bp-copy="body" ${dis ? 'disabled' : ''}>본문 전체 복사</button>
        <button type="button" class="bp-btn" data-bp-copy="hashtags" ${dis ? 'disabled' : ''} ${it.hashtags.length ? '' : 'disabled'}>해시태그 복사</button>
      </div>
      ${this.openImgs.has(it.key)
        ? `<button type="button" class="bp-imgtoggle imgs-open" data-bp-expand="${esc(it.key)}"><b>이미지 ${it.imageCount}/6</b> · 접기<span class="ar">▴</span></button>
           <div class="bp-imgs" data-bp-imgs>${imgs}</div>`
        : `<button type="button" class="bp-imgtoggle" data-bp-expand="${esc(it.key)}"><b>이미지 ${it.imageCount}/6</b> · 눌러서 불러오기<span class="ar">▾</span></button>`}
      <div class="bp-acts">
        <button type="button" class="bp-btn primary" data-bp-zip ${(!imgOk || dis) ? 'disabled' : ''}>${imgOk ? '이미지 6장 ZIP 저장' : '이미지 ' + it.imageCount + '/6 · ZIP 불가'}</button>
        <button type="button" class="bp-btn" data-bp-preview>6장 크게 보기</button>
        <a class="bp-btn naver" href="${NAVER_BLOG_URL}" target="_blank" rel="noopener noreferrer" data-bp-naver>네이버 블로그 열기 ↗</a>
      </div>
      <p class="bp-cap">개별 저장은 각 이미지의 ‘저장’(모바일은 ‘열기’ 후 길게 눌러 저장)을 쓰세요.</p>
    </article>`;
  }

  /* ── 이벤트 ── */
  bind(){
    if (this.bound || !this.host) return;
    this.bound = true;
    this.host.addEventListener('click', e => this.onClick(e));
    this.host.addEventListener('change', e => {
      const f = e.target.closest('[data-bp-filter]');
      if (!f) return;
      if (f.dataset.bpFilter === 'published') this.showPublished = !!f.checked;
      if (f.dataset.bpFilter === 'others') this.showOthers = !!f.checked;
      if (f.dataset.bpFilter === 'hidden') this.showHidden = !!f.checked;
      this.render();
    });
    this.host.addEventListener('submit', async e => {
      if (!e.target.closest('[data-bp-setform]')) return;
      e.preventDefault();
      const input = this.host.querySelector('[data-bp-endpoint]');
      const url = String(input && input.value || '').trim();
      try { url ? localStorage.setItem(LS_ENDPOINT, url) : localStorage.removeItem(LS_ENDPOINT); } catch (err) { /* 저장 불가 */ }
      this._setOpen = false;
      this.toast(url ? '연동 주소를 저장했습니다' : '연동 주소를 지웠습니다');
      await this.load();
    });
  }

  onClick(e){
    const btn = e.target.closest('[data-bp-copy],[data-bp-zip],[data-bp-preview],[data-bp-setting],[data-bp-clear],[data-bp-zoom],[data-bp-setstatus],[data-bp-sethidden],[data-bp-expand],[data-bp-onlyreserved],[data-bp-refresh]');
    if (!btn) return;
    /* 지금 동기화 — 시트를 바로 다시 읽는다(최소 간격 없이) */
    if (btn.hasAttribute('data-bp-refresh')){
      if (btn.disabled || this._syncing) { this.toast('이미 동기화 중입니다'); return; }
      this.refresh();
      return;
    }
    /* 예약저장 칩 — 예약저장한 원고만 보기 / 전체로 돌아가기 */
    if (btn.hasAttribute('data-bp-onlyreserved')){
      this.onlyReserved = !this.onlyReserved;
      this.render();
      this.toast(this.onlyReserved ? '예약저장한 원고만 보는 중 · 카드에서 다시 누르면 해제됩니다' : '전체 목록으로 돌아왔습니다');
      return;
    }
    /* 카드 펼침: 이때만 이미지 6장을 요청한다(ZIP 은 원본 URL 을 직접 받는다) */
    if (btn.hasAttribute('data-bp-expand')){
      const key = btn.dataset.bpExpand;
      if (this.openImgs.has(key)) this.openImgs.delete(key); else this.openImgs.add(key);
      this.render();
      return;
    }
    if (btn.hasAttribute('data-bp-setting')){
      this._setOpen = !this._setOpen; this.render(); return;
    }
    if (btn.hasAttribute('data-bp-clear')){
      try { localStorage.removeItem(LS_ENDPOINT); } catch (err) { /* */ }
      this._setOpen = false; this.toast('연동 주소를 지웠습니다'); this.load(); return;
    }
    const card = btn.closest('[data-bp-item]');
    const item = card && this.allApplied().find(x => x.key === card.dataset.bpItem);
    if (!item) return;
    /* 발행 체크 · 예약저장 체크 · 숨기기 — 화면 먼저, 저장은 비동기 */
    if (btn.hasAttribute('data-bp-setstatus')){
      const clicked = btn.dataset.bpSetstatus;
      this.markItem(item, { status: clicked }).then(rec => {
        this.toast(!rec || !rec.status ? '체크를 해제했습니다' : clicked + ' 체크 · ' + (this.stateKind === 'server' ? '로그인 계정에 저장' : '이 브라우저에 저장'));
      });
      return;
    }
    if (btn.hasAttribute('data-bp-sethidden')){
      const hide = btn.dataset.bpSethidden === '1';
      this.markItem(item, { hidden: hide }).then(() => {
        this.toast(hide ? '목록에서 숨겼습니다 · \'숨긴 항목 포함\'으로 다시 볼 수 있습니다' : '숨김을 해제했습니다');
      });
      return;
    }
    if (btn.dataset.bpCopy){ this.doCopy(item, btn.dataset.bpCopy, btn); return; }
    if (btn.dataset.bpZoom !== undefined){ this.openZoom(item, btn.dataset.bpZoom); return; }
    if (btn.hasAttribute('data-bp-zip')){ this.downloadZip(item, btn); return; }
    if (btn.hasAttribute('data-bp-preview')){ this.openZoom(item, '00'); return; }
  }

  async doCopy(item, kind, btn){
    const text = copyPayload(item, kind);
    let method = 'clipboard', ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(text); ok = true; }
    } catch (e) { ok = false; }
    if (!ok){
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy'); method = 'execCommand';
        ta.remove();
      } catch (e) { ok = false; }
    }
    this.lastCopy = { kind, item: item.key, text, method, ok, at: Date.now() };
    if (ok){
      const label = { title: '제목', body: '본문', hashtags: '해시태그' }[kind];
      const prev = btn.textContent;
      btn.textContent = label + ' 복사됨 ✓';
      btn.classList.add('done');
      setTimeout(() => { btn.textContent = prev; btn.classList.remove('done'); }, 1500);
      this.toast(label + ' 복사됨 · ' + [...text].length + '자');
    } else {
      this.toast('복사 권한이 없습니다 · 길게 눌러 직접 선택해 주세요');
    }
  }

  async fetchBytes(url){
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }

  filesFor(item){
    const files = [];
    for (const img of item.images){
      if (!img.url) throw new Error(img.slot + '번 이미지 누락');
      files.push({ slot: img.slot, url: img.url, name: imageFileName(img.slot, item.title, extOf(img.url)) });
    }
    return files;
  }

  async downloadZip(item, btn){
    if (btn && btn.disabled) return null;
    const old = btn && btn.textContent;
    try {
      if (btn){ btn.disabled = true; btn.textContent = 'ZIP 만드는 중…'; }
      const files = this.filesFor(item);
      const parts = [];
      for (const f of files) parts.push({ name: f.name, data: await this.fetchBytes(f.url) });
      const bytes = buildZip(parts, this.list.updatedAt && /^\d{4}-\d{2}-\d{2}/.test(this.list.updatedAt) ? new Date(this.list.updatedAt) : undefined);
      const name = zipNameFor(item.title);
      const blob = new Blob([bytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
      this.lastZip = { item: item.key, name, bytes: bytes.length, files: parts.map(p => p.name), at: Date.now() };
      this.toast('ZIP 저장 · 6장 · ' + name);
      return this.lastZip;
    } catch (e) {
      this.toast('ZIP을 만들지 못했습니다 · ' + String((e && e.message) || e));
      return null;
    } finally {
      if (btn){ btn.disabled = false; btn.textContent = old || '이미지 6장 ZIP 저장'; }
    }
  }

  openZoom(item, slot){
    this.closeZoom();
    if (!item.images.some(i => i.url)){ this.toast('이미지가 없습니다'); return; }
    const fig = document.createElement('div');
    fig.id = 'bpZoom'; fig.className = 'bp-zoom';
    const imgs = item.images.map(i => i.url
      ? `<figure data-bp-zslot="${i.slot}"><img src="${esc(i.url)}" alt="${i.slot}번 이미지"><figcaption>${i.slot} · ${esc(imageFileName(i.slot, item.title, extOf(i.url)))}</figcaption></figure>`
      : `<figure class="miss" data-bp-zslot="${i.slot}"><div>${i.slot} 누락</div></figure>`).join('');
    fig.innerHTML = `<div class="bp-zoomhead"><b>${esc(item.title)}</b><span>이미지 6장 · ${esc(shortDate(item.date))}</span><button type="button" aria-label="닫기">×</button></div><div class="bp-zoomgrid">${imgs}</div>`;
    fig.addEventListener('click', ev => { if (ev.target === fig || ev.target.closest('button')) this.closeZoom(); });
    this._esc = ev => { if (ev.key === 'Escape') this.closeZoom(); };
    document.addEventListener('keydown', this._esc);
    document.body.appendChild(fig);
    requestAnimationFrame(() => fig.classList.add('on'));
    const target = fig.querySelector(`[data-bp-zslot="${slot}"]`);
    if (target) target.scrollIntoView({ block: 'nearest' });
    this._zoom = fig;
  }

  closeZoom(){
    if (this._esc){ document.removeEventListener('keydown', this._esc); this._esc = null; }
    if (this._zoom){ this._zoom.remove(); this._zoom = null; }
  }

  destroy(){
    this._destroyed = true;
    this.stopAutoSync();
    this.closeZoom();
    this.openImgs.clear();
    try {
      if (this._rtRef && this._rtCb) this._rtRef.off('value', this._rtCb);
    } catch (e) { /* */ }
    this._rtRef = null; this._rtCb = null;
  }
}

export { ST, ST_LABEL, BLOG_PREP_VERSION, IMAGE_SLOTS, NAVER_BLOG_URL, PREP_MARK };
