// Общие куски графики: солнце, туман, шум, небо, качество
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, uniform, texture, positionWorld, cameraPosition, mix, smoothstep, dot, max, pow, exp, normalize, time, fog, uv, floor, fract, sin } from 'three/tsl';
import { rng } from './world.js';

export const SUN = new THREE.Vector3(-0.5, 0.62, -0.6).normalize();
export const uSun = uniform(SUN);
// цвета времени суток — их меняет env.js
const uc = () => uniform(new THREE.Color(1, 1, 1));
export const U = { zen: uc(), hor: uc(), air: uc(), glow: uc(), lit: uc(), sunC: uc(), night: uniform(0), rain: uniform(0), hot: uniform(0), ground: uniform(0), swim: uniform(new THREE.Vector4(0, 0, 0, 0)) };
export const SUN_COLOR = new THREE.Color(1.0, 0.83, 0.58);

export const TIERS = {
  phone:  { label: 'Телефон',  pr: 1.35, msaa: 4, post: false, shadow: 1024, shadowR: 30, near: 14, mid: 42,  far: 150, small: 26, grass: 0.45, detail: false },
  high:   { label: 'Высокая',  pr: 1.5,  msaa: 4, post: true,  shadow: 2048, shadowR: 42, near: 22, mid: 58,  far: 205, small: 42, grass: 0.8, detail: true },
  ultra:  { label: 'Ультра',   pr: 2,    msaa: 4, post: true,  shadow: 3072, shadowR: 55, near: 44, mid: 115, far: 300, small: 60, grass: 1, detail: true },
};

// бесшовный шум: R,G — наклон (для воды), B — значение, A — мелкий шум
export function makeNoise(n = 256) {
  const layer = (seed, f0, oct) => {
    const out = new Float32Array(n * n);
    let amp = 1, f = f0;
    for (let o = 0; o < oct; o++, f *= 2, amp *= 0.5) {
      const r = rng(seed + o * 91), g = Float32Array.from({ length: f * f }, r);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = (i / n) * f, y = (j / n) * f, ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy;
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), jx = (ix + 1) % f, jy = (iy + 1) % f;
        out[j * n + i] += amp * ((g[iy * f + ix] * (1 - u) + g[iy * f + jx] * u) * (1 - v) + (g[jy * f + ix] * (1 - u) + g[jy * f + jx] * u) * v);
      }
    }
    let lo = 1e9, hi = -1e9;
    for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return out.map((v) => (v - lo) / (hi - lo));
  };
  const a = layer(5, 4, 5), b = layer(77, 16, 4), d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, at = (x, y) => a[((y + n) % n) * n + ((x + n) % n)];
    d[k * 4] = Math.max(0, Math.min(255, 128 + (at(i - 1, j) - at(i + 1, j)) * 900));
    d[k * 4 + 1] = Math.max(0, Math.min(255, 128 + (at(i, j - 1) - at(i, j + 1)) * 900));
    d[k * 4 + 2] = a[k] * 255; d[k * 4 + 3] = b[k] * 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export const noiseTex = makeNoise();

// цвет воздуха в направлении взгляда: прохладная дымка, золотая у солнца
export const airColor = Fn(([dir]) => {
  const s = max(dot(dir, uSun), 0.0);
  return mix(U.air, U.glow, pow(s, 5.0).mul(0.68)).add(U.glow.mul(pow(s, 40.0)).mul(0.4));
});
export const fogFactor = Fn(() => {
  const v = positionWorld.sub(cameraPosition), d = v.length();
  // гуще у воды и в низинах, выше — прозрачнее
  const low = exp(max(positionWorld.y.sub(1.0), 0.0).mul(-0.09));
  return float(1).sub(exp(max(d.sub(6), 0).mul(-1).mul(low.mul(0.0052).add(0.0036).mul(U.rain.mul(0.9).add(1))))).min(0.96);
});
export const fogNode = () => fog(airColor(normalize(positionWorld.sub(cameraPosition))), fogFactor());

