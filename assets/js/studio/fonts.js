/* ─────────────────────────────────────────────────────────────
   studio/fonts.js — 상업용 무료(라이선스 확인) 한글 폰트 목록 + 실제 로드
   대표님 지시(2026-12-15 #132):
     "폰트는 라이선스 확인된 것만 넣고, 이름만 말하면 확인해서 추가해줘",
     "폰트 목록 샘플이 실제 폰트 모양으로 보여야 해", "폰에서 열어도 폰트 모양이 실제로 바뀌는지 확인".
   · 여기 있는 폰트는 모두 SIL Open Font License 1.1 (구글 폰트 ofl/ 저장소 · Pretendard OFL) 이다.
     라이선스가 확인되지 않은 폰트(Gmarket Sans 등 자체 배포 조건)는 넣지 않는다 — UI 에 '확인 후 추가' 안내만 둔다.
   · 웹폰트는 CDN(font-display: swap)으로만 받는다(저장소 용량 예산 유지). 로드 실패·오프라인에서는 시스템 폰트로 대체된다.
   ───────────────────────────────────────────────────────────── */

export const FALLBACK_STACK = 'system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';

const OFL = { license: 'SIL Open Font License 1.1', licenseUrl: 'https://openfontlicense.org', commercial: '상업적 사용 무료(OFL 1.1)' };
const gf = (slug, extra) => ({ ...OFL, ...extra, source: `https://github.com/google/fonts/tree/main/ofl/${slug}` });

export const FONTS = Object.freeze([
  {
    id: 'pretendard', name: '프리텐다드', latin: 'Pretendard',
    family: 'Pretendard Variable', stack: '"Pretendard Variable",Pretendard,system-ui,sans-serif',
    weights: [400, 600, 700, 800, 900], defaultWeight: 900,
    css: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css',
    ...OFL,
    source: 'https://github.com/orioncactus/pretendard',
    note: '본문·자막 기본값. 굵은 굵기(900)까지 한 파일'
  },
  {
    id: 'noto-sans', name: '노토 산스', latin: 'Noto Sans KR', google: 'Noto Sans KR',
    family: 'Noto Sans KR', stack: '"Noto Sans KR",sans-serif',
    weights: [400, 500, 700, 900], defaultWeight: 900,
    ...gf('notosanskr'), note: '가장 무난한 고딕. 자막 가독성 좋음'
  },
  {
    id: 'noto-serif', name: '노토 세리프', latin: 'Noto Serif KR', google: 'Noto Serif KR',
    family: 'Noto Serif KR', stack: '"Noto Serif KR",serif',
    weights: [400, 700, 900], defaultWeight: 900,
    ...gf('notoserifkr'), note: '차분한 명조. 감성 브이로그 제목'
  },
  {
    id: 'black-han', name: '블랙 한 산스', latin: 'Black Han Sans', google: 'Black Han Sans',
    family: 'Black Han Sans', stack: '"Black Han Sans",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('blackhansans'), note: '아주 굵은 제목용(굵기 하나)'
  },
  {
    id: 'do-hyeon', name: '도현', latin: 'Do Hyeon', google: 'Do Hyeon',
    family: 'Do Hyeon', stack: '"Do Hyeon",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('dohyeon'), note: '굵고 각진 제목용'
  },
  {
    id: 'jua', name: '주아', latin: 'Jua', google: 'Jua',
    family: 'Jua', stack: '"Jua",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('jua'), note: '동글동글한 제목용'
  },
  {
    id: 'gowun-dodum', name: '고운 돋움', latin: 'Gowun Dodum', google: 'Gowun Dodum',
    family: 'Gowun Dodum', stack: '"Gowun Dodum",sans-serif',
    weights: [400], defaultWeight: 400,
    ...gf('gowundodum'), note: '부드러운 고딕'
  },
  {
    id: 'gowun-batang', name: '고운 바탕', latin: 'Gowun Batang', google: 'Gowun Batang',
    family: 'Gowun Batang', stack: '"Gowun Batang",serif',
    weights: [400, 700], defaultWeight: 700,
    ...gf('gowunbatang'), note: '부드러운 명조'
  },
  {
    id: 'song-myung', name: '송명', latin: 'Song Myung', google: 'Song Myung',
    family: 'Song Myung', stack: '"Song Myung",serif',
    weights: [400], defaultWeight: 400,
    ...gf('songmyung'), note: '붓 느낌 명조'
  },
  {
    id: 'nanum-gothic', name: '나눔 고딕', latin: 'Nanum Gothic', google: 'Nanum Gothic',
    family: 'Nanum Gothic', stack: '"Nanum Gothic",sans-serif',
    weights: [400, 700, 800], defaultWeight: 800,
    ...gf('nanumgothic'), note: '익숙한 고딕'
  },
  {
    id: 'nanum-myeongjo', name: '나눔 명조', latin: 'Nanum Myeongjo', google: 'Nanum Myeongjo',
    family: 'Nanum Myeongjo', stack: '"Nanum Myeongjo",serif',
    weights: [400, 700, 800], defaultWeight: 800,
    ...gf('nanummyeongjo'), note: '읽기 편한 명조'
  },
  {
    id: 'gothic-a1', name: '고딕 A1', latin: 'Gothic A1', google: 'Gothic A1',
    family: 'Gothic A1', stack: '"Gothic A1",sans-serif',
    weights: [400, 700, 900], defaultWeight: 900,
    ...gf('gothica1'), note: '깔끔한 고딕'
  },
  {
    id: 'ibm-plex-kr', name: 'IBM 플렉스', latin: 'IBM Plex Sans KR', google: 'IBM Plex Sans KR',
    family: 'IBM Plex Sans KR', stack: '"IBM Plex Sans KR",sans-serif',
    weights: [400, 600, 700], defaultWeight: 700,
    ...gf('ibmplexsanskr'), note: '정돈된 정보형 고딕'
  }
]);

