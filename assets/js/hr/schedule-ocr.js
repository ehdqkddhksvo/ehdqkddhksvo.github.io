/* ─────────────────────────────────────────────────────────────
   hr/schedule-ocr.js — 근무표 사진(이미지) OCR 결과 해석 (순수 함수 · DOM 없음)
   ─────────────────────────────────────────────────────────────
   v49 · 2026-12-16 대표님 지시(코코볼 #160·#175) — "근무표 사진 올리면 근무표로 만들어 줘"
   · OCR 엔진은 브라우저 안에서만 돈다(무료 Tesseract.js, hr/ocr-engine.js). 이 파일은
     엔진이 돌려준 글자(줄·낱말·상자·신뢰도)만 받아 근무표 구조로 바꾼다 — 네트워크·유료 API 없음.
   · 저장 형식은 기존 엑셀 가져오기와 같다(hr/schedule-import.js 의 days: 'HH:MM-HH:MM' 또는 '').
     그래서 OCR 결과도 mergeWeekUpload / buildEditedRecord 경로를 그대로 탄다(새 저장 형식 없음).
   · 읽는 형식은 국내 매장 근무표에서 흔한 네 가지를 함께 받는다:
       ① 요일 머리글 표(월 화 수 목 금 토 일 + 직원별 가로 줄)      — 상자(bbox)가 있으면 열 위치로 맞춘다
       ② 직원별 블록(이름 줄 아래 '월 09:00-18:00' 줄)              — 요일 접두어
       ③ 요일별 블록('월요일' 머리글 아래 '김민수 09:00~18:00')      — 머리글 전환
       ④ 한 줄에 이름 + 시각 여러 개                                — 읽은 순서(월요일부터)
   · 아직 대표님의 실제 근무표 사진이 없어 형식별 규칙을 넓게 두었다. 샘플이 오면
     PATTERN 아래 상수(휴무 낱말·시각 표기·머리글 낱말)만 보강하면 된다(docs/v49-hr-schedule-ocr.md).
   · 값을 지어내지 않는다: 확실하지 않은 칸은 비우고 경고를 남긴다(사람이 미리보기 표에서 고친다).
   ───────────────────────────────────────────────────────────── */
import { isExcludedName } from './exclusions.js';
import { normDate, splitName } from './schedule-import.js';
import { normalizeShiftValue, shiftSpan, weekHours, hoursOf, hoursLabel } from './schedule-edit.js';

export const DAY_CHARS = ['월', '화', '수', '목', '금', '토', '일'];
export const DAY_EN = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const OCR_LANGS = 'kor+eng';
/** 이보다 낮은 인식 신뢰도(0~100)는 미리보기에서 '확인 필요'로 표시한다 */
export const OCR_LOW_CONF = 70;
/** 미리보기 표에서 다룰 수 있는 최대 직원 줄 수(오인식 폭주 방지) */
export const OCR_MAX_ROWS = 60;
/** 완충 구간 — 근무일수 × 이 값(시간)까지만 표의 `시간` 열 값과 출퇴근 차이의 간격을 인정한다(하루 휴게 1시간) */
export const OCR_SHEET_BUFFER_H = 1;

/* ── 낱말 사전(샘플이 오면 여기만 보강한다) ── */
const OFF_EXACT = /^(휴무|휴무일|휴일|오프|쉼|비번|비|휴방|off|x|×|-|—|–|없음|미근무|미출근|결근)$/i;
const LEAVE_EXACT = /^(휴|휴가|연차|반차|오전반차|오후반차|반반차|월차|병가|생휴|대휴|특휴|공가)$/;
const NOGO_EXACT = /^(불가|근무불가|노출불가|안됨|no)$/i;
const SECTION_WORDS = /^(근무인원명단|근무표|스케줄|시간표|관리자|직원|csr|c\.?s\.?r\.?|신입|아르바이트|알바|파트|정직원|총인원|인원|합계|소계|총계|시간|비고|이름|성명|직원명|근무자)$/i;
const NOT_NAME = /(인건비|인원|합계|소계|총계|노동|labor|%)/i;
const ROLE_WORDS = /^(부사장|부점장|점장|사장|실장|매니저|팀장|파트장|슈퍼바이저|신입|알바|아르바이트|직원|사원|계약직|정직원)$/;

function pad2(n){ return String(n).padStart(2, '0'); }
function txt(v){ return String(v == null ? '' : v); }
function clean(v){ return txt(v).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim(); }

/* ── 1) 시각 ───────────────────────────────────────────────── */

/**
 * 한쪽 시각 표기 → 'HH:MM' | null
 *   09:00 · 9:00 · 9시 · 9시30분 · 0930 · 10.30 · 오후 6 · 오후6시30분
 *   오전/오후가 붙으면 24시간으로 바꾼다(오후 6 → 18:00, 오전 12 → 00:00).
 */
export function parseClock(raw){
  let s = txt(raw).replace(/\s+/g, '');
  if (!s) return null;
  let meridiem = '';
  const am = /^(오전|오후|am|pm)/i.exec(s);
  if (am){ meridiem = am[1].toLowerCase(); s = s.slice(am[0].length); }
  const pmTail = /(오전|오후|am|pm)$/i.exec(s);
  if (pmTail){
    if (!meridiem) meridiem = pmTail[1].toLowerCase();
    s = s.slice(0, pmTail.index);
  }
  s = s.replace(/시/g, '').replace(/분/g, '');
  if (/[^\d:.]/.test(s)) return null;                    /* 한글·문자가 섞였으면 시각이 아니다 */
  if (!s) return null;
  /* 구분자 없는 네 자리·세 자리(0930 · 930)는 뒤 두 자리가 분 */
  let m = /^(\d{1,2})[:.](\d{1,2})$/.exec(s);
  if (!m && /^\d{3,4}$/.test(s)) m = [s, s.slice(0, s.length - 2), s.slice(-2)];
  if (!m) m = /^(\d{1,2})(?::(\d{1,2}))?/.exec(s);
  if (!m) return null;
  let h = Number(m[1]);
  let mi = m[2] != null ? Number(m[2]) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(mi) || mi > 59) return null;
  const pm = meridiem === '오후' || meridiem === 'pm';
  const nam = meridiem === '오전' || meridiem === 'am';
  if (pm && h < 12) h += 12;
  if (nam && h === 12) h = 0;
  if (h > 24) return null;
  return pad2(h) + ':' + pad2(mi);
}

/**
 * 근무 시각 범위 → {in:'HH:MM', out:'HH:MM'} | {in, out:''} | null
 *   09:00~18:00 · 9-18 · 0930~1830 · 10.30-22.00 · 9시~18시 · 오전 9시~오후 6시 · 09:00(출근만)
 *   '휴게 1시간' 같은 길이 표기는 시각으로 읽지 않는다(null).
 */
export function parseTimeRange(raw){
  const text = clean(raw);
  if (!text) return null;
  if (/시간/.test(text) && !/[:시.]/.test(text)) return null;          /* '1시간' 은 시각이 아니다 */
  if (/^\d{4}\s*[.\-/]\s*\d{1,2}/.test(text)) return null;              /* 2026.12.14 같은 날짜는 시각이 아니다 */
  const parts = text.split(/\s*[-~–—〜]\s*/).map(x => x.trim()).filter(Boolean);
  /* 날짜 범위(12.14~12.20)는 시각이 아니다 — 월·일이 모두 그럴듯할 때만 */
  const dm = /^(\d{1,2})[./](\d{1,2})[-~–—〜](\d{1,2})[./](\d{1,2})$/.exec(text.replace(/\s+/g, ''));
  if (dm){
    const n = dm.slice(1).map(Number);
    if (n[0] >= 1 && n[0] <= 12 && n[1] >= 1 && n[1] <= 31 && n[2] >= 1 && n[2] <= 12 && n[3] >= 1 && n[3] <= 31) return null;
  }
  if (parts.length === 2){
    const a = parseClock(parts[0]);
    const b = parseClock(parts[1]);
    if (a && b) return { in: a, out: b };
  }
  /* 구분자가 글자로 깨져도(09:00™18:00 · 09:00718:00 · 09:00™18:06-F) 시각 두 개를 순서대로 읽는다 */
  const clocks = [];
  const re = /(\d{1,2})[:.](\d{2})/g;
  let m;
  while ((m = re.exec(text)) && clocks.length < 2){
    const c = parseClock(m[0]);
    if (c) clocks.push(c);
  }
  if (clocks.length === 2) return { in: clocks[0], out: clocks[1] };
  if (clocks.length === 1) return { in: clocks[0], out: '' };
  if (parts.length === 1){
    const a = parseClock(parts[0]);                  /* '9' · '0930' 처럼 시각 하나 */
    if (a) return { in: a, out: '' };
  }
  return null;
}

/* ── 2) 휴무·연차·불가 표시 ───────────────────────────────── */

/**
 * 칸 글자 → 저장 형식 값
 *   근무 시각          → 'HH:MM-HH:MM' (퇴근이 없으면 'HH:MM-')
 *   휴무·오프·X        → ''            (엑셀 가져오기와 같은 '근무 없음')
 *   휴·연차·반차       → 'R'           (근무표 수정의 '휴')
 *   불가               → 'G'           (근무표 수정의 '불가')
 *   읽지 못한 글자     → null
 */
