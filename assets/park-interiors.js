/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v11 시설 내부 장면
   마구간 · 지시센터(운영본부) · 협업센터(클럽하우스)
   각 장면은 독립 THREE.Scene 으로, 클릭 시 크로스페이드 전환.
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import {
  TAU, pbrMat, GLASS, METAL, WOOD, LEATHER, canvasTex, textSprite, makeShrubGeometry,
  makeFlowerbed, KFONT, clamp, mergeStatic, BUSH_MAT
} from './park-art.js';
import { instantiateHorse } from './park-actors.js';

const box = (w, h, d, mat, x = 0, y = 0, z = 0, shadow = true) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
};
const plane = (w, h, mat, x, y, z, rx = 0, ry = 0) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
  m.receiveShadow = true;
  return m;
};

/* ── 가구 헬퍼 (다리 접지·쿠션 포함) ── */
function officeChair({ x = 0, z = 0, rot = 0, leather = 0x24262a, y = 0 } = {}){
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
  const m = LEATHER(leather), metal = METAL(0x42474c, 0.42);
  for (let i = 0; i < 5; i++){
    const a = i / 5 * TAU;
    const arm = box(0.5, 0.045, 0.055, metal, Math.cos(a) * 0.25, 0.06, Math.sin(a) * 0.25);
    arm.rotation.y = -a; g.add(arm);
    const caster = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), metal);
    caster.position.set(Math.cos(a) * 0.47, 0.042, Math.sin(a) * 0.47); g.add(caster);
  }
  g.add(box(0.07, 0.34, 0.07, metal, 0, 0.24, 0));
  g.add(box(0.55, 0.11, 0.5, m, 0, 0.47, 0));
  const back = box(0.52, 0.6, 0.1, m, 0, 0.84, -0.25);
  back.rotation.x = -0.09; g.add(back);
  [-0.3, 0.3].forEach(sx => {
    g.add(box(0.06, 0.2, 0.06, metal, sx, 0.63, 0.03));
    g.add(box(0.06, 0.045, 0.34, m, sx, 0.74, 0.02));
  });
  return g;
}

function diningChair({ x = 0, z = 0, rot = 0, mat = LEATHER(0x4a3424), y = 0 } = {}){
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
  const wood = WOOD(0x3c2a1c);
  g.add(box(0.52, 0.09, 0.5, mat, 0, 0.46, 0));
  const back = box(0.5, 0.52, 0.08, mat, 0, 0.76, -0.22); back.rotation.x = -0.07; g.add(back);
  [[-0.21, -0.2], [0.21, -0.2], [-0.21, 0.2], [0.21, 0.2]].forEach(([dx, dz]) => {
    g.add(box(0.045, 0.44, 0.045, wood, dx, 0.22, dz));
  });
  return g;
}

function sofa({ x = 0, z = 0, rot = 0, w = 3.0, d = 1.05, mat = LEATHER(0x7a5637), y = 0 } = {}){
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
  const cushion = LEATHER(0x8a6444);
  g.add(box(w, 0.34, d, mat, 0, 0.3, 0));
  const n = Math.max(2, Math.round(w / 0.95));
  for (let i = 0; i < n; i++){
    const cw = w / n - 0.06;
    const cx = -w / 2 + w / n * (i + 0.5);
    g.add(box(cw, 0.17, d - 0.18, cushion, cx, 0.54, 0.04));
  }
  g.add(box(w, 0.62, 0.22, mat, 0, 0.66, -d / 2 + 0.11));
  g.add(box(0.2, 0.5, d, mat, -w / 2 + 0.1, 0.55, 0));
  g.add(box(0.2, 0.5, d, mat, w / 2 - 0.1, 0.55, 0));
  [[-w / 2 + 0.12, -d / 2 + 0.12], [w / 2 - 0.12, -d / 2 + 0.12], [-w / 2 + 0.12, d / 2 - 0.12], [w / 2 - 0.12, d / 2 - 0.12]].forEach(([dx, dz]) => {
    g.add(box(0.07, 0.14, 0.07, METAL(0x3a2f26, 0.5), dx, 0.07, dz));
  });
  /* 쿠션 2개 */
  [[-w / 2 + 0.55], [w / 2 - 0.55]].forEach(([px]) => {
    const p = box(0.46, 0.42, 0.14, LEATHER(0xa9855f), px, 0.72, -d / 2 + 0.28);
    p.rotation.z = 0.06; g.add(p);
  });
  return g;
}

function tableTop({ x = 0, z = 0, w = 2.2, d = 1.0, h = 0.74, mat = WOOD(0x6b4a2e), leg = 'panel' } = {}){
  const g = new THREE.Group(); g.position.set(x, 0, z);
  g.add(box(w, 0.1, d, mat, 0, h, 0));
  if (leg === 'panel'){
    [-w / 2 + 0.18, w / 2 - 0.18].forEach(dx => g.add(box(0.12, h, d - 0.2, mat, dx, h / 2, 0)));
  } else {
    [[-w / 2 + 0.16, -d / 2 + 0.16], [w / 2 - 0.16, -d / 2 + 0.16], [-w / 2 + 0.16, d / 2 - 0.16], [w / 2 - 0.16, d / 2 - 0.16]].forEach(([dx, dz]) => {
      g.add(box(0.08, h, 0.08, METAL(0x33383c, 0.5), dx, h / 2, dz));
    });
  }
  return g;
}

