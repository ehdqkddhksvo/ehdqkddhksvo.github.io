/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v11 실사풍 아트 키트
   - 프로시저럴 PBR 텍스처(albedo + normal + roughness) 생성
   - 골든아워 스카이돔 + PMREM 환경맵(반사·IBL)
   - 지형·수목·화단·펜스·유리 등 공용 빌더
   모든 텍스처는 캔버스에서 런타임 생성(외부 텍스처 다운로드 없음).
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from '../vendor/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const KFONT = '"Noto Sans CJK KR","Noto Sans KR","Apple SD Gothic Neo",system-ui,sans-serif';

/* 비인덱스 구체 → 인덱스 병합 후 부드러운 노멀(각진 이코사헤드론 제거) */
function smoothBall(geo){
  try{
    let g = mergeVertices(geo, 1e-4);
    g.computeVertexNormals();
    /* mergeGeoms 는 비인덱스 배열을 그대로 복사하므로 여기서 풀어 둔다 */
    g = g.toNonIndexed();
    g.computeVertexNormals();
    return g;
  }catch(e){ geo.computeVertexNormals(); return geo; }
}

/* ── 값 노이즈 ── */
const PERM = (() => {
  const p = new Uint8Array(512);
  let s = 1337;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--){ const j = (rnd() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[256 + i] = p[i];
  return p;
})();
const fade = t => t * t * (3 - 2 * t);
export function vnoise(x, y){
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const g = (a, b) => PERM[(PERM[a & 255] + (b & 255)) & 255] / 255;
  const u = fade(xf), v = fade(yf);
  const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
export function fbm(x, y, oct = 4, gain = 0.5){
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++){ s += vnoise(x * f, y * f) * a; n += a; a *= gain; f *= 2.03; }
  return s / n;
}
const lerpC = (a, b, t) => a + (b - a) * t;
const hex = h => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/* ── 캔버스 텍스처 ── */
export function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true, aniso = 8 } = {}){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/* 높이맵 → 노멀맵 (Sobel) */
function normalTexture(size, height, strength = 3){
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++){
    for (let x = 0; x < size; x++){
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const nx = dx, ny = dy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      img.data[i] = (nx / l * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/* 범용 PBR 표면 생성기
   palette: [{c:'#..',p:0..1}] / kind: grain|blades|rake|blocks|planks|speckle */
export function surface({ size = 256, palette, scale = 6, grain = 0.08, kind = 'grain', rough = 0.92, bump = 2.2, seed = 1, repeat = [1, 1] } = {}){
  const cols = palette.map(p => ({ c: hex(p.c), p: p.p }));
  const hgt = new Float32Array(size * size);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const pick = t => {
    for (let i = 1; i < cols.length; i++) if (t <= cols[i].p){
      const k = (t - cols[i - 1].p) / Math.max(0.0001, cols[i].p - cols[i - 1].p);
      return [lerpC(cols[i - 1].c[0], cols[i].c[0], k), lerpC(cols[i - 1].c[1], cols[i].c[1], k), lerpC(cols[i - 1].c[2], cols[i].c[2], k)];
    }
    return cols[cols.length - 1].c.slice();
  };
  for (let y = 0; y < size; y++){
    for (let x = 0; x < size; x++){
      const u = x / size, v = y / size;
      let t = fbm(u * scale + seed * 13.1, v * scale + seed * 7.7, 5) * 0.72 + fbm(u * scale * 5.2 + 4, v * scale * 5.2 + 9, 3) * 0.28;
      let add = 0;
      if (kind === 'blades'){
        const b = vnoise(u * size * 0.55 + seed, v * size * 0.09);
        add = (b - 0.5) * 0.16;
        t = t * 0.8 + b * 0.2;
      } else if (kind === 'rake'){
        const r = Math.sin((v * 34 + fbm(u * 4, v * 4) * 2.2) * Math.PI) * 0.5 + 0.5;
        add = (r - 0.5) * 0.1;
      } else if (kind === 'blocks'){
        const bw = 0.25, bh = 0.125;
        const bx = (u / bw) % 1, by = (v / bh) % 1;
        const row = Math.floor(v / bh);
        const ox = (row % 2) * 0.5;
        const gx = ((u / bw) + ox) % 1;
        const line = gx < 0.035 || by < 0.07 ? -0.35 : 0;
        add = line;
        t = t * 0.55 + (0.5 + line * 0.7) * 0.45;
      } else if (kind === 'planks'){
        const plank = Math.floor(u * 8);
        const edge = (u * 8) % 1;
        const grain2 = fbm(u * 90 + plank * 4.1, v * 3.2 + plank * 2.3, 3);
        add = (grain2 - 0.5) * 0.3 + (edge < 0.04 || edge > 0.96 ? -0.3 : 0);
        t = 0.35 + grain2 * 0.65;
      } else if (kind === 'metal'){
        const seam = (v % 0.25) < 0.03 ? -0.5 : 0;
        add = seam;
        t = t * 0.4 + 0.45;
      }
      t = clamp(t + add, 0, 1);
      const g0 = pick(t);
      const n = (vnoise(x * 1.7 + 3, y * 1.7 + 7) - 0.5) * grain * 255;
      d[(y * size + x) * 4] = clamp(g0[0] + n, 0, 255);
      d[(y * size + x) * 4 + 1] = clamp(g0[1] + n, 0, 255);
      d[(y * size + x) * 4 + 2] = clamp(g0[2] + n, 0, 255);
      d[(y * size + x) * 4 + 3] = 255;
      hgt[y * size + x] = t;
    }
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(repeat[0], repeat[1]);
  map.anisotropy = 8;
  const normalMap = normalTexture(size, hgt, bump);
  normalMap.repeat.copy(map.repeat);

  /* roughness map: 높이 변화 + 미세 얼룩 */
  const rc = document.createElement('canvas'); rc.width = rc.height = size;
  const rg = rc.getContext('2d');
  const rimg = rg.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++){
    const i = (y * size + x) * 4;
    const n = hgt[y * size + x];
    const val = clamp(rough + (n - 0.5) * 0.18 + (vnoise(x * 0.08, y * 0.08) - 0.5) * 0.06, 0.04, 1) * 255;
    rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = val; rimg.data[i + 3] = 255;
  }
  rg.putImageData(rimg, 0, 0);
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.repeat.copy(map.repeat);
  return { map, normalMap, roughnessMap };
}

/* ── 표준 PBR 재질 캐시 ── */
const MATS = {};
let LOWQ = false;
export function setTextureQuality(low){ LOWQ = !!low; }
export function texSet(key){
  if (MATS[key]) return MATS[key];
  const defs = {
    grass:   { size: 512, scale: 26, kind: 'blades', grain: 0.1, rough: 0.85, bump: 1.6, seed: 3,
      palette: [{ c: '#42582A', p: 0 }, { c: '#52692F', p: 0.35 }, { c: '#5E7A3A', p: 0.62 }, { c: '#708B45', p: 0.85 }, { c: '#829550', p: 1 }] },
    turf:    { size: 512, scale: 9, kind: 'rake', grain: 0.07, rough: 0.85, bump: 1.2, seed: 8,
      palette: [{ c: '#456128', p: 0 }, { c: '#547231', p: 0.45 }, { c: '#5E7A3A', p: 0.75 }, { c: '#6E8C46', p: 1 }] },
    sand:    { size: 512, scale: 12, kind: 'rake', grain: 0.1, rough: 0.92, bump: 1.5, seed: 21,
      palette: [{ c: '#8A5C36', p: 0 }, { c: '#9E7045', p: 0.4 }, { c: '#B08155', p: 0.7 }, { c: '#C79A6C', p: 1 }] },
    dirt:    { size: 256, scale: 8, kind: 'grain', grain: 0.14, rough: 1, bump: 1.8, seed: 5,
      palette: [{ c: '#8a6c48', p: 0 }, { c: '#9c7d55', p: 0.5 }, { c: '#ad8f65', p: 1 }] },
    asphalt: { size: 256, scale: 16, kind: 'grain', grain: 0.16, rough: 0.88, bump: 1.4, seed: 11,
      palette: [{ c: '#5a5a58', p: 0 }, { c: '#6a6a66', p: 0.5 }, { c: '#7b7a75', p: 1 }] },
    stone:   { size: 256, scale: 6, kind: 'blocks', grain: 0.08, rough: 0.85, bump: 2.6, seed: 31,
      palette: [{ c: '#b7ae9b', p: 0 }, { c: '#c8bfab', p: 0.45 }, { c: '#d8d0bd', p: 1 }] },
    paving:  { size: 256, scale: 7, kind: 'blocks', grain: 0.07, rough: 0.82, bump: 1.8, seed: 41,
      palette: [{ c: '#9a938a', p: 0 }, { c: '#ada69b', p: 0.5 }, { c: '#bdb6ab', p: 1 }] },
    wood:    { size: 256, scale: 5, kind: 'planks', grain: 0.06, rough: 0.72, bump: 2.0, seed: 17,
      palette: [{ c: '#7a5636', p: 0 }, { c: '#8d6843', p: 0.45 }, { c: '#a37b52', p: 1 }] },
    wooddark:{ size: 256, scale: 5, kind: 'planks', grain: 0.05, rough: 0.7, bump: 1.8, seed: 19,
      palette: [{ c: '#3f2c1e', p: 0 }, { c: '#4e3726', p: 0.5 }, { c: '#5e442f', p: 1 }] },
    plaster: { size: 256, scale: 3, kind: 'grain', grain: 0.05, rough: 0.88, bump: 0.9, seed: 51,
      palette: [{ c: '#e6ddcb', p: 0 }, { c: '#efe7d6', p: 0.5 }, { c: '#f7f1e2', p: 1 }] },
    concrete:{ size: 256, scale: 4, kind: 'grain', grain: 0.06, rough: 0.86, bump: 1.1, seed: 61,
      palette: [{ c: '#9d9a92', p: 0 }, { c: '#aeaba2', p: 0.5 }, { c: '#bebbb2', p: 1 }] },
    roof:    { size: 256, scale: 4, kind: 'metal', grain: 0.04, rough: 0.42, bump: 1.6, seed: 71,
      palette: [{ c: '#40474b', p: 0 }, { c: '#4c5459', p: 0.5 }, { c: '#596166', p: 1 }] },
    gravel:  { size: 256, scale: 22, kind: 'grain', grain: 0.2, rough: 0.95, bump: 2.4, seed: 81,
      palette: [{ c: '#8c8478', p: 0 }, { c: '#9d958a', p: 0.5 }, { c: '#aba396', p: 1 }] }
  };
  const d0 = defs[key];
  if (!d0) return null;
  const d = LOWQ ? { ...d0, size: Math.max(64, Math.round(d0.size / 2)) } : d0;
  const set = surface(d);
  MATS[key] = set;
  return set;
}

const TEX_VAR = new Map();
function variant(set, key, repeat){
  const id = key + '|' + repeat[0] + 'x' + repeat[1];
  if (TEX_VAR.has(id)) return TEX_VAR.get(id);
  const out = {};
  ['map', 'normalMap', 'roughnessMap'].forEach(k => {
    const t = set[k].clone(); t.needsUpdate = true; t.repeat.set(repeat[0], repeat[1]);
    out[k] = t;
  });
  TEX_VAR.set(id, out);
  return out;
}
const PBR_CACHE = new Map();
export function pbrMat(key, { repeat = [1, 1], color = 0xffffff, roughness = null, metalness = 0.0, bumpScale = 0.4, envMapIntensity = 0.7, side = THREE.FrontSide } = {}){
  /* 같은 표면 재질은 공유 — mergeStatic 이 하나의 draw call 로 합칠 수 있다 */
  const ck = `${key}|${repeat[0]},${repeat[1]}|${color}|${roughness}|${metalness}|${bumpScale}|${envMapIntensity}|${side}|${!!arguments[1] && arguments[1].vertexColors === true}`;
  const hit = PBR_CACHE.get(ck);
  if (hit) return hit;
  const set = texSet(key);
  if (!set){ const m = new THREE.MeshStandardMaterial({ color }); PBR_CACHE.set(ck, m); return m; }
  const v = variant(set, key, repeat);
  const map = v.map, normalMap = v.normalMap, roughnessMap = v.roughnessMap;
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap, color, metalness, vertexColors: !!arguments[1] && arguments[1].vertexColors === true,
    roughness: roughness == null ? 1 : roughness,
    normalScale: new THREE.Vector2(bumpScale, bumpScale),
    envMapIntensity, side
  });
  PBR_CACHE.set(ck, mat);
  return mat;
}

const SIMPLE_CACHE = new Map();
const cachedMat = (key, make) => { const hit = SIMPLE_CACHE.get(key); if (hit) return hit; const m = make(); SIMPLE_CACHE.set(key, m); return m; };
/* transmission(굴절)은 렌더러가 장면을 한 번 더 그려 성능을 크게 깎고
   SwiftShader/모바일에서 검게 보인다 → 반사·투명도 기반 유리로 대체 */
export const GLASS = (tint = 0x9fb9c4, opacity = 0.42) => cachedMat('glass' + tint + '_' + opacity, () => new THREE.MeshPhysicalMaterial({
  color: tint, metalness: 0.15, roughness: 0.05,
  clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: Math.max(0.3, opacity),
  envMapIntensity: 2.0, side: THREE.DoubleSide, depthWrite: false
}));
export const GLASS_CACHED = (tint = 0x9fb9c4, opacity = 0.42) => cachedMat('glass' + tint + opacity, () => GLASS(tint, opacity));
export const LEATHER = (c) => cachedMat('leather' + c, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.5 }));
export const METAL = (c = 0x8d959b, r = 0.32) => cachedMat('metal' + c + r, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.85, envMapIntensity: 1.0 }));
export const WOOD = (c = 0x8a6440) => cachedMat('wood' + c, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, envMapIntensity: 0.4 }));
/* 관목·수목 공용 재질 (건물마다 새로 만들던 것을 통일) */
export const BUSH_MAT = () => cachedMat('bush', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.45 }));

