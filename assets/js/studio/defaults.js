/* ─────────────────────────────────────────────────────────────
   studio/defaults.js — 컷편집 지침 기본값 · 제목/자막 스타일 기본값 (순수 함수 + 저장)
   대표님 지시(2026-12-15 #132):
     "컷편집 기본값: 문장 사이 쉼은 완전히 제거, 숨소리 제거, 출력은 세로 4K,
      폰트는 굵고 읽기 쉬운 한글 폰트, 제목은 크게·기울임,
      자막은 흰 글씨 + 검정 테두리, 한 줄씩, 인물 턱 바로 아래.
      내가 따로 지침을 주면 그걸 기본값으로 저장해줘."
   → 이 파일의 DEFAULT_SETTINGS 가 그 기본값이고, 화면의 '기본값으로 저장' 은
     localStorage(STUDIO_KEY)에 같은 모양으로 남긴다. '기본값 복원' 은 저장을 지운다.
   최예은 님 확정(v48 · 2026-12-15): 자막 한 줄 7~8자 · 최대 2줄, 외곽선 1~1.5px, 기본 강조색 연노랑,
     소자막(큰 자막 바로 위)·상/하단 위치 선택·사용자 폰트, 숏폼 1080×1920 15~30초 빠른 컷 프리셋.
   ───────────────────────────────────────────────────────────── */

import { SAFE_ZONES } from './safezone.js';

export const STUDIO_KEY = 'pickleStudioDefaults.v1';
export const STUDIO_PREFS_KEY = 'pickleStudioPrefs.v1';
/* 저장 형식 버전 — 2 = 자막 한 줄 10자(띄어쓰기 포함), 3 = v46(사운드 보관함·오디오·세이프존·강조·워터마크),
   4 = 제목 기본 y 를 상단 세이프존 아래로 내림(예은님 피드백 2026-12-15),
   5 = 자막 기본 y 를 하단 세이프존(틱톡 70%) 위로 올림 + 원클릭 자동편집 옵션(2026-12-15 최예은 님 확정),
   6 = v48 — 자막 한 줄 8자·최대 2줄, 외곽선 1.25px, 강조색 #FFF3A8, 소자막·자막 위치(위/아래)·
       사용자 폰트·숏폼 규격(1080×1920 · 15~30초 빠른 컷)·컷별 음량 균일화(2026-12-15 최예은 님 확정). */
export const STUDIO_SETTINGS_VERSION = 6;

/* ── 제목 상단 안전선 ──
   예은님 피드백(2026-12-15): 기본 제목이 릴스·틱톡·클립 상단 UI 밴드(빨간 영역)에 걸린다.
   세이프존 3종 중 가장 큰 상단 여백 = 릴스 14% → 그 아래 1.5% 여유를 둔 15.5% 를
   제목 배경 박스 상단의 하한으로 삼는다. 기본값·프리셋·표지/렌더러가 모두 이 값을 쓴다. */
export const TITLE_TOP_SAFE_PCT = Math.max(...SAFE_ZONES.map(z => Number(z.insetPct.top) || 0));  /* 14 */
export const TITLE_TOP_SAFE_GAP_PCT = 1.5;
/* 제목 세로 중심 기본값 — 두 줄·기본 크기(9%)에서 배경 박스 상단이 16~19% 에 앉고,
   한 줄일 때는 22.5% — 세이프존 상단(14%)과 충분히 떨어진다. */
export const TITLE_DEFAULT_Y_PCT = 29;

/* ── 자막 하단 안전선 ──
   최예은 님 확정(v47 · 2026-12-15): 자막 기본 위치(yPct 74%)가 틱톡·릴스 하단 UI 밴드(틱톡 30%·릴스 28%·클립 26%)에
   걸린다. 세이프존 3종 중 가장 높은 하단 여백 = 틱톡 30% → 70% 선. 그 위 2% 여유를 둔 68% 를
   자막 배경 박스 **하단**의 상한으로 삼고, 기본 자막 중심은 64%(한 줄·기본 크기에서 박스 하단 ≈ 66.8%)로 둔다.
   기본값·프리셋·미리보기·표지/렌더러가 모두 이 값을 쓴다. */
export const CAPTION_BOTTOM_SAFE_PCT = Math.max(...SAFE_ZONES.map(z => Number(z.insetPct.bottom) || 0));  /* 30 — 틱톡 */
export const CAPTION_BOTTOM_SAFE_GAP_PCT = 2;
export const CAPTION_DEFAULT_Y_PCT = 64;

/* ── v48 — 자막 위치(위/아래 안전영역) ──
   최예은 님 확정: "얼굴을 가리지 않는 상단 또는 하단 안전영역 선택 가능 + 기존 하단 안전선(yPct 64,
   안전선 68% 클램프) 유지". 위쪽을 고르면 상단 안전선(14% + 1.5%) 아래, 얼굴 위 여백에 앉힌다. */
