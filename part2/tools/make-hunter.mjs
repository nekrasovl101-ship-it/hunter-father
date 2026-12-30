// Собирает охотника для игры: 25 кусков и 64 картинки модели со Sketchfab → 2 куска с общей текстурой,
// движения переносятся со скелета охотника первой части.  node part2/tools/make-hunter.mjs [модель.glb] — охотник
//                                                          node part2/tools/make-hunter.mjs f [модель.glb] — охотница
import { read, Writer } from './glb.mjs'; import sharp from 'sharp'; import * as THREE from 'three'; import os from 'os'; import fs from 'fs';
const V = THREE.Vector3, Qn = THREE.Quaternion, M4 = THREE.Matrix4;
const F = process.argv[2] === 'f', N = read(process.argv[F ? 3 : 2] || os.homedir() + (F ? '/Downloads/rigged_female_character_leather_jacket__boots.glb' : '/Downloads/hight_quality_realistic_man_character.glb')), O = read('public/models/hunter.glb');
if (F) N.j.nodes[0].matrix = N.j.nodes[0].matrix.map((v, i) => (i < 12 ? v / 1.8003867864608765 : v));   // у охотницы лишний масштаб в корне
const san = (s) => (s || 'n').replace(/[\s.:\/\[\]]/g, '');
function tree(g) { const o = g.j.nodes.map((n) => { const x = new THREE.Object3D(); x.name = san(n.name); if (n.matrix) new M4().fromArray(n.matrix).decompose(x.position, x.quaternion, x.scale); if (n.translation) x.position.fromArray(n.translation); if (n.rotation) x.quaternion.fromArray(n.rotation); if (n.scale) x.scale.fromArray(n.scale); return x; }); g.j.nodes.forEach((n, i) => (n.children || []).forEach((c) => o[i].add(o[c]))); const r = new THREE.Object3D(); g.j.scenes[g.j.scene || 0].nodes.forEach((i) => r.add(o[i])); r.updateMatrixWorld(true); return { r, o }; }
const nt = tree(N), ot = tree(O), wq = (m) => { const q = new Qn(); m.decompose(new V(), q, new V()); return q; };

// --- новый скелет: оставляем только нужные кости, остальное сливаем с ближайшим предком
const short = (s) => s.replace('CC_Base_', '').replace(/_0*\d+$/, ''), sk = N.j.skins[0], ib = N.acc(sk.inverseBindMatrices);
const keepRe = /^(Hip|Pelvis|[LR]_(Thigh|Calf|Foot|ToeBase|Clavicle|Upperarm|Forearm|Hand|Thumb\d|Index\d|Mid\d|Ring\d|Pinky\d)|Waist|Spine0[12]|NeckTwist0[12]|Head)$/;
const keep = [], idx = new Map(); nt.r.traverse((o) => { const i = nt.o.indexOf(o), n = short(o.name); if (sk.joints.includes(i) && keepRe.test(n)) { idx.set(o, keep.length); keep.push({ n, o }); } });
for (const k of keep) { let p = k.o.parent; while (p && !idx.has(p)) p = p.parent; k.p = p ? idx.get(p) : -1; k.rest = k.o.matrixWorld.clone(); const q = new Qn(), t = new V(); k.rest.decompose(t, q, new V()); k.w = new M4().compose(t, q, new V(1, 1, 1)); k.pos = t; k.q = q; }
const jmap = sk.joints.map((i) => { let o = nt.o[i]; while (o && !idx.has(o)) o = o.parent; return o ? idx.get(o) : 0; }), jm = sk.joints.map((i, k) => nt.o[i].matrixWorld.clone().multiply(new M4().fromArray(ib, k * 16)));
const B = Object.fromEntries(keep.map((k) => [k.n, k]));
console.log('костей', keep.length, 'кисть', B.L_Hand.pos.toArray().map((v) => v.toFixed(2)).join(), 'стопа→носок', B.L_ToeBase.pos.clone().sub(B.L_Foot.pos).toArray().map((v) => v.toFixed(2)).join());

