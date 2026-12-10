/* ─────────────────────────────────────────────────────────────
   data/chat.js — 톡톡(회의실 지시창) 대화 모델
   · 화면과 무관한 순수 계산만 둔다(DOM 없음) → node --test 로 검증한다.
   · 저장 경로·전달 규칙은 core/office.js 그대로 쓴다. 새 노드를 만들지 않는다.
   · 비서 8명 + 대표님 표시 이름·얼굴은 v31 톡톡(구 클럽하우스)과 같게 유지한다.
   ───────────────────────────────────────────────────────────── */
import { CHAT_TARGETS } from '../core/office.js';

export const CEO = '대표님';
export const UNKNOWN = '알 수 없음';
export const SYSTEM_LABEL = '변경 알림';

const FACE = {
  포포: '🐣', 슈슈: '✨', 슈디: '🫛', 피티: '🫧',
  페페: '🌿', 코코볼: '🍫', 닷: '⚫', 말랑이: '🧸'
};
/* 옛 기록의 '예은님'은 화면에서만 '대표님'으로 보여 준다(DB 기록은 건드리지 않는다). */
const ALIAS = { '예은님': CEO, '대표': CEO, '최예은': CEO };

export const MEMBERS = Object.freeze([
  { key: 'ceo', name: CEO, face: '👑', ceo: true },
  ...Object.entries(CHAT_TARGETS).map(([key, name]) => ({ key, name, face: FACE[name] || '🐾', ceo: false }))
]);
export const ONES = Object.freeze(Object.values(CHAT_TARGETS));

export function normalizeName(value){
  const name = String(value == null ? '' : value).trim();
  return ALIAS[name] || name;
}
export function authorOf(message){
  const name = normalizeName(message && (message.by || message.from));
  return name || UNKNOWN;
}
export function faceOf(name){
  const member = MEMBERS.find(item => item.name === normalizeName(name));
  return member ? member.face : '🐾';
}
export function isCeo(name){ return normalizeName(name) === CEO; }
export function isSystem(message){ return !!(message && message.system); }
export function isDeleted(message){ return !!(message && (message.deletedAt || message.deleted === true)); }
export function displayText(text){ return String(text || '').replace(/예은님/g, CEO); }

export function messageAt(message){
  const at = Number(message && message.at);
  return Number.isFinite(at) && Math.abs(at) <= 8.64e15 ? at : 0;
}

/* 화면에 그릴 대화만 — 내용이 있는 메시지(또는 삭제 표시)만, 오래된 순. */
export function messageList(snapshot){
  const rows = [];
  snapshot.forEach(child => {
    const message = child.val();
    if (!message || typeof message !== 'object') return;
    if (!String(message.text || '').trim() && !attachmentList(message).length && !isDeleted(message)) return;
    rows.push({ key: String(child.key), message });
  });
  rows.sort((a, b) => messageAt(a.message) - messageAt(b.message) || String(a.key).localeCompare(String(b.key)));
  return rows;
}

const MAX_ATTACHMENT_CHARS = 14_000_000;
export function attachmentList(message){
  const raw = message && message.attachments;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : [];
  return list.filter(file => file && typeof file.dataUrl === 'string' &&
    file.dataUrl.length <= MAX_ATTACHMENT_CHARS && /^data:[^;,]*;base64,/i.test(file.dataUrl));
}
export function isImage(file){ return /^image\//i.test(String(file && file.type || '')); }
export function fileSize(bytes){
  const n = Number(bytes) || 0;
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + 'KB';
  return (n / 1024 / 1024).toFixed(1) + 'MB';
}

/* 내가 쓴 메시지인지 — 대표 계정이면 '대표님', 그 외에는 로그인 이름. */
export function isMine(message, viewer){
  const me = normalizeName(viewer);
  return !!me && authorOf(message) === me;
}
export function confirmed(message){ return !!(message && (message.confirmed === true || message.confirmed === 'true')); }
export function unread(message, viewer){
  if (!message || isSystem(message) || isDeleted(message)) return false;
  if (isMine(message, viewer)) return false;
  return !confirmed(message);
}
export function counts(list, viewer){
  let pending = 0, done = 0;
  for (const row of list){
    if (unread(row.message, viewer)) pending++;
    else if (!isSystem(row.message) && confirmed(row.message)) done++;
  }
  return { pending, done };
}

/* 상태 탭(전체·미확인·확인) + 검색어. 불러온 구간 안에서만 거른다(서버 재조회 없음). */
export function filterMessages(list, { status = 'all', query = '' } = {}, viewer){
  const q = String(query || '').trim().toLowerCase();
  return list.filter(row => {
    if (status === 'unread' && !unread(row.message, viewer)) return false;
    if (status === 'done' && (isSystem(row.message) || !confirmed(row.message))) return false;
    if (q){
      const hay = (displayText(row.message.text) + ' ' + authorOf(row.message)).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/* 같은 사람이 5분 안에 연달아 보낸 메시지는 얼굴·이름을 한 번만 보여 준다. */
export function grouped(previous, row){
  if (!previous) return false;
  const a = previous.message, b = row.message;
  if (isSystem(a) !== isSystem(b)) return false;
  if (authorOf(a) !== authorOf(b)) return false;
  return messageAt(b) - messageAt(a) < 5 * 60 * 1000;
}

export function quoteOf(message){
  const text = displayText(message && message.text).replace(/\s+/g, ' ').trim();
  return {
    key: String(message && message.key || message && message.id || ''),
    author: authorOf(message),
    text: (text || (attachmentList(message).length ? '첨부파일' : '')).slice(0, 160),
    attachment: !text && attachmentList(message).length > 0
  };
}

/* 멘션 강조 — 텍스트는 항상 textContent 로 그리고, @이름만 조각으로 나눈다. */
export function mentionParts(text){
  const source = displayText(text);
  const out = [];
  const re = /@[가-힣A-Za-z0-9_]{1,12}/g;
  let last = 0, match;
  while ((match = re.exec(source))){
    if (match.index > last) out.push({ text: source.slice(last, match.index), mention: false });
    out.push({ text: match[0], mention: true });
    last = match.index + match[0].length;
  }
  if (last < source.length) out.push({ text: source.slice(last), mention: false });
  return out;
}
