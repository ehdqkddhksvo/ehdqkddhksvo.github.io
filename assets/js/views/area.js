/* ─────────────────────────────────────────────────────────────
   views/area.js — 영역 화면: 하위 탭 + 실제 데이터 + 관련 업무 결과
   · 모든 탭은 #/a/{영역}/{탭} 해시로 열린다(뒤로가기·새로고침 복원).
   · 데이터는 탭에 들어갈 때만 읽고, 화면을 떠나면 store 가 off() 한다.
   · 원본이 없는 탭은 숫자를 만들지 않고 '미연동 + 필요한 연동'을 보여준다.
   ───────────────────────────────────────────────────────────── */
import { watch, release, once, getCached } from '../core/store.js';
import { DB_URL } from '../core/fb.js';
import { TASK_WINDOW, taskList, areaTasks, latestSchedule, reviewsOf, keywordsOf, shortsOf, resultText, weekLabel, shiftLabel, shiftClass, scheduleTodayIndex } from '../data/office.js';
import { areaOf, tabOf, areaStatus, KIND_LABEL, SETTOK, STORE_COST_SOURCE } from '../data/sources.js';
import { stateBox } from '../ui/state.js';
import { esc, hhmm, kstDateTime, timeAgo, WEEKDAYS, shiftDate, dash } from '../core/format.js';

const PROVIDERS = new Set(['reviews', 'schedule', 'keywords', 'shorts', 'blogPrep']);
const PAGE = 20;
const RELATED_FIRST = 6;   /* 관련 업무는 6건부터 — 나머지는 '더 보기' */

export async function mount(el, ctx){
  const area = areaOf(ctx.route.area);
  if (!area){ ctx.navigate({ name: 'home' }, { replace: true }); return { destroy(){} }; }
  const tab = tabOf(area.id, ctx.route.tab) || area.tabs[0];
  if (ctx.route.tab && ctx.route.tab !== tab.id){
    history.replaceState(null, '', '#/a/' + area.id + '/' + tab.id);
  }

  const ui = {
    tasks: [], taskErr: '', tasksLoading: !!ctx.user,
    dash: undefined, dashErr: '', dashLoading: false,   /* undefined=아직, null=없음 */
    schedule: undefined, schedErr: '',
    blogView: null, blogErr: '',
    shown: RELATED_FIRST, retry: 0
  };

  el.innerHTML = shell(area, tab, ctx);
  wireShell(el, area, tab, ui, ctx);
  drawPanel(el, area, tab, ui, ctx);
  drawRelated(el, area, ui, ctx);

  if (ctx.user){
    watch('tasks', 'office/tasks', { orderBy: 'at', limit: TASK_WINDOW.area },
      v => { ui.tasks = taskList(v); ui.tasksLoading = false; drawRelated(el, area, ui, ctx); updateMeta(el, area, ui, tab); },
      e => {
        const cached = getCached('tasks');
        if (cached) { ui.tasks = taskList(cached); ui.offline = true; }
        ui.taskErr = e.message || String(e); ui.tasksLoading = false; drawRelated(el, area, ui, ctx);
      });
  }
  loadTab(el, area, tab, ui, ctx);

  return {
    destroy(){
      try { ui.blogView && ui.blogView.destroy && ui.blogView.destroy(); } catch (e) { /* */ }
      release('blogState');
    }
  };
}

function shell(area, tab, ctx){
  const st = areaStatus(area);
  return `
  <div class="ahead">
    <button class="back" type="button" data-back aria-label="뒤로">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
    </button>
    <div class="ttl"><h1>${esc(area.name)}</h1><div class="meta">${esc(area.summary)} · 하위 탭 ${area.tabs.length}개</div></div>
    <span class="badge ${st}" data-area-badge><i></i>${KIND_LABEL[st]}</span>
  </div>
  <div class="tabs" role="tablist" aria-label="${esc(area.name)} 하위 탭">
    ${area.tabs.map(t => `<button class="tab" role="tab" type="button" data-tab="${t.id}" aria-selected="${t.id === tab.id}" aria-controls="panel">${esc(t.name)}</button>`).join('')}
  </div>
  <div class="panel" id="panel" role="tabpanel" aria-label="${esc(tab.name)}">
    <div class="card"><p class="sub">불러오는 중…</p></div>
  </div>
  <section id="rel" class="panel" aria-label="관련 업무 결과"></section>
  <div class="footnote" id="areameta"></div>`;
}

