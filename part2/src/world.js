// Мир: высоты, река, водопад, расстановка растений. Чистый JS без three.js —
// позже этот же файл пойдёт на онлайн-сервер.
export const HALF = 600;            // полуразмер карты, м
export const LIMIT = 545;           // дальше игрок не проходит
export const FALL_Z = -70;          // водопад
export const FALL_H = 15;           // его высота
export const TEMPLE_Z = -30;

export function rng(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(ix, iz, s) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(s, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x, z, s = 1) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, s), b = hash(ix + 1, iz, s), c = hash(ix, iz + 1, s), d = hash(ix + 1, iz + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 4, s = 7) {
  let sum = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { sum += amp * noise(x, z, s + i * 13); n += amp; x *= 2.03; z *= 2.03; amp *= 0.5; }
  return sum / n;
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export const riverX = (z) => 32 * Math.sin(z * 0.013) + 13 * Math.sin(z * 0.031 + 1);
const riverK = (z) => 32 * 0.013 * Math.cos(z * 0.013) + 13 * 0.031 * Math.cos(z * 0.031 + 1);
export const riverDist = (x, z) => Math.abs(x - riverX(z)) / Math.hypot(1, riverK(z));
// у водопада река разливается в озерцо
// южнее река разливается в озеро
export const lake = (z) => smooth(222, 262, z) * (1 - smooth(305, 350, z));
export const riverHalf = (z) => 5.5 + 30 * lake(z) + 7 * smooth(FALL_Z - 1, FALL_Z + 5, z) * (1 - smooth(FALL_Z + 10, FALL_Z + 32, z));
export const waterLevel = (z) => (z < FALL_Z - 3 ? FALL_H : 0);
export const TEMPLE = { x: riverX(TEMPLE_Z) - 25, z: TEMPLE_Z, y: 3.2, r: 13 };

// тропа для джипа вдоль правого берега
// (огибает озеро, а у водопада уходит в сторону и пологим подъёмом выводит на плато)
export const TRAIL = [-520, 520];
export const trailX = (z) => riverX(z) + 23 + 5 * Math.sin(z * 0.045) + 50 * lake(z) + 52 * smooth(-20, -78, z) * (1 - smooth(-130, -195, z));
export const trailDist = (x, z) => { const q = Math.min(TRAIL[1], Math.max(TRAIL[0], z)), tx = trailX(q), dx = x - tx; if (Math.abs(dx) > 40) return Math.abs(dx) * 0.5; return Math.hypot(dx / Math.hypot(1, trailX(q + 0.5) - trailX(q - 0.5)), z - q); };
export const START = { x: riverX(6) + 10.5, z: 6 };
export const CAMP = { x: riverX(17) + 13.5, z: 19 };
export const TOWER = { x: trailX(58) + 7.5, z: 58, h: 6.2 };
export const CAMPS = [CAMP, { x: trailX(285) - 11, z: 285, name: 'Озеро' }, { x: trailX(-232) - 10, z: -232, name: 'Плато' }];
export const TOWERS = [TOWER, { x: trailX(338) + 7.5, z: 338, h: 6.2 }, { x: trailX(-300) + 7.5, z: -300, h: 6.2 }];
// вода есть только в русле: в стороне от реки низина — просто земля
export const waterAt = (x, z) => (riverDist(x, z) > riverHalf(z) + 14 ? -99 : waterLevel(z));

export function rawHeight(x, z) {
  const td = trailDist(x, z);
  let h = baseHeight(x, z);
  if (td < 9) { const zz = Math.min(TRAIL[1], Math.max(TRAIL[0], z)); let c = 0; for (const o of [-6, -3, 0, 3, 6]) c += baseHeight(trailX(zz + o), zz + o) / 5; h = mix(c, h, smooth(2.6, 9, td)); }
  for (const c of CAMPS) { const cd = Math.hypot(x - c.x, z - c.z); if (cd < 10) h = mix((c.y ??= Math.max(waterAt(c.x, c.z) + 1.7, baseHeight(c.x, c.z))), h, smooth(4, 10, cd)); }
  return h;
}
function baseHeight(x, z) {
  const d = riverDist(x, z), hw = riverHalf(z);
  const wob = (fbm(x * 0.05, z * 0.05, 3, 31) - 0.5) * 22 * smooth(6, 26, d);
  const up = 1 - smooth(FALL_Z - 5 - 48 * smooth(42, 66, d), FALL_Z, z + wob);
  let land = 1.7 + fbm(x * 0.018, z * 0.018, 4) * 13 * smooth(10, 75, d - 34 * lake(z)) + (fbm(x * 0.13, z * 0.13, 3, 3) - 0.5) * 1.3;
  land += up * FALL_H + smooth(HALF - 70, HALF, Math.max(Math.abs(x), Math.abs(z))) * 34;
  // уступ скалы — слоями
  if (up > 0.02 && up < 0.98) land += (noise(x * 0.35, z * 0.35, 77) - 0.5) * 3.2 * smooth(4, 10, d);
  const bed = -2.4 - 2.4 * lake(z) + up * FALL_H - smooth(FALL_Z - 2, FALL_Z + 4, z) * (1 - smooth(FALL_Z + 8, FALL_Z + 24, z)) * 1.4;
  const edge = d + (fbm(x * 0.16, z * 0.16, 3, 55) - 0.5) * 4;
  let h = mix(bed, land, smooth(hw - 1.5, hw + 6.5, edge));
  const td = Math.hypot(x - TEMPLE.x, z - TEMPLE.z);
  return mix(TEMPLE.y, h, smooth(TEMPLE.r, TEMPLE.r + 9, td));
}

// Высоты один раз считаем в сетку 0.75 м — дальше выборка почти бесплатна
export const STEP = 0.75;
export const GN = Math.round((HALF * 2) / STEP) + 1;
// Карта огромная, поэтому сетка заполняется плитками 24×24 м по мере надобности
const H = new Float32Array(GN * GN), TB = 5, TN = (GN >> TB) + 1, done = new Uint8Array(TN * TN);
function fill(ti, tj) { done[tj * TN + ti] = 1; const a = ti << TB, b = tj << TB; for (let j = b; j <= Math.min(GN - 1, b + 32); j++) for (let i = a; i <= Math.min(GN - 1, a + 32); i++) H[j * GN + i] = rawHeight(i * STEP - HALF, j * STEP - HALF); }
// подготовить одну недостающую плитку в прямоугольнике; false — всё уже готово
export function prepare(x0, z0, x1, z1) {
  const c = (v) => Math.min(GN - 2, Math.max(0, Math.floor((v + HALF) / STEP))) >> TB;
  for (let j = c(z0); j <= c(z1); j++) for (let i = c(x0); i <= c(x1); i++) if (!done[j * TN + i]) { fill(i, j); return true; }
  return false;
}

export function height(x, z) {
  const gx = Math.min(GN - 1.001, Math.max(0, (x + HALF) / STEP)), gz = Math.min(GN - 1.001, Math.max(0, (z + HALF) / STEP));
  const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * GN + i; if (!done[(j >> TB) * TN + (i >> TB)]) fill(i >> TB, j >> TB);
  return (H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fz) + (H[k + GN] * (1 - fx) + H[k + GN + 1] * fx) * fz;
}
export function normalAt(x, z, e = 0.8) {
  const nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), ny = 2 * e, l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}