export function parseDayMark(raw){
  const s = clean(raw).replace(/\s+/g, '');
  if (!s) return '';
  if (NOGO_EXACT.test(s)) return 'G';
  if (LEAVE_EXACT.test(s)) return 'R';
  if (OFF_EXACT.test(s)) return '';
  if (/반차|연차|휴가/.test(s) && s.length <= 6) return 'R';
  if (/불가/.test(s) && s.length <= 6) return 'G';
  if (/^[·.\-—–_/]+$/.test(s)) return '';
  return null;
}

/** 칸 하나 → { value, kind, in, out, raw } (kind: empty|work|off|leave|nogo|unknown) */
export function parseDayValue(raw){
  const text = clean(raw);
  if (!text) return { value: '', kind: 'empty', in: '', out: '', raw: '' };
  const range = parseTimeRange(text);
  if (range){
    return {
      value: range.out ? range.in + '-' + range.out : range.in + '-',
      kind: 'work', in: range.in, out: range.out, raw: text
    };
  }
  const mark = parseDayMark(text);
  if (mark === 'R') return { value: 'R', kind: 'leave', in: '', out: '', raw: text };
  if (mark === 'G') return { value: 'G', kind: 'nogo', in: '', out: '', raw: text };
  if (mark === '') return { value: '', kind: 'off', in: '', out: '', raw: text };
  return { value: '', kind: 'unknown', in: '', out: '', raw: text };
}

/* ── 3) 이름 ───────────────────────────────────────────────── */

/** 직원 이름으로 볼 수 있는가 — 한글 2~5자 또는 영문 2자 이상(직함·괄호는 뺀 뒤) */
export function looksLikeName(raw){
  const s = clean(raw).replace(/\s+/g, '');
  if (!s || s.length > 12) return false;
  if (SECTION_WORDS.test(s) || NOT_NAME.test(s)) return false;
  if (isExcludedName(s)) return false;
  if (parseDayMark(s) !== null) return false;      /* 휴무·연차·불가·X 같은 근무 표시는 이름이 아니다 */
  if (!/[가-힣A-Za-z]/.test(s)) return false;
  if (/^\d+$/.test(s)) return false;
  if (ROLE_WORDS.test(s)) return false;
  if (/^[가-힣]{2,5}$/.test(s)) return true;
  if (/^[A-Za-z][A-Za-z.]{1,11}$/.test(s)) return true;
  return false;
}