function wireShell(el, area, tab, ui, ctx){
  el.querySelector('[data-back]')?.addEventListener('click', () => {
    if (history.length > 1) history.back();
    else ctx.navigate({ name: 'home' });
  });
  el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.tab;
    if (id === tab.id) return;
    ctx.navigate({ name: 'area', area: area.id, tab: id });
  }));
  el.querySelector('[data-tab][aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function updateMeta(el, area, ui, tab){
  const m = el.querySelector('#areameta');
  if (!m) return;
  const src = tab.kind === 'none' ? '원본 미연동' : `${KIND_LABEL[tab.kind]} · ${tab.src === 'rtdb' ? 'RTDB' : tab.src === 'apps-script' ? 'Apps Script' : '시트'}`;
  const last = ui.tasks.length ? '업무 마지막 갱신 ' + hhmm(Math.max(...ui.tasks.map(t => t.updatedAt || 0))) : '';
  m.innerHTML = `${esc(src)}${last ? ' · ' + esc(last) : ''}<br>원본 단일화 — 화면은 원본 값을 표시만 합니다(합산·환산·추정 없음).`;
}

async function loadTab(el, area, tab, ui, ctx){
  const panel = el.querySelector('#panel');
  if (!panel) return;
  if (tab.provider === 'blogPrep'){ mountBlog(el, area, tab, ui, ctx); return; }
  if (tab.provider === 'schedule'){
    watch('schedule', 'secure/weeklySchedules', {},
      v => { ui.schedule = latestSchedule(v); drawPanel(el, area, tab, ui, ctx); },
      e => { ui.schedErr = e.message || String(e); drawPanel(el, area, tab, ui, ctx); });
    return;
  }
  if (tab.provider === 'reviews' || tab.provider === 'keywords' || tab.provider === 'shorts'){
    await loadDash(el, area, tab, ui, ctx);
    return;
  }
  drawPanel(el, area, tab, ui, ctx);
}

async function loadDash(el, area, tab, ui, ctx){
  if (ui.dash !== undefined && !ui.dashErr){ return; }
  if (ui.dashLoading) return;
  ui.dashLoading = true;
  ui.dashErr = '';
  try {
    ui.dash = await once('dashboard', 'secure/dashboard', 2 * 60 * 1000);
  } catch (e) {
    ui.dashErr = String(e.message || e);
  }
  ui.dashLoading = false;
  drawPanel(el, area, tab, ui, ctx);
}

function retryButton(what){
  return `<div class="btnrow"><button class="btn sm" type="button" data-retry="${what}">다시 시도</button></div>`;
}

function drawPanel(el, area, tab, ui, ctx){
  const panel = el.querySelector('#panel');
  if (!panel) return;
  if (!ctx.user){
    panel.innerHTML = stateBox('denied', { sub: '로그인하면 이 영역이 열립니다.' }) +
      `<div class="btnrow"><button class="btn primary" type="button" data-login>Google 로그인</button></div>`;
    panel.querySelector('[data-login]')?.addEventListener('click', () => document.getElementById('authBtn')?.click());
    return;
  }
  let body = '';
  switch (tab.provider){
    case 'reviews': body = reviewsPanel(ui, tab, ctx); break;
    case 'profit': body = profitPanel(tab, ctx); break;
    case 'keywords': body = keywordsPanel(ui, tab, ctx); break;
    case 'shorts': body = shortsPanel(ui, tab, ctx); break;
    case 'schedule': body = schedulePanel(ui, tab, ctx); break;
    default: body = unlinkedPanel(area, tab, ui, ctx);
  }
  panel.innerHTML = body;
  panel.querySelectorAll('[data-retry]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.retry === 'dash'){ ui.dash = undefined; ui.dashErr = ''; loadDash(el, area, tab, ui, ctx); }
    if (b.dataset.retry === 'schedule'){ ui.schedErr = ''; ui.schedule = undefined; release('schedule'); loadTab(el, area, tab, ui, ctx); }
    if (b.dataset.retry === 'tasks'){ ui.taskErr = ''; ui.tasksLoading = true; drawRelated(el, area, ui, ctx); }
  }));
  updateMeta(el, area, ui, tab);
}

function unlinkedPanel(area, tab, ui, ctx){
  const need = tab.need || '원본 시트';
  return `<div class="card"><h3>${esc(tab.name)}</h3><p class="sub">${esc(area.name)} · ${esc(tab.fields ? Object.keys(tab.fields).join(' · ') : '원본 값만 표시')}</p></div>
    ${stateBox('none', { sub: '이 탭의 원본이 아직 연결되지 않았습니다. 숫자를 추정해 채우지 않습니다.', need })}
    <div class="btnrow"><a class="btn sm ghost" href="${SETTOK}" target="_blank" rel="noopener noreferrer">셋톡에서 연결 요청 ↗</a></div>`;
}

