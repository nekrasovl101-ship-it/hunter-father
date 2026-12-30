// Гладкие живые формы: тело собирается из «капсул», которые плавно сливаются, и превращается в сетку.
import * as THREE from 'three/webgpu';

// prim: { a:[x,y,z], b:[x,y,z], ra, rb, bone, sx (сжатие по X), k (мягкость слияния) }
export function meshSDF(prims, cell, bones = 0) {
  const P = prims.map((q) => {
    const sx = q.sx || 1, a = [q.a[0] / sx, q.a[1], q.a[2]], b = [q.b[0] / sx, q.b[1], q.b[2]];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    return { a, d, l2: d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9, ra: q.ra, dr: q.rb - q.ra, sx, k: q.k || 0.05, bone: q.bone || 0, sub: q.sub };
  });
  const dist = (p, x, y, z) => {
    const px = x / p.sx - p.a[0], py = y - p.a[1], pz = z - p.a[2];
    const t = Math.min(1, Math.max(0, (px * p.d[0] + py * p.d[1] + pz * p.d[2]) / p.l2));
    const ex = px - p.d[0] * t, ey = py - p.d[1] * t, ez = pz - p.d[2] * t;
    return (Math.sqrt(ex * ex + ey * ey + ez * ez) - p.ra - p.dr * t) * Math.min(1, p.sx);
  };
  const field = (x, y, z) => {
    let v = 1;
    for (const p of P) { const d = dist(p, x, y, z); if (p.sub) { v = Math.max(v, -d); continue; } const h = Math.max(p.k - Math.abs(v - d), 0) / p.k; v = Math.min(v, d) - h * h * p.k * 0.25; }
    return v;
  };
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of prims) for (const [e, r] of [[q.a, q.ra], [q.b, q.rb]]) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], e[i] - r - cell * 3); hi[i] = Math.max(hi[i], e[i] + r + cell * 3); }
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1);
  const F = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, k)] = field(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const f = C.map((c) => F[at(i + c[0], j + c[1], k + c[2])]);
    let n = 0, x = 0, y = 0, z = 0;
    for (const [a, b] of E) if (f[a] < 0 !== f[b] < 0) { const t = f[a] / (f[a] - f[b]); x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; n++; }
    if (!n) continue;
    id[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = F[at(i, j, k)] < 0;
    if (v !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !v);
    if (v !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !v);
    if (v !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !v);
  }
  const nor = [], si = [], sw = [], e = cell * 0.5;
  for (let q = 0; q < pos.length; q += 3) {
    const [x, y, z] = [pos[q], pos[q + 1], pos[q + 2]];
    const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = Math.hypot(...g) || 1;
    nor.push(g[0] / l, g[1] / l, g[2] / l);
    if (bones) {
      const w = new Float32Array(bones);
      for (const p of P) if (!p.sub) w[p.bone] = Math.max(w[p.bone], Math.exp(-Math.max(-0.02, dist(p, x, y, z)) / 0.028));
      const top = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), s = top.reduce((t, b) => t + w[b], 0);
      si.push(...top); sw.push(...top.map((b) => w[b] / s));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (bones) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); }
  g.setIndex(idx);
  return g;
}
