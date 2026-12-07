/* ─────────────────────────────────────────────────────────────
   hr/profit-loss.js — 「2026 손익계산파일(금촌점)」 월별 시트 파서 (Issue #8 3차)
   ─────────────────────────────────────────────────────────────
   · 원본은 Drive 에 있고 서버(Apps Script)가 base64 로 돌려준다. 이 모듈은 그 바이트를
     hr/xlsx.js 로 읽은 결과(book)만 받아 매장 매출·순익과 인사 급여 카드에 쓸 값을 만든다.
   · 원본 결함 5가지를 클라이언트에서 보정한다(규격 §10):
       1) 5~12월 D35 부호 오류 → (1월 ? H32 : H21) − E31 − F31 로 다시 계산
       2) 문자열 셀('12,345 원') → 숫자만 읽고 "원" 표기 배지
       3) 통계 시트 사용 금지 → 월별 시트(B37 ≠ 0 인 달)만 직접 집계
       4) 1월만 E18=수리비 / E19=비품 → 셀 주소 대신 라벨로 매핑
       5) 5·6월 F39/F41 빈칸 → D34/B37·D36/B37 로 계산
   · B37 = 0 인 달(현재 12월)은 0원으로 단정하지 않고 '집계 대기'(일부 값이 있으면 '부분 입력').
   · 순수 함수만 둔다 — DOM·fetch·저장 없음(단위 테스트 대상).
   ───────────────────────────────────────────────────────────── */

export const MONTH_LABELS = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];

/* 월별 시트 공통 셀 (규격 §9-1) */
export const REF = {
  sales: 'B37',            /* 일일매출 합계 — 0이면 그 달 미입력 */
  totalSales: 'C27',       /* 총매출 = B37 */
  monthPlusHQ: 'H28',      /* 월매출 + 본사보전 */
  fixed: 'D23',            /* 고정비 합계 = SUM(D4:D19) */
  variable: 'F23',         /* 변동비 합계 = SUM(F4:F22) */
  mrProfit: 'D34',         /* 월매출 순이익 */
  preTax: 'D35',           /* 세전 순수익 — 5~12월 수식 오류 */
  depositProfit: 'D36',    /* 입금액 순이익 = C31-E31-F31 */
  computerRate: 'F39',     /* 전산손익% */
  realRate: 'F41',         /* 실 손익% */
  alba: 'F8',              /* 알바인건비 = H13 */
  staff: 'F9',             /* 직원인건비 */
  meal: 'F22',             /* 식대 */
  laborRate: 'C39',        /* 인건비율 */
  agencyRate: 'C41',       /* 대행+인건비율 */
  taxExcluded: 'H32',      /* 1월 세전 순수익 기준(세금제외) */
  depositTotal: 'H21',     /* 2~12월 세전 순수익 기준(입금합) */
  fixedUsed: 'E31',
  variableUsed: 'F31'
};

/* 변동비 항목 라벨(E열) → 키. 1월만 비품/수리비 행 위치가 달라 라벨로 찾는다. */
export const ITEM_KEYS = {
  '수도요금': 'water',
  '전기요금': 'electric',
  '매장도시가스': 'gas',
  '대행비': 'delivery',
  '로열티': 'royalty',
  '광고비': 'ad',
  '식자재': 'food',
  '비품': 'supplies',
  '수리비': 'repair',
  '차량수리비': 'carRepair',
  '식대': 'meal'
};
const ITEM_LABEL_ORDER = Object.keys(ITEM_KEYS).sort((a, b) => b.length - a.length);

export const CORRECTIONS = [
  { id: 'stat-sheet', text: '통계 시트는 쓰지 않고 월별 시트(B37≠0)에서 직접 집계' },
  { id: 'd35-sign', text: '5~12월 D35 부호 오류 — (1월 H32 · 그 외 H21) − E31 − F31 로 재계산' },
  { id: 'f4-string', text: '문자열 셀(예: 11월 F4 "12,345 원")은 숫자만 읽고 "원" 표기 배지' },
  { id: 'cost-rows', text: '1월만 E18=수리비·E19=비품 — 셀 주소 대신 라벨로 매핑' },
  { id: 'f39-f41', text: '5·6월 F39/F41 빈칸 — D34/B37·D36/B37 로 계산' },
  { id: 'pending-month', text: 'B37=0 인 달(현재 12월)은 0원으로 단정하지 않고 집계 대기' }
];