/* 매장 > 순익 — 「비용」 탭은 화면에서 뺐지만 비용 원본은 순익 계산 입력으로 남긴다(내부 연동 유지). */
function profitPanel(tab, ctx){
  const cost = STORE_COST_SOURCE;
  return `<div class="card"><h3>${esc(tab.name)}</h3>
      <p class="sub">매장 · 순익 = 매출 − 비용 · 숫자는 원본 값이 들어와야 표시됩니다</p></div>
    ${stateBox('none', { sub: '순익 원본(정산 시트 「손익」)이 아직 연결되지 않았습니다. 숫자를 추정해 채우지 않습니다.', need: tab.need })}
    <div class="card" data-cost-link>
      <h3>비용 데이터 내부 연동 유지</h3>
      <p class="sub">「비용」 탭은 화면에서만 제거했습니다. 원본(정산 시트 · 「비용」)과 순익 계산 입력은 그대로 남아 있고, 원본 데이터는 삭제하지 않았습니다.</p>
      <ul class="rows" style="margin-top:8px"><li class="row">
        <div class="body"><b>비용 합계</b><p>${esc(cost.need)}</p></div>
        <div class="side"><span class="pill doing">계산 입력</span></div></li></ul>
    </div>
    <div class="btnrow"><a class="btn sm ghost" href="${SETTOK}" target="_blank" rel="noopener noreferrer">셋톡에서 연결 요청 ↗</a></div>`;
}

function reviewsPanel(ui, tab, ctx){
  if (ui.dashLoading) return `<div class="card"><p class="sub">리뷰를 불러오는 중…</p></div>`;
  if (ui.dashErr){
    if (/권한/.test(ui.dashErr)) return stateBox('denied', { sub: '리뷰 원본(/secure/dashboard)은 허용 계정만 읽습니다.' });
    return stateBox('error', { sub: ui.dashErr, need: '/secure/dashboard 리뷰 노드' }) + retryButton('dash');
  }
  const r = reviewsOf(ui.dash);
  if (!r){
    return stateBox('empty', { sub: '대시보드에 리뷰 값이 아직 없습니다(기준 시각 없음).' }) + retryButton('dash');
  }
  const o = r.overall || {};
  const updated = ui.dash && ui.dash.updatedAt ? kstDateTime(Date.parse(ui.dash.updatedAt)) : '';
  const chans = r.channels.map(c => {
    const waiting = c.count === null;
    const avg = c.avg === null ? '—' : Number(c.avg).toFixed(1);
    return `<div class="rv"><div class="n">${esc(c.name)}</div>
      <div class="c">${waiting ? '확인 중' : c.count + '<small>건</small>'}</div>
      <div class="star">${c.avg === null ? '별점 —' : '★ ' + avg}</div>
      <div class="u${c.unanswered ? ' hot' : ''}">${c.unanswered === null ? '미답변 —' : (c.unanswered ? '미답변 ' + c.unanswered : '미답변 없음')}</div>
      ${c.note ? `<div class="u">${esc(c.note)}</div>` : ''}</div>`;
  }).join('');
  return `<div class="card"><h3>매장 리뷰</h3>
      <p class="sub">${esc(r.store || '도미노 금촌점')}${r.dayLabel ? ' · ' + esc(r.dayLabel) : ''} · ${esc(r.source || '실데이터')}</p>
      ${updated ? `<p class="sub" data-updated>기준 ${esc(updated)} · /secure/dashboard</p>` : '<p class="sub">기준 시각 미기록</p>'}
      <div class="rvgrid" style="margin-top:9px">${chans}</div>
      <div class="tile" style="margin-top:9px"><div class="v">${o.avg === null || o.avg === undefined ? '—' : '★ ' + Number(o.avg).toFixed(1)}</div>
        <div class="l">총 평균 별점 ${esc(o.basis || '')}</div></div>
      ${r.avgNote ? `<p class="footnote" style="margin-top:8px">${esc(r.avgNote)}</p>` : ''}
    </div>
    <div class="footnote">리뷰 수·별점은 원본 값 그대로입니다. 화면에서 다시 계산하지 않습니다.</div>`;
}

