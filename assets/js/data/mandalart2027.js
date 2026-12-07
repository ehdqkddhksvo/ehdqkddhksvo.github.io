/* ─────────────────────────────────────────────────────────────
   data/mandalart2027.js — 2027 만다라트 원본 (9×9 빙고형)
   ─────────────────────────────────────────────────────────────
   원본: `1-2027_mandalart_original.md` (ChatGPT '피티' 작성본 · 2026-12-03)
    · 중심 목표: "돈은 더 많이 일은 더 적게 삶은 더 자유롭게"
    · 중심 칸: "경제적 자유 시간의 자유"
    · 8개 영역 × 8개 실행 항목 = 64칸 — 원문 표기를 그대로 옮겼다. 새로 만들거나 보완하지 않는다.
    · 8대 목표별 실행 계획(원문 64줄)은 영역별 참고 목록으로 함께 보관한다(칸과 1:1 대응은
      원문 문서가 말한 대로이므로, 화면에서는 영역 단위 참고로만 보여 준다).
   ───────────────────────────────────────────────────────────── */

export const MANDALART_CENTER = '돈은 더 많이 일은 더 적게 삶은 더 자유롭게';
export const MANDALART_CENTER_CELL = '경제적 자유 시간의 자유';
export const MANDALART_YEAR = 2027;

export const MANDALART_AREAS = [
  {
    no: 1, name: '매장 경영', def: '안정적인 사업 수익',
    cells: [['매출 분석', '순수익 증가', '인건비 절감'], ['배달 손익', null, '단체주문 확대'], ['재고·로스 관리', '운영 매뉴얼', '부점장 위임']],
    steps: ['매출보다 순수익 중심으로 관리', '요일별 적정 인력 배치', '배달비·재고·폐기 손실 분석', '단체주문 거래처 확보',
      '매장 고정비 및 변동비 절감', '업무별 운영 매뉴얼 완성', '부점장에게 일상 운영 위임', '일주일간 매장에 가지 않아도 정상 운영']
  },
  {
    no: 2, name: '인사관리', def: '직원이 알아서 일하는 매장',
    cells: [['직원 인사카드', '성향·MBTI', '급여·상여금'], ['연차·휴가', null, '근태 관리'], ['교육·숙련도', '면담 기록', '장기근속']],
    steps: ['직원별 통합 인사카드 구축', 'MBTI·업무 성향·소통 방식 파악', '급여·상여금·복지 지급 기준 정리', '연차·휴가 자동 관리',
      '근무표·근태 기록 연동', '교육·레시피 시험·숙련도 관리', '칭찬·면담·주의·개선 이력 관리', '직원 장기근속 및 업무 안정화']
  },
  {
    no: 3, name: '콘텐츠 사업', def: '지속적인 자동 수익',
    cells: [['검색 상위노출', '수익형 콘텐츠', '쇼핑커넥트'], ['기존 글 개선', null, '숏폼 수익화'], ['브랜드 협업', '발행 자동화', '수익 분석']],
    steps: ['네이버 검색 상위노출 확대', '수익성 높은 키워드 선점', '쇼핑커넥트 구매 전환율 개선', '기존 콘텐츠 수익화 및 재발행',
      '숏폼 콘텐츠 수익화', '브랜드 협업 및 체험단 관리', '원고·이미지 제작 자동화', '콘텐츠별 실제 수익 분석']
  },
  {
    no: 4, name: '자산관리', def: '경제적 자유',
    cells: [['사업·가계 분리', '순자산 관리', '월 저축 목표'], ['고정비 절감', null, '세금 준비'], ['장기 투자', '부채 관리', '은퇴자금']],
    steps: ['사업비와 가계 생활비 분리', '전체 순자산 현황 파악', '월별 저축 목표 설정', '불필요한 고정비 및 구독료 절감',
      '부가세·종합소득세 준비', '장기 투자 계획 수립', '부채 및 이자 비용 관리', '목표 자산과 은퇴자금 계산']
  },
  {
    no: 5, name: 'AI 자동화', def: '나를 대신하는 비서',
    cells: [['비서 6명 협업', '공통 기억 저장소', '대화 기반 기록'], ['서비스 연동', null, '자발적 제안'], ['토큰 절약', '자동 브리핑', '최소 입력']],
    steps: ['비서 6명 독립 업무 및 협업', '공통 기억 저장소 구축', 'ChatGPT·피클 간 정보 전달', '대화·사진·파일 기반 기록',
      '기존 서비스 및 데이터 연동', '비서들의 자발적 개선 제안', 'AI 사용량·토큰·비용 절감', '대표 결정 사항만 자동 브리핑']
  },
  {
    no: 6, name: '건강관리', def: '건강하고 활력 있는 삶',
    cells: [['체중 관리', '혈당 관리', '콜레스테롤 관리'], ['규칙적인 운동', null, '수면 관리'], ['건강검진', '식습관 개선', '골프·체력']],
    steps: ['무리 없는 체중 관리', '혈당 수치 관리', '콜레스테롤 관리', '주 3회 운동 유지',
      '충분한 수면 확보', '정기 건강검진', '알레르기를 고려한 식습관 개선', '골프 및 기초 체력 향상']
  },
  {
    no: 7, name: '가족·여행', def: '함께하는 행복한 시간',
    cells: [['가족 여행', '부부 데이트', '부모님 챙기기'], ['자녀와 추억', null, '기념일 관리'], ['여행 예산', '여유로운 일정', '가족 건강']],
    steps: ['정기적인 가족 여행', '부부만의 데이트 시간', '양가 부모님 챙기기', '자녀와 다양한 추억 만들기',
      '생일 및 기념일 관리', '연간 여행 예산 확보', '무리 없는 여유로운 여행', '가족 건강 및 중요 일정 관리']
  },
  {
    no: 8, name: '개인 성장·여유', def: '내가 원하는 일상',
    cells: [['주 2일 휴무', '업무시간 단축', '취미 생활'], ['충분한 휴식', null, '새로운 경험'], ['충동소비 줄이기', '목표 점검', '나만의 시간']],
    steps: ['주 2일 완전한 휴무 목표', '직접 일하는 시간 줄이기', '골프 등 취미 즐기기', '아무것도 하지 않는 휴식',
      '새로운 경험과 배움', '불필요한 소비 줄이기', '매월 목표 달성 여부 점검', '누구에게도 방해받지 않는 나만의 시간']
  }
];

