/* ─────────────────────────────────────────────────────────────
   data/sources.js — 4개 영역 × 16개 하위 탭의 정의와 데이터 출처.
   (v32 · 2026-12-08 대표 지시: 자산·신규사업 영역 제거, 개인 > 가족 탭 제거)
   (v36 · 2026-12-08 대표 지시: 개인 > 건강 탭 제거 → 복권 탭)
   (v37 · 2026-12-09 대표 지시: 개인 > 자동이체 탭 제거 — 저장된 기록은 그대로 둔다)
   ─────────────────────────────────────────────────────────────
   kind:
     linked  — 지금 실제로 읽는 원본이 있다(RTDB /secure · Apps Script)
     partial — 원본 일부만 있다
     none    — 원본 미연동. 숫자를 지어내지 않고 '미연동'으로 표시한다
   provider: 화면이 어떤 어댑터를 부르는지 (없으면 상태 상자만)
   필요 연동(need)은 대표님이 무엇을 연결하면 되는지 한 줄로 적는다.
   ───────────────────────────────────────────────────────────── */

export const AREAS = [
  {
    id: 'store', name: '매장', icon: 'store', tone: 'store',
    summary: '도미노피자 금촌점',
    owners: ['코코볼', '포포'],
    /* 비용·재고·단체주문은 2026-12-07 대표 지시로 화면 탭에서 제거했다(매출·순익·리뷰 3개만 유지).
       원본 데이터는 삭제하지 않는다 — 비용 원본은 아래 STORE_COST_SOURCE 로 순익 내부 연동에 남긴다. */
    keywords: ['매출', '리뷰', '배민', '요기요', '도미노', '정산', '푸드코스트', '메뉴', '손익'],
    tabs: [
      { id: 'sales', name: '매출', kind: 'partial', src: 'apps-script', provider: 'profit', module: 'store-profit',
        need: '2026 손익계산파일(금촌점).xlsm 월별 시트(1월~12월) · /secure/driveConfig' },
      { id: 'profit', name: '순익', kind: 'partial', src: 'apps-script', provider: 'profit', module: 'store-profit',
        need: '2026 손익계산파일(금촌점).xlsm 월별 시트(매출 · 비용 · 순익) + 정산 시트 「비용」',
        costSource: 'cost' },
      { id: 'reviews', name: '리뷰', kind: 'linked', src: 'rtdb', provider: 'reviews' }
    ]
  },
  {
    id: 'people', name: '인사', icon: 'people', tone: 'people',
    summary: '근무표 · 급여',
    owners: ['코코볼', '포포'],
    /* 숙련도·교육은 2026-12-07 대표 지시로 화면 메뉴·탭에서 제거했다(근무표·급여·연차·상여·보건증 5개만 유지).
       원본 기록과 소스 정의는 지우지 않는다 — 아래 HR_SKILL_EDU_SOURCES 로 내부에 남긴다. */
    keywords: ['근무', '급여', '연차', '상여', '보건증', '채용', '인사', '직원', '출근'],
    tabs: [
      { id: 'schedule', name: '근무표', kind: 'linked', src: 'rtdb', provider: 'schedule', module: 'hr-schedule',
        need: '엑셀 근무표 업로드(+ 업로드) · /secure/hr/schedules' },
      { id: 'payroll', name: '급여', kind: 'partial', src: 'apps-script', provider: 'payroll', module: 'hr-payroll',
        need: '2026 손익계산파일(금촌점).xlsm 월별 시트 인건비(F8·F9·F22) · 직원별 급여는 근무표 + 별도 급여 자료' },
      { id: 'leave', name: '연차', kind: 'linked', src: 'rtdb', provider: 'leave', module: 'hr-leave',
        need: '근무표 직원 목록 + 연차 기록(/secure/hr/leave)' },
      { id: 'bonus', name: '상여', kind: 'linked', src: 'rtdb', provider: 'bonus', module: 'hr-bonus',
        need: '상여 기록(/secure/hr/bonus) — 설날·추석·보너스' },
      { id: 'health', name: '보건증', kind: 'linked', src: 'rtdb', provider: 'health', module: 'hr-health',
        need: '근무표 S열(보건증 만료일) — 근무표를 올리면 자동 표시' }
    ]
  },
  {
    id: 'content', name: '콘텐츠', icon: 'content', tone: 'content',
    summary: '원고 · 키워드 · 숏폼',
    owners: ['슈슈', '피티', '페페'],
    keywords: ['블로그', '원고', '키워드', '쇼츠', '숏폼', '릴스', '영상', '발행', '콘텐츠', '호기', '인스타', '유튜브', '썸네일'],
    tabs: [
      { id: 'blog', name: '미발행 원고', kind: 'linked', src: 'apps-script', provider: 'blogPrep' },
      { id: 'keywords', name: '키워드', kind: 'partial', src: 'rtdb', provider: 'keywords' },
      { id: 'revenue', name: '수익', kind: 'linked', src: 'rtdb', provider: 'revenue', module: 'revenue',
        need: '부수입·앱테크 기록(/secure/content/appTech) · 기존 수익 대시보드(/secure/dashboard.revenue, 읽기 전용)' },
      { id: 'shorts', name: '숏폼', kind: 'linked', src: 'rtdb', provider: 'shorts', module: 'shorts',
        need: '숏폼 대시보드(/secure/dashboard > shorts) · 원클릭 등록 값(/secure/content/shortsState)' }
    ]
  },
  {
    id: 'life', name: '개인', icon: 'life', tone: 'life',
    summary: '복권 · 여행',
    /* '가족' 탭은 2026-12-08 대표 지시로 제거하고 그 자리에 '자동이체'(고정 지출 관리)를 넣었다가,
       2026-12-09 대표 지시로 '자동이체' 탭도 제거했다(나머지 탭은 그대로).
       같은 12-08에 '건강' 탭도 제거하고 그 자리에 '복권'(회차·번호·당첨여부 기록)을 넣었다.
       가족 구성원 원본(/secure/personal/family) · 건강 기록 원본(/secure/personal/health) ·
       자동이체 기록 원본(/secure/personal/autopay)은 지우지 않고 내부(LIFE_FAMILY_SOURCE)와
       저장 형식(data/personal.js)으로 남긴다 — 화면 탭만 없앤다.
       주제어 '가족'·'건강'은 탭 이름이 아니라 업무 매칭용 낱말이라 유지한다(가족 여행·건강검진 업무). */
    owners: ['코코볼'],
    keywords: ['복권', '로또', '당첨', '여행', '가족', '건강', '일정', '오사카', '만다라트', '로드맵', '비발디', '생활', '복약', '약국', '병원'],
    tabs: [
      { id: 'lottery', name: '복권', kind: 'linked', src: 'rtdb', provider: 'personal', module: 'personal',
        need: '회차·번호 6개·보너스·당첨여부(/secure/personal/lottery)' },
      { id: 'travel', name: '여행', kind: 'linked', src: 'rtdb', provider: 'personal', module: 'personal',
        need: '여행지·기간·동행인·예약·예산(/secure/personal/travel)' },
      { id: 'schedule', name: '일정', kind: 'linked', src: 'rtdb', provider: 'personal', module: 'personal',
        need: '가족 일정(/secure/personal/schedule)' },
      { id: 'mandalart', name: '2027 만다라트', kind: 'linked', src: 'rtdb', provider: 'mandalart', module: 'mandalart',
        need: '2027 만다라트 64칸(/secure/personal/mandalart2027 + 이 기기 저장)' }
    ]
  }
];