export const CAPTION_ZONES = Object.freeze(['bottom', 'top']);
export const CAPTION_ZONE_LABEL = Object.freeze({ bottom: '아래(하단 안전영역)', top: '위(상단 안전영역)' });
export const CAPTION_TOP_DEFAULT_Y_PCT = 25;
/* v48 교차검수 P2 — 자막을 '위'에 두면 제목(18~40%)과 겹쳤다. 위 위치에서 제목이 있으면
   자막 배경 박스를 제목 박스 아래로 내리고, 그 사이에 이만큼(캔버스 높이 %)을 띄운다. */
export const CAPTION_TITLE_GAP_PCT = 1.5;

/* ── v48 교차검수 P2-3 — 자막 한 줄 글자 수 상한 ──
   최예은 님 확정은 한 줄 7~8자(최대 2줄)이다. 슬라이더·지침·저장값 어느 길로 들어와도 8자를 넘기지 않는다.
   (슬라이더 범위가 6~30 이라 10·30 으로 올리면 8자를 넘는 자막이 40~75% 생겼다) */
export const CAPTION_MAX_CHARS_CAP = 8;
export const CAPTION_MAX_CHARS_RANGE = Object.freeze([6, CAPTION_MAX_CHARS_CAP]);

/* ── v48 — 자막 외곽선 기본 두께(px) ──
   확정: "외곽선 획 두께 1~1.5px 로 얇게 기본값 조정". 기준 캔버스(1080×1920) px 이고
   내보내기 배율(4K=×2)에 따라 같은 비율로 굵어진다(render.js strokeWidthFor). */
export const CAPTION_STROKE_PX_DEFAULT = 1.25;
export const CAPTION_STROKE_PX_RANGE = Object.freeze([0, 6]);

/* ── v48 — 기본 강조색 연노랑 ── */
export const EMPHASIS_DEFAULT_COLOR = '#FFF3A8';

/* 출력 규격 — v48 기본은 세로 FHD(1080×1920). 4K/720 은 그대로 선택할 수 있다.
   최예은 님 확정(v48): "1080×1920(9:16 세로) 기본값/프리셋 지원 — 기존 4K/세로 옵션과 충돌 없이" */
export const OUTPUT_PRESETS = Object.freeze([
  { id: '1080', label: '세로 FHD · 1080×1920', w: 1080, h: 1920, note: 'v48 기본 · 숏폼 표준 · 휴대폰에서 가장 빠름' },
  { id: '4k', label: '세로 4K · 2160×3840', w: 2160, h: 3840, note: '대표님 v45 기본값 · 인코딩이 오래 걸립니다' },
  { id: '720', label: '세로 HD · 720×1280', w: 720, h: 1280, note: '미리보기·저사양' }
]);

export const DEFAULT_FONT = 'pretendard';

