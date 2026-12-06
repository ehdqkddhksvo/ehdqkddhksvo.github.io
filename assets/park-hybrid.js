/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v12 하이브리드 씬 엔진
   L0 실사 플레이트(CSS) → L1 접지 그림자 → L2 3D 말 스프라이트(alpha 캔버스)
   → L3 라벨·히트박스(DOM) → L4 HUD(DOM, park.js)
   · 기수·인물 메시 0개. 말 자체가 비서다(2026-12-03 기준 7인 — 포포·슈슈·슈디·피티·페페·코코볼·닷).
   · 인원수는 addCharacters 로 들어온 수에서 센다. 레인·출발 위치·마방 배지는 6에 고정하지 않는다.
   · 카메라는 플레이트와 같은 원근을 쓰기 위해 '화면 정렬 직교 카메라'를 쓰고,
     말의 위치·크기·방향은 플레이트에서 측정한 트랙 경로(TRACK_PATH)를 따른다.
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { computeEnvironment } from './park-sky.js?v=23';
import { HorseSprite, RES as SPRITE_RES, shadowImage, HORSE_H_M, sheetInfo,
  headingAngle2D, spriteWidth, frameCount as horseFrameCount, portraitFile,
  pickHorseAngle, prefetchHorseAngle, clearPrefetch, markFirstPaint
} from './park12-horse.js?v=23';
import {
  STAGE, TRACK_PATH, HORSE_IDENTITY, HORSE_FALLBACK, LANES, LABEL_ANCHORS, laneOffsets,
  VIEWS, VIEW_FOCUS, HORSE_SCALE_K, LAP_SECONDS, SHADOW_LEN, COURSE_PATH,
  COURSE_HORIZON_Y, COURSE_CAM_H, COURSE_LAP, PADDOCK_SPOTS, PADDOCK_AREA,
  STABLE_BASE, STABLE_PATCH_DIR, STABLE_STALLS, STABLE_STALLS_BY_DRAW, stableOnFor,
  COURSE_PPM_MIN, COURSE_RAIL_EDGE, courseTune,
  courseFormation, courseRows, courseFrontLanes, courseBackLanes, courseSlotOrder, CAM_V,
  COURSE_FENCE_BANDS
} from './park12-data.js?v=23';

