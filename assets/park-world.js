/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v11 메인 항공 뷰 (실사풍)
   트랙·그랜드스탠드·마구간·지시센터·협업센터 + 도로·수목·연못·조명
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import {
  TAU, DEG, clamp, pbrMat, GLASS, METAL, WOOD, LEATHER,
  makeTerrain, makeMountains, makeTreeGeometry, makeShrubGeometry,
  makeFlowerbed, makeFence, makeLedScreen, ellipsePoints, surface, canvasTex, textSprite,
  interiorGlowTex, KFONT, mergeStatic, BUSH_MAT
} from './park-art.js';

/* ── 트랙 기하 (기수 주행 좌표의 원본) ── */
export const TRACK = {
  a: 100, b: 62,
  innerA: 72, innerB: 44.64,
  sandOuterA: 96.5, sandOuterB: 59.83,
  startDeg: 200,
  finishDeg: 0,
  laneA: [76.6, 80.5, 84.4, 88.3, 92.2, 96.1]
};
const laneB = a => a * (TRACK.b / TRACK.a);
export const lanePoint = (i, p, lift = 0, off = 0) => {
  const a = (TRACK.laneA[i] ?? TRACK.laneA[0]) + off;
  const b = laneB(a);
  const deg = TRACK.startDeg + 160 * clamp(p, 0, 1);
  const th = deg * DEG;
  return new THREE.Vector3(a * Math.cos(th), lift, b * Math.sin(th));
};
export const laneTangent = (i, p) => {
  const a = TRACK.laneA[i] ?? TRACK.laneA[0];
  const b = laneB(a);
  const th = (TRACK.startDeg + 160 * clamp(p, 0, 1)) * DEG;
  return new THREE.Vector3(-a * Math.sin(th), 0, b * Math.cos(th)).normalize();
};

/* ── 시설 좌표 ── */
export const SITES = {
  stable:     { x: -62, z: 96,  frontZ: 107, labelY: 16.5, rot: Math.PI },
  hq:         { x: -86, z: -74, frontZ: -62, labelY: 18.5, rot: 0 },
  club:       { x: -104, z: 38, frontZ: 38,  labelY: 13.5, rot: -Math.PI / 2 },
  manage:     { x: 68,  z: 84,  frontZ: 76,  labelY: 12.5, rot: 0 },
  records:    { x: 104, z: 122, frontZ: 112, labelY: 11.5, rot: 0 },
  grandstand: { x: 108, z: 2 }
};
export const STABLE_SPOTS = [-80, -73.2, -66.4, -59.6, -52.8, -46];
export const CLUB_SPOTS = [-110, -106, -102, -98, -94, -90];

const WARM = () => new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffbb66, emissiveIntensity: 0.55, roughness: 0.4 });

function box(w, h, d, mat, x = 0, y = 0, z = 0, shadow = true){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}

