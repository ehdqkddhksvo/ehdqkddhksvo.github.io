/* ─────────────────────────────────────────────────────────────
   views/hr-health.js — 인사 > 보건증
   ─────────────────────────────────────────────────────────────
   근무표 업로드로 들어온 직원별 보건증 만료일을 모아 보여 준다.
   · 값은 /secure/hr/schedules 의 원본 그대로(가장 최근 주 기준).
   · 만료/임박(30일) 배지. 원본이 없으면 '미등록' — 날짜를 만들지 않는다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc } from '../core/format.js';
import { loadSchedules, todayKst } from './hr-common.js';
import { certStatus } from '../hr/schedule-import.js';

export async function mount(host, ctx){
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 보건증 만료일이 열립니다.' }); return { destroy(){} }; }
  host.innerHTML = '<div class="card"><p class="sub">보건증 만료일을 불러오는 중…</p></div>';
  let weeks = [], err = '';
  try {
    const r = await loadSchedules();
    weeks = r.weeks; err = r.err && !weeks.length ? r.err : '';
  } catch (e){ err = e.message || String(e); }

  if (err){
    host.innerHTML = `<div class="card">${stateBox('error', { sub: err, need: '/secure/hr/schedules' })}
      <div class="btnrow"><button class="btn sm" type="button" data-retry>다시 시도</button></div></div>`;
    host.querySelector('[data-retry]')?.addEventListener('click', () => mount(host, ctx));
    return { destroy(){} };
  }
  if (!weeks.length){
    host.innerHTML = `<div class="card"><h3>보건증</h3>
      <p class="sub">직원별 만료일은 근무표 원본의 S열(보건증 만료일)에서 옵니다.</p>
      ${stateBox('none', { sub: '아직 등록된 근무표가 없어 보건증 만료일을 표시할 수 없습니다.', need: '인사 > 근무표에서 엑셀 근무표 업로드' })}
      <div class="btnrow"><a class="btn sm ghost" href="#/a/people/schedule">근무표로 이동</a></div></div>`;
    return { destroy(){} };
  }

  const today = todayKst();
  const latest = weeks[weeks.length - 1];
  const byName = new Map();
  for (const w of weeks) for (const r of w.rows) byName.set(r.name, { ...r, week: w.week });

  const list = [...byName.values()].map(r => ({ ...r, cs: certStatus(r.certExpiry, today) }));
  list.sort((a, b) => {
    const rank = s => s.cs.state === 'expired' ? 0 : s.cs.state === 'soon' ? 1 : s.cs.state === 'none' ? 3 : 2;
    return rank(a) - rank(b) || (a.cs.days == null ? 9999 : a.cs.days) - (b.cs.days == null ? 9999 : b.cs.days);
  });
  const expired = list.filter(x => x.cs.state === 'expired').length;
  const soon = list.filter(x => x.cs.state === 'soon').length;
  const none = list.filter(x => x.cs.state === 'none').length;

  const rows = list.map(r => {
    const cls = r.cs.state;
    const label = cls === 'expired' ? `만료 · ${Math.abs(r.cs.days)}일 지남` : cls === 'soon' ? `임박 · ${r.cs.days === 0 ? '오늘' : r.cs.days + '일 남음'}` : cls === 'none' ? '미등록' : '정상';
    return `<li class="row certrow ${cls}">
      <div class="who">${esc(r.name.slice(0, 1))}</div>
      <div class="body"><b>${esc(r.name)}${r.role ? ' ' + esc(r.role) : ''}</b>
        <p>${esc(r.section || '직원')} · 보건증 ${r.certExpiry ? esc(r.certExpiry) : '만료일 미등록'}</p></div>
      <div class="side"><span class="certb ${cls}">${esc(label)}</span></div>
    </li>`;
  }).join('');

  host.innerHTML = `<div class="card">
      <div class="hd"><div><h3>보건증</h3><p class="sub">${esc(latest.week)} 기준 · 직원 ${list.length}명</p></div></div>
      <div class="tiles" style="margin-top:8px">
        <div class="tile"><div class="v">${expired}</div><div class="l">만료</div></div>
        <div class="tile"><div class="v">${soon}</div><div class="l">임박(30일 내)</div></div>
        <div class="tile"><div class="v">${none}</div><div class="l">미등록</div></div>
      </div>
      <ul class="rows" style="margin-top:9px">${rows}</ul>
      <p class="footnote">만료일은 엑셀 근무표 S열 값을 그대로 씁니다. 근무표를 다시 올리면 빈 값은 기존 만료일을 덮어쓰지 않습니다.</p>
    </div>`;
  return { destroy(){} };
}