export const slope = (x, z) => 1 - normalAt(x, z)[1];
export const depthAt = (x, z) => waterAt(x, z) - height(x, z);

// ---------- растения ----------
// clearing: точка старта и тропа вдоль берега остаются проходимыми и с видом на водопад
function open(x, z) {
  const a = 1 - smooth(5, 12, Math.hypot(x - START.x, z - START.z));
  const b = 1 - smooth(TEMPLE.r - 1, TEMPLE.r + 6, Math.hypot(x - TEMPLE.x, z - TEMPLE.z));
  const t = 1 - smooth(2, 4.6, trailDist(x, z)), near = (l, r0, r1) => { let m = 1e9; for (const q of l) m = Math.min(m, Math.hypot(x - q.x, z - q.z)); return 1 - smooth(r0, r1, m); };
  return Math.max(a, b, t, near(CAMPS, 5.5, 9), near(TOWERS, 2, 5));
}
export const CELL = 24;
export const CN = Math.ceil((HALF * 2) / CELL);

// Растения одной ячейки: [x,y,z,scale, cos,sin,tint,tilt]*. Ячейки считаются по очереди вокруг игрока
export function scatterCell(sp, ci, cj, trunks) {
  const r = rng(sp.seed * 7919 + cj * CN + ci), out = [], st = sp.spacing, x0 = ci * CELL - HALF, z0 = cj * CELL - HALF, n = Math.max(1, Math.round(CELL / st)), q = CELL / n;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const px = x0 + (a + 0.5 + (r() - 0.5) * 1.3) * q, pz = z0 + (b + 0.5 + (r() - 0.5) * 1.3) * q, k0 = r(), k1 = r(), k2 = r(), k3 = r();
    if (k0 > 0.95 || Math.abs(px) > HALF - 2 || Math.abs(pz) > HALF - 2) continue;
    const y = height(px, pz), dep = waterAt(px, pz) - y, d = riverDist(px, pz) - riverHalf(pz), s = slope(px, pz);
    if (k0 > sp.density({ x: px, z: pz, y, dep, d, s, open: open(px, pz), patch: fbm(px * 0.045, pz * 0.045, 3, sp.seed) })) continue;
    const sc = sp.scale[0] + (sp.scale[1] - sp.scale[0]) * k1, an = k2 * Math.PI * 2;
    out.push(px, sp.water ? waterLevel(pz) + 0.02 : y - (sp.sink || 0) * sc, pz, sc, Math.cos(an), Math.sin(an), k3, 0);
    if (sp.trunk) trunks.add({ x: px, z: pz, y, r: sp.trunk * sc, h: sp.trunkH * sc });
  }
  return new Float32Array(out);
}

