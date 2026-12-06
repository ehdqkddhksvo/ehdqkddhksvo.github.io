/* ─────────────────────────────────────────────────────────────
   core/office.js — 기존 업무 전달 경로 보존 (Issue #8: 입력창은 없애되 경로는 폐기 금지)
   ─────────────────────────────────────────────────────────────
   대표 화면에서 큰 업무 입력창·클럽하우스는 제거했지만, 셋톡↔피티 전달이 실제로
   확인되기 전까지 기존 전달 경로를 코드로 남긴다. 화면에는 연결하지 않는다
   (window.__office.write / sendMessage 로만 접근 — QA·비상 전달용).

   · write(path, value)      : /office/{path} 에 쓰기(기존 write() 와 같은 동작)
   · sendMessage({by,text})  : /office/messages 에 메시지 1건 추가(멘션 포함)
   · parseMentions(text)     : @이름 파서 — 기존 규칙 그대로
   · newId()                 : Firebase push 키와 같은 형태의 로컬 ID

   ※ 새 중복 저장 금지: blogPrepState·dashboard 등 기존 노드만 쓴다. 새 노드를 만들지 않는다.
   ───────────────────────────────────────────────────────────── */
import { db, OFFICE_ROOT } from './fb.js';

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

/* QA·비상 전달용 핸들 — 화면 어디에도 입력창을 두지 않는다. */
if (typeof window !== 'undefined'){
  window.__office = Object.assign(window.__office || {}, { write, sendMessage, parseMentions, newId });
}
