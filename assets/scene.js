/* ═══════════════════════════════════════════════════════════════════
   Pickle Office · scene.js  (v8 리뉴얼 — 2026-11-30)
   ─ 새 3D 미니어처 배경(office-base-v8.webp)에 맞춘 좌표·레이어 정렬
   ─ 7인 8방향 스프라이트 + 실제 착석/휴식 + 웨이포인트 그래프 이동
   ─ 1·2층 전 창문 파주 실시간 날씨·시간대 연동 (창문 마스크 안쪽만)
   ─ 핀치 줌·가로 전체화면 · office/collab + 업무 협업(supporters/subTasks) 연동
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const Q = (s, r) => (r || document).querySelector(s);
  const QA = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = n => String(n).padStart(2, '0');
  const scene = Q('#scene');
  const stage = Q('#stage');
  if (!scene || !stage) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function kst() {
    return new Date(Date.now() + (new Date().getTimezoneOffset() * 60000) + 9 * 3600000);
  }

  /* ── 캐릭터 정의 ─────────────────────────────────────────── */
  const CHARS = [
    { name: '포포', key: 'popo',   role: '비서실장 · 총괄' },
    { name: '슈슈', key: 'shushu', role: '작가 · 영상' },
    { name: '슈디', key: 'shudi',  role: '개발·디자인 · 품질검수' },
    { name: '피티', key: 'piti',   role: 'ChatGPT 콘텐츠 · 분석' },
    { name: '대표', key: 'ceo',    role: '대표실', boss: true },
    { name: '페페', key: 'pepe',   role: '일정 · 발행 · 성과' },
    { name: '코코볼', key: 'cocoball', role: '사업 운영 · 개인 비서' }
  ];
  const CHAR_BY = {};
  CHARS.forEach(c => { CHAR_BY[c.name] = c; });
  const ASSET = 'assets/chars/';
  const IDS = 'assets/id_';        /* 사원증 증명사진 (id_<key>.png) */

  /* ── 캐릭터 크기: 모든 자리에서 하나의 값 ─────────────────
     v9(대표님 지시 -mx2ob6e269y35): 캐릭터가 한눈에 더 크게 보이도록
     v8 값에서 16% 키웠다(17.2% → 20.0%, 발끝 기준). 앉은 자리는 엉덩이(hip)를
     좌석에 그대로 맞춘 채 몸통만 커지므로 책상·의자에서 어긋나지 않는다.
     스프라이트는 512 캔버스에서 발끝 y=480 으로 정규화되어 있어 포즈별 보정이 없다.
     회의실은 2층 안쪽(먼 쪽)이라 원근상 작게 — 좌석 간격에 맞춘 값(12.4% → 14.4%). */
  const CHAR_H = 20.0;
  const MEET_H = 14.4;
  /* 앉은 자세에서 다리(스프라이트 아래쪽)를 부드럽게 지우는 페이드 시작·끝 높이 */
  const FADE_FROM = 62, FADE_TO = 94;
  const FOOT_RATIO = 480 / 512;      /* 스프라이트 안에서 발끝이 있는 높이 */

  /* ── 좌표(%) ─────────────────────────────────────────────────
     SPOTS = 실제 착석·휴식 자리 (x, y = 발끝 기준점, node = 출입 통로)
     NODES = 통로 웨이포인트, EDGES = 무방향 연결
     ─────────────────────────────────────────────────────────── */
  const NODES = {
    /* ── 계단 (1층 바닥 → 2층 복도) ── */
    stairFoot:   [6.6, 93.0],
    stair1:      [9.5, 84.0],
    stair2:      [12.0, 72.0],
    stair3:      [14.0, 61.0],
    stair4:      [16.2, 52.0],
    stair5:      [18.6, 44.0],
    stairTop:    [20.6, 39.5],
    /* ── 2층 복도 ── */
    f2land:      [24.5, 35.4],
    f2w:         [29.5, 33.6],
    f2c1:        [37.0, 33.6],
    f2c2:        [45.0, 33.6],
    f2e1:        [55.0, 33.6],
    f2e2:        [65.0, 33.6],
    f2lounge:    [74.0, 33.4],
    f2far:       [84.0, 33.2],
    meetDoor:    [27.6, 32.2],
    meetNear:    [22.6, 31.6],
    meetFar:     [17.5, 23.6],
    /* ── 1층 바닥 ── */
    aisleA1:     [37.0, 61.5],
    aisleA2:     [47.0, 61.5],
    aisleA3:     [58.0, 61.5],
    aisleA4:     [70.0, 61.5],
    westFloor:   [19.0, 66.0],
    westDoor:    [21.0, 74.0],
    deskTop1:    [27.8, 70.6],
    deskTop2:    [47.2, 70.6],
    deskTop3:    [67.5, 70.6],
    gapA:        [39.2, 71.4],
    gapB:        [60.4, 71.4],
    southGapA:   [39.2, 90.0],
    southGapB:   [60.4, 90.0],
    southW:      [21.5, 95.5],
    southC1:     [33.0, 96.2],
    southC2:     [45.0, 96.6],
    southC3:     [57.0, 96.6],
    southE:      [81.0, 93.4]
  };

  const SPOTS = {
    /* 1층 책상 6석 — 뒷줄 포포·슈슈·슈디 / 앞줄 피티·페페·코코볼
       v9e(지시 -mx2rjmk68q70b): 배경 그림의 **의자 방석**을 기준으로 다시 잡았다.
       hip = 앉은 스프라이트의 엉덩이가 놓이는 화면 %.
       v9j(지시 -mx3239brn8x9r "얘네 엉덩이가 다보이는데?" / -mx32ea5c6t441 "슈디도 엉덩이 비친다"):
       앞줄·뒷줄 모두 의자 등받이 전경(fg-chair-d1~d6)을 캐릭터 **앞**(z 8500/9600)에 두고,
       등받이 좌우로 삐져나오던 엉덩이·허벅지는 .chairfade 마스크로 지운다. legfade(허리 위가
       반투명해져 팬더 로고가 비쳐 보임)는 책상 착석에서 더 쓰지 않는다.
       x = 의자 등받이 가운데(뒷줄 28.35/48.10/68.40, 앞줄 26.0/47.9/70.3). */
    d1:        { x: 28.35, y: 76.5, hip: 74.0, node: 'deskTop1' },
    d2:        { x: 48.10, y: 76.5, hip: 74.2, node: 'deskTop2' },
    d3:        { x: 68.40, y: 76.5, hip: 74.5, node: 'deskTop3' },
    d4:        { x: 26.00, y: 97.2, hip: 93.6, h: 21.6, node: 'southC1' },
    d5:        { x: 47.90, y: 97.2, hip: 93.6, h: 21.6, node: 'southC2' },
    d6:        { x: 70.30, y: 97.2, hip: 93.6, h: 21.6, node: 'southC3' },
    /* 2층 대표실 — 갈색 의자 앞 책상
       v9h(지시 -mx2z0ywiyq4ua "대표이미지 잘렸어"): 책상 전경(fg-ceo)의 윗선이 24.34%라
       hip 25.0·h 17.4 에서는 스프라이트의 63%만 보여 가슴에서 잘린 '얼굴만' 처럼 보였다.
       hip 23.4·h 19.0 이면 72%가 보여 어깨·팔·무릎 위까지 드러난다(실측: 머리끝 10.7%).
       hip 은 의자 방석(~25.5%)보다 높지만 책상 전경이 그 아래를 덮으므로 뜬 자리는 보이지 않는다. */
    ceo:       { x: 47.3, y: 30.9, hip: 25.0, node: 'f2c2', h: 19.0, zTop: 3100 },
    /* 회의실 좌석 — 긴 탁자 둘레. far = 창가쪽(탁자 뒤, 정면) · near = 카메라쪽(탁자 앞, 등)
       v9k(지시 -mx3452dvwc5fn "회의실 의자에 잘앉혀줘"): 배경 그림의 의자 방석을 픽셀 실측해
       near 좌석은 방석 윗면에 엉덩이가 닿게 맞췄다(배경 픽셀 283,303 / 373,312 → hip 32.0/33.0).
       far 쪽은 탁자 전경(fg-meet)이 하반신을 덮으므로 방석 높이(26.6%)에 앉혀 상체만 탁자 위로
       나오게 한다. far/near 의자 x 가 거의 같아(16.1/16.9, 22.0/22.3) 그대로 두면 앞사람이
       뒷사람을 통째로 가리므로 far 좌석 x 는 사이사이로 나누고(14.0/19.5/24.0), 끝자리
       의자(200,272 / 424,277 → 12.3/25.35)는 m6·m7 로 둔다(대표 포함 7명일 때 사용).
       원근에 맞춰 far h 12.8 · end h 13.2 · near h 13.8 — 배경 의자보다 캐릭터가 커서
       이 이상 키우면 의자를 덮어 '서 있는' 것처럼 보인다. */
    m1:        { x: 14.00, y: 26.7, hip: 25.4, node: 'meetFar', seat: 'far', h: 13.6 },
    m2:        { x: 19.50, y: 26.7, hip: 25.4, node: 'meetFar', seat: 'far', h: 13.6 },
    m3:        { x: 24.00, y: 26.9, hip: 25.6, node: 'meetFar', seat: 'far', h: 13.4 },
    /* near 쪽(카메라 앞) 참석자는 탁자보다 앞에 앉으므로 탁자 컷아웃(fg-meet,
       z 3200) 위에 그린다. 그냥 두면 등 뒤에서 목만 내민 모습이 된다. */
    m4:        { x: 16.95, y: 33.2, hip: 32.0, node: 'meetNear', seat: 'near', zTop: 3300, h: 13.8 },
    m5:        { x: 22.35, y: 34.2, hip: 33.0, node: 'meetNear', seat: 'near', zTop: 3300, h: 13.8 },
    m6:        { x: 12.30, y: 30.2, hip: 29.2, node: 'meetNear', seat: 'near', zTop: 3300, h: 13.2 },
    m7:        { x: 25.35, y: 30.2, hip: 29.2, node: 'meetNear', seat: 'near', zTop: 3300, h: 13.2 },
    /* 2층 휴게실 — 3인 소파 4석(sofa1~4) + 2인 러브시트 2석(sofa5~6) = 총 6석
       v9e(지시 -mx2rjmk68q70b): 6명이 전원 소파에 앉도록 3인 소파를 4석으로 나눠 쓴다.
       v9h(지시 -mx2z38aogvjol "2층휴게실에 앉아있는거 위치이상해"): 배경 픽셀 기준으로
       방석 윗면은 두 소파 모두 25.4~27.4%(등받이 이음선 25.4, 앞옆 27.4)이고 바닥은 31%.
       hip 26.3 이면 엉덩이가 방석 중간에 앉고 발끝이 31%(바닥)에 닿는다 — 이전 25.2/25.9 는
       엉덩이가 등받이 이음선에 걸려 상체만 쏟아져 나온 '서 있는' 모습이었다.
       피티 보정값(-P7fWSx23L9wkursqG4h): sofa4 x 92.2 는 오른쪽 팔걸이에 걸쳤다 →
       4석 79.8/83.1/86.4/89.7, 러브시트 70.0/73.5 로 다시 나눴다.
       소파 정면의 원형 커피 테이블은 전경 레이어(fg-lounge-table, z 3000)로 덮어
       앉은 캐릭터의 다리가 테이블 위로 올라오지 않게 한다. */
    sofa1:     { x: 79.8, y: 31.9, hip: 26.3, node: 'f2lounge', h: 15.3 },
    sofa2:     { x: 83.1, y: 32.0, hip: 26.3, node: 'f2lounge', h: 15.3 },
    sofa3:     { x: 86.4, y: 32.2, hip: 26.3, node: 'f2lounge', h: 15.3 },
    sofa4:     { x: 89.7, y: 32.4, hip: 26.3, node: 'f2far', h: 15.3 },
    sofa5:     { x: 70.0, y: 32.0, hip: 26.3, node: 'f2lounge', h: 15.3 },
    sofa6:     { x: 73.5, y: 32.0, hip: 26.3, node: 'f2lounge', h: 15.3 },
    /* 휴게실 입구에 서서 커피를 드는 자리 — 소파 6석이 다 찼을 때만 쓰는 예비 자리.
       1층에는 휴식·대기 자리를 두지 않는다(대표님 지시 -mx2q3fm91pgw1). */
    standLounge: { x: 77.4, y: 30.3, node: 'f2lounge', h: 17.0 },
    /* 서서 말하는 자리 (보고·오류·승인 대기) */
    stand1:    { x: 41.0, y: 32.6, node: 'f2c1' },
    stand2:    { x: 49.0, y: 32.6, node: 'f2c2' },
    stand3:    { x: 33.0, y: 32.8, node: 'f2w' }
  };

  const EDGES = [
    /* 계단 */
    ['stairFoot', 'stair1'], ['stair1', 'stair2'], ['stair2', 'stair3'], ['stair3', 'stair4'],
    ['stair4', 'stair5'], ['stair5', 'stairTop'], ['stairTop', 'f2land'],
    /* 2층 복도 */
    ['f2land', 'f2w'], ['f2w', 'f2c1'], ['f2c1', 'f2c2'], ['f2c2', 'f2e1'],
    ['f2e1', 'f2e2'], ['f2e2', 'f2lounge'], ['f2lounge', 'f2far'],
    /* 회의실 */
    ['f2land', 'meetDoor'], ['meetDoor', 'meetNear'], ['meetDoor', 'meetFar'], ['meetNear', 'meetFar'],
    /* 1층 바닥 */
    ['stairFoot', 'southW'], ['southW', 'southC1'], ['southC1', 'southC2'],
    ['southC2', 'southC3'], ['southC3', 'southE'],
    ['southC1', 'southGapA'], ['southC3', 'southGapB'],
    ['southGapA', 'gapA'], ['southGapB', 'gapB'],
    ['gapA', 'deskTop1'], ['gapA', 'deskTop2'], ['gapB', 'deskTop2'], ['gapB', 'deskTop3'],
    ['gapA', 'aisleA1'], ['gapB', 'aisleA3'],
    ['deskTop1', 'aisleA1'], ['deskTop2', 'aisleA2'], ['deskTop3', 'aisleA4'],
    ['aisleA1', 'aisleA2'], ['aisleA2', 'aisleA3'], ['aisleA3', 'aisleA4'],
    ['aisleA1', 'westFloor'], ['westFloor', 'westDoor'], ['westDoor', 'deskTop1'],
    ['southE', 'southGapB']
  ];

  const ADJ = {};
  Object.keys(NODES).forEach(k => { ADJ[k] = []; });
  EDGES.forEach(([a, b]) => { ADJ[a].push(b); ADJ[b].push(a); });

  /* 전경 레이어 z — 새 배경에는 전경 컷아웃이 없다(가구와 인물의 앞뒤는
     캐릭터 발끝 y 로 정하는 z 순서만 쓴다). 아래 표는 남겨 둔 호환용. */
  /* 'fg-desks-back' 은 배경과 같은 픽셀의 1층 책상 앞면 복사본이다. 예전에는 8500 으로
     캐릭터 위에 얹혀 앉은 캐릭터의 몸통을 책상 상판 높이에서 잘라 버렸다. 배경과
     똑같은 그림이므로 1층 캐릭터(가장 낮은 z 7160)보다 아래(7000)에 두면 화면은
     그대로이면서 캐릭터를 가리지 않는다. (지시 -mx2rjmk68q70b) */
  const FG_Z = { 'fg-ceo': 3300, 'fg-meet': 3200, 'fg-cafe': 6150, 'fg-desks-back': 7000,
    /* 의자 등받이 전경 — 착석한 캐릭터의 허리·다리를 가린다.
       뒷줄 캐릭터 z = 100+74×100 ≈ 7500 → 등받이가 그보다 위에서 앞을 막는다. */
    'fg-chair-d1': 8500, 'fg-chair-d2': 8500, 'fg-chair-d3': 8500,
    /* 앞줄 의자 등받이도 캐릭터 '앞'에 둔다 — 뒷줄과 같은 방식.
       v9i까지는 등받이를 캐릭터 뒤(8000)로 내리고 하반신을 legfade 로 지웠는데,
       그러면 반투명해진 엉덩이·다리가 등받이 팬더 로고 위로 비쳐 보였다(지시 -mx3239brn8x9r).
       앞줄 캐릭터 z = 100 + 93.6×100 = 9460 → 등받이를 9600 으로 올려 엉덩이·다리를
       불투명한 등받이 뒤에 완전히 가린다. 등받이 윗선(87.9%) 위로는 상체·어깨·머리가 나온다. */
    'fg-chair-d4': 9600, 'fg-chair-d5': 9600, 'fg-chair-d6': 9600,
    /* 대표실 의자 등받이는 캐릭터 '뒤'에 둔다 — 대표 좌석(zTop 3100)·책상 전경
       fg-ceo(3300) 사이에 놓아, 등받이가 얼굴을 가리지 않고 책상이 하반신을 덮는다. */
    'fg-chair-ceo': 3000,
    /* 2층 휴게실 커피 테이블 — 소파에 앉은 캐릭터(z = 100 + hip×100 ≈ 2570)보다
       앞, 휴게실에 서 있는 캐릭터(f2lounge 3440)·1층보다는 뒤에 둔다. */
    'fg-lounge-table': 3000 };
  function applyLayerZ() {
    Object.keys(FG_Z).forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.zIndex = String(FG_Z[id]);
    });
  }

  /* ── 상태 계산 ──────────────────────────────────────────── */
  const ONLINE_MS = 180000;

  function assistRows() {
    try { return (typeof assistList === 'function') ? assistList() : []; } catch (e) { return []; }
  }
  function taskOf(name) {
    try {
      const list = (typeof allTasks === 'function') ? allTasks() : [];
      return list.filter(t => t.owner === name);
    } catch (e) { return []; }
  }
  function presenceFor(a) {
    try {
      const P = (typeof S !== 'undefined' && S.presence) || {};
      if (a && a.id && P[a.id]) return P[a.id];
      const byName = Object.values(P).find(p => p && p.name === (a && a.name));
      return byName || null;
    } catch (e) { return null; }
  }
  const SYNC_FOR = { '포포': ['reviews', 's01', 's03'], '슈슈': ['s02', 's04', 's05'], '피티': ['shorts', 's06'], '슈디': [] };
  function syncOf(key) {
    try { return (window.__S_SYNC && window.__S_SYNC[key]) || null; } catch (e) { return null; }
  }
  const DISCONNECTED = /offline|off(라인)?|연결\s*끊|disconnect/i;

  /* ── 협업 · 회의 상태 (Firebase office/collab) ──────────────────
     실제 협업/회의 데이터만 쓴다. 데이터가 없으면 회의를 연출하지 않는다.
     지원 형태:
       office/collab = {
         active: true,                      // false 면 종료
         mode: 'all' | 'ceo' | 'partial',   // 생략 시 참여자로 판단
         topic: '주간 근무표 개편',
         host: '포포',
         participants: ['포포','슈슈'] 또는 {포포:true, 슈슈:true},
         startedAt, endsAt(선택)
       }
     mode 'all'  = 포포 주관 전체 회의(대표 제외 6명, 필요하면 participants 지정)
     mode 'ceo'  = 대표 참여 회의(별도 구분)
     그 외       = 일부 참여 협업 → 이름표 '협업 중' */
  const NAME_ALIAS = { '대표님': '대표', '예은님': '대표', 'ceo': '대표', 'popo': '포포', 'shushu': '슈슈',
    'shudi': '슈디', 'piti': '피티', 'pepe': '페페', 'cocoball': '코코볼' };
  function normName(n) {
    const s = String(n == null ? '' : n).trim();
    return NAME_ALIAS[s] || NAME_ALIAS[s.toLowerCase()] || s;
  }
  function nameList(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v.map(normName);
    if (typeof v === 'string') return v.split(/[,\s]+/).map(normName).filter(Boolean);
    if (typeof v === 'object') {
      return Object.keys(v).filter(k => v[k] !== false && v[k] != null).map(normName);
    }
    return [];
  }

  let COL = null;        /* 현재 협업/회의 상태 (null = 협업 없음) */
  let TCOL = null;       /* 업무 데이터(supporters·subTasks·collabMode)에서 본 협업 상태 */

  /* ── 업무 단위 협업 (office/tasks 의 supporters · subTasks · collabMode) ──
     · 주 담당자(owner) + 지원 담당자(supporters)가 함께 하는 진행 중 업무를 본다.
     · collabMode === 'meeting'  → 2층 회의실로 모인다
     · collabMode === 'parallel' → 각자 책상에서 작업
     · 완료 후 남은 업무가 없으면 휴식(기존 휴식 로직 그대로) */
  function collabTasksOf(name) {
    const list = (typeof allTasks === 'function') ? allTasks() : [];
    return list.filter(t => {
      if (t.status === '완료') return false;
      const isOwner = t.owner === name;
      const isSup = (t.supporters || []).indexOf(name) >= 0;
      if (!isOwner && !isSup) return false;
      return (t.supporters || []).length > 0 || !!t.collabMode || (t.subTasks || []).length > 0;
    }).map(t => Object.assign({ role: t.owner === name ? 'own' : 'support' }, t));
  }
  function readTaskCollab() {
    const list = (typeof allTasks === 'function') ? allTasks() : [];
    const act = list.filter(t => t.status !== '완료' && ((t.supporters || []).length || t.collabMode));
    if (!act.length) return null;
    const names = [];
    act.forEach(t => {
      [t.owner].concat(t.supporters || []).forEach(n => { if (CHAR_BY[n] && names.indexOf(n) < 0) names.push(n); });
    });
    const meet = act.some(t => t.collabMode === 'meeting');
    return { active: true, names, mode: meet ? 'meeting' : 'parallel', topic: act[0].title || '' };
  }

  function readCollab() {
    let raw = null;
    try { raw = (typeof S !== 'undefined' && S.collab) || null; } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return null;
    /* 혹시 현재 회의만 따로 들어온 경우 대응 */
    if (raw.current && typeof raw.current === 'object' && !raw.participants && !raw.topic) raw = raw.current;
    const now = Date.now();
    if (raw.active === false || raw.closed === true) return null;
    if (raw.endsAt && Number(raw.endsAt) < now) return null;

    let names = nameList(raw.participants || raw.members || raw.attendees || raw.people)
      .filter(n => !!CHAR_BY[n]);
    const explicit = names.length > 0;
    const topic = String(raw.topic || raw.title || raw.subject || raw.agenda || '').trim();
    const host = normName(raw.host || raw.owner || raw.by || raw.leader || '');
    let mode = String(raw.mode || raw.kind || raw.type || '').toLowerCase();
    if (!/^(all|full|ceo|partial|collab|meeting|team)$/.test(mode)) mode = '';
    if (mode === 'full' || mode === 'team') mode = 'all';
    if (!mode) mode = names.includes('대표') ? 'ceo' : (names.length >= 5 ? 'all' : 'partial');
    if (mode === 'ceo' && !names.includes('대표')) names = names.concat(['대표']);
    if (mode === 'all' && !explicit) {
      /* 포포 주관 전체 회의 = 대표를 뺀 전체 비서 */
      names = CHARS.filter(c => !c.boss).map(c => c.name);
    }
    if (!names.length && !topic) return null;     /* 근거 없음 → 연출하지 않음 */
    const kind = (mode === 'all' || mode === 'ceo') ? 'meeting' : 'collab';
    return {
      active: true, mode, kind, topic, host, names,
      ceo: mode === 'ceo' || names.includes('대표'),
      startedAt: Number(raw.startedAt || raw.at || raw.since || 0)
    };
  }

  /* 회의실 좌석 배정: 창가쪽(far) 3석 → 카메라쪽(near) 4석 순서로 앉힌다.
     앉는 순서는 고정 로스터를 따라 매번 같은 사람이 같은 자리에 앉는다. */
  const MEET_SEATS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];
  const MEET_ORDER = ['포포', '슈디', '슈슈', '피티', '페페', '코코볼', '대표'];
  /* v9k(지시 -mx33sz6dzotix "업무 지원중인건 개인pc에서해야지"):
     '업무 지원 중'(support)인 비서는 회의실이 아니라 1층 자기 책상(개인 PC)에 앉는다.
     회의실 좌석 로스터에서도 빼야 앞사람이 빠진 만큼 다른 사람 좌석이 밀리지 않는다. */
  function deskOnly(name) {
    if (!name || !CHAR_BY[name]) return false;
    if (COL && COL.active && (COL.names || []).indexOf(name) >= 0) return false;   /* 회의·협업 참여자 */
    const t = collabTasksOf(name)[0];
    return !!t && t.collabMode !== 'meeting' && t.role === 'support';
  }
  function meetingSeat(name) {
    /* v9j: 협업 참여자(office/collab)와 업무 협업 담당자(업무 supporters/subTasks)가
       함께 회의실에 모이므로, 좌석 로스터는 두 목록을 합쳐 만든다. 한쪽만 쓰면
       서로 다른 목록에 있는 두 사람이 같은 좌석에 겹쳐 앉았다(페페·슈슈 m3 중복). */
    const roster = [];
    const push = (arr) => (arr || []).forEach(n => {
      if (n && !deskOnly(n) && roster.indexOf(n) < 0) roster.push(n);
    });
    push(COL && COL.names);
    push(TCOL && TCOL.names);
    if (roster.indexOf(name) < 0 && !deskOnly(name)) roster.push(name);
    const sorted = roster.slice().sort((a, b) => {
      const ia = MEET_ORDER.indexOf(a), ib = MEET_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    let i = sorted.indexOf(name);
    if (i < 0) i = MEET_ORDER.indexOf(name);
    if (i < 0) i = 0;
    return MEET_SEATS[i % MEET_SEATS.length];
  }

  const SIT_BACK = !(/[?&]back=0\b/.test(location.search));  /* 업무 중 후면 착석(기본 켜짐) */

  /* ── 착석 전용 스프라이트 (v9) ────────────────────────────────
     서 있는 스프라이트를 의자에 내려 앉히던 방식을 없애고 포즈별 전용 이미지를 쓴다.
     512×512 캔버스 · 발끝 y=480 · 그림 높이 437 로 정규화되어 있다.
     에셋이 없으면 기존 방식으로 자동 폴백한다. */
  const SIT_ASSET = {
    popo:     { work: 'popo-sit-work.webp',     rest: 'popo-sit-rest.webp',     meet: 'popo-sit-meet.webp' },
    shushu:   { work: 'shushu-sit-work.webp',   rest: 'shushu-sit-rest.webp',   meet: 'shushu-sit-meet.webp' },
    shudi:    { work: 'shudi-sit-work.webp',    rest: 'shudi-sit-rest.webp',    meet: 'shudi-sit-meet.webp' },
    piti:     { work: 'piti-sit-work.webp',     rest: 'piti-sit-rest.webp',     meet: 'piti-sit-meet.webp' },
    pepe:     { work: 'pepe-sit-work.webp',     rest: 'pepe-sit-rest.webp',     meet: 'pepe-sit-meet.webp' },
    cocoball: { work: 'cocoball-sit-work.webp', rest: 'cocoball-sit-rest.webp', meet: 'cocoball-sit-meet.webp' },
    ceo:      { work: 'ceo-sit-work.webp',      rest: 'ceo-sit-rest.webp',      meet: 'ceo-sit-meet.webp' }
  };
  function sitSrc(c, kind) { const m = SIT_ASSET[c.key]; return (m && m[kind]) ? ASSET + m[kind] : null; }
  const SIT_OK = {};
  function sitReady(c, kind) { const k = c.key + ':' + kind; return SIT_OK[k] !== false && !!sitSrc(c, kind); }

  function stateOf(name) {
    const a = assistRows().find(x => x.name === name) || { name };
    const p = presenceFor(a);
    const now = Date.now();
    const live = !!(p && (now - Number(p.at || 0) < ONLINE_MS));
    const room = String((p && p.room) || '');
    const atext = String((a && a.status) || '');
    const tasks = taskOf(name);
    const doing = tasks.filter(t => t.status === '진행중');
    const recentDone = tasks.filter(t => t.status === '완료' && now - (t.at || 0) < 90000);
    const fresh = tasks.filter(t => now - (t.at || 0) < 25000);
    let running = false, syncErr = null;
    (SYNC_FOR[name] || []).forEach(k => {
      const s = syncOf(k);
      if (s && (s.status === 'running' || s.status === 'queued')) running = true;
      if (s && s.status === 'error') syncErr = s.error || '동기화 오류';
    });
    const title = (doing[0] && doing[0].title) || (tasks.find(t => t.status === '대기') || {}).title || '';
    const t2 = String(title);

    let st = 'rest';
    const dep = (typeof window !== 'undefined' && window.__DEPUTY) || null;
    const TC = collabTasksOf(name);
    const tc = TC[0] || null;
    if (dep && dep.active && name === dep.to) st = 'deputy';
    else if (dep && dep.active && name === dep.from) st = 'rest';   /* 사용량 소진 → 커피 마시며 휴식 */
    else if (p && (p.online === false || p.connected === false || p.alive === false || DISCONNECTED.test(String(p.status || '')))) st = 'offline';
    else if (syncErr || /오류|실패|에러/.test(atext)) st = 'error';
    else if (COL && COL.active && COL.names.indexOf(name) >= 0) st = COL.kind;   /* 회의·협업 참여 */
    else if (tc && tc.collabMode === 'meeting') st = tc.role === 'support' ? 'csupport' : 'cmeet';  /* 회의실 협업 */
    else if (tc && tc.role === 'support') st = 'support';                        /* 업무 지원 중 */
    else if (tc) st = 'collab';                                                  /* 협업 중(각자 책상) */
    else if (recentDone.length && !doing.length) st = 'done';
    else if (!COL && live && /회의|협업/.test(room)) st = 'meeting';   /* 협업 데이터가 없을 때만 접속 방 상태로 */
    else if (live && /대표실/.test(room) && name !== '대표') st = 'report';
    else if (live && /라운지|카페|휴게|쉬는/.test(room)) st = 'rest';
    else if (doing.length || running) {
      if (/집중/.test(t2) || /집중/.test(atext)) st = 'focus';
      else if (/검색|조사|리서치|확인/.test(t2)) st = 'search';
      else if (/승인/.test(t2)) st = 'approval';
      else if (/보고/.test(t2)) st = 'report';
      else st = 'work';
    }
    else if (fresh.length) st = 'accept';
    else st = 'rest';

    return {
      st, live, room,
      task: title,
      busy: !!doing.length || running,
      statusText: atext,
      hp: live ? (doing.length ? 84 : 70) : 40
    };
  }

  /* 11개 상태 → 이름표 문구 */
  const ST_TEXT = {
    rest: '휴식 중', accept: '업무 접수', work: '업무 중', focus: '집중 중',
    search: '검색 중', meeting: '회의 중', collab: '협업 중', support: '업무 지원 중',
    cmeet: '협업 중', csupport: '업무 지원 중',
    report: '보고 중', approval: '승인 대기',
    done: '업무 완료', error: '오류 발생', offline: '연결 끊김', deputy: '업무 대행 중'
  };
  const ST_DOT = {
    rest: 'rest', accept: 'work', work: 'work', focus: 'focus', search: 'focus',
    meeting: 'on', collab: 'work', support: 'work', cmeet: 'work', csupport: 'work',
    report: 'on', approval: 'wait',
    done: 'done', error: 'err', offline: 'off', deputy: 'work'
  };

  /* 앉은 포즈별 엉덩이(좌석 접촉) 높이 — 스프라이트 512px 안에서의 비율(%)
     앉은 그림은 발이 아니라 엉덩이를 좌석 윗면(spot.hip)에 맞춘다.
     (서 있는 그림은 기존 발끝 93.75% 기준을 그대로 쓴다) */
  const SIT_HIP = { sitwork: 68, sitrest: 65, sitmeet: 67, sit: 61 };

  /* ── 개인별 자리 배정 ───────────────────────────────────── */
  const DESK_KEY = { '포포': 'd1', '슈슈': 'd2', '슈디': 'd3', '피티': 'd4', '대표': 'ceo', '페페': 'd5', '코코볼': 'd6' };
  /* 휴식은 전원 2층 휴게실에서 — 소파 6석(3인 소파 4석 + 러브시트 2석)에 모두 앉는다.
     1층 휴식 자리는 없다. 대표는 자기 가죽 의자. */
  const REST_KEY = { '포포': 'sofa1', '슈슈': 'sofa2', '슈디': 'sofa3', '피티': 'sofa4', '대표': 'ceo', '페페': 'sofa5', '코코볼': 'sofa6' };
  const MEET_KEY = { '포포': 'm1', '슈슈': 'm2', '슈디': 'm3', '피티': 'm4', '대표': 'm5', '페페': 'm6', '코코볼': 'm7' };
  const SEATED_REST = /^(sofa|cafe|lounge|chair)/;   /* 앉아서 쉬는 가구 */
  const REPORT_KEY = { '포포': 'stand2', '슈슈': 'stand2', '슈디': 'stand1', '피티': 'stand1', '페페': 'stand3', '코코볼': 'stand3' };

  function standAt(node) {
    const n = NODES[node] || NODES.aisle12;
    return { x: n[0], y: n[1], node };
  }

  /* 1층 책상에서 서서 대기(승인·접수·오류)할 때 — 예전에는 책상 상판 통로 노드
     (발끝 70.6%)에 서 있어 책상 위에 올라선 것처럼 보였다. 의자 뒤 바닥(78.6%)으로
     내려 세운다. 앞줄 책상은 통로 노드가 이미 바닥이라 그대로 쓴다. */
  function standAtDesk(desk) {
    if (desk && /^deskTop/.test(String(desk.node || ''))) {
      return { x: desk.x, y: 78.6, node: desk.node };
    }
    return standAt(desk ? desk.node : 'f2c1');
  }

  function planFor(name, st) {
    const deskKey = DESK_KEY[name];
    const desk = SPOTS[deskKey];
    const rest = SPOTS[REST_KEY[name]];
    switch (st) {
      case 'meeting': case 'cmeet': case 'csupport':
      case 'collab': {
        /* 회의·협업: 참여 비서만 회의실 의자로 (앉는 순서 고정)
           창가쪽(far)은 정면 앉은 자세, 카메라쪽(near)은 등 보이는 자세
           v9j(지시 -mx321m2bts3cv → 정정 -mx329fgi53f1v "협업이면 회의실!!!!!"):
           협업 중(collab)·회의실 협업(cmeet/csupport)·회의(meeting)는 2층 회의실로 모여 일한다.
           회의 때와 같은 좌석 배정(창가 3석 → 카메라쪽 4석)을 쓴다.
           v9k(지시 -mx33sz6dzotix "업무 지원중인건 개인pc에서해야지"): '업무 지원 중'(support)은
           아래 자기 책상 분기로 내려 1층 개인 PC 에 앉는다. */
        const seatKey = meetingSeat(name);
        const seat = SPOTS[seatKey] || SPOTS[MEET_KEY[name]];
        const far = seat.seat === 'far';
        const seatH = seat.h || MEET_H;      /* v9k: 좌석별 원근 크기(far 12.8 · end 13.2 · near 13.8) */
        const mch = CHAR_BY[name];
        if (mch && far && sitReady(mch, 'meet')) {
          return { spot: seat, pose: 'sitmeet', seated: true, h: seatH, meetSeat: seatKey, anim: 'meet' };
        }
        if (mch && !far && sitReady(mch, 'work')) {
          return { spot: seat, pose: 'sitwork', seated: true, h: seatH, meetSeat: seatKey, anim: 'rest', meetNear: true };
        }
        return { spot: seat, pose: far ? 'sitf' : 'sit', seated: true, h: seatH,
                 meetSeat: seatKey, back: !far };
      }
      case 'support':            /* v9k: 업무 지원 중 → 1층 자기 책상 개인 PC */
      case 'work': case 'focus': case 'search': {
        const wch = CHAR_BY[name];
        /* 2층 대표실 — 대표는 가죽 의자에 앉아 정면(모니터·카메라 쪽)을 본다.
           후면 착석(sitwork)을 쓰면 등받이 전경(fg-chair-ceo)에 얼굴이 가려지므로
           정면 착석 스프라이트(sitmeet)를 쓴다. 등받이는 캐릭터 뒤(z 낮춤),
           책상 전경(fg-ceo)은 캐릭터 앞에 두어 얼굴·상반신이 자연스럽게 보인다. */
        if (name === '대표' && SIT_BACK && wch && sitReady(wch, 'meet')) {
          /* v9h(지시 -mx30t8obhm33l): 정면 착석 스프라이트(ceo-sit)로 두 손을 책상 위에 올린다.
             ceo-sit-meet 은 한 손을 들어 올려 '책상 앞 공간이 뜬' 느낌을 줬다. */
          return { spot: desk, pose: 'sit', seated: true, chair: 'ceo',
                   anim: st === 'focus' ? 'focus' : (st === 'search' ? 'rest' : 'sit') };
        }
        if (SIT_BACK && wch && sitReady(wch, 'work')) {
          /* v9j(지시 -mx3239brn8x9r "얘네 엉덩이가 다보이는데?"): 앞줄도 등받이를 캐릭터 앞
             (z 9600)에 두고 legfade 를 걷었다 — 하반신은 등받이에 가리고 상체만 위로 낸다. */
          return { spot: desk, pose: 'sitwork', seated: true, chair: deskKey,
                   anim: st === 'focus' ? 'focus' : (st === 'search' ? 'rest' : 'sit') };
        }
        /* 착석 전용 스프라이트가 없을 때의 폴백 — 그래도 의자 등받이는 캐릭터 앞에
           두어 하반신이 드러나지 않게 한다. */
        return { spot: desk, pose: 'sit', seated: true, back: SIT_BACK && deskKey !== 'ceo',
                 chair: (/^d[1-6]$/.test(String(deskKey || ''))) ? deskKey : '',
                 anim: st === 'focus' ? 'focus' : (st === 'search' ? 'rest' : 'sit') };
      }
      case 'report':
        return name === '대표'
          ? { spot: desk, pose: 'sit', seated: true }
          : { spot: SPOTS[REPORT_KEY[name]] || SPOTS.stand2, pose: 'rest' };
      case 'done':
        return { spot: standAt(rest.node), pose: 'stretch' };
      case 'error':
        return { spot: standAtDesk(desk), pose: 'worried' };
      case 'approval':
        return { spot: standAtDesk(desk), pose: 'rest', steam: true };
      case 'deputy':
        return { spot: desk, pose: 'rest', steam: true };
      case 'accept':
        return { spot: standAtDesk(desk), pose: 'rest', steam: true };
      case 'offline':
        return { spot: null, pose: 'rest', stay: true };
      default:
        /* 휴게실·소파·카페 의자에 앉아 쉬는 모습(서 있는 자리면 기존 휴식 자세) */
        const rch = CHAR_BY[name];
        if (name === '대표' && rch && sitReady(rch, 'rest')) {
          /* 대표는 자기 가죽 의자에 앉아 쉰다 */
          return { spot: desk, pose: 'sitrest', seated: true, steam: true, h: desk.h, anim: 'rest' };
        }
        if (SEATED_REST.test(REST_KEY[name] || '') && rch && sitReady(rch, 'rest')) {
          return { spot: rest, pose: 'sitrest', seated: true, steam: true, h: rest.h, anim: 'rest' };
        }
        return SEATED_REST.test(REST_KEY[name] || '')
          ? { spot: rest, pose: 'sit', seated: true, steam: true, h: rest.h }
          : { spot: rest, pose: 'rest', seated: true, steam: true, h: rest.h };
    }
  }

  /* ── 캐릭터 DOM 렌더 ─────────────────────────────────────── */
  const host = Q('#mapChars');
  const DOM = {};
  const CUR = {};       /* name → { key, pose, st } */
  const MOVE = {};      /* name → { pts, i, target } */

  function spriteSrc(c, pose, dir) {
    const k = c.key;
    if (pose === 'sitwork') return sitSrc(c, 'work') || (ASSET + k + '-sit.webp');
    if (pose === 'sitrest') return sitSrc(c, 'rest') || (ASSET + k + '-rest.webp');
    if (pose === 'sitmeet') return sitSrc(c, 'meet') || (ASSET + k + '-sit.webp');
    if (pose === 'sitf') return ASSET + k + '-sit.webp';     /* 정면 앉은 자세 */
    if (pose === 'sit') return ASSET + k + '-sit.webp';
    if (pose === 'stretch') return ASSET + k + '-stretch.webp';
    if (pose === 'worried') return ASSET + k + '-worried.webp';
    if (pose === 'rest') return ASSET + k + '-rest.webp';
    return ASSET + k + '-dir-' + ((dir | 0) + 8) % 8 + '.webp';
  }

  function buildChar(c) {
    const el = document.createElement('div');
    el.className = 'ch';
    el.setAttribute('data-name', c.name);
    el.innerHTML =
      '<div class="ch-shadow" aria-hidden="true"></div>' +
      '<img class="ch-img" alt="' + esc(c.name) + '" draggable="false">' +
      '<div class="ch-steam" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<button class="ch-tag" type="button"><i class="dot"></i><b>' + esc(c.name) + '</b><em>휴식 중</em></button>';
    host.appendChild(el);
    const o = { el, img: Q('.ch-img', el), tag: Q('.ch-tag', el), ste: Q('.ch-steam', el) };
    o.ste.style.setProperty('--d', (Math.random() * 2.4).toFixed(2) + 's');
    DOM[c.name] = o;

    const tag = o.tag;
    tag.addEventListener('click', (e) => {
      e.stopPropagation();
      openChar(c.name);
    });
    o.img.addEventListener('click', (e) => {
      e.stopPropagation();
      openChar(c.name);
    });
    /* 착석 전용 스프라이트가 없으면(404) 기존 방식으로 되돌린다 */
    o.img.addEventListener('error', () => {
      const src = String(o.img.getAttribute('src') || '');
      const m = SIT_ASSET[c.key];
      if (!m) return;
      ['work', 'rest', 'meet'].forEach(kind => {
        if (m[kind] && src.endsWith(m[kind])) {
          SIT_OK[c.key + ':' + kind] = false;
          setTimeout(() => { try { renderChars(); } catch (_) {} }, 0);
        }
      });
    });
    return o;
  }

  /* 캐릭터·이름표·비서 현황 → 상세 팝업 (앱(app.js)이 그린다) */
  function openChar(name) {
    if (typeof window.openCharModal === 'function') { window.openCharModal(name); return; }
    if (typeof isLocked === 'function' && isLocked()) { try { toast('로그인하면 업무 상세를 볼 수 있어요'); } catch (_) {} return; }
    if (typeof setFilter === 'function') setFilter(name);
  }

  function setXY(o, x, y, zTop) {
    o.el.style.left = x.toFixed(3) + '%';
    o.el.style.top = y.toFixed(3) + '%';
    o.el.style.zIndex = String(zTop || (100 + Math.round(y * 100)));
  }

  /* 세로 기준선: 서 있는 그림은 발끝, 앉은 그림은 엉덩이 */
  function anchorOf(pose, spot) {
    const hip = SIT_HIP[pose];
    if (hip == null) return { y: spot.y, shift: 100 * FOOT_RATIO };
    return { y: (spot.hip != null ? spot.hip : spot.y), shift: hip };
  }

  /* 위치·모습 반영 */
  function place(c, spot, pose, opts) {
    const o = DOM[c.name];
    if (!o || !spot) return;
    const anc = anchorOf(pose, spot);
    setXY(o, spot.x, anc.y, spot.zTop);
    o.el.style.transform = 'translate(-50%, -' + anc.shift.toFixed(2) + '%)';
    o.el.style.height = ((opts && opts.h) || (spot && spot.h) || CHAR_H) + '%';
    /* 업무 중 책상 자세: 후면(dir-4) 스프라이트를 앉은 높이로 쓰고,
       다리(스프라이트 아래쪽)는 FADE_FROM~FADE_TO 구간에서 부드럽게 지워
       의자·책상에 앉은 모습으로 읽히게 한다. */
    const back = !!(opts && opts.back) && (pose === 'sit' || pose === 'sitback');
    o.el.classList.toggle('seated', !!(opts && opts.seated) || pose === 'sit' || pose === 'sitback' ||
      pose === 'sitwork' || pose === 'sitrest' || pose === 'sitmeet');
    o.el.classList.toggle('sitback', back);
    o.el.classList.toggle('legfade', back || pose === 'sitf' || !!(opts && opts.fadeleg));
    /* 1층 책상 의자(d1~d6)에 앉았을 때는 등받이 윗선 아래를 지워 엉덩이·허벅지가
       등받이 좌우로 삐져나오지 않게 한다(v9j · -mx32ea5c6t441 "슈디도 엉덩이 비친다"). */
    o.el.classList.toggle('chairfade', !!(opts && /^d[1-6]$/.test(String(opts.chair || ''))));
    const seatedPose = pose === 'sitwork' || pose === 'sitrest' || pose === 'sitmeet';
    o.el.classList.toggle('sitwork', pose === 'sitwork');
    o.el.classList.toggle('sitrest', pose === 'sitrest');
    o.el.classList.toggle('sitmeet', pose === 'sitmeet');
    o.el.classList.toggle('meetnear', !!(opts && opts.meetNear));
    o.el.dataset.chair = (opts && opts.chair) ? String(opts.chair) : '';
    o.el.classList.toggle('small', !!(opts && opts.h && opts.h < 13));
    const want = back ? ASSET + c.key + '-dir-4.webp' : spriteSrc(c, pose, spot.dir);
    if (o.img.getAttribute('src') !== want) o.img.setAttribute('src', want);
    o.el.dataset.pose = pose;
    o.el.dataset.anim = (opts && opts.anim) || pose;
    o.ste.classList.toggle('on', !!(opts && opts.steam));
    updateChairLayer();
  }

  /* 이름표(머리 바로 위) */
  function label(c, st, locked) {
    const o = DOM[c.name];
    if (!o) return;
    const dot = o.tag.querySelector('.dot');
    const em = o.tag.querySelector('em');
    dot.className = 'dot ' + (locked ? 'rest' : (ST_DOT[st] || ''));
    em.textContent = locked ? '휴식 중' : (ST_TEXT[st] || '휴식 중');
    o.tag.title = locked
      ? c.name + ' · 로그인하면 업무 상태가 보여요'
      : c.name + ' · ' + (ST_TEXT[st] || '휴식 중') + (st === 'offline' ? ' (연결이 끊겼어요)' : '');
    o.tag.classList.toggle('sel', typeof filter !== 'undefined' && filter === c.name);
    o.tag.classList.toggle('dim', !!(typeof filter !== 'undefined' && filter && filter !== c.name));
    o.el.classList.toggle('resting', !locked && st === 'rest');
    o.el.classList.toggle('offline', !locked && st === 'offline');
  }

  /* ── 이동 (웨이포인트 그래프 · BFS 최단경로) ─────────────── */
  function nodeNear(x, y) {
    let best = 'aisle12', bd = 1e9;
    Object.keys(NODES).forEach(k => {
      const n = NODES[k];
      const d = Math.hypot(n[0] - x, (n[1] - y) * 1.7);
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }

  function bfs(from, to) {
    if (from === to) return [from];
    const prev = {}, seen = {}; seen[from] = 1;
    const q = [from];
    while (q.length) {
      const cur = q.shift();
      for (const nx of (ADJ[cur] || [])) {
        if (seen[nx]) continue;
        seen[nx] = 1; prev[nx] = cur;
        if (nx === to) {
          const path = [to];
          let p = to;
          while (p !== from) { p = prev[p]; path.unshift(p); }
          return path;
        }
        q.push(nx);
      }
    }
    return [from, to];
  }

  function routeFrom(x, y, spot) {
    const a = nodeNear(x, y);
    const b = spot.node || nodeNear(spot.x, spot.y);
    const names = bfs(a, b);
    const pts = names.map(k => NODES[k].slice());
    pts.push([spot.x, spot.y]);
    return pts;
  }

  const SPEED = 0.115;      /* 화면 폭의 11.5% / 초 (걷는 속도) */

  function walkTo(name, spot, done) {
    const o = DOM[name];
    if (!o) return;
    const x = parseFloat(o.el.style.left) || spot.x;
    const y = parseFloat(o.el.style.top) || spot.y;
    const pts = routeFrom(x, y, spot);
    MOVE[name] = { pts, i: 0, spot, done, dir: -1 };
    o.el.style.height = CHAR_H + '%';
    o.el.classList.add('walking');
    o.el.style.transform = 'translate(-50%, -' + (100 * FOOT_RATIO).toFixed(2) + '%)';
    o.el.classList.remove('seated');
    o.el.classList.remove('sitback');
    o.el.classList.remove('sitwork', 'sitrest', 'sitmeet', 'meetnear');
    o.el.dataset.chair = '';
    updateChairLayer();
    o.el.dataset.pose = 'walk';
    o.el.dataset.anim = 'walk';
    o.ste.classList.remove('on');
  }

  let lastT = 0;
  function stepMove(now) {
    const dt = lastT ? Math.min(0.06, (now - lastT) / 1000) : 0.016;
    lastT = now;
    const rect = stage.getBoundingClientRect();
    const w = rect.width || 1200, h = rect.height || 675;
    Object.keys(MOVE).forEach((name) => {
      const m = MOVE[name];
      const o = DOM[name];
      if (!o) { delete MOVE[name]; return; }
      let x = parseFloat(o.el.style.left) || 0;
      let y = parseFloat(o.el.style.top) || 0;
      let budget = SPEED * w * dt;
      let guard = 0;
      while (budget > 0 && m.i < m.pts.length && guard++ < 12) {
        const t = m.pts[m.i];
        const dx = (t[0] - x) * w / 100;
        const dy = (t[1] - y) * h / 100;
        const d = Math.hypot(dx, dy);
        if (d < 0.8) { m.i++; continue; }
        const stepPx = Math.min(budget, d);
        x += (dx / d) * stepPx / w * 100;
        y += (dy / d) * stepPx / h * 100;
        budget -= stepPx;
        const dir = ((Math.round(Math.atan2(dx, dy) * 180 / Math.PI / 45) % 8) + 8) % 8;
        if (dir !== m.dir) {
          m.dir = dir;
          o.img.setAttribute('src', spriteSrc(CHAR_BY[name], 'walk', dir));
          o.el.dataset.dir = String(dir);
        }
      }
      setXY(o, x, y);
      if (m.i >= m.pts.length) {
        o.el.classList.remove('walking');
        const cb = m.done; delete MOVE[name];
        if (cb) cb();
      }
    });
  }

  /* ── 이름표 겹침 회피 ─────────────────────────────────────
     이름표는 캐릭터 머리 위에 붙어 이동을 따라간다. 두 이름표가
     화면에서 겹치면 아래쪽 것을 한 칸(자기 높이+2px) 위로 올린다. */
  let tagT = 0;
  function spreadTags(force) {
    const t = performance.now();
    if (!force && t - tagT < 300) return;
    tagT = t;
    const list = CHARS.map(c => DOM[c.name]).filter(o => o && o.tag && o.tag.offsetWidth);
    if (list.length < 2) return;
    list.forEach(o => { o.tag.style.transform = 'translateX(-50%)'; });
    const items = list.map(o => {
      const r = o.tag.getBoundingClientRect();
      return { o, l: r.left, r: r.right, cy: (r.top + r.bottom) / 2, h: r.height || 14, top: r.top, level: 0 };
    }).sort((a, b) => a.l - b.l || a.cy - b.cy);
    const sceneTop = stage.getBoundingClientRect().top;
    items.forEach((it, i) => {
      let level = 0, guard = 0;
      while (guard++ < 10) {
        let hit = false;
        for (let j = 0; j < i; j++) {
          const p = items[j];
          const py = p.cy - p.level * (p.h + 1);
          const iy = it.cy - level * (it.h + 1);
          if (Math.abs(py - iy) < it.h * 1.25 && it.l < p.r + 4 && p.l < it.r + 4) { hit = true; break; }
        }
        if (!hit) break;
        level++;
      }
      it.level = level;
      /* 씬 위쪽 밖으로 나가지 않게 제한 (2층 회의실처럼 화면 위쪽에 몰릴 때) */
      const maxLift = Math.max(0, it.top - sceneTop - 2);
      const lift = Math.min(level * (it.h + 1), maxLift);
      it.o.tag.style.transform = 'translateX(-50%) translateY(' + (-lift) + 'px)';
      it.lift = lift;
    });
  }

  /* 협업·회의 시작/종료 시 모바일 기본 화면만 조정한다.
     v9j(지시 -mx323vpzf93ho "이건 없애줘"): 2층 회의실 위 검은 '협업 중' 배너는 없앴다.
     (남은 일은 모바일 줌 초기화뿐이라 배너 DOM·스타일도 함께 걷었다) */
  let collabWasOn = false;
  function renderCollab() {
    const col = COL || (TCOL && TCOL.mode === 'meeting' && TCOL.names.length
      ? { active: true, names: TCOL.names } : null);
    const on = !!(col && col.active);
    if (on === collabWasOn) return;
    collabWasOn = on;
    initZoom();                       /* 회의 시작·종료 → 모바일 기본 화면 조정 */
  }

  function renderChars() {
    if (!host) return;
    if (!host.dataset.ready) { host.innerHTML = ''; host.dataset.ready = '1'; }
    const locked = (typeof isLocked === 'function') && isLocked();
    /* 로그인 전에는 협업/회의 주제도 노출하지 않는다(기존 잠금 정책과 동일) */
    COL = locked ? null : readCollab();
    TCOL = locked ? null : readTaskCollab();
    CHARS.forEach((c) => {
      if (!DOM[c.name]) buildChar(c);
      const s = locked ? { st: 'rest' } : stateOf(c.name);
      const st = s.st;
      const plan = planFor(c.name, st);
      label(c, st, locked);
      const prev = CUR[c.name] || {};

      if (plan.stay || !plan.spot) {          /* 연결 끊김: 마지막 자리에 그대로 */
        if (!prev.key && plan.spot) place(c, plan.spot, 'rest');
        return;
      }
      const key = plan.spot.x + ',' + plan.spot.y;
      if (prev.key === key) {
        if (MOVE[c.name]) return;
        if (prev.pose !== plan.pose) {
          CUR[c.name] = { key, pose: plan.pose, st };
          place(c, plan.spot, plan.pose, plan);
        }
        return;
      }
      CUR[c.name] = { key, pose: plan.pose, st };
      if (!prev.key) {                        /* 첫 배치: 바로 앉힘 */
        place(c, plan.spot, plan.pose, plan);
        return;
      }
      walkTo(c.name, plan.spot, () => {
        const freshSt = (typeof isLocked === 'function' && isLocked()) ? 'rest' : stateOf(c.name).st;
        const p2 = planFor(c.name, freshSt);
        const k2 = p2.spot ? p2.spot.x + ',' + p2.spot.y : '';
        CUR[c.name] = { key: k2, pose: p2.pose, st: freshSt };
        place(c, p2.spot || plan.spot, p2.pose, p2);
      });
    });
    spreadTags(true);
    renderCollab();
    updateChairLayer();
  }

  /* 의자 등받이 전경 — 그 책상에 착석한 캐릭터가 있을 때만 캐릭터 위로 올린다. */
  function updateChairLayer() {
    const used = {};
    Object.keys(DOM).forEach(n => {
      const o = DOM[n];
      if (o && o.el.dataset.chair) used[o.el.dataset.chair] = true;
    });
    /* d1~d6 등받이는 캐릭터보다 위(z 8500/10500)에서 허리·다리를 가린다.
       대표실 등받이는 캐릭터 뒤(z 3000)라 켜 두어도 얼굴을 가리지 않는다. */
    ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'ceo'].forEach(k => {
      const el = document.getElementById('fg-chair-' + k);
      if (el) el.classList.toggle('on', !!used[k]);
    });
  }
  window.renderMap = renderChars;

  function renderTeamMini() {
    const el = Q('#teamMini');
    if (!el) return;
    const locked = (typeof isLocked === 'function') && isLocked();
    const meta = Q('#teamMeta');
    if (meta) meta.textContent = locked ? '로그인 전' : '실시간';
    if (!el.dataset.built) {
      /* 사원증 스타일: 둥근 사각형 증명사진 + 이름·현재 업무·실시간 상태 카드 */
      el.innerHTML = CHARS.map(c =>
        '<div class="tm" data-pick="' + esc(c.name) + '" role="button" tabindex="0">' +
        '<span class="tav"><img src="' + IDS + c.key + '.png" alt="' + esc(c.name) + ' 증명사진"></span>' +
        '<span class="tinf"><span class="tnm"><i class="dot"></i>' + esc(c.name) + '</span>' +
        '<span class="tsk">' + esc(c.role) + '</span>' +
        '<span class="tst">휴식 중</span></span></div>').join('');
      el.dataset.built = '1';
      QA('.tm', el).forEach(b => {
        b.addEventListener('click', () => openChar(b.getAttribute('data-pick')));
        b.addEventListener('keydown', ev => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openChar(b.getAttribute('data-pick')); }
        });
      });
    }
    QA('.tm', el).forEach(row => {
      const name = row.getAttribute('data-pick');
      const c = CHAR_BY[name];
      const s = locked ? { st: 'rest', task: '' } : stateOf(name);
      const tone = ST_DOT[s.st] || 'rest';
      const tst = row.querySelector('.tst');
      tst.textContent = locked ? '' : (ST_TEXT[s.st] || '휴식 중');
      tst.className = 'tst t-' + (locked ? 'rest' : tone);
      row.querySelector('.tsk').textContent = locked ? '로그인 후 표시' : (s.task || c.role);
      row.querySelector('.tnm i').className = 'dot ' + (locked ? 'rest' : tone);
      const img = row.querySelector('.tav img');
      if (img && img.getAttribute('src') !== IDS + c.key + '.png') img.setAttribute('src', IDS + c.key + '.png');
      row.classList.toggle('dim', !!(typeof filter !== 'undefined' && filter && filter !== name));
      row.classList.toggle('sel', !!(typeof filter !== 'undefined' && filter === name));
      row.classList.toggle('live', !locked && !!s.live);
    });
  }

  /* ── 벽면·모니터 데코 ──────────────────────────────────────
     새 배경에는 모니터 뒤 팬더 로고가 이미 그려져 있어 따로 얹지 않는다. */
  function buildDecor() {
    const d = Q('#decor');
    if (d) d.innerHTML = '';
  }

  /* ── 날씨 (백그라운드 전용 · 화면 표시 없음) ─────────────── */
  const WX_API = 'https://api.open-meteo.com/v1/forecast?latitude=37.7599&longitude=126.7800' +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
    '&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1&windspeed_unit=ms';

  const W = {
    season: 'winter', phase: 'night', cond: 'clear', code: null,
    temp: null, feels: null, rise: null, set: null, updatedAt: 0, ok: false, err: null
  };

  function seasonOf(d) {
    const m = d.getMonth() + 1;
    if (m >= 3 && m <= 5) return 'spring';
    if (m >= 6 && m <= 8) return 'summer';
    if (m >= 9 && m <= 11) return 'autumn';
    return 'winter';
  }
  function condOf(code) {
    if (code == null) return 'clear';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
    if (code === 3) return 'overcast';
    if (code === 1 || code === 2) return 'cloudy';
    return 'clear';
  }
  function hmOf(iso) {
    const m = /T(\d{2}):(\d{2})/.exec(String(iso || ''));
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  function phaseOf(nowMin, rise, set) {
    if (rise == null || set == null) return (nowMin >= 6 * 60 && nowMin < 18 * 60) ? 'day' : 'night';
    if (nowMin >= rise - 55 && nowMin <= rise + 25) return 'dawn';
    if (nowMin >= set - 45 && nowMin <= set + 30) return 'sunset';
    if (nowMin < rise - 55 || nowMin > set + 30) return 'night';
    return 'day';
  }
  function bgPath() {
    if (W.cond === 'snow') return 'assets/bg/snow-winter.webp';
    const tod = (W.phase === 'night') ? 'night' : 'day';
    return 'assets/bg/' + tod + '-' + W.season + '.webp';
  }
  /* ── 창문 색조 (창문 마스크 안쪽만) ───────────────────────
     새 배경은 창밖 야경이 이미 그려져 있다. 그래서 하늘·노을·야경은
     창유리 안쪽에만 칠하는 틴트로 표현하고, 비·눈·구름은 그 위 캔버스에 그린다.
     창틀·실내 가구·인물은 마스크 밖이라 그대로 남는다. */
  const TINT = {
    day:     { c: 'linear-gradient(178deg,#8fc4e8 0%,#bcdcf2 46%,#e4f0f7 100%)', a: 0.92 },
    dawn:    { c: 'linear-gradient(178deg,#c8a9c8 0%,#f3c9ae 48%,#ffe7cd 100%)', a: 0.66 },
    sunset:  { c: 'linear-gradient(178deg,#c9793f 0%,#f0a869 46%,#ffd9a8 100%)', a: 0.62 },
    night:   { c: 'linear-gradient(178deg,#0b1430 0%,#182444 60%,#26304a 100%)', a: 0.10 }
  };
  const COND_ADD = {
    clear: { bg: '', a: 0 },
    cloudy: { bg: 'linear-gradient(178deg,#c6d2dc,#dfe6ec)', a: 0.30, gray: true },
    overcast: { bg: 'linear-gradient(178deg,#9fa9b4,#c6ccd2)', a: 0.55, gray: true },
    rain: { bg: 'linear-gradient(178deg,#5b6b7d,#828f9c)', a: 0.58, gray: true },
    snow: { bg: 'linear-gradient(178deg,#c3cfdc,#eef3f7)', a: 0.62, gray: true },
    fog: { bg: 'linear-gradient(178deg,#b6bec6,#dfe3e6)', a: 0.60, gray: true }
  };
  function paintTint() {
    const el = Q('#winTint');
    if (!el) return;
    const base = TINT[W.phase] || TINT.night;
    const add = COND_ADD[W.cond] || COND_ADD.clear;
    /* 흐림·비·눈은 하늘 틴트를 덮는 회색 레이어를 더한다 */
    el.style.background = add.bg ? (add.bg + ',' + base.c) : base.c;
    el.style.opacity = String(Math.min(0.92, base.a + (add.bg ? 0.28 : 0)));
    el.dataset.phase = W.phase;
    el.dataset.cond = W.cond;
  }
  function applyBg() {
    /* 새 배경은 창밖 야경이 그림 안에 들어 있어 바깥 사진 레이어를 쓰지 않는다 */
    const layer = Q('#bgLayer');
    if (layer) layer.style.display = 'none';
  }
  function paint() {
    scene.dataset.season = W.season;
    scene.dataset.phase = W.phase;
    scene.dataset.cond = W.cond;
    scene.dataset.night = (W.phase === 'night') ? '1' : '0';
    applyBg();
    paintTint();
    syncFX();
  }

  /* 개발·검증용 훅: 창밖 날씨·시간대를 강제로 바꿔 확인할 때 쓴다.
     예) __officeWeather({phase:'night', cond:'rain'}) */
  window.__officeWeather = function (o) {
    try { Object.assign(W, o || {}); paint(); return { phase: W.phase, cond: W.cond }; }
    catch (e) { return null; }
  };

  async function loadWeather() {
    try {
      const r = await fetch(WX_API, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const cur = j.current || {};
      const code = Number(cur.weather_code);
      const d = kst();
      W.code = isNaN(code) ? null : code;
      W.temp = (cur.temperature_2m == null) ? null : Number(cur.temperature_2m);
      W.feels = (cur.apparent_temperature == null) ? null : Number(cur.apparent_temperature);
      W.rise = hmOf(j.daily && j.daily.sunrise && j.daily.sunrise[0]);
      W.set = hmOf(j.daily && j.daily.sunset && j.daily.sunset[0]);
      W.season = seasonOf(d);
      W.phase = phaseOf(d.getHours() * 60 + d.getMinutes(), W.rise, W.set);
      W.cond = condOf(W.code);
      W.updatedAt = Date.now(); W.ok = true; W.err = null;
      paint();
    } catch (e) {
      W.err = 'API 오류';
      if (!W.updatedAt) {
        const d = kst();
        W.season = seasonOf(d);
        W.phase = phaseOf(d.getHours() * 60 + d.getMinutes(), null, null);
        W.cond = 'clear'; W.code = null;
      }
      paint();
    }
  }
  function initWeather() {
    const d = kst();
    W.season = seasonOf(d);
    W.phase = phaseOf(d.getHours() * 60 + d.getMinutes(), null, null);
    paint();
    loadWeather();
    setInterval(loadWeather, 10 * 60 * 1000);
    setInterval(() => {
      const n = kst();
      const p = phaseOf(n.getHours() * 60 + n.getMinutes(), W.rise, W.set);
      if (p !== W.phase) { W.phase = p; paint(); }
    }, 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadWeather(); });
  }

  /* ── 창밖 효과 (구름·비·눈·안개) ─────────────────────────── */
  const cv = Q('#fxCanvas');
  const cx = cv ? cv.getContext('2d') : null;
  const FX = { on: true, t: 0, drops: [], flakes: [], fog: [], clouds: [], flash: 0, mode: 'none' };
  let dpr = 1, cw = 0, chh = 0;

  function sizeCanvas() {
    if (!cv) return;
    const r = stage.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(1, Math.round(r.width));
    chh = Math.max(1, Math.round(r.height));
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(chh * dpr);
    setSceneScale();
  }

  /* 장면 배율 — 회의 표시·근무표 글자 크기를 배경과 같은 비례로 맞춘다 */
  function setSceneScale() {
    const w = scene.clientWidth || 0;
    if (w) scene.style.setProperty('--sc', (w / 1672).toFixed(4));
  }

  function seedClouds() {
    FX.clouds = Array.from({ length: 7 }, (_, i) => {
      const puffs = 6 + (i % 3);
      return {
        x: Math.random(), y: 0.08 + Math.random() * 0.30,
        s: 0.55 + Math.random() * 0.6,
        v: 0.0016 + Math.random() * 0.0028,
        a: 0.10 + Math.random() * 0.10,
        puffs: Array.from({ length: puffs }, (_, k) => ({
          dx: (k - puffs / 2) * 0.052 + (Math.random() - 0.5) * 0.03,
          dy: (Math.random() - 0.5) * 0.05,
          r: 0.055 + Math.random() * 0.045
        }))
      };
    });
  }
  function seedFX() {
    const n = 210;
    FX.drops = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), l: 0.03 + Math.random() * 0.06, v: 0.008 + Math.random() * 0.012 }));
    FX.flakes = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.0, v: 0.0025 + Math.random() * 0.004, p: Math.random() * 6.28 }));
    FX.fog = Array.from({ length: 6 }, () => ({ x: Math.random(), y: 0.3 + Math.random() * 0.55, r: 0.3 + Math.random() * 0.35, v: 0.00002 + Math.random() * 0.00004, a: 0.05 + Math.random() * 0.07 }));
    if (!FX.clouds.length) seedClouds();
  }
  function syncFX() {
    if (!FX.drops.length) seedFX();
    const c = W.cond;
    FX.mode = c;
    FX.cloudA = (c === 'overcast') ? 1 : (c === 'cloudy') ? 0.75 : (c === 'rain') ? 0.85 : (c === 'snow') ? 0.7 : (c === 'fog') ? 0.5 : 0.22;
  }

  function puff(x, y, r, a) {
    const g = cx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
    g.addColorStop(0.55, 'rgba(252,250,248,' + (a * 0.62).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g;
    cx.beginPath(); cx.arc(x, y, r, 0, 6.283); cx.fill();
  }

  function frame(now) {
    if (!cx) { requestAnimationFrame(frame); return; }
    stepMove(now || 0);
    spreadTags(false);
    FX.t += 1;
    const w = cw, h = chh;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, w, h);
    if (FX.on && w > 0) {
      const night = W.phase === 'night';
      const cloudA = FX.cloudA == null ? 0.25 : FX.cloudA;
      if (cloudA > 0.01) {
        FX.clouds.forEach(cl => {
          cl.x += cl.v * 0.06;
          if (cl.x > 1.25) cl.x = -0.25;
          cl.puffs.forEach(p => {
            const px = (cl.x + p.dx) * w;
            const py = (cl.y + p.dy) * h;
            const r = p.r * w * cl.s;
            puff(px, py, r, cl.a * cloudA * (night ? 0.5 : 1));
          });
        });
      }
      if (FX.mode === 'rain') {
        cx.lineWidth = Math.max(1, w / 1100);
        cx.strokeStyle = night ? 'rgba(170,196,225,.5)' : 'rgba(186,210,236,.55)';
        FX.drops.forEach(d => {
          cx.beginPath();
          cx.moveTo(d.x * w, d.y * h);
          cx.lineTo(d.x * w - w * 0.004, d.y * h - d.l * h);
          cx.stroke();
          d.y += d.v * 1.6; d.x -= 0.0008;
          if (d.y > 1) { d.y = -0.05; d.x = Math.random(); }
        });
        for (let i = 0; i < 30; i++) {
          const px = ((i * 71.7) % 100) / 100;
          const py = (((i * 37.3) % 100) / 100 + (FX.t * 0.00009 * (1 + i % 4))) % 1;
          const r = Math.max(1.1, w / 620);
          cx.fillStyle = 'rgba(226,238,250,.22)';
          cx.beginPath(); cx.arc(px * w, py * h, r, 0, 6.283); cx.fill();
        }
      } else if (FX.mode === 'snow') {
        FX.flakes.forEach(f => {
          f.p += 0.02;
          f.x += Math.sin(f.p) * 0.0007;
          f.y += f.v * 1.2;
          if (f.y > 1) { f.y = -0.04; f.x = Math.random(); }
          const xx = ((f.x % 1) + 1) % 1;
          cx.fillStyle = 'rgba(255,255,255,' + (0.5 + (f.r / 2.2) * 0.4).toFixed(2) + ')';
          cx.beginPath(); cx.arc(xx * w, f.y * h, Math.max(1.1, f.r * w / 680), 0, 6.283); cx.fill();
        });
      } else if (FX.mode === 'fog') {
        FX.fog.forEach(f => {
          f.x += f.v; if (f.x > 1.3) f.x = -0.3;
          const g = cx.createRadialGradient(f.x * w, f.y * h, 0, f.x * w, f.y * h, f.r * w);
          g.addColorStop(0, 'rgba(238,242,246,' + f.a.toFixed(3) + ')');
          g.addColorStop(1, 'rgba(238,242,246,0)');
          cx.fillStyle = g;
          cx.beginPath(); cx.arc(f.x * w, f.y * h, f.r * w, 0, 6.283); cx.fill();
        });
      }
      if (W.code != null && W.code >= 95) {
        if (FX.flash <= 0 && Math.random() < 0.004) FX.flash = 1;
        if (FX.flash > 0) {
          cx.fillStyle = 'rgba(255,250,220,' + (FX.flash * 0.2).toFixed(3) + ')';
          cx.fillRect(0, 0, w, h);
          FX.flash -= 0.06;
        }
      }
    }
    requestAnimationFrame(frame);
  }

  /* ── 줌 / 팬 / 핀치 / 전체화면 / 애니메이션 토글 ─────────────
     · 모바일(≤768px)은 첫 화면이 줌 1.0 '전체 보기' — 사무실 전체(왼쪽 회의실 ~
       오른쪽 휴게실, 2층 ~ 1층 6책상)가 좌우 잘림 없이 한눈에 들어온다.
       stage 높이는 장면 비율(1672:941 ≈ 16:9)에 맞춰 CSS가 잡으므로 위아래
       빈 여백도 없다(css .stage aspect-ratio). (지시 -mx2rmvta3bfk6)
       확대는 ＋·핀치로 하고, 그때는 장면을 끌어서 볼 수 있다.
     · 두 손가락 핀치·한 손가락 드래그는 확대 상태에서 장면을 함께 움직인다
       (캐릭터·이름표·전광판이 모두 #scene 안에 있어 같은 변환을 받는다). */
  const ZMIN = 1, ZMAX_MIN = 3.2;
  const isMobileViewport = () => !!(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
  let zoom = 1, tx = 0, ty = 0, userZoomed = false;
  /* wholeView: 모바일 '전체 보기'(장면 전체가 화면 폭에 맞게 들어옴). 기본 시점이다. */
  let wholeView = true, baseZoom = 1;
  const PTR = new Map();
  let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, pinch = null;

  /* 장면 상자 크기(레이아웃, transform 영향 없음)와 화면(stage) 크기 */
  function sceneBox() {
    const r = stage.getBoundingClientRect();
    const sw = scene.offsetWidth || r.width;
    const sh = scene.offsetHeight || (sw * 941 / 1672);
    return { r, sw, sh };
  }
  /* 모바일 기본 배율 = 장면이 stage 높이를 꽉 채우는 '덮음(cover)' 배율.
     세로로 긴 휴대폰에서 16:9 장면을 늘리지 않고(비율 유지) 화면 높이 74%를
     채우는 값이다. PC에서는 1(전체 보기) 그대로. */
  function coverZoom() {
    const { r, sw, sh } = sceneBox();
    if (!sw || !sh || !r.height) return 1;
    return Math.max(1, Math.max(r.width / sw, r.height / sh));
  }
  function zoomMax() {
    const cover = Math.max(1, baseZoom || coverZoom());
    return Math.max(ZMAX_MIN, Math.min(4.2, cover * 1.6));
  }
  function clampPan() {
    const { r, sw, sh } = sceneBox();
    const maxX = Math.max(0, (sw * zoom - r.width) / 2);
    const maxY = Math.max(0, (sh * zoom - r.height) / 2);
    tx = clamp(tx, -maxX, maxX);
    ty = clamp(ty, -maxY, maxY);
    return { maxX, maxY };
  }
  const resetBtn = QA('[data-zoom]').find(b => b.getAttribute('data-zoom') === 'reset');
  function syncResetLabel() {
    /* 모바일 리셋 = 전체 보기(줌 1.0)로 돌아가기 */
    if (!resetBtn) return;
    const label = isMobileViewport() ? '전체 보기' : '원래 크기';
    if (resetBtn.title !== label) { resetBtn.title = label; resetBtn.setAttribute('aria-label', label); }
  }
  function applyTransform() {
    /* 손가락으로 1배(전체)까지 줄이면 '전체 보기'로 되돌린다. */
    if (isMobileViewport()) {
      if (zoom <= 1.001) { wholeView = true; tx = 0; ty = 0; }
      else if (wholeView && zoom > 1.02) { wholeView = false; }
      stage.classList.toggle('whole', wholeView);
    }
    const { r, sh } = sceneBox();
    clampPan();
    scene.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + zoom.toFixed(3) + ')';
    const on = zoom > 1.001;
    stage.classList.toggle('zoomed', on);
    /* 세로로 더 팬할 여지가 생기면 장면이 세로 스와이프도 받는다(그 전엔 페이지 스크롤) */
    stage.classList.toggle('pan-lock', on && (sh * zoom - r.height > 2));
    syncResetLabel();
  }
  function setZoom(z) {
    zoom = clamp(z, ZMIN, zoomMax());
    if (zoom <= ZMIN) { zoom = ZMIN; tx = 0; ty = 0; }
    applyTransform();
  }
  /* 첫 시점: 줌 1.0 전체 보기 — 모바일에서는 16:9 카드라 사무실 전체가 잘림 없이
     한눈에 들어오고(위아래 여백 없음), PC도 기존과 같은 전체 보기다.
     전체화면(⛶)에서는 화면 높이를 채우는 덮음 배율로 크게 보여 준다(예전 전체화면과
     같은 느낌 · 좌우는 끌어서 본다). */
  function initZoom() {
    if (userZoomed || scene.offsetWidth < 10) return;
    if (fsEl()) {
      wholeView = false;
      zoom = coverZoom();
      baseZoom = zoom;
      tx = 0; ty = 0;
      applyTransform();
      return;
    }
    wholeView = true;
    zoom = 1; tx = 0; ty = 0; baseZoom = 1;
    applyTransform();
  }

  QA('[data-zoom]').forEach(b => b.addEventListener('click', () => {
    const k = b.getAttribute('data-zoom');
    userZoomed = true;
    if (k === 'in') setZoom(zoom + 0.25);
    else if (k === 'out') setZoom(zoom - 0.25);
    else if (isMobileViewport()) {
      /* 리셋/전체 보기: 사무실 전체가 화면 안에 들어오는 줌 1.0 으로 */
      wholeView = true;
      zoom = 1; tx = 0; ty = 0; baseZoom = 1;
      applyTransform();
    } else { zoom = 1; tx = 0; ty = 0; applyTransform(); }
  }));

  function ptrList() { return Array.from(PTR.values()); }
  /* 캐릭터·이름표에서 시작해도 8px 넘게 움직이면 드래그로 본다(짧게 누르면 상세 팝업).
     두 손가락은 어디서 시작해도 핀치 줌. */
  const TAP_SLOP = 8;
  let pending = null, suppressClick = false;
  stage.addEventListener('pointerdown', (e) => {
    suppressClick = false;
    if (e.target.closest('.tbtn') || e.target.closest('.wallspot')) return;
    PTR.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (PTR.size === 1) {
      if (zoom <= 1.001) return;            /* 확대 전에는 페이지 스크롤을 방해하지 않는다 */
      const onChar = !!(e.target.closest('.ch-tag') || e.target.closest('.ch-img'));
      pending = onChar ? { x: e.clientX, y: e.clientY } : null;
      dragging = !onChar; sx = e.clientX; sy = e.clientY; ox = tx; oy = ty;
      if (stage.setPointerCapture) { try { stage.setPointerCapture(e.pointerId); } catch (_) {} }
    } else if (PTR.size === 2) {
      dragging = false; pending = null;
      const p = ptrList();
      pinch = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), z: zoom,
                mx: (p[0].x + p[1].x) / 2, my: (p[0].y + p[1].y) / 2, tx, ty };
      if (stage.setPointerCapture) { try { stage.setPointerCapture(e.pointerId); } catch (_) {} }
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!PTR.has(e.pointerId)) return;
    PTR.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && PTR.size >= 2) {
      const p = ptrList();
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      if (pinch.d > 8) {
        userZoomed = true;
        zoom = clamp(pinch.z * (d / pinch.d), ZMIN, zoomMax());
        tx = pinch.tx + ((p[0].x + p[1].x) / 2 - pinch.mx);
        ty = pinch.ty + ((p[0].y + p[1].y) / 2 - pinch.my);
        applyTransform();
      }
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (pending) {
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < TAP_SLOP) return;
      pending = null; dragging = true; sx = e.clientX; sy = e.clientY; ox = tx; oy = ty;
    }
    if (!dragging) return;
    userZoomed = true;
    if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > TAP_SLOP) suppressClick = true;
    tx = ox + (e.clientX - sx);
    ty = oy + (e.clientY - sy);
    applyTransform();
  });
  /* 캐릭터를 끌어서 화면을 옮긴 경우, 손을 떼며 생기는 클릭이 상세 팝업을 열지 않게 막는다 */
  stage.addEventListener('click', (e) => {
    if (!suppressClick) return;
    suppressClick = false;
    if (!e.target.closest('.ch-img') && !e.target.closest('.ch-tag')) return;
    e.stopPropagation(); e.preventDefault();
  }, true);
  function ptrEnd(e) {
    PTR.delete(e.pointerId);
    if (PTR.size < 2) pinch = null;
    if (PTR.size === 0) { dragging = false; pending = null; }
  }
  stage.addEventListener('pointerup', ptrEnd);
  stage.addEventListener('pointercancel', ptrEnd);
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') ptrEnd(e); });

  /* 전체화면(가로) — 모바일에서 장면만 크게 */
  const fsBtn = Q('#fsBtn');
  const stageTools = Q('#stageTools');
  const stageWrap = stage.parentElement;
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  /* 도구 버튼은 평소 #stage 밖(.stagewrap)에 있어 사무실 그림을 가리지 않는다.
     전체화면은 #stage 만 화면에 그리므로, 그동안만 버튼을 #stage 안으로 이동한다. */
  function placeTools() {
    if (!stageTools || !stageWrap) return;
    const want = fsEl() ? stage : stageWrap;
    if (stageTools.parentElement !== want) want.appendChild(stageTools);
  }
  placeTools();
  if (fsBtn) fsBtn.addEventListener('click', async () => {
    try {
      if (!fsEl()) {
        const el = stage;
        if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        else throw new Error('unsupported');
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch (err) {
      try { toast('이 화면에서는 전체화면을 켤 수 없어요'); } catch (_) {}
    }
  });
  document.addEventListener('fullscreenchange', () => {
    placeTools();
    if (fsBtn) fsBtn.classList.toggle('on', !!fsEl());
    /* 전체화면에서는 화면(세로/가로)에 맞춰 다시 채운다 */
    setTimeout(() => { userZoomed = false; sizeCanvas(); fitWallBoard(); initZoom(); spreadTags(true); }, 80);
  });

  const animBtn = Q('#animBtn');
  if (animBtn) animBtn.addEventListener('click', () => {
    FX.on = !FX.on;
    scene.classList.toggle('no-anim', !FX.on);
    animBtn.classList.toggle('off', !FX.on);
    animBtn.textContent = FX.on ? '❄' : '▶';
    animBtn.setAttribute('aria-label', FX.on ? '애니메이션 끄기' : '애니메이션 켜기');
    if (!FX.on && cx) cx.clearRect(0, 0, cv.width, cv.height);
  });

  const officeImg = Q('#officeImg');
  if (officeImg) officeImg.addEventListener('error', () => {
    officeImg.style.display = 'none';
    scene.classList.add('imgfail');
  });

  /* ── 동기화 (즉시 실행) ──────────────────────────────────── */
  const SYNC_TARGETS = [
    { key: 'reviews', label: '매장 리뷰', owner: '포포', order: 1 },
    { key: 'shorts', label: '헬로호기 쇼츠', owner: '피티', order: 2 },
    { key: 's01', label: '필수 확인', owner: '포포', order: 3 },
    { key: 's02', label: '정기 루틴', owner: '슈슈', order: 4 },
    { key: 's03', label: '체험단·일정', owner: '포포', order: 5 },
    { key: 's04', label: '블로그 지수', owner: '슈슈', order: 6 },
    { key: 's05', label: '키챌 레이더', owner: '슈슈', order: 7 },
    { key: 's06', label: '원고 누적', owner: '피티', order: 8 }
  ];
  const SYNC_LABEL = {};
  SYNC_TARGETS.forEach(t => { SYNC_LABEL[t.key] = t; });
  window.__S_SYNC = {};

  function canSync() {
    try {
      const u = window.firebase && firebase.auth && firebase.auth().currentUser;
      return !!(u && String(u.email || '').toLowerCase() === 'ehdqkddhksvo@gmail.com');
    } catch (e) { return false; }
  }
  function syncState(key) {
    const s = window.__S_SYNC[key];
    return s ? (s.status || 'idle') : 'idle';
  }
  /* 20분 넘게 queued/running 인 요청은 '응답 없음'으로 보고 진행 중 집계에서 뺀다.
     (기록 자체는 지우지 않는다 — 포포 자동화가 처리하면 그대로 done/error 로 바뀐다) */
  const SYNC_STALE_MS = 20 * 60 * 1000;
  function syncStale(key) {
    const s = window.__S_SYNC[key];
    if (!s || (s.status !== 'queued' && s.status !== 'running')) return false;
    const at = Number(s.requestedAt || s.startedAt || 0);
    return !!at && (Date.now() - at > SYNC_STALE_MS);
  }
  function syncProblem(key) {
    const s = window.__S_SYNC[key] || {};
    if (s.status === 'error') return String(s.error || '실패');
    if (syncStale(key)) return '응답 없음 · ' + fmtTime(s.requestedAt) + ' 요청';
    return null;
  }
  function isBusy() {
    return SYNC_TARGETS.some(t => {
      const st = syncState(t.key);
      return (st === 'queued' || st === 'running') && !syncStale(t.key);
    });
  }
  function fmtTime(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  async function writeSync(key, val) {
    const db = firebase.database();
    await db.ref('secure/sync_requests/' + key).update(val);
  }
  async function requestSync(keys, bulk) {
    if (!canSync()) { try { toast('대표님 계정으로 로그인해야 실행할 수 있어요'); } catch (e) {} return; }
    if (isBusy()) { try { toast('이미 동기화가 진행 중이에요'); } catch (e) {} return; }
    const u = firebase.auth().currentUser;
    const now = Date.now();
    const reqId = 'w' + now.toString(36) + Math.random().toString(36).slice(2, 5);
    try {
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const t = SYNC_LABEL[k];
        await writeSync(k, {
          status: 'queued', requestedAt: now, requestedBy: String(u.email || ''),
          requestId: reqId, order: bulk ? (t ? t.order : i + 1) : 0,
          batch: bulk ? 'all' : 'single', label: t ? t.label : k, owner: t ? t.owner : '',
          error: null, finishedAt: null, via: 'web'
        });
      }
      try { toast(bulk ? '전체 동기화를 순서대로 접수했어요' : '동기화를 접수했어요 · 포포가 실행합니다'); } catch (e) {}
    } catch (e) {
      try { toast('동기화 요청을 기록하지 못했어요 · ' + (e && e.message ? e.message : e)); } catch (_) {}
    }
  }
  /* ── 동기화 표시: 헤더 버튼 · 진행 상태 · 오류 알림만 ────────
     항목별 동기화 목록(#syncList)과 하단 '업무 동기화' 바는 화면에서 제거.
     내부 실행(secure/sync_requests 기록 · 포포 자동화)은 그대로 유지한다. */
  let syncErrDismissed = '';
  function syncErrSig() {
    return SYNC_TARGETS.map(t => {
      const p = syncProblem(t.key);
      return p ? (t.key + '|' + p) : '';
    }).filter(Boolean).join(' # ');
  }
  function renderSyncUI() {
    const busy = isBusy();
    const done = SYNC_TARGETS.filter(t => syncState(t.key) === 'done').length;
    const problemT = SYNC_TARGETS.filter(t => syncProblem(t.key));

    const all = Q('#syncAllBtn');
    if (all) {
      all.disabled = !canSync() || busy;
      all.innerHTML = busy ? '<span class="sp"></span> 동기화 중' : '🔄 전체 동기화';
      all.title = canSync() ? '8개 영역을 순서대로 동기화' : '대표님 계정 로그인 후 사용';
    }

    const chip = Q('#syncStatus');
    if (chip) {
      if (busy) {
        chip.hidden = false; chip.className = 'syncstat run';
        chip.textContent = '진행 ' + done + '/8';
      } else if (problemT.length) {
        chip.hidden = false; chip.className = 'syncstat err';
        chip.textContent = '오류 ' + problemT.length + '건';
      } else {
        chip.hidden = true; chip.className = 'syncstat'; chip.textContent = '';
      }
    }

    const bar = Q('#syncErrBar');
    if (bar) {
      const sig = syncErrSig();
      if (!sig) {
        bar.hidden = true; syncErrDismissed = '';
      } else if (sig !== syncErrDismissed) {
        const txt = Q('#syncErrText');
        if (txt) {
          txt.textContent = problemT.slice(0, 3).map(t => t.label + ' · ' + syncProblem(t.key)).join(' / ') +
            (problemT.length > 3 ? ' 외 ' + (problemT.length - 3) + '건' : '');
        }
        const rb = Q('#syncRetryBtn');
        if (rb) rb.disabled = !canSync() || busy;
        bar.hidden = false;
      }
    }
  }
  function attachSync() {
    if (!window.firebase || !firebase.database) return;
    try {
      const db = firebase.database();
      db.ref('secure/sync_requests').on('value', (snap) => {
        window.__S_SYNC = snap.val() || {};
        renderSyncUI();
        renderChars();
        renderTeamMini();
      }, () => {});
    } catch (e) {}
  }
  (function wireSyncUI() {
    const all = Q('#syncAllBtn');
    if (all) all.addEventListener('click', () => requestSync(SYNC_TARGETS.map(t => t.key), true));
    const retry = Q('#syncRetryBtn');
    if (retry) retry.addEventListener('click', () => { syncErrDismissed = ''; requestSync(SYNC_TARGETS.map(t => t.key), true); });
    const close = Q('#syncErrClose');
    if (close) close.addEventListener('click', () => {
      syncErrDismissed = syncErrSig();
      const bar = Q('#syncErrBar');
      if (bar) bar.hidden = true;
    });
    renderSyncUI();
  })();

  /* ── 시작 ────────────────────────────────────────────────── */
  /* ── 벽면 전광판(#wallBoard) matrix3d 원근 장착 ─────────────────
     배경 이미지(office-base-v8.webp 1672×941) 1층 오른쪽 벽면 주간 근무표의
     '프레임 안쪽' 네 모서리를 실측해 4점 호모그래피 → CSS matrix3d 로 붙인다.
     (배경 이미지 자체는 건드리지 않는다)
     화면 크기가 달라지면 장면 px 크기로 다시 풀어 네 모서리를 계속 맞춘다. */
  const WB_IMG = { w: 1672, h: 941 };
  const WB_CORNERS = [[1255.0, 411.0], [1568.0, 444.0], [1568.0, 621.0], [1255.0, 578.0]];
  const WB_BOX = { w: 1000, h: 500 };
  function homography4(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const x = src[i][0], y = src[i][1], u = dst[i][0], v = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      const t = A[c]; A[c] = A[p]; A[p] = t;
      const tb = b[c]; b[c] = b[p]; b[p] = tb;
      const d = A[c][c];
      for (let k = c; k < 8; k++) A[c][k] /= d;
      b[c] /= d;
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c];
        if (!f) continue;
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
  }
  function fitWallBoard() {
    const board = Q('#wallBoard'), spot = Q('#wallSpot');
    const w = scene.clientWidth, h = scene.clientHeight;
    if (!board || !w || !h) return;
    const quad = WB_CORNERS.map(p => [p[0] / WB_IMG.w * w, p[1] / WB_IMG.h * h]);
    const m = homography4([[0, 0], [WB_BOX.w, 0], [WB_BOX.w, WB_BOX.h], [0, WB_BOX.h]], quad);
    if (!m) return;
    /* h = [h11,h12,h13, h21,h22,h23, h31,h32,h33] → matrix3d (열 기준) */
    const f = v => Math.round(v * 1e7) / 1e7;
    const css = 'matrix3d(' + [m[0], m[3], 0, m[6], m[1], m[4], 0, m[7],
      0, 0, 1, 0, m[2], m[5], 0, 1].map(f).join(',') + ')';
    board.style.transform = css;
    board.setAttribute('data-fit', '');
    if (spot) { spot.style.transform = css; spot.setAttribute('data-fit', ''); }
  }

  function boot() {
    sizeCanvas();
    buildDecor();
    applyLayerZ();
    initWeather();
    seedFX();
    COL = readCollab();
    renderChars();
    renderTeamMini();
    renderSyncUI();
    fitWallBoard();
    initZoom();
    requestAnimationFrame(frame);
    setInterval(() => { renderChars(); renderTeamMini(); renderSyncUI(); }, 5000);
    if (window.firebase && firebase.auth) {
      firebase.auth().onAuthStateChanged(() => {
        setTimeout(() => { renderSyncUI(); renderChars(); renderTeamMini(); }, 500);
      });
      attachSync();
    }
    window.addEventListener('resize', () => { sizeCanvas(); spreadTags(true); fitWallBoard(); if (!userZoomed) initZoom(); else applyTransform(); });
    window.addEventListener('orientationchange', () => { userZoomed = false; setTimeout(() => { sizeCanvas(); fitWallBoard(); initZoom(); }, 220); });
    if (window.ResizeObserver) {
      new ResizeObserver(() => sizeCanvas()).observe(stage);
      new ResizeObserver(fitWallBoard).observe(scene);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWallBoard);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
