/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · 화면 UI (시설·캐릭터 패널, 업무 지시, 회의실)
   첫 화면에는 패널이 없다. 시설/말을 누르면 열린다.

   v11 패치 (GitHub Issue #4 · 대표님 지시 -mx69f78dnmicg §2)
   1) 지시창 사진 붙여넣기 — 입력창에서 Ctrl+V(paste)한 클립보드 image/* 를
      기존 첨부 파이프라인(축소·용량/개수 제한)으로 첨부 목록에 넣는다.
   2) PC·모바일 사진/파일 첨부 — ＋버튼 파일 선택기( multiple )·드래그 앤 드롭,
      이미지 자동 축소(최대 1280px, 340KB) · 일반 파일 180KB · 1건 900KB/5개 제한.
   3) 첨부 미리보기·개별 삭제(×)·전송 후 초기화 — 썸네일/파일명/용량 칩.
   4) 기존 대화 첨부 렌더링 — Firebase 가 배열을 숫자 키 객체로 돌려줘도
      빠지지 않도록 정규화(attList) 후 이미지/링크로 모두 표시.
   5) 카카오톡식 답장 — 메시지별 '답장' 버튼 → 입력창 위 인용 바 →
      replyTo/replyToId/replyToAuthor/replyToText/replyToAttachment 저장 →
      원문 인용 박스 클릭 시 해당 메시지로 스크롤·하이라이트.
   ───────────────────────────────────────────────────────────── */
import * as D from './park-data.js?v=22';
import { portraitFile } from './park12-horse.js?v=22';
import * as CL from './collab.js?v=22';
import * as U from './usage-core.js?v=22';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmt = ms => D.hhmm(ms);

/* ── v21 ── 메시지 본문 마크다운: 표(| a | b |)·굵게(**…**)·인라인 코드(`…`).
   순서가 핵심이다 — HTML 이스케이프를 먼저 하고, 그 위에 정해진 태그만 붙인다.
   사용자가 쓴 <script>·<img onerror=…> 는 전부 &lt;…&gt; 로 남아 실행되지 않는다(XSS 0). */
const MD_SLOT = '\u0001';
function mdCells(line){
  let s = String(line == null ? '' : line).trim();
  s = s.replace(/^\|/, '').replace(/\|$/, '');
  return s.split('|').map(x => x.trim());
}
const mdRowLike = l => /^\s*\|.*\|\s*$/.test(String(l || ''));
function mdSepLike(l){
  if (!mdRowLike(l)) return false;
  const cells = mdCells(l);
  return cells.length > 0 && cells.every(c => /^:?-{2,}:?$/.test(c));
}
function mdAlign(cell){
  const c = String(cell || '');
  const l = c.startsWith(':'), r = c.endsWith(':');
  return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
}
function mdInline(src){
  const codes = [];
  let s = String(src == null ? '' : src);
  /* 인라인 코드는 자리표시자로 빼 둔다 — 코드 안의 **·@ 를 서식으로 오인하지 않게 */
  s = s.replace(/`([^`\n]+)`/g, (m, c) => { codes.push(c); return MD_SLOT + (codes.length - 1) + MD_SLOT; });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/@([0-9A-Za-z가-힣_]+)/g, (m0, body) => {
    const c = D.rosterOf(body);
    if (!c) return m0;
    return `<span class="ment" data-mention="${c.name}" style="--mc:${c.primary || '#334155'}">@${body}</span>`;
  });
  s = s.replace(new RegExp(MD_SLOT + '(\\d+)' + MD_SLOT, 'g'), (m, k) => `<code>${codes[Number(k)] || ''}</code>`);
  return s;
}
function mdToHtml(src){
  const lines = esc(src).split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length){
    if (mdRowLike(lines[i]) && i + 1 < lines.length && mdSepLike(lines[i + 1])){
      const head = mdCells(lines[i]);
      const aligns = mdCells(lines[i + 1]).map(mdAlign);
      i += 2;
      const rows = [];
      while (i < lines.length && mdRowLike(lines[i])){ rows.push(mdCells(lines[i])); i++; }
      const at = k => (aligns[k] ? ` style="text-align:${aligns[k]}"` : '');
      const th = head.map((c, k) => `<th${at(k)}>${mdInline(c)}</th>`).join('');
      const tb = rows.map(r => `<tr>${head.map((_, k) => `<td${at(k)}>${mdInline(r[k] || '')}</td>`).join('')}</tr>`).join('');
      out.push(`<div class="md-table"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
      continue;
    }
    out.push(mdInline(lines[i]));
    i++;
  }
  return out.join('<br>');
}
const STATUS_CLASS = { '업무 진행':'work', '협업 중':'collab', '휴식':'rest', '출발 대기':'wait', '출발 준비':'wait', '토큰 소진':'off', '업무 완료':'done', '대기':'wait', '업무 대행':'dep' };

/* ── 첨부 파이프라인 상수 (v9l 오피스 app.js 와 같은 값) ── */
const ATT_MAX = 5;                        /* 메시지 1건 첨부 개수 */
const ATT_IMG_BYTES = 340 * 1024;         /* 사진 1장 상한(축소 후) */
const ATT_FILE_BYTES = 180 * 1024;        /* 일반 파일 1개 상한(원본) */
const ATT_TOTAL_BYTES = 900 * 1024;       /* 메시지 1건 전체 상한 */
const ATT_IMG_MAXPX = 1280;               /* 사진 긴 변 상한 */
const ATT_HINT = '사진은 자동 축소 · ＋ 또는 드래그 · Ctrl+V 붙여넣기';

