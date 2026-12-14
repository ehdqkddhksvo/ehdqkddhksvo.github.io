/* ─────────────────────────────────────────────────────────────
   views/shorts.js — 콘텐츠 > 숏폼: 회차별 원클릭(영상다운 · 대본다운 · 영상업로드)
   ─────────────────────────────────────────────────────────────
   대표님 지시(2026-12-08) — 블로그(미발행 원고)처럼 숏폼도 한 번 눌러 쓰게.
   · 원본: /secure/dashboard 의 shorts(시리즈·회차·상태) — 읽기만 한다.
   · 화면에서 등록한 값(영상 링크·대본·업로드 완료 표시): /secure/content/shortsState
     (blogPrepState 와 같은 방식 · 원본 대시보드/시트를 덮어쓰지 않는다).
   · 영상 파일 자체는 이 화면에 저장할 곳이 없다(Firebase Storage 미연동) → 파일을 고르면
     이름·크기만 확인하고, 링크 등록 또는 톡톡 첨부로 진행하도록 분명히 안내한다.
   · 버튼은 높이 44px 이상 · PC 3열 / 모바일 3열(360px 에서도 한 줄).
   · 2026-12-13 대표님 지시(-mxlwxo7sz32dw) — 화면이 열려 있는 동안 60초마다·탭 복귀 시
     대시보드(2분 캐시)와 등록 값을 다시 읽는다(읽기만 함. 값이 같으면 다시 그리지 않음).
   ───────────────────────────────────────────────────────────── */
import { stateBox } from '../ui/state.js';
import { esc, kstDateTime, msOf, dash } from '../core/format.js';
import { once, invalidate } from '../core/store.js';
import { securePut } from '../core/secure.js';
import { startAutoSync } from '../core/autosync.js';
import {
  SHORTS_STATE_PATH, mergeShorts, normalizeState, stateRecord, safeStateId,
  downloadPlan, buildScript, scriptFileName, validateVideoLink,
  formatBytes, isVideoFile, countRegistered, cardHint, pickScript
} from '../content/shorts-oneclick.js';

const FLAG_LABEL = { video: '영상', audio: '소리', final: '완성본', upload: '업로드' };