/* ── 골든아워 스카이돔 + PMREM 환경맵 ── */
const SKY_VERT = `
varying vec3 vDir;
void main(){
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = `
uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor;
uniform vec3 sunColor; uniform vec3 sunDir;
uniform float haze; uniform float cloud; uniform float sunI; uniform float time; uniform float night;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=vn(p)*a; a*=0.5; p*=2.03; } return s; }
void main(){
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.42);
  vec3 col = mix(horizonColor, topColor, t);
  col = mix(col, groundColor, smoothstep(0.015, -0.12, h));
  /* 태양 원반 + 대기 산란 */
  float sd = max(dot(dir, normalize(sunDir)), 0.0);
  col += sunColor * pow(sd, 18.0) * 0.55 * sunI;
  col += sunColor * smoothstep(0.99965, 0.99992, sd) * 6.0 * sunI;
  /* 구름: 평면 투영 fbm */
  float hy = max(h, 0.015);
  vec2 uv = dir.xz / hy * 0.55;
  float cl = fbm(uv * 1.25 + vec2(time * 0.004, 0.0));
  float cl2 = fbm(uv * 3.1 - vec2(time * 0.006, 0.0));
  float cov = smoothstep(0.52 - cloud * 0.32, 0.86 - cloud * 0.22, cl * 0.72 + cl2 * 0.28);
  vec3 cloudCol = mix(horizonColor * 1.05, sunColor * 1.12, 0.35 + 0.35 * pow(sd, 3.0));
  col = mix(col, cloudCol, cov * cloud * smoothstep(0.0, 0.16, h) * 0.85);
  col = mix(col, horizonColor, haze * smoothstep(0.28, 0.0, abs(h)) * 0.55);
  /* 야간 별 */
  if (night > 0.5 && h > 0.06){
    float st = hash(floor(dir.xz / max(h, 0.05) * 220.0));
    col += vec3(step(0.9985, st)) * smoothstep(0.06, 0.35, h) * 0.55;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export const PHASES = {
  dawn:   { top: 0x4a6b96, hor: 0xf2c39a, ground: 0x2a3326, sun: 0xffd2a8, sunI: 0.55, elev: 8,  az: -100, fog: 0xd8c8b6, fogN: 260, fogF: 1500, exp: 1.05, hemi: 0.55, amb: 0.16, night: 0 },
  day:    { top: 0x4a7ba8, hor: 0xd7e7f2, ground: 0x33402a, sun: 0xFFF1DC, sunI: 1.0,  elev: 52, az: -20,  fog: 0xC9D4DA, fogN: 420, fogF: 2000, exp: 1.02, hemi: 0.45, amb: 0.12, night: 0 },
  golden: { top: 0x6E8FA8, hor: 0xF2C595, ground: 0x2f3722, sun: 0xFFC894, sunI: 1.15, elev: 9, az: -65, fog: 0xC9B49A, fogN: 380, fogF: 1750, exp: 1.02, hemi: 0.35, amb: 0.14, night: 0 },
  dusk:   { top: 0x243a5e, hor: 0xc2919a, ground: 0x1d231c, sun: 0xffa070, sunI: 0.55, elev: 4,  az: -80, fog: 0x8f8494, fogN: 240, fogF: 1400, exp: 1.12, hemi: 0.4, amb: 0.2,  night: 0.2 },
  night:  { top: 0x050a16, hor: 0x18263d, ground: 0x0b100e, sun: 0x9fb4d8, sunI: 0.12, elev: 30, az: 120,  fog: 0x141d2a, fogN: 220, fogF: 1300, exp: 1.28, hemi: 0.35, amb: 0.18, night: 1 }
};

export function sunDirection(phase){
  const P = PHASES[phase] || PHASES.day;
  const er = P.elev * DEG, ar = P.az * DEG;
  return new THREE.Vector3(Math.cos(ar) * Math.cos(er), Math.sin(er), Math.sin(ar) * Math.cos(er)).normalize();
}

export function makeSky(phase = 'golden'){
  const P = PHASES[phase] || PHASES.day;
  const uniforms = {
    topColor: { value: new THREE.Color(P.top) },
    horizonColor: { value: new THREE.Color(P.hor) },
    groundColor: { value: new THREE.Color(P.ground) },
    sunColor: { value: new THREE.Color(P.sun) },
    sunDir: { value: sunDirection(phase) },
    haze: { value: 0.3 }, cloud: { value: 0.35 }, sunI: { value: P.sunI },
    time: { value: 0 }, night: { value: P.night }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 28), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms, mat };
}