/* ── 셀 ── */
export function colIndex(letters){
  let n = 0;
  for (const ch of String(letters || '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function parseRef(ref){
  const m = /^([A-Z]+)(\d+)$/i.exec(String(ref || '').trim());
  return m ? { row: Number(m[2]), col: colIndex(m[1]) } : null;
}
/** rows = xlsx.js 의 rows (rows[0] = 엑셀 1행) */
export function cell(rows, ref){
  const p = parseRef(ref);
  if (!p || !Array.isArray(rows)) return null;
  const row = rows[p.row - 1];
  if (!Array.isArray(row)) return null;
  const v = row[p.col];
  return v === undefined ? null : v;
}

/* ── 값 ── */
/**
 * amount(raw) — 셀 하나를 숫자로 읽는다.
 *  · 숫자는 그대로(순익은 음수도 있으므로 부호 유지)
 *  · 문자열은 숫자·부호·소수점만 남겨 읽는다('12,345 원' → 12345)
 *  · '#DIV/0!' 같은 오류값은 value=null · error=true
 *  · '원'이 붙은 셀은 currencyText=true → 화면에 「원」 표기 배지
 */
export function amount(raw){
  const blank = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
  if (blank) return { value: null, text: '', currencyText: false, error: false, blank: true };
  if (typeof raw === 'number') return { value: Number.isFinite(raw) ? raw : null, text: String(raw), currencyText: false, error: !Number.isFinite(raw), blank: false };
  if (typeof raw === 'boolean') return { value: null, text: String(raw), currencyText: false, error: true, blank: false };
  const text = String(raw);
  if (/^#/.test(text.trim())) return { value: null, text, currencyText: false, error: true, blank: false };
  const digits = text.replace(/[^0-9.\-]/g, '');
  const n = digits === '' ? NaN : Number(digits);
  return {
    value: Number.isFinite(n) ? n : null,
    text,
    currencyText: /원|₩/.test(text),
    error: !Number.isFinite(n),
    blank: false
  };
}

function num(rows, ref){ return amount(cell(rows, ref)).value; }
function labelOf(rows, ref){
  const v = cell(rows, ref);
  return v === null || v === undefined ? '' : String(v).trim();
}
function ratio(a, b){
  return (a == null || b == null || !b) ? null : (a / b) * 100;
}
function itemKey(label){
  const t = String(label || '').trim();
  if (!t) return '';
  const hit = ITEM_LABEL_ORDER.find(k => t === k || t.startsWith(k) || t.includes(k));
  return hit ? ITEM_KEYS[hit] : '';
}

/* ── 한 달 ── */
function buildMonth(month, rows){
  const salesA = amount(cell(rows, REF.sales));
  const fixed = amount(cell(rows, REF.fixed));
  const variable = amount(cell(rows, REF.variable));
  const mrProfit = amount(cell(rows, REF.mrProfit));
  const preTaxRaw = amount(cell(rows, REF.preTax));
  const deposit = amount(cell(rows, REF.depositProfit));

  /* 결함 1 — D35 재계산 */
  const base = num(rows, month === 1 ? REF.taxExcluded : REF.depositTotal);
  const fixedUsed = num(rows, REF.fixedUsed);
  const variableUsed = num(rows, REF.variableUsed);
  const preTaxCalc = (base == null || fixedUsed == null || variableUsed == null) ? null : base - fixedUsed - variableUsed;
  const preTaxChanged = preTaxCalc != null && (preTaxRaw.value == null || Math.abs(preTaxRaw.value - preTaxCalc) > 0.5);

  /* 결함 5 — F39/F41 빈칸 보정(있으면 캐시값 그대로) */
  const compRaw = amount(cell(rows, REF.computerRate));
  const realRaw = amount(cell(rows, REF.realRate));
  const salesN = salesA.value;
  const computerRate = compRaw.value != null
    ? { value: compRaw.value, computed: false }
    : { value: ratio(mrProfit.value, salesN), computed: ratio(mrProfit.value, salesN) != null };
  const realRate = realRaw.value != null
    ? { value: realRaw.value, computed: false }
    : { value: ratio(deposit.value, salesN), computed: ratio(deposit.value, salesN) != null };

  const alba = amount(cell(rows, REF.alba));
  const staff = amount(cell(rows, REF.staff));
  const meal = amount(cell(rows, REF.meal));
  const laborRaw = amount(cell(rows, REF.laborRate));
  const agencyRaw = amount(cell(rows, REF.agencyRate));
  const laborKnown = [alba.value, staff.value, meal.value].some(v => v != null);
  const laborSum = laborKnown ? (alba.value || 0) + (staff.value || 0) + (meal.value || 0) : null;
  const laborCalc = ratio(laborSum, salesN);
  const laborRate = laborRaw.value != null ? { value: laborRaw.value, computed: false } : { value: laborCalc, computed: laborCalc != null };

  /* 결함 4 — 비품·수리비는 라벨로 찾는다(1월은 행 순서가 반대) */
  const items = [];
  const seenKeys = new Set();
  for (let r = 4; r <= 22; r++){
    const label = labelOf(rows, 'E' + r);
    if (!label || label === '합계') continue;
    const a = amount(cell(rows, 'F' + r));
    const key = itemKey(label);
    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);
    items.push({
      key, label, row: r, ref: 'F' + r,
      value: a.value, text: a.text, currencyText: a.currencyText, error: a.error, blank: a.blank
    });
  }
  const itemOf = k => items.find(i => i.key === k) || null;

  const hasSales = salesN != null && salesN !== 0;
  const partialInput = !hasSales && [fixed.value, variable.value, alba.value, staff.value, meal.value]
    .some(v => v != null && v !== 0);

  const notes = [];
  for (const it of items){
    if (it.currencyText) notes.push(`${it.label} 셀이 문자열("${it.text}") — 숫자 ${it.value == null ? '없음' : it.value.toLocaleString('ko-KR')} 만 읽음`);
  }
  if (month >= 5 && preTaxChanged) notes.push(`세전 순수익 원본 ${preTaxRaw.value == null ? '없음' : preTaxRaw.value.toLocaleString('ko-KR')} → 보정 ${preTaxCalc.toLocaleString('ko-KR')} (고정비 부호)`);

  return {
    month, label: MONTH_LABELS[month - 1],
    hasSales,
    sales: salesA,
    totalSales: amount(cell(rows, REF.totalSales)),
    monthPlusHQ: amount(cell(rows, REF.monthPlusHQ)),
    fixed, variable,
    mrProfit,
    preTax: {
      value: preTaxCalc != null ? preTaxCalc : preTaxRaw.value,
      cached: preTaxRaw.value,
      computed: preTaxCalc != null,
      changed: preTaxChanged,
      signFix: month >= 5,
      error: preTaxRaw.error
    },
    depositProfit: deposit,
    computerRate, realRate,
    payroll: {
      alba, staff, meal,
      total: laborSum,
      laborRate, agencyRate: { value: agencyRaw.value, computed: false }
    },
    items,
    supplies: itemOf('supplies'),
    repair: itemOf('repair'),
    water: itemOf('water'),
    pending: !hasSales,
    pendingLabel: hasSales ? '' : (partialInput ? '부분 입력' : '집계 대기'),
    partialInput,
    notes
  };
}

function emptyMonth(month){
  const blank = { value: null, text: '', currencyText: false, error: false, blank: true };
  const rate = { value: null, computed: false };
  return {
    month, label: MONTH_LABELS[month - 1], hasSales: false, missing: true,
    sales: blank, totalSales: blank, monthPlusHQ: blank, fixed: blank, variable: blank,
    mrProfit: blank,
    preTax: { value: null, cached: null, computed: false, changed: false, signFix: false, error: false },
    depositProfit: blank, computerRate: rate, realRate: rate,
    payroll: { alba: blank, staff: blank, meal: blank, total: null, laborRate: rate, agencyRate: rate },
    items: [], supplies: null, repair: null, water: null,
    pending: true, pendingLabel: '집계 대기', partialInput: false, notes: []
  };
}

function sumOf(months, pick){
  let total = 0, any = false;
  for (const m of months){
    const v = pick(m);
    if (v != null && Number.isFinite(v)){ total += v; any = true; }
  }
  return any ? total : null;
}

function buildCumulative(months){
  const use = months.filter(m => m.hasSales);
  const sales = sumOf(use, m => m.sales.value);
  const mrProfit = sumOf(use, m => m.mrProfit.value);
  const preTax = sumOf(use, m => m.preTax.value);
  const depositProfit = sumOf(use, m => m.depositProfit.value);
  const payroll = {
    alba: sumOf(use, m => m.payroll.alba.value),
    staff: sumOf(use, m => m.payroll.staff.value),
    meal: sumOf(use, m => m.payroll.meal.value)
  };
  const laborTotal = (payroll.alba == null && payroll.staff == null && payroll.meal == null)
    ? null
    : (payroll.alba || 0) + (payroll.staff || 0) + (payroll.meal || 0);
  return {
    months: use.map(m => m.month),
    count: use.length,
    sales,
    monthPlusHQ: sumOf(use, m => m.monthPlusHQ.value),
    fixed: sumOf(use, m => m.fixed.value),
    variable: sumOf(use, m => m.variable.value),
    mrProfit, preTax, depositProfit,
    computerRate: { value: ratio(mrProfit, sales), computed: true },
    realRate: { value: ratio(depositProfit, sales), computed: true },
    payroll,
    laborTotal,
    laborRate: { value: ratio(laborTotal, sales), computed: true }
  };
}

/**
 * parseProfitLoss(book) — book = { kind, sheets:[{name, rows}] } (hr/xlsx.js 결과)
 * 통계 시트는 읽지 않는다(결함 3 원천 차단).
 */
export function parseProfitLoss(book){
  const sheets = (book && Array.isArray(book.sheets)) ? book.sheets : [];
  const byName = new Map(sheets.map(s => [String(s.name || '').trim(), s]));
  const months = MONTH_LABELS.map((name, i) => {
    const sh = byName.get(name);
    if (!sh) return emptyMonth(i + 1);
    const m = buildMonth(i + 1, sh.rows);
    m.missing = false;
    return m;
  });
  const found = months.filter(m => !m.missing).length;
  if (!found) throw new Error('월별 시트(1월~12월)를 찾지 못했습니다');

  const withSales = months.filter(m => m.hasSales);
  const latest = withSales.length ? withSales[withSales.length - 1] : null;
  const lastAny = [...months].reverse().find(m => !m.missing) || null;
  return {
    sheetNames: sheets.map(s => s.name),
    months,
    latestMonth: latest ? latest.month : null,
    defaultMonth: (latest || lastAny || months[0]).month,
    cumulative: buildCumulative(months),
    pendingMonths: months.filter(m => !m.missing && !m.hasSales).map(m => m.label),
    partialMonths: months.filter(m => m.partialInput).map(m => m.label),
    corrections: CORRECTIONS.slice(),
    usesStatSheet: false
  };
}

export function monthAt(parsed, month){
  if (!parsed || !Array.isArray(parsed.months)) return null;
  return parsed.months.find(m => m.month === Number(month)) || null;
}

/* 화면 표기 */
export function pct(v){
  if (v == null || !Number.isFinite(Number(v))) return '—';
  return Number(v).toFixed(1) + '%';
}
export function wonText(v){
  if (v == null || !Number.isFinite(Number(v))) return '—';
  return Number(v).toLocaleString('ko-KR') + '원';
}
