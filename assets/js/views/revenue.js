/* ─────────────────────────────────────────────────────────────
   views/revenue.js — 콘텐츠 > 수익: 부수입·앱테크 현황 대시보드 + 기존 수익 보존
   ─────────────────────────────────────────────────────────────
   대표님 확정(2026-12-08, 회의실 -mxehdmd7ceczz): "콘텐츠관리 수익 에서 보자"
   · 위: 기존 콘텐츠 수익(/secure/dashboard.revenue) — 읽기만 하고 그대로 표시한다(쓰기 금지).
   · 아래: 부수입·앱테크 현황 — 요약 4칸 · 설문조사 패널 12곳 · 오늘 응모한 경품·퀴즈 이벤트.
   · 입력한 값은 /secure/content/appTech 에만 저장한다(blogPrepState · shortsState 와 같은 securePut 규칙).
   · 없는 값은 0/미입력으로 표시한다. 포인트를 원으로 환산해 지어내지 않는다
     (원 환산 금액은 패널별로 직접 입력한 값만 더한다).
   · 버튼·입력은 터치 44px 이상. PC 는 패널 2열, 390/360 은 1열.
   · 2026-12-13 대표님 지시(-mxlwxo7sz32dw) — 화면이 열려 있는 동안 60초마다·탭 복귀 시
     앱테크 기록을 다시 읽는다(대시보드는 2분 캐시 그대로). 값이 같으면 다시 그리지 않는다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc, kstDateTime, msOf } from '../core/format.js';
import { once, invalidate } from '../core/store.js';
import { securePut } from '../core/secure.js';
import { startAutoSync } from '../core/autosync.js';
import {
  APPTECH_PATH, PANELS, PAYOUTS, EVENT_STATUS, UNITS,
  panelRows, panelRecord, eventRows, eventRecord, eventKey, validateEvent,
  summarize, normalizePanel, normalizeEvent, normalizeTotals, normalizeAppTech,
  totalsRecord, revenueOf, kstToday
} from '../content/apptech.js';

const STATUS_CLASS = { '응모완료': 'doing', '당첨': 'done', '미당첨': 'wait', '제외': 'wait' };
const EVENT_PAGE = 12;

const nf = new Intl.NumberFormat('ko-KR');
function fmt(n){ return n === null || n === undefined ? '' : nf.format(n); }
function numText(n, unit = ''){
  if (n === null || n === undefined) return '미입력';
  return fmt(n) + unit;
}
function wonText(n){ return n === null || n === undefined ? '미입력' : '₩' + fmt(n); }

export async function mount(host, ctx, area, tab){
  const S = {
    loading: true, err: '', dash: null, state: normalizeAppTech(null),
    today: kstToday(), eventPage: EVENT_PAGE, sheet: null, sig: ''
  };
  let syncNote = '';            /* 자동 동기화 안내 한 줄 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';
  host.innerHTML = '';
  if (!ctx.user){
    host.innerHTML = stateBox('denied', { sub: '로그인하면 콘텐츠 수익과 부수입·앱테크 현황이 열립니다.' });
    return { destroy(){} };
  }

  const by = () => (ctx.user && (ctx.user.name || ctx.user.email)) || '';

  /* ── 읽기 ── */
  async function load({ quiet = false } = {}){
    if (!quiet){ S.loading = true; S.err = ''; draw(); }
    else invalidate('appTechState');   /* 자동 동기화 — 입력 기록만 새로 읽는다(대시보드는 2분 캐시) */
    let err = '';
    let dashVal = null;
    let appVal = null;
    try {
      dashVal = await once('dashboard', 'secure/dashboard', 2 * 60 * 1000);
      try { appVal = await once('appTechState', 'secure/' + APPTECH_PATH, 60 * 1000); }
      catch (e) { appVal = null; }             /* 입력 기록이 없어도 기존 수익·빈 현황판은 보여 준다 */
    } catch (e){
      err = e.message || String(e);
    }
    /* 자동 동기화의 실패는 화면을 지우지 않는다 */
    if (quiet && err) throw new Error(err);
    if (!err){
      S.dash = dashVal;
      S.state = normalizeAppTech(appVal);
      S.today = kstToday();
    }
    S.err = err;
    const sig = JSON.stringify([S.err, S.state, S.dash ? (S.dash.revenue === undefined ? null : S.dash.revenue) : null]);
    const changed = sig !== S.sig;
    S.sig = sig;
    S.loading = false;
    if (!quiet || changed) draw();
    return { changed };
  }

  async function savePanel(id, patch){
    const rec = panelRecord(S.state.panels[id], patch, { by: by(), now: new Date().toISOString() });
    await securePut(APPTECH_PATH + '/panels/' + id, rec);
    S.state.panels[id] = rec;
    invalidate('appTechState');
    draw();
    return rec;
  }

  async function saveEvent(key, patch){
    const rec = eventRecord(S.state.events[key], patch, { by: by(), now: new Date().toISOString() });
    await securePut(APPTECH_PATH + '/events/' + key, rec);
    S.state.events[key] = rec;
    invalidate('appTechState');
    draw();
    return rec;
  }

  async function deleteEvent(key){
    await securePut(APPTECH_PATH + '/events/' + key, null);
    delete S.state.events[key];
    invalidate('appTechState');
    draw();
  }

  async function saveTotals(patch){
    const rec = totalsRecord(S.state.totals, patch, { by: by(), now: new Date().toISOString() });
    await securePut(APPTECH_PATH + '/totals', rec);
    S.state.totals = rec;
    invalidate('appTechState');
    draw();
    return rec;
  }

  /* ── 모달(시트) — 앱 공통 #modal 위에 그린다 ── */
  function modal(html){
    const m = document.getElementById('modal');
    if (!m) return null;
    m.innerHTML = `<div class="scrim" data-at-close="1"></div>
      <div class="sheet atsheet" role="dialog" aria-modal="true" aria-labelledby="atSheetTitle">${html}</div>`;
    m.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    const close = () => {
      m.hidden = true; m.innerHTML = '';
      document.documentElement.style.removeProperty('overflow');
      document.removeEventListener('keydown', onKey);
      S.sheet = null;
    };
    const onKey = ev => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    m.querySelectorAll('[data-at-close]').forEach(el => el.addEventListener('click', close));
    S.sheet = { close };
    return { el: m, close };
  }

  /* ── 그리기 ── */
  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">수익 현황을 불러오는 중…</p></div>'; return; }
    if (S.err){
      host.innerHTML = stateBox('error', { sub: S.err, need: '/secure/content/appTech · /secure/dashboard' }) +
        '<div class="btnrow"><button class="btn sm" type="button" data-at-retry>다시 시도</button></div>' +
        `<p class="footnote" data-syncnote>${esc(noteText())}</p>`;
      host.querySelector('[data-at-retry]')?.addEventListener('click', load);
      return;
    }

    const rev = revenueOf(S.dash);
    const sm = summarize(S.state, { today: S.today });
    const rows = panelRows(S.state);
    const ev = eventRows(S.state, { today: S.today });

    host.innerHTML = `
      <div class="atwrap">
        ${revCard(rev)}
        ${summaryCard(sm)}
        ${panelCard(rows)}
        ${eventCard(ev)}
        <p class="footnote" data-syncnote>${esc(noteText())}</p>
        <p class="footnote">부수입·앱테크 값은 화면에서 입력한 기록(/secure/content/appTech)과 오늘 날짜(KST)로만 계산합니다. 포인트를 원으로 환산하지 않으며, 원 환산 금액은 패널별로 직접 입력한 값만 더합니다. 기존 수익(/secure/dashboard.revenue)은 읽기만 합니다.</p>
      </div>`;

    wire();
  }

  /* 기존 콘텐츠 수익 — 원본이 있을 때만, 값 그대로 */
  function revCard(rev){
    if (!rev.has){
      return `<div class="card atrev" data-at-revenue="none">
        <div class="hd"><div><h3>콘텐츠 수익</h3>
          <p class="sub">원본 수익 값(/secure/dashboard.revenue)이 아직 없습니다 — 표시할 값을 새로 만들지 않습니다.</p></div></div>
      </div>`;
    }
    const upd = rev.updatedAt ? kstDateTime(msOf(rev.updatedAt)) || rev.updatedAt : '';
    const items = rev.items.map(it => `<li class="row" data-at-revitem>
        <div class="body"><b>${esc(it.label || '수익')}</b>${it.channel ? `<p>${esc(it.channel)}</p>` : ''}</div>
        <div class="side"><span>${esc(it.amount)}</span></div></li>`).join('');
    const rows = rev.rows.map(r => `<li class="row" data-at-revitem>
        <div class="body"><b>${esc(r.k)}</b></div><div class="side"><span>${esc(r.v)}</span></div></li>`).join('');
    return `<div class="card atrev" data-at-revenue="on">
      <div class="hd"><div><h3>콘텐츠 수익</h3>
        <p class="sub">기존 수익 원본 그대로 · /secure/dashboard.revenue${upd ? ' · 기준 ' + esc(upd) : ''}</p></div>
        <span class="pill wait">원본 보존</span></div>
      <ul class="rows atrevrows">${items}${rows}</ul>
      ${rev.total !== null ? `<p class="atnote" data-at-revtotal>${esc(rev.totalLabel)} · ${esc(fmt(rev.total))}</p>` : ''}
    </div>`;
  }

  function summaryCard(sm){
    const totalSub = `보유 ${numText(sm.pointsP, 'P')}` + (sm.pointsWonUnit !== null ? ` · ${numText(sm.pointsWonUnit, '원')}` : '');
    const goalSub = sm.goalWon === null
      ? `목표 미입력 · 준비 ${sm.readyCount}곳`
      : `목표 ${wonText(sm.goalWon)} · ${sm.goalPct === null ? '달성률 미계산' : sm.goalPct + '%'}`;
    return `<div class="card atsum" data-at-sum>
      <div class="hd"><div><h3>부수입·앱테크 현황</h3>
        <p class="sub">설문조사 패널 ${sm.panelCount}곳 · 오늘 ${esc(S.today)} 기준</p></div>
        <div class="hdacts"><button class="mini-btn" type="button" data-at-totals>목표·누적 입력</button></div></div>
      <div class="tiles at4" style="margin-top:9px">
        <div class="tile"><div class="v" data-at-total>${wonText(sm.totalWon === null ? 0 : sm.totalWon)}</div>
          <div class="l">총 누적 수익(원) · <span data-at-totalp>${totalSub}</span></div></div>
        <div class="tile"><div class="v" data-at-withdraw>${wonText(sm.withdrawWon === null ? 0 : sm.withdrawWon)}</div>
          <div class="l">출금 가능 금액 · <span data-at-withdrawsub>${esc(goalSub)}</span></div></div>
        <div class="tile"><div class="v" data-at-today>${sm.todayCount}건</div>
          <div class="l">오늘 응모 이벤트 · <span data-at-excluded>제외 ${sm.excludedToday}건</span></div></div>
        <div class="tile"><div class="v" data-at-panels>${sm.operating}/${sm.panelCount}</div>
          <div class="l">운영 중 패널 · <span data-at-recorded>기록 ${sm.recorded}곳 · 기준 미입력 ${sm.missingThreshold}곳</span></div></div>
      </div>
    </div>`;
  }

  function panelCard(rows){
    return `<div class="card atpanels">
      <div class="hd"><div><h3>설문조사 패널 ${rows.length}곳</h3>
        <p class="sub">보유 포인트 · 출금 기준 · 달성률 · 출금 수단 · 최근 점검일</p></div></div>
      <div class="atplist">${rows.map(panelRow).join('')}</div>
      <p class="atnote">출금은 현금 계좌 입금 우선, 상품권만 가능한 패널은 네이버페이 포인트로 전환합니다.</p>
    </div>`;
  }

  function panelRow(r){
    const pctText = r.threshold === null ? '기준 미입력' : (r.points === null ? '포인트 미입력' : r.pct + '%');
    const payoutText = r.payout || '미입력';
    const checked = r.checkedAt || '미입력';
    const openTxt = r.threshold === null
      ? '출금 기준 미입력'
      : (r.points === null ? '포인트 미입력' : (r.ready ? '출금 가능' : '기준까지 ' + fmt(Math.max(0, r.threshold - r.points)) + r.unit));
    return `<div class="atp${r.paused ? ' paused' : ''}" data-at-panel="${esc(r.id)}"
        data-at-ready="${r.ready ? '1' : '0'}" data-at-exists="${r.exists ? '1' : '0'}">
      <div class="atphead">
        <b class="atpname">${esc(r.name)}</b>
        <span class="pill ${r.ready ? 'done' : (r.exists ? 'doing' : 'wait')}" data-at-readybadge>${esc(r.ready ? '출금 가능' : (r.paused ? '중지' : (r.exists ? '진행' : '미입력')))}</span>
        <button class="atbtn" type="button" data-at-edit="${esc(r.id)}" aria-label="${esc(r.name)} 포인트·출금 기준 수정">수정</button>
      </div>
      <div class="atpmain">
        <span class="atpval" data-at-points>${esc(numText(r.points, r.unit))}</span>
        <span class="atpth" data-at-threshold>/ ${esc(numText(r.threshold, r.unit))}</span>
        <span class="atppct" data-at-pct>${esc(pctText)}</span>
      </div>
      <div class="atbar" role="progressbar" aria-label="${esc(r.name)} 달성률" aria-valuemin="0" aria-valuemax="100"
        aria-valuenow="${r.pct === null ? 0 : Math.min(100, r.pct)}" data-at-bar="${r.pct === null ? '' : r.pct}">
        <i style="width:${r.pct === null ? 0 : Math.min(100, r.pct)}%"></i>
      </div>
      <div class="atpfoot">
        <span data-at-payout>출금 ${esc(payoutText)}</span>
        <span data-at-checked>점검 ${esc(checked)}</span>
        <span data-at-open>${esc(openTxt)}</span>
      </div>
    </div>`;
  }

  function eventCard(ev){
    const shown = ev.list.slice(0, S.eventPage);
    const rows = shown.map(e => `<li class="row atev" data-at-event="${esc(e.key)}" data-at-ev-today="${e.today ? '1' : '0'}">
        <div class="body"><b data-at-evname>${esc(e.name)}</b>
          <p>${esc(e.host || '주관 미입력')} · 응모 ${esc(e.appliedAt || '미입력')} · 발표 ${esc(e.announceAt || '미입력')}</p>
          ${e.note ? `<p class="atnote">${esc(e.note)}</p>` : ''}</div>
        <div class="side">
          <span class="pill ${STATUS_CLASS[e.status] || 'wait'}" data-at-evstatus>${esc(e.status)}</span>
          <button class="atbtn sm" type="button" data-at-evdel="${esc(e.key)}" aria-label="${esc(e.name)} 응모 삭제">삭제</button>
        </div>
      </li>`).join('');
    const more = ev.list.length > shown.length
      ? `<div class="btnrow"><button class="btn sm ghost" type="button" data-at-evmore>더 보기 (${ev.list.length - shown.length}건)</button></div>` : '';
    return `<div class="card atevents">
      <div class="hd"><div><h3>오늘 응모한 경품·퀴즈</h3>
        <p class="sub">오늘 ${esc(S.today)} 응모 ${ev.todayCount}건${ev.excludedToday ? ' · 제외 ' + ev.excludedToday + '건' : ''} · 최근 기록 ${ev.list.length}건</p></div>
        <div class="hdacts"><button class="mini-btn" type="button" data-at-addevent>+ 응모 추가</button></div></div>
      ${ev.list.length ? `<ul class="rows" style="margin-top:8px">${rows}</ul>${more}`
        : stateBox('empty', { sub: '아직 기록된 응모 내역이 없습니다. "+ 응모 추가"로 오늘 응모한 이벤트를 기록합니다.' })}
    </div>`;
  }

  /* ── 입력 시트 ── */
  function openPanelSheet(id){
    const meta = PANELS.find(p => p.id === id);
    if (!meta) return;
    const rec = S.state.panels[id] || null;
    const cur = rec ? normalizePanel(rec) : { points: null, threshold: null, unit: 'P', payout: '', checkedAt: '', won: null, paused: false, note: '' };
    const s = modal(`
      <button class="close" type="button" data-at-close="1" aria-label="닫기">×</button>
      <h2 id="atSheetTitle">${esc(meta.name)}</h2>
      <p>보유 포인트와 출금 기준을 적으면 달성률이 바로 계산됩니다. 저장 위치 · /secure/content/appTech</p>
      <div class="err" data-at-err role="alert"></div>
      <div class="atfields">
        <label class="ffield"><span>보유 포인트·잔액</span>
          <input class="finput" type="text" inputmode="numeric" data-at-f="points" value="${rec && cur.points !== null ? esc(String(cur.points)) : ''}" placeholder="예: 3200"></label>
        <label class="ffield"><span>출금 기준</span>
          <input class="finput" type="text" inputmode="numeric" data-at-f="threshold" value="${rec && cur.threshold !== null ? esc(String(cur.threshold)) : ''}" placeholder="예: 5000"></label>
        <label class="ffield"><span>단위</span>
          <select class="finput" data-at-f="unit">${UNITS.map(u => `<option value="${u}"${u === cur.unit ? ' selected' : ''}>${u}</option>`).join('')}</select></label>
        <label class="ffield"><span>출금 수단</span>
          <select class="finput" data-at-f="payout"><option value="">미입력</option>${PAYOUTS.map(u => `<option value="${u}"${u === cur.payout ? ' selected' : ''}>${u}</option>`).join('')}</select></label>
        <label class="ffield"><span>출금 가능 금액(원)</span>
          <input class="finput" type="text" inputmode="numeric" data-at-f="won" value="${rec && cur.won !== null ? esc(String(cur.won)) : ''}" placeholder="직접 입력(환산 없음)"></label>
        <label class="ffield"><span>최근 점검일</span>
          <input class="finput" type="date" data-at-f="checkedAt" value="${esc(cur.checkedAt)}"></label>
        <label class="ffield wide"><span>메모</span>
          <input class="finput" type="text" data-at-f="note" value="${esc(cur.note)}" placeholder="출금 신청일·막힌 인증 등"></label>
        <label class="atcheck"><input type="checkbox" data-at-f="paused"${cur.paused ? ' checked' : ''}>
          <span>이 패널은 잠시 운영하지 않음 <small>중지로 표시 · 기록은 지우지 않습니다</small></span></label>
      </div>
      <p class="atmetaline"><a href="${esc(meta.url)}" target="_blank" rel="noopener noreferrer">사이트 열기</a> · 추천 코드는 넣지 않았습니다(공개 JS 노출 방지)</p>
      <div class="btnrow"><button class="btn primary" type="button" data-at-savepanel>저장</button>
        <button class="btn ghost" type="button" data-at-close="1">닫기</button></div>`);
    if (!s) return;
    const { el, close } = s;
    const errBox = el.querySelector('[data-at-err]');
    const get = k => el.querySelector(`[data-at-f="${k}"]`);
    el.querySelector('[data-at-savepanel]').addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      errBox.textContent = '';
      const patch = {
        points: get('points').value, threshold: get('threshold').value, unit: get('unit').value,
        payout: get('payout').value, checkedAt: get('checkedAt').value, won: get('won').value,
        paused: !!get('paused').checked, note: get('note').value
      };
      const rawPoints = String(patch.points).replace(/[\s,]/g, '');
      const rawThreshold = String(patch.threshold).replace(/[\s,]/g, '');
      if (rawPoints && !/^\d+$/.test(rawPoints)){ errBox.textContent = '포인트는 숫자로 입력해 주세요'; return; }
      if (rawThreshold && !/^\d+$/.test(rawThreshold)){ errBox.textContent = '출금 기준은 숫자로 입력해 주세요'; return; }
      btn.disabled = true; btn.textContent = '저장 중…';
      try {
        await savePanel(id, patch);
        ctx.toast(meta.name + ' 기록을 저장했습니다', 3000);
        close();
      } catch (err){
        errBox.textContent = '저장하지 못했습니다 · ' + String((err && err.message) || err);
        btn.disabled = false; btn.textContent = '저장';
      }
    });
  }

  function openEventSheet(){
    const today = S.today;
    const s = modal(`
      <button class="close" type="button" data-at-close="1" aria-label="닫기">×</button>
      <h2 id="atSheetTitle">응모 기록 추가</h2>
      <p>오늘 응모한 경품·퀴즈를 적어 두면 현황판 건수와 발표일 추적에 바로 반영됩니다.</p>
      <div class="err" data-at-err role="alert"></div>
      <div class="atfields">
        <label class="ffield wide"><span>이벤트명 <i>*</i></span>
          <input class="finput" type="text" data-at-f="name" placeholder="예: ○○시 퀴즈 이벤트"></label>
        <label class="ffield"><span>주관</span>
          <input class="finput" type="text" data-at-f="host" placeholder="예: 파주시 · 한국도로공사"></label>
        <label class="ffield"><span>응모일 <i>*</i></span>
          <input class="finput" type="date" data-at-f="appliedAt" value="${esc(today)}"></label>
        <label class="ffield"><span>당첨자 발표일</span>
          <input class="finput" type="date" data-at-f="announceAt"></label>
        <label class="ffield"><span>상태</span>
          <select class="finput" data-at-f="status">${EVENT_STATUS.map(x => `<option value="${x}">${x}</option>`).join('')}</select></label>
        <label class="ffield wide"><span>링크</span>
          <input class="finput" type="url" data-at-f="url" placeholder="https://… (선택)"></label>
        <label class="ffield wide"><span>메모</span>
          <input class="finput" type="text" data-at-f="note" placeholder="제외 사유 · 필수 동의 회피 등"></label>
      </div>
      <div class="btnrow"><button class="btn primary" type="button" data-at-saveevent>저장</button>
        <button class="btn ghost" type="button" data-at-close="1">닫기</button></div>`);
    if (!s) return;
    const { el, close } = s;
    const errBox = el.querySelector('[data-at-err]');
    const get = k => el.querySelector(`[data-at-f="${k}"]`);
    el.querySelector('[data-at-saveevent]').addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      errBox.textContent = '';
      const input = {
        name: get('name').value, host: get('host').value, appliedAt: get('appliedAt').value,
        announceAt: get('announceAt').value, status: get('status').value,
        url: get('url').value, note: get('note').value
      };
      const v = validateEvent(input);
      if (!v.ok){
        errBox.textContent = Object.values(v.errors)[0];
        return;
      }
      const key = eventKey(v.value);
      if (S.state.events[key]){ errBox.textContent = '같은 날 같은 이름의 응모가 이미 기록되어 있습니다'; return; }
      btn.disabled = true; btn.textContent = '저장 중…';
      try {
        await saveEvent(key, v.value);
        ctx.toast('응모 기록을 저장했습니다 · 오늘 ' + summarize(S.state, { today: S.today }).todayCount + '건', 3200);
        close();
      } catch (err){
        errBox.textContent = '저장하지 못했습니다 · ' + String((err && err.message) || err);
        btn.disabled = false; btn.textContent = '저장';
      }
    });
  }

  function openTotalsSheet(){
    const t = normalizeTotals(S.state.totals);
    const s = modal(`
      <button class="close" type="button" data-at-close="1" aria-label="닫기">×</button>
      <h2 id="atSheetTitle">누적 수익·목표</h2>
      <p>출금받은 누적 금액과 목표를 적으면 상단 요약의 달성률이 계산됩니다. 포인트→원 환산은 하지 않습니다.</p>
      <div class="err" data-at-err role="alert"></div>
      <div class="atfields">
        <label class="ffield"><span>누적 출금·수익(원)</span>
          <input class="finput" type="text" inputmode="numeric" data-at-f="won" value="${t.won !== null ? esc(String(t.won)) : ''}" placeholder="예: 150000"></label>
        <label class="ffield"><span>목표(원)</span>
          <input class="finput" type="text" inputmode="numeric" data-at-f="goalWon" value="${t.goalWon !== null ? esc(String(t.goalWon)) : ''}" placeholder="예: 300000"></label>
      </div>
      <div class="btnrow"><button class="btn primary" type="button" data-at-savetotals>저장</button>
        <button class="btn ghost" type="button" data-at-close="1">닫기</button></div>`);
    if (!s) return;
    const { el, close } = s;
    const errBox = el.querySelector('[data-at-err]');
    el.querySelector('[data-at-savetotals]').addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      errBox.textContent = '';
      const won = el.querySelector('[data-at-f="won"]').value;
      const goal = el.querySelector('[data-at-f="goalWon"]').value;
      for (const [label, val] of [['누적 수익', won], ['목표', goal]]){
        if (String(val).replace(/[\s,]/g, '') && !/^\d+$/.test(String(val).replace(/[\s,]/g, ''))){
          errBox.textContent = label + '은 숫자로 입력해 주세요';
          return;
        }
      }
      btn.disabled = true; btn.textContent = '저장 중…';
      try {
        await saveTotals({ won, goalWon: goal });
        ctx.toast('누적 수익·목표를 저장했습니다', 3000);
        close();
      } catch (err){
        errBox.textContent = '저장하지 못했습니다 · ' + String((err && err.message) || err);
        btn.disabled = false; btn.textContent = '저장';
      }
    });
  }

  /* ── 이벤트 위임 ── */
  function wire(){
    host.querySelector('[data-at-retry]')?.addEventListener('click', load);
    host.querySelector('[data-at-totals]')?.addEventListener('click', openTotalsSheet);
    host.querySelector('[data-at-addevent]')?.addEventListener('click', openEventSheet);
    host.querySelector('[data-at-evmore]')?.addEventListener('click', () => { S.eventPage += EVENT_PAGE; draw(); });
    host.querySelectorAll('[data-at-edit]').forEach(b => b.addEventListener('click', () => openPanelSheet(b.dataset.atEdit)));
    host.querySelectorAll('[data-at-evdel]').forEach(b => b.addEventListener('click', async () => {
      const key = b.dataset.atEvdel;
      const ev = S.state.events[key];
      const name = ev ? ev.name : '이 응모';
      if (!window.confirm(name + ' 기록을 삭제할까요? 원본(/secure/content/appTech)에서 지웁니다.')) return;
      b.disabled = true;
      try {
        await deleteEvent(key);
        ctx.toast('응모 기록을 삭제했습니다', 2800);
      } catch (err){
        b.disabled = false;
        ctx.toast('삭제하지 못했습니다 · ' + String((err && err.message) || err), 3600);
      }
    }));
  }

  await load();
  /* 화면이 열려 있는 동안 60초마다·탭 복귀 시 다시 읽는다(2026-12-13 지시) */
  sync = startAutoSync(host, () => load({ quiet: true }), {
    onNote: text => { syncNote = text; }
  });
  return {
    destroy(){
      try { if (sync) sync.destroy(); } catch (e) { /* */ }
      try { S.sheet && S.sheet.close && S.sheet.close(); } catch (e) { /* */ }
    }
  };
}
