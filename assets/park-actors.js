/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v11 배우(말·기수·대표님) + 연출
   - Three.js 공식 Horse.glb(모프 애니메이션)를 로컬 번들로 사용
   - 기수는 기존 초상 텍스처 유지 + 실크·헬멧·부츠·안장/굴레
   - 상태 머신·토스·골인 세리머니 계약은 v10b 그대로
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { clone as cloneSkinned } from '../vendor/SkeletonUtils.js';
import { TAU, DEG, clamp, canvasTex, KFONT } from './park-art.js';
import { TRACK, SITES, STABLE_SPOTS, CLUB_SPOTS, lanePoint, laneTangent } from './park-world.js';

const EASE = {
  linear: t => t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inOutQuad: t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inCubic: t => t * t * t,
  outBack: (t, s2 = 1.2) => 1 + (s2 + 1) * Math.pow(t - 1, 3) + s2 * Math.pow(t - 1, 2),
  inOutCubic: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
};

const HORSE_URL = 'assets/vendor/models/QuaterniusHorse.glb';
let HORSE_PROMISE = null;
export function loadHorseTemplate(){
  if (!HORSE_PROMISE){
    HORSE_PROMISE = new GLTFLoader().loadAsync(HORSE_URL).then(g => {
      g.scene.traverse(o => {
        if (o.isMesh){
          o.castShadow = true; o.receiveShadow = true;
          o.frustumCulled = false;
          if (o.material){
            o.material = o.material.clone();
            /* 원본 GLB 에 COLOR_0 이 없으므로 vertexColors 를 켜면 검게 나온다 */
            o.material.vertexColors = !!(o.geometry && o.geometry.attributes && o.geometry.attributes.color);
            o.material.roughness = 0.62;
            o.material.metalness = 0.02;
            o.material.envMapIntensity = 0.55;
          }
        }
      });
      return { scene: g.scene, clips: g.animations || [] };
    }).catch(() => null);
  }
  return HORSE_PROMISE;
}

/* 스킨드 메시의 실제(포즈 반영) 바운딩 박스.
   Quaternius GLB 는 Armature 에 100배 스케일이 들어 있어 정적 Box3 로 재면
   실제 렌더 크기와 100배 차이난다(말이 모래알만 해지던 원인). */
function skinnedBox(root){
  const bb = new THREE.Box3();
  const tmp = new THREE.Box3();
  let any = false;
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    try{
      if (o.skeleton) o.skeleton.update();
      o.computeBoundingBox();
      if (o.boundingBox){
        tmp.copy(o.boundingBox).applyMatrix4(o.matrixWorld);
        bb.union(tmp); any = true;
      }
    }catch(e){}
  });
  if (!any) bb.setFromObject(root);
  return bb;
}

export function instantiateHorse(template, { tint = '#8a6a45', height = 2.32, faceFlip = false } = {}){
  if (!template || !template.scene) return null;
  const root = cloneSkinned(template.scene);
  /* 실제 스킨 포즈 기준 높이로 정규화 */
  let bb = template.__skinBox;
  if (!bb){
    bb = skinnedBox(root);
    template.__skinBox = bb.clone();
  }
  const h0 = Math.max(0.001, bb.max.y - bb.min.y);
  const k = height / h0;
  root.scale.setScalar(k);
  root.position.y = -bb.min.y * k;
  root.traverse(o => {
    if (o.isMesh && o.material){
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = Array.isArray(o.material) ? mats.map(m => m.clone()) : mats[0].clone();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        m.roughness = 0.58; m.metalness = 0.02; m.envMapIntensity = 0.5;
        if (m.name === 'Main' || m.name === 'Main_Light') m.color = new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.25);
        if (m.name === 'Hair' || m.name === 'Main_Dark') m.color = new THREE.Color(tint).multiplyScalar(0.55);
      });
    }
  });
  /* 엔진 규약은 +Z 전방. Quaternius 원본도 +Z 전방(헤드 본 z=+1.21)이라
     π 회전을 넣으면 말이 꼬리부터 달리고 안장·굴레가 반대로 붙는다 → 회전 없음 */
  root.rotation.y = faceFlip ? Math.PI : 0;
  const holder = new THREE.Group();
  holder.add(root);
  if (faceFlip) holder.rotation.y = Math.PI;
  holder.userData.horseRoot = root;
  holder.userData.clips = template.clips;
  holder.userData.rawBox = { w: (bb.max.x - bb.min.x) * k, h: h0 * k, d: (bb.max.z - bb.min.z) * k };
  return holder;
}

/* 클립 이름 정규화 (Quaternius: Idle / Walk / Gallop / Idle_Headlow ...) */
export function clipMap(clips){
  const out = {};
  (clips || []).forEach(c => {
    const n = String(c.name || '').split('|').pop().toLowerCase();
    if (!out[n]) out[n] = c;
  });
  return out;
}

/* ── 나무 대신: 말 색 틴트 ── */
const HEAD_MAT_CACHE = {};
function headMaterial(url){
  if (!url) return null;
  if (HEAD_MAT_CACHE[url]) return HEAD_MAT_CACHE[url];
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  HEAD_MAT_CACHE[url] = m;
  return m;
}

/* 안장담요 패턴 (6인 2차 신호) */
function drawPad(g, w, h, sig, tack, accent){
  g.fillStyle = tack.pad || '#888';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = tack.stitch || '#fff';
  g.fillStyle = tack.stitch || '#fff';
  if (sig === 'square'){
    g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillRect(16, Math.round(h * 0.46), w - 32, 14);
    [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]].forEach(([x, y]) => {
      g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
    });
  } else if (sig === 'braid'){
    const n = 4, gap = 10, cw = (w - 40 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) g.fillRect(20 + i * (cw + gap), h * 0.36, cw, h * 0.28);
  } else if (sig === 'crop'){
    g.lineWidth = 7; g.beginPath();
    for (let i = 0; i < 6; i++){
      const a2 = -Math.PI / 2 + i * Math.PI / 3;
      const x = w / 2 + Math.cos(a2) * w * 0.3, y = h / 2 + Math.sin(a2) * h * 0.3;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath(); g.stroke();
  } else if (sig === 'white'){
    g.lineWidth = 6;
    [[0.34, 0.34, 0.16], [0.62, 0.42, 0.11], [0.46, 0.66, 0.08]].forEach(([cx, cy, r]) => {
      g.beginPath(); g.arc(w * cx, h * cy, w * r, 0, TAU); g.stroke();
    });
  } else if (sig === 'check'){
    g.strokeStyle = accent || '#FFF'; g.lineWidth = 16; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * 0.24, h * 0.54); g.lineTo(w * 0.44, h * 0.76); g.lineTo(w * 0.78, h * 0.24); g.stroke();
  } else if (sig === 'socks'){
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.24, 0, TAU); g.fill();
    g.fillStyle = tack.pad; g.beginPath(); g.arc(w / 2, h / 2, w * 0.1, 0, TAU); g.fill();
  } else {
    g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28);
  }
}

