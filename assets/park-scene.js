/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v11 실사풍 3D 공간 (오케스트레이터)
   - THREE.PBR + ACES 톤매핑 + PMREM 골든아워 환경광 + 소프트 섀도
   - 메인 항공 뷰 + 트랙사이드(경마장) + 시설 내부 3장면
   - 데이터/보안/연출 계약은 v10b 그대로 유지
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import {
  clamp, DEG, TAU, canvasTex, KFONT, textSprite, setTextureQuality
} from './park-art.js';
import { computeEnvironment, makeSkyDome, SkyEnvBaker, pajuHour } from './park-sky.js';
import { TRACK, SITES, buildMainWorld, lanePoint } from './park-world.js';
import { Racer, HandoffSeq, StandingFigure, loadHorseTemplate, instantiateHorse } from './park-actors.js';
import { buildInteriors } from './park-interiors.js';

const FACILITY_LABELS = {
  course: { name: '경마장', sub: '레이스코스' },
  stable: { name: '마구간', sub: 'STABLE' },
  hq: { name: '지시센터', sub: '운영본부' },
  club: { name: '협업센터', sub: '클럽하우스' }
};

export class ParkScene {
  constructor(canvas){
    this.canvas = canvas;
    this.isMobile = matchMedia('(max-width: 720px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
    this.clock = new THREE.Clock();
    this.frames = 0;
    this.racers = {};
    this.pickables = [];
    this.facilityHits = [];
    this.tween = null;
    this.follow = null;
    this.celebrations = [];
    this.tossFx = [];
    this.tossSeqs = [];
    this.dustPuffs = [];
    this.view = 'main';
    this.quality = this.isMobile ? 'mobile' : 'desktop';
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.motionScale = this.reducedMotion ? 2 : 1;
    this.ready = false;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.25 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    /* 모바일은 그림자 패스(draw call 2배)를 끄고 환경광·접지 그림자로 대신한다 */
    renderer.shadowMap.enabled = !this.isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.debug.checkShaderErrors = false;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.activeScene = this.scene;
    this.camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 3200);
    this.home = { pos: new THREE.Vector3(0, 176, 352), target: new THREE.Vector3(0, 0, 10) };
    this.camera.position.copy(this.home.pos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.home.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.6;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 560;
    this.controls.minPolarAngle = 8 * DEG;
    this.controls.maxPolarAngle = 79 * DEG;
    this.controls.screenSpacePanning = false;
    this.controls.touches = { ONE: THREE.ROTATE, TWO: THREE.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.updateFacilityLabels && this.updateFacilityLabels());
    this.controls.update();

    this.world = new THREE.Group();
    this.scene.add(this.world);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.fx = [];
    this.selected = null;
    this.setupInput();
    this.setupHud();
    this.resize();
  }

  /* ── 비동기 초기화: 말 GLB·환경맵·월드·내부 장면 ── */
  async init(){
    setTextureQuality(this.isMobile);
    this.envBaker = new SkyEnvBaker(this.renderer);
    this.buildLights();
    this.buildSky();
    this.refs = buildMainWorld({ isMobile: this.isMobile, makeHorse: () => this.staticHorse() });
    this.world.add(this.refs.world);
    this.flag = this.refs.flag;
    this.labels = this.refs.labels;
    this.facilityHits = this.refs.facilityHits;
    this.windowMats = this.refs.windowMats;
    this.floodlights = this.refs.floodlights;
    this.nightLights = this.refs.nightLights || [];
    this.trackSpots = this.refs.trackSpots || [];
    this.ground = this.refs.ground;
    this.trackSpots.forEach(sp => this.scene.add(sp, sp.target));
    this.buildWeather();

    this.horseTemplate = await loadHorseTemplate();

    /* 내부 장면 */
    /* 시설 내부는 첫 방문 때 만든다(지연 로딩) — 초기 로딩·모바일 메모리 절감 */
    this.interiorFactory = () => buildInteriors({
      envTex: this.scene.environment,
      horseTemplate: this.horseTemplate,
      chars: (this.pendingChars || []),
      getData: () => (this.dataHook ? this.dataHook() : { chars: [], tasks: [] })
    });
    this.interiors = null;

    this.statics = [];
    this.applyEnvironment({ hour: pajuHour(), temp: 8, cloud: 30 });
    this.ready = true;
    return this;
  }

  /* 내부 장면 지연 생성 */
  ensureInteriors(){
    if (this.interiors) return this.interiors;
    const factory = this.interiorFactory;
    if (!factory) return null;
    this.interiorFactory = null;
    this.interiors = factory();
    const env = this.scene.environment;
    if (env) Object.values(this.interiors).forEach(v => { v.scene.environment = env; });
    return this.interiors;
  }

  staticHorse(){
    const h = instantiateHorse(this.horseTemplate, { tint: ['#8a6a45', '#6b4a30', '#a8896a'][this.statics ? this.statics.length % 3 : 0], height: 2.25 });
    if (h && this.statics){
      const mixer = new THREE.AnimationMixer(h);
      const cm = {};
      (h.userData.clips || []).forEach(cl => { const n = String(cl.name || '').split('|').pop().toLowerCase(); if (!cm[n]) cm[n] = cl; });
      const cl = cm['idle'] || cm['walk'];
      if (cl){ const a = mixer.clipAction(cl); a.play(); a.time = Math.random() * 1.4; mixer.timeScale = 0.8; }
      this.statics.push({ group: h, mixer });
    }
    return h;
  }

  dataHook = null;
  setDataHook(fn){ this.dataHook = fn; }

  /* ── 조명 ── */
  buildLights(){
    this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x4b5a3a, 0.55);
    this.scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xfff0dd, 0.12);
    this.scene.add(this.amb);

