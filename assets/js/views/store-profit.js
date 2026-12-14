/* ─────────────────────────────────────────────────────────────
   views/store-profit.js — 매장 > 매출 · 매장 > 순익 (Issue #8 3차)
   ─────────────────────────────────────────────────────────────
   · 원본: 「2026 손익계산파일(금촌점).xlsm」 월별 시트(1월~12월). Drive 읽기 전용.
     통계 시트는 쓰지 않는다 — B37 ≠ 0 인 달만 모아 직접 집계한다.
   · 화면은 원본 값을 그대로 쓰되, 원본 결함 5가지는 hr/profit-loss.js 에서 보정한 값을 쓴다
     (5~12월 세전 순수익 부호, 문자열 셀, 비품/수리비 행 위치, 5·6월 손익%, 12월 집계 대기).
   · B37 = 0 인 달(현재 12월)은 0원으로 단정하지 않고 '집계 대기'(일부 값이 있으면 '부분 입력').
   · 원본 파일 수정·덮어쓰기·재업로드 기능은 없다.
   · 2026-12-13 대표님 지시(-mxlwxo7sz32dw) — 화면이 열려 있는 동안 알아서 다시 읽는다:
     60초마다 · 탭 복귀(visibilitychange·focus) 시 15초 이상 지났으면. 파일 수정시각(meta)만
     먼저 확인하므로 바뀐 게 없으면 다시 내려받지 않는다(값이 같으면 화면도 다시 그리지 않음).
     화면을 떠나면 destroy() 가 타이머·리스너를 정리한다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc, kstDateTime } from '../core/format.js';
import { startAutoSync } from '../core/autosync.js';
import { loadProfitLoss, DRIVE_ERROR_TEXT } from '../hr/profit-drive.js';
import { monthAt, pct, wonText } from '../hr/profit-loss.js';

/* 매출·순익 탭이 같은 선택을 이어 쓴다(모듈 인스턴스는 탭 사이에 공유된다) */
const shared = { month: null, mode: 'month' };