export function makeSky() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)), y = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
    let c = mix(U.hor, U.zen, smoothstep(0.02, 0.62, y));
    c = mix(airColor(d), c, smoothstep(0.0, 0.28, y));
    const p = d.xz.div(y.add(0.18));
    const n = texture(noiseTex, p.mul(0.09).add(vec2(time.mul(0.0012), 0))).b.mul(0.65).add(texture(noiseTex, p.mul(0.31).add(vec2(0, time.mul(0.002)))).a.mul(0.35));
    const cl = smoothstep(U.rain.mul(-0.4).add(0.5), 0.78, n).mul(smoothstep(0.04, 0.22, y));
    c = mix(c, mix(U.hor.mul(0.72).add(U.zen.mul(0.55)), U.sunC.mul(1.55).add(U.hor.mul(0.3)), pow(s, 2.2)), cl.mul(0.85));
    // звёзды
    const g = d.mul(130), id = floor(g), rnd = fract(sin(dot(id, vec3(12.99, 78.23, 37.72))).mul(43758.5)), star = smoothstep(0.32, 0.05, fract(g).sub(0.5).length()).mul(smoothstep(0.985, 1, rnd)).mul(U.night).mul(cl.oneMinus()).mul(smoothstep(0.05, 0.3, y));
    return c.add(U.glow.mul(pow(s, 14.0)).mul(0.55)).add(U.sunC.mul(10).mul(smoothstep(0.99895, 0.99935, s)).mul(U.rain.oneMinus())).add(vec3(1.1, 1.2, 1.5).mul(star));
  })();
  const o = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), m);
  o.frustumCulled = false; o.renderOrder = 50;   // после всего непрозрачного: закрытое небо не считается
  return o;
}

// мягкие лучи сквозь кроны и водяная пыль: дешёвые прозрачные полотна
export function makeShafts(points) {
  const g = new THREE.PlaneGeometry(1, 1), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const u = uv(), dist = positionWorld.sub(cameraPosition).length();
  const n = texture(noiseTex, vec2(u.x.mul(0.35).add(positionWorld.x.mul(0.02)), time.mul(0.006))).b;
  const a = smoothstep(0, 0.35, u.x).mul(smoothstep(1, 0.65, u.x)).mul(smoothstep(0, 0.35, u.y)).mul(smoothstep(1, 0.7, u.y)).mul(smoothstep(0.35, 0.75, n)).mul(smoothstep(4, 14, dist)).mul(smoothstep(95, 45, dist));
  const toSun = max(dot(normalize(positionWorld.sub(cameraPosition)), uSun), 0);
  m.colorNode = vec4(U.sunC.mul(a).mul(0.95).mul(toSun.mul(0.26).add(0.03)), 1);
  const group = new THREE.Group(), list = [], last = new THREE.Vector3();
  for (const p of points) { const s = new THREE.Mesh(g, m); s.matrixAutoUpdate = false; s.renderOrder = 80; group.add(s); list.push([s, p]); }
  // лучи поворачиваются вслед за солнцем
  group.list = list; group.align = (force) => { if (!force && last.distanceToSquared(SUN) < 1e-4) return; last.copy(SUN); const up = SUN.clone(); for (const [s, p] of list) {
    const side = new THREE.Vector3(0, 0, 1).cross(up).normalize();
    side.applyAxisAngle(up, p.a);
    const nrm = side.clone().cross(up).normalize();
    s.matrix.makeBasis(side.multiplyScalar(p.w), up.clone().multiplyScalar(p.h), nrm).setPosition(new THREE.Vector3(p.x, p.y, p.z).addScaledVector(SUN, p.h * 0.42));
    s.matrixWorldNeedsUpdate = true;
  } };
  group.align();
  return group;
}

// Вывод на экран. У PostProcessing из three материал один на всех: второй эффект навсегда подменял первый
export class Screen {
  constructor(renderer, node) {
    this.renderer = renderer; const m = new THREE.NodeMaterial(); m.fragmentNode = node.context({ toneMapping: renderer.toneMapping, outputColorSpace: renderer.outputColorSpace }); this.quad = new THREE.QuadMesh(m);
  }
  render() { const R = this.renderer, t = R.toneMapping, c = R.outputColorSpace; R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace; this.quad.render(R); R.toneMapping = t; R.outputColorSpace = c; }
}