/* 스카이돔 → PMREM 환경맵 (IBL·유리 반사) */
export class EnvBaker {
  constructor(renderer){ this.renderer = renderer; this.pmrem = new THREE.PMREMGenerator(renderer); this.cache = new Map(); }
  get(phase = 'golden'){
    if (this.cache.has(phase)) return this.cache.get(phase);
    const sky = makeSky(phase);
    const sc = new THREE.Scene();
    sc.add(sky.mesh);
    const tex = this.pmrem.fromScene(sc, 0, 1, 4000).texture;
    sky.mesh.geometry.dispose(); sky.mat.dispose();
    this.cache.set(phase, tex);
    return tex;
  }
}

/* ── 지형 ── */
export function makeTerrain({ size = 1700, seg = 120, flatR = 175 } = {}){
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++){
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x / 1.35, z);
    const k = clamp((r - flatR) / 260, 0, 1);
    const n = (fbm(x * 0.0045 + 11, z * 0.0045 + 3, 4) - 0.5) * 26 + (fbm(x * 0.013, z * 0.013, 3) - 0.5) * 5;
    pos.setY(i, n * k * k);
  }
  geo.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++){
    const x = pos.getX(i), z = pos.getZ(i);
    const n = fbm(x * 0.012 + 5, z * 0.012 + 2, 4);
    const dry = clamp((n - 0.42) * 1.5, 0, 0.35);
    const c = new THREE.Color(0xffffff).lerp(new THREE.Color(0xd8d2a0), dry * 0.5);
    const l = 0.86 + n * 0.26;
    colors[i * 3] = c.r * l; colors[i * 3 + 1] = c.g * l; colors[i * 3 + 2] = c.b * l * 0.95;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/* 원경 산맥 링 */
export function makeMountains({ radius = 780, height = 90, color = 0x6f7c63, seed = 2 } = {}){
  const seg = 220;
  const geo = new THREE.CylinderGeometry(radius, radius, 1, seg, 6, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++){
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const a = Math.atan2(z, x);
    const ridge = fbm(Math.cos(a) * 2.4 + seed, Math.sin(a) * 2.4 + seed, 5);
    const ridge2 = fbm(Math.cos(a) * 6 + 9, Math.sin(a) * 6 + 9, 3);
    const hgt = height * (0.35 + ridge * 0.9 + ridge2 * 0.25);
    const up = (y + 0.5);          /* 0 bottom, 1 top */
    pos.setY(i, y * 2 + hgt * up * up);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, side: THREE.BackSide, fog: true });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = -2;
  return m;
}