// --- атлас
const A = 2048, tile = F ? { Std_Skin_Head: [0, 0, 1024], F_Black_Outfit_L: [1024, 0, 1024], Std_Skin_Leg: [0, 1024, 1024], Std_Skin_Arm: [1024, 1024, 512], Punk_Strap_Boots: [1536, 1024, 512], Std_Skin_Body: [1024, 1536, 512], Std_Eye_R: [1536, 1792, 128], Std_Eye_L: [1664, 1792, 128], Std_Nails: [1536, 1920, 128] } : { Std_Skin_Head: [0, 0, 1024], Plaid_Punk_Shirt: [1024, 0, 1024], Slim_Jeans: [0, 1024, 1024], Std_Skin_Arm: [1024, 1024, 512], Sport_sneakers: [1536, 1024, 512], material: [1024, 1536, 512], Std_Skin_Body: [1536, 1536, 256], Std_Skin_Leg: [1792, 1536, 256], Std_Eye_R: [1536, 1792, 128], Std_Eye_L: [1664, 1792, 128], Std_Nails: [1536, 1920, 128] };
const H = F ? 2048 : 1024, hair = F ? { Hair_Transparency: [0, 0, 1024], Hair_Transparency_1: [0, 0, 1024], Hair_Transparency_0: [1024, 0, 1024], Hair_Transparency_2: [0, 1024, 1024], Scalp_Transparency: [1024, 1024, 512], Std_Eyelash: [1536, 1024, 512] } : { Beard_Transparency: [0, 0, 512], Beard_Transparency_0: [512, 0, 512], Male_Brow_Transparency: [0, 512, 512], Male_Brow_Base_Transparency: [512, 512, 512] };
const sw = { canvas: [1792, 1792, 128, '#4a4a30'], pocket: [1920, 1792, 128, '#5c5638'], leather: [1664, 1920, 128, '#3b2819'], brass: [1792, 1920, 128, '#7d5f2c'] };
// охотнице шьём рабочие штаны прямо по фигуре, юбку исходного наряда убираем
const CLOTH = F ? { Std_Skin_Leg: '#5d5136', Std_Skin_Body: '#5d5136' } : {}, HEM = 1.034, WAIST = 1.06;
const shape = F ? { Std_Skin_Leg: (o, n) => o.addScaledVector(n, 0.004 + 0.007 * Math.min(1, Math.max(0, (o.y - 0.44) / 0.09))), Std_Skin_Body: (o, n) => { if (o.y < WAIST) o.addScaledVector(n, 0.011 * Math.min(1, (WAIST - o.y) / 0.03)); } } : {};
const cut = F ? { Std_Skin_Leg: (y) => y < 0.36, Std_Nails: (y) => y < 0.3 } : {};
const tex0 = (m) => m.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture || m.pbrMetallicRoughness.baseColorTexture;
const folds = (s) => { const f = (x, y) => Math.sin(y * 0.05 + Math.sin(x * 0.021 + y * 0.011) * 2.6) * Math.sin(x * 0.017 + Math.sin(y * 0.013) * 1.7) * 2.2 + Math.sin(x * 0.043 + y * 0.09) * 0.5, d = Buffer.alloc(s * s * 3), v = new V(); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { v.set((f(x - 1, y) - f(x + 1, y)) * 1.5, (f(x, y - 1) - f(x, y + 1)) * 1.5, 1).normalize(); for (const [k, q] of [v.x, v.y, v.z].entries()) d[(y * s + x) * 3 + k] = 127.5 + q * 127.5; } return { input: d, raw: { width: s, height: s, channels: 3 } }; };
const mats = N.j.materials, mat = (n) => mats.find((m) => m.name === n), fit = (b, s) => sharp(b).resize(s, s, { fit: 'fill', kernel: 'lanczos3' });
const noise = (hex, s, amp) => { const c = new THREE.Color(hex).getRGB({}, THREE.SRGBColorSpace), d = Buffer.alloc(s * s * 3); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const w = ((x ^ y) & 1 ? 1 : -1) * 0.05 + (rnd() - 0.5) * amp + Math.sin(x * 0.09 + Math.sin(y * 0.07) * 2) * 0.05; for (const [k, v] of [c.r, c.g, c.b].entries()) d[(y * s + x) * 3 + k] = Math.max(0, Math.min(255, v * 255 * (1 + w))); } return { input: d, raw: { width: s, height: s, channels: 3 } }; };
// одежда в охотничьих цветах: шляпа хаки, рабочие штаны, кожаные ботинки вместо красных кед, борода темнее
const DYE = F ? { F_Black_Outfit_L: [1.75, 1.22, 0.8], Punk_Strap_Boots: [3.4, 2.2, 1.35], hair: [0.95, 0.62, 0.4] } : { material: [1.9, 1.62, 1.08], Slim_Jeans: [1.35, 1.17, 0.84], Sport_sneakers: [0.62, 0.43, 0.28], hair: [0.6, 0.42, 0.3] };
async function dye(img, s, ch, [r, g, b]) { const d = await img.toColourspace('srgb').raw().toBuffer(); for (let i = 0; i < d.length; i += ch) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; d[i] = Math.min(235, l * r); d[i + 1] = Math.min(235, l * g); d[i + 2] = Math.min(235, l * b); } return sharp(d, { raw: { width: s, height: s, channels: ch } }); }
async function atlas(out, size) {
  const col = [], nor = [], rou = [];
  for (const [n, [x, y, s]] of Object.entries(tile)) {
    if (CLOTH[n]) { col.push({ ...noise(CLOTH[n], s, 0.24), left: x, top: y }); nor.push({ ...folds(s), left: x, top: y }); rou.push({ input: { create: { width: s, height: s, channels: 3, background: { r: 255, g: 235, b: 0 } } }, left: x, top: y }); continue; }
    const m = mat(n), p = m.pbrMetallicRoughness || {}, eye = n.startsWith('Std_Eye');
    let c = fit(N.img(tex0(m).index), s).removeAlpha(); if (DYE[n]) c = await dye(c, s, 3, DYE[n]); col.push({ input: await c.png().toBuffer(), left: x, top: y });
    if (m.normalTexture) nor.push({ input: await fit(N.img(m.normalTexture.index), s).removeAlpha().png().toBuffer(), left: x, top: y });
    const k = p.roughnessFactor ?? 1, flat = eye ? 40 : /Skin|Nails/.test(n) ? 150 : 190; if (eye || !p.metallicRoughnessTexture) rou.push({ input: { create: { width: s, height: s, channels: 3, background: { r: 255, g: flat, b: 0 } } }, left: x, top: y });
    else { const g = await fit(N.img(p.metallicRoughnessTexture.index), s).removeAlpha().raw().toBuffer(); for (let i = 0; i < g.length; i += 3) { g[i] = 255; g[i + 1] = Math.max(70, g[i + 1] * k); g[i + 2] = 0; } rou.push({ input: g, raw: { width: s, height: s, channels: 3 }, left: x, top: y }); }
  }
  for (const [n, [x, y, s, c]] of Object.entries(sw)) { col.push({ ...noise(c, s, 0.22), left: x, top: y }); rou.push({ input: { create: { width: s, height: s, channels: 3, background: { r: 255, g: n === 'brass' ? 110 : n === 'leather' ? 235 : 235, b: 0 } } }, left: x, top: y }); }
  const make = async (l, bg, sz, q) => sharp(await sharp({ create: { width: A, height: A, channels: 3, background: bg } }).composite(l).png().toBuffer()).resize(sz, sz).webp({ quality: q, effort: 5 }).toBuffer();
  const h = await sharp({ create: { width: H, height: H, channels: 4, background: { r: 30, g: 20, b: 14, alpha: 0 } } }).composite(await Promise.all(Object.entries(hair).map(async ([n, [x, y, s]]) => ({ input: await (await dye(fit(N.img(tex0(mat(n)).index), s).ensureAlpha(), s, 4, DYE.hair)).png().toBuffer(), left: x, top: y })))).png().toBuffer();
  return [await make(col, '#6b4a3a', size, 86), await make(nor, '#8080ff', size, 84), await make(rou, '#ffc000', size / 2, 78), await sharp(h).resize(size / 2, size / 2).webp({ quality: 84, alphaQuality: 92 }).toBuffer()];
}