/** '김민수 점장' → {name:'김민수', role:'점장'} (직함 낱말은 기존 규칙을 그대로 쓴다) */
export function employeeName(raw){
  const s = clean(raw).replace(/[()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return { name: '', role: '' };
  const parts = s.split(' ');
  const head = parts.find(p => looksLikeName(p));
  if (!head){
    const sp = splitName(s);
    return { name: looksLikeName(sp.name) ? sp.name : '', role: sp.role || '' };
  }
  const rest = parts.filter(p => p !== head).join(' ');
  const role = rest ? (ROLE_WORDS.test(rest.replace(/\s+/g, '')) ? rest.replace(/\s+/g, '') : (splitName(rest).role || '')) : '';
  return { name: head.replace(/[()[\]{}]/g, ''), role };
}

/* ── 3-1) 표(격자)에서 읽은 칸 해석 ───────────────────────────
   2026-12-16 대표님 실제 도미노 주간 근무표(942×648)를 실측하며 추가했다.
   이 양식은 요일마다 [출근 | 퇴근] 두 칸이고, 칸 안에는 '11' · '10.5' 처럼 시각이 아니라
   소수 시간만 적혀 있다(10.5 → 10:30). 휴무 칸은 글자 없이 색만 칠해져 있고, 오른쪽에
   시간 합계와 보건증 만료일(27.08.24)이 따로 있다. 그래서 한 칸씩 따로 읽는다. */

/**
 * 칸 하나의 숫자 → 'HH:MM' | ''
 *   '11' → 11:00 · '10.5' → 10:30 · '10,5' → 10:30 · '21.25' → 21:15
 *   OCR 이 점을 놓친 '105' → 10:30 · '215' → 21:30 (끝자리가 0·5 일 때)
 *   '1030' → 10:30 · '930' → 09:30
 *   글자가 섞였으면(1O · 2O 등) 지어내지 않고 '' — 미리보기에서 사람이 고친다.
 */
export function parseHourCell(raw){
  const text = clean(raw);
  if (!text) return '';
  if (/[A-Za-z가-힣]/.test(text.replace(/^(am|pm)/i, ''))) return '';
  const s = text.replace(/[^\d.,:;]/g, '').replace(/[,;:]/g, '.').replace(/\.+$/, '');
  if (!s) return '';
  let h = 0, mi = 0;
  const dec = /^(\d{1,2})\.(\d{1,2})$/.exec(s);
  if (dec){
    h = Number(dec[1]);
    mi = Math.round(Number('0.' + dec[2]) * 60);
  } else if (/^\d+$/.test(s)){
    if (s.length >= 4) { h = Number(s.slice(0, s.length - 2)); mi = Number(s.slice(-2)); }
    else if (s.length === 3){
      h = Number(s.slice(0, 2));
      mi = /[05]$/.test(s) ? Number(s.slice(-1)) * 6 : Number(s.slice(1));
      if (mi > 59 || h > 24){ h = Number(s.slice(0, 1)); mi = Number(s.slice(1)); }
    } else { h = Number(s); mi = 0; }
  } else return '';
  if (!Number.isFinite(h) || !Number.isFinite(mi) || mi > 59 || h > 24) return '';
  return pad2(h) + ':' + pad2(mi);
}

/** 근로기준법 휴게시간(분) — 근무표의 '시간' 열이 출근–퇴근 차이에서 빼는 값 */
export function breakMinutesOf(minutes){
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n >= 480) return 60;
  if (n >= 240) return 30;
  return 0;
}

/** 하루 값 → 휴게를 뺀 실근무 시간(시간 단위) */
export function paidHoursOf(day){
  const span = shiftSpan(day);
  if (!span) return 0;
  return hoursOf(Math.max(0, span.minutes - breakMinutesOf(span.minutes)));
}

/**
 * 표의 `시간` 열 값과 출퇴근 차이 합이 얼마나 벌어질 때까지 표 값을 믿을지(시간 단위).
 *   하루 휴게를 1시간까지 더 뺀 날이면 표 값이 더 작은 것이 정상이라 `근무일수 × 1.0h` 까지는 표 값을 쓴다.
 *   예) 최예은 35.5h(계산 39h · 5일 · 차 3.5h) · 안현은 45h(계산 47.5h · 차 2.5h) → 표 값.
 *   그보다 벌어지면(42h ↔ 47.5h 처럼 한 글자 오인식) 폐기하고 출퇴근 차이로 계산한다.
 *   완충 구간의 줄은 `sheetBuffered` 로 표시해 미리보기에서 `표`+`확인` 으로 사람이 꼭 보게 한다.
 */
export function sheetBufferLimit(workDays){
  const d = Math.max(0, Number(workDays) || 0);
  return Math.round(d * OCR_SHEET_BUFFER_H * 10) / 10;
}

/**
 * 줄의 주 저장 시간 — 2026-12-16 대표님 확정 기준
 *   표의 `시간` 열(휴게 차감 실근무)이 읽혀 교차 검증을 통과했으면 그 값을 그대로 저장한다(예: 최예은 35.5h).
 *   그 값을 읽지 못했거나(오인식·누락) 폐기한 줄은 기존처럼 출퇴근 차이 합으로 계산한다(경고 유지).
 */
export function rowHoursOf(row){
  if (!row) return 0;
  const sheet = row.sheetHours == null ? null : Number(row.sheetHours);
  if (sheet != null && Number.isFinite(sheet) && rowHasWork(row)) return sheet;
  return weekHours(row.days || []);
}

/** 보건증 만료일 칸(27.08.24 · 27.1.8 · 2027-08-24 · 27/.05.29) → 'YYYY-MM-DD' | '' */
export function certExpiryOf(raw){
  const text = clean(raw);
  if (!text) return '';
  /* OCR 이 점 옆에 '/'·','·'|' 를 덧붙이는 일이 흔하다 — 숫자가 아닌 글자는 모두 구분자로 본다 */
  const s = text.replace(/[^\d]+/g, '.').replace(/^\.+|\.+$/g, '');
  const m = /^(\d{2,4})\.(\d{1,2})\.(\d{1,2})$/.exec(s);
  if (!m) return '';
  return normDate(`${m[1]}.${m[2]}.${m[3]}`);
}

/* 요일 이름 → 0~6 (영문 머리글 Mon·Tue… 와 한글 월·화…, OCR 이 한 글자 틀려도 받는다) */
function dayIndexOfText(raw){
  const s = clean(raw).replace(/\s+/g, '');
  if (!s) return -1;
  const k = s.charAt(0);
  const kr = DAY_CHARS.indexOf(k);
  if (kr >= 0) return kr;
  const en = DAY_EN.findIndex(p => s.toLowerCase().startsWith(p));
  if (en >= 0) return en;
  /* 한 글자 오인식 흔한 것 — Wod·Wea(Wed), Fa·Fn(Fri), Sar(Sat), Sun·5un(Sun) */
  const low = s.toLowerCase();
  if (/^(w[oae]d|we[da])/.test(low)) return 2;
  if (/^(th[uo]|tbu)/.test(low)) return 3;
  if (/^(f[rni1][a-z]?|fr)/.test(low)) return 4;
  if (/^(sa[tr]|5at)/.test(low)) return 5;
  if (/^(su[no]|5un)/.test(low)) return 6;
  if (/^(mo[no])/.test(low)) return 0;
  if (/^(tu[e]?[s]?)/.test(low)) return 1;
  return -1;
}

/** 출근/퇴근 칸 글자 → 'in' | 'out' | '' */
function ioOfText(raw){
  const s = clean(raw).replace(/\s+/g, '');
  if (!s) return '';
  if (/^[출츌추촐줄]/.test(s) && /근/.test(s)) return 'in';
  if (/^[퇴퇸톼퇀토돠]/.test(s) && /근/.test(s)) return 'out';
  if (/^in/i.test(s)) return 'in';
  if (/^out/i.test(s)) return 'out';
  return '';
}

/* 직원 줄로 읽으면 안 되는 줄 — 인원·인건비·포장비율·업무 안내 */
const TABLE_SKIP_LABEL = /(인원|인건비|포장|업무|행사|합계|소계|총계|비율|노동|labor|%|명단|구분)/i;

/* ── 이름 한 글자 오인식 보정 ─────────────────────────────────
   실측(2026-12-16): '이수정'→'미수정', '안현은'→'만현은' — 작은 글씨에서 초성 ㅇ 이 ㅁ 으로 읽힌다.
   기존 근무표·명단에 있는 이름과 "비슷한 정도"를 계산해 가장 가까운 하나로만 고친다.
   단순 편집거리로는 '미수진'이 '이수진'과 '최수진' 둘 다에 한 글자 차이라 고칠 수 없었다 —
   한글을 초성·중성·종성으로 나눠 흔한 혼동(ㅁ↔ㅇ)에 낮은 비용을 준다. */
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JAMO_CONFUSED = new Set(['ㅁㅇ', 'ㅇㅁ', 'ㄱㅋ', 'ㅋㄱ', 'ㄷㄹ', 'ㄹㄷ', 'ㅂㅁ', 'ㅁㅂ', 'ㅅㅇ', 'ㅇㅅ',
  'ㅈㅊ', 'ㅊㅈ', 'ㄴㄹ', 'ㄹㄴ', 'ㅐㅔ', 'ㅔㅐ', 'ㅗㅜ', 'ㅜㅗ', 'ㅓㅣ', 'ㅣㅓ']);

function syllableCost(a, b){
  if (a === b) return 0;
  const ca = a.charCodeAt(0), cb = b.charCodeAt(0);
  if (!(ca >= 0xAC00 && ca <= 0xD7A3) || !(cb >= 0xAC00 && cb <= 0xD7A3)) return 0.6;
  const da = ca - 0xAC00, db = cb - 0xAC00;
  const ai = Math.floor(da / 588), bi = Math.floor(db / 588);
  const am = Math.floor((da % 588) / 28), bm = Math.floor((db % 588) / 28);
  const af = da % 28, bf = db % 28;
  const jamo = (x, y) => (x === y ? 0 : (JAMO_CONFUSED.has(x + y) ? 0.25 : 0.6));
  return jamo(CHO[ai], CHO[bi]) + jamo(JUNG[am], JUNG[bm]) + (af === bf ? 0 : 0.5);
}

/** 두 이름이 얼마나 닮았는가 — 작을수록 비슷하다(0.8 이하면 같은 사람으로 본다) */
export function nameSimilarityCost(a, b){
  const x = clean(a), y = clean(b);
  if (!x || !y) return 9;
  if (x === y) return 0;
  if (x.length !== y.length) return 1.5 + Math.abs(x.length - y.length);
  let cost = 0;
  for (let i = 0; i < x.length; i++) cost += syllableCost(x[i], y[i]);
  return Math.round(cost * 100) / 100;
}

/** 이름 보정 — 명단에서 가장 비슷한 이름 하나만 채택(공동 1위면 고치지 않는다) */
export function correctNameWithList(name, known){
  const s = clean(name);
  const list = [...new Set((Array.isArray(known) ? known : []).map(v => clean(v)).filter(Boolean))];
  if (!s || !list.length || list.includes(s)) return '';
  const scored = list.map(k => ({ k, cost: nameSimilarityCost(s, k) })).filter(x => x.cost <= 0.8);
  if (!scored.length) return '';
  scored.sort((a, b) => a.cost - b.cost);
  if (scored.length > 1 && scored[1].cost === scored[0].cost) return '';
  return scored[0].k;
}

/* 직함으로 구분 추정 — 사장·부점장은 구분 칸이 잘려도 알 수 있다 */
function sectionFromRole(role){
  const s = clean(role);
  if (/사장|대표/.test(s)) return '대표';
  if (/부점장|점장|실장|매니저|팀장/.test(s)) return '관리자';
  return '직원';
}

/* 시간 열 숫자를 한 글자 잘못 읽었는지 — '47.5' ↔ '41.5' 처럼 흔한 혼동만 본다 */
const DIGIT_CONFUSION = new Set(['0-8', '1-7', '3-8', '5-6', '6-8', '2-7', '1-4']);
export function confusableHours(a, b){
  const x = Number(a), y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const sx = x.toFixed(1), sy = y.toFixed(1);
  if (sx.length !== sy.length) return false;
  let at = -1;
  for (let i = 0; i < sx.length; i++){
    if (sx[i] === sy[i]) continue;
    if (at >= 0) return false;
    at = i;
  }
  if (at < 0) return false;
  const pair = [sx[at], sy[at]].sort().join('-');
  return DIGIT_CONFUSION.has(pair);
}

/**
 * 표 격자에서 읽은 칸들 → 근무표 행 (parseTableCells 의 본체, 순수 함수)
 *   input: { grid, cells:[{band,kind,day,io,col,text,conf}], text }
 *   cells 의 밴드는 위에서 아래 순서 그대로다.
 */
export function parseTableCells(input, opts = {}){
  const grid = (input && input.grid) || null;
  const cells = (input && Array.isArray(input.cells) ? input.cells : []).filter(Boolean);
  const warnings = [];
  const skipped = [];
  if (!grid || !grid.ok || !cells.length){
    return { rows: [], warnings: ['표 칸을 읽지 못했습니다'], errors: ['근무표 표를 찾지 못했습니다'], skipped: [], format: '표 격자', week: '' };
  }
  const dayCount = Array.isArray(grid.days) ? grid.days.length : 0;
  const byBand = new Map();
  for (const c of cells){
    const b = Number(c.band);
    if (!Number.isFinite(b) || b < 0) continue;
    if (!byBand.has(b)) byBand.set(b, []);
    byBand.get(b).push(c);
  }
  const bandIndexes = [...byBand.keys()].sort((a, b) => a - b);

  /* ① 첫머리: 요일 머리글 줄과 출근/퇴근 줄, 그리고 시간·보건증 열 찾기 */
  let dayOrder = null;            /* 블록번호 → 요일(0~6) */
  let ioOrder = { in: 'in', out: 'out' };
  let timeCol = 0, certCol = 1;
  let timeColFound = false;       /* 머리글에서 `시간` 열을 실제로 찾았는지 */
  let section = '';
  const headerBands = new Map();  /* band → { label, days, io } */
  for (const bi of bandIndexes){
    const list = byBand.get(bi);
    const dayCells = list.filter(c => c.kind === 'day');
    const known = new Map();
    for (const c of dayCells){
      const d = dayIndexOfText(c.text);
      if (d >= 0 && !known.has(c.day)) known.set(Number(c.day), d);
    }
    const ioCells = dayCells.filter(c => ioOfText(c.text));
    const colTexts = list.filter(c => c.kind === 'col').map(c => clean(c.text));
    const label = clean((list.find(c => c.kind === 'label') || {}).text);
    const isDayHeader = known.size >= 3;
    const isIoHeader = ioCells.length >= 3;
    if (!isDayHeader && !isIoHeader) continue;
    headerBands.set(bi, { label, days: isDayHeader, io: isIoHeader });
    if (isDayHeader){
      dayOrder = assignDayOrder(known, dayCount);
      if (SECTION_WORDS.test(label.replace(/\s+/g, '')) || /^(대표|직원|관리자|c\.?s\.?r\.?|신입|아르바이트|알바)$/i.test(label.replace(/\s+/g, ''))) section = sectionOf(label);
    }
    if (isIoHeader){
      const first = {};
      for (const c of ioCells){ if (!first[c.day]) first[c.day] = []; first[c.day].push(c); }
      const sample = Object.values(first)[0] || [];
      const left = sample.find(c => c.io === 'in');
      const right = sample.find(c => c.io === 'out');
      const lw = left ? ioOfText(left.text) : '';
      const rw = right ? ioOfText(right.text) : '';
      if (lw && rw) ioOrder = { in: lw, out: rw };   /* 머리글이 뒤집혀 있으면 따라간다 */
    }
    /* 열 이름 — 시간 / 보건증 */
    colTexts.forEach((t, ci) => {
      if (/시간|합계|시간수/.test(t)){ timeCol = ci; timeColFound = true; }
      if (/보건|만료|증/.test(t)) certCol = ci;
    });
  }
  if (!dayOrder && dayCount){
    dayOrder = Array.from({ length: dayCount }, (_, i) => i);
    warnings.push('요일 머리글을 읽지 못해 왼쪽부터 월~일로 보았습니다 — 미리보기에서 요일을 확인해 주세요');
  }

  /* ② 직원 줄 읽기 */
  const rows = [];
  for (const bi of bandIndexes){
    if (headerBands.has(bi)) continue;
    const list = byBand.get(bi);
    const label = clean((list.find(c => c.kind === 'label') || {}).text);
    const dayCells = list.filter(c => c.kind === 'day');
    if (!dayCells.length) continue;                      /* 병합된 안내 줄 */
    const flat = label.replace(/\s+/g, '');
    if (!flat) continue;
    if (TABLE_SKIP_LABEL.test(flat)){ skipped.push({ name: label.slice(0, 20), why: '집계·안내 줄' }); continue; }
    const { name: rawName, role } = employeeName(label);
    let name = rawName;
    if (!name){ skipped.push({ name: label.slice(0, 20), why: '이름을 읽지 못한 줄' }); continue; }
    const fixed = correctNameWithList(name, opts.knownNames);
    if (fixed){ warnings.push(`이름 보정: ${name} → ${fixed} (기존 근무표 이름과 한 글자 차이)`); name = fixed; }
    const row = emptyRow(name, role, null);
    row.section = section || sectionFromRole(role);
    const confs = [];
    for (let block = 0; block < dayCount; block++){
      const day = dayOrder[block] != null ? dayOrder[block] : block;
      if (day < 0 || day > 6) continue;
      const inCell = dayCells.find(c => Number(c.day) === block && c.io === ioOrder.in);
      const outCell = dayCells.find(c => Number(c.day) === block && c.io === ioOrder.out);
      const inText = clean(inCell && inCell.text);
      const outText = clean(outCell && outCell.text);
      if (!inText && !outText) continue;                 /* 색칠 휴무 칸 */
      let inClock = parseHourCell(inText);
      let outClock = parseHourCell(outText);
      if (!inClock && !outClock){
        const mark = parseDayMark(inText || outText);
        if (mark === 'R' || mark === 'G'){ row.days[day] = mark; continue; }
        row.warnings.push(`${DAY_CHARS[day]} 읽지 못함: ${(inText || '') + (outText ? ' ' + outText : '')}`.slice(0, 24));
        continue;
      }
      if (inClock && !outClock) row.warnings.push(`${DAY_CHARS[day]} 퇴근을 읽지 못했습니다`);
      if (!inClock && outClock) row.warnings.push(`${DAY_CHARS[day]} 출근을 읽지 못했습니다`);
      const value = inClock ? (outClock ? inClock + '-' + outClock : inClock + '-') : '';
      if (value){
        row.days[day] = value;
        if (inClock && outClock && !shiftSpan(value)) row.warnings.push(`${DAY_CHARS[day]} 시각이 뒤집혔습니다(${value})`);
      }
      for (const c of [inCell, outCell]) if (c && Number.isFinite(Number(c.conf))) confs.push(Number(c.conf));
    }
    row.conf = confs.length ? Math.min(...confs) : null;
    /* 시간 열 — 출근–퇴근 차이에서 휴게를 뺀 값과 맞는지 본다(교차 검증) */
    const timeCell = list.find(c => c.kind === 'col' && Number(c.col) === timeCol);
    const sheetRaw = clean(timeCell && timeCell.text).replace(/[^\d.]/g, '');
    const sheetHours = sheetRaw && /^\d+(\.\d+)?$/.test(sheetRaw) ? Number(sheetRaw) : null;
    if (sheetHours != null) row.sheetHours = sheetHours;
    const certCell = list.find(c => c.kind === 'col' && Number(c.col) === certCol);
    const cert = certExpiryOf(certCell && certCell.text);
    if (cert) row.certExpiry = cert;
    if (sheetHours != null && rowHasWork(row)){
      const paid = Math.round(row.days.reduce((s, v) => s + paidHoursOf(v), 0) * 10) / 10;
      if (Math.abs(paid - sheetHours) > 0.05){
        const workDays = row.days.filter(Boolean).length;
        if (confusableHours(paid, sheetHours)){
          /* 시간 열을 한 글자 잘못 읽은 경우 — 근무 칸은 서로 맞으므로 합계 값만 버린다 */
          warnings.push(`${name} 표 시간 ${hoursLabel(sheetHours)}h 는 읽은 근무(${hoursLabel(paid)}h)와 한 글자 차이 — 시간 열을 잘못 읽은 것으로 보고 그 값은 쓰지 않고 출퇴근 차이로 계산했습니다`);
          row.sheetHours = null;
          row.sheetDiscarded = true;
        } else if (Math.abs(paid - sheetHours) > sheetBufferLimit(workDays)){
          /* 휴게를 빼도 이만큼 벌어질 수 없다 — 시간 열 오인식으로 보고 값만 버린다 */
          warnings.push(`${name} 표 시간 ${hoursLabel(sheetHours)}h 는 근무 ${workDays}일과 맞지 않아 시간 열을 잘못 읽은 것으로 보았습니다 — 그 값은 쓰지 않고 출퇴근 차이로 계산했습니다`);
          row.sheetHours = null;
          row.sheetDiscarded = true;
        } else {
          /* 하루 휴게를 더 길게 적은 날뿐 — 표 값을 저장하되 사람이 꼭 확인하도록 `확인` 표시를 남긴다 */
          row.warnings.push(`표 시간 ${hoursLabel(sheetHours)}h 를 저장 시간으로 씁니다(계산 ${hoursLabel(paid)}h) — 반영 전에 확인해 주세요`);
          row.sheetDiff = Math.round((paid - sheetHours) * 10) / 10;
          row.sheetBuffered = true;
        }
      }
    }
    if (!rowHasWork(row) && !row.days.some(v => v === 'R' || v === 'G')){
      skipped.push({ name, why: '근무·휴무 표시가 없는 줄' });
      continue;
    }
    rows.push(row);
  }
  /* 시간 열이 있는 표인지 — 머리글(`시간`·`합계`)이 안 읽혀도 다른 줄에서 시간 값이 읽혔으면 있는 표다.
     있는 표인데 이 줄만 값을 읽지 못했으면(빈 칸·비숫자) 계산 폴백으로 표시하고 경고를 남긴다(P2-1). */
  const timeColSeen = timeColFound || rows.some(r => r.sheetHours != null);
  if (timeColSeen){
    for (const row of rows){
      if (!rowHasWork(row) || row.sheetHours != null || row.sheetDiscarded) continue;
      row.sheetDiscarded = true;
      /* 저장될 값(출퇴근 차이 합)을 그대로 적는다 — 교차 검증용 휴게 차감 값과 섞이지 않게 */
      warnings.push(`${row.name} 표 시간 열을 읽지 못해 출퇴근 차이(${hoursLabel(weekHours(row.days))}h)로 계산했습니다`);
    }
  } else if (rows.some(rowHasWork)){
    warnings.push('표에서 `시간` 열(휴게 차감)을 찾지 못해 주 실근무 시간을 출퇴근 차이로 계산합니다(휴게 차감 전) — 표에 그 열이 있으면 다시 인식해 주세요');
  }
  const ctx = { text: txt(input && input.text), lines: [], weekInfo: opts.week ? { week: opts.week, weekEnd: opts.weekEnd || isoAdd(opts.week, 6), guessed: false, source: '직접 지정', warning: '' } : null, format: '표 격자(칸별 인식)', engine: opts.engine || '' };
  const result = packResult(ctx, rows, warnings, skipped);
  return result;
}

/* 머리글에서 읽은 이름표 → 구분(대표·직원·C.S.R) */
function sectionOf(label){
  const s = clean(label).replace(/\s+/g, '');
  if (/^대표/.test(s)) return '대표';
  if (/^(c\.?s\.?r\.?|씨에스알)/i.test(s)) return 'C.S.R';
  if (/^(관리자|점주|사장)/.test(s)) return '관리자';
  if (/^(신입)/.test(s)) return '신입';
  return '직원';
}

/* 인식한 요일 이름들 → 블록번호별 요일 (빈 블록은 이웃에서 이어 붙인다) */
function assignDayOrder(known, dayCount){
  const order = Array.from({ length: dayCount }, () => -1);
  for (const [block, day] of known){
    if (block >= 0 && block < dayCount) order[block] = day;
  }
  for (let i = 0; i < dayCount; i++){
    if (order[i] >= 0) continue;
    /* 앞에서부터 가장 가까운 확정 블록에 간격만큼 더해 본다 */
    for (let k = i - 1; k >= 0; k--){
      if (order[k] >= 0){ order[i] = order[k] + (i - k); break; }
    }
    if (order[i] >= 0) continue;
    for (let k = i + 1; k < dayCount; k++){
      if (order[k] >= 0){ order[i] = order[k] - (k - i); break; }
    }
    if (order[i] < 0) order[i] = i;
  }
  /* 0~6 밖으로 밀린 값은 순서대로 다시 매긴다 */
  if (order.some(d => d < 0 || d > 6)){
    return Array.from({ length: dayCount }, (_, i) => Math.min(6, Math.max(0, i)));
  }
  return order;
}

/* ── 4) 주차(날짜) ─────────────────────────────────────────── */

/* 'DATE : 2026 12 14 ~ 12 20' — 도미노 주간 근무표는 날짜를 띄어 쓴다(2026-12-16 실측)
   OCR 이 'DATE : [' 처럼 군더더기를 넣어도 읽는다. */
function spacedWeekRange(text){
  const m = /(?:date|날짜|기간|주간)\s*[:：]?[^\d]{0,4}(\d{4})\s+(\d{1,2})\s+(\d{1,2})(?:\s*[-~–—〜]\s*(?:(\d{4})\s+)?(\d{1,2})\s+(\d{1,2}))?/i.exec(text);
  if (!m) return null;
  const start = normDate(`${m[1]}-${m[2]}-${m[3]}`);
  if (!start) return null;
  const end = m[5] ? normDate(`${m[4] || m[1]}-${m[5]}-${m[6]}`) : '';
  return { start, end };
}

function mondayOf(dateStr){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function isoAdd(dateStr, days){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
}
function todayOf(){
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
}

/**
 * 사진 속 날짜 → { week, weekEnd, guessed, source, warning }
 *   2026.12.15 / 2026-12-15 / 12/15 / 12월 15일 / 12.15.(화) / 2026.12.15~12.21
 * 주 시작일이 월요일이 아니면 그 주 월요일로 맞추고 경고를 남긴다. 날짜를 못 찾으면
 * 이번 주 월요일로 두되 guessed=true 로 표시한다(미리보기에서 주차를 직접 고칠 수 있다).
 */
export function weekFromOcrText(input, opts = {}){
  const text = typeof input === 'string' ? input : txt(input && (input.text || input));
  const today = opts.today || todayOf();
  const year = Number(today.slice(0, 4));
  let found = '';
  let source = '';
  /* ① 띄어 쓴 기간 표기(도미노 양식) — 'DATE : 2026 12 14 ~ 12 20' */
  const spaced = spacedWeekRange(text);
  if (spaced){
    found = spaced.start;
    source = '띄어 쓴 날짜';
    const wk = mondayOf(found);
    const weekEnd = spaced.end && spaced.end > wk && spaced.end <= isoAdd(wk, 13) ? spaced.end : isoAdd(wk, 6);
    return {
      week: wk, weekEnd, guessed: false, source,
      warning: found === wk ? '' : `사진의 시작일(${found})이 월요일이 아니어서 ${wk} 주로 맞췄습니다`
    };
  }
  /* ② 연도가 있는 날짜 — 첫 번째만 쓴다 */
  let m = /(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/.exec(text);
  if (m){
    found = normDate(`${m[1]}-${m[2]}-${m[3]}`);
    source = '연도 있는 날짜';
  }
  /* ③ 월/일 — 올해로 읽되 6개월 넘게 지난 달이면 내년으로 본다(12월 사진을 1월에 볼 때) */
  if (!found){
    m = /(^|[^\d])(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/.exec(text);
    if (m){
      const mo = Number(m[2]), day = Number(m[3]);
      const curMo = Number(today.slice(5, 7));
      /* 지금 달보다 6개월 넘게 뒤면 작년 사진, 6개월 넘게 앞이면 내년 사진으로 본다 */
      const y = mo - curMo > 6 ? year - 1 : (mo + 6 < curMo ? year + 1 : year);
      found = normDate(`${y}-${mo}-${day}`);
      if (found) source = '월/일 표기';
    }
  }
  if (!found) return { week: mondayOf(today), weekEnd: isoAdd(mondayOf(today), 6), guessed: true, source: '', warning: '사진에서 주차 날짜를 찾지 못해 이번 주로 두었습니다 — 미리보기에서 주차를 확인해 주세요' };
  const week = mondayOf(found);
  const isMonday = found === week;
  const rangeEnd = /(\d{4})?\s*[.\-/월]?\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?\s*[-~–—〜]\s*(\d{4})?\s*[.\-/월]?\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(text);
  let weekEnd = isoAdd(week, 6);
  if (rangeEnd){
    const ey = rangeEnd[4] ? Number(rangeEnd[4]) : Number(week.slice(0, 4));
    const emo = Number(rangeEnd[5]), ed = Number(rangeEnd[6]);
    const end = normDate(`${ey}-${emo}-${ed}`);
    if (end && end > week && end <= isoAdd(week, 13)) weekEnd = end;
  }
  return {
    week, weekEnd, guessed: false, source,
    warning: isMonday ? '' : `사진의 시작일(${found})이 월요일이 아니어서 ${week} 주로 맞췄습니다`
  };
}

/* ── 5) 줄 나누기 ─────────────────────────────────────────── */

/** OCR 원문 → 줄 배열(빈 줄·안내 문구 제외) */
export function splitTextLines(text){
  return txt(text)
    .replace(/\r/g, '\n')
    .split('\n')
    .map(x => clean(x))
    .filter(x => x && !/^[-=_|~\s]+$/.test(x));
}

/* 머리글 줄 — 요일 글자가 4개 이상 들어 있으면 요일 머리글 */
export function findWeekdayHeader(lines){
  for (let i = 0; i < lines.length; i++){
    const t = clean(lines[i] && lines[i].text != null ? lines[i].text : lines[i]).replace(/\s+/g, '');
    const hits = DAY_CHARS.filter(d => t.includes(d));
    if (hits.length >= 4) return { index: i, days: hits };
  }
  return null;
}

/** 한 줄 → 칸 배열. 탭·'|'·두 칸 이상 공백으로 나눈다(OCR 은 같은 줄 칸 사이를 넓게 띄운다) */
export function splitCells(line){
  const s = clean(line);
  if (!s) return [];
  let parts = s.split(/\t+/);
  if (parts.length < 2) parts = s.split(/\s*[|│┃]\s*/);
  if (parts.length < 2) parts = s.split(/\s{2,}/);
  if (parts.length < 2) parts = s.split(/\s+/);
  return parts.map(x => clean(x)).filter(Boolean);
}

/** 한 줄을 더 잘게 나눈다 — 탭·'|'·','·'/'·공백 모두 칸 경계(한 줄에 여러 사람이 올 때) */
export function splitCellsMulti(line){
  const s = clean(line);
  if (!s) return [];
  return s.split(/\t+|\s*[|│┃]\s*|\s*,\s*|\s+\/\s+|\s{2,}|\s+/)
    .map(x => clean(x)).filter(Boolean);
}

/* 머리글만 있는 줄 — '월요일' · '12/15(월)' */
function dayHeadingOf(line){
  const s = clean(line).replace(/\s+/g, '');
  let m = /^(월|화|수|목|금|토|일)요일$/.exec(s);
  if (m) return DAY_CHARS.indexOf(m[1]);
  m = /^(\d{1,2})[./월](\d{1,2})일?(?:\(|\[)?(월|화|수|목|금|토|일)(?:\)|\])?$/.exec(s);
  if (m) return DAY_CHARS.indexOf(m[3]);
  return -1;
}

/* ── 6) 파서 본체 ─────────────────────────────────────────── */

function emptyRow(name, role, conf){
  return { name, role: role || '', section: '직원', days: Array(7).fill(''), conf: conf == null ? null : conf, warnings: [], source: '', certExpiry: '', sheetHours: null, sheetDiscarded: false, sheetBuffered: false };
}

/** 저장 시간의 출처 — rowHoursOf 와 같은 조건으로 판정해 표시(`표`/`계산`)가 값과 어긋나지 않게 한다 */
function hoursBasisOf(row){
  if (!row) return 'calc';
  const sheet = row.sheetHours == null ? null : Number(row.sheetHours);
  return sheet != null && Number.isFinite(sheet) && rowHasWork(row) ? 'sheet' : 'calc';
}

function rowHasWork(row){
  return row.days.some(v => v && v !== 'R' && v !== 'G');
}

/** 읽은 결과를 근무표 행으로 다듬는다 — 중복·제외·빈 줄 정리, 시간 합계 계산 */
function finalizeRows(rawRows, warnings, skipped){
  const out = [];
  const seen = new Map();
  for (const raw of rawRows){
    if (!raw || !raw.name) continue;
    if (isExcludedName(raw.name)){ skipped.push({ name: raw.name, why: '제외 항목(부릉·대행비·장재희 등)' }); continue; }
    const row = raw;
    row.days = (Array.isArray(row.days) ? row.days.slice(0, 7) : []).map(v => txt(v));
    while (row.days.length < 7) row.days.push('');
    /* 저장 시간 = 표의 시간 열(휴게 차감) 우선, 없으면 출퇴근 차이 합 */
    row.hours = rowHoursOf(row);
    row.hoursBasis = hoursBasisOf(row);
    const anyWork = rowHasWork(row);
    const anyMark = row.days.some(v => v === 'R' || v === 'G');
    if (!anyWork && !anyMark){
      skipped.push({ name: row.name, why: '근무·휴무 표시가 없는 줄' });
      continue;
    }
    const prev = seen.get(row.name);
    if (prev){
      if (!rowHasWork(prev) && anyWork){
        warnings.push(`같은 이름 ${row.name} 이 두 번 — 근무가 있는 줄을 씁니다`);
        out[prev.idx] = row;
        seen.set(row.name, { idx: prev.idx, row });
      } else if (!anyWork){
        skipped.push({ name: row.name, why: '근무 없는 중복 줄' });
      } else {
        warnings.push(`같은 이름 ${row.name} 이 두 번 있고 둘 다 근무가 있습니다 — 미리보기에서 확인해 주세요`);
        row.warnings.push('중복 이름');
        out.push(row);
      }
      continue;
    }
    seen.set(row.name, { idx: out.length, row });
    out.push(row);
  }
  return out.slice(0, OCR_MAX_ROWS);
}

function countsOfRows(rows){
  const counts = [0, 0, 0, 0, 0, 0, 0];
  rows.forEach(r => {
    for (let i = 0; i < 7; i++){
      const v = txt(r.days[i]);
      if (v && v !== 'R' && v !== 'G') counts[i] += 1;
    }
  });
  return counts;
}

function packResult(ctx, rows, warnings, skipped){
  const finalRows = finalizeRows(rows, warnings, skipped);
  const wk = ctx.weekInfo || weekFromOcrText(ctx.text || '');
  const result = {
    week: wk.week || '', weekEnd: wk.weekEnd || '', weekGuessed: !!wk.guessed,
    weekSource: wk.source || '', rows: finalRows,
    counts: countsOfRows(finalRows),
    warnings: warnings.slice(0, 40), errors: [], skipped: skipped.slice(0, 30),
    format: ctx.format || '', engine: ctx.engine || '', raw: { lines: (ctx.lines || []).length }
  };
  if (wk.warning) result.warnings.unshift(wk.warning);
  if (!finalRows.length) result.errors.push('직원 근무를 읽지 못했습니다 — 사진이 흐리거나 표 형식이 다를 수 있습니다. 원문을 보고 형식을 알려 주세요');
  return result;
}

/* 칸 배열 → [{day, text}] — '화' 만 있는 칸은 뒤 칸들의 요일을 정하고, '화 09:00~18:00' 은 그 칸만 */
function pairDayCells(cells, baseDay){
  const out = [];
  let day = baseDay;
  for (const c of cells){
    const s = clean(c);
    const bare = /^(월|화|수|목|금|토|일)(?:요일)?$/.exec(s);
    if (bare){ day = DAY_CHARS.indexOf(bare[1]); continue; }
    const withDay = /^(월|화|수|목|금|토|일)(?:요일)?[\s:]+(.+)$/.exec(s);
    if (withDay){ out.push({ day: DAY_CHARS.indexOf(withDay[1]), text: withDay[2] }); continue; }
    out.push({ day, text: s });
  }
  return out;
}

/* 칸 하나를 줄에 넣는다 — 정해진 요일이 있으면 그 요일, 없으면 읽은 순서대로 다음 빈 칸 */
function applyCell(row, cell, day, cursor){
  const v = parseDayValue(cell);
  if (v.kind === 'unknown'){ row.warnings.push('읽지 못한 칸: ' + v.raw.slice(0, 8)); return false; }
  if (v.kind === 'empty') return false;
  if (day >= 0 && day <= 6){ row.days[day] = v.value; return true; }
  let idx = -1;
  const from = cursor && Number.isFinite(cursor.next) ? cursor.next : 0;
  for (let i = from; i < 7; i++){ if (!row.days[i]){ idx = i; break; } }
  if (idx < 0) return false;
  row.days[idx] = v.value;
  if (cursor) cursor.next = idx + 1;
  return true;
}

/* 머리글·제목줄 — 직원 줄로 읽으면 안 되는 줄 */
const TITLE_WORDS = /(근무표|스케줄|schedule|시간표|인력표|주간|월간|주차)/i;
const DATE_ONLY = /^(\d{4}\s*[.\-/]\s*)?\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*일?\s*([-~–—〜]\s*(\d{4}\s*[.\-/]\s*)?\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*일?)?\s*[([\]]?[월화수목금토일]?[)\]]?$/;

/* ②③④ — 글자만 있는 줄 읽기 (상자 없음) */
function parsePlainLines(lines, ctx, warnings, skipped){
  const rows = [];
  let current = null;
  let blockDay = -1;
  const byName = new Map();
  const ensure = (rawName, conf) => {
    const { name, role } = employeeName(rawName);
    if (!name) return null;
    if (byName.has(name)) return byName.get(name);
    const row = emptyRow(name, role, conf);
    byName.set(name, row);
    rows.push(row);
    return row;
  };
  for (const line of lines){
    const text = clean(line.text != null ? line.text : line);
    if (!text) continue;
    const conf = line.conf == null ? null : Number(line.conf);

    /* 제목·날짜만 있는 줄은 건너뛴다('금촌점 주간 근무표 2026.12.14~12.20') */
    const flat = text.replace(/\s+/g, '');
    if (DATE_ONLY.test(flat) || TITLE_WORDS.test(flat)) continue;

    /* 요일 머리글만 있는 줄('월요일' · '12/15(월)') — 아래 줄들이 그 요일에 붙는다 */
    const heading = dayHeadingOf(text);
    if (heading >= 0){ blockDay = heading; continue; }

    /* 칸 나누기 — '|' 탭 ',', '/' 도 칸 경계로 본다(한 줄에 여러 사람인 경우가 있다) */
    const cells = splitCellsMulti(text);
    if (!cells.length) continue;
    /* 제외 항목(부릉·장재희)·집계 줄(합계·인원)로 시작하는 줄은 앞 직원에 이어 붙이지 않는다 */
    const lead = clean(cells[0]).replace(/\s+/g, '');
    if (isExcludedName(lead) || SECTION_WORDS.test(lead) || NOT_NAME.test(lead)){
      skipped.push({ name: clean(cells[0]), why: '제외·집계 줄' });
      continue;
    }
    /* 이름이 든 칸 위치 */
    const nameIdx = [];
    cells.forEach((c, i) => { const e = employeeName(c); if (e.name && looksLikeName(e.name)) nameIdx.push(i); });

    if (!nameIdx.length){
      /* 이름 없는 값 줄 — 앞 직원 줄(또는 요일 머리글)에 이어 붙인다 */
      if (!current) continue;
      const cur0 = { next: 0 };
      for (const c of pairDayCells(cells, blockDay)) applyCell(current, c.text, c.day, cur0);
      continue;
    }
    for (let k = 0; k < nameIdx.length; k++){
      const from = nameIdx[k];
      const to = k + 1 < nameIdx.length ? nameIdx[k + 1] : cells.length;
      const row = ensure(cells[from], conf);
      if (!row) continue;
      current = row;
      const rest = cells.slice(from + 1, to);
      if (rest.length && ROLE_WORDS.test(rest[0].replace(/\s+/g, '')) && !row.role){ row.role = rest[0].replace(/\s+/g, ''); rest.shift(); }
      let n = 0;
      const cursor = { next: 0 };
      for (const c of pairDayCells(rest, blockDay)) if (applyCell(row, c.text, c.day, cursor)) n += 1;
      if (n && n < 7 && nameIdx.length === 1 && blockDay < 0) row.warnings.push(`값 ${n}개만 읽혔습니다 — 요일 위치를 확인해 주세요`);
    }
  }
  return packResult(Object.assign({ format: ctx.header ? '요일 머리글 표' : '직원 블록' }, ctx), rows, warnings, skipped);
}

/* ① — 낱말 상자(bbox)로 열을 맞춰 읽기 */
function median(arr){
  const a = arr.filter(n => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.floor(a.length / 2)];
}
function itemsOf(lines){
  const words = [];
  for (const l of lines){
    const list = Array.isArray(l.words) && l.words.length ? l.words : [l];
    for (const w of list){
      const b = w.bbox || w;
      if (!b || !Number.isFinite(b.x0) || !Number.isFinite(b.y0)) continue;
      const text = clean(w.text);
      if (!text) continue;
      words.push({ text, conf: w.conf == null ? (l.conf == null ? null : l.conf) : w.conf, bbox: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }, line: l.text || '' });
    }
  }
  return words;
}
function parseBoxedLines(lines, ctx, warnings, skipped){
  const items = itemsOf(lines);
  if (!items.length) return null;
  const h = median(items.map(w => w.bbox.y1 - w.bbox.y0)) || 12;
  const cy = w => (w.bbox.y0 + w.bbox.y1) / 2;
  const sorted = [...items].sort((a, b) => cy(a) - cy(b) || a.bbox.x0 - b.bbox.x0);
  const bands = [];
  for (const w of sorted){
    const last = bands[bands.length - 1];
    if (last && Math.abs(cy(w) - last.cy) <= h * 0.62){ last.items.push(w); last.cy = (last.cy * last.n + cy(w)) / (last.n + 1); last.n += 1; }
    else bands.push({ cy: cy(w), n: 1, items: [w] });
  }
  /* 상 한 줄 안에서 가로로 붙은 낱말 합치기 */
  const gapTol = h * 0.85;
  for (const b of bands){
    b.items.sort((a, c) => a.bbox.x0 - c.bbox.x0);
    const cells = [];
    for (const w of b.items){
      const cur = cells[cells.length - 1];
      if (cur && w.bbox.x0 - cur.x1 <= gapTol){ cur.text += ' ' + w.text; cur.x1 = Math.max(cur.x1, w.bbox.x1); cur.conf = Math.min(cur.conf == null ? 100 : cur.conf, w.conf == null ? 100 : w.conf); }
      else cells.push({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, conf: w.conf });
    }
    b.cells = cells;
    b.text = cells.map(c => c.text).join(' ');
    b.conf = cells.reduce((s, c) => Math.min(s, c.conf == null ? 100 : c.conf), 100);
  }
  /* 요일 머리글 줄 — 요일 글자 칸의 가운데 x */
  let headerBand = null;
  for (const b of bands){
    const hits = b.cells.filter(c => /^(월|화|수|목|금|토|일)(요일)?$/.test(c.text.replace(/\s+/g, '')));
    if (hits.length >= 4){ headerBand = { band: b, hits }; break; }
  }
  if (!headerBand) return null;
  const cols = headerBand.hits
    .map(c => ({ day: DAY_CHARS.indexOf(c.text.replace(/\s+/g, '').charAt(0)), x: (c.x0 + c.x1) / 2 }))
    .filter(c => c.day >= 0)
    .sort((a, b) => a.x - b.x);
  if (cols.length < 4) return null;
  const bounds = cols.map((c, i) => {
    const left = i === 0 ? c.x - (cols[1].x - c.x) / 2 : (cols[i - 1].x + c.x) / 2;
    const right = i === cols.length - 1 ? c.x + (c.x - cols[i - 1].x) / 2 : (c.x + cols[i + 1].x) / 2;
    return { day: c.day, left, right };
  });
  const dayLeftEdge = bounds[0].left;
  const rows = [];
  for (const b of bands){
    if (b === headerBand.band) continue;
    /* 제목·날짜만 있는 줄은 직원 줄이 아니다(OCR 이 '근 무 표' 처럼 글자를 띄우기도 한다) */
    if (TITLE_WORDS.test(b.text.replace(/\s+/g, '')) || DATE_ONLY.test(b.text.replace(/\s+/g, ''))) continue;
    const left = b.cells.filter(c => (c.x0 + c.x1) / 2 < dayLeftEdge);
    if (!left.length) continue;
    const nameCell = left.find(c => looksLikeName(c.text.replace(/\s+/g, ''))) || left[0];
    const { name, role } = employeeName(nameCell.text);
    if (!name) continue;
    const row = emptyRow(name, role, nameCell.conf);
    let used = 0;
    for (const c of b.cells){
      if (c === nameCell) continue;
      const cx = (c.x0 + c.x1) / 2;
      const col = bounds.find(bd => cx >= bd.left && cx <= bd.right);
      if (!col) continue;
      const v = parseDayValue(c.text);
      if (v.kind === 'empty') continue;
      if (v.kind === 'unknown'){ row.warnings.push(`${DAY_CHARS[col.day]} 읽지 못함: ${v.raw.slice(0, 8)}`); continue; }
      row.days[col.day] = v.value;
      used += 1;
      row.conf = row.conf == null ? c.conf : Math.min(row.conf, c.conf == null ? 100 : c.conf);
    }
    if (!used) continue;
    rows.push(row);
  }
  if (!rows.length) return null;
  return packResult(Object.assign({ format: '요일 머리글 표(열 맞춤)' }, ctx), rows, warnings, skipped);
}

/**
 * OCR 결과 해석의 단일 진입점.
 * input: OCR 원문 문자열 또는 { text, lines:[{text, conf, bbox, words}] } 또는 recognize() 결과
 * opts:  { week, weekEnd, today, engine }
 * 반환:   { week, weekEnd, rows, counts, warnings, errors, skipped, format, raw }
 */
export function parseScheduleOcrPayload(input, opts = {}){
  const payload = normalizeOcrPayload(input);
  const lines = payload.lines.length ? payload.lines : splitTextLines(payload.text).map(t => ({ text: t }));
  return parseScheduleOcrLines(lines, Object.assign({ text: payload.text, engine: payload.engine }, opts));
}

/** { text, lines:[{text, conf, bbox, words}] } 로 정리 — 문자열·tesseract data 모두 받는다 */
export function normalizeOcrPayload(input){
  if (input == null) return { text: '', lines: [], engine: '' };
  if (typeof input === 'string') return { text: input, lines: splitTextLines(input).map(t => ({ text: t })), engine: '' };
  const engine = txt(input.engine);
  const tidy = l => {
    const conf = l && l.conf != null ? l.conf : (l && l.confidence != null ? l.confidence : null);
    return Object.assign({}, l, { text: clean(l && l.text), conf: conf == null || !Number.isFinite(Number(conf)) ? null : Number(conf) });
  };
  if (Array.isArray(input.lines)) return { text: txt(input.text || input.lines.map(l => txt(l && l.text)).join('\n')), lines: input.lines.filter(Boolean).map(tidy), engine };
  /* tesseract.js data — blocks > paragraphs > lines (없으면 words 만) */
  const lines = [];
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.lines)){ for (const l of node.lines) lines.push(l); return; }
    if (Array.isArray(node.paragraphs)){ for (const p of node.paragraphs) walk(p); return; }
    if (Array.isArray(node.blocks)){ for (const b of node.blocks) walk(b); }
  };
  walk(input);
  if (!lines.length && Array.isArray(input.words)){
    const byLine = new Map();
    for (const w of input.words){
      const key = w && w.line ? String(w.line) : txt(w && w.text);
      if (!byLine.has(key)) byLine.set(key, []);
      byLine.get(key).push(w);
    }
    for (const [k, ws] of byLine) lines.push({ text: k, words: ws });
  }
  return { text: txt(input.text || lines.map(l => txt(l && l.text)).join('\n')), lines: lines.filter(Boolean).map(tidy), engine };
}