/* ── 잔디/모래/도로 링 ── */
function ringGeometry(a1, b1, a0, b0){
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, a1, b1, 0, TAU, false, 0);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, a0, b0, 0, TAU, true, 0);
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape, 180);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function buildMainWorld({ isMobile = false, makeHorse = null } = {}){
  const world = new THREE.Group();
  const refs = { world, labels: {}, facilityHits: [], windowMats: [], floodlights: [], lamps: [], nightLights: [] };

  /* ── 지형 ── */
  const terrainMat = pbrMat('grass', { repeat: [420, 420], bumpScale: 0.35, vertexColors: true });
  const terrain = new THREE.Mesh(makeTerrain({ size: 1750, seg: isMobile ? 80 : 130, flatR: 175 }), terrainMat);
  terrain.receiveShadow = true;
  terrain.name = 'ground';
  world.add(terrain); refs.ground = terrain;

  /* 원경 산맥 2겹 */
  const m1 = makeMountains({ radius: 820, height: 30, color: 0x5b6a52, seed: 4 });
  const m2 = makeMountains({ radius: 1120, height: 48, color: 0x697660, seed: 9 });
  const m3 = makeMountains({ radius: 1450, height: 72, color: 0x7d8870, seed: 14 });
  m1.position.y = -14; m2.position.y = -18; m3.position.y = -22;
  world.add(m1, m2, m3);

  /* ── 트랙 ── */
  const infield = new THREE.Mesh(new THREE.CircleGeometry(1, 120), pbrMat('turf', { repeat: [0.09, 0.09], bumpScale: 0.25 }));
  infield.scale.set(TRACK.innerA + 0.4, TRACK.innerB + 0.3, 1);
  infield.rotation.x = -Math.PI / 2; infield.position.y = 0.05; infield.receiveShadow = true;
  world.add(infield);

  const sand = new THREE.Mesh(ringGeometry(TRACK.sandOuterA, TRACK.sandOuterB, TRACK.innerA - 0.6, TRACK.innerB - 0.4),
    pbrMat('sand', { repeat: [0.16, 0.16], bumpScale: 0.55 }));
  sand.position.y = 0.08; sand.receiveShadow = true;
  world.add(sand);
  const outfield = new THREE.Mesh(ringGeometry(TRACK.a + 26, (TRACK.a + 26) * TRACK.b / TRACK.a, TRACK.sandOuterA, TRACK.sandOuterB),
    pbrMat('turf', { repeat: [0.09, 0.09], bumpScale: 0.3 }));
  outfield.position.y = 0.06; outfield.receiveShadow = true;
  world.add(outfield);

  /* 레인 라인 */
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.7, transparent: true, opacity: 0.28 });
  [TRACK.innerA + 0.4, TRACK.sandOuterA - 0.6].forEach(a => {
    const b = a * TRACK.b / TRACK.a;
    const g = new THREE.Mesh(new THREE.RingGeometry(0.967, 1, 160), lineMat);
    g.rotation.x = -Math.PI / 2; g.scale.set(a, b, 1); g.position.y = 0.1;
    world.add(g);
  });

  /* 흰 펜스 (안/바깥) */
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf7f4ea, roughness: 0.38, metalness: 0.02, envMapIntensity: 0.9 });
  const innerPts = ellipsePoints(TRACK.innerA - 1.1, (TRACK.innerA - 1.1) * TRACK.b / TRACK.a, 0, 360, 6);
  const outerPts = ellipsePoints(TRACK.sandOuterA + 1.0, (TRACK.sandOuterA + 1.0) * TRACK.b / TRACK.a, 0, 360, 6);
  world.add(makeFence(innerPts, { height: 1.35, rail: 2, mat: fenceMat, postGap: 3.2 }));
  world.add(makeFence(outerPts, { height: 1.35, rail: 2, mat: fenceMat, postGap: 3.2 }));

  /* 결승선 */
  const finishTex = canvasTex(512, 64, (g, w, h) => {
    const n = 24;
    for (let x = 0; x < n; x++) for (let y = 0; y < 2; y++){
      g.fillStyle = (x + y) % 2 ? '#20242a' : '#f7f4ec';
      g.fillRect(x * w / n, y * h / 2, w / n, h / 2);
    }
  }, { repeat: [1, 1] });
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(TRACK.sandOuterA - TRACK.innerA, 3.2),
    new THREE.MeshStandardMaterial({ map: finishTex, roughness: 0.8 }));
  finish.rotation.x = -Math.PI / 2;
  finish.position.set((TRACK.sandOuterA + TRACK.innerA) / 2, 0.12, 0);
  world.add(finish);

  /* 출발 게이트 */
  const gate = new THREE.Group();
  const thS = TRACK.startDeg * DEG;
  gate.position.set(Math.cos(thS) * 88, 0, Math.sin(thS) * 54.5);
  gate.rotation.y = Math.atan2(-Math.sin(thS) * TRACK.b, -Math.cos(thS) * TRACK.a) + Math.PI / 2;
  const steel = METAL(0x9aa3a8, 0.38);
  const dark = new THREE.MeshStandardMaterial({ color: 0x232a30, roughness: 0.5, metalness: 0.4 });
  for (let i = 0; i < 7; i++){
    const x = -13.2 + i * 4.4;
    const post = box(0.3, 4.6, 0.3, steel, x, 2.3, 0); gate.add(post);
  }
  const beam = box(30, 0.55, 0.6, dark, 0, 4.9, 0); gate.add(beam);
  const banner = textSprite('START', { w: 512, h: 128, bg: 'rgba(18,24,28,0.92)', color: '#f6f1e6', font: 62, letterspace: 8, radius: 10 });
  banner.scale.set(8, 2, 1); banner.position.set(0, 6.1, 0); gate.add(banner);
  world.add(gate);

  /* ── 인필드: 연못·섬·정원 ── */
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1f4a52, roughness: 0.07, metalness: 0.2, envMapIntensity: 0.55
  });
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 80), waterMat);
  pond.scale.set(24, 12, 1); pond.rotation.x = -Math.PI / 2; pond.position.set(18, 0.16, -8);
  world.add(pond);
  const pondRim = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.1, 80), pbrMat('stone', { repeat: [4, 1] }));
  pondRim.scale.set(24, 12, 1); pondRim.rotation.x = -Math.PI / 2; pondRim.position.set(18, 0.12, -8);
  world.add(pondRim);
  const island = new THREE.Mesh(new THREE.CircleGeometry(1, 40), pbrMat('turf', { repeat: [2, 2] }));
  island.scale.set(5.5, 3.2, 1); island.rotation.x = -Math.PI / 2; island.position.set(20, 0.18, -9);
  world.add(island);
  const islandTree = new THREE.Mesh(makeTreeGeometry({ seed: 12, height: 7, spread: 2.6 }), treeMat());
  islandTree.position.set(20, 0.2, -9); islandTree.castShadow = true; world.add(islandTree);

  /* 인필드 정원 — 화단·관목 */
  const shrubGeo = makeShrubGeometry(5);
  const shrubMat = BUSH_MAT();
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 60);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  let si = 0;
  for (let i = 0; i < 60; i++){
    const a = (i / 60) * TAU;
    const r = 0.62 + (i % 4) * 0.06;
    const x = Math.cos(a) * TRACK.innerA * r, z = Math.sin(a) * TRACK.innerB * r;
    if (Math.abs(x - 18) < 26 && Math.abs(z + 8) < 15) continue;
    m4.compose(new THREE.Vector3(x, 0.1, z), q, new THREE.Vector3(1.1, 1, 1.1));
    shrubs.setMatrixAt(si++, m4);
  }
  shrubs.count = si; shrubs.castShadow = true; world.add(shrubs);

  /* ── 그랜드스탠드 ── */
  world.add(mergeStatic(buildGrandstand(refs)));

  /* ── 시설 5동 ── */
  world.add(mergeStatic(buildStable(refs, makeHorse)));
  world.add(mergeStatic(buildHQ(refs)));
  world.add(mergeStatic(buildClub(refs)));
  world.add(mergeStatic(buildCivic(refs, {
    key: 'manage', x: SITES.manage.x, z: SITES.manage.z, w: 32, d: 20, name: '관리센터', kind: 'office'
  })));
  world.add(mergeStatic(buildCivic(refs, {
    key: 'records', x: SITES.records.x, z: SITES.records.z, w: 25, d: 17, name: '기록실', kind: 'archive'
  })));

  /* ── 도로 ── */
  world.add(buildRoads());

  /* ── 트랙 연출물(우승 서클·거리 표지·스폰서 보드·프레스 박스) ── */
  world.add(buildTrackDressing(refs));

  /* ── 수목 ── */
  buildTrees(world, isMobile);

  /* ── 조명탑·가로등 ── */
  buildFloodlights(refs);
  buildStreetLamps(refs, isMobile);

  /* ── 이름표 앵커(3D 위치만; 화면 표시는 DOM) ── */
  const labelDefs = [
    ['course', 46, 34, -22],
    ['stable', SITES.stable.x, SITES.stable.labelY, SITES.stable.z],
    ['hq', SITES.hq.x, SITES.hq.labelY, SITES.hq.z + 2],
    ['club', SITES.club.x, SITES.club.labelY, SITES.club.z + 2],
    ['manage', SITES.manage.x, SITES.manage.labelY, SITES.manage.z],
    ['records', SITES.records.x, SITES.records.labelY, SITES.records.z]
  ];
  labelDefs.forEach(([key, x, y, z]) => {
    const o = new THREE.Object3D(); o.position.set(x, y, z); world.add(o);
    refs.labels[key] = o;
  });

  /* 시설 클릭 영역 */
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const addHit = (key, x, z, w, d, h = 12) => {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitMat);
    hit.position.set(x, h / 2, z); hit.userData.pick = { type: 'facility', key };
    world.add(hit); refs.facilityHits.push(hit);
  };
  addHit('stable', SITES.stable.x, SITES.stable.z, 50, 24);
  addHit('hq', SITES.hq.x, SITES.hq.z, 42, 28);
  addHit('club', SITES.club.x, SITES.club.z, 22, 48);
  addHit('manage', SITES.manage.x, SITES.manage.z, 34, 24);
  addHit('records', SITES.records.x, SITES.records.z, 32, 22);
  addHit('course', 40, -10, 250, 150, 6);

  /* LED 전광판 캔버스 */
  refs.led = makeLedScreen();
  const ledPanel = new THREE.Mesh(new THREE.PlaneGeometry(22, 11),
    new THREE.MeshBasicMaterial({ map: refs.led.tex, toneMapped: false }));
  ledPanel.position.set(SITES.grandstand.x + 8, 17.5, -44);
  ledPanel.rotation.y = -Math.PI / 2 - 0.12;
  world.add(ledPanel);
  const ledFrame = box(1.2, 12.6, 24, new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.5, metalness: 0.6 }),
    SITES.grandstand.x + 9.2, 17.5, -44);
  world.add(ledFrame);

  /* ── 월드 전체 재질 병합 (draw call 절감) ──
     지면·깃발처럼 참조/애니메이션이 필요한 메시는 제외 */
  [refs.ground, refs.flag].forEach(o => { if (o) o.userData.noMerge = true; });
  mergeStatic(world);

  let ledT = 0;
  refs.update = (dt, t, horses = []) => {
    ledT += dt;
    if (ledT > 0.18){ ledT = 0; refs.led.draw(t, horses); }
    if (refs.windowMats) { /* emissive kept */ }
  };

  return refs;
}

function treeMat(){
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.45 });
}

/* ── 트랙 연출물 ── */
function buildTrackDressing(refs){
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf3eee2, roughness: 0.55 });
  const steel = METAL(0x9aa1a6, 0.35);
  const dark = new THREE.MeshStandardMaterial({ color: 0x262c31, roughness: 0.55, metalness: 0.35 });

  /* 우승 서클 (인필드·결승선 안쪽) */
  const wc = new THREE.Group();
  wc.position.set(-28, 0, 14);
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.4, 7.2, 40), pbrMat('sand', { repeat: [6, 6] }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.11; wc.add(ring);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(6.4, 40), pbrMat('sand', { repeat: [5, 5] }));
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.1; wc.add(inner);
  /* 시상대 */
  [[-1.6, 1.0], [0, 1.5], [1.6, 0.7]].forEach(([dx, h]) => {
    wc.add(box(1.4, h, 1.2, new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.6 }), dx, h / 2 + 0.1, -2.2));
    const num = textSprite(String(h > 1.2 ? 1 : h > 0.8 ? 2 : 3), { w: 96, h: 96, bg: 'none', color: '#5c5a54', font: 64 });
    num.scale.set(0.7, 0.7, 1); num.position.set(dx, h * 0.55, -1.57); wc.add(num);
  });
  /* 우승 표지 아치 */
  [-4.4, 4.4].forEach(sx => wc.add(box(0.24, 4.2, 0.24, steel, sx, 2.1, -5.6)));
  wc.add(box(9.2, 0.4, 0.3, steel, 0, 4.2, -5.6));
  const wsign = textSprite('WINNER\u2019S CIRCLE', { w: 1024, h: 128, bg: 'rgba(20,26,30,0.9)', color: '#f2ead8', font: 54, letterspace: 8, radius: 8 });
  wsign.scale.set(8.4, 1.05, 1); wsign.position.set(0, 4.2, -5.4); wc.add(wsign);
  /* 꽃 화단 */
  for (const [fx, fz] of [[-7.4, 2], [7.4, 2], [-7.4, -3], [7.4, -3]]){
    const fb = makeFlowerbed(2.4, 1.4, Math.round(fx + fz + 20));
    fb.position.set(fx, 0.1, fz); wc.add(fb);
  }
  g.add(wc);

  /* 거리 표지 (100·200·400m) */
  [0.18, 0.42, 0.72].forEach((p, i) => {
    const a = (TRACK.startDeg + 160 * p) * DEG;
    const px = TRACK.innerA * 1.02 * Math.cos(a), pz = TRACK.innerB * 1.02 * Math.sin(a);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.7, 8), white);
    post.position.set(px, 0.85, pz); g.add(post);
    const sign = textSprite((i + 1) * 100 + 'm', { w: 192, h: 96, bg: 'rgba(245,242,234,0.94)', color: '#2b3034', font: 54, radius: 8 });
    sign.scale.set(1.7, 0.85, 1); sign.position.set(px, 1.95, pz); g.add(sign);
  });

  /* 스폰서 보드 (남쪽 외곽 펜스) */
  const boardCols = [0x1e6b58, 0x2f4d6e, 0x8a5a2e, 0x5c3a5e];
  for (let i = 0; i < 10; i++){
    const a = (250 + i * 8) * DEG;
    const px = (TRACK.sandOuterA + 4.2) * Math.cos(a), pz = (TRACK.sandOuterA + 4.2) * Math.sin(a) * (TRACK.b / TRACK.a);
    const b = box(5.2, 1.5, 0.16, new THREE.MeshStandardMaterial({ color: boardCols[i % boardCols.length], roughness: 0.6 }), px, 1.55, pz);
    b.rotation.y = -a + Math.PI / 2; g.add(b);
    const legs = box(0.1, 1.6, 0.1, steel, px, 0.8, pz); legs.rotation.y = -a; g.add(legs);
  }

  /* 프레스/VIP 박스 (그랜드스탠드 옥상) */
  const pb = new THREE.Group();
  pb.position.set(SITES.grandstand.x + 2, 17.2, 12);
  pb.add(box(7, 2.6, 16, GLASS(0xa9c4d0, 0.3), 0, 1.3, 0));
  pb.add(box(7.4, 0.3, 16.4, new THREE.MeshStandardMaterial({ color: 0x8f9498, roughness: 0.4, metalness: 0.5 }), 0, 2.7, 0));
  const pbWarm = box(6.6, 1.6, 0.14, new THREE.MeshStandardMaterial({ color: 0xffe2b4, emissive: 0xffb877, emissiveIntensity: 0.6, roughness: 0.4 }), 0, 1.2, -8.0);
  pb.add(pbWarm); refs.windowMats.push({ mat: pbWarm.material, base: 0.6 });
  const pbSign = textSprite('PRESS', { w: 384, h: 96, bg: 'none', color: '#e8e2d2', font: 54, letterspace: 8 });
  pbSign.scale.set(3.2, 0.8, 1); pbSign.position.set(0, 2.0, -8.1); pb.add(pbSign);
  g.add(pb);
  return g;
}