/* ═══════════════════════════════════════════════════════════════
   말 + 기수
   ═══════════════════════════════════════════════════════════════ */
export class Racer {
  constructor(scene, cfg, headUrl, horseTemplate){
    this.scene = scene;
    this.cfg = cfg;
    this.key = cfg.key;
    this.no = cfg.no;
    this.group = new THREE.Group();
    this.group.userData.pick = { type: 'char', key: cfg.key };
    const spot = STABLE_SPOTS[Math.max(0, cfg.no - 1)] ?? 0;
    this.group.position.set(spot, 0, SITES.stable.frontZ);
    this.area = 'stable';
    this.mode = 'idle';
    this.path = null;
    this.progress = 0;
    this.targetProgress = 0;
    this.speed = 0;
    this.data = null;
    this.anim = { phase: Math.random() * 6, idle: Math.random() * 6, celebrate: 0, bubble: 0 };
    this.celebrateT = null;
    this.celebrateAt = 0;
    this.pendingCelebrate = null;
    this.handoffHold = false;
    this.funny = null;
    this.legs = [];
    this.build(headUrl, horseTemplate);
  }

  build(headUrl, horseTemplate){
    const g = this.group;
    const c = this.cfg;
    const silk = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c.silk), roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5 });
    const silkAlt = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c.silkAlt), roughness: 0.6 });
    const leather = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c.tack.saddle), roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });
    const padMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(c.tack.pad), roughness: 0.72 });
    const stitchMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(c.tack.stitch), roughness: 0.5 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.45 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24f, roughness: 0.28, metalness: 0.9 });

    /* ── 말 몸체: GLB(모프 애니메이션) 우선, 실패 시 유선형 폴백 ── */
    const horse = horseTemplate ? instantiateHorse(horseTemplate, { tint: c.coat, height: 2.32 }) : null;
    this.hasGlb = !!horse;
    if (horse){
      g.add(horse);
      this.horse = horse;
      const cm = clipMap(horse.userData.clips);
      this.mixer = new THREE.AnimationMixer(horse);
      this.actions = {};
      const mk = (key, name, loop = true) => {
        if (!cm[name]) return null;
        const a = this.mixer.clipAction(cm[name]);
        a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        a.enabled = true; a.setEffectiveWeight(0);
        return a;
      };
      this.actions.gallop = mk('gallop', 'gallop');
      this.actions.walk = mk('walk', 'walk');
      this.actions.idle = mk('idle', 'idle') || mk('idle', 'idle_2');
      this.actions.rest = mk('rest', 'idle_headlow') || this.actions.idle;
      this.animName = 'idle';
      const first = this.actions.idle || this.actions.walk || this.actions.gallop;
      if (first){ first.setEffectiveWeight(1); first.play(); }
      this.mixer.timeScale = 1;
    } else {
      this.buildFallbackHorse(g, c);
    }
    /* neck 참조(연출 코드 호환) — GLB는 목 관절이 없어 더미 그룹 */
    this.neck = new THREE.Group();
    this.neck.position.set(0, 1.75, 1.2);
    g.add(this.neck);
    this.head = new THREE.Group(); this.neck.add(this.head);
    this.eyes = null; this.jaw = null; this.jawBase = 0;

    const backY = this.hasGlb ? 1.48 : 2.98;
    const midZ = this.hasGlb ? -0.18 : 0.04;

    /* ── 안장 담요 + 안장 + 굴레 ── */
    const padTex = canvasTex(256, 256, (pg, pw, ph) => drawPad(pg, pw, ph, c.sig, c.tack, c.accent), { repeat: [1, 1] });
    const padTop = new THREE.MeshPhysicalMaterial({ map: padTex, roughness: 0.7, clearcoat: 0.2 });
    const padW = this.hasGlb ? 0.74 : 1.42;
    const padD = this.hasGlb ? 0.98 : 1.76;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(padW, 0.09, padD), [padMat, padMat, padTop, padMat, padMat, padMat]);
    pad.position.set(0, backY, midZ); pad.castShadow = true; g.add(pad);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(this.hasGlb ? 0.56 : 0.95, this.hasGlb ? 0.15 : 0.26, this.hasGlb ? 0.68 : 1.12), leather);
    saddle.position.set(0, backY + 0.1, midZ); saddle.castShadow = true; g.add(saddle);
    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), leather);
    pommel.position.set(0, backY + 0.2, midZ + 0.32); g.add(pommel);
    /* 뱃대끈 */
    const girth = new THREE.Mesh(new THREE.TorusGeometry(this.hasGlb ? 0.42 : 0.62, 0.03, 6, 20, Math.PI * 1.25), leather);
    if (this.hasGlb){ girth.rotation.y = Math.PI / 2; girth.position.set(0, backY - 0.55, midZ); }
    else { girth.rotation.x = Math.PI / 2; girth.rotation.z = Math.PI; girth.position.set(0, backY - 0.35, midZ); }
    g.add(girth);
    /* 고삐·굴레 */
    const reinMat = new THREE.MeshStandardMaterial({ color: 0x2a1e16, roughness: 0.55 });
    [-1, 1].forEach(sd => {
      const rein = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, this.hasGlb ? 0.85 : 1.0, 4), reinMat);
      rein.position.set(sd * 0.13, this.hasGlb ? backY + 0.28 : backY + 0.12, this.hasGlb ? midZ + 0.78 : midZ + 1.05);
      rein.rotation.x = this.hasGlb ? 1.45 : 1.18; g.add(rein);
    });
    const bridle = new THREE.Mesh(new THREE.TorusGeometry(this.hasGlb ? 0.115 : 0.2, 0.014, 5, 16), reinMat);
    bridle.position.set(0, this.hasGlb ? 2.04 : 2.16, this.hasGlb ? 1.34 : 1.52); bridle.rotation.y = Math.PI / 2; g.add(bridle);
    /* 번호판 */
    const numTex = canvasTex(128, 128, (g2) => {
      g2.fillStyle = '#' + new THREE.Color(c.tack.pad).getHexString();
      g2.fillRect(0, 0, 128, 128);
      g2.fillStyle = '#' + new THREE.Color(c.tack.stitch).getHexString();
      g2.font = `700 84px ${KFONT}`; g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(String(this.no), 64, 70);
    }, { repeat: [1, 1] });
    [-1, 1].forEach(sd => {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46),
        new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.7 }));
      plate.position.set(sd * (padW / 2 + 0.005), backY - 0.15, midZ);
      plate.rotation.y = sd > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(plate);
    });

    /* ── 기수 ── */
    const rider = new THREE.Group();
    rider.position.set(0, backY + 0.26, midZ - 0.04);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.5, 5, 12), silk);
    torso.position.y = 0.52; torso.rotation.x = 0.3; torso.castShadow = true; rider.add(torso);
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.44), silkAlt);
    hips.position.y = 0.2; rider.add(hips);
    const armPivots = {};
    [-1, 1].forEach(sd => {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.5, 3, 8), white);
      thigh.position.set(sd * 0.3, -0.08, 0.18); thigh.rotation.set(0.62, 0, sd * 0.26); rider.add(thigh);
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.55, 3, 8), darkMat);
      boot.position.set(sd * 0.36, -0.6, 0.18); boot.rotation.x = 0.2; rider.add(boot);
      const pivot = new THREE.Group();
      pivot.position.set(sd * 0.27, 0.86, 0.16);
      pivot.rotation.set(0.95, 0, sd * 0.18);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.46, 3, 8), sd > 0 ? silk : silkAlt);
      arm.position.set(0, -0.28, 0.02); pivot.add(arm);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 8),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(c.sig === 'check' ? c.accent : c.tack.stitch), roughness: 0.6 }));
      cuff.position.set(0, -0.5, 0.02); pivot.add(cuff);
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), darkMat);
      glove.position.set(0, -0.6, 0.03); pivot.add(glove);
      rider.add(pivot);
      armPivots[sd > 0 ? 'r' : 'l'] = pivot;
    });
    this.armR = armPivots.r; this.armL = armPivots.l;
    this.armRest = 0.95;
    /* 칼라 */
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(c.sig === 'check' ? c.accent : c.silkAlt), roughness: 0.6 }));
    collar.position.y = 0.95; rider.add(collar);
    /* 헬멧 */
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c.silk), roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.2 });
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12, 0, TAU, 0, Math.PI / 2), helmetMat);
    helmet.scale.set(1, 0.64, 1.08); helmet.position.set(0, 1.72, -0.02); helmet.castShadow = true;
    rider.add(helmet);
    const peak = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.2), helmetMat);
    peak.position.set(0, 1.74, 0.3); peak.rotation.x = -0.18; rider.add(peak);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.68),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(c.silkAlt), roughness: 0.5 }));
    stripe.position.set(0, 1.9, -0.02); rider.add(stripe);
    if (c.sig === 'crop'){
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.24),
        new THREE.MeshPhysicalMaterial({ color: 0x22D3EE, transparent: true, opacity: 0.6, roughness: 0.1, transmission: 0.4 }));
      visor.position.set(0, 1.74, 0.29); rider.add(visor);
    }
    /* 얼굴 — 기존 초상 텍스처(정체성 유지) */
    const neckSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0xe8c3a4, roughness: 0.7 }));
    neckSkin.position.set(0, 1.0, 0.06); rider.add(neckSkin);
    const headMat = headMaterial(headUrl);
    if (headMat){
      const headSprite = new THREE.Sprite(headMat);
      headSprite.scale.set(1.0, 1.0, 1); headSprite.position.set(0, 1.37, 0.05);
      rider.add(headSprite);
      this.faceSprite = headSprite;
    }
    g.add(rider);
    this.rider = rider;

    /* 작은 페넌트 (원거리 식별) */
    const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.34),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(c.silkAlt), roughness: 0.8, side: THREE.DoubleSide }));
    pennant.position.set(0, backY + 0.95, -0.6); pennant.rotation.y = Math.PI / 2;
    g.add(pennant);
    this.pennant = pennant;

    /* 클릭 영역 3.1 × 5.4 × 4.8 (계약 유지) */
    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.1, 5.4, 4.8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 2.7;
    hit.userData.pick = { type: 'char', key: c.key };
    g.add(hit);
    this.pick = hit;

    /* 이름표 — 22m 이내·호버·선택 시 */
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagTexture(), transparent: true, depthWrite: false, depthTest: true }));
    tag.scale.set(6.2, 1.65, 1);
    tag.position.set(0, 6.1, 0);
    tag.visible = false;
    g.add(tag);
    this.tag = tag; this.tagMat = tag.material;

    g.scale.setScalar(1.18);
  }

  buildFallbackHorse(g, c){
    const coatMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(c.coat), roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.8 * c.build, 2.05, 8, 20), coatMat);
    body.rotation.x = Math.PI / 2; body.scale.set(0.86, 1, 1.08); body.position.set(0, 2.12, 0);
    body.castShadow = true; g.add(body); this.body = body;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.5, 1.3, 14), coatMat);
    neck.position.set(0, 2.9, 1.45); neck.rotation.x = 0.75; neck.castShadow = true; g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), coatMat);
    head.scale.set(0.8, 0.95, 1.7); head.position.set(0, 3.4, 2.1); g.add(head);
  }

  tagTexture(){
    const { name, no, plate } = this.cfg;
    return canvasTex(512, 136, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = plate.bg; g.globalAlpha = 0.9;
      g.beginPath();
      const r = 30;
      g.moveTo(6 + r, 18); g.arcTo(w - 6, 18, w - 6, h - 18, r); g.arcTo(w - 6, h - 18, 6, h - 18, r);
      g.arcTo(6, h - 18, 6, 18, r); g.arcTo(6, 18, w - 6, 18, r); g.closePath(); g.fill();
      g.globalAlpha = 1;
      g.fillStyle = plate.fg;
      g.font = `700 54px ${KFONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(no), 58, h / 2 + 2);
      g.font = `600 50px ${KFONT}`; g.textAlign = 'left';
      g.fillText(name, 108, h / 2 + 2);
    }, { repeat: [1, 1] });
  }

  say(){ /* no-op */ }

  setState(c, scene){
    this.data = c;
    if (this.handoffHold || this.celebrateT != null){ this.updateTag(); return; }
    const settledDone = c.status === 'done' && this.celebratedAt;
    if (c.status !== 'done' && this.pendingCelebrate) this.pendingCelebrate = null;
    /* v11 규칙(Issue #3): 실제 업무 수행은 언제나 레이스코스. 클럽하우스는 UI 공간일 뿐이다.
       진행률이 없으면(null) 좌표를 만들지 않는다 — 완료라도 미확인이면 마구간 대기. */
    const hasP = c.progress != null && isFinite(c.progress);
    const targetArea = (c.status === 'rest' || c.status === 'wait' || c.status === 'exhausted' || settledDone || !hasP)
      ? 'stable' : 'track';
    const idx = this.no - 1;
    this.pendingProgress = hasP ? Math.max(0, Math.min(1, c.progress / 100)) : 0;
    /* 첫 상태 반영 시 마구간→트랙 걷기(20~40초)를 건너뛰고 곧바로 주행 위치에 둔다 */
    if (!this._placed && targetArea === 'track'){
      this._placed = true;
      this.area = 'track';
      this.mode = 'race';
      this.progress = this.pendingProgress;
      this.targetProgress = this.pendingProgress;
      const p0 = lanePoint(idx, this.progress);
      this.group.position.copy(p0);
      this.path = null;
      this.updateTag();
      return;
    }
    if (targetArea === 'track') this._placed = true;
    if (this.area === 'moving' && targetArea === this.destArea){
      /* 이동 중 — 경로 유지 */
    } else if (targetArea !== this.area){
      this.walkTo(targetArea, idx, scene);
    } else if (targetArea === 'track'){
      this.targetProgress = this.pendingProgress;
      this.mode = 'race';
    } else {
      this.mode = 'idle';
      this.spot = this.spotFor(targetArea, idx);
    }
    this.updateTag();
  }

  updateTag(){
    if (!this.data) return;
    const { name, no, plate } = this.cfg;
    const tex = canvasTex(512, 136, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = plate.bg; g.globalAlpha = 0.92;
      const r = 26;
      g.beginPath();
      g.moveTo(6 + r, 18); g.arcTo(w - 6, 18, w - 6, h - 18, r); g.arcTo(w - 6, h - 18, 6, h - 18, r);
      g.arcTo(6, h - 18, 6, 18, r); g.arcTo(6, 18, w - 6, 18, r); g.closePath(); g.fill();
      g.globalAlpha = 1;
      g.fillStyle = plate.fg;
      g.font = `700 54px ${KFONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(no), 58, h / 2 + 2);
      g.font = `600 50px ${KFONT}`; g.textAlign = 'left';
      g.fillText(name, 108, h / 2 + 2);
    }, { repeat: [1, 1] });
    if (this.tagMat.map) this.tagMat.map.dispose();
    this.tagMat.map = tex;
    this.tagMat.needsUpdate = true;
  }

  spotFor(area, idx){
    if (area === 'stable') return new THREE.Vector3(STABLE_SPOTS[idx] ?? 0, 0, SITES.stable.frontZ);
    if (area === 'club') return new THREE.Vector3(CLUB_SPOTS[idx] ?? 0, 0, SITES.club.frontZ);
    return new THREE.Vector3(0, 0, 0);
  }

  pathTo(area, idx, scene){
    const from = this.group.position.clone();
    const pts = [from.clone()];
    const laneOff = (this.no - 3.5) * 3.2;
    const ringAt = deg => new THREE.Vector3((112 + laneOff) * Math.cos(deg * DEG), 0, (74 + laneOff * 0.69) * Math.sin(deg * DEG));
    const nearestRing = p => {
      let best = 0, bd = 1e9;
      for (let d = 0; d < 360; d += 10){
        const rp = ringAt(d);
        const dist = rp.distanceToSquared(p);
        if (dist < bd){ bd = dist; best = d; }
      }
      return best;
    };
    const gateOut = new THREE.Vector3(Math.cos(TRACK.startDeg * DEG) * 108, 0, Math.sin(TRACK.startDeg * DEG) * 67);
    const addRingArc = (fromDeg, toDeg) => {
      let d = fromDeg;
      const step = (toDeg - fromDeg > 0) ? 18 : -18;
      let guard = 0;
      while (((step > 0 && d < toDeg) || (step < 0 && d > toDeg)) && guard++ < 40){
        d += step;
        const dd = step > 0 ? Math.min(d, toDeg) : Math.max(d, toDeg);
        pts.push(ringAt((dd + 360) % 360));
      }
    };
    if (this.area === 'track'){
      if ((this.progress ?? 0) > 0.55){
        pts.push(lanePoint(this.no - 1, 1.0));
        pts.push(new THREE.Vector3(108, 0, 0));
      } else {
        pts.push(lanePoint(this.no - 1, 0));
        pts.push(gateOut.clone());
      }
    } else if (this.area === 'stable'){
      pts.push(new THREE.Vector3(STABLE_SPOTS[this.no - 1] ?? 0, 0, 112));
      pts.push(new THREE.Vector3(-96, 0, 104));
    } else if (this.area === 'club'){
      pts.push(new THREE.Vector3(-140, 0, 30));
      pts.push(new THREE.Vector3(-150, 0, 46));
    }

    if (area === 'track'){
      const near = nearestRing(pts[pts.length - 1]);
      addRingArc(near, TRACK.startDeg % 360);
      pts.push(gateOut.clone());
      pts.push(lanePoint(idx, 0).clone());
    } else if (area === 'stable'){
      const near = nearestRing(pts[pts.length - 1]);
      addRingArc(near, 118);
      pts.push(new THREE.Vector3(-128, 0, 120));
      pts.push(new THREE.Vector3(-100, 0, 112));
      pts.push(this.spotFor('stable', idx).clone());
    } else if (area === 'club'){
      const near = nearestRing(pts[pts.length - 1]);
      addRingArc(near, 250);
      pts.push(new THREE.Vector3(-172, 0, 60));
      pts.push(this.spotFor('club', idx).clone());
    }
    return pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 1.2);
  }

  walkTo(area, idx, scene, opts = {}){
    const pts = this.pathTo(area, idx, scene);
    this.path = pts;
    this.pathIdx = 1;
    this.pathLen = 0;
    for (let i = 1; i < pts.length; i++) this.pathLen += pts[i].distanceTo(pts[i - 1]);
    this.pathSpeed = opts.speed || 0;
    this.walkDelay = opts.delay != null ? opts.delay : (this.no - 1) * 0.35;
    this.prevArea = this.area;
    this.area = 'moving';
    this.destArea = area;
    this.nextArea = area;
    this.nextIdx = idx;
    this.mode = 'walk';
    return this.pathLen;
  }

  pathPointAt(k){
    if (!this.path || this.path.length < 2) return this.group.position.clone();
    let total = this.pathLen || 0;
    if (!total) return this.path[this.path.length - 1].clone();
    let want = clamp(k, 0, 1) * total;
    for (let i = 1; i < this.path.length; i++){
      const seg = this.path[i].distanceTo(this.path[i - 1]);
      if (want <= seg || i === this.path.length - 1){
        const t = seg > 0 ? clamp(want / seg, 0, 1) : 1;
        return this.path[i - 1].clone().lerp(this.path[i], t);
      }
      want -= seg;
    }
    return this.path[this.path.length - 1].clone();
  }

  update(dt, scene){
    const pinned = this.celebrateT != null && this.celPinned;
    if (!this.handoffHold && !pinned){
      if (this.mode === 'walk' && this.path){
        if (this.walkDelay > 0){ this.walkDelay -= dt; }
        else {
          const tgt = this.path[this.pathIdx];
          if (!tgt){ this.arrive(); }
          else {
            const p = this.group.position;
            const dir = new THREE.Vector3().subVectors(tgt, p); dir.y = 0;
            const dist = dir.length();
            const speed = this.pathSpeed || (this.data && this.data.status === 'done' ? 12 : 9.2);
            if (dist < 0.6){
              this.pathIdx++;
              if (this.pathIdx >= this.path.length) this.arrive();
            } else {
              dir.normalize();
              const step = Math.min(dist, speed * dt);
              p.addScaledVector(dir, step);
              this.group.rotation.y = Math.atan2(dir.x, dir.z);
              this.speed = speed;
              this.anim.phase += dt * (speed / 4);
            }
          }
        }
      } else if (this.area === 'track'){
        const target = this.targetProgress ?? 0;
        const cur = this.progress ?? 0;
        const diff = target - cur;
        if (Math.abs(diff) > 0.0005){
          const rate = Math.min(Math.abs(diff), dt * 0.155 * (this.boostT > 0 ? 1.35 : 1));
          this.progress = cur + Math.sign(diff) * rate;
          this.speed = 26;
          this.anim.phase += dt * 9;
        } else {
          this.speed *= 0.9;
          this.anim.phase += dt * (this.speed > 2 ? 9 : 1.2);
        }
        const p = lanePoint(this.no - 1, this.progress, 0);
        this.group.position.lerp(p, 1 - Math.pow(0.00001, dt));
        const tan = laneTangent(this.no - 1, this.progress);
        this.group.rotation.y = Math.atan2(tan.x, tan.z);
        this.mode = 'race';
        if (this.pendingCelebrate && (this.progress ?? 0) >= 0.9995 &&
            this.group.position.distanceTo(lanePoint(this.no - 1, 1, 0)) < 1.6){
          this.beginCelebration();
        }
      } else if (this.mode === 'idle'){
        this.speed *= 0.88;
        this.anim.idle += dt;
      }
    } else {
      this.anim.idle += dt;
    }

    /* ── 애니메이션 ── */
    const moving = this.mode === 'race' && Math.abs((this.targetProgress ?? 0) - (this.progress ?? 0)) > 0.0005;
    if (this.mixer){
      const wantName = this.mode === 'walk' ? 'walk'
        : (this.mode === 'race' && moving) ? 'gallop'
        : (this.data && this.data.status === 'rest') ? 'rest' : 'idle';
      this.setAnim(wantName);
      this.mixer.timeScale = wantName === 'gallop' ? (this.boostT > 0 ? 1.75 : 1.45)
        : wantName === 'walk' ? 1.15 : 0.85;
      this.mixer.update(dt);
    } else if (this.body){
      const walkCycle = this.anim.phase;
      const bob = Math.sin(walkCycle * 2) * (moving ? 0.075 : 0.012);
      this.body.position.y = 2.16 + bob;
    }

    if (this.celebrateT != null) this.updateCelebration(dt, scene);
    else if (Math.abs(this.group.rotation.x) > 0.001){
      this.group.rotation.x *= 0.86;
      if (Math.abs(this.group.rotation.x) < 0.01) this.group.rotation.x = 0;
      this.group.position.y *= 0.86;
      if (this.group.position.y < 0.01) this.group.position.y = 0;
    }

    /* 휴식: 고개 낮추기(없으면 몸체 미세 흔들림), 토큰 소진 페넌트 접힘 */
    if (this.celebrateT == null && this.data && this.data.status === 'rest'){
      if (this.horse) this.horse.rotation.x = Math.sin(this.anim.idle * 0.7) * 0.012;
    } else if (this.horse && !this.moving) {
      this.horse.rotation.x += (0 - this.horse.rotation.x) * Math.min(1, dt * 2);
    }
    if (this.pennant){
      if (this.data && this.data.status === 'exhausted') this.pennant.rotation.x = -0.52;
      else this.pennant.rotation.x = 0;
    }

    if (this.funny) this.updateFunny(dt);

    /* 이름표 */
    const camDist = this.group.position.distanceTo(scene.camera.position);
    this.tag.visible = !!(this.selected || this.hover || camDist < 22);
    if (this.tag.visible){
      const tw = clamp(camDist * 0.22, 1.0, 7.4);
      this.tag.scale.set(tw, tw / 3.76, 1);
    }
    if (this.boostT > 0) this.boostT -= dt;
  }

  setAnim(name){
    if (!this.actions || !this.actions[name] || this.animName === name) return;
    const prev = this.actions[this.animName];
    const next = this.actions[name];
    this.animName = name;
    if (next.getEffectiveWeight() < 0.01){ next.reset(); next.setEffectiveWeight(0); next.play(); }
    if (prev && prev !== next) prev.crossFadeTo(next, 0.28, false);
    else next.setEffectiveWeight(1);
  }

  /* 익살 표정 */
  playFunny(){
    this.funny = { t: 0, dur: this.scene.reducedMotion ? 0.25 : 0.45 };
  }
  updateFunny(dt){
    const f = this.funny;
    f.t += dt;
    const p = clamp(f.t / f.dur, 0, 1);
    const k = p < 0.5 ? EASE.outBack(p * 2) : 1 - EASE.inCubic(clamp((p - 0.5) * 2, 0, 1));
    if (this.faceSprite) this.faceSprite.scale.set(1 + 0.22 * k, 1 + 0.16 * k, 1);
    if (this.head) this.head.rotation.z = 0.16 * k;
    if (this.rider) this.rider.rotation.z = -0.06 * k;
    this.funnyK = k;
    if (p >= 1){
      if (this.faceSprite) this.faceSprite.scale.set(1, 1, 1);
      if (this.head) this.head.rotation.z = 0;
      if (this.rider) this.rider.rotation.z = 0;
      this.funny = null;
    }
  }

  setRear(angle){
    if (!this.rearBase) this.rearBase = this.group.position.clone();
    const b = this.rearBase;
    this.group.rotation.x = angle;
    this.group.position.y = b.y - 1.34 * Math.sin(angle);
    this.group.position.z = b.z - 1.34 * (1 - Math.cos(angle));
    this.group.position.x = b.x;
  }

  /* 골인 세리머니 6000ms (계약 유지) */
  startCelebration(){
    if (this.celebrateT != null) return false;
    this.pendingCelebrate = true;
    if (this.area !== 'track'){ this.beginCelebration(); return true; }
    const finish = lanePoint(this.no - 1, 1, 0);
    if ((this.progress ?? 0) >= 0.9995 && this.group.position.distanceTo(finish) < 1.6) this.beginCelebration();
    else { this.targetProgress = 1; this.mode = 'race'; }
    return true;
  }

  beginCelebration(){
    this.pendingCelebrate = null;
    this.celebrateT = 0;
    this.celebratedAt = Date.now();
    this.celPinned = true;
    this._dust = false; this._turned = false; this._leave = false;
    this.progress = 1; this.targetProgress = 1;
    this.rearBase = this.area === 'track' ? lanePoint(this.no - 1, 1, 0) : this.group.position.clone();
    this.group.position.copy(this.rearBase);
    this.group.rotation.x = 0;
    this.celYaw0 = this.group.rotation.y;
    this.mode = 'idle';
    this.speed = 0;
  }

  updateCelebration(dt, scene){
    const rm = scene.reducedMotion;
    this.celebrateT += dt * (rm ? 2 : 1);
    const t = this.celebrateT;
    if (this.celPinned){
      let rear = 0;
      if (!rm){
        if (t >= 0.35 && t < 0.9) rear = clamp(-1.0 * EASE.outBack(clamp((t - 0.35) / 0.55, 0, 1)), -1.08, 0);
        else if (t >= 0.9 && t < 1.4) rear = -1.04 - 0.02 * Math.sin((t - 0.9) * 5.2);
        else if (t >= 1.4 && t < 1.75) rear = -1.04 * (1 - EASE.inCubic(clamp((t - 1.4) / 0.35, 0, 1)));
      }
      this.setRear(rear);
      this.rearAngle = rear;
      if (rear < 0){
        const k = Math.min(1, Math.abs(rear) / 1.0);
        if (this.horse) this.horse.rotation.x = -0.1 * k;
      }
      if (!rm && t >= 1.4 && t < 1.75){
        const bp = clamp((t - 1.4) / 0.18, 0, 1);
        this.group.position.y += Math.sin(bp * Math.PI) * 0.04;
      }
      if (this.armR){
        let lift = 0, pump = 0;
        if (t >= 0.9 && t < 1.4){
          lift = EASE.outCubic(clamp((t - 0.9) / 0.5, 0, 1));
          pump = Math.sin(clamp((t - 0.9) / 0.5, 0, 1) * Math.PI * 4) * 0.5 + 0.5;
        } else if (t >= 1.4 && t < 1.75){
          lift = 1 - EASE.inCubic(clamp((t - 1.4) / 0.35, 0, 1));
        }
        const ang = this.armRest - 1.75 * lift - 0.4 * pump * lift;
        this.armR.rotation.x = ang;
        this.armR.rotation.z = 0.18 - 0.3 * lift;
        this.riderArm = +(this.armRest - ang).toFixed(3);
      }
      if (t >= 1.05 && t < 1.4) this.neck.rotation.y = Math.sin((t - 1.05) / 0.35 * Math.PI * 2) * 0.14;
      else this.neck.rotation.y = 0;
      if (!rm && t >= 1.75 && !this._dust){
        this._dust = true;
        scene.spawnConfetti(this.group.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
          [this.cfg.primary, this.cfg.accent, this.cfg.deep], 54);
      }
      if (t >= 2.2 && t < 2.8){
        const k = EASE.inOutCubic(clamp((t - 2.2) / 0.6, 0, 1));
        this.group.rotation.y = this.celYaw0 + Math.PI * k;
      }
      if (t >= 2.8){
        this.celPinned = false;
        if (!this._leave){
          this._leave = true;
          this.group.rotation.y = this.celYaw0 + Math.PI;
          this.group.rotation.x = 0;
          this.group.position.y = 0;
          this.group.position.z = this.rearBase.z;
          this.area = 'track';
          const len = this.walkTo('stable', this.no - 1, scene, { delay: 0 });
          this.pathSpeed = clamp(len / 1.7, 12, 160);
        }
      }
    }
    if (t >= 6){
      this.celebrateT = null;
      this.celPinned = false;
      this.rearAngle = 0;
      if (this.armR){ this.armR.rotation.x = this.armRest; this.armR.rotation.z = 0.18; this.riderArm = 0; }
      this.group.rotation.x = 0;
      this.group.position.y = 0;
      if (this.horse) this.horse.rotation.x = 0;
      this.neck.rotation.y = 0;
    }
  }

  takeOver(progress, { snap = true } = {}){
    this.area = 'track';
    this.mode = 'race';
    this.path = null;
    this.progress = clamp(progress, 0, 1);
    this.targetProgress = this.progress;
    if (snap) this.group.position.copy(lanePoint(this.no - 1, this.progress));
    const tan = laneTangent(this.no - 1, this.progress);
    this.group.rotation.y = Math.atan2(tan.x, tan.z);
  }

  arrive(){
    this.mode = 'idle';
    this.area = this.nextArea || 'stable';
    this.path = null;
    this.pathSpeed = 0;
    this.walkDelay = 0;
    if (this.area === 'track'){
      this.progress = 0;
      this.targetProgress = this.pendingProgress ?? 0;
      this.group.position.copy(lanePoint(this.no - 1, 0));
    } else {
      this.group.position.copy(this.spotFor(this.area, this.no - 1));
    }
    this.group.rotation.x = 0;
    this.group.position.y = 0;
    if (this.area === 'club') this.group.rotation.y = Math.PI;
    if (this.area === 'stable') this.group.rotation.y = 0;
  }
}