export const DEFAULT_SETTINGS = Object.freeze({
  version: 1,
  /* 컷편집 지침 — 화면에서 바꾸면 그 값이 편집에 바로 쓰인다 */
  cuts: {
    removePauses: true,      /* 문장 사이 쉼 완전히 제거 */
    removeBreaths: true,     /* 숨소리 제거 */
    leadMs: 80,              /* 말 시작 앞 여유 */
    tailMs: 120,             /* 말 끝 뒤 여유 */
    minGapMs: 90             /* 이보다 짧은 틈은 붙인다 */
  },
  output: {
    preset: '1080',
    width: 1080,
    height: 1920,
    fps: 30,
    format: 'auto'           /* auto = 브라우저가 mp4 되면 mp4, 아니면 webm */
  },
  transcript: {
    mode: 'auto',            /* auto = 대본 없으면 자동 전사 · script = 대본 있으면 교정 */
    maxChars: 8,             /* 자막 한 줄 글자 수 — 띄어쓰기 포함 8자(최예은 님 확정 v48 · 7~8자) */
    minCaptionMs: 600,       /* 자막 최소 노출(다음 줄 시작을 미뤄 겹치지 않게) */
    offsetMs: 0,             /* 자막 전체 ±0.1초 미세 조정 */
    keywordText: '',         /* 색 강조할 단어(쉼표로 구분) */
    emphasizeNumbers: true,   /* 숫자 자동 강조 */
    emphasizeEnglish: true    /* 영문 자동 강조 */
  },
  /* v48 — 숏폼 규격·길이(1080×1920 · 15~30초 · 빠른 컷) */
  shortform: {
    on: true,                          /* 목표 길이(15~30초)에 맞춰 자동으로 덜어 낸다 */
    presetId: 'shortform-15-30',
    minSec: 15,
    maxSec: 30,
    targetSec: 20,
    cutSec: 1.5                        /* 빠른 템포 컷 길이(1.0~3.0초) */
  },
  /* v46 — 내 효과음·BGM · 오디오 보정(Issue #44) */
  audio: {
    duckOn: true,            /* 말할 때 BGM 자동 낮춤 */
    duckDb: 9,               /* 6~12dB */
    denoise: 'mid',          /* off | low | mid | high */
    normalizeOn: true,       /* 클립별 -14 LUFS 근사 자동 맞춤 */
    targetLufs: -14,
    bgmGainDb: -8,
    sfxGainDb: -2,
    /* v48 — 현장 소리 유지 + 컷별 음량 균일화 */
    uniformCuts: true,       /* 컷(구간)마다 RMS·근사 LUFS 를 재 게인을 고르게 맞춘다 */
    cutMaxDb: 6,             /* 컷별로 올리고 내리는 최대 폭(±dB) — 펌핑 방지 */
    keepAmbient: true        /* 현장 소리를 통째로 죽이지 않는다(원본 최소 35%) */
  },
  /* v46 — 텍스트 컷편집 · 리텐션 보조 */
  cutsV46: {
    fillerOn: true,
    fillerWords: '어, 음, 으, 아',   /* 간투사 목록(쉼표 구분) */
    zoomOn: true,
    zoomPct: 4,              /* 컷 전환 미세 줌(1.00 → 1.04) */
    ctaOn: false,
    ctaText: '매장에서 만나요',
    ctaSub: '파주 금화초점',
    ctaSec: 2.5,
    chromaOn: false,
    chromaColor: '#00FF00',
    chromaTolerance: 0.32
  },
  /* v46 — 세이프존(미리보기 전용) */
  safezones: [],
  /* v46 — 로고 워터마크(투명 PNG). 그림 자체는 IndexedDB(assets)에 둔다 */
  watermark: {
    on: false,
    assetId: '',
    name: '',
    position: 'br',          /* tl | tr | bl | br */
    target: 'both',          /* both | video | cover — 영상 위 / 표지 PNG / 둘 다 */
    sizePct: 16,
    opacity: 0.9,
    marginPct: 4
  },
  /* v46 — 강조 색·키워드 (v48 기본 연노랑) */
  emphasize: {
    color: EMPHASIS_DEFAULT_COLOR
  },
  /* 제목 스타일 — 크게 · 기울임(대표님 기본값) */
  title: {
    font: DEFAULT_FONT,
    weight: 900,
    sizePct: 9,
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokePct: 0,
    strokePx: 0,
    boxOn: true,
    boxColor: '#000000',
    boxOpacity: 0.38,
    boxPadPct: 30,
    letterSpacingPct: -1.5,
    italic: true,
    align: 'center',
    yPct: TITLE_DEFAULT_Y_PCT,
    lineHeightPct: 1.14,
    safeMarginPct: 5,
    maxLines: 2
  },
  /* 자막 스타일 — 흰 글씨 + 얇은 검정 테두리(1.25px) · 최대 2줄 · 하단(또는 상단) 안전영역 */
  caption: {
    font: DEFAULT_FONT,
    weight: 800,
    sizePct: 4.6,
    color: '#FFFFFF',
    emphasisColor: EMPHASIS_DEFAULT_COLOR,
    strokeColor: '#000000',
    strokePct: 1,            /* 옛 값(% 글자 크기) — strokePx 가 있으면 쓰지 않는다 */
    strokePx: CAPTION_STROKE_PX_DEFAULT,
    boxOn: false,
    boxColor: '#000000',
    boxOpacity: 0.3,
    boxPadPct: 22,
    letterSpacingPct: 0,
    italic: false,
    align: 'center',
    yPct: CAPTION_DEFAULT_Y_PCT,
    zone: 'bottom',          /* bottom | top — 얼굴을 가리지 않는 안전영역 */
    lineHeightPct: 1.2,
    safeMarginPct: 4,
    maxLines: 2
  },
  /* v48 — 소자막(큰 자막 바로 위 보조 자막) — 별도 폰트·배경 박스 */
  subCaption: {
    on: true,
    text: '',
    font: DEFAULT_FONT,
    weight: 700,
    sizePct: 3.1,
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokePct: 1,
    strokePx: 1,
    boxOn: true,
    boxColor: '#000000',
    boxOpacity: 0.42,
    boxPadPct: 20,
    letterSpacingPct: 0,
    italic: false,
    align: 'center',
    lineHeightPct: 1.18,
    safeMarginPct: 5,
    maxLines: 1,
    gapPct: 1.2,             /* 큰 자막 박스 위쪽과의 간격(캔버스 높이 %) */
    when: 'caption'          /* caption = 큰 자막이 보일 때만 · always = 영상 내내 */
  },
  /* v47 — 원클릭 자동편집 · 로컬 VoiceStudio(100% 선택) */
  autoedit: {
    voiceStudioOn: false,                    /* 기본은 끔 — 원격 음성 서비스가 아니라 대표님 PC의 로컬 서버 */
    voiceStudioUrl: 'http://localhost:8000',
    voiceStudioVoice: '',                    /* 빈 값 = 서버 기본 음성 */
    voiceStudioModel: '',                    /* 빈 값 = 서버 기본 모델 */
    voiceStudioFormat: 'wav',                /* wav | mp3 */
    keyword: '',                             /* 마지막으로 쓴 한 줄 키워드 */
    motionCutOn: true,                       /* 말 없는 클립은 화면 움직임으로 핵심 컷 선별 */
    tempoSnapOn: true,                       /* 컷 경계를 BGM 박자(없으면 120BPM)에 맞춤 */
    cutSec: 2.2,                             /* 핵심 컷 길이(1.5~3초) */
    keepRatio: 0.55,                         /* 말 없는 클립에서 남길 비율 */
    /* v48 — 컷별 음량 균일화 생사 */
    uniformCuts: true
  },
  /* v48 — 키워드 → 피드 캡션·20초 더빙 대본(로컬 규칙) */
  captionGen: {
    keyword: '',                             /* 마지막으로 쓴 키워드 */
    seconds: 20                              /* 더빙 대본 길이(15~30초) */
  },
  /* 대표님이 글로 준 지침 — 기본값과 함께 저장한다 */
  note: ''
});

