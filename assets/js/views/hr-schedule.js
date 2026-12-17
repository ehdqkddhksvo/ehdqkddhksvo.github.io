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
   · 주차별 조회.
   · v33 (2026-12-08 대표 지시) — '✏️ 근무표 수정' 버튼. 편집 모드에서 요일 셀을 직접 고치고
     출근–퇴근 차이로 실근무 합계(일·주)를 즉시 다시 계산해 저장한다.
     저장은 요일 값·합계·출근 인원만 덮어쓰고 보건증 만료일(/secure/hr/certificates)은 건드리지 않는다.
     부릉·대행비·근무자N·장재희 같은 더미·정산 줄은 화면·집계·저장 어디에도 남기지 않는다.
     인쇄·출력 버튼과 인쇄 호출은 2026-12-08 지시로 없앴다('근무표 출력 안 해도 됨').
   · v36 — 직원 이름은 화면 표시 단계에서 가운데를 * 로 가린다(core/format.js maskName).
     제외 판정은 마스킹 전 원본 이름으로 먼저 끝내고(hr/exclusions.js), 엑셀에서 읽은
     원본 이름·저장 값도 그대로 둔다.
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { confirmSheet } from '../ui/sheet.js';
import { esc, maskName, maskNamesIn } from '../core/format.js';
import { securePut } from '../core/secure.js';
import { invalidate } from '../core/store.js';
import { loadSchedules, weekRange, weekEndOf, todayKst, isWorking } from './hr-common.js';
import { certificateRecords, certWatch, certificatePayload, certSummary } from '../hr/certificates.js';
import {
  formatShift, shiftSpan, dayHours, hoursLabel, normalizeShiftValue,
  applyDayEdit, buildEditedRecord, diffRows, totalHours, EDIT_PRESETS
} from '../hr/schedule-edit.js';

const WD = ['월', '화', '수', '목', '금', '토', '일'];
const ACCEPT = '.xls,.xlsx,.xlsm,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12';
const IMG_ACCEPT = 'image/png,image/jpeg,image/webp,image/*';
const MAX_MB = 8;
const IMG_MAX_MB = 12;

