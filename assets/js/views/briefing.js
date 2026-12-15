/* ─────────────────────────────────────────────────────────────
   views/briefing.js — 홈: 통합 관리센터 4개 정사각형 카드 + 오늘 브리핑 3줄 아코디언
   ─────────────────────────────────────────────────────────────
   v32(2026-12-08) 대표 지시
   · 최상단은 매장관리·인사관리·콘텐츠관리·개인관리 4개만 — PC 1행 4열 / 모바일 2행 2열(정사각형).
     설명·하위 탭 수·상태 문구는 두지 않는다. 톡톡은 상단 헤더 버튼으로 연다.
   · 오늘 브리핑은 카드 아래에 중요 일정·확인 필요·완료 업무 3줄. 줄을 누르면 펼쳐지고 다시 누르면 접힌다.
     지난 일정과 같은 결과의 중복 항목은 빼고, 화면에는 건수만 크게 보여 준다.
   · 값은 /secure/weeklySchedules · /office/tasks 원본 그대로. 없으면 만들지 않는다.
   ───────────────────────────────────────────────────────────── */
import { watch, getCached } from '../core/store.js';
import { TASK_WINDOW, taskList, buildBriefing, areaTasks, latestSchedule, weekLabel, tidyBriefing, scheduleIsPast } from '../data/office.js';
import { AREAS } from '../data/sources.js';
import { esc, hhmm, short } from '../core/format.js';

const ICON = {
  store: '<path d="M4 9h16l-1.5 11h-13z"/><path d="M8 9V7a4 4 0 0 1 8 0v2"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.5a3 3 0 0 1 0 5.8"/><path d="M17.5 20a5.6 5.6 0 0 0-2-4.3"/>',
  content: '<path d="M5 4h9l5 5v11H5z"/><path d="M14 4v5h5"/><path d="M8 13h8M8 16.5h5"/>',
  life: '<path d="M12 20s-7-4.3-7-9.2A4 4 0 0 1 12 8a4 4 0 0 1 7 2.8C19 15.7 12 20 12 20z"/>'
};
const CARD_NAME = { store: '매장관리', people: '인사관리', content: '콘텐츠관리', life: '개인관리' };
const ROWS = [
  { id: 'important', label: '중요 일정' },
  { id: 'confirm', label: '확인 필요' },
  { id: 'results', label: '완료 업무' }
];

export async function mount(el, ctx){
  const ui = { tasks: [], schedule: null, open: '', logged: !!ctx.user };
  const draw = () => { el.innerHTML = html(ui, ctx); wire(el, ui, ctx); };
  draw();
  if (ctx.user){
    watch('tasks', 'office/tasks', { orderBy: 'at', limit: TASK_WINDOW.briefing },
      v => { ui.tasks = taskList(v); draw(); },
      e => {
        const cached = getCached('tasks');
        if (cached) ui.tasks = taskList(cached);
        draw();
      });
    watch('schedule', 'secure/weeklySchedules', {},
      v => { ui.schedule = latestSchedule(v); draw(); },
      e => {
        const cached = getCached('schedule');
        if (cached) ui.schedule = latestSchedule(cached);
        draw();
      });
  }
  return { destroy(){} };
}

function html(ui, ctx){
  const b = tidyBriefing(buildBriefing(ui.tasks, ui.schedule));
  const important = scheduleIsPast(ui.schedule) ? [] : b.important;
  const counts = { important: important.length, confirm: b.confirm.length, results: b.results.length };
  return `
    <div class="hq4" data-cards>${AREAS.map(a => card(a)).join('')}</div>
    ${studioEntry()}
    ${ctx.user ? '' : signin(ctx)}
    <section class="bri" aria-label="오늘 브리핑">
      <p class="bri-cap"><span>오늘 브리핑</span><span class="bri-time">${ctx.user ? esc(hhmm(Date.now())) + ' 기준' : '로그인 필요'}</span></p>
      ${ROWS.map(r => row(r, counts, ui, ctx, b, important)).join('')}
    </section>`;
}

function signin(ctx){
  return `<div class="signin compact">
    <p>업무·매출·원고는 허용된 구글 계정으로만 열립니다.</p>
    <button class="btn primary" type="button" data-login>Google 로그인</button>
  </div>`;
}

/* 영상 편집 공간 입구 — 2026-12-15 대표님 지시(#132).
   4개 영역 카드와 섞이지 않게 카드 아래에 한 줄로 둔다(게시·예약 없음). */
