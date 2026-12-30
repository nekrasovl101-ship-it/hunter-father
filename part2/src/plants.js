// Растительность джунглей. Все листья — настоящая непрозрачная геометрия без «вырезанных» текстур:
// видеокарта сразу отбрасывает закрытые листья, поэтому густой лес рисуется быстро и без ряби.
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, attribute, positionGeometry, positionWorld, cameraPosition, normalGeometry, mix, smoothstep, dot, max, pow, normalize, abs, sin, time, uv, uniform, texture, transformNormalToView, varying } from 'three/tsl';
import { rng, scatterCell, Trunks, HALF, CELL, CN, smooth } from './world.js';
import { uSun, noiseTex, U } from './gfx.js';
import { tex } from './terrain.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
export const uPlayer = uniform(new THREE.Vector3());
export const uStir = uniform(0);                                                             // рывок от шага
export const uTrail = [0, 1, 2, 3].map(() => uniform(new THREE.Vector4(0, -99, 0, 0)));      // след: трава ещё качается после прохода
export const uBeast = [0, 1].map(() => uniform(new THREE.Vector4(0, -99, 0, 0)));            // ближние звери тоже раздвигают кусты

class Build {
  constructor(solid = true) { this.solid = solid; this.p = []; this.n = []; this.c = []; this.u = []; this.s = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(p, n, c, u, v, sway) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c[0], c[1], c[2]); this.u.push(u, v); this.s.push(sway); return this.count - 1; }
  t(...a) { this.i.push(...a); }
  // лист из двух треугольников со сгибом по жилке
  leaf(b, dir, nrm, len, wid, col, sway) {
    const side = V().crossVectors(dir, nrm).normalize(), mid = b.clone().addScaledVector(dir, len * 0.45);
    const tip = b.clone().addScaledVector(dir, len).addScaledVector(nrm, -len * 0.12);
    const l = mid.clone().addScaledVector(side, wid / 2).addScaledVector(nrm, len * 0.07), r = mid.clone().addScaledVector(side, -wid / 2).addScaledVector(nrm, len * 0.07);
    const a = this.v(b, nrm, col, 0.5, 0, sway), q = this.v(l, nrm, col, 0, 0.45, sway), t = this.v(tip, nrm, col, 0.5, 1, sway), w = this.v(r, nrm, col, 1, 0.45, sway);
    this.t(a, q, t, a, t, w);
  }
  // большой изогнутый лист (банан, таро): профиль ширины prof(t)
  blade(b, dir, len, wid, droop, segs, col, prof, sway, fold = 0.18) {
    const side = V().crossVectors(dir, UP).normalize(); if (side.lengthSq() < 0.1) side.set(1, 0, 0);
    const pos = b.clone(), d = dir.clone(); let prev = null;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, w = (wid / 2) * prof(t), n = V().crossVectors(side, d).normalize();
      const nl = n.clone().addScaledVector(side, 0.35).normalize(), nr = n.clone().addScaledVector(side, -0.35).normalize();
      const cc = col.map((q) => q * (0.75 + 0.4 * t)), sw = sway * t * t;
      const m = this.v(pos, n, cc, 0.5, t, sw);
      const l = this.v(pos.clone().addScaledVector(side, -w).addScaledVector(n, w * fold), nl, cc, 0, t, sw), r = this.v(pos.clone().addScaledVector(side, w).addScaledVector(n, w * fold), nr, cc, 1, t, sw);
      if (prev) this.t(prev[0], prev[1], m, prev[1], l, m, prev[0], m, prev[2], prev[2], m, r);
      prev = [m, l, r];
      pos.addScaledVector(d, len / segs); d.y -= (droop / segs) * (0.4 + t * 1.4); d.normalize();
    }
  }
  // перистый лист (пальма, папоротник)
  frond(b, dir, len, wid, droop, pairs, col, sway, hang = 0.35) {
    const side = V().crossVectors(dir, UP).normalize(), pos = b.clone(), d = dir.clone(); let prev = null;
    for (let k = 0; k <= pairs; k++) {
      const t = k / pairs, n = V().crossVectors(side, d).normalize(), sw = sway * t * t, w = wid * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) * 0.5 + 0.02;
      const rib = [this.v(pos.clone().addScaledVector(side, 0.012 * len * 0.25), n, [0.2, 0.22, 0.08], 0.5, 0, sw), this.v(pos.clone().addScaledVector(side, -0.012 * len * 0.25), n, [0.2, 0.22, 0.08], 0.5, 0, sw)];
      if (prev) this.t(prev[0], prev[1], rib[0], prev[1], rib[1], rib[0]);
      prev = rib;
      if (k > 0) for (const s of [-1, 1]) {
        const ld = side.clone().multiplyScalar(s).addScaledVector(d, 0.55).addScaledVector(UP, -hang * (0.6 + t)).normalize(), gap = (len / pairs) * 0.42;
        const nn = n.clone().addScaledVector(side, s * 0.4).normalize(), cc = col.map((q) => q * (0.72 + 0.45 * t));
        const a = this.v(pos.clone().addScaledVector(d, -gap), nn, cc, 0.3, 0, sw), e = this.v(pos.clone().addScaledVector(d, gap), nn, cc, 0.7, 0, sw);
        const f = this.v(pos.clone().addScaledVector(ld, w), nn, cc, 0.5, 1, sw + 0.03 * sway);
        this.t(a, e, f);
      }
      pos.addScaledVector(d, len / pairs); d.y -= (droop / pairs) * (0.3 + t * 1.5); d.normalize();
    }
  }
  tube(pts, rad, sides, col, sway = () => 0, flute = null, vs = 1) {
    if (this.solid) col = col.map((q) => q * (col[1] >= col[0] ? 2.6 : 1.25));   // зелёные стебли и лианы светлее древесины
    let prev = null, along = 0;
    for (let k = 0; k < pts.length; k++) {
      const d = (pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(0, k - 1)])).normalize();
      const x = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), z = V().crossVectors(x, d), ring = [];
      if (k) along += pts[k].distanceTo(pts[k - 1]);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, r = rad(k / (pts.length - 1)) * (flute ? flute(a, pts[k].y) : 1);
        const n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
        ring.push(this.v(pts[k].clone().addScaledVector(n, r), n, col, this.solid ? 6 : (j / sides) * 2, along * 0.35 * vs, sway(k / (pts.length - 1))));
      }
      if (prev) for (let j = 0; j < sides; j++) this.t(prev[j], ring[j], prev[j + 1], prev[j + 1], ring[j], ring[j + 1]);
      prev = ring;
    }
  }
  blob(c, r, sq, col, r0, detail = 1, sway = 0.3) {
    const g = new THREE.IcosahedronGeometry(1, detail), q = g.attributes.position, base = this.count, m = new Map(), ids = [];
    for (let i = 0; i < q.count; i++) {
      const n = V().fromBufferAttribute(q, i), key = n.toArray().map((e) => e.toFixed(3)).join();
      if (!m.has(key)) {
        const w = r * (0.84 + 0.32 * r0()), k = 0.55 + 0.45 * smooth(-0.7, 0.9, n.y);
        m.set(key, this.v(V(c.x + n.x * w, c.y + n.y * w * sq, c.z + n.z * w), n, col.map((e) => e * k), 3, 0.5, sway));   // uv.x = 3 — метка «масса листвы»
      }
      ids.push(m.get(key));
    }
    this.i.push(...ids); return base;
  }
  geo() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('tone', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setIndex(this.i);
    return g;
  }
}
const randDir = (r) => { const y = r() * 2 - 1, a = r() * Math.PI * 2, k = Math.sqrt(1 - y * y); return V(Math.cos(a) * k, y, Math.sin(a) * k); };