/* ── 수목 (다층 군집) ── */
function mergeGeoms(list){
  list = list.map(g => {
    if (!g.index) return g;
    const n = g.toNonIndexed(); g.dispose(); return n;
  });
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of list){
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array;
    pos.set(p, o * 3); nor.set(n, o * 3); col.set(c, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

export function makeTreeGeometry({ seed = 1, height = 9, spread = 3.2, kind = 'broad' } = {}){
  let s = seed * 7919;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const parts = [];
  const push = (geo, color) => {
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++){ arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    parts.push(geo);
  };
  /* 줄기: 하단 넓은 원뿔 + 상단 가는 원기둥 */
  const trunkH = height * 0.55;
  const trunk = new THREE.CylinderGeometry(height * 0.018, height * 0.045, trunkH, 7, 1);
  trunk.translate(0, trunkH / 2, 0);
  push(trunk, '#4c3a2a');
  /* 가지 3~4개 */
  const branchN = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < branchN; i++){
    const a = (i / branchN) * TAU + rnd();
    const bl = height * (0.22 + rnd() * 0.12);
    const b = new THREE.CylinderGeometry(0.05, height * 0.018, bl, 5);
    b.translate(0, bl / 2, 0);
    b.rotateZ((0.5 + rnd() * 0.35) * (i % 2 ? 1 : -1));
    b.rotateY(a);
    b.translate(0, trunkH * 0.82, 0);
    push(b, '#4a3828');
  }
  /* 잎 군집: 여러 개의 변형 구체 (부드러운 노멀 + 위로 갈수록 밝게) */
  const clumps = kind === 'pine' ? 5 : 7;
  for (let i = 0; i < clumps; i++){
    const a = rnd() * TAU;
    const rr = (kind === 'pine' ? 0.18 : 0.52) * spread * Math.pow(rnd(), 0.6);
    const yy = height * (0.56 + rnd() * 0.44);
    const rad = spread * (0.34 + rnd() * 0.3);
    let g = new THREE.IcosahedronGeometry(rad, 2);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++){
      const vx = p.getX(k), vy = p.getY(k), vz = p.getZ(k);
      const d = 0.86 + (fbm(vx * 0.55 + i * 3.1, vz * 0.55 + vy * 0.4, 3) - 0.5) * 0.55;
      p.setXYZ(k, vx * d, vy * d * 0.9, vz * d);
    }
    g = smoothBall(g);
    g.translate(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    const greens = ['#3c5626', '#47642e', '#527036', '#5c7b3d', '#688944'];
    const col = new THREE.Color(greens[(rnd() * greens.length) | 0]);
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let q = 0; q < n; q++){
      const wy = (g.attributes.position.getY(q) - (yy - rad)) / Math.max(0.001, rad * 2);
      const k2 = 0.72 + Math.min(1, Math.max(0, wy)) * 0.5;
      arr[q * 3] = col.r * k2; arr[q * 3 + 1] = col.g * k2; arr[q * 3 + 2] = col.b * k2;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    parts.push(g);
  }
  return mergeGeoms(parts);
}

export function makeShrubGeometry(seed = 1){
  const parts = [];
  let s = seed * 104729;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++){
    let g = new THREE.IcosahedronGeometry(0.48 + rnd() * 0.42, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++){
      const vx = p.getX(k), vy = p.getY(k), vz = p.getZ(k);
      const d = 0.86 + (vnoise(vx * 1.1 + i, vz * 1.1) - 0.5) * 0.42;
      p.setXYZ(k, vx * d, vy * d * 0.82, vz * d);
    }
    g = smoothBall(g);
    g.translate((rnd() - 0.5) * 1.0, 0.3 + rnd() * 0.42, (rnd() - 0.5) * 1.0);
    const c = new THREE.Color(['#3a5528', '#47662f', '#547538'][(rnd() * 3) | 0]);
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let q = 0; q < n; q++){
      const wy = g.attributes.position.getY(q);
      const k2 = 0.78 + Math.min(1, Math.max(0, wy)) * 0.42;
      arr[q * 3] = c.r * k2; arr[q * 3 + 1] = c.g * k2; arr[q * 3 + 2] = c.b * k2;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    parts.push(g);
  }
  return mergeGeoms(parts);
}

