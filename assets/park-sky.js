/* ─────────────────────────────────────────────────────────────
   PICKLE RACE PARK · v11c 실제 파주 시간·날씨 기반 하늘/조명
   - 태양·달의 실제 고도/방위(파주 37.7599N, 126.7800E) 계산
   - 하늘색·환경광·안개·노출·별·달·태양 원반을 연속 보간
   - 야간 투광등·가로등·창문·실내 조명 점등 계수 제공
   모든 값은 순수 계산(외부 API·유료 리소스 없음).
   ───────────────────────────────────────────────────────────── */
import * as THREE from 'three';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const DAY_MS = 86400000;
const J1970 = 2440588, J2000 = 2451545;
export const PAJU = { lat: 37.7599, lng: 126.78 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ── 천문 계산 (SunCalc 방식, 오차 수 분) ── */
const toDays = d => d.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
const e = RAD * 23.4397;
const solarMeanAnomaly = d => RAD * (357.5291 + 0.98560028 * d);
const eclipticLongitude = M => M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
const declination = L => Math.asin(Math.sin(e) * Math.sin(L));
const rightAscension = L => Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
const siderealTime = (d, lw) => RAD * (280.16 + 360.9856235 * d) - lw;
const altitudeOf = (H, phi, dec) => Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
const azimuthOf = (H, phi, dec) => Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));

function sunCoords(d){
  const M = solarMeanAnomaly(d);
  const L = eclipticLongitude(M);
  return { dec: declination(L), ra: rightAscension(L) };
}
function moonCoords(d){
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.229350 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dt = 385001 - 20905 * Math.cos(M);
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  return { ra, dec, dist: dt };
}

/* 방위: 북(-Z) 기준 시계방향. three.js 벡터로 변환 */
function toVec(azFromSouth, alt, lat){
  const az = azFromSouth * DEG + 180;          /* 나침반 방위(북=0, 동=90) */
  const ar = az * RAD, er = alt;
  return new THREE.Vector3(Math.sin(ar) * Math.cos(er), Math.sin(er), -Math.cos(ar) * Math.cos(er)).normalize();
}

export function celestial(date = new Date(), place = PAJU){
  const d = toDays(date);
  const lw = RAD * -place.lng, phi = RAD * place.lat;

  const sc = sunCoords(d);
  const H = siderealTime(d, lw) - sc.ra;
  const sunAlt = altitudeOf(H, phi, sc.dec);
  const sunAz = azimuthOf(H, phi, sc.dec);

  const mc = moonCoords(d);
  const Hm = siderealTime(d, lw) - mc.ra;
  const moonAlt = altitudeOf(Hm, phi, mc.dec);
  const moonAz = azimuthOf(Hm, phi, mc.dec);

  /* 달 위상: 태양-달 황경차(0=신월, 180=보름) */
  const elongation = Math.acos(clamp(Math.cos(sc.dec) * Math.cos(mc.dec) * Math.cos(mc.ra - sc.ra) + Math.sin(sc.dec) * Math.sin(mc.dec), -1, 1));
  const phase = (1 - Math.cos(elongation)) / 2;   /* 0 신월 … 1 보름 */
  const waxing = Math.sin(mc.ra - sc.ra) > 0;

  return {
    sunDir: toVec(sunAz, sunAlt), sunAltDeg: sunAlt * DEG, sunAzDeg: sunAz * DEG + 180,
    moonDir: toVec(moonAz, moonAlt), moonAltDeg: moonAlt * DEG,
    moonPhase: phase, waxing, moonDist: mc.dist
  };
}

/* ── 하늘 팔레트 (태양 고도 기준 연속 보간) ── */
const STOPS = [
  { e: -90, top: 0x03060d, hor: 0x0a1420, ground: 0x05080a, hemi: 0.11, amb: 0.035, exp: 1.34, fog: 0x070c14 },
  { e: -14, top: 0x050a16, hor: 0x101d2e, ground: 0x070c0b, hemi: 0.14, amb: 0.05,  exp: 1.32, fog: 0x0a1220 },
  { e: -7,  top: 0x122841, hor: 0x2c4560, ground: 0x141a18, hemi: 0.24, amb: 0.07,  exp: 1.22, fog: 0x22303f },
  { e: -3,  top: 0x27436a, hor: 0x7a6472, ground: 0x1d231c, hemi: 0.32, amb: 0.09,  exp: 1.16, fog: 0x6b6068 },
  { e: 1,   top: 0x35547c, hor: 0xd59a74, ground: 0x262a1e, hemi: 0.38, amb: 0.11,  exp: 1.08, fog: 0xa8907c },
  { e: 6,   top: 0x4a6c8c, hor: 0xf0bf8d, ground: 0x2c331f, hemi: 0.42, amb: 0.12,  exp: 1.04, fog: 0xbfa88e },
  { e: 14,  top: 0x50789e, hor: 0xe8d2b8, ground: 0x2f3a24, hemi: 0.46, amb: 0.13,  exp: 1.02, fog: 0xc2c2b4 },
  { e: 30,  top: 0x4a7ba8, hor: 0xd7e7f2, ground: 0x33402a, hemi: 0.50, amb: 0.12,  exp: 1.01, fog: 0xc9d4da },
  { e: 62,  top: 0x3d72a6, hor: 0xcde1f2, ground: 0x303d28, hemi: 0.52, amb: 0.12,  exp: 1.00, fog: 0xc4d2da }
];