/* 실내 기본 조명 */
function baseLights(scene, { sky = 0xffe6c8, ground = 0x4a4034, hemi = 0.9, amb = 0.45 } = {}){
  scene.add(new THREE.HemisphereLight(sky, ground, hemi));
  scene.add(new THREE.AmbientLight(0xfff0dd, amb));
  const bounce = new THREE.DirectionalLight(0xffe2bd, 0.9);
  bounce.position.set(9, 6, -8); scene.add(bounce);
  const key = new THREE.DirectionalLight(0xffd7a6, 2.6);
  key.position.set(-8, 12, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -18; key.shadow.camera.right = 18;
  key.shadow.camera.top = 18; key.shadow.camera.bottom = -18;
  key.shadow.camera.near = 1; key.shadow.camera.far = 50;
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
  scene.add(key);
  return key;
}

/* 실외 배경 (유리창 너머) — 원경 트랙·수목·하늘을 그린 캔버스 */
function outdoorBackdrop({ w = 2048, h = 640, track = true } = {}){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#8fb6d8'); sky.addColorStop(0.55, '#d9dfe0'); sky.addColorStop(1, '#f4d3a6');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  /* 구름 */
  for (let i = 0; i < 26; i++){
    const x = Math.random() * w, y = Math.random() * h * 0.35, r = 30 + Math.random() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,250,240,0.55)'); gr.addColorStop(1, 'rgba(255,250,240,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  /* 산맥 */
  g.fillStyle = '#7f8e94';
  g.beginPath(); g.moveTo(0, h * 0.55);
  for (let x = 0; x <= w; x += 40){
    const y = h * 0.5 - Math.sin(x * 0.004 + 1.3) * 40 - Math.sin(x * 0.013) * 16;
    g.lineTo(x, y);
  }
  g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
  g.fillStyle = '#6d8270';
  g.beginPath(); g.moveTo(0, h * 0.62);
  for (let x = 0; x <= w; x += 26){
    const y = h * 0.6 - Math.sin(x * 0.007 + 4) * 22 - Math.sin(x * 0.02 + 2) * 9;
    g.lineTo(x, y);
  }
  g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
  /* 수목 라인 */
  for (let x = -20; x < w + 40; x += 18){
    const r = 16 + Math.random() * 22;
    g.fillStyle = ['#3d5a32', '#47663a', '#527243'][(Math.random() * 3) | 0];
    g.beginPath(); g.arc(x, h * 0.66 + Math.random() * 6, r, 0, TAU); g.fill();
  }
  /* 잔디 */
  const grass = g.createLinearGradient(0, h * 0.66, 0, h);
  grass.addColorStop(0, '#6f8c4c'); grass.addColorStop(1, '#8aa45c');
  g.fillStyle = grass; g.fillRect(0, h * 0.66, w, h * 0.34);
  if (track){
    g.fillStyle = '#c9a778';
    g.fillRect(0, h * 0.74, w, h * 0.12);
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.fillRect(0, h * 0.735, w, 3);
    for (let x = 0; x < w; x += 26) g.fillRect(x, h * 0.735, 3, 8);
    /* 말 실루엣 */
    for (let i = 0; i < 4; i++){
      const x = w * 0.15 + i * w * 0.18, y = h * 0.78;
      g.fillStyle = '#4a3a2a';
      g.beginPath(); g.ellipse(x, y, 16, 8, 0, 0, TAU); g.fill();
      g.fillRect(x + 10, y - 18, 5, 20);
      g.beginPath(); g.ellipse(x + 14, y - 20, 7, 4, -0.5, 0, TAU); g.fill();
      g.fillRect(x - 12, y + 4, 3, 14); g.fillRect(x + 8, y + 4, 3, 14);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function backdropMesh({ w = 90, h = 26, z = -60, y = 6, track = true } = {}){
  const tex = outdoorBackdrop({ track });
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: true });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(0, y, z);
  return m;
}

/* ═══════════════════════════════════════════════════════════════
   1) 마구간 내부
   ═══════════════════════════════════════════════════════════════ */
function buildStableInterior({ envTex, horseTemplate, chars }){
  const scene = new THREE.Scene();
  scene.environment = envTex;
  scene.background = new THREE.Color(0x141110);
  const L = 44, Wd = 14, H = 6.8;
  baseLights(scene, { sky: 0xffe0b8, ground: 0x3a2f24, hemi: 0.75, amb: 0.4 });

  const wood = pbrMat('wood', { repeat: [10, 2] });
  const woodDark = pbrMat('wooddark', { repeat: [12, 2] });
  const stone = pbrMat('paving', { repeat: [12, 4] });
  const plaster = pbrMat('plaster', { repeat: [10, 2] });

  /* 바닥·천장·벽 */
  scene.add(plane(L, Wd, stone, 0, 0, 0, -Math.PI / 2));
  scene.add(plane(L, Wd, woodDark, 0, H, 0, Math.PI / 2));
  scene.add(plane(L, H, plaster, 0, H / 2, -Wd / 2));
  scene.add(plane(L, H, plaster, 0, H / 2, Wd / 2, 0, Math.PI));
  scene.add(plane(Wd, H, plaster, -L / 2, H / 2, 0, 0, Math.PI / 2));
  /* 웨인스코팅 */
  scene.add(plane(L, 1.5, wood, 0, 0.75, -Wd / 2 + 0.04));
  scene.add(plane(L, 1.5, wood, 0, 0.75, Wd / 2 - 0.04, 0, Math.PI));
  /* 통로 고무매트 */
  scene.add(plane(L - 4, 4.2, new THREE.MeshStandardMaterial({ color: 0x2f3032, roughness: 0.9 }), 0, 0.02, 0, -Math.PI / 2));

  /* ── 마방 6칸 (좌 3 + 우 3) ── */
  const iron = METAL(0x2b2f33, 0.5);
  const halfDoorMat = wood.clone(); halfDoorMat.color = new THREE.Color(0xc59a68);
  const nameList = (chars || []).map(c => c.name);
  const tintList = (chars || []).map(c => c.coat);
  const stallX = [-13, 0, 13];
  let hi = 0;
  for (const side of [-1, 1]){
    stallX.forEach((cx, idx) => {
      const zDoor = side * 2.9;
      /* 칸막이 벽 */
      [-5.5, 5.5].forEach(dx => {
        scene.add(box(0.16, H - 0.6, 4.2, woodDark, cx + dx, (H - 0.6) / 2, side * 5.0));
      });
      /* 마방 안쪽 바닥·어둠 */
      scene.add(box(10.6, 0.06, 4.0, new THREE.MeshStandardMaterial({ color: 0x3b332a, roughness: 1 }), cx, 0.04, side * 5.0));
      /* 마방 내부 조명 (말 머리가 보이도록 2.6m 높이) */
      if (idx !== 1){
        const stallLight = new THREE.PointLight(0xffc48a, 4.5, 8, 2);
        stallLight.position.set(cx, 3.3, side * 4.2); scene.add(stallLight);
      }
      /* 깔짚(짚베개) */
      const strawMat = new THREE.MeshStandardMaterial({ color: 0xc7a768, roughness: 1 });
      scene.add(box(9.6, 0.34, 3.9, strawMat, cx, 0.17, side * 5.0));
      /* 사료통·건초망 */
      const trough = box(1.6, 0.5, 0.6, METAL(0x7d848a, 0.4), cx, 0.42, side * 6.2);
      scene.add(trough);
      const hayNet = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa88f52, roughness: 1 }));
      hayNet.scale.set(1, 1.15, 1); hayNet.position.set(cx - 3.6, 1.55, side * 6.1); scene.add(hayNet);

      /* 더치도어: 하부 1.35m 원목 + 상부 철창 */
      scene.add(box(9.4, 1.35, 0.12, halfDoorMat, cx, 0.68, zDoor));
      for (let k = 0; k < 10; k++){
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.25, 5), iron);
        bar.position.set(cx - 4.3 + k * 0.95, 2.0, zDoor); scene.add(bar);
      }
      scene.add(box(9.6, 0.09, 0.1, iron, cx, 1.38, zDoor));
      scene.add(box(9.6, 0.09, 0.1, iron, cx, 2.65, zDoor));
      /* 문 상단 들보 + 번호 + 이름 */
      scene.add(box(10.4, 0.35, 0.4, woodDark, cx, 3.05, zDoor));
      const num = textSprite(String(hi + 1), { w: 96, h: 96, bg: 'rgba(30,26,20,0.92)', color: '#f2e3c2', font: 50, radius: 12 });
      num.scale.set(0.62, 0.62, 1); num.position.set(cx - 4.2, 2.68, zDoor - side * 0.45); scene.add(num);
      const nm = textSprite(nameList[hi] || '비서', { w: 256, h: 96, bg: 'rgba(28,22,16,0.92)', color: '#f2e2c0', font: 44, radius: 10 });
      nm.scale.set(1.9, 0.52, 1); nm.position.set(cx + 0.6, 2.68, zDoor - side * 0.45); scene.add(nm);

      /* 말 — 마방 문 앞까지 나와 고개를 내민 구도 */
      if (horseTemplate){
        const h = instantiateHorse(horseTemplate, { tint: tintList[hi] || '#8a6a45', height: 2.32 });
        if (h){
          h.position.set(cx + (idx - 1) * 0.35, 0.34, side * 3.7);
          h.rotation.y = (side > 0 ? Math.PI : 0) + (side > 0 ? 0.16 : -0.16);
          scene.add(h);
          const mx = new THREE.AnimationMixer(h);
          const cm = {};
          (h.userData.clips || []).forEach(cl => { const n = String(cl.name || '').split('|').pop().toLowerCase(); if (!cm[n]) cm[n] = cl; });
          const cl = cm['idle_headlow'] || cm['idle'] || cm['eating'];
          if (cl){ const a = mx.clipAction(cl); a.play(); a.time = Math.random() * 1.4; mx.timeScale = 0.7; }
          h.userData.mixer = mx;
        }
      }
      /* 건초·물통 */
      if (idx === 0){
        const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.2, 12), new THREE.MeshStandardMaterial({ color: 0xC9A24A, roughness: 1 }));
        hay.rotation.z = Math.PI / 2; hay.position.set(cx + side * 2.2, 0.7, side * 5.6); hay.castShadow = true; scene.add(hay);
      }
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.35, 12), METAL(0x9aa0a4, 0.35));
      bucket.position.set(cx - 4.6, 0.18, zDoor - side * 0.5); scene.add(bucket);
      hi++;
    });
  }

  /* 지붕 트러스 (X 간격) */
  for (let x = -18; x <= 18; x += 6){
    scene.add(box(0.24, 0.24, Wd + 18, woodDark, x, H - 0.45, 0));
    for (const sd of [-1, 1]){
      const diag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, 0.14), woodDark);
      diag.position.set(x, H - 1.7, sd * Wd * 0.3);
      diag.rotation.x = sd * 0.5; scene.add(diag);
    }
    scene.add(box(0.16, 1.6, 0.16, woodDark, x, H - 1.2, 0));
  }
  /* 천창 (용마루) */
  const skyMat = new THREE.MeshBasicMaterial({ color: 0xcfdbe4, toneMapped: true });
  for (let x = -16; x <= 16; x += 4){
    scene.add(plane(1.6, 2.6, skyMat, x, H - 0.04, 0, Math.PI / 2));
  }
  /* 펜던트 조명 (통로 중앙, X 간격) */
  for (let x = -16; x <= 16; x += 6){
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.4, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x2c2a26, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }));
    shade.position.set(x, H - 1.8, 0); scene.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfff0cc, emissive: 0xffc07a, emissiveIntensity: 3.0 }));
    bulb.position.set(x, H - 2.02, 0); scene.add(bulb);
    if (x === -16 || x === 2 || x === 14){
      const pl = new THREE.PointLight(0xffc98a, 26, 18, 2);
      pl.position.set(x, H - 2.1, 0); scene.add(pl);
    }
    scene.add(box(0.03, 1.4, 0.03, iron, x, H - 0.85, 0));
  }

  /* 정문 (동쪽 끝) + 실외 */
  scene.add(plane(Wd + 4, 4.6, new THREE.MeshBasicMaterial({ map: outdoorBackdrop({ track: true }), toneMapped: true }), L / 2 - 0.5, 2.3, 0, 0, -Math.PI / 2));
  scene.add(box(0.55, 0.5, Wd + 4, woodDark, L / 2 - 0.7, 4.6, 0));
  [-1, 1].forEach(sd => scene.add(box(0.55, 4.6, 0.5, woodDark, L / 2 - 0.7, 2.3, sd * (Wd / 2 + 1.7))));
  const sunBeam = new THREE.Mesh(new THREE.PlaneGeometry(8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe6bd, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
  sunBeam.rotation.x = -Math.PI / 2; sunBeam.position.set(15, 0.05, 0); scene.add(sunBeam);
  const doorLight = new THREE.PointLight(0xffe2b8, 16, 16, 2); doorLight.position.set(19, 3, 0); scene.add(doorLight);

  /* 장비 카트·화분·안장 */
  const cart = new THREE.Group();
  cart.position.set(-16, 0, 4.6);
  cart.add(box(1.4, 0.1, 0.8, METAL(0x6a6f72, 0.5), 0, 0.95, 0));
  [[-0.55, 0.3], [0.55, 0.3], [-0.55, -0.3], [0.55, -0.3]].forEach(([x, z]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10), METAL(0x2c2f31, 0.6));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.12, z); cart.add(wheel);
  });
  cart.add(box(0.5, 0.4, 0.4, new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.8 }), -0.3, 1.2, 0));
  cart.add(box(0.35, 0.3, 0.35, new THREE.MeshStandardMaterial({ color: 0x8b6a44, roughness: 0.8 }), 0.35, 1.15, 0));
  scene.add(cart);
  for (const [x, z] of [[-L / 2 + 1.2, -Wd / 2 + 1.2], [L / 2 - 3.5, Wd / 2 - 1.2], [-L / 2 + 1.2, Wd / 2 - 1.2]]){
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.75, 14), pbrMat('concrete', { repeat: [1, 1] }));
    pot.position.set(x, 0.38, z); scene.add(pot);
    const bush = new THREE.Mesh(makeShrubGeometry(4), BUSH_MAT());
    bush.scale.setScalar(1.3); bush.position.set(x, 0.95, z); scene.add(bush);
  }
  for (const side of [-1, 1]){
    for (let i = 0; i < 3; i++){
      const x = -12 + i * 12;
      scene.add(box(0.1, 0.1, 1.0, iron, x, 2.9, side * (Wd / 2 - 0.3)));
      const saddle = box(0.45, 0.28, 0.4, LEATHER(i % 2 ? 0x6b4226 : 0x3b2a1c), x, 2.6, side * (Wd / 2 - 0.4));
      scene.add(saddle);
    }
  }

  const cam = { pos: new THREE.Vector3(-19.6, 1.62, 0.6), target: new THREE.Vector3(21.5, 1.35, 0.2), fov: 50 };
  const update = (dt) => {
    scene.traverse(o => { if (o.userData && o.userData.mixer) o.userData.mixer.update(dt); });
  };
  mergeStatic(scene);
  return { key: 'stable', scene, cam, update };
}