export async function mount(host, ctx){
  const S = {
    weeks: [], idx: -1, err: '', loading: true, source: '', busy: '',
    edit: false, draft: null, sel: null, dirty: false, savBusy: false,
    /* v49 — 근무표 사진 OCR */ ocrNote: '', ocrBusy: false
  };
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

  /* v49 — 근무표 사진(이미지) 입력. 고른 파일은 브라우저 안에서만 읽는다 */
  const imgInput = document.createElement('input');
  imgInput.type = 'file';
  imgInput.accept = IMG_ACCEPT;
  imgInput.hidden = true;
  imgInput.setAttribute('aria-label', '근무표 사진 선택');
  host.appendChild(imgInput);
  const attachInputs = () => { host.appendChild(fileInput); host.appendChild(imgInput); };

  const cur = () => S.weeks.length ? S.weeks[Math.max(0, Math.min(S.idx, S.weeks.length - 1))] : null;
  const rowsNow = () => S.edit && Array.isArray(S.draft) ? S.draft : (cur() ? cur().rows : []);
  const canEdit = w => !!w && w.source !== 'legacy';

  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">근무표를 불러오는 중…</p></div>'; attachInputs(); return; }
    if (S.err){
      host.innerHTML = `<div class="card"><div class="hd"><div><h3>주간 근무표</h3></div>${uploadBtn()}</div>
        ${stateBox('error', { sub: S.err, need: '/secure/hr/schedules' })}
        <div class="btnrow"><button class="btn sm" type="button" data-retry>다시 시도</button></div></div>`;
      attachInputs(); wire(); return;
    }
    if (!S.weeks.length){
      host.innerHTML = `<div class="card"><div class="hd"><div><h3>주간 근무표</h3><p class="sub">아직 등록된 주간 근무표가 없습니다</p></div>${uploadBtn()}</div>
        <p class="sub" style="margin-top:8px">엑셀 근무표(.xls·.xlsx·.xlsm)를 올리거나, 근무표 사진(PNG·JPG·WEBP)을 읽어 표로 만들 수 있습니다.</p>
        <p class="footnote" style="margin-top:8px">원본 양식 · 근무 인원 명단/직원/C.S.R/신입 섹션 · A=이름, D~Q=요일별 출근·퇴근, R=시간, S=보건증 만료일</p></div>`;
      attachInputs(); wire(); return;
    }
    const w = cur();
    const rows = rowsNow();
    const editing = S.edit;
    const head = `<div class="wshd"><span>${esc(weekRange(w.week, w.weekEnd))}</span>
      <span class="wd">${WD.map((d, i) => {
        const isToday = w.week === mondayOf(todayKst()) && i === ((new Date(todayKst() + 'T12:00:00Z').getUTCDay() + 6) % 7);
        return `<span${isToday ? ' style="color:var(--dg-700);font-weight:800"' : ''}>${d}</span>`;
      }).join('')}</span><span class="hr">시간</span></div>`;
    const body = rows.map((r, ri) => `<div class="wsrow hrw${editing ? ' ed' : ''}${S.sel && S.sel.r === ri ? ' sel' : ''}">
        <div class="nm">${esc(maskName(r.name))}<small>${esc(r.role || r.section || '')}${r.hours != null ? ' · ' + hoursLabel(r.hours) + 'h' : ''}</small></div>
        <div class="days">${r.days.map((v, i) => dayCell(v, i, ri, editing)).join('')}</div>
        <div class="hr" data-hours="${ri}">${r.hours == null ? '—' : esc(hoursLabel(r.hours))}</div></div>`).join('');
    const counts = `<div class="footnote" style="margin-top:8px">출근 인원 · ${countsNow(rows).map((n, i) => `${WD[i]} ${esc(String(n == null ? '—' : n))}`).join(' · ')}명</div>`;
    const totals = `<div class="footnote" style="margin-top:6px" data-total>실근무 합계 · ${rows.length}명 · 주 ${esc(hoursLabel(totalHours(rows)))}h`
      + (editing ? ` <span class="saved">· 수정 전 ${esc(hoursLabel(totalHours(w.rows)))}h</span>` : '') + '</div>';
    host.innerHTML = `<div class="card hrsch">
        <div class="hd">
          <div><h3>주간 근무표</h3><p class="sub">${esc(weekRange(w.week, w.weekEnd))} · ${rows.length}명 · 저장된 주 ${S.weeks.length}개${w.source === 'legacy' ? ' · 기존 원본' : ''}</p></div>
          <div class="hdacts">${uploadBtn()}</div>
        </div>
        <div class="wknav">
          <button class="navb" type="button" data-prev aria-label="이전 주"${S.idx <= 0 || editing ? ' disabled' : ''}>◀</button>
          ${S.weeks.length > 1 ? `<select data-week aria-label="주차 선택"${editing ? ' disabled' : ''}>${S.weeks.map((x, i) =>
            `<option value="${i}"${i === S.idx ? ' selected' : ''}>${esc(weekRange(x.week, x.weekEnd))}</option>`).join('')}</select>`
            : `<span class="wklbl">${esc(weekRange(w.week, w.weekEnd))}</span>`}
          <button class="navb" type="button" data-next aria-label="다음 주"${S.idx >= S.weeks.length - 1 || editing ? ' disabled' : ''}>▶</button>
        </div>
        ${actionRow(w, editing)}
        ${editing ? `<div class="wsedt${S.sel ? '' : ' hint'}" data-editor>${editorHtml(rows)}</div>` : ''}
        <div class="ws hrws${editing ? ' editing' : ''}" style="margin-top:8px">${head}${body}</div>
        ${w.events.length ? `<div class="events">${w.events.map(e => `<span>${esc(e)}</span>`).join('')}</div>` : ''}
        ${counts}
        ${totals}
        ${w.uploadedAt ? `<p class="footnote" style="margin-top:6px">업로드 ${esc(String(w.uploadedAt).slice(0, 10))}${w.sourceFile ? ' · ' + esc(w.sourceFile) : ''}`
          + `${w.editedAt ? ' · 수정 ' + esc(String(w.editedAt).slice(0, 10)) : ''}</p>` : ''}
      </div>
      <div class="footnote">값은 엑셀 원본 표기 그대로입니다(출근·퇴근 시각은 10.5→10:30 으로만 바꿈). ✏️ 근무표 수정에서 요일을 바꾼 줄만 출근–퇴근 차이로 다시 계산하고, 고치지 않은 줄의 실근무 시간(휴게 차감)은 그대로 둡니다.
        📷 근무표 사진을 끌어다 놓아도 표로 만들 수 있습니다.</div>`;
    attachInputs();
    wire();
  }

  function countsNow(rows){
    return [0, 1, 2, 3, 4, 5, 6].map(i => rows.filter(r => isWorking((r.days || [])[i])).length);
  }

  function uploadBtn(){
    const off = S.busy || S.edit || S.ocrBusy ? ' disabled' : '';
    const photo = S.ocrBusy ? '인식 중…' : '📷 사진';
    return `<button class="mini-btn" type="button" data-ocr${off} title="근무표 사진(PNG·JPG·WEBP)을 읽어 수정 가능한 표로 만듭니다">${photo}</button>
      <button class="mini-btn" type="button" data-upload${S.busy || S.edit ? ' disabled' : ''}>${!S.ocrBusy && S.busy ? esc(S.busy) : '+ 업로드'}</button>`;
  }

  /* 편집 툴바 — 눈에 띄는 '✏️ 근무표 수정' · 편집 중에는 저장/취소 */
  function actionRow(w, editing){
    if (S.edit){
      return `<div class="schacts">
        <button class="mini-btn primary" type="button" data-save${S.savBusy ? ' disabled' : ''}>${S.savBusy ? '저장 중…' : '저장'}</button>
        <button class="mini-btn" type="button" data-cancel${S.savBusy ? ' disabled' : ''}>취소</button>
        <span class="editmode" role="status">편집 중 · 요일 셀을 눌러 근무를 바꾸세요${S.dirty ? ' · 저장하지 않은 변경 있음' : ''}</span>
      </div>`;
    }
    const off = !canEdit(w);
    return `<div class="schacts">
      <button class="mini-btn primary editbtn" type="button" data-edit${off ? ' disabled' : ''}
        title="${off ? '기존 원본(weeklySchedules) 주차는 엑셀을 올린 뒤 수정할 수 있습니다' : '요일별 근무를 직접 고칩니다'}">✏️ 근무표 수정</button>
      ${off ? '<span class="editmode">기존 원본 주차 — 엑셀을 올리면 수정할 수 있습니다</span>' : ''}
      ${S.ocrNote ? `<span class="editmode" data-ocrnote role="status">${esc(S.ocrNote)}</span>` : ''}
    </div>`;
  }

  /* 셀 편집기 — 선택한 요일의 근무를 빠른 선택 또는 출근·퇴근 시각으로 바꾼다 */
  function editorHtml(rows){
    if (!S.sel) return `<span class="wsedt-hint">요일 셀을 누르면 여기에서 근무를 바꿀 수 있습니다 · 출근–퇴근 차이로 시간이 바로 다시 계산됩니다</span>`;
    const r = rows[S.sel.r];
    if (!r) return `<span class="wsedt-hint">요일 셀을 눌러 주세요</span>`;
    const v = String((r.days || [])[S.sel.d] == null ? '' : r.days[S.sel.d]);
    const f = formatShift(v);
    const span = shiftSpan(v);
    const on = val => (v === val || (val === 'O' && span && span.minutes === 690 && v !== 'O') ? ' on' : '');
    return `<div class="wsedt-h"><b>${esc(maskName(r.name))} · ${WD[S.sel.d]}요일</b>
        <span>지금 ${esc(f.text)} · 이 날 실근무 ${esc(hoursLabel(dayHours(v)))}시간</span>
        <button class="echip close" type="button" data-close-editor aria-label="편집기 닫기">닫기</button></div>
      <div class="wsedt-o">
        ${EDIT_PRESETS.map(p => `<button class="echip${on(p.value)}" type="button" data-set="${esc(p.value)}" title="${esc(p.hint)}">${esc(p.label)}</button>`).join('')}
      </div>
      <div class="wsedt-t">
        <label>출근 <input type="time" data-in value="${esc(span ? span.in : '')}" aria-label="출근 시각"></label>
        <label>퇴근 <input type="time" data-out value="${esc(span ? span.out : '')}" aria-label="퇴근 시각"></label>
        <button class="mini2" type="button" data-apply>시각 적용</button>
      </div>`;
  }

  function dayCell(v, i, ri, editing){
    const f = formatShift(v);
    const hrs = dayHours(v);
    const title = `${WD[i]} ${f.text}${hrs ? ' · 실근무 ' + hoursLabel(hrs) + '시간' : ''}`;
    const cls = `d ${f.cls}`.trim();
    if (!editing) return `<span class="${cls}" title="${esc(title)}">${esc(f.main)}${f.sub ? `<small>${esc(f.sub)}</small>` : ''}</span>`;
    return `<button class="${cls} ecell" type="button" data-cell="${ri}:${i}" aria-label="${esc(WD[i] + '요일 근무 수정 · ' + title)}">${esc(f.main)}${f.sub ? `<small>${esc(f.sub)}</small>` : ''}</button>`;
  }

  function mondayOf(dateStr){
    const d = new Date(dateStr + 'T12:00:00Z');
    const back = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - back);
    return d.toISOString().slice(0, 10);
  }

  function wire(){
    host.querySelector('[data-upload]')?.addEventListener('click', () => fileInput.click());
    host.querySelector('[data-ocr]')?.addEventListener('click', () => imgInput.click());
    host.querySelector('[data-retry]')?.addEventListener('click', () => { load(); });
    host.querySelector('[data-prev]')?.addEventListener('click', () => { S.idx = Math.max(0, S.idx - 1); S.sel = null; draw(); });
    host.querySelector('[data-next]')?.addEventListener('click', () => { S.idx = Math.min(S.weeks.length - 1, S.idx + 1); S.sel = null; draw(); });
    host.querySelector('[data-week]')?.addEventListener('change', e => { S.idx = Number(e.target.value) || 0; S.sel = null; draw(); });
    host.querySelector('[data-edit]')?.addEventListener('click', enterEdit);
    host.querySelector('[data-save]')?.addEventListener('click', saveEdit);
    host.querySelector('[data-cancel]')?.addEventListener('click', cancelEdit);
    host.querySelectorAll('[data-cell]').forEach(el => el.addEventListener('click', () => {
      const [r, d] = String(el.dataset.cell || '').split(':').map(Number);
      S.sel = { r, d };
      draw();
      const first = host.querySelector('.wsedt .echip:not(.close)');
      if (first) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (e) { /* */ } }, 20);
    }));
    host.querySelectorAll('[data-set]').forEach(el => el.addEventListener('click', () => applyEdit(el.dataset.set)));
    host.querySelector('[data-apply]')?.addEventListener('click', applyTimes);
    host.querySelector('[data-close-editor]')?.addEventListener('click', () => { S.sel = null; draw(); });
    host.querySelectorAll('.wsedt-t input').forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') applyTimes(); }));
    /* v49 — 사진을 카드에 끌어다 놓아도 근무표로 만든다 */
    const card = host.querySelector('.hrsch') || host.querySelector('.card');
    if (card){
      const hasFiles = e => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
      card.addEventListener('dragover', e => { if (hasFiles(e)){ e.preventDefault(); card.classList.add('ocdrop'); } });
      card.addEventListener('dragleave', () => card.classList.remove('ocdrop'));
      card.addEventListener('drop', e => {
        if (!hasFiles(e)) return;
        e.preventDefault(); card.classList.remove('ocdrop');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (!f) return;
        if (/\.(xls|xlsx|xlsm)$/i.test(f.name)){ ctx.toast('엑셀 근무표는 + 업로드로 올려 주세요'); return; }
        handleImage(f);
      });
    }
  }

  function enterEdit(){
    const w = cur();
    if (!w || !canEdit(w)){ ctx.toast('기존 원본 주차는 엑셀을 올린 뒤에 수정할 수 있습니다', 3200); return; }
    S.edit = true; S.dirty = false; S.sel = null; S.savBusy = false;
    S.draft = w.rows.map(r => Object.assign({}, r, { days: (r.days || []).slice(0, 7) }));
    ctx.setDirty(() => S.edit && S.dirty);
    draw();
    ctx.toast('편집 모드 · 요일 셀을 눌러 근무를 바꾸고 저장을 눌러 주세요', 2600);
  }

  function applyEdit(value){
    if (!S.edit || !S.sel) return;
    const res = applyDayEdit(S.draft, S.sel.r, S.sel.d, String(value));
    if (!res.changed){ S.sel = null; draw(); return; }
    S.draft = res.rows; S.dirty = true; S.sel = null;
    draw();
  }

  function applyTimes(){
    if (!S.edit || !S.sel) return;
    const inEl = host.querySelector('.wsedt-t [data-in]');
    const outEl = host.querySelector('.wsedt-t [data-out]');
    const a = inEl ? inEl.value : '';
    const b = outEl ? outEl.value : '';
    if (!a){ applyEdit(''); return; }                        /* 출근 시각이 비면 휴무 */
    const value = normalizeShiftValue(a + '-' + (b || ''));
    if (value == null || value === ''){ ctx.toast('시각을 읽지 못했습니다 · 10:30 처럼 넣어 주세요', 3000); return; }
    applyEdit(value);
  }

  async function cancelEdit(){
    if (!S.edit) return;
    const back = () => {
      S.edit = false; S.dirty = false; S.sel = null; S.draft = null;
      ctx.setDirty(null); draw();
    };
    if (!S.dirty){ back(); return; }
    confirmSheet({
      title: '수정을 취소할까요?',
      sub: '저장하지 않은 변경은 사라집니다.',
      okLabel: '취소하고 나가기',
      lists: [{ title: '바뀐 내용', text: '저장하지 않으면 근무표에 반영되지 않습니다' }],
      onOk: () => { back(); }
    });
  }

  async function saveEdit(){
    if (!S.edit || S.savBusy) return;
    const w = cur();
    if (!w) return;
    const diff = diffRows(w.rows, S.draft);
    if (!diff.changed.length){
      S.edit = false; S.dirty = false; S.sel = null; S.draft = null; ctx.setDirty(null); draw();
      ctx.toast('바뀐 내용이 없습니다');
      return;
    }
    const certsKept = S.draft.filter(r => r.certExpiry).length;
    const lists = [
      { title: weekRange(w.week, w.weekEnd) + ' · ' + S.draft.length + '명',
        text: `바뀐 직원 ${diff.changed.length}명 · 셀 ${diff.cells}개` },
      { title: '실근무 합계', text: `주 ${hoursLabel(diff.hoursFrom)}h → ${hoursLabel(diff.hoursTo)}h (근무표에 저장되는 시간 기준)` },
      { title: '보건증 만료일', text: `${certsKept}명 값 그대로 유지 · 인사 > 보건증 탭의 연동 값은 건드리지 않습니다` },
      { title: '제외 항목', text: confirmExcluded() }
    ];
    if (diff.changed.some(c => c.added)) lists.push({ title: '직원', text: '새로 추가된 직원이 있습니다' });
    confirmSheet({
      title: '근무표 수정 저장',
      sub: '저장하면 /secure/hr/schedules 에 바로 반영됩니다.',
      okLabel: '저장',
      lists,
      onOk: async ({ errBox }) => {
        S.savBusy = true; draw();
        let prev = null;
        try {
          const { once } = await import('../core/store.js');
          const all = await once('hrSchedules', 'secure/hr/schedules', 0);
          if (all && typeof all === 'object' && all[w.week]) prev = all[w.week];
        } catch (e) { /* 읽지 못하면 지금 값 기준으로 저장한다 */ }
        const record = buildEditedRecord(prev, S.draft, {
          week: w.week, weekEnd: w.weekEnd || weekEndOf(w.week),
          at: new Date().toISOString(), by: ctx.user.email
        });
        try {
          await securePut('hr/schedules/' + w.week, record);
        } catch (e){
          S.savBusy = false; draw();
          errBox.textContent = String(e.message || e).slice(0, 120) || '저장하지 못했습니다';
          throw new Error(errBox.textContent);
        }
        invalidate('hrSchedules');
        S.savBusy = false; S.edit = false; S.dirty = false; S.sel = null; S.draft = null;
        ctx.setDirty(null);
        await load(w.week);
        ctx.toast(`근무표를 저장했습니다 · 실근무 합계 ${hoursLabel(totalHours(record.rows))}h`, 3200);
      }
    });
  }

  function confirmExcluded(){
    return '부릉(배달대행)·대행비·근무자N·장재희 같은 더미 줄은 명단·합계에서 빼 둡니다';
  }

  async function load(keepWeek){
    S.loading = true; S.err = ''; draw();
    try {
      const r = await loadSchedules();
      S.weeks = r.weeks; S.err = r.err && !r.weeks.length ? r.err : ''; S.source = r.source;
      const keep = keepWeek ? S.weeks.findIndex(x => x.week === keepWeek) : -1;
      S.idx = keep >= 0 ? keep : S.weeks.length - 1;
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

  /* ── v49 — 근무표 사진 OCR (무료 · 브라우저 안) ─────────────────
     흐름: 사진 선택/끌어놓기 → 전처리(업스케일·회색조·대비) → Tesseract(kor+eng) →
           파서(hr/schedule-ocr.js) → 수정 가능한 미리보기 시트 → '근무표에 반영' →
           기존 경로 securePut('hr/schedules/{week}') (엑셀 가져오기와 같은 저장 모양). */

  imgInput.addEventListener('change', () => {
    const file = imgInput.files && imgInput.files[0];
    imgInput.value = '';
    if (file) handleImage(file);
  });

  function setOcrNote(note, busy){
    S.ocrNote = String(note || '');
    S.ocrBusy = !!busy;
    S.busy = busy ? String(note || '사진 읽는 중…') : '';
    const el = host.querySelector('[data-ocrnote]');
    if (el) el.textContent = S.ocrNote;
  }

  async function handleImage(file){
    if (!file) return;
    if (S.edit){ ctx.toast('편집 중에는 사진을 읽을 수 없습니다 · 저장 또는 취소를 먼저 눌러 주세요', 3200); return; }
    if (S.ocrBusy){ ctx.toast('이미 사진을 읽고 있습니다'); return; }
    const isImage = /^image\//.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!isImage){ ctx.toast('근무표 사진(PNG·JPG·WEBP)만 읽을 수 있습니다'); return; }
    if (file.size > IMG_MAX_MB * 1048576){ ctx.toast('사진이 너무 큽니다 · ' + (file.size / 1048576).toFixed(1) + 'MB (' + IMG_MAX_MB + 'MB 이하)'); return; }
    await runOcr(file, 'auto');
  }

  async function runOcr(file, mode){
    if (S.ocrBusy) return;
    S.ocrBusy = true;
    setOcrNote('사진 준비 중…', true);
    draw();
    try {
      const [pp, eng] = await Promise.all([
        import('../hr/ocr-preprocess.js'),
        import('../hr/ocr-engine.js')
      ]);
      const pre = await pp.preprocessImage(file, mode);
      const socr = await import('../hr/schedule-ocr.js');
      /* ① 표 사진이면 격자를 찾아 칸마다 읽는다 — 색칠 휴무 칸·[출근|퇴근] 두 칸·워터마크 때문에
            글자만 읽으면 요일이 밀린다. 격자를 못 찾으면 ② 글자 읽기로 되돌아간다. */
      const table = await readTablePhoto(pre, eng, socr);
      let parsed = table.parsed;
      let rawText = table.rawText || '';
      if (!parsed || !(parsed.rows || []).length){
        setOcrNote(pp.planLabel(pre.plan) + ' · 글자 인식 중…', true);
        const payload = await eng.recognize(pre.canvas, {
          onProgress: (p, label) => setOcrNote((label || '읽는 중') + (p ? ' ' + Math.round(p * 100) + '%' : ''), true)
        });
        parsed = socr.parseScheduleOcrPayload(payload, { today: todayKst(), engine: payload.engine });
        rawText = payload.text;
      }
      S.ocrBusy = false; setOcrNote('');
      draw();
      const preview = socr.buildOcrPreview(parsed, {
        rawText, sourceFile: file.name,
        mode: pp.planLabel(pre.plan) + (table.cells ? ` · 표 칸별 ${table.cells}칸` : ''),
        engine: eng.engineLabel()
      });
      const sheetMod = await import('../hr/ocr-sheet.js');
      sheetMod.openOcrSheet({
        preview,
        engineLabel: eng.engineLabel(),
        rawText,
        onRetake: next => runOcr(file, next),
        onApply: (edited, errBox) => saveOcrWeek(file, edited, errBox)
      });
    } catch (e){
      S.ocrBusy = false; setOcrNote('');
      draw();
      ctx.toast('사진을 읽지 못했습니다 · ' + String(e.message || e).slice(0, 90), 4000);
    }
  }

  /* 지금까지 저장된 근무표의 직원 이름 — 사진의 이름을 고칠 때만 쓴다(읽기 전용) */
  async function knownEmployeeNames(){
    try {
      const store = await import('../core/store.js');
      const all = await store.once('hrSchedules', 'secure/hr/schedules', 0);
      const names = [];
      Object.values(all && typeof all === 'object' ? all : {}).forEach(w => {
        if (w && Array.isArray(w.rows)) w.rows.forEach(r => { if (r && r.name) names.push(r.name); });
      });
      return names;
    } catch (e){ return []; }
  }

  /* 표 사진 → 격자(hr/table-grid.js) → 칸별 OCR(ocr-engine.recognizeCells) → 해석(schedule-ocr.parseTableCells)
     실패하거나 표가 아니면 null 을 돌려주고 호출부가 글자 읽기로 되돌아간다. */
  async function readTablePhoto(pre, eng, socr){
    if (eng.mockActive()) return { parsed: null, rawText: '' };
    try {
      const c2d = pre.canvas.getContext('2d', { willReadFrequently: true });
      if (!c2d) return { parsed: null, rawText: '' };
      setOcrNote('표 줄·칸 찾는 중…', true);
      const pixels = c2d.getImageData(0, 0, pre.width, pre.height);
      const tg = await import('../hr/table-grid.js');
      const grid = tg.detectScheduleGrid(pixels);
      if (!grid.ok) return { parsed: null, rawText: '', why: grid.why };
      const plan = tg.annotatePlan(pixels, tg.cellPlan(grid)).filter(c => !c.skip);
      if (!plan.length) return { parsed: null, rawText: '' };
      /* 기존 근무표에 있던 이름 — 한 글자 오인식을 바로잡는 데만 쓴다 */
      const knownNames = await knownEmployeeNames();
      setOcrNote(`${tg.gridLabel(grid)} · 칸 ${plan.length}개 읽는 중…`, true);
      const res = await eng.recognizeCells(pre.canvas, plan, {
        onProgress: (p, label) => setOcrNote(`${tg.gridLabel(grid)} · ${label || '칸 읽는 중'}`, true)
      });
      const cells = plan.map(c => {
        const t = res.texts[c.id] || {};
        return { band: c.band, kind: c.kind, day: c.day, io: c.io, col: c.col, text: t.text || '', conf: t.conf };
      });
      const titleText = (res.texts['title'] || {}).text || '';
      const parsed = socr.parseTableCells({ grid, cells, text: titleText }, { today: todayKst(), engine: eng.engineLabel(), knownNames });
      return { parsed, rawText: socr.tableCellsText({ grid, cells }), cells: cells.length };
    } catch (e){
      return { parsed: null, rawText: '', why: String(e && e.message || e).slice(0, 80) };
    }
  }

  async function saveOcrWeek(file, preview, errBox){
    const [{ mergeWeekUpload }, socr, store] = await Promise.all([
      import('../hr/schedule-import.js'),
      import('../hr/schedule-ocr.js'),
      import('../core/store.js')
    ]);
    const week = preview.week;
    let prev = null;
    try {
      const all = await store.once('hrSchedules', 'secure/hr/schedules', 0);
      if (all && typeof all === 'object' && all[week]) prev = all[week];
    } catch (e) { /* 읽지 못하면 지금 값 기준으로 저장 */ }
    const merged = mergeWeekUpload(socr.previewRecord(preview), prev);
    const record = Object.assign({}, merged.record, {
      uploadedAt: new Date().toISOString(),
      uploadedBy: ctx.user.email,
      sourceFile: file.name,
      sourceSheet: '이미지 OCR'
    });
    try {
      await securePut('hr/schedules/' + record.week, record);
    } catch (e){
      if (errBox) errBox.textContent = '저장하지 못했습니다 · ' + String(e.message || e).slice(0, 90);
      throw new Error('저장 실패');
    }
    invalidate('hrSchedules');
    await load(record.week);
    archiveImage(file, record.week);
    ctx.toast(`근무표에 반영했습니다 · ${weekRange(record.week, record.weekEnd)} · 직원 ${record.rows.length}명 · 주 ${hoursLabel(totalHours(record.rows))}h`, 3600);
  }

  /* 사진 원본은 설정된 Drive 보관소가 있을 때만 함께 보관한다(엑셀과 같은 경로) */
  async function archiveImage(file, week){
    try {
      const { once } = await import('../core/store.js');
      const cfg = await once('driveConfig', 'secure/driveConfig', 5 * 60 * 1000);
      if (!cfg || !cfg.endpoint) return false;
      await postDrive(cfg, file, [week]);
      return true;
    } catch (e){
      ctx.toast('사진 원본 보관은 실패했습니다 · 근무표 값은 저장됨', 3200);
      return false;
    }
  }

  async function previewAndApply(file, parsed, mod){
    const allErrors = [...(parsed.errors || [])];
    const allWarns = [...(parsed.warnings || [])];
    for (const w of parsed.weeks){ allErrors.push(...w.errors); allWarns.push(...w.warnings); }
    /* v36 — 미리보기·오류 문구에 섞인 직원 이름도 가운데를 가린다(원본 값·저장은 그대로). */
    const staff = parsed.weeks.flatMap(w => (w.rows || []).map(r => r && r.name)).filter(Boolean);
    const maskedErrors = allErrors.map(x => maskNamesIn(x, staff));
    const maskedWarns = allWarns.map(x => maskNamesIn(x, staff));
    const rec = mod.recap(parsed);
    const existing = {};
    try {
      const { once } = await import('../core/store.js');
      const cur0 = await once('hrSchedules', 'secure/hr/schedules', 0);
      if (cur0 && typeof cur0 === 'object') Object.assign(existing, cur0);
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
    if (allErrors.length) lists.push({ title: '오류', count: allErrors.length, items: maskedErrors.slice(0, 8), tone: 'err' });
    if (allWarns.length) lists.push({ title: '확인', count: allWarns.length, items: maskedWarns.slice(0, 8), tone: 'warn' });
    lists.push({
      title: '원본 파일 보관',
      text: drive ? '비공개 Drive 에 원본을 함께 보관합니다(/secure/driveConfig 연결됨)'
        : '보관 위치가 설정되지 않아 이번에는 구조화 값만 저장합니다 · /secure/driveConfig 에 Apps Script 주소를 넣으면 원본도 보관합니다'
    });
    if (!parsed.weeks.length){
      ctx.toast('반영할 주간 근무표가 없습니다 · ' + (maskedErrors[0] || '형식을 확인해 주세요'), 3600);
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
     한 번의 PUT 으로 이름별 1건씩 저장한다(여러 주를 합쳐도 빈 값이 앞 주 값을 덮지 않는다).
     v33 — 화면에서 직접 수정한 값은 이 연동을 부르지 않는다(보건증 값 보존). */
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
  return { destroy(){ ctx.setDirty && ctx.setDirty(null); } };
}