function saveBlob(blob, name){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

function nowText(){ return kstDateTime(Date.now()); }

export async function mount(host, ctx, area, tab){
  const S = { loading: true, err: '', dash: null, state: {}, rows: [], series: '', sub: '', summary: {}, updatedAt: '', sheet: null, sig: '' };
  let syncNote = '';            /* 자동 동기화 안내 한 줄 */
  let sync = null;              /* 자동 재동기화 컨트롤러(destroy 에서 정리) */
  const noteText = () => syncNote || '자동 동기화 · 60초마다 · 탭으로 돌아오면 다시 읽습니다';
  host.innerHTML = '';
  if (!ctx.user){
    host.innerHTML = stateBox('denied', { sub: '로그인하면 숏폼 회차와 원클릭 내려받기가 열립니다.' });
    return { destroy(){} };
  }

  /* ── 읽기 ── */
  async function load({ quiet = false } = {}){
    if (!quiet){ S.loading = true; S.err = ''; draw(); }
    else invalidate('shortsState');   /* 자동 동기화 — 등록 값만 새로 읽는다(대시보드는 2분 캐시) */
    let err = '';
    let dashVal = null;
    let stateVal = null;
    try {
      dashVal = await once('dashboard', 'secure/dashboard', 2 * 60 * 1000);
      try { stateVal = await once('shortsState', 'secure/' + SHORTS_STATE_PATH, 60 * 1000); }
      catch (e) { stateVal = null; }             /* 등록 값이 없어도 원본 목록은 보여 준다 */
    } catch (e){
      err = e.message || String(e);
    }
    /* 자동 동기화의 실패는 화면을 지우지 않는다 */
    if (quiet && err) throw new Error(err);
    if (!err) apply(dashVal, stateVal);
    S.err = err;
    const sig = JSON.stringify([S.err, S.rows, S.summary, S.series, S.sub, S.updatedAt, S.hasData]);
    const changed = sig !== S.sig;
    S.sig = sig;
    S.loading = false;
    if (!quiet || changed) draw();
    return { changed };
  }

  function apply(dashVal, stateVal){
    S.dash = dashVal;
    S.state = normalizeState(stateVal);
    const merged = mergeShorts(dashVal, S.state);
    S.series = merged.series; S.sub = merged.sub; S.summary = merged.summary;
    S.updatedAt = merged.updatedAt; S.rows = merged.items;
    S.hasData = merged.hasData;
  }

  /* ── 저장 (영상 링크 · 대본 · 업로드 완료 표시) ── */
  async function saveRecord(row, patch){
    const key = safeStateId(row.key);
    const rec = stateRecord(S.state[row.key], {
      key: row.key, id: row.state && row.state.id, no: row.no, title: row.title, ...patch
    }, { by: (ctx.user && (ctx.user.name || ctx.user.email)) || '', now: new Date().toISOString() });
    await securePut(SHORTS_STATE_PATH + '/' + key, rec);
    S.state[row.key] = rec;
    invalidate('shortsState');
    const merged = mergeShorts(S.dash, S.state);
    S.rows = merged.items;
    draw();
    return rec;
  }

  /* ── 그리기 ── */
  function draw(){
    if (S.loading){ host.innerHTML = '<div class="card"><p class="sub">숏폼을 불러오는 중…</p></div>'; return; }
    if (S.err){
      host.innerHTML = stateBox('error', { sub: S.err, need: '/secure/dashboard 숏폼 노드' }) +
        '<div class="btnrow"><button class="btn sm" type="button" data-sc-retry>다시 시도</button></div>';
      host.querySelector('[data-sc-retry]')?.addEventListener('click', load);
      return;
    }
    if (!S.hasData){
      host.innerHTML = stateBox('empty', { sub: '대시보드에 숏폼 값이 아직 없습니다.', need: '/secure/dashboard 의 shorts(시리즈 · 회차 · 상태)' }) +
        '<div class="btnrow"><button class="btn sm" type="button" data-sc-retry>다시 시도</button></div>';
      host.querySelector('[data-sc-retry]')?.addEventListener('click', load);
      return;
    }
    const c = countRegistered(S.rows);
    const sm = S.summary || {};
    const upd = S.updatedAt ? kstDateTime(msOf(S.updatedAt)) || S.updatedAt : '';
    const registered = c.video || c.script || c.uploadDone
      ? `이 화면에서 등록한 값 · 영상 링크 ${c.video}편 · 대본 ${c.script}편 · 업로드 완료 표시 ${c.uploadDone}편 <span class="scro">· 원본 대시보드는 그대로</span>`
      : '이 화면에서 등록한 값 없음 — 영상업로드에서 링크를 등록하면 영상다운이 바로 동작합니다.';
    host.innerHTML = `
      <div class="scwrap">
        <div class="card">
          <div class="hd">
            <div><h3>${esc(S.series || '숏폼')}</h3>
              <p class="sub">${esc(S.sub || '')}${S.sub ? ' · ' : ''}${S.rows.length}편${upd ? ' · 기준 ' + esc(upd) : ''} · /secure/dashboard</p></div>
            <div class="hdacts"><button class="mini-btn" type="button" data-sc-reload>새로고침</button></div>
          </div>
          <div class="tiles" style="margin-top:9px">
            <div class="tile"><div class="v">${esc(dash(sm.video))}</div><div class="l">영상</div></div>
            <div class="tile"><div class="v">${esc(dash(sm.audio))}</div><div class="l">소리 입힌 편</div></div>
            <div class="tile"><div class="v">${esc(dash(sm.final))}</div><div class="l">완성본</div></div>
            <div class="tile"><div class="v">${esc(dash(sm.upload))}</div><div class="l">업로드</div></div>
          </div>
          <p class="scnote" data-sc-registered>${registered}</p>
        </div>
        <div class="scgrid">${S.rows.map(cardHtml).join('')}</div>
        <p class="footnote" data-syncnote>${esc(noteText())}</p>
        <p class="footnote">영상·소리·완성본·업로드 값은 대시보드 원본 그대로입니다. 영상 링크·대본·업로드 완료 표시만 이 화면에서 등록하며 /secure/content/shortsState 에 저장합니다(원본 시트·대시보드는 바꾸지 않음).</p>
      </div>`;
    host.querySelector('[data-sc-reload]')?.addEventListener('click', () => manualRefresh());
  }

  /* 수동 새로고침 — 자동 동기화의 최소 간격 기준도 함께 맞힌다 */
  function manualRefresh(){
    if (sync) sync.markSynced();
    return load();
  }

  function cardHtml(row){
    const f = row.flags || {};
    const up = row.upload || {};
    const upText = up.marked ? '완료(화면)' : up.base ? '완료' : '미완료';
    const upClass = up.done ? 'done' : 'wait';
    const upTitle = up.marked && !up.base ? '화면에서 완료로 표시했습니다 · 원본 대시보드는 X' : up.base ? '대시보드 원본 값' : '아직 업로드로 표시되지 않았습니다';
    return `<article class="card sccard" data-sc-item="${esc(row.key)}"
      data-sc-hasvideo="${row.hasVideo ? '1' : '0'}" data-sc-hasscript="${row.hasScript ? '1' : '0'}"
      data-sc-upload="${up.done ? 'done' : 'none'}">
      <div class="schd">
        <span class="scno">${esc(row.no || '회차')}</span>
        <div class="scbody">
          <b class="sctitle" data-sc-title>${esc(row.title)}</b>
          <p class="scflags">${['video', 'audio', 'final'].map(k => `${FLAG_LABEL[k]} ${f[k] ? '<b class="on">✓</b>' : '<b>·</b>'}`).join('')}</p>
        </div>
        <span class="pill ${upClass}" data-sc-upbadge title="${esc(upTitle)}">${esc(upText)}</span>
      </div>
      <div class="scacts" role="group" aria-label="${esc(row.no + ' ' + row.title)} 원클릭">
        <button class="scbtn" type="button" data-sc="video" aria-label="${esc(row.no + ' ' + row.title)} 영상다운">영상다운</button>
        <button class="scbtn" type="button" data-sc="script" aria-label="${esc(row.no + ' ' + row.title)} 대본다운">대본다운</button>
        <button class="scbtn" type="button" data-sc="upload" aria-label="${esc(row.no + ' ' + row.title)} 영상업로드">영상업로드</button>
      </div>
      <div class="scfoot">
        <p class="schint" data-sc-hint>${esc(cardHint(row))}</p>
        ${row.hasScript ? '<button class="mini-btn sccopy" type="button" data-sc="copy" aria-label="대본 복사">대본 복사</button>' : ''}
      </div>
    </article>`;
  }

  /* ── 클릭 ── */
  host.addEventListener('click', onClick);
  function rowOf(el){
    const card = el && el.closest ? el.closest('[data-sc-item]') : null;
    if (!card) return null;
    return S.rows.find(r => r.key === card.dataset.scItem) || null;
  }
  function setBusy(btn, busy, label){
    if (!btn) return;
    if (busy){ btn.dataset.scOld = btn.textContent; btn.disabled = true; btn.textContent = label || '처리 중…'; }
    else { btn.disabled = false; btn.textContent = btn.dataset.scOld || btn.textContent; delete btn.dataset.scOld; }
  }

  async function onClick(e){
    const btn = e.target.closest('[data-sc]');
    if (!btn) return;
    const row = rowOf(btn);
    if (!row) return;
    const act = btn.dataset.sc;
    if (act === 'video') return downloadVideo(row, btn);
    if (act === 'script') return downloadScript(row, btn);
    if (act === 'copy') return copyScript(row, btn);
    if (act === 'upload') return openUploadSheet(row);
  }

  /* 영상다운 — 같은 주소는 받아서 저장, 다른 사이트는 새 탭(드라이브는 바로 내려받는 주소) */
  async function downloadVideo(row, btn){
    const plan = downloadPlan(row, { origin: location.origin });
    if (plan.kind === 'none'){ ctx.toast(plan.reason, 3600); return; }
    if (plan.kind === 'open'){
      window.open(plan.openUrl, '_blank', 'noopener');
      ctx.toast('드라이브 링크는 새 탭에서 내려받습니다 · ' + plan.name, 3200);
      return;
    }
    setBusy(btn, true, '받는 중…');
    try {
      const r = await fetch(plan.url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      if (!blob.size) throw new Error('빈 파일');
      saveBlob(blob, plan.name);
      ctx.toast('영상 저장 · ' + plan.name + (blob.size ? ' · ' + formatBytes(blob.size) : ''), 3200);
    } catch (err){
      if (plan.kind === 'fetch-then-open'){
        window.open(plan.openUrl, '_blank', 'noopener');
        ctx.toast('여기서 바로 받을 수 없어 새 탭에서 열었습니다 · 길게 눌러 저장해 주세요', 3600);
      } else {
        ctx.toast('영상을 받지 못했습니다 · ' + String((err && err.message) || err), 3600);
      }
    } finally {
      setBusy(btn, false);
    }
  }

  /* 대본다운 — 카드의 대본을 .md 로. 대본이 없으면 붙여넣기 시트를 연다. */
  async function downloadScript(row, btn){
    const built = buildScript(row, { series: S.series, sub: S.sub, now: nowText() });
    if (!built.hasScript){ openScriptSheet(row); return; }
    setBusy(btn, true, '만드는 중…');
    try {
      const name = scriptFileName(row);
      saveBlob(new Blob([built.text], { type: 'text/markdown;charset=utf-8' }), name);
      ctx.toast('대본 저장 · ' + name + ' · ' + built.chars + '자', 3200);
    } catch (err){
      ctx.toast('대본 파일을 만들지 못했습니다 · ' + String((err && err.message) || err), 3200);
    } finally {
      setBusy(btn, false);
    }
  }

  /* 대본 복사 — 내려받기 어려운 모바일에서 바로 붙여넣게(보조 수단) */
  async function copyScript(row, btn){
    const built = buildScript(row, { series: S.series, sub: S.sub, now: nowText() });
    if (!built.hasScript){ ctx.toast('이 회차는 대본이 아직 등록되지 않았습니다'); return; }
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(built.text); ok = true; }
    } catch (e) { ok = false; }
    if (!ok){
      try {
        const ta = document.createElement('textarea');
        ta.value = built.text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e) { ok = false; }
    }
    if (!ok){ ctx.toast('복사 권한이 없습니다 · 대본다운으로 파일을 받아 주세요', 3200); return; }
    const prev = btn.textContent;
    btn.textContent = '복사됨 ✓';
    setTimeout(() => { btn.textContent = prev; }, 1400);
    ctx.toast('대본 복사됨 · ' + built.chars + '자', 2600);
  }

  /* ── 시트(모달) — 앱 공통 #modal 위에 그린다 ── */
  function modal(html){
    const m = document.getElementById('modal');
    if (!m) return null;
    m.innerHTML = `<div class="scrim" data-sc-close="1"></div>
      <div class="sheet fsheet scsheet" role="dialog" aria-modal="true" aria-labelledby="scSheetTitle">${html}</div>`;
    m.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    const close = () => {
      m.hidden = true; m.innerHTML = '';
      document.documentElement.style.removeProperty('overflow');
      document.removeEventListener('keydown', onKey);
      S.sheet = null;
    };
    const onKey = ev => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    m.querySelectorAll('[data-sc-close]').forEach(el => el.addEventListener('click', close));
    S.sheet = { close };
    return { el: m, close };
  }

  function openUploadSheet(row){
    const cur = (row.video && row.video.source === 'state') ? row.video.url : '';
    const up = row.upload || {};
    const s = modal(`
      <button class="close" type="button" data-sc-close="1" aria-label="닫기">×</button>
      <h2 id="scSheetTitle">영상 업로드 · ${esc(row.no ? row.no + ' ' : '')}${esc(row.title)}</h2>
      <p>영상 링크를 등록하면 이 카드의 <b>영상다운</b>이 바로 동작합니다.</p>
      <div class="err" data-sc-err role="alert"></div>
      <div class="ffield"><label for="scUrl">영상 링크 (URL)</label>
        <input class="finput" id="scUrl" type="url" data-sc-url value="${esc(cur)}"
          placeholder="https://drive.google.com/file/d/… 또는 https://youtu.be/…" autocomplete="off">
        <small class="fhint">드라이브 공유 링크·유튜브 주소 모두 됩니다. 링크는 이 계정의 비공개 영역(/secure)에만 저장합니다.</small></div>
      <div class="btnrow">
        <button class="btn primary" type="button" data-sc-savelink>링크 등록</button>
        ${cur ? '<button class="btn ghost" type="button" data-sc-clearlink>링크 지우기</button>' : ''}
      </div>
      <div class="scfilebox">
        <b>영상 파일</b>
        <p>파일 자체는 이 화면에 저장할 공간이 없습니다(Firebase Storage 미연동). 파일은 톡톡에 첨부해 주시면 비서실이 원본에 올리고 이 카드에 링크를 붙입니다.</p>
        <input type="file" accept="video/*" data-sc-file aria-label="영상 파일 고르기">
        <div class="scfileinfo" data-sc-fileinfo>선택한 파일 없음</div>
      </div>
      <label class="scchk"><input type="checkbox" data-sc-uploaddone ${up.marked ? 'checked' : ''}>
        <span>채널 업로드 완료로 표시 <small>화면 표시만 · 원본 대시보드는 바꾸지 않습니다</small></span></label>
      <div class="btnrow"><button class="btn ghost" type="button" data-sc-close="1">닫기</button></div>`);
    if (!s) return;
    const { el, close } = s;
    const errBox = el.querySelector('[data-sc-err]');
    const urlInput = el.querySelector('[data-sc-url]');
    const saveBtn = el.querySelector('[data-sc-savelink]');

    saveBtn.addEventListener('click', async () => {
      errBox.textContent = '';
      const v = validateVideoLink(urlInput.value);
      if (!v.ok){ errBox.textContent = v.reason; return; }
      saveBtn.disabled = true; saveBtn.textContent = '등록 중…';
      try {
        await saveRecord(row, { videoUrl: v.url, source: 'link' });
        ctx.toast('영상 링크를 등록했습니다 · 이제 영상다운이 동작합니다', 3200);
        close();
      } catch (err){
        errBox.textContent = '저장하지 못했습니다 · ' + String((err && err.message) || err);
        saveBtn.disabled = false; saveBtn.textContent = '링크 등록';
      }
    });

    el.querySelector('[data-sc-clearlink]')?.addEventListener('click', async ev => {
      const b = ev.currentTarget;
      b.disabled = true;
      try {
        await saveRecord(row, { videoUrl: '', source: '' });
        ctx.toast('등록한 영상 링크를 지웠습니다');
        close();
      } catch (err){
        errBox.textContent = '지우지 못했습니다 · ' + String((err && err.message) || err);
        b.disabled = false;
      }
    });

    const fileInput = el.querySelector('[data-sc-file]');
    const info = el.querySelector('[data-sc-fileinfo]');
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f){ info.textContent = '선택한 파일 없음'; info.classList.remove('on'); return; }
      const ok = isVideoFile(f.name, f.type);
      info.classList.add('on');
      info.textContent = `${f.name} · ${formatBytes(f.size)} · ${ok ? '영상 파일 확인' : '영상 파일이 아닐 수 있습니다'} — 파일은 올릴 수 없습니다. 위 링크를 등록하거나 톡톡에 첨부해 주세요.`;
      ctx.toast(ok ? '영상 파일 확인 · 파일은 톡톡 첨부 또는 링크 등록으로 진행해 주세요' : '영상 파일이 아닐 수 있습니다 · mp4·mov·webm 을 골라 주세요', 3600);
    });

    el.querySelector('[data-sc-uploaddone]')?.addEventListener('change', async ev => {
      const box = ev.currentTarget;
      const on = !!box.checked;
      box.disabled = true;
      try {
        await saveRecord(row, { uploadDone: on });
        box.disabled = false;
        ctx.toast(on ? '업로드 완료로 표시했습니다 · 화면 표시만(원본 대시보드는 그대로)' : '업로드 완료 표시를 해제했습니다', 3200);
      } catch (err){
        box.checked = !on;
        box.disabled = false;
        errBox.textContent = '저장하지 못했습니다 · ' + String((err && err.message) || err);
      }
    });
  }

  function openScriptSheet(row){
    const picked = pickScript(row.state || {});
    const cur = (row.script && row.script.source === 'state') ? row.script.script : (picked.script || '');
    const s = modal(`
      <button class="close" type="button" data-sc-close="1" aria-label="닫기">×</button>
      <h2 id="scSheetTitle">대본 등록 · ${esc(row.no ? row.no + ' ' : '')}${esc(row.title)}</h2>
      <p>이 회차는 대본이 아직 등록되지 않았습니다. 붙여 넣으면 바로 대본 파일로 내려받습니다.</p>
      <div class="err" data-sc-err role="alert"></div>
      <div class="ffield"><label for="scScript">대본 · 자막</label>
        <textarea class="finput" id="scScript" data-sc-scripttext rows="8" placeholder="대본이나 자막을 붙여 넣으세요">${esc(cur)}</textarea>
        <small class="fhint">저장 위치 · /secure/content/shortsState (이 계정만 읽습니다)</small></div>
      <div class="btnrow">
        <button class="btn primary" type="button" data-sc-savescript>저장하고 대본다운</button>
        <button class="btn ghost" type="button" data-sc-close="1">닫기</button>
      </div>`);
    if (!s) return;
    const { el, close } = s;
    const errBox = el.querySelector('[data-sc-err]');
    const area = el.querySelector('[data-sc-scripttext]');
    const saveBtn = el.querySelector('[data-sc-savescript]');
    saveBtn.addEventListener('click', async () => {
      errBox.textContent = '';
      const text = String(area.value || '').trim();
      if (!text){ errBox.textContent = '대본을 붙여 넣어 주세요'; return; }
      saveBtn.disabled = true; saveBtn.textContent = '저장 중…';
      try {
        const rec = await saveRecord(row, { script: text, source: 'script' });
        const fresh = S.rows.find(r => r.key === row.key) || row;
        const built = buildScript(fresh, { series: S.series, sub: S.sub, now: nowText() });
        saveBlob(new Blob([built.text], { type: 'text/markdown;charset=utf-8' }), scriptFileName(fresh));
        ctx.toast('대본을 저장하고 내려받았습니다 · ' + built.chars + '자', 3200);
        close();
        return rec;
      } catch (err){
        errBox.textContent = '저장하지 못했습니다 · ' + String((err && err.message) || err);
        saveBtn.disabled = false; saveBtn.textContent = '저장하고 대본다운';
      }
    });
  }

  await load();
  /* 화면이 열려 있는 동안 60초마다·탭 복귀 시 다시 읽는다(2026-12-13 지시) */
  sync = startAutoSync(host, () => load({ quiet: true }), {
    onNote: text => { syncNote = text; }
  });
  return {
    destroy(){
      try { if (sync) sync.destroy(); } catch (e) { /* */ }
      host.removeEventListener('click', onClick);
      try { S.sheet && S.sheet.close && S.sheet.close(); } catch (e) { /* */ }
    }
  };
}