/* ═══════════════════════════════════════════════════════════════
   2) 지시센터(운영본부) 내부
   ═══════════════════════════════════════════════════════════════ */
function buildHQInterior({ envTex, getData }){
  const scene = new THREE.Scene();
  scene.environment = envTex;
  scene.background = new THREE.Color(0x1b1a18);
  const W = 22, D = 13, H = 3.9;
  baseLights(scene, { sky: 0xffe9cf, ground: 0x3b3229, hemi: 0.45, amb: 0.28 });

  const floor = pbrMat('wooddark', { repeat: [14, 9] });
  scene.add(plane(W, D, floor, 0, 0, 0, -Math.PI / 2));
  const wallMat = pbrMat('plaster', { repeat: [8, 2] });
  const woodLouver = pbrMat('wood', { repeat: [3, 4] });
  /* 뒤 벽 (화면) */
  scene.add(plane(W, H, wallMat, 0, H / 2, -D / 2, 0, 0));
  /* 좌우 벽 */
  scene.add(plane(D, H, wallMat, -W / 2, H / 2, 0, 0, Math.PI / 2));
  scene.add(plane(D, H, wallMat, W / 2, H / 2, 0, 0, -Math.PI / 2));
  /* 천장 */
  scene.add(plane(W, D, new THREE.MeshStandardMaterial({ color: 0xe8e2d5, roughness: 0.9 }), 0, H, 0, Math.PI / 2));

  /* 앞 유리벽 + 실외 */
  scene.add(plane(W, H, new THREE.MeshBasicMaterial({ map: outdoorBackdrop({ track: true }), toneMapped: true }), 0, H / 2 + 0.1, D / 2 + 0.4));
  scene.add(plane(W, H, GLASS(0xaccad6, 0.22), 0, H / 2, D / 2 - 0.05));
  for (let i = 0; i < 7; i++) scene.add(box(0.1, H, 0.14, METAL(0x2c3033, 0.5), -W / 2 + 1.5 + i * (W - 3) / 6, H / 2, D / 2 - 0.1));
  scene.add(box(W, 0.12, 0.16, METAL(0x2c3033, 0.5), 0, H - 0.1, D / 2 - 0.1));
  scene.add(box(W, 0.12, 0.16, METAL(0x2c3033, 0.5), 0, 0.35, D / 2 - 0.1));

  /* 목재 루버 (좌우 벽 + 후면 상단) */
  for (let i = 0; i < 14; i++){
    scene.add(box(0.06, H - 0.4, 0.18, woodLouver, -W / 2 + 0.4 + i * (W - 0.8) / 13, H / 2, -D / 2 + 0.16));
  }
  /* 뒤 벽 하단 목재 패널 */
  scene.add(box(W - 1, 1.1, 0.12, woodLouver, 0, 0.55, -D / 2 + 0.1));

  /* ── 대형 멀티 월 스크린 ── */
  const screenW = 12.4, screenH = 2.9, screenY = 2.15, screenZ = -D / 2 + 0.2;
  const screenBg = box(screenW + 0.3, screenH + 0.3, 0.08, new THREE.MeshStandardMaterial({ color: 0x0c0f12, roughness: 0.35, metalness: 0.4 }), 0, screenY, screenZ);
  scene.add(screenBg);
  const mkPanel = (w) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 640;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, screenH),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    scene.add(mesh);
    return { c, g: c.getContext('2d'), tex, mesh };
  };
  const panelL = mkPanel(3.3), panelC = mkPanel(5.2), panelR = mkPanel(3.3);
  panelL.mesh.position.set(-4.55, screenY, screenZ + 0.06);
  panelC.mesh.position.set(0, screenY, screenZ + 0.06);
  panelR.mesh.position.set(4.55, screenY, screenZ + 0.06);

  const drawPanels = () => {
    const data = getData ? getData() : { chars: [], tasks: [] };
    const chars = data.chars || [], tasks = data.tasks || [];
    const work = chars.filter(c => c.status === 'work' || c.status === 'done').length;
    const avg = chars.length ? Math.round(chars.reduce((s, c) => s + (c.progress || 0), 0) / chars.length) : 0;

    /* 좌: KPI */
    let g = panelL.g, w = 1024, h = 640;
    g.fillStyle = '#0e1418'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8fb8cc'; g.font = `700 34px ${KFONT}`; g.fillText('OPERATIONS', 40, 62);
    g.fillStyle = '#e9f2f6'; g.font = `700 150px ${KFONT}`; g.fillText(avg + '%', 40, 230);
    g.fillStyle = '#9fb2bd'; g.font = `500 30px ${KFONT}`; g.fillText('평균 진행률', 42, 275);
    /* 도넛 */
    g.lineWidth = 34; g.strokeStyle = '#1f2c33';
    g.beginPath(); g.arc(300, 460, 120, 0, TAU); g.stroke();
    g.strokeStyle = '#54d39a'; g.beginPath(); g.arc(300, 460, 120, -Math.PI / 2, -Math.PI / 2 + TAU * avg / 100); g.stroke();
    g.fillStyle = '#eaf7f1'; g.font = `700 54px ${KFONT}`; g.textAlign = 'center'; g.fillText(avg + '%', 300, 480); g.textAlign = 'left';
    g.fillStyle = '#9fb2bd'; g.font = `600 30px ${KFONT}`;
    g.fillText('주행 ' + work + ' · 완료 ' + tasks.filter(t => t.status === '완료').length, 40, 590);

    /* 중앙: 트랙 조감도 */
    g = panelC.g; w = 1024; h = 640;
    g.fillStyle = '#0b1210'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8fb8cc'; g.font = `700 30px ${KFONT}`; g.fillText('RACE COURSE · LIVE', 34, 52);
    g.strokeStyle = '#2b3b33'; g.lineWidth = 2; g.strokeRect(24, 74, w - 48, h - 100);
    /* 트랙 */
    g.strokeStyle = '#3d5a3c'; g.lineWidth = 58; g.beginPath(); g.ellipse(w / 2, h / 2 + 20, w * 0.36, h * 0.29, 0, 0, TAU); g.stroke();
    g.strokeStyle = '#c9a778'; g.lineWidth = 40; g.beginPath(); g.ellipse(w / 2, h / 2 + 20, w * 0.36, h * 0.29, 0, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.beginPath(); g.ellipse(w / 2, h / 2 + 20, w * 0.36, h * 0.29, 0, 0, TAU); g.stroke();
    /* 말 점 (진행률) */
    chars.forEach((c, i) => {
      const p = c.progress != null ? c.progress / 100 : 0;
      const deg = (200 + 160 * p) * Math.PI / 180;
      const x = w / 2 + Math.cos(deg) * w * 0.36, y = h / 2 + 20 + Math.sin(deg) * h * 0.29;
      g.fillStyle = c.primary || '#f2b705';
      g.beginPath(); g.arc(x, y, 9, 0, TAU); g.fill();
      g.fillStyle = '#08100c'; g.font = `700 13px ${KFONT}`; g.textAlign = 'center'; g.fillText(String(c.no), x, y + 4); g.textAlign = 'left';
    });
    g.fillStyle = '#6f8a7a'; g.font = `500 20px ${KFONT}`; g.fillText('PICKLE OFFICE · 실시간 업무 진행률', 34, h - 22);

    /* 우: 업무 목록 */
    g = panelR.g; w = 1024; h = 640;
    g.fillStyle = '#0e1418'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8fb8cc'; g.font = `700 30px ${KFONT}`; g.fillText('TASKS', 34, 58);
    tasks.slice(0, 6).forEach((t, i) => {
      const y = 110 + i * 84;
      g.fillStyle = '#16212a'; g.fillRect(28, y - 34, w - 56, 68);
      g.fillStyle = '#dfe9ee'; g.font = `600 24px ${KFONT}`;
      const title = String(t.title || '').slice(0, 20);
      g.fillText(title, 44, y + 2);
      g.fillStyle = '#7f93a0'; g.font = `500 18px ${KFONT}`;
      g.fillText(String(t.owner || '') + ' · ' + String(t.status || ''), 44, y + 26);
      const pr = t.progress == null ? 0 : t.progress;
      g.fillStyle = '#1d2b34'; g.fillRect(w - 300, y - 6, 230, 12);
      g.fillStyle = pr >= 100 ? '#54d39a' : '#e0b25a'; g.fillRect(w - 300, y - 6, 230 * pr / 100, 12);
      g.fillStyle = '#b8c8d2'; g.font = `600 18px ${KFONT}`; g.textAlign = 'right';
      g.fillText(t.progress == null ? '미확인' : pr + '%', w - 44, y + 26); g.textAlign = 'left';
    });

    [panelL, panelC, panelR].forEach(p => { p.tex.needsUpdate = true; });
  };
  drawPanels();
  scene.userData.panels = [panelL, panelC, panelR];

  /* 스크린 위 조명 */
  const glow = new THREE.PointLight(0x7fd0e8, 3.2, 14, 2);
  glow.position.set(0, 2.4, screenZ + 2.4); scene.add(glow);

  /* ── 곡선형 관제 데스크 + 실데이터 모니터 ── */
  const deskMat = pbrMat('wooddark', { repeat: [6, 2] });
  const deskDark = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.6 });
  const deskMetal = METAL(0x3c4146, 0.42);
  const curved = new THREE.Group();
  const R = 6.3;

  /* 모니터 화면(캔버스) — 실제 업무 데이터 */
  const monLabels = ['진행률', '업무', '토큰', '레이스', '일정', '알림', 'KPI'];
  const monTex = monLabels.map(label => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 200;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return { label, c, t };
  });
  const drawMonitors = () => {
    const data = getData ? getData() : { chars: [], tasks: [] };
    const chars = data.chars || [], tasks = data.tasks || [];
    const avg = chars.length ? Math.round(chars.reduce((s, c) => s + (c.progress || 0), 0) / chars.length) : 0;
    monTex.forEach((m, i) => {
      const g = m.c.getContext('2d'), w = 320, h = 200;
      g.fillStyle = '#0b1418'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#16232b'; g.fillRect(0, 0, w, 34);
      g.fillStyle = '#9fc4d6'; g.font = `700 17px ${KFONT}`; g.fillText(m.label, 12, 23);
      g.fillStyle = '#3a5560'; g.fillRect(12, h - 14, w - 24, 3);
      if (i === 0){
        g.fillStyle = '#eaf5f9'; g.font = `700 74px ${KFONT}`; g.fillText(avg + '%', 16, 118);
        g.fillStyle = '#5fd6a2'; g.fillRect(16, 138, (w - 32) * avg / 100, 9);
        g.fillStyle = '#7f97a4'; g.font = `500 15px ${KFONT}`; g.fillText('평균 진행률', 16, 172);
      } else if (i === 1){
        tasks.slice(0, 4).forEach((t, k) => {
          const y = 62 + k * 33;
          g.fillStyle = '#dfe9ee'; g.font = `600 16px ${KFONT}`; g.fillText(String(t.title || '').slice(0, 13), 12, y);
          g.fillStyle = '#243540'; g.fillRect(w - 92, y - 12, 78, 8);
          g.fillStyle = (t.progress || 0) >= 100 ? '#54d39a' : '#e0b25a'; g.fillRect(w - 92, y - 12, 78 * (t.progress || 0) / 100, 8);
        });
      } else if (i === 2){
        chars.slice(0, 3).forEach((c, k) => {
          const y = 70 + k * 42;
          g.fillStyle = c.primary || '#9fb2bd'; g.fillRect(12, y - 18, 6, 24);
          g.fillStyle = '#dfe9ee'; g.font = `600 16px ${KFONT}`; g.fillText(String(c.name || ''), 26, y);
          g.fillStyle = '#7f97a4'; g.font = `500 14px ${KFONT}`; g.fillText((c.progress == null ? '미확인' : c.progress + '%'), 110, y);
        });
      } else if (i === 3){
        g.strokeStyle = '#2f4a3a'; g.lineWidth = 12; g.beginPath(); g.ellipse(w / 2, h / 2 + 10, 100, 52, 0, 0, TAU); g.stroke();
        g.strokeStyle = '#c9a778'; g.lineWidth = 8; g.beginPath(); g.ellipse(w / 2, h / 2 + 10, 100, 52, 0, 0, TAU); g.stroke();
        chars.forEach((c, k) => {
          const p = (c.progress || 0) / 100, a = (200 + 160 * p) * Math.PI / 180;
          g.fillStyle = c.primary || '#f2b705'; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 100, h / 2 + 10 + Math.sin(a) * 52, 5, 0, TAU); g.fill();
        });
      } else {
        for (let k = 0; k < 5; k++){
          g.fillStyle = '#16232b'; g.fillRect(12, 50 + k * 27, w - 24, 20);
          g.fillStyle = ['#54d39a', '#7bc6de', '#e0b25a', '#a78bfa', '#8a9aa3'][k]; g.fillRect(18, 55 + k * 27, 4, 10);
          g.fillStyle = '#a8bcc7'; g.font = `500 13px ${KFONT}`; g.fillText(['포포', '슈슈', '슈디', '피티', '페페'][k] + ' · ' + (k % 2 ? '대기' : '업무 중'), 30, 66 + k * 27);
        }
      }
      m.t.needsUpdate = true;
    });
  };
  drawMonitors();

  for (let i = 0; i < 7; i++){
    const a = -0.55 + i * 0.185;
    const px = Math.sin(a) * R, pz = -3.2 + Math.cos(a) * R - R;
    /* 상판 + 모뎀시 패널 + 접지 다리 */
    const seg = box(1.58, 0.1, 1.05, deskMat, px, 1.0, pz); seg.rotation.y = -a; curved.add(seg);
    const mod = box(1.48, 0.82, 0.06, deskDark, px, 0.55, pz - 0.42); mod.rotation.y = -a; curved.add(mod);
    [-0.66, 0.66].forEach(dx => {
      const leg = box(0.07, 1.0, 0.07, deskMetal, px + Math.cos(-a) * dx, 0.5, pz + Math.sin(-a) * dx);
      curved.add(leg);
    });
    /* 모니터 */
    const mon = new THREE.Group();
    mon.position.set(px, 1.42, pz - 0.1);
    mon.rotation.y = -a;
    mon.add(box(0.34, 0.02, 0.22, deskDark, 0, -0.36, 0.02));
    mon.add(box(0.05, 0.32, 0.05, deskDark, 0, -0.2, -0.02));
    mon.add(box(0.98, 0.6, 0.045, deskDark, 0, 0.08, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.54), new THREE.MeshBasicMaterial({ map: monTex[i % monTex.length].t, toneMapped: false }));
    scr.position.z = 0.025; mon.add(scr);
    curved.add(mon);
    /* 키보드·마우스·헤드셋·서류·머그 */
    const kb = box(0.46, 0.02, 0.16, new THREE.MeshStandardMaterial({ color: 0x1e2429, roughness: 0.6 }), px - 0.1, 1.06, pz + 0.3); kb.rotation.y = -a; curved.add(kb);
    const mouse = box(0.07, 0.03, 0.11, new THREE.MeshStandardMaterial({ color: 0x1e2429, roughness: 0.5 }), px + 0.22, 1.06, pz + 0.3); curved.add(mouse);
    const hs = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 16, Math.PI), deskDark);
    hs.position.set(px - 0.55, 1.11, pz + 0.28); hs.rotation.x = Math.PI / 2; curved.add(hs);
    const paper = box(0.24, 0.012, 0.32, new THREE.MeshStandardMaterial({ color: 0xf0ebdd, roughness: 0.9 }), px + 0.6, 1.06, pz - 0.05); paper.rotation.y = -a + 0.2; curved.add(paper);
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.11, 12), new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.45 }));
    mug.position.set(px + 0.62, 1.11, pz + 0.28); curved.add(mug);
    if (i % 2 === 0){
      curved.add(officeChair({ x: px * 1.02, z: pz + 1.05, rot: -a + Math.PI }));
    }
  }
  scene.add(curved);

  /* 대표님 책상 (전경) */
  const ceo = new THREE.Group();
  ceo.position.set(0, 0, 3.5);
  const ceoT = tableTop({ w: 2.8, d: 1.25, h: 0.76, mat: WOOD(0x3f2d1e), leg: 'panel' });
  ceo.add(ceoT);
  /* 노트북·서류·명패·화분·머그 */
  const lap = new THREE.Group(); lap.position.set(-0.35, 0.76, 0.05);
  lap.add(box(0.42, 0.02, 0.3, deskDark, 0, 0, 0));
  const lid = box(0.42, 0.27, 0.015, deskDark, 0, 0.14, -0.15); lid.rotation.x = -0.22; lap.add(lid);
  const lapScr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.23), new THREE.MeshBasicMaterial({ color: 0x2a4a58, toneMapped: false }));
  lapScr.position.set(0, 0.14, -0.14); lapScr.rotation.x = -0.22; lap.add(lapScr);
  ceo.add(lap);
  ceo.add(box(0.3, 0.015, 0.42, new THREE.MeshStandardMaterial({ color: 0xf1ead9, roughness: 0.9 }), 0.55, 0.77, 0.05));
  ceo.add(box(0.34, 0.14, 0.14, new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.8 }), 0.2, 0.83, -0.32));
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.45 }));
  mug.position.set(-0.98, 0.82, 0.1); ceo.add(mug);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.22, 12), pbrMat('concrete', { repeat: [1, 1] }));
  pot.position.set(1.15, 0.87, -0.2); ceo.add(pot);
  scene.add(ceo);
  scene.add(officeChair({ x: 0, z: 4.85, rot: Math.PI, leather: 0x3a2c22 }));

  /* 바닥 러그·화분 */
  scene.add(plane(9, 6, new THREE.MeshStandardMaterial({ color: 0x54463a, roughness: 0.95 }), 0, 0.02, 2.2, -Math.PI / 2));
  for (const [x, z] of [[-W / 2 + 1.3, -D / 2 + 1], [W / 2 - 1.3, -D / 2 + 1], [-W / 2 + 1.3, D / 2 - 1.2], [W / 2 - 1.3, D / 2 - 1.2]]){
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.8, 14), pbrMat('concrete', { repeat: [1, 1] }));
    pot.position.set(x, 0.4, z); scene.add(pot);
    const bush = new THREE.Mesh(makeShrubGeometry(6), BUSH_MAT());
    bush.scale.setScalar(1.0); bush.position.set(x, 0.95, z); scene.add(bush);
  }
  /* 천장: 어두운 흡음 패널 + 매립형 선형 조명 */
  scene.add(plane(W - 0.4, D - 0.4, new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.95, emissive: 0x272420, emissiveIntensity: 1 }), 0, H - 0.02, 0, Math.PI / 2));
  for (let i = 0; i < 4; i++){
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, D - 4),
      new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe0a8, emissiveIntensity: 1.7 }));
    line.position.set(-W / 2 + 3 + i * (W - 6) / 3, H - 0.06, 0); scene.add(line);
    const slot = box(0.34, 0.06, D - 3.4, new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.9 }), -W / 2 + 3 + i * (W - 6) / 3, H - 0.04, 0);
    scene.add(slot);
  }
  for (const px of [-6, 0, 6]){
    const topLight = new THREE.PointLight(0xffe6c0, 9, 18, 2);
    topLight.position.set(px, H - 0.5, 0.5); scene.add(topLight);
  }
  const fill = new THREE.PointLight(0xfff0d8, 5, 16, 2); fill.position.set(0, 2.2, -1.5); scene.add(fill);

  /* 카메라 */
  const cam = { pos: new THREE.Vector3(0, 1.72, 6.1), target: new THREE.Vector3(0, 1.5, -6.2), fov: 60 };

  let acc = 9;
  const update = (dt) => {
    acc += dt;
    if (acc > 1.4){ acc = 0; drawPanels(); drawMonitors(); }
  };
  mergeStatic(scene);
  return { key: 'hq', scene, cam, update };
}