/* ═══════════════════════════════════════════════════════════════
   업무 토스 연출 (v10b 계약 그대로)
   ═══════════════════════════════════════════════════════════════ */
const TOSS_MS = { decel: 800, lateral: 1200, pull: 1400, join: 2400, toss: 2950, catch: 3250, salute: 3350, branch: 3600, leave: 4600, end: 5100 };

export class HandoffSeq {
  constructor(scene, from, to, sNow, rec){
    this.scene = scene; this.from = from; this.to = to; this.rec = rec;
    this.sNow = sNow;
    this.rate = scene.reducedMotion ? 2 : 1;
    this.t = 0;
    this.stage = 'decel';
    this.done = false;
    this.branched = false;
    const li = from.no - 1;
    this.li = li;
    const onTrack = from.area === 'track';
    this.p0 = onTrack ? (from.progress ?? sNow) : sNow;
    this.tan = onTrack ? laneTangent(li, sNow)
      : new THREE.Vector3(Math.sin(from.group.rotation.y), 0, Math.cos(from.group.rotation.y)).normalize();
    this.side = new THREE.Vector3(this.tan.z, 0, -this.tan.x).normalize();
    this.baseLane = lanePoint(li, sNow, 0, 0);
    this.hold = lanePoint(li, sNow, 0, -0.6);
    this.stand = this.hold.clone().addScaledVector(this.side, 1.2).addScaledVector(this.tan, -2.6);
    this.yaw = Math.atan2(this.tan.x, this.tan.z);
    if (!onTrack){
      this.baseLane = from.group.position.clone();
      this.hold = from.group.position.clone();
      this.stand = this.hold.clone().addScaledVector(this.side, 1.2).addScaledVector(this.tan, -2.6);
    }
    from.handoffHold = true;
    from.progress = this.p0; from.targetProgress = sNow;
    from.mode = 'race';
    this.batonColor0 = new THREE.Color(from.cfg.primary || from.cfg.silk || '#cccccc');
    this.batonColor1 = new THREE.Color(to.cfg.primary || to.cfg.silk || '#cccccc');
    this._prepReceiver();
  }