/**
 * 줄 배열 해석. 상자(bbox)가 절반 이상 있으면 열 맞춤(①), 아니면 글자 규칙(②③④).
 */
export function parseScheduleOcrLines(source, opts = {}){
  const lines = (Array.isArray(source) ? source : []).map(l => (typeof l === 'string' ? { text: l } : l)).filter(Boolean);
  const text = opts.text != null ? txt(opts.text) : lines.map(l => txt(l && l.text)).join('\n');
  const warnings = [];
  const skipped = [];
  const ctx = { text, lines, engine: opts.engine || '' };
  const boxed = lines.filter(l => l.bbox && Number.isFinite(l.bbox.x0)).length;
  const header = findWeekdayHeader(lines);
  ctx.header = header;
  ctx.headerDays = header ? header.days : null;
  const wk = opts.week
    ? { week: opts.week, weekEnd: opts.weekEnd || isoAdd(opts.week, 6), guessed: false, source: '직접 지정', warning: '' }
    : weekFromOcrText(text, { today: opts.today });
  ctx.weekInfo = wk;

  if (boxed * 2 >= lines.length){
    const boxedResult = parseBoxedLines(lines, ctx, warnings, skipped);
    if (boxedResult) return boxedResult;
    warnings.push('글자 상자로 열을 맞추지 못해 읽은 순서로 배분했습니다');
  }
  return parsePlainLines(lines, ctx, warnings, skipped);
}

