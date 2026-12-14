/* ─────────────────────────────────────────────────────────────
   views/hr-health.js — 인사 > 보건증
   ─────────────────────────────────────────────────────────────
   v32 · 2026-12-08 대표 지시
   · 근무표(엑셀 S열)를 올리면 직원별 보건증 만료일이 이 탭으로 자동 연동된다.
     원본은 /secure/hr/certificates (이름별 1건). 없으면 근무표 주차에서 그대로 계산한다.
   · 만료까지 30일 이하면 '만료 임박', 이미 지났으면 '재발급 필요' — 배지·강조·상단 안내.
   · 값은 원본 그대로. 만료일이 없으면 '미등록'으로 두고 날짜를 만들지 않는다.
   · v36 — 화면에 보이는 직원 이름은 가운데 * (maskName). 연동 값(/secure/hr/certificates)은 원본 이름 그대로.
   · 2026-12-13 대표님 지시(-mxlwxo7sz32dw) — 화면이 열려 있는 동안 60초마다·탭 복귀 시
     보건증 원본과 근무표를 다시 읽는다(읽기만 함. 값이 같으면 다시 그리지 않음).
     화면을 떠나면 destroy() 가 타이머·리스너를 정리한다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc, maskName } from '../core/format.js';
import { once, invalidate } from '../core/store.js';
import { startAutoSync } from '../core/autosync.js';
import { loadSchedules, todayKst } from './hr-common.js';
import { certificateList, certificateRecords, certWatch, certSummary, certNotice, CERT_SOON_DAYS } from '../hr/certificates.js';

export async function mount(host, ctx){
  if (!ctx.user){ host.innerHTML = stateBox('denied', { sub: '로그인하면 보건증 만료일이 열립니다.' }); return { destroy(){} }; }
  host.innerHTML = '<div class="card"><p class="sub">보건증 만료일을 불러오는 중…</p></div>';

  const S = { loading: true, records: [], source: '', err: '', hasWeeks: false, sig: '' };
  let syncNote = '';            /* 자동 동기화 안내 한 줄 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';

  /**
   * 다시 읽는다. 1) 근무표 업로드로 연동된 원본(/secure/hr/certificates)을 먼저 읽고,
   * 2) 연동 값이 없으면 근무표 주차에서 계산한다(기존 데이터 호환 · 빈 값은 앞 주 값 유지).
   */
  async function load({ quiet = false } = {}){
    if (!quiet){ S.loading = true; }
    else {
      /* 자동 동기화 — 세션 캐시를 비우고 원본을 다시 읽는다 */
      invalidate('hrCertificates'); invalidate('hrSchedules'); invalidate('schedule');
    }
    let records = [], source = '', err = '', hasWeeks = false;
    try {
      const stored = await once('hrCertificates', 'secure/hr/certificates', 60 * 1000);
      records = certificateList(stored);
      if (records.length) source = 'linked';
    } catch (e){ err = e.message || String(e); }
    if (!records.length){
      try {
        const r = await loadSchedules();
        hasWeeks = !!(r.weeks && r.weeks.length);
        records = certificateRecords(r.weeks);
        if (records.length) source = 'derived';
      } catch (e){ if (!err) err = e.message || String(e); }
    }
    /* 자동 동기화의 실패는 화면을 지우지 않는다 — 안내 한 줄로만 알린다 */
    if (quiet && err && !records.length) throw new Error(err);
    S.records = records;
    S.source = source;
    S.err = err;
    S.hasWeeks = hasWeeks;
    S.loading = false;
    const sig = JSON.stringify([S.records, S.source, S.err, S.hasWeeks]);
    const changed = sig !== S.sig;
    S.sig = sig;
    if (!quiet || changed) draw();
    return { changed };
  }

  function draw(){
    if (S.loading){
      host.innerHTML = '<div class="card"><p class="sub">보건증 만료일을 불러오는 중…</p></div>';
      return;
    }
    if (!S.records.length){
      const errorOnly = S.err && !S.hasWeeks;
      host.innerHTML = `<div class="card"><h3>보건증</h3>
        <p class="sub">직원별 만료일은 근무표 업로드(S열 · 보건증 만료일)에서 자동 연동됩니다.</p>
        ${errorOnly ? stateBox('error', { sub: S.err, need: '/secure/hr/certificates · /secure/hr/schedules' })
          : stateBox('none', { sub: '아직 연동된 보건증 만료일이 없습니다.', need: '인사 > 근무표에서 엑셀 근무표 업로드' })}
        <div class="btnrow"><a class="btn sm ghost" href="#/a/people/schedule">근무표로 이동</a>
        <button class="btn sm" type="button" data-retry>다시 시도</button></div>
        <p class="footnote" style="margin-top:6px" data-syncnote>${esc(noteText())}</p></div>`;
      host.querySelector('[data-retry]')?.addEventListener('click', () => load());
      return;
    }

    const list = certWatch(S.records, todayKst());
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
        <div class="hd"><div><h3>보건증</h3><p class="sub">직원 ${s.total}명${weekLabel ? ' · 근무표 ' + esc(weekLabel.slice(5).replace('-', '.')) + ' 기준' : ''} · ${S.source === 'linked' ? '근무표 자동 연동' : '근무표 원본에서 계산'}</p></div>
          <div class="hdacts"><button class="mini-btn" type="button" data-retry>새로고침</button></div></div>
        ${notice.text ? `<p class="certnotice ${notice.tone}" data-cert-notice>${esc(notice.text)}</p>` : ''}
        <div class="tiles" style="margin-top:8px">
          <div class="tile bad"><div class="v">${s.expired}</div><div class="l">재발급 필요</div></div>
          <div class="tile warn"><div class="v">${s.soon}</div><div class="l">만료 임박(${CERT_SOON_DAYS}일 내)</div></div>
          <div class="tile"><div class="v">${s.ok}</div><div class="l">정상</div></div>
          <div class="tile"><div class="v">${s.none}</div><div class="l">미등록</div></div>
        </div>
        <ul class="rows" style="margin-top:9px">${rows}</ul>
        <p class="footnote" data-syncnote>${esc(noteText())}</p>
        <p class="footnote">만료일은 엑셀 근무표 S열 값을 그대로 씁니다. 근무표를 다시 올리면 이 탭에 자동 반영되고, 빈 값은 기존 만료일을 덮어쓰지 않습니다.</p>
        <div class="btnrow"><a class="btn sm ghost" href="#/a/people/schedule">근무표로 이동</a></div>
      </div>`;
    host.querySelector('[data-retry]')?.addEventListener('click', () => load());
  }

  await load();
  /* 화면이 열려 있는 동안 60초마다·탭 복귀 시 다시 읽는다(2026-12-13 지시) */
  sync = startAutoSync(host, () => load({ quiet: true }), {
    onNote: text => { syncNote = text; }
  });
  return { destroy(){ try { if (sync) sync.destroy(); } catch (e) { /* */ } } };
}