  _prepReceiver(){
    const to = this.to;
    to.handoffHold = true;
    let pts;
    if (to.area === 'track'){
      const ti = to.no - 1;
      const start = to.progress ?? 0;
      pts = [lanePoint(ti, start)];
      const dir = this.sNow >= start ? 1 : -1;
      for (let q = start + 0.04 * dir; dir > 0 ? q < this.sNow : q > this.sNow; q += 0.04 * dir) pts.push(lanePoint(ti, q));
    } else {
      pts = to.pathTo('track', to.no - 1, this.scene);
      for (let q = 0.04; q < this.sNow; q += 0.04) pts.push(lanePoint(to.no - 1, q));
    }
    pts.push(this.stand.clone());
    to.path = pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 1.2);
    if (to.path.length < 2) to.path = [to.group.position.clone(), this.stand.clone()];
    to.pathLen = 0;
    for (let i = 1; i < to.path.length; i++) to.pathLen += to.path[i].distanceTo(to.path[i - 1]);
    to.prevArea = to.area;
    to.pathIdx = 1; to.walkDelay = 0; to.pathSpeed = 0;
    to.mode = 'walk';
    to.nextArea = 'track'; to.destArea = 'track';
    to.area = 'moving';
  }

  _hand(r, sign){
    r.group.updateMatrixWorld(true);
    return r.group.localToWorld(new THREE.Vector3(sign * 0.30, 4.02, 0.55));
  }

  _makeBaton(){
    const g = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({ color: this.batonColor0.clone(), roughness: 0.4, metalness: 0.2, clearcoat: 0.6 });
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.0, 12), mat);
    stick.rotation.z = Math.PI / 2.4;
    const clothMat = new THREE.MeshStandardMaterial({ color: this.batonColor0.clone(), roughness: 0.8, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), clothMat);
    cloth.position.set(0.34, 0.18, 0);
    g.add(stick, cloth);
    g.scale.setScalar(0.2);
    this.scene.world.add(g);
    this.baton = g;
    this.batonMats = [mat, clothMat];
  }

  _tossBaton(t){
    if (!this.baton) return;
    const k = clamp((t - TOSS_MS.join) / (TOSS_MS.toss - TOSS_MS.join), 0, 1);
    const p0 = this._hand(this.from, 1);
    const p1 = this._hand(this.to, 1);
    const pos = p0.clone().lerp(p1, k);
    pos.y += Math.sin(k * Math.PI) * 1.0;
    this.baton.position.copy(pos);
    this.baton.rotation.y = k * Math.PI * 2;
    this.baton.scale.setScalar(1);
    this.batonMats.forEach(m => m.color.copy(this.batonColor0).lerp(this.batonColor1, k));
  }

  _disposeBaton(){
    if (!this.baton) return;
    this.scene.world.remove(this.baton);
    this.baton.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this.baton = null;
  }

  _updateSend(t, dt){
    const from = this.from;
    if (t < TOSS_MS.decel){
      this.stage = 'decel';
      const k = EASE.outCubic(t / TOSS_MS.decel);
      const p = this.p0 + (this.sNow - this.p0) * k;
      from.progress = p;
      from.group.position.copy(lanePoint(this.li, p));
      from.group.rotation.y = this.yaw;
      from.mode = 'race';
      from.anim.phase += dt * 9 * (1 - k * 0.75);
      if (from.armR) from.armR.rotation.x = from.armRest + 0.45 * k;
      return;
    }
    const lat = t < TOSS_MS.lateral ? EASE.outCubic((t - TOSS_MS.decel) / 400) : 1;
    from.group.position.copy(this.baseLane).lerp(this.hold, lat);
    from.group.rotation.y = this.yaw;
    from.progress = this.sNow;
    from.mode = 'idle';
    if (t >= TOSS_MS.decel && t < TOSS_MS.pull){
      this.stage = 'pull';
      const k = EASE.outCubic(clamp((t - TOSS_MS.decel) / 600, 0, 1));
      if (from.armR) from.armR.rotation.x = from.armRest - 1.9 * k;
      if (t >= TOSS_MS.decel + 100){
        if (!this.baton) this._makeBaton();
        if (this.baton){ this.baton.position.copy(this._hand(from, 1)); this.baton.scale.setScalar(0.2 + 0.8 * k); }
      }
    } else if (from.armR && t < TOSS_MS.join){
      from.armR.rotation.x = from.armRest - 1.9;
    }
    if (t >= TOSS_MS.join && t < TOSS_MS.catch){
      this.stage = 'toss';
      if (from.armR) from.armR.rotation.x = from.armRest - 1.9 + 1.2 * clamp((t - TOSS_MS.join) / 350, 0, 1);
    }
    if (t >= TOSS_MS.toss && t < TOSS_MS.salute + 50){
      this.stage = t < TOSS_MS.catch ? 'catch' : 'salute';
      const k = EASE.outCubic(clamp((t - TOSS_MS.toss) / 400, 0, 1));
      if (from.armR) from.armR.rotation.x = from.armRest - 1.75 * k;
      if (t >= TOSS_MS.salute - 100 && from.armR) from.armR.rotation.x = from.armRest - 1.75 * (1 - EASE.inCubic(clamp((t - (TOSS_MS.salute - 100)) / 300, 0, 1)));
    }
  }

  _updateReceive(t, dt){
    const to = this.to;
    if (t < TOSS_MS.pull){ this.stage = this.stage === 'decel' ? 'decel' : this.stage; return; }
    if (t < TOSS_MS.join){
      this.stage = 'join';
      if (t < 2300){
        const k = EASE.inOutCubic(clamp((t - TOSS_MS.pull) / 900, 0, 1));
        const prev = to.group.position.clone();
        to.group.position.copy(to.pathPointAt(k));
        const d = to.group.position.clone().sub(prev);
        if (d.lengthSq() > 1e-5) to.group.rotation.y = Math.atan2(d.x, d.z);
        to.mode = 'walk';
        to.anim.phase += dt * 12;
      } else {
        to.group.position.copy(this.stand);
        const k = clamp((t - 2300) / 100, 0, 1);
        if (this._recvYaw0 == null) this._recvYaw0 = to.group.rotation.y;
        to.group.rotation.y = this._recvYaw0 + this._angDiff(this._recvYaw0, this.yaw) * k;
        to.mode = 'idle';
      }
      return;
    }
    to.group.position.copy(this.stand);
    to.group.rotation.y = this.yaw;
    to.mode = 'idle';
    if (t >= TOSS_MS.toss){
      this.stage = t < TOSS_MS.catch ? 'catch' : 'branch';
      if (to.armR){
        const k = EASE.outBack(clamp((t - TOSS_MS.toss) / 300, 0, 1));
        to.armR.rotation.x = to.armRest - 1.6 * k;
      }
      if (this.baton){
        this.baton.position.copy(this._hand(to, 1));
        this.baton.rotation.y = 0;
      }
      if (t < TOSS_MS.catch) to.neck.rotation.y = Math.sin((t - TOSS_MS.toss) / 300 * Math.PI * 2) * 0.14;
      else to.neck.rotation.y = 0;
    }
  }

  _angDiff(a, b){
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  _branch(){
    this.branched = true;
    this.stage = 'branch';
    const { from, to } = this;
    to.handoffHold = false;
    if (to.armR) to.armR.rotation.x = to.armRest;
    to.neck.rotation.y = 0;
    to.takeOver(this.sNow, { snap: false });
    to.boostT = 1.5;
    to.area = 'track';
    from.handoffHold = false;
    from.area = 'track';
    from.progress = this.sNow; from.targetProgress = this.sNow;
    from.mode = 'race';
    if (from.armR) from.armR.rotation.x = from.armRest;
    const len = from.walkTo('stable', from.no - 1, this.scene, { delay: 0 });
    from.pathSpeed = clamp(len / 1.0, 14, 260);
    this._senderBack = true;
  }

  _end(){
    this.done = true;
    this.stage = 'end';
    this._disposeBaton();
    this.from.handoffHold = false;
    this.to.handoffHold = false;
    if (this.from.armR) this.from.armR.rotation.x = this.from.armRest;
    if (this.to.armR) this.to.armR.rotation.x = this.to.armRest;
  }

  update(dt){
    this.t += dt * 1000 * this.rate;
    const t = this.t;
    if (!this.branched){
      this._updateSend(t, dt);
      this._updateReceive(t, dt);
      if (t >= TOSS_MS.join && t < TOSS_MS.catch + 5) this._tossBaton(t);
      if (t >= TOSS_MS.branch) this._branch();
    } else {
      if (t >= TOSS_MS.leave && !this._senderSettled){
        this._senderSettled = true;
        const f = this.from;
        if (f.area === 'moving' || f.path){
          f.path = null; f.pathSpeed = 0;
          f.area = 'stable'; f.mode = 'idle';
          f.group.position.copy(f.spotFor('stable', f.no - 1));
          f.group.rotation.y = 0;
        }
      }
    }
    if (t >= TOSS_MS.end) this._end();
  }
}

