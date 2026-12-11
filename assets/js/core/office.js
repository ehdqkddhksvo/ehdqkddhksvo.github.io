/* ─────────────────────────────────────────────────────────────
   core/office.js — 기존 업무 전달 경로 보존 (Issue #8: 입력창은 없애되 경로는 폐기 금지)
   ─────────────────────────────────────────────────────────────
   대표 화면에서 큰 업무 입력창은 제거했지만, 셋톡↔피티 전달이 실제로
   확인되기 전까지 기존 전달 경로를 코드로 남긴다. 톡톡(구 클럽하우스)은 동일한 경로를 사용한다
   (window.__office.write / sendMessage 로만 접근 — QA·비상 전달용).

   · write(path, value)      : /office/{path} 에 쓰기(기존 write() 와 같은 동작)
   · sendMessage({by,text})  : /office/messages 에 메시지 1건 추가(멘션 포함)
   · parseMentions(text)     : @이름 파서 — 기존 규칙 그대로
   · newId()                 : Firebase push 키와 같은 형태의 로컬 ID

   ※ 새 중복 저장 금지: blogPrepState·dashboard 등 기존 노드만 쓴다. 새 노드를 만들지 않는다.
   ───────────────────────────────────────────────────────────── */
import { db, OFFICE_ROOT } from './fb.js';
import { chatAttachmentList } from './chat-attach.js';

export function newId(){
  return '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export async function write(path, value){
  const p = String(path || '').replace(/^\/+/, '');
  return db().ref(OFFICE_ROOT + '/' + p).set(value);
}

/** 기존 메시지 전달 — 회의실/작업실 메시지 1건. */
export async function sendMessage({ by = '대표님', text = '', room = '' } = {}){
  const body = String(text || '').trim();
  if (!body) throw new Error('빈 메시지는 보내지 않습니다');
  const id = newId();
  const rec = { by, text: body, at: Date.now() };
  if (room) rec.room = room;
  await write('messages/' + id, rec);
  return { id, ...rec };
}

const MENTION = /@([가-힣A-Za-z0-9_]{1,12})/g;
export function parseMentions(text){
  const out = [];
  for (const m of String(text || '').matchAll(MENTION)){
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}
export function hasMention(text, name){ return parseMentions(text).includes(name); }

// 톡톡(구 클럽하우스)의 비서 키와 표시 이름.
export const CEO_NAME = '대표님';
export const CHAT_TARGETS = Object.freeze({
  popo: '포포', shushu: '슈슈', shudi: '슈디', piti: '피티',
  pepe: '페페', cocoball: '코코볼', dot: '닷', mallangi: '말랑이', hogi: '호기'
});

export function chatReceipts(message){
  const storedTargets = Array.isArray(message.targets) ? message.targets : [];
  const names = Object.values(CHAT_TARGETS);
  const targets = storedTargets.filter(target => names.includes(target) || Object.hasOwn(CHAT_TARGETS, target));
  if (!targets.length) return [];
  return Object.entries(CHAT_TARGETS).filter(([key, name]) => targets.includes(key) || targets.includes(name))
    .map(([key, name]) => {
      const receipt = message.acks?.[key] || message.acks?.[name];
      const at = receipt?.confirmedAt;
      const hasReceipt = receipt?.source === 'assistant' && (receipt.by === name || receipt.key === key) &&
        Number.isFinite(at) && at > 0;
      return { name, hasReceipt };
    });
}

/* 톡톡 메시지 관리 — 기존 노드(/office/messages/{id})만 고친다.
   삭제는 기록을 지우지 않고 deletedAt 으로 내용만 가린다(대화 순서·수신 기록 보존). */
export async function patchMessage(id, patch){
  const key = String(id || '').trim();
  if (!key) throw new Error('메시지 ID가 없습니다');
  if (!patch || typeof patch !== 'object' || !Object.keys(patch).length) throw new Error('바꿀 내용이 없습니다');
  return db().ref(OFFICE_ROOT + '/messages/' + key).update(patch);
}

export async function deleteMessage(id, by = CEO_NAME){
  return patchMessage(id, { deletedAt: Date.now(), deletedBy: by });
}

export async function setMessageConfirmed(id, on, by = CEO_NAME){
  return patchMessage(id, {
    confirmed: !!on,
    confirmedAt: on ? Date.now() : null,
    confirmedBy: on ? by : null
  });
}

/* v39 — 사진·파일 첨부. attachments 는 화면에서 만든 records 를 그대로 받되,
   여기서 한 번 더 개수·용량·dataURL 형식을 검사한다(화면을 거치지 않은 호출도 같은 규칙).
   저장 모양은 기존 메시지와 같다: attachments = [{ name, type, size, dataUrl, w?, h? }] */
export async function sendChatMessage(by, text, reply, attachments){
  const body = String(text == null ? '' : text).trim();
  const files = chatAttachmentList(attachments);
  if (!body && !files.length) throw new Error('메시지를 입력하세요.');
  const names = Object.values(CHAT_TARGETS);
  const mentions = parseMentions(body).map(name => name.toLowerCase());
  const targetsAll = mentions.some(name => ['전체', '모두', 'all', 'everyone'].includes(name));
  const selected = names.filter(name => mentions.includes(name) ||
    mentions.some(mention => Object.hasOwn(CHAT_TARGETS, mention) && CHAT_TARGETS[mention] === name));
  const record = {
    by, from: by, text: body, at: Date.now(), room: '회의실',
    targets: targetsAll || !selected.length ? names : selected,
    targetsAll, kind: targetsAll || selected.length ? 'work' : 'chat'
  };
  if (files.length) record.attachments = files;
  if (reply) Object.assign(record, {
    replyTo: reply.key, replyToId: reply.key,
    replyToAuthor: reply.author, replyToText: reply.text, replyToAttachment: !!reply.attachment
  });
  await write('messages/' + newId(), record);
}

/* QA·비상 전달용 핸들. */
if (typeof window !== 'undefined'){
  window.__office = Object.assign(window.__office || {}, { write, sendMessage, parseMentions, newId });
}