/** 옛 이름 호환 — 글자만 넘길 때 */
export function parseScheduleOcrText(text, opts = {}){
  return parseScheduleOcrLines(splitTextLines(text), Object.assign({ text: String(text || '') }, opts));
}

/* ── 7) 미리보기 모델 (사용자가 고치는 표) ─────────────────── */

function statsOf(rows){
  let filled = 0, offs = 0, leaves = 0, nogo = 0, low = 0;
  for (const r of rows){
    if (r.conf != null && r.conf < OCR_LOW_CONF) low += 1;
    for (const v of r.days){
      if (v === '') offs += 0; /* 빈 칸은 세지 않는다 */
      else if (v === 'R') leaves += 1;
      else if (v === 'G') nogo += 1;
      else { filled += 1; }
    }
  }
  return { rows: rows.length, shifts: filled, leaves, nogo, lowConf: low, hours: hoursOf(rows.reduce((s, r) => s + Math.round(rowHoursOf(r) * 60), 0)) };
}

/**
 * 파서 결과 → 미리보기 모델. 화면(hr/ocr-sheet.js)은 이 모델만 그리고,
 * 고친 값은 editPreviewCell 같은 순수 함수가 새 모델로 돌려준다.
 */
export function buildOcrPreview(parsed, opts = {}){
  const p = parsed || {};
  const rows = (p.rows || []).map(r => ({
    name: txt(r.name),
    role: txt(r.role),
    section: txt(r.section) || '직원',
    days: (Array.isArray(r.days) ? r.days.slice(0, 7) : []).map(v => txt(v)).concat(Array(7).fill('')).slice(0, 7),
    hours: rowHoursOf(r),
    conf: r.conf == null || !Number.isFinite(Number(r.conf)) ? null : Math.round(Number(r.conf)),
    certExpiry: txt(r.certExpiry),                       /* 표에 보건증 만료일이 있으면 함께 보여 준다 */
    sheetHours: r.sheetHours == null || !Number.isFinite(Number(r.sheetHours)) ? null : Number(r.sheetHours),
    /* 표시는 값과 같은 조건으로 정한다 — 근무 없는 줄(R·불가)에 `표` 라벨이 붙지 않는다 */
    hoursBasis: hoursBasisOf(r),
    sheetDiscarded: !!r.sheetDiscarded,
    sheetBuffered: !!r.sheetBuffered,
    warnings: Array.isArray(r.warnings) ? r.warnings.slice(0, 4) : []
  }));
  const warnings = [...(p.warnings || [])];
  const lowNames = rows.filter(r => r.conf != null && r.conf < OCR_LOW_CONF).map(r => r.name);
  if (lowNames.length) warnings.push(`인식 신뢰도가 낮은 줄 ${lowNames.length}개 — 이름·시각을 확인해 주세요`);
  const multi = rows.filter(r => !rowHasWork(r) && !r.days.some(v => v === 'R' || v === 'G'));
  if (multi.length) warnings.push(`근무가 하나도 없는 줄 ${multi.length}개 — 반영하면 그 직원은 빠집니다`);
  return {
    week: txt(p.week), weekEnd: txt(p.weekEnd), weekGuessed: !!p.weekGuessed,
    rows, warnings: warnings.slice(0, 20), errors: [...(p.errors || [])],
    stats: statsOf(rows), format: txt(p.format), engine: txt(p.engine || opts.engine),
    sourceFile: txt(opts.sourceFile), mode: txt(opts.mode),
    rawText: txt(opts.rawText || p.rawText || '')
  };
}

