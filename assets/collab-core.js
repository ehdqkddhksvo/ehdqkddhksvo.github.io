/* ─────────────────────────────────────────────────────────────
   ISSUE #6 · 피티 ↔ 톡톡(구 클럽하우스)·닷 1:1 직접 협업 / 능동형 배정 /
   9인 공통 5분 무응답 자동 대체 / 닷 하루 1주제 — 순수 로직

   이 파일은 **의존성이 없다**(브라우저·Node 양쪽에서 그대로 import).
   · 브라우저: public/assets/collab.js 가 화면 렌더에 쓴다.
   · Node:     .github/scripts/collab-core.mjs 가 그대로 re-export 해
               브리지·테스트·검증 스크립트가 같은 규칙을 쓴다.
   · AI 호출 없음 · 네트워크 없음 · Firebase 쓰기 없음(계획만 만든다).

   대표님 지시(Issue #6 댓글 7430653258 · 7430658244 · 7430666632 ·
   7430684639 · 7430725984 · 7430736213 · 7430847892)의 규칙을 코드로 옮긴 것.
   ───────────────────────────────────────────────────────────── */

/* ── 9인 명단 (순서 = 비서실 번호) ──
   v40(2026-12-10 대표 지시) — 8번째로 말랑이가 합류했다. 담당은 아직 정해지지 않아
   CAPABILITY(업무 유형별 적임자)에는 넣지 않는다. 지정(@말랑이)은 그대로 존중한다.
   v43(2026-12-11 대표 지시 "ㅇㅅㅇ") — 9번째로 호기(뮤즈)가 합류했다. 호기 영상 제작·업로드
   전담이지만 기존 영상 업무(슈슈)를 빼앗지 않도록 CAPABILITY 에는 넣지 않는다 — 지정(@호기)했을 때만 맡는다. */
export const ROLES = ['포포', '슈슈', '슈디', '피티', '페페', '코코볼', '닷', '말랑이', '호기'];

const ALIAS = {
  popo: '포포', 포포: '포포', 수석: '포포',
  shushu: '슈슈', 슈슈: '슈슈', minho: '슈슈', 민호: '슈슈',
  shudi: '슈디', 슈디: '슈디', 피클: '슈디', dongmin: '슈디', 신동민: '슈디',
  piti: '피티', pity: '피티', 피티: '피티', chatgpt: '피티', gpt: '피티',
  pepe: '페페', 페페: '페페',
  cocoball: '코코볼', 코코볼: '코코볼',
  dot: '닷', 닷: '닷',
  mallangi: '말랑이', 말랑이: '말랑이',
  hogi: '호기', 호기: '호기',
  전체: '전체', 모두: '전체', all: '전체'
};

export function normPerson(v) {
  const s = String(v == null ? '' : v).trim().replace(/^@+/, '');
  if (!s) return '';
  return ALIAS[s.toLowerCase()] || ALIAS[s] || s;
}

export function msOf(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).trim();
  const n = Number(s);
  if (Number.isFinite(n) && s !== '') return n;
  const kst = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*KST$/i);
  if (kst) {
    const p = Date.parse(`${kst[1]}T${kst[2]}+09:00`);
    if (Number.isFinite(p)) return p;
  }
  const p = Date.parse(s);
  return Number.isFinite(p) ? p : 0;
}

