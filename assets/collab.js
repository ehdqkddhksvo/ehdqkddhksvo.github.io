/* ─────────────────────────────────────────────────────────────
   ISSUE #6 화면 — 운영본부 업무 상태·협업 스레드 · 클럽하우스 1:1 협업 띠
   5분 무응답 인계 표시 · 닷 1일 1주제 상태

   · 규칙은 collab-core.js 한 곳에만 있다(브리지·테스트와 같은 파일).
   · 여기서는 읽기만 한다: office/tasks · office/collab(threads·locks·dot) · office/handoffs.
   · 관측되지 않은 값은 '미확인'으로 둔다. 퍼센트·진행률을 지어내지 않는다.
   ───────────────────────────────────────────────────────────── */
import * as D from './park-data.js?v=24';
import * as C from './collab-core.js?v=24';
import * as U from './usage-core.js?v=24';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = ms => (ms ? D.hhmm(ms) : '');

/* ── 워크로드(관측 부하) — public/assets/workload.json 이 있을 때만. 없으면 전부 미확인 ── */
export const WL = { data: null, ok: false, tried: false };
export async function loadWorkload(url = 'assets/workload.json?v=24') {
  if (WL.tried) return WL;
  WL.tried = true;
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    WL.data = await r.json();
    WL.ok = !!WL.data;
  } catch (e) { WL.data = null; WL.ok = false; }
  return WL;
}