function dataUrlBytes(u){
  const s = String(u || '');
  const i = s.indexOf(',');
  return i < 0 ? 0 : Math.round((s.length - i - 1) * 0.75);
}
function fmtBytes(n){
  n = Number(n) || 0;
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + 'KB';
  return (n / 1024 / 1024).toFixed(1) + 'MB';
}
/* Firebase 는 배열을 숫자 키 객체로 돌려줄 수 있다 → 두 모양 모두 받는다 */
function attList(m){
  const raw = m && m.attachments;
  const arr = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : []);
  return arr.filter(a => a && typeof a === 'object' && a.dataUrl);
}
const attIsImage = a => /^image\//.test(String((a && a.type) || ''));
function snippet(s, n = 140){
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}
/* 답장 메타데이터 정규화 — replyToId(신규) / replyTo(구버전) 둘 다 읽는다 */
function replyOf(m){
  if (!m) return null;
  const id = m.replyToId || m.replyTo;
  if (!id) return null;
  return {
    id: String(id),
    author: String(m.replyToAuthor || ''),
    text: String(m.replyToText || ''),
    attachment: !!(m.replyToAttachment || m.replyToHasAttachment)
  };
}
/* 클립보드에서 파일만 뽑는다 (items → files 순, 중복 제거) */
function clipboardFiles(dt){
  if (!dt) return [];
  const out = [];
  try{
    const items = dt.items ? Array.from(dt.items) : [];
    for (const it of items){
      if (!it || it.kind !== 'file' || typeof it.getAsFile !== 'function') continue;
      const f = it.getAsFile();
      if (f) out.push(f);
    }
  }catch(e){ /* Safari 구버전: items 접근 실패 → files 로 넘어간다 */ }
  if (!out.length && dt.files && dt.files.length) out.push(...Array.from(dt.files));
  const seen = new Set();
  return out.filter(f => {
    const k = (f.name || '') + '|' + (f.size || 0) + '|' + (f.type || '');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function stampName(){
  const d = new Date();
  const p = v => String(v).padStart(2, '0');
  return '붙여넣은사진-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
/* 회의실 쓰기 — 기존 sendMessage 와 같은 경로·모양에 답장 메타데이터를 더한다.
   (park-data.js 의 sendMessage 가 세 번째 인자를 받게 되면 그대로 위임해도 된다) */
async function sendParkMessage(text, attachments, extra){
  const atts = (attachments || []).filter(a => a && a.dataUrl)
    .map(a => ({ name: a.name, type: a.type, size: a.size, dataUrl: a.dataUrl }));
  /* 데이터 계층이 발송 당시 대상 스냅샷(targets)·업무/일반 구분을 함께 저장한다. */
  return D.sendMessage(text, atts, extra || {});
}

/* ── 새 요소 스타일 (park.css 로 옮겨도 되는 임시 블록 · 같은 선택자면 park.css 가 이긴다) ── */
function ensureChatStyle(){
  if (document.getElementById('pickle-attach-style')) return;
  const s = document.createElement('style');
  s.id = 'pickle-attach-style';
  s.textContent = `
.attfile{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.attlist{display:flex;flex-wrap:wrap;gap:4px;overflow-x:hidden;overflow-y:auto;flex:1;min-width:0;max-height:150px;scrollbar-width:thin}
.attlist:empty{display:none}
.attlist .att{display:inline-flex;align-items:center;gap:5px;padding:2px 6px 2px 3px;border-radius:8px;
  background:rgba(29,36,42,.06);font-size:10px;color:#4d5962;white-space:nowrap;max-width:100%}
.attlist .att img{width:22px;height:22px;object-fit:cover;border-radius:5px;flex:none;display:block}
.attlist .att i{width:22px;height:22px;display:grid;place-items:center;background:rgba(29,36,42,.07);border-radius:5px;flex:none;font-style:normal;font-size:11px}
.attlist .att b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:104px}
.attlist .att em{font-style:normal;color:#8b959c;font-size:9.5px}
.attlist .att button{width:16px;height:16px;border-radius:50%;line-height:1;font-size:11px;color:#7d8890;background:rgba(29,36,42,.07);flex:none}
.attlist .att button:hover{background:rgba(141,67,67,.16);color:#8d4343}
.compose.dragover{outline:2px dashed rgba(47,108,143,.55);outline-offset:2px}
.atthint{margin:6px 2px 0;font-size:9.5px;color:#9aa4ab;letter-spacing:.01em}
.compose .attbtn{flex:none}
.rbbar{display:flex;align-items:center;gap:8px;margin:0 0 8px;padding:7px 9px;border-radius:10px;
  background:rgba(47,108,143,.08);border:1px solid rgba(47,108,143,.18)}
.rbbar .rbmark{font-size:13px;color:#2f6c8f;flex:none}
.rbbar .rbbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.rbbar .rbbody b{font-size:10.5px;color:#255b78}
.rbbar .rbbody em{font-style:normal;font-size:10.5px;color:#5d6b74;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rbbar .rbclose{width:20px;height:20px;border-radius:50%;font-size:13px;line-height:1;color:#6b767d;background:rgba(29,36,42,.06);flex:none}
.mhead .at{margin-right:auto}
.replybtn{font-size:9.5px;padding:2px 7px;border-radius:999px;color:#5c6a72;background:rgba(29,36,42,.06)}
.replybtn:hover{background:rgba(29,36,42,.12)}
.msgquote{display:flex;flex-direction:column;gap:1px;width:100%;text-align:left;margin:0 0 6px;padding:6px 8px;
  border-radius:8px;background:rgba(29,36,42,.05);border-left:3px solid rgba(169,133,79,.55)}
.msgquote b{font-size:10px;color:#7a5f34}
.msgquote span{font-size:10.5px;color:#6b767d;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.msg.flash{box-shadow:0 0 0 2px rgba(169,133,79,.5)}
.matts .att-img{cursor:zoom-in}
#attZoom{position:fixed;inset:0;z-index:80;display:none;place-items:center;background:rgba(8,12,16,.86);padding:20px;cursor:zoom-out}
#attZoom.on{display:grid}
#attZoom img{max-width:min(92vw,900px);max-height:86vh;border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,.5);background:#fff}
#attZoom figcaption{position:fixed;left:0;right:0;bottom:18px;text-align:center;color:#f2ece0;font-size:11.5px;letter-spacing:.01em}
@media (max-width:720px){
  .attlist .att b{max-width:72px}
  #attZoom img{max-height:78vh}
}`;
  document.head.appendChild(s);
}

export class ParkUI {
  constructor({ scene, onLogin, onLogout }){
    this.scene = scene;
    this.onLogin = onLogin;
    this.onLogout = onLogout;
    this.view = null;
    this.editing = null;
    this.filter = 'open';
    this.query = '';
    this.attachments = [];
    this.replyTo = null;
    this.mentionSel = { all: false, names: [] };
    /* v21: @호출 칩 접힘 상태 — null 이면 화면 폭으로 결정(모바일 접힘·PC 펼침) */
    this._mpickOpen = null;
    this.msgLimit = 60;
    this._zoomEl = null;
    this._msgById = new Map();
    this.toastEl = document.getElementById('toast');
    this.dock = null;
    this.lastFacilityKey = null;
    this.monitorOwner = '';
    this.ownerFilter = null;
    this._forceSel = null;
    this._forceText = null;
    this.drawer = document.getElementById('drawer');
    this.titleEl = document.getElementById('dTitle');
    this.bodyEl = document.getElementById('dBody');
    this.kickerEl = document.getElementById('dKicker');
    this.overviewBtn = document.getElementById('overviewBtn');
    this.wideBtn = document.getElementById('wideBtn');
    ensureChatStyle();
    this.bind();
  }

  bind(){
    document.getElementById('dClose').addEventListener('click', () => this.collapseOrClose());
    if (this.wideBtn) this.wideBtn.addEventListener('click', () => this.toggleWide());
    document.getElementById('overviewBtn').addEventListener('click', () => { this.close(); this.scene.resetView(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (this._receiptOpen){ this.closeReceipt(); e.preventDefault(); return; }
      if (this._zoomEl && this._zoomEl.classList.contains('on')){ this.closeZoom(); return; }
      if (this.replyTo){ this.cancelReply(); e.preventDefault(); return; }
      if (this.view){ this.collapseOrClose(); }
    });
    document.addEventListener('click', e => {
      if (!this._receiptOpen) return;
      if (e.target.closest && (e.target.closest('#receiptPop') || e.target.closest('[data-receipt]'))) return;
      this.closeReceipt();
    });
    this.bodyEl.addEventListener('click', e => this.onClick(e));
    /* 모바일 카드 전환 칩 띠는 #dBody 바깥(드로어 머리말 아래)이라 별도 위임이 필요하다. */
    const csEl = document.getElementById('cstrip');
    if (csEl) csEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-cstrip]');
      if (btn) this.switchChar(btn.dataset.cstrip);
    });
    this.bodyEl.addEventListener('submit', e => this.onSubmit(e));
    this.bodyEl.addEventListener('change', e => this.onChange(e));
    this.bodyEl.addEventListener('input', e => this.onInput(e));
    this.bodyEl.addEventListener('paste', e => this.onPaste(e));
    /* 드래그 앤 드롭 (PC) — 지시창 위에 파일을 떨어뜨리면 첨부 */
    const formOf = e => (e.target && e.target.closest ? e.target.closest('form.compose') : null);
    const hasFiles = e => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
    this.bodyEl.addEventListener('dragenter', e => {
      const f = formOf(e);
      if (!f || !hasFiles(e)) return;
      e.preventDefault(); f.classList.add('dragover');
    });
    this.bodyEl.addEventListener('dragover', e => {
      const f = formOf(e);
      if (!f || !hasFiles(e)) return;
      e.preventDefault(); f.classList.add('dragover');
    });
    this.bodyEl.addEventListener('dragleave', e => {
      const f = formOf(e);
      if (!f) return;
      if (!e.relatedTarget || !f.contains(e.relatedTarget)) f.classList.remove('dragover');
    });
    this.bodyEl.addEventListener('drop', e => {
      const f = formOf(e);
      if (!f){ if (hasFiles(e)) e.preventDefault(); return; }   /* 브라우저가 파일을 열지 않게 */
      e.preventDefault(); f.classList.remove('dragover');
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length) this.addFiles(dt.files, f);
    });
    this.bodyEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.matches('[data-compose]')){
        e.preventDefault();
        const form = e.target.closest('form');
        if (form) form.requestSubmit();
      }
    });
    D.on('data', () => this.refresh());
    D.on('toss', rec => this.onToss(rec));
    /* v13l: 창 폭이 바뀌면(폰 회전·리사이즈) '전체 보기' 자리·노출을 다시 판단한다 */
    window.addEventListener('resize', () => { this.syncOverviewBtn(); this.syncWideBtn(); });
    /* v21: 모바일 키보드가 올라오면 visualViewport 높이가 줄어든다 → 드로어·대화 목록을 그만큼 줄여
       입력창이 화면 밖(키보드 아래)으로 밀리지 않게 한다. */
    this.bindViewport();
    this.scene.onPick = pick => {
      if (!pick){ if (this.view) this.close(); return; }
      if (pick.type === 'facility') this.openFacility(pick.key);
      else if (pick.type === 'char') this.openChar(pick.key);
      else if (pick.type === 'ceo') this.openFacility('hq');
    };
  }

  /* ── 열기/닫기 ── */
  /* 모니터 클릭 → 그 비서의 지시 화면. 드로어 담당 고정 + @이름 자동 입력 + 담당 업무 필터. */
  focusMonitor(key){
    const c = D.CHARS.find(x => x.key === key) || D.deriveCharacters().find(x => x.key === key);
    if (!c) return false;
    const name = c.name;
    const ta = this.bodyEl.querySelector('textarea[name=text]');
    const draft = ta ? ta.value : '';
    this.monitorOwner = name;
    this.ownerFilter = name;
    this._forceSel = name;
    this._forceText = draft.trim() ? draft : '@' + name + ' ';
    if (this.scene) this.scene.monitorSel = key;
    if (this.view && this.view.type === 'facility' && this.view.key === 'hq'){
      this.showDock(false);
      this.showDrawer(true);
      this.render();
    } else {
      this.openFacility('hq');
      if (this.isCompact()) this.openDetail();
    }
    if (this.scene && this.scene.refreshInterior) this.scene.refreshInterior();
    return true;
  }

  /* 모니터 관리 선택 해제 */
  clearMonitor(){
    this.monitorOwner = '';
    this.ownerFilter = null;
    this._forceSel = '';
    this._forceText = '';
    if (this.scene) this.scene.monitorSel = null;
    if (this.view && this.view.key === 'hq') this.render();
    if (this.scene && this.scene.refreshInterior) this.scene.refreshInterior();
  }

  openFacility(key){
    clearTimeout(this._charTimer);
    this.closeReceipt();
    if (key !== 'club') this.replyTo = null;   /* 답장 인용은 회의실에서만 */
    /* v17(6순위): 회의실 메시지는 이 화면을 열 때만 구독한다(첫 화면 전송량 0B). */
    if (key === 'club' && D.watchMessages) D.watchMessages();
    /* v21: 클럽하우스를 열 때는 항상 최신글(최하단) — 직전 스크롤 위치를 이어받지 않는다. */
    if (key === 'club') this._chatStick = true;
    this.view = { type: 'facility', key };
    this.scene.follow = null;
    this.scene.facilityView(key);
    this.lastFacilityKey = key;
    this.presentView();
  }

  /* 모바일: 클럽하우스만 즉시 채팅, 나머지는 실사 먼저 + 하단 축소 바 */
  isCompact(){ return window.matchMedia('(max-width: 860px)').matches; }

  presentView(){
    if (this.view && this.isCompact() && this.view.key !== 'club'){
      this.showDrawer(false);
      this.renderDock();
      this.showDock(true);
      return false;
    }
    this.showDock(false);
    this.showDrawer(true);
    this.render();
    return true;
  }

  openDetail(){
    if (!this.view) return;
    this.showDock(false);
    this.showDrawer(true);
    this.render();
  }

  ensureDock(){
    if (this.dock) return this.dock;
    const d = document.createElement('div');
    d.id = 'fdock';
    d.hidden = true;
    d.innerHTML = `<span class="fd-grip" aria-hidden="true"></span>
      <div class="fd-main"><span class="fd-kicker"></span><b class="fd-title"></b></div>
      <div class="fd-chips"></div>
      <span class="fd-open">상세<i aria-hidden="true">↑</i></span>`;
    d.addEventListener('click', e => {
      const chip = e.target.closest('[data-char]');
      if (chip){ this.openChar(chip.dataset.char); return; }
      this.openDetail();
    });
    document.body.appendChild(d);
    this.dock = d;
    return d;
  }

  renderDock(){
    const d = this.ensureDock();
    if (!this.view) return;
    const meta = {
      course: ['RACE COURSE', '경마장'], stable: ['STABLE', '마구간'],
      hq: ['OPERATIONS', '운영본부'], club: ['CLUBHOUSE', '클럽하우스'],
      manage: ['MANAGEMENT', '관리센터'], records: ['ARCHIVE', '기록실']
    }[this.view.key] || ['', ''];
    d.querySelector('.fd-kicker').textContent = meta[0];
    d.querySelector('.fd-title').textContent = meta[1] || this.view.key;
    const chars = D.deriveCharacters();
    let list = [];
    if (this.view.key === 'course') list = chars.filter(c => ['work', 'collab', 'done'].includes(c.status));
    else if (this.view.key === 'stable') list = chars.filter(c => ['rest', 'wait', 'exhausted'].includes(c.status));
    else if (this.view.key === 'hq') list = chars;
    const chips = d.querySelector('.fd-chips');
    chips.innerHTML = list.map(c => `<button type="button" class="fd-chip" data-char="${esc(c.key)}" aria-label="${esc(c.name)} 상세">
      <i style="background:${c.silk};color:${c.silkFg || '#fff'}">${c.no}</i><span>${esc(c.name)}</span></button>`).join('');
    chips.hidden = !list.length;
  }

  showDock(on){
    const d = on ? this.ensureDock() : this.dock;
    if (!d) return;
    d.hidden = !on;
    document.body.classList.toggle('has-dock', !!on);
    if (on && this.view) this.renderDock();
  }

  collapseOrClose(){
    clearTimeout(this._charTimer);
    if (this.isCompact() && this.lastFacilityKey){
      this.replyTo = null;
      this.openFacility(this.lastFacilityKey);
      return;
    }
    this.close();
  }

  /* 클릭 → 0.9s 3/4 앞측면 줌인 → 도착과 동시에 익살 표정 0.45s → 상세 카드 */
  openChar(key, { instant = false, stay = false } = {}){
    clearTimeout(this._charTimer);
    this.closeReceipt();
    this.replyTo = null;
    this.view = { type: 'char', key };
    this.scene.setSelected(key);
    this.showDrawer(false);
    this.showDock(false);
    /* v13g 마구간: 마방의 말을 눌렀을 때는 마구간 화면에 머문 채 카드만 연다 */
    if (!stay) this.scene.focusCharacter(key);
    const wait = instant ? 0 : (this.scene.reducedMotion ? 700 : 1400);
    this._charTimer = setTimeout(() => {
      if (!this.view || this.view.key !== key) return;
      this.showDrawer(true);
      this.render();
    }, wait);
  }

  /* ── v22 P2-A: 토글 전 '바닥 여부'를 확인해 토글 후 최하단으로 보정 ──
     넓게 보기(폭 변경)·@호출 칩(입력창 높이 변경)은 대화 영역의 높이를 바꿔 scrollTop 이
     바닥에서 떨어진다. 사용자가 최신글을 보고 있었으면(_chatStick 또는 바닥 56px 이내)
     토글 후에도 scrollTop = scrollHeight 로 되돌린다. 위를 읽고 있었으면 자리를 지킨다. */
  _chatGap(chat){ return chat ? Math.max(0, chat.scrollHeight - chat.scrollTop - chat.clientHeight) : 0; }
  _chatAtBottom(){
    if (this._chatStick === false) return false;
    const chat = this.bodyEl.querySelector('.chat');
    return !chat || this._chatGap(chat) < 56;
  }
  _restickAfterToggle(stick){
    if (!stick) return;
    this._chatStick = true;
    const chat = this.bodyEl.querySelector('.chat');
    if (!chat) return;
    const go = () => { if (chat.isConnected && this._chatStick !== false) chat.scrollTop = chat.scrollHeight; };
    go();
    requestAnimationFrame(go);
    /* 폭 전환 애니메이션(.24s)이 끝난 뒤 한 번 더 — 줄바꿈으로 scrollHeight 가 늦게 늘어난다 */
    setTimeout(go, 300);
  }

  showDrawer(on){
    if (on){
      /* v21: 드로어를 새로 열 때는 항상 최하단(최신글)에서 시작한다.
         직전에 위로 올려 과거 글을 읽었더라도 다시 열면 _chatStick 을 되돌린다. */
      if (this.drawer.hidden && this.view && this.view.type === 'facility' && this.view.key === 'club') this._chatStick = true;
      this.drawer.hidden = false;
      document.body.classList.add('has-drawer', 'drawer-open');
      requestAnimationFrame(() => this.drawer.classList.add('in'));
    } else {
      this.drawer.hidden = true;
      this.drawer.classList.remove('in');
      document.body.classList.remove('has-drawer', 'drawer-open');
    }
    /* v13l — 모바일(compact) 시설 내부에서는 드로어를 접어도(하단 축소 바만 보이는 기본 상태)
       '전체 보기'(L0 복귀) 버튼이 늘 보여야 한다. 예전엔 showDrawer(false) 가 무조건 숨겨서
       모바일에서 상세를 닫으면 나갈 길이 없었다(2026-12-05 대표님 스크린샷).
       버튼 자리는 톱바 ⚙️·날짜 필과 겹치지 않게 왼쪽 위로 옮긴다(.mobile-float). */
    this.syncOverviewBtn();
    this.syncWideBtn();
    this.applyViewport();
    /* 드로어 폭만큼 스테이지를 비켜 준다 — 가려지는 말이 없도록(데스크톱) */
    if (this.scene && this.scene.applyTransform) requestAnimationFrame(() => this.scene.applyTransform(true));
  }

  /* v13l: '전체 보기' 버튼 노출 규칙 — 시설/인물 화면이 열려 있으면 모바일에서도 항상 보인다.
     L0(공원 전체)로 돌아오면(view == null) 숨긴다. */
  syncOverviewBtn(){
    const compact = this.isCompact();
    const open = !!this.view;
    const float = compact && open;
    this.overviewBtn.classList.toggle('mobile-float', float);
    this.overviewBtn.hidden = !((!this.drawer.hidden) || float);
  }

  /* ── v21: PC ‘넓게 보기’(424px ↔ min(860px, 70vw)) ──
     클럽하우스에서만 노출·적용한다. 모바일은 이미 드로어가 전체 폭이라 버튼을 숨긴다. */
  syncWideBtn(){
    if (!this.wideBtn) return;
    const isClub = !!(this.view && this.view.type === 'facility' && this.view.key === 'club');
    /* v22 P2-B: 넓게 보기 상태에서 창이 compact(≤860px)로 좁아지면 wide 를 반드시 뺀다.
       그러지 않으면 좁아진 창에서 드로어가 70vw 로 찌그러지고 스테이지 보정도 어긋난다. */
    if (this.isCompact() && this.drawer.classList.contains('wide')){
      const stick = this._chatAtBottom();
      this.drawer.classList.remove('wide');
      this._restickAfterToggle(stick);
      if (this.scene && this.scene.applyTransform) requestAnimationFrame(() => this.scene.applyTransform(true));
    }
    const show = isClub && !this.isCompact();
    this.wideBtn.hidden = !show;
    const wide = this.drawer.classList.contains('wide');
    this.wideBtn.textContent = wide ? '원래 크기' : '넓게 보기';
    this.wideBtn.setAttribute('aria-pressed', String(wide));
    this.wideBtn.setAttribute('title', wide ? '클럽하우스를 424px 로 되돌립니다' : '클럽하우스를 넓게 봅니다');
    if (!isClub) this.drawer.classList.remove('wide');
  }

  toggleWide(force){
    /* v22 P2-B: 모바일 폭에서는 넓게 보기 자체를 적용하지 않는다(버튼도 숨김). */
    if (this.isCompact()){ this.syncWideBtn(); return; }
    const on = force == null ? !this.drawer.classList.contains('wide') : !!force;
    const stick = this._chatAtBottom();      /* v22 P2-A — 토글 전 바닥 여부 */
    this.drawer.classList.toggle('wide', on);
    this.syncWideBtn();
    this._restickAfterToggle(stick);
    if (this.scene && this.scene.applyTransform) this.scene.applyTransform(true);
  }

  /* ── v21: 모바일 키보드(visualViewport) ──
     iOS Safari 는 키보드가 올라와도 layout viewport 를 줄이지 않는다. 그래서 고정 드로어의
     아래쪽이 키보드에 가려진다 — visualViewport.height/offsetTop 으로 가린 만큼 드로어를 올리고,
     남은 높이 안에 대화 목록과 입력창이 모두 들어오게 한다. (park12.css 의 --vvh/--vvb) */
  bindViewport(){
    const vv = window.visualViewport;
    this.applyViewport();
    if (!vv) return;
    let raf = 0;
    const kick = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; this.applyViewport(); });
    };
    vv.addEventListener('resize', kick);
    vv.addEventListener('scroll', kick);
    this._vvKick = kick;
  }

  applyViewport(){
    const vv = window.visualViewport;
    const root = document.documentElement;
    if (!vv){ root.style.removeProperty('--vvh'); root.style.removeProperty('--vvb'); return; }
    const h = Math.round(vv.height);
    const covered = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
    root.style.setProperty('--vvh', h + 'px');
    root.style.setProperty('--vvb', covered + 'px');
    /* 키보드가 올라와 대화 영역이 줄면, 최하단 고정 중일 때는 최신글이 계속 보이게 다시 맞춘다. */
    const chat = this.bodyEl.querySelector('.chat');
    if (chat && this._chatStick !== false && chat.isConnected){
      requestAnimationFrame(() => { if (chat.isConnected && this._chatStick !== false) chat.scrollTop = chat.scrollHeight; });
    }
  }

  close(){
    clearTimeout(this._charTimer);
    this.closeReceipt();
    this.view = null;
    this.editing = null;
    this.attachments = [];
    this.replyTo = null;
    this.mentionSel = { all: false, names: [] };
    this._mpickOpen = null;
    /* v21: 드로어를 닫으면 다음에 열 때는 최하단(최신글)에서 시작한다. */
    this._chatStick = true;
    this.monitorOwner = '';
    this.ownerFilter = null;
    this._forceSel = null;
    this._forceText = null;
    if (this.scene) this.scene.monitorSel = null;
    this.closeZoom();
    this.showDrawer(false);
    this.showDock(false);
    this.lastFacilityKey = null;
    this.scene.follow = null;
    this.scene.pendingFollow = null;
    this.scene.setSelected(null);
    this.scene.resetView();
  }

  refresh(){
    if (!this.view) return;
    const active = document.activeElement;
    if (active && this.drawer.contains(active) && /INPUT|TEXTAREA|SELECT/.test(active.tagName)){
      this.needsRender = true;
      /* v20: 입력 중에도 대화 목록은 갱신한다(폼·글자는 그대로). 최신글이 안 보이던 문제 해결. */
      if (this.view.type === 'facility' && this.view.key === 'club' && this.updateChatOnly()) return;
      return;
    }
    this.render();
  }

  /* ── 렌더 ── */
  render(){
    if (!this.view) return;
    this.closeReceipt();
    this.needsRender = false;
    /* v20 카카오톡 스타일 레이아웃은 클럽하우스에서만(다른 카드는 그대로) */
    this.drawer.classList.toggle('club-kakao', this.view.type === 'facility' && this.view.key === 'club');
    if (this.view.type === 'char') this.renderChar(this.view.key);
    else if (this.view.key === 'course') this.renderCourse();
    else if (this.view.key === 'stable') this.renderStable();
    else if (this.view.key === 'hq') this.renderHQ();
    else if (this.view.key === 'club') this.renderClub();
    this.renderCStrip(this.view.type === 'char' ? this.view.key : null);
    this.syncWideBtn();
  }

  /* Issue #3 ⑦ — 모바일에서 카드가 열린 뒤 다른 말로 전환하는 동선.
     예전엔 말 히트박스(y≈520~730)가 드로어(아래 66%)에 덮이고 도크도 숨겨져
     첫 선택 뒤에는 카드를 닫는 것 말고는 다른 비서로 갈 길이 없었다.
     드로어 머리말 바로 아래에 말 전환 칩 띠를 고정한다(PC는 숨김). */
  renderCStrip(activeKey){
    const el = document.getElementById('cstrip');
    if (!el) return;
    if (!activeKey || !this.isCompact()){ el.hidden = true; el.innerHTML = ''; return; }
    const chars = D.deriveCharacters();
    el.innerHTML = chars.map(c => `<button type="button" class="cchip${c.key === activeKey ? ' on' : ''}" data-cstrip="${esc(c.key)}" aria-label="${esc(c.name)} 카드로 전환"${c.key === activeKey ? ' aria-current="true"' : ''}>
      <i style="background:${c.silk};color:${c.silkFg || '#fff'}">${c.no}</i><span>${esc(c.name)}</span></button>`).join('');
    el.hidden = false;
    const on = el.querySelector('.cchip.on');
    if (on && on.scrollIntoView) { try{ on.scrollIntoView({ block:'nearest', inline:'center' }); }catch(e){} }
  }

  /* 카드 → 카드 전환(모바일). 드로어를 닫았다 다시 열지 않고 내용만 바꾼다. */
  switchChar(key){
    if (!key) return;
    clearTimeout(this._charTimer);
    this.closeReceipt();
    this.replyTo = null;
    this.view = { type: 'char', key };
    this.scene.setSelected(key);
    /* v15: 메인 L0 은 정적 이미지 — 카드 전환만으로 경마장으로 튀지 않게, 코스에서만 따라간다. */
    if (this.isCompact() && this.scene.view === 'course') this.scene.followCharacter(key);
    this.showDrawer(true);
    this.render();
  }

  setHead(kicker, title){
    this.kickerEl.textContent = kicker;
    this.titleEl.textContent = title;
  }

  footer(){
    const at = D.store.dataAt ? fmt(D.store.dataAt) : '—';
    return `<div class="p-foot">${D.store.mode === 'demo' ? '데모 데이터 · 실제 회의실에는 저장되지 않음' : '실시간 Firebase'} · AI 호출 없음 · 동기화 ${esc(at)}</div>`;
  }

  charsInStatus(list){
    return D.deriveCharacters().filter(c => list.includes(c.status));
  }

  charRow(c, opts = {}){
    const cls = STATUS_CLASS[c.label] || 'wait';
    /* 보드(RACE BOARD)와 같은 규칙 — 상태와 무관하게 저장된 진행률을 그대로 보여 준다 */
    const prog = c.progress != null ? c.progress + '%' : (c.token.exhausted ? '토큰 소진' : '미확인');
    return `<button class="lrow" type="button" data-char="${esc(c.key)}">
      <span class="lno" style="background:${c.silk};color:${c.silkFg || '#fff'}">${c.no}</span>
      <span class="lmain"><b>${esc(c.name)}</b><em>${esc(c.task ? c.task.title : c.duties || '')}</em></span>
      <span class="lmeta"><i class="chip ${cls}">${esc(c.label)}</i><u>${esc(prog)}</u></span>
    </button>`;
  }

  renderCourse(){
    this.setHead('RACE COURSE', '경마장');
    const chars = D.deriveCharacters();
    const onTrack = chars.filter(c => ['work', 'collab', 'done'].includes(c.status));
    const collab = chars.filter(c => c.status === 'collab').length;
    const waiting = chars.filter(c => ['rest', 'wait', 'exhausted'].includes(c.status)).length;
    this.bodyEl.innerHTML = `
      <p class="p-desc">저장된 업무 진행률만큼 ${chars.length}개 레인을 달립니다. 진행률이 기록되지 않은 업무는 출발선에서 기다립니다.</p>
      <div class="p-stats p-stats4"><div><b>${onTrack.length}</b><span>트랙 위</span></div><div><b>${collab}</b><span>협업 중</span></div><div><b>${waiting}</b><span>마구간</span></div><div><b>${chars.length}</b><span>전체</span></div></div>
      <div class="lane-list">${chars.map(c => this.charRow(c)).join('')}</div>
      <div class="p-note">진행률은 비서가 남긴 실제 값입니다. 시간이 지나도 임의로 올라가지 않습니다.</div>
      ${this.footer()}`;
  }

  renderStable(){
    this.setHead('STABLE', '마구간');
    const chars = D.deriveCharacters();
    const here = chars.filter(c => ['rest', 'wait', 'exhausted'].includes(c.status));
    this.bodyEl.innerHTML = `
      <p class="p-desc">대기·휴식·토큰 소진 비서가 머무는 곳입니다. 토큰 정보가 없으면 추정하지 않고 ‘미확인’으로 표시합니다.</p>
      <div class="lane-list">${here.map(c => this.charRow(c)).join('')}</div>
      ${here.length === 0 ? '<div class="empty">지금은 모두 레이스코스에 있습니다.</div>' : ''}
      ${this.footer()}`;
  }

  renderHQ(){
    this.setHead('OPERATIONS', '운영본부');
    const list = this.taskList();
    const handoffs = D.handoffsList().slice(0, 6);
    /* 모니터를 눌러 들어온 경우: 담당 고정 + 지시창 @이름 자동 채움.
       다시 그릴 때(데이터 갱신) 이미 입력 중인 내용은 지우지 않는다. */
    const prevTa = this.bodyEl.querySelector('textarea[name=text]');
    const prevSel = this.bodyEl.querySelector('select[name=owner]');
    const draft = this._forceText != null ? this._forceText : (prevTa ? prevTa.value : '');
    const sel = this._forceSel != null ? this._forceSel : (prevSel ? prevSel.value : '');
    this._forceText = null;
    this._forceSel = null;
    const banner = this.monitorOwner
      ? `<div class="monbanner"><b>${esc(this.monitorOwner)}</b> 모니터 관리 중 · 담당 업무만 표시<button type="button" data-monitor-clear>전체로</button></div>`
      : '';
    this.bodyEl.innerHTML = `
      ${banner}
      <p class="p-desc">대표님 자리입니다. 지시를 내리면 회의실로 전달되고 담당 비서가 확인합니다.</p>
      ${CL.countersHtml()}
      ${this.usageSectionHtml()}
      <form class="compose" data-form="instruct">
        <div class="crow">
          <select name="owner" aria-label="담당">
            <option value="">전체</option>
            ${D.MENTION_ROSTER.map(c => `<option value="${c.name}"${c.name === sel ? ' selected' : ''}>${c.name}</option>`).join('')}
          </select>
          <button class="attbtn" type="button" data-att-pick title="사진·파일 첨부" aria-label="사진·파일 첨부">＋</button>
          <input type="file" class="attfile" data-att multiple tabindex="-1" aria-hidden="true">
          <span class="attlist" data-att-tray${this.attachments.length ? '' : ' hidden'}>${this.attachments.map((a, i) => this.attChip(a, i)).join('')}</span>
          <button class="send" type="submit">지시 보내기</button>
        </div>
        <textarea name="text" rows="2" placeholder="@전체 새 지시를 입력하세요 · 사진은 Ctrl+V" data-compose>${esc(draft)}</textarea>
        <p class="atthint">${ATT_HINT}</p>
      </form>
      <div class="p-sec"><span>업무 현황 <em style="font-style:normal;font-size:9.5px;opacity:.55;margin-left:4px">(완료 제외)</em></span><i>${list.length} / ${D.taskView().length}건</i></div>
      <div class="tools">
        <div class="chips">
          ${this.filterChip('open', '진행·확인')}${this.filterChip('진행중', '진행')}${this.filterChip('대기', '대기')}${this.filterChip('완료', '완료')}${this.filterChip('all', '전체')}
        </div>
        <input class="search" type="search" placeholder="검색" value="${esc(this.query)}" data-task-search aria-label="업무 검색">
      </div>
      <div class="tasks">${list.map(t => this.taskRow(t)).join('') || '<div class="empty">표시할 업무가 없습니다.</div>'}</div>
      <div class="p-sec"><span>인계 내역</span><i>${handoffs.length}건</i></div>
      <div class="handoffs">${handoffs.map(h => `<div class="hoff">
          <span class="hfrom">${esc(h.from)}</span><span class="arrow">→</span><span class="hto">${esc(h.to)}</span>
          <em>${esc(h.title || '')}</em>
          <i>${h.progress == null ? '진행률 미확인' : h.progress + '%'} · ${esc(fmt(h.at))} · ${esc(h.reason || '토큰 소진')}</i>
        </div>`).join('') || '<div class="empty">아직 인계 기록이 없습니다.</div>'}</div>
      ${this.footer()}`;
  }

  /* ═══════════════════════════════════════════════════════════
     v22 — 8인 사용량 상태 (상태 3값 · 04:00 리셋 · 04:10 핑 · 1탭 자기보고)
     · 퍼센트·추정 수치를 만들지 않는다. 정상 / 한도 도달(확정) / 미확인(사유)만.
     · 매일 04:00 KST 리셋이 지나면 이전 미확인·한도는 '정상(가정 · 리셋 시각 경과)'.
     · 티켓은 읽기 전용 안내(자동 사용·구매 버튼 없음).
     · 동의 원장(office/usage/consent/{key})이 없는 타 비서는 '미확인(동의 없음)'.
     ═══════════════════════════════════════════════════════════ */
  lastSpeakMap(){
    const map = {};
    let rows = [];
    try{ rows = D.messagesView ? D.messagesView() : []; }catch(e){ rows = []; }
    for (const m of rows){
      const n = D.normPerson ? D.normPerson(m.byName || m.by) : String(m.by || '');
      if (!n) continue;
      map[n] = Math.max(map[n] || 0, m.at || 0);
    }
    return map;
  }

  usageOfChar(c, opts = {}){
    const now = opts.now || D.nowMs();
    const usage = D.S.usage || {};
    return U.resolveUsage({
      key: c.key, name: c.name, usage,
      limits: D.S.limits || {}, handover: D.S.handover || null,
      lastSpeakAt: (opts.lastSpeak || this.lastSpeakMap())[c.name] || 0,
      viewer: D.store.me || '', now
    });
  }

  usageSectionHtml(){
    const usage = D.S.usage || {};
    const lastSpeak = this.lastSpeakMap();
    const now = D.nowMs();
    const cards = D.deriveCharacters().map(c => this.usageCardHtml(c, { usage, lastSpeak, now })).join('');
    return `<div class="p-sec"><span>비서 사용량 <em class="u-hint">상태 3값</em></span><i>8인 · 04:00 리셋</i></div>
      <p class="u-legend">퍼센트 대신 <b>정상</b> · <b>한도 도달(확정)</b> · <b>미확인(사유)</b> 으로만 적습니다. 매일 04:00 KST 리셋이 지나면 이전 근거는 <b>정상(가정 · 리셋 시각 경과)</b>으로 표시합니다.</p>
      <div class="u-grid" data-usage-grid>${cards}</div>
      <p class="u-note">티켓은 읽기 전용 안내만 표시합니다 — 이 화면에서 자동 사용·구매하지 않습니다. 동의 원장(<code>office/usage/consent</code>)이 없는 다른 비서의 사용량은 <b>미확인(동의 없음)</b>으로 둡니다.</p>`;
  }

  usageCardHtml(c, { usage, lastSpeak, now } = {}){
    const u = this.usageOfChar(c, { usage, lastSpeak, now });
    const tk = U.ticketText((usage && usage.tickets ? usage.tickets : {})[c.key]);
    const ping = u.lastPingAt ? `${esc(fmt(u.lastPingAt))} <em>(04:10 핑)</em>` : '기록 없음';
    const speak = u.lastSpeakAt ? `${esc(fmt(u.lastSpeakAt))} · ${esc(D.timeAgo(u.lastSpeakAt))}` : '기록 없음';
    const rep = u.reportAt ? `${esc(fmt(u.reportAt))}${u.reportBy ? ' · ' + esc(u.reportBy) : ''}` : '기록 없음';
    return `<div class="u-card t-${esc(u.state)}${u.assumed ? ' assumed' : ''}" data-usage-card="${esc(c.key)}" data-usage-state="${esc(u.state)}">
      <div class="u-top"><i class="uno" style="background:${c.silk};color:${c.silkFg || '#fff'}">${esc(c.no)}</i><b>${esc(c.name)}</b>
        <span class="u-state t-${esc(u.state)}">${esc(u.label)}</span></div>
      <p class="u-reason">${esc(u.reason)}</p>
      <dl class="u-facts">
        <div><dt>마지막 가동 확인</dt><dd>${ping}</dd></div>
        <div><dt>마지막 발화</dt><dd>${speak}</dd></div>
        <div><dt>보고 시각</dt><dd>${rep}</dd></div>
      </dl>
      ${tk ? `<p class="u-ticket">${esc(tk)}</p>` : ''}
      <div class="u-acts">
        <button type="button" class="u-btn ok" data-usage-report="ok" data-key="${esc(c.key)}" title="${esc(c.name)} 사용량 정상을 1탭으로 기록 (office/usage/status/${esc(c.key)})">정상 보고</button>
        <button type="button" class="u-btn limit" data-usage-report="limit" data-key="${esc(c.key)}" title="${esc(c.name)} 한도 도달을 1탭으로 기록 (office/usage/status/${esc(c.key)})">한도 도달</button>
      </div>
    </div>`;
  }

  /* 1탭 자기보고 — office/usage/status/{key} 에 기록한다. 데모에서는 이 화면에만 반영된다. */
  async reportUsage(key, state){
    const rec = U.reportRecord({ key, state, by: D.store.me || '대표님', at: D.nowMs() });
    if (!rec) return;
    const nm = U.nameOf(U.keyOf(key) || key) || key;
    try{
      await D.write(U.statusPath(key), rec);
      this.toast(`${nm} 사용량 ${state === 'limit' ? '한도 도달' : '정상'} 보고 · ${fmt(rec.at)}`);
      if (this.view) this.render();
    }catch(e){
      this.toast(D.store.mode === 'demo' ? '데모 — 이 화면에만 반영됩니다'
        : D.store.mode === 'locked' ? '로그인 후 보고할 수 있습니다' : '보고를 저장하지 못했습니다 · 네트워크를 확인해 주세요');
      console.warn('usage report failed', e && e.message);
    }
  }

  filterChip(key, label){
    return `<button type="button" class="fchip ${this.filter === key ? 'on' : ''}" data-filter="${key}">${label}</button>`;
  }

  taskList(){
    let list = D.taskView();
    if (this.ownerFilter) list = list.filter(t => t.owner === this.ownerFilter);
    if (this.filter === 'open') list = list.filter(t => t.status !== '완료' || D.confirmReason(t));
    else if (this.filter !== 'all') list = list.filter(t => t.status === this.filter);
    const q = this.query.trim().toLowerCase();
    if (q) list = list.filter(t => (t.title + ' ' + t.detail + ' ' + t.owner).toLowerCase().includes(q));
    return list.slice(0, 40);
  }

  taskRow(t){
    const why = D.confirmReason(t);
    const st = CL.taskState(t);
    const fb = CL.fallbackBadge(t.id);
    const cls = st.status === '완료' ? 'done' : /진행 중|검수 중|접수 완료/.test(st.status) ? 'work' : /인계 중/.test(st.status) ? 'dep' : /실패/.test(st.status) ? 'off' : 'wait';
    const open = this.openTask === t.id;
    return `<div class="trow ${open ? 'open' : ''}" data-task="${esc(t.id)}">
      <button class="tmain" type="button" data-task-toggle="${esc(t.id)}">
        <i class="chip ${cls}">${esc(st.status)}</i>
        <span class="tt">${esc(t.title)}</span>
        <span class="to">${esc(t.owner)}</span>
        ${fb ? `<span class="why fb">${esc(fb.label)}</span>` : why ? `<span class="why">${esc(why)}</span>` : ''}
        <span class="prog">${t.progress == null ? '미확인' : t.progress + '%'}</span>
      </button>
      ${open ? `<div class="tdetail">
        <p>${esc(t.detail || '세부 내용이 기록되지 않았습니다.')}</p>
        ${CL.threadHtml(t.id, t)}
        ${t.subTasks.length ? `<ul>${t.subTasks.map(s => `<li><b>${esc(s.who || '—')}</b> ${esc(s.title || '')} <em>${s.progress == null ? '미확인' : s.progress + '%'}</em></li>`).join('')}</ul>` : ''}
        <div class="tactions">
          <button type="button" data-task-cycle="${esc(t.id)}">${t.status === '대기' ? '진행 시작' : t.status === '진행중' ? '완료 처리' : '대기로'}</button>
          <button type="button" class="danger" data-task-del="${esc(t.id)}">삭제</button>
          ${t.link ? `<button type="button" data-task-link="${esc(t.link)}">링크</button>` : ''}
          <span>${esc(D.timeAgo(t.at))} 등록</span>
        </div>
      </div>` : ''}
    </div>`;
  }

  /* ── v13m Issue #4: 클럽하우스 멘션 선택 (8인 · 복수 선택) ──
     선택은 본문에 @전체/@이름 을 "삽입"만 한다. 실제 자동 실행과 구분하기 위해
     선택 UI에는 '자동 실행 아님'을 항상 적고, 연동 전 비서는 '확인 불가'로 둔다. */
  mentionHtml(){
    const sel = this.mentionSel || { all: false, names: [] };
    const on = tok => sel.all ? tok === '전체' : sel.names.includes(tok);
    const chip = (tok, label, linked = true) => `<button type="button" class="mpchip${on(tok) ? ' on' : ''}${linked ? '' : ' unlinked'}" data-mention-toggle="${esc(tok)}" aria-pressed="${on(tok)}"${linked ? '' : ' title="아직 수신 연동 전 · 확인 불가로 표시"'}>@${esc(label)}${linked ? '' : '<i>연동 전</i>'}</button>`;
    const count = sel.all ? D.MENTION_ROSTER.length : sel.names.length;
    const prefix = this.mentionPrefix();
    /* v21: 한 줄 머리말이 곧 토글 버튼 — 모바일에서는 기본 접혀 입력창 높이를 줄인다. */
    const open = this.mentionOpenState();
    return `<div class="mpick${open ? '' : ' collapsed'}${count ? ' has-sel' : ''}" data-mention-picker>
      <button type="button" class="mpick-head" data-mpick-toggle aria-expanded="${open}" aria-controls="mpickBody">
        <b>호출 대상</b> <span>${count ? count + '명 선택' : '선택 없음'}</span><i class="mpick-caret" aria-hidden="true">▾</i>
      </button>
      <div class="mpick-body" id="mpickBody">
        <div class="mpick-chips">${chip('전체', '전체')}${D.MENTION_ROSTER.map(c => chip(c.name, c.name, c.ackLinked !== false)).join('')}</div>
        <div class="mpick-sum">${prefix ? `본문에 <code>${esc(prefix.trim())}</code> 삽입` : '대상을 고르면 본문에 @멘션이 들어갑니다'}</div>
        <p class="mpick-note">선택은 <b>멘션만 삽입</b>합니다 · 자동 실행 아님</p>
      </div>
    </div>`;
  }

  /* v21: 접힘 상태 — 사용자가 한 번 고르기 전까지는 화면 폭으로 결정한다(모바일 접힘·PC 펼침). */
  mentionOpenState(){
    if (this._mpickOpen === true || this._mpickOpen === false) return this._mpickOpen;
    return !this.isCompact();
  }

  setMentionOpen(on){
    const box = this.bodyEl.querySelector('[data-mention-picker]');
    /* v22 P2-A — 칩을 펼치면 입력창이 커지며 대화 영역이 줄어든다. 토글 전 바닥이었으면
       토글 후 최하단으로 보정한다(위를 읽고 있었으면 그 자리를 지킨다). */
    const stick = this._chatAtBottom();
    this._mpickOpen = !!on;
    if (!box) return;
    box.classList.toggle('collapsed', !on);
    const head = box.querySelector('[data-mpick-toggle]');
    if (head) head.setAttribute('aria-expanded', String(!!on));
    this._restickAfterToggle(stick);
  }

  mentionPrefix(){
    const sel = this.mentionSel || { all: false, names: [] };
    if (sel.all) return '@전체 ';
    if (!sel.names.length) return '';
    return sel.names.map(n => '@' + n).join(' ') + ' ';
  }

  /* 본문 맨 앞의 @전체/@이름 토큰만 걷어낸다(중간에 쓴 멘션은 건드리지 않는다). */
  stripLeadingMentions(text){
    let s = String(text || '');
    for (let i = 0; i < 12; i++){
      const m = s.match(/^@([0-9A-Za-z가-힣_]+)[ \t]*/);
      if (!m) break;
      const tok = m[1].toLowerCase();
      const ok = ['전체', '모두', 'all', 'everyone'].includes(tok) || !!D.rosterOf(tok);
      if (!ok) break;
      s = s.slice(m[0].length);
    }
    return s;
  }

  toggleMention(tok){
    const cur = this.mentionSel || { all: false, names: [] };
    if (tok === '전체'){
      this.mentionSel = cur.all ? { all: false, names: [] } : { all: true, names: [] };
    } else {
      let names = cur.all ? [] : cur.names.slice();
      names = names.includes(tok) ? names.filter(n => n !== tok) : names.concat(tok);
      const order = Object.fromEntries(D.MENTION_ROSTER.map((c, i) => [c.name, i]));
      names.sort((a, b) => order[a] - order[b]);
      this.mentionSel = { all: false, names };
    }
    this.syncMentionUI();
  }

  /* 칩·요약·본문 접두어를 한 번에 맞춘다. 입력 중 글자는 보존한다. */
  syncMentionUI(form){
    const f = form || this.bodyEl.querySelector('form[data-form="chat"]');
    if (!f) return;
    const sel = this.mentionSel || { all: false, names: [] };
    f.querySelectorAll('[data-mention-toggle]').forEach(b => {
      const tok = b.dataset.mentionToggle;
      const on = sel.all ? tok === '전체' : sel.names.includes(tok);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const count = sel.all ? D.MENTION_ROSTER.length : sel.names.length;
    const head = f.querySelector('.mpick-head span');
    if (head) head.textContent = count ? count + '명 선택' : '선택 없음';
    const box = f.querySelector('[data-mention-picker]');
    if (box) box.classList.toggle('has-sel', !!count);
    const prefix = this.mentionPrefix();
    const sum = f.querySelector('.mpick-sum');
    if (sum) sum.innerHTML = prefix ? `본문에 <code>${esc(prefix.trim())}</code> 삽입` : '대상을 고르면 본문에 @멘션이 들어갑니다';
    const ta = f.querySelector('textarea[data-compose]');
    if (ta){
      const core = this.stripLeadingMentions(ta.value);
      ta.value = prefix + core;
      ta.focus();
      const n = ta.value.length;
      try{ ta.setSelectionRange(n, n); }catch(e){}
    }
  }

  /* ── 수신 확인 상세 팝오버 (파란 체크/인원수 클릭) ── */
  openReceipt(id){
    const m = this._msgById.get(id) || (D.S.messages || {})[id];
    if (!m){ this.toast('메시지를 찾을 수 없습니다'); return; }
    const r = D.receiptOf(m);
    let el = document.getElementById('receiptPop');
    if (!el){
      el = document.createElement('div');
      el.id = 'receiptPop';
      document.body.appendChild(el);
      el.addEventListener('click', e => {
        if (e.target === el || (e.target.closest && e.target.closest('[data-receipt-close]'))) this.closeReceipt();
      });
    }
    const labelCls = { '확인':'read', '진행 중':'work', '완료':'done', '보류·실패':'fail', '확인 불가':'na', '미확인':'wait' };
    const row = rw => {
      if (!rw) return '';
      const ts = [];
      if (rw.times.confirmedAt) ts.push('확인 ' + fmt(rw.times.confirmedAt));
      if (rw.times.startedAt) ts.push('착수 ' + fmt(rw.times.startedAt));
      if (rw.times.completedAt) ts.push('완료 ' + fmt(rw.times.completedAt));
      const tail = rw.unlinked ? '수신 연동 전 · 확인 불가' : (ts.length ? ts.join(' · ') : '기록 없음');
      return `<div class="rp-row">
        <i class="rp-no" style="background:${esc(rw.color)}">${rw.no}</i>
        <div class="rp-main"><b>${esc(rw.name)}</b><em>${esc(tail)}</em>${rw.taskId ? `<u>task ${esc(rw.taskId)}${rw.title ? ' · ' + esc(rw.title) : ''}</u>` : ''}</div>
        <span class="rp-state ${labelCls[rw.state] || 'wait'}">${esc(rw.state)}</span>
      </div>`;
    };
    el.innerHTML = `<div class="rp-card" role="dialog" aria-label="수신 확인 상세">
      <div class="rp-head"><div><b>수신 확인 <span>${r.confirmed}/${r.total}</span></b><em>${r.work ? '업무 메시지 · 연결된 task 상태 반영' : '일반 대화 · 읽음만 집계'}</em></div><button type="button" class="rp-close" data-receipt-close aria-label="닫기">×</button></div>
      <div class="rp-list">${r.rows.map(row).join('')}</div>
      <p class="rp-foot">비서가 실제 처리하며 남긴 수신 이벤트만 집계합니다. check.sh 폴링·접속 상태로 추정하지 않으며, 수신 연동이 없는 비서는 확인 불가입니다.</p>
    </div>`;
    el.classList.add('on');
    this._receiptOpen = id;
    const btn = Array.from(this.bodyEl.querySelectorAll('[data-receipt]')).find(b => b.dataset.receipt === id);
    if (this.isCompact()){
      el.dataset.mobile = '1';
      el.style.left = el.style.top = el.style.right = el.style.bottom = el.style.maxHeight = '';
    } else {
      el.dataset.mobile = '0';
      const rect = btn ? btn.getBoundingClientRect() : { left: window.innerWidth - 360, bottom: 120, top: 120 };
      const w = 332;
      let left = Math.min(window.innerWidth - w - 12, Math.max(12, rect.left - w + 70));
      let top = rect.bottom + 8;
      if (window.innerHeight - top < 260) top = Math.max(8, rect.top - 548);
      el.style.left = left + 'px';
      el.style.top = top + 'px';
      el.style.maxHeight = Math.max(220, window.innerHeight - top - 8) + 'px';
    }
    const close = el.querySelector('[data-receipt-close]');
    if (close) close.focus();
  }

  closeReceipt(){
    const el = document.getElementById('receiptPop');
    if (el) el.classList.remove('on');
    this._receiptOpen = null;
  }

  /* ═══════════════════════════════════════════════════════════
     v20 — 클럽하우스 카카오톡 스타일
     · 최신글이 아래, ‘이전 메시지 더 보기’는 목록 맨 위(스크롤과 함께 올라간다).
     · 입력창은 드로어 바닥에 고정(flex footer) — 스크롤해서 내려갈 필요가 없다.
     · 열 때·새 메시지 수신 시 자동 최하단. 단, 사용자가 위로 올려 과거 글을 읽는 중이면
       강제로 튀지 않고 그 자리를 지킨 뒤 ‘새 메시지 ↓’ 알약만 띄운다.
     ═══════════════════════════════════════════════════════════ */
  renderClub(){
    this.setHead('CLUBHOUSE', '클럽하우스');
    this.drawer.classList.add('club-kakao');
    const all = D.messagesView();
    this._msgById = new Map(all.map(m => [m.id, m]));
    const msgs = all.slice(-Math.max(60, this.msgLimit));
    const win = D.messageWindow ? D.messageWindow() : null;
    const prev = this.bodyEl.querySelector('.chat');
    const stick = this._chatStick !== false;      /* 처음 열면 true — 최신글을 본다 */
    const gap = prev ? Math.max(0, prev.scrollHeight - prev.scrollTop - prev.clientHeight) : 0;
    const fresh = this._countFresh(msgs);
    this.bodyEl.innerHTML = `
      <div class="chatwrap">
        <div class="chat" data-chat role="log" aria-live="polite" aria-label="회의실 대화">
          <div class="chat-top">
            ${CL.collabStripHtml()}
            <p class="p-desc">회의실입니다. 아래에서 호출할 비서를 고르면 본문에 <b>@전체</b> 또는 <b>@이름</b>이 들어갑니다. 사진은 Ctrl+V로 붙여넣고, 메시지의 ‘답장’으로 원문을 인용할 수 있습니다.</p>
            ${win && win.hasMore ? `<div class="morewrap"><button type="button" class="moremsgs" data-more-msgs>이전 메시지 더 보기 <em>(최근 ${win.loaded}건 표시 중)</em></button></div>` : ''}
          </div>
          ${msgs.map(m => this.msgRow(m)).join('') || '<div class="empty">아직 메시지가 없습니다.</div>'}
        </div>
        <button type="button" class="newpill" data-jump-new hidden>새 메시지 ↓</button>
      </div>
      ${this.footer()}
      <form class="compose chat-compose" data-form="chat">
        ${this.replyBar()}
        ${this.mentionHtml()}
        <div class="crow">
          <button class="attbtn" type="button" data-att-pick title="사진·파일 첨부" aria-label="사진·파일 첨부">＋</button>
          <input type="file" class="attfile" data-att multiple tabindex="-1" aria-hidden="true">
          <span class="attlist" data-att-tray${this.attachments.length ? '' : ' hidden'}>${this.attachments.map((a, i) => this.attChip(a, i)).join('')}</span>
          <button class="send" type="submit">보내기</button>
        </div>
        <textarea name="text" rows="2" placeholder="회의실에 메시지 · 지시를 남기세요 (대상 선택 시 @멘션 자동 삽입 · 사진은 Ctrl+V)" data-compose></textarea>
        <p class="atthint">${ATT_HINT}</p>
      </form>`;
    const chat = this.bodyEl.querySelector('.chat');
    this._bindChat(chat);
    this._stickChat(chat, stick, gap);
    this._noteLastMsg(msgs);
    this._syncNewPill(fresh, stick);
  }

  /* 새로 도착한 메시지 수(마지막으로 그린 시각 이후) — 알약 문구용 */
  _countFresh(msgs){
    const since = this._lastMsgAt || 0;
    if (!since) return 0;
    return (msgs || []).filter(m => (m.at || 0) > since).length;
  }
  _noteLastMsg(msgs){
    const last = msgs && msgs.length ? msgs[msgs.length - 1] : null;
    if (last && (last.at || 0) > (this._lastMsgAt || 0)) this._lastMsgAt = last.at || 0;
  }
  _bindChat(chat){
    if (!chat || chat.dataset.bound === '1') return;
    chat.dataset.bound = '1';
    /* 위로 올려 읽는 중이면 따라가지 않는다 — 바닥에서 56px 안쪽이면 ‘최신글 보는 중’ */
    chat.addEventListener('scroll', () => {
      const gap = chat.scrollHeight - chat.scrollTop - chat.clientHeight;
      this._chatStick = gap < 56;
      if (this._chatStick) this._syncNewPill(0, true);
    }, { passive: true });
  }
  /* 최하단 고정 + 높이가 늦게 늘어나는 첨부 이미지 보정 */
  _stickChat(chat, stick, gap = 0){
    if (!chat) return;
    if (stick) this._chatStick = true;
    const go = () => {
      if (!chat.isConnected) return;
      if (this._chatStick !== false) chat.scrollTop = chat.scrollHeight;
      else chat.scrollTop = Math.max(0, chat.scrollHeight - chat.clientHeight - gap);
    };
    go();
    requestAnimationFrame(go);
    chat.querySelectorAll('img').forEach(img => {
      if (img.complete) return;
      img.addEventListener('load', () => { if (this._chatStick !== false) chat.scrollTop = chat.scrollHeight; }, { once: true });
    });
  }
  _syncNewPill(count, stick){
    const pill = this.bodyEl.querySelector('[data-jump-new]');
    if (!pill) return;
    if (stick !== false || !count){ pill.hidden = true; return; }
    pill.hidden = false;
    pill.textContent = '새 메시지 ' + count + '건 · 아래로 ↓';
  }
  /* 입력 중(포커스가 입력창)일 때 — 폼·글자는 그대로 두고 대화 목록만 갱신한다.
     답장·새 메시지가 와도 입력하던 글이 사라지지 않고, 최신글도 화면에 들어온다. */
  updateChatOnly(){
    const chat = this.bodyEl.querySelector('.chat');
    if (!chat) return false;
    const all = D.messagesView();
    this._msgById = new Map(all.map(m => [m.id, m]));
    const msgs = all.slice(-Math.max(60, this.msgLimit));
    const stick = this._chatStick !== false;
    const gap = Math.max(0, chat.scrollHeight - chat.scrollTop - chat.clientHeight);
    const fresh = this._countFresh(msgs);
    const topEl = chat.querySelector('.chat-top');
    const top = topEl ? topEl.outerHTML : '';
    chat.innerHTML = top + (msgs.map(m => this.msgRow(m)).join('') || '<div class="empty">아직 메시지가 없습니다.</div>');
    this._bindChat(chat);
    this._stickChat(chat, stick, gap);
    this._noteLastMsg(msgs);
    this._syncNewPill(fresh, stick);
    const more = chat.querySelector('[data-more-msgs]');
    const win = D.messageWindow ? D.messageWindow() : null;
    if (more && win && !win.hasMore) more.parentElement.remove();
    return true;
  }

  /* 첨부 칩 — 사진은 썸네일, 일반 파일은 아이콘+이름+용량, ×로 개별 삭제 */
  attChip(a, i){
    const pic = attIsImage(a);
    return `<span class="att${pic ? ' pic' : ''}">${pic
      ? `<img src="${esc(a.dataUrl)}" alt="${esc(a.name || '사진')}" loading="lazy">`
      : `<i aria-hidden="true">📄</i>`}<b>${esc(a.name || '파일')}</b><em>${esc(fmtBytes(a.size))}</em><button type="button" data-att-del="${i}" title="이 첨부 빼기" aria-label="${esc(a.name || '첨부')} 삭제">×</button></span>`;
  }

  /* 전체 다시 그리기 없이 첨부 목록만 갱신 — 입력 중인 글자가 사라지지 않는다 */
  syncTray(form){
    const f = form || this.bodyEl.querySelector('form.compose');
    if (!f) return;
    const tray = f.querySelector('[data-att-tray]');
    if (!tray) return;
    tray.innerHTML = this.attachments.map((a, i) => this.attChip(a, i)).join('');
    tray.hidden = !this.attachments.length;
  }

  /* 답장 인용 바 (입력창 위) */
  replyBar(){
    if (!this.replyTo) return '';
    const r = this.replyTo;
    const tail = r.attachment ? (r.text ? ' · 📎' : '📎 첨부한 메시지') : '';
    return `<div class="rbbar" data-reply-bar>
      <span class="rbmark" aria-hidden="true">↩</span>
      <span class="rbbody"><b>${esc(r.author || '메시지')}에게 답장</b><em>${esc(r.text || (r.attachment ? '첨부한 메시지' : ''))}${esc(tail)}</em></span>
      <button type="button" class="rbclose" data-reply-cancel aria-label="답장 취소" title="답장 취소 (Esc)">×</button>
    </div>`;
  }

  msgRow(m){
    const mine = D.isMineMsg(m);
    const sys = m.system === true || m.byName === '시스템';
    const confirmed = D.msgConfirmed(m);
    const receipt = mine && !sys ? D.receiptOf(m) : null;
    const editing = this.editing === m.id;
    const atts = attList(m);
    const q = replyOf(m);
    const attHtml = atts.map(a => attIsImage(a)
      ? `<img class="att-img" src="${esc(a.dataUrl)}" alt="${esc(a.name || '사진')}" loading="lazy" data-zoom-image="1" title="눌러서 크게 보기">`
      : `<a class="att-file" href="${esc(a.dataUrl)}" download="${esc(a.name || 'file')}">${esc(a.name || '파일')} · ${esc(fmtBytes(a.size))}</a>`).join('');
    const color = avatarColor(m.byName);
    return `<div class="msg ${sys ? 'sys' : ''} ${mine ? 'mine' : ''}" data-msg="${esc(m.id)}">
      <div class="mhead"><span class="who" style="color:${color}">${esc(m.byName || '—')}</span><span class="at">${esc(fmt(m.at))}${m.editedAt ? ' · 수정됨' : ''}</span>
      ${receipt ? `<button class="receipt${receipt.confirmed ? ' has' : ''}" type="button" data-receipt="${esc(m.id)}" aria-label="수신 확인 ${receipt.confirmed}/${receipt.total}명" title="눌러서 비서별 수신 확인 보기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12.5l5 5L20 4.5"/><path d="M7 12.5l5 5L22 6"/></svg><b>${receipt.confirmed}/${receipt.total}</b></button>` : ''}
      ${!sys ? `${!mine ? `<button class="cf ${confirmed ? 'on' : ''}" type="button" data-msg-conf="${esc(m.id)}">${confirmed ? '확인됨' : '확인'}</button>` : ''}
      <button class="replybtn" type="button" data-reply="${esc(m.id)}" title="이 메시지에 답장">답장</button>` : ''}</div>
      ${q ? `<button type="button" class="msgquote" data-quote="${esc(q.id)}" title="원문으로 이동">
        <b>${esc(q.author || '원문')}</b><span>${esc(q.text || '')}${q.attachment ? (q.text ? ' · 📎' : '📎 첨부') : ''}</span>
      </button>` : ''}
      ${editing ? `<form class="medit" data-form="edit" data-id="${esc(m.id)}"><textarea name="text" rows="2" data-compose>${esc(m.text || '')}</textarea><div class="mactions"><button type="submit">저장</button><button type="button" data-msg-cancel="1">취소</button></div></form>`
        : `<div class="mtext">${mdToHtml(m.text || '')}</div>`}
      ${attHtml ? `<div class="matts">${attHtml}</div>` : ''}
      ${mine && !editing ? `<div class="mactions"><button type="button" data-msg-edit="${esc(m.id)}">수정</button><button type="button" class="danger" data-msg-del="${esc(m.id)}">삭제</button></div>` : ''}
    </div>`;
  }

  /* 카드 상단 머리말 — 기수(RIDER)는 v13 에서 없어졌다. 말은 비서 7인의 경주마다.
     소속·역할은 카드 안 `소속 ·` 줄에 그대로 나오므로 머리말은 번호로만 둔다. */
  charKicker(c){
    return c.no ? 'PICKLE #' + c.no : (c.division || 'PICKLE');
  }

  renderChar(key){
    const c = D.deriveCharacters().find(x => x.key === key);
    if (!c){ this.close(); return; }
    this.setHead(this.charKicker(c), c.name);
    const cls = STATUS_CLASS[c.label] || 'wait';
    const t = c.task;
    const hand = D.handoffsList().find(h => (h.from === c.name || h.to === c.name) && D.nowMs() - (h.at || 0) < 30 * 60000);
    this.bodyEl.innerHTML = `
      <div class="charhead">
        <img src="${esc(portraitFile(c.key, true))}" alt="${esc(c.name)}" class="portrait">
        <div class="charmeta"><div class="role">${esc(c.role)}</div><div class="duties">${esc(c.duties || '')}</div></div>
        <i class="chip ${cls}">${esc(c.label)}</i>
      </div>
      ${c.division ? `<div class="p-note">소속 · ${esc(c.division)}${c.worksWith && c.worksWith.length ? ' · ' + esc(c.worksWith.join(', ')) + ' 협업' : ''}</div>` : ''}
      ${c.dispatch ? `<div class="p-note">업무 전달 · ${esc(c.dispatch.channel)} · 자동 실행 ${c.dispatch.auto ? '가능' : '미실증(수동 전달)'}${c.dispatch.github && c.dispatch.github !== 'linked' ? ' · GitHub ' + esc(c.dispatch.github) : ''}</div>` : ''}
      <dl class="facts">
        <div><dt>현재 업무</dt><dd>${esc(t ? t.title : '배정된 업무 없음')}</dd></div>
        <div><dt>진행률</dt><dd>${t ? esc(c.progressText) : '—'}${t && c.progress == null ? ' <em class="muted">(기록 없음)</em>' : ''}</dd></div>
        <div><dt>사용량</dt><dd>${(() => { const u = this.usageOfChar(c); return `<span class="u-state t-${esc(u.state)}">${esc(u.label)}</span> <em class="muted">${esc(u.reason)}</em>`; })()}</dd></div>
        <div><dt>업무</dt><dd>진행 ${c.doing} · 대기 ${c.waiting}</dd></div>
        <div><dt>최근 갱신</dt><dd>${c.updatedAt ? esc(D.timeAgo(c.updatedAt)) : '—'}</dd></div>
      </dl>
      ${t && t.detail ? `<div class="p-sec"><span>업무 상세</span></div><p class="detail">${esc(t.detail).replace(/\n/g, '<br>')}</p>` : ''}
      ${t && t.subTasks.length ? `<div class="p-sec"><span>세부 진행</span><i>${t.subTasks.length}</i></div><ul class="subs">${t.subTasks.map(s => `<li><b>${esc(s.who || '—')}</b><span>${esc(s.title || '')}</span><em>${s.progress == null ? '미확인' : s.progress + '%'}</em></li>`).join('')}</ul>` : ''}
      ${c.status === 'collab' && c.collabTopic ? `<div class="p-note">클럽하우스에서 협업 중 · ${esc(c.collabTopic)}</div>` : ''}
      ${c.collabStale ? `<div class="p-note">협업 신호 만료 · ${esc(c.collabTopic || '기록된 협업')}${c.collabSince ? ", " + esc(D.timeAgo(c.collabSince)) + ' 시작' : ''} — 24시간이 지나 상태·주행에 반영하지 않습니다</div>` : ''}
      ${hand ? `<div class="p-note toss">업무 인계 · ${esc(hand.from)} → ${esc(hand.to)} · ${esc(hand.title || '')} (${hand.progress == null ? '미확인' : hand.progress + '%'})</div>` : ''}
      <div class="actions">
        <button type="button" data-action="follow">말 따라가기</button>
        ${c.doing ? `<button type="button" data-action="toss" data-from="${esc(c.name)}">업무 토스</button>` : ''}
        <button type="button" data-action="overview">전체 보기</button>
      </div>
      ${this.footer()}`;
  }

  /* ── 이벤트 ── */
  onClick(e){
    const t = e.target.closest('[data-char],[data-cstrip],[data-task-toggle],[data-task-cycle],[data-task-del],[data-task-link],[data-filter],[data-monitor-clear],[data-msg-edit],[data-msg-del],[data-msg-conf],[data-msg-cancel],[data-att-pick],[data-att-del],[data-reply],[data-reply-cancel],[data-quote],[data-action],[data-zoom-image],[data-mention-toggle],[data-mpick-toggle],[data-receipt],[data-receipt-close],[data-collab-task],[data-more-msgs],[data-jump-new],[data-usage-report]');
    if (!t) return;
    const d = t.dataset;
    /* v22 — 1탭 자기보고: 즉시 기록(라이브는 office/usage/status/{key}, 데모는 화면에만) */
    if (d.usageReport){ this.reportUsage(d.key || '', d.usageReport); return; }
    if (d.mpickToggle !== undefined){
      /* v21: 한 줄 머리말을 누르면 칩 목록이 펼쳐지거나 접힌다 */
      this.setMentionOpen(this.bodyEl.querySelector('[data-mention-picker]').classList.contains('collapsed'));
      return;
    }
    if (d.jumpNew !== undefined){
      /* 새 메시지 알약 — 지금 최하단으로 따라간다 */
      this._chatStick = true;
      const chat = this.bodyEl.querySelector('.chat');
      if (chat) chat.scrollTop = chat.scrollHeight;
      this._syncNewPill(0, true);
      return;
    }

    if (d.moreMsgs !== undefined){
      /* 이전 메시지 더 보기 — 읽던 자리를 유지한 채 위쪽으로만 늘린다 */
      this._chatStick = false;
      const n = D.loadMoreMessages ? D.loadMoreMessages() : 0;
      if (n) this.toast(`최근 ${n}건 창까지 불러옵니다`);
      return;
    }
    if (d.cstrip){ this.switchChar(d.cstrip); return; }
    if (d.mentionToggle){ this.toggleMention(d.mentionToggle); return; }
    if (d.receipt){ this.openReceipt(d.receipt); return; }
    if (d.receiptClose !== undefined){ this.closeReceipt(); return; }
    if (d.char){ this.openChar(d.char); return; }
    if (d.taskToggle){ this.openTask = this.openTask === d.taskToggle ? null : d.taskToggle; this.render(); return; }
    /* 클럽하우스 1:1 협업 띠 → 운영본부에서 그 업무를 펼친다 */
    if (d.collabTask){
      this.openTask = d.collabTask;
      this.filter = 'all';
      this.openFacility('hq');
      this.openDetail();
      return;
    }
    if (d.taskCycle){ D.cycleTask(d.taskCycle).catch(() => this.toast('변경하지 못했습니다')); return; }
    if (d.taskDel){
      if (!confirm('이 업무를 지울까요? 되돌릴 수 없습니다.')) return;
      D.deleteTask(d.taskDel).catch(() => this.toast('삭제하지 못했습니다'));
      return;
    }
    if (d.taskLink){ window.open(d.taskLink, '_blank', 'noopener'); return; }
    if (d.filter){ this.filter = d.filter; this.render(); return; }
    if (d.monitorClear !== undefined){ this.clearMonitor(); return; }
    if (d.msgEdit){ this.editing = d.msgEdit; this.render(); return; }
    if (d.msgCancel){ this.editing = null; this.render(); return; }
    if (d.msgDel){
      const m = (D.S.messages || {})[d.msgDel];
      if (!m || !confirm('이 지시를 삭제할까요? 되돌릴 수 없습니다.')) return;
      D.deleteMessage(d.msgDel, m.text).then(() => this.toast('삭제했습니다 · 회의실에 기록을 남겼습니다')).catch(() => this.toast('삭제하지 못했습니다'));
      return;
    }
    if (d.msgConf){ D.toggleConfirmed(d.msgConf).catch(() => this.toast('표시하지 못했습니다')); return; }
    /* ── v11 첨부·답장 ── */
    if (d.attPick !== undefined){
      const form = t.closest('form.compose');
      const inp = form && form.querySelector('[data-att]');
      if (inp) inp.click();
      return;
    }
    if (d.attDel != null && d.attDel !== ''){
      const i = Number(d.attDel);
      if (i >= 0 && i < this.attachments.length){
        this.attachments.splice(i, 1);
        this.syncTray(t.closest('form.compose'));
      }
      return;
    }
    if (d.reply){ this.startReply(d.reply); return; }
    if (d.replyCancel !== undefined){ this.cancelReply(); return; }
    if (d.quote){ this.jumpToMessage(d.quote); return; }
    if (d.zoomImage){ this.openZoom(t.getAttribute('src'), t.getAttribute('alt')); return; }
    if (d.action === 'follow'){ if (this.view.type === 'char') this.scene.followCharacter(this.view.key); return; }
    if (d.action === 'overview'){ this.close(); return; }
    if (d.action === 'toss'){ this.manualToss(d.from); return; }
  }

  /* v21: 입력창에 @ 를 치면 접혀 있던 호출 대상 칩을 편다(모바일에서 특히 유용). */
  onInput(e){
    const t = e.target;
    if (!t || !t.matches || !t.matches('textarea[data-compose]')) return;
    const form = t.closest('form[data-form="chat"]');
    if (!form) return;
    if (/(^|\s)@$/.test(String(t.value || ''))) this.setMentionOpen(true);
  }

  onChange(e){
    if (e.target.matches('[data-att]')){
      const files = [...(e.target.files || [])];
      e.target.value = '';
      this.addFiles(files, e.target.closest('form.compose'));
      return;
    }
    if (e.target.matches('[data-task-search]')){ this.query = e.target.value; this.render(); }
  }

  /* Ctrl+V / ⌘V — 입력창에 붙여넣은 클립보드 이미지를 첨부로 */
  onPaste(e){
    const t = e.target;
    if (!t || !t.closest) return;
    const form = t.closest('form.compose');
    if (!form) return;
    const files = clipboardFiles(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    const named = files.map((f, i) => {
      const generic = !f.name || /^image\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name);
      if (!generic) return f;
      try{
        const base = stampName() + (files.length > 1 ? '-' + (i + 1) : '');
        return new File([f], base, { type: f.type || 'image/png', lastModified: Date.now() });
      }catch(err){ return f; }
    });
    this.addFiles(named, form).then(n => { if (n) this.toast(n + '개를 붙여넣어 첨부했습니다'); });
  }

  onSubmit(e){
    const form = e.target.closest('form');
    if (!form) return;
    e.preventDefault();
    const fd = new FormData(form);
    if (form.dataset.form === 'chat'){
      const ta = form.querySelector('textarea');
      let text = String(fd.get('text') || '').trim();
      /* 칩으로 고른 대상이 있으면, 사용자가 접두어를 지웠어도 발송 직전에 정확히 다시 넣는다. */
      const pre = this.mentionPrefix();
      if (pre){ text = pre + this.stripLeadingMentions(text); if (ta) ta.value = text; }
      const atts = this.attachments.slice();
      if (!text && !atts.length) return;
      const extra = this.replyFields();
      sendParkMessage(text, atts, extra).then(() => {
        this.attachments = [];
        this.replyTo = null;
        this.mentionSel = { all: false, names: [] };
        if (ta) ta.value = '';
        this.render();
        const next = this.bodyEl.querySelector('form[data-form="chat"] textarea');
        if (next) next.focus();
        this.toast(atts.length ? '첨부 ' + atts.length + '개와 함께 보냈습니다' : '보냈습니다');
      }).catch(() => this.toast('보내지 못했습니다 · 연결을 확인해 주세요'));
      return;
    }
    if (form.dataset.form === 'instruct'){
      const text = String(fd.get('text') || '').trim();
      const owner = String(fd.get('owner') || '');
      const atts = this.attachments.slice();
      if (!text && !atts.length) return;
      const body = owner ? '@' + owner + ' ' + text : (/^@/.test(text) ? text : '@전체 ' + text);
      D.sendMessage(body, atts).then(() => {
        this.attachments = [];
        form.reset();
        this.render();
        this.toast('회의실로 지시를 보냈습니다');
      }).catch(() => this.toast('보내지 못했습니다 · 연결을 확인해 주세요'));
      return;
    }
    if (form.dataset.form === 'edit'){
      const id = form.dataset.id;
      const text = String(fd.get('text') || '').trim();
      const before = (D.S.messages || {})[id] && D.S.messages[id].text;
      if (!text) return;
      D.editMessage(id, text, before).then(() => { this.editing = null; this.render(); })
        .catch(() => this.toast('수정하지 못했습니다'));
    }
  }

  /* ── 첨부 ── */
  async addFiles(files, form){
    const list = Array.from(files || []).filter(Boolean);
    if (!list.length) return 0;
    let added = 0;
    for (const f of list){
      if (this.attachments.length >= ATT_MAX){ this.toast('한 메시지에 ' + ATT_MAX + '개까지 첨부할 수 있습니다'); break; }
      try{
        const att = attIsImage(f) ? await this.shrinkImage(f, ATT_IMG_BYTES) : await this.rawFile(f, ATT_FILE_BYTES);
        if (!att) continue;
        /* 중복 방지 — 같은 사진을 두 번 붙여넣거나 끌어다 놓은 경우 */
        const dup = this.attachments.some(a => a.size === att.size && (a.dataUrl === att.dataUrl || (a.name === att.name && a.type === att.type)));
        if (dup){ this.toast('이미 첨부된 파일입니다'); continue; }
        const total = this.attachments.reduce((s, a) => s + (a.size || 0), 0) + (att.size || 0);
        if (total > ATT_TOTAL_BYTES){ this.toast('첨부 용량이 ' + fmtBytes(ATT_TOTAL_BYTES) + '를 넘습니다'); break; }
        this.attachments.push(att);
        added++;
      }catch(err){ this.toast('파일을 읽지 못했습니다'); }
    }
    this.syncTray(form);
    return added;
  }

  async shrinkImage(file, maxBytes){
    const url = URL.createObjectURL(file);
    let img;
    try{
      img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('이미지 읽기 실패'));
        i.src = url;
      });
    }catch(err){
      URL.revokeObjectURL(url);
      throw err;
    }
    try{
      const srcW = img.naturalWidth || img.width || 1;
      const srcH = img.naturalHeight || img.height || 1;
      let scale = Math.min(1, ATT_IMG_MAXPX / Math.max(srcW, srcH));
      let q = 0.82, dataUrl = '';
      /* v17(6순위): WebP 를 먼저 시도한다 — 같은 화질에서 JPEG 대비 30~60% 작다.
         브라우저가 WebP 인코딩을 지원하지 않으면 toDataURL 이 PNG 를 돌려주므로 그때만 JPEG 로 돌아간다. */
      const webpOk = (() => {
        try{ const c = document.createElement('canvas'); c.width = c.height = 2; return c.toDataURL('image/webp', 0.8).startsWith('data:image/webp'); }
        catch(e){ return false; }
      })();
      const mime = webpOk ? 'image/webp' : 'image/jpeg';
      const ext = webpOk ? '.webp' : '.jpg';
      for (let i = 0; i < 6; i++){
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(srcW * scale));
        cv.height = Math.max(1, Math.round(srcH * scale));
        const g = cv.getContext('2d');
        if (!webpOk){ g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); }
        g.drawImage(img, 0, 0, cv.width, cv.height);
        dataUrl = cv.toDataURL(mime, q);
        if (!dataUrl.startsWith('data:' + mime)){   /* 인코딩 미지원 → 다음 반복부터 JPEG */
          dataUrl = cv.toDataURL('image/jpeg', q);
        }
        const bytes = dataUrlBytes(dataUrl);
        if (bytes <= maxBytes){
          const base = String(file.name || '붙여넣은사진').replace(/\.[^.]+$/, '');
          const type = dataUrl.slice(5, dataUrl.indexOf(';'));
          return { name: base + (type === 'image/webp' ? '.webp' : '.jpg'), type, size: bytes, dataUrl };
        }
        q = Math.max(0.4, q - 0.12);
        scale *= 0.86;
      }
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async rawFile(file, maxBytes){
    if (file.size > maxBytes){
      this.toast('일반 파일은 ' + fmtBytes(maxBytes) + '까지 첨부할 수 있습니다');
      return null;
    }
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('파일 읽기 실패'));
      r.readAsDataURL(file);
    });
    return { name: file.name || 'file', type: file.type || 'application/octet-stream', size: file.size || dataUrlBytes(dataUrl), dataUrl };
  }

  /* ── 답장 ── */
  startReply(id){
    const m = this._msgById.get(id) || ((D.S.messages || {})[id]
      ? { id, ...D.S.messages[id], byName: D.normName(D.S.messages[id].by || D.S.messages[id].from) }
      : null);
    if (!m) return;
    const atts = attList(m);
    this.replyTo = {
      id,
      author: String(m.byName || m.by || m.from || ''),
      text: snippet(m.text || ''),
      attachment: atts.length > 0
    };
    const form = this.bodyEl.querySelector('form.compose');
    if (!form) return;
    const bar = form.querySelector('[data-reply-bar]');
    if (bar) bar.outerHTML = this.replyBar();
    else form.insertAdjacentHTML('afterbegin', this.replyBar());
    const ta = form.querySelector('textarea');
    if (ta) ta.focus();
  }

  cancelReply(){
    this.replyTo = null;
    const bar = this.bodyEl.querySelector('[data-reply-bar]');
    if (bar) bar.remove();
  }

  replyFields(){
    const r = this.replyTo;
    if (!r) return null;
    return {
      replyTo: r.id,
      replyToId: r.id,
      replyToAuthor: r.author,
      replyToText: r.text,
      replyToAttachment: !!r.attachment
    };
  }

  /* 원문 인용 박스 → 해당 메시지로 이동·하이라이트 (오래된 메시지면 표시 범위를 늘린다) */
  jumpToMessage(id){
    const all = D.messagesView();
    const idx = all.findIndex(m => m.id === id);
    if (idx < 0){
      /* v17: 구독 창(기본 30건) 밖의 원문 — 한 페이지 더 받아 온 뒤 다시 눌러 달라고 안내한다. */
      if (D.hasMoreMessages && D.hasMoreMessages()){
        D.loadMoreMessages();
        this.toast('이전 메시지를 불러오는 중입니다. 잠시 뒤 원문을 다시 눌러 주세요');
        return;
      }
      this.toast('원문 메시지를 찾을 수 없습니다');
      return;
    }
    const need = all.length - idx + 4;
    this._chatStick = false;      /* 원문으로 이동하는 동안은 최하단 고정을 풀어 둔다 */
    if (need > this.msgLimit){
      this.msgLimit = Math.min(all.length, need);
      this.render();
    }
    const find = () => Array.from(this.bodyEl.querySelectorAll('[data-msg]')).find(n => n.dataset.msg === id) || null;
    const el = find();
    if (!el){ this.toast('원문을 화면에 표시하지 못했습니다'); return; }
    try{ if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }catch(err){}
    el.classList.add('flash');
    const prev = el.style.boxShadow;
    el.style.boxShadow = '0 0 0 2px rgba(169,133,79,.75), 0 8px 22px rgba(120,90,30,.22)';
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      el.classList.remove('flash');
      el.style.boxShadow = prev || '';
    }, 1800);
  }

  /* ── 사진 크게 보기 ── */
  openZoom(src, name){
    let z = document.getElementById('attZoom');
    if (!z){
      z = document.createElement('div');
      z.id = 'attZoom';
      z.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure>';
      document.body.appendChild(z);
      z.addEventListener('click', () => this.closeZoom());
    }
    const img = z.querySelector('img');
    img.src = src || '';
    img.alt = name || '';
    z.querySelector('figcaption').textContent = name || '';
    z.classList.add('on');
    this._zoomEl = z;
  }

  closeZoom(){
    if (!this._zoomEl) return;
    this._zoomEl.classList.remove('on');
    const img = this._zoomEl.querySelector('img');
    if (img) img.src = '';
  }

  async manualToss(fromName){
    const cand = D.deriveCharacters().find(c => c.name === fromName);
    if (!cand || !cand.task || cand.task.status !== '진행중'){ this.toast('진행 중인 업무가 없습니다'); return; }
    const to = D.pickReceiver(fromName);
    if (!to){ this.toast('업무를 받을 대기 비서가 없습니다'); return; }
    if (!confirm(`${fromName}의 「${cand.task.title}」 업무를 ${to.name}에게 토스할까요?\n인계 기록과 회의실 알림이 남습니다.`)) return;
    try{
      await D.tossTask({ from: fromName, to: to.name, taskId: cand.task.id, title: cand.task.title, progress: cand.progress, reason: '대표님 지시 인계' });
      this.toast(`${fromName} → ${to.name} 업무를 토스했습니다`);
    }catch(e){ this.toast('토스하지 못했습니다'); }
  }

  onToss(rec){
    if (this.view && (this.view.type === 'char')) this.render();
    this.toast(`${rec.from} → ${rec.to} 업무 토스를 기록했습니다`);
  }

  toast(msg){
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('on');
    clearTimeout(this._tt);
    this._tt = setTimeout(() => this.toastEl.classList.remove('on'), 2400);
  }
}

/* 발신자 이름 → 글자색. 명단(D.CHARS)에서 뽑으므로 7번째 비서가 늘어도 여기를 고치지 않는다.
   primary 는 밝은 색(F2B705 등)이 있어 글자에는 deep 을 쓴다. */
function avatarColor(name){
  const c = D.CHARS_BY_NAME && D.CHARS_BY_NAME[name];
  if (c) return c.deep || c.primary;
  return { '대표님': '#3a3f45', '시스템': '#57636b' }[name] || '#57636b';
}
