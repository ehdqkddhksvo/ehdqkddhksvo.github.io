/* ─────────────────────────────────────────────────────────────
   v22 · 9인 사용량 상태 표기 — 순수 로직 (의존성 없음)

   왜 퍼센트를 쓰지 않나
   · 비서별 실제 잔여 사용률은 우리가 조회할 수 없다. 표본 1건·추정 모델을 현재 사용률처럼
     보여 주면 틀린 값을 사실처럼 만든다. 그래서 **상태 3값**만 쓴다.
         정상 / 한도 도달(확정) / 미확인(사유)
   · 확정(한도 오류 기록·자기보고)과 추정(무응답 등)을 섞지 않는다.

   자동 복구
   · 각 계정의 사용 한도는 매일 04:00 KST 에 리셋된다(비서실 확인 기준).
     마지막 근거가 리셋 시각 이전이면 '정상(가정 · 리셋 시각 경과)'로 표기한다.
     가정임을 숨기지 않는다(assumed=true).

   동의 원장
   · 다른 비서의 사용량은 그 비서의 동의(office/usage/consent/{key})가 있어야 보여 준다.
     동의가 없으면 값을 지어내지 않고 '미확인(동의 없음)'으로 둔다.
   · 내 보고(뷰어가 직접 남긴 1탭 보고)와 내 키는 동의 없이도 보인다.

   티켓
   · 티켓·충전은 이 화면에서 쓰거나 사지 않는다(안내만 · 읽기 전용).

   브라우저(park-ui.js)·Node(테스트·검사 스크립트)가 같은 파일을 쓴다.
   ───────────────────────────────────────────────────────────── */

export const RESET_HOUR_KST = 4;          /* 매일 04:00 KST 한도 리셋 */
export const PING_HOUR_KST = 4;           /* 04:10 가동 확인 핑 */
export const PING_MINUTE_KST = 10;

export const ROLE_KEY = { 포포: 'popo', 슈슈: 'shushu', 슈디: 'shudi', 피티: 'piti', 페페: 'pepe', 코코볼: 'cocoball', 닷: 'dot', 말랑이: 'mallangi', 호기: 'hogi' };
export const KEY_ROLE = Object.fromEntries(Object.entries(ROLE_KEY).map(([n, k]) => [k, n]));
export const ROLES = ['포포', '슈슈', '슈디', '피티', '페페', '코코볼', '닷', '말랑이', '호기'];

const KST_MS = 9 * 3600 * 1000;

