/* ─────────────────────────────────────────────────────────────
   views/briefing.js — 첫 화면: 오늘 브리핑 3블록 + 6개 영역 카드
   · 중요 일정  : /secure/weeklySchedules 의 이번 주 행사(근무표에 적힌 것만)
   · 확인 필요  : /office/tasks 에서 근거(오류·승인·미지정·정체)가 있는 것만
   · 결과만    : 완료 업무의 결과 한 줄
   실제 값이 없으면 빈 상태와 기준을 같이 보여준다.
   ───────────────────────────────────────────────────────────── */
import { watch, getCached } from '../core/store.js';
import { TASK_WINDOW, taskList, buildBriefing, areaTasks, latestSchedule, weekLabel } from '../data/office.js';
import { AREAS, TAB_TOTAL, areaStatus, KIND_LABEL } from '../data/sources.js';
import { esc, hhmm, short } from '../core/format.js';

const ICON = {
  store: '<path d="M4 9h16l-1.5 11h-13z"/><path d="M8 9V7a4 4 0 0 1 8 0v2"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.5a3 3 0 0 1 0 5.8"/><path d="M17.5 20a5.6 5.6 0 0 0-2-4.3"/>',
  content: '<path d="M5 4h9l5 5v11H5z"/><path d="M14 4v5h5"/><path d="M8 13h8M8 16.5h5"/>',
  asset: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18"/><circle cx="17" cy="15" r="1.3"/>',
  life: '<path d="M12 20s-7-4.3-7-9.2A4 4 0 0 1 12 8a4 4 0 0 1 7 2.8C19 15.7 12 20 12 20z"/>',
  biz: '<path d="M4 19V9l5-4 5 4v10"/><path d="M14 19V12l6-3v10"/><path d="M3 20h18"/>'
};

export async function mount(el, ctx){
  const ui = { tasks: [], schedule: null, taskErr: '', schedErr: '', loading: !!ctx.user, logged: !!ctx.user };
  const draw = () => { el.innerHTML = html(ui, ctx); wire(el, ui, ctx); };
  draw();
  if (ctx.user){
    watch('tasks', 'office/tasks', { orderBy: 'at', limit: TASK_WINDOW.briefing },
      v => { ui.tasks = taskList(v); ui.loading = false; draw(); },
      e => {
        const cached = getCached('tasks');
        if (cached) { ui.tasks = taskList(cached); ui.offline = true; }
        ui.taskErr = e.message || String(e); ui.loading = false; draw();
      });
    watch('schedule', 'secure/weeklySchedules', {},
      v => { ui.schedule = latestSchedule(v); draw(); },
      e => {
        const cached = getCached('schedule');
        if (cached) { ui.schedule = latestSchedule(cached); ui.offline = true; }
        ui.schedErr = e.message || String(e); draw();
      });
  }
  return { destroy(){} };
}

function html(ui, ctx){
  const b = buildBriefing(ui.tasks, ui.schedule);
  return `
    <section class="section"><h2>오늘 브리핑</h2>
      <p>${ctx.user ? `${esc(hhmm(Date.now()))} 기준 · 실제 데이터` : '로그인하면 실제 업무가 보입니다'}</p></section>
    ${ctx.user ? '' : signin(ctx)}
    <div class="brief" data-brief>
      ${blockImportant(ui, b, ctx)}
      ${blockConfirm(ui, b, ctx)}
      ${blockResults(ui, b, ctx)}
    </div>
    <section class="section"><h2>메인 영역</h2><p>하위 탭 ${TAB_TOTAL}개</p>
      <span class="right">${ui.tasks.length ? '업무 ' + ui.tasks.length + '건 기준' : ''}</span></section>
    <div class="grid6" data-cards>${AREAS.map(a => card(a, ui, ctx)).join('')}
      <a class="acard chat-card" href="#/chat"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8"/></svg></span><span class="nm">클럽하우스</span><span class="tabs">회의실 지시창</span><span class="val">대표님 + 비서 8명 · 실시간 대화</span></a></div>
    <p class="footnote" style="margin-top:12px">수치·일정은 원본(시트·RTDB)에 있는 값만 표시합니다. 연결되지 않은 영역은 숫자 대신 ‘미연동’으로 표시하고 필요한 연동을 함께 적습니다.</p>
  `;
}