/* ── 그랜드스탠드 (동쪽, 트랙을 향해) ── */
function buildGrandstand(refs){
  const g = new THREE.Group();
  const { x, z } = SITES.grandstand;
  g.position.set(x, 0, z);
  g.rotation.y = -Math.PI / 2;               /* -x(트랙)을 향한다 */
  const concrete = pbrMat('concrete', { repeat: [6, 2] });
  const stone = pbrMat('stone', { repeat: [10, 1] });
  const glass = GLASS(0xa8c4cf, 0.34);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9AA0A4, roughness: 0.34, metalness: 0.55, envMapIntensity: 0.5 });
  const steel = METAL(0xb9c0c4, 0.3);

  /* 계단식 관람석 — 뒤로 올라간다 */
  const rows = 9, len = 120;
  for (let s = 0; s < rows; s++){
    const depth = 2.4;
    const h = 1.0 + s * 0.78;
    const step = box(depth, h, len, concrete, 2.2 + s * depth, h / 2, 0);
    g.add(step);
    /* 좌석 */
    const seat = box(depth * 0.62, 0.16, len * 0.97, new THREE.MeshStandardMaterial({ color: 0x34414a, roughness: 0.8 }),
      2.2 + s * depth - 0.2, h + 0.08, 0);
    g.add(seat);
  }
  /* 관중 */
  const crowdGeo = new THREE.CapsuleGeometry(0.25, 0.42, 3, 6);
  const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, rows * 30);
  const mm = new THREE.Matrix4();
  const cols = [0x8f4a3d, 0x36536e, 0x6a6757, 0x9c7b4c, 0x46614b, 0x6f4459, 0xb9a98d, 0x2f3a42, 0xd9d2c2];
  let n = 0, seed = 19;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let s = 0; s < rows; s++){
    for (let i = 0; i < 30; i++){
      if (rnd() < 0.16) continue;
      const zz = -len / 2 + 1.4 + i * (len - 2.8) / 29 + (rnd() - 0.5) * 0.5;
      mm.makeTranslation(2.2 + s * 2.4 - 0.1, 1.0 + s * 0.78 + 0.42, zz);
      crowd.setMatrixAt(n, mm);
      crowd.setColorAt(n, new THREE.Color(cols[(rnd() * cols.length) | 0]));
      n++;
    }
  }
  crowd.count = n; crowd.castShadow = true; g.add(crowd);

  /* 뒷벽·기둥·지붕 */
  g.add(box(2, 15, len, stone, 2.2 + rows * 2.4 + 0.6, 7.5, 0));
  for (let i = 0; i < 7; i++){
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 14, 10), steel);
    col.position.set(2.0 + i * 0.3, 7, -len / 2 + 4 + i * (len - 8) / 6);
    col.castShadow = true; g.add(col);
  }
  /* 앞 유리 난간 */
  const balustrade = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.6), GLASS(0xbcd6dd, 0.28));
  balustrade.rotation.y = Math.PI / 2;
  balustrade.position.set(-0.6, 1.0 + 0.2, 0);
  g.add(balustrade);
  const railTop = box(0.16, 0.1, len, steel, -0.6, 1.9, 0);
  g.add(railTop);

  /* 캔틸레버 지붕 + 트러스 */
  const roof = box(26, 0.6, len + 8, roofMat, 6.5, 16.4, 0);
  roof.rotation.z = 0.05; roof.castShadow = true; g.add(roof);
  const fascia = box(0.35, 1.4, len + 8, new THREE.MeshStandardMaterial({ color: 0xd9d5ca, roughness: 0.5 }), -6.2, 15.9, 0);
  g.add(fascia);
  for (let i = 0; i < 9; i++){
    const truss = new THREE.Group();
    const zz = -len / 2 + i * len / 8;
    for (let k = 0; k < 7; k++){
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, Math.hypot(2.6, 0.4)), steel);
      bar.position.set(-4.8 + k * 3.6, 15.9 + Math.sin(k / 6 * Math.PI) * 0.25, zz);
      bar.rotation.z = (k % 2 ? 1 : -1) * 0.35;
      truss.add(bar);
    }
    g.add(truss);
  }
  /* 기둥으로 받친 앞 차양 */
  for (let i = 0; i < 5; i++){
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 15.8, 8), steel);
    col.position.set(-6.0, 7.9, -len / 2 + 8 + i * (len - 16) / 4);
    col.castShadow = true; g.add(col);
  }

  /* 1층 로비 유리 */
  const lobby = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.9, 4.2), GLASS(0x9fb9c4, 0.3));
  lobby.rotation.y = Math.PI / 2;
  lobby.position.set(-1.2, 2.2, 0);
  g.add(lobby);
  for (let i = 0; i < 13; i++){
    const mull = box(0.12, 4.2, 0.12, METAL(0x6c747a, 0.4), -1.1, 2.2, -len * 0.45 + i * len * 0.9 / 12);
    g.add(mull);
  }
  const warm = new THREE.MeshStandardMaterial({ color: 0xffe0ad, emissive: 0xffbd70, emissiveIntensity: 0.7, roughness: 0.4 });
  const lit = new THREE.PlaneGeometry(len * 0.8, 3.2);
  const litMesh = new THREE.Mesh(lit, warm);
  litMesh.rotation.y = Math.PI / 2;
  litMesh.position.set(-2.4, 2.3, 0);
  g.add(litMesh);
  refs.windowMats.push({ mat: warm, base: 0.7 });

  return g;
}