    const sun = new THREE.DirectionalLight(0xffd2a2, 3.0);
    sun.position.set(-160, 150, 220);
    sun.castShadow = true;
    const d = this.isMobile ? 170 : 230;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
    sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 20; sun.shadow.camera.far = 900;
    sun.shadow.mapSize.set(this.isMobile ? 1024 : 2048, this.isMobile ? 1024 : 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    sun.target.position.set(0, 0, 0);
    this.scene.add(sun, sun.target);
    this.sun = sun;

    this.moon = new THREE.DirectionalLight(0x9fb6d8, 0.0);
    this.moon.position.set(140, 200, -120);
    this.scene.add(this.moon);
  }

  buildSky(){
    this.sky = makeSkyDome();
    this.scene.add(this.sky.mesh);
    this.skyUniforms = this.sky.uniforms;
    this.scene.fog = new THREE.FogExp2(0xC9B49A, 0.0016);
  }

  /* ── 비·눈 ── */
  buildWeather(){
    const n = this.isMobile ? 900 : 1700;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++){
      pos[i * 3] = (Math.random() - 0.5) * 340;
      pos[i * 3 + 1] = Math.random() * 140;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 340;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xcfe0ea, size: 0.5, transparent: true, opacity: 0.0, depthWrite: false, sizeAttenuation: true });
    this.rain = new THREE.Points(geo, mat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
    this.weather = { kind: 'clear', wet: 0 };
  }

  /* ── 날씨·시간: 실제 파주 태양·달 위치 기반 ──
     hour = KST 소수 시각(없으면 지정 phase 또는 지금). ?hour=2 로 재현 가능. */
  applyEnvironment({ phase = null, hour = null, code = 0, precip = 0, cloud = 30, temp = 8, now = new Date() } = {}){
    const E = computeEnvironment({ date: now, hour, phase, cloud, code, precip });
    this.phase = E.phase;
    this.timePhase = E.phase;
    this.env = E;

    /* 하늘 */
    const su = this.skyUniforms;
    su.topColor.value.copy(E.sky.top);
    su.horizonColor.value.copy(E.sky.hor);
    su.groundColor.value.copy(E.sky.ground);
    su.sunColor.value.copy(E.sun.color);
    su.moonColor.value.set(0xe6ecf7);
    su.sunDir.value.copy(E.sun.dir);
    su.moonDir.value.copy(E.moon.dir);
    su.haze.value = E.sky.haze;
    su.cloud.value = E.sky.cloud;
    su.sunI.value = E.sky.sunVis;
    su.starI.value = E.sky.star;
    su.moonI.value = E.sky.moonVis;
    su.moonPhase.value = E.moon.phase;
    su.moonWaxing.value = E.moon.waxing ? 1 : 0;
    su.night.value = E.nightness;
    su.time.value = performance.now() / 1000;

    /* 태양·달 방향광 */
    this.sun.position.copy(E.sun.dir).multiplyScalar(420);
    this.sun.color.copy(E.sun.color);
    this.sun.intensity = E.sun.intensity;
    this.sun.visible = E.sun.intensity > 0.01;
    this.moon.position.copy(E.moon.dir).multiplyScalar(380);
    this.moon.intensity = E.moon.intensity * 1.25;
    this.moon.color.set(0xaec4e2);
    this.hemi.intensity = E.hemi.intensity;
    this.hemi.color.copy(E.hemi.color);
    this.amb.intensity = E.amb.intensity;
    this.scene.fog.color.copy(E.fog.color);
    this.scene.fog.density = E.fog.density;
    this.renderer.toneMappingExposure = E.exposure;

    /* IBL — 같은 하늘을 환경맵으로 (0.25시간·구름 10% 단위로만 재베이크) */
    const hq = Math.round(E.hour * 4) / 4, cq = Math.round((cloud || 0) / 10) * 10;
    const key = `h${hq}_c${cq}_${E.weather.kind}_n${Math.round(E.nightness * 10)}`;
    if (!this._envKey || this._envKey !== key || !this.scene.environment){
      this._envKey = key;
      try{
        const env = this.envBaker.bake({
          __key: key,
          topColor: E.sky.top, horizonColor: E.sky.hor, groundColor: E.sky.ground,
          sunColor: E.sun.color, moonColor: new THREE.Color(0xe6ecf7),
          sunDir: E.sun.dir, moonDir: E.moon.dir, haze: E.sky.haze, cloud: E.sky.cloud,
          sunI: E.sky.sunVis, starI: E.sky.star, moonI: E.sky.moonVis,
          moonPhase: E.moon.phase, moonWaxing: E.moon.waxing ? 1 : 0, night: E.nightness, time: 0
        });
        this.scene.environment = env;
        this.scene.environmentIntensity = E.daylight * 0.9 + 0.18;
        if (this.interiors) Object.values(this.interiors).forEach(v => {
          v.scene.environment = env;
          v.scene.environmentIntensity = E.daylight * 0.7 + 0.3;
        });
      }catch(e){}
    }

    /* 야간 조명 점등 계수 (태양 고도 기준) */
    const L = E.lamps;
    (this.floodlights || []).forEach(f => {
      f.mat.emissiveIntensity = 0.1 + L * 3.4;
      f.mat.color.set(L > 0.15 ? 0xfff4d6 : 0xf6f0dc);
    });
    (this.trackSpots || []).forEach(sp => { sp.intensity = L * (this.isMobile ? 26000 : 42000); });
    (this.windowMats || []).forEach(({ mat, base }) => { mat.emissiveIntensity = base * (1 + L * 2.9); });
    (this.refs && this.refs.lamps || []).forEach(l => {
      if (l.material) l.material.emissiveIntensity = 0.5 + L * 3.2;
    });
    (this.nightLights || []).forEach(pl => { pl.intensity = (pl.userData.base || 20) * L; pl.visible = L > 0.03; });
    document.body.classList.toggle('is-night', L > 0.5);

    /* 비·눈 */
    const on = E.rain || E.snow;
    this.rain.visible = on;
    this.rain.material.opacity = E.snow ? 0.85 : 0.42;
    this.rain.material.size = E.snow ? 0.9 : 0.4;
    this.rain.material.color.set(E.snow ? 0xffffff : 0xc3d6e2);
    this.weather = { kind: E.weather.kind, wet: E.weather.wet, night: E.nightness > 0.5 };
    if (this.ground && this.ground.material){
      this.ground.material.roughness = E.weather.wet ? 0.6 : 0.95;
      this.ground.material.envMapIntensity = E.weather.wet ? 0.75 : 0.5;
    }
    this.envInfo = { code, temp, precip, cloud, phase: E.phase, hour: E.hour, sunAlt: E.sunAlt, moonAlt: E.moonAlt, lamps: L };
    this.updateHudWeather(temp, E.phase, code, E.rain, E.snow, cloud);
    return E;
  }

  /* ── HUD (브랜드·날짜·날씨·시설 라벨) ── */
  setupHud(){
    this.hudDate = document.getElementById('hudDate');
    this.hudWx = document.getElementById('hudWx');
    this.flabelsEl = document.getElementById('flabels');
    this.viewFade = document.getElementById('viewFade');
    this.labelEls = {};
    if (this.flabelsEl){
      this.flabelsEl.querySelectorAll('[data-facility]').forEach(el => {
        this.labelEls[el.dataset.facility] = el;
        el.addEventListener('click', e => {
          e.stopPropagation();
          if (this.onPick) this.onPick({ type: 'facility', key: el.dataset.facility });
        });
      });
    }
    const tick = () => {
      const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
      if (this.hudDate){
        const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
        this.hudDate.textContent = `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}(${wd}) ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
      setTimeout(tick, 20000);
    };
    tick();
    /* 드로어가 열리면 3D 화면 중심을 남은 영역으로 옮긴다 */
    if (typeof MutationObserver !== 'undefined'){
      this._drawerObs = new MutationObserver(() => this.fitViewOffset());
      this._drawerObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }

  updateHudWeather(temp, phase, code, rain, snow, cloud){
    if (!this.hudWx) return;
    let icon = '☀︎';
    const night = phase === 'night' || phase === 'dawn' || phase === 'dusk';
    if (snow) icon = '❄︎'; else if (rain) icon = '☂︎';
    else if ((cloud || 0) > 65) icon = night ? '☾' : '☁︎';
    else if (phase === 'night') icon = '☾';
    else if (phase === 'dawn' || phase === 'dusk') icon = '☾';
    const t = temp == null || isNaN(temp) ? '—' : Math.round(temp);
    this.hudWx.textContent = `${icon} 파주 ${t}°C`;
  }

  fitViewOffset(){
    const drawerOpen = document.body.classList.contains('has-drawer');
    const w = window.innerWidth, h = window.innerHeight;
    if (!drawerOpen || this.view !== 'main'){ this.camera.clearViewOffset(); this.camera.updateProjectionMatrix(); return; }
    if (w <= 720){
      /* 모바일 바텀시트: 화면 위쪽으로 */
      this.camera.setViewOffset(w, h, 0, Math.round(-h * 0.16), w, h);
    } else {
      this.camera.setViewOffset(w, h, Math.round(w * 0.145), 0, w, h);
    }
    this.camera.updateProjectionMatrix();
  }

  updateFacilityLabels(){
    if (!this.flabelsEl) return;
    const on = this.view === 'main' && !document.body.classList.contains('has-drawer') && !document.body.classList.contains('demo-hidden');
    this.flabelsEl.style.opacity = on ? '1' : '0';
    if (!on) return;
    const rect = this.canvas.getBoundingClientRect();
    const M = 8, GAP = 6;
    const placed = [];
    for (const [key, pos] of Object.entries(this.labels || {})){
      const el = this.labelEls[key];
      if (!el) continue;
      const v = pos.position.clone().project(this.camera);
      const x = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const y = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      const w = el.offsetWidth, h = el.offsetHeight, off = w / 2;
      /* 화면 밖으로 잘리지 않게 안쪽으로 당긴다 (기록실처럼 우측 끝에 붙은 라벨) */
      const cx = Math.min(Math.max(x, rect.left + off + M), rect.left + rect.width - off - M);
      const baseY = Math.min(Math.max(y - 18, rect.top + M), rect.top + rect.height - h - M);
      const overlaps = (lx, ly) => placed.some(p => lx < p.x + p.w + GAP && p.x < lx + w + GAP && ly < p.y + p.h + GAP && p.y < ly + h + GAP);
      /* 1차: 아래로 쌓기, 2차: 좌우로 밀기, 3차: 위로 쌓기 (135° 회전 겹침 대응) */
      const cands = [[0, 0], [0, h + GAP], [0, (h + GAP) * 2], [-(w + GAP) * 0.6, 0], [(w + GAP) * 0.6, 0],
        [-(w + GAP) * 0.6, h + GAP], [(w + GAP) * 0.6, h + GAP], [0, -(h + GAP)], [-(w + GAP) * 0.6, -(h + GAP)], [(w + GAP) * 0.6, -(h + GAP)]];
      let px0 = cx - off, py0 = baseY;
      for (const [dx, dy] of cands){
        const lx = Math.min(Math.max(cx + dx - off, rect.left + M), rect.left + rect.width - w - M);
        const ly = Math.min(Math.max(baseY + dy, rect.top + M), rect.top + rect.height - h - M);
        if (!overlaps(lx, ly)){ px0 = lx; py0 = ly; break; }
      }
      placed.push({ x: px0, y: py0, w, h });
      el.style.transform = `translate(${Math.round(px0)}px, ${Math.round(py0)}px)`;
      el.style.opacity = (v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15) ? '1' : '0';
    }
  }

  /* ── 캐릭터 ── */
  addCharacters(list, headUrls){
    this.pendingChars = list;
    list.forEach(c => {
      if (this.racers[c.key]) return;
      const r = new Racer(this, c, headUrls[c.key], this.horseTemplate);
      this.racers[c.key] = r;
      this.world.add(r.group);
      if (r.pick) this.pickables.push(r.pick);
    });
    if (!this.ceo && headUrls.ceo){
      this.ceo = new StandingFigure(this, { key: 'ceo', name: '대표님', headUrl: headUrls.ceo, x: SITES.hq.x - 3, z: SITES.hq.z + 13, y: 0, look: 0 });
      this.world.add(this.ceo.group);
      this.pickables.push(this.ceo.hit);
    }
  }

  applyStates(list){
    list.forEach(c => {
      const r = this.racers[c.key];
      if (r) r.setState(c, this);
    });
  }

  setSelected(key){
    this.selected = key || null;
    Object.values(this.racers).forEach(r => {
      r.selected = (r.key === key);
      if (r.selected){ r.tag.visible = true; }
    });
  }

  celebrate(key){
    const r = this.racers[key];
    return r ? r.startCelebration() : false;
  }

  facilityFraming(){
    const rect = this.canvas.getBoundingClientRect();
    const out = {};
    Object.entries(this.labels || {}).forEach(([k, lb]) => {
      const v = lb.position.clone().project(this.camera);
      out[k] = { x: +v.x.toFixed(3), y: +v.y.toFixed(3), inFrame: Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.98 && v.z < 1 };
    });
    return out;
  }

  /* ── 파티클 ── */
  spawnConfetti(pos, colors, n = 50){
    if (this.reducedMotion) return;
    const geom = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3), v = new Float32Array(n * 3), c = new Float32Array(n * 3);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++){
      p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
      const az = Math.random() * TAU, el = (30 + Math.random() * 30) * DEG;
      const sp = 1.2 + Math.random() * 1.2;
      v[i * 3] = Math.cos(az) * Math.cos(el) * sp;
      v[i * 3 + 1] = Math.sin(el) * sp;
      v[i * 3 + 2] = Math.sin(az) * Math.cos(el) * sp;
      col.set(colors[i % colors.length] || '#ffffff');
      c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
    }
    geom.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const mat = new THREE.PointsMaterial({ size: 0.3, vertexColors: true, transparent: true, opacity: 1, depthWrite: false });
    const pts = new THREE.Points(geom, mat);
    this.world.add(pts);
    this.fx.push({ pts, v, t: 0, dur: 2.0 });
  }

  updateFx(dt){
    for (let i = this.fx.length - 1; i >= 0; i--){
      const f = this.fx[i];
      f.t += dt;
      const arr = f.pts.geometry.attributes.position.array;
      for (let j = 0; j < arr.length; j += 3){
        f.v[j + 1] -= 4.6 * dt;
        arr[j] += f.v[j] * dt; arr[j + 1] += f.v[j + 1] * dt; arr[j + 2] += f.v[j + 2] * dt;
        f.v[j] *= 0.985; f.v[j + 2] *= 0.985;
      }
      f.pts.geometry.attributes.position.needsUpdate = true;
      f.pts.material.opacity = Math.max(0, 1 - Math.max(0, (f.t - 1.4) / 0.6));
      if (f.t >= f.dur){
        this.world.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); this.fx.splice(i, 1);
      }
    }
  }

  /* ── 말 발굽 먼지 (달리는 말 뒤) ── */
  initDust(){
    if (this._dustReady) return;
    this._dustReady = true;
    const tex = canvasTex(64, 64, (g, w, h) => {
      const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      rg.addColorStop(0, 'rgba(214,190,154,0.55)');
      rg.addColorStop(0.55, 'rgba(205,180,144,0.22)');
      rg.addColorStop(1, 'rgba(205,180,144,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    }, { repeat: [1, 1] });
    this._dustTex = tex;
    for (let i = 0; i < 70; i++){
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false; sp.userData.life = 0;
      this.world.add(sp); this.dustPuffs.push(sp);
    }
    this._dustIdx = 0; this._dustAcc = 0;
  }

  updateDust(dt){
    if (!this.dustPuffs) return;
    this._dustAcc = (this._dustAcc || 0) + dt;
    if (this._dustAcc > 0.13){
      this._dustAcc = 0;
      Object.values(this.racers).forEach(r => {
        const moving = r.mode === 'race' && Math.abs((r.targetProgress ?? 0) - (r.progress ?? 0)) > 0.001;
        if (!moving || !this.dustPuffs.length) return;
        const sp = this.dustPuffs[this._dustIdx++ % this.dustPuffs.length];
        sp.position.copy(r.group.position).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.35, (Math.random() - 0.5) * 1.4));
        sp.userData.life = 1.0; sp.visible = true;
        sp.scale.setScalar(1.6);
        sp.material.opacity = 0.5;
      });
    }
    this.dustPuffs.forEach(sp => {
      if (sp.userData.life <= 0) return;
      sp.userData.life -= dt;
      const k = 1 - sp.userData.life;
      sp.position.y += dt * 0.5;
      sp.scale.setScalar(1.6 + k * 3.4);
      sp.material.opacity = Math.max(0, 0.5 * (1 - k));
      if (sp.userData.life <= 0) sp.visible = false;
    });
  }

  /* ── 업무 토스 ── */
  racerByName(name){
    if (this.racers[name]) return this.racers[name];
    return Object.values(this.racers).find(r => r.cfg.name === name) || null;
  }

  playToss(rec){
    const from = this.racerByName(rec.from), to = this.racerByName(rec.to);
    if (!from || !to || from === to) return null;
    let sNow = null;
    if (rec.progress != null && isFinite(Number(rec.progress))) sNow = clamp(Number(rec.progress) / 100, 0, 1);
    if (sNow == null) sNow = clamp(from.targetProgress ?? from.progress ?? 0, 0, 1);
    const seq = new HandoffSeq(this, from, to, sNow, rec);
    this.tossSeqs.push(seq);
    return seq;
  }

  updateToss(dt){
    for (let i = this.tossSeqs.length - 1; i >= 0; i--){
      const s = this.tossSeqs[i];
      s.update(dt);
      if (s.done) this.tossSeqs.splice(i, 1);
    }
    for (let i = this.tossFx.length - 1; i >= 0; i--){
      const f = this.tossFx[i];
      f.t += dt;
      const kk = clamp(f.t / f.dur, 0, 1);
      f.ring.scale.setScalar(1 + kk * 6);
      f.ring.material.opacity = 0.85 * (1 - kk);
      if (kk >= 1){ this.world.remove(f.ring); f.ring.geometry.dispose(); f.ring.material.dispose(); this.tossFx.splice(i, 1); }
    }
  }

  /* ── 뷰 전환 (메인 / 트랙사이드 / 시설 내부) ── */
  viewPose(key){
    if (key === 'course'){
      /* 인필드 남쪽 낮은 앵글 → 동쪽 직선·결승선을 달리는 말 무리 */
      return { cam: new THREE.Vector3(8, 9, 30), target: new THREE.Vector3(42, 0.6, -34), fov: 58, max: 140, min: 2 };
    }
    const ints = key !== 'main' && key !== 'course' ? this.ensureInteriors() : this.interiors;
    if (ints && ints[key]){
      const v = this.interiors[key];
      return { cam: v.cam.pos.clone(), target: v.cam.target.clone(), fov: v.cam.fov || 52, max: 24, min: 1.2 };
    }
    return null;
  }

  setView(key, { instant = false } = {}){
    key = key === 'main' ? 'main' : key;
    if (key !== 'main' && !FACILITY_LABELS[key]) return;
    this.view = key;
    const pose = this.viewPose(key);
    const useInterior = key !== 'main' && key !== 'course' && this.interiors && this.interiors[key];
    this.activeScene = useInterior ? this.interiors[key].scene : this.scene;

    if (this.viewFade && !instant){
      this.viewFade.style.transition = 'none';
      this.viewFade.style.opacity = '1';
      void this.viewFade.offsetWidth;
      this.viewFade.style.transition = 'opacity .55s ease';
      this._fadeAt = performance.now();
      requestAnimationFrame(() => { if (this.viewFade) this.viewFade.style.opacity = '0'; });
      setTimeout(() => { if (this.viewFade) this.viewFade.style.opacity = '0'; }, 140);
    }

    if (key === 'main'){
      this.controls.enabled = true;
      this.controls.enablePan = true;
      this.controls.minDistance = 4;
      this.controls.maxDistance = Math.max(620, Math.round((this.home.pos.distanceTo(this.home.target)) * 1.4));
      this.controls.minPolarAngle = 8 * DEG;
      this.controls.maxPolarAngle = 79 * DEG;
      this.camera.fov = this.camera.aspect < 1 ? 62 : 34;
      this.tween = null;
      this.follow = null;
      this.pendingFollow = null;
      this.camera.position.copy(this.home.pos);
      this.controls.target.copy(this.home.target);
      this.camera.lookAt(this.controls.target);
      if (!instant) this.tweenTo(this.home.pos, this.home.target, 0.7);
    } else if (pose){
      this.controls.enabled = true;
      this.controls.enablePan = key !== 'course';
      this.controls.minDistance = pose.min;
      this.controls.maxDistance = Math.max(pose.max, 60);
      this.controls.minPolarAngle = key === 'course' ? 55 * DEG : 25 * DEG;
      this.controls.maxPolarAngle = 92 * DEG;
      this.camera.fov = pose.fov;
      this.camera.near = 0.2;
      this.tween = null;
      this.follow = null;
      this.pendingFollow = null;
      /* 살짝 멀리서 들어오는 달리(dolly) */
      const dir = pose.cam.clone().sub(pose.target).normalize();
      const start = pose.cam.clone().addScaledVector(dir, 2.6);
      this.camera.position.copy(instant ? pose.cam : start);
      this.controls.target.copy(pose.target);
      this.camera.lookAt(pose.target);
      if (!instant) this.tweenTo(pose.cam, pose.target, 1.05);
    }
    this.camera.updateProjectionMatrix();
    this.fitViewOffset();
    this.updateFacilityLabels();
  }

  facilityView(key){
    this.setView(key);
  }

  resetView(instant = false){
    this.follow = null;
    this.pendingFollow = null;
    if (this.view !== 'main'){ this.setView('main', { instant }); return; }
    if (instant){
      this.camera.position.copy(this.home.pos);
      this.controls.target.copy(this.home.target);
      this.controls.update();
      return;
    }
    this._homeTween = true;
    this.tweenTo(this.home.pos, this.home.target, 0.7);
  }

  tweenTo(pos, target, dur = 1.1){
    this.controls.enabled = false;
    this.tween = {
      t: 0, dur, startedAt: (typeof performance !== 'undefined' ? performance.now() : Date.now()),
      p0: this.camera.position.clone(), p1: pos.clone(),
      t0: this.controls.target.clone(), t1: target.clone()
    };
    this.follow = null;
  }

  charPose(r){
    const yaw = r.group.rotation.y;
    const base = r.group.position.clone();
    const local = new THREE.Vector3(6.5 * 0.7317, 2.4, 6.5 * 0.6816);
    const offset = local.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    return {
      pos: base.clone().add(offset),
      target: base.clone().setY(3.9 * (r.group.scale.y || 1.18)),
      /* follow 는 매 프레임 yaw 로 회전하므로 로컬 오프셋을 넘긴다(yaw 이중 회전 방지) */
      offset: local
    };
  }

  focusCharacter(key, { dur = null, funny = true } = {}){
    const r = this.racers[key];
    if (!r) return null;
    if (this.view !== 'main') this.setView('main', { instant: true });
    const pose = this.charPose(r);
    this.tweenTo(pose.pos, pose.target, dur != null ? dur : (this.reducedMotion ? 0.45 : 0.9));
    this.pendingFollow = { key, offset: pose.offset };
    if (this.onFocusArrive) this._focusArriveKey = key;
    this._focusFunny = funny ? key : null;
    return pose;
  }

  followCharacter(key){
    return this.focusCharacter(key, { dur: 0.9 });
  }

  updateCamera(dt){
    if (this.tween){
      const tw = this.tween;
      tw.t += dt;
      let k = clamp(tw.t / tw.dur, 0, 1);
      const wall = (performance.now() - (tw.startedAt || performance.now())) / 1000;
      if (wall > tw.dur * 3.5) k = 1;   /* 프레임이 느린 환경에서도 정해진 시간 뒤 도착 */
      k = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camera.position.lerpVectors(tw.p0, tw.p1, k);
      this.controls.target.lerpVectors(tw.t0, tw.t1, k);
      this.camera.lookAt(this.controls.target);
      if (k >= 1){
        this.tween = null;
        if (this._homeTween){
          this._homeTween = false;
          this.camera.position.copy(this.home.pos);
          this.controls.target.copy(this.home.target);
          this.camera.lookAt(this.controls.target);
        }
        this.controls.enabled = true;
        this.controls.update();
        if (this.pendingFollow){
          const pf = this.pendingFollow; this.pendingFollow = null;
          this.follow = { key: pf.key, offset: pf.offset };
          if (this._focusFunny && this.racers[this._focusFunny]){
            const r = this.racers[this._focusFunny];
            r.playFunny();
            if (this.onFocusArrive) this.onFocusArrive(this._focusFunny);
          } else if (this.onFocusArrive && this._focusArriveKey){
            this.onFocusArrive(this._focusArriveKey);
          }
          this._focusFunny = null; this._focusArriveKey = null;
        }
      }
      return;
    }
    if (this.pendingFollow){
      const pf = this.pendingFollow; this.pendingFollow = null;
      this.follow = { key: pf.key, offset: pf.offset };
    }
    if (this.follow && this.view === 'main'){
      const r = this.racers[this.follow.key];
      if (!r){ this.follow = null; return; }
      const yaw = r.group.rotation.y;
      const off = this.follow.offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const want = r.group.position.clone().add(off);
      want.y = Math.max(2.2, want.y);
      this.camera.position.lerp(want, 1 - Math.pow(0.02, dt));
      const tgt = r.group.position.clone().add(new THREE.Vector3(0, 3.9 * (r.group.scale.y || 1.18), 0));
      this.controls.target.lerp(tgt, 1 - Math.pow(0.02, dt));
      this.camera.lookAt(this.controls.target);
      return;
    }
    if (this.view === 'main'){
      const t = this.controls.target;
      const r = Math.hypot(t.x / 1.35, t.z);
      if (r > 150){ t.multiplyScalar(150 / r); }
      t.y = Math.max(0, Math.min(30, t.y));
    }
    if (this.view === 'course'){
      /* 트랙사이드: 선두 말 쪽으로 부드럽게 팬 */
      let best = null;
      Object.values(this.racers).forEach(r => {
        if (r.area !== 'track') return;
        if (!best || (r.progress ?? 0) > (best.progress ?? 0)) best = r;
      });
      if (best){
        const want = best.group.position.clone().setY(1.5);
        this.controls.target.lerp(want, 1 - Math.pow(0.25, dt));
        this.camera.lookAt(this.controls.target);
      }
      return;
    }
    this.controls.update();
  }

  /* ── 입력 ── */
  setupInput(){
    const el = this.canvas;
    let down = null;
    const posOf = e => {
      const r = el.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return { x: (p.clientX - r.left) / r.width * 2 - 1, y: -(p.clientY - r.top) / r.height * 2 + 1, cx: p.clientX, cy: p.clientY };
    };
    el.addEventListener('pointerdown', e => { down = { ...posOf(e), moved: 0 }; this._userMoved = true; });
    el.addEventListener('wheel', () => { this._userMoved = true; }, { passive: true });
    let hoverAt = 0;
    el.addEventListener('pointermove', e => {
      if (down) down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.cx, e.clientY - down.cy));
      if (down || performance.now() - hoverAt < 90) return;
      hoverAt = performance.now();
      const p = posOf(e);
      this.raycaster.setFromCamera({ x: p.x, y: p.y }, this.camera);
      const hits = this.raycaster.intersectObjects(this.activeScene === this.scene ? this.pickables : [], true);
      let key = null;
      if (hits.length){
        let o = hits[0].object;
        while (o && !o.userData.pick) o = o.parent;
        if (o && o.userData.pick && o.userData.pick.type === 'char') key = o.userData.pick.key;
      }
      Object.values(this.racers).forEach(r => { r.hover = (r.key === key); });
      el.style.cursor = key ? 'pointer' : 'grab';
    });
    el.addEventListener('pointerleave', () => { Object.values(this.racers).forEach(r => { r.hover = false; }); });
    el.addEventListener('pointerup', e => {
      if (!down) return;
      const d = down; down = null;
      if (d.moved > 8) return;
      this.pickAt(d.x, d.y);
    });
    el.addEventListener('pointercancel', () => { down = null; });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.view !== 'main' && !document.getElementById('drawer')?.hidden === false){ /* noop */ }
    });
  }

  pickAt(nx, ny){
    if (this.view !== 'main'){ if (this.onPick) this.onPick(null); return null; }
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    if (!hits.length){ if (this.onPick) this.onPick(null); return null; }
    let charPick = null, otherPick = null;
    for (const h of hits){
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (!o || !o.userData.pick) continue;
      if (o.userData.pick.type !== 'facility'){ charPick = o.userData.pick; break; }
      if (!otherPick) otherPick = o.userData.pick;
    }
    const pick = charPick || otherPick;
    if (!pick){ if (this.onPick) this.onPick(null); return null; }
    if (this.onPick) this.onPick(pick);
    return pick;
  }

  screenOf(kind, key){
    let v = null;
    if (kind === 'facility'){
      const f = this.facilityFootprint(key);
      v = new THREE.Vector3(f.x, key === 'course' ? 12 : 8, f.z);
    } else if (kind === 'char'){
      const r = this.racers[key];
      if (!r) return null;
      v = r.group.position.clone().add(new THREE.Vector3(0, 3, 0));
    } else if (kind === 'ceo'){
      v = this.ceo.group.position.clone().add(new THREE.Vector3(0, 2.5, 0));
    }
    if (!v) return null;
    v.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height, visible: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
  }

  facilityFootprint(key){
    if (key === 'stable') return { x: SITES.stable.x, z: SITES.stable.z + 4, w: 52, d: 26 };
    if (key === 'hq') return { x: SITES.hq.x, z: SITES.hq.z + 2, w: 40, d: 28 };
    if (key === 'club') return { x: SITES.club.x, z: SITES.club.z + 2, w: 46, d: 26 };
    return { x: 0, z: 0, w: 200, d: 124 };
  }

  /* ── 프레임 ──
     6개 시설의 바닥/지붕 모서리 + 이름표 앵커가 PC·모바일 모두 화면 안에
     들어오도록 카메라 거리·목표점을 계산한다(우측 기록실 잘림 방지). */
  facilityBoxes(){
    return [
      { key: 'stable', x: SITES.stable.x, z: SITES.stable.z, w: 52, d: 26, h: 14 },
      { key: 'hq', x: SITES.hq.x, z: SITES.hq.z, w: 38, d: 28, h: 17 },
      { key: 'club', x: SITES.club.x, z: SITES.club.z, w: 30, d: 46, h: 9 },
      { key: 'manage', x: SITES.manage.x, z: SITES.manage.z, w: 34, d: 24, h: 13 },
      { key: 'records', x: SITES.records.x, z: SITES.records.z, w: 28, d: 22, h: 12 },
      { key: 'course', x: 0, z: 0, w: 236, d: 152, h: 4 },
      { key: 'grandstand', x: SITES.grandstand.x, z: 0, w: 28, d: 118, h: 20 }
    ];
  }

  fitHome(){
    const rectW = window.innerWidth || 1440, rectH = window.innerHeight || 900;
    const boxes = this.facilityBoxes();
    const corners = [];
    boxes.forEach(b => {
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        corners.push(new THREE.Vector3(b.x + sx * b.w / 2, 0, b.z + sz * b.d / 2));
        corners.push(new THREE.Vector3(b.x + sx * b.w / 2, b.h, b.z + sz * b.d / 2));
      });
    });
    /* 이름표 앵커: 라벨 폭만큼 여유를 둔다 */
    const labelPts = [];
    Object.entries(this.labels || {}).forEach(([k, o]) => {
      const el = this.labelEls && this.labelEls[k];
      const hw = (el ? el.offsetWidth : 96) / 2 + 16;
      labelPts.push({ v: new THREE.Vector3(o.position.x, o.position.y, o.position.z), hw: 2 * hw / rectW });
    });
    /* 시설 무게중심 + 트랙 중심 */
    const cx = (SITES.stable.x + SITES.hq.x + SITES.club.x + SITES.manage.x + SITES.records.x) / 5;
    const cz = (SITES.stable.z + SITES.hq.z + SITES.club.z + SITES.manage.z + SITES.records.z) / 5;
    const target = new THREE.Vector3(cx * 0.55, 3, cz * 0.55);
    const portrait = this.camera.aspect < 1;
    const dir = new THREE.Vector3(-0.60, 0.40, 0.70).normalize();
    if (portrait) dir.set(-0.46, 0.76, 0.58).normalize();
    /* 모바일 세로는 가로 화각이 좁아 시설 폭이 한계 — 이름표는 화면 안으로
       클램프(updateFacilityLabels)되므로 시설 몸통이 들어오는 데 맞춘다. */
    this.camera.fov = portrait ? 62 : 34;
    this.camera.updateProjectionMatrix();
    const cam = this.camera;
    let d = portrait ? 220 : 260;
    const mxBase = portrait ? 0.97 : 0.94, myTop = 0.88, myBot = 0.93;
    for (let iter = 0; iter < 200; iter++){
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      let ok = true;
      for (const c of corners){
        const v = c.clone().project(cam);
        if (Math.abs(v.x) > mxBase || v.y > myTop || v.y < -myBot) { ok = false; break; }
      }
      if (ok && !portrait){
        for (const lp of labelPts){
          const v = lp.v.clone().project(cam);
          if (Math.abs(v.x) > 1 - lp.hw - 0.02 || v.y > myTop || v.y < -myBot) { ok = false; break; }
        }
      }
      if (ok) break;
      d *= 1.018;
    }
    this.home = { pos: target.clone().addScaledVector(dir, d), target: target.clone() };
    this._homeDist = Math.round(d);
    if (this.controls) this.controls.maxDistance = Math.max(760, Math.round(d * 1.4));
  }

  /* 6개 시설 전체가 화면 안인지 (검증용) */
  facilityBoxesInFrame(){
    const out = {};
    this.facilityBoxes().forEach(b => {
      if (b.key === 'course' || b.key === 'grandstand') return;
      let inside = true, worst = 0;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        [0, b.h].forEach(y => {
          const v = new THREE.Vector3(b.x + sx * b.w / 2, y, b.z + sz * b.d / 2).project(this.camera);
          worst = Math.max(worst, Math.abs(v.x), Math.abs(v.y));
          if (Math.abs(v.x) > 0.985 || Math.abs(v.y) > 0.985 || v.z > 1) inside = false;
        });
      });
      out[b.key] = { inside, worst: +worst.toFixed(3) };
    });
    return out;
  }

  resize(){
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fitHome();
    this.fitViewOffset();
    if (!this.follow && !this.tween && !this._userMoved && this.view === 'main'){
      this.camera.position.copy(this.home.pos);
      this.controls.target.copy(this.home.target);
      this.controls.update();
    }
  }

  updateWeatherParticles(dt){
    if (!this.rain.visible) return;
    const arr = this.rain.geometry.attributes.position.array;
    const snow = this.weather.kind === 'snow';
    const fall = snow ? 3.2 : 26;
    const drift = snow ? 1.6 : 1.2;
    const cx = this.camera.position.x, cz = this.camera.position.z;
    for (let i = 0; i < arr.length; i += 3){
      arr[i + 1] -= fall * dt;
      arr[i] += Math.sin((performance.now() / 900) + i) * drift * dt;
      if (arr[i + 1] < -2){
        arr[i + 1] = 90 + Math.random() * 30;
        arr[i] = cx + (Math.random() - 0.5) * 320;
        arr[i + 2] = cz + (Math.random() - 0.5) * 320;
      }
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  tick(){
    const now = performance.now();
    const rawDt = this._lastTick ? Math.min(0.3, (now - this._lastTick) / 1000) : 0.016;
    this._lastTick = now;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.updateCamera(rawDt);
    Object.values(this.racers).forEach(r => r.update(dt, this));
    if (this.ceo) this.ceo.update(dt);
    if (this.statics) this.statics.forEach(s => s.mixer && s.mixer.update(dt));
    this.updateWeatherParticles(dt);
    this.updateToss(dt);
    this.updateFx(dt);
    this.initDust();
    this.updateDust(dt);
    if (this.flag) this.flag.rotation.y = Math.sin(performance.now() / 1400) * 0.12;
    if (this.skyUniforms) this.skyUniforms.time.value = now / 1000;
    if (this.refs && this.refs.update) {
      const horses = Object.values(this.racers).map(r => ({ name: r.cfg.name, no: r.no, progress: Math.round((r.progress ?? 0) * 100), color: r.cfg.primary || r.cfg.silk }));
      this.refs.update(dt, now / 1000, horses);
    }
    if (this.interiors){
      const v = this.interiors[this.view];
      if (v && v.update) v.update(dt);
    }
    /* 시설 라벨(HTML) 위치 갱신 */
    if (this.viewFade && this._fadeAt && now - this._fadeAt > 1000 && this.viewFade.style.opacity !== '0'){
      this.viewFade.style.opacity = '0';
    }
    this.updateFacilityLabels();
    this.renderer.render(this.activeScene || this.scene, this.camera);
    this.frames++;
  }

  simulate(seconds){
    const dt = 1 / 60;
    const n = Math.min(7200, Math.round(seconds / dt));
    for (let i = 0; i < n; i++){
      this.updateCamera(dt);
      Object.values(this.racers).forEach(r => r.update(dt, this));
      if (this.ceo) this.ceo.update(dt);
      if (this.statics) this.statics.forEach(s => s.mixer && s.mixer.update(dt));
      this.updateToss(dt);
      this.updateFx(dt);
    }
  }

  start(){
    if (this._started) return;
    this._started = true;
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      this.tick();
    };
    loop();
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
  }

  getState(){
    return {
      frames: this.frames,
      view: this.view,
      camera: this.camera.position.toArray().map(v => +v.toFixed(2)),
      target: this.controls.target.toArray().map(v => +v.toFixed(2)),
      distance: +this.camera.position.distanceTo(this.controls.target).toFixed(2),
      reducedMotion: this.reducedMotion,
      home: { d: +this.home.pos.distanceTo(this.home.target).toFixed(1), max: this.controls.maxDistance, min: this.controls.minDistance },
      racers: Object.fromEntries(Object.entries(this.racers).map(([k, r]) => [k, { area: r.area, mode: r.mode, progress: +(r.progress ?? 0).toFixed(3), targetProgress: +(r.targetProgress ?? 0).toFixed(3), status: r.data ? r.data.status : '', pos: r.group.position.toArray().map(v => +v.toFixed(1)), tag: !!r.tag.visible, hold: !!r.handoffHold, glb: !!r.hasGlb }])),
      toss: this.tossSeqs.map(s => ({ stage: s.stage, t: Math.round(s.t), from: s.from.key, to: s.to.key, sNow: +s.sNow.toFixed(3), baton: !!s.baton, branched: !!s.branched })),
      celebrate: Object.fromEntries(Object.entries(this.racers).filter(([, r]) => r.celebrateT != null)
        .map(([k, r]) => [k, { t: +r.celebrateT.toFixed(2), rear: +(r.rearAngle || 0).toFixed(3), dust: !!r._dust, arm: +(r.riderArm || 0).toFixed(2), pinned: !!r.celPinned, area: r.area }])),
      funny: Object.fromEntries(Object.entries(this.racers).filter(([, r]) => r.funny)
        .map(([k, r]) => [k, { t: +r.funny.t.toFixed(2), k: +(r.funnyK || 0).toFixed(2) }])),
      renderer: { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles },
      phase: this.timePhase,
      weather: this.weather,
      scene: this.activeScene === this.scene ? 'main' : 'interior'
    };
  }
}