/* ── 데이터 접근 ── */
export function collabNode() {
  const c = D.S && D.S.collab;
  return (c && typeof c === 'object') ? c : {};
}
export function threads() {
  const t = collabNode().threads;
  return (t && typeof t === 'object') ? t : {};
}
export function locks() {
  const l = collabNode().locks;
  return (l && typeof l === 'object') ? l : {};
}
export function threadFor(taskId) {
  return threads()[taskId] || null;
}
export function dotRecords() {
  const d = collabNode().dot;
  if (!d || typeof d !== 'object') return [];
  return Object.entries(d).filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k)).map(([date, v]) => ({ date, ...(v || {}) }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
export function todayDot() {
  const t = C.dateKey(Date.now());
  return dotRecords().find(r => r.date === t) || null;
}

/* ── 비서 상태(배정·인계 판단에 쓰는 최소 정보) ── */
export function agentStates() {
  const agents = C.defaultAgents();
  const wl = WL.ok && WL.data && WL.data.assistants;
  for (const t of (D.taskObjs ? D.taskObjs() : [])) {
    const n = C.normPerson(t.owner);
    if (!agents[n]) continue;
    if (t.status === '완료') continue;
    agents[n].activeCount = (agents[n].activeCount || 0) + 1;
  }
  for (const n of Object.keys(agents)) {
    const w = wl && wl[n];
    agents[n].load = w ? w.observedLoad : null;
    agents[n].lastReplyAt = (w && w.lastReplyAt) || 0;
    agents[n].usageTrust = w && w.prediction && w.prediction.available ? '추정' : (w && w.usage && w.usage.measuredAt ? '실측' : '미확인');
    if (w && w.exhaustedSignal) { agents[n].exhausted = true; agents[n].exhaustedReason = '한도 오류 기록'; }
  }
  const hand = D.handoverInfo ? D.handoverInfo() : null;
  if (hand && hand.active) {
    const from = C.normPerson(hand.from);
    if (agents[from]) { agents[from].exhausted = true; agents[from].exhaustedReason = '총괄 대행 기록'; }
  }
  return agents;
}

/* 상태 문자열을 CSS 클래스 키로 — '진행 중' 같은 공백 상태를 class 에 그대로 쓰지 않는다. */
export function stCls(st) {
  const v = C.collabStatus(st);
  return ({ '접수 대기': 'wait', '접수 완료': 'ok', '진행 중': 'work', '인계 중': 'hand', '검수 중': 'review', '대표 승인 대기': 'approve', '완료': 'done', '실패·보류': 'fail' })[v] || 'wait';
}

/* ── 업무 1건의 표시 상태 ── */
export function taskState(t) {
  const th = threadFor(t.id);
  const st = th ? C.statusOf(th) : C.collabStatus(t.rawStatus || t.status);
  return { taskId: t.id, status: st, thread: th };
}

/* 5분 무응답 / 인계 / 정체 배찌 — 실제 기록만으로 판정 */
export function fallbackBadge(taskId, { agents = null, now = Date.now() } = {}) {
  const th = threadFor(taskId);
  if (!th) return null;
  const fb = C.fallbackPlan({ thread: th, task: null, now, agents: agents || agentStates() });
  if (fb.action === 'none' || fb.action === 'wait') return null;
  const mins = Math.round(((fb.waitedMs || fb.idleMs || 0) / 60000));
  if (fb.classification === 'token_exhausted') return { cls: 'off', label: '토큰 소진 확정', detail: fb.reason };
  if (fb.classification === 'stalled') return { cls: 'wait', label: `진행 정체 ${mins}분`, detail: fb.reason };
  if (fb.classification === 'in_progress') return null;
  if (fb.classification === 'dedicated_no_reassign') return { cls: 'dep', label: '전담 · 재배정 안 함', detail: fb.reason };
  /* v17-QA P2-B: 라벨 자체에 '(추정)'을 병기한다 — 상세 노트를 열지 않아도 확정(토큰 소진)과 구분된다. */
  if (fb.action === 'handoff') return { cls: 'dep', label: `5분 무응답(추정) → ${fb.to}`, detail: fb.reason + ' · 무응답은 추정입니다' };
  if (fb.action === 'escalate') return { cls: 'wait', label: '대표 보고', detail: fb.reason };
  return null;
}

/* ── 운영본부 상단 건수 ── */
export function hqCounts() {
  const tasks = D.taskObjs ? D.taskObjs() : [];
  const list = tasks.map(t => ({ id: t.id, status: taskState(t).status }));
  const c = C.counters(list, {});
  return { waiting: c['접수 대기'], doing: c['진행 중'], done: c['완료'], failed: c['실패·보류'], total: c.total };
}

export function countersHtml() {
  const c = hqCounts();
  return `<div class="cl-counters" data-collab-counters>
    <div class="cl-cnt wait"><b>${c.waiting}</b><span>접수 대기</span></div>
    <div class="cl-cnt work"><b>${c.doing}</b><span>진행 중</span></div>
    <div class="cl-cnt done"><b>${c.done}</b><span>완료</span></div>
    ${c.failed ? `<div class="cl-cnt fail"><b>${c.failed}</b><span>실패·보류</span></div>` : ''}
  </div>`;
}

/* ── 업무 상세 안의 협업 스레드 ── */
export function threadHtml(taskId, t = null) {
  const th = threadFor(taskId);
  if (!th) {
    return `<div class="cl-thread empty" data-collab-thread="${esc(taskId)}">
      <div class="cl-th"><span>1:1 협업 기록</span><i>없음</i></div>
      <p class="cl-note">이 업무는 아직 협업 스레드가 없습니다. 지시는 클럽하우스 메시지 · GitHub 이슈로 전달됩니다.</p>
    </div>`;
  }
  const evs = C.eventsOf(th);
  const st = C.statusOf(th);
  const owner = C.normPerson((th.delivery && th.delivery.target) || '');
  const hops = Object.values(th.hops || {});
  const delivered = th.delivery && th.delivery.deliveredAt;
  const fb = fallbackBadge(taskId);
  const confirmed = th.delivery && th.delivery.confirmedAt;
  const rows = evs.map(e => `<li class="cl-ev k-${esc(e.kind)}${e.orphan ? ' orphan' : ''}">
      <b>${esc(e.from)}</b><i>${esc(C.KIND_LABEL[e.kind] || e.kind)}</i>
      <span>${esc(String(e.text || '').replace(/\n/g, ' ')).slice(0, 220)}</span>
      <em>${fmt(e.at)}${e.via ? ' · ' + esc(e.via) : ''}${e.replyTo ? ' · 답장 ' + esc(String(e.replyTo).slice(-8)) : ''}</em>
    </li>`).join('');
  return `<div class="cl-thread" data-collab-thread="${esc(taskId)}">
    <div class="cl-th"><span>1:1 협업 기록</span><i class="st-${stCls(st)}">${esc(st)}</i></div>
    <div class="cl-facts">
      <div><dt>업무 ID</dt><dd><code>${esc(taskId)}</code></dd></div>
      <div><dt>담당 · 대행자</dt><dd>${esc(owner || '미배정')}${hops.length ? ` <em>· 인계 ${hops.length}회</em>` : ''}</dd></div>
      <div><dt>전달</dt><dd>${delivered ? fmt(delivered) : '기록 없음'}${confirmed ? ' · 접수 확인' : ' · 접수 미확인'}</dd></div>
      <div><dt>사용량</dt><dd>${usageText(owner)}</dd></div>
    </div>
    ${hops.length ? `<ul class="cl-hops">${hops.map(h => `<li>${esc(h.from)} → <b>${esc(h.to)}</b> <em>${h.classification === 'token_exhausted' ? '토큰 소진 확정' : '5분 무응답 추정'}</em> <span>${esc(String(h.reason || '').slice(0, 90))}</span></li>`).join('')}</ul>` : ''}
    <ol class="cl-evs">${rows || '<li class="none">기록 없음</li>'}</ol>
    ${fb ? `<p class="cl-fbnote"><b>${esc(fb.label)}</b> · ${esc(fb.detail)}</p>` : ''}
    <p class="cl-note">실제 전달·접수·진행·결과 사건만 기록합니다. 무응답은 토큰 소진으로 단정하지 않습니다.</p>
    ${ghLink(t, th)}
  </div>`;
}

function ghLink(t, th) {
  const url = (t && (t.link || (t.raw && (t.raw.issueUrl || t.raw.url)))) || (th && th.issueNumber ? `https://github.com/ehdqkddhksvo/pickle-office/issues/${th.issueNumber}` : '');
  return url ? `<a class="cl-gh" href="${esc(url)}" target="_blank" rel="noopener">GitHub 원문 · 결과 열기</a>` : '';
}

/* v22 — 퍼센트 대신 상태 3값(정상 / 한도 도달(확정) / 미확인(사유)).
   동의 없는 타 비서는 여기서도 '미확인(동의 없음)'으로 둔다. */
function usageText(ownerName) {
  const name = C.normPerson(ownerName);
  if (!name) return '미확인(담당 없음)';
  const u = U.resolveUsage({
    key: name, name,
    usage: (D.S && D.S.usage) || {}, limits: (D.S && D.S.limits) || {},
    handover: (D.S && D.S.handover) || null,
    viewer: (D.store && D.store.me) || '', now: Date.now()
  });
  return u.label + (u.assumed ? ' (가정)' : '');
}

/* ── 클럽하우스 1:1 협업 띠 ── */
export function collabStripHtml(limit = 4) {
  const all = Object.entries(threads()).map(([id, th]) => ({ id, ...(th || {}) }))
    .filter(th => th.delivery && th.delivery.deliveredAt)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, limit);
  const dot = todayDot();
  const dotHtml = `<div class="cl-dot">
      <b>닷 · 오늘 1주제</b>
      <span>${dot ? esc(dot.title || dot.topicKey) : '아직 선정 전'}</span>
      <em>${dot ? esc(dot.date) + ' · 1일 1주제' : '1일 1주제 · 하루 최대 1건'}</em>
    </div>`;
  if (!all.length) return `<div class="cl-strip" data-collab-strip>${dotHtml}<p class="cl-note">진행 중인 1:1 협업 스레드가 없습니다.</p></div>`;
  const rows = all.map(th => {
    const st = C.statusOf(th);
    const owner = C.normPerson((th.delivery && th.delivery.target) || '');
    const evs = C.eventsOf(th);
    const last = evs[evs.length - 1] || null;
    const fb = fallbackBadge(th.taskId);
    const parts = [...new Set(evs.map(e => e.from))];
    return `<button type="button" class="cl-row" data-collab-task="${esc(th.taskId)}">
      <i class="st-${stCls(st)}">${esc(st)}</i>
      <b>${esc((parts.length ? parts.join(' ↔ ') : owner) || '피티')}</b>
      <span>${esc(String(th.title || (last && last.text) || '').slice(0, 46))}</span>
      ${fb ? `<u class="fb">${esc(fb.label)}</u>` : ''}
      <em>${last ? fmt(last.at) + ' · ' + esc(C.KIND_LABEL[last.kind] || last.kind) : '기록 없음'}</em>
    </button>`;
  }).join('');
  return `<div class="cl-strip" data-collab-strip>
    ${dotHtml}
    <div class="cl-rows">${rows}</div>
    <p class="cl-note">1:1 협업은 포포 중계 없이 같은 업무 ID로 오갑니다. 전달·접수·결과는 실제 사건만 표시합니다.</p>
  </div>`;
}

/* ── 8인 배달 경로 표 (자동 기동 여부를 숨기지 않는다) ── */
export function channelRowsHtml() {
  const label = { verified: '확인', indirect: '간접', unverified: '미실증', impossible: '불가' };
  return `<table class="cl-chan"><thead><tr><th>비서</th><th>전달 경로</th><th>자동 기동</th></tr></thead><tbody>
    ${C.ROLES.map(n => { const c = C.CHANNEL[n] || {}; return `<tr><td>${esc(n)}</td><td>${esc(c.channel || '')}</td><td class="w-${esc(c.autoWake || 'unverified')}">${esc(label[c.autoWake] || '미실증')}</td></tr>`; }).join('')}
  </tbody></table>`;
}