/* 화단(꽃잎) — 가까운 조경용 (인스턴싱 2 draw call) */
export function makeFlowerbed(w = 8, d = 2, seed = 1){
  const g = new THREE.Group();
  let s = seed * 3571;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const soil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), pbrMat('dirt', { repeat: [w / 2, d / 2] }));
  soil.position.y = 0.12; soil.receiveShadow = true; g.add(soil);
  const cols = ['#d9829a', '#e8a7b6', '#f0d38a', '#d9668a', '#b98acb', '#f1efe6'];
  const n = Math.min(90, Math.round(w * d * 3));
  const petals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.26, 0), new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (let i = 0; i < n; i++){
    sc.setScalar(0.5 + rnd() * 0.8);
    m4.compose(new THREE.Vector3((rnd() - 0.5) * w, 0.42 + rnd() * 0.28, (rnd() - 0.5) * d), q, sc);
    petals.setMatrixAt(i, m4);
    petals.setColorAt(i, new THREE.Color(cols[(rnd() * cols.length) | 0]));
  }
  g.add(petals);
  const ln = Math.min(60, Math.round(w * 1.6));
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ color: 0x3f5f2c, roughness: 1 }), ln);
  for (let i = 0; i < ln; i++){
    sc.setScalar(0.8 + rnd());
    m4.compose(new THREE.Vector3((rnd() - 0.5) * w, 0.3, (rnd() - 0.5) * d), q, sc);
    leaves.setMatrixAt(i, m4);
  }
  leaves.castShadow = true;
  g.add(leaves);
  return g;
}