// ---------- виды ----------
function crown(b, clumps, lod, r, col, size, per) {
  for (const c of clumps) {
    const cnt = Math.round(per * [1.35, 0.42, 0.1][lod]), k = size * [0.88, 1.6, 3.2][lod];
    if (lod === 2) b.blob(c, c.r * 0.86, 0.62, col, r, 0);   // вблизи хватает листьев, вдали — общая масса
    for (let i = 0; i < cnt; i++) {
      const d = randDir(r);
      const rr = c.r * (0.55 + 0.5 * Math.sqrt(r())), p = V(c.x + d.x * rr, c.y + d.y * rr * 0.62, c.z + d.z * rr);
      const n = d.clone().add(V(0, 0.55, 0)).addScaledVector(randDir(r), 0.45).normalize();
      const ld = d.clone().addScaledVector(randDir(r), 0.9).addScaledVector(n, -0.3); ld.addScaledVector(n, -ld.dot(n)).normalize();
      const light = (0.62 + 0.45 * smooth(-0.6, 0.8, d.y)) * (0.8 + 0.4 * r());
      b.leaf(p, ld, n, k * (0.8 + 0.5 * r()), k * 0.52, [col[0] * light * (0.85 + 0.4 * r()), col[1] * light, col[2] * light], 0.5);
    }
  }
}
function kapok(lod) {   // гигант верхнего яруса с досковидными корнями и лианами
  const r = rng(11), wood = new Build(false), b = new Build(), W = lod ? b : wood, tc = lod ? [0.17, 0.14, 0.1] : [0.62, 0.55, 0.45];
  const flute = (a, y) => 1 + 2.6 * Math.exp(-Math.max(0, y) * 0.75) * Math.pow(0.5 + 0.5 * Math.cos(a * 5 + 0.6), 3) + 0.05 * Math.sin(a * 9 + y);
  const pts = [-0.8, 0, 0.5, 1.1, 2, 3.4, 6, 10, 15, 19].map((y) => V(Math.sin(y * 0.16) * 0.35, y, Math.cos(y * 0.13) * 0.3 - 0.3));
  W.tube(lod === 2 ? [pts[0], pts[3], pts[9]] : pts, (t) => 0.78 - 0.36 * t, [30, 12, 5][lod], tc, () => 0, lod === 2 ? null : flute);
  const clumps = [];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + r() * 0.5, up = i < 4 ? 1 : 0, R = up ? 1.5 + r() * 2.4 : 4.4 + r() * 4, c = V(Math.cos(a) * R, 21 + (up ? 4 : 0) + r() * 2.6, Math.sin(a) * R);
    c.r = 2.3 + r() * 1.5; clumps.push(c);
    const s = pts[9].clone().lerp(pts[8], r() * 0.7), m = s.clone().lerp(c, 0.5).add(V(0, 0.9, 0));
    if (lod < 2) W.tube([s, m, c], (t) => 0.27 - 0.2 * t, lod ? 4 : 7, tc);
  }
  crown(b, clumps, lod, r, [0.082, 0.165, 0.026], 0.74, 400);
  if (lod < 2) for (let i = 0; i < (lod ? 5 : 11); i++) {       // лианы
    const c = clumps[i % 13], a = r() * 6.28, x = c.x + Math.cos(a) * 1.6, z = c.z + Math.sin(a) * 1.6, L = 7 + r() * 11, q = [];
    for (let k = 0; k <= 6; k++) q.push(V(x + Math.sin(k * 0.9 + a) * 0.3, c.y - 1 - (L * k) / 6, z + Math.cos(k * 0.7 + a) * 0.3));
    b.tube(q, () => 0.035, 3, [0.1, 0.1, 0.045], (t) => t * 0.9);
    if (!lod) for (let k = 0; k < 26; k++) { const t = r(), p = q[Math.min(6, Math.floor(t * 6))].clone().lerp(q[Math.min(6, Math.floor(t * 6) + 1)], (t * 6) % 1), d = randDir(r); d.y = -0.8; b.leaf(p, d.normalize(), V(d.x, 0.7, d.z).normalize(), 0.3, 0.17, [0.11, 0.21, 0.04], 0.4 + t * 0.5); }
  }
  return { leaf: b, wood: lod ? null : wood };
}
function midTree(lod) {
  const r = rng(23), wood = new Build(false), b = new Build(), W = lod ? b : wood, tc = lod ? [0.15, 0.125, 0.09] : [0.5, 0.46, 0.36];
  const pts = [-0.5, 0, 0.6, 2, 4, 6.4].map((y) => V(Math.sin(y * 0.5) * 0.4, y, Math.sin(y * 0.33) * 0.35));
  W.tube(lod === 2 ? [pts[0], pts[5]] : pts, (t) => 0.27 * (1 - t * 0.5) + 0.2 * Math.exp(-t * 9), [11, 6, 4][lod], tc);
  const clumps = [];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + r(), R = i ? 1.4 + r() * 1.9 : 0, c = V(Math.cos(a) * R, 6 + (i % 4) * 1.05 + r() * 0.8, Math.sin(a) * R); c.r = 1.5 + r() * 0.65; clumps.push(c);
    if (lod < 2) W.tube([pts[3 + (i % 3)], pts[3 + (i % 3)].clone().lerp(c, 0.5).add(V(0, 0.3, 0)), c], (t) => 0.1 - 0.07 * t, lod ? 3 : 5, tc);
  }
  crown(b, clumps, lod, r, [0.078, 0.175, 0.028], 0.5, 300);
  return { leaf: b, wood: lod ? null : wood };
}
function palm(lod) {
  const r = rng(37), wood = new Build(false), b = new Build(), W = lod ? b : wood, tc = lod ? [0.2, 0.17, 0.12] : [0.7, 0.62, 0.5];
  const pts = Array.from({ length: lod ? 4 : 9 }, (_, i, n = lod ? 3 : 8) => { const t = i / n; return V(1.5 * t * t, -0.4 + 9 * t, 0.5 * Math.sin(t * 2)); });
  W.tube(pts, (t) => 0.17 - 0.05 * t + 0.13 * Math.exp(-t * 14), [10, 5, 3][lod], tc, () => 0, null, 3);
  const top = pts[pts.length - 1], N = [19, 13, 8][lod];
  for (let i = 0; i < N; i++) {
    const a = i * 2.4, e = 1.05 - (i / N) * 1.35, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    b.frond(top, d.normalize(), 3.7 + r() * 0.8, [1.5, 1.8, 2.3][lod], 2.1, [26, 11, 4][lod], [0.085, 0.17, 0.03], 0.7, 0.55);
  }
  return { leaf: b, wood: lod ? null : wood };
}
function banana(lod) {
  const r = rng(41), b = new Build(), N = lod ? 6 : 10;
  b.tube([V(0, -0.2, 0), V(0.03, 1, 0), V(0.08, 1.7, 0.03)], (t) => 0.12 - 0.05 * t, lod ? 4 : 8, [0.2, 0.22, 0.09]);
  for (let i = 0; i < N; i++) {
    const a = i * 2.4 + r() * 0.4, e = 1.25 - (i / N) * 0.85, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    b.blade(V(0.06, 1.5, 0.02), d, 2.2 + r() * 0.7, 0.62, 1.5 + r() * 0.7, lod ? 4 : 9, [0.105, 0.215, 0.028], (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.6), 0.55);
  }
  return { leaf: b };
}
function taro(lod) {    // «слоновьи уши»
  const r = rng(43), b = new Build(), N = lod ? 6 : 11;
  for (let i = 0; i < N; i++) {
    const a = i * 2.4 + r(), R = 0.22 + r() * 0.42, hgt = 0.55 + r() * 0.75, top = V(Math.cos(a) * R, hgt, Math.sin(a) * R);
    if (!lod) b.tube([V(0, 0, 0), V(Math.cos(a) * R * 0.4, hgt * 0.6, Math.sin(a) * R * 0.4), top], () => 0.012, 3, [0.13, 0.17, 0.05], (t) => t * 0.2);
    const d = V(Math.cos(a), -0.25 - r() * 0.3, Math.sin(a)).normalize();
    b.blade(top.clone().addScaledVector(d, -0.16), d, 0.72 + r() * 0.25, 0.62, 0.7, lod ? 2 : 6, [0.06, 0.165, 0.032], (t) => (t < 0.28 ? 0.62 + t * 1.35 : Math.pow(1 - (t - 0.28) / 0.72, 0.72)), 0.2, 0.28);
  }
  return { leaf: b };
}
function fern(lod) {
  const r = rng(47), b = new Build(), N = lod ? 6 : 12;
  for (let i = 0; i < N; i++) { const a = i * 2.4 + r() * 0.4, e = 0.95 - r() * 0.45; b.frond(V(0, 0.03, 0), V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), 0.85 + r() * 0.4, 0.42, 1.7, lod ? 5 : 13, [0.085, 0.19, 0.03], 0.18, 0.05); }
  return { leaf: b };
}
function bush(lod) {
  const r = rng(53), b = new Build(), clumps = [];
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + r(), c = V(Math.cos(a) * 0.5, 0.45 + r() * 0.45, Math.sin(a) * 0.5); c.r = 0.55 + r() * 0.25; clumps.push(c); }
  crown(b, clumps, lod, r, [0.07, 0.15, 0.03], 0.25, 130);
  return { leaf: b };
}
function grass(lod) {
  const r = rng(59), b = new Build(), N = lod ? 7 : 16;
  for (let i = 0; i < N; i++) {
    const a = r() * 6.28, R = r() * 0.34, h = 0.2 + r() * 0.3, d = V(Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45).normalize();
    b.blade(V(Math.cos(a) * R, -0.03, Math.sin(a) * R), d, h, lod ? 0.036 : 0.019, 1.3, lod ? 1 : 3, [0.1, 0.175, 0.035], (t) => 1 - t * 0.95, 0.16, 0.1);
  }
  return { leaf: b };
}