function studioEntry(){
  return `<button class="studioentry" type="button" data-studio>
    <span class="stsi" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10.5 21 8v8l-5-2.5z"/></svg></span>
    <span class="stst"><b>영상 편집 공간</b><span>토킹헤드 · 브이로그·나레이션 — 영상을 넣으면 지침대로 편집 · 게시·예약 없음</span></span>
    <span class="stsgo" aria-hidden="true">›</span>
  </button>`;
}

/* 정사각형 카드 — 아이콘·제목만 가운데 정렬. 상태 배지·설명·탭 수 없음. */
function card(a){
  return `<button class="hqcard ${a.id}" type="button" data-area="${a.id}" data-area-card="${a.id}">
    <span class="hqi" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[a.id] || ''}</svg></span>
    <span class="hqn">${CARD_NAME[a.id] || esc(a.name)}</span>
  </button>`;
}

/* 한 줄 = 건수만. 누르면 그 줄의 상세가 펼쳐진다. */
function row(r, counts, ui, ctx, b, important){
  const open = ui.open === r.id;
  const n = counts[r.id];
  let body;
  if (!ctx.user){
    body = '<p class="brnone">로그인하면 표시됩니다</p>';
  } else if (r.id === 'important'){
    body = important.length
      ? `<ul class="brlist">${important.map(x => `<li><b>${esc(short(x.title, 34))}</b><span>${esc(x.meta || '')}</span></li>`).join('')}</ul>`
      : '<p class="brnone">이번 주 일정 없음</p>';
  } else if (r.id === 'confirm'){
    body = b.confirm.length
      ? `<ul class="brlist tap">${b.confirm.map(x => `<li><button type="button" data-go="${esc(x.area || 'content')}">
          <b>${esc(short(x.title, 34))}</b><span>${esc(x.why)}${x.owner ? ' · ' + esc(x.owner) : ''}</span></button></li>`).join('')}</ul>`
      : '<p class="brnone">확인할 업무 없음</p>';
  } else {
    body = b.results.length
      ? `<ul class="brlist">${b.results.map(x => `<li><b>${esc(short(x.title, 30))}</b><span>${esc(short(x.text, 44))}</span></li>`).join('')}</ul>`
      : '<p class="brnone">완료 업무 없음</p>';
  }
  return `<div class="brrow${open ? ' open' : ''}" data-brow="${r.id}">
    <button class="brhead" type="button" data-brtoggle="${r.id}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="brb-${r.id}">
      <span class="brl">${r.label}</span>
      <span class="brn" data-br-count="${r.id}">${n}</span>
      <span class="brc" aria-hidden="true">▾</span>
    </button>
    <div class="brbody" id="brb-${r.id}"${open ? '' : ' hidden'}>${body}</div>
  </div>`;
}

function wire(el, ui, ctx){
  el.querySelectorAll('[data-login]').forEach(b => b.addEventListener('click', () => {
    document.getElementById('authBtn')?.click();
  }));
  el.querySelectorAll('[data-studio]').forEach(b => b.addEventListener('click', () => {
    ctx.navigate({ name: 'studio' });
  }));
  el.querySelectorAll('[data-area]').forEach(b => b.addEventListener('click', () => {
    if (!ctx.user){ ctx.toast('로그인하면 영역이 열립니다'); document.getElementById('authBtn')?.click(); return; }
    ctx.navigate({ name: 'area', area: b.dataset.area });
  }));
  /* 아코디언 — 한 번에 한 줄만 펼친다(다시 누르면 접힘) */
  el.querySelectorAll('[data-brtoggle]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.brtoggle;
    ui.open = ui.open === id ? '' : id;
    el.querySelectorAll('[data-brow]').forEach(box => {
      const on = box.dataset.brow === ui.open;
      box.classList.toggle('open', on);
      const head = box.querySelector('[data-brtoggle]');
      head?.setAttribute('aria-expanded', on ? 'true' : 'false');
      const body = box.querySelector('.brbody');
      if (body) body.hidden = !on;
    });
  }));
  el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    if (!ctx.user){ ctx.toast('로그인하면 영역이 열립니다'); return; }
    ctx.navigate({ name: 'area', area: String(b.dataset.go).split('/')[0] });
  }));
  /* 다른 상태로 다시 그려도 열려 있던 줄은 유지한다 */
  el.querySelectorAll('[data-brow]').forEach(box => {
    if (box.dataset.brow === ui.open) box.classList.add('open');
  });
}