/* ── 펜스 (흰 목책/레일) — 병합 1 draw call ── */
export function makeFence(points, { height = 1.25, rail = 2, mat = null, postGap = 3.4 } = {}){
  const geos = [];
  const m = mat || new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.45, metalness: 0.02, envMapIntensity: 0.8 });
  const tmp = new THREE.Matrix4();
  for (let p = 0; p < points.length - 1; p++){
    const a = points[p], b = points[p + 1];
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.round(len / postGap));
    for (let i = 0; i <= n; i++){
      const t = i / n;
      const post = new THREE.BoxGeometry(0.16, height, 0.16);
      tmp.makeTranslation(a.x + (b.x - a.x) * t, height / 2, a.z + (b.z - a.z) * t);
      post.applyMatrix4(tmp);
      geos.push(post);
    }
    for (let r = 0; r < rail; r++){
      const y = height * (0.92 - r * 0.34);
      const seg = new THREE.BoxGeometry(len, 0.09, 0.06);
      const mm = new THREE.Matrix4().makeRotationY(-Math.atan2(b.z - a.z, b.x - a.x));
      mm.setPosition((a.x + b.x) / 2, y, (a.z + b.z) / 2);
      seg.applyMatrix4(mm);
      geos.push(seg);
    }
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach(g => g.dispose());
  const mesh = new THREE.Mesh(merged, m);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/* 타원 위 점 */
