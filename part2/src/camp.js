// Лагерь у реки (палатка, костёр, брёвна) и охотничья вышка у тропы
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, float, uv, texture, time, positionWorld, normalWorld, mix, smoothstep, attribute, sin } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, CAMPS, TOWERS, rng } from './world.js';
import { noiseTex } from './gfx.js';
import { tex } from './terrain.js';

export function makeCamp(scene, tier, trunks) {
  const p = tier.detail ? 'textures/' : 'textures/m/', bark = tex(p + 'bark_brown_02_albedo.jpg'), plank = tex(p + 'wood_planks_albedo.jpg'), wood = [], boards = [], cloth = [], stones = [], roof = [], r = rng(5);
  const M = (t, k) => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 }); m.colorNode = texture(t, uv()).rgb.mul(k); return m; };
  const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); return g; };
  const log = (a, b, rad) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(rad, rad * 1.06, d.length(), 9).toNonIndexed(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); wood.push(g); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const CAMP of CAMPS) { const y0 = height(CAMP.x, CAMP.z);
  // костёр
  for (let i = 0; i < 7; i++) { const a = i * 0.9; log(V(CAMP.x + Math.cos(a) * 0.55, y0 + 0.04, CAMP.z + Math.sin(a) * 0.55), V(CAMP.x - Math.cos(a) * 0.06, y0 + 0.42, CAMP.z - Math.sin(a) * 0.06), 0.045); }
  log(V(CAMP.x - 1, y0 + 0.2, CAMP.z + 2), V(CAMP.x + 1.2, y0 + 0.2, CAMP.z + 1.9), 0.21); log(V(CAMP.x + 2, y0 + 0.2, CAMP.z - 0.9), V(CAMP.x + 2.1, y0 + 0.2, CAMP.z + 1), 0.2);
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; stones.push(at(new THREE.IcosahedronGeometry(0.13 + r() * 0.05, 1), CAMP.x + Math.cos(a) * 0.72, y0 + 0.04, CAMP.z + Math.sin(a) * 0.72, r(), r() * 6)); }
  // палатка: двускатная, вход к костру
  const T = V(CAMP.x + 3.6, height(CAMP.x + 3.6, CAMP.z - 3), CAMP.z - 3), ry = -0.75;
  const tent = new THREE.BufferGeometry(), pos = [], uvs = [], tri = (...q) => q.forEach((v) => { pos.push(...v); uvs.push(v[0] + v[2], v[1]); }), W = 1.45, H = 1.85, L = 1.6;
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) { const z = (i) => -L + (i / 4) * 2 * L, sag = (i) => H - 0.09 * Math.sin((i / 4) * Math.PI), a = [0, sag(k), z(k)], b = [0, sag(k + 1), z(k + 1)], c = [s * W, 0, z(k)], d = [s * W, 0, z(k + 1)]; tri(a, c, d); tri(a, d, b); }
  tri([-W, 0, -L], [0, H, -L], [W, 0, -L]); tri([-W, 0, L], [0, H, L], [-0.75, 0, L]); tri([W, 0, L], [0, H, L], [0.75, 0, L]);
  tent.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tent.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); tent.computeVertexNormals(); tent.rotateY(ry); tent.translate(T.x, T.y, T.z); cloth.push(tent);
  trunks.add({ x: T.x, z: T.z, y: T.y, r: 1.5, h: 1.6 }); trunks.add({ x: CAMP.x, z: CAMP.z, y: y0, r: 0.6, h: 0.4 });
  }
  // вышки
  for (const TOWER of TOWERS) {
  const ty = height(TOWER.x, TOWER.z), h = TOWER.h, q = 1.35;
  for (const x of [-1, 1]) for (const z of [-1, 1]) log(V(TOWER.x + x * q * 1.25, ty - 0.4, TOWER.z + z * q * 1.25), V(TOWER.x + x * q, ty + h + 2.3, TOWER.z + z * q), 0.1);
  for (const [a, b] of [[-1, 1], [1, -1]]) for (const s of [-1, 1]) { log(V(TOWER.x + a * q * 1.2, ty + 0.5, TOWER.z + s * q * 1.2), V(TOWER.x + b * q * 1.05, ty + h - 0.6, TOWER.z + s * q * 1.05), 0.05); log(V(TOWER.x + s * q * 1.2, ty + 0.5, TOWER.z + a * q * 1.2), V(TOWER.x + s * q * 1.05, ty + h - 0.6, TOWER.z + b * q * 1.05), 0.05); }
  for (let i = 0; i < 9; i++) boards.push(at(new THREE.BoxGeometry(3, 0.06, 0.31), TOWER.x, ty + h - 0.03, TOWER.z - 1.32 + i * 0.33));
  for (const s of [-1, 1]) for (const yy of [0.5, 1]) { log(V(TOWER.x - q, ty + h + yy, TOWER.z + s * q), V(TOWER.x + q, ty + h + yy, TOWER.z + s * q), 0.045); log(V(TOWER.x + q * s, ty + h + yy, TOWER.z - q), V(TOWER.x + q * s, ty + h + yy, TOWER.z + (s < 0 ? 0.35 : 1) * q), 0.045); }
  for (const s of [-1, 1]) log(V(TOWER.x - q - 0.95, ty - 0.2, TOWER.z + 0.85 + s * 0.27), V(TOWER.x - q - 0.05, ty + h + 0.7, TOWER.z + 0.85 + s * 0.27), 0.045);
  for (let i = 0; i < 15; i++) { const k = (i + 0.5) / 15, x = TOWER.x - q - 0.95 + 0.9 * k * 0.88, yy = ty - 0.2 + (h + 0.9) * k * 0.88; log(V(x, yy, TOWER.z + 0.56), V(x, yy, TOWER.z + 1.14), 0.028); }
  // крыша из пальмовых листьев
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) roof.push(at(new THREE.BoxGeometry(1.15, 0.1, 3.9), TOWER.x + s * (0.45 + k * 0.62), ty + h + 3.05 - k * 0.3, TOWER.z, 0, 0, -s * 0.5));
  for (const x of [-1, 1]) for (const z of [-1, 1]) trunks.add({ x: TOWER.x + x * q * 1.2, z: TOWER.z + z * q * 1.2, y: ty, r: 0.12, h: 5 });
  TOWER.top = ty + h;
  }

  const cm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide }); cm.colorNode = mix(vec3(0.17, 0.16, 0.085), vec3(0.27, 0.24, 0.13), texture(noiseTex, uv().mul(0.6)).b).mul(texture(noiseTex, uv().mul(14)).a.mul(0.25).add(0.85));
  const rm = new THREE.MeshStandardNodeMaterial({ roughness: 1 }); rm.colorNode = mix(vec3(0.16, 0.11, 0.05), vec3(0.42, 0.31, 0.14), texture(noiseTex, positionWorld.xy.mul(vec2(0.4, 0.4)).add(positionWorld.z.mul(vec2(3.1, 2.4)))).a);
  const sm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }); sm.colorNode = vec3(0.2, 0.19, 0.17).mul(texture(noiseTex, positionWorld.xz).a.add(0.4));
  for (const [l, m] of [[wood, M(bark, vec3(1.1, 0.95, 0.8))], [boards, M(plank, vec3(0.9, 0.78, 0.62))], [cloth, cm], [roof, rm], [stones, sm]]) { const g = mergeGeometries(l.map((e) => { e = e.index ? e.toNonIndexed() : e; return e; })); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.renderOrder = 14; scene.add(o); }
  // пламя
  const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), u = uv();
  const n = texture(noiseTex, vec2(u.x.mul(0.35).add(positionWorld.x), u.y.mul(0.3).sub(time.mul(0.7)))).b, sh = float(0.5).sub(u.x.sub(0.5).abs()).mul(2).mul(u.y.oneMinus().pow(0.7)).add(n.sub(0.62).mul(0.95));
  fm.colorNode = mix(vec3(1.6, 0.28, 0.03), vec3(3.4, 1.9, 0.6), smoothstep(0.2, 0.62, sh)).mul(smoothstep(0.04, 0.3, sh)).mul(smoothstep(0, 0.08, u.y));
  const fire = new THREE.Group(); for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.35), fm); o.rotation.y = (i * Math.PI) / 3; o.position.y = 0.72; o.renderOrder = 72; fire.add(o); } const fires = CAMPS.map((c) => { const q = fire.clone(); q.position.set(c.x, height(c.x, c.z), c.z); scene.add(q); return q; });
  const light = new THREE.PointLight(new THREE.Color(1, 0.42, 0.12), 20, 17, 1.7); scene.add(light);
  return { update(t, rain, night, p) { const f = 1 - rain * 0.85; let near = fires[0]; for (const q of fires) { q.scale.set(1, f * (0.94 + Math.sin(t * 9) * 0.06), 1); if (q.position.distanceTo(p) < near.position.distanceTo(p)) near = q; } light.position.copy(near.position); light.position.y += 0.95; light.intensity = f * (10 + night * 26) * (0.86 + 0.1 * Math.sin(t * 11) + 0.08 * Math.sin(t * 23.7)); } };
}