/* ── 마구간 (전면이 트랙 쪽을 향한다) ── */
function buildStable(refs, makeHorse){
  const g = new THREE.Group();
  const { x, z } = SITES.stable;
  g.position.set(x, 0, z);
  g.rotation.y = Math.PI;             /* 앞면(마방)이 -z, 트랙 쪽 */
  const wall = pbrMat('plaster', { repeat: [10, 2] });
  const wood = pbrMat('wood', { repeat: [6, 2] });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4E5257, roughness: 0.45, metalness: 0.05, envMapIntensity: 0.35 });
  const stone = pbrMat('stone', { repeat: [12, 1] });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf2ecdd, roughness: 0.6 });

  const W = 48, D = 19, H = 6.4;
  g.add(box(W, H, D, wall, 0, H / 2, 0));
  /* 석축 기단 */
  g.add(box(W + 0.8, 0.7, D + 0.8, stone, 0, 0.35, 0));
  /* 박공지붕 */
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-W / 2 - 1.4, 0); roofShape.lineTo(0, 5.2); roofShape.lineTo(W / 2 + 1.4, 0);
  roofShape.lineTo(W / 2 + 1.4, 0.7); roofShape.lineTo(0, 5.9); roofShape.lineTo(-W / 2 - 1.4, 0.7);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: D + 3, bevelEnabled: false });
  roofGeo.translate(0, 0, -(D + 3) / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = H; roof.castShadow = true; g.add(roof);
  /* 지붕 능선 */
  g.add(box(W + 2.4, 0.35, 0.9, new THREE.MeshStandardMaterial({ color: 0x242622, roughness: 0.7 }), 0, H + 5.95, 0));
  /* 환기탑 */
  g.add(box(3.2, 1.8, 2.6, trim, 0, H + 6.6, 0));
  const cup = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.6, 4), roofMat);
  cup.position.set(0, H + 8.3, 0); cup.rotation.y = Math.PI / 4; cup.castShadow = true; g.add(cup);

  /* 6개 마방 — 앞면 */
  const doorZ = -(D / 2 + 0.02);
  const glowTex = interiorGlowTex();
  for (let i = 0; i < 6; i++){
    const bx = -W / 2 + 4.6 + i * 7.8;
    /* 어두운 내부 */
    const inner = box(4.6, 3.4, 0.2, new THREE.MeshStandardMaterial({ color: 0x1b1611, roughness: 1 }), 0, 1.7, 0);
    inner.position.set(bx, 1.7, doorZ + 0.08); g.add(inner);
    /* 따뜻한 실내광 */
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), new THREE.MeshBasicMaterial({ map: glowTex, toneMapped: false, transparent: true, opacity: 0.55 }));
    lit.position.set(bx, 1.9, doorZ - 0.06); lit.rotation.y = Math.PI; g.add(lit);
    /* 원목 문 2짝(반쯤 열림) */
    [-1, 1].forEach(sd => {
      const door = box(1.9, 2.6, 0.14, wood, bx + sd * 1.15, 1.3, doorZ - 0.1);
      door.rotation.y = sd * 0.35;
      g.add(door);
      /* 철창 상단 */
      for (let k = 0; k < 4; k++){
        const barM = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), METAL(0x3a3f42, 0.5));
        barM.position.set(bx + sd * (0.45 + k * 0.32), 3.15, doorZ - 0.2);
        g.add(barM);
      }
    });
    /* 문 상단 원목 들보 + 번호 */
    g.add(box(5.4, 0.4, 0.5, wood, bx, 3.9, doorZ - 0.1));
    const num = textSprite(String(i + 1), { w: 96, h: 96, bg: 'rgba(30,26,20,0.9)', color: '#f2e3c2', font: 52, radius: 12 });
    num.scale.set(0.85, 0.85, 1); num.position.set(bx, 4.7, doorZ - 0.3);
    g.add(num);
    /* 실내 말 (GLB가 있으면 머리를 내밀고 섬) */
    if (makeHorse){
      const h = makeHorse();
      if (h){
        h.position.set(bx, 0.05, doorZ + 0.9);
        h.rotation.y = Math.PI;         /* 앞면(-z)을 본다 */
        g.add(h);
      }
    }
    /* 꽃상자 */
    const fb = makeFlowerbed(2.2, 0.7, i + 4);
    fb.position.set(bx, 0.55, doorZ - 0.7);
    g.add(fb);
  }

  /* 처마 밑 랜턴 */
  for (let i = 0; i < 7; i++){
    const lx = -W / 2 + 3 + i * (W - 6) / 6;
    const arm = box(0.12, 0.12, 0.9, METAL(0x2f3335, 0.5), lx, 5.9, doorZ - 0.5);
    g.add(arm);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0xffe4b5, emissive: 0xffb266, emissiveIntensity: 1.4, roughness: 0.3 }));
    lamp.position.set(lx, 5.55, doorZ - 0.95);
    g.add(lamp);
    refs.lamps.push(lamp);
  }

  /* 옆면 창 */
  for (const side of [-1, 1]){
    for (let i = 0; i < 4; i++){
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.7), GLASS(0x9fb9c4, 0.35));
      wm.position.set(side * (W / 2 + 0.02), 3.6, -D / 2 + 3 + i * 4.4);
      wm.rotation.y = side * Math.PI / 2;
      g.add(wm);
    }
  }

  /* 앞마당: 원형 마장 + 흰 펜스 + 말 한 마리 */
  const pen = new THREE.Group();
  pen.position.set(10, 0, -(D / 2 + 17));
  const penSand = new THREE.Mesh(new THREE.CircleGeometry(9, 48), pbrMat('sand', { repeat: [6, 6] }));
  penSand.rotation.x = -Math.PI / 2; penSand.position.y = 0.09; penSand.receiveShadow = true; pen.add(penSand);
  pen.add(makeFence(ellipsePoints(9.4, 9.4, 0, 360, 9), { height: 1.2, rail: 2, mat: fenceMatWhite(), postGap: 2.6 }));

  g.add(pen);

  /* 건초 더미·장비 */
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xc6a25c, roughness: 1 });
  for (let i = 0; i < 4; i++){
    const hay = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12), hayMat);
    hay.rotation.z = Math.PI / 2;
    hay.position.set(-W / 2 + 3 + i * 2.4, 1.1, -(D / 2 + 3));
    hay.castShadow = true; g.add(hay);
  }
  /* 사인 */
  const sign = new THREE.Group();
  sign.position.set(0, 0, -(D / 2 + 3.4));
  [-6.5, 6.5].forEach(sx => { sign.add(box(0.3, 3.2, 0.3, wood, sx, 1.6, 0)); });
  sign.add(box(13.6, 1.8, 0.3, new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: 0.7 }), 0, 3.7, 0));
  const sname = textSprite('PICKLE STABLE', { w: 1024, h: 128, bg: 'none', color: '#eadfc6', font: 66, letterspace: 7 });
  sname.scale.set(11, 1.4, 1); sname.position.set(0, 3.7, -0.2); sname.rotation.y = Math.PI;
  sign.add(sname);
  g.add(sign);

  return g;
}

function fenceMatWhite(){
  return new THREE.MeshStandardMaterial({ color: 0xf7f4ea, roughness: 0.4, metalness: 0.02 });
}

