/* ─────────────────────────────────────────────────────────────
   data/sources.js — 6개 영역 × 30개 하위 탭의 정의와 데이터 출처.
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
    keywords: ['매출', '리뷰', '배민', '요기요', '도미노', '정산', '재고', '푸드코스트', '단체', '메뉴', '손익'],
    tabs: [
      { id: 'sales', name: '매출', kind: 'none', src: 'sheets',
        fields: { 'NET SALES': '정산값', 'TOTAL PIE': '정산값' },
        need: '도미노 금촌점 정산 시트 · 탭 "매출" (일자 · NET SALES · TOTAL PIE)' },
      { id: 'profit', name: '순익', kind: 'none', src: 'sheets', need: '정산 시트 · 탭 "손익" (순익 · 재료비 · 인건비)' },
      { id: 'cost', name: '비용', kind: 'none', src: 'sheets', need: '정산 시트 · 탭 "비용" (항목 · 금액 · 결제수단)' },
      { id: 'stock', name: '재고', kind: 'none', src: 'sheets', need: '재고 시트 · 탭 "재고" (품목 · 수량 · 단위 · 기준일)' },
      { id: 'reviews', name: '리뷰', kind: 'linked', src: 'rtdb', provider: 'reviews' },
      { id: 'group', name: '단체주문', kind: 'none', src: 'sheets', need: '단체주문 시트 (일시 · 인원 · 금액 · 담당)' }
    ]
  },
  {
    id: 'people', name: '인사', icon: 'people', tone: 'people',
    summary: '근무표 · 급여 · 교육',
    owners: ['코코볼', '포포'],
    keywords: ['근무', '급여', '연차', '상여', '보건증', '교육', '채용', '숙련', '인사', '직원', '출근'],
    tabs: [
      { id: 'schedule', name: '근무표', kind: 'linked', src: 'rtdb', provider: 'schedule' },
      { id: 'skill', name: '숙련도', kind: 'none', src: 'sheets', need: '인사 시트 · 탭 "숙련도" (직원 · 업무 · 단계)' },
      { id: 'payroll', name: '급여', kind: 'none', src: 'sheets', need: '급여 시트 (직원 · 지급월 · 실지급액)' },
      { id: 'leave', name: '연차', kind: 'none', src: 'sheets', need: '연차 시트 (직원 · 발생 · 사용 · 잔여)' },
      { id: 'bonus', name: '상여', kind: 'none', src: 'sheets', need: '상여 시트 (직원 · 지급월 · 금액)' },
      { id: 'health', name: '보건증', kind: 'none', src: 'sheets', need: '보건증 시트 (직원 · 발급일 · 만료일)' },
      { id: 'education', name: '교육', kind: 'none', src: 'sheets', need: '교육 시트 (일자 · 대상 · 과정 · 이수)' }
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
      { id: 'revenue', name: '수익', kind: 'none', src: 'sheets', need: '콘텐츠 수익 시트 (월 · 채널 · 금액)' },
      { id: 'shorts', name: '숏폼', kind: 'linked', src: 'rtdb', provider: 'shorts' }
    ]
  },
  {
    id: 'asset', name: '자산', icon: 'asset', tone: 'asset',
    summary: '계좌 · 카드 · 세금',
    owners: ['코코볼'],
    keywords: ['계좌', '카드', '세금', '투자', '자산', '정산', '가계부', '대출', '보험'],
    tabs: [
      { id: 'account', name: '계좌', kind: 'none', src: 'sheets', need: '자산 시트 · 탭 "계좌" (은행 · 잔액 · 기준일)' },
      { id: 'card', name: '카드', kind: 'none', src: 'sheets', need: '자산 시트 · 탭 "카드" (카드 · 결제일 · 사용액)' },
      { id: 'tax', name: '세금', kind: 'none', src: 'sheets', need: '세금 시트 (항목 · 기한 · 금액 · 납부여부)' },
      { id: 'invest', name: '투자', kind: 'none', src: 'sheets', need: '투자 시트 (종목 · 금액 · 수익률)' }
    ]
  },
  {
    id: 'life', name: '개인', icon: 'life', tone: 'life',
    summary: '가족 · 건강 · 여행',
    owners: ['코코볼'],
    keywords: ['여행', '가족', '건강', '일정', '오사카', '만다라트', '로드맵', '비발디', '생활', '복약', '약국', '병원'],
    tabs: [
      { id: 'family', name: '가족', kind: 'none', src: 'sheets', need: '가족 시트 (구성 · 생일 · 기념일)' },
      { id: 'health', name: '건강', kind: 'none', src: 'sheets', need: '건강 기록 (검진일 · 수치 · 복용)' },
      { id: 'travel', name: '여행', kind: 'none', src: 'sheets', need: '여행 시트 (일정 · 예약 · 경비)' },
      { id: 'schedule', name: '일정', kind: 'none', src: 'calendar', need: '일정 원본(구글 캘린더 또는 시트) — 지금은 셋톡에서 확인' },
      { id: 'mandalart', name: '2027 만다라트', kind: 'none', src: 'sheets', need: '2027 만다라트 시트 (8영역 · 핵심 목표)' }
    ]
  },
  {
    id: 'biz', name: '신규사업', icon: 'biz', tone: 'biz',
    summary: '아이디어 · 조사 · 검증',
    owners: ['닷', '포포'],
    keywords: ['사업', '시장', '조사', '아이디어', '검증', '실험', '신규', '수익', '상권', '자격', '부업'],
    tabs: [
      { id: 'idea', name: '아이디어', kind: 'none', src: 'sheets', need: '신규사업 시트 · 탭 "아이디어" (후보 · 근거 · 담당)' },
      { id: 'market', name: '시장조사', kind: 'none', src: 'sheets', need: '신규사업 시트 · 탭 "시장조사" (시장 · 규모 · 출처)' },
      { id: 'test', name: '검증', kind: 'none', src: 'sheets', need: '신규사업 시트 · 탭 "검증" (가설 · 결과 · 판정)' },
      { id: 'experiment', name: '실험', kind: 'none', src: 'sheets', need: '신규사업 시트 · 탭 "실험" (기간 · 비용 · 결과)' }
    ]
  }
];

export const TAB_TOTAL = AREAS.reduce((n, a) => n + a.tabs.length, 0);   /* 30 */

export function areaOf(id){ return AREAS.find(a => a.id === id) || null; }
export function tabOf(areaId, tabId){
  const a = areaOf(areaId);
  return a ? a.tabs.find(t => t.id === tabId) || null : null;
}
export function areaStatus(a){
  const kinds = a.tabs.map(t => t.kind);
  if (kinds.every(k => k === 'linked')) return 'linked';
  if (kinds.some(k => k === 'linked' || k === 'partial')) return 'partial';
  return 'none';
}
export const KIND_LABEL = { linked: '연동', partial: '일부 연동', none: '미연동' };
export const SETTOK = 'https://chat.gonipro.app/';