function signin(ctx){
  return `<div class="signin" data-signin>
    <h2>대표님 로그인</h2>
    <p>업무·매출·원고는 허용된 구글 계정으로만 열립니다. 로그인 전에는 화면 구조만 볼 수 있어요.</p>
    <div class="btnrow">
      <button class="btn primary" type="button" data-login>Google 로그인</button>
    </div>
  </div>`;
}

function blockImportant(ui, b, ctx){
  let body;
  if (!ctx.user){
    body = `<p class="bempty"><b>로그인하면 이번 주 일정이 보입니다.</b><br>일정 원본(캘린더·시트)은 아직 연결되지 않아 근무표에 적힌 행사만 표시합니다.</p>`;
  } else if (b.important.length){
    body = `<ul class="blist">${b.important.map(x => `
      <li><button class="bitem" type="button" data-go="people/schedule">
        <span class="t"><b>${esc(x.title)}</b><span class="why" style="color:var(--muted)">근무표 ${esc(x.meta)}</span></span>
        <span class="m">일정</span></button></li>`).join('')}</ul>`;
  } else if (ui.schedErr && !b.important.length){
    body = `<p class="bempty"><b>근무표를 불러오지 못했습니다.</b><br>${esc(ui.schedErr)}</p>`;
  } else {
    body = `<p class="bempty"><b>등록된 일정이 없습니다.</b><br>일정 원본(구글 캘린더·시트)은 아직 연결되지 않았습니다. 근무표에 행사를 적으면 여기에 표시됩니다.</p>`;
  }
  return `<div class="bcard important" data-block="important"><h3><span class="dot"></span>중요 일정</h3>
    <p class="sub">${b.scheduleLinked ? '근무표 ' + esc(weekLabel(b.basis.scheduleWeek)) : '일정 원본 미연동'}</p>${body}</div>`;
}

function blockConfirm(ui, b, ctx){
  let body;
  if (!ctx.user){
    body = `<p class="bempty">로그인하면 확인이 필요한 업무를 모아 보여줍니다.</p>`;
  } else if (ui.taskErr && !ui.tasks.length){
    body = ui.offline || (typeof navigator !== 'undefined' && navigator.onLine === false)
      ? `<p class="bempty"><b>오프라인입니다.</b><br>저장된 값이 없어 업무를 표시하지 못합니다 · 마지막 갱신 없음</p>`
      : `<p class="bempty"><b>업무를 불러오지 못했습니다.</b><br>${esc(ui.taskErr)}</p>`;
  } else if (b.confirm.length){
    const show = b.confirm.slice(0, 3);
    const rest = b.confirm.length - show.length;
    body = `<ul class="blist">${show.map(x => `
      <li><button class="bitem" type="button" data-go="${esc(x.area || 'content')}">
        <span class="t"><b>${esc(short(x.title, 42))}</b><span class="why">${esc(x.why)}${x.owner ? ' · ' + esc(x.owner) : ''}</span></span>
        <span class="m">${esc(x.owner || '')}</span></button></li>`).join('')}</ul>
      ${rest > 0 ? `<button class="btn sm ghost more" type="button" data-more="confirm">외 ${rest}건 더 보기</button>` : ''}`;
  } else {
    body = `<p class="bempty"><b>확인이 필요한 업무가 없습니다.</b><br>기준 · 최근 업무 ${b.basis.tasks}건</p>`;
  }
  /* 저장된 값이 없을 때는 아래 오류 상자가 이미 말한다 — '저장된 값으로 표시합니다'를 겹쳐 쓰지 않는다 */
  const stale = ui.taskErr && ui.tasks.length ? `<p class="bempty"><b>최신 값을 불러오지 못했습니다.</b><br>${esc(ui.taskErr)} · 저장된 값으로 표시합니다</p>` : '';
  return `<div class="bcard confirm" data-block="confirm"><h3><span class="dot"></span>확인 필요</h3>
    <p class="sub">${b.confirm.length ? b.confirm.length + '건 · 대표 확인이 필요한 것만' : '오류·승인·미지정·정체 기준'}</p>${stale}${body}</div>`;
}