/* ── 지시센터(운영본부) ── */
function buildHQ(refs){
  const g = new THREE.Group();
  const { x, z } = SITES.hq;
  g.position.set(x, 0, z);
  const stone = pbrMat('stone', { repeat: [12, 2] });
  const wood = pbrMat('wood', { repeat: [8, 2] });
  const glass = GLASS(0xa9c6d2, 0.34);
  const dark = new THREE.MeshStandardMaterial({ color: 0x262d33, roughness: 0.45, metalness: 0.4 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf3eee2, roughness: 0.65 });
  const W = 34, D = 22;

  g.add(box(W, 4.6, D, stone, 0, 2.3, 0));
  /* 1층 커튼월 */
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W - 2, 3.6), glass);
  front.position.set(0, 2.4, D / 2 + 0.03); g.add(front);
  for (let i = 0; i < 9; i++){
    g.add(box(0.12, 3.6, 0.24, dark, -W / 2 + 1.4 + i * (W - 2.8) / 8, 2.4, D / 2 + 0.1));
  }
  const warm = new THREE.MeshStandardMaterial({ color: 0xffe3b6, emissive: 0xffbd75, emissiveIntensity: 0.85, roughness: 0.35 });
  const lobbyGlow = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, 3.0), warm);
  lobbyGlow.position.set(0, 2.5, D / 2 - 1.2); g.add(lobbyGlow);
  refs.windowMats.push({ mat: warm, base: 0.85 });
  /* 2층 목재 루버 */
  g.add(box(W - 1, 3.8, D - 2, wood, 0, 6.6, -0.6));
  for (let i = 0; i < 20; i++){
    g.add(box(0.16, 3.4, 0.18, new THREE.MeshStandardMaterial({ color: 0x9a744c, roughness: 0.7 }),
      -W / 2 + 1.6 + i * (W - 3.2) / 19, 6.6, D / 2 - 1.1));
  }
  /* 창 */
  for (let i = 0; i < 4; i++){
    const win = box(4.6, 2.0, 0.2, GLASS(0xb7cfd8, 0.4), -11 + i * 7.4, 6.9, D / 2 - 0.95);
    g.add(win);
  }
  /* 평지붕 + 파라펫 */
  g.add(box(W, 0.7, D, new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.7 }), 0, 8.9, 0));
  g.add(box(W + 0.6, 0.5, 0.5, trim, 0, 9.4, D / 2));
  /* 옥상 테라스 */
  const deck = box(13, 0.25, 6.5, pbrMat('wood', { repeat: [8, 4] }), -8, 9.15, 4);
  g.add(deck);
  for (let i = 0; i < 7; i++) g.add(box(0.08, 0.9, 0.08, dark, -14 + i * 2, 9.7, 7.0));
  g.add(box(13, 0.08, 0.08, dark, -8, 10.15, 7.0));
  /* 파라솔 1 + 테이블 (옥상) */
  g.add(parasol(-9, 9.2, 4.2, 2.4));
  /* atrium */
  g.add(box(6.5, 2.8, 5.2, glass, 8, 10.3, 2.5));
  g.add(box(7.1, 0.25, 5.8, trim, 8, 11.8, 2.5));
  /* 캐노피·계단 */
  g.add(box(12.5, 0.3, 4.4, trim, 0, 4.55, D / 2 + 2.2));
  [-5.6, 5.6].forEach(cx => g.add(box(0.16, 4.4, 0.16, dark, cx, 2.2, D / 2 + 4.2)));
  for (let i = 0; i < 3; i++) g.add(box(10, 0.26, 1.0, stone, 0, 0.13 + i * 0.26, D / 2 + 1.2 + i * 0.9));
  /* 깃대 */
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 8.5, 8), METAL(0xd8d8d2, 0.35));
  pole.position.set(13, 13, 5); g.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.7),
    new THREE.MeshStandardMaterial({ color: 0x1e6b58, roughness: 0.8, side: THREE.DoubleSide }));
  flag.position.set(14.5, 16.2, 5); g.add(flag);
  refs.flag = flag;
  /* 조경 */
  g.add(parasol(-13, 0, D / 2 + 6, 0));
  [[-16, D / 2 + 7], [16, D / 2 + 7], [-18, -4], [18, -4]].forEach(([bx, bz], i) => {
    const bush = new THREE.Mesh(makeShrubGeometry(i + 2), BUSH_MAT());
    bush.position.set(bx, 0.1, bz); bush.castShadow = true; g.add(bush);
  });
  return g;
}

/* ── 협업센터(클럽하우스) ── */
function buildClub(refs){
  const g = new THREE.Group();
  const { x, z } = SITES.club;
  g.position.set(x, 0, z);
  g.rotation.y = Math.PI;            /* 유리면이 -z(트랙) 방향 */
  const W = 40, D = 18;
  const glass = GLASS(0xa9c8d4, 0.3);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3d4448, roughness: 0.45, metalness: 0.4, envMapIntensity: 0.9 });
  const wood = pbrMat('wood', { repeat: [8, 2] });
  const dark = new THREE.MeshStandardMaterial({ color: 0x232a2f, roughness: 0.5, metalness: 0.35 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.6 });

  g.add(box(W, 0.6, D, pbrMat('stone', { repeat: [14, 1] }), 0, 0.3, 0));
  /* 유리 벽체 */
  const wallN = new THREE.Mesh(new THREE.PlaneGeometry(W - 2, 4.4), glass);
  wallN.position.set(0, 2.9, -D / 2 + 0.6); g.add(wallN);
  const wallS = new THREE.Mesh(new THREE.PlaneGeometry(W - 2, 4.4), glass);
  wallS.position.set(0, 2.9, D / 2 - 0.6); wallS.rotation.y = Math.PI; g.add(wallS);
  [-1, 1].forEach(sd => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(D - 2, 4.4), glass);
    w.position.set(sd * (W / 2 - 0.6), 2.9, 0); w.rotation.y = sd * Math.PI / 2; g.add(w);
  });
  /* 유리벽 기둥 */
  for (let i = 0; i < 9; i++){
    g.add(box(0.14, 4.6, 0.14, dark, -W / 2 + 2 + i * (W - 4) / 8, 2.9, -D / 2 + 0.55));
    g.add(box(0.14, 4.6, 0.14, dark, -W / 2 + 2 + i * (W - 4) / 8, 2.9, D / 2 - 0.55));
  }
  /* 내부 바닥·가구(실루엣) */
  g.add(box(W - 2, 0.12, D - 2, pbrMat('wood', { repeat: [12, 6] }), 0, 0.65, 0));
  const table = box(11, 0.16, 2.4, new THREE.MeshStandardMaterial({ color: 0x5a4027, roughness: 0.5 }), 4, 1.35, 2);
  g.add(table);
  for (let i = 0; i < 10; i++){
    const chair = box(1.0, 1.1, 1.0, new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.8 }),
      4 - 4.6 + (i % 5) * 2.3, 1.15, 2 + (i < 5 ? -1.9 : 1.9));
    g.add(chair);
  }
  /* 소파 라운지 */
  const sofaMat = LEATHER(0x8a6444);
  g.add(box(6, 1.0, 2.0, sofaMat, -10, 1.15, -3.2));
  g.add(box(6, 1.0, 2.0, sofaMat, -10, 1.15, 3.2));
  g.add(box(2.2, 0.5, 2.2, new THREE.MeshStandardMaterial({ color: 0x6b533d, roughness: 0.6 }), -10, 0.9, 0));
  /* 링 펜던트 */
  for (const px of [-8, 4, 12]){
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.06, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0x2a2d2f, emissive: 0xffcf8a, emissiveIntensity: 1.6, roughness: 0.4 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(px, 5.2, 0); g.add(ring);
    g.add(box(0.04, 1.4, 0.04, dark, px, 5.95, 0));
  }
  /* 실내 따뜻한 빛 */
  const innerGlow = new THREE.MeshStandardMaterial({ color: 0xffe3b8, emissive: 0xffb970, emissiveIntensity: 0.45, roughness: 0.6 });
  g.add(box(W - 4, 0.2, 0.2, innerGlow, 0, 5.05, 0));
  refs.windowMats.push({ mat: innerGlow, base: 0.45 });
  /* 지붕 */
  g.add(box(W + 3, 0.6, D + 3, roofMat, 0, 5.5, 0));
  g.add(box(W + 3.4, 0.18, D + 3.4, new THREE.MeshStandardMaterial({ color: 0x2d3336, roughness: 0.5 }), 0, 5.18, 0));
  /* 테라스 */
  const deck = box(W + 6, 0.25, 9, pbrMat('wood', { repeat: [16, 4] }), 0, 0.35, -D / 2 - 4.2);
  g.add(deck);
  for (let i = 0; i < 11; i++) g.add(box(0.1, 1.0, 0.1, dark, -W / 2 + 1 + i * (W + 4) / 10, 0.9, -D / 2 - 8.5));
  g.add(box(W + 4, 0.08, 0.08, dark, 0, 1.35, -D / 2 - 8.5));
  /* 파라솔 + 테이블 */
  for (const px of [-13, -3, 7, 15]) g.add(parasol(px, 0.5, -D / 2 - 4.8, 2.9));
  /* 화분 */
  for (const px of [-17, 6, 17]) g.add(planter(px, 0.6, -D / 2 - 2.2));
  /* 외벽 목재 루버 */
  for (let i = 0; i < 6; i++) g.add(box(0.5, 4.4, 0.5, wood, -W / 2 + 3 + i * 7, 2.9, -D / 2 + 0.2));
  return g;
}

function parasol(x, y, z, r = 2.6){
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.0, 8), METAL(0x6b5a45, 0.5));
  pole.position.set(x, y + 1.5, z); g.add(pole);
  const top = new THREE.Mesh(new THREE.ConeGeometry(r, r * 0.42, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xeee4cf, roughness: 0.85, side: THREE.DoubleSide }));
  top.position.set(x, y + 3.05, z); top.castShadow = true; g.add(top);
  if (r > 2.5){
    const table = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 18), WOOD(0x8a6440));
    table.position.set(x, y + 0.95, z); g.add(table);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 8), METAL(0x3a3a38, 0.5));
    leg.position.set(x, y + 0.5, z); g.add(leg);
  }
  return g;
}