export async function mount(host, ctx, area, tab){
  const S = { loading: true, res: null, month: shared.month, mode: shared.mode, busy: false, sig: '' };
  const isProfit = tab.id === 'profit';
  let syncNote = '';            /* 자동 동기화 안내 한 줄 — 다시 그려도 유지한다 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';
  /* 값이 바뀌었는지 판단하는 지문 — 파일 수정시각·상태만 본다(내용 전체 비교 없음) */
  const sigOf = r => !r ? 'none' : r.status === 'ok'
    ? 'ok:' + String((r.meta && r.meta.modifiedTime) || '')
    : 'bad:' + r.status + ':' + String(r.code || '');

  function draw(){
    if (S.loading){
      host.innerHTML = `<div class="card"><h3>${esc(tab.name)}</h3>
        <p class="sub">손익 자료를 불러오는 중… · Drive 읽기 전용</p></div>`;
      return;
    }
    const r = S.res;
    if (!r || r.status === 'not-configured'){
      host.innerHTML = `<div class="card"><h3>${esc(tab.name)}</h3>
          <p class="sub">2026 손익계산파일(금촌점) · Drive 읽기 전용</p></div>
        ${stateBox('none', {
          sub: '연결 전 · 보관 위치가 설정되지 않았습니다. 숫자를 추정해 채우지 않습니다.',
          need: '/secure/driveConfig endpoint (손익 파일 보관 Apps Script 주소)'
        })}`;
      return;
    }
    if (r.status !== 'ok'){
      host.innerHTML = `<div class="card"><h3>${esc(tab.name)}</h3>
          <p class="sub">2026 손익계산파일(금촌점) · Drive 읽기 전용</p></div>
        ${stateBox('error', {
          sub: '손익 자료 연결 실패 · 구조화 값 없음 · ' + (r.text || DRIVE_ERROR_TEXT[r.code] || '알 수 없는 오류'),
          need: '원본은 그대로 두고 5분 뒤 또는 아래 새로고침으로만 다시 시도합니다'
        })}
        ${r.detail ? `<p class="footnote">사유 · ${esc(String(r.detail).slice(0, 160))}${r.code ? ' (' + esc(r.code) + ')' : ''}</p>` : ''}
        <div class="btnrow"><button class="btn sm" type="button" data-retry>새로고침</button></div>
        <p class="footnote" data-syncnote>${esc(noteText())}</p>`;
      host.querySelector('[data-retry]')?.addEventListener('click', () => manualRefresh());
      return;
    }

    const parsed = r.parsed;
    const month = monthAt(parsed, S.month) || monthAt(parsed, parsed.defaultMonth) || parsed.months[0];
    S.month = month.month;
    shared.month = month.month;
    shared.mode = S.mode;
    const cum = parsed.cumulative;
    const useSum = S.mode === 'sum';

    host.innerHTML = `
      ${header(tab, r, S, parsed, month, useSum)}
      ${useSum ? sumBody(isProfit, parsed, cum) : (isProfit ? profitMonth(month) : salesMonth(month))}
      ${sourceFootnote(parsed)}`;
    wire();
  }

  function header(tab, r, S, parsed, month, useSum){
    const meta = r.meta || {};
    const cum = parsed.cumulative || { count: 0, months: [] };
    const stamp = meta.modifiedTime && !Number.isNaN(Date.parse(meta.modifiedTime))
      ? kstDateTime(Date.parse(meta.modifiedTime)) : '수정 시각 미확인';
    const opts = parsed.months.map(m => {
      const tag = m.missing ? ' · 시트 없음' : m.hasSales ? '' : ' · ' + m.pendingLabel;
      return `<option value="${m.month}"${m.month === month.month ? ' selected' : ''}>${esc(m.label + tag)}</option>`;
    }).join('');
    return `<div class="card">
      <div class="hd">
        <div><h3>${esc(tab.name)} <span class="pill wait">읽기 전용</span></h3>
          <p class="sub">${esc(meta.name || '2026 손익계산파일(금촌점)')} · 원본 수정 ${esc(stamp)}${r.cached ? ' · 메모리 캐시' : ''}</p></div>
        <div class="hdacts"><button class="mini-btn" type="button" data-refresh${S.busy ? ' disabled' : ''}>${S.busy ? '확인 중…' : '새로고침'}</button></div>
      </div>
      <div class="wknav" style="margin-top:8px">
        <select data-month aria-label="실적 월 선택"${useSum ? ' disabled' : ''}>${opts}</select>
        <button class="navb" type="button" style="white-space:nowrap" data-mode="${useSum ? 'month' : 'sum'}" aria-pressed="${useSum}">${useSum ? '월 보기' : '누계'}</button>
      </div>
      <p class="footnote" style="margin-top:6px">${useSum
        ? `누계 = 일일매출이 입력된 ${cum.count}개월 합계 (${parsed.cumulative.months.map(n => n + '월').join('·')})`
        : `월 선택 · 최신 실적 ${parsed.latestMonth ? parsed.latestMonth + '월' : '없음'} · 통계 시트 미사용`}</p>
      <p class="footnote" style="margin-top:4px" data-syncnote>${esc(noteText())}</p>
    </div>`;
  }

  function tile(v, label, extra){
    return `<div class="tile"><div class="v">${v}</div><div class="l">${label}${extra ? ' · ' + extra : ''}</div></div>`;
  }

  function badgeWon(item){
    return item && item.currencyText ? ` <span class="pill doing" title="원본 셀이 문자열(&quot;${esc(item.text)}&quot;)">원 표기</span>` : '';
  }

  function salesMonth(m){
    const pending = m.pending
      ? `<div class="card" data-pending><h3>${esc(m.label)} · ${esc(m.pendingLabel)}</h3>
          <p class="sub">일일매출 합계(B37)가 0이라 그 달 매출·손익은 확정 전입니다. 0원으로 단정하지 않습니다.</p>
          <p class="footnote">이미 입력된 값 · 고정비 ${esc(wonText(m.fixed.value))} · 변동비 ${esc(wonText(m.variable.value))} · 알바인건비 ${esc(wonText(m.payroll.alba.value))}</p></div>`
      : '';
    /* 집계 전 달은 매출 타일을 숫자로 채우지 않는다(부분 입력값은 안내문에만) */
    const salesV = m.pending ? '집계 대기' : esc(wonText(m.sales.value));
    const plusV = m.pending ? '집계 대기' : esc(wonText(m.monthPlusHQ.value));
    return `${pending}
      <div class="tiles" style="margin-top:8px">
        ${tile(salesV, '총매출', 'B37')}
        ${tile(plusV, '월매출+본사보전', 'H28')}
        ${tile(esc(wonText(m.fixed.value)), '고정비', 'D23' + (m.partialInput ? ' · 부분 입력' : ''))}
        ${tile(esc(wonText(m.variable.value)), '변동비', 'F23' + (m.partialInput ? ' · 부분 입력' : ''))}
      </div>
      <div class="card" style="margin-top:8px"><h3>주요 항목</h3>
        <p class="sub">변동비 항목 · 원본 표기 그대로${m.notes.length ? ' · 문자열 셀은 숫자만 읽음' : ''}</p>
        <ul class="rows" style="margin-top:8px">${keyItems(m).map(it => `<li class="row">
          <div class="body"><b>${esc(it.label)}</b><p>${esc(it.ref || '')}</p></div>
          <div class="side">${esc(wonText(it.value))}${badgeWon(it)}</div></li>`).join('')}</ul>
        ${otherItems(m).length ? `<details style="margin-top:8px"><summary class="footnote">전체 변동비 항목 ${m.items.length}개</summary>
          <ul class="rows" style="margin-top:6px">${otherItems(m).map(it => `<li class="row">
            <div class="body"><b>${esc(it.label)}</b><p>${esc(it.ref || '')}</p></div>
            <div class="side">${esc(wonText(it.value))}${badgeWon(it)}</div></li>`).join('')}</ul></details>` : ''}
      </div>
      ${salesNotes(m)}`;
  }

  /* 매출 카드에는 금액 표기 보정만 — 세전 순수익 보정은 순익 카드에서 설명한다 */
  function salesNotes(m){
    const list = m.notes.filter(n => !n.includes('세전 순수익'));
    return list.length ? `<p class="footnote">보정 · ${list.map(n => esc(n)).join(' / ')}</p>` : '';
  }

  function profitMonth(m){
    const pending = m.pending
      ? `<div class="card" data-pending><h3>${esc(m.label)} · ${esc(m.pendingLabel)}</h3>
          <p class="sub">일일매출 합계(B37)가 0이라 손익·손익%는 확정 전입니다(#DIV/0! 자리). 0원으로 단정하지 않습니다.</p>
          ${m.partialInput ? '<p class="footnote">일부 기입값 · 고정비 ' + esc(wonText(m.fixed.value)) + ' · 변동비 ' + esc(wonText(m.variable.value)) + ' · 알바인건비 ' + esc(wonText(m.payroll.alba.value)) + '</p>' : ''}</div>`
      : '';
    const fix = (m.preTax.signFix && !m.pending)
      ? `<p class="footnote">세전 순수익은 원본 5~12월 수식(H21+E31−F31)의 부호 오류를 보정해 계산했습니다 — 원본 표시 ${esc(wonText(m.preTax.cached))} → 보정 ${esc(wonText(m.preTax.value))}.</p>`
      : '';
    const rateNote = (m.computerRate.computed || m.realRate.computed) && !m.pending
      ? '<p class="footnote">원본에 손익% 수식이 비어 있어(5·6월) D34/B37·D36/B37 로 계산했습니다.</p>' : '';
    /* 집계 전 달은 손익을 숫자로 채우지 않는다 — 0원도, 부분 입력으로 만든 음수도 표시하지 않는다 */
    const v = x => m.pending ? '집계 대기' : esc(wonText(x));
    const r = x => m.pending ? '—' : esc(pct(x));
    return `${pending}
      <div class="tiles" style="margin-top:8px">
        ${tile(v(m.mrProfit.value), '월매출 순이익', 'D34')}
        ${tile(v(m.preTax.value), '세전 순수익', 'D35 보정')}
        ${tile(v(m.depositProfit.value), '입금액 순이익', 'D36')}
        ${tile(r(m.computerRate.value), '전산손익%', 'F39')}
        ${tile(r(m.realRate.value), '실 손익%', 'F41')}
      </div>
      ${fix}${rateNote}`;
  }

  function sumBody(isProfit, parsed, cum){
    if (!cum.count){
      return stateBox('empty', { sub: '일일매출이 입력된 달이 없어 누계를 만들 수 없습니다.' });
    }
    if (!isProfit){
      return `<div class="tiles" style="margin-top:8px">
        ${tile(esc(wonText(cum.sales)), '누계 총매출', cum.count + '개월')}
        ${tile(esc(wonText(cum.monthPlusHQ)), '누계 월매출+본사보전', 'H28')}
        ${tile(esc(wonText(cum.fixed)), '누계 고정비', 'D23')}
        ${tile(esc(wonText(cum.variable)), '누계 변동비', 'F23')}
      </div>
      <p class="footnote">월별 시트의 B37 ≠ 0 인 달만 더했습니다(통계 시트 누계·평균은 쓰지 않음).</p>`;
    }
    return `<div class="tiles" style="margin-top:8px">
        ${tile(esc(wonText(cum.mrProfit)), '누계 월매출 순이익', 'D34')}
        ${tile(esc(wonText(cum.preTax)), '누계 세전 순수익', 'D35 보정')}
        ${tile(esc(wonText(cum.depositProfit)), '누계 입금액 순이익', 'D36')}
        ${tile(esc(pct(cum.computerRate.value)), '누계 전산손익%', cum.count + '개월 합계 기준')}
        ${tile(esc(pct(cum.realRate.value)), '누계 실 손익%', cum.count + '개월 합계 기준')}
      </div>
      <p class="footnote">누계 손익%는 누계 순이익 ÷ 누계 매출로 계산했습니다. 세전 순수익은 월별 보정값의 합입니다.</p>`;
  }

  function sourceFootnote(parsed){
    return `<p class="footnote">원본 단일화 — 화면은 원본 값(보정 5종 적용)을 표시만 합니다. 통계 시트 사용 안 함 ·
      ${esc(parsed.pendingMonths.join('·') || '미입력 달 없음')} 은 집계 대기(0원 아님).
      원본 파일은 읽기만 하며 수정·덮어쓰기·재업로드 기능은 없습니다.</p>`;
  }

  function keyItems(m){
    const keys = ['water', 'electric', 'gas', 'food', 'supplies', 'repair'];
    const out = [];
    for (const k of keys){
      const it = m.items.find(x => x.key === k);
      if (it) out.push(it);
    }
    return out.length ? out : m.items.slice(0, 6);
  }
  function otherItems(m){
    const keys = new Set(keyItems(m).map(i => i.row));
    return m.items.filter(i => !keys.has(i.row));
  }

  function wire(){
    host.querySelector('[data-month]')?.addEventListener('change', e => {
      S.month = Number(e.target.value) || S.month;
      shared.month = S.month;
      draw();
    });
    host.querySelector('[data-mode]')?.addEventListener('click', e => {
      S.mode = e.currentTarget.dataset.mode === 'sum' ? 'sum' : 'month';
      shared.mode = S.mode;
      draw();
    });
    host.querySelector('[data-refresh]')?.addEventListener('click', () => manualRefresh());
  }

  /* 수동 새로고침 — 자동 동기화의 최소 간격 기준도 함께 맞춘다 */
  function manualRefresh(){
    if (sync) sync.markSynced();
    return load({ force: true });
  }

  /**
   * 다시 읽는다.
   *  force  — 파일 수정시각 확인 없이 바로 다시 읽기(수동 새로고침)
   *  quiet  — 자동 동기화: 값이 바뀌었을 때만 다시 그린다(스크롤·선택 유지, 버튼 깜빡임 없음)
   * @returns {{changed:boolean}}
   */
  async function load({ force = false, quiet = false } = {}){
    if (!quiet){
      S.loading = !S.res;
      S.busy = true;
      draw();
    }
    let res;
    try {
      res = await loadProfitLoss({ force });
    } catch (e){
      res = { status: 'error', code: 'INTERNAL', text: DRIVE_ERROR_TEXT.INTERNAL, detail: String(e && e.message || e) };
    }
    const sig = sigOf(res);
    const changed = sig !== S.sig;
    if (!quiet){
      S.res = res;
      S.sig = sig;
      S.busy = false;
      S.loading = false;
      if (S.res && S.res.status === 'ok' && S.month == null) S.month = S.res.parsed.defaultMonth;
      draw();
      return { changed: true };
    }
    if (!changed) return { changed: false };   /* 변동 없음 — 화면 그대로(스크롤·펼침 유지) */
    S.res = res;
    S.sig = sig;
    if (S.res && S.res.status === 'ok' && S.month == null) S.month = S.res.parsed.defaultMonth;
    draw();
    return { changed: true };
  }

  await load();
  /* 화면이 열려 있는 동안 60초마다·탭 복귀 시 다시 읽는다(2026-12-13 지시) */
  sync = startAutoSync(host, () => load({ quiet: true }), {
    onNote: text => { syncNote = text; }
  });
  return { destroy(){ try { if (sync) sync.destroy(); } catch (e) { /* */ } } };
}