// геликония: огненные соцветия среди листьев
function flower(lod) {
  const r = rng(61), b = new Build(), N = lod ? 5 : 8;
  for (let i = 0; i < N; i++) { const a = i * 2.4 + r(), e = 1 - r() * 0.4, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); b.blade(V(0, 0, 0), d, 0.6 + r() * 0.3, 0.17, 1.1, lod ? 2 : 4, [0.07, 0.17, 0.03], (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)), 0.7), 0.2); }
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + 0.4, top = V(Math.cos(a) * 0.14, 0.78 + r() * 0.25, Math.sin(a) * 0.14);
    if (!lod) b.tube([V(0, 0, 0), top], () => 0.008, 3, [0.08, 0.14, 0.03], (t) => t * 0.2);
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, y = top.y - 0.05 * i, d = V(Math.cos(a) * s, 0.55, Math.sin(a) * s).normalize(); b.leaf(V(top.x, y, top.z), d, V(-d.x * 0.5, 0.85, -d.z * 0.5).normalize(), 0.17 - i * 0.012, 0.055, i > 3 ? [0.75, 0.34, 0.02] : [0.72, 0.07, 0.035], 0.2); }
  }
  return { leaf: b };
}
// кувшинки
function lily(lod) {
  const r = rng(67), b = new Build();
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, R = i ? 0.35 + r() * 0.35 : 0, c = V(Math.cos(a) * R, r() * 0.012, Math.sin(a) * R), q = 0.17 + r() * 0.12, n = lod ? 7 : 14, rot = r() * 6, m = b.v(c, UP, [0.07, 0.17, 0.045], 0.42, 0.5, 0); let p = -1;
    for (let k = 0; k <= n; k++) { const t = rot + 0.25 + (k / n) * 5.8, v = b.v(V(c.x + Math.cos(t) * q, c.y + 0.012, c.z + Math.sin(t) * q), UP, [0.085, 0.2, 0.05], 0.3, 0.5, 0); if (k) b.t(m, v, p); p = v; }
  }
  for (let k = 0; k < 2; k++) for (let i = 0; i < (lod ? 6 : 14); i++) { const a = i * 2.4, e = 0.25 + (i / 14) * 1.05, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); b.leaf(V(k * 0.42 - 0.1, 0.02, k * 0.25), d, V(-d.x, 1, -d.z).normalize(), 0.13, 0.05, [0.85, 0.32 + i * 0.012, 0.5], 0); }
  return { leaf: b };
}

