/* ─────────────────────────────────────────────────────────────
   views/area.js — 영역 화면: 하위 탭 + 실제 데이터 + 업무 4상태 한 줄 요약
   · 모든 탭은 #/a/{영역}/{탭} 해시로 열린다(뒤로가기·새로고침 복원).
   · 데이터는 탭에 들어갈 때만 읽고, 화면을 떠나면 store 가 off() 한다.
   · 원본이 없는 탭은 숫자를 만들지 않고 '미연동 + 필요한 연동'을 보여준다.
   · '관련 업무 결과' 큰 카드는 여섯 관리센터 모두에서 없앴다(2026-12-07 대표 지시).
     대신 대기중·진행중·보류·완료 건수만 한 줄로 두고, 상세 목록은 상태 칩을 눌렀을 때만
     최근 3건부터 조회·표시한다(담당자·긴 설명 상시 표시 없음, 상시 구독 없음).
   ───────────────────────────────────────────────────────────── */
import { watch, release, once } from '../core/store.js';
import { DB_URL } from '../core/fb.js';
import { TASK_WINDOW, TASK_STATUSES, STATUS_LABEL, taskStatusCounts, tasksByStatus, taskLine, latestSchedule, reviewsOf, keywordsOf, shortsOf, weekLabel, shiftLabel, shiftClass, scheduleTodayIndex } from '../data/office.js';
import { areaOf, tabOf, areaStatus, KIND_LABEL, SETTOK, STORE_COST_SOURCE } from '../data/sources.js';
import { stateBox } from '../ui/state.js';
import { esc, kstDateTime, WEEKDAYS, shiftDate, dash } from '../core/format.js';

const PROVIDERS = new Set(['reviews', 'schedule', 'keywords', 'shorts', 'blogPrep']);
const PAGE = 20;
const TASK_PAGE = 3;   /* 업무 상세 목록 — 최초 3건, '더 보기'마다 3건 */

export async function mount(el, ctx){
  const area = areaOf(ctx.route.area);
  if (!area){ ctx.navigate({ name: 'home' }, { replace: true }); return { destroy(){} }; }
  const tab = tabOf(area.id, ctx.route.tab) || area.tabs[0];
  if (ctx.route.tab && ctx.route.tab !== tab.id){
    history.replaceState(null, '', '#/a/' + area.id + '/' + tab.id);
  }

  const ui = {
    /* 업무는 실시간 구독하지 않는다 — 진입 시 상태 건수 1회 집계, 상세는 칩 클릭 시 1회 조회 */
    summary: null, summaryErr: '', summaryLoading: !!ctx.user,
    detail: { status: '', items: [], raw: undefined, basis: 0, shown: TASK_PAGE, loading: false, err: '', fetched: false },
    dash: undefined, dashErr: '', dashLoading: false,   /* undefined=아직, null=없음 */
    schedule: undefined, schedErr: '',
    blogView: null, blogErr: '', retry: 0
  };

  el.innerHTML = shell(area, tab, ctx);
  wireShell(el, area, tab, ui, ctx);
  drawSummary(el, area, ui, ctx);

  if (ctx.user) loadSummary(el, area, ui, ctx);
  if (tab.module){
    /* 인사·개인 화면은 각자 모듈(지연 로딩)이 패널을 그린다 — 첫 화면 용량 예산 밖 */
    mountModule(el, area, tab, ui, ctx);
  } else {
    drawPanel(el, area, tab, ui, ctx);
    loadTab(el, area, tab, ui, ctx);
  }

  return {
    destroy(){
      try { ui.blogView && ui.blogView.destroy && ui.blogView.destroy(); } catch (e) { /* */ }
      try { ui.moduleView && ui.moduleView.destroy && ui.moduleView.destroy(); } catch (e) { /* */ }
      release('blogState');
    }
  };
}

/* 탭별 모듈(근무표·연차·상여·보건증·개인·만다라트) — 필요할 때만 import 한다 */
async function mountModule(el, area, tab, ui, ctx){
  const panel = el.querySelector('#panel');
  if (!panel) return;
  if (!ctx.user){
    drawPanel(el, area, tab, ui, ctx);
    return;
  }
  panel.innerHTML = '<div class="card"><p class="sub">불러오는 중…</p></div>';
  const host = document.createElement('div');
  host.className = 'modhost';
  try {
    const mod = await import('./' + tab.module + '.js?v=' + (ctx.appVersion || '28'));
    panel.innerHTML = '';
    panel.appendChild(host);
    ui.moduleView = await mod.mount(host, ctx, area, tab);
    updateMeta(el, area, ui, tab);
  } catch (e){
    panel.innerHTML = stateBox('error', { sub: '화면을 불러오지 못했습니다 · ' + String(e.message || e), need: tab.need });
  }
}

