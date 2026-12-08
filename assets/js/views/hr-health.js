/* ─────────────────────────────────────────────────────────────
   views/hr-health.js — 인사 > 보건증
   ─────────────────────────────────────────────────────────────
   v32 · 2026-12-08 대표 지시
   · 근무표(엑셀 S열)를 올리면 직원별 보건증 만료일이 이 탭으로 자동 연동된다.
     원본은 /secure/hr/certificates (이름별 1건). 없으면 근무표 주차에서 그대로 계산한다.
   · 만료까지 30일 이하면 '만료 임박', 이미 지났으면 '재발급 필요' — 배지·강조·상단 안내.
   · 값은 원본 그대로. 만료일이 없으면 '미등록'으로 두고 날짜를 만들지 않는다.
   · v36 — 화면에 보이는 직원 이름은 가운데 * (maskName). 연동 값(/secure/hr/certificates)은 원본 이름 그대로.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc, maskName } from '../core/format.js';
import { once } from '../core/store.js';
import { loadSchedules, todayKst } from './hr-common.js';
import { certificateList, certificateRecords, certWatch, certSummary, certNotice, CERT_SOON_DAYS } from '../hr/certificates.js';

export async function mount(host, ctx){
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 보건증 만료일이 열립니다.' }); return { destroy(){} }; }
  host.innerHTML = '<div class="card"><p class="sub">보건증 만료일을 불러오는 중…</p></div>';

  let records = [], source = '', err = '';
  /* 1) 근무표 업로드로 연동된 원본(/secure/hr/certificates)을 먼저 읽는다. */
  try {
    const stored = await once('hrCertificates', 'secure/hr/certificates', 60 * 1000);
    records = certificateList(stored);
    if (records.length) source = 'linked';
  } catch (e){ err = e.message || String(e); }

  /* 2) 연동 값이 없으면 근무표 주차에서 계산한다(기존 데이터 호환 · 빈 값은 앞 주 값을 유지). */
  let weeks = [];
  if (!records.length){
    try {
      const r = await loadSchedules();
      weeks = r.weeks;
      records = certificateRecords(weeks);
      if (records.length) source = 'derived';
    } catch (e){ if (!err) err = e.message || String(e); }
  }

  if (!records.length){
    const errorOnly = err && !weeks.length;
    host.innerHTML = `<div class="card"><h3>보건증</h3>
      <p class="sub">직원별 만료일은 근무표 업로드(S열 · 보건증 만료일)에서 자동 연동됩니다.</p>
      ${errorOnly ? stateBox('error', { sub: err, need: '/secure/hr/certificates · /secure/hr/schedules' })
        : stateBox('none', { sub: '아직 연동된 보건증 만료일이 없습니다.', need: '인사 > 근무표에서 엑셀 근무표 업로드' })}
      <div class="btnrow"><a class="btn sm ghost" href="#/a/people/schedule">근무표로 이동</a>
      <button class="btn sm" type="button" data-retry>다시 시도</button></div></div>`;
    host.querySelector('[data-retry]')?.addEventListener('click', () => mount(host, ctx));
    return { destroy(){} };
  }

  const list = certWatch(records, todayKst());
  const s = certSummary(list);
  const notice = certNotice(list);
  const weekLabel = list.map(x => x.week).filter(Boolean).sort().pop() || '';

  const rows = list.map(r => {
    const tone = r.tone;
    const badge = tone === 'ok' ? '' : `<span class="certb ${tone}">${esc(r.badge)}${r.detail ? ' · ' + esc(r.detail) : ''}</span>`;
    return `<li class="row certrow ${tone}">
      <div class="who">${esc(maskName(r.name).slice(0, 1))}</div>
      <div class="body"><b>${esc(maskName(r.name))}${r.role ? ' ' + esc(r.role) : ''}</b>
        <p>${esc(r.section || '직원')} · 보건증 ${r.certExpiry ? esc(r.certExpiry) : '만료일 미등록'}${tone === 'expired' || tone === 'soon' ? ' · <b class="certwarn">재발급 후 근무표 S열 갱신 필요</b>' : ''}</p></div>
      <div class="side">${badge || `<span class="certb ok">정상</span>`}</div>
    </li>`;
  }).join('');

  host.innerHTML = `<div class="card">
      <div class="hd"><div><h3>보건증</h3><p class="sub">직원 ${s.total}명${weekLabel ? ' · 근무표 ' + esc(weekLabel.slice(5).replace('-', '.')) + ' 기준' : ''} · ${source === 'linked' ? '근무표 자동 연동' : '근무표 원본에서 계산'}</p></div>
        <div class="hdacts"><button class="mini-btn" type="button" data-retry>새로고침</button></div></div>
      ${notice.text ? `<p class="certnotice ${notice.tone}" data-cert-notice>${esc(notice.text)}</p>` : ''}
      <div class="tiles" style="margin-top:8px">
        <div class="tile bad"><div class="v">${s.expired}</div><div class="l">재발급 필요</div></div>
        <div class="tile warn"><div class="v">${s.soon}</div><div class="l">만료 임박(${CERT_SOON_DAYS}일 내)</div></div>
        <div class="tile"><div class="v">${s.ok}</div><div class="l">정상</div></div>
        <div class="tile"><div class="v">${s.none}</div><div class="l">미등록</div></div>
      </div>
      <ul class="rows" style="margin-top:9px">${rows}</ul>
      <p class="footnote">만료일은 엑셀 근무표 S열 값을 그대로 씁니다. 근무표를 다시 올리면 이 탭에 자동 반영되고, 빈 값은 기존 만료일을 덮어쓰지 않습니다.</p>
      <div class="btnrow"><a class="btn sm ghost" href="#/a/people/schedule">근무표로 이동</a></div>
    </div>`;
  host.querySelector('[data-retry]')?.addEventListener('click', () => mount(host, ctx));
  return { destroy(){} };
}