const C = v => new THREE.Color(v);
function stopAt(elev){
  const E = clamp(elev, -90, 62);
  for (let i = 1; i < STOPS.length; i++){
    if (E <= STOPS[i].e){
      const a = STOPS[i - 1], b = STOPS[i];
      const t = clamp((E - a.e) / (b.e - a.e), 0, 1);
      return { a, b, t };
    }
  }
  return { a: STOPS[STOPS.length - 2], b: STOPS[STOPS.length - 1], t: 1 };
}

function phaseName(hour, elev){
  if (elev < -12) return 'night';
  if (elev < -2) return hour < 12 ? 'dawn' : 'dusk';
  if (elev < 9) return hour < 12 ? 'dawn' : 'golden';
  return 'day';
}

/* phase 이름 → 대표 시각 (기존 ?tod= 호환) */
export const PHASE_HOUR = { night: 2, dawn: 6.3, golden: 17.6, dusk: 19.2, day: 13 };

/* ── 최종 환경 계산 ── */
export function computeEnvironment({ date = new Date(), hour = null, phase = null, cloud = 30, code = 0, precip = 0, place = PAJU } = {}){
  let d = new Date(date.getTime());
  if (hour != null && isFinite(hour)){
    /* KST 기준 시각을 그 날짜의 실제 순간으로 (UTC = KST - 9h) */
    const kst = new Date(d.getTime() + 9 * 3600000);
    const hh = Math.floor(((hour % 24) + 24) % 24);
    const mm = Math.round((((hour % 1) + 1) % 1) * 60);
    kst.setUTCHours(hh, mm, 0, 0);
    d = new Date(kst.getTime() - 9 * 3600000);
  } else if (phase && PHASE_HOUR[phase] != null){
    return computeEnvironment({ date, hour: PHASE_HOUR[phase], cloud, code, precip, place });
  }

  const cel = celestial(d, place);
  const elev = cel.sunAltDeg;
  const overcast = clamp((cloud || 0) / 100, 0, 1);
  const rain = precip > 0.05 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;

  /* 그 날짜의 KST 시각 */
  const kstMs = d.getTime() + 9 * 3600000;
  const kstDate = new Date(kstMs);
  const h = kstDate.getUTCHours() + kstDate.getUTCMinutes() / 60;
  const ph = phaseName(h, elev);

  const { a, b, t } = stopAt(elev);
  const top = C(a.top).lerp(C(b.top), t);
  const hor = C(a.hor).lerp(C(b.hor), t);
  const ground = C(a.ground).lerp(C(b.ground), t);
  const fogBase = C(a.fog || a.hor).lerp(C(b.fog || b.hor), t);
  const hemiI = a.hemi + (b.hemi - a.hemi) * t;
  const ambI = a.amb + (b.amb - a.amb) * t;
  const exp = a.exp + (b.exp - a.exp) * t;

  const daylight = smooth(-8, 10, elev);           /* 환경광 계수 */
  const nightness = 1 - smooth(-6, 2, elev);

  /* 흐림·비: 회색으로 탈색, 밤에는 더 어둡게 */
  const grey = C(0x6b757e).multiplyScalar(0.18 + 0.82 * daylight);
  top.lerp(grey, overcast * 0.62);
  hor.lerp(C(0x9aa4ac).multiplyScalar(0.16 + 0.84 * daylight), overcast * 0.55);
  const fogCol = fogBase.lerp(hor, 0.45).lerp(C(0xffffff), rain ? 0.05 : 0.02);
  if (rain && daylight > 0.35){ fogCol.lerp(C(0x8b959b), 0.35); top.lerp(C(0x3d474f).multiplyScalar(0.4 + 0.6 * daylight), 0.35); }

  /* 태양 */
  const sunVis = smooth(-2.5, 1.5, elev);
  const sunCol = C(0xff7a3d).lerp(C(0xfff3e2), smooth(0, 28, elev));
  const sunI = 3.45 * smooth(-1.2, 12, elev) * (1 - overcast * 0.62) * (rain ? 0.62 : 1) * (snow ? 0.75 : 1);
  const sunGlow = sunVis * (1 - overcast * 0.55);

  /* 달 */
  const moonUp = smooth(-2, 4, cel.moonAltDeg);
  const moonI = 0.5 * moonUp * clamp(nightness + 0.18, 0, 1) * (1 - overcast * 0.72);
  const starI = clamp(1 - smooth(-14, -2, elev), 0, 1) * (1 - overcast * 0.88);
  const moonVis = moonUp * (1 - overcast * 0.6) * clamp(nightness + 0.1, 0, 1);

  /* 조명 점등 계수: 태양이 3° 아래로 내려가면 켜지고, -1°에서 완전 점등 */
  const lamps = clamp(smooth(3.5, -1.5, elev), 0, 1) * (1 - smooth(0.9, 1, overcast) * 0.15);
  const lampWarm = 1;

  /* 안개 */
  /* 모바일은 카메라가 멀어(≈400m) 안개가 화면을 덮기 쉬우므로 전체적으로 옅게 */
  let fogDensity = 0.00022 + nightness * 0.00055 + overcast * 0.00018;
  if (rain) fogDensity = 0.00105 + nightness * 0.00035;
  if (snow) fogDensity = 0.00090 + nightness * 0.00030;
  if (elev > -8 && elev < 6) fogDensity *= 1.12;     /* 새벽·해질녘 옅은 안개 */

  return {
    hour: h, phase: ph, sunAlt: elev, moonAlt: cel.moonAltDeg, daylight, nightness, overcast, rain, snow,
    sun: { dir: cel.sunDir, color: sunCol, intensity: sunI, glow: sunGlow },
    moon: { dir: cel.moonDir, intensity: moonI, visible: moonVis, phase: cel.moonPhase, waxing: cel.waxing },
    sky: {
      top, hor, ground, fogCol,
      haze: 0.22 + overcast * 0.32,
      cloud: clamp(overcast * 0.95 + 0.06, 0, 1),
      star: starI, moonVis, sunVis: sunGlow
    },
    hemi: { intensity: hemiI * (1 - overcast * 0.12) * (1 - rain * 0.25), color: C(0x9cb3d6).lerp(C(0xcfe4ff), daylight) },
    amb: { intensity: ambI + (rain ? 0.03 : 0) },
    fog: { color: fogCol, density: fogDensity },
    exposure: exp * (1 + (rain ? 0.05 : 0) + nightness * 0.02),
    lamps, lampWarm,
    weather: { kind: snow ? 'snow' : (rain ? 'rain' : 'clear'), wet: rain ? 1 : 0 }
  };
}