// плотность: d — метры от кромки воды, open — поляна у старта и храм
const land = (e, m = 0.5) => (e.dep > -m ? 0 : 1);
export const SPECIES = [
  { key: 'kapok', make: kapok, seed: 101, spacing: 12.5, scale: [0.8, 1.25], trunk: 0.85, trunkH: 19, tall: 30, sink: 0.25, density: (e) => land(e, 0.9) * smooth(4, 10, e.d) * (e.s < 0.35) * (1 - e.open) * 0.8 },
  { key: 'mid', make: midTree, seed: 202, spacing: 6.4, scale: [0.75, 1.45], trunk: 0.3, trunkH: 6, tall: 14, sink: 0.2, density: (e) => land(e, 0.7) * smooth(1.5, 7, e.d) * (e.s < 0.42) * (1 - e.open) * 0.62 },
  { key: 'palm', make: palm, seed: 303, spacing: 7, scale: [0.6, 1.2], trunk: 0.22, trunkH: 9, tall: 13, sink: 0.1, density: (e) => land(e, 0.35) * (e.s < 0.4) * (1 - e.open) * (0.62 * smooth(16, 2, e.d) + 0.12) },
  { key: 'banana', make: banana, seed: 404, spacing: 3.6, scale: [0.6, 1.1], small: 1.6, tall: 4, density: (e) => land(e, 0.3) * (e.s < 0.4) * (1 - e.open) * smooth(1, 6, e.d) * (0.34 * smooth(0.45, 0.6, e.patch) + 0.08) },
  { key: 'taro', make: taro, seed: 505, spacing: 1.9, scale: [0.42, 0.88], small: 1, tall: 2, density: (e) => land(e, 0.12) * (e.s < 0.45) * (1 - e.open * 0.96) * (0.75 * smooth(7, 0, e.d) + 0.42 * smooth(0.5, 0.62, e.patch)) },
  { key: 'fern', make: fern, seed: 606, spacing: 1.45, scale: [0.45, 0.95], small: 1, tall: 1.5, density: (e) => land(e, 0.35) * (e.s < 0.6) * (1 - e.open * 0.86) * (0.2 + 0.5 * smooth(0.55, 0.4, e.patch)) },
  { key: 'bush', make: bush, seed: 707, spacing: 3.1, scale: [0.6, 1.25], small: 1.5, tall: 2.5, density: (e) => land(e, 0.4) * (e.s < 0.5) * (1 - e.open) * 0.36 },
  { key: 'grass', make: grass, seed: 808, spacing: 0.62, scale: [0.7, 1.25], small: 0.66, tall: 1, grass: true, density: (e) => land(e, 0.1) * (e.s < 0.4) * (0.35 * smooth(0.42, 0.62, e.patch) + 0.4 * smooth(6, 0, e.d) + 0.3 * e.open + 0.14) },
  { key: 'flower', make: flower, seed: 909, spacing: 2.1, scale: [0.6, 1.1], small: 1.1, tall: 1.2, density: (e) => land(e, 0.4) * (e.s < 0.4) * (1 - e.open * 0.9) * (0.07 + 0.55 * smooth(0.56, 0.66, e.patch)) },
  { key: 'lily', make: lily, seed: 919, spacing: 1.7, scale: [0.8, 1.7], small: 1.5, tall: 0.6, water: true, density: (e) => (e.dep > 0.18 && e.dep < 1.25 && e.z > -38 ? 0.75 * smooth(0.52, 0.62, e.patch) : 0) },
];

