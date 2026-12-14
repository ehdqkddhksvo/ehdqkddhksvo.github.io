/* ─────────────────────────────────────────────────────────────
   views/hr-leave.js — 인사 > 연차
   ─────────────────────────────────────────────────────────────
   · 제목 오른쪽 작은 '+ 추가'(터치 44px). 기존 기록은 그대로 두고 수정·삭제만 더한다.
   · 잔여 = 확정 부여 + 조정/이월 − 사용. 부여 기록이 없으면 '미확인'(0으로 만들지 않음).
   · 법정/자체는 기록에 적힌 값만 센다 — 법정 발생량을 추정하지 않는다.
   · 저장: /secure/hr/leave/{id} (비공개). 같은 직원·날짜·구분 중복 등록은 막는다.
   · v36 — 화면에 보이는 직원 이름은 가운데 * (maskName). 저장 값·중복 판정은 원본 이름 그대로.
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
import { leaveList, leaveSummary, leaveEmployeeNames, leaveYears, validateLeave, leaveDuplicate, LEAVE_KINDS, newKey, daysLabel, isoKst } from '../data/hr.js';

export async function mount(host, ctx){
  const S = { list: [], err: '', loading: true, year: Number(isoKst().slice(0, 4)), employees: [], busy: false, sig: '' };
  let syncNote = '';            /* 자동 동기화 안내 한 줄 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';
  host.innerHTML = '';
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 연차 기록이 열립니다.' }); return { destroy(){} }; }

  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">연차 기록을 불러오는 중…</p></div>'; return; }
    const years = leaveYears(S.list);
    if (!years.includes(S.year)) years.unshift(S.year);
    const names = S.employees.length ? S.employees.map(e => e.name) : leaveEmployeeNames(S.list);
    const head = `<div class="card"><div class="hd"><div><h3>연차</h3>
        <p class="sub">부여 + 조정/이월 − 사용 = 잔여 · ${S.list.length}건</p></div>
        <div class="hdacts"><button class="mini-btn" type="button" data-add>+ 추가</button></div></div>
      <div class="wknav" style="margin-top:8px">
        <select data-year aria-label="연도 선택">${years.map(y => `<option value="${y}"${y === S.year ? ' selected' : ''}>${y}년</option>`).join('')}</select>
      </div>`;
    let body = '';
    if (S.err){
      body = stateBox('error', { sub: S.err, need: '/secure/hr/leave' }) +
        '<div class="btnrow"><button class="btn sm" type="button" data-retry>다시 시도</button></div>';
    } else if (!names.length){
      body = `<p class="sub" style="margin-top:8px">직원별 잔여를 보려면 근무표를 먼저 올려 주세요.</p>
        <p class="sub">그래도 ‘+ 추가’에서 이름을 적어 기록할 수 있습니다.</p>`;
    } else {
      const rows = names.map(n => {
        const s = leaveSummary(S.list, n, S.year);
        const rem = s.unknown
          ? `<span class="dimv" title="부여 기록이 없어 잔여를 계산하지 않습니다">미확인</span>`
          : `<b>${esc(daysLabel(s.remaining))}</b>`;
        return `<div class="lvrow"><div class="nm">${esc(maskName(n))}</div>
          <div class="cells"><span>부여 <b>${s.granted ? esc(daysLabel(s.granted)) : '—'}</b></span>
            <span>사용 <b>${s.used ? esc(daysLabel(s.used)) : '—'}</b></span>
            <span>조정·이월 <b>${(s.adjusted + s.carried) ? esc(daysLabel(s.adjusted + s.carried)) : '—'}</b></span>
            <span class="rem">잔여 ${rem}</span></div>
          ${s.unknownBasis ? `<div class="hintline">법정/자체 구분 없는 부여 ${s.unknownBasis}건</div>` : ''}
          ${s.unclassified ? `<div class="hintline">구분이 없는 과거 기록 ${s.unclassified}건 — 잔여 계산에서 제외</div>` : ''}
        </div>`;
      }).join('');
      const recs = S.list.filter(r => r.year === S.year).slice(0, 40);
      const recRows = recs.length ? `<ul class="rows" style="margin-top:8px">${recs.map(r =>
        `<li class="row" data-edit="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(maskName(r.employee))} ${esc(r.kind)} ${esc(r.date)} 수정">
          <div class="who">${esc((r.kind || '?').slice(0, 1))}</div>
          <div class="body"><b>${esc(maskName(r.employee))} · ${esc(r.kind || '미분류')} ${esc(daysLabel(r.amount))}</b>
            <p>${esc(r.date || '')}${r.basis ? ' · ' + esc(r.basis) : ''}${r.validTo ? ' · 유효 ' + esc(r.validFrom || '') + '~' + esc(r.validTo) : ''}${r.memo ? ' · ' + esc(r.memo) : ''}</p></div>
        </li>`).join('')}</ul>` : '<p class="footnote" style="margin-top:8px">이 해에 등록된 기록이 없습니다.</p>';
      body = `<div class="lvsum" style="margin-top:8px">${rows}</div>
        ${recRows}
        <p class="footnote">잔여는 기록된 부여·조정·이월·사용만으로 계산합니다. 법정 연차 발생량을 앱이 임의로 만들지 않습니다.</p>`;
    }
    host.innerHTML = head + body + `<p class="footnote" style="margin-top:6px" data-syncnote>${esc(noteText())}</p>` + '</div>';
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
      /* v36 — 표시 이름만 가린다. select 의 value(저장·매칭 키)는 원본 이름 그대로다. */
      return { name: 'employee', label: '직원', type: 'select', required: true, value: value || S.employees[0].name,
        options: S.employees.map(e => ({ value: e.name, label: `${maskName(e.name)}${e.role ? ` (${e.role})` : ''}` })) };
    }
    return { name: 'employee', label: '직원', type: 'text', required: true, value: value || '', placeholder: '이름' };
  }

  function edit(rec){
    const r = rec || { kind: '사용', date: todayKst(), amount: '', basis: '', validFrom: '', validTo: '', memo: '' };
    openSheet({
      title: rec ? '연차 기록 수정' : '연차 추가',
      sub: '구분이 부여면 일수만큼 잔여가 늘고, 사용이면 줄어듭니다.',
      fields: [
        employeeField(r.employee),
        { name: 'kind', label: '구분', type: 'select', value: r.kind, options: LEAVE_KINDS.map(k => ({ value: k, label: k })) },
        { name: 'date', label: '사용일', type: 'date', required: true, value: r.date },
        { name: 'amount', label: '일수', type: 'number', step: '0.5', min: '0.5', required: true, value: r.amount, hint: '반차는 0.5' },
        { name: 'basis', label: '법정/자체', type: 'select', value: r.basis || '', options: [{ value: '', label: '구분 없음' }, { value: '법정', label: '법정' }, { value: '자체', label: '자체' }] },
        { name: 'validFrom', label: '유효기간 시작(선택)', type: 'date', value: r.validFrom },
        { name: 'validTo', label: '유효기간 끝(선택)', type: 'date', value: r.validTo },
        { name: 'memo', label: '메모(선택)', type: 'text', value: r.memo, wide: true, placeholder: '사유·비고' }
      ],
      dangerLabel: rec ? '삭제' : '',
      onSubmit: async v => {
        const next = {
          id: rec ? rec.id : newKey('lv'),
          employee: v.employee, kind: v.kind, date: v.date,
          amount: Number(v.amount), basis: v.basis, validFrom: v.validFrom, validTo: v.validTo, memo: v.memo,
          year: Number(v.date.slice(0, 4)) || S.year,
          at: rec && rec.at ? rec.at : Date.now(), by: ctx.user.email
        };
        const errs = validateLeave(next);
        if (errs.length) return errs;
        if (leaveDuplicate(S.list, next)) return ['같은 직원·날짜·구분의 기록이 이미 있습니다'];
        await securePut('hr/leave/' + next.id, next);
        invalidate('hrLeave');
        S.list = [...S.list.filter(x => x.id !== next.id), next];
        ctx.toast(rec ? '연차 기록을 고쳤습니다' : '연차를 추가했습니다');
        draw();
      },
      onDelete: rec ? async () => {
        await secureDelete('hr/leave/' + rec.id);
        invalidate('hrLeave');
        S.list = S.list.filter(x => x.id !== rec.id);
        ctx.toast('연차 기록을 삭제했습니다');
        draw();
      } : null
    });
  }

  async function load({ quiet = false } = {}){
    if (!quiet){ S.loading = true; S.err = ''; draw(); }
    else {
      /* 자동 동기화 — 세션 캐시를 비우고 원본을 다시 읽는다 */
      invalidate('hrLeave'); invalidate('hrSchedules'); invalidate('schedule');
    }
    let err = '';
    try {
      const [v, sch] = await Promise.all([
        once('hrLeave', 'secure/hr/leave', 60 * 1000),
        loadSchedules().catch(() => ({ weeks: [] }))
      ]);
      S.list = leaveList(v);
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