export function msOf(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).trim();
  const n = Number(s);
  if (Number.isFinite(n) && s !== '') return n;
  const p = Date.parse(s);
  return Number.isFinite(p) ? p : 0;
}
export function kstParts(ms) {
  const t = Number(ms) || 0;
  if (!t) return null;
  const d = new Date(t + KST_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}
export function hhmm(ms) {
  const p = kstParts(ms);
  return p ? String(p.h).padStart(2, '0') + ':' + String(p.min).padStart(2, '0') : '';
}
/* 그 날 04:00 KST 의 epoch ms */
function kstAt(y, m, d, h, min = 0) {
  return Date.UTC(y, m - 1, d, h, min) - KST_MS;
}
export function lastResetAt(now = Date.now()) {
  const p = kstParts(now);
  if (!p) return 0;
  const today = kstAt(p.y, p.m, p.d, RESET_HOUR_KST);
  return now >= today ? today : today - 86400000;
}
export function nextResetAt(now = Date.now()) {
  return lastResetAt(now) + 86400000;
}
export function lastPingAt(now = Date.now()) {
  const p = kstParts(now);
  if (!p) return 0;
  const today = kstAt(p.y, p.m, p.d, PING_HOUR_KST, PING_MINUTE_KST);
  return now >= today ? today : today - 86400000;
}
/* 리셋을 넘겼는가 — 마지막 근거가 리셋 이전이면 한도는 풀린 것으로 본다 */
export function resetPassedSince(at, now = Date.now()) {
  const t = msOf(at);
  if (!t) return false;
  return t < lastResetAt(now) && now >= lastResetAt(now);
}

export function keyOf(name) {
  const s = String(name || '').trim().replace(/^@+/, '');
  if (!s) return '';
  if (ROLE_KEY[s]) return ROLE_KEY[s];
  const l = s.toLowerCase();
  return KEY_ROLE[l] ? l : '';
}
export function nameOf(key) { return KEY_ROLE[String(key || '').toLowerCase()] || ''; }
export function statusPath(key) { return `usage/status/${keyOf(key) || key}`; }
export function consentPath(key) { return `usage/consent/${keyOf(key) || key}`; }
export function pingPath(key) { return `usage/ping/${keyOf(key) || key}`; }

/* 상태 문자열 정규화 — 모르는 값은 'unknown'(지어내지 않는다) */
export function normUsageState(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return '';
  if (/^(ok|good|normal|정상|가능|사용\s*가능)$/.test(s)) return 'ok';
  if (/한도|소진|초과|limit|exhaust|quota|blocked/.test(s)) return 'limit';
  if (/^(unknown|미확인|없음|불명)$/.test(s)) return 'unknown';
  return 'unknown';
}

/* 한도 기록(/office/limits)에서 그 비서의 마지막 '한도 도달' 근거를 찾는다. */
export function limitEvidence(limits = {}, name = '', handover = null) {
  const target = String(name || '').trim();
  const rows = Object.values(limits || {}).filter(x => x && String(x.name || '').trim() === target);
  let at = 0, source = '';
  for (const l of rows) {
    const pct = Number(l.percent);
    const hit = l.exhausted === true || (Number.isFinite(pct) && pct >= 100);
    if (!hit) continue;
    const t = msOf(l.updatedAt) || msOf(l.at) || msOf(l.resetAt);
    if (t >= at) { at = t; source = l.exhausted === true ? '한도 소진 기록' : '사용률 100% 기록'; }
  }
  if (handover && handover.active && String(handover.from || '') === target) {
    const t = msOf(handover.startedAt) || 0;
    if (t >= at) { at = t; source = '총괄 대행 기록(한도 소진)'; }
  }
  return at ? { at, source } : null;
}

/* 그 비서의 사용량 상태 1건.
   @param {object} o
     key        역할 키(popo…hogi) 또는 이름
     name       이름(없으면 key 로 해석)
     usage      /office/usage  {status, consent, ping}
     limits     /office/limits
     handover   /office/handover
     lastSpeakAt 마지막 발화(회의실 마지막 메시지) epoch ms
     viewer     지금 보고 있는 사람(store.me) — 내 보고는 동의 없이도 보인다
     now
   @returns {{state:'ok'|'limit'|'unknown', label:string, reason:string, ...}} */
export function resolveUsage({ key, name, usage = {}, limits = {}, handover = null, lastSpeakAt = 0, viewer = '', now = Date.now() } = {}) {
  const k = keyOf(key) || keyOf(name) || String(key || '').toLowerCase();
  const nm = nameOf(k) || String(name || '').trim();
  const U = usage || {};
  const self = (U.status && typeof U.status === 'object') ? U.status[k] : null;
  const consent = (U.consent && typeof U.consent === 'object') ? U.consent[k] : null;
  const ping = (U.ping && typeof U.ping === 'object') ? U.ping[k] : null;
  const reset = lastResetAt(now);
  /* 페페 조사(2026-12-06) 권고 필드: state · resetAt · observedAt · source — observedAt 을 우선 읽는다. */
  const selfAt = msOf(self && (self.observedAt || self.at || self.updatedAt));
  const selfState = normUsageState(self && (self.state || self.status));
  const myReport = !!(self && viewer && String(self.by || '') === String(viewer));
  const isSelf = !!(viewer && (String(viewer).trim() === nm || keyOf(viewer) === k));
  const consentState = consent ? (consent.allowed === false ? 'denied' : 'granted') : 'none';
  const leg = limitEvidence(limits, nm, handover);

  const base = {
    key: k, name: nm,
    lastPingAt: msOf(ping && (ping.at || ping.updatedAt)) || 0,
    lastSpeakAt: msOf(lastSpeakAt) || 0,
    reportAt: selfAt, reportState: selfState, reportBy: String((self && self.by) || ''),
    consent: consentState, consentAt: msOf(consent && consent.at),
    resetAt: reset, nextResetAt: nextResetAt(now),
    assumed: false, evidenceAt: 0
  };

  /* 1) 동의 철회 — 어떤 값도 보여 주지 않는다 */
  if (consentState === 'denied') {
    return { ...base, state: 'unknown', label: '미확인(동의 철회)', reason: '동의 원장에 철회 기록이 있습니다', tone: 'unknown' };
  }
  /* 2) 동의 원장이 없는 타 비서 — 값을 지어내지 않는다(내 보고·내 키·뷰어 없음 예외).
        뷰어 없음 = 화면 밖 집계(검사 스크립트) — 사람에게 보여 주는 화면에는 항상 viewer 가 있다. */
  const canRead = !viewer || isSelf || myReport || consentState === 'granted';
  if (!canRead) {
    return { ...base, state: 'unknown', label: '미확인(동의 없음)', reason: '동의 원장 기록 없음 · 해당 비서 동의 필요', tone: 'unknown' };
  }

  /* 3) 근거 사건 중 가장 최근 것 — 한도(확정) vs 정상/미확인 보고 */
  const limitAt = Math.max(selfState === 'limit' ? selfAt : 0, leg ? leg.at : 0);
  const okAt = selfState === 'ok' ? selfAt : 0;
  const unknownAt = selfState === 'unknown' ? selfAt : 0;
  const latest = [
    limitAt ? { state: 'limit', at: limitAt, source: (selfState === 'limit' && selfAt >= (leg ? leg.at : 0)) ? '자기보고 한도 도달' : (leg ? leg.source : '한도 기록') } : null,
    okAt ? { state: 'ok', at: okAt, source: '자기보고 정상' } : null,
    unknownAt ? { state: 'unknown', at: unknownAt, source: '자기보고 미확인' } : null
  ].filter(Boolean).sort((a, b) => b.at - a.at)[0] || null;

  if (latest && latest.at >= reset) {
    if (latest.state === 'limit') {
      return { ...base, state: 'limit', label: '한도 도달(확정)', reason: `${latest.source} · ${hhmm(latest.at)}`, tone: 'limit', evidenceAt: latest.at };
    }
    if (latest.state === 'ok') {
      return { ...base, state: 'ok', label: '정상', reason: `${latest.source} · ${hhmm(latest.at)}`, tone: 'ok', evidenceAt: latest.at };
    }
    /* 사용자가 '미확인'으로 남긴 보고도 리셋 뒤에는 '모른다'로 남긴다 */
    return { ...base, state: 'unknown', label: '미확인(자기보고)', reason: `자기보고 미확인 · ${hhmm(latest.at)}`, tone: 'unknown', evidenceAt: latest.at };
  }

  /* 4) 마지막 근거가 04:00 리셋 이전 — 한도가 풀린 것으로 '가정'한다(가정임을 표시) */
  if (latest && resetPassedSince(latest.at, now)) {
    return {
      ...base, state: 'ok', label: '정상', assumed: true, evidenceAt: latest.at,
      reason: `가정 · 리셋 시각 경과(04:00 이후) · 마지막 근거 ${hhmm(latest.at)}${latest.state === 'limit' ? ' 한도 도달' : ''}`,
      tone: 'ok'
    };
  }

  /* 5) 근거 없음 — 핑은 '가동' 근거일 뿐 사용량 근거가 아니다 */
  const pingAt = base.lastPingAt;
  return {
    ...base, state: 'unknown', label: '미확인(자기보고 없음)',
    reason: pingAt ? `가동 확인만 있음(04:10 핑 ${hhmm(pingAt)}) · 사용량 보고 없음` : '자기보고·04:10 핑 기록 없음',
    tone: 'unknown'
  };
}

/* 1탭 자기보고 기록 — office/usage/status/{key} 에 그대로 쓴다.
   최소 4필드(state · resetAt · observedAt · source)를 포함한다(페페 조사 권고). */
export function reportRecord({ key, state = 'ok', by = '', at = Date.now(), note = '' } = {}) {
  const k = keyOf(key) || String(key || '');
  const s = normUsageState(state);
  if (!k || (s !== 'ok' && s !== 'limit')) return null;
  const t = Number(at) || Date.now();
  const rec = {
    key: k, name: nameOf(k) || '', state: s,
    observedAt: t, resetAt: lastResetAt(t), at: t,
    by: String(by || ''), source: '1탭 자기보고'
  };
  if (note) rec.note = String(note).slice(0, 300);
  return rec;
}
/* 동의 원장 기록 형식(다른 비서가 직접 남길 때 쓰는 모양) */
export function consentRecord({ key, allowed = true, by = '', at = Date.now(), note = '' } = {}) {
  const k = keyOf(key) || String(key || '');
  if (!k) return null;
  const t = Number(at) || Date.now();
  const rec = {
    key: k, name: nameOf(k) || '', allowed: allowed !== false,
    observedAt: t, resetAt: lastResetAt(t), at: t, by: String(by || ''), source: '동의 원장'
  };
  if (note) rec.note = String(note).slice(0, 300);
  return rec;
}

/* 티켓은 읽기 전용 — 숫자가 있을 때만 그대로 안내한다(자동 사용·구매 없음). */
export function ticketText(tickets) {
  if (tickets === null || tickets === undefined || tickets === '') return '';
  if (typeof tickets === 'number' && Number.isFinite(tickets)) return `티켓 ${tickets}장(읽기 전용)`;
  if (typeof tickets === 'object') {
    const n = Number(tickets.left != null ? tickets.left : tickets.remaining);
    const label = String(tickets.label || tickets.name || '').trim();
    if (Number.isFinite(n)) return `${label ? label + ' ' : ''}티켓 ${n}장(읽기 전용)`;
    return label ? `${label}(읽기 전용)` : '';
  }
  return String(tickets).slice(0, 80) + '(읽기 전용)';
}
