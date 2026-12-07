/* ─────────────────────────────────────────────────────────────
   views/hr-payroll.js — 인사 > 급여 (Issue #8 3차)
   ─────────────────────────────────────────────────────────────
   · 원본: 「2026 손익계산파일(금촌점).xlsm」 월별 시트의 인건비 셀.
       F8 알바인건비(주차별 합계) · F9 직원인건비(월 총액) · F22 식대
       C39 인건비율 · C41 대행+인건비율
   · 개인별 급여(이름·시급·시간)는 이 파일에 없다. 직원별 급여 카드는 만들지 않고,
     근무표(/secure/hr/*·/secure/weeklySchedules)와 별도 급여 자료가 필요하다고 화면에 적는다.
     추정·미확인 금액을 지어내지 않는다.
   · B37 = 0 인 달(현재 12월)은 인건비율이 #DIV/0! 이므로 '집계 대기'로 표시한다.
   · Drive 읽기 전용 — 원본을 고치거나 다시 올리는 기능은 없다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc, kstDateTime } from '../core/format.js';
import { loadProfitLoss, DRIVE_ERROR_TEXT } from '../hr/profit-drive.js';
import { monthAt, pct, wonText } from '../hr/profit-loss.js';

const NEED_NOTE = '직원별 급여는 근무표(/secure/hr/*·/secure/weeklySchedules)와 별도 급여 자료 필요';
const shared = { month: null, mode: 'month' };

export async function mount(host, ctx, area, tab){
  const S = { loading: true, res: null, month: shared.month, mode: shared.mode, busy: false };

  function draw(){
    if (S.loading){
      host.innerHTML = `<div class="card"><h3>급여</h3><p class="sub">인건비 자료를 불러오는 중… · Drive 읽기 전용</p></div>`;
      return;
    }
    const r = S.res;
    if (!r || r.status === 'not-configured'){
      host.innerHTML = `<div class="card"><h3>급여</h3><p class="sub">2026 손익계산파일(금촌점) 인건비 · Drive 읽기 전용</p></div>
        ${stateBox('none', {
          sub: '연결 전 · 보관 위치가 설정되지 않았습니다. 숫자를 추정해 채우지 않습니다.',
          need: '/secure/driveConfig endpoint (손익 파일 보관 Apps Script 주소)'
        })}
        <p class="footnote">${esc(NEED_NOTE)}</p>`;
      return;
    }
    if (r.status !== 'ok'){
      host.innerHTML = `<div class="card"><h3>급여</h3><p class="sub">2026 손익계산파일(금촌점) 인건비 · Drive 읽기 전용</p></div>
        ${stateBox('error', {
          sub: '손익 자료 연결 실패 · 구조화 값 없음 · ' + (r.text || DRIVE_ERROR_TEXT[r.code] || '알 수 없는 오류'),
          need: '원본은 그대로 두고 5분 뒤 또는 아래 새로고침으로만 다시 시도합니다'
        })}
        ${r.detail ? `<p class="footnote">사유 · ${esc(String(r.detail).slice(0, 160))}${r.code ? ' (' + esc(r.code) + ')' : ''}</p>` : ''}
        <div class="btnrow"><button class="btn sm" type="button" data-retry>새로고침</button></div>`;
      host.querySelector('[data-retry]')?.addEventListener('click', () => load({ force: true }));
      return;
    }

    const parsed = r.parsed;
    const month = monthAt(parsed, S.month) || monthAt(parsed, parsed.defaultMonth) || parsed.months[0];
    S.month = month.month;
    shared.month = month.month;
    shared.mode = S.mode;
    const useSum = S.mode === 'sum';

    host.innerHTML = `
      ${header(r, parsed, month, useSum)}
      ${useSum ? sumBody(parsed) : monthBody(month)}
      <p class="footnote">${esc(NEED_NOTE)} — 이 파일에는 이름·시급·시간이 없어 직원별 금액을 만들지 않습니다.
        상여 기록(/secure/hr/bonus)은 따로 관리하며 여기 합계와 섞지 않습니다.</p>`;
    wire();
  }

  function header(r, parsed, month, useSum){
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
        <div><h3>급여 <span class="pill wait">월 인건비</span></h3>
          <p class="sub">${esc(meta.name || '2026 손익계산파일(금촌점)')} · 원본 수정 ${esc(stamp)}${r.cached ? ' · 메모리 캐시' : ''}</p></div>
        <div class="hdacts"><button class="mini-btn" type="button" data-refresh${S.busy ? ' disabled' : ''}>${S.busy ? '확인 중…' : '새로고침'}</button></div>
      </div>
      <div class="wknav" style="margin-top:8px">
        <select data-month aria-label="급여 월 선택"${useSum ? ' disabled' : ''}>${opts}</select>
        <button class="navb" type="button" style="white-space:nowrap" data-mode="${useSum ? 'month' : 'sum'}" aria-pressed="${useSum}">${useSum ? '월 보기' : '누계'}</button>
      </div>
      <p class="footnote" style="margin-top:6px">${useSum
        ? `누계 = 일일매출이 입력된 ${cum.count}개월 합계`
        : `월 선택 · 최신 실적 ${parsed.latestMonth ? parsed.latestMonth + '월' : '없음'}`}</p>
    </div>`;
  }

  function tile(v, label, extra){
    return `<div class="tile"><div class="v">${v}</div><div class="l">${label}${extra ? ' · ' + extra : ''}</div></div>`;
  }

  function monthBody(m){
    const pending = m.pending
      ? `<div class="card" data-pending><h3>${esc(m.label)} · ${esc(m.pendingLabel)}</h3>
          <p class="sub">일일매출 합계(B37)가 0이라 인건비율(C39·C41)은 확정 전입니다(#DIV/0!). 0%로 단정하지 않습니다.</p>
          ${m.partialInput ? '<p class="footnote">일부 기입값 · 알바인건비 ' + esc(wonText(m.payroll.alba.value)) + ' · 직원인건비 ' + esc(wonText(m.payroll.staff.value)) + '</p>' : ''}</div>`
      : '';
    return `${pending}
      <div class="tiles" style="margin-top:8px">
        ${tile(esc(wonText(m.payroll.alba.value)), '알바인건비', 'F8')}
        ${tile(esc(wonText(m.payroll.staff.value)), '직원인건비', 'F9')}
        ${tile(esc(wonText(m.payroll.meal.value)), '식대', 'F22')}
        ${tile(esc(wonText(m.payroll.total)), '인건비 합계', 'F8+F9+F22')}
        ${tile(m.pending ? '집계 대기' : esc(pct(m.payroll.laborRate.value)), '인건비율', 'C39')}
        ${tile(m.pending ? '집계 대기' : esc(pct(m.payroll.agencyRate.value)), '대행+인건비율', 'C41')}
      </div>
      <ul class="rows" style="margin-top:8px">
        <li class="row"><div class="body"><b>인건비 구성</b><p>알바는 하단 주차별 합계(G45:H83)의 합, 직원은 월 총액 한 개, 식대는 F22 값입니다.</p></div>
          <div class="side">${esc(m.label)}</div></li>
      </ul>`;
  }

  function sumBody(parsed){
    const cum = parsed.cumulative;
    if (!cum.count){
      return stateBox('empty', { sub: '일일매출이 입력된 달이 없어 누계를 만들 수 없습니다.' });
    }
    const total = cum.laborTotal;
    return `<div class="tiles" style="margin-top:8px">
        ${tile(esc(wonText(cum.payroll.alba)), '누계 알바인건비', cum.count + '개월')}
        ${tile(esc(wonText(cum.payroll.staff)), '누계 직원인건비', cum.count + '개월')}
        ${tile(esc(wonText(cum.payroll.meal)), '누계 식대', cum.count + '개월')}
        ${tile(esc(wonText(total)), '누계 인건비 합계', 'F8+F9+F22')}
        ${tile(esc(pct(cum.laborRate && cum.laborRate.value)), '누계 인건비율', '합계 ÷ 누계 매출')}
      </div>
      <p class="footnote">월별 시트의 B37 ≠ 0 인 달만 더했습니다(통계 시트 누계·평균은 쓰지 않음).</p>`;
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
    host.querySelector('[data-refresh]')?.addEventListener('click', () => load({ force: true }));
  }

  async function load({ force = false } = {}){
    S.loading = !S.res;
    S.busy = true;
    draw();
    try {
      S.res = await loadProfitLoss({ force });
    } catch (e){
      S.res = { status: 'error', code: 'INTERNAL', text: DRIVE_ERROR_TEXT.INTERNAL, detail: String(e && e.message || e) };
    }
    S.busy = false;
    S.loading = false;
    if (S.res && S.res.status === 'ok' && S.month == null) S.month = S.res.parsed.defaultMonth;
    draw();
  }

  await load();
  return { destroy(){} };
}