/* 비용 원본 — 화면 탭은 없앴지만 순익 계산의 입력이므로 정의는 내부에 유지한다.
   (탭 목록 AREAS 에는 넣지 않는다 → 화면·라우팅·관련 업무에 노출되지 않음) */
export const STORE_COST_SOURCE = {
  id: 'cost', name: '비용', src: 'sheets',
  need: '정산 시트 · 탭 "비용" (항목 · 금액 · 결제수단)',
  note: '화면 탭에서는 제외 · 순익 = 매출 − 비용 계산의 입력으로 유지'
};

/* 숙련도·교육 원본 — 화면 탭은 없앴지만 원본 기록(시트)과 소스 정의는 유지한다.
   탭 목록 AREAS 에는 넣지 않는다 → 화면·라우팅·관련 업무에 노출되지 않는다.
   근무표 인력 배치를 볼 때 필요한 경우 내부 참고로만 쓴다(화면 재계산 없음). */
export const HR_SKILL_EDU_SOURCES = [
  { id: 'skill', name: '숙련도', src: 'sheets',
    need: '인사 시트 · 탭 "숙련도" (직원 · 업무 · 단계)',
    note: '화면 탭 제외 · 원본 기록 유지' },
  { id: 'education', name: '교육', src: 'sheets',
    need: '교육 시트 (일자 · 대상 · 과정 · 이수)',
    note: '화면 탭 제외 · 원본 기록 유지' }
];

/* 가족 구성원 원본 — 화면 탭은 없앴지만 일정·여행이 가족 ID로 연결되므로 정의는 내부에 유지한다.
   (탭 목록 AREAS 에는 넣지 않는다 → 화면·라우팅·관련 업무에 노출되지 않는다) */