function planter(x, y, z){
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.8, 14), pbrMat('concrete', { repeat: [1, 1] }));
  pot.position.set(x, y + 0.4, z); pot.castShadow = true; g.add(pot);
  const bush = new THREE.Mesh(makeShrubGeometry(3), BUSH_MAT());
  bush.scale.setScalar(1.4); bush.position.set(x, y + 0.9, z); g.add(bush);
  return g;
}

/* ── 순환도로·진입로 ── */
function ribbon(points, width, material, y = 0.07){
  const pts = points.map(p => new THREE.Vector3(p[0], y, p[1]));
  const verts = [], idx = [];
  const n = pts.length;
  for (let i = 0; i < n; i++){
    const p = pts[i];
    const q = pts[Math.min(n - 1, i + 1)], r = pts[Math.max(0, i - 1)];
    const t = new THREE.Vector3().subVectors(q, r); t.y = 0; t.normalize();
    const nx = -t.z, nz = t.x;
    verts.push(p.x + nx * width / 2, y, p.z + nz * width / 2);
    verts.push(p.x - nx * width / 2, y, p.z - nz * width / 2);
    if (i < n - 1){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

function buildRoads(){
  const g = new THREE.Group();
  const road = pbrMat('paving', { repeat: [0.35, 1.4] });
  const dirt = pbrMat('dirt', { repeat: [1.4, 1] });
  const ring = [];
  for (let d = 0; d <= 360; d += 5) ring.push([106 * Math.cos(d * DEG), 70 * Math.sin(d * DEG)]);
  g.add(ribbon(ring, 8, road));
  g.add(ribbon([[0, 300], [0, 210], [-24, 160], [-52, 124]], 8, road));
  g.add(ribbon([[-62, 107], [-62, 100], [-34, 96], [-8, 92]], 6, dirt));
  g.add(ribbon([[-86, -62], [-86, -54], [-62, -60], [-38, -66]], 5, road));
  g.add(ribbon([[-104, 16], [-104, 28], [-90, 62], [-62, 96]], 5.5, road));
  g.add(ribbon([[68, 76], [68, 70], [48, 72], [28, 74]], 5, road));
  g.add(ribbon([[96, 102], [96, 92], [76, 86], [56, 80]], 5, road));
  g.add(ribbon([[108, 0], [120, 0]], 8, road));

  /* 정문 */
  const gate = new THREE.Group();
  gate.position.set(-4, 0, 206); gate.rotation.y = -0.1;
  const stone = pbrMat('stone', { repeat: [2, 2] });
  [-10, 10].forEach(x => {
    const p = box(2.6, 7.0, 2.6, stone, x, 3.5, 0); gate.add(p);
    gate.add(box(3.1, 0.5, 3.1, new THREE.MeshStandardMaterial({ color: 0xded5c4, roughness: 0.8 }), x, 7.2, 0));
  });
  gate.add(box(17, 2.4, 0.5, new THREE.MeshStandardMaterial({ color: 0x2e3a3f, roughness: 0.6 }), 0, 6.8, 0));
  const nm = textSprite('PICKLE RACE PARK', { w: 1024, h: 160, bg: 'none', color: '#ecdfc4', font: 72, letterspace: 8 });
  nm.scale.set(14, 2.2, 1); nm.position.set(0, 6.8, 0.3); gate.add(nm);
  g.add(gate);

  /* 주차장 */
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(40, 26), pbrMat('asphalt', { repeat: [8, 5] }));
  lot.rotation.x = -Math.PI / 2; lot.position.set(-24, 0.08, -72); lot.receiveShadow = true; g.add(lot);
  [[-6, 0x8c3b32], [2, 0x2f3f52], [10, 0xd8d3c6], [18, 0x4a4a48]].forEach(([dx, col]) => {
    g.add(car(-24 + dx, -72 + (dx % 2 ? 3 : -3), col));
  });
  return g;
}

function car(x, z, col){
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.25, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.15, envMapIntensity: 1.3 });
  const b = box(4.6, 1.0, 2.0, bodyMat, 0, 0.75, 0); g.add(b);
  const cabin = box(2.6, 0.85, 1.8, GLASS(0x2b3a44, 0.75), -0.1, 1.5, 0); g.add(cabin);
  for (const [wx, wz] of [[-1.5, 1.0], [1.5, 1.0], [-1.5, -1.0], [1.5, -1.0]]){
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 14), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8 }));
    wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.38, wz); g.add(wheel);
  }
  return g;
}

/* ── 수목 배치 ── */
function buildTrees(world, isMobile){
  const protos = [
    makeTreeGeometry({ seed: 3, height: 10, spread: 3.6, kind: 'broad' }),
    makeTreeGeometry({ seed: 8, height: 12.5, spread: 3.0, kind: 'broad' }),
    makeTreeGeometry({ seed: 15, height: 9, spread: 2.2, kind: 'pine' })
  ];
  const mat = treeMat();
  const spots = [];
  const buildings = [
    [SITES.stable.x, SITES.stable.z, 30, 20], [SITES.hq.x, SITES.hq.z, 24, 18],
    [SITES.club.x, SITES.club.z, 22, 30], [SITES.grandstand.x, 0, 22, 60],
    [SITES.manage.x, SITES.manage.z, 30, 22], [SITES.records.x, SITES.records.z, 26, 20]
  ];
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blocked = (x, z) => {
    if (Math.pow(x / 112, 2) + Math.pow(z / 76, 2) < 1.1) return true;      /* 트랙·도로 안쪽 */
    if (Math.pow(x / 160, 2) + Math.pow(z / 135, 2) > 1.45) return true;     /* 공원 밖 */
    for (const [bx, bz, bw, bd] of buildings) if (Math.abs(x - bx) < bw && Math.abs(z - bz) < bd) return true;
    return false;
  };
  for (let i = 0; i < 200 && spots.length < (isMobile ? 60 : 92); i++){
    const a = rnd() * TAU, r = 1.04 + rnd() * 0.5;
    const x = Math.cos(a) * 130 * r, z = Math.sin(a) * 92 * r;
    if (blocked(x, z)) continue;
    spots.push([x, z, 0.7 + rnd() * 0.65, rnd() * TAU, (rnd() * 3) | 0]);
  }
  /* 시설 주변 정원수 */
  [[-88, 74], [-40, 88], [-108, -46], [-50, -58], [-126, 24], [-108, 78], [30, 104], [-16, 118], [120, 140], [40, 150]]
    .forEach(([x, z], i) => spots.push([x, z, 0.62 + (i % 3) * 0.1, i, i % 3]));

  protos.forEach((geo, pi) => {
    const list = spots.filter(s => s[4] === pi);
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach(([x, z, s, rot], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true; im.receiveShadow = true;
    world.add(im);
  });

  /* 도로변 관목 */
  const shrubGeo = makeShrubGeometry(9);
  const shrubMat = BUSH_MAT();
  const sn = 90;
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, sn);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  let k = 0;
  for (let i = 0; i < sn; i++){
    const a = (i / sn) * TAU;
    const x = Math.cos(a) * 137, z = Math.sin(a) * 95;
    if (Math.abs(x) < 40 && z > 80) continue;
    m4.compose(new THREE.Vector3(x, 0.1, z), q, new THREE.Vector3(1.0, 0.9, 1.0));
    shrubs.setMatrixAt(k++, m4);
  }
  shrubs.count = k; shrubs.castShadow = true;
  world.add(shrubs);

  /* 건물 앞 생울타리 */
  const hedgeGeo = new THREE.BoxGeometry(3.2, 1.1, 0.9);
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x3f5a2e, roughness: 0.95 });
  const hedges = [];
  const addHedge = (x0, z0, x1, z1) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 3.4));
    for (let i = 0; i < n; i++){
      const t = i / (n - 1 || 1);
      hedges.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, Math.atan2(z1 - z0, x1 - x0)]);
    }
  };
  addHedge(-104, 66, -60, 80);
  addHedge(-96, -50, -52, -62);
  addHedge(50, 70, 84, 74);
  addHedge(78, 96, 110, 118);
  const hedgeIM = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedges.length);
  const hm = new THREE.Matrix4(), hq = new THREE.Quaternion();
  hedges.forEach(([x, z, a], i) => {
    hq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    hm.compose(new THREE.Vector3(x, 0.55, z), hq, new THREE.Vector3(1, 1, 1));
    hedgeIM.setMatrixAt(i, hm);
  });
  hedgeIM.castShadow = true; hedgeIM.receiveShadow = true;
  world.add(hedgeIM);

  /* 화단 */
  [[-88, 84, 10], [-40, 100, 10], [-116, 34, 12], [52, 78, 8], [86, 100, 8]].forEach(([x, z, w], i) => {
    const fb = makeFlowerbed(w, 2.2, i + 7);
    fb.position.set(x, 0, z);
    world.add(fb);
  });
}