// --- сетка в позе покоя
function geo(map, size, extra) {
  const P = [], Nn = [], U = [], J = [], W = [], I = []; let base = 0;
  for (const m of N.j.meshes) for (const p of m.primitives) {
    const t = map[mats[p.material].name]; if (!t) continue; const a = p.attributes, ps = N.acc(a.POSITION), ns = N.acc(a.NORMAL), uv = N.acc(a.TEXCOORD_0), js = N.acc(a.JOINTS_0), ws = N.acc(a.WEIGHTS_0), ix = N.acc(p.indices), n = ps.length / 3, fl = Math.floor(uv[0]);
    for (let i = 0; i < n; i++) {
      const v = new V().fromArray(ps, i * 3), nn = new V().fromArray(ns, i * 3), o = new V(), on = new V(), acc = new Map(); let sum = 0; for (let k = 0; k < 4; k++) sum += ws[i * 4 + k]; 
      for (let k = 0; k < 4; k++) { const w = ws[i * 4 + k] / sum; if (!w) continue; const q = js[i * 4 + k]; o.addScaledVector(v.clone().applyMatrix4(jm[q]), w); on.addScaledVector(nn.clone().transformDirection(jm[q]), w); acc.set(jmap[q], (acc.get(jmap[q]) || 0) + w); }
      on.normalize(); shape[mats[p.material].name]?.(o, on); P.push(o.x, o.y, o.z); Nn.push(on.x, on.y, on.z); U.push((t[0] + Math.min(1, Math.max(0, uv[i * 2] - fl)) * t[2]) / size, (t[1] + Math.min(1, Math.max(0, uv[i * 2 + 1])) * t[2]) / size);
      const l = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4); while (l.length < 4) l.push([0, 0]); const by = l.map((q) => Math.round(q[1] * 255)); by[0] += 255 - by.reduce((x, y) => x + y); l.forEach((q, k) => { J.push(q[0]); W.push(by[k]); });
    }
    const drop = cut[mats[p.material].name], hem = F && mats[p.material].name === 'F_Black_Outfit_L' ? HEM : 0; for (let k = 0; k < ix.length; k += 3) { if (hem) { const Y = [0, 1, 2].map((e) => (ix[k + e] + base) * 3 + 1); if (Y.every((q) => P[q] < hem + 1e-4)) continue; Y.forEach((q) => { if (P[q] < hem) P[q] = hem; }); } if (drop && [0, 1, 2].every((e) => drop(P[(ix[k + e] + base) * 3 + 1]))) continue; I.push(ix[k] + base, ix[k + 1] + base, ix[k + 2] + base); } base += n;
  }
  if (extra) extra({ P, Nn, U, J, W, I });
  return { P: new Float32Array(P), Nn: new Float32Array(Nn), U: new Float32Array(U), J: new Uint8Array(J), W: new Uint8Array(W), I: base < 65535 && P.length / 3 < 65535 ? new Uint16Array(I) : new Uint32Array(I) };
}

