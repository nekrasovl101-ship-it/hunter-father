// Заброшенный храм и валуны — одна сборная сетка
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, attribute, positionWorld, normalWorld, abs, mix, smoothstep, texture } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEMPLE, rng, height, riverX, riverDist, riverHalf, depthAt, rawHeight, FALL_Z, noise, HALF, START } from './world.js';
import { noiseTex } from './gfx.js';
import { tex } from './terrain.js';

function stoneMaterial(tier) {
  const p = tier.detail ? 'textures/' : 'textures/m/', T = tex(p + 'rock_boulder_dry_albedo.jpg'), M = tex(p + 'moss002_albedo.jpg'), P = positionWorld, N = normalWorld;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
  m.colorNode = Fn(() => {
    const uvw = abs(N.y).greaterThan(0.6).select(P.xz, abs(N.x).greaterThan(abs(N.z)).select(P.zy, P.xy));
    const r = texture(T, uvw.mul(0.45)).rgb, big = texture(noiseTex, uvw.mul(0.11)).b, fine = texture(noiseTex, uvw.mul(0.5)).a;
    const moss = smoothstep(0.42, 0.66, N.y.mul(0.42).add(big.mul(0.62)).add(fine.sub(0.5).mul(0.3)));
    const stain = smoothstep(0.35, 0.7, texture(noiseTex, uvw.mul(vec2(0.6, 0.09))).b);
    const base = r.mul(mix(vec3(0.75, 0.73, 0.62), vec3(1.3, 1.22, 1.02), stain)).mul(attribute('ao', 'float'));
    return mix(base, texture(M, uvw.mul(0.6)).rgb.mul(vec3(0.42, 0.56, 0.2)), moss.mul(0.92));
  })();
  return m;
}
export function makeProps(tier, trunks) {
  const r = rng(909), parts = [];
  const push = (g, ao = () => 1) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = ao(p.getX(i), p.getY(i), p.getZ(i)); g.setAttribute('ao', new THREE.BufferAttribute(a, 1)); parts.push(g); };
  const box = (x, y, z, w, h, d, ry = 0, tilt = 0) => {
    const g = new THREE.BoxGeometry(w, h, d, 2, 1, 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.03; p.setXYZ(i, p.getX(i) + (noise(p.getX(i) * 9 + x * 5, p.getZ(i) * 9 + z * 5 + p.getY(i) * 7, 3) - 0.5) * k * 2, p.getY(i) + (noise(p.getX(i) * 7 + x, p.getZ(i) * 7 + z, 4) - 0.5) * k * 2, p.getZ(i) + (noise(p.getZ(i) * 9 + x, p.getX(i) * 9 + y * 3, 5) - 0.5) * k * 2); }
    g.rotateX(tilt); g.rotateY(ry); g.translate(x, y, z); g.computeVertexNormals(); push(g, (_, yy) => 0.6 + 0.4 * Math.min(1, (yy - y + h / 2) / h + 0.2));
  };
  // ступенчатая пирамида, портал, колонны. Локально вход смотрит в +X (к реке)
  const T = TEMPLE, L = (x, y, z, ...a) => box(T.x + x, T.y + y, T.z + z, ...a);
  for (let lv = 0; lv < 5; lv++) {
    const R = 7.4 - lv * 1.25, y = lv * 1.15, n = Math.round(R * 1.25);
    for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) {
      if (lv > 1 && r() < 0.06 + lv * 0.02) continue;
      const t = ((i + 0.5) / n) * 2 - 1, w = (R * 2) / n, a = (s * Math.PI) / 2;
      const lx = R - 0.55, lz = t * R, x = lx * Math.cos(a) - lz * Math.sin(a), z = lx * Math.sin(a) + lz * Math.cos(a);
      L(x, y + 0.55, z, 1.15, 1.13, w * 0.985, -a + (r() - 0.5) * 0.03);
    }
    L(0, y + 0.5, 0, (R - 1) * 2, 1.05, (R - 1) * 2);
  }
  for (let i = 0; i < 14; i++) L(8.6 - i * 0.44, 0.2 + i * 0.42, 0, 0.62, 0.46, 2.7, (r() - 0.5) * 0.03);          // лестница
  L(1.3, 7.1, -1.15, 1, 2.7, 0.85); L(1.3, 7.1, 1.15, 1, 2.7, 0.85); L(1.3, 8.8, 0, 1.25, 0.8, 3.6); L(-0.7, 7.1, 0, 2.6, 2.7, 3.1); L(-0.5, 8.9, 0, 3.2, 0.7, 3.6); L(-0.6, 9.55, 0, 2.2, 0.6, 2.5);
  for (const [x, z, h] of [[10.5, -3.4, 4.6], [10.5, 3.4, 2.1], [10.8, -7, 3.4], [10.8, 7, 4.8]]) {
    for (let k = 0; k * 0.75 < h; k++) { const g = new THREE.CylinderGeometry(0.44 - k * 0.008, 0.46 - k * 0.008, 0.74, 10); g.rotateY(r() * 6); g.translate(T.x + x + (r() - 0.5) * 0.05, T.y + 0.37 + k * 0.75, T.z + z + (r() - 0.5) * 0.05); push(g); }
    trunks.add({ x: T.x + x, z: T.z + z, y: T.y, r: 0.48, h });
  }
  L(12.5, 0.3, 1, 0.85, 0.8, 3.4, 0.6, 0.1); L(9.7, 0.25, 5, 1.1, 0.8, 0.9, 1, 0.3);
  for (let i = -6.5; i <= 6.5; i += 1.6) for (const [x, z] of [[i, 6.8], [i, -6.8], [6.8, i], [-6.8, i]]) trunks.add({ x: T.x + x, z: T.z + z, y: T.y, r: 1.1, h: 5 });
  // валуны: у реки, у водопада, в лесу
  const stone = (x, z, s, sq = 0.7) => {
    let g = new THREE.IcosahedronGeometry(1, s > 1.2 ? 4 : 2); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
    const p = g.attributes.position, o = r() * 99;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 0.72 + 0.42 * noise(a * 1.7 + o, c * 1.7 + b * 1.3 + o, 8) + 0.13 * noise(a * 5 + o, b * 5 + c * 4, 9); p.setXYZ(i, Math.sign(a) * Math.pow(Math.abs(a), 0.85) * k * s, b * k * s * sq, c * k * s * 0.9); }
    const y = rawHeight(x, z); g.rotateY(r() * 6); g.translate(x, y + s * sq * 0.22, z); g.computeVertexNormals(); push(g, (_, yy) => 0.5 + 0.5 * Math.min(1, Math.max(0, (yy - y) / (s * 0.7))));
    if (s > 0.7) trunks.add({ x, z, y, r: s * 0.85, h: s * sq });
  };
  for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, R = 8 + r() * 6; stone(riverX(FALL_Z) + Math.cos(a) * R, FALL_Z + 6 + Math.sin(a) * R * 0.75, 0.6 + r() * 1.9); }
  for (let z = -HALF + 20; z < HALF - 20; z += 7) for (const s of [-1, 1]) if (r() < 0.62) { const zz = z + r() * 6, x = riverX(zz) + s * (riverHalf(zz) - 1 + r() * 5); if (Math.hypot(x - START.x, zz - START.z) > 4 && Math.abs(zz - FALL_Z) > 6) stone(x, zz, 0.3 + r() * r() * 1.9); }
  for (let i = 0; i < 480; i++) { const x = (r() - 0.5) * HALF * 1.85, z = (r() - 0.5) * HALF * 1.85; if (riverDist(x, z) > 14 && Math.hypot(x - T.x, z - T.z) > 15) stone(x, z, 0.4 + r() * r() * 2.4); }

  const m = stoneMaterial(tier), group = new THREE.Group(), buckets = new Map();
  for (const g of parts) { g.computeBoundingSphere(); const c = g.boundingSphere.center, k = Math.floor(c.x / 80) + ':' + Math.floor(c.z / 80); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(g); }
  for (const list of buckets.values()) { const o = new THREE.Mesh(mergeGeometries(list), m); o.castShadow = o.receiveShadow = true; o.renderOrder = 15; o.geometry.computeBoundingSphere(); group.add(o); }
  group.update = (cam) => { for (const o of group.children) { const s = o.geometry.boundingSphere; o.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) < tier.far + s.radius; } };
  return group;
}