function shell(area, tab, ctx){
  const st = areaStatus(area);
  return `
  <div class="ahead">
    <div class="ttl"><h1>${esc(area.name)}</h1><div class="meta">${esc(area.summary)} · 하위 탭 ${area.tabs.length}개</div></div>
    <span class="badge ${st}" data-area-badge><i></i>${KIND_LABEL[st]}</span>
  </div>
  <div class="tabs" role="tablist" aria-label="${esc(area.name)} 하위 탭">
    ${area.tabs.map(t => `<button class="tab" role="tab" type="button" data-tab="${t.id}" aria-selected="${t.id === tab.id}" aria-controls="panel">${esc(t.name)}</button>`).join('')}
  </div>
  <div class="panel" id="panel" role="tabpanel" aria-label="${esc(tab.name)}">
    <div class="card"><p class="sub">불러오는 중…</p></div>
  </div>
  <section id="rel" aria-label="업무 요약"></section>
  <div class="footnote" id="areameta"></div>`;
}

function wireShell(el, area, tab, ui, ctx){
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
  m.innerHTML = `${esc(src)}<br>원본 단일화 — 화면은 원본 값을 표시만 합니다(합산·환산·추정 없음).`;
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
  }));
  updateMeta(el, area, ui, tab);
}

function unlinkedPanel(area, tab, ui, ctx){
  const need = tab.need || '원본 시트';
  return `<div class="card"><h3>${esc(tab.name)}</h3><p class="sub">${esc(area.name)} · ${esc(tab.fields ? Object.keys(tab.fields).join(' · ') : '원본 값만 표시')}</p></div>
    ${stateBox('none', { sub: '이 탭의 원본이 아직 연결되지 않았습니다. 숫자를 추정해 채우지 않습니다.', need })}
    <div class="btnrow"><a class="btn sm ghost" href="${SETTOK}" target="_blank" rel="noopener noreferrer">셋톡에서 연결 요청 ↗</a></div>`;
}

/* 매장 > 순익 — 「비용」 탭은 화면에서 뺐지만 비용 원본은 순익 계산 입력으로 남긴다(내부 연동 유지).
   실제 화면은 views/store-profit.js 모듈(지연 로딩)이 그린다. 이 함수는 모듈이 없을 때의 폴백 문구다. */
