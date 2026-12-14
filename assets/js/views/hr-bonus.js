/* ─────────────────────────────────────────────────────────────
   views/hr-bonus.js — 인사 > 상여
   ─────────────────────────────────────────────────────────────
   · 제목 오른쪽 작은 '+ 추가'(터치 44px). 기존 기록은 그대로 두고 수정·삭제만 더한다.
   · 지급 유형은 설날·추석·보너스 3종 고정, 지급수단은 현금(계좌이체 포함)·상품권.
     같은 직원·행사에 현금과 상품권을 섞어 지급해도 된다(합계는 액면 기준).
   · 합계는 실제 지급(지급완료) 기준 — 지급 예정은 따로 센다. 기본 올해, 연도 선택.
   · 급여·손익 원본과 이중 계산하지 않는다: 여기 합계는 상여 기록만 더한 값이다.
   · 저장: /secure/hr/bonus/{id} (비공개).
   · v36 — 화면에 보이는 직원 이름은 가운데 * (maskName). 저장 값은 원본 이름 그대로.
   · 2026-12-13 대표님 지시(-mxlwxo7sz32dw) — 화면이 열려 있는 동안 60초마다·탭 복귀 시
     기록과 근무표 원본을 다시 읽는다(읽기만 함. 값이 같으면 다시 그리지 않음).
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { openSheet } from '../ui/sheet.js';
import { esc, maskName } from '../core/format.js';
import { securePut, secureDelete } from '../core/secure.js';
import { once, invalidate } from '../core/store.js';
import { startAutoSync } from '../core/autosync.js';
import { loadSchedules, employeeNamesOf, todayKst } from './hr-common.js';
import { bonusList, bonusTotals, bonusEmployeeNames, bonusYears, validateBonus, bonusDuplicate, BONUS_TYPES, BONUS_METHODS, BONUS_STATUS, newKey, won, isoKst } from '../data/hr.js';

export async function mount(host, ctx){
  const S = { list: [], err: '', loading: true, year: Number(isoKst().slice(0, 4)), employees: [], sig: '' };
  let syncNote = '';            /* 자동 동기화 안내 한 줄 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';
  host.innerHTML = '';
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 상여 기록이 열립니다.' }); return { destroy(){} }; }

  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">상여 기록을 불러오는 중…</p></div>'; return; }
    const years = bonusYears(S.list);
    if (!years.includes(S.year)) years.unshift(S.year);
    const t = bonusTotals(S.list, S.year);
    const names = S.employees.length ? S.employees.map(e => e.name) : bonusEmployeeNames(S.list);
    const nameRows = names.length ? names.map(n => {
      const paid = t.byEmployee[n] || 0;
      const plan = t.byEmployeePlanned[n] || 0;
      if (!paid && !plan) return '';
      return `<div class="lvrow"><div class="nm">${esc(maskName(n))}</div>
        <div class="cells"><span>지급 <b>${esc(won(paid))}</b></span>${plan ? `<span>예정 <b>${esc(won(plan))}</b></span>` : ''}</div></div>`;
    }).join('') : '';
    const typeLine = BONUS_TYPES.map(k => `<span class="bchip">${esc(k)} <b>${esc(won(t.byType[k] || 0))}</b></span>`).join('')
      + (t.byType[''] ? `<span class="bchip">미분류 <b>${esc(won(t.byType['']))}</b></span>` : '');
    const recs = S.list.filter(r => r.year === S.year);
    const recRows = recs.length ? `<ul class="rows" style="margin-top:8px">${recs.map(r =>
      `<li class="row" data-edit="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(maskName(r.employee))} ${esc(r.type)} 상여 수정">
        <div class="who">${esc(r.type.slice(0, 1))}</div>
        <div class="body"><b>${esc(maskName(r.employee))} · ${esc(r.type || '미분류')} ${esc(won(r.amount))}</b>
          <p>${esc(r.date || '')} · ${esc(r.method || '수단 미기록')} · ${esc(r.status || '상태 미기록')}${r.event ? ' · ' + esc(r.event) : ''}${r.memo ? ' · ' + esc(r.memo) : ''}</p></div>
        <div class="side"><span class="pill ${r.status === '지급예정' ? 'doing' : r.status === '지급완료' ? 'done' : 'wait'}">${esc(r.status || '미분류')}</span></div>
      </li>`).join('')}</ul>` : '<p class="footnote" style="margin-top:8px">이 해에 등록된 상여가 없습니다.</p>';
    const body = S.err
      ? stateBox('error', { sub: S.err, need: '/secure/hr/bonus' }) + '<div class="btnrow"><button class="btn sm" type="button" data-retry>다시 시도</button></div>'
      : `<div class="tiles" style="margin-top:8px">
          <div class="tile"><div class="v">${esc(won(t.total))}</div><div class="l">${S.year}년 실제 지급 합계</div></div>
          <div class="tile"><div class="v">${esc(won(t.planned))}</div><div class="l">지급 예정</div></div>
          <div class="tile"><div class="v">${esc(won(t.byMethod['현금']))}</div><div class="l">현금(계좌이체 포함)</div></div>
          <div class="tile"><div class="v">${esc(won(t.byMethod['상품권']))}</div><div class="l">상품권(액면)</div></div>
        </div>
        <div class="bchips">${typeLine}</div>
        ${nameRows ? `<div class="lvsum" style="margin-top:8px">${nameRows}</div>` : ''}
        ${recRows}
        <p class="footnote">합계는 이 화면에 기록된 상여만 더한 값입니다. 급여·손익 원본과 합치지 않아 이중 계산이 없습니다.${t.unknownStatus ? ` · 상태가 없는 과거 기록 ${t.unknownStatus}건은 합계에서 제외` : ''}</p>`;
    host.innerHTML = `<div class="card">
        <div class="hd"><div><h3>상여</h3><p class="sub">설날·추석·보너스 · 실제 지급 기준 ${recs.length}건</p></div>
          <div class="hdacts"><button class="mini-btn" type="button" data-add>+ 추가</button></div></div>
        <div class="wknav" style="margin-top:8px">
          <select data-year aria-label="연도 선택">${years.map(y => `<option value="${y}"${y === S.year ? ' selected' : ''}>${y}년</option>`).join('')}</select>
        </div>
        ${body}
        <p class="footnote" style="margin-top:6px" data-syncnote>${esc(noteText())}</p>
      </div>`;
    host.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => edit(null)));
    host.querySelectorAll('[data-edit]').forEach(el => {
      const open = () => edit(S.list.find(r => r.id === el.dataset.edit));
      el.addEventListener('click', open);
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(); } });
    });
    host.querySelector('[data-year]')?.addEventListener('change', e => { S.year = Number(e.target.value) || S.year; draw(); });
    host.querySelector('[data-retry]')?.addEventListener('click', () => load());
  }

  function employeeField(value){
    if (S.employees.length){
      /* v36 — 표시 이름만 가린다. select 의 value(저장 키)는 원본 이름 그대로다. */
      return { name: 'employee', label: '직원', type: 'select', required: true, value: value || S.employees[0].name,
        options: S.employees.map(e => ({ value: e.name, label: `${maskName(e.name)}${e.role ? ` (${e.role})` : ''}` })) };
    }
    return { name: 'employee', label: '직원', type: 'text', required: true, value: value || '', placeholder: '이름' };
  }

  function edit(rec){
    const r = rec || { type: '보너스', method: '현금', status: '지급완료', date: todayKst(), amount: '', event: '', memo: '' };
    openSheet({
      title: rec ? '상여 기록 수정' : '상여 추가',
      sub: '상품권은 액면금액으로 적습니다. 현금과 상품권을 함께 지급해도 됩니다.',
      fields: [
        employeeField(r.employee),
        { name: 'type', label: '지급 유형', type: 'select', value: r.type, options: BONUS_TYPES.map(k => ({ value: k, label: k })) },
        { name: 'method', label: '지급수단', type: 'select', value: r.method, options: BONUS_METHODS.map(k => ({ value: k, label: k === '현금' ? '현금(계좌이체 포함)' : k })) },
        { name: 'date', label: '지급일', type: 'date', required: true, value: r.date },
        { name: 'amount', label: '금액', type: 'number', min: '0', step: '1000', required: true, value: r.amount, hint: '상품권은 액면금액' },
        { name: 'status', label: '상태', type: 'select', value: r.status, options: BONUS_STATUS.map(k => ({ value: k, label: k })) },
        { name: 'event', label: '행사·종류(선택)', type: 'text', value: r.event, placeholder: '예: 2027 설날' },
        { name: 'memo', label: '사유·메모(선택)', type: 'text', value: r.memo, wide: true }
      ],
      dangerLabel: rec ? '삭제' : '',
      onSubmit: async v => {
        const next = {
          id: rec ? rec.id : newKey('bn'),
          employee: v.employee, type: v.type, method: v.method, status: v.status,
          date: v.date, amount: Number(v.amount), event: v.event, memo: v.memo,
          year: Number(v.date.slice(0, 4)) || S.year,
          at: rec && rec.at ? rec.at : Date.now(), by: ctx.user.email
        };
        const errs = validateBonus(next);
        if (errs.length) return errs;
        if (bonusDuplicate(S.list, next)) return ['같은 직원·유형·지급일·수단의 기록이 이미 있습니다'];
        await securePut('hr/bonus/' + next.id, next);
        invalidate('hrBonus');
        S.list = [...S.list.filter(x => x.id !== next.id), next];
        ctx.toast(rec ? '상여 기록을 고쳤습니다' : '상여를 추가했습니다');
        draw();
      },
      onDelete: rec ? async () => {
        await secureDelete('hr/bonus/' + rec.id);
        invalidate('hrBonus');
        S.list = S.list.filter(x => x.id !== rec.id);
        ctx.toast('상여 기록을 삭제했습니다');
        draw();
      } : null
    });
  }

  async function load({ quiet = false } = {}){
    if (!quiet){ S.loading = true; S.err = ''; draw(); }
    else {
      /* 자동 동기화 — 세션 캐시를 비우고 원본을 다시 읽는다 */
      invalidate('hrBonus'); invalidate('hrSchedules'); invalidate('schedule');
    }
    let err = '';
    try {
      const [v, sch] = await Promise.all([
        once('hrBonus', 'secure/hr/bonus', 60 * 1000),
        loadSchedules().catch(() => ({ weeks: [] }))
      ]);
      S.list = bonusList(v);
      S.employees = employeeNamesOf(sch.weeks || []);
    } catch (e){ err = e.message || String(e); }
    /* 자동 동기화의 실패는 화면을 지우지 않는다 */
    if (quiet && err) throw new Error(err);
    S.err = err;
    const sig = JSON.stringify([S.err, S.list, S.employees]);
    const changed = sig !== S.sig;
    S.sig = sig;
    S.loading = false;
    if (!quiet || changed) draw();
    return { changed };
  }

  await load();
  sync = startAutoSync(host, () => load({ quiet: true }), {
    onNote: text => { syncNote = text; }
  });
  return { destroy(){ try { if (sync) sync.destroy(); } catch (e) { /* */ } } };
}