function blockResults(ui, b, ctx){
  let body;
  if (!ctx.user){
    body = `<p class="bempty">로그인하면 완료된 업무 결과를 한 줄로 모아 보여줍니다.</p>`;
  } else if (b.results.length){
    body = `<ul class="blist">${b.results.slice(0, 3).map(x => `
      <li><button class="bitem" type="button" data-go="${esc(guessTarget(x.title))}">
        <span class="t"><b>${esc(short(x.title, 40))}</b><span class="res">${esc(short(x.text, 70))}</span></span>
        <span class="m">${esc(x.owner || '')}</span></button></li>`).join('')}</ul>`;
  } else {
    body = `<p class="bempty"><b>표시할 결과가 없습니다.</b><br>기준 · 최근 업무 ${b.basis.tasks}건 중 결과가 기록된 완료 업무</p>`;
  }
  return `<div class="bcard result" data-block="result"><h3><span class="dot"></span>결과만</h3>
    <p class="sub">완료된 업무의 결과 한 줄</p>${body}</div>`;
}

function guessTarget(title){
  const t = String(title || '');
  if (/블로그|원고|키워드|쇼츠|숏폼|릴스|영상|발행/.test(t)) return 'content';
  if (/매출|리뷰|배민|요기요|도미노|정산|재고|메뉴/.test(t)) return 'store';
  if (/근무|급여|연차|보건증|교육|직원/.test(t)) return 'people';
  if (/여행|가족|건강|오사카|일정/.test(t)) return 'life';
  if (/사업|시장|조사|검증|아이디어/.test(t)) return 'biz';
  return 'content';
}

function card(a, ui, ctx){
  const st = areaStatus(a);
  const at = ctx.user ? areaTasks(a, ui.tasks) : { active: [], done: [] };
  const work = at.active.length + at.done.length;
  let val = '';
  if (a.id === 'people' && ui.schedule){
    val = `근무표 <span class="n">${esc(weekLabel(ui.schedule.week))}</span> · ${ui.schedule.rows.length}명`;
  } else if (a.id === 'store'){
    const linked = a.tabs.filter(t => t.kind === 'linked').length;
    val = linked ? `리뷰 연동 · 나머지 ${a.tabs.length - linked}개 미연동` : 'POS·정산 시트 미연동';
  } else if (a.id === 'content'){
    val = '원고·숏폼 연동 · 수익 미연동';
  } else {
    val = '원본 시트 미연동';
  }
  const wl = ctx.user && work ? ` · 업무 <span class="n">${work}</span>건` : '';
  return `<button class="acard${ctx.user ? '' : ' locked'}" type="button" data-area="${a.id}" data-area-card="${a.id}">
    <span class="st ${st}"><i></i>${KIND_LABEL[st]}</span>
    <span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[a.id] || ''}</svg></span>
    <span class="nm">${esc(a.name)}</span>
    <span class="tabs">${a.tabs.length}개 탭 · ${esc(a.summary)}</span>
    <span class="val">${val}${wl}</span>
  </button>`;
}

function wire(el, ui, ctx){
  el.querySelectorAll('[data-login]').forEach(b => b.addEventListener('click', () => {
    document.getElementById('authBtn')?.click();
  }));
  el.querySelectorAll('[data-area]').forEach(b => b.addEventListener('click', () => {
    if (!ctx.user){ ctx.toast('로그인하면 영역이 열립니다'); document.getElementById('authBtn')?.click(); return; }
    ctx.navigate({ name: 'area', area: b.dataset.area });
  }));
  el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    const [area, tab] = String(b.dataset.go).split('/');
    if (!ctx.user){ ctx.toast('로그인하면 영역이 열립니다'); return; }
    ctx.navigate({ name: 'area', area, tab });
  }));
  el.querySelectorAll('[data-more="confirm"]').forEach(b => b.addEventListener('click', () => {
    el.querySelector('[data-block="confirm"] .blist').innerHTML = buildBriefing(ui.tasks, ui.schedule).confirm.map(x =>
      `<li><button class="bitem" type="button" data-go="${esc(x.area || 'content')}">
        <span class="t"><b>${esc(short(x.title, 42))}</b><span class="why">${esc(x.why)}${x.owner ? ' · ' + esc(x.owner) : ''}</span></span>
        <span class="m">${esc(x.owner || '')}</span></button></li>`).join('');
    b.remove();
    wire(el, ui, ctx);
  }));
}
