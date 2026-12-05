/* ─────────────────────────────────────────────────────────────
   관리센터 · '블로그 발행 준비' 화면 (Issue #5 · #7430872253 / #7430885961)
   ─────────────────────────────────────────────────────────────
   park12.js 의 관리센터 드로어가 이 모듈을 부른다. 규칙·파일명·ZIP 은
   blog-prep.js(순수)에 있고, 여기서는 DOM·클립보드·다운로드만 다룬다.

   · 네이버 자동 로그인·자동 입력·임시저장·자동 발행 없음 — 열기만 한다.
   · 시트에 쓰지 않는다(읽기 전용). 발행 완료로 임의 기록하지 않는다.
   · Drive 이미지·시트 조회는 Apps Script Web App(대표님 계정 실행) 하나로 받는다.
     저장소에는 비밀키·시트 ID·공개 링크를 두지 않는다.
   ───────────────────────────────────────────────────────────── */
import {
  buildPrepList, copyPayload, fetchSheetPayload, demoPayload, imageFileName, zipNameFor,
  extOf, buildZip, IMAGE_SLOTS, NAVER_BLOG_URL, ST, ST_LABEL, BLOG_PREP_VERSION
} from './blog-prep.js?v=21';

const LS_ENDPOINT = 'pickleBlogPrepEndpoint';
const CFG_URL = 'blog-prep.config.json';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function clip(t){
  const s = String(t || '');
  if ([...s].length <= 60) return esc(s);
  return esc([...s].slice(0, 60).join('')) + '…';
}
function shortDate(d){
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}.${m[3]}` : String(d || '');
}

export class BlogPrepView {
  constructor({ host, toast, dataUrl }){
    this.host = host;
    this.toast = toast || (() => {});
    this.dataUrl = dataUrl || '';
    this.src = { kind: 'loading', label: '불러오는 중', rows: [] };
    this.list = buildPrepList([]);
    this.showPublished = false;
    this.showOthers = false;
    this.lastCopy = null;
    this.lastZip = null;
    this.mounted = false;
    this._zoom = null;
    this.bound = false;
  }

  /* ── 데이터 출처 결정 ── */
  async load(){
    this.src = { kind: 'loading', label: '불러오는 중', rows: [] };
    this.render();
    const qUrl = this.dataUrl || new URLSearchParams(location.search).get('blogdata') || '';
    if (qUrl){
      const r = await fetchSheetPayload(qUrl);
      if (r.ok) return this.apply(r.data, 'sheet', qUrl);
      return this.apply(null, 'error', r.error);
    }
    if (document.body.classList.contains('demo') || new URLSearchParams(location.search).get('demo') === '1'){
      return this.apply(demoPayload(), 'demo');
    }
    const saved = (() => { try { return localStorage.getItem(LS_ENDPOINT) || ''; } catch (e) { return ''; } })();
    let endpoint = saved;
    /* v19 — 저장소의 공개 설정 파일보다 먼저, 로그인 전용 노드(/secure/blogPrepConfig)의
       주소를 시도한다. 로그인 상태면 대표님이 화면에서 따로 입력하지 않아도 자동 연동되고,
       비로그인은 401 · 빈 값이므로 아래 config 조회 → '연동 대기'로 안전하게 폴백한다. */
    if (!endpoint && typeof window !== 'undefined' && window.pickleEndpointFromSecure){
      try { endpoint = String(await window.pickleEndpointFromSecure() || '').trim(); }
      catch (e) { endpoint = ''; }
    }
    if (!endpoint){
      try {
        const r = await fetch(CFG_URL, { cache: 'no-store' });
        if (r.ok){ const j = await r.json(); endpoint = String(j.endpoint || '').trim(); }
      } catch (e) { /* 설정 파일이 없으면 미연결로 둔다 */ }
    }
    if (!endpoint) return this.apply(null, 'unconfigured');
    const r = await fetchSheetPayload(endpoint);
    if (r.ok) return this.apply(r.data, 'sheet', endpoint);
    return this.apply(null, 'error', r.error);
  }

  apply(payload, kind, detail){
    this.src = { kind, label: { demo: '데모 데이터', sheet: '시트 연동', unconfigured: '연동 대기', error: '불러오기 실패' }[kind] || kind, detail: detail || '' };
    this.list = buildPrepList(payload || []);
    this.render();
    return this.list;
  }

  /* ── 목록 필터 ── */
  visible(){
    /* 기본 = 발행 준비 + 준비 중(이미지 누락을 숨기지 않는다). 발행 완료·검수 전·확인 필요는 토글로만. */
    const base = this.list.items.filter(it => it.state === ST.READY || it.state === ST.PREPARING);
    if (this.showOthers) base.push(...this.list.items.filter(it => it.state === ST.UNREVIEWED || it.state === ST.UNCLEAR));
    if (this.showPublished) base.push(...this.list.items.filter(it => it.state === ST.PUBLISHED));
    const seen = new Set();
    const rank = { ready: 0, preparing: 1, unreviewed: 2, unclear: 3, published: 4 };
    return base.filter(it => (seen.has(it.key) ? false : (seen.add(it.key), true)))
      .sort((a, b) => (rank[a.state] - rank[b.state]) || (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title, 'ko'));
  }

  counts(){
    const c = this.list.counts;
    return { ready: c.ready || 0, preparing: c.preparing || 0, published: c.published || 0, unreviewed: c.unreviewed || 0, unclear: c.unclear || 0, dupIds: c.dupIds || 0 };
  }

  render(){
    if (!this.host) return;
    const c = this.counts();
    const rows = this.visible();
    this.host.innerHTML = `
      <div class="bp-head">
        <div class="bp-srcrow">
          <span class="bp-srcbadge k-${esc(this.src.kind)}" data-bp-source>${esc(this.src.label)}</span>
          <span class="bp-upd">${this.src.kind === 'sheet' && this.list.updatedAt ? '시트 기준 ' + esc(this.list.updatedAt) : this.src.kind === 'demo' ? '검증용 가상 원고' : ''}</span>
          <button type="button" class="bp-mini" data-bp-setting>연동 설정</button>
        </div>
        <div class="bp-counts" data-bp-counts>
          <span class="bp-cnt on"><b>${c.ready}</b> 발행 준비</span>
          <span class="bp-cnt"><b>${c.preparing}</b> 준비 중</span>
          <span class="bp-cnt"><b>${c.published}</b> 발행 완료 <span class="bp-sub">기본 제외</span></span>
          <span class="bp-cnt"><b>${c.unreviewed + c.unclear}</b> 확인 필요</span>
        </div>
        <div class="bp-filters">
          <label class="bp-chk"><input type="checkbox" data-bp-filter="published" ${this.showPublished ? 'checked' : ''}> 발행 완료 포함</label>
          <label class="bp-chk"><input type="checkbox" data-bp-filter="others" ${this.showOthers ? 'checked' : ''}> 검수 전·확인 필요 포함</label>
        </div>
      </div>
      <form class="bp-set" data-bp-setform ${this._setOpen ? '' : 'hidden'}>
        <label>연결 주소 (Apps Script Web App URL)</label>
        <input type="url" data-bp-endpoint placeholder="https://script.google.com/macros/s/…/exec" value="${esc(this._endpoint() || '')}" autocomplete="off">
        <div class="bp-setrow">
          <button type="submit" class="bp-btn sm primary">저장·불러오기</button>
          <button type="button" class="bp-btn sm" data-bp-clear>주소 지우기</button>
          <span class="bp-sethint">이 브라우저에만 저장됩니다 · 저장소에 비밀키를 두지 않습니다</span>
        </div>
      </form>
      ${this.emptyHtml(c)}
      <div class="bp-list">${rows.map(it => this.cardHtml(it)).join('')}</div>
      <p class="bp-note" data-bp-note>${this.noteHtml()}</p>`;
    this.bind();
  }

  _endpoint(){
    try { return localStorage.getItem(LS_ENDPOINT) || ''; } catch (e) { return ''; }
  }

  emptyHtml(c){
    if (this.src.kind === 'unconfigured'){
      return `<div class="bp-empty" data-bp-empty="unconfigured">
        <b>콘텐츠관리 시트에 아직 연결되지 않았습니다.</b>
        <span>실제 원고를 표시하려면 Apps Script Web App 주소가 필요합니다. 공개 시트로 바꾸거나 Drive 링크를 공개로 돌리지 않습니다(비공개 권한 유지).</span>
        <span class="bp-need">필요한 것 · Apps Script를 ‘나로 실행’으로 배포하고 시트·Drive를 읽어 <code>{items:[…]}</code> JSON을 돌려주는 Web App 주소 1개</span>
      </div>`;
    }
    if (this.src.kind === 'error'){
      return `<div class="bp-empty" data-bp-empty="error"><b>시트를 불러오지 못했습니다.</b><span>${esc(this.src.detail || '')} — 잠시 뒤 다시 시도해 주세요. 발행 상태를 추측해 채우지 않습니다.</span></div>`;
    }
    if (!c.ready && !c.preparing && !c.published && !c.unreviewed && !c.unclear){
      return `<div class="bp-empty" data-bp-empty="none"><b>발행 준비 원고가 없습니다.</b><span>미발행·검수 완료 원고가 시트에 기록되면 여기에 나타납니다.</span></div>`;
    }
    return '';
  }

  noteHtml(){
    const bits = ['네이버 자동 로그인·자동 입력·임시저장·자동 발행은 하지 않습니다. 복사한 제목·본문을 대표님이 직접 붙여넣고 발행합니다.'];
    if (this.src.kind === 'demo') bits.unshift('데모 데이터입니다 — 실제 콘텐츠관리 시트 원고가 아닙니다.');
    if (this.counts().dupIds) bits.push('같은 원고 ID 행 ' + this.counts().dupIds + '건은 한 건으로 합쳐 표시했습니다(삭제하지 않음).');
    return bits.map(esc).join('<br>');
  }

  cardHtml(it){
    const st = it.state;
    const dis = st === ST.PUBLISHED;
    const imgOk = it.imageCount === IMAGE_SLOTS.length;
    const badge = `<span class="bp-badge st-${st}" data-bp-state="${st}">${st === ST.PREPARING ? '준비 중 · 이미지 ' + it.imageCount + '/6' : ST_LABEL[st]}</span>`;
    const dup = it.dupCount ? `<span class="bp-dup">중복 행 ${it.dupCount}건 병합</span>` : '';
    const imgs = it.images.map(img => {
      const ext = img.url ? extOf(img.url) : '';
      const name = img.url ? imageFileName(img.slot, it.title, ext) : '';
      if (img.missing){
        return `<figure class="bp-img miss" data-bp-img-slot="${img.slot}">
          <div class="bp-ph">${img.slot}</div>
          <figcaption><b>누락</b></figcaption></figure>`;
      }
      return `<figure class="bp-img" data-bp-img-slot="${img.slot}">
        <button type="button" class="bp-thumb" data-bp-zoom="${img.slot}" aria-label="${img.slot}번 이미지 크게 보기"><img src="${esc(img.url)}" alt="${img.slot}번 이미지" loading="lazy" decoding="async"></button>
        <figcaption><b>${img.slot}</b><span title="${esc(name)}">${esc(name)}</span>
          <span class="bp-dl"><a href="${esc(img.url)}" download="${esc(name)}" data-bp-save="${img.slot}">저장</a><a href="${esc(img.url)}" target="_blank" rel="noopener noreferrer" data-bp-open="${img.slot}">열기</a></span>
        </figcaption></figure>`;
    }).join('');
    return `<article class="bp-card" data-bp-item="${esc(it.key)}" data-bp-state="${st}">
      <div class="bp-cardhead">
        ${badge}${dup}
        <b class="bp-title" data-bp-title>${esc(it.title)}</b>
        <span class="bp-meta">${esc(it.id || '원고ID 없음')} · ${esc(shortDate(it.date) || '날짜 없음')} · ${esc(it.review || '검수 미기록')}${it.publishedUrl ? ' · <a href="' + esc(it.publishedUrl) + '" target="_blank" rel="noopener noreferrer">발행 URL</a>' : ''}</span>
        ${it.reasons.length ? `<span class="bp-why" data-bp-why>${esc(it.reasons.join(' · '))}</span>` : ''}
      </div>
      <div class="bp-copy">
        <button type="button" class="bp-btn" data-bp-copy="title" ${dis ? 'disabled' : ''}>제목 복사</button>
        <button type="button" class="bp-btn" data-bp-copy="body" ${dis ? 'disabled' : ''}>본문 전체 복사</button>
        <button type="button" class="bp-btn" data-bp-copy="hashtags" ${dis ? 'disabled' : ''} ${it.hashtags.length ? '' : 'disabled'}>해시태그 복사</button>
      </div>
      <div class="bp-imgs" data-bp-imgs>${imgs}</div>
      <div class="bp-acts">
        <button type="button" class="bp-btn primary" data-bp-zip ${(!imgOk || dis) ? 'disabled' : ''}>${imgOk ? '이미지 6장 ZIP 저장' : '이미지 ' + it.imageCount + '/6 · ZIP 불가'}</button>
        <button type="button" class="bp-btn" data-bp-preview>6장 크게 보기</button>
        <a class="bp-btn naver" href="${NAVER_BLOG_URL}" target="_blank" rel="noopener noreferrer" data-bp-naver>네이버 블로그 열기 ↗</a>
      </div>
      <p class="bp-cap">개별 저장은 각 이미지의 ‘저장’(모바일은 ‘열기’ 후 길게 눌러 저장)을 쓰세요.</p>
    </article>`;
  }

  /* ── 이벤트 ── */
  bind(){
    if (this.bound || !this.host) return;
    this.bound = true;
    this.host.addEventListener('click', e => this.onClick(e));
    this.host.addEventListener('change', e => {
      const f = e.target.closest('[data-bp-filter]');
      if (!f) return;
      if (f.dataset.bpFilter === 'published') this.showPublished = !!f.checked;
      if (f.dataset.bpFilter === 'others') this.showOthers = !!f.checked;
      this.render();
    });
    this.host.addEventListener('submit', async e => {
      if (!e.target.closest('[data-bp-setform]')) return;
      e.preventDefault();
      const input = this.host.querySelector('[data-bp-endpoint]');
      const url = String(input && input.value || '').trim();
      try { url ? localStorage.setItem(LS_ENDPOINT, url) : localStorage.removeItem(LS_ENDPOINT); } catch (err) { /* 저장 불가 */ }
      this._setOpen = false;
      this.toast(url ? '연동 주소를 저장했습니다' : '연동 주소를 지웠습니다');
      await this.load();
    });
  }

  onClick(e){
    const btn = e.target.closest('[data-bp-copy],[data-bp-zip],[data-bp-preview],[data-bp-setting],[data-bp-clear],[data-bp-zoom]');
    if (!btn) return;
    if (btn.dataset.bpSetting !== undefined && btn.hasAttribute('data-bp-setting')){
      this._setOpen = !this._setOpen; this.render(); return;
    }
    if (btn.hasAttribute('data-bp-clear')){
      try { localStorage.removeItem(LS_ENDPOINT); } catch (err) { /* */ }
      this._setOpen = false; this.toast('연동 주소를 지웠습니다'); this.load(); return;
    }
    const card = btn.closest('[data-bp-item]');
    const item = card && this.list.items.find(x => x.key === card.dataset.bpItem);
    if (!item) return;
    if (btn.dataset.bpCopy){ this.doCopy(item, btn.dataset.bpCopy, btn); return; }
    if (btn.dataset.bpZoom !== undefined){ this.openZoom(item, btn.dataset.bpZoom); return; }
    if (btn.hasAttribute('data-bp-zip')){ this.downloadZip(item, btn); return; }
    if (btn.hasAttribute('data-bp-preview')){ this.openZoom(item, '00'); return; }
  }

  async doCopy(item, kind, btn){
    const text = copyPayload(item, kind);
    let method = 'clipboard', ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(text); ok = true; }
    } catch (e) { ok = false; }
    if (!ok){
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy'); method = 'execCommand';
        ta.remove();
      } catch (e) { ok = false; }
    }
    this.lastCopy = { kind, item: item.key, text, method, ok, at: Date.now() };
    if (ok){
      const label = { title: '제목', body: '본문', hashtags: '해시태그' }[kind];
      const prev = btn.textContent;
      btn.textContent = label + ' 복사됨 ✓';
      btn.classList.add('done');
      setTimeout(() => { btn.textContent = prev; btn.classList.remove('done'); }, 1500);
      this.toast(label + ' 복사됨 · ' + [...text].length + '자');
    } else {
      this.toast('복사 권한이 없습니다 · 길게 눌러 직접 선택해 주세요');
    }
  }

  async fetchBytes(url){
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }

  filesFor(item){
    const files = [];
    for (const img of item.images){
      if (!img.url) throw new Error(img.slot + '번 이미지 누락');
      files.push({ slot: img.slot, url: img.url, name: imageFileName(img.slot, item.title, extOf(img.url)) });
    }
    return files;
  }

  async downloadZip(item, btn){
    if (btn && btn.disabled) return null;
    const old = btn && btn.textContent;
    try {
      if (btn){ btn.disabled = true; btn.textContent = 'ZIP 만드는 중…'; }
      const files = this.filesFor(item);
      const parts = [];
      for (const f of files) parts.push({ name: f.name, data: await this.fetchBytes(f.url) });
      const bytes = buildZip(parts, this.list.updatedAt && /^\d{4}-\d{2}-\d{2}/.test(this.list.updatedAt) ? new Date(this.list.updatedAt) : undefined);
      const name = zipNameFor(item.title);
      const blob = new Blob([bytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
      this.lastZip = { item: item.key, name, bytes: bytes.length, files: parts.map(p => p.name), at: Date.now() };
      this.toast('ZIP 저장 · 6장 · ' + name);
      return this.lastZip;
    } catch (e) {
      this.toast('ZIP을 만들지 못했습니다 · ' + String((e && e.message) || e));
      return null;
    } finally {
      if (btn){ btn.disabled = false; btn.textContent = old || '이미지 6장 ZIP 저장'; }
    }
  }

  openZoom(item, slot){
    this.closeZoom();
    if (!item.images.some(i => i.url)){ this.toast('이미지가 없습니다'); return; }
    const fig = document.createElement('div');
    fig.id = 'bpZoom'; fig.className = 'bp-zoom';
    const imgs = item.images.map(i => i.url
      ? `<figure data-bp-zslot="${i.slot}"><img src="${esc(i.url)}" alt="${i.slot}번 이미지"><figcaption>${i.slot} · ${esc(imageFileName(i.slot, item.title, extOf(i.url)))}</figcaption></figure>`
      : `<figure class="miss" data-bp-zslot="${i.slot}"><div>${i.slot} 누락</div></figure>`).join('');
    fig.innerHTML = `<div class="bp-zoomhead"><b>${esc(item.title)}</b><span>이미지 6장 · ${esc(shortDate(item.date))}</span><button type="button" aria-label="닫기">×</button></div><div class="bp-zoomgrid">${imgs}</div>`;
    fig.addEventListener('click', ev => { if (ev.target === fig || ev.target.closest('button')) this.closeZoom(); });
    this._esc = ev => { if (ev.key === 'Escape') this.closeZoom(); };
    document.addEventListener('keydown', this._esc);
    document.body.appendChild(fig);
    requestAnimationFrame(() => fig.classList.add('on'));
    const target = fig.querySelector(`[data-bp-zslot="${slot}"]`);
    if (target) target.scrollIntoView({ block: 'nearest' });
    this._zoom = fig;
  }

  closeZoom(){
    if (this._esc){ document.removeEventListener('keydown', this._esc); this._esc = null; }
    if (this._zoom){ this._zoom.remove(); this._zoom = null; }
  }

  destroy(){ this.closeZoom(); }
}

export { ST, ST_LABEL, BLOG_PREP_VERSION, IMAGE_SLOTS, NAVER_BLOG_URL };