function withStats(preview){
  return Object.assign({}, preview, { stats: statsOf(preview.rows) });
}

/** 칸 하나 고치기 — 값은 저장 형식으로 정규화. 읽지 못하면 그대로 두고 사유를 돌려준다. */
export function editPreviewCell(preview, rowIndex, dayIndex, raw){
  const rows = (preview.rows || []).map(r => Object.assign({}, r, { days: r.days.slice(0, 7), warnings: r.warnings.slice() }));
  const row = rows[rowIndex];
  if (!row || dayIndex < 0 || dayIndex > 6) return { preview, ok: false, why: '칸을 찾지 못했습니다' };
  const value = clean(raw);
  let next = '';
  if (value){
    const mark = parseDayMark(value);
    if (mark === 'R' || mark === 'G') next = mark;
    else if (mark === '') next = '';
    else {
      const norm = normalizeShiftValue(value);
      if (norm == null) return { preview, ok: false, why: '"09:00-18:00" · "휴무" · "불가" 처럼 넣어 주세요' };
      next = norm;
    }
  }
  row.days[dayIndex] = next;
  /* 칸을 고치면 표의 시간 열 값은 그 줄에 더 이상 맞지 않는다 — 버리고 출퇴근 차이로 다시 계산한다 */
  const hadSheet = row.sheetHours != null;
  row.sheetHours = null;
  row.hoursBasis = 'calc';
  row.sheetBuffered = false;
  if (hadSheet) row.sheetDiscarded = true;
  row.hours = rowHoursOf(row);
  row.warnings = hadSheet ? ['칸을 고쳐 표의 시간 열 값 대신 출퇴근 차이로 다시 계산했습니다(휴게 차감 전)'] : [];
  return { preview: withStats(Object.assign({}, preview, { rows })), ok: true };
}