/* 스타일 항목별 허용 범위(벗어난 값은 잘라 넣는다) */
export const STYLE_RANGES = Object.freeze({
  sizePct: [2, 20],
  strokePct: [0, 30],
  strokePx: [0, 6],
  boxOpacity: [0, 1],
  boxPadPct: [0, 100],
  letterSpacingPct: [-20, 40],
  yPct: [0, 100],
  gapPct: [0, 12],
  lineHeightPct: [0.8, 2.4],
  safeMarginPct: [0, 15],
  weight: [100, 900]
});

export const ALIGNS = Object.freeze(['left', 'center', 'right']);
export const ALIGN_LABEL = Object.freeze({ left: '왼쪽', center: '가운데', right: '오른쪽' });

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : d);
const fontId = (v, d) => (typeof v === 'string' && v ? v : d);

function normalizeStyle(src, base){
  const s = src && typeof src === 'object' ? src : {};
  const out = {};
  for (const [k, v] of Object.entries(base)){
    if (typeof v === 'boolean') out[k] = bool(s[k], v);
    else if (k === 'color' || k === 'strokeColor' || k === 'boxColor' || k === 'emphasisColor') out[k] = color(s[k], v);
    else if (k === 'align') out[k] = ALIGNS.includes(s[k]) ? s[k] : v;
    else if (k === 'zone') out[k] = CAPTION_ZONES.includes(s[k]) ? s[k] : v;
    else if (k === 'font') out[k] = fontId(s[k], v);
    else if (k === 'maxLines') out[k] = clamp(Math.round(num(s[k], v)), 1, 2);
    else if (k === 'when') out[k] = s[k] === 'always' ? 'always' : v;
    else if (typeof v === 'string') out[k] = typeof s[k] === 'string' ? s[k].slice(0, 120) : v;
    else if (Array.isArray(STYLE_RANGES[k])) out[k] = clamp(num(s[k], v), STYLE_RANGES[k][0], STYLE_RANGES[k][1]);
    else out[k] = num(s[k], v);
  }
  return out;
}