/* ── 스카이돔 셰이더 (태양·달·별·구름) ── */
const SKY_VERT = `
varying vec3 vDir;
void main(){
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = `
uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor;
uniform vec3 sunColor; uniform vec3 moonColor;
uniform vec3 sunDir; uniform vec3 moonDir;
uniform float haze; uniform float cloud; uniform float sunI; uniform float time;
uniform float night; uniform float starI; uniform float moonI; uniform float moonPhase; uniform float moonWaxing;
varying vec3 vDir;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=vn(p)*a; a*=0.5; p*=2.03; } return s; }

void main(){
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.40);
  vec3 col = mix(horizonColor, topColor, t);
  col = mix(col, groundColor, smoothstep(0.015, -0.12, h));

  /* 대기 산란: 태양 쪽 지평선이 붉게 */
  float sd = max(dot(dir, normalize(sunDir)), 0.0);
  float horizonGlow = pow(max(0.0, 1.0 - abs(h) * 3.4), 3.0) * pow(max(sd, 0.0), 2.2);
  col += sunColor * horizonGlow * 0.55 * sunI;

  /* 태양 원반 + 후광 */
  col += sunColor * pow(sd, 26.0) * 0.55 * sunI;
  col += sunColor * smoothstep(0.99955, 0.99988, sd) * 7.0 * sunI;

  /* 구름 (평면 투영 fbm, 밤에는 어둡게) */
  float hy = max(h, 0.015);
  vec2 uv = dir.xz / hy * 0.55;
  float cl = fbm(uv * 1.25 + vec2(time * 0.0045, 0.0));
  float cl2 = fbm(uv * 3.2 - vec2(time * 0.007, 0.0));
  float cov = smoothstep(0.54 - cloud * 0.34, 0.88 - cloud * 0.22, cl * 0.72 + cl2 * 0.28);
  vec3 cloudLit = mix(horizonColor * 1.04, sunColor * 1.10, 0.28 + 0.45 * pow(sd, 3.0));
  cloudLit *= (0.72 + 0.28 * (1.0 - night));
  col = mix(col, cloudLit, cov * cloud * smoothstep(0.0, 0.16, h) * 0.86);
  col = mix(col, horizonColor, haze * smoothstep(0.28, 0.0, abs(h)) * 0.5);

  /* 별 (밤에만, 구름이 많으면 약하게) */
  if (starI > 0.002 && h > 0.015){
    vec2 sp = dir.xz / hy * 190.0;
    float s1 = hash(floor(sp));
    float s2 = hash(floor(sp * 1.9 + 17.0));
    float tw = 0.55 + 0.45 * sin(time * 1.7 + hash(floor(sp * 3.0)) * 20.0);
    float star = step(0.9962, s1) * tw + step(0.9984, s2) * 0.55;
    col += vec3(0.86, 0.9, 1.0) * star * starI * smoothstep(0.008, 0.10, h);
    /* 은하수 띠 */
    float band = exp(-pow((dot(normalize(dir), normalize(vec3(0.35, 0.55, 0.75))) - 0.0) * 2.6, 2.0));
    col += vec3(0.10, 0.12, 0.18) * band * starI * 0.5;
  }

  /* 달 원반 + 후광 */
  float md = max(dot(dir, normalize(moonDir)), 0.0);
  if (moonI > 0.001){
    col += moonColor * pow(md, 60.0) * 0.35 * moonI;
    if (md > 0.9993){
      vec3 up = abs(moonDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 mx = normalize(cross(up, normalize(moonDir)));
      vec3 my = cross(normalize(moonDir), mx);
      vec2 p = vec2(dot(dir, mx), dot(dir, my)) / 0.0135;
      float r = length(p);
      if (r < 1.0){
        /* 위상: 밝은 면/어두운 면 경계 */
        float k = (moonWaxing > 0.5 ? 1.0 : -1.0) * (moonPhase * 2.0 - 1.0);
        float lit = smoothstep(-0.22, 0.22, p.x * k);
        float shade = mix(0.22, 1.0, lit);
        float crater = 0.86 + 0.14 * fbm(p * 3.0 + 4.0);
        float edge = smoothstep(1.0, 0.82, r);
        col = mix(col, moonColor * 1.35 * shade * crater, edge * (0.55 + 0.45 * moonI));
      }
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export function makeSkyDome(){
  const uniforms = {
    topColor: { value: new THREE.Color(0x050a16) },
    horizonColor: { value: new THREE.Color(0x101d2e) },
    groundColor: { value: new THREE.Color(0x070c0b) },
    sunColor: { value: new THREE.Color(0xffd2a2) },
    moonColor: { value: new THREE.Color(0xdfe6f2) },
    sunDir: { value: new THREE.Vector3(0, 0.4, 1) },
    moonDir: { value: new THREE.Vector3(0, 0.5, -1) },
    haze: { value: 0.3 }, cloud: { value: 0.35 }, sunI: { value: 1 }, time: { value: 0 },
    night: { value: 0 }, starI: { value: 0 }, moonI: { value: 0 }, moonPhase: { value: 0.5 }, moonWaxing: { value: 1 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 56, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms, mat };
}

/* 현재 유니폼 값 → PMREM 환경맵 (같은 하늘을 비추는 IBL) */
export class SkyEnvBaker {
  constructor(renderer){ this.renderer = renderer; this.pmrem = new THREE.PMREMGenerator(renderer); this.cache = new Map(); }
  bake(values){
    const key = values.__key || JSON.stringify(values, (k, v) => (v && v.isColor) ? v.getHexString() : v);
    if (this.cache.has(key)) return this.cache.get(key);
    const sky = makeSkyDome();
    Object.entries(values).forEach(([k, v]) => {
      if (k.startsWith('__') || !sky.uniforms[k]) return;
      if (v && v.isColor) sky.uniforms[k].value.copy(v);
      else if (v && v.isVector3) sky.uniforms[k].value.copy(v);
      else sky.uniforms[k].value = v;
    });
    const sc = new THREE.Scene();
    sc.add(sky.mesh);
    const tex = this.pmrem.fromScene(sc, 0, 1, 5000).texture;
    sky.mesh.geometry.dispose(); sky.mat.dispose();
    if (this.cache.size > 18){
      const first = this.cache.keys().next().value;
      try{ this.cache.get(first).dispose(); }catch(e){}
      this.cache.delete(first);
    }
    this.cache.set(key, tex);
    return tex;
  }
  dispose(){ this.cache.forEach(t => { try{ t.dispose(); }catch(e){} }); this.cache.clear(); this.pmrem.dispose(); }
}

/* 테스트·HUD용: 지금 파주 시각(소수) */
export function pajuHour(date = new Date()){
  const kst = new Date(date.getTime() + 9 * 3600000);
  return kst.getUTCHours() + kst.getUTCMinutes() / 60 + kst.getUTCSeconds() / 3600;
}