/* ═══════════════════════════════════════════════════════════════
   3) 협업센터(클럽하우스) 내부
   ═══════════════════════════════════════════════════════════════ */
function buildClubInterior({ envTex, getData }){
  const scene = new THREE.Scene();
  scene.environment = envTex;
  scene.background = new THREE.Color(0x20201d);
  const W = 21, D = 12, H = 4.3;
  baseLights(scene, { sky: 0xffedd6, ground: 0x463a2c, hemi: 0.55, amb: 0.25 });

  const floor = pbrMat('wood', { repeat: [12, 8] });
  scene.add(plane(W, D, floor, 0, 0, 0, -Math.PI / 2));
  const wallMat = pbrMat('plaster', { repeat: [8, 2] });
  const wood = pbrMat('wooddark', { repeat: [6, 2] });
  scene.add(plane(W, H, wallMat, 0, H / 2, -D / 2, 0, 0));   /* 뒤 */
  scene.add(plane(D, H, wood, -W / 2, H / 2, 0, 0, Math.PI / 2));
  scene.add(plane(D, H, wallMat, W / 2, H / 2, 0, 0, -Math.PI / 2));
  scene.add(plane(W, D, new THREE.MeshStandardMaterial({ color: 0xe9e2d4, roughness: 0.9 }), 0, H, 0, Math.PI / 2));

  /* 앞 유리벽 (트랙 쪽) + 테라스 */
  scene.add(plane(W + 14, 18, new THREE.MeshBasicMaterial({ map: outdoorBackdrop({ track: true }), toneMapped: true }), 0, 5.0, 24, 0, Math.PI));
  scene.add(plane(W, H, GLASS(0xb2ced8, 0.18), 0, H / 2, D / 2 - 0.06));
  for (let i = 0; i < 8; i++) scene.add(box(0.09, H, 0.12, METAL(0x2b2f32, 0.5), -W / 2 + 1.2 + i * (W - 2.4) / 7, H / 2, D / 2 - 0.1));
  scene.add(box(W, 0.14, 0.16, METAL(0x2b2f32, 0.5), 0, H - 0.12, D / 2 - 0.1));

  /* 파라솔 (테라스, 유리 너머) */
  for (const [x, z] of [[-7, D / 2 + 4.5], [0, D / 2 + 4.5], [7, D / 2 + 4.5]]){
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 8), METAL(0x6b5a45, 0.5));
    pole.position.set(x, 1.6, z); scene.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.0, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xefe5d0, roughness: 0.9, side: THREE.DoubleSide }));
    top.position.set(x, 3.2, z); top.castShadow = true; scene.add(top);
  }

  /* 긴 회의 테이블 (트레슬 다리) */
  const tableMat = new THREE.MeshPhysicalMaterial({ color: 0x4e3722, roughness: 0.32, clearcoat: 0.65, clearcoatRoughness: 0.22, envMapIntensity: 0.9 });
  scene.add(tableTop({ w: 7.6, d: 2.0, h: 0.76, mat: tableMat, leg: 'panel' }));
  scene.children[scene.children.length - 1].position.z = -1.2;
  /* 의자 10개 */
  for (let i = 0; i < 5; i++){
    for (const side of [-1, 1]){
      scene.add(diningChair({ x: -2.9 + i * 1.45, z: -1.2 + side * 1.55, rot: side > 0 ? 0 : Math.PI }));
      /* 자리 세팅: 접시·글래스·냅킨 */
      const px = -2.9 + i * 1.45, pz = -1.2 + side * 0.62;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.015, 20), new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.35 }));
      plate.position.set(px, 0.82, pz); scene.add(plate);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.12, 12), new THREE.MeshPhysicalMaterial({ color: 0xdfeef4, transmission: 0.8, roughness: 0.05, transparent: true, opacity: 0.7 }));
      glass.position.set(px + 0.2, 0.86, pz - 0.12); scene.add(glass);
      const nap = box(0.14, 0.01, 0.18, new THREE.MeshStandardMaterial({ color: 0xdcd2bd, roughness: 0.9 }), px - 0.2, 0.82, pz - 0.06);
      nap.rotation.y = 0.3; scene.add(nap);
    }
  }
  /* 테이블 러너·센터피스·촛대 */
  scene.add(box(6.8, 0.012, 0.5, new THREE.MeshStandardMaterial({ color: 0x6d5540, roughness: 0.95 }), 0, 0.82, -1.2));
  for (const x of [-2, 0, 2]){
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.24, 14), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.4 }));
    vase.position.set(x, 0.94, -1.2); scene.add(vase);
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshStandardMaterial({ color: 0x6d8f5a, roughness: 0.9 }));
    bud.position.set(x, 1.1, -1.2); scene.add(bud);
  }

  /* 가죽 소파 라운지 (오른쪽) + 러그·커피 테이블 */
  scene.add(plane(7.2, 5.2, new THREE.MeshStandardMaterial({ color: 0x7d6a54, roughness: 1 }), 5.2, 0.02, 1.2, -Math.PI / 2));
  scene.add(sofa({ x: 6.8, z: 2.6, rot: 0, w: 3.4, d: 1.15 }));
  scene.add(sofa({ x: 2.6, z: 3.0, rot: -Math.PI / 2, w: 2.4, d: 1.05, mat: LEATHER(0x6f4e33) }));
  scene.add(tableTop({ x: 5.0, z: 0.9, w: 1.7, d: 0.95, h: 0.42, mat: pbrMat('wood', { repeat: [2, 1] }), leg: 'panel' }));
  const tray = box(0.5, 0.03, 0.34, METAL(0xb9a882, 0.35), 5.0, 0.5, 0.9); scene.add(tray);
  scene.add(box(0.22, 0.12, 0.14, new THREE.MeshStandardMaterial({ color: 0x2f3a33, roughness: 0.7 }), 4.75, 0.58, 0.95));
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.04, 14), METAL(0x2c2c2a, 0.4));
  lampBase.position.set(6.9, 0.03, 0.2); scene.add(lampBase);
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 8), METAL(0x2c2c2a, 0.4));
  lampPole.position.set(6.9, 0.78, 0.2); scene.add(lampPole);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.3, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf5e8cf, emissive: 0xffc98a, emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 0.8 }));
  shade.position.set(6.9, 1.6, 0.2); scene.add(shade);
  const lampL = new THREE.PointLight(0xffcf9a, 6, 7, 2); lampL.position.set(6.9, 1.45, 0.2); scene.add(lampL);

  /* 바 카운터 (오른쪽 벽) + 스툴 */
  scene.add(box(5.6, 1.05, 0.62, pbrMat('wooddark', { repeat: [4, 1] }), W / 2 - 1.1, 0.52, -3.2));
  scene.add(box(5.8, 0.08, 0.7, new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.25, metalness: 0.5 }), W / 2 - 1.1, 1.09, -3.2));
  for (let i = 0; i < 3; i++){
    const sx = W / 2 - 2.9 + i * 1.7;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14), LEATHER(0x5a3a26));
    st.position.set(sx, 0.66, -2.35); scene.add(st);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.64, 8), METAL(0x33363a, 0.4));
    pole.position.set(sx, 0.33, -2.35); scene.add(pole);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.03, 14), METAL(0x33363a, 0.4));
    foot.position.set(sx, 0.015, -2.35); scene.add(foot);
  }
  /* 잔·병 선반 */
  scene.add(box(4.6, 0.05, 0.28, pbrMat('wood', { repeat: [4, 1] }), W / 2 - 1.15, 1.95, -3.42));
  for (let i = 0; i < 9; i++){
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8), new THREE.MeshStandardMaterial({ color: [0x3a5a3a, 0x5a3a2a, 0x6a6a3a][i % 3], roughness: 0.3, metalness: 0.1 }));
    b.position.set(W / 2 - 3.1 + i * 0.48, 2.1, -3.42); scene.add(b);
  }

  /* 벽면 차트 스크린 + 책장 */
  const c = document.createElement('canvas'); c.width = 768; c.height = 512;
  const cg = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const drawChart = () => {
    const d = getData ? getData() : { chars: [], tasks: [] };
    cg.fillStyle = '#101a1c'; cg.fillRect(0, 0, 768, 512);
    cg.fillStyle = '#8fb8cc'; cg.font = `700 26px ${KFONT}`; cg.fillText('TEAM PERFORMANCE', 30, 48);
    const chars = (d.chars || []).slice(0, 6);
    chars.forEach((ch, i) => {
      const y = 100 + i * 62;
      const p = ch.progress == null ? 0 : ch.progress;
      cg.fillStyle = '#dfe9ee'; cg.font = `600 20px ${KFONT}`; cg.fillText(ch.name, 30, y + 4);
      cg.fillStyle = '#22303a'; cg.fillRect(120, y - 12, 520, 16);
      cg.fillStyle = ch.primary || '#f2b705'; cg.fillRect(120, y - 12, 520 * p / 100, 16);
      cg.fillStyle = '#9fb2bd'; cg.font = `500 18px ${KFONT}`; cg.textAlign = 'right';
      cg.fillText(ch.progress == null ? '미확인' : p + '%', 740, y + 4); cg.textAlign = 'left';
    });
    tex.needsUpdate = true;
  };
  drawChart();
  const scrMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.9), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  scrMesh.position.set(-W / 2 + 0.07, 2.5, -2.2); scrMesh.rotation.y = Math.PI / 2;
  scene.add(scrMesh);
  /* 책장 */
  const shelf = new THREE.Group();
  shelf.position.set(-W / 2 + 0.5, 0, 2.8);
  for (let i = 0; i < 4; i++){
    shelf.add(box(0.7, 0.06, 2.6, wood, 0, 0.7 + i * 0.7, 0));
    for (let k = 0; k < 12; k++){
      const bk = box(0.5, 0.4 + Math.random() * 0.15, 0.09,
        new THREE.MeshStandardMaterial({ color: [0x7a3b32, 0x35535a, 0x8a7443, 0x4a5a3a][k % 4], roughness: 0.9 }),
        0, 0.93 + i * 0.7, -1.1 + k * 0.2);
      shelf.add(bk);
    }
  }
  scene.add(shelf);

  /* 링 펜던트 (작게·은은하게) */
  for (const x of [-3.4, 0.2, 3.6]){
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.035, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: 0xffc98a, emissiveIntensity: 1.1, roughness: 0.4 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(x, H - 1.25, -1.2);
    scene.add(ring);
    scene.add(box(0.02, 1.25, 0.02, METAL(0x2a2a28, 0.5), x, H - 0.62, -1.2));
    const pl = new THREE.PointLight(0xffc98a, 3.2, 9, 2);
    pl.position.set(x, H - 1.45, -1.2); scene.add(pl);
  }
  /* 화분 */
  for (const [x, z] of [[-W / 2 + 1.1, D / 2 - 1.2], [W / 2 - 1.1, D / 2 - 1.2], [-W / 2 + 1.1, -D / 2 + 1.2]]){
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.85, 14), pbrMat('concrete', { repeat: [1, 1] }));
    pot.position.set(x, 0.42, z); scene.add(pot);
    const bush = new THREE.Mesh(makeShrubGeometry(8), BUSH_MAT());
    bush.scale.setScalar(1.8); bush.position.set(x, 1.05, z); scene.add(bush);
  }

  /* 천장 목재 슬랫 + 매립 스포트 */
  for (let i = 0; i < 26; i++){
    scene.add(box(W - 1.2, 0.05, 0.09, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.85 }), 0, H - 0.06, -D / 2 + 0.6 + i * (D - 1.2) / 25));
  }
  for (const px of [-6, 0, 6]){
    const pl = new THREE.PointLight(0xffd8a8, 7, 14, 2); pl.position.set(px, H - 0.9, 0); scene.add(pl);
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0x1f1f1d, emissive: 0xffd9a0, emissiveIntensity: 1.2 }));
    spot.position.set(px, H - 0.12, 0); scene.add(spot);
  }
  /* 벽 스콘 */
  for (const [sx, sz] of [[-W / 2 + 0.15, -2.2], [-W / 2 + 0.15, 2.2]]){
    scene.add(box(0.1, 0.32, 0.18, new THREE.MeshStandardMaterial({ color: 0x3a3530, emissive: 0xffb877, emissiveIntensity: 0.9 }), sx, 2.2, sz));
    const l = new THREE.PointLight(0xffc98a, 3, 6, 2); l.position.set(sx + 0.3, 2.2, sz); scene.add(l);
  }
  /* 벽 아트 */
  for (const [ax, az, ry] of [[-W / 2 + 0.08, 0.6, Math.PI / 2], [W / 2 - 0.08, 1.2, -Math.PI / 2]]){
    scene.add(box(0.06, 1.2, 1.8, new THREE.MeshStandardMaterial({ color: 0x2b2a26, roughness: 0.9 }), ax, 2.0, az));
    const art = box(0.03, 0.95, 1.55, new THREE.MeshStandardMaterial({ color: 0x8d7a5e, roughness: 0.95 }), ax + (ry > 0 ? 0.02 : -0.02), 2.0, az);
    scene.add(art);
  }
  const cam = { pos: new THREE.Vector3(-1.4, 1.6, -5.4), target: new THREE.Vector3(2.2, 1.5, 3.6), fov: 60 };
  let acc = 9;
  const update = (dt) => {
    acc += dt;
    if (acc > 1.6){ acc = 0; drawChart(); }
  };
  mergeStatic(scene);
  return { key: 'club', scene, cam, update };
}

export function buildInteriors({ envTex, horseTemplate, chars, getData }){
  return {
    stable: buildStableInterior({ envTex, horseTemplate, chars }),
    hq: buildHQInterior({ envTex, getData }),
    club: buildClubInterior({ envTex, getData })
  };
}