/* KST 표기 — 기록에는 사람이 읽는 시각을 함께 남긴다 */
export function kst(ms) {
  const t = Number(ms) || 0;
  if (!t) return '';
  const d = new Date(t + 9 * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' KST';
}
export function dateKey(ms) {
  const t = Number(ms) || Date.now();
  return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/* ── 상태 8종 (운영본부 표기 그대로) ── */
export const STATUS = ['접수 대기', '접수 완료', '진행 중', '인계 중', '검수 중', '대표 승인 대기', '완료', '실패·보류'];

export function collabStatus(s) {
  const v = String(s || '').trim();
  if (!v) return '접수 대기';
  if (STATUS.includes(v)) return v;
  const l = v.toLowerCase();
  if (/완료|done|completed/.test(l)) return '완료';
  if (/인계|handoff/.test(l)) return '인계 중';
  if (/검수|review|qa/.test(l)) return '검수 중';
  if (/승인\s*대기|approval/.test(l)) return '대표 승인 대기';
  if (/실패|보류|error|failed|hold/.test(l)) return '실패·보류';
  if (/접수\s*대기|queued|pending|미접수/.test(l)) return '접수 대기';
  if (/접수|received|accepted/.test(l)) return '접수 완료';
  if (/진행|doing|in_progress|working/.test(l)) return '진행 중';
  return '접수 대기';
}

/* 상태 전이는 **실제 사건**으로만 바뀐다(진행률 조작 금지). */
const FLOW = {
  '접수 대기': ['접수 완료', '진행 중', '실패·보류'],
  '접수 완료': ['진행 중', '인계 중', '대표 승인 대기', '실패·보류'],
  '진행 중': ['검수 중', '인계 중', '대표 승인 대기', '완료', '실패·보류'],
  '인계 중': ['진행 중', '검수 중', '실패·보류'],
  '검수 중': ['대표 승인 대기', '완료', '실패·보류', '인계 중'],
  '대표 승인 대기': ['완료', '진행 중', '실패·보류'],
  '완료': [],
  '실패·보류': ['접수 대기', '진행 중', '인계 중']
};
export function canTransition(from, to) {
  const a = collabStatus(from), b = collabStatus(to);
  if (a === b) return true;
  return (FLOW[a] || []).includes(b);
}

/* ── 배달 경로 실측표 ──
   autoWake: verified(우리 쪽에서 확인) / indirect(봇 흔적은 있으나 실행 주체 미확인)
             unverified(미실증) / impossible(구조상 자동 실행 없음)
   이 표는 '전달'과 '접수'를 구분하기 위한 것이다. autoWake 가 verified 가 아니면
   접수는 **실제 접수 이벤트가 올 때만** 인정한다. */
export const CHANNEL = {
  포포: { channel: '톡톡 회의실 · GitHub 이슈', autoWake: 'indirect', note: '접수 봇 댓글 흔적은 있으나 실행 주체는 미확인' },
  슈슈: { channel: '톡톡 회의실', autoWake: 'indirect', note: '5분 감지는 슈디 쪽만 확인됨' },
  슈디: { channel: '톡톡 회의실 · GitHub 이슈 · 5분 감시', autoWake: 'verified', note: '5분 주기 감시(예은님 비서실 확인)로 신규 지시를 읽는다' },
  피티: { channel: 'ChatGPT 채팅(대표가 열 때) · GitHub 커넥터', autoWake: 'impossible', note: 'ChatGPT는 스케줄 실행이 없다 — 대표가 채팅을 열 때만 동작' },
  페페: { channel: '톡톡 회의실', autoWake: 'indirect', note: '' },
  코코볼: { channel: '톡톡 회의실', autoWake: 'indirect', note: '' },
  닷: { channel: '톡톡 회의실 @닷', autoWake: 'unverified', note: '자동 감지·실행·회신 미실증(Issue #5 dispatch.auto=false)' },
  말랑이: { channel: '톡톡 회의실 @말랑이', autoWake: 'unverified', note: 'v40 신규 합류 — 자동 감지·실행·회신 아직 미확인' },
  호기: { channel: '톡톡 회의실 @호기', autoWake: 'unverified', note: 'v43 신규 합류(뮤즈) — 자동 감지·실행·회신 아직 미확인' }
};

export function isAutoWake(name) {
  const c = CHANNEL[normPerson(name)];
  return !!(c && c.autoWake === 'verified');
}

/* ── 단일 업무 ID ──
   같은 출처·같은 참조는 언제 다시 계산해도 같은 ID 여야 한다(중복 등록 방지). */
export function taskIdFor({ source = 'chat', ref = '' } = {}) {
  const s = String(source || 'chat').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'chat';
  const r = String(ref || '').trim().replace(/[^0-9A-Za-z가-힣_.-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!r) return '';
  return `collab:${s}:${r}`.slice(0, 120);
}
export function isTaskId(v) {
  return /^collab:[a-z0-9_-]+:[0-9A-Za-z가-힣_.-]{1,90}$/.test(String(v || ''));
}

/* ── 후속 댓글 → 담당자별 `sub_*` 실행 업무 (v22 P0) ──
   문제: 같은 이슈에 이미 업무가 있으면(existing_issue_task) 후속 댓글이 스레드 사건만 붙고
        **실행 업무는 생기지 않아** 접수·인계·집계에서 빠졌다(skipped 처리).
   해결: 후속 댓글마다 담당자별 sub 업무를 만든다. ID 는 댓글 ID + 담당자로 결정되므로
        같은 댓글을 몇 번 처리해도 하나만 생긴다(idempotent). 본문이 같으면 해시로도 막는다. */
export const ROLE_KEY = { 포포: 'popo', 슈슈: 'shushu', 슈디: 'shudi', 피티: 'piti', 페페: 'pepe', 코코볼: 'cocoball', 닷: 'dot', 말랑이: 'mallangi', 호기: 'hogi' };

/* 본문 해시(FNV-1a 32bit · 의존성 없음) — 댓글 ID 가 달라도 같은 지시문은 중복으로 본다. */
export function commentHash(text) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ('0000000' + (h >>> 0).toString(16)).slice(-8);
}

export function subTaskId({ commentId, owner } = {}) {
  const c = String(commentId == null ? '' : commentId).replace(/[^0-9A-Za-z_-]/g, '').slice(-24);
  const k = ROLE_KEY[normPerson(owner)];
  if (!c || !k) return '';
  return `sub_${c}_${k}`.slice(0, 120);
}
export function isSubTaskId(v) {
  return /^sub_[0-9A-Za-z_-]{1,40}_(popo|shushu|shudi|piti|pepe|cocoball|dot|mallangi|hogi)$/.test(String(v || ''));
}

const MENTION_RE = /@\s*(포포|슈슈|슈디|피티|페페|코코볼|닷|말랑이|호기|dot|mallangi|hogi|popo|shushu|shudi|piti|pepe|cocoball)/gi;
/* 본문에서 @이름을 모두(순서 유지·중복 제거) 뽑는다. */
export function mentionedOf(text) {
  const out = [];
  for (const m of String(text == null ? '' : text).matchAll(MENTION_RE)) {
    const n = normPerson(m[1]);
    if (n && n !== '전체' && ROLES.includes(n) && !out.includes(n)) out.push(n);
  }
  return out;
}
/* '### 누구에게' 처럼 @ 없이 이름만 적은 절을 위해 이름 자체도 읽는다(등장 순서 유지). */
export function roleNamesOf(text) {
  const s = String(text == null ? '' : text);
  const hits = [];
  for (const n of ROLES) { const i = s.indexOf(n); if (i >= 0) hits.push({ n, i }); }
  return hits.sort((a, b) => a.i - b.i).map(h => h.n);
}
/* 지정 담당 목록 — '### 누구에게' 절 또는 본문 첫 줄의 @이름만. 본문 중간 이름은 지정이 아니다. */
export function requestedListOf({ title = '', body = '' } = {}) {
  const text = String(body || '');
  const sec = text.match(/###\s*누구에게[^\n]*\n+([^\n#]+)/);
  if (sec) { const l = mentionedOf(sec[1]); if (l.length) return l; const r = roleNamesOf(sec[1]); if (r.length) return r; }
  const first = text.trim().split('\n').find(l => String(l).trim()) || '';
  const l = mentionedOf(first);
  if (l.length) return l;
  return mentionedOf(String(title || '').split('\n')[0]);
}

/* 후속 댓글 1건 → sub 업무 1건(담당자 1명). 같은 댓글·담당자의 기존 업무는 호출 측이 걸러 낸다. */
export function planFollowupTask({ parentTaskId, issueNumber = 0, issueUrl = '', title = '', body = '', commentId, owner, requested = '', at = Date.now() } = {}) {
  const id = subTaskId({ commentId, owner });
  const o = normPerson(owner);
  if (!id || !ROLES.includes(o)) return { ok: false, reason: 'bad_arg' };
  const hash = commentHash(body);
  const task = {
    id, title: `[후속] ${String(title || '').slice(0, 140)}`.trim(),
    detail: String(body || '').slice(0, 1200),
    owner: o, status: '접수 대기', progress: null, priority: '보통',
    at, createdAt: at, updatedAt: at,
    issueNumber: Number(issueNumber) || 0, issueUrl: String(issueUrl || ''),
    commentId: String(commentId == null ? '' : commentId), commentHash: hash,
    parentTaskId: String(parentTaskId || ''), source: 'github-followup', sub: true,
    subTasks: []
  };
  let th = newThread({ taskId: id, from: requested || '피티', to: o, title: task.title, at, source: 'github-followup' });
  th.issueNumber = Number(issueNumber) || 0;
  th.parentTaskId = String(parentTaskId || '');
  /* 닷 하루 1주제 같은 전담 지시는 다른 비서에게 넘기지 않는다. */
  if (o === '닷' && /(1\s*주제|자율\s*발굴|기회\s*발굴)/.test(String(body || ''))) th.dedicated = '닷';
  const r = appendEvent(th, { from: requested || '피티', to: o, kind: 'instruction', text: body, at, via: 'github-comment', id: `gh-${commentId}` });
  if (!r.ok) return { ok: false, reason: r.reason };
  th = r.thread;
  th.dispatchReason = '후속 댓글 — 담당자별 실행 업무';
  return { ok: true, taskId: id, task, thread: th, hash };
}

/* ── 협업 봉투(메시지) ──
   ChatGPT 가 GitHub 커넥터로 남길 수 있는 가장 단순한 형식.
      [피티→닷] task:collab:chat:20261205-1 kind:instruction
      지시 내용…
   파서는 헤더 한 줄만 읽고, 본문은 그대로 보존한다. */
export const KINDS = ['instruction', 'ack', 'question', 'answer', 'progress', 'result', 'followup', 'handoff', 'review', 'approval', 'fail'];
export const KIND_LABEL = {
  instruction: '지시', ack: '접수', question: '질문', answer: '답변', progress: '진행',
  result: '결과', followup: '후속 지시', handoff: '인계', review: '검수', approval: '대표 승인 필요', fail: '실패·보류'
};
const BOT_MARK = ['<!-- pickle-bot', '[접수 완료]', '[처리 결과]', '[배정]', '[인계]', '[자동 점검]'];
export function isBotBody(text) {
  const s = String(text || '');
  return BOT_MARK.some(m => s.includes(m));
}

export function buildEnvelope({ from, to, taskId, kind = 'instruction', text = '', replyTo = '', at = Date.now() }) {
  const f = normPerson(from), t = normPerson(to);
  const head = `[${f || '?'}→${t || '?'}] task:${taskId || '?'} kind:${kind}${replyTo ? ' reply:' + replyTo : ''}`;
  return `${head}\n${String(text || '').trim()}`.trim() + `\n\n<!-- collab-envelope at:${kst(at)} -->`;
}

export function parseEnvelope(text) {
  const raw = String(text || '');
  const out = { ok: false, from: '', to: '', taskId: '', kind: '', body: '', replyTo: '', reason: '' };
  if (!raw.trim()) { out.reason = 'empty'; return out; }
  if (isBotBody(raw)) { out.reason = 'bot_body'; return out; }
  const m = raw.match(/^\s*\[([^\]\n]{1,24})\s*(?:→|->|>)\s*([^\]\n]{1,24})\]\s*([^\n]*)/m);
  if (!m) { out.reason = 'no_header'; return out; }
  out.from = normPerson(m[1]);
  out.to = normPerson(m[2]);
  const rest = m[3] || '';
  const tk = rest.match(/task:([^\s]+)/);
  const kd = rest.match(/kind:([a-z_]+)/i);
  const rp = rest.match(/reply:([^\s]+)/);
  out.taskId = tk ? tk[1].replace(/[.,]$/, '') : '';
  out.kind = kd ? kd[1].toLowerCase() : '';
  out.replyTo = rp ? rp[1] : '';
  out.body = raw.slice(raw.indexOf(m[0]) + m[0].length).replace(/\n?<!-- collab-envelope[\s\S]*$/, '').trim();
  if (!ROLES.includes(out.from)) { out.reason = 'unknown_from'; return out; }
  if (!ROLES.includes(out.to) && out.to !== '전체') { out.reason = 'unknown_to'; return out; }
  if (out.from === out.to) { out.reason = 'self_address'; return out; }
  if (!isTaskId(out.taskId)) { out.reason = 'bad_task_id'; return out; }
  if (!KINDS.includes(out.kind)) { out.reason = 'bad_kind'; return out; }
  if (!out.body) { out.reason = 'empty_body'; return out; }
  out.ok = true;
  return out;
}

/* ── 스레드(업무 1건) ── */
export function newThread({ taskId, from = '', to = '', title = '', at = Date.now(), source = '' }) {
  return {
    taskId, title: String(title || '').slice(0, 160), source,
    ownerLock: '', lockAt: 0, lockExpiresAt: 0,
    createdAt: at, updatedAt: at, seq: 0,
    events: {}, hops: {},
    delivery: { channel: '', target: to || '', deliveredAt: 0, confirmedAt: 0, via: '' }
  };
}

export function eventsOf(thread) {
  const ev = (thread && thread.events) || {};
  return Object.entries(ev).map(([id, e]) => ({ id, ...(e || {}) }))
    .sort((a, b) => (a.seq || 0) - (b.seq || 0) || (a.at || 0) - (b.at || 0));
}

export function statusOf(thread) {
  const evs = eventsOf(thread);
  if (!evs.length) return '접수 대기';
  let st = '접수 대기';
  for (const e of evs) {
    const k = e.kind;
    if (k === 'instruction' || k === 'followup') st = '접수 대기';
    else if (k === 'ack') st = '접수 완료';
    else if (k === 'progress' || k === 'answer') st = st === '완료' ? st : '진행 중';
    else if (k === 'handoff') st = '인계 중';
    else if (k === 'review') st = '검수 중';
    else if (k === 'approval') st = '대표 승인 대기';
    else if (k === 'result') st = '완료';
    else if (k === 'fail') st = '실패·보류';
  }
  return st;
}

/* 사건 추가 — 멱등(id 중복 무시) · 응답 루프 방지 · 답장 연결 */
export function appendEvent(thread, { from, to, kind, text = '', at = Date.now(), via = '', replyTo = '', id = '' }) {
  const th = thread || newThread({ taskId: '', at });
  const f = normPerson(from), t = normPerson(to);
  if (!ROLES.includes(f)) return { ok: false, reason: 'unknown_from', thread: th };
  if (!KINDS.includes(kind)) return { ok: false, reason: 'bad_kind', thread: th };
  if (isBotBody(text)) return { ok: false, reason: 'bot_body', thread: th };
  const eid = id || `${th.taskId}:${f}:${kind}:${at}`;
  if (th.events && th.events[eid]) return { ok: false, reason: 'duplicate', thread: th, id: eid };
  /* 같은 지시를 다시 보낸 경우(재전송)도 같은 ID 로 접힌다 */
  const same = eventsOf(th).find(e => e.kind === kind && e.from === f && String(e.text || '') === String(text || '').trim());
  if (same) return { ok: false, reason: 'duplicate_text', thread: th, id: same.id };
  const seq = (Number(th.seq) || 0) + 1;
  let reply = String(replyTo || '');
  let orphan = false;
  if (reply && !(th.events || {})[reply]) { orphan = true; }
  const rec = { seq, at, from: f, to: t, kind, text: String(text || '').slice(0, 2000), via: String(via || ''), replyTo: reply, orphan };
  const next = {
    ...th,
    seq, updatedAt: at,
    events: { ...(th.events || {}), [eid]: rec },
    delivery: { ...(th.delivery || {}) },
    hops: { ...(th.hops || {}) }
  };
  if (kind === 'instruction' || kind === 'followup') {
    next.delivery.target = t || next.delivery.target || '';
    next.delivery.deliveredAt = next.delivery.deliveredAt || at;
    next.delivery.via = via || next.delivery.via || '';
  }
  if (kind === 'ack') {
    next.delivery.confirmedAt = next.delivery.confirmedAt || at;
    next.delivery.channel = next.delivery.channel || via || '';
  }
  return { ok: true, thread: next, id: eid };
}

/* 마지막 실제 사건 시각 — '응답'과 '진행'을 구분해서 본다 */
export function eventTimes(thread) {
  const evs = eventsOf(thread);
  const pick = kinds => {
    const hit = evs.filter(e => kinds.includes(e.kind)).pop();
    return hit ? hit.at : 0;
  };
  return {
    instructedAt: pick(['instruction', 'followup']),
    ackAt: pick(['ack']),
    replyAt: pick(['ack', 'answer']),
    progressAt: pick(['progress', 'review']),
    resultAt: pick(['result']),
    failAt: pick(['fail']),
    handoffAt: pick(['handoff']),
    lastAt: evs.length ? evs[evs.length - 1].at : (thread && thread.createdAt) || 0,
    count: evs.length
  };
}

/* ── 잠금(원자적 claim) ──
   RTDB 트랜잭션으로 이 함수의 판단을 그대로 쓴다: 잠금이 없거나 만료면 내가 차지,
   다른 사람이 유효하게 잡고 있으면 실패. 담당자 잠금 = 중복 실행 방지. */
export const LOCK_TTL_MS = 30 * 60 * 1000;
export function tryClaim({ locks = {}, taskId, owner, now = Date.now(), ttl = LOCK_TTL_MS }) {
  const key = String(taskId || '');
  const o = normPerson(owner);
  if (!key || !ROLES.includes(o)) return { ok: false, reason: 'bad_arg', locks };
  const cur = locks[key];
  if (cur && Number(cur.expiresAt) > now && normPerson(cur.owner) !== o) {
    return { ok: false, reason: 'locked', holder: normPerson(cur.owner), expiresAt: Number(cur.expiresAt), locks };
  }
  const lock = { owner: o, at: now, expiresAt: now + Number(ttl || LOCK_TTL_MS), claim: `${key}:${o}:${now}` };
  return { ok: true, lock, locks: { ...locks, [key]: lock } };
}
export function releaseLock({ locks = {}, taskId, owner }) {
  const key = String(taskId || '');
  const cur = locks[key];
  if (!cur) return { ok: true, locks };
  if (owner && normPerson(cur.owner) !== normPerson(owner)) return { ok: false, reason: 'not_holder', locks };
  const next = { ...locks };
  delete next[key];
  return { ok: true, locks: next };
}
export function pruneLocks(locks = {}, now = Date.now()) {
  return Object.fromEntries(Object.entries(locks || {}).filter(([, v]) => v && Number(v.expiresAt) > now));
}

/* ── 능동형 배정 (코드 기반 · AI 호출 없음) ──
   입력: 지시문 · 지정 담당(있으면) · 비서 상태
   agents[name] = { available, exhausted, autoStart, load:'낮음'|'보통'|'높음'|null,
                    activeCount, lastReplyAt, usageTrust:'실측'|'추정'|'미확인' } */
export const CAPABILITY = [
  { key: 'dev', w: 1, re: /(개발|코드|github|깃허브|firebase|파이어베이스|디자인|3d|버그|배포|테스트|자동화|스크립트|api|보안|성능|오류\s*수정|구현|구축|화면|ui\b|업무관리|동기화|집계|연동|브리지)/i, roles: ['슈디', '페페', '포포'] },
  { key: 'qa', w: 1, re: /(검수|검증|교차\s*확인|품질|회귀|오탈자|팩트\s*체크|독립\s*검수)/i, roles: ['페페', '슈디', '코코볼'] },
  { key: 'content', w: 1, re: /(원고|블로그|숏츠|쇼츠|대본|영상|편집|번역|전자책|카피|문구|콘텐츠|애니메이션|에셋)/i, roles: ['슈슈', '피티', '슈디'] },
  { key: 'analysis', w: 1, re: /(시장\s*조사|전략|분석|키워드|순위|데이터|리서치|경쟁사|수요|수익성|트렌드|발굴|주제|조사)/i, roles: ['닷', '피티', '페페'] },
  { key: 'ops', w: 1, re: /(일정|발행|성과|주간|월간|보고서|리포트|배분|조율|진행\s*관리|우선순위|인계)/i, roles: ['페페', '포포', '코코볼'] },
  { key: 'store', w: 1, re: /(매장|인사|급여|재무|정산|가계|생활|여행|구매|배달|리뷰|직원|근무표|예약)/i, roles: ['코코볼', '페페', '포포'] },
  /* 전화·외부 실행은 실행지원 업무다 — 일반 매장·생활 업무보다 우선한다(v38: 코코볼·페페).
     v40 말랑이는 담당 미정이라 이 표에 넣지 않는다 — 지정(@말랑이)했을 때만 그 사람이 맡는다.
     v43 호기도 같은 이유로 넣지 않는다 — 영상 대본·숏폼은 지금처럼 슈슈·피티가 맡고,
     호기 영상 제작·업로드는 지정(@호기)했을 때만 호기가 맡는다. */
  { key: 'call', w: 3, re: /(전화|문의|예약\s*변경|해지|발주|외부\s*연락)/i, roles: [['코코볼', 2], ['페페', 1]] }
];

/* 후보 순서 = 적합 업무 가중치 합 → 먼저 걸린 순.
   roles 항목은 '이름' 또는 ['이름', 그 업무에서의 추가 가중치]. */
export function routeCandidates(text) {
  const s = String(text || '');
  const score = new Map();
  const first = new Map();
  let i = 0;
  for (const c of CAPABILITY) {
    if (!c.re.test(s)) continue;
    for (const item of c.roles) {
      const r = Array.isArray(item) ? item[0] : item;
      const rw = Array.isArray(item) ? Number(item[1]) || 0 : (c.w || 1);
      score.set(r, (score.get(r) || 0) + rw);
      if (!first.has(r)) first.set(r, i++);
    }
  }
  return [...score.keys()].sort((a, b) => (score.get(b) - score.get(a)) || (first.get(a) - first.get(b)));
}

const LOAD_RANK = { '낮음': 0, '보통': 2, '높음': 3 };
const TRUST_RANK = { '실측': 0, '추정': 1, '미확인': 2 };

export function defaultAgents() {
  const a = {};
  for (const n of ROLES) {
    a[n] = { available: true, exhausted: false, autoStart: n !== '피티', load: null, activeCount: 0, lastReplyAt: 0, usageTrust: '미확인' };
  }
  return a;
}

export function planAssignment({ text = '', requested = '', agents = defaultAgents(), now = Date.now() } = {}) {
  const A = { ...defaultAgents(), ...(agents || {}) };
  const who = normPerson(requested);
  const cands = routeCandidates(text);
  const reason = [];
  const excluded = [];
  const ok = n => {
    const a = A[n];
    if (!a) return false;
    if (a.available === false) { excluded.push({ name: n, why: '권한·가용 불가' }); return false; }
    if (a.exhausted) { excluded.push({ name: n, why: '한도 오류 기록' }); return false; }
    if (a.autoStart === false) { excluded.push({ name: n, why: '자동 기동 불가' }); return false; }
    return true;
  };

  /* 지정 담당은 '실행 가능한 비서'일 때만 그대로 존중한다. */
  if (who && who !== '전체') {
    if (!ROLES.includes(who)) reason.push('알 수 없는 담당 — 업무 내용으로 배정');
    else if (who === '피티') reason.push('피티는 ChatGPT 채팅에서 직접 판단·배정 — 코드 측 실행 담당은 대체 비서');
    else if (ok(who)) return { owner: who, requested: who, direct: true, reason: `지정 담당 ${who} 가용`, candidates: [who, ...cands.filter(x => x !== who)], excluded, at: now };
    else reason.push(`${who} 지정 — ${excluded[excluded.length - 1] ? excluded[excluded.length - 1].why : '사용 불가'}`);
  }

  const order = cands.length ? cands : ROLES;
  const rank = new Map(order.map((n, i) => [n, i]));
  const pool = order.filter(n => ok(n));
  if (!pool.length) {
    return { owner: null, requested: who || '', direct: false, queued: true, reason: reason.concat('가용한 적격 비서 없음 — 대기열').join(' · '), candidates: [], excluded, at: now };
  }
  pool.sort((x, y) => {
    const ax = A[x] || {}, ay = A[y] || {};
    const sx = (rank.has(x) ? rank.get(x) : 99) * 2 + (ax.load == null ? 1 : (LOAD_RANK[ax.load] ?? 1));
    const sy = (rank.has(y) ? rank.get(y) : 99) * 2 + (ay.load == null ? 1 : (LOAD_RANK[ay.load] ?? 1));
    if (sx !== sy) return sx - sy;
    /* 사용량 신뢰도가 높은(=실측) 쪽을 조금 더 보수적으로: 실측 소진 위험이 확인된 사람은 이미 제외됨 */
    const tx = TRUST_RANK[ax.usageTrust] ?? 2, ty = TRUST_RANK[ay.usageTrust] ?? 2;
    if (tx !== ty) return ty - tx;
    if ((ax.lastReplyAt || 0) !== (ay.lastReplyAt || 0)) return (ax.lastReplyAt || 0) - (ay.lastReplyAt || 0);
    return (ax.activeCount || 0) - (ay.activeCount || 0);
  });
  const owner = pool[0];
  const ld = A[owner].load || '미확인';
  reason.push(`${owner} 선택 — 업무 유형 적합 · 관측 부하 ${ld} · 진행 ${A[owner].activeCount || 0}건`);
  return { owner, requested: who || '', direct: false, reason: reason.join(' · '), candidates: pool, excluded, at: now };
}

/* ── 5분 무응답 자동 대체 ──
   규칙(대표님 지시 7430736213)
    · **실제 전달된** 신규 지시가 5분 내 접수·응답이 없으면 '토큰 소진 의심 / 응답 지연'으로 분류해
      권한·전문성·가용량이 맞는 대체 비서에게 같은 업무 ID·원자적 잠금으로 인계한다.
    · 이미 접수·진행 중인 업무는 5분 경과만으로 재배정하지 않는다 → 업무별 타임아웃으로만 '정체' 표시.
    · 실제 한도 오류가 확인되면 즉시 인계(분류 = token_exhausted).
    · 무응답은 추정이다(classification = unresponsive_estimate). 확정과 섞지 않는다.
    · 대체자도 같은 규칙을 받고, 후보가 없으면 대표 보고로 올린다. */
export const FIVE_MIN_MS = 5 * 60 * 1000;
export const DEFAULT_TASK_TIMEOUT_MS = 30 * 60 * 1000;
export const MAX_HOPS = 2;

export function fallbackPlan({ thread, task = null, now = Date.now(), agents = defaultAgents(), graceMs = FIVE_MIN_MS, taskTimeoutMs = DEFAULT_TASK_TIMEOUT_MS, maxHops = MAX_HOPS } = {}) {
  const th = thread || {};
  const times = eventTimes(th);
  const deliveredAt = Number(th.delivery && th.delivery.deliveredAt) || times.instructedAt || 0;
  const owner = normPerson((th.delivery && th.delivery.target) || (task && (task.owner || task.assigneeName)) || '');
  const hops = Object.keys(th.hops || {}).length;
  const base = { owner, deliveredAt, hops, taskId: th.taskId || (task && task.id) || '' };

  if (!deliveredAt) return { ...base, action: 'none', reason: '전달 기록 없음 — 감시하지 않음', classification: '' };

  /* 1) 실제 한도 오류가 확인된 경우 — 즉시 인계(확정) */
  const exhausted = owner && agents[owner] && agents[owner].exhausted;
  if (exhausted) {
    const plan = pickSubstitute({ owner, thread: th, task, agents, now });
    if (!plan.to) return { ...base, action: 'escalate', classification: 'token_exhausted', reason: '토큰 소진 확정 · 대체 후보 없음 — 대표 보고' };
    return { ...base, action: 'handoff', classification: 'token_exhausted', to: plan.to, reason: `토큰 소진 확정(${agents[owner].exhaustedReason || '한도 오류 기록'}) → ${plan.to}`, checkpoint: checkpointOf(th, task, now) };
  }

  /* 2) 이미 접수·진행 중 — 5분 경과로 재배정하지 않는다 */
  if (times.ackAt || times.progressAt || times.replyAt) {
    const last = Math.max(times.progressAt || 0, times.ackAt || 0, times.replyAt || 0);
    const idle = now - last;
    if (idle >= taskTimeoutMs) {
      return { ...base, action: 'stall_notice', classification: 'stalled', idleMs: idle, reason: `진행 중 정체 ${Math.round(idle / 60000)}분 — 재배정하지 않고 담당·대표에게 알림` };
    }
    return { ...base, action: 'none', classification: 'in_progress', idleMs: idle, reason: '접수·진행 기록 있음 — 5분 경과만으로는 재배정하지 않음' };
  }

  /* 3) 전담 업무(닷 1일 1주제 등)는 다른 비서에게 넘기지 않는다 — 피티 판단·대표 보고로 올린다 */
  if (th.dedicated && normPerson(th.dedicated) === owner) {
    const waited0 = now - deliveredAt;
    if (waited0 < graceMs) return { ...base, action: 'wait', classification: 'waiting', waitedMs: waited0, reason: `전담(${owner}) · 전달 후 ${Math.round(waited0 / 60000)}분` };
    return { ...base, action: 'escalate', classification: 'dedicated_no_reassign', waitedMs: waited0, reason: `${owner} 전담 업무 — 대체 배정하지 않고 피티 판단·대표 보고` };
  }

  /* 4) 전달만 되고 접수·응답 없음 */
  const waited = now - deliveredAt;
  if (waited < graceMs) return { ...base, action: 'wait', classification: 'waiting', waitedMs: waited, reason: `전달 후 ${Math.round(waited / 60000)}분 — 5분 대기` };
  if (hops >= maxHops) return { ...base, action: 'escalate', classification: 'unresponsive_estimate', waitedMs: waited, reason: '대체 후보 소진(2회 인계) — 대표 보고' };

  const plan = pickSubstitute({ owner, thread: th, task, agents, now });
  if (!plan.to) return { ...base, action: 'escalate', classification: 'unresponsive_estimate', waitedMs: waited, reason: '적격 대체 비서 없음 — 대기열·대표 보고' };
  return {
    ...base, action: 'handoff', classification: 'unresponsive_estimate', to: plan.to, waitedMs: waited,
    reason: `${Math.round(waited / 60000)}분 무응답(추정) → ${plan.to}`,
    checkpoint: checkpointOf(th, task, now)
  };
}

export function pickSubstitute({ owner, thread = {}, task = null, agents = defaultAgents(), now = Date.now() } = {}) {
  const text = `${(thread && thread.title) || ''} ${(task && task.title) || ''} ${(task && task.detail) || ''} ${eventsOf(thread).map(e => e.text).join(' ')}`;
  const cands = routeCandidates(text);
  const order = cands.length ? cands : ROLES;
  const A = { ...defaultAgents(), ...(agents || {}) };
  const pool = order.filter(n => n !== normPerson(owner) && A[n] && A[n].available !== false && !A[n].exhausted && A[n].autoStart !== false);
  const rank = new Map(order.map((n, i) => [n, i]));
  pool.sort((x, y) => {
    const ax = A[x], ay = A[y];
    const sx = (rank.get(x) ?? 99) * 2 + (ax.load == null ? 1 : (LOAD_RANK[ax.load] ?? 1));
    const sy = (rank.get(y) ?? 99) * 2 + (ay.load == null ? 1 : (LOAD_RANK[ay.load] ?? 1));
    if (sx !== sy) return sx - sy;
    return (ax.activeCount || 0) - (ay.activeCount || 0);
  });
  return { to: pool[0] || '', candidates: pool };
}

export function checkpointOf(thread = {}, task = null, now = Date.now()) {
  const times = eventTimes(thread);
  const evs = eventsOf(thread);
  const last = evs.length ? evs[evs.length - 1] : null;
  return {
    done: times.ackAt ? '접수 확인까지 완료' : '전달만 됨(접수 기록 없음)',
    remaining: String((task && task.title) || thread.title || '').slice(0, 120),
    files: String((task && (task.issueUrl || task.link)) || '').slice(0, 200),
    nextStep: last ? `마지막 기록: ${KIND_LABEL[last.kind] || last.kind} — ${String(last.text || '').slice(0, 80)}` : '담당 접수 필요',
    at: now
  };
}

/* ── 닷 하루 1주제 자율 발굴 ──
   · 하루에 딱 1개. 같은 날 두 번째는 거부한다.
   · 같은 주제(정규화 키)와 최근 90일 내 중복도 거부한다.
   · 기존 업무·정기 조사와 겹치면 거부한다(중복 발굴 최소화). */
export const DOT_DEDUPE_DAYS = 90;
export function topicKey(title) {
  return String(title || '').toLowerCase()
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[\s'"“”‘’·,.\-—:;!?()[\]{}<>/\\|]+/g, '')
    .slice(0, 80);
}
/* 같은 주제인가 — 문자열 포함 + 글자 2-gram Dice 계수(0.5 이상) */
export function similarTopic(a, b) {
  const x = topicKey(a), y = topicKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length > 6 && y.length > 6 && (x.includes(y) || y.includes(x))) return true;
  if (x.length < 6 || y.length < 6) return false;
  const grams = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const gx = grams(x), gy = grams(y);
  let inter = 0;
  for (const [g, n] of gx) inter += Math.min(n, gy.get(g) || 0);
  const dice = (2 * inter) / ((x.length - 1) + (y.length - 1));
  return dice >= 0.5;
}
export function planDotTopic({ date, title, at = Date.now(), existing = [], existingTitles = [] } = {}) {
  const d = date || dateKey(at);
  const key = topicKey(title);
  if (!key) return { ok: false, reason: '빈 주제' };
  const rows = (Array.isArray(existing) ? existing : []).filter(r => r && r.date);
  const today = rows.filter(r => r.date === d);
  if (today.length >= 1) return { ok: false, reason: `오늘(${d}) 이미 1주제 등록됨 — ${today[0].title || today[0].topicKey}` };
  const horizon = Date.parse(d + 'T00:00:00+09:00') - DOT_DEDUPE_DAYS * 86400000;
  for (const r of rows) {
    const t = Date.parse(String(r.date) + 'T00:00:00+09:00');
    if (t >= horizon && similarTopic(r.title || r.topicKey, title)) return { ok: false, reason: `최근 ${DOT_DEDUPE_DAYS}일 내 같은 주제: ${r.date} ${r.title || ''}` };
  }
  for (const t of (existingTitles || [])) {
    if (similarTopic(t, title)) {
      return { ok: false, reason: `기존 업무와 중복: ${String(t).slice(0, 60)}` };
    }
  }
  return { ok: true, record: { date: d, topicKey: key, title: String(title || '').slice(0, 200), at, by: '닷', status: '선정' } };
}

/* ── 운영본부 상단 건수 (중복 집계 금지: 같은 업무 ID 는 1건) ── */
export function counters(tasks = {}, threads = {}) {
  const seen = new Set();
  const c = { '접수 대기': 0, '진행 중': 0, '완료': 0, '실패·보류': 0, total: 0 };
  const rows = Array.isArray(tasks) ? tasks : Object.entries(tasks || {}).map(([id, t]) => ({ id, ...(t || {}) }));
  for (const t of rows) {
    const id = String(t.id || '');
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const th = threads[id];
    const st = th ? statusOf(th) : collabStatus(t.status);
    c.total++;
    if (st === '접수 대기') c['접수 대기']++;
    else if (st === '완료') c['완료']++;
    else if (st === '실패·보류') c['실패·보류']++;
    else c['진행 중']++;
  }
  return c;
}

/* ── 응답 루프 방지 ──
   같은 업무에서 같은 종류의 사건이 짧은 간격으로 반복되면 루프로 본다. */
export function loopSuspected(thread, { kind, from, windowMs = 60 * 1000, max = 3, now = Date.now() } = {}) {
  const evs = eventsOf(thread).filter(e => e.kind === kind && e.from === normPerson(from) && now - (e.at || 0) <= windowMs);
  return evs.length >= max;
}

/* ── 스레드 → 화면용 요약 ── */
export function summarize(thread, now = Date.now()) {
  const times = eventTimes(thread);
  const st = statusOf(thread);
  const evs = eventsOf(thread);
  const last = evs[evs.length - 1] || null;
  const waitMs = times.ackAt ? 0 : (times.instructedAt ? Math.max(0, now - times.instructedAt) : 0);
  const fb = fallbackPlan({ thread, now, agents: defaultAgents() });
  return {
    taskId: thread.taskId,
    status: st,
    owner: String((thread.delivery && thread.delivery.target) || ''),
    events: evs,
    last,
    times,
    waitedMs: waitMs,
    needsAck: !times.ackAt && times.instructedAt > 0,
    fallbackAction: fb.action,
    classification: fb.classification
  };
}