/** 이름 고치기(오인식 정정) */
export function editPreviewName(preview, rowIndex, raw){
  const rows = (preview.rows || []).map(r => Object.assign({}, r, { days: r.days.slice(0, 7), warnings: r.warnings.slice() }));
  const row = rows[rowIndex];
  if (!row) return { preview, ok: false, why: '줄을 찾지 못했습니다' };
  const s = clean(raw);
  if (!s) return { preview, ok: false, why: '이름을 넣어 주세요' };
  if (isExcludedName(s)) return { preview, ok: false, why: '제외 항목(부릉·대행비·장재희 등)은 근무표에 넣지 않습니다' };
  if (rows.some((r, i) => i !== rowIndex && r.name === s)) return { preview, ok: false, why: `같은 이름 ${s} 이 이미 있습니다` };
  row.name = s;
  row.warnings = [];
  return { preview: withStats(Object.assign({}, preview, { rows })), ok: true };
}

/** 직원 줄 추가 */
export function addPreviewRow(preview, seed = {}){
  const rows = (preview.rows || []).map(r => Object.assign({}, r, { days: r.days.slice(0, 7) }));
  if (rows.length >= OCR_MAX_ROWS) return { preview, ok: false, why: `직원은 ${OCR_MAX_ROWS}명까지만 다룹니다` };
  const days = (Array.isArray(seed.days) ? seed.days.slice(0, 7) : []).map(v => txt(v)).concat(Array(7).fill('')).slice(0, 7);
  rows.push({
    name: clean(seed.name), role: clean(seed.role), section: txt(seed.section) || '직원',
    days, hours: weekHours(days), conf: null, warnings: [], certExpiry: '', sheetHours: null, hoursBasis: 'calc', sheetDiscarded: false, sheetBuffered: false
  });
  return { preview: withStats(Object.assign({}, preview, { rows })), ok: true, index: rows.length - 1 };
}