/* 어떤 모양이 들어와도 화면이 기대하는 완전한 설정으로 만든다 */
export function normalizeSettings(src){
  const s = src && typeof src === 'object' ? src : {};
  const d = DEFAULT_SETTINGS;
  const cuts = s.cuts && typeof s.cuts === 'object' ? s.cuts : {};
  const output = s.output && typeof s.output === 'object' ? s.output : {};
  const tr = s.transcript && typeof s.transcript === 'object' ? s.transcript : {};
  const preset = OUTPUT_PRESETS.find(p => p.id === output.preset) || OUTPUT_PRESETS[0];
  const width = Math.round(clamp(num(output.width, preset.w), 240, 4320));
  const height = Math.round(clamp(num(output.height, preset.h), 240, 7680));
  return {
    version: num(s.version, d.version),
    cuts: {
      removePauses: bool(cuts.removePauses, d.cuts.removePauses),
      removeBreaths: bool(cuts.removeBreaths, d.cuts.removeBreaths),
      leadMs: clamp(num(cuts.leadMs, d.cuts.leadMs), 0, 1000),
      tailMs: clamp(num(cuts.tailMs, d.cuts.tailMs), 0, 2000),
      minGapMs: clamp(num(cuts.minGapMs, d.cuts.minGapMs), 0, 1000)
    },
    output: {
      preset: preset.id,
      width,
      height,
      fps: clamp(Math.round(num(output.fps, d.output.fps)), 12, 60),
      format: ['auto', 'mp4', 'webm'].includes(output.format) ? output.format : 'auto'
    },
    shortform: {
      on: bool((s.shortform || {}).on, d.shortform.on),
      presetId: String((s.shortform || {}).presetId || d.shortform.presetId).slice(0, 40),
      minSec: clamp(num((s.shortform || {}).minSec, d.shortform.minSec), 5, 60),
      maxSec: clamp(num((s.shortform || {}).maxSec, d.shortform.maxSec), 8, 180),
      targetSec: clamp(num((s.shortform || {}).targetSec, d.shortform.targetSec), 5, 180),
      cutSec: clamp(num((s.shortform || {}).cutSec, d.shortform.cutSec), 0.6, 3)
    },
    transcript: {
      mode: tr.mode === 'script' ? 'script' : 'auto',
      maxChars: clamp(Math.round(num(tr.maxChars, d.transcript.maxChars)), 6, CAPTION_MAX_CHARS_CAP),
      minCaptionMs: clamp(num(tr.minCaptionMs, d.transcript.minCaptionMs), 200, 3000),
      offsetMs: clamp(Math.round(num(tr.offsetMs, d.transcript.offsetMs)), -2000, 2000),
      keywordText: String(tr.keywordText == null ? '' : tr.keywordText).slice(0, 400),
      emphasizeNumbers: bool(tr.emphasizeNumbers, d.transcript.emphasizeNumbers),
      emphasizeEnglish: bool(tr.emphasizeEnglish, d.transcript.emphasizeEnglish)
    },
    audio: {
      duckOn: bool((s.audio || {}).duckOn, d.audio.duckOn),
      duckDb: clamp(num((s.audio || {}).duckDb, d.audio.duckDb), 6, 12),
      denoise: ['off', 'low', 'mid', 'high'].includes((s.audio || {}).denoise) ? s.audio.denoise : d.audio.denoise,
      normalizeOn: bool((s.audio || {}).normalizeOn, d.audio.normalizeOn),
      targetLufs: clamp(num((s.audio || {}).targetLufs, d.audio.targetLufs), -30, -5),
      bgmGainDb: clamp(num((s.audio || {}).bgmGainDb, d.audio.bgmGainDb), -40, 6),
      sfxGainDb: clamp(num((s.audio || {}).sfxGainDb, d.audio.sfxGainDb), -40, 6),
      uniformCuts: bool((s.audio || {}).uniformCuts, d.audio.uniformCuts),
      cutMaxDb: clamp(num((s.audio || {}).cutMaxDb, d.audio.cutMaxDb), 1, 12),
      keepAmbient: bool((s.audio || {}).keepAmbient, d.audio.keepAmbient)
    },
    cutsV46: {
      fillerOn: bool((s.cutsV46 || {}).fillerOn, d.cutsV46.fillerOn),
      fillerWords: String((s.cutsV46 || {}).fillerWords == null ? d.cutsV46.fillerWords : s.cutsV46.fillerWords).slice(0, 200),
      zoomOn: bool((s.cutsV46 || {}).zoomOn, d.cutsV46.zoomOn),
      zoomPct: clamp(num((s.cutsV46 || {}).zoomPct, d.cutsV46.zoomPct), 0, 12),
      ctaOn: bool((s.cutsV46 || {}).ctaOn, d.cutsV46.ctaOn),
      ctaText: String((s.cutsV46 || {}).ctaText == null ? d.cutsV46.ctaText : s.cutsV46.ctaText).slice(0, 60),
      ctaSub: String((s.cutsV46 || {}).ctaSub == null ? d.cutsV46.ctaSub : s.cutsV46.ctaSub).slice(0, 60),
      ctaSec: clamp(num((s.cutsV46 || {}).ctaSec, d.cutsV46.ctaSec), 1, 8),
      chromaOn: bool((s.cutsV46 || {}).chromaOn, d.cutsV46.chromaOn),
      chromaColor: color((s.cutsV46 || {}).chromaColor, d.cutsV46.chromaColor),
      chromaTolerance: clamp(num((s.cutsV46 || {}).chromaTolerance, d.cutsV46.chromaTolerance), 0.05, 0.9)
    },
    safezones: (Array.isArray(s.safezones) ? s.safezones : []).filter(id => ['reels', 'tiktok', 'naverclip'].includes(id)).slice(0, 3),
    watermark: {
      on: bool((s.watermark || {}).on, d.watermark.on),
      assetId: String((s.watermark || {}).assetId || '').slice(0, 80),
      name: String((s.watermark || {}).name || '').slice(0, 120),
      position: ['tl', 'tr', 'bl', 'br'].includes((s.watermark || {}).position) ? s.watermark.position : d.watermark.position,
      target: ['both', 'video', 'cover'].includes((s.watermark || {}).target) ? s.watermark.target : d.watermark.target,
      sizePct: clamp(num((s.watermark || {}).sizePct, d.watermark.sizePct), 4, 40),
      opacity: clamp(num((s.watermark || {}).opacity, d.watermark.opacity), 0.05, 1),
      marginPct: clamp(num((s.watermark || {}).marginPct, d.watermark.marginPct), 0, 20)
    },
    emphasize: {
      color: color((s.emphasize || {}).color, d.emphasize.color)
    },
    autoedit: {
      voiceStudioOn: bool((s.autoedit || {}).voiceStudioOn, d.autoedit.voiceStudioOn),
      voiceStudioUrl: String((s.autoedit || {}).voiceStudioUrl == null ? d.autoedit.voiceStudioUrl : s.autoedit.voiceStudioUrl).slice(0, 200),
      voiceStudioVoice: String((s.autoedit || {}).voiceStudioVoice || '').slice(0, 80),
      voiceStudioModel: String((s.autoedit || {}).voiceStudioModel || '').slice(0, 80),
      voiceStudioFormat: ['wav', 'mp3'].includes((s.autoedit || {}).voiceStudioFormat) ? s.autoedit.voiceStudioFormat : d.autoedit.voiceStudioFormat,
      keyword: String((s.autoedit || {}).keyword || '').slice(0, 200),
      motionCutOn: bool((s.autoedit || {}).motionCutOn, d.autoedit.motionCutOn),
      tempoSnapOn: bool((s.autoedit || {}).tempoSnapOn, d.autoedit.tempoSnapOn),
      cutSec: clamp(num((s.autoedit || {}).cutSec, d.autoedit.cutSec), 1.5, 3),
      keepRatio: clamp(num((s.autoedit || {}).keepRatio, d.autoedit.keepRatio), 0.2, 1),
      uniformCuts: bool((s.autoedit || {}).uniformCuts, d.autoedit.uniformCuts)
    },
    captionGen: {
      keyword: String((s.captionGen || {}).keyword || '').slice(0, 200),
      seconds: clamp(num((s.captionGen || {}).seconds, d.captionGen.seconds), 15, 30)
    },
    title: normalizeStyle(s.title, d.title),
    caption: normalizeStyle({ ...(s.caption || {}), emphasisColor: (s.caption || {}).emphasisColor || (s.emphasize || {}).color }, d.caption),
    subCaption: normalizeStyle(s.subCaption, d.subCaption),
    note: String(s.note == null ? '' : s.note).slice(0, 2000)
  };
}

