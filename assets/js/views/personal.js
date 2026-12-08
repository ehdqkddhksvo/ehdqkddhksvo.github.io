/* ─────────────────────────────────────────────────────────────
   views/personal.js — 개인 > 자동이체 · 복권 · 일정 · 여행 (+ 2027 만다라트는 별도 모듈)
   ─────────────────────────────────────────────────────────────
   · 각 탭 제목 오른쪽 작은 '+ 추가'(터치 44px). 기존 항목을 누르면 수정·삭제.
   · v32: '가족' 탭 → '자동이체'. v36(2026-12-08 대표 지시): '건강' 탭 → '복권'.
     복권은 회차·번호 6개·보너스·당첨여부를 사용자가 적은 값만 보여 주고,
     당첨 결과를 앱이 계산·추측해 채우지 않는다.
   · 가족 ID로 일정·여행을 연결한다. 가족 구성원 원본(/secure/personal/family)은
     탭으로 열지 않는다.
   · 저장은 /secure/personal/... 비공개 영역만.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { openSheet } from '../ui/sheet.js';
import { esc } from '../core/format.js';
import { securePut, secureDelete } from '../core/secure.js';
import { once, invalidate } from '../core/store.js';
import {
  RELATIONS, familyList, normFamily, validateFamily, familyDuplicate, familyNames,
  personalScheduleList, normPersonalSchedule, validatePersonalSchedule, scheduleDuplicate,
  travelList, normTravel, validateTravel, travelDuplicate, travelDays, newKey, pruneFamilyLinks,
  autopayList, normAutopay, validateAutopay, autopayDuplicate, autopayMonthlyTotal,
  LOTTERY_PRIZES, LOTTERY_WIN_PRIZES, parseLotteryNumbers, lotteryText, lotteryList, normLottery,
  validateLottery, lotteryDuplicate, lotterySummary
} from '../data/personal.js';

const TITLE = { autopay: '자동이체', family: '가족 구성원', lottery: '복권', schedule: '일정', travel: '여행' };
const PATH = { autopay: 'autopay', family: 'family', lottery: 'lottery', schedule: 'schedule', travel: 'travel' };

export async function mount(host, ctx, area, tab){
  /* v32: '가족' 탭 제거 · '자동이체' 탭 추가 — 기본 탭은 자동이체. (구 라우트 #/a/life/family → area.js가 기본 탭 폴백) */
  const mode = tab && TITLE[tab.id] ? tab.id : 'autopay';
  const S = { loading: true, err: '', family: [], items: [] };
  host.innerHTML = '';
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 개인 기록이 열립니다.' }); return { destroy(){} }; }

  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">불러오는 중…</p></div>'; return; }
    const title = TITLE[mode];
    const addBtn = `<button class="mini-btn" type="button" data-add>+ 추가</button>`;
    let body = '';
    if (S.err){
      body = stateBox('error', { sub: S.err, need: '/secure/personal/' + PATH[mode] }) +
        '<div class="btnrow"><button class="btn sm" type="button" data-retry>다시 시도</button></div>';
    } else if (mode === 'family'){
      body = S.items.length ? `<ul class="rows" style="margin-top:8px">${S.items.map(f =>
        `<li class="row" data-edit="${esc(f.id)}" tabindex="0" role="button" aria-label="${esc(f.name)} 수정">
          <div class="who">${esc(f.name.slice(0, 1))}</div>
          <div class="body"><b>${esc(f.name)} · ${esc(f.relation)}</b>
            <p>${f.birth ? '생일 ' + esc(f.birth) : '생년월일 미기록'}${f.anniversary ? ' · 기념일 ' + esc(f.anniversary) : ''}${f.phone ? ' · ' + esc(f.phone) : ''}${f.memo ? ' · ' + esc(f.memo) : ''}</p></div>
          <div class="side">${ageOf(f.birth)}</div>
        </li>`).join('')}</ul>` : `<p class="sub" style="margin-top:8px">등록된 가족이 없습니다. + 추가로 이름·관계를 적어 주세요.</p>`;
    } else if (mode === 'autopay'){
      body = S.items.length ? `<ul class="rows" style="margin-top:8px">${S.items.map(a =>
        `<li class="row" data-edit="${esc(a.id)}" tabindex="0" role="button" aria-label="${esc(a.name)} 수정">
          <div class="who">${a.day ? esc(String(a.day)) + '일' : '·'}</div>
          <div class="body"><b>${esc(a.name)}</b>
            <p>매월 ${a.day ? esc(String(a.day)) + '일' : '출금일 미기록'}${a.amount ? ' · ' + esc(a.amount.toLocaleString('ko-KR')) + '원' : ' · 금액 미기록'}${a.account ? ' · ' + esc(a.account) : ''}${a.memo ? ' · ' + esc(a.memo) : ''}</p></div>
        </li>`).join('')}</ul>` : '<p class="sub" style="margin-top:8px">등록된 자동이체가 없습니다. + 추가로 항목명·출금일·금액을 적어 주세요.</p>';
    } else if (mode === 'lottery'){
      const ls = lotterySummary(S.items);
      body = S.items.length ? `<ul class="rows" style="margin-top:8px">${S.items.map(l =>
        `<li class="row" data-edit="${esc(l.id)}" tabindex="0" role="button" aria-label="${esc(roundLabel(l.round))} 복권 수정">
          <div class="who">복</div>
          <div class="body"><b>${esc(lotteryText(l.numbers) || '번호 미기록')}</b>
            <p>${esc(roundLabel(l.round))}${l.bonus != null ? ' · 보너스 ' + esc(String(l.bonus)) : ''}${l.memo ? ' · ' + esc(l.memo) : ''}</p></div>
          <div class="side"><span class="pill ${prizeTone(l.prize)}">${esc(l.prize)}</span></div>
        </li>`).join('')}</ul>
        <p class="footnote" style="margin-top:6px">당첨여부는 앱이 추정하지 않습니다 — 동행복권에서 확인한 값만 적어 주세요. 낙첨 ${ls.lose}건 · 미확인 ${ls.unchecked}건</p>`
        : '<p class="sub" style="margin-top:8px">등록된 복권이 없습니다. + 추가로 회차·번호 6개를 적어 주세요.</p>'
          + '<p class="footnote" style="margin-top:6px">당첨여부는 앱이 추정하지 않습니다 — 동행복권에서 확인한 값만 적어 주세요.</p>';
    } else if (mode === 'schedule'){
      body = S.items.length ? `<ul class="rows" style="margin-top:8px">${S.items.map(s =>
        `<li class="row" data-edit="${esc(s.id)}" tabindex="0" role="button" aria-label="${esc(s.title)} 수정">
          <div class="who">${esc((s.date || '').slice(8, 10) || '·')}</div>
          <div class="body"><b>${esc(s.title)}</b>
            <p>${esc(s.date || '날짜 미정')}${s.time ? ' ' + esc(s.time) : ''}${s.place ? ' · ' + esc(s.place) : ''}${s.familyIds.length ? ' · ' + esc(familyNames(S.family, s.familyIds).join(', ')) : ''}${s.memo ? ' · ' + esc(s.memo) : ''}</p></div>
        </li>`).join('')}</ul>` : '<p class="sub" style="margin-top:8px">등록된 일정이 없습니다.</p>';
    } else {
      body = S.items.length ? `<ul class="rows" style="margin-top:8px">${S.items.map(t => {
        const d = travelDays(t);
        return `<li class="row" data-edit="${esc(t.id)}" tabindex="0" role="button" aria-label="${esc(t.place)} 수정">
          <div class="who">✈</div>
          <div class="body"><b>${esc(t.place)}${d ? ' · ' + d + '일' : ''}</b>
            <p>${t.from || '—'}${t.to ? '~' + esc(t.to) : ''}${t.companions.length ? ' · ' + esc(familyNames(S.family, t.companions).join(', ')) : ''}${t.booking ? ' · 예약 ' + esc(t.booking) : ''}${t.budget ? ' · 예산 ' + esc(Number(t.budget).toLocaleString('ko-KR')) + '원' : ''}${t.memo ? ' · ' + esc(t.memo) : ''}</p></div>
        </li>`;
      }).join('')}</ul>` : '<p class="sub" style="margin-top:8px">등록된 여행이 없습니다.</p>';
    }
    const sub = mode === 'autopay'
      ? `${S.items.length}건 · 월 합계 ${autopayMonthlyTotal(S.items).toLocaleString('ko-KR')}원`
      : mode === 'family' ? `${S.items.length}명`
      : mode === 'lottery' ? `${S.items.length}건 · 당첨 ${lotterySummary(S.items).win}건 · 미확인 ${lotterySummary(S.items).unchecked}건`
      : `${S.items.length}건`;
    host.innerHTML = `<div class="card">
      <div class="hd"><div><h3>${esc(title)}</h3><p class="sub">${esc(sub)} · 비공개 저장(/secure)</p></div>
        <div class="hdacts">${addBtn}</div></div>
      ${body}
    </div>`;
    host.querySelector('[data-add]')?.addEventListener('click', () => edit(null));
    host.querySelectorAll('[data-edit]').forEach(el => {
      const open = () => edit(S.items.find(x => x.id === el.dataset.edit));
      el.addEventListener('click', open);
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(); } });
    });
    host.querySelector('[data-retry]')?.addEventListener('click', () => load());
  }
  function ageOf(birth){
    if (!birth) return '';
    const d = new Date(birth + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    let a = now.getUTCFullYear() - d.getUTCFullYear();
    if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) a--;
    return a >= 0 && a < 130 ? `${a}세` : '';
  }
  function familyChecks(value){
    return { name: 'familyIds', label: '연결할 가족', type: 'checks',
      options: S.family.map(f => ({ value: f.id, label: `${f.name} (${f.relation})` })),
      value: Array.isArray(value) ? value : (value ? [value] : []) };
  }

  function roundLabel(round){ return round ? round + '회' : '회차 미기록'; }
  function prizeTone(prize){
    if (LOTTERY_WIN_PRIZES.includes(prize)) return 'done';
    if (prize === '낙첨') return 'wait';
    return 'doing';   /* 미추첨·미확인 — 결과를 앱이 채우지 않는다 */
  }
  function edit(rec){
    if (mode === 'autopay') return editAutopay(rec);
    if (mode === 'family') return editFamily(rec);
    if (mode === 'lottery') return editLottery(rec);
    if (mode === 'schedule') return editSchedule(rec);
    return editTravel(rec);
  }

  /* 자동이체 — 매월 같은 날 빠져나가는 고정 지출. 금액은 원 단위 그대로 저장한다. */
  function editAutopay(a){
    openSheet({
      title: a ? '자동이체 수정' : '자동이체 추가',
      sub: '항목명과 출금일만 있으면 저장됩니다. 금액·계좌는 선택.',
      fields: [
        { name: 'name', label: '항목명', required: true, value: a && a.name, placeholder: '예: 넷플릭스, 통신비, 보험료' },
        { name: 'day', label: '출금일(매월 N일)', type: 'number', min: '1', max: '31', step: '1', required: true, value: a ? (a.day || '') : '' },
        { name: 'amount', label: '금액(원, 선택)', type: 'number', min: '0', step: '1000', value: a && a.amount ? a.amount : '' },
        { name: 'account', label: '계좌(선택)', type: 'text', value: a && a.account, placeholder: '예: 토스뱅크 체크카드' },
        { name: 'memo', label: '메모(선택)', type: 'text', value: a && a.memo, wide: true }
      ],
      dangerLabel: a ? '삭제' : '',
      onSubmit: async v => {
        const next = normAutopay({ ...v, id: a ? a.id : newKey('ap'), at: a ? a.at : Date.now() }, a ? a.id : null);
        const errs = validateAutopay(next || {});
        if (errs.length) return errs;
        if (autopayDuplicate(S.items, next)) return ['같은 항목명·출금일·계좌의 자동이체가 이미 있습니다'];
        await securePut('personal/autopay/' + next.id, next);
        invalidate('personal_autopay');
        ctx.toast(a ? '자동이체를 고쳤습니다' : '자동이체를 추가했습니다');
        await load();
      },
      onDelete: a ? async () => {
        await secureDelete('personal/autopay/' + a.id);
        invalidate('personal_autopay');
        ctx.toast('자동이체를 삭제했습니다');
        await load();
      } : null
    });
  }

  function editFamily(f){
    openSheet({
      title: f ? '가족 수정' : '가족 추가',
      sub: '이름과 관계만 있으면 저장됩니다. 나머지는 선택.',
      fields: [
        { name: 'name', label: '이름', required: true, value: f && f.name },
        { name: 'relation', label: '관계', type: 'select', required: true, value: f ? f.relation : '자녀', options: RELATIONS.map(x => ({ value: x, label: x })) },
        { name: 'birth', label: '생년월일(선택)', type: 'date', value: f && f.birth },
        { name: 'phone', label: '연락처(선택)', type: 'tel', value: f && f.phone, placeholder: '010-0000-0000' },
        { name: 'anniversary', label: '기념일(선택)', type: 'date', value: f && f.anniversary },
        { name: 'memo', label: '메모(선택)', type: 'text', value: f && f.memo, wide: true }
      ],
      dangerLabel: f ? '삭제' : '',
      onSubmit: async v => {
        const next = normFamily({ ...v, id: f ? f.id : newKey('fam'), at: f ? f.at : Date.now() }, f ? f.id : null);
        const errs = validateFamily(next || {});
        if (errs.length) return errs;
        if (familyDuplicate(S.family, next)) return ['같은 이름·생년월일의 가족이 이미 있습니다'];
        await securePut('personal/family/' + next.id, next);
        invalidate('personalFamily');
        invalidate('personal_family');
        S.family = familyList({ ...Object.fromEntries(S.family.map(x => [x.id, x])), [next.id]: next });
        S.items = S.family;
        ctx.toast(f ? '가족 정보를 고쳤습니다' : '가족을 추가했습니다');
        await load();
      },
      onDelete: f ? async () => {
        await secureDelete('personal/family/' + f.id);
        invalidate('personalFamily');
        invalidate('personal_family');
        ctx.toast('가족을 삭제했습니다');
        await load();
      } : null
    });
  }

  /* 복권 — 회차·번호 6개·보너스·당첨여부를 적는다. 당첨 결과는 적힌 값만 보여 주고 만들지 않는다. */
  function editLottery(l){
    openSheet({
      title: l ? '복권 수정' : '복권 추가',
      sub: '번호 6개(1~45)와 당첨여부를 적습니다. 당첨 결과는 동행복권에서 확인한 값만 골라 주세요.',
      fields: [
        { name: 'round', label: '회차(선택)', type: 'number', min: '1', step: '1', value: l ? (l.round || '') : '', placeholder: '예: 1150' },
        { name: 'numbers', label: '번호 6개', required: true, value: l ? l.numbers.join(', ') : '', placeholder: '예: 3, 7, 12, 23, 31, 44', hint: '1~45 사이 숫자 6개 — 쉼표·공간으로 구분' },
        { name: 'bonus', label: '보너스 번호(선택)', type: 'number', min: '1', max: '45', step: '1', value: l && l.bonus != null ? l.bonus : '' },
        { name: 'prize', label: '당첨여부', type: 'select', value: l ? l.prize : '미확인', options: LOTTERY_PRIZES.map(x => ({ value: x, label: x })) },
        { name: 'memo', label: '메모(선택)', type: 'text', value: l && l.memo, wide: true, placeholder: '구매처·금액·자동/수동' }
      ],
      dangerLabel: l ? '삭제' : '',
      onSubmit: async v => {
        const numbers = parseLotteryNumbers(v.numbers);
        if (numbers == null) return ['번호는 1~45 사이 숫자로 적어 주세요'];
        const next = normLottery({ ...v, numbers, id: l ? l.id : newKey('lt'), at: l ? l.at : Date.now() }, l ? l.id : null);
        const errs = validateLottery(next || {});
        if (errs.length) return errs;
        if (lotteryDuplicate(S.items, next)) return ['같은 회차·번호의 복권이 이미 있습니다'];
        await securePut('personal/lottery/' + next.id, next);
        invalidate('personal_lottery');
        ctx.toast(l ? '복권을 고쳤습니다' : '복권을 추가했습니다');
        await load();
      },
      onDelete: l ? async () => {
        await secureDelete('personal/lottery/' + l.id);
        invalidate('personal_lottery');
        ctx.toast('복권을 삭제했습니다');
        await load();
      } : null
    });
  }

  function editSchedule(s){
    openSheet({
      title: s ? '일정 수정' : '일정 추가',
      fields: [
        { name: 'title', label: '제목', required: true, value: s && s.title, wide: true },
        { name: 'date', label: '날짜', type: 'date', required: true, value: s ? s.date : new Date().toISOString().slice(0, 10) },
        { name: 'time', label: '시간(선택)', type: 'time', value: s && s.time },
        { name: 'place', label: '장소(선택)', type: 'text', value: s && s.place },
        ...(S.family.length ? [familyChecks(s ? s.familyIds : [])] : []),
        { name: 'memo', label: '메모(선택)', type: 'text', value: s && s.memo, wide: true }
      ],
      dangerLabel: s ? '삭제' : '',
      onSubmit: async v => {
        const next = normPersonalSchedule({ ...v, id: s ? s.id : newKey('ps'), at: s ? s.at : Date.now() }, s ? s.id : null);
        const errs = validatePersonalSchedule(next || {});
        if (errs.length) return errs;
        if (scheduleDuplicate(S.items, next)) return ['같은 제목·날짜·시간의 일정이 이미 있습니다'];
        await securePut('personal/schedule/' + next.id, next);
        invalidate('personal_schedule');
        ctx.toast(s ? '일정을 고쳤습니다' : '일정을 추가했습니다');
        await load();
      },
      onDelete: s ? async () => { await secureDelete('personal/schedule/' + s.id); invalidate('personal_schedule'); ctx.toast('일정을 삭제했습니다'); await load(); } : null
    });
  }

  function editTravel(t){
    openSheet({
      title: t ? '여행 수정' : '여행 추가',
      sub: '동행인은 가족에서 고릅니다. 예약·예산은 선택.',
      fields: [
        { name: 'place', label: '여행지', required: true, value: t && t.place },
        { name: 'from', label: '시작일', type: 'date', value: t && t.from },
        { name: 'to', label: '종료일', type: 'date', value: t && t.to },
        ...(S.family.length ? [familyChecks(t ? t.companions : [])] : []),
        { name: 'booking', label: '예약(선택)', type: 'text', value: t && t.booking, placeholder: '항공·숙소·예약번호' },
        { name: 'budget', label: '예산(선택, 원)', type: 'number', min: '0', step: '10000', value: t && t.budget },
        { name: 'memo', label: '메모(선택)', type: 'text', value: t && t.memo, wide: true }
      ],
      dangerLabel: t ? '삭제' : '',
      onSubmit: async v => {
        const next = normTravel({ ...v, companions: v.familyIds, id: t ? t.id : newKey('tr'), at: t ? t.at : Date.now() }, t ? t.id : null);
        const errs = validateTravel(next || {});
        if (errs.length) return errs;
        if (travelDuplicate(S.items, next)) return ['같은 여행지·기간의 기록이 이미 있습니다'];
        await securePut('personal/travel/' + next.id, next);
        invalidate('personal_travel');
        ctx.toast(t ? '여행을 고쳤습니다' : '여행을 추가했습니다');
        await load();
      },
      onDelete: t ? async () => { await secureDelete('personal/travel/' + t.id); invalidate('personal_travel'); ctx.toast('여행을 삭제했습니다'); await load(); } : null
    });
  }

  async function load(){
    S.loading = true; S.err = ''; draw();
    try {
      const [fRaw, itemsRaw] = await Promise.all([
        once('personalFamily', 'secure/personal/family', 60 * 1000),
        mode === 'family' ? Promise.resolve(null) : once('personal_' + mode, 'secure/personal/' + PATH[mode], 60 * 1000)
      ]);
      S.family = familyList(fRaw);
      if (mode === 'family') S.items = S.family;
      else if (mode === 'autopay') S.items = autopayList(itemsRaw);
      else if (mode === 'lottery') S.items = lotteryList(itemsRaw);
      else if (mode === 'schedule') S.items = personalScheduleList(itemsRaw);
      else S.items = travelList(itemsRaw);
      /* 삭제된 가족 ID 연결은 화면에서만 정리(원본 값은 건드리지 않음) */
      if (mode === 'schedule') S.items = S.items.map(x => ({ ...x, familyIds: pruneFamilyLinks(S.family, x.familyIds) }));
      if (mode === 'travel') S.items = S.items.map(x => ({ ...x, companions: pruneFamilyLinks(S.family, x.companions) }));
    } catch (e){ S.err = e.message || String(e); }
    S.loading = false; draw();
  }

  await load();
  return { destroy(){} };
}
