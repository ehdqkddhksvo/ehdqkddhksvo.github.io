/* ─────────────────────────────────────────────────────────────
   hr/certificates.js — 근무표 엑셀(S열 보건증 만료일) → 인사 > 보건증 연동 (순수 함수)
   ─────────────────────────────────────────────────────────────
   v32 · 2026-12-08 대표 지시
   · 근무표 화면에서는 보건증을 따로 보여 주지 않고, 업로드한 근무표의 직원별 보건증 만료일을
     인사 > 보건증 탭으로 옮겨 자동 연동한다(/secure/hr/certificates).
   · 여러 주를 합칠 때 빈 만료일이 앞 주의 값을 덮어쓰지 않는다(가장 최근 '값이 있는' 주 기준).
   · 만료까지 30일 이하면 '만료 임박', 이미 지났으면 '재발급 필요'. 날짜가 없으면 '미등록'.
     날짜를 만들어 넣지 않는다.
   ───────────────────────────────────────────────────────────── */
import { certStatus } from './schedule-import.js';
import { isExcludedName } from './exclusions.js';

export const CERT_SOON_DAYS = 30;

/* 직원별 보건증 기록 — 주차 오름차순으로 훑어 '값이 있는 최신 주'를 남긴다. */
export function certificateRecords(weeks){
  const map = new Map();
  const sorted = [...(Array.isArray(weeks) ? weeks : [])]
    .filter(w => w && Array.isArray(w.rows))
    .sort((a, b) => String(a.week || '').localeCompare(String(b.week || '')));
  for (const w of sorted){
    for (const r of w.rows){
      if (!r || !r.name) continue;
      if (isExcludedName(r.name) || isExcludedName(r.section) || isExcludedName(r.role)) continue;   /* 제외 대상은 보건증에도 올리지 않는다 */
      const prev = map.get(r.name) || null;
      const expiry = String(r.certExpiry || '');
      const hasNew = !!expiry;
      map.set(r.name, {
        name: String(r.name),
        role: String(r.role || (prev && prev.role) || ''),
        section: String(r.section || (prev && prev.section) || '직원'),
        certExpiry: hasNew ? expiry : String((prev && prev.certExpiry) || ''),
        week: hasNew || !prev ? String(w.week || '') : prev.week
      });
    }
  }
  return [...map.values()];
}

/* 저장 키 — RTDB 키에 쓸 수 없는 문자(. $ # [ ] /)를 바꾼다. 이름은 화면에 그대로 쓴다. */
export function certKey(name){
  return String(name || '').trim().replace(/[.$#[\]/]/g, '_').slice(0, 60);
}

const TONE = { expired: 'expired', soon: 'soon', ok: 'ok', none: 'none' };
const BADGE = { expired: '재발급 필요', soon: '만료 임박', ok: '정상', none: '미등록' };

/* 보건증 탭 목록 — 상태·배지·남은 일수를 붙이고 재발급 필요 → 임박 → 미등록 → 정상 순으로 정렬한다. */
export function certWatch(records, todayKst){
  const list = (Array.isArray(records) ? records : []).map(r => {
    const cs = certStatus(r.certExpiry, todayKst);
    return {
      ...r,
      state: cs.state,
      days: cs.days,
      tone: TONE[cs.state] || 'none',
      badge: BADGE[cs.state] || '',
      detail: cs.state === 'expired' ? `${Math.abs(cs.days)}일 지남`
        : cs.state === 'soon' ? (cs.days === 0 ? '오늘 만료' : `${cs.days}일 남음`)
        : cs.state === 'none' ? '만료일 미등록' : ''
    };
  });
  const rank = x => x.state === 'expired' ? 0 : x.state === 'soon' ? 1 : x.state === 'none' ? 3 : 2;
  return list.sort((a, b) => rank(a) - rank(b)
    || (a.days == null ? 9999 : a.days) - (b.days == null ? 9999 : b.days)
    || a.name.localeCompare(b.name, 'ko'));
}

export function certSummary(list){
  const arr = Array.isArray(list) ? list : [];
  return {
    total: arr.length,
    expired: arr.filter(x => x.state === 'expired').length,
    soon: arr.filter(x => x.state === 'soon').length,
    none: arr.filter(x => x.state === 'none').length,
    ok: arr.filter(x => x.state === 'ok').length
  };
}

/* 상단 안내 문구 — 재발급이 필요한 사람 수를 먼저 말한다(없으면 조용한 안내). */
export function certNotice(list){
  const s = certSummary(list);
  if (!s.total) return { tone: '', text: '' };
  if (s.expired) {
    return { tone: 'bad', text: `재발급 필요 ${s.expired}명 · 만료 임박 ${s.soon}명 — 보건증을 재발급받고 근무표 S열(만료일)을 새 날짜로 올려 주세요.` };
  }
  if (s.soon) {
    return { tone: 'warn', text: `만료 임박 ${s.soon}명 — ${CERT_SOON_DAYS}일 안에 만료됩니다. 재발급 후 근무표 S열(만료일)을 새 날짜로 올려 주세요.` };
  }
  return { tone: 'ok', text: `만료 임박·재발급 필요 없음 · 직원 ${s.total}명 기준(${CERT_SOON_DAYS}일 이내 만료 확인)` };
}

/* /secure/hr/certificates 에 저장할 값 — 이름별 1건. */
export function certificatePayload(list, meta = {}){
  const out = {};
  for (const r of Array.isArray(list) ? list : []){
    if (!r || !r.name) continue;
    if (isExcludedName(r.name) || isExcludedName(r.section) || isExcludedName(r.role)) continue;   /* 부릉·장재희 등 제외 대상은 저장하지 않는다 */
    out[certKey(r.name)] = {
      name: r.name,
      role: r.role || '',
      section: r.section || '직원',
      certExpiry: r.certExpiry || '',
      week: r.week || '',
      state: r.state || '',
      updatedAt: meta.at || new Date().toISOString(),
      source: meta.source || 'hr-schedule'
    };
  }
  return out;
}

/* 저장된 /secure/hr/certificates 값을 읽어 목록으로 — 없으면 빈 배열. */
export function certificateList(val){
  if (!val || typeof val !== 'object') return [];
  const out = [];
  for (const [key, raw] of Object.entries(val)){
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name || key).trim();
    if (!name) continue;
    if (isExcludedName(name) || isExcludedName(raw.section) || isExcludedName(raw.role)) continue;   /* 과거 저장값의 제외 대상도 화면에 내보내지 않는다 */
    out.push({
      name, role: String(raw.role || ''), section: String(raw.section || '직원'),
      certExpiry: String(raw.certExpiry || ''), week: String(raw.week || '')
    });
  }
  return out;
}