export function cloneSettings(src = DEFAULT_SETTINGS){
  return JSON.parse(JSON.stringify(normalizeSettings(src)));
}

/* 저장된 기본값 읽기 — 저장이 없거나 깨졌으면 기본값.
   v1 저장값의 16자는 '옛 기본값'이라 지금 기본값(8자)으로 옮긴다(대표님 10자 → 예은님 7~8자 확정, 2026-12-15). */
export function loadSettings(storage){
  try {
    const raw = storage && storage.getItem(STUDIO_KEY);
    if (!raw) return { settings: cloneSettings(), saved: null };
    const j = JSON.parse(raw);
    const src = j.settings || j;
    const settings = normalizeSettings(src);
    const version = Number(j.v || 1);
    const savedMax = src && src.transcript ? src.transcript.maxChars : undefined;
    const savedY = src && src.title ? src.title.yPct : undefined;
    if (version < 2 && Number(savedMax) === 16){
      settings.transcript.maxChars = DEFAULT_SETTINGS.transcript.maxChars;
    }
    /* v6 (v48) — 자막 10자는 옛 기본값이다 → 8자로 옮긴다. 직접 다른 값을 고른 경우는 손대지 않는다. */
    if (version < 6 && Number(savedMax) === 10){
      settings.transcript.maxChars = DEFAULT_SETTINGS.transcript.maxChars;
    }
    /* v4 — 예전 기본값(15%)을 그대로 들고 있던 저장값은 새 기본값으로 옮긴다.
       사용자가 직접 다른 값을 고른 경우(15 가 아닌 값)는 손대지 않는다. */
    if (version < STUDIO_SETTINGS_VERSION && Number(savedY) === 15){
      settings.title.yPct = DEFAULT_SETTINGS.title.yPct;
    }
    /* v5 — 예전 자막 기본값(턱 아래 74%)을 들고 있던 저장값은 하단 세이프존(70%) 위 기본값으로 옮긴다.
       대표님이 직접 다른 값을 고른 경우(74 가 아닌 값)는 손대지 않는다. */
    const savedCapY = src && src.caption ? src.caption.yPct : undefined;
    if (version < STUDIO_SETTINGS_VERSION && Number(savedCapY) === 74){
      settings.caption.yPct = DEFAULT_SETTINGS.caption.yPct;
    }
    /* v6 (v48) — 강조색 옛 기본값(#FFD166)과 자막 최대 줄(1)·외곽선(% 글자 크기 7)을 새 기본값으로.
       대표님이 직접 고른 색(다른 값)은 손대지 않는다. */
    if (version < 6){
      const savedEm = (src && src.caption && src.caption.emphasisColor) || (src && src.emphasize && src.emphasize.color);
      if (!savedEm || String(savedEm).toUpperCase() === '#FFD166'){
        settings.caption.emphasisColor = DEFAULT_SETTINGS.caption.emphasisColor;
        settings.emphasize.color = DEFAULT_SETTINGS.emphasize.color;
      }
      const savedLines = src && src.caption ? src.caption.maxLines : undefined;
      if (savedLines == null || Number(savedLines) === 1) settings.caption.maxLines = DEFAULT_SETTINGS.caption.maxLines;
      const savedStrokePct = src && src.caption ? src.caption.strokePct : undefined;
      if (savedStrokePct == null || Number(savedStrokePct) === 7){
        settings.caption.strokePx = CAPTION_STROKE_PX_DEFAULT;
        settings.caption.strokePct = DEFAULT_SETTINGS.caption.strokePct;
      }
    }
    return { settings, saved: j.savedAt || null };
  } catch (e){
    return { settings: cloneSettings(), saved: null };
  }
}

export function saveSettings(storage, settings, at = Date.now()){
  const payload = { v: STUDIO_SETTINGS_VERSION, savedAt: new Date(at).toISOString(), settings: normalizeSettings(settings) };
  try { storage && storage.setItem(STUDIO_KEY, JSON.stringify(payload)); } catch (e){ /* 저장 공간 없음 */ }
  return payload;
}