// ---------- материалы ----------
const iA = () => attribute('iA', 'vec4'), iB = () => attribute('iB', 'vec4');
const place = (wind) => Fn(() => {
  const a = iA(), b = iB(), p = positionGeometry.mul(a.w);
  const w = vec3(b.x.mul(p.x).add(b.y.mul(p.z)), p.y, b.x.mul(p.z).sub(b.y.mul(p.x))).add(a.xyz);
  if (!wind) return w;
  const s = attribute('sway', 'float').mul(a.w);
  const gust = sin(time.mul(0.55).add(a.x.mul(0.05)).add(a.z.mul(0.04))).mul(0.5).add(0.7);
  const ph = w.x.mul(0.9).add(w.z.mul(0.7)).add(w.y.mul(0.6));
  const off = vec3(sin(time.mul(1.7).add(ph)), sin(time.mul(2.3).add(ph.mul(1.3))).mul(0.45), sin(time.mul(1.3).add(ph.mul(0.8)))).mul(s).mul(gust).mul(0.12);
  if (wind < 2) return w.add(off);                 // деревья и дальняя зелень — только ветер, это вчетверо дешевле
  // кусты раздвигаются перед охотником
  const away = w.sub(uPlayer), dist = away.length(), push = smoothstep(1.5, 0.3, dist).mul(smoothstep(0, 0.12, s)).mul(0.45);
  const soft = smoothstep(0, 0.12, s), jolt = sin(time.mul(23).sub(dist.mul(5)).add(ph)).mul(uStir).mul(smoothstep(2.6, 0.3, dist)).mul(0.13).mul(soft);
  let o2 = off.add(normalize(away.mul(vec3(1, 0.1, 1)).add(1e-4)).mul(push)).add(vec3(jolt, 0, jolt.mul(-0.7)));
  // позади охотника стебли распрямляются с затухающей дрожью
  for (const q of uTrail) { const v = w.sub(q.xyz), l = v.length(); o2 = o2.add(normalize(v.mul(vec3(1, 0, 1)).add(1e-4)).mul(smoothstep(1.1, 0.1, l).mul(q.w).mul(soft).mul(sin(time.mul(15).add(ph)).mul(0.1).add(0.13)))); }
  for (const q of uBeast) { const v = w.sub(q.xyz), l = v.length(); o2 = o2.add(normalize(v.mul(vec3(1, 0.1, 1)).add(1e-4)).mul(smoothstep(1.9, 0.4, l).mul(q.w).mul(soft).mul(0.5))); }
  return w.add(o2);
})();
const rotN = () => { const b = iB(), n = normalGeometry; return varying(vec3(b.x.mul(n.x).add(b.y.mul(n.z)), n.y, b.x.mul(n.z).sub(b.y.mul(n.x)))); };

