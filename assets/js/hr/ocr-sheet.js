/* ─────────────────────────────────────────────────────────────
   hr/ocr-sheet.js — 근무표 사진 인식 결과 미리보기 시트 (수정 가능한 표)
   ─────────────────────────────────────────────────────────────
   v49 · OCR 결과를 바로 저장하지 않는다. 사람이 확인·수정한 뒤 '근무표에 반영'을 눌러야 저장된다.
   · 칸(요일)은 그대로 고칠 수 있고, 출근–퇴근 차이로 실근무 시간이 즉시 다시 계산된다.
   · 이름은 화면에서 가운데를 * 로 가린다(v36 규칙). ✏️ 를 누른 줄만 원본 이름을 보여 주고 고친다.
   · OCR 원문·인식 신뢰도·경고를 함께 보여 준다. 사진은 서버로 보내지 않는다(브라우저 안에서만).
   · 저장은 호출부(views/hr-schedule.js)가 기존 경로(/secure/hr/schedules/{week})로 한다.
   ───────────────────────────────────────────────────────────── */
import { esc, maskName } from '../core/format.js';
import { hoursLabel } from './schedule-edit.js';
import {
  DAY_CHARS, OCR_LOW_CONF,
  editPreviewCell, editPreviewName, addPreviewRow, removePreviewRow, setPreviewWeek,
  validatePreview, previewSummary
} from './schedule-ocr.js';
import { PREPROCESS_MODES } from './ocr-preprocess.js';

/* 저장 형식 → 사람이 읽는 표기 */
function cellText(v){
  const s = String(v == null ? '' : v);
  if (s === 'R') return '휴';
  if (s === 'G') return '불가';
  return s;
}
/* 보건증 만료일 '2027-08-24' → '27.08.24' (표에 적힌 모양) */
function shortDate(iso){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? m[1].slice(2) + '.' + m[2] + '.' + m[3] : '';
}
/* 시간 칸 — 저장 시간은 표의 '시간' 열(휴게 차감) 값이 우선. 그 값을 못 쓴 줄은 계산값임을 표시한다.
   표 값과 출퇴근 차이가 조금 벌어진(완충) 줄은 `표` 옆에 `확인` 을 붙여 반영 전에 시각을 보게 한다. */
function hoursCell(r){
  const calc = hoursLabel(r.hours);
  if (r.hoursBasis === 'sheet'){
    const chk = r.sheetBuffered
      ? '<small class="ocflag" title="표 시간과 출퇴근 차이가 조금 있습니다 — 반영 전에 시각을 확인해 주세요">확인</small>'
      : '';
    return `${esc(calc)}<small class="ocsheet" title="표의 시간 열(휴게 차감) 값">표</small>${chk}`;
  }
  if (r.sheetDiscarded) return `${esc(calc)}<small class="ocdisc" title="표의 시간 열 값을 쓰지 못해 출퇴근 차이로 계산(휴게 차감 전)">계산</small>`;
  return esc(calc);
}
function confBadge(conf){
  if (conf == null) return '<span class="occf">—</span>';
  const low = conf < OCR_LOW_CONF;
  return `<span class="occf${low ? ' low' : ''}" title="글자 인식 신뢰도 ${conf}%">${low ? '확인 ' : ''}${conf}%</span>`;
}