/* ── 가로등 (순환로·진입로) ── */
function buildStreetLamps(refs, isMobile){
  const poleMat = METAL(0x4c5257, 0.45);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2d4, emissive: 0xffd08a, emissiveIntensity: 0.4, roughness: 0.35 });
  const g = new THREE.Group();
  const spots = [];
  for (let d = 0; d < 360; d += 30) spots.push([106 * Math.cos(d * DEG), 70 * Math.sin(d * DEG)]);
  spots.push([0, 190], [-16, 168], [-32, 146]);
  spots.forEach(([x, z], i) => {
    if (i % 2 && isMobile) return;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.4, 8), poleMat);
    post.position.set(x, 3.2, z); post.castShadow = true; g.add(post);
    const arm = box(0.1, 0.1, 1.5, poleMat, x, 6.35, z + 0.7); g.add(arm);
    const head = box(0.5, 0.18, 0.86, headMat, x, 6.28, z + 1.4); g.add(head);
  });
  refs.world.add(g);
  refs.lamps.push({ material: headMat });
  /* 실제 빛은 몇 개만 (그림자 없는 포인트) */
  [[-104, 4], [0, 72], [104, 4], [-30, 150]].forEach(([x, z], i) => {
    if (isMobile && i > 1) return;
    const pl = new THREE.PointLight(0xffcf94, 0, 34, 2);
    pl.position.set(x, 6.2, z);
    pl.userData.base = 90;
    pl.visible = false;
    refs.world.add(pl);
    refs.nightLights.push(pl);
  });
}

/* ── 조명탑 ── */
function buildFloodlights(refs){
  const poleMat = METAL(0x767e84, 0.4);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xf6f0dc, emissive: 0xffe9b8, emissiveIntensity: 0.12, roughness: 0.3 });
  [[40, 120], [140, 120], [220, 120], [320, 120]].forEach(([d, r]) => {
    const g = new THREE.Group();
    const a = d * DEG;
    g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 30, 10), poleMat);
    pole.position.y = 15; pole.castShadow = true; g.add(pole);
    const head = new THREE.Group(); head.position.y = 30;
    for (let i = 0; i < 8; i++){
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.35), lampMat);
      lamp.position.set(-2.8 + (i % 4) * 1.85, Math.floor(i / 4) * 0.95, 0);
      lamp.rotation.x = 0.35; head.add(lamp);
    }
    head.lookAt(0, 0, 0); g.add(head);
    refs.world.add(g);
    refs.floodlights.push({ group: g, mat: lampMat, head });
  });
  refs.trackSpots = [];
  for (let i = 0; i < 2; i++){
    const sp = new THREE.SpotLight(0xfff0cf, 0, 420, 0.95, 0.75, 2);
    sp.position.set(i ? 150 : -150, 76, i ? -80 : 80);
    sp.target.position.set(0, 0, 0);
    refs.trackSpots.push(sp);
  }
}

/* ── 관리센터 · 기록실 (v11c 신축) ──
   관리센터: 3층 커튼월 오피스 + 옥상 라운지 + 안내등·주차·자전거 거치대
   기록실: 2층 석재 아카이브 + 세로 슬릿창·동판 처마 + 보안 게이트 */