/* 이름만 말한 폰트 — 라이선스를 확인한 뒤 추가한다(지금은 넣지 않음) */
export const PENDING_FONTS = Object.freeze([
  { name: 'Gmarket Sans', reason: '자체 배포 라이선스(무료 사용이나 재배포 조건 별도) — 출처·조건 확인 후 추가' },
  { name: '카페24 폰트', reason: '폰트별 라이선스가 달라 개별 확인 필요' }
]);

export const SAMPLE_TEXT = '가나다 한글 자막 제목 Aa';

export function fontById(id){
  return FONTS.find(f => f.id === id) || FONTS[0];
}

export function fontStack(id){
  const f = fontById(id);
  return f.stack || FALLBACK_STACK;
}

export function fontFamily(id){
  return fontById(id).family;
}

export function weightsOf(id){
  const f = fontById(id);
  return f.weights && f.weights.length ? f.weights : [400];
}

/* 폰트가 가진 굵기 중 가장 가까운 값 */
export function nearestWeight(id, weight){
  const ws = weightsOf(id);
  const w = Number(weight) || ws[0];
  return ws.reduce((best, v) => (Math.abs(v - w) < Math.abs(best - w) ? v : best), ws[0]);
}

function googleUrl(font, text){
  if (!font.google) return '';
  const fam = font.google.replace(/ /g, '+') + (font.weights.length > 1 ? ':wght@' + font.weights.join(';') : '');
  return 'https://fonts.googleapis.com/css2?family=' + fam + '&display=swap' + (text ? '&text=' + encodeURIComponent(text) : '');
}

/* 폰트 하나의 전체 CSS(임의 글자) */
export function fontCssUrl(id){
  const f = fontById(id);
  return f.css || googleUrl(f, '');
}

/* 목록 샘플용 — 샘플 글자만 담아 아주 작은 CSS 로 모두 받는다 */
export function sampleCssUrl(){
  const names = FONTS.filter(f => f.google).map(f => f.name + ' ' + f.latin).join(' ');
  const text = (names + ' ' + SAMPLE_TEXT).replace(/\s+/g, ' ').trim();
  const fams = FONTS.filter(f => f.google).map(f => {
    const fam = f.google.replace(/ /g, '+');
    return 'family=' + fam + (f.weights.length > 1 ? ':wght@' + f.weights.join(';') : '');
  });
  return 'https://fonts.googleapis.com/css2?' + fams.join('&') + '&display=swap&text=' + encodeURIComponent(text);
}

/* ── 브라우저 로더 (Node 테스트에서는 쓰지 않는다) ── */
const linkIds = new Set();

function hasDom(){ return typeof document !== 'undefined'; }

function ensureLink(href, key){
  if (!hasDom() || !href) return Promise.resolve(false);
  if (linkIds.has(key)) return Promise.resolve(true);
  const found = document.querySelector(`link[data-studio-font="${key}"]`);
  if (found){ linkIds.add(key); return Promise.resolve(true); }
  return new Promise(resolve => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.setAttribute('data-studio-font', key);
    l.onload = () => { linkIds.add(key); resolve(true); };
    l.onerror = () => { linkIds.add(key); resolve(false); };
    document.head.appendChild(l);
    setTimeout(() => resolve(linkIds.has(key)), 6000);
  });
}

/* 목록 샘플 폰트 — 화면을 열 때 한 번(작은 CSS 하나) */
let samplePromise = null;
export function loadSampleFonts(){
  if (!hasDom()) return Promise.resolve(false);
  if (!samplePromise) samplePromise = ensureLink(sampleCssUrl(), 'sample');
  return samplePromise;
}

/* 선택한 폰트를 실제로 받아온다 — Canvas·DOM 이 같은 글자 모양을 쓰도록 document.fonts.load 까지 기다린다 */
export async function ensureFont(id, text = SAMPLE_TEXT, weight){
  if (!hasDom()) return false;
  const f = fontById(id);
  const w = nearestWeight(id, weight || f.defaultWeight);
  await ensureLink(fontCssUrl(id), 'full:' + id);
  try {
    if (document.fonts && document.fonts.load){
      await Promise.all([
        document.fonts.load(`${w} 40px "${f.family}"`, text),
        document.fonts.load(`${w} 40px "${f.family}"`, SAMPLE_TEXT)
      ]);
    }
  } catch (e){ /* 로드 실패 → 시스템 폰트로 대체 */ }
  return fontReady(id);
}

/* 그 폰트가 실제로 이 기기에 로드됐는지 */
export function fontReady(id, text = SAMPLE_TEXT){
  if (!hasDom() || !document.fonts || !document.fonts.check) return false;
  const f = fontById(id);
  try { return document.fonts.check(`400 40px "${f.family}"`, text) || document.fonts.check(`900 40px "${f.family}"`, text); }
  catch (e){ return false; }
}

/* 화면 표시용 상태 */
export function licenseLine(font){
  return `${font.license} · ${font.source}`;
}
