/* ─────────────────────────────────────────────────────────────
   views/mandalart.js — 개인 > 2027 만다라트 (9×9 빙고형)
   ─────────────────────────────────────────────────────────────
   · 원본 64칸·8영역·중심 목표를 그대로 그린다(임의 생성 없음).
   · 실행 칸을 더블클릭(모바일 더블탭)하면 글자를 가리지 않는 원형 테두리로 완료 표시,
     다시 더블클릭/더블탭하면 해제. 완료 개수는 자동 집계(N/64).
   · 확대 충돌 방지: touch-action: manipulation, 더블탭 판정은 320ms 안의 두 번 누름.
   · 접근성 대체 조작: 칸이 버튼이라 키보드 Enter/Space 로 바로 토글된다.
   · 저장: /secure/personal/mandalart2027 + 이 기기(localStorage) — 새로고침 유지.
   · 2026-12-13 대표님 지시(-mxlwxo7sz32dw) — 화면이 열려 있는 동안 60초마다·탭 복귀 시
     비공개 DB 값을 다시 읽어 새로 완료된 칸만 반영한다(값이 같으면 다시 그리지 않음 —
     더블탭·접힌 목록·스크롤을 건드리지 않는다). 화면을 떠나면 destroy() 가 타이머를 정리한다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc } from '../core/format.js';
import { securePut } from '../core/secure.js';
import { once, invalidate } from '../core/store.js';
import { startAutoSync } from '../core/autosync.js';
import { buildGrid, MANDALART_AREAS, MANDALART_CENTER, MANDALART_CENTER_CELL, MANDALART_TOTAL, doneCount, toggleDone, cleanDone, mergeDone, areaProgress } from '../data/mandalart2027.js';

const LOCAL_KEY = 'pickleMandalart2027';

export async function mount(host, ctx){
  const S = { done: {}, loaded: false, remote: false, err: '', saveErr: '', timer: null, lastKey: '', lastAt: 0, touchKey: '', touchAt: 0 };
  let syncNote = '';            /* 자동 동기화 안내 한 줄 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';
  host.innerHTML = '';
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 2027 만다라트가 열립니다.' }); return { destroy(){} }; }

  /* 이 기기 값 먼저 — 네트워크가 없어도 새로고침에 유지된다 */
  try { S.done = cleanDone(JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}')); } catch (e) { S.done = {}; }
  host.innerHTML = gridHtml();
  wire();
  try {
    const v = await once('mandalart2027', 'secure/personal/mandalart2027', 60 * 1000);
    S.remote = !!(v && v.done);
    S.done = mergeDone(S.done, v && v.done);
    S.loaded = true;
    draw();
    if (!S.err) persist(false);
  } catch (e){
    S.err = e.message || String(e);
    S.loaded = true;
    draw();
  }

  function gridHtml(){
    const grid = buildGrid();
    const cells = grid.map(c => {
      if (c.kind === 'goal'){
        return `<div class="mcell goal" role="note"><b>${esc(MANDALART_CENTER_CELL)}</b><small>2027 중심</small></div>`;
      }
      if (c.kind === 'areaName'){
        return `<button class="mcell area" type="button" data-arealink="${c.areaNo}" aria-label="${esc(c.text)} 영역 실행 계획 보기"><b>${esc(c.text)}</b></button>`;
      }
      if (c.kind === 'item'){
        const on = !!S.done[c.key];
        return `<button class="mcell item${on ? ' done' : ''}" type="button" data-key="${esc(c.key)}" data-area="${c.areaNo}"
          aria-pressed="${on ? 'true' : 'false'}" aria-label="${esc(c.text)} — ${on ? '완료, 다시 두 번 누르면 해제' : '미완료, 두 번 누르면 완료'}">
          <span class="mk" aria-hidden="true"></span><span class="tx">${esc(c.text)}</span></button>`;
      }
      return '<span class="mcell empty" aria-hidden="true"></span>';
    }).join('');
    const n = doneCount(S.done);
    return `<div class="mwrap" data-mandalart>
      <div class="mhead">
        <div><h3>2027 만다라트</h3><p class="sub">${esc(MANDALART_CENTER)}</p></div>
        <div class="mcount" aria-live="polite"><b>${n}</b><span>/${MANDALART_TOTAL}</span></div>
      </div>
      <div class="mgrid" role="group" aria-label="2027 만다라트 9×9 빙고">${cells}</div>
      <div class="mlegend"><span>두 번 누르면 동그라미(완료)</span><span>${S.err ? '' : S.remote ? '비공개 DB · 이 기기 함께 저장' : '이 기기에 저장 · DB 연결 시 함께 저장'}</span></div>
      <div class="mprog">${areaProgress(S.done).map(a => `<span class="mp${a.done ? ' on' : ''}">${esc(a.name)} <b>${a.done}</b>/8</span>`).join('')}</div>
      <div class="err" id="mErr" role="alert">${esc(S.saveErr || '')}</div>
      <p class="footnote" data-syncnote>${esc(noteText())}</p>
      <details class="msteps"><summary>원문 8대 목표별 실행 계획 (64줄)</summary>
        ${MANDALART_AREAS.map(a => `<div class="mstep"><b>${a.no}. ${esc(a.name)} · ${esc(a.def)}</b>
          <ol>${a.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`).join('')}
      </details>
      <div class="footnote">원본: ChatGPT ‘피티’ 작성본(2026-12-03) · 8영역 × 8칸 = 64칸. 항목을 새로 만들지 않았습니다.</div>
    </div>`;
  }
  function draw(){
    const scroll = host.querySelector('.mgrid') ? host.querySelector('.mwrap') : null;
    const top = scroll ? scroll.scrollTop : 0;
    host.innerHTML = gridHtml();
    wire();
    if (scroll) host.querySelector('.mwrap').scrollTop = top;
  }
  function wire(){
    const gridEl = host.querySelector('.mgrid');
    if (!gridEl) return;
    /* 더블클릭(데스크톱) */
    gridEl.addEventListener('dblclick', e => {
      const b = e.target.closest('[data-key]');
      if (!b) return;
      e.preventDefault();
      /* 모바일 더블탭은 pointerup 에서 이미 토글했다 — 같은 칸·같은 제스처로 두 번 뒤집지 않는다 */
      if (S.touchKey === b.dataset.key && Date.now() - S.touchAt < 500) return;
      toggle(b.dataset.key);
    });
    /* 더블탭(모바일) — 320ms 안의 두 번 누름. 한 번 누름은 표시만 */
    gridEl.addEventListener('pointerup', e => {
      const b = e.target.closest('[data-key]');
      if (!b || e.pointerType === 'mouse') return;
      const key = b.dataset.key;
      const now = Date.now();
      if (S.lastKey === key && now - S.lastAt < 380){
        S.lastKey = ''; S.lastAt = 0;
        S.touchKey = key; S.touchAt = now;
        b.dataset.suppress = '1';
        toggle(key);
        setTimeout(() => { delete b.dataset.suppress; }, 400);
      } else {
        S.lastKey = key; S.lastAt = now;
        b.classList.add('tap');
        setTimeout(() => b.classList.remove('tap'), 200);
      }
    });
    /* 키보드·보조기기: Enter/Space 로 바로 토글 */
    gridEl.addEventListener('keydown', e => {
      const b = e.target.closest('[data-key]');
      if (!b) return;
      if (e.key === 'Enter' || e.key === ' '){
        e.preventDefault();
        if (b.dataset.suppress) return;
        toggle(b.dataset.key);
      }
    });
    gridEl.addEventListener('click', e => {
      const b = e.target.closest('[data-key]');
      if (b && b.dataset.suppress){ b.dataset.suppress = ''; e.preventDefault(); }
    });
    host.querySelectorAll('[data-arealink]').forEach(b => b.addEventListener('click', () => {
      const d = host.querySelector('.msteps');
      if (d){ d.open = true; const t = d.querySelectorAll('.mstep')[Number(b.dataset.arealink) - 1]; if (t) t.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }));
  }
  function toggle(key){
    S.done = toggleDone(S.done, key);
    draw();
    /* 키보드로 토글해도 같은 칸에 초점이 남게 한다 */
    const again = host.querySelector('[data-key="' + key + '"]');
    if (again) { try { again.focus({ preventScroll: true }); } catch (e) { /* */ } }
    persist(true);
  }
  function persist(remote){
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(S.done)); } catch (e) { /* */ }
    if (S.timer) clearTimeout(S.timer);
    S.timer = setTimeout(async () => {
      if (remote === false && !S.loaded) return;
      try {
        await securePut('personal/mandalart2027', { done: S.done, at: Date.now(), by: ctx.user.email, year: 2027 });
        S.saveErr = '';
      } catch (e){
        S.saveErr = '이 기기에 저장했습니다 · 비공개 DB 저장 실패(' + String(e.message || e).slice(0, 40) + ')';
        const el = host.querySelector('#mErr');
        if (el) el.textContent = S.saveErr;
      }
    }, 350);
  }

  /* 화면이 열려 있는 동안 60초마다·탭 복귀 시 비공개 DB 값을 다시 읽는다(2026-12-13 지시).
     다른 기기에서 완료한 칸이 있을 때만 다시 그린다 — 더블탭·펼친 목록·스크롤 유지. */
  async function syncRefresh(){
    invalidate('mandalart2027');
    const v = await once('mandalart2027', 'secure/personal/mandalart2027', 60 * 1000);
    const before = JSON.stringify(S.done);
    const merged = mergeDone(S.done, v && v.done);
    if (v && v.done) S.remote = true;
    if (JSON.stringify(merged) === before) return { changed: false };
    S.done = merged;
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(S.done)); } catch (e) { /* */ }
    draw();
    return { changed: true };
  }
  sync = startAutoSync(host, syncRefresh, { onNote: text => { syncNote = text; } });

  return { destroy(){ try { if (sync) sync.destroy(); } catch (e) { /* */ } if (S.timer) clearTimeout(S.timer); } };
}