export function leafMaterial(wind = 1, far = false) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  m.positionNode = place(wind);
  const N = normalize(rotN()), tone = varying(attribute('tone', 'vec3')), tint = varying(iB().z), u = uv();
  const vein = smoothstep(0.0, 0.07, abs(u.x.sub(0.5))).mul(0.28).add(0.72);
  const ribs = sin(u.y.mul(46).add(abs(u.x.sub(0.5)).mul(26))).mul(0.06).add(0.97);
  // масса листвы внутри кроны: рисунок из мелких пятен света и глубокой тени вместо гладкого шара
  const wood = smoothstep(4, 5, u.x), mass = smoothstep(1.5, 2.5, u.x), P3 = positionWorld;
  // дальняя листва: без шума и бликов, в тумане их не видно
  if (far) {
    m.colorNode = tone.mul(mix(1, 0.72, mass.mul(wood.oneMinus()))).mul(mix(mix(vec3(0.82, 0.92, 0.9), vec3(1.35, 1.1, 0.75), tint), vec3(0.27, 0.3, 0.26), wood)); m.normalNode = transformNormalToView(N);
    const bk = varying(pow(max(dot(normalize(positionWorld.sub(cameraPosition)), uSun), 0), 3).mul(1.7).add(0.1).mul(max(dot(N, uSun).negate().mul(0.5).add(0.55), 0))); m.emissiveNode = m.colorNode.mul(mass.mul(0.6).oneMinus()).mul(wood.oneMinus()).mul(vec3(1.55, 1.45, 0.62)).mul(U.sunC).mul(bk).mul(tone.y.mul(5.5).min(1)); return m;
  }
  const nn = texture(noiseTex, P3.xz.mul(0.31).add(P3.y.mul(vec2(0.23, 0.37)))).a, n2 = texture(noiseTex, P3.zy.mul(0.62).add(P3.x.mul(0.41))).a;
  const leafy = smoothstep(0.42, 0.72, nn.mul(0.5).add(n2.mul(0.5))).mul(1.0).add(0.34);
  const col = tone.mul(mix(1, leafy, mass.mul(wood.oneMinus()))).mul(mix(mix(vec3(0.82, 0.92, 0.9), vec3(1.35, 1.1, 0.75), tint), vec3(0.27, 0.3, 0.26), wood)).mul(mix(vein.mul(ribs), 1, mass));
  m.colorNode = col;
  m.normalNode = transformNormalToView(N);
  // свет сквозь лист и влажный блик
  const Vw = normalize(cameraPosition.sub(positionWorld)), back = pow(max(dot(Vw.negate(), uSun), 0), 3), thru = max(dot(N, uSun).negate().mul(0.5).add(0.55), 0);
  const gloss = pow(max(dot(normalize(Vw.add(uSun)), N), 0), 26).mul(0.10);
  const lum = tone.y.mul(5.5).min(1);
  m.emissiveNode = col.mul(mass.mul(0.6).oneMinus()).mul(wood.oneMinus()).mul(vec3(1.55, 1.45, 0.62)).mul(U.sunC).mul(back.mul(1.7).add(0.1)).mul(thru).mul(lum).add(U.sunC.mul(gloss).mul(lum).mul(mass.oneMinus()));
  return m;
}
export function barkMaterial(tier) {
  const p = tier.detail ? 'textures/' : 'textures/m/', m = new THREE.MeshLambertNodeMaterial();
  m.positionNode = place(0);
  const N = normalize(rotN()), t = texture(tex(p + 'bark_brown_02_albedo.jpg'), uv()).rgb, n = texture(noiseTex, positionWorld.xz.add(positionWorld.y.mul(0.6)).mul(0.13)).b;
  const y = positionWorld.y.sub(varying(iA().y));
  const moss = smoothstep(0.45, 0.65, n.add(smoothstep(5, 0, y).mul(0.3)).add(N.x.mul(-0.1)));
  m.colorNode = mix(t.mul(varying(attribute('tone', 'vec3'))), vec3(0.10, 0.16, 0.035).mul(t.g.mul(3).add(0.5)), moss.mul(0.6)).mul(2.7).mul(smoothstep(-0.4, 1.4, y).mul(0.45).add(0.55));
  m.normalNode = transformNormalToView(N);
  return m;
}

