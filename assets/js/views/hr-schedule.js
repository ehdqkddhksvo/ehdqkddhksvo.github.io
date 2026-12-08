/* ─────────────────────────────────────────────────────────────
   views/hr-schedule.js — 인사 > 근무표
   ─────────────────────────────────────────────────────────────
   · 주간 근무표 카드 오른쪽 위에 작은 '+ 업로드' 버튼 하나(터치 44px).
     자동 반영 항목 설명은 상시 두지 않고, 업로드한 뒤 필요한 결과·오류만 보여 준다.
   · 엑셀 파서는 누를 때만 지연 로딩(import) — 첫 화면 용량 예산 밖.
   · 미리보기(주차·직원·오류·경고·변경) 확인 뒤 반영. 같은 주는 교체(중복 없음),
     빈 보건증 만료일은 기존 값을 덮어쓰지 않는다.
   · v32 — 보건증은 근무표 화면에 표시하지 않는다(별도 '인사 > 보건증' 탭).
     대신 업로드할 때 추출한 직원별 만료일을 /secure/hr/certificates 로 자동 연동한다.
   · 원본 파일은 /secure/driveConfig Apps Script 로 비공개 Drive 에 보관(설정 시).
     구조화 값은 /secure/hr/schedules/{week} 에만 저장한다.
   · 주차별 조회 · A4 가로 인쇄.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { confirmSheet } from '../ui/sheet.js';
import { esc } from '../core/format.js';
import { securePut } from '../core/secure.js';
import { invalidate } from '../core/store.js';
import { loadSchedules, weekRange, weekEndOf, todayKst, isWorking } from './hr-common.js';
import { certificateRecords, certWatch, certificatePayload, certSummary } from '../hr/certificates.js';

const WD = ['월', '화', '수', '목', '금', '토', '일'];
const ACCEPT = '.xls,.xlsx,.xlsm,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12';
const MAX_MB = 8;

export async function mount(host, ctx){
  const S = { weeks: [], idx: -1, err: '', loading: true, source: '', busy: '' };
  host.innerHTML = '';
  if (!ctx.user){
    host.innerHTML = stateBox('denied', { sub: '로그인하면 근무표와 업로드가 열립니다.' });
    return { destroy(){} };
  }
  host.innerHTML = '<div class="card"><p class="sub">근무표를 불러오는 중…</p></div>';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = ACCEPT;
  fileInput.hidden = true;
  fileInput.setAttribute('aria-label', '근무표 엑셀 파일 선택');
  host.appendChild(fileInput);

  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">근무표를 불러오는 중…</p></div>'; host.appendChild(fileInput); return; }
    if (S.err){
      host.innerHTML = `<div class="card"><div class="hd"><div><h3>주간 근무표</h3></div>${uploadBtn()}</div>
        ${stateBox('error', { sub: S.err, need: '/secure/hr/schedules' })}
        <div class="btnrow"><button class="btn sm" type="button" data-retry>다시 시도</button></div></div>`;
      host.appendChild(fileInput); wire(); return;
    }
    if (!S.weeks.length){
      host.innerHTML = `<div class="card"><div class="hd"><div><h3>주간 근무표</h3><p class="sub">아직 등록된 주간 근무표가 없습니다</p></div>${uploadBtn()}</div>
        <p class="sub" style="margin-top:8px">엑셀 근무표(.xls·.xlsx·.xlsm)를 올리면 이번 주 명단과 보건증 만료일이 표시됩니다.</p>
        <p class="footnote" style="margin-top:8px">원본 양식 · 근무 인원 명단/직원/C.S.R/신입 섹션 · A=이름, D~Q=요일별 출근·퇴근, R=시간, S=보건증 만료일</p></div>`;
      host.appendChild(fileInput); wire(); return;
    }
    const w = S.weeks[Math.max(0, Math.min(S.idx, S.weeks.length - 1))];
    const head = `<div class="wshd"><span>${esc(weekRange(w.week, w.weekEnd))}</span>
      <span class="wd">${WD.map((d, i) => {
        const isToday = w.week === mondayOf(todayKst()) && i === ((new Date(todayKst() + 'T12:00:00Z').getUTCDay() + 6) % 7);
        return `<span${isToday ? ' style="color:var(--dg-700);font-weight:800"' : ''}>${d}</span>`;
      }).join('')}</span><span class="hr">시간</span></div>`;
    const rows = w.rows.map(r => `<div class="wsrow hrw">
        <div class="nm">${esc(r.name)}<small>${esc(r.role || r.section || '')}${r.hours != null ? ' · ' + r.hours + 'h' : ''}</small></div>
        <div class="days">${r.days.map((v, i) => dayCell(v, i)).join('')}</div>
        <div class="hr">${r.hours == null ? '—' : esc(String(r.hours))}</div></div>`).join('');
    const counts = `<div class="footnote" style="margin-top:8px">출근 인원 · ${w.counts.map((n, i) => `${WD[i]} ${esc(String(n == null ? '—' : n))}`).join(' · ')}명</div>`;
    host.innerHTML = `<div class="card hrsch">
        <div class="hd">
          <div><h3>주간 근무표</h3><p class="sub">${esc(weekRange(w.week, w.weekEnd))} · ${w.rows.length}명 · 저장된 주 ${S.weeks.length}개${w.source === 'legacy' ? ' · 기존 원본' : ''}</p></div>
          <div class="hdacts">${uploadBtn()}</div>
        </div>
        <div class="wknav">
          <button class="navb" type="button" data-prev aria-label="이전 주"${S.idx <= 0 ? ' disabled' : ''}>◀</button>
          ${S.weeks.length > 1 ? `<select data-week aria-label="주차 선택">${S.weeks.map((x, i) =>
            `<option value="${i}"${i === S.idx ? ' selected' : ''}>${esc(weekRange(x.week, x.weekEnd))}</option>`).join('')}</select>`
            : `<span class="wklbl">${esc(weekRange(w.week, w.weekEnd))}</span>`}
          <button class="navb" type="button" data-next aria-label="다음 주"${S.idx >= S.weeks.length - 1 ? ' disabled' : ''}>▶</button>
          <button class="mini2" type="button" data-print>인쇄</button>
        </div>
        <div class="ws hrws" style="margin-top:8px">${head}${rows}</div>
        ${w.events.length ? `<div class="events">${w.events.map(e => `<span>${esc(e)}</span>`).join('')}</div>` : ''}
        ${counts}
        ${w.uploadedAt ? `<p class="footnote" style="margin-top:6px">업로드 ${esc(String(w.uploadedAt).slice(0, 10))}${w.sourceFile ? ' · ' + esc(w.sourceFile) : ''}</p>` : ''}
      </div>
      <div class="footnote">값은 엑셀 원본 표기 그대로입니다(출근·퇴근 시각은 10.5→10:30 으로만 바꿈). 화면에서 근무시간을 다시 계산하지 않습니다.</div>`;
    host.appendChild(fileInput);
    wire();
  }

  function uploadBtn(){
    return `<button class="mini-btn" type="button" data-upload${S.busy ? ' disabled' : ''}>${S.busy ? esc(S.busy) : '+ 업로드'}</button>`;
  }
  function dayCell(v, i){
    if (!v) return `<span class="d offday" title="${WD[i]} 휴무">·</span>`;
    if (v === 'O') return `<span class="d work" title="${WD[i]} 10:30–22:00">10:30<small>22:00</small></span>`;
    if (v === 'R' || v === 'Y') return `<span class="d off" title="${WD[i]} 휴무">휴</span>`;
    if (v === 'G') return `<span class="d no" title="${WD[i]} 근무 불가">불가</span>`;
    const m = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(v);
    if (m) return `<span class="d work" title="${WD[i]} ${m[1]}–${m[2]}">${m[1]}<small>${m[2]}</small></span>`;
    const one = /^(\d{2}:\d{2})-?$/.exec(v);
    if (one) return `<span class="d no" title="${WD[i]} ${one[1]} — 퇴근 미기록">${one[1]}</span>`;
    return `<span class="d">${esc(String(v).slice(0, 6))}</span>`;
  }
  function shortDate(d){ return String(d).slice(2).replace(/-/g, '.'); }  function mondayOf(dateStr){
    const d = new Date(dateStr + 'T12:00:00Z');
    const back = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - back);
    return d.toISOString().slice(0, 10);
  }

  function wire(){
    host.querySelector('[data-upload]')?.addEventListener('click', () => fileInput.click());
    host.querySelector('[data-retry]')?.addEventListener('click', () => { load(); });
    host.querySelector('[data-prev]')?.addEventListener('click', () => { S.idx = Math.max(0, S.idx - 1); draw(); });
    host.querySelector('[data-next]')?.addEventListener('click', () => { S.idx = Math.min(S.weeks.length - 1, S.idx + 1); draw(); });
    host.querySelector('[data-week]')?.addEventListener('change', e => { S.idx = Number(e.target.value) || 0; draw(); });
    host.querySelector('[data-print]')?.addEventListener('click', doPrint);
  }
  function doPrint(){
    document.body.classList.add('print-hr');
    try { window.print(); } finally { setTimeout(() => document.body.classList.remove('print-hr'), 800); }
  }

  async function load(){
    S.loading = true; S.err = ''; draw();
    try {
      const r = await loadSchedules();
      S.weeks = r.weeks; S.err = r.err && !r.weeks.length ? r.err : ''; S.source = r.source;
      S.idx = S.weeks.length - 1;
    } catch (e){ S.err = e.message || String(e); S.weeks = []; }
    S.loading = false; draw();
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (!/\.(xls|xlsx|xlsm)$/i.test(file.name)){ ctx.toast('엑셀 파일(.xls·.xlsx·.xlsm)만 올릴 수 있습니다'); return; }
    if (file.size > MAX_MB * 1024 * 1024){ ctx.toast('파일이 너무 큽니다 · ' + (file.size / 1048576).toFixed(1) + 'MB (8MB 이하)'); return; }
    S.busy = '읽는 중…'; draw();
    try {
      const [{ readWorkbookFile }, mod] = await Promise.all([
        import('../hr/xlsx.js'),
        import('../hr/schedule-import.js')
      ]);
      const wb = await readWorkbookFile(file);
      const parsed = mod.parseScheduleWorkbook(wb.sheets);
      S.busy = ''; draw();
      await previewAndApply(file, parsed, mod);
    } catch (e){
      S.busy = ''; draw();
      ctx.toast('파일을 읽지 못했습니다 · ' + String(e.message || e).slice(0, 80), 3600);
    }
  });

  async function previewAndApply(file, parsed, mod){
    const allErrors = [...(parsed.errors || [])];
    const allWarns = [...(parsed.warnings || [])];
    for (const w of parsed.weeks){ allErrors.push(...w.errors); allWarns.push(...w.warnings); }
    const rec = mod.recap(parsed);
    const existing = {};
    try {
      const { once } = await import('../core/store.js');
      const cur = await once('hrSchedules', 'secure/hr/schedules', 0);
      if (cur && typeof cur === 'object') Object.assign(existing, cur);
    } catch (e) { /* 권한이 없으면 기존 값 확인 생략 */ }
    let drive = null;
    try {
      const { once } = await import('../core/store.js');
      const cfg = await once('driveConfig', 'secure/driveConfig', 5 * 60 * 1000);
      drive = cfg && cfg.endpoint ? cfg : null;
    } catch (e) { drive = null; }

    const lists = [];
    lists.push({
      title: '읽은 내용',
      text: `${file.name} · 근무표 시트 ${parsed.weeks.length}개 · ${rec.weeks}주 · 직원 ${rec.employees}명`
        + (parsed.ignoredSheets.length ? ` · 보조 시트 ${parsed.ignoredSheets.length}개는 건너뜀` : '')
    });
    for (const w of parsed.weeks){
      const prev = existing[w.week];
      const m = mod.mergeWeekUpload(w, prev);
      const bits = [];
      if (!prev) bits.push('새 주차');
      else {
        if (m.diff.added.length) bits.push('추가 ' + m.diff.added.length + '명');
        if (m.diff.updated.length) bits.push('변경 ' + m.diff.updated.length + '명');
        bits.push('기존 주차 교체(중복 없음)');
      }
      if (m.diff.certKept.length) bits.push('빈 보건증 만료일 ' + m.diff.certKept.length + '명 기존 값 유지');
      if (m.diff.missing.length) bits.push('새 파일에 없는 ' + m.diff.missing.length + '명은 기존 행 유지');
      lists.push({ title: weekRange(w.week, w.weekEnd) + ' · ' + w.rows.length + '명', text: bits.join(' · ') });
    }
    /* v32 — 보건증은 근무표 화면에 나열하지 않고, 인사 > 보건증 탭 자동 연동 결과만 한 줄로 알린다. */
    lists.push({
      title: '보건증 자동 연동',
      text: `보건증 만료일 → 인사 > 보건증 탭에 반영합니다`
        + ` · 재발급 필요 ${rec.expired.length}명 · 만료 임박(30일 내) ${rec.soon.length}명`
        + (rec.expired.length || rec.soon.length ? ' — 반영 뒤 보건증 탭에서 강조 표시됩니다' : '')
    });
    if (allErrors.length) lists.push({ title: '오류', count: allErrors.length, items: allErrors.slice(0, 8), tone: 'err' });
    if (allWarns.length) lists.push({ title: '확인', count: allWarns.length, items: allWarns.slice(0, 8), tone: 'warn' });
    lists.push({
      title: '원본 파일 보관',
      text: drive ? '비공개 Drive 에 원본을 함께 보관합니다(/secure/driveConfig 연결됨)'
        : '보관 위치가 설정되지 않아 이번에는 구조화 값만 저장합니다 · /secure/driveConfig 에 Apps Script 주소를 넣으면 원본도 보관합니다'
    });
    if (!parsed.weeks.length){
      ctx.toast('반영할 주간 근무표가 없습니다 · ' + (allErrors[0] || '형식을 확인해 주세요'), 3600);
      return;
    }
    confirmSheet({
      title: allErrors.length ? '미리보기 · 오류 확인' : '미리보기 · 반영 확인',
      sub: allErrors.length ? '오류가 있는 주차도 반영할 수 있지만, 값이 비어 있을 수 있습니다.' : '확인을 누르면 근무표에 반영합니다.',
      okLabel: '반영',
      lists,
      onOk: async ({ errBox }) => {
        const saved = [], failed = [];
        for (const w of parsed.weeks){
          const m = mod.mergeWeekUpload(w, existing[w.week]);
          const record = Object.assign({}, m.record, {
            uploadedAt: new Date().toISOString(),
            uploadedBy: ctx.user.email,
            sourceFile: file.name
          });
          try {
            await securePut('hr/schedules/' + record.week, record);
            saved.push(w);
          } catch (e){
            failed.push(weekRange(w.week, w.weekEnd) + ' — ' + String(e.message || e).slice(0, 60));
          }
        }
        if (failed.length){
          errBox.textContent = (saved.length ? saved.length + '주는 저장했습니다. ' : '') + failed.join(' / ');
          throw new Error(errBox.textContent);
        }
        if (drive){
          try { await postDrive(drive, file, parsed.weeks.map(w => w.week)); }
          catch (e){ ctx.toast('원본 보관은 실패했습니다 · 구조화 값은 저장됨', 3200); }
        }
        invalidate('hrSchedules');
        await load();
        const linked = await syncCertificates();
        ctx.toast(`${saved.length}주 근무표를 반영했습니다 · 직원 ${rec.employees}명`
          + (linked ? ` · 보건증 ${linked.total}명 연동` : ' · 보건증 연동은 실패'), 3000);
      }
    });
  }

  /* v32 — 근무표의 직원별 보건증 만료일을 /secure/hr/certificates 로 자동 연동.
     한 번의 PUT 으로 이름별 1건씩 저장한다(여러 주를 합쳐도 빈 값이 앞 주 값을 덮지 않는다). */
  async function syncCertificates(){
    try {
      const list = certWatch(certificateRecords(S.weeks), todayKst());
      await securePut('hr/certificates', certificatePayload(list, { source: 'hr-schedule' }));
      invalidate('hrCertificates');
      return certSummary(list);
    } catch (e){
      ctx.toast('보건증 연동 저장은 실패했습니다 · 근무표는 저장됨 (' + String(e.message || e).slice(0, 50) + ')', 3600);
      return null;
    }
  }

  async function postDrive(cfg, file, weekKeys){
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < buf.length; i += step) bin += String.fromCharCode.apply(null, buf.subarray(i, i + step));
    const body = JSON.stringify({
      action: 'uploadHrSchedule',
      key: cfg.key || '',
      filename: file.name,
      mimeType: file.type || '',
      size: file.size,
      weekKeys,
      uploadedBy: ctx.user.email,
      uploadedAt: new Date().toISOString(),
      base64: btoa(bin)
    });
    const r = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    if (!r.ok) throw new Error('Drive 보관 실패(' + r.status + ')');
    let j = null;
    try { j = await r.json(); } catch (e) { /* */ }
    if (j && j.ok === false) throw new Error(j.error || 'Drive 보관 실패');
    return j;
  }

  await load();
  return { destroy(){ document.body.classList.remove('print-hr'); } };
}