export function clearSettings(storage){
  try { storage && storage.removeItem(STUDIO_KEY); } catch (e){ /* */ }
}

/* 기본값과 다른 항목만 — '저장하면 무엇이 바뀌는지' 화면에 보여 준다 */
export function diffFromDefault(settings){
  const a = normalizeSettings(settings);
  const b = DEFAULT_SETTINGS;
  const out = [];
  for (const sec of ['cuts', 'output', 'shortform', 'transcript', 'audio', 'cutsV46', 'autoedit', 'captionGen', 'watermark', 'emphasize', 'title', 'caption', 'subCaption']){
    for (const k of Object.keys(b[sec])){
      if (JSON.stringify(a[sec][k]) !== JSON.stringify(b[sec][k])) out.push(`${sec}.${k}`);
    }
  }
  if (JSON.stringify(a.safezones) !== JSON.stringify(b.safezones)) out.push('safezones');
  if (a.note !== b.note) out.push('note');
  return out;
}

/* 지침 한 줄 — 계획 JSON·화면 요약에 같은 문장을 쓴다 */
export function settingsLine(settings){
  const s = normalizeSettings(settings);
  const cut = [s.cuts.removePauses ? '쉼 제거' : '쉼 유지', s.cuts.removeBreaths ? '숨소리 제거' : '숨소리 유지'];
  const out = `세로 ${s.output.width}×${s.output.height} · ${s.output.fps}fps`;
  const short = s.shortform.on ? ` · 숏폼 ${s.shortform.minSec}~${s.shortform.maxSec}초(목표 ${s.shortform.targetSec}초 · 컷 ${s.shortform.cutSec}초)` : '';
  const cap = `자막 ${s.caption.color} + ${s.caption.strokePx}px 테두리 · ${s.transcript.maxChars}자 최대 ${s.caption.maxLines}줄 · ${s.caption.zone === 'top' ? '상단' : '하단'} 안전영역 ${Math.round(s.caption.yPct)}%`;
  const sub = s.subCaption.on && String(s.subCaption.text || '').trim() ? ' · 소자막' : '';
  const aud = (s.audio.uniformCuts ? ' · 컷별 음량 균일화' : '') + (s.audio.keepAmbient ? ' · 현장 소리 유지' : '');
  return `${cut.join(' · ')} · ${out}${short} · ${cap}${sub}${aud}`;
}

/* 글자 크기 자동 축소 안내 — 화면·보고서에 같은 문구 */
export function shrinkNote(layout){
  if (!layout || !layout.ok) return '';
  if (layout.autoShrunk) return `화면/박스 안에 넣으려고 두 줄을 같은 비율(${Math.round(layout.scale * 100)}%)로 줄였습니다`;
  return '';
}

/* ─────────────────────────────────────────────────────────────
   내가 준 지침 문장 → 설정 (2026-12-15 #132 "내 지침대로 편집해줘")
   자유 문장을 전부 이해하지는 않는다. 아래 표현만 알아듣고, 알아들은 항목을 그대로 돌려준다.
   ───────────────────────────────────────────────────────────── */
const COLOR_WORDS = [
  { re: /노란|노랑|옐로/, hex: '#FFD166', name: '노란' },
  { re: /흰|하양|화이트/, hex: '#FFFFFF', name: '흰' },
  { re: /검정|검은|블랙/, hex: '#000000', name: '검정' },
  { re: /빨간|빨강|레드/, hex: '#E4572E', name: '빨간' },
  { re: /파란|파랑|블루/, hex: '#3B82F6', name: '파란' },
  { re: /초록|녹색|그린/, hex: '#22C55E', name: '초록' }
];