const DEG = Math.PI / 180;
const STATUS_CLASS = { '업무 진행':'work', '협업 중':'collab', '휴식':'rest', '출발 대기':'wait', '출발 준비':'wait', '토큰 소진':'off', '업무 완료':'done', '대기':'wait', '업무 대행':'dep', '진행률 미확인':'wait' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const EASE = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
/* v12b: 저폴리 GLB 경주마를 실사 갤롭 스프라이트로 교체했다(park12-horse.js).
   v12c: 측면 1종 대신 정면·3/4 정측면·3/4 후측면 시트를 두고, 트랙 접선과
         화면 원근 방향으로 구간별 최적 각도를 자동 선택한다. */
/* v12d 근경 카메라 — 플레이트 실측: 지면 소실선 y=615, 카메라 높이 2.9m.
   화면 1m당 px = (v − 615) ÷ 2.9. 말 키 = 1.6m × ppm 이므로 근경에서 목책(1.15m)보다
   항상 크고, 각도 시트의 cell_px_per_meter 와 맞물려 세대가 바뀌어도 크기가 같다. */
const COURSE_CAM_U = 960;      /* 카메라(나디르) 열 — 원근 중심 */
const COURSE_CAM_V = 1220;     /* 나디르 행(프레임 아래) */
const COURSE_FOCAL = 1400;     /* 추정 초점거리(px) — 지면 방향 압축 해제 계수 */
/* 래스터에서 딴 진행방위는 국소적으로 흔들리므로(±10도) 창 평균으로 부드럽게 만든다. */
function pathSmoothHead(PATH){
  if (PATH.__hs) return PATH.__hs;
  const N = PATH.length, win = 16;
  const closed = Math.hypot(PATH[0][0] - PATH[N - 1][0], PATH[0][1] - PATH[N - 1][1]) < 30;
  const at = j => closed ? ((j % N) + N) % N : Math.min(N - 1, Math.max(0, j));
  const hs = new Array(N);
  for (let i = 0; i < N; i++){
    let sx = 0, sy = 0;
    for (let j = -win; j <= win; j++){
      const h = PATH[at(i + j)][2] * DEG;
      sx += Math.cos(h); sy += Math.sin(h);
    }
    hs[i] = Math.atan2(sy, sx) / DEG;
  }
  PATH.__hs = hs;
  return hs;
}

/* 코스 근경 조율값 — PC 와 compact(좁은 화면)를 나눈다(v13-QA P1-B).
   창 폭이 바뀔 때만 다시 읽는다(매 프레임 문자열·매체질의 비용 없음). */
let _tuneW = -1, _tune = null;
function courseTuneNow(){
  const ov = window.__courseTune;
  if (ov) return ov;
  const w = window.innerWidth;
  if (w !== _tuneW){ _tuneW = w; _tune = courseTune(w <= 860); }
  return _tune;
}
/* ── v13h 코스 대형 조율값 ─────────────────────────────────────────
   창 폭이 바뀔 때만 다시 읽는다. QA 스윕용 강제값(window.__courseFormation) 이 있으면 그걸 쓴다. */
let _formW = -1, _form = null;
function courseFormationNow(){
  const ov = window.__courseFormation;
  if (ov) return ov;
  const w = window.innerWidth;
  if (w !== _formW){ _formW = w; _form = courseFormation(w <= 860); }
  return _form;
}
/* 랩 진행률 → 다가오기 곡선. 근경에서 오래 머물도록 ease-out(1-(1-p)^1.9). */
function courseDepthQ(p){ return 1 - Math.pow(1 - clamp(p, 0, 1), 1.9); }

/* 화면 ppm(1m당 px) — 근경 지면 원근식.
   v12e: 레퍼런스 대비 1.4배 확대 + 원경 하한. 중경·커브 구간도 목책보다 확실히 크게 보인다. */
function coursePPM(v){ return Math.max(COURSE_PPM_MIN, ((v - COURSE_HORIZON_Y) / COURSE_CAM_H) * courseTuneNow().sizeK); }
/* 실축척 ppm — 레인 간격(실제 3.2m)은 확대 배율과 무관하게 유지한다(무리 밀도 보존). */
function coursePPMRaw(v){ return Math.max(6, (v - COURSE_HORIZON_Y) / COURSE_CAM_H); }

/* 흰 목책(안쪽 레일) 윗선의 x — 커진 스프라이트가 레일을 덮지 않게 클램프한다.
   v13j: 표는 근경 흰 목책의 윗(왼쪽) 경계 한 줄이다. 첫 표본보다 먼 쪽(작은 v)은 펜스가 없으니
   제한 없음(1e9), 마지막 표본보다 가까운 쪽은 같은 기울기로 연장한다. */
function courseRailX(v){
  const E = COURSE_RAIL_EDGE;
  if (!E.length) return 1e9;
  if (v < E[0][0]) return 1e9;
  const last = E[E.length - 1];
  if (v >= last[0]) return last[1] + (v - last[0]) * 4.4;
  for (let i = 0; i < E.length - 1; i++){
    const [y0, x0] = E[i], [y1, x1] = E[i + 1];
    if (y0 <= v && v <= y1) return x0 + (x1 - x0) * (v - y0) / (y1 - y0);
  }
  return 1e9;
}

/* v13j: 오른쪽 펜스 클램프 — 발굽선 v 에 선 말의 **몸통 아래**(발굽선 + bodyK m)가 그 깊이의
   펜스 선 왼쪽에 머물도록 허용 x 상한을 잰다. 발굽선만 보면 큰 말의 어깨·갈기가 펜스를 넘어
   잔디 위에 서 보인다(대표 피드백). 반폭(halfBody)은 부르는 쪽에서 뺀다. */
function courseFenceLimit(v, ppm){
  const F = courseFormationNow();
  const bodyK = F.bodyK == null ? 0.95 : F.bodyK;
  const pad = F.railPad == null ? 14 : F.railPad;
  const p = ppm == null ? coursePPM(v) : ppm;
  return courseRailX(v - bodyK * p) - pad;
}

/* v13l: 실루엣 **전 높이**(발굽선~갈기 끝)가 흰 목책 안쪽에 머무는 중심 u 상한.
   대역마다 «그 높이의 깊이에서의 펜스 x − 그 높이의 실루엣 반폭» 을 재어 가장 작은 값을 쓴다.
   부르는 쪽은 화면 경계(visR)·반폭을 따로 빼지 말고 이 값을 그대로 중심 상한으로 쓴다. */
function courseFenceCenter(v, ppm){
  const F = courseFormationNow();
  const pad = F.railPad == null ? 14 : F.railPad;
  const p = ppm == null ? coursePPM(v) : ppm;
  const B = F.bands || COURSE_FENCE_BANDS;
  let hi = 1e9;
  for (let i = 0; i < B.length; i++){
    const x = courseRailX(v - B[i][0] * p);
    if (x > 1e8) continue;                 /* 그 높이에는 펜스가 없다(먼 쪽) */
    const lim = x - B[i][1] * p;
    if (lim < hi) hi = lim;
  }
  return hi - pad;
}

/* 플레이트의 태양 방향(화면 기준, 도) — 노을/낮 모두 서쪽(왼쪽)에서 비스듬히 */
const SUN_SCREEN = { day: 195, golden: 168, night: 300 };
const SHADOW_DIR = { day: 14, golden: 8, night: 30 };

function radialTex(size, stops){
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* 모래·홉 입자 텍스쳐 — 시간대 톤. grain=true 는 작고 단단한 알갱이 */
const SAND_TEX = {};
function sandTexture(tod, grain){
  const key = tod + (grain ? 'g' : 's');
  if (SAND_TEX[key]) return SAND_TEX[key];
  const size = grain ? 16 : 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const col = tod === 'night' ? [148, 130, 108] : tod === 'golden' ? [232, 184, 124] : [207, 174, 126];
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  if (grain){
    gr.addColorStop(0, `rgba(${col.join(',')},0.96)`);
    gr.addColorStop(0.55, `rgba(${col.join(',')},0.85)`);
    gr.addColorStop(1, `rgba(${col.join(',')},0)`);
  } else {
    gr.addColorStop(0, `rgba(${col.join(',')},0.62)`);
    gr.addColorStop(0.45, `rgba(${col.join(',')},0.30)`);
    gr.addColorStop(0.75, `rgba(${col.join(',')},0.08)`);
    gr.addColorStop(1, `rgba(${col.join(',')},0)`);
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  SAND_TEX[key] = c;
  return c;
}

function envTexture(renderer, top, mid, bot){
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(0.5, mid); gr.addColorStop(0.52, bot); gr.addColorStop(1, bot);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const out = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose(); tex.dispose();
  return out;
}

/* ─────────────────────────────────────────────────────────────
   씬
   ───────────────────────────────────────────────────────────── */
export class HybridScene {
  constructor(canvas, els){
    this.canvas = canvas;
    this.stageEl = els.stage;
    this.labelsEl = els.labels;
    this.hitsEl = els.hits;
    this.iviewEl = els.iview;
    this.groundEl = els.ground;
    this.backdropEl = els.backdrop;
    this.isMobile = matchMedia('(max-width: 860px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.view = 'main';
    this.racers = {};
    this.pickables = [];
    this.onPick = null;
    this.follow = null;
    this.pendingFollow = null;
    this.selected = null;
    this.frames = 0;
    this.clock = new THREE.Clock();

    /* 화면 정렬 직교 카메라: 1 unit = 스테이지 1px, x 오른쪽 / y 위 / z 시선 */
    this.camera = new THREE.OrthographicCamera(0, STAGE.w, 0, -STAGE.h, 1, 4000);
    this.camera.position.set(0, 0, 1200);
    this.camera.lookAt(0, 0, 0);

    /* ── v15 경량화: 3D 엔진(WebGL 렌더러·씬·스프라이트 레이어)은 **필요할 때** 만든다 ──
       메인(전체 보기 L0)은 정적 히어로 이미지 + DOM 라벨/히트박스만 쓴다. 경마장(course)
       상세로 들어갈 때 ensureGL() 이 렌더러를 세우고, 그때부터 rAF 루프가 돈다.
       그래서 첫 화면에서 GPU 컨텍스트·말 시트(170MB대)를 하나도 건드리지 않는다. */
    this.glReady = false;
    this.glFailed = false;
    this.glLost = false;
    this._loop = false;
    this.raf = 0;
    this.sres = 1;
    this.sresTarget = 1;
    this.hsp = null;
    this.hctx = null;
    this._ftEma = 0; this._slowT = 0; this._fastT = 0;

    this.zoom = 1; this.panX = 0; this.panY = 0; this.s0 = 1; this.s = 1;
    this.parX = 0; this.parY = 0;
    this.stableFit = null;     // v13g 마구간 — 켜진 마방 패치들의 합집합 상자(스테이지 px)
    this.stableON = null;      // v13g QA/시연용 강제 ON 목록(null = 상태·데모 규칙)
    this.env = { phase: 'golden', tod: 'golden' };
    this.labels = [];          // {key, el, u, v}
    this.hits = {};            // key -> el
    this.overlay = null;       // interior overlay root
    this.monitorSel = null;    // 운영본부 — 지금 관리 중인 비서(모니터 하이라이트)
    this.setupInput();
  }

  /* ── 3D 엔진 지연 초기화 (v15) ───────────────────────────────────────
     메인 L0 정적 화면에서는 부르지 않는다. 경마장 상세(말 주행)에 들어갈 때 한 번만 부른다.
     실패해도 화면은 살아 있어야 한다(플레이트·라벨·드로어는 DOM 이다) — glFailed 로 기억한다. */
  ensureGL(){
    if (this.glReady) return true;
    if (this.glFailed) return false;
    try{
      const canvas = this.canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !this.isMobile, premultipliedAlpha: false, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
      this.renderer.setClearColor(0x000000, 0);
      /* v12e: GPU 컨텍스트를 잃으면 WebGL 캔버스가 불투명 흰 판으로 합성돼 플레이트와 말을 덮는다.
         잃은 동안은 캔버스를 숨기고(플레이트 + 2D 말 레이어는 그대로), 복구되면 다시 쓴다. */
      const glc = this.renderer.getContext();
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.glLost = true;
        canvas.classList.add('gl-lost');
      });
      canvas.addEventListener('webglcontextrestored', () => {
        this.glLost = false;
        canvas.classList.remove('gl-lost');
      });
      if (glc && glc.isContextLost && glc.isContextLost()){ this.glLost = true; canvas.classList.add('gl-lost'); }
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.0;
      this.renderer.debug.checkShaderErrors = false;

      this.scene = new THREE.Scene();
      this.buildLights();
      this.buildDust();
      this.buildConfetti();

      /* v12b 실사 스프라이트 레이어(2D) — 플레이트 위, 먼지·종이 조각 아래
         v12f: DPR 대응. 백킹 스토어 = 스테이지 px × (devicePixelRatio × 스테이지 배율). */
      this.hsp = document.createElement('canvas');
      this.hsp.id = 'hsp';
      this.hsp.width = STAGE.w;
      this.hsp.height = STAGE.h;
      this.hsp.style.cssText = 'position:absolute;inset:0;width:1920px;height:1080px;pointer-events:none;z-index:2;display:block';
      this.hsp.setAttribute('aria-hidden', 'true');
      if (this.stageEl && canvas && canvas.parentNode === this.stageEl){
        this.stageEl.insertBefore(this.hsp, canvas);
      } else if (this.stageEl){
        this.stageEl.appendChild(this.hsp);
      }
      this.hctx = this.hsp.getContext('2d');
      this.hctx.imageSmoothingEnabled = true;
      this.hctx.imageSmoothingQuality = 'high';
      this.buildSand();
      this.applySpriteRes(this.spriteResTarget(), true);
      this.glReady = true;
      if (this._envArgs) { try{ this.applyEnvironment(this._envArgs); }catch(e){} }
      this.applyHorseTone();
      this.resize();
      return true;
    }catch(e){
      this.glFailed = true;
      if (this.canvas && this.canvas.classList) this.canvas.classList.add('off');
      return false;
    }
  }

  /* 말 스프라이트 시간대 톤 — 내부 시설 플레이트(코스·마구간)는 한 장뿐이라
     밤 필터를 그대로 걸면 배경과 어긋난다. 실내는 약하게, 항공 뷰는 가이드 값대로. */
  applyHorseTone(){
    if (!this.hsp) return;
    const tod = this.tod || 'day';
    const indoor = this.view !== 'main';
    this.hsp.style.filter = tod === 'day' ? 'saturate(1.02) contrast(1.02)'
      : tod === 'golden' ? (indoor ? 'saturate(.98) sepia(.05) contrast(1.01) brightness(1.01)'
                                   : 'saturate(.96) sepia(.06) contrast(1.02) brightness(1.02)')
      : (indoor ? 'saturate(.92) brightness(.9) contrast(1.03)'
                : 'saturate(.86) brightness(.72) contrast(1.06)');
  }

  /* ── 스프라이트 레이어 해상도(DPR) ───────────────────────────────
     목표 배율 = devicePixelRatio × 스테이지 CSS 배율. 스테이지는 transform scale 로
     맞춰지므로 이 곱이 1이면 백킹 픽셀 = 기기 픽셀. 메모리·프레임 예산으로 상한을 둔다. */
  spriteResTarget(){
    const dpr = window.devicePixelRatio || 1;
    const scale = this.s || 1;
    const raw = Math.min(2, Math.max(1, dpr * scale));
    const budget = this.isMobile ? 5.2e6 : 7.0e6;
    const byArea = Math.sqrt(budget / (STAGE.w * STAGE.h));
    return Math.max(1, Math.min(raw, byArea));
  }

  applySpriteRes(target, force = false){
    if (!this.hsp) return this.sres;
    const res = Math.round(Math.max(1, Math.min(2, target)) * 100) / 100;
    this.sresTarget = Math.round(Math.max(1, Math.min(2, this.spriteResTarget())) * 100) / 100;
    if (!force && Math.abs(res - this.sres) < 0.08) return this.sres;
    this.sres = res;
    this.hsp.width = Math.round(STAGE.w * res);
    this.hsp.height = Math.round(STAGE.h * res);
    const g = this.hctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.hsp.width, this.hsp.height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    this._box = null;
    this._sandBox = null;
    return res;
  }

  /* 프레임 시간이 길어지면(소프트웨어 GPU·저사양) 해상도를 한 단계 낮춘다.
     dt 는 0.06 으로 클램프돼 있어 실제 지연을 반영하지 못하므로 실측 시간을 쓴다. */
  adaptSpriteRes(dt){
    if (!this.glReady || !(dt > 0)) return;
    const t = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
    const raw = this._lastT ? Math.min(0.5, Math.max(0.001, t - this._lastT)) : 0.016;
    this._lastT = t;
    this._ftEma = this._ftEma ? this._ftEma * 0.85 + raw * 0.15 : raw;
    if (this._ftEma > 0.032){
      this._slowT += raw; this._fastT = 0;
      if (this._slowT > 0.7 && this.sres > 1.0){
        this.applySpriteRes(this.sres - (this._ftEma > 0.05 ? 0.2 : 0.12));
        this._slowT = 0;
      }
    } else if (this._ftEma < 0.019){
      this._fastT += raw; this._slowT = 0;
      if (this._fastT > 2.5 && this.sres < this.spriteResTarget()){
        this.applySpriteRes(Math.min(this.spriteResTarget(), this.sres + 0.08));
        this._fastT = 0;
      }
    } else { this._slowT = 0; this._fastT = 0; }
  }

  /* ── 발굽 모래 파티클(v12f) — 착지 프레임마다 흙·모래가 포물선으로 튄다 ── */
  buildSand(){
    this.sand = [];
    const n = this.isMobile ? 150 : 220;
    for (let i = 0; i < n; i++) this.sand.push({ life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, g: 0, size: 1, grain: false });
    this.sandIdx = 0;
    this._sandBox = null;
  }

  hoofBurst(r, strength = 1){
    if (!this.sand || r.hgt < 22) return;
    const ang = (r.heading || 0) * DEG;
    const h = r.hgt;
    const n = Math.round(2 + 2.6 * strength + (this.isMobile ? 0 : 1));
    const bx = r.u - Math.cos(ang) * h * 0.26;
    const by = r.v - h * 0.015;
    for (let i = 0; i < n; i++){
      const p = this.sand[this.sandIdx++ % this.sand.length];
      const grain = Math.random() < 0.42;
      p.x = bx + (Math.random() - 0.5) * h * 0.14;
      p.y = by - Math.random() * h * 0.03;
      p.vx = -Math.cos(ang) * h * (0.12 + Math.random() * 0.40) * strength
        + (Math.random() - 0.5) * h * (grain ? 0.34 : 0.16)
        + (r.speed ? Math.cos(ang) * r.speed * 0.35 : 0);
      p.vy = -h * (0.16 + Math.random() * 0.42) * strength - (grain ? h * 0.12 : 0);
      p.g = h * (1.5 + Math.random() * 1.3);
      p.max = p.life = (grain ? 0.26 : 0.34) + Math.random() * 0.26;
      p.size = h * (grain ? 0.008 + Math.random() * 0.010 : 0.018 + Math.random() * 0.034);
      p.grain = grain;
    }
  }

  updateSand(dt){
    if (!this.sand || !this.hctx) return;
    let box = null;
    for (const p of this.sand){
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.g * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const rr = p.size * (1 + 1.6 * (1 - p.life / p.max)) * 2.2;
      box = box ? [Math.min(box[0], p.x - rr), Math.min(box[1], p.y - rr), Math.max(box[2], p.x + rr), Math.max(box[3], p.y + rr)]
        : [p.x - rr, p.y - rr, p.x + rr, p.y + rr];
    }
    this._sandBox = box;
  }

  drawSand(ctx, tod){
    if (!this.sand) return;
    const tex = sandTexture(tod, false), grainTex = sandTexture(tod, true);
    for (const p of this.sand){
      if (p.life <= 0) continue;
      const k = p.life / p.max;
      const a = Math.min(1, (1 - k) * 5) * Math.pow(k, 0.8) * (tod === 'night' ? 0.34 : 0.55);
      if (a <= 0.01) continue;
      const s = p.size * (1 + 1.5 * (1 - k)) * (p.grain ? 1.4 : 2.1);
      ctx.globalAlpha = a;
      ctx.drawImage(p.grain ? grainTex : tex, p.x - s, p.y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ── 초기화 ── */
  async init(){
    /* v15: 첫 화면은 정적 L0 — GL 캔버스는 만들어지기 전까지 보이지 않는다(경마장에서 켠다). */
    this.canvas.classList.add('off');
    this.labels = this.buildLabels();
    this.buildFacilityBar();
    shadowImage();
    this.resize();
    this.applyEnvironment({ hour: null });
    this.ready = true;
    return this;
  }

  buildLights(){
    this.hemi = new THREE.HemisphereLight(0xa9c4d8, 0x6e5b44, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffd2a2, 2.4);
    this.sun.position.set(-0.75, 0.45, 0.6).multiplyScalar(600);
    this.scene.add(this.sun);
    this.rim = new THREE.DirectionalLight(0xfff0d8, 0.32);
    this.rim.position.set(0.35, 0.3, 0.9).multiplyScalar(600);
    this.scene.add(this.rim);
  }

  buildDust(){
    const n = this.isMobile ? 90 : 160;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++){ pos[i * 3] = -9999; pos[i * 3 + 1] = -9999; pos[i * 3 + 2] = 0; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = radialTex(64, [[0, 'rgba(226,203,166,0.65)'], [0.5, 'rgba(210,186,148,0.28)'], [1, 'rgba(205,180,144,0)']]);
    this.dustMat = new THREE.PointsMaterial({ map: tex, size: 26, transparent: true, depthWrite: false, opacity: 0, sizeAttenuation: false });
    this.dust = new THREE.Points(geo, this.dustMat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 3;
    this.dustP = [];
    for (let i = 0; i < n; i++) this.dustP.push({ life: 0, vx: 0, vy: 0, s: 1 });
    this.dustIdx = 0;
    this.dustAcc = 0;
    this.scene.add(this.dust);
  }

  buildConfetti(){
    const n = 90;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.confMat = new THREE.PointsMaterial({ size: 6, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: false });
    this.confetti = new THREE.Points(geo, this.confMat);
    this.confetti.frustumCulled = false;
    this.confetti.renderOrder = 4;
    this.confV = new Float32Array(n * 3);
    this.confT = 99;
    this.scene.add(this.confetti);
  }

  /* ── 라벨 ── */
  buildLabels(){
    if (!this.labelsEl) return [];
    this.labelsEl.innerHTML = '';
    return LABEL_ANCHORS.map(a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'flabel';
      b.dataset.facility = a.key;
      b.innerHTML = `${iconSvg(a.key)}<span class="lbl">${a.text}</span>${a.sub ? `<i class="sub">${a.sub}</i>` : ''}`;
      b.addEventListener('click', e => {
        e.stopPropagation();
        if (this.onPick) this.onPick({ type: 'facility', key: a.key });
      });
      this.labelsEl.appendChild(b);
      return { key: a.key, el: b, u: a.u, v: a.v, text: a.text };
    });
  }

  /* 모바일: 떠 있는 라벨 대신 44px 터치 칩 바(겹침·작은 터치 해결) */
  buildFacilityBar(){
    if (document.getElementById('fbar')) return;
    const bar = document.createElement('div');
    bar.id = 'fbar';
    bar.setAttribute('aria-label', '시설 바로가기');
    bar.innerHTML = LABEL_ANCHORS.map(a =>
      `<button type="button" class="fchip" data-facility="${a.key}">${iconSvg(a.key)}<span>${a.text}</span></button>`
    ).join('');
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-facility]');
      if (b && this.onPick) this.onPick({ type: 'facility', key: b.dataset.facility });
    });
    document.body.appendChild(bar);
  }

  /* ── 캐릭터(말) ── */
  addCharacters(list){
    list.forEach(c => {
      if (this.racers[c.key]) return;
      const id = Object.assign({}, HORSE_IDENTITY[c.key] || HORSE_FALLBACK, { key: c.key, name: c.name });
      if (!HORSE_IDENTITY[c.key]) id.no = c.no || 0;
      const r = new HorseSprite(this, id);
      r.group = { visible: false };              /* 하위 호환: 기존 참조용 */
      this.racers[c.key] = r;
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'nhit';
      hit.dataset.char = c.key;
      hit.setAttribute('aria-label', `${c.name} 말`);
      hit.innerHTML = `<i class="dot" style="background:${id.primary}"></i><span>${c.name}</span>`;
      hit.addEventListener('click', e => {
        e.stopPropagation();
        /* v17-QA P1-A: 히트박스는 경마장(코스)에서만 유효하다 — 다른 화면에서 남은 버튼이
           눌려도 카드를 열지 않는다(이중 안전장치). */
        if (this.view !== 'course') return;
        /* Issue #3 ③ — 팈독 대기마는 44px 터치 박스가 서로 겹친다(자리 간격보다 박스가 크다).
           DOM 순서상 마지막에 붙은 말(닷)이 늘 이겨서 "슈슈를 눌렀는데 닷 카드가 열리는"
           오선택이 생겼다. 클릭 지점에서 **가장 가까운 말**을 고른다(거리 기반 판정). */
        const key = this.nearestHitKey(e.clientX, e.clientY) || c.key;
        if (this.onPick) this.onPick({ type: 'char', key });
      });
      hit.addEventListener('pointerenter', () => { r.hover = true; });
      hit.addEventListener('pointerleave', () => { r.hover = false; });
      this.hitsEl.appendChild(hit);
      this.hits[c.key] = hit;
    });
    this.layoutHorses(true);
  }

  applyStates(list){
    list.forEach(c => {
      const r = this.racers[c.key];
      if (r) r.setState(c);
    });
  }

  /* 클릭 지점에서 가장 가까운 **보이는** 말의 키. 히트박스가 겹쳐도 사용자가 가리킨 말이 열린다.
     반경(기본 110px) 밖이면 null — 빈 하늘을 누를 때 엉뚱한 말이 열리지 않는다. */
  nearestHitKey(x, y, maxD = 110){
    let best = null, bestD = maxD;
    Object.entries(this.hits).forEach(([key, el]) => {
      const r = this.racers[key];
      if (!r || !r.visible) return;
      const p = this.stageToScreen(r.u, r.v - 8);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= bestD){ bestD = d; best = key; }
    });
    return best;
  }

  setSelected(key){
    this.selected = key || null;
    Object.values(this.racers).forEach(r => { r.selected = r.key === key; });
  }

  setDataHook(fn){ this.dataHook = fn; }

  /* ── 시간대·조명 ── */
  applyEnvironment({ phase = null, hour = null, code = 0, precip = 0, cloud = 30, temp = 8, now = new Date() } = {}){
    /* v15: 메인 L0 에서는 GL 이 없다 — 마지막 값을 기억해 두었다가 ensureGL() 직후 다시 적용한다 */
    this._envArgs = { phase, hour, code, precip, cloud, temp, now };
    const E = computeEnvironment({ date: now, hour, phase, cloud, code, precip });
    /* 노을 창을 실제 일몰 전후(태양고도 +10° ~ -6°)로 넓힌다 — 17:20~17:40도 golden */
    const tod = (E.nightness > 0.80 || E.sunAlt < -6) ? 'night'
      : (E.nightness > 0.10 || E.sunAlt < 10) ? 'golden' : 'day';
    this.env = { ...this.env, ...E, tod, code, temp, cloud, precip };
    this.envInfo = { phase: E.phase, hour: E.hour, sunAlt: E.sunAlt, lamps: E.lamps, tod, code, temp, cloud, precip, rain: E.rain, snow: E.snow };

    /* 플레이트 크로스페이드 */
    this.setPlate(tod);
    /* v12d: 말 스프라이트도 시간대 톤을 따른다(가이드 §7.4 CSS 대체 필터) — QA P1-5 */
    this.applyHorseTone();
    /* 조명 프리셋 (§7.1) */
    const P = {
      day:    { sun: 2.6, sunCol: 0xfff7ec, hemi: 0.95, sky: 0xbfd4e6, gnd: 0x7a6a50, exp: 1.0, env: 0.6, sh: 0.26, len: SHADOW_LEN.day },
      golden: { sun: 2.9, sunCol: 0xffc894, hemi: 0.70, sky: 0xa9c4d8, gnd: 0x6e5b44, exp: 1.02, env: 0.45, sh: 0.24, len: SHADOW_LEN.golden },
      night:  { sun: 0.0, sunCol: 0x9fb6d9, hemi: 0.24, sky: 0x24354f, gnd: 0x14161a, exp: 1.15, env: 0.18, sh: 0.34, len: SHADOW_LEN.night }
    }[tod];
    this.todPreset = P;
    const dim = E.rain ? 0.75 : E.snow ? 0.85 : 1;
    if (this.glReady){
      this.sun.color.setHex(P.sunCol);
      this.sun.intensity = P.sun * dim * 0.34;
      this.hemi.color.setHex(P.sky);
      this.hemi.groundColor.setHex(P.gnd);
      this.hemi.intensity = P.hemi * dim * 0.40;
      this.renderer.toneMappingExposure = P.exp * 0.95;
      if (this.shadowMesh) this.shadowMesh.material.opacity = P.sh * 1.15;
      if (!this._envTex || this._envTod !== tod){
        try{
          this.scene.environment?.dispose?.();
          this.scene.environment = envTexture(this.renderer, '#' + new THREE.Color(P.sky).getHexString(),
            '#' + new THREE.Color(P.sky).lerp(new THREE.Color(P.gnd), 0.6).getHexString(), '#' + new THREE.Color(P.gnd).getHexString());
          this._envTod = tod; this._envTex = true;
        }catch(e){}
      }
    }
    Object.values(this.racers).forEach(r => {
      (r.meshes || []).forEach(m => { if (m.material) m.material.envMapIntensity = P.env; });
      (r.tackMeshes || []).forEach(m => { if (m.material) m.material.envMapIntensity = P.env * 0.6; });
    });
    if (this.dustMat) this.dustMat.color.setHex(tod === 'night' ? 0x7a7062 : 0xe8d8bb);
    document.body.classList.toggle('is-night', tod === 'night');
    document.body.classList.toggle('tod-day', tod === 'day');
    document.body.classList.toggle('tod-golden', tod === 'golden');
    document.body.classList.toggle('wx-rain', !!E.rain);
    document.body.classList.toggle('wx-snow', !!E.snow);
    if (this.wx) this.wx.set(E);
    return E;
  }

  setPlate(tod){
    if (!this.plateEls) return;
    this.tod = tod;
    /* 클래스와 인라인 opacity 를 함께 맞춘다(이전에는 golden 에 .on 이 고정돼 있었다) */
    Object.entries(this.plateEls).forEach(([k, el]) => {
      /* v15: 지금 시간대 이미지의 src 를 그때 건다(첫 화면에는 한 장만 받는다) */
      if (k === tod && !el.getAttribute('src') && el.dataset && el.dataset.src) el.src = el.dataset.src;
      el.classList.toggle('on', k === tod);
      el.style.opacity = k === tod ? '1' : '0';
    });
    this.backdrop('assets/plates/overview-' + tod + '.webp');
  }

  backdrop(url){
    if (!this.backdropEl || this._bg === url) return;
    this._bg = url;
    /* 흐림은 미리 구운 320×180 판을 늘려 쓴다(전체 화면 CSS blur 는 소프트웨어 GPU 에서 비싸다) */
    const small = url.replace('plates/', 'plates/blur-').replace('overview-', '').replace('interior-', '');
    this.backdropEl.style.backgroundImage = `url('${small}')`;
  }

  /* ── 뷰 ── */
  viewPose(key){
    if (key === 'main') return { zoom: 1, panX: 0, panY: 0 };
    return { zoom: 1, panX: 0, panY: 0 };
  }

  setView(key, { instant = false } = {}){
    if (key !== 'main' && !VIEWS[key]) return;
    if (key === this.view && !instant) return;
    this.view = key;
    /* v17-QA P1-B: 따라가기 중 접어 둔 코스 보드 카드는 뷰를 옮기면 원래대로 돌린다. */
    document.body.classList.remove('follow-lb-off');
    clearPrefetch();      /* 이전 뷰의 각도 선반입은 버린다 — 새 뷰의 각도가 먼저다 */
    /* v13-QA P1-A: 말 카드를 연 채(zoom 2.35) 시설로 넘어가면 그 배율이 남아 시설이 2배로 확대·잘렸다.
       뷰를 옮길 때 줌·팬을 항상 기본값으로 되돌린다(카드 포커스는 follow 로만 유지된다). */
    this.zoom = 1; this.panX = 0; this.panY = 0;
    this._zoomGen = (this._zoomGen || 0) + 1;   /* 진행 중이던 카드 줌 트윈도 함께 취소한다 */
    this.applyTransform(true);
    this.follow = null; this.pendingFollow = null;
    const isInterior = key !== 'main';
    document.body.classList.toggle('in-facility', isInterior);
    document.body.dataset.view = key;

    /* 플레이트 전환: 내부 = 단일 이미지(cover), 메인 = 3시간대(contain) */
    const ip = this.interiorPlateEl;
    if (isInterior){
      if (ip){
        /* v13g 마구간 베이스는 #ivstage 의 .stg-base 가 그린다 — 전체 플레이트(cover)를 켜면
           늘어난 사본이 양옆에 비친다. 다른 시설은 지금처럼 한 장 플레이트. */
        if (key === 'stable'){ ip.classList.remove('on'); }
        else { ip.src = VIEWS[key].plate; ip.classList.add('on'); }
      }
      this.backdrop(VIEWS[key].plate);
      this.mainPlatesEl && this.mainPlatesEl.classList.add('dim');
      /* v15: 말 주행이 있는 경마장 상세에서만 3D 엔진을 세운다(그 전까지 0). */
      if (key === 'course' && COURSE_PATH.length) this.ensureGL();
      this.canvas.classList.toggle('off', !(key === 'course' && COURSE_PATH.length && this.glReady));
      this.canvas.classList.toggle('gl-lost', this.glLost);
      Object.values(this.racers).forEach(r => { r.visible = false; r.group.visible = false; });
      if (this.dust) this.dust.visible = true;
      this.labelsEl.style.opacity = '0';
      /* v17-QA P1-A: 코스에서만 히트박스를 켠다. 다른 시설에서는 display:none 까지 해야
         투명 버튼이 화면에 남아 클릭을 가로채지 않는다. */
      if (key === 'course' && COURSE_PATH.length){
        this.hitsEl.style.opacity = '1';
      } else {
        this.hideHits();
        this.setSelected(null);
      }
      this.renderInterior(key);
      /* 코스만 rAF 루프를 켠다. 마구간·운영본부·클럽하우스·관리센터·기록실은 DOM 화면이다. */
      if (key === 'course' && this.glReady) this.resume();
      else { this.pause(); this.clearSpriteLayer(); }
    } else {
      if (ip) ip.classList.remove('on');
      this.mainPlatesEl && this.mainPlatesEl.classList.remove('dim');
      /* v15: 메인은 정적 히어로 이미지 — GL 캔버스는 내려 둔다(들어오면 지운다). */
      this.canvas.classList.add('off');
      this.clearInterior();
      this.zoom = 1; this.panX = 0; this.panY = 0;
      /* v15: L0 은 정적 이미지 — 말을 배치하지 않는다(이름표 히트박스도 뜨지 않게). */
      Object.values(this.racers).forEach(r => { r.visible = false; r.group.visible = false; });
      this.applyTransform(true);
      this.labelsEl.style.opacity = '1';
      /* v17-QA P1-A: L0(전체 보기)는 정적 히어로다 — 말 히트박스를 DOM 에서 감춘다.
         예전에는 opacity 만 1 로 되돌려, 경마장에서 그린 7개 버튼이 보이지 않는 채로 남아
         히어로의 빈 곳을 눌러도 그 말 카드가 열렸다(v15 회귀). */
      this.hideHits();
      this.setSelected(null);
      if (this.dust) this.dust.visible = true;
      /* 정적 L0 — 루프를 멈추고 스프라이트 레이어를 비운다(히어로 이미지의 말과 겹치지 않게) */
      this.pause();
      this.clearSpriteLayer();
    }
    this.applyHorseTone();
    this.resize();
    if (!instant && this.viewFadeEl){
      this.viewFadeEl.classList.add('on');
      setTimeout(() => this.viewFadeEl && this.viewFadeEl.classList.remove('on'), 360);
    }
  }

  facilityView(key){ this.setView(key); }

  resetView(instant = false){
    this.follow = null; this.pendingFollow = null;
    if (this.view !== 'main'){ this.setView('main', { instant }); return; }
    this.zoom = 1; this.panX = 0; this.panY = 0;
    this.applyTransform(instant);
  }

  focusCharacter(key){
    const r = this.racers[key];
    if (!r) return;
    if (this.view === 'course') { /* 근경 컷에서는 그대로 따라간다 */ }
    /* v15: 메인 L0 은 정적 이미지다 — 말 카드를 열어도 카메라를 확대·추적하지 않는다
       (상시 말 애니메이션·줌 트윈 제거). 따라가기는 followCharacter 가 경마장으로 넘겨 받는다. */
    if (this.view === 'main'){ this.follow = null; return false; }
    /* 시설(마구간·운영본부·클럽하우스)에서 카드를 열면 L0 로 돌아오되, L0 는 줌·추적하지 않는다. */
    if (this.view !== 'course'){
      this.setView('main', { instant: true });
      return false;
    }
    this.follow = { key };
    setTimeout(() => r.playNod(), this.reducedMotion ? 0 : 900);
  }

  /* 따라가기 — 메인 정적 화면에서는 **경마장 상세로 넘어가** 그 말을 따라간다(요청한 동작만 3D 로딩). */
  followCharacter(key){
    if (!this.racers[key]) return false;
    if (this.view === 'main'){
      this.setView('course');
      this.follow = { key };
      this.setSelected(key);
      return true;
    }
    return this.focusCharacter(key);
  }

  zoomTo(z, u, v, dur = 600){
    const gen = this._zoomGen = (this._zoomGen || 0) + 1;
    const s0 = this.s0;
    const target = clamp(z, 1, 3.4);
    const from = { z: this.zoom, x: this.panX, y: this.panY };
    const nz = target;
    /* 초점이 화면 중앙(드로어 열림 보정 포함)에 오도록 팬 계산 */
    const vw = window.innerWidth, vh = window.innerHeight;
    const drawer = document.body.classList.contains('has-drawer');
    const compact = vw <= 860;
    const cx = vw * 0.5;
    /* Issue #3 ⑥ — 모바일 드로어는 화면 **아래 66%** 를 덮는다. 예전엔 cx·cy 가 둘 다 0.5라
       보정이 무효여서, 따라가기로 확대한 말이 드로어 **뒤**에 가려졌다.
       compact(≤860) + 드로어 열림이면 세로 초점을 화면 위쪽 띠(0~34vh) 끝자락(0.33vh)으로 올린다. */
    const cy = vh * (compact && drawer ? 0.33 : 0.5);
    const s = s0 * nz;
    const baseX = (vw - STAGE.w * s) / 2, baseY = (vh - STAGE.h * s) / 2;
    const tx = cx - u * s - baseX;
    const ty = cy - v * s - baseY;
    const to = { z: nz, x: this.clampPan(tx, ty, nz).x, y: this.clampPan(tx, ty, nz).y };
    if (!dur || this.reducedMotion){
      this.zoom = to.z; this.panX = to.x; this.panY = to.y; this.applyTransform(true); return;
    }
    const t0 = performance.now();
    const step = () => {
      if (gen !== this._zoomGen) return;   /* 그 사이 뷰가 바뀌었다 — 이 트윈은 버린다 */
      const k = clamp((performance.now() - t0) / dur, 0, 1);
      const e = EASE(k);
      this.zoom = lerp(from.z, to.z, e);
      this.panX = lerp(from.x, to.x, e);
      this.panY = lerp(from.y, to.y, e);
      this.applyTransform(true);
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  celebrate(key){
    const r = this.racers[key];
    if (!this.glReady || !this._loop || !r || !r.visible) return false;
    r.rearT = 0;
    this.burst(r.u, r.v, r.id.primary || '#F2B705', 26);
    for (let i = 0; i < 6; i++) this.spawnDust(r.u, r.v, 1.6);
    return true;
  }

  playToss(rec){
    const a = this.racers[rec.from] || Object.values(this.racers).find(r => r.id.name === rec.from);
    const b = this.racers[rec.to] || Object.values(this.racers).find(r => r.id.name === rec.to);
    if (!a || !b || a === b) return null;
    const box = document.getElementById('tossFx');
    if (box){
      const el = document.createElement('i');
      el.className = 'tossfly';
      el.style.background = a.id.primary;
      box.appendChild(el);
      const t0 = performance.now(), dur = 1100;
      const from = this.screenOf('char', a.key), to = this.screenOf('char', b.key);
      if (!from || !to){ el.remove(); return null; }
      const step = () => {
        const k = clamp((performance.now() - t0) / dur, 0, 1);
        const e = EASE(k);
        const x = lerp(from.x, to.x, e), y = lerp(from.y, to.y, e) - Math.sin(k * Math.PI) * 40;
        el.style.transform = `translate(${x - 5}px, ${y - 5}px) scale(${1 - k * 0.3})`;
        el.style.opacity = String(1 - k * 0.15);
        if (k < 1) requestAnimationFrame(step); else el.remove();
      };
      step();
      return true;
    }
    return null;
  }

  /* ── 매 프레임 ── */
  update(dt, now, animDt = dt){
    const view = this.view;
    const onMain = view === 'main';
    const onCourse = view === 'course';
    if (onMain || onCourse){
      this.layoutHorses(false, dt, animDt);
      this.updateDust(dt);
      this.updateSand(dt);
    }
    this.updateConfetti(dt);
    Object.values(this.racers).forEach(r => r.update(dt, now));
    if (this.follow){
      const r = this.racers[this.follow.key];
      if (r && r.visible){
        /* ── 따라가기 팬 ──
           v17-QA P1-B: v15 에서 따라가기가 L0→코스로 넘어가게 바뀌었는데 팬 조건은 main 전용으로
           남아 있었다. 그래서 모바일에서 카메라가 zoom 1 에 멈춰 말이 드로어(아래 66%) 뒤에 가려졌다.
           코스는 화면을 꽉 채우므로(세로 팬 여유 0) 따라가는 동안만 확대해 드로어 위 띠로 올린다. */
        if (this.view === 'course'){
          const vw = window.innerWidth, vh = window.innerHeight;
          const compact = vw <= 860, drawer = document.body.classList.contains('has-drawer');
          /* 드로어 위 가시 영역(0~34vh)의 끝자락 — 말의 발굽(r.v)이 이 높이에 오면 몸통 전체가 보인다.
             말이 계속 다가오므로 보정 지연을 감안해 조금 더 위(0.30vh)를 겨냥한다. */
          const targetZoom = compact ? (drawer ? 1.6 : 1.12) : 1.18;
          /* 모바일 + 드로어: 코스 보드 카드가 위 띠를 덮으므로 따라가는 동안 접는다(P1-B). */
          const lbOff = compact && drawer;
          if (document.body.classList.contains('follow-lb-off') !== lbOff) document.body.classList.toggle('follow-lb-off', lbOff);
          if (Math.abs(this.zoom - targetZoom) > 0.002){
            this.zoom = lerp(this.zoom, targetZoom, 1 - Math.pow(0.02, dt));
          } else {
            this.zoom = targetZoom;
          }
          const dw = drawer && vw > 720 ? 424 : 0;
          const s = this.s0 * this.zoom;
          const baseX = (vw - dw - STAGE.w * s) / 2, baseY = (vh - STAGE.h * s) / 2;
          const tx = (vw - dw) * 0.5 - r.u * s - baseX;
          const ty = vh * (compact && drawer ? 0.30 : 0.5) - r.v * s - baseY;
          const c = this.clampPan(tx, ty, this.zoom);
          this.panX = lerp(this.panX, c.x, 1 - Math.pow(0.004, dt));
          this.panY = lerp(this.panY, c.y, 1 - Math.pow(0.004, dt));
          this.applyTransform(true);
        } else if (this.view === 'main' && this.zoom > 1.05){
          const vw = window.innerWidth, vh = window.innerHeight;
          const s = this.s;
          const baseX = (vw - STAGE.w * s) / 2, baseY = (vh - STAGE.h * s) / 2;
          /* 따라가기도 드로어가 덮은 영역을 피한다 — 모바일에서 말이 카드 뒤로 숨지 않게 */
          const compact = vw <= 860, drawer = document.body.classList.contains('has-drawer');
          const tx = vw * 0.5 - r.u * s - baseX;
          const ty = vh * (compact && drawer ? 0.33 : 0.5) - r.v * s - baseY;
          const c = this.clampPan(tx, ty, this.zoom);
          this.panX = lerp(this.panX, c.x, 1 - Math.pow(0.02, dt));
          this.panY = lerp(this.panY, c.y, 1 - Math.pow(0.02, dt));
          this.applyTransform(true);
        }
      }
    }
    this.updateLabelPositions();
    this.updateHits();
    /* v17-QA P1-B: 따라가기가 끝났는데(직접 조작·뷰 전환) 보드가 접힌 채로 남지 않게 */
    if (document.body.classList.contains('follow-lb-off') && (!this.follow || view !== 'course')){
      document.body.classList.remove('follow-lb-off');
    }
    /* 첫 화면이 그려졌다 — 이후 유휴 시간부터 다음 각도를 미리 받아 둔다 */
    markFirstPaint();
    /* 마구간: 드로어·회전·리사이즈로 스테이지가 움직이면 배지가 화면 밖으로 나간다 →
       조금씩만 다시 정렬한다(7개 DOM, AI 호출 없음). */
    if (view === 'stable'){
      this._clampT = (this._clampT || 0) + dt;
      if (this._clampT > 0.25){ this._clampT = 0; this.clampBadges(); }
    }
    this.adaptSpriteRes(dt);
    this.drawHorses();
    this.renderer.render(this.scene, this.camera);
    this.frames++;
  }

  /* 말 배치: 트랙 위(경주) / 마구간 대기 */
  /* 화면에 실제로 보이는 스테이지 u 구간 — 드로어가 열려 있으면 그 왼쪽까지 */
  visibleURange(){
    const t = this.tf || { x: 0, y: 0, s: 1 };
    const dw = document.body.classList.contains('has-drawer') && window.innerWidth > 720 ? 424 : 0;
    const left = (0 - t.x) / t.s;
    const right = (window.innerWidth - dw - t.x) / t.s;
    return [left, right];
  }

  /* ── v13i 코스 대형 — 이번 프레임의 줄·자리 배정 ─────────────────────────
     · 선두(진행률 높은 말)부터 앞줄 → 뒷줄로 채운다.
     · 한 줄 안에서는 선두가 화면 가운데로 오게 |레인| 작은 순으로 앉힌다.
     · 앞줄은 가용 폭(화면·흰 목책 사이)을 **균등하게 나눠 최대한 벌리고**,
       뒷줄은 앞줄 말 **사이의 골**(반 칸 엇갈림) 위에 앉혀 서로 몸이 닿지 않게 한다.
     · 랩 진행률 p 에 따라 대형 전체가 vFar → vNear 로 다가오고, 양끝은 페이드한다. */
  /* v13j 검증용 — 오른쪽 흰 목책 클램프(몸통 아래 bodyK m 기준) 단일 값 */
  courseFence(v, ppm){ return courseFenceLimit(v, ppm); }
  /* v13l 검증용 — 실루엣 전 높이 기준 중심 u 상한 */
  courseFenceCenter(v, ppm){ return courseFenceCenter(v, ppm); }
  /* v13l 검증용 — 흰 목책 윗선 x(깊이 v) */
  courseRailX(v){ return courseRailX(v); }

  coursePack(baseP){
    const F = courseFormationNow();
    const list = Object.values(this.racers)
      .filter(r => r.data && ['work', 'collab', 'done'].includes(r.status))
      .sort((a, b) => ((b.progress == null ? -1 : b.progress) - (a.progress == null ? -1 : a.progress))
                   || ((a.id.no || 0) - (b.id.no || 0)));
    const n = list.length;
    const P = clamp(baseP, 0, 1);
    /* 다가오기(0~P1) → 스쳐 지나가기(P1~1). 큰 말이 가장 오래 보이도록 ease-out 으로 다가온다. */
    const P1 = F.approach == null ? 0.90 : F.approach;
    const vFront = P <= P1
      ? lerp(F.vFar, F.vNear, courseDepthQ(P / Math.max(0.001, P1)))
      : lerp(F.vNear, F.vExit == null ? F.vNear + 120 : F.vExit, (P - P1) / Math.max(0.001, 1 - P1));
    const hgtFront = HORSE_H_M * coursePPM(vFront);
    /* v13h: 페이드 없음 — 큰 말이 반투명 유령처럼 보였다. 랩 끝은 한 프레임 컷(경주 중계의 화면 전환). */
    const fadeIn = F.fadeIn || 0, fadeOut = F.fadeOut || 0;
    const fade = (fadeIn > 0 || fadeOut > 0)
      ? Math.min(fadeIn > 0 ? clamp(P / fadeIn, 0, 1) : 1, fadeOut > 0 ? clamp((1 - P) / fadeOut, 0, 1) : 1)
      : 1;
    /* 줄 배분 — 앞줄 maxFront 두, 남는 인원은 뒷줄로 고르게(6두 PC 4+2 · 모바일 3+3) */
    const rowCounts = (F.rows && F.rows.length)
      ? F.rows.map(r => (typeof r === 'number' ? (r | 0) : ((r && r.count) | 0))).filter(c => c > 0)
      : courseRows(n, F.maxFront || 4);
    const map = new Map(), rowCount = new Map();
    let idx = 0;
    const fan = F.fan == null ? 0 : F.fan;
    const gapK = F.rowGap == null ? 0.48 : F.rowGap;
    const deepK = F.deepExtra == null ? 0 : F.deepExtra;
    /* 진행축 — 코스는 카메라 쪽으로 곧게 내려오는 한 줄기.
       중심(axis)은 **근경 대형이 화면·흰 목책 사이에 꽉 차게** 놓이는 자리로 잡는다(뷰포트마다 자동).
       진행 중에는 축을 바꾸지 않는다 — 바뀌면 대각선으로 흐른다. */
    const [visL, visR] = this.visibleURange();
    const vRef = F.vNear == null ? 990 : F.vNear;
    const ppmRef = coursePPM(vRef);
    const halfRef = 0.6 * ppmRef;
    /* v13k: 화면 좌우 경계는 실루엣 반폭(edgeK×ppm)으로 잰다 — 0.6(몸통)으로 재면 갈기 끝이
       2~3px 화면 밖으로 잘렸다. 목책 한계는 그대로 0.6(몸통) 기준이다. */
    const edgeK = F.edgeK == null ? 0.6 : F.edgeK;
    const loRef = visL + edgeK * ppmRef + 10;
    /* 흰 목책 한계는 **실루엣 전 높이**(courseFenceCenter)에서 잰다 — 발굽선+옆구리 한 점만 보면
       큰 말의 갈기·머리가 펜스를 넘어 잔디 위로 올라간다(v13l 대표 피드백). */
    const hiRef = Math.min(courseFenceCenter(vRef, ppmRef), visR - halfRef - 10);
    /* v13k: 축은 근경 가용 폭의 가운데에서 오른쪽으로 살짝(axisBias, 최대 40px) 민다.
       근경 왼쪽 끝은 흰 목책이 아니라 화면 경계라 여유가 없고 오른쪽은 트랙이 화면 밖까지 이어진다. */
    const axisMid = (loRef + hiRef) / 2;
    const axisBias = F.axisBias == null ? 0 : F.axisBias;
    const axisHalf = Math.max(0, Math.min(axisMid - loRef, hiRef - axisMid));
    const axis0 = F.axis != null ? F.axis
      : clamp(axisMid + Math.min(40, axisBias * axisHalf), loRef + 40, Math.max(loRef + 40, hiRef - 40));
    const axisFar = F.axisFar == null ? axis0 : F.axisFar;
    const axisOf = v => axis0 + (axisFar - axis0) * (CAM_V - v) / (CAM_V - COURSE_HORIZON_Y);
    let sepFront = 0, prevLanes = null;
    /* 줄별 배치 계산 — 뒤에 나오는 줄의 골은 앞 줄 레인 기준이므로 counts·prevLanes 를 차례로 넘긴다. */
    let rest = n;
    const counts = rowCounts.map(w => { const c = Math.max(0, Math.min(w, rest)); rest -= c; return c; });
    const planRow = (r, side) => {
      const count = counts[r];
      if (!count) return null;
      /* v14 — 줄 간격은 v13l 검증값 그대로 둔다(앞줄 말 키 × rowGap). 3줄이 되는 7·8두에서는
         마지막 줄이 지평선(615) 위로 올라가 관중석에 서 보이는 결함이 있다(진행률·가림 문제와
         맞바꿔야 해서 이번에는 손대지 않는다 — 보고서 §참고). */
      const vR = r === 0 ? vFront : vFront - r * gapK * hgtFront;
      const ppmR = coursePPM(vR);
      const halfR = 0.6 * ppmR;
      const axisR = axisOf(vR);
      const lo = visL + edgeK * ppmR + 10;
      const hi = Math.min(courseFenceCenter(vR, ppmR), visR - halfR - 10);
      /* 자리 — 앞줄은 등간격, 뒷줄은 바로 앞 줄 말 사이의 골 위(지그재그).
         골이 모자라면(**모바일 3+3**) side 쪽 **바깥 골**로 하나를 뺀다. */
      const raw = r === 0
        ? (F.frontLanes || courseFrontLanes(count))
        : (F.backLanes ? (F.backLanes[Math.min(r, F.backLanes.length - 1)] || []) : courseBackLanes(prevLanes, count, side));
      const lanes = courseSlotOrder(raw.length ? raw : courseFrontLanes(count));
      const maxLane = Math.max(0.5, ...lanes.map(l => Math.abs(l)));
      /* 바깥 레인은 fan 만큼 더 멀리(작게) 서므로, 목책 한계도 그 깊이에서 잰다 */
      const vOut = vR - fan * maxLane * hgtFront;
      const ppmOut = coursePPM(vOut);
      const halfOut = 0.6 * ppmOut;
      const loOut = visL + edgeK * ppmOut + 10;
      const hiOut = Math.min(courseFenceCenter(vOut, ppmOut), visR - halfOut - 10);
      const maxHalf = Math.max(0, Math.min(axisR - loOut, hiOut - axisR));
      /* 레인 간격 — lanePitch 는 '원하는 간격', 실제로는 가용 폭을 균등하게 나눈 값을 쓴다.
         말을 키운 만큼(1.6m×ppm) 간격도 같이 커져 몸통이 겹치지 않는다. */
      let sep = courseTuneNow().lanePitch * HORSE_H_M * coursePPMRaw(vR);
      sep = Math.min(sep, maxHalf / maxLane);          /* 한 줄이 가용 폭을 넘지 않게 균등 축소 */
      const sepK = F.sepK == null ? 1 : F.sepK;
      sep *= sepK;                                     /* 대형 전체 여유(가장 바깥 골이 화면·목책에 닿지 않게) */
      /* 뒷줄은 **앞줄의 화면 간격을 그대로** 쓴다 — 반 칸 엇갈림이 화면 골과 정확히 맞도록.
         (바깥 골(maxLane 1.5) 때문에 간격을 줄이면 골 정렬이 34px씩 틀어져 앞줄 어깨에 묻힌다.) */
      if (r > 0 && sepFront > 0) sep = sepFront;
      /* 이 줄이 좌우 끝에서 얼마나 잘리는지 — 바깥 골을 쓸 때 반대쪽으로 뒤집는 판단에 쓴다 */
      let clipped = 0;
      for (const l of lanes){
        const u = axisR + l * sep;
        clipped += Math.max(0, (lo + 6) - (u - halfR)) + Math.max(0, (u + halfR) - (hi - 6));
      }
      return { r, count, vR, ppmR, halfR, axisR, lanes, sep, clipped };
    };
    counts.forEach((count, r) => {
      if (!count) return;
      /* 바깥 골은 **항상 오른쪽** — 왼쪽 외곽 자리는 앞줄 왼쪽 말 몸통 정통 뒤라 완전히 가려지고
         (가림 95%+), 프레임마다 좌우가 뒤바뀌면 같은 말이 어떤 프레임에서는 통째로 묻힌다. */
      const lay = planRow(r, F.backSide || 'right');
      if (r === 0) sepFront = lay.sep;
      for (let c = 0; c < count; c++){
        const rr = list[idx + c];
        if (!rr) continue;
        const lane = lay.lanes[c] ?? 0;
        /* 예비: 골이 모자라 앞줄 말 바로 뒤로 물러난 말은 조금 더 깊이 서고, 골 쪽으로 살짝 비켜
           앞줄 두 말 사이로 머리·목이 드러나게 한다(정통으로 겹치면 완전히 가려진다). */
        const deep = r > 0 && deepK > 0 && (prevLanes || []).some(l => Math.abs(l - lane) < 0.06);
        const nl = deep ? lane + (F.deepNudge == null ? 0 : F.deepNudge) * (r % 2 ? 1 : -1) : lane;
        const v = lay.vR - fan * Math.abs(lane) * hgtFront - (deep ? deepK * hgtFront : 0);
        /* 최종 클램프 — 이 말의 몸통 아래가 이 깊이의 펜스 선·화면 끝을 넘지 않는다. */
        const ppmH = coursePPM(v);
        const halfH = 0.6 * ppmH;
        const uHi = Math.min(courseFenceCenter(v, ppmH), visR - halfH - 6);
        const uLo = visL + edgeK * ppmH + 6;
        const u = clamp(axisOf(v) + nl * lay.sep, uLo, Math.max(uLo, uHi));
        map.set(rr.key, { row: r, lane: nl, v, u, sep: lay.sep, deep });
        rowCount.set(rr.key, count);
      }
      prevLanes = lay.lanes.slice().sort((a, b) => a - b);   /* 다음 줄의 골 계산은 오름차순 레인이 기준 */
      idx += count;
    });
    return { list, F, axis: axis0, q: P <= P1 ? courseDepthQ(P / Math.max(0.001, P1)) : 1, vFront, map, rowCount, alpha: fade };
  }

  layoutHorses(instant = false, dt = 0, animDt = dt){
    const onCourse = this.view === 'course' && COURSE_PATH.length > 1;
    const PATH = onCourse ? COURSE_PATH : TRACK_PATH;
    const N = PATH.length;
    const lap = onCourse ? COURSE_LAP : LAP_SECONDS;
    this._pathRef = PATH;

    /* 코스: 화면에 보이는 구간으로 경로를 자른다 — 말이 드로어 뒤로 사라지지 않게 */
    let i0 = 0, i1 = N;
    if (!onCourse){
      const [l, r] = this.visibleURange();
      let a = 0, b = N - 1;
      while (a < N - 1 && PATH[a][0] < l + 30) a++;
      while (b > 0 && PATH[b][0] > r - 30) b--;
      if (b - a > 24){ i0 = a; i1 = b; }
    }
    const span = Math.max(1, i1 - i0);
    const HS = pathSmoothHead(PATH);
    /* 인원수는 레이서 목록에서 센다 — 6/7 하드코딩 금지(Issue #5). */
    const racerList = Object.values(this.racers);
    const laneCount = Math.max(1, racerList.length);
    const mainLanes = laneOffsets(laneCount).length ? laneOffsets(laneCount) : LANES;
    const waiters = racerList
      .filter(r => !['work', 'collab', 'done'].includes(r.status))
      .sort((a, b) => (a.id.no || 0) - (b.id.no || 0));
    /* v13d: 코스는 **공통 시계**로 진행률을 매긴다. 예전엔 말마다 speedK(커브 감속)가 달라
       시간이 지나면 간격이 무너져 앞 말 뒤로 숨었다(피티↔페페). 공통 시계면 간격이 영원히 같다. */
    const baseP = onCourse ? (((this.raceT || 0) / lap) % 1) : 0;
    /* v13h: 코스는 경로 위 1/6 랩 줄서기가 아니라 **열·줄 대형**으로 다시 배치한다. */
    const pack = onCourse ? this.coursePack(baseP) : null;
    if (pack) this._pack = pack;

    Object.values(this.racers).forEach((r, i) => {
      /* 데이터가 오기 전에는 그리지 않는다 — 기본 각도('side')로 7장을 먼저 받아 버리면
         첫 화면에서 쓰지도 않을 시트를 내려받는다(v13-QA P1-2). */
      if (!r.data){ r.visible = false; r.group.visible = false; return; }
      const racing = ['work', 'collab', 'done'].includes(r.status);

      /* 마구간·출발 대기마: 메인 전경의 패독에 세운다 */
      if (!racing){
        if (onCourse){ r.visible = false; r.group.visible = false; return; }
        const wi = waiters.indexOf(r);
        const spot = PADDOCK_SPOTS[Math.min(wi, PADDOCK_SPOTS.length - 1)] || PADDOCK_SPOTS[0];
        /* 패독 타원 밖으로 나가는 자리(자리 추가·수정 시)는 울타리 안으로 당긴다 */
        const A = PADDOCK_AREA;
        const ddx = (spot.u - A.u) / A.ru, ddy = (spot.v - A.v) / A.rv;
        const over = Math.hypot(ddx, ddy);
        const pu = over > 1 ? A.u + (spot.u - A.u) / over : spot.u;
        const pv = over > 1 ? A.v + (spot.v - A.v) / over : spot.v;
        r.visible = true; r.group.visible = true;
        r.u = pu; r.v = pv;
        r.setPpm(spot.h / HORSE_H_M);
        r.face = spot.face || -1;
        r.tilt = 0;
        r.setAngle('side');
        r.speed = 0;
        if (!instant) r.advance(0.15, animDt, false);
        return;
      }

      /* 끊임없이 달린다(분위기 주행). 실제 진행률은 '선두와의 거리'로 반영된다. */
      const targetOff = (r.progress == null ? 0.5 : (1 - r.progress / 100)) * 0.42;
      if (r.off == null) r.off = targetOff;
      r.off = lerp(r.off, targetOff, Math.min(1, (dt || 0) * 0.8));
      if (onCourse){
        /* v13h: 대형 전체가 같은 시계로 달린다 — 한 랩 동안 6~7두가 함께 다가온다. */
        r.p = baseP;
      } else {
        if (r.p == null || instant) r.p = ((r.id.no - 1) / laneCount + (1 - r.off) * 0.12) % 1;
        else r.p = (r.p + (dt || 0.016) * r.speedK / lap + 1) % 1;
      }

      if (onCourse){
        /* ── v13h 코스 대형 — 진행축 위 열·줄, 전 구간 front ───────────────────────
           · 진행축: 카메라 나디어로 곧게 수렴하는 한 줄기(좌우로 꺾이지 않는다)
           · 자리:  앞줄이 선두, 뒷줄은 앞줄 말 사이로 비친다(원근이 알아서 홈을 만든다)
           · 다가오기: vFar → vNear 로 랩 전체가 같이 커지고, 양끝은 페이드로 이어 붙인다 */
        const slot = pack.map.get(r.key);
        if (!slot){ r.visible = false; r.group.visible = false; return; }
        const wantV = slot.v;
        const ppmC = coursePPM(wantV);
        let wantU = slot.u;
        /* 안전 클램프 — 보간·인원 변화로 계산이 흔들릴 때만 걸린다(몸통 반폭 기준).
           흰 목책은 **발굽 높이의 깊이**에서 찾는다 — 큰 말은 머리가 목책 위로 올라간다. */
        const [visL, visR] = this.visibleURange();
        /* v13k: 화면 왼쪽 경계는 실루엣 반폭(edgeK)으로 잡는다 — 갈기 끝이 화면 밖으로 잘리지 않게.
           오른쪽은 목책 클램프와 화면 경계 중 먼저 오는 쪽이 잡는다. */
        const edgeK = pack.F && pack.F.edgeK != null ? pack.F.edgeK : 0.6;
        const halfBody = 0.6 * ppmC;
        const loU = visL + edgeK * ppmC + 6;
        const hiU = Math.min(courseFenceCenter(wantV, ppmC), visR - halfBody - 6);
        wantU = clamp(wantU, loU, Math.max(loU, hiU));
        /* 진행 방위 = 나디르를 향하는 방향 → 정면 돌진(φ = 0) */
        /* 진행 방위 = 이 대형의 나디르(pack.axis, CAM_V)를 향하는 방향 → φ = 0 (정면 돌진) */
        const headDeg = Math.atan2(COURSE_CAM_V - wantV, pack.axis - wantU) / DEG;
        const phiC = headingAngle2D(wantU, wantV, headDeg, pack.axis, COURSE_CAM_V, COURSE_HORIZON_Y, COURSE_FOCAL);
        r.visible = true; r.group.visible = true;
        r.u = wantU; r.v = wantV;
        r.heading = headDeg;
        r.approach = phiC;
        r.face = 1;
        r.setPpm(ppmC);
        r.phi = phiC; r.phiS = phiC;
        r.angleArt = 'front';
        r.setAngle('front');
        r.alpha = pack.alpha;
        r.tilt = 0;
        r.racing = true;
        r.phase = (r.phase || 0);
        if (!instant){
          /* 갤롭 템포는 말 키에 맞춰 — 근경은 실시간, 원경은 느리게 */
          const far = clamp(r.hgt / 110, 0.34, 1);
          r.phase += (animDt || dt || 0.016) * r.tempo * far;
        }
        r.speed = 24 + 90 * pack.q;
        if (!instant && pack.alpha > 0.5) this.dustFor(r, dt || 0.016);
        return;
      }

      const f = i0 + r.p * span;
      const a = PATH[Math.floor(f) % N], b = PATH[(Math.floor(f) + 1) % N];
      const k = f - Math.floor(f);
      const u = lerp(a[0], b[0], k), v = lerp(a[1], b[1], k);
      const w = lerp(a[3], b[3], k);
      const head = lerp(a[2], b[2], k);
      const fi = Math.floor(f) % N;
      const hs = lerp(HS[fi], HS[(fi + 1) % N], k);

      /* 코너 감속 — 진행방위 변화가 큰 구간은 15~20% 느리게 */
      const a2 = PATH[(Math.floor(f) + 2) % N];
      const turn = Math.abs(shortestAngle((a2[2] - b[2]) * DEG)) / DEG;
      r.speedK = clamp(1 - turn / 22, 0.8, 1);

      /* 레인: 트랙 밴드(목책 안쪽 흙길) 안으로만 */
      const ci = Math.max(0, racerList.indexOf(r));
      const li = (r.id.no ? r.id.no - 1 : i) % laneCount;
      const ang = head * DEG;
      let wantU, wantV, ppm, phi;
      {
        const lane = (mainLanes[li] ?? 0) * 0.82;
        wantU = u + Math.cos(ang + Math.PI / 2) * lane * w;
        wantV = v + Math.sin(ang + Math.PI / 2) * lane * w;
        ppm = (w * HORSE_SCALE_K) / HORSE_H_M;   /* 항공 뷰: 밴드 폭 기반 가독 배율 */
        phi = hs - 90;                            /* 화면 아래(-v) = 카메라 쪽 */
        while (phi > 180) phi -= 360;
        while (phi < -180) phi += 360;
      }

      r.visible = true; r.group.visible = true;
      if (!instant && r.u){
        r.advance(Math.hypot(wantU - r.u, wantV - r.v), animDt, true);
        const l = 1 - Math.pow(0.00005, dt || 0.016);
        r.u = lerp(r.u, wantU, l); r.v = lerp(r.v, wantV, l);
      } else {
        r.u = wantU; r.v = wantV;
      }
      r.alpha = 1;
      r.heading = head;
      r.approach = phi;
      r.face = Math.cos(ang) >= 0 ? 1 : -1;
      r.setPpm(ppm);
      /* v13d: 각도 선택 전에 φ 를 **시간축으로 스무딩**한다. 커브에서 진행방위가 급히 돌 때
         각도 구간(side↔back_3q↔back)이 프레임마다 튀어 말이 홱 돌아보는 것처럼 보였다. */
      r.phi = phi;
      const tau = 0.11;
      if (instant || r.phiS == null){ r.phiS = phi; }
      else {
        let dphi = ((phi - r.phiS + 540) % 360) - 180;
        const k = 1 - Math.exp(-(dt || 0.016) / tau);
        r.phiS = ((r.phiS + dphi * k + 540) % 360) - 180;
      }
      /* 구간별 최적 각도 — 메인(항공) 뷰는 8각도 전체 */
      r.setPhi(r.phiS);
      /* 각도 경계 10° 앞 — 곧 쓸 시트를 유휴 시간에 한 장씩 미리 받아 둔다(깜박임 없이, 낭비 없이).
         경계에서 멀면 이웃도 같은 각도라 대기열에 아무것도 안 올라간다. */
      if (!instant){
        prefetchHorseAngle(r.key, pickHorseAngle(phi - 10).key);
        prefetchHorseAngle(r.key, pickHorseAngle(phi + 10).key);
      }
      /* 몸통 기울기 — v13d: 예전 |sin|>0.6 이면 0 으로 뚝 끊어 9°씩 튀었다.
         0.5·sin(2a) 는 연속이라 경계가 없고, 시간 스무딩으로 각도 전환도 따라간다. */
      const tiltTarget = clamp(0.5 * Math.sin(2 * ang) * 0.34, -0.15, 0.15);
      if (instant) r.tilt = tiltTarget;
      else r.tilt = lerp(r.tilt || 0, tiltTarget, 1 - Math.exp(-(dt || 0.016) / 0.12));
      r.speed = Math.abs(wantU - u) + Math.abs(wantV - v) + 16;
      if (!instant) this.dustFor(r, dt || 0.016);
    });
    this.raceT = (this.raceT || 0) + ((instant || this._freezeRace) ? 0 : (dt || 0.016));
  }

  dustFor(r, dt){
    /* v12f: 발굽 착지 프레임(stance/reach)에 맞춰 모래를 튀긴다.
       프레임이 바뀌는 순간을 감지해야 ‘발이 닿을 때’와 동기화된다. */
    const F = horseFrameCount();
    const f = ((Math.floor(r.phase) % F) + F) % F;
    if (f !== r._lastFrame){
      r._lastFrame = f;
      if (r.racing){
        if (f === 1) this.hoofBurst(r, 1.0);        /* strike — 앞발 착지(몸통 최저) */
        else if (f === 2) this.hoofBurst(r, 0.55); /* push — 박차기 */
      }
    }
    this.dustAcc += dt;
    if (this.dustAcc < 0.055) return;
    this.dustAcc = 0;
    /* 뒷발굽 뒤쪽에서 모래가 튄다 — 진행방향의 반대편, 좌우로 흩어지게 (v12d 강화) */
    const ang = (r.heading || 0) * DEG;
    const back = r.hgt * 0.30;
    const bx = r.u - Math.cos(ang) * back, by = r.v - Math.sin(ang) * back;
    this.spawnDust(bx, by, r.hgt);
    this.spawnDust(bx + Math.sin(ang) * r.hgt * 0.10, by + Math.cos(ang) * r.hgt * 0.02, r.hgt * 0.8);
    if (r.hgt > 60) this.spawnDust(bx - Math.sin(ang) * r.hgt * 0.12, by - Math.cos(ang) * r.hgt * 0.02, r.hgt * 0.7);
  }

  spawnDust(u, v, hgt){
    if (!this.dust) return;
    const p = this.dustP[this.dustIdx % this.dustP.length];
    const arr = this.dust.geometry.attributes.position.array;
    const i = (this.dustIdx++ % this.dustP.length) * 3;
    arr[i] = u + (Math.random() - 0.5) * hgt * 0.12;
    arr[i + 1] = -v + 2;
    arr[i + 2] = 0;
    p.life = 1; p.vy = 14 + Math.random() * 16; p.vx = (Math.random() - 0.5) * 16;
    p.s = clamp(hgt / 110, 0.4, 2.2);
    this.dust.geometry.attributes.position.needsUpdate = true;
  }

  /* 접지 그림자·말은 2D 스프라이트 레이어에 그린다.
     v12d: 말이 커져서 매 프레임 전체 캔버스를 지우면 소프트웨어 렌더에서 느리다 —
     이전/현재 스프라이트 외곽만 지운다(dirty rect). */
  spriteBox(r){
    const w = spriteWidth(r.key, r.angle, r.ppm);
    const anchorY = 0.915;                       /* v13: 전 각도 앵커 (0.5, 0.9150) */
    const top = r.v - w * anchorY;
    const pad = Math.max(6, r.hgt * 0.12);      /* bob·pitch·그림자 번짐 여유 */
    return [r.u - w * 0.5 - pad, top - pad * 1.6, r.u + w * 0.5 + pad, Math.max(r.v, top + w) + pad];
  }

  drawHorses(){
    const ctx = this.hctx;
    if (!ctx) return;
    const res = this.sres || SPRITE_RES;
    const active = (this.view === 'main' || this.view === 'course');
    const list = active ? Object.values(this.racers).filter(r => r.visible && r.angle).sort((a, b) => a.v - b.v) : [];
    /* 지울 영역: 이전 프레임 ∪ 이번 프레임 ∪ 모래 파티클 */
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    const grow = (b) => { bx0 = Math.min(bx0, b[0]); by0 = Math.min(by0, b[1]); bx1 = Math.max(bx1, b[2]); by1 = Math.max(by1, b[3]); };
    for (const r of list) grow(this.spriteBox(r));
    if (this._box) grow(this._box);
    if (this._sandBox) grow(this._sandBox);
    if (this._sandBoxPrev) grow(this._sandBoxPrev);
    this._box = list.length ? list.reduce((acc, r) => { const b = this.spriteBox(r); return [Math.min(acc[0], b[0]), Math.min(acc[1], b[1]), Math.max(acc[2], b[2]), Math.max(acc[3], b[3])]; }, [1e9, 1e9, -1e9, -1e9]) : null;
    this._sandBoxPrev = this._sandBox;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (bx1 > bx0){
      ctx.clearRect(Math.max(0, (bx0 - 6) * res), Math.max(0, (by0 - 6) * res),
        Math.min(this.hsp.width, (bx1 - bx0 + 12) * res), Math.min(this.hsp.height, (by1 - by0 + 12) * res));
    } else {
      ctx.clearRect(0, 0, this.hsp.width, this.hsp.height);
    }
    if (!active) return;
    ctx.setTransform(res, 0, 0, res, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    /* 발밑 모래는 v12f 파티클(drawSand)이 대신한다 — 예전 정적 호(arc)는 진흙처럼 보여 제거 */
    for (const r of list) r.drawShadow(ctx, this.tod);
    this.drawSand(ctx, this.tod);
    for (const r of list) r.draw(ctx, this.tod);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    /* 시간대 색온도 — 말 픽셀에만 얹는다(source-atop: 투명 영역은 그대로).
       v12f: 전체 캔버스가 아니라 말이 있는 영역만 칠해 소프트웨어 렌더 비용을 줄인다. */
    if (this.tod !== 'day' && list.length){
      ctx.globalCompositeOperation = 'source-atop';
      const indoor = this.view !== 'main';
      ctx.fillStyle = this.tod === 'night' ? (indoor ? 'rgba(24,44,88,.16)' : 'rgba(22,40,84,.34)')
        : (indoor ? 'rgba(255,176,104,.08)' : 'rgba(255,176,104,.13)');
      ctx.fillRect(Math.max(0, bx0 * res), Math.max(0, by0 * res),
        Math.min(this.hsp.width, (bx1 - bx0) * res), Math.min(this.hsp.height, (by1 - by0) * res));
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /* (v12f 미사용) 정적 흙 호 — drawSand 파티클로 대체. 참고용으로 남긴다. */
  drawKick(ctx, r, tod){
    if (r.hgt < 26) return;
    const h = r.hgt, ang = (r.heading || 0) * DEG;
    const bx = r.u - Math.cos(ang) * h * 0.24, by = r.v - Math.sin(ang) * h * 0.02;
    const ph = (r.phase / horseFrameCount()) % 1;
    ctx.fillStyle = tod === 'night' ? '#8B6E4A' : '#C9A46A';
    for (let i = 0; i < 4; i++){
      const t = (ph + i * 0.25) % 1;
      const rad = h * (0.045 + 0.15 * t);
      const x = bx - Math.cos(ang) * h * 0.16 * t + Math.sin(ang) * (i - 1.5) * h * 0.05 * t;
      const y = by - h * (0.02 + 0.16 * t);
      ctx.globalAlpha = (1 - t) * (tod === 'night' ? 0.13 : 0.28);
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.6, rad * 0.75, ang, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  updateDust(dt){
    if (!this.dust) return;
    const arr = this.dust.geometry.attributes.position.array;
    let any = false;
    this.dustP.forEach((p, idx) => {
      if (p.life <= 0) return;
      p.life -= dt * 1.4;
      const i = idx * 3;
      arr[i] += p.vx * dt; arr[i + 1] += p.vy * dt;
      if (p.life <= 0){ arr[i] = -9999; arr[i + 1] = -9999; }
      any = true;
    });
    this.dustMat.opacity = (this.tod === 'night' ? 0.14 : 0.26);
    this.dustMat.size = this.isMobile ? 16 : 22;
    if (any) this.dust.geometry.attributes.position.needsUpdate = true;
  }

  burst(u, v, color, n = 24){
    if (!this.confetti) return;
    const arr = this.confetti.geometry.attributes.position.array;
    const col = this.confetti.geometry.attributes.color.array;
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++){
      arr[i * 3] = u; arr[i * 3 + 1] = -v + 6; arr[i * 3 + 2] = 0;
      this.confV[i * 3] = (Math.random() - 0.5) * 160;
      this.confV[i * 3 + 1] = 60 + Math.random() * 140;
      this.confV[i * 3 + 2] = 0;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    this.confetti.geometry.attributes.position.needsUpdate = true;
    this.confetti.geometry.attributes.color.needsUpdate = true;
    this.confT = 0;
  }

  updateConfetti(dt){
    if (!this.confetti || this.confT > 1.6) return;
    this.confT += dt;
    const arr = this.confetti.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3){
      this.confV[i + 1] -= 220 * dt;
      arr[i] += this.confV[i] * dt;
      arr[i + 1] += this.confV[i + 1] * dt;
    }
    this.confetti.geometry.attributes.position.needsUpdate = true;
    this.confMat.opacity = clamp(1 - this.confT / 1.6, 0, 1);
  }

  /* v21: 드로어가 차지하는 폭 — ‘넓게 보기’면 실제 넓이(min(860, 70vw))만큼 스테이지를 비켜 준다 */
  drawerW(vw){
    const d = document.getElementById('drawer');
    const wide = !!(d && d.classList.contains('wide') && !d.hidden);
    return wide ? Math.min(860, Math.round(vw * 0.7)) : 424;
  }

  /* ── 변환(팬·줌·패럴랙스) ── */
  applyTransform(instant = false){
    const vw = window.innerWidth, vh = window.innerHeight;
    const cover = this.view !== 'main';
    const dw = document.body.classList.contains('has-drawer') && vw > 720 ? this.drawerW(vw) : 0;
    const cw = vw - dw;
    /* v13g 마구간은 자체 정밀 합성 스테이지(.stg, 1586:992)를 쓴다 — 별도 배치. */
    if (cover && this.view === 'stable'){ this.applyStable(); return; }
    const coverBase = Math.max(vw / STAGE.w, vh / STAGE.h);
    let base = cover ? coverBase
      : (vw <= 860 ? (vh * 0.78) / STAGE.h : Math.min(vw / STAGE.w, vh / STAGE.h));
    this.s0 = base;
    this.s = base * this.zoom;
    let bx = (cw - STAGE.w * this.s) / 2;
    let by = (vh - STAGE.h * this.s) / 2;
    let x = bx + this.panX + this.parX, y = by + this.panY + this.parY;
    /* 화면 밖 여백 방지 (모바일 드로어가 덮은 아래 66%는 여백으로 보지 않는다 — Issue #3 ⑥) */
    const drawerH = document.body.classList.contains('has-drawer') && vw <= 860 ? vh * 0.66 : 0;
    if (STAGE.w * this.s <= cw) x = (cw - STAGE.w * this.s) / 2 + this.parX;
    else x = clamp(x, cw - STAGE.w * this.s, 0);
    if (STAGE.h * this.s <= vh) y = (vh - STAGE.h * this.s) / 2 + this.parY;
    else y = clamp(y, vh - STAGE.h * this.s - drawerH, 0);
    /* 화면에 실제로 그려지는 크기만큼만 렌더한다(소프트웨어 GPU·모바일 부담 절감) */
    const wantPR = Math.min(this.isMobile ? 1.25 : 1.5, Math.max(0.5, (window.devicePixelRatio || 1) * this.s));
    if (this.renderer && (!this._pr || Math.abs(wantPR - this._pr) > 0.12)){
      this._pr = wantPR;
      this.renderer.setPixelRatio(wantPR);
      this.renderer.setSize(STAGE.w, STAGE.h, false);
    }
    const tr = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0) scale(${this.s.toFixed(5)})`;
    if (this.stageEl.style.transform !== tr) this.stageEl.style.transform = tr;
    this.tf = { x, y, s: this.s };
    /* v12f: 스테이지가 배율되면 스프라이트 백킹 스토어도 DPR×배율에 맞춘다 */
    this.applySpriteRes(this.spriteResTarget());
    if (this.backdropEl) this.backdropEl.style.backgroundPosition = `${50 + this.parX * 0.3}% ${50 + this.parY * 0.3}%`;
  }

  /* ── v13g 마구간 배치 ────────────────────────────────────────────────
     베이스(1586×992)를 스테이지(1920×1080) 안에 **비율 그대로** 담은 상자(.stg 와 같은 계산).
     패치는 이 상자 안에서 % 로 얹히므로 베이스와 1:1로 겹친다. */
  stableBaseBox(){ return stgBaseBox(); }
  /* 마구간을 보여 줄 화면 영역 — 카드·축소 바·드로어에 가리지 않는 사각형 */
  stableViewBox(){
    const vw = window.innerWidth, vh = window.innerHeight;
    const dw = document.body.classList.contains('has-drawer') && vw > 720 ? 424 : 0;
    if (vw > 860) return { l: 14, t: 66, r: Math.max(120, vw - dw - 14), b: vh - 22 };
    const card = document.querySelector('#iview .ivcard.stab');
    const cr = card ? card.getBoundingClientRect() : null;
    const t = Math.max(96, cr ? Math.round(cr.bottom) + 10 : 300);
    const dock = document.getElementById('fdock');
    const dr = dock && !dock.hidden ? dock.getBoundingClientRect() : null;
    const b = Math.min(vh - 24, dr ? Math.round(dr.top) - 12 : vh - 90);
    return { l: 10, t, r: vw - 10, b: Math.max(t + 90, b) };
  }
  /* stableFit(켜진 마방 합집합, 스테이지 px) 를 화면 영역에 맞춘 배율·이동 */
  stablePlace(zoom = this.zoom, panX = this.panX, panY = this.panY){
    const bb = this.stableBaseBox();
    const vb = this.stableViewBox();
    const f = this.stableFit || { l: bb.l, t: bb.t, w: bb.w, h: bb.h };
    const boxW = Math.max(80, vb.r - vb.l), boxH = Math.max(80, vb.b - vb.t);
    const s0 = Math.min(boxW / Math.max(1, f.w), boxH / Math.max(1, f.h));
    const s = s0 * zoom;
    const cx = f.l + f.w / 2, cy = f.t + f.h / 2;
    const x0 = (vb.l + vb.r) / 2 - cx * s, y0 = (vb.t + vb.b) / 2 - cy * s;
    let x = x0 + panX, y = y0 + panY;
    const il = bb.l * s, ir = (bb.l + bb.w) * s, it = bb.t * s, ib = (bb.t + bb.h) * s;
    if (ir - il > boxW) x = clamp(x, vb.r - ir, vb.l - il); else x = (vb.l + vb.r - il - ir) / 2;
    if (ib - it > boxH) y = clamp(y, vb.b - ib, vb.t - it); else y = (vb.t + vb.b - it - ib) / 2;
    return { s0, s, x, y, x0, y0, bb, vb, f };
  }
  applyStable(){
    const p = this.stablePlace();
    this.s0 = p.s0;
    this.s = p.s;
    const wantPR = Math.min(this.isMobile ? 1.25 : 1.5, Math.max(0.5, (window.devicePixelRatio || 1) * p.s));
    if (this.renderer && (!this._pr || Math.abs(wantPR - this._pr) > 0.12)){
      this._pr = wantPR;
      this.renderer.setPixelRatio(wantPR);
      this.renderer.setSize(STAGE.w, STAGE.h, false);
    }
    const tr = `translate3d(${Math.round(p.x)}px,${Math.round(p.y)}px,0) scale(${p.s.toFixed(5)})`;
    if (this.stageEl.style.transform !== tr) this.stageEl.style.transform = tr;
    this.tf = { x: p.x, y: p.y, s: p.s };
    this.applySpriteRes(this.spriteResTarget());
    this.clampBadges();
    if (this.backdropEl) this.backdropEl.style.backgroundPosition = '50% 50%';
  }

  clampPan(tx, ty, z){
    const vw = window.innerWidth, vh = window.innerHeight;
    /* 마구간: 베이스 이미지 밖으로 나가지 않는 팬 범위(같은 배치식으로 계산) */
    if (this.view === 'stable'){
      const q = this.stablePlace(z, tx, ty);
      return { x: q.x - q.x0, y: q.y - q.y0 };
    }
    const compact = vw <= 860;
    const drawer = document.body.classList.contains('has-drawer');
    const dw = drawer && vw > 720 ? 424 : 0;
    const cw = vw - dw;
    /* Issue #3 ⑥ — 모바일은 드로어가 화면 아래 66% 를 덮는다. 예전 클램프는 스테이지 **아래끝을
       화면 아래끝에 고정**해서, 팈독처럼 스테이지 아래쪽에 있는 말은 아무리 따라가도 드로어 뒤
       (y≈460)에 머물렀다. compact + 드로어 열림에서는 드로어 높이만큼 더 위로 밀 수 있게 한다. */
    const drawerH = drawer && compact ? vh * 0.66 : 0;
    const s = this.s0 * z;
    const baseX = (cw - STAGE.w * s) / 2, baseY = (vh - STAGE.h * s) / 2;
    let px = tx, py = ty;
    if (STAGE.w * s <= cw) px = 0; else px = clamp(px, cw - STAGE.w * s - baseX, -baseX);
    if (STAGE.h * s <= vh) py = 0; else py = clamp(py, vh - STAGE.h * s - baseY - drawerH, -baseY);
    return { x: px, y: py };
  }

  stageToScreen(u, v){
    const t = this.tf || { x: 0, y: 0, s: 1 };
    return { x: t.x + u * t.s, y: t.y + v * t.s };
  }

  screenOf(kind, key){
    if (kind === 'char'){
      const r = this.racers[key];
      if (!r || !r.visible) return null;
      return this.stageToScreen(r.u, r.v);
    }
    if (kind === 'facility'){
      const l = this.labels.find(x => x.key === key);
      if (!l) return null;
      return this.stageToScreen(l.u, l.v);
    }
    return null;
  }

  /* 라벨 배치: 앵커 위로 24px 칩, 화면 밖으로 나가지 않게 클램프, 겹치면 아래로 쌓기 */
  updateLabelPositions(){
    if (!this.labelsEl) return;
    const on = this.view === 'main' && !document.body.classList.contains('has-drawer') && window.innerWidth > 640;
    this.labelsEl.style.opacity = on ? '1' : '0';
    if (!on) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const M = 8, GAP = 6;
    const placed = [];
    const small = vw < 640;
    for (const l of this.labels){
      const el = l.el;
      const p = this.stageToScreen(l.u, l.v);
      const w = el.offsetWidth || (small ? 62 : 84), h = el.offsetHeight || 24;
      if (p.x < -w || p.x > vw + w || p.y < -h || p.y > vh + h){ el.style.opacity = '0'; continue; }
      let x = p.x - w / 2;
      let y = p.y - h - 10;
      x = clamp(x, M, vw - w - M);
      y = clamp(y, M + 40, vh - h - M);
      const over = (lx, ly) => placed.some(q => lx < q.x + q.w + GAP && q.x < lx + w + GAP && ly < q.y + q.h + GAP && q.y < ly + h + GAP);
      const cands = [[0, 0], [0, h + GAP], [0, -(h + GAP)], [w * 0.5, h + GAP], [-w * 0.5, h + GAP]];
      let px = x, py = y;
      for (const [dx, dy] of cands){
        const nx = clamp(x + dx, M, vw - w - M), ny = clamp(y + dy, M + 40, vh - h - M);
        if (!over(nx, ny)){ px = nx; py = ny; break; }
      }
      placed.push({ x: px, y: py, w, h });
      el.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
      el.style.opacity = '1';
    }
  }

  /* v17-QA P1-A — 히트박스를 확실히 감춘다(opacity 0 은 여전히 클릭을 받는다).
     코스로 들어가면 updateHits() 가 보이는 말 자리에 다시 켠다. */
  hideHits(){
    Object.values(this.hits).forEach(el => { el.style.display = 'none'; el.classList.remove('on'); });
    if (this.hitsEl) this.hitsEl.style.opacity = '0';
  }

  updateHits(){
    /* Issue #3 ③ — 비로그인(locked) 화면은 말 스프라이트가 없는데 터치 박스만 팈독 자리에
       몰려 있어(7개 전부 겹침) 공원 어디를 눌러도 엉뚱한 카드가 열렸다. 로그인 전에는 숨긴다. */
    const locked = document.body.classList.contains('locked');
    Object.values(this.hits).forEach(el => { el.style.opacity = (!locked && (this.view === 'main' || this.view === 'course')) ? '1' : '0'; });
    if (locked){
      Object.values(this.hits).forEach(el => { el.style.display = 'none'; });
      return;
    }
    Object.entries(this.hits).forEach(([key, el]) => {
      const r = this.racers[key];
      if (!r || !r.visible){ el.style.display = 'none'; return; }
      el.style.display = '';
      const p = this.stageToScreen(r.u, r.v - 8);
      const big = r.hgt * 2.4;
      el.style.transform = `translate(${Math.round(p.x - 22)}px, ${Math.round(p.y - 26)}px)`;
      el.classList.toggle('on', !!(r.hover || r.selected));
      el.classList.toggle('tag', big > 60);
    });
  }

  /* ── 내부 뷰 오버레이 ── */
  renderInterior(key){
    const v = VIEWS[key];
    if (!v) return;
    const data = this.dataHook ? this.dataHook() : { chars: [], tasks: [], messages: [] };
    const html = interiorHTML(key, v, data, { compact: window.innerWidth <= 860, sel: this.monitorSel || null, stableOnly: this.stableON });
    /* v13g: 켜진 마방 패치들의 합집합 상자에 스테이지를 맞춘다 — ON/OFF 가 바뀌면 다시 맞춘다 */
    const prevFit = JSON.stringify(this.stableFit || null);
    this.stableFit = (key === 'stable' && html.fit) ? html.fit : null;
    if (this.ivStageEl) this.ivStageEl.innerHTML = html.stage || '';
    if (key === 'stable'){
      /* 켜진 마방 구성이 바뀌면 다시 맞춘다. 같아도 DOM 이 새로 생겼으니 배지 보정은 다시. */
      if (JSON.stringify(this.stableFit) !== prevFit) this.applyTransform(true);
      else requestAnimationFrame(() => this.clampBadges());
    }
    if (this.iviewEl){
      this.iviewEl.innerHTML = html.screen ? `<div class="ivwrap" data-ops="${v.ops}">${html.screen}</div>` : '';
      if (key === 'stable') requestAnimationFrame(() => this.clampBadges());
      const form = this.iviewEl.querySelector('form.ivchat');
      if (form) form.addEventListener('submit', e => { e.preventDefault(); if (this.onInteriorSend) this.onInteriorSend(form); });
    }
  }

  /* 마구간 배지 — 스테이지가 축소돼도 화면에서는 같은 크기로 읽히게 역스케일한다.
     이름표는 패치 상자 위(translate -100%)에 붙으므로 말 얼굴·눈을 가리지 않는다. */
  clampBadges(){
    const s = (this.tf && this.tf.s) || 1;
    const compact = window.innerWidth <= 860;
    /* 모바일은 마방 간격이 좁아 이름표가 겹친다 — 번호만, 조금 작게(이름·상태는 상단 카드에) */
    const k = clamp(1 / s, 1, compact ? 3.4 : 6);
    document.querySelectorAll('#ivstage .sbadge').forEach(el => {
      el.style.setProperty('--sbk', k.toFixed(3));
      /* PC 에서 깊은 마방끼리(3·4번) 겹치지 않게 짝수 마방 배지를 한 칸 올린다 */
      const lift = (!compact && el.classList.contains('alt')) ? -26 / s : 0;
      el.style.setProperty('--blift', lift.toFixed(1) + 'px');
    });
  }

  clearInterior(){
    if (this.iviewEl) this.iviewEl.innerHTML = '';
    if (this.ivStageEl) this.ivStageEl.innerHTML = '';
  }

  refreshInterior(){
    if (this.view === 'main') return;
    /* 입력 중인 메시지를 지우지 않는다 */
    const ae = document.activeElement;
    if (ae && this.iviewEl && this.iviewEl.contains(ae) && /INPUT|TEXTAREA/.test(ae.tagName)) return;
    this.renderInterior(this.view);
  }

  /* ── 입력 ── */
  setupInput(){
    const el = document.body;
    let down = null, pinch = null;
    const pts = new Map();
    const pos = e => ({ x: e.clientX, y: e.clientY });

    el.addEventListener('pointerdown', e => {
      if (e.target.closest && e.target.closest('button, a, input, textarea, select, #drawer, .ivwrap')) return;
      pts.set(e.pointerId, pos(e));
      if (pts.size === 1) down = { ...pos(e), px: this.panX, py: this.panY, moved: 0 };
      if (pts.size === 2){
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoom };
        down = null;
      }
    });
    el.addEventListener('pointermove', e => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, pos(e));
      if (pinch && pts.size >= 2){
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.follow) this.follow = null;   /* 직접 확대·축소하면 따라가기를 멈춘다(카메라가 서로 당기지 않게) */
        if (pinch.d > 0) this.setZoom(pinch.z * (d / pinch.d));
        return;
      }
      if (down){
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        down.moved = Math.max(down.moved, Math.hypot(dx, dy));
        if (this.zoom > 1.001){
          if (this.follow && down.moved > 6) this.follow = null;
          this.panX = down.px + dx; this.panY = down.py + dy;
          const c = this.clampPan(this.panX, this.panY, this.zoom);
          this.panX = c.x; this.panY = c.y;
          this.applyTransform();
        }
        return;
      }
      /* 미세 패럴랙스 */
      if (!this.isMobile && this.view !== 'main'){
        this.parX = (e.clientX / window.innerWidth - 0.5) * -18;
        this.parY = (e.clientY / window.innerHeight - 0.5) * -12;
        this.applyTransform();
      } else if (!this.isMobile && this.view === 'main' && this.zoom <= 1.001){
        this.parX = (e.clientX / window.innerWidth - 0.5) * -6;
        this.parY = (e.clientY / window.innerHeight - 0.5) * -4;
        this.applyTransform();
      }
    });
    const end = e => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) down = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', e => {
      /* v23 — 드로어·모달·오버레이 위에서는 브라우저 기본 휠 스크롤을 막지 않는다.
         (예전에는 body 리스너가 관리센터 드로어 위에서도 preventDefault 를 불러 목록이
          내려가지 않았다. 휠 확대는 공원 화면(main) 위에서만 동작한다.) */
      if (this.view !== 'main') return;
      const t = e.target;
      if (t && t.closest && t.closest('button, a, input, textarea, select, label, #drawer, .dbody, .bp-zoom, .bp-mark, #gate, .gcard, #fdock, .ivwrap, .hud, .brand, #hint, [data-wheel-scroll]')) return;
      if (e.ctrlKey || Math.abs(e.deltaY) > 2){
        e.preventDefault();
        const k = Math.exp(-e.deltaY * 0.0016);
        this.setZoom(this.zoom * k, e.clientX, e.clientY);
      }
    }, { passive: false });
    window.addEventListener('resize', () => this.resize());
  }

  setZoom(z, cx, cy){
    const before = { u: 0, v: 0 };
    const t = this.tf || { x: 0, y: 0, s: 1 };
    const px = cx != null ? cx : window.innerWidth / 2;
    const py = cy != null ? cy : window.innerHeight / 2;
    const u = (px - t.x) / t.s, v = (py - t.y) / t.s;
    this.zoom = clamp(z, 1, this.view === 'main' ? 2.2 : 3.4);   /* 정적 L0 은 원본 해상도만큼만 */
    if (this.zoom <= 1.001){
      this.zoom = 1; this.panX = 0; this.panY = 0;
      this.follow = null;
      this.applyTransform(true);
      return;
    }
    const vw = window.innerWidth, vh = window.innerHeight;
    const dw = document.body.classList.contains('has-drawer') && vw > 720 ? this.drawerW(vw) : 0;
    const cw = vw - dw;
    const s = this.s0 * this.zoom;
    const baseX = (cw - STAGE.w * s) / 2, baseY = (vh - STAGE.h * s) / 2;
    const c = this.clampPan(px - u * s - baseX, py - v * s - baseY, this.zoom);
    this.panX = c.x; this.panY = c.y;
    this.applyTransform(true);
  }

  resize(){
    /* 캔버스는 항상 1920×1080 해상도로 그리고 CSS 로 스테이지에 맞춘다 */
    if (this.renderer) this.renderer.setSize(STAGE.w, STAGE.h, false);
    this.canvas.style.width = STAGE.w + 'px';
    this.canvas.style.height = STAGE.h + 'px';
    this.applyTransform(true);
  }

  /* v15: start() 는 더 이상 상시 루프를 켜지 않는다.
     메인 L0 는 정적 이미지라 한 번만 자리(라벨·히트박스)를 잡고 끝난다.
     경마장 상세로 들어가면 setView 가 ensureGL()+resume() 으로 루프를 켠다. */
  start(){
    if (this._started) return;
    this._started = true;
    this.applyTransform(true);
    this.updateLabelPositions();
    /* v19 — 첫 L0 페인트에서도 히트박스 레이어는 꺼 둔다(CSS 기본값도 0). */
    if (this.view === 'main') this.hideHits();
    this.updateHits();
    if (this.view !== 'main') this.resume();
  }

  /* rAF 루프 — 켜져 있을 때만 돈다(경마장 상세). */
  resume(){
    if (this._loop) return true;
    if (!this.glReady && !this.ensureGL()) return false;
    const loop = () => {
      if (!this._loop) return;
      this.raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const raw = this.clock.getDelta();
      /* 물리·트랙 이동은 0.06 상한을 그대로 둔다 — 저FPS 에서 순간이동·튐을 막는 값이다.
         갤롭 애니메이션은 **실제 경과 시간**을 따로 넘겨, 프레임이 떠도 9.5fps 템포가 유지되게 한다.
         (v13-QA P1-4: 6fps 환경에서 상한 0.06 이 시뮬레이션을 1/3 속도로 늘어지게 해 프레임 전환이 2.9fps 로 보였다.)
         상한 0.5 는 탭 복귀·긴 정지 후 한 번에 여러 프레임을 건너뛰지 않게 하는 안전값이다. */
      const dt = Math.min(0.06, raw);
      this.update(dt, performance.now(), Math.min(0.5, raw));
    };
    this._loop = true;
    this.clock.getDelta();
    loop();
    return true;
  }

  pause(){
    this._loop = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* 스프라이트 레이어(hsp) 비우기 — 정적 L0 로 돌아올 때 마지막 코스 프레임이 남지 않게 */
  clearSpriteLayer(){
    if (!this.hctx) return;
    this.hctx.setTransform(1, 0, 0, 1, 0, 0);
    this.hctx.clearRect(0, 0, this.hsp.width, this.hsp.height);
    this._box = null; this._sandBox = null; this._sandBoxPrev = null;
  }

  /* ── 상태(검증용) ── */
  getState(){
    return {
      frames: this.frames,
      view: this.view,
      tod: this.tod,
      zoom: +this.zoom.toFixed(3),
      horses: Object.fromEntries(Object.entries(this.racers).map(([k, r]) => [k, {
        status: r.status, visible: r.visible, u: +r.u.toFixed(1), v: +r.v.toFixed(1),
        hgt: +r.hgt.toFixed(1), ppm: +r.ppm.toFixed(2), phi: r.phi == null ? null : +r.phi.toFixed(1), face: r.face,
        tilt: +r.tilt.toFixed(3), frame: Math.floor(r.phase) % horseFrameCount(),
        angle: r.angle, head: r.heading == null ? null : +r.heading.toFixed(1), approach: r.approach == null ? null : +r.approach.toFixed(1),
        angleSrc: (r.imgFor() || {}).src ? r.imgFor().src.split('/').pop() : null
      }])),
      labels: this.labels.length,
      gl: this.glReady, loop: this._loop,
      drawCalls: this.renderer ? this.renderer.info.render.calls : null,
      triangles: this.renderer ? this.renderer.info.render.triangles : null,
      canvas: this.renderer ? [this.renderer.domElement.width, this.renderer.domElement.height] : null,
      sprite: { sres: +this.sres.toFixed(2), target: +this.sresTarget.toFixed(2),
        dpr: +(window.devicePixelRatio || 1).toFixed(2),
        backing: this.hsp ? [this.hsp.width, this.hsp.height] : null,
        sand: (this.sand || []).reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0) }
    };
  }

  /* 시트 규격·DPR 진단(고해상도 시트 교체 검증용) */
  sheetDebug(){
    const s = sheetInfo();
    return { ...s, sres: +this.sres.toFixed(2), sresTarget: +this.sresTarget.toFixed(2),
      dpr: +(window.devicePixelRatio || 1).toFixed(2), gl: this.glReady,
      backing: this.hsp ? [this.hsp.width, this.hsp.height] : null };
  }

  facilityFraming(){
    const out = {};
    const vw = window.innerWidth, vh = window.innerHeight;
    this.labels.forEach(l => {
      const p = this.stageToScreen(l.u, l.v);
      out[l.key] = { x: +(p.x / vw).toFixed(3), y: +(p.y / vh).toFixed(3), inFrame: p.x > 0 && p.x < vw && p.y > 0 && p.y < vh };
    });
    return out;
  }

  facilityBoxesInFrame(){
    return this.facilityFraming();
  }
}

function shortestAngle(a){
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function iconSvg(key){
  const m = {
    course: '<path d="M4 19c0-2.4 1.3-4.2 3.4-5.1L6.6 9l1.9-4 3 1.2L12.8 9l2.9 1c1.2.4 1.8 1.4 1.8 2.6V19"/><path d="M8.6 6.4 10.6 7.6l2.2-.4"/>',
    stable: '<path d="M4 19V9.6L11 5l7 4.6V19"/><path d="M4 19h14M7.6 19v-5c0-1.9 1.5-3.4 3.4-3.4s3.4 1.5 3.4 3.4v5"/>',
    hq: '<circle cx="11" cy="11" r="1.8"/><path d="M8 8a4 4 0 0 0 0 6M14 8a4 4 0 0 1 0 6"/>',
    club: '<circle cx="8.4" cy="7.8" r="2.6"/><path d="M3.6 18c0-2.6 2.1-4.6 4.8-4.6s4.8 2 4.8 4.6"/><circle cx="15.6" cy="9" r="2.1"/>',
    manage: '<rect x="4" y="4" width="14" height="14" rx="3"/><path d="M7.4 8.4h7.2M7.4 11.4h7.2M7.4 14.4h4"/>',
    records: '<path d="M5 4h9l3 3v11H5z"/><path d="M7.6 8.6h6M7.6 11.6h6M7.6 14.6h3.6"/>'
  };
  return `<svg viewBox="0 0 22 22" aria-hidden="true">${m[key] || m.course}</svg>`;
}

/* 내부 뷰 오버레이(실시간 데이터) — stage: 플레이트에 붙는 배지, screen: 화면 고정 카드 */
/* ── v13g 마구간 기하 — 베이스(1586×992)와 패치가 같은 비율의 한 상자에 들어간다 ── */
const STABLE_ASSET_VER = '14';
function stgBaseBox(){
  const k = Math.min(STAGE.w / STABLE_BASE.w, STAGE.h / STABLE_BASE.h);
  const w = STABLE_BASE.w * k, h = STABLE_BASE.h * k;
  return { l: (STAGE.w - w) / 2, t: (STAGE.h - h) / 2, w, h };
}
/* 켜진 마방 패치들의 합집합 상자(스테이지 px) — 이 상자를 화면 영역에 맞춘다.
   1~2마리일 때 사진이 뭉개질 만큼 확대되지 않도록 최소 구간(가로 42%·세로 64%)을 둔다. */
function stableFitBox(list, bb){
  if (!list || !list.length) return null;
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  list.forEach(s => {
    const x0 = bb.l + s.x / 100 * bb.w, y0 = bb.t + s.y / 100 * bb.h;
    const x1 = x0 + s.w / 100 * bb.w, y1 = y0 + s.h / 100 * bb.h;
    l = Math.min(l, x0); t = Math.min(t, y0); r = Math.max(r, x1); b = Math.max(b, y1);
  });
  const pad = bb.w * 0.015;
  l -= pad; t -= pad; r += pad; b += pad;
  const cx = (l + r) / 2, cy = (t + b) / 2;
  const minW = bb.w * 0.42, minH = bb.h * 0.64;
  if (r - l < minW){ l = cx - minW / 2; r = cx + minW / 2; }
  if (b - t < minH){ t = cy - minH / 2; b = cy + minH / 2; }
  l = Math.max(bb.l, l); t = Math.max(bb.t, t);
  r = Math.min(bb.l + bb.w, r); b = Math.min(bb.t + bb.h, b);
  /* 대부분의 마방이 켜져 있으면(5칸 이상) 베이스 전체를 그대로 보여 준다 —
     끝 마방이 몇 px 잘리는 일 없이 '7마방 전부 한 화면'이 된다. */
  if ((r - l) >= bb.w * 0.86) return { l: bb.l, t: bb.t, w: bb.w, h: bb.h };
  return { l, t, w: r - l, h: b - t };
}

function interiorHTML(key, v, data, opts = {}){
  const chars = (data.chars || []);
  const tasks = (data.tasks || []);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const onTrack = chars.filter(c => ['work', 'collab', 'done'].includes(c.status));
  const waiting = chars.filter(c => ['rest', 'wait', 'exhausted'].includes(c.status));
  /* 진행률 표시는 한 곳에서만 결정한다 — 보드·드로어·스탯이 같은 값을 쓴다 */
  const progText = c => (c.progress == null ? '미확인' : c.progress + '%');
  const progNum = c => (c.progress == null ? 0 : c.progress);
  const stChip = c => `<i class="chip ${STATUS_CLASS[c.label] || 'wait'}">${esc(c.label)}</i>`;

  if (key === 'course'){
    const rows = chars.map(c => {
      const run = ['work', 'collab', 'done'].includes(c.status);
      return `<div class="lrow12 ${run ? '' : 'off'}" data-lrow="${esc(c.key)}"><i class="no" style="background:${c.silk};color:${c.silkFg || '#fff'}">${c.no}</i><b>${esc(c.name)}</b>
        <span class="bar"><i style="width:${progNum(c)}%;background:${c.primary || c.silk}"></i></span>
        <em>${esc(progText(c))}</em>${stChip(c)}</div>`;
    }).join('');
    return { stage: '', screen: `<div class="ivcard lb"><div class="ivh"><span>RACE BOARD</span><i>${onTrack.length} 주행 · ${waiting.length} 대기</i></div>${rows || '<p class="ivempty">출전 기록 없음</p>'}</div>
      <div class="ivtag">경마장 · ${onTrack.length}두 주행 · 기록된 진행률만큼 달립니다</div>` };
  }

  if (key === 'stable'){
    /* v13g — 1586×992 실사 베이스 + 미리 합성된 7마방 패치.
       패치는 place.uvPct 좌표에 % 로만 얹는다(축소·이동·반전 필터·clip-path 없음).
       마방 ON/OFF 는 해당 패치를 그리고/지우는 것 하나 — 대기·휴식은 ON, 트랙 주행은 OFF.
       데모 화면은 패키지 README 권장대로 7칸 전부 ON(마방에 말이 있는 상태)으로 보여 준다. */
    const demo = document.body.classList.contains('demo');
    const byKey = Object.fromEntries(chars.map(c => [c.key, c]));
    const forced = opts.stableOnly || null;
    const stalls = STABLE_STALLS.map(st => {
      const c = byKey[st.key] || null;
      const on = forced ? forced.includes(st.key) : stableOnFor(c ? c.status : '', demo);
      return { st, c, on };
    });
    const onList = stalls.filter(x => x.on);
    /* 겹침 그리기 순서 — 우측 줄은 반드시 닷 → 페페 → 코코볼 → 궁디(마지막).
       가장 가까운 코코볼과 맞닿는 궁디 목을 마지막에 얹어야 얼굴이 가려지지 않는다. */
    const byDraw = STABLE_STALLS_BY_DRAW
      .map(st => stalls.find(x => x.st.stall === st.stall))
      .filter(Boolean);
    const bb = stgBaseBox();
    const patch = ({ st, c, on }) => (c && on)
      ? `<button type="button" class="stallh" data-stall="${st.stall}" data-char="${esc(c.key)}" data-horse="${st.horse}"
           aria-label="${esc(st.name)} · ${esc(c.label)} · 상세 보기"
           style="left:${st.x}%;top:${st.y}%;width:${st.w}%;height:${st.h}%">
          <img src="${esc(STABLE_PATCH_DIR + st.horse + '.png?v=' + STABLE_ASSET_VER)}" alt="" draggable="false"></button>`
      : '';
    /* 이름표는 패치 상자 **위**(귀 끝 위)에 붙는다 — 말 얼굴·눈을 가리지 않는다. */
    const badge = ({ st, c, on }) => (c && on)
      ? `<div class="sbadge${st.stall % 2 === 0 ? ' alt' : ''}" data-stall="${st.stall}" data-char="${esc(c.key)}"
           data-badge="${esc(c.key)}" style="left:${(st.x + st.w / 2).toFixed(3)}%;top:${st.y}%">
          <b style="background:${c.silk};color:${c.silkFg || '#fff'}">${st.stall}</b><span>${esc(st.name)}</span><i class="sdot ${STATUS_CLASS[c.label] || 'wait'}" title="${esc(c.label)}"></i></div>`
      : '';
    const rows = stalls.map(({ st, c, on }) => c
      ? `<div class="stall ${on ? 'on' : 'off'}" data-stall="${st.stall}" data-char="${esc(c.key)}">
          <b>${st.stall}</b><img class="stallface" src="${esc(portraitFile(c.key, true))}" alt="">
          <span>${esc(st.name)}</span><em class="chip ${on ? (STATUS_CLASS[c.label] || 'wait') : 'off'}">${esc(on ? c.label : '트랙')}</em></div>`
      : `<div class="stall empty" data-stall="${st.stall}"><b>${st.stall}</b><span>빈 마방</span><em class="chip off">—</em></div>`).join('');
    const onTrack = chars.filter(c => ['work', 'collab', 'done'].includes(c.status)).length;
    const waitN = chars.filter(c => ['rest', 'wait', 'exhausted'].includes(c.status)).length;
    const tag = demo && !forced
      ? `마구간 · ${STABLE_STALLS.length}마방 · 전시 ${onList.length}두 (데모)`
      : `마구간 · ${STABLE_STALLS.length}마방 · 대기 ${waitN}두 · 주행 ${onTrack}두는 트랙에`;
    return {
      stage: `<div class="stg" data-stalls="${onList.length}">
        <img class="stg-base" src="${esc(STABLE_BASE.src + '?v=' + STABLE_ASSET_VER)}" alt="" draggable="false">
        ${byDraw.map(patch).join('')}
        ${stalls.map(badge).join('')}
      </div>`,
      screen: `<div class="ivcard stab"><div class="ivh"><span>STABLE · 마방</span><i>${STABLE_STALLS.length}마방 · ${demo && !forced ? '전시' : '사용'} ${onList.length}</i></div>
        <div class="stallgrid">${rows}</div></div>
        <div class="ivtag">${esc(tag)}</div>`,
      fit: stableFitBox(onList.map(x => x.st), bb)
    };
  }

  if (key === 'hq'){
    /* v14 — 비서 1명 = 대형 모니터 1대. 7대를 벽에 걸고, 모니터를 누르면 그 비서의
       지시 화면(드로어: 담당 고정 + @이름 + 업무 필터)이 바로 열린다.
       모니터 안의 값은 전부 실데이터(deriveCharacters·tasks·handoffs)에서 온다. */
    const done = tasks.filter(t => t.status === '완료').length;
    const run = tasks.filter(t => t.status === '진행중').length;
    const wait = tasks.filter(t => t.status === '대기').length;
    /* v17-QA P2-A: 하단 LIVE 바와 상단 건수(.cl-counters)는 **같은 집계**를 쓴다.
       상단은 협업 스레드 상태(taskState) 기준이라, 데모 demo-8 처럼 task.status 와
       스레드 상태가 다른 건이 한쪽에서만 '접수 대기'로 세지던 것이 불일치의 원인이었다.
       hq(CL.hqCounts)가 있으면 그 값을 그대로 쓰고, 없으면(단독 씬 사용) 기존 계산으로 돌아간다. */
    const hq = data.hq || null;
    const cTotal = hq ? hq.total : tasks.length;
    const cRun = hq ? hq.doing : run;
    const cWait = hq ? hq.waiting : wait;
    const cDone = hq ? hq.done : done;
    const cFail = hq ? hq.failed : 0;
    const hands = data.handoffs || [];
    const handsOf = name => hands.filter(h => h.from === name || h.to === name);
    const monitor = c => {      const mine = handsOf(c.name);
      const last = mine[0];
      const known = c.progress != null;
      const pct = known ? Math.max(0, Math.min(100, c.progress)) : 0;
      const title = c.task ? (c.task.title || '제목 없음') : (c.doing ? '업무 확인 중' : '배정된 업무 없음');
      const line = last
        ? `인계 ${mine.length} · ${esc(last.from)}→${esc(last.to)}`
        : `인계 0 · 진행 ${c.doing} · 대기 ${c.waiting}`;
      const a11y = `${c.name} 모니터 · ${c.label} · ${known ? pct + '%' : '진행률 미확인'} · ${title} — 누르면 지시 화면`;
      return `<button type="button" class="opscell mon12${opts.sel === c.key ? ' on' : ''}" data-char="${esc(c.key)}" data-no="${c.no}"
        style="--mc:${c.primary || c.silk};--sk:${c.silk};--sf:${c.silkFg || '#fff'}" aria-label="${esc(a11y)}" title="${esc(a11y)}">
        <span class="moninfo">
          <span class="montop"><i class="monno">${c.no}</i><b>${esc(c.name)}</b><i class="chip ${STATUS_CLASS[c.label] || 'wait'}">${esc(c.label)}</i></span>
          <span class="monbody">
            <em class="montask${c.task ? '' : ' idle'}">${esc(title)}</em>
            <span class="monbar${known ? '' : ' unknown'}"><i style="width:${known ? pct : 100}%"></i></span>
            <span class="monmeta"><u>${known ? pct + '%' : '미확인'}</u><em>${line}</em><i class="monstamp">${c.updatedAt ? hhmm(c.updatedAt) : '—'}</i></span>
          </span>
        </span>
        <span class="monhead" aria-hidden="true"><img class="opface" src="${esc(portraitFile(c.key))}" alt="" draggable="false"><i class="monveil"></i></span>
        <span class="mongo" aria-hidden="true">관리 →</span>
        <span class="monedge" aria-hidden="true"></span>
      </button>`;
    };
    const top = chars.slice(0, 4).map(monitor).join('');
    const bot = chars.slice(4).map(monitor).join('');
    const lastH = hands[0];
    const hsum = lastH
      ? `${esc(lastH.from)} → ${esc(lastH.to)} · ${esc(lastH.title || '업무')} (${lastH.progress == null ? '미확인' : lastH.progress + '%'})`
      : '최근 인계 없음';
    return { stage: '', screen: `
      <div class="monwall" data-count="${chars.length}" role="group" aria-label="운영본부 비서 ${chars.length}인 모니터">
        <div class="monrow top">${top}</div>
        <div class="monrow bot">${bot}</div>
      </div>
      <div class="monbar2">
        <span class="mb-live"><i></i>LIVE</span>
        <b>실시간 인계</b><span class="mb-h">${hands.length}건 · ${hsum}</span>
        <span class="mb-sep"></span>
        <span class="mb-s">업무 <b>${cTotal}</b></span>
        <span class="mb-s" title="진행 중">진행 <b>${cRun}</b></span>
        <span class="mb-s" title="접수 대기">대기 <b>${cWait}</b></span>
        <span class="mb-s">완료 <b>${cDone}</b></span>${cFail ? `<span class="mb-s" title="실패·보류">실패 <b>${cFail}</b></span>` : ''}
        <span class="mb-right"><span class="mb-s">모니터를 누르면 그 비서에게 지시</span></span>
      </div>` };
  }

  if (key === 'club'){
    const collab = chars.filter(c => c.status === 'collab');
    return { stage: '', screen: `<div class="ivtag">${collab.map(c => `<span class="cpill" style="background:${c.silk};color:${c.silkFg || '#fff'}"><img src="${esc(portraitFile(c.key))}" alt="">${esc(c.name)}</span>`).join('') || '협업 중인 비서 없음'}</div>` };
  }
  return { stage: '', screen: '' };
}

function avatarColor(n){
  /* 명단에서 파생 — 7번째 비서(닷)가 늘어도 이 함수를 고치지 않는다.
     어두운 패널 위 글자색: 이름표 배경이 어두우면 이름표 글자색, 밝으면 primary. */
  const c = Object.values(HORSE_IDENTITY).find(x => x.name === n);
  if (c){
    const bg = (c.plate && c.plate.bg) || '';
    const m = /^#([0-9a-f]{6})$/i.exec(bg);
    if (m && c.plate && c.plate.fg){
      const v = parseInt(m[1], 16);
      const luma = (0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) / 255;
      return luma > 0.6 ? (c.primary || c.plate.fg) : c.plate.fg;
    }
    return c.primary;
  }
  return { '대표님': '#3a3f45' }[n] || '#57636b';
}
function hhmm(ms){
  if (!ms) return '';
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}