// ---------- лес: пересборка видимых экземпляров ----------
export class Forest extends THREE.Group {
  constructor(tier, webgpu) {
    super();
    // three r170 на WebGPU ошибочно умножает длину записи на 4 байта (writeBuffer ждёт элементы) — делим заранее
    this.rangeK = webgpu ? 1 : 4;
    this.tier = tier;
    this.trunks = new Trunks();
    const leafM = leafMaterial(1), nearM = leafMaterial(2), farM = leafMaterial(1, true), barkM = barkMaterial(tier);
    this.kinds = SPECIES.map((sp) => {
      const cells = new Array(CN * CN), lods = [];
      for (let l = 0; l < (sp.small ? 2 : 3); l++) {
        const g = sp.make(l), max = sp.small ? (sp.grass ? 15000 : 5200) : [500, 1600, 5200][l];
        const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
        a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
        const meshes = [];
        for (const [part, mat] of [[g.wood, barkM], [g.leaf, sp.small && !sp.water && l === 0 ? nearM : l === 2 ? farM : leafM]]) {
          if (!part) continue;
          const geo = part.geo(); geo.setAttribute('iA', a); geo.setAttribute('iB', b); geo.instanceCount = 0;
          const o = new THREE.Mesh(geo, mat);
          o.frustumCulled = false; o.receiveShadow = l < 2; o.castShadow = l === 0 || (l === 1 && !!sp.small && !sp.grass); if (sp.grass) o.castShadow = false;
          o.renderOrder = 2 + l * 6 + (sp.small ? 1 : 0); this.add(o); meshes.push(o);
        }
        lods.push({ a, b, max, n: 0, meshes, tris: g.leaf.i.length / 3 });
      }
      return { sp, cells, lods, reach: sp.small ? tier.small * sp.small * 2.2 + CELL : tier.far + CELL * 2.5 };
    });
    this.all = Array.from({ length: CN * CN }, (_, i) => ({ i, x: (i % CN + 0.5) * CELL - HALF, z: (Math.floor(i / CN) + 0.5) * CELL - HALF, d: 0 })); this.order = []; this.queue = []; this.qp = new THREE.Vector3(1e9); this.fresh = 0;
    this.last = new THREE.Vector3(1e9); this.dir = new THREE.Vector3();
    this.fr = new THREE.Frustum(); this.m4 = new THREE.Matrix4(); this.sph = new THREE.Sphere(); this.fov = 0;
  }
  around(p, R) { const c = (v) => Math.min(CN - 1, Math.max(0, Math.floor((v + HALF) / CELL))), out = []; for (let j = c(p.z - R); j <= c(p.z + R); j++) for (let i = c(p.x - R); i <= c(p.x + R); i++) { const q = this.all[j * CN + i]; q.d = Math.hypot(q.x - p.x, q.z - p.z); if (q.d < R + CELL) out.push(q); } return out.sort((a, b) => a.d - b.d); }
  grow(L, i) { if (!L.cells[i]) L.cells[i] = scatterCell(L.sp, i % CN, Math.floor(i / CN), this.trunks); }
  // деревья в прямоугольнике — сразу (нужны для тени на земле)
  trees(x0, z0, x1, z1) { const c = (v) => Math.min(CN - 1, Math.max(0, Math.floor((v + HALF) / CELL))); for (let j = c(z0); j <= c(z1); j++) for (let i = c(x0); i <= c(x1); i++) for (const L of this.kinds) if (!L.sp.small) this.grow(L, j * CN + i); }
  // досеваем зелень вокруг игрока, ближнее вперёд
  stream(p, until) {
    if (this.qp.distanceToSquared(p) > 100) { this.qp.copy(p); this.queue = []; for (const c of this.around(p, this.tier.far + CELL * 2.5)) for (const L of this.kinds) if (c.d < L.reach && !L.cells[c.i]) this.queue.push([L, c.i]); this.queue.reverse(); }
    while (this.queue.length) { if (performance.now() > until) return true; const [L, i] = this.queue.pop(); this.grow(L, i); this.fresh++; } return false;
  }
  update(cam, force = false) {
    const p = cam.position, d = cam.getWorldDirection(this._d ||= new THREE.Vector3());
    this.age = (this.age || 0) + 1; if (this.fresh && this.age > 20) force = true;
    if (!force && p.distanceToSquared(this.last) < 1.4 && d.dot(this.dir) > 0.9965 && Math.abs(cam.fov - this.fov) < 3) return false;
    this.fresh = this.age = 0; this.last.copy(p); this.dir.copy(d); this.fov = cam.fov;
    const T = this.tier, zoom = Math.max(1, 60 / cam.fov);
    // пирамида обзора с запасом: до следующей пересборки края не «выпадают»
    const c2 = this._c ||= new THREE.PerspectiveCamera(); c2.fov = Math.min(140, cam.fov + 14); c2.aspect = cam.aspect * 1.06; c2.near = 0.1; c2.far = 600;
    c2.position.copy(p); c2.quaternion.copy(cam.quaternion); c2.updateProjectionMatrix(); c2.updateMatrixWorld();
    this.fr.setFromProjectionMatrix(this.m4.multiplyMatrices(c2.projectionMatrix, c2.matrixWorldInverse));
    this.order = this.around(p, this.tier.far);
    for (const L of this.kinds) for (const l of L.lods) l.n = 0;
    const keep = T.shadowR * 0.9;
    for (const c of this.order) {
      if (c.d > T.far + CELL) break;
      this.sph.center.set(c.x, p.y * 0.3 + 6, c.z); this.sph.radius = CELL * 0.72 + 26;
      const seen = this.fr.intersectsSphere(this.sph);
      if (!seen && c.d > keep) continue;
      for (const L of this.kinds) {
        const sp = L.sp, arr = L.cells[c.i]; if (!arr) continue; const small = sp.small ? T.small * sp.small * Math.min(2.2, zoom) : 0;
        if (sp.small && c.d > small + CELL * 0.75) continue;
        const e0 = sp.small ? small * 0.42 : T.near * Math.min(3, zoom), e1 = sp.small ? small : T.mid * Math.min(2.5, zoom), step = sp.grass && T.grass < 1 ? T.grass : 1;
        for (let k = 0; k < arr.length; k += 8) {
          const x = arr[k], y = arr[k + 1], z = arr[k + 2], s = arr[k + 3], dist = Math.hypot(x - p.x, z - p.z);
          if (sp.small ? dist > small : dist > T.far) continue;
          if (step < 1 && (arr[k + 6] * 97) % 1 > step) continue;
          // в дымке за сотню метров стена леса держится на половине деревьев покрупнее
          const thin = !sp.small && dist > T.mid * 1.35 * Math.min(2, zoom); if (thin && (arr[k + 6] * 53) % 1 > 0.5) continue;
          if (dist > (sp.small ? 9 : keep * 0.75)) { this.sph.center.set(x, y + sp.tall * s * 0.5, z); this.sph.radius = sp.tall * s * 0.62; if (!this.fr.intersectsSphere(this.sph)) continue; }
          const l = L.lods[dist < e0 ? 0 : dist < e1 ? 1 : 2];
          if (!l || l.n >= l.max) continue;
          const q = l.n++ * 4, sc = sp.small ? s * smooth(small, small * 0.78, dist) : thin ? s * 1.22 : s;
          l.a.array[q] = x; l.a.array[q + 1] = y; l.a.array[q + 2] = z; l.a.array[q + 3] = sc;
          l.b.array[q] = arr[k + 4]; l.b.array[q + 1] = arr[k + 5]; l.b.array[q + 2] = arr[k + 6];
        }
      }
    }
    for (const L of this.kinds) for (const l of L.lods) {
      for (const at of [l.a, l.b]) { at.clearUpdateRanges(); at.addUpdateRange(0, Math.max(1, l.n) * this.rangeK); at.needsUpdate = true; }
      for (const o of l.meshes) { o.visible = l.n > 0; o.geometry.instanceCount = l.n; }
    }
    return true;
  }
}