// --- перенос движений: поворот кости относительно позы привязки
const osk = O.j.skins[0], oib = O.acc(osk.inverseBindMatrices), omesh = ot.o[O.j.nodes.findIndex((n) => n.skin === 0)].matrixWorld, OB = {};
osk.joints.forEach((i, k) => { const w = omesh.clone().multiply(new M4().fromArray(oib, k * 16).invert()); OB[ot.o[i].name] = { o: ot.o[i], q: wq(w), pos: new V().setFromMatrixPosition(w) }; });
const pair = [['Pelvis', 'Hips'], ['Waist', 'Abdomen'], ['Spine01', 'Torso'], ['Spine02', 'Chest'], ['NeckTwist01', 'Neck'], ['Head', 'Head']];
for (const [s, d] of [['L', 'L'], ['R', 'R']]) pair.push([`${s}_Clavicle`, `Shoulder${d}`], [`${s}_Upperarm`, `UpperArm${d}`, `${s}_Forearm`, `LowerArm${d}`], [`${s}_Forearm`, `LowerArm${d}`, `${s}_Hand`, `Wrist${d}`], [`${s}_Hand`, `Wrist${d}`, `${s}_Mid1`, `Middle1${d}`], [`${s}_Thigh`, `UpperLeg${d}`, `${s}_Calf`, `LowerLeg${d}`], [`${s}_Calf`, `LowerLeg${d}`, `${s}_Foot`, `LowerLeg${d}_end`], [`${s}_Foot`, `Foot${d}`]);
const endPos = (n) => { if (OB[n]) return OB[n].pos; const p = OB[n.replace('_end', '')], e = p.o.children.find((c) => c.name.endsWith('_end')); return e.position.clone().multiply(p.o.getWorldScale(new V())).applyQuaternion(p.q).add(p.pos); };
const maps = pair.filter(([t, s]) => { if (!B[t] || !OB[s]) console.log('нет', t, s); return B[t] && OB[s]; }).map(([t, s, tc, sc]) => { const C = new Qn(); if (tc) C.setFromUnitVectors(B[tc].pos.clone().sub(B[t].pos).normalize(), endPos(sc).clone().sub(OB[s].pos).normalize()); return { t: B[t], s: OB[s], k: C.clone().multiply(B[t].q) }; });
const ratio = B.Pelvis.pos.y / OB.Hips.pos.y; console.log('масштаб', ratio.toFixed(3), 'бедро нов.', B.Pelvis.pos.y.toFixed(2), 'стар.', OB.Hips.pos.y.toFixed(2), 'плечо L стар.', OB.UpperArmL.pos.toArray().map((v) => v.toFixed(2)).join());
const order = keep.map((k, i) => i), byT = new Map(maps.map((m) => [m.t, m])), FPS = 24;
function bake(name) {
  const a = O.j.animations.find((q) => q.name.endsWith('|' + name)), tr = a.channels.map((c) => { const s = a.samplers[c.sampler], T = O.acc(s.input), v = O.acc(s.output), n = ot.o[c.target.node].name, P = { rotation: ['quaternion', THREE.QuaternionKeyframeTrack], translation: ['position', THREE.VectorKeyframeTrack], scale: ['scale', THREE.VectorKeyframeTrack] }[c.target.path]; return new P[1](`${n}.${P[0]}`, T, v); }), clip = new THREE.AnimationClip(name, -1, tr);
  const mx = new THREE.AnimationMixer(ot.r), act = mx.clipAction(clip); act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; act.play(); const n = Math.round(clip.duration * FPS), T = [], rot = keep.map(() => []), hip = []; const sx = [];
  for (let f = 0; f <= n; f++) {
    const t = Math.min(clip.duration - 1e-4, (f / n) * clip.duration); mx.setTime(t); ot.r.updateMatrixWorld(true); T.push((f / n) * clip.duration);
    const w = [], pos = []; const hs = new V().setFromMatrixPosition(OB.Hips.o.matrixWorld).sub(OB.Hips.pos).multiplyScalar(ratio);
    for (const i of order) { const k = keep[i], m = byT.get(k), pw = k.p < 0 ? new Qn() : w[k.p], local = k.p < 0 ? k.q.clone() : keep[k.p].q.clone().invert().multiply(k.q); let q = pw.clone().multiply(local); if (m) q = wq(m.s.o.matrixWorld).multiply(m.s.q.clone().invert()).multiply(m.k); w[i] = q; const lp = k.p < 0 ? k.pos.clone() : k.pos.clone().sub(keep[k.p].pos).applyQuaternion(keep[k.p].q.clone().invert()); pos[i] = k.p < 0 ? lp : lp.applyQuaternion(pw).add(pos[k.p]); const L = pw.clone().invert().multiply(q), pr = rot[i]; if (pr.length && L.x * pr.at(-4) + L.y * pr.at(-3) + L.z * pr.at(-2) + L.w * pr.at(-1) < 0) L.set(-L.x, -L.y, -L.z, -L.w); pr.push(L.x, L.y, L.z, L.w); }
    // стопы стоят на земле так же, как у исходного охотника
    const low = (p, q, a, b) => Math.min(p.y, q.y), gt = ['L', 'R'].map((s) => { const i = keep.indexOf(B[s + '_Foot']), j = keep.indexOf(B[s + '_ToeBase']); return Math.min(pos[i].y - B[s + '_Foot'].pos.y, pos[j].y - B[s + '_ToeBase'].pos.y); });
    const gs = ['L', 'R'].map((s) => { const q = OB['Foot' + s], p = new V().setFromMatrixPosition(q.o.matrixWorld), e = q.o.children.find((c) => c.name.endsWith('_end')), ep = e ? new V().setFromMatrixPosition(e.matrixWorld) : p; return Math.min(p.y - q.pos.y, e ? ep.y - endPos('Foot' + s + '_end').y : 9); });
    const root = keep[0].pos.clone(); root.x += hs.x; root.z += hs.z; root.y += name === 'Death' ? hs.y : Math.max(-0.02, Math.min(...gs) * ratio) - Math.min(...gt); hip.push(root.x, root.y, root.z); sx.push(root.y - keep[0].pos.y);
  }
  act.stop(); mx.uncacheRoot(ot.r); console.log(name, clip.duration.toFixed(2) + ' с', 'таз', Math.min(...sx).toFixed(3), Math.max(...sx).toFixed(3)); return { name, T: new Float32Array(T), rot, hip: new Float32Array(hip) };
}
const clips = ['Idle_Neutral', 'Walk', 'Run', 'Death'].map(bake);