export const MANDALART_TOTAL = MANDALART_AREAS.reduce((n, a) => n + a.cells.flat().filter(Boolean).length, 0);   /* 64 */

/* 9×9 배치 — 가운데 블록이 영역 이름판, 나머지 8블록이 각 영역의 실행 칸 */
const BLOCK_OF_AREA = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 5, 6: 6, 7: 7, 8: 8 };
export function areaOf(no){ return MANDALART_AREAS.find(a => a.no === Number(no)) || null; }
export function cellKey(areaNo, r, c){ return `a${areaNo}-${r}-${c}`; }

/** 9×9 = [{r,c,kind,text,key,areaNo}] (kind: goal·areaName·item) */
export function buildGrid(){
  const grid = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) grid.push({ r, c, kind: 'empty', text: '', key: '', areaNo: 0 });
  const at = (r, c) => grid[r * 9 + c];
  /* 가운데 블록 (3..5) */
  const centerNames = [
    ['매장 경영', '인사관리', '콘텐츠 사업'],
    ['자산관리', null, 'AI 자동화'],
    ['건강관리', '가족·여행', '개인 성장·여유']
  ];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++){
    const cell = at(3 + i, 3 + j);
    if (i === 1 && j === 1){ cell.kind = 'goal'; cell.text = MANDALART_CENTER_CELL; continue; }
    const name = centerNames[i][j];
    const area = MANDALART_AREAS.find(a => a.name === name);
    cell.kind = 'areaName'; cell.text = name || ''; cell.areaNo = area ? area.no : 0;
  }
  /* 영역 블록 */
  for (const area of MANDALART_AREAS){
    const b = BLOCK_OF_AREA[area.no];
    const br = Math.floor(b / 3) * 3, bc = (b % 3) * 3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++){
      const cell = at(br + i, bc + j);
      if (i === 1 && j === 1){ cell.kind = 'areaName'; cell.text = area.name; cell.areaNo = area.no; continue; }
      const text = area.cells[i][j];
      if (!text){ cell.kind = 'empty'; continue; }
      cell.kind = 'item'; cell.text = text; cell.areaNo = area.no; cell.key = cellKey(area.no, i, j);
    }
  }
  return grid;
}
export function itemKeys(){
  const keys = [];
  for (const area of MANDALART_AREAS) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++){
    if (i === 1 && j === 1) continue;
    keys.push(cellKey(area.no, i, j));
  }
  return keys;
}
/** 완료 집합 정리 — 원본 64칸 키만 남긴다(지어낸 키 무시) */
export function cleanDone(done){
  const valid = new Set(itemKeys());
  const out = {};
  if (!done || typeof done !== 'object') return out;
  for (const [k, v] of Object.entries(done)) if (v && valid.has(k)) out[k] = true;
  return out;
}
export function doneCount(done){
  return Object.keys(cleanDone(done)).length;
}
export function toggleDone(done, key){
  const out = cleanDone(done);
  if (!new Set(itemKeys()).has(key)) return out;
  if (out[key]) delete out[key]; else out[key] = true;
  return out;
}
/** 완료 칸이 속한 영역별 집계 (N/8) */
export function areaProgress(done){
  const clean = cleanDone(done);
  return MANDALART_AREAS.map(a => ({
    no: a.no, name: a.name,
    done: Object.keys(clean).filter(k => k.startsWith('a' + a.no + '-')).length,
    total: 8
  }));
}
export function mergeDone(a, b){
  return cleanDone({ ...(a || {}), ...(b || {}) });
}