// тень крон для земли: сетка 3 м, пополняется с каждым деревом
const SN = HALF * 2 / 3, SH = new Float32Array(SN * SN);
function shadeAdd(t) {
  const R = t.h > 12 ? 9 : 4, a = Math.floor((t.x + HALF) / 3), b = Math.floor((t.z + HALF) / 3);
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const cx = a + i, cz = b + j; if (cx >= 0 && cz >= 0 && cx < SN && cz < SN) SH[cz * SN + cx] += 0.5 * smooth(R, 0, Math.hypot(i, j) * 3); }
}
export const canopy = (x, z) => Math.min(1, SH[Math.min(SN - 1, Math.max(0, Math.floor((z + HALF) / 3))) * SN + Math.min(SN - 1, Math.max(0, Math.floor((x + HALF) / 3)))]);

// стволы и камни: столкновения и остановка пуль
export class Trunks {
  constructor() { this.map = new Map(); this.n = 0; }
  key(x, z) { return Math.floor((x + HALF) / 6) * 1000 + Math.floor((z + HALF) / 6); }
  add(t) { shadeAdd(t); t.id = 0; const k = this.key(t.x, t.z); if (!this.map.has(k)) this.map.set(k, []); this.map.get(k).push(t); }
  push(p, rad) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.map.get(this.key(p.x + i * 6, p.z + j * 6));
      if (!c) continue;
      for (const t of c) {
        if (p.y > t.y + t.h) continue;
        const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), m = t.r + rad;
        if (d < m && d > 1e-4) { p.x = t.x + (dx / d) * m; p.z = t.z + (dz / d) * m; }
      }
    }
  }
  // расстояние до первого препятствия на луче (рельеф + стволы)
  ray(o, d, max) {
    let best = max;
    for (let t = 1; t < max; t += 0.6) if (o.y + d.y * t < height(o.x + d.x * t, o.z + d.z * t)) { best = t; break; }
    // идём по клеткам вдоль луча, а не по всем деревьям карты
    const id = ++this.n, L = Math.hypot(d.x, d.z);
    for (let t = 0; t <= best + 5; t += 4) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.map.get(this.key(o.x + d.x * t + i * 6, o.z + d.z * t + j * 6)); if (!c) continue;
      for (const q of c) {
        if (q.id === id) continue; q.id = id;
        const fx = q.x - o.x, fz = q.z - o.z, l2 = L * L, b = (fx * d.x + fz * d.z) / l2;
        if (b < 0 || b > best) continue;
        const ex = fx - d.x * b, ez = fz - d.z * b, e2 = ex * ex + ez * ez;
        if (e2 > q.r * q.r) continue;
        const y = o.y + d.y * b;
        if (y > q.y - 1 && y < q.y + q.h) best = b - Math.sqrt((q.r * q.r - e2) / l2);
      }
    }
    return best;
  }
}
