/* ─────────────────────────────────────────────────────────────
   ui/sheet.js — 기록 추가·수정 시트 (앱의 #modal 위에 그린다)
   ─────────────────────────────────────────────────────────────
   · 입력 높이는 최소 44px(모바일 터치), 라벨은 작게.
   · 값 검증은 호출부(validate*)가 하고, 이 시트는 오류 문구만 보여 준다.
   · Esc·바깥 누름으로 닫힌다. 삭제는 한 번 더 확인한다.
   ───────────────────────────────────────────────────────────── */
import { esc } from '../core/format.js';

function fieldHtml(f){
  const id = 'f_' + f.name;
  const hint = f.hint ? `<small class="fhint">${esc(f.hint)}</small>` : '';
  const req = f.required ? ' required' : '';
  const common = `id="${id}" name="${esc(f.name)}"${req}`;
  let input = '';
  if (f.type === 'select'){
    input = `<select class="finput" ${common}>${(f.options || []).map(o =>
      `<option value="${esc(o.value)}"${String(o.value) === String(f.value == null ? '' : f.value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  } else if (f.type === 'textarea'){
    input = `<textarea class="finput" rows="${f.rows || 3}" ${common} placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
  } else if (f.type === 'checks'){
    input = `<div class="fchecks" role="group" aria-labelledby="${id}_l">${(f.options || []).map(o =>
      `<label class="fchk"><input type="checkbox" name="${esc(f.name)}" value="${esc(o.value)}"${(f.value || []).includes(o.value) ? ' checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>`;
  } else {
    const step = f.step ? ` step="${esc(f.step)}"` : '';
    const min = f.min != null ? ` min="${esc(f.min)}"` : '';
    const max = f.max != null ? ` max="${esc(f.max)}"` : '';
    input = `<input class="finput" type="${esc(f.type || 'text')}" ${common} value="${esc(f.value == null ? '' : f.value)}" placeholder="${esc(f.placeholder || '')}"${step}${min}${max}>`;
  }
  return `<div class="ffield${f.wide ? ' wide' : ''}"><label id="${id}_l" for="${id}">${esc(f.label)}${f.required ? ' <i aria-hidden="true">*</i>' : ''}</label>${input}${hint}</div>`;
}

export function openSheet({ title, sub, fields = [], submitLabel = '저장', dangerLabel = '', onSubmit, onDelete }){
  const m = document.getElementById('modal');
  if (!m) return null;
  const body = fields.map(fieldHtml).join('');
  m.innerHTML = `<div class="scrim" data-close="1"></div>
    <div class="sheet fsheet" role="dialog" aria-modal="true" aria-labelledby="mTitle">
      <button class="close" type="button" data-close="1" aria-label="닫기">×</button>
      <h2 id="mTitle">${esc(title)}</h2>
      ${sub ? `<p>${esc(sub)}</p>` : ''}
      <div class="err" id="formErr" role="alert"></div>
      <form class="fform" id="formBody" novalidate>${body}</form>
      <div class="btnrow">
        <button class="btn primary" type="button" id="formOk">${esc(submitLabel)}</button>
        ${dangerLabel ? `<button class="btn ghost danger" type="button" id="formDel">${esc(dangerLabel)}</button>` : ''}
        <button class="btn ghost" type="button" data-close="1">취소</button>
      </div>
    </div>`;
  m.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  const close = () => {
    m.hidden = true; m.innerHTML = '';
    document.documentElement.style.removeProperty('overflow');
    document.removeEventListener('keydown', onKey);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  m.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', close));
  const form = m.querySelector('#formBody');
  const errBox = m.querySelector('#formErr');
  const values = () => {
    const out = {};
    for (const f of fields){
      if (f.type === 'checks'){
        out[f.name] = [...form.querySelectorAll(`input[name="${f.name}"]:checked`)].map(x => x.value);
      } else {
        const el = form.elements[f.name];
        out[f.name] = el ? String(el.value || '').trim() : '';
      }
    }
    return out;
  };
  const ok = m.querySelector('#formOk');
  const setBusy = (b, label) => { ok.disabled = b; ok.textContent = b ? '저장 중…' : (label || submitLabel); };
  ok.addEventListener('click', async () => {
    errBox.textContent = '';
    const v = values();
    setBusy(true);
    try {
      const errs = await onSubmit(v, { close, errBox, form });
      if (Array.isArray(errs) && errs.length){ errBox.textContent = errs.join(' · '); setBusy(false); return; }
      close();
    } catch (e){
      errBox.textContent = String(e.message || e);
      setBusy(false);
    }
  });
  if (onDelete){
    const del = m.querySelector('#formDel');
    if (del) del.addEventListener('click', async () => {
      if (!window.confirm('이 기록을 삭제할까요? 되돌릴 수 없습니다.')) return;
      errBox.textContent = '';
      try { await onDelete({ close, errBox }); close(); }
      catch (e){ errBox.textContent = String(e.message || e); }
    });
  }
  const first = form.querySelector('input, select, textarea');
  if (first) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (e) { /* */ } }, 30);
  return { close, values };
}

export function confirmSheet({ title, sub, okLabel = '반영', onOk, lists = [] }){
  const m = document.getElementById('modal');
  if (!m) return null;
  const blocks = lists.map(l => `
    <div class="fconfirm ${l.tone || ''}">
      <b>${esc(l.title)}${l.count != null ? ` <span>${l.count}</span>` : ''}</b>
      ${l.items && l.items.length ? `<ul>${l.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${l.text ? `<p>${esc(l.text)}</p>` : ''}
    </div>`).join('');
  m.innerHTML = `<div class="scrim" data-close="1"></div>
    <div class="sheet fsheet" role="dialog" aria-modal="true" aria-labelledby="mTitle">
      <button class="close" type="button" data-close="1" aria-label="닫기">×</button>
      <h2 id="mTitle">${esc(title)}</h2>
      ${sub ? `<p>${esc(sub)}</p>` : ''}
      <div class="err" id="formErr" role="alert"></div>
      ${blocks}
      <div class="btnrow">
        <button class="btn primary" type="button" id="formOk">${esc(okLabel)}</button>
        <button class="btn ghost" type="button" data-close="1">취소</button>
      </div>
    </div>`;
  m.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  const close = () => {
    m.hidden = true; m.innerHTML = '';
    document.documentElement.style.removeProperty('overflow');
    document.removeEventListener('keydown', onKey);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  m.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', close));
  const ok = m.querySelector('#formOk');
  const errBox = m.querySelector('#formErr');
  ok.addEventListener('click', async () => {
    ok.disabled = true; ok.textContent = '반영 중…'; errBox.textContent = '';
    try { await onOk({ close, errBox }); close(); }
    catch (e){ errBox.textContent = String(e.message || e); ok.disabled = false; ok.textContent = okLabel; }
  });
  return { close };
}
