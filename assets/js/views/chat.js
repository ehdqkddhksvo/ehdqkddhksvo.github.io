/* ─────────────────────────────────────────────────────────────
   views/chat.js — 클럽하우스 (회의실 실시간 지시창)
   · v24 클럽하우스의 대화창을 Issue #8 초경량 구조 위에 다시 세운 화면.
   · 데이터는 기존 /office/messages 한 곳만 쓴다. 최근 20건부터 limitToLast 로 받고
     '이전 대화 더 보기'를 누를 때만 그 앞 구간을 한 번 더 읽는다(상시 전체 구독 없음).
   · 보내기·수정·삭제·확인은 core/office.js 의 기존 전달 경로를 그대로 지난다.
   · 로그인 전에는 방 소개와 멤버만 보여 주고 대화 내용은 열지 않는다.
   ───────────────────────────────────────────────────────────── */
import { db, OFFICE_ROOT } from '../core/fb.js';
import { CHAT_TARGETS, chatReceipts, sendChatMessage, patchMessage, deleteMessage, setMessageConfirmed } from '../core/office.js';
import {
  CEO, ONES, authorOf, faceOf, isSystem, isDeleted, messageAt, messageList,
  attachmentList, isImage, fileSize, isMine, confirmed, unread, counts, filterMessages,
  grouped, quoteOf, mentionParts, displayText
} from '../data/chat.js';

const PAGE_SIZE = 20;
const CEO_EMAIL = 'ehdqkddhksvo@gmail.com';
const stamp = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const clock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });
const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

function viewerName(user){
  if (!user) return '';
  return String(user.email || '').toLowerCase() === CEO_EMAIL ? CEO : String(user.name || '').trim();
}

function timeLabel(at){
  if (!at) return '';
  const date = new Date(at);
  const sameDay = dayKey.format(date) === dayKey.format(new Date());
  return (sameDay ? clock : stamp).format(date);
}

function frame(user){
  return `<section class="club" aria-labelledby="club-title">
    <header class="club-head">
      <p class="club-kicker">CLUBHOUSE · 회의실</p>
      <h1 id="club-title">클럽하우스</h1>
      <p class="club-sub">대표님과 비서 ${ONES.length}명이 한 방에서 지시하고 답합니다.</p>
      <ul class="club-members" aria-label="대화 참여자">
        ${MEMBERS_MARKUP}
      </ul>
    </header>
    ${user ? room() : gate()}
  </section>`;
}

function gate(){
  return `<div class="club-gate" data-gate>
    <p class="club-gate-k">로그인이 필요합니다</p>
    <p>대화 기록과 실시간 지시는 허용된 Google 계정(대표·아라·아영)으로만 열립니다.</p>
    <button class="btn primary" type="button" data-login>Google 로그인</button>
  </div>`;
}

function room(){
  return `<div class="club-room" data-room>
    <div class="club-tools">
      <div class="club-seg" role="group" aria-label="대화 필터">
        <button type="button" data-st="all" aria-pressed="true">전체</button>
        <button type="button" data-st="unread" aria-pressed="false">미확인 <b data-n="unread">0</b></button>
        <button type="button" data-st="done" aria-pressed="false">확인 <b data-n="done">0</b></button>
      </div>
      <label class="club-search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>
        <input type="search" data-q placeholder="불러온 대화에서 검색" aria-label="불러온 대화에서 검색">
      </label>
    </div>
    <p class="club-status" data-status role="status"></p>
    <div class="club-body">
      <button class="club-older" type="button" data-older hidden>이전 대화 더 보기</button>
      <div class="club-log" data-log role="log" aria-live="polite" aria-label="클럽하우스 대화" tabindex="0"></div>
      <p class="club-count" data-count></p>
    </div>
    <form class="club-compose" data-form>
      <div class="club-call" data-chips aria-label="호출 대상"></div>
      <div class="club-reply" data-reply hidden><span></span><button type="button" data-uncancel>취소</button></div>
      <div class="club-row">
        <textarea rows="1" maxlength="8000" data-text placeholder="메시지를 남기세요" aria-label="메시지" required></textarea>
        <button class="btn primary" type="submit" disabled>보내기</button>
      </div>
      <p class="club-hint">Enter 전송 · Shift+Enter 줄바꿈 · 부르지 않으면 @전체로 전달됩니다.</p>
    </form>
  </div>`;
}