export function applyInstruction(text, settings){
  const src = normalizeSettings(settings);
  const next = JSON.parse(JSON.stringify(src));
  const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!t) return { settings: next, applied: [], understood: 0 };
  /* 지침을 '쉼은 남기고 / 숨소리는 없애줘' 처럼 토막내어, 같은 토막 안의 낱말끼리 짝짓는다 */
  const raw = t.split(/(?:고|며|,|\.|·|;|\n)\s*/).map(c => c.trim()).filter(Boolean);
  /* 주어(제목·자막·쉼…)가 없는 토막은 앞 토막에 붙인다 — "제목은 기울이지 말고 크게" 의 '크게' */
  const SUBJECT = /쉼|쉬는|정적|무음|숨 ?소리|숨소리|제목|자막|4k|1080|720|출력|굵게|굵은|영상/i;
  const clauses = [];
  for (const c of raw){
    if (clauses.length && !SUBJECT.test(c)) clauses[clauses.length - 1] += ' ' + c;
    else clauses.push(c);
  }
  const applied = [];
  const seen = new Set();
  const add = (line) => { if (!seen.has(line)){ seen.add(line); applied.push(line); } };
  const OFF = /(없애|없에|제거|빼|지워|커트|삭제)/;
  const ON = /(유지|남겨|남기|살려|그대로|안 ?빼)/;

  for (const c of clauses){
    if (/쉼|쉬는|정적|무음/.test(c)){
      if (OFF.test(c)){ next.cuts.removePauses = true; add('쉼 제거'); }
      else if (ON.test(c)){ next.cuts.removePauses = false; add('쉼 유지'); }
    }
    if (/숨소리|숨 ?소리/.test(c)){
      if (OFF.test(c)){ next.cuts.removeBreaths = true; add('숨소리 제거'); }
      else if (ON.test(c)){ next.cuts.removeBreaths = false; add('숨소리 유지'); }
    }
    if (/4k|2160/i.test(c)){ next.output = { ...next.output, preset: '4k', width: 2160, height: 3840 }; add('세로 4K'); }
    else if (/1080|fhd|풀hd/i.test(c)){ next.output = { ...next.output, preset: '1080', width: 1080, height: 1920 }; add('세로 1080'); }
    else if (/720/i.test(c)){ next.output = { ...next.output, preset: '720', width: 720, height: 1280 }; add('세로 720'); }
    const chars = c.match(/(\d{1,2})\s*자/);
    if (chars && /자막/.test(c)){
      const want = Number(chars[1]);
      /* v48 확정은 한 줄 7~8자 — 어떤 지침이든 8자를 넘기지 않는다(v48 교차검수 P2-3) */
      const n = clamp(want, 6, CAPTION_MAX_CHARS_CAP);
      next.transcript.maxChars = n;
      add(want > CAPTION_MAX_CHARS_CAP ? `자막 한 줄 ${n}자(확정 상한)` : `자막 한 줄 ${n}자`);
    }
    /* v48 — 숏폼 길이·컷 템포·소자막·자막 위치·컷별 음량 균일화 */
    if (/숏폼|릴스|클립/.test(c)){
      const n = c.match(/(\d{1,2})\s*초/);
      if (n){
        const target = clamp(Number(n[1]), 5, 60);
        next.shortform.targetSec = target;
        next.shortform.maxSec = Math.max(next.shortform.maxSec, target);
        add(`숏폼 목표 ${target}초`);
      } else { next.shortform.on = true; add('숏폼 규격'); }
    }
    if (/소자막|보조 ?자막|서브 ?자막/.test(c)){
      if (OFF.test(c)){ next.subCaption.on = false; add('소자막 끔'); }
      else { next.subCaption.on = true; add('소자막 켜기'); }
    }
    if (/균일|음량|볼륨/.test(c)){
      if (ON.test(c) || /균일/.test(c)){ next.audio.uniformCuts = true; add('컷별 음량 균일화'); }
      if (/현장 ?소리/.test(c)){ next.audio.keepAmbient = !OFF.test(c); add(next.audio.keepAmbient ? '현장 소리 유지' : '현장 소리 빼기'); }
    }
    if (/제목/.test(c)){
      for (const col of COLOR_WORDS){
        if (col.re.test(c)){ next.title.color = col.hex; add(`제목 ${col.name} 글씨`); break; }
      }
      if (/(기울이지|기울임 ?없|똑바로|반듯)/.test(c)){ next.title.italic = false; add('제목 기울임 없음'); }
      else if (/(기울|이탤릭)/.test(c)){ next.title.italic = true; add('제목 기울임'); }
      if (/크게/.test(c)){ next.title.sizePct = Math.max(next.title.sizePct, 11); add('제목 크게'); }
      else if (/작게/.test(c)){ next.title.sizePct = Math.min(next.title.sizePct, 6.5); add('제목 작게'); }
    }
    if (/자막/.test(c)){
      for (const col of COLOR_WORDS){
        if (col.re.test(c)){ next.caption.color = col.hex; add(`자막 ${col.name} 글씨`); break; }
      }
      if (/크게/.test(c)){ next.caption.sizePct = Math.min(20, next.caption.sizePct + 1); add('자막 크게'); }
      else if (/작게/.test(c)){ next.caption.sizePct = Math.max(2, next.caption.sizePct - 0.8); add('자막 작게'); }
      if (/(턱|아래쪽|아래에|하단)/.test(c)){ next.caption.zone = 'bottom'; next.caption.yPct = CAPTION_DEFAULT_Y_PCT; add('자막 하단 세이프존 위'); }
      else if (/(위쪽|위에|상단|얼굴 ?위)/.test(c)){ next.caption.zone = 'top'; next.caption.yPct = CAPTION_TOP_DEFAULT_Y_PCT; add('자막 상단 안전영역'); }
      if (/(테두리|외곽선)/.test(c)){ next.caption.strokePx = CAPTION_STROKE_PX_DEFAULT; next.caption.strokeColor = '#000000'; add(`자막 검정 테두리 ${CAPTION_STROKE_PX_DEFAULT}px`); }
      if (/연노랑|노란|노랑/.test(c)){ next.caption.emphasisColor = EMPHASIS_DEFAULT_COLOR; next.emphasize.color = EMPHASIS_DEFAULT_COLOR; add('강조 연노랑'); }
    }
    if (/굵게|굵은|두껍게/.test(c)){ next.title.weight = 900; next.caption.weight = 900; add('굵게'); }
  }
  next.note = String(text || '').slice(0, 2000);
  return { settings: next, applied: [...new Set(applied)], understood: new Set(applied).size };
}