function keywordsPanel(ui, tab, ctx){
  if (ui.dashLoading) return `<div class="card"><p class="sub">키워드를 불러오는 중…</p></div>`;
  if (ui.dashErr){
    if (/권한/.test(ui.dashErr)) return stateBox('denied', { sub: '/secure/dashboard 는 허용 계정만 읽습니다.' });
    return stateBox('error', { sub: ui.dashErr }) + retryButton('dash');
  }
  const k = keywordsOf(ui.dash);
  if (!k){
    return stateBox('none', { sub: '키워드 원본(대시보드 s05)이 아직 없습니다.', need: '키워드 시트 · 대시보드 s05(키워드챌린지)' });
  }
  if (Array.isArray(k.list)){
    return `<div class="card"><h3>키워드</h3><p class="sub">${k.updatedAt ? '기준 ' + esc(k.updatedAt) : ''}</p>
      <ul class="rows" style="margin-top:8px">${k.list.slice(0, PAGE).map(x => `<li class="row"><div class="body"><b>${esc(x.kw || x.keyword || '')}</b><p>${esc(x.field || '')}</p></div><div class="side">${esc(dash(x.rank))}${x.rank ? '위' : ''}</div></li>`).join('')}</ul></div>`;
  }
  const radar = (k.radar || []).map((r, i) => `<li class="row"><div class="who">${i + 1}</div><div class="body"><b>${esc(r.kw || '')}</b><p>${esc(r.field || '')} · ${esc(r.date || '')}</p></div><div class="side">${esc(dash(r.rank))}${r.rank ? '위' : ''}</div></li>`).join('');
  const topics = (k.topics || []).map(t => `<li class="row"><div class="body"><b>${esc(t.topic || '')}</b><p>${esc(t.n)} / ${esc(t.all)}</p></div></li>`).join('');
  return `<div class="card"><h3>${esc(k.title || '키워드')}</h3><p class="sub">${esc(k.sub || '')}${k.updatedAt ? ' · 기준 ' + esc(k.updatedAt) : ''}</p>
      <div class="tiles" style="margin-top:9px">
        <div class="tile"><div class="v">${esc(dash(k.thisWeek))}</div><div class="l">이번 주 참여 후보</div></div>
        <div class="tile"><div class="v">${esc(dash(k.confirmed))}</div><div class="l">공식 등록 확인</div></div>
        <div class="tile"><div class="v">${esc(dash(k.total))}</div><div class="l">시트 전체 키워드</div></div>
      </div></div>
    ${radar ? `<div class="card"><h3>상위 유지 키워드</h3><ul class="rows" style="margin-top:8px">${radar}</ul></div>` : ''}
    ${topics ? `<div class="card"><h3>주제별</h3><ul class="rows" style="margin-top:8px">${topics}</ul></div>` : ''}
    <div class="footnote">대시보드에 기록된 값만 표시합니다. 순위·키워드를 새로 계산하지 않습니다.</div>`;
}

function shortsPanel(ui, tab, ctx){
  if (ui.dashLoading) return `<div class="card"><p class="sub">숏폼 현황을 불러오는 중…</p></div>`;
  if (ui.dashErr){
    if (/권한/.test(ui.dashErr)) return stateBox('denied', { sub: '/secure/dashboard 는 허용 계정만 읽습니다.' });
    return stateBox('error', { sub: ui.dashErr }) + retryButton('dash');
  }
  const s = shortsOf(ui.dash);
  if (!s){
    return stateBox('empty', { sub: '대시보드에 숏폼 값이 아직 없습니다.' }) + retryButton('dash');
  }
  const mk = v => String(v) === 'O' || String(v) === '✓' ? '<span class="pill done">✓</span>' : '<span class="pill wait">·</span>';
  const rows = s.items.map(it => `<li class="row"><div class="body"><b>${esc(it.no)}편 · ${esc(it.title)}</b></div>
    <div class="side" style="display:flex;gap:3px">${mk(it.video)}${mk(it.audio)}${mk(it.final)}${mk(it.upload)}</div></li>`).join('');
  const sm = s.summary || {};
  return `<div class="card"><h3>${esc(s.series || '숏폼')}</h3>
      <p class="sub">${esc(s.sub || '')}${s.updatedAt ? ' · 기준 ' + esc(s.updatedAt) : ''}</p>
      <div class="wshd" style="margin-top:8px;grid-template-columns:1fr"><span>영상 · 소리 · 완성본 · 업로드</span></div>
      <ul class="rows" style="margin-top:6px">${rows || '<li class="row"><div class="body"><b>항목 없음</b></div></li>'}</ul>
      <div class="tiles" style="margin-top:9px">
        <div class="tile"><div class="v">${esc(dash(sm.video))}</div><div class="l">영상</div></div>
        <div class="tile"><div class="v">${esc(dash(sm.audio))}</div><div class="l">소리 입힌 편</div></div>
        <div class="tile"><div class="v">${esc(dash(sm.final))}</div><div class="l">완성본</div></div>
        <div class="tile"><div class="v">${esc(dash(sm.upload))}</div><div class="l">업로드</div></div>
      </div></div>`;
}