export function ellipsePoints(a, b, fromDeg = 0, toDeg = 360, step = 4, y = 0){
  const pts = [];
  for (let d = fromDeg; d <= toDeg; d += step){
    const th = d * DEG;
    pts.push(new THREE.Vector3(a * Math.cos(th), y, b * Math.sin(th)));
  }
  return pts;
}

/* ── LED 전광판 캔버스 (경주 중계) ── */
export function makeLedScreen({ w = 1024, h = 512 } = {}){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (t, horses = []) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#0c1a16'); grd.addColorStop(0.55, '#0f241c'); grd.addColorStop(1, '#2a2418');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    /* 트랙 */
    g.strokeStyle = '#2c4434'; g.lineWidth = 46; g.beginPath(); g.ellipse(w * 0.66, h * 0.62, w * 0.24, h * 0.26, 0, 0, TAU); g.stroke();
    g.strokeStyle = '#b98f5c'; g.lineWidth = 30; g.beginPath(); g.ellipse(w * 0.66, h * 0.62, w * 0.24, h * 0.26, 0, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.beginPath(); g.ellipse(w * 0.66, h * 0.62, w * 0.24, h * 0.26, 0, 0, TAU); g.stroke();
    /* 말 점 — 실제 진행률 좌표 */
    const list = horses.length ? horses : [];
    list.forEach((hp, i) => {
      const pr = typeof hp === 'number' ? hp : (hp.progress || 0);
      const ang = (200 + 160 * pr / 100) * Math.PI / 180;
      const px = w * 0.66 + Math.cos(ang) * w * 0.24, py = h * 0.62 + Math.sin(ang) * h * 0.26;
      g.fillStyle = (hp && hp.color) || ['#F2B705', '#8B5CF6', '#22D3EE', '#34D399', '#F2545B', '#F97316'][i % 6];
      g.beginPath(); g.arc(px, py, 8, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#fff'; g.font = `700 14px ${KFONT}`; g.fillText(String(hp && hp.no != null ? hp.no : i + 1), px + 10, py - 8);
    });
    /* 상단 */
    g.fillStyle = 'rgba(6,12,10,.92)'; g.fillRect(0, 0, w, 62);
    g.fillStyle = '#f6e9c2'; g.font = `700 30px ${KFONT}`;
    g.fillText('PICKLE RACE PARK', 24, 42);
    g.fillStyle = '#9ee6b8'; g.font = `600 22px ${KFONT}`;
    g.textAlign = 'right'; g.fillText('LIVE · 파주', w - 24, 41); g.textAlign = 'left';
    /* 좌측 리더보드 — 실제 이름·진행률 */
    g.fillStyle = 'rgba(8,16,12,.78)'; g.fillRect(24, 86, w * 0.34, h - 130);
    g.fillStyle = '#8fb8cc'; g.font = `700 20px ${KFONT}`; g.fillText('실시간 진행률', 40, 118);
    list.slice().sort((a, b) => (b.progress || 0) - (a.progress || 0)).slice(0, 6).forEach((hp, i) => {
      const y = 158 + i * 52;
      g.fillStyle = (hp && hp.color) || '#f2b705'; g.fillRect(40, y - 18, 5, 26);
      g.fillStyle = '#e8f0f2'; g.font = `600 21px ${KFONT}`; g.fillText(String(hp.name || ''), 54, y);
      g.fillStyle = '#1d2b28'; g.fillRect(190, y - 12, 100, 10);
      g.fillStyle = (hp.progress || 0) >= 100 ? '#54d39a' : '#e0b25a';
      g.fillRect(190, y - 12, 100 * (hp.progress || 0) / 100, 10);
      g.fillStyle = '#b8c8d2'; g.font = `600 18px ${KFONT}`; g.textAlign = 'right';
      g.fillText(hp.progress == null ? '미확인' : hp.progress + '%', 300, y); g.textAlign = 'left';
    });
    tex.needsUpdate = true;
  };
  draw(0);
  return { canvas: c, tex, draw };
}

/* 텍스트 스프라이트 */
export function textSprite(text, { w = 512, h = 128, bg = 'rgba(255,255,255,0.94)', color = '#232a30', font = 60, pad = 26, weight = 700, letterspace = 0, radius = 22, border = null } = {}){
  const tex = canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    if (bg !== 'none'){
      g.fillStyle = bg;
      const r = radius;
      g.beginPath();
      g.moveTo(r, 2); g.arcTo(w - 2, 2, w - 2, h - 2, r); g.arcTo(w - 2, h - 2, 2, h - 2, r);
      g.arcTo(2, h - 2, 2, 2, r); g.arcTo(2, 2, w - 2, 2, r); g.closePath(); g.fill();
      if (border){ g.strokeStyle = border; g.lineWidth = 3; g.stroke(); }
    }
    g.fillStyle = color;
    g.font = `${weight} ${font}px ${KFONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (letterspace){
      const total = [...text].reduce((s, ch) => s + g.measureText(ch).width + letterspace, -letterspace);
      let x = (w - total) / 2;
      [...text].forEach(ch => { g.fillText(ch, x + g.measureText(ch).width / 2, h / 2); x += g.measureText(ch).width + letterspace; });
    } else g.fillText(text, w / 2, h / 2);
  }, { repeat: [1, 1] });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  return new THREE.Sprite(mat);
}

/* ── 창문/조명용 캔버스 (따뜻한 실내) ── */
export function interiorGlowTex(){
  return canvasTex(256, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#ffe6b8'); grd.addColorStop(0.55, '#f4c983'); grd.addColorStop(1, '#c89a5c');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(70,48,26,.5)';
    for (let i = 0; i < 4; i++) g.fillRect(i * w / 4, 0, 3, h);
    g.fillRect(0, h * 0.7, w, 3);
    g.fillStyle = 'rgba(255,236,196,.35)';
    for (let i = 0; i < 18; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }, { repeat: [1, 1] });
}

/* ── 정적 메시 병합(같은 재질끼리 1 draw call) ── */
export function mergeStatic(root){
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map();
  const all = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (o.userData.noMerge || o.userData.pick) return;
    if (Array.isArray(o.material) || !o.geometry) return;
    const arr = byMat.get(o.material) || [];
    arr.push(o); byMat.set(o.material, arr);
    all.push(o);
  });
  byMat.forEach((list) => {
    if (list.length < 2) return;
    const geos = [];
    const keepColor = !!(list[0].material && list[0].material.vertexColors);
    for (const m of list){
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)){
        if (!['position', 'normal', 'uv'].includes(k) && !(keepColor && k === 'color')) g.deleteAttribute(k);
      }
      if (!g.attributes.uv){
        const n = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      }
      /* vertexColors 재질인데 색이 없는 지오메트리는 흰색으로 채워 병합 가능하게 */
      if (keepColor && !g.attributes.color){
        const n = g.attributes.position.count;
        const arr = new Float32Array(n * 3); arr.fill(1);
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      if (m.geometry.index) m.geometry.dispose;
      const mt = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      g.applyMatrix4(mt);
      geos.push(g);
    }
    try{
      const merged = mergeGeometries(geos, false);
      if (merged){
        const mesh = new THREE.Mesh(merged, list[0].material);
        mesh.castShadow = list.some(m => m.castShadow);
        mesh.receiveShadow = true;
        root.add(mesh);
        list.forEach(m => { if (m.parent) m.parent.remove(m); });
      }
    }catch(e){}
    geos.forEach(g => g.dispose());
  });
  return root;
}