function profitPanel(tab, ctx){
  const cost = STORE_COST_SOURCE;
  return `<div class="card"><h3>${esc(tab.name)}</h3>
      <p class="sub">매장 · 순익 = 매출 − 비용 · 2026 손익계산파일(금촌점) 월별 시트에서 읽습니다</p></div>
    ${stateBox('none', { sub: '손익 화면 모듈을 불러오지 않았습니다. 숫자를 추정해 채우지 않습니다.', need: tab.need })}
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
    const mod = await import('../../blog-prep-view.js?v=29');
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

/* ── 업무 요약: 4개 상태 건수 한 줄 + 클릭 시에만 상세 ──
   큰 업무 카드·담당자·긴 설명은 두지 않는다(2026-12-07 대표 지시).
   진입 시에는 상태 건수 집계를 위한 1회 조회만 있고(실시간 구독 없음),
   상태 칩을 처음 누를 때 상세 목록을 1회 조회한다. */
function drawSummary(el, area, ui, ctx){
  const host = el.querySelector('#rel');
  if (!host) return;
  if (!ctx.user){ host.innerHTML = ''; return; }
  if (ui.summaryLoading && !ui.summary){
    host.innerHTML = '<p class="tsum-load">업무 요약을 불러오는 중…</p>';
    return;
  }
  if (ui.summaryErr && !ui.summary){
    host.innerHTML = `<div class="tsum"><span class="lbl">업무</span><span class="tsum-err">요약을 불러오지 못했습니다 · ${esc(ui.summaryErr)}</span>
      <button class="btn sm ghost" type="button" data-sumretry>다시 시도</button></div>`;
    host.querySelector('[data-sumretry]')?.addEventListener('click', () => loadSummary(el, area, ui, ctx));
    return;
  }
  const s = ui.summary || { counts: {}, basis: 0, total: 0 };
  const d = ui.detail;
  const chips = TASK_STATUSES.map(st => {
    const open = d.status === st;
    return `<button class="tstat${open ? ' on' : ''}" type="button" data-status="${st}"
      aria-expanded="${open ? 'true' : 'false'}" aria-controls="tdetail">${STATUS_LABEL[st]} <b>${s.counts[st] || 0}</b></button>`;
  }).join('');
  let detail = '';
  if (d.status){
    if (d.loading){
      detail = '<p class="sub">불러오는 중…</p>';
    } else if (d.err){
      detail = stateBox('error', { sub: d.err }) +
        '<div class="btnrow"><button class="btn sm" type="button" data-detailretry>다시 시도</button></div>';
    } else if (!d.items.length){
      detail = stateBox('empty', { sub: `${STATUS_LABEL[d.status]} 상태의 ${area.name} 업무가 없습니다.` });
    } else {
      const rows = d.items.slice(0, d.shown).map(t => {
        const L = taskLine(t);
        return `<div class="work"><span class="b"><b>${esc(L.title)}</b>${
          L.result ? `<span class="r">${esc(L.result)}</span>` : ''}</span><span class="when">${esc(L.date)}</span></div>`;
      }).join('');
      const rest = d.items.length - d.shown;
      const more = rest > 0
        ? `<button class="btn sm ghost more" type="button" data-more>더 보기 (${Math.min(TASK_PAGE, rest)}건)</button>` : '';
      detail = `<div class="worklist">${rows}</div>${more}
        <p class="footnote">${STATUS_LABEL[d.status]} · 최근 업무 ${esc(String(d.basis))}건에서 ${d.items.length}건 · 업무 원본(/office/tasks) 그대로</p>`;
    }
  }
  host.innerHTML = `<div class="tsum"><span class="lbl">업무</span><div class="tstats">${chips}</div>${
    s.basis ? `<span class="basis">최근 ${s.basis}건 기준</span>` : ''}</div>
    <div class="tdetail" id="tdetail"${d.status ? '' : ' hidden'}>${detail}</div>`;
  wireSummary(host, el, area, ui, ctx);
}

function wireSummary(host, el, area, ui, ctx){
  host.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => {
    openStatus(el, area, ui, ctx, b.dataset.status);
  }));
  host.querySelector('[data-more]')?.addEventListener('click', () => {
    ui.detail.shown += TASK_PAGE;
    drawSummary(el, area, ui, ctx);
  });
  host.querySelector('[data-detailretry]')?.addEventListener('click', () => {
    ui.detail.fetched = false; ui.detail.raw = undefined; ui.detail.err = '';
    openStatus(el, area, ui, ctx, ui.detail.status);
  });
}

async function loadSummary(el, area, ui, ctx){
  ui.summaryLoading = true;
  ui.summaryErr = '';
  drawSummary(el, area, ui, ctx);
  try {
    const v = await once('tasksSummary', 'office/tasks', 60 * 1000, { orderBy: 'at', limit: TASK_WINDOW.summary });
    ui.summary = taskStatusCounts(area, v);
  } catch (e){
    ui.summaryErr = e.message || String(e);
  }
  ui.summaryLoading = false;
  drawSummary(el, area, ui, ctx);
}

async function openStatus(el, area, ui, ctx, status){
  const d = ui.detail;
  if (d.status === status){          /* 같은 칩을 다시 누르면 접는다 */
    d.status = ''; d.items = []; d.shown = TASK_PAGE; d.err = '';
    drawSummary(el, area, ui, ctx);
    return;
  }
  d.status = status;
  d.items = [];
  d.shown = TASK_PAGE;
  d.err = '';
  if (!d.fetched){
    d.loading = true;
    drawSummary(el, area, ui, ctx);
    try {
      d.raw = await once('tasksDetail', 'office/tasks', 60 * 1000, { orderBy: 'at', limit: TASK_WINDOW.detail });
      d.fetched = true;
      d.basis = d.raw && typeof d.raw === 'object' ? Object.keys(d.raw).length : 0;
    } catch (e){
      d.err = e.message || String(e);
    }
    d.loading = false;
  }
  d.items = d.raw !== undefined && d.raw !== null ? tasksByStatus(area, d.raw, status) : [];
  drawSummary(el, area, ui, ctx);
}