function schedulePanel(ui, tab, ctx){
  if (ui.schedErr){
    if (/권한/.test(ui.schedErr)) return stateBox('denied', { sub: '근무표(/secure/weeklySchedules)는 허용 계정만 읽습니다.' });
    return stateBox('error', { sub: ui.schedErr, need: '/secure/weeklySchedules' }) + retryButton('schedule');
  }
  if (ui.schedule === undefined) return `<div class="card"><p class="sub">근무표를 불러오는 중…</p></div>`;
  const s = ui.schedule;
  if (!s){
    return stateBox('empty', { sub: '등록된 주간 근무표가 없습니다(주 시작일 키 없음).', need: '근무표 등록(주 시작일 · 직원 · 요일별 근무)' }) + retryButton('schedule');
  }
  const today = scheduleTodayIndex(s.week);
  const head = `<div class="wshd"><span>${s.week.slice(5).replace('-', '.')}~${shiftDate(s.week, 6).slice(5).replace('-', '.')}</span>
    <span class="wd">${WEEKDAYS.map((d, i) => `<span style="${i === today ? 'color:var(--dg-700);font-weight:800' : ''}">${d}</span>`).join('')}</span></div>`;
  const chip = v => v === 'O' ? '10-22' : (v === 'R' || v === 'Y') ? '휴' : v === 'G' ? '불가' : (v ? v.slice(0, 5) : '—');
  const rows = s.rows.map(r => `<div class="wsrow"><div class="nm">${esc(r.name)}<small>${esc(r.role)}${r.hours != null ? ' · ' + r.hours + 'h' : ''}</small></div>
    <div class="days">${r.days.map((v, i) => `<span class="d ${shiftClass(v)}" title="${esc(WEEKDAYS[i] + ' · ' + shiftLabel(v))}"${i === today ? ' style="outline:1px solid var(--dg-500)"' : ''}>${esc(chip(v))}</span>`).join('')}</div></div>`).join('');
  const evs = s.events.length ? `<div class="events">${s.events.map(e => `<span>${esc(e)}</span>`).join('')}</div>` : `<p class="footnote" style="margin-top:8px">등록된 행사 없음</p>`;
  const counts = s.counts && s.counts.length ? `<div class="footnote" style="margin-top:8px">출근 인원 · ${s.counts.map(n => esc(n)).join(' · ')}명</div>` : '';
  return `<div class="card"><h3>주간 근무표</h3>
      <p class="sub">${esc(weekLabel(s.week))} · ${s.rows.length}명 · 저장된 주 ${s.weeks}개</p>
      <div class="ws" style="margin-top:9px">${head}${rows}</div>${evs}${counts}
    </div>
    <div class="footnote">표기 · 휴=휴무, 불가=근무 불가, 10-22=10:30–22:00 · 이름은 원본 표기(가림 처리 포함) 그대로이며 화면에서 근무시간을 다시 계산하지 않습니다.</div>`;
}

/* ── 콘텐츠 > 미발행 원고 (기존 blog-prep-view.js 를 지연 로딩으로 이식) ── */
async function mountBlog(el, area, tab, ui, ctx){
  const panel = el.querySelector('#panel');
  if (!panel) return;
  if (!ctx.user){
    drawPanel(el, area, tab, ui, ctx);
    return;
  }
  panel.innerHTML = `<div class="card"><p class="sub">원고 목록을 불러오는 중…</p></div>`;
  try {
    const mod = await import('../../blog-prep-view.js?v=25');
    const host = document.createElement('div');
    host.className = 'bp-host';
    panel.innerHTML = '';
    panel.appendChild(host);
    const view = new mod.BlogPrepView({
      host,
      toast: ctx.toast,
      deps: {
        stateRoot: DB_URL + '/secure/blogPrepState',
        idToken: () => (window.pickleIdToken ? window.pickleIdToken() : Promise.resolve('')),
        who: ctx.user.name || '대표님'
      }
    });
    ui.blogView = view;
    ui.dash = null; /* 대시보드는 이 탭에서 쓰지 않는다 */
    await view.load();
    /* 같은 안내는 blog-prep-view.js 의 노란 안내 박스(.bp-note)가 이미 한다 — 여기서 또 달지 않는다. */
    updateMeta(el, area, ui, tab);
  } catch (e) {
    ui.blogErr = String(e.message || e);
    panel.innerHTML = stateBox('error', { sub: ui.blogErr, need: 'Apps Script Web App 주소(/secure/blogPrepConfig)' }) +
      `<div class="btnrow"><button class="btn sm" type="button" data-blogretry>다시 시도</button></div>`;
    panel.querySelector('[data-blogretry]')?.addEventListener('click', () => mountBlog(el, area, tab, ui, ctx));
  }
}