// рюкзак из первой части, жёстко на спине, в новых материалах
function pack({ P, Nn, U, J, W, I }) {
  const m = O.j.nodes.find((n) => /Backpack/.test(n.name || '')), mi = O.j.nodes.indexOf(m), mw = ot.o[mi].matrixWorld, bone = keep.indexOf(B.Spine02), k = ratio, off = B.Spine02.pos.clone().sub(OB.Chest.pos.clone().multiplyScalar(k)), all = [], slim = new V(F ? 0.8 : 1, 1, 1);
  for (const p of O.j.meshes[m.mesh].primitives) { const ps = O.acc(p.attributes.POSITION), ns = O.acc(p.attributes.NORMAL), ix = O.acc(p.indices), nm = O.j.materials[p.material].name, s = sw[{ Brown: 'leather', Green: 'canvas', LightGreen: 'pocket', Gold: 'brass' }[nm]], base = P.length / 3; for (let i = 0; i < ps.length / 3; i++) { const v = new V().fromArray(ps, i * 3).applyMatrix4(mw).multiplyScalar(k).add(off).multiply(slim), nn = new V().fromArray(ns, i * 3).transformDirection(mw); all.push(v); P.push(v.x, v.y, v.z); Nn.push(nn.x, nn.y, nn.z); const u = (v.x * 1.7 + v.z * 1.1 + 5) % 1, w = (v.y * 1.7 + v.z * 0.6 + 5) % 1; U.push((s[0] + 3 + u * (s[2] - 6)) / A, (s[1] + 3 + w * (s[2] - 6)) / A); J.push(bone, 0, 0, 0); W.push(255, 0, 0, 0); } for (const q of ix) I.push(q + base); }
  const b = new THREE.Box3().setFromPoints(all); console.log('рюкзак', b.min.toArray().map((v) => v.toFixed(2)).join(), b.max.toArray().map((v) => v.toFixed(2)).join());
}
const G = [geo(tile, A, pack), geo(hair, H)]; const bb = new THREE.Box3().setFromArray(G[0].P); console.log('рост', bb.min.y.toFixed(3), bb.max.y.toFixed(3), 'тр.', G.map((g) => g.I.length / 3).join('+'));
async function out(file, size) {
  const w = new Writer(), j = w.j, tx = await atlas(file, size);
  j.extensionsUsed = j.extensionsRequired = ['EXT_texture_webp']; j.images = tx.map((b) => ({ bufferView: w.view(b), mimeType: 'image/webp' })); j.samplers = [{ magFilter: 9729, minFilter: 9987 }]; j.textures = tx.map((_, i) => ({ sampler: 0, extensions: { EXT_texture_webp: { source: i } } }));
  j.materials = [{ name: 'Hunter', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 0 }, normalTexture: { index: 1 } }, { name: 'Hair', alphaMode: 'MASK', alphaCutoff: 0.35, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 3 }, metallicFactor: 0, roughnessFactor: 0.8 } }];
  j.meshes = G.map((g, i) => ({ name: ['Hunter', 'Hair'][i], primitives: [{ material: i, indices: w.acc(g.I, 'SCALAR', { target: 34963 }), attributes: { POSITION: w.acc(g.P, 'VEC3', { target: 34962, minmax: true }), NORMAL: w.acc(g.Nn, 'VEC3', { target: 34962 }), TEXCOORD_0: w.acc(g.U, 'VEC2', { target: 34962 }), JOINTS_0: w.acc(g.J, 'VEC4', { target: 34962 }), WEIGHTS_0: w.acc(g.W, 'VEC4', { target: 34962, normalized: true }) } }] }));
  const inv = new Float32Array(keep.length * 16); keep.forEach((k, i) => k.w.clone().invert().toArray(inv, i * 16));
  j.nodes = keep.map((k, i) => { const p = k.p < 0 ? new M4() : keep[k.p].w, l = p.clone().invert().multiply(k.w), t = new V(), q = new Qn(); l.decompose(t, q, new V()); const c = keep.map((x, n) => (x.p === i ? n : -1)).filter((n) => n >= 0); return { name: k.n, translation: t.toArray(), rotation: q.toArray(), ...(c.length ? { children: c } : {}) }; });
  const b = keep.length; j.nodes.push({ name: 'HunterMesh', mesh: 0, skin: 0 }, { name: 'HairMesh', mesh: 1, skin: 0 }); j.skins = [{ joints: keep.map((_, i) => i), inverseBindMatrices: w.acc(inv, 'MAT4'), skeleton: 0 }]; j.scenes = [{ nodes: [...keep.map((k, i) => (k.p < 0 ? i : -1)).filter((i) => i >= 0), b, b + 1] }]; j.scene = 0;
  j.animations = clips.map((c) => { const T = w.acc(c.T, 'SCALAR', { minmax: true }), s = [], ch = []; keep.forEach((k, i) => { if (!byT.has(k)) return; s.push({ input: T, output: w.acc(new Float32Array(c.rot[i]), 'VEC4') }); ch.push({ sampler: s.length - 1, target: { node: i, path: 'rotation' } }); }); s.push({ input: T, output: w.acc(c.hip, 'VEC3') }); ch.push({ sampler: s.length - 1, target: { node: 0, path: 'translation' } }); return { name: c.name, samplers: s, channels: ch }; });
  j.asset.extras = { author: F ? 'massimojaver' : 'hammer.gamedev', license: 'CC-BY-4.0', source: N.j.asset.extras.source }; w.save(file); console.log(file, (fs.statSync(file).size / 1e6).toFixed(2) + ' МБ');
}
await Promise.all([out(`public/models/${F ? 'huntress2' : 'hunter2'}.glb`, 2048), out(`public/models/${F ? 'huntress2' : 'hunter2'}_m.glb`, 1024)]);