export function openOcrSheet({ preview, engineLabel = '', rawText = '', onApply, onRetake, onClose }){
  const m = document.getElementById('modal');
  if (!m) return null;
  let p = preview;
  const revealed = new Set();
  const close = () => {
    m.hidden = true; m.innerHTML = '';
    document.documentElement.style.removeProperty('overflow');
    document.removeEventListener('keydown', onKey);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = e => { if (e.key === 'Escape') close(); };

  const warnList = () => {
    const rows = (p.warnings || []).slice(0, 6);
    if (!rows.length) return '';
    return `<div class="ocrwarn" role="status"><b>확인</b><ul>${rows.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>`;
  };
  const statLine = () => `${esc(previewSummary(p))}${p.warnings && p.warnings.length ? ` · 확인 ${p.warnings.length}` : ''}`;

  const nameCell = (r, i) => {
    if (revealed.has(i)){
      return `<input class="ocn" data-name="${i}" value="${esc(r.name)}" aria-label="직원 이름" autocomplete="off" spellcheck="false">`;
    }
    return `<span class="ocnm">${esc(r.name ? maskName(r.name) : '(이름 없음)')}</span>
      <button class="ocmini" type="button" data-reveal="${i}" aria-label="${esc(maskName(r.name) || '이름')} 이름 보기·수정">✏️</button>`;
  };

  const rowHtml = (r, i) => `<tr data-row="${i}"${r.conf != null && r.conf < OCR_LOW_CONF ? ' class="low"' : ''}>
      <td class="ocname">${nameCell(r, i)}${r.warnings && r.warnings.length ? `<span class="ocflag" title="${esc(r.warnings.join(' · '))}">확인</span>` : ''}</td>
      ${r.days.map((v, d) => `<td><input class="occ" data-cell="${i}:${d}" value="${esc(cellText(v))}"
        placeholder="휴무" aria-label="${esc((r.name ? maskName(r.name) : '직원') + ' ' + DAY_CHARS[d] + '요일')}"
        autocomplete="off" spellcheck="false"></td>`).join('')}
      <td class="och" data-hours="${i}">${hoursCell(r)}</td>
      <td class="occertv">${r.certExpiry ? esc(shortDate(r.certExpiry)) : '<span class="ocdash">—</span>'}</td>
      <td class="occonf">${confBadge(r.conf)}</td>
      <td class="ocdel"><button class="ocmini del" type="button" data-del="${i}" aria-label="줄 삭제">×</button></td>
    </tr>`;

  const bodyHtml = () => (p.rows.length
    ? p.rows.map(rowHtml).join('')
    : '<tr><td colspan="12" class="sub">직원 줄이 없습니다 — 아래 “+ 직원 추가”로 넣거나 다시 인식해 주세요</td></tr>');

  m.innerHTML = `<div class="scrim" data-close="1"></div>
    <div class="sheet ocrsheet" role="dialog" aria-modal="true" aria-labelledby="mTitle">
      <button class="close" type="button" data-close="1" aria-label="닫기">×</button>
      <h2 id="mTitle">근무표 사진 인식 결과</h2>
      <p class="ocrsub">${esc(engineLabel || 'Tesseract.js')} · 사진은 브라우저 안에서만 읽습니다${p.mode ? ' · 전처리 ' + esc(p.mode) : ''}</p>
      <div class="ocrhd">
        <label>주차 <input type="date" data-week value="${esc(p.week || '')}" aria-label="주차 월요일"></label>
        <span class="ocrstat" data-stat>${statLine()}</span>
      </div>
      <div data-warn>${warnList()}</div>
      <div class="ocrscroll">
        <table class="ocrgrid">
          <thead><tr><th class="ocname">직원</th>${DAY_CHARS.map(d => `<th>${d}</th>`).join('')}<th title="표의 시간 열(휴게 차감) 실근무 — 읽지 못한 줄은 출퇴근 차이">시간</th><th>보건증</th><th>인식</th><th></th></tr></thead>
          <tbody data-body>${bodyHtml()}</tbody>
        </table>
      </div>
      <p class="ocrhint">표는 옆으로 밀어서 봅니다 · 이름은 ✏️ 로 확인하고 고칩니다 · 칸을 고치면 시간이 바로 다시 계산됩니다 · 시간은 표의 시간 열(휴게 차감) 값을 그대로 저장하고, 그 값을 읽지 못한 줄은 출퇴근 차이로 계산해 시간 아래에 '계산' 이라고 적습니다 · 보건증 만료일은 사진에 적혀 있을 때만 채웁니다(없으면 기존 값 그대로)</p>
      <div class="ocracts">
        <button class="mini2" type="button" data-add>+ 직원 추가</button>
        <button class="mini2" type="button" data-rawtoggle aria-expanded="false">OCR 원문 보기</button>
      </div>
      <pre class="ocrraw" data-raw hidden>${esc(rawText || p.rawText || '(원문 없음)')}</pre>
      <div class="ocracts">
        ${PREPROCESS_MODES.map(x => `<button class="mini2" type="button" data-retake="${x.id}" title="${esc(x.hint)}">${esc(x.label)}로 다시 인식</button>`).join('')}
      </div>
      <div class="err" id="ocrErr" role="alert"></div>
      <p class="footnote">반영하면 저장된 근무표를 이 주차의 값으로 바꿉니다(같은 주 중복 없음). 사진에 없는 직원과 보건증 만료일은 그대로 둡니다.</p>
      <div class="btnrow">
        <button class="btn primary" type="button" id="ocrOk">근무표에 반영</button>
        <button class="btn ghost" type="button" data-close="1">취소</button>
      </div>
    </div>`;
  m.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  document.addEventListener('keydown', onKey);
  m.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', close));

  const errBox = m.querySelector('#ocrErr');
  const body = m.querySelector('[data-body]');
  const statEl = m.querySelector('[data-stat]');
  const warnEl = m.querySelector('[data-warn]');
  const repaint = () => {
    p = Object.assign({}, p);
    body.innerHTML = bodyHtml();
    statEl.innerHTML = statLine();
    warnEl.innerHTML = warnList();
  };

  body.addEventListener('change', e => {
    const cell = e.target.closest('[data-cell]');
    if (cell){
      const [ri, di] = String(cell.dataset.cell).split(':').map(Number);
      const res = editPreviewCell(p, ri, di, cell.value);
      if (!res.ok){
        errBox.textContent = res.why;
        cell.value = cellText((p.rows[ri] || { days: [] }).days[di]);
        return;
      }
      errBox.textContent = '';
      p = res.preview;
      cell.value = cellText(p.rows[ri].days[di]);
      const h = m.querySelector(`[data-hours="${ri}"]`);
      if (h) h.innerHTML = hoursCell(p.rows[ri]);
      statEl.innerHTML = statLine();
      const tr = m.querySelector(`tr[data-row="${ri}"]`);
      if (tr) tr.classList.toggle('low', p.rows[ri].conf != null && p.rows[ri].conf < OCR_LOW_CONF);
      return;
    }
    const nm = e.target.closest('[data-name]');
    if (nm){
      const ri = Number(nm.dataset.name);
      const res = editPreviewName(p, ri, nm.value);
      if (!res.ok){ errBox.textContent = res.why; nm.value = p.rows[ri].name; return; }
      errBox.textContent = '';
      p = res.preview;
      revealed.delete(ri);
      repaint();
    }
  });

  body.addEventListener('click', e => {
    const rev = e.target.closest('[data-reveal]');
    if (rev){
      const ri = Number(rev.dataset.reveal);
      revealed.add(ri);
      repaint();
      const input = m.querySelector(`[data-name="${ri}"]`);
      if (input){ input.focus(); input.select(); }
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del){
      const ri = Number(del.dataset.del);
      p = removePreviewRow(p, ri).preview;
      revealed.clear();
      repaint();
    }
  });

  m.querySelector('[data-add]').addEventListener('click', () => {
    const res = addPreviewRow(p, { name: '' });
    if (!res.ok){ errBox.textContent = res.why; return; }
    p = res.preview;
    revealed.add(res.index);
    repaint();
    const input = m.querySelector(`[data-name="${res.index}"]`);
    if (input) input.focus();
  });

  m.querySelector('[data-week]').addEventListener('change', e => {
    const res = setPreviewWeek(p, e.target.value);
    if (!res.ok){ errBox.textContent = res.why; return; }
    errBox.textContent = '';
    p = res.preview;
    e.target.value = p.week;
    statEl.innerHTML = statLine();
  });

  m.querySelector('[data-rawtoggle]').addEventListener('click', e => {
    const raw = m.querySelector('[data-raw]');
    const open = raw.hidden;
    raw.hidden = !open;
    e.target.setAttribute('aria-expanded', open ? 'true' : 'false');
    e.target.textContent = open ? 'OCR 원문 접기' : 'OCR 원문 보기';
  });

  m.querySelectorAll('[data-retake]').forEach(btn => btn.addEventListener('click', () => {
    if (typeof onRetake !== 'function') return;
    const mode = btn.dataset.retake;
    close();
    onRetake(mode);
  }));

  const ok = m.querySelector('#ocrOk');
  ok.addEventListener('click', async () => {
    const v = validatePreview(p);
    if (!v.ok){ errBox.textContent = v.errors.join(' · '); return; }
    ok.disabled = true; ok.textContent = '반영 중…'; errBox.textContent = '';
    try {
      await onApply(p, errBox);
      close();
    } catch (e){
      errBox.textContent = String(e.message || e).slice(0, 160);
      ok.disabled = false; ok.textContent = '근무표에 반영';
    }
  });

  return { close };
}