/* ── 대표님 (지시센터) ── */
export class StandingFigure {
  constructor(scene, cfg){
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.set(cfg.x, cfg.y || 0, cfg.z);
    this.cfg = cfg;
    const coat = new THREE.MeshPhysicalMaterial({ color: 0x2e3842, roughness: 0.7, clearcoat: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1.2, 6, 14), coat);
    body.position.y = 1.55; body.castShadow = true; this.group.add(body);
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 1.05, 12), dark);
    legs.position.y = 0.55; this.group.add(legs);
    [-1, 1].forEach(s => {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.78, 3, 8), coat);
      arm.position.set(s * 0.43, 1.55, 0); arm.rotation.z = s * 0.15; this.group.add(arm);
    });
    const headMat = headMaterial(cfg.headUrl);
    if (headMat){
      const head = new THREE.Sprite(headMat);
      head.scale.set(1.4, 1.4, 1); head.position.y = 2.75; this.group.add(head);
    }
    this.hit = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 4, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    this.hit.position.y = 2;
    this.hit.userData.pick = { type: 'ceo' };
    this.group.add(this.hit);
    this.t = Math.random() * 5;
  }
  update(dt){
    this.t += dt;
    this.group.position.y = (this.cfg.y || 0) + Math.sin(this.t * 0.9) * 0.03;
  }
}