/* ── 영역 관련 업무 결과 ── */
function drawRelated(el, area, ui, ctx){
  const host = el.querySelector('#rel');
  if (!host) return;
  if (!ctx.user){
    host.innerHTML = '';
    return;
  }
  if (ui.tasksLoading){
    host.innerHTML = `<section class="section"><h2>관련 업무 결과</h2></section><div class="card"><p class="sub">업무를 불러오는 중…</p></div>`;
    return;
  }
  if (ui.taskErr && !ui.tasks.length){
    const off = ui.offline || (typeof navigator !== 'undefined' && navigator.onLine === false);
    host.innerHTML = `<section class="section"><h2>관련 업무 결과</h2></section>` +
      (off ? stateBox('offline', { sub: '저장된 업무가 없습니다 · 연결되면 다시 불러옵니다' })
           : stateBox('error', { sub: ui.taskErr }) + retryButton('tasks'));
    host.querySelector('[data-retry="tasks"]')?.addEventListener('click', () => {
      ui.taskErr = ''; ui.tasksLoading = true; drawRelated(el, area, ui, ctx);
      watch('tasks', 'office/tasks', { orderBy: 'at', limit: TASK_WINDOW.area },
        v => { ui.tasks = taskList(v); ui.tasksLoading = false; drawRelated(el, area, ui, ctx); },
        e => { ui.taskErr = String(e.message || e); ui.tasksLoading = false; drawRelated(el, area, ui, ctx); });
    });
    return;
  }
  const rel = areaTasks(area, ui.tasks);
  const list = [...rel.active, ...rel.done].slice(0, ui.shown);
  if (!list.length){
    host.innerHTML = `<section class="section"><h2>관련 업무 결과</h2><p>${esc(area.name)} 담당·주제 업무</p></section>` +
      stateBox('empty', { sub: `최근 업무 ${ui.tasks.length}건에서 ${area.name} 관련 업무를 찾지 못했습니다.` });
    return;
  }
  const rows = list.map(t => `<li class="row" data-task="${esc(t.id)}">
      <div class="who">${esc((t.owner || '?').slice(0, 1))}</div>
      <div class="body"><b>${esc(t.title)}</b>
        ${t.result || t.note ? `<div class="res">${esc(resultText(t))}</div>` : ''}
        ${t.status !== '완료' && t.progress != null ? `<p>진행 ${t.progress}%</p>` : ''}
      </div>
      <div class="side"><span class="pill ${t.status === '완료' ? 'done' : t.status === '진행중' ? 'doing' : 'wait'}">${esc(t.status)}</span>
        <span>${esc(t.completedAt ? timeAgo(t.completedAt) : t.updatedAt ? timeAgo(t.updatedAt) : '')}</span></div>
    </li>`).join('');
  const more = rel.active.length + rel.done.length > ui.shown
    ? `<button class="btn sm ghost more" type="button" data-more>더 보기 (${Math.min(PAGE, rel.active.length + rel.done.length - ui.shown)}건)</button>` : '';
  host.innerHTML = `<section class="section"><h2>관련 업무 결과</h2><p>${esc(area.name)} 담당·주제 업무 ${rel.active.length + rel.done.length}건</p>
      <span class="right">${esc(ui.tasks.length)}건 중</span></section>
    <div class="card"><ul class="rows">${rows}</ul>${more}</div>
    <div class="footnote">완료 업무는 결과 문장이 있는 것만 표시합니다. 업무 상태는 원본(/office/tasks) 그대로입니다.</div>`;
  host.querySelector('[data-more]')?.addEventListener('click', () => { ui.shown += PAGE; drawRelated(el, area, ui, ctx); });
}