/** 직원 줄 삭제 */
export function removePreviewRow(preview, rowIndex){
  const rows = (preview.rows || []).filter((r, i) => i !== rowIndex).map(r => Object.assign({}, r, { days: r.days.slice(0, 7) }));
  return { preview: withStats(Object.assign({}, preview, { rows })), ok: true };
}

/** 주차 바꾸기 — YYYY-MM-DD 는 그 주 월요일로 맞춘다 */
export function setPreviewWeek(preview, week, weekEnd){
  const w = normDate(clean(week)) || '';
  if (!w) return { preview, ok: false, why: '주차를 날짜로 넣어 주세요' };
  const monday = mondayOf(w);
  const end = weekEnd ? (normDate(clean(weekEnd)) || isoAdd(monday, 6)) : isoAdd(monday, 6);
  return { preview: Object.assign({}, preview, { week: monday, weekEnd: end, weekGuessed: false }), ok: true };
}

/** 반영 전 확인 — 이름 없는 줄·근무 없는 줄을 걸러 낸다 */
export function validatePreview(preview){
  const errors = [];
  const rows = (preview.rows || []).filter(r => r && r.name);
  if (!preview.week || !/^\d{4}-\d{2}-\d{2}$/.test(preview.week)) errors.push('주차(월요일 날짜)를 확인해 주세요');
  if (!rows.length) errors.push('직원 줄이 없습니다');
  const seen = new Set();
  for (const r of rows){
    if (seen.has(r.name)) errors.push(`같은 이름 ${r.name} 이 두 번 있습니다`);
    seen.add(r.name);
  }
  const namedNoWork = (preview.rows || []).filter(r => r && r.name && !rowHasWork(r) && !r.days.some(v => v === 'R' || v === 'G'));
  const unnamed = (preview.rows || []).filter(r => r && !r.name).length;
  return { ok: !errors.length, errors, dropped: namedNoWork.map(r => r.name), unnamed };
}

/** 미리보기 → 기존 엑셀 가져오기와 같은 주차 모양(mergeWeekUpload 입력) */
export function previewRecord(preview){
  const rows = (preview.rows || [])
    .filter(r => r && r.name && !isExcludedName(r.name))
    .map(r => {
      const days = r.days.slice(0, 7).map(v => {
        const span = shiftSpan(v);
        return span ? { in: span.in, out: span.out } : null;
      });
      return { name: r.name, role: r.role || '', section: r.section || '직원', days, hours: rowHoursOf(r), certExpiry: r.certExpiry || '' };
    });
  return {
    sheet: '이미지 OCR', week: preview.week, weekEnd: preview.weekEnd || isoAdd(preview.week, 6),
    sections: [...new Set(rows.map(r => r.section))], rows, counts: countsOfRows(rows.map(r => ({ days: r.days.map(d => (d ? d.in + '-' + d.out : '')) }))),
    errors: [], warnings: preview.warnings || []
  };
}

/** 표 격자 칸들 → 사람이 읽는 원문(OCR 원문 보기용) — 줄마다 이름·요일·시간·보건증 */
export function tableCellsText(input){
  const grid = (input && input.grid) || null;
  const cells = (input && Array.isArray(input.cells) ? input.cells : []).filter(Boolean);
  if (!grid || !cells.length) return '';
  const dayCount = Array.isArray(grid.days) ? grid.days.length : 7;
  const byBand = new Map();
  for (const c of cells){
    const b = Number(c.band);
    if (!Number.isFinite(b) || b < 0) continue;
    if (!byBand.has(b)) byBand.set(b, []);
    byBand.get(b).push(c);
  }
  const lines = [];
  const title = cells.find(c => c.kind === 'title' && clean(c.text));
  if (title) lines.push(`[제목] ${clean(title.text)}`);
  for (const bi of [...byBand.keys()].sort((a, b) => a - b)){
    const list = byBand.get(bi);
    const label = clean((list.find(c => c.kind === 'label') || {}).text);
    const bits = [];
    for (let d = 0; d < dayCount; d++){
      const a = clean((list.find(c => c.kind === 'day' && Number(c.day) === d && c.io === 'in') || {}).text);
      const b = clean((list.find(c => c.kind === 'day' && Number(c.day) === d && c.io === 'out') || {}).text);
      if (a || b) bits.push(`${DAY_CHARS[d] || d} ${a || '?'}~${b || '?'}`);
    }
    const cols = list.filter(c => c.kind === 'col').map(c => clean(c.text)).filter(Boolean);
    if (!label && !bits.length && !cols.length) continue;
    lines.push(`${String(bi + 1).padStart(2)} | ${label || '(빈 칸)'} | ${bits.join(' · ')}${cols.length ? ' | ' + cols.join(' | ') : ''}`);
  }
  return lines.join('\n');
}

/** 화면·보고용 한 줄 요약 */
export function previewSummary(preview){
  const s = preview.stats || statsOf(preview.rows || []);
  return `${preview.week || '주차 미정'} · 직원 ${s.rows}명 · 근무 ${s.shifts}칸 · 주 ${hoursLabel(s.hours)}h`;
}