function buildCivic(refs, { key, x, z, w, d, name, kind = 'office' }){
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = kind === 'archive' ? -0.30 : -0.12;
  const H1 = 3.4, H2 = kind === 'archive' ? 3.8 : 3.5, H3 = 3.2;
  const floors = kind === 'archive' ? 2 : 3;
  const topY = 0.9 + floors * H1 + (floors - 1) * 0.4;
  const bodyH = topY - 0.9;

  const stone = pbrMat('stone', { repeat: [10, 2] });
  const paving = pbrMat('paving', { repeat: [8, 4] });
  const glass = GLASS(0xa9c4d0, 0.3);
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3237, roughness: 0.42, metalness: 0.45 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x565e64, roughness: 0.36, metalness: 0.6, envMapIntensity: 1.1 });
  const copper = new THREE.MeshStandardMaterial({ color: 0x6a4a37, roughness: 0.46, metalness: 0.55, envMapIntensity: 1.0 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe6e0d3, roughness: 0.62 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.82 });
  const panel = new THREE.MeshStandardMaterial({ color: kind === 'archive' ? 0xb6ac9c : 0xc9c4b8, roughness: 0.74 });
  const warm = new THREE.MeshStandardMaterial({ color: 0xffe2b4, emissive: 0xffb877, emissiveIntensity: 0.7, roughness: 0.4 });
  const metalDark = METAL(0x3c4247, 0.45);

  /* 기단·앞마당 */
  g.add(box(w + 1.8, 0.9, d + 1.8, stone, 0, 0.45, 0));
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(w + 12, 13), paving);
  apron.rotation.x = -Math.PI / 2; apron.position.set(0, 0.035, d / 2 + 7); apron.receiveShadow = true; g.add(apron);
  for (let i = 0; i < 3; i++) g.add(box(w * 0.34, 0.22, 0.95, stone, 0, 0.11 + i * 0.22, d / 2 + 1.2 + i * 0.85));

  /* ── 본체 ── */
  g.add(box(w, bodyH, d, kind === 'archive' ? stone : panel, 0, 0.9 + bodyH / 2, 0));
  /* 층 슬래브 띠 */
  for (let f = 0; f <= floors; f++){
    const y = 0.9 + f * (H1 + 0.4);
    g.add(box(w + 1.2, 0.34, d + 1.2, f === floors ? roofM : trim, 0, y, 0));
  }

  if (kind === 'office'){
    /* 1층 통유리 + 실내 */
    const gf = new THREE.Mesh(new THREE.PlaneGeometry(w - 2.6, H1 - 0.3), glass);
    gf.position.set(0, 0.9 + H1 / 2, d / 2 + 0.03); g.add(gf);
    mgrid(g, w - 2.6, H1 - 0.3, 0.9 + H1 / 2, d / 2 + 0.08, dark, 7);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(w - 7, H1 - 1.2), warm);
    glow.position.set(0, 0.9 + H1 / 2, d / 2 - 1.6); g.add(glow);
    /* 2·3층 띠창 + 수직 핀 */
    for (let f = 1; f < floors; f++){
      const y = 0.9 + f * (H1 + 0.4) + H1 / 2;
      const band = new THREE.Mesh(new THREE.PlaneGeometry(w - 3.2, H1 - 1.5), glass);
      band.position.set(0, y, d / 2 + 0.04); g.add(band);
      mgrid(g, w - 3.2, H1 - 1.5, y, d / 2 + 0.09, dark, 8);
      for (let i = 0; i < 9; i++){
        g.add(box(0.18, H1 - 0.9, 0.42, trim, -w / 2 + 1.2 + i * (w - 2.4) / 8, y, d / 2 + 0.30));
      }
    }
    /* 옥상 라운지 유리박스 */
    g.add(box(9, 2.6, 5.4, glass, w * 0.14, topY + 1.5, -d * 0.12));
    g.add(box(9.4, 0.22, 5.8, trim, w * 0.14, topY + 2.9, -d * 0.12));
    const lounge = box(8.2, 1.8, 0.12, warm, w * 0.14, topY + 1.4, -d * 0.12 + 2.5);
    g.add(lounge); refs.windowMats.push({ mat: warm, base: 0.7 });
    /* 옥상 설비·태양광 */
    g.add(box(2.6, 1.3, 1.9, dark, -w / 4, topY + 0.9, -d / 3));
    g.add(box(1.6, 0.9, 1.4, dark, -w / 8, topY + 0.7, -d / 3.4));
    for (let i = 0; i < 3; i++){
      const pv = box(3.2, 0.1, 1.6, new THREE.MeshStandardMaterial({ color: 0x1d2c3a, roughness: 0.28, metalness: 0.6 }), -w / 2 + 3 + i * 3.6, topY + 1.5, -d / 2 + 2.2);
      pv.rotation.x = -0.18; g.add(pv);
    }
    /* 파라펫 */
    g.add(box(w + 1.4, 0.75, 0.28, trim, 0, topY + 0.3, d / 2 + 0.55));
    g.add(box(w + 1.4, 0.75, 0.28, trim, 0, topY + 0.3, -d / 2 - 0.55));
    /* 입구 캐노피 */
    g.add(box(w * 0.44, 0.26, 3.6, roofM, 0, 0.9 + H1 - 0.15, d / 2 + 1.9));
    [-w * 0.19, w * 0.19].forEach(cx => g.add(box(0.16, H1 - 0.4, 0.16, metalDark, cx, 0.9 + (H1 - 0.4) / 2, d / 2 + 3.5)));
    /* 자동문 */
    g.add(box(3.4, 2.5, 0.08, glass, 0, 0.9 + 1.25, d / 2 + 0.12));
    g.add(box(3.6, 0.1, 0.16, metalDark, 0, 0.9 + 2.55, d / 2 + 0.14));
    /* 안내 사인 */
    const sign = textSprite(name, { w: 768, h: 128, bg: 'rgba(20,26,30,0.9)', color: '#f2ead8', font: 56, letterspace: 8, radius: 8, border: 'rgba(255,220,160,0.35)' });
    sign.scale.set(w * 0.34, w * 0.057, 1);
    sign.position.set(0, 0.9 + H1 - 0.55, d / 2 + 0.22);
    g.add(sign);
    /* 옥상 브랜드 */
    const roofSign = textSprite('MANAGEMENT', { w: 768, h: 96, bg: 'none', color: '#e9e2d2', font: 52, letterspace: 10 });
    roofSign.scale.set(w * 0.4, w * 0.05, 1);
    roofSign.position.set(0, topY + 3.3, -d * 0.12 + 2.9);
    g.add(roofSign);
  } else {
    /* 기록실: 세로 슬릿창 리듬 */
    for (let i = 0; i < 9; i++){
      const sx = -w / 2 + 1.6 + i * (w - 3.2) / 8;
      for (let f = 0; f < 2; f++){
        const y = 0.9 + 0.9 + f * (H1 + 0.4) + 1.4;
        g.add(box(0.42, 2.0, 0.14, dark, sx, y, d / 2 + 0.06));
        g.add(box(0.24, 1.7, 0.1, glass, sx, y, d / 2 + 0.14));
      }
    }
    /* 동판 수직 루버 (측면) */
    for (let i = 0; i < 16; i++){
      g.add(box(0.12, bodyH - 1.4, 0.42, copper, w / 2 + 0.28, 0.9 + bodyH / 2, -d / 2 + 0.8 + i * (d - 1.6) / 15));
    }
    /* 유리 아트리움 입구 */
    g.add(box(5.2, H1 + H2 - 0.6, 2.2, glass, 0, 0.9 + (H1 + H2 - 0.6) / 2, d / 2 + 0.9));
    g.add(box(5.6, 0.3, 2.6, copper, 0, 0.9 + H1 + H2 - 0.45, d / 2 + 0.9));
    const lobby = box(4.6, H1 + H2 - 1.6, 0.1, warm, 0, 0.9 + (H1 + H2 - 1.6) / 2, d / 2 + 0.0);
    g.add(lobby); refs.windowMats.push({ mat: warm, base: 0.6 });
    g.add(box(0.14, H1 + H2 - 0.8, 0.14, metalDark, 0, 0.9 + (H1 + H2 - 0.8) / 2, d / 2 + 2.05));
    /* 동판 지붕 + 얕은 처마 */
    g.add(box(w + 2.0, 0.55, d + 2.0, copper, 0, topY + 0.5, 0));
    g.add(box(w + 2.4, 0.16, d + 2.4, trim, 0, topY + 0.12, 0));
    g.add(box(w + 1.2, 0.28, 0.3, trim, 0, topY + 0.86, d / 2 + 0.55));
    /* 금고 문(측면) */
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.34, 28), METAL(0x8d949a, 0.32));
    vault.rotation.z = Math.PI / 2; vault.position.set(-w / 2 - 0.2, 2.2, 0.4); g.add(vault);
    const vaultR = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.07, 8, 24), METAL(0xb9b2a4, 0.3));
    vaultR.rotation.y = Math.PI / 2; vaultR.position.set(-w / 2 - 0.4, 2.2, 0.4); g.add(vaultR);
    /* 상차 도크 + 카트 */
    g.add(box(6.4, 0.7, 3.0, concrete, w / 2 - 3, 0.35, d / 2 + 1.2));
    g.add(box(6.0, 0.12, 2.4, new THREE.MeshStandardMaterial({ color: 0x8d8a80, roughness: 0.8 }), w / 2 - 3, 0.72, d / 2 + 1.2));
    for (const [wx, wz] of [[-0.7, 0.5], [0.7, 0.5], [-0.7, -0.5], [0.7, -0.5]]){
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.07, 10), METAL(0x24282b, 0.6));
      wh.rotation.z = Math.PI / 2; wh.position.set(w / 2 - 3 + wx, 0.16, d / 2 + 2.2 + wz); g.add(wh);
    }
    g.add(box(1.5, 0.08, 0.9, METAL(0x6a7076, 0.5), w / 2 - 3, 1.0, d / 2 + 2.2));
    g.add(box(1.5, 0.5, 0.06, METAL(0x6a7076, 0.5), w / 2 - 3, 1.24, d / 2 + 2.6));
    /* 기록실 사인 */
    const sign = textSprite(name, { w: 768, h: 128, bg: 'rgba(28,22,18,0.92)', color: '#f0e3c8', font: 58, letterspace: 10, radius: 6, border: 'rgba(198,160,112,0.5)' });
    sign.scale.set(w * 0.34, w * 0.057, 1);
    sign.position.set(0, 0.9 + H1 + H2 - 0.05, d / 2 + 2.1);
    g.add(sign);
  }

  /* ── 조경·가로 시설 ── */
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffc07a, emissiveIntensity: 1.6, roughness: 0.4 });
  for (let i = 0; i < 4; i++){
    const bx = -w * 0.34 + i * w * 0.23;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 8), metalDark);
    post.position.set(bx, 0.5, d / 2 + 4.4); g.add(post);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8), bollardMat);
    cap.position.set(bx, 0.98, d / 2 + 4.4); g.add(cap);
  }
  refs.lamps.push({ material: bollardMat });
  /* 자전거 거치대 */
  if (kind === 'office'){
    for (let i = 0; i < 5; i++){
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 6, 18, Math.PI), METAL(0x9aa1a6, 0.35));
      hoop.position.set(-w / 2 + 2 + i * 1.1, 0.4, d / 2 + 5.4); g.add(hoop);
    }
  }
  /* 벤치 */
  [[-w / 2 + 3, d / 2 + 6.2], [w / 2 - 3, d / 2 + 6.2]].forEach(([bx, bz]) => {
    g.add(box(2.4, 0.12, 0.55, pbrMat('wood', { repeat: [4, 1] }), bx, 0.48, bz));
    [-0.9, 0.9].forEach(dx => [-0.2, 0.2].forEach(dz => g.add(box(0.08, 0.46, 0.08, metalDark, bx + dx, 0.24, bz + dz))));
    g.add(box(2.4, 0.36, 0.1, pbrMat('wood', { repeat: [4, 1] }), bx, 0.78, bz - 0.26));
  });
  /* 화단 */
  [[-w / 2 - 3.2, d / 2 + 2.6], [w / 2 + 3.2, d / 2 + 2.6]].forEach(([px, pz], i) => {
    g.add(box(3.0, 0.5, 2.4, stone, px, 0.25, pz));
    const bush = new THREE.Mesh(makeShrubGeometry(i + 13), BUSH_MAT());
    bush.scale.setScalar(1.35); bush.position.set(px, 0.65, pz); g.add(bush);
    g.add(makeFlowerbed(2.4, 1.4, i + 21));
  });
  /* 보안 카메라 · 입구 조명 */
  g.add(box(0.16, 0.16, 0.5, metalDark, w / 2 - 0.6, 0.9 + H1 - 0.6, d / 2 + 0.35));
  const camBody = box(0.34, 0.2, 0.5, metalDark, w / 2 - 0.6, 0.9 + H1 - 0.75, d / 2 + 0.62);
  g.add(camBody);
  if (refs.nightLights){
    const pl = new THREE.PointLight(0xffd39a, 0, 26, 2);
    pl.position.set(0, 3.6, d / 2 + 2.2);
    pl.userData.base = kind === 'office' ? 55 : 38;
    pl.visible = false;
    g.add(pl);
    refs.nightLights.push(pl);
  }
  return g;
}

function mgrid(g, w, h, y, z, mat, n){
  for (let i = 0; i <= n; i++){
    g.add(box(0.08, h, 0.1, mat, -w / 2 + i * w / n, y, z));
  }
}