const MEMBERS_MARKUP = ['대표', ...ONES].map(name => {
  const member = name === '대표' ? { face: '👑', name: CEO, ceo: true } : { face: faceOf(name), name, ceo: false };
  return `<li${member.ceo ? ' class="ceo"' : ''}><span class="f" aria-hidden="true">${member.face}</span>${member.name}</li>`;
}).join('');

export function mount(el, ctx){
  const viewer = viewerName(ctx.user);
  el.innerHTML = frame(ctx.user);

  const login = el.querySelector('[data-login]');
  if (login) login.addEventListener('click', () => {
    if (ctx.login) ctx.login();
    else ctx.toast('오른쪽 위 로그인 버튼을 눌러 주세요');
  });
  if (!ctx.user) return { destroy(){} };

  const ui = {
    status: el.querySelector('[data-status]'),
    log: el.querySelector('[data-log]'),
    count: el.querySelector('[data-count]'),
    older: el.querySelector('[data-older]'),
    form: el.querySelector('[data-form]'),
    text: el.querySelector('[data-text]'),
    send: el.querySelector('[data-form] button[type="submit"]'),
    chips: el.querySelector('[data-chips]'),
    reply: el.querySelector('[data-reply]'),
    filters: [...el.querySelectorAll('[data-st]')],
    search: el.querySelector('[data-q]')
  };

  /* 호출 대상 칩 — 누르면 커서 자리에 @이름을 넣는다. */
  ui.chips.innerHTML = ['전체', ...ONES].map(name =>
    `<button type="button" class="club-chip" data-call="${name}">@${name}</button>`).join('');

  let alive = true;
  let connected = false;
  let ready = false;
  let sending = false;
  let latest = [];
  let history = [];
  let reachedStart = false;
  let loadingHistory = false;
  let filter = 'all';
  let query = '';
  let reply = null;
  let editing = null;
  let statusTimer = 0;

  ctx.setDirty?.(() => !!ui.text.value.trim() || !!editing);

  const database = db();
  const ordered = database.ref(OFFICE_ROOT + '/messages').orderByChild('at');
  const live = ordered.limitToLast(PAGE_SIZE);
  const connection = database.ref('.info/connected');

  function say(text, sticky){
    clearTimeout(statusTimer);
    ui.status.textContent = text || '';
    if (text && !sticky) statusTimer = setTimeout(() => { if (alive && !sending) ui.status.textContent = ''; }, 2600);
  }
  function syncSend(){
    ui.send.disabled = sending || !connected || !ready || !ui.text.value.trim();
    ui.text.style.height = 'auto';
    ui.text.style.height = Math.min(140, Math.max(38, ui.text.scrollHeight)) + 'px';
  }
  function startReply(row){
    reply = quoteOf({ ...row.message, key: row.key });
    ui.reply.hidden = false;
    ui.reply.firstElementChild.textContent = `${reply.author} · ${reply.text}`;
    ui.text.focus();
  }
  function cancelReply(){
    reply = null;
    ui.reply.hidden = true;
  }
  function insertMention(name){
    const start = ui.text.selectionStart ?? ui.text.value.length;
    const end = ui.text.selectionEnd ?? start;
    const prefix = start > 0 && !/\s/.test(ui.text.value[start - 1]) ? ' ' : '';
    ui.text.setRangeText(`${prefix}@${name} `, start, end, 'end');
    ui.text.focus();
    syncSend();
  }

  function imageLink(file){
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'catt-img';
    button.title = String(file.name || '사진');
    button.setAttribute('aria-label', String(file.name || '사진') + ' 크게 보기');
    const img = document.createElement('img');
    img.src = file.dataUrl;
    img.alt = String(file.name || '사진');
    img.loading = 'lazy';
    button.append(img);
    button.addEventListener('click', () => preview(file));
    return button;
  }
  /* data: URL 은 새 탭 이동이 막히므로 화면 안에서 크게 본다. */
  function preview(file){
    const layer = document.createElement('div');
    layer.className = 'club-lightbox';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', String(file.name || '사진'));
    const img = document.createElement('img');
    img.src = file.dataUrl;
    img.alt = String(file.name || '사진');
    layer.append(img);
    const close = () => {
      layer.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = event => { if (event.key === 'Escape') close(); };
    layer.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.append(layer);
  }
  function fileLink(file){
    const link = document.createElement('a');
    link.className = 'catt-file';
    link.href = file.dataUrl;
    link.download = String(file.name || '첨부파일');
    const name = document.createElement('span');
    name.className = 'fn';
    name.textContent = String(file.name || '첨부파일');
    const size = document.createElement('span');
    size.className = 'fs';
    size.textContent = fileSize(file.size);
    link.append(name, size);
    return link;
  }

  function bubble(row, first){
    const message = row.message;
    const mine = isMine(message, viewer);
    const sys = isSystem(message);
    const gone = isDeleted(message);
    const article = document.createElement('article');
    article.className = 'cmsg' + (mine ? ' me' : '') + (sys ? ' sys' : '') + (!first ? ' grouped' : '') +
      (gone ? ' gone' : '') + (!mine && !sys && !gone && unread(message, viewer) ? ' unread' : '');
    article.dataset.key = row.key;

    const avatar = document.createElement('div');
    avatar.className = 'cavatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = sys ? '🔔' : faceOf(authorOf(message));
    if (first) article.append(avatar);

    const box = document.createElement('div');
    box.className = 'cbubble';

    if (first){
      const head = document.createElement('div');
      head.className = 'cname';
      head.textContent = sys ? '변경 알림' : (authorOf(message) || '비서');
      if (message.editedAt) head.append(tag('수정됨'));
      if (!mine && !sys && !gone && confirmed(message)) head.append(tag('확인', 'ok'));
      box.append(head);
    }

    if (!gone && message.replyToText){
      const quote = document.createElement('blockquote');
      quote.className = 'cquote';
      quote.textContent = [message.replyToAuthor, displayText(message.replyToText)].filter(Boolean).join(' · ');
      box.append(quote);
    }

    if (editing === row.key){
      box.append(editForm(row));
      article.append(box);
      return article;
    }

    if (gone){
      const note = document.createElement('p');
      note.className = 'ctext gone';
      note.textContent = '삭제된 메시지입니다.';
      box.append(note);
    } else {
      const text = displayText(message.text || '');
      if (text){
        const body = document.createElement('p');
        body.className = 'ctext';
        for (const part of mentionParts(text)){
          if (part.mention){
            const mark = document.createElement('span');
            mark.className = 'mention';
            mark.textContent = part.text;
            body.append(mark);
          } else {
            body.append(document.createTextNode(part.text));
          }
        }
        box.append(body);
      }
      const files = attachmentList(message);
      if (files.length){
        const images = files.filter(isImage);
        const docs = files.filter(file => !isImage(file));
        if (images.length){
          const wrap = document.createElement('div');
          wrap.className = 'catts imgs';
          images.forEach(file => wrap.append(imageLink(file)));
          box.append(wrap);
        }
        if (docs.length){
          const wrap = document.createElement('div');
          wrap.className = 'catts files';
          docs.forEach(file => wrap.append(fileLink(file)));
          box.append(wrap);
        }
      }
    }

    const meta = document.createElement('div');
    meta.className = 'cmeta';
    const time = document.createElement('time');
    time.textContent = timeLabel(messageAt(message));
    meta.append(time);

    if (mine && !sys && !gone){
      const rows = chatReceipts(message);
      if (rows.length){
        const details = document.createElement('details');
        details.className = 'creceipt';
        const label = document.createElement('summary');
        label.textContent = `수신 ${rows.filter(item => item.hasReceipt).length}/${rows.length}`;
        const list = document.createElement('ul');
        for (const item of rows){
          const li = document.createElement('li');
          li.textContent = `${item.name} · ${item.hasReceipt ? '기록 있음' : '미확인'}`;
          list.append(li);
        }
        details.append(label, list);
        meta.append(details);
      }
    }

    if (!gone){
      const acts = document.createElement('span');
      acts.className = 'cacts';
      acts.append(action('답글', () => startReply(row)));
      if (mine && !sys){
        acts.append(action('수정', () => { editing = row.key; draw(); }));
        acts.append(action('삭제', () => remove(row)));
      } else if (!sys){
        acts.append(action(confirmed(message) ? '되돌리기' : '확인', () => toggle(row)));
      }
      meta.append(acts);
    }
    box.append(meta);
    article.append(box);
    return article;
  }

  function tag(text, kind){
    const span = document.createElement('span');
    span.className = 'ctag' + (kind ? ' ' + kind : '');
    span.textContent = text;
    return span;
  }
  function action(label, run){
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cact';
    button.textContent = label;
    button.addEventListener('click', run);
    return button;
  }

  function editForm(row){
    const form = document.createElement('form');
    form.className = 'cedit';
    const area = document.createElement('textarea');
    area.rows = 2;
    area.value = displayText(row.message.text || '');
    area.setAttribute('aria-label', '메시지 수정');
    const buttons = document.createElement('div');
    buttons.className = 'cebtns';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'btn sm';
    save.textContent = '저장';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'cact';
    cancel.textContent = '취소';
    cancel.addEventListener('click', () => { editing = null; draw(); });
    buttons.append(save, cancel);
    form.append(area, buttons);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const text = area.value.trim();
      if (!text){ say('내용을 적어 주세요'); return; }
      save.disabled = true;
      try {
        await patchMessage(row.key, { text, editedAt: Date.now() });
        editing = null;
        await refresh();
        say('메시지를 수정했습니다');
      } catch (e){
        save.disabled = false;
        say('수정하지 못했습니다 · 연결을 확인해 주세요', true);
      }
    });
    return form;
  }

  async function remove(row){
    if (!window.confirm('이 메시지를 삭제할까요? 기록은 남기고 내용만 가립니다.')) return;
    try {
      await deleteMessage(row.key, viewer);
      await refresh();
      say('메시지를 삭제했습니다');
    } catch (e){
      say('삭제하지 못했습니다 · 연결을 확인해 주세요', true);
    }
  }

  async function toggle(row){
    const next = !confirmed(row.message);
    try {
      await setMessageConfirmed(row.key, next, viewer);
      await refresh();
    } catch (e){
      say('확인 상태를 바꾸지 못했습니다 · 연결을 확인해 주세요', true);
    }
  }

  /* 다시 읽지 않고 화면만 갱신 — 수정·삭제·확인은 구독이 곧 반영한다. */
  function refresh(){
    return new Promise(resolve => {
      setTimeout(() => { if (alive) draw(); resolve(); }, 60);
    });
  }

  function draw(){
    if (!alive) return;
    const merged = new Map();
    for (const row of [...history, ...latest]) merged.set(row.key, row);
    const all = [...merged.values()];
    const rows = filterMessages(all, { status: filter, query }, viewer);
    const totals = counts(all, viewer);
    for (const button of ui.filters){
      const key = button.dataset.st;
      button.setAttribute('aria-pressed', key === filter ? 'true' : 'false');
      const n = button.querySelector('b');
      if (n) n.textContent = key === 'unread' ? totals.pending : key === 'done' ? totals.done : '';
    }
    ui.count.textContent = all.length
      ? `표시 ${rows.length} / 불러온 ${all.length}건 · 전체 ${totals.pending ? '미확인 ' + totals.pending + '건' : '미확인 없음'}`
      : '';

    const nearBottom = ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 64;
    const fragment = document.createDocumentFragment();
    let previous = null;
    for (const row of rows){
      const same = grouped(previous, row);
      fragment.append(bubble(row, !same));
      previous = row;
    }
    if (!rows.length){
      const empty = document.createElement('p');
      empty.className = 'club-empty';
      empty.textContent = all.length
        ? '조건에 맞는 대화가 없습니다 · 필터나 검색어를 바꿔 보세요'
        : '아직 대화가 없습니다. 첫 마디를 남겨 보세요.';
      fragment.append(empty);
    }
    ui.log.replaceChildren(fragment);
    if (nearBottom || !ready) ui.log.scrollTop = ui.log.scrollHeight;
  }

  function onMessages(snapshot){
    const next = messageList(snapshot);
    if (history.length && latest.length){
      const keep = new Set(next.map(row => row.key));
      const firstKept = latest.findIndex(row => keep.has(row.key));
      if (firstKept > 0) history.push(...latest.slice(0, firstKept));
    }
    latest = next;
    ready = true;
    draw();
    ui.older.hidden = reachedStart || latest.length < PAGE_SIZE;
    syncSend();
    if (connected) say('');
  }

  function onConnection(snapshot){
    connected = snapshot.val() === true;
    syncSend();
    if (!connected) say('연결을 기다리는 중…', true);
    else if (ready && !sending) say('');
  }

  live.on('value', onMessages, () => {
    ready = false;
    syncSend();
    say('대화를 불러오지 못했습니다 · 잠시 뒤 다시 시도해 주세요', true);
  });
  connection.on('value', onConnection);

  ui.older.addEventListener('click', async () => {
    const first = [...history, ...latest][0];
    if (!first || loadingHistory) return;
    loadingHistory = true;
    ui.older.disabled = true;
    const beforeHeight = ui.log.scrollHeight;
    const beforeTop = ui.log.scrollTop;
    try {
      const previous = await ordered.endBefore(messageAt(first.message), first.key).limitToLast(PAGE_SIZE).once('value');
      if (!alive) return;
      const kept = new Set([...history, ...latest].map(row => row.key));
      const rows = messageList(previous).filter(row => !kept.has(row.key));
      history = [...rows, ...history];
      reachedStart = rows.length < PAGE_SIZE;
      ui.older.hidden = reachedStart;
      draw();
      ui.log.scrollTop = beforeTop + (ui.log.scrollHeight - beforeHeight);
    } catch (e){
      say('이전 대화를 불러오지 못했습니다', true);
    } finally {
      loadingHistory = false;
      if (alive) ui.older.disabled = false;
    }
  });

  for (const button of ui.filters){
    button.addEventListener('click', () => { filter = button.dataset.st; draw(); });
  }
  let searchTimer = 0;
  ui.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { query = ui.search.value; draw(); }, 120);
  });

  ui.chips.addEventListener('click', event => {
    const chip = event.target.closest('[data-call]');
    if (chip) insertMention(chip.dataset.call);
  });
  ui.reply.querySelector('[data-uncancel]').addEventListener('click', cancelReply);

  ui.text.addEventListener('input', syncSend);
  ui.text.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    ui.form.requestSubmit();
  });
  syncSend();

  ui.form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = ui.text.value.trim();
    if (sending || !text) return;
    if (!connected){ say('연결을 기다리는 중…', true); return; }
    sending = true;
    const quoted = reply;
    syncSend();
    say('보내는 중…', true);
    try {
      await sendChatMessage(viewer, text, quoted);
      if (!alive) return;
      if (ui.text.value.trim() === text) ui.text.value = '';
      if (reply === quoted) cancelReply();
      say('보냈습니다');
      ui.log.scrollTop = ui.log.scrollHeight;
    } catch (e){
      if (alive) say('메시지를 보내지 못했습니다 · 다시 시도해 주세요', true);
    } finally {
      sending = false;
      if (alive) syncSend();
    }
  });

  return {
    destroy(){
      alive = false;
      clearTimeout(statusTimer);
      clearTimeout(searchTimer);
      try { live.off('value', onMessages); } catch (e) { /* */ }
      try { connection.off('value', onConnection); } catch (e) { /* */ }
    }
  };
}