export const LIFE_FAMILY_SOURCE = {
  id: 'family', name: '가족 구성원', src: 'rtdb', path: 'secure/personal/family',
  need: '가족 구성원(/secure/personal/family) — 일정·여행 기록의 연결 대상',
  note: '화면 탭에서는 제외 · 원본 기록 유지'
};

/* 건강 기록 원본 — v36(2026-12-08 대표 지시)으로 화면 탭은 '복권'으로 바뀌었지만
   이미 저장된 기록(/secure/personal/health)은 지우지 않는다. 저장 형식은 data/personal.js 에 남긴다. */
export const LIFE_HEALTH_SOURCE = {
  id: 'health', name: '건강 기록', src: 'rtdb', path: 'secure/personal/health',
  need: '건강 기록(/secure/personal/health) — 진료·검사·복용약·건강기록',
  note: '화면 탭 제외 · 원본 기록 유지'
};

/* 자동이체 기록 원본 — v37(2026-12-09 대표 지시)으로 화면 탭을 없앴지만
   이미 저장된 기록(/secure/personal/autopay)은 지우지 않는다. 저장 형식은 data/personal.js 에 남긴다. */
export const LIFE_AUTOPAY_SOURCE = {
  id: 'autopay', name: '자동이체', src: 'rtdb', path: 'secure/personal/autopay',
  need: '자동이체 기록(/secure/personal/autopay) — 항목명·출금일·금액·계좌',
  note: '화면 탭 제외 · 원본 기록 유지'
};

/* 자산·신규사업 영역은 2026-12-08 대표 지시로 화면에서 제거했다(홈 카드·네비게이션·라우팅·하위 탭).
   어떤 시트·탭이 필요한지(원본 계약)는 지우지 않고 여기에 내부 기록으로 남긴다.
   AREAS 에는 넣지 않는다 → 화면·라우팅·관련 업무에 노출되지 않는다. */
export const RETIRED_AREA_SOURCES = [
  {
    id: 'asset', name: '자산', note: '2026-12-08 화면 제거 · 원본 기록 정의 유지',
    tabs: [
      { id: 'account', name: '계좌', src: 'sheets', need: '자산 시트 · 탭 "계좌" (은행 · 잔액 · 기준일)' },
      { id: 'card', name: '카드', src: 'sheets', need: '자산 시트 · 탭 "카드" (카드 · 결제일 · 사용액)' },
      { id: 'tax', name: '세금', src: 'sheets', need: '세금 시트 (항목 · 기한 · 금액 · 납부여부)' },
      { id: 'invest', name: '투자', src: 'sheets', need: '투자 시트 (종목 · 금액 · 수익률)' }
    ]
  },
  {
    id: 'biz', name: '신규사업', note: '2026-12-08 화면 제거 · 원본 기록 정의 유지',
    tabs: [
      { id: 'idea', name: '아이디어', src: 'sheets', need: '신규사업 시트 · 탭 "아이디어" (후보 · 근거 · 담당)' },
      { id: 'market', name: '시장조사', src: 'sheets', need: '신규사업 시트 · 탭 "시장조사" (시장 · 규모 · 출처)' },
      { id: 'test', name: '검증', src: 'sheets', need: '신규사업 시트 · 탭 "검증" (가설 · 결과 · 판정)' },
      { id: 'experiment', name: '실험', src: 'sheets', need: '신규사업 시트 · 탭 "실험" (기간 · 비용 · 결과)' }
    ]
  }
];

export const TAB_TOTAL = AREAS.reduce((n, a) => n + a.tabs.length, 0);   /* 16 */

export function areaOf(id){ return AREAS.find(a => a.id === id) || null; }
export function tabOf(areaId, tabId){
  const a = areaOf(areaId);
  return a ? a.tabs.find(t => t.id === tabId) || null : null;
}
/* 구 라우트(#/a/store/cost · #/a/people/skill · #/a/life/family 등)는 null → 화면이 기본 탭으로 폴백한다.
   제거된 영역(#/a/asset · #/a/biz)은 areaOf 가 null → boot 가 홈(#/)으로 되돌린다. */
export function areaStatus(a){
  const kinds = a.tabs.map(t => t.kind);
  if (kinds.every(k => k === 'linked')) return 'linked';
  if (kinds.some(k => k === 'linked' || k === 'partial')) return 'partial';
  return 'none';
}
export const KIND_LABEL = { linked: '연동', partial: '일부 연동', none: '미연동' };
