// Рельеф кусками с двумя уровнями детализации, река и водопад
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, texture, attribute, positionWorld, cameraPosition, mix, smoothstep, dot, max, pow, normalize, reflect, time, uv, normalWorld, abs, sin, transformNormalToView, varying, positionLocal } from 'three/tsl';
import { HALF, height, normalAt, fbm, noise, smooth, riverX, riverDist, riverHalf, waterLevel, waterAt, rawHeight, prepare, canopy, trailDist, CAMPS, FALL_Z, FALL_H, TEMPLE } from './world.js';
import { noiseTex, airColor, uSun, U } from './gfx.js';

const loader = new THREE.TextureLoader();
export function tex(url, srgb = true, aniso = 8) {
  const t = loader.load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeTerrain(tier, forest) {
  const p = tier.detail ? 'textures/' : 'textures/m/', an = tier.detail ? 8 : 4;
  const T = { leaf: tex(p + 'forest_ground_04_albedo.jpg', true, an), mud: tex(p + 'brown_mud_leaves_01_albedo.jpg', true, an), rock: tex(p + 'rock_boulder_dry_albedo.jpg', true, an), moss: tex(p + 'moss002_albedo.jpg', true, an) };
  const N = tier.detail ? { leaf: tex(p + 'forest_ground_04_normal.jpg', false, an), rock: tex(p + 'rock_boulder_dry_normal.jpg', false, an) } : null;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  // w: x — скала, y — грязь у воды, z — мох, w — тень крон
  const w = attribute('weights', 'vec4'), P = positionWorld;
  const nb = texture(noiseTex, P.xz.mul(0.035)).b, nf = texture(noiseTex, P.xz.mul(0.21)).a;
  const side = abs(normalWorld.x).greaterThan(abs(normalWorld.z));
  const rockUV = side.select(P.zy, P.xy).mul(0.22);
  const rockK = smoothstep(0.35, 0.65, w.x.add(nf.sub(0.5).mul(0.5)));
  m.colorNode = Fn(() => {
    const leaf = texture(T.leaf, P.xz.mul(0.42)).rgb.mul(0.65).add(texture(T.leaf, P.xz.mul(0.093)).rgb.mul(0.35)).mul(vec3(0.62, 0.52, 0.38));
    const mud = texture(T.mud, P.xz.mul(0.3)).rgb.mul(vec3(0.62, 0.52, 0.42));
    const moss = texture(T.moss, P.xz.mul(0.5)).rgb.mul(vec3(0.42, 0.56, 0.22));
    const rock = texture(T.rock, rockUV).rgb.mul(vec3(0.62, 0.6, 0.55));
    let c = mix(leaf, moss, smoothstep(0.56, 0.78, nb.add(w.z.sub(0.5).mul(0.7)).add(nf.sub(0.5).mul(0.5))).mul(0.85));
    c = mix(c, mud, smoothstep(0.3, 0.7, w.y.add(nf.sub(0.5).mul(0.4))));
    // на скале мох держится на полках и в потёках
    const rm = smoothstep(0.42, 0.62, normalWorld.y.mul(0.55).add(texture(noiseTex, rockUV.mul(vec2(0.9, 0.25))).b.mul(0.6)));
    c = mix(c, mix(rock, moss.mul(0.8), rm.mul(0.85)), rockK);
    return c.mul(mix(1, 0.62, w.w)).mul(mix(1, 0.55, smoothstep(0.75, 1, w.y)));
  })();
  m.roughnessNode = mix(0.95, 0.32, max(smoothstep(0.55, 1, w.y), U.rain.mul(0.75)));
  if (N) m.normalNode = Fn(() => {
    const a = texture(N.leaf, P.xz.mul(0.42)).xy.mul(2).sub(1), b = texture(N.rock, rockUV).xy.mul(2).sub(1);
    const g = mix(vec3(a.x, 0, a.y.negate()), side.select(vec3(0, b.y, b.x), vec3(b.x, b.y, 0)), rockK);
    return transformNormalToView(normalize(varying(attribute('normal', 'vec3')).add(g.mul(1.0))));
  })();

  const group = new THREE.Group(), C = 40, n = (HALF * 2) / C, chunks = [];
  const build = (cx, cz, seg) => {
    const s = C / seg, row = seg + 3, pos = [], nor = [], wt = [], idx = [];
    for (let j = -1; j <= seg + 1; j++) for (let i = -1; i <= seg + 1; i++) {
      const skirt = i < 0 || j < 0 || i > seg || j > seg;
      const x = cx + Math.min(seg, Math.max(0, i)) * s, z = cz + Math.min(seg, Math.max(0, j)) * s, y = height(x, z);
      const q = normalAt(x, z, Math.max(0.8, s * 0.6));
      pos.push(x, skirt ? y - 1.6 : y, z); nor.push(...q);
      const dep = y - waterAt(x, z);
      wt.push(smooth(0.2, 0.42, 1 - q[1]), Math.max(smooth(1.7, 0.1, dep), 0.55 * smooth(TEMPLE.r + 2, 4, Math.hypot(x - TEMPLE.x, z - TEMPLE.z)), 0.62 * smooth(3.2, 1.4, trailDist(x, z)), 0.6 * smooth(6, 2, Math.min(...CAMPS.map((c) => Math.hypot(x - c.x, z - c.z))))), fbm(x * 0.03, z * 0.03, 3, 91), canopy(x, z));
    }
    for (let j = 0; j < seg + 2; j++) for (let i = 0; i < seg + 2; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('weights', new THREE.Float32BufferAttribute(wt, 4));
    g.setIndex(idx); g.computeBoundingSphere();
    return g;
  };
  const mk = (c, k) => { const o = new THREE.Mesh(build(c.x - C / 2, c.z - C / 2, k ? 14 : 40), m); o.receiveShadow = true; o.renderOrder = 20 + k; o.visible = false; group.add(o); c.lods[k] = o; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) chunks.push({ x: -HALF + (i + 0.5) * C, z: -HALF + (j + 0.5) * C, lods: [null, null] });
  // куски строятся заранее, по чуть-чуть за кадр: until — момент, когда пора остановиться
  group.stream = (cam, until) => {
    const R = tier.far + 75; let work = null, best = 1e9;
    for (const c of chunks) { const d = Math.hypot(c.x - cam.x, c.z - cam.z); if (d > R) { if (c.lods[0] && d > 260) { group.remove(c.lods[0]); c.lods[0].geometry.dispose(); c.lods[0] = null; } continue; } const k = !c.lods[1] ? 1 : !c.lods[0] && d < 112 ? 0 : -1, w = d + (k ? 0 : 60); if (k >= 0 && w < best) { best = w; work = [c, k]; } }
    if (!work) return false; const [c, k] = work, h = C / 2 + 1.5;
    while (prepare(c.x - h, c.z - h, c.x + h, c.z + h)) if (performance.now() > until) return true;
    forest.trees(c.x - h - 9, c.z - h - 9, c.x + h + 9, c.z + h + 9); if (performance.now() < until) mk(c, k); return true;
  };
  group.update = (cam) => {
    for (const c of chunks) {
      const d = Math.hypot(c.x - cam.x, c.z - cam.z); if (d < 60 && !c.lods[1]) { forest.trees(c.x - 30, c.z - 30, c.x + 30, c.z + 30); mk(c, 1); }
      const k = d < 72 && c.lods[0] ? 0 : d < tier.far + 40 ? 1 : 2; if (c.lods[0]) c.lods[0].visible = k === 0; if (c.lods[1]) c.lods[1].visible = k === 1;
    }
  };
  return group;
}

export function makeWater() {
  const group = new THREE.Group();
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
  const dep = attribute('dep', 'float'), P = positionWorld, V = normalize(cameraPosition.sub(P));
  const flow = attribute('flow', 'vec2');
  const wave = Fn(() => {
    const t = time.mul(0.045);
    const a = texture(noiseTex, P.xz.mul(0.07).sub(flow.mul(t))).rg, b = texture(noiseTex, P.xz.mul(vec2(0.19, 0.17)).sub(flow.mul(t.mul(1.7))).add(0.37)).rg;
    return a.add(b).sub(1.0);
  })();
  const near = smoothstep(60, 5, cameraPosition.sub(P).length()).mul(0.16).add(0.05);
  const Nn = normalize(vec3(wave.x.mul(near), 1, wave.y.mul(near)));
  const foamN = texture(noiseTex, P.xz.mul(0.33).sub(flow.mul(time.mul(0.1)))).a;
  const churn = attribute('churn', 'float');
  const foam = smoothstep(0.86, 1.04, foamN.mul(0.8).add(churn.mul(0.75)).add(smoothstep(0.22, 0.0, dep).mul(0.3)));
  // круги и пена вокруг пловца
  const sw = P.xz.sub(U.swim.xy).length(), ring = sin(sw.mul(7).sub(time.mul(6))).mul(smoothstep(3.8, 1.2, sw)).mul(smoothstep(0.5, 1.1, sw)).mul(U.swim.w), froth = smoothstep(1.5, 0.7, sw).mul(smoothstep(0.25, 0.8, sw)).mul(smoothstep(0.45, 0.8, foamN)).mul(U.swim.z);
  m.colorNode = Fn(() => {
    const R = reflect(V.negate(), Nn), up = max(R.y, 0.0);
    const f = pow(float(1).sub(max(dot(V, Nn), 0)), 5).mul(0.95).add(0.03);
    // отражение: внизу — тёмная стена леса, выше — небо
    const edge = texture(noiseTex, R.xz.mul(0.7)).b.mul(0.3);
    const sky = mix(vec3(0.05, 0.10, 0.055).mul(U.lit), mix(mix(U.hor, U.zen, smoothstep(0.1, 0.8, up)), airColor(R), 0.5), smoothstep(0.16, 0.42, up.add(edge.sub(0.15))));
    const body = mix(vec3(0.16, 0.17, 0.085), vec3(0.018, 0.062, 0.052), smoothstep(0.1, 1.5, dep)).mul(U.lit);
    const sun = pow(max(dot(R, uSun), 0), 240).mul(7);
    const c = mix(body, sky, f.min(1)).add(U.sunC.mul(sun.min(3)));
    return mix(c, vec3(0.78, 0.84, 0.80).mul(U.lit), max(foam.mul(0.8), ring.max(0).mul(0.11).add(froth.mul(0.75))));
  })();
  m.opacityNode = max(smoothstep(0.0, 0.55, dep).mul(0.93), foam.mul(smoothstep(0, 0.1, dep)));

  const strip = (z0, z1) => {
    const X = 60, Z = Math.ceil((z1 - z0) / 1.5), pos = [], d = [], fl = [], ch = [], idx = [];
    for (let j = 0; j <= Z; j++) {
      const z = z0 + ((z1 - z0) * j) / Z, y = waterLevel((z0 + z1) / 2);
      // где русло идёт наискосок, поперёк по X оно шире — иначе вода не доходит до берега и озеро «висит»
      const k = (riverX(z + 0.5) - riverX(z - 0.5)), l = Math.hypot(k, 1), hw = (riverHalf(z) + 10) * l;
      for (let i = 0; i <= X; i++) {
        const x = riverX(z) + ((i / X) * 2 - 1) * hw;
        pos.push(x, y, z); d.push(y - rawHeight(x, z)); fl.push(k / l, 1 / l);
        ch.push(y < 1 ? smooth(17, 1, Math.hypot(x - riverX(FALL_Z), (z - FALL_Z) * 0.9)) : smooth(FALL_Z - 14, FALL_Z - 4, z) * 0.7);
      }
    }
    for (let j = 0; j < Z; j++) for (let i = 0; i < X; i++) { const a = j * (X + 1) + i; idx.push(a, a + X + 1, a + 1, a + 1, a + X + 1, a + X + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('dep', new THREE.Float32BufferAttribute(d, 1));
    g.setAttribute('flow', new THREE.Float32BufferAttribute(fl, 2));
    g.setAttribute('churn', new THREE.Float32BufferAttribute(ch, 1));
    g.setIndex(idx);
    const o = new THREE.Mesh(g, m); o.renderOrder = 60; group.add(o);
  };
  strip(FALL_Z - 2, HALF); strip(-HALF, FALL_Z - 3.2);

  // полотно водопада: два слоя
  const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const u = uv();
  const f1 = texture(noiseTex, vec2(u.x.mul(2.2), u.y.mul(0.5).add(time.mul(0.42)))).b, f2 = texture(noiseTex, vec2(u.x.mul(4.5), u.y.mul(0.7).add(time.mul(0.66)))).a;
  const st = f1.mul(0.6).add(f2.mul(0.4));
  fm.colorNode = mix(vec3(0.24, 0.38, 0.37), vec3(1.05, 1.08, 1.02), smoothstep(0.34, 0.66, st.add(u.y.oneMinus().mul(0.12)))).mul(U.lit);
  fm.opacityNode = smoothstep(0, 0.1, u.x).mul(smoothstep(1, 0.9, u.x)).mul(smoothstep(0.25, 0.5, st.add(0.12))).mul(0.95);
  for (let l = 0; l < 2; l++) {
    const g = new THREE.PlaneGeometry(1, 1, 24, 26), p = g.attributes.position, w = 11.5 - l * 3.5;
    for (let i = 0; i < p.count; i++) {
      const s = p.getX(i), t = 0.5 - p.getY(i);         // t: 0 — верх, 1 — низ
      const drop = Math.pow(t, 1.7), out = 5.2 * Math.sqrt(t) + l * 0.7 * t;
      const x = riverX(FALL_Z) + s * w * (1 + 0.12 * t);
      p.setXYZ(i, x, FALL_H + 0.05 - drop * (FALL_H + 0.3), FALL_Z - 3.6 + out + (noise(s * 9 + 20, l * 7, 5) - 0.5) * 1.5 * t);
    }
    const o = new THREE.Mesh(g, fm); o.renderOrder = 61 + l; group.add(o);
  }
  // водяная пыль
  const mm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const r = uv().sub(0.5).length();
  mm.colorNode = vec3(0.86, 0.9, 0.86).mul(U.lit);
  mm.opacityNode = smoothstep(0.5, 0.05, r).mul(texture(noiseTex, uv().mul(0.45).add(vec2(0, time.mul(-0.03)))).b).mul(0.27);
  group.mist = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(mm);
    s.userData = { x: riverX(FALL_Z) + (i / 8 - 0.5) * 13, z: FALL_Z + 2.5 + (i % 3) * 2, p: i * 1.7 };
    s.renderOrder = 70; group.add(s); group.mist.push(s);
  }
  group.update = (t) => { for (const s of group.mist) { const u2 = s.userData, k = (t * 0.09 + u2.p) % 1; s.position.set(u2.x, 1 + k * 3.2, u2.z + k * 2); s.scale.setScalar(6 + k * 5); } };
  return group;
}
