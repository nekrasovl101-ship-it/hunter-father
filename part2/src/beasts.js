// Звери джунглей: форма, раскраска, процедурная походка и поведение
import * as THREE from 'three/webgpu';
import { floor, fract, mx_worley_noise_float, uniform, Fn, vec2, vec3, float, positionGeometry, normalGeometry, varying, texture, mix, smoothstep, abs, sin, max, pow, dot, normalView, positionViewDirection } from 'three/tsl';
import { meshSDF } from './sdf.js';
import { noiseTex, U } from './gfx.js';
import { height, normalAt, depthAt, slope, LIMIT, rng } from './world.js';

const B = {};   // имя → индекс
const BONES = [
  ['hips', null, 0, 0.84, -0.6], ['spine', 'hips', 0, 0.86, -0.2], ['chest', 'spine', 0, 0.84, 0.24], ['neck', 'chest', 0, 0.94, 0.56], ['head', 'neck', 0, 1.06, 0.84], ['jaw', 'head', 0, 0.985, 0.9],
  ['t1', 'hips', 0, 0.86, -0.86], ['t2', 't1', 0, 0.7, -1.14], ['t3', 't2', 0, 0.5, -1.38], ['t4', 't3', 0, 0.4, -1.62],
];
for (const [s, x] of [['L', 1], ['R', -1]]) BONES.push(
  ['fa' + s, 'chest', 0.135 * x, 0.76, 0.4], ['fb' + s, 'fa' + s, 0.15 * x, 0.46, 0.33], ['fc' + s, 'fb' + s, 0.145 * x, 0.13, 0.38],
  ['ha' + s, 'hips', 0.12 * x, 0.76, -0.6], ['hb' + s, 'ha' + s, 0.16 * x, 0.48, -0.46], ['hc' + s, 'hb' + s, 0.145 * x, 0.27, -0.76], ['hd' + s, 'hc' + s, 0.145 * x, 0.07, -0.7]);
BONES.forEach((b, i) => (B[b[0]] = i));

function shape() {
  const P = [], c = (bone, a, b, ra, rb, sx = 1, k = 0.07) => P.push({ bone: B[bone], a, b, ra, rb, sx, k });
  c('hips', [0, 0.8, -0.72], [0, 0.82, -0.42], 0.165, 0.185, 0.86);
  c('spine', [0, 0.79, -0.42], [0, 0.77, 0], 0.185, 0.2, 0.86, 0.1);
  c('chest', [0, 0.76, 0.02], [0, 0.76, 0.36], 0.205, 0.215, 0.82, 0.1);
  c('chest', [0, 0.95, 0.28], [0, 0.9, 0.05], 0.09, 0.08, 1, 0.12);          // холка
  c('neck', [0, 0.84, 0.42], [0, 1.0, 0.72], 0.17, 0.135, 0.9, 0.1);
  c('head', [0, 1.075, 0.8], [0, 1.06, 0.9], 0.128, 0.112, 1.06, 0.06);      // череп
  c('head', [0, 1.05, 0.93], [0, 1.02, 1.045], 0.074, 0.056, 1.1, 0.05);     // морда
  for (const s of [1, -1]) {
    c('head', [0.075 * s, 1.0, 0.87], [0.1 * s, 0.975, 0.82], 0.058, 0.05, 1, 0.05);   // бакенбарды
    c('head', [0.033 * s, 1.003, 1.035], [0.036 * s, 1.0, 1.05], 0.036, 0.031, 1, 0.03);   // подушечки усов
    c('head', [0.085 * s, 1.165, 0.775], [0.105 * s, 1.205, 0.77], 0.04, 0.03, 1, 0.025);  // уши
    c('head', [0.056 * s, 1.105, 0.925], [0.03 * s, 1.09, 0.955], 0.024, 0.02, 1, 0.035);  // надбровья
  }
  c('head', [0, 1.045, 1.075], [0, 1.045, 1.08], 0.02, 0.02, 1.3, 0.02);
  c('jaw', [0, 0.975, 0.92], [0, 0.965, 1.025], 0.05, 0.036, 1, 0.03);
  c('t1', [0, 0.87, -0.84], [0, 0.7, -1.14], 0.07, 0.048, 1, 0.08); c('t2', [0, 0.7, -1.14], [0, 0.5, -1.38], 0.046, 0.042, 1, 0.03);
  c('t3', [0, 0.5, -1.38], [0, 0.4, -1.62], 0.042, 0.04, 1, 0.03); c('t4', [0, 0.4, -1.62], [0, 0.46, -1.86], 0.04, 0.034, 1, 0.03);
  for (const [q, s] of [['L', 1], ['R', -1]]) {
    c('fa' + q, [0.125 * s, 0.8, 0.32], [0.145 * s, 0.5, 0.34], 0.125, 0.082, 0.8, 0.09);
    c('fb' + q, [0.15 * s, 0.48, 0.335], [0.145 * s, 0.15, 0.375], 0.076, 0.056, 1, 0.04);
    c('fc' + q, [0.145 * s, 0.1, 0.38], [0.145 * s, 0.062, 0.44], 0.056, 0.06, 1.12, 0.05);
    for (const t of [-0.035, 0.0, 0.035]) c('fc' + q, [(0.145 + t) * s, 0.045, 0.455], [(0.145 + t * 1.15) * s, 0.036, 0.485], 0.031, 0.027, 1, 0.015);
    c('ha' + q, [0.105 * s, 0.76, -0.62], [0.155 * s, 0.52, -0.48], 0.165, 0.095, 0.72, 0.1);
    c('hb' + q, [0.16 * s, 0.5, -0.47], [0.145 * s, 0.29, -0.74], 0.088, 0.05, 0.9, 0.05);
    c('hc' + q, [0.145 * s, 0.29, -0.75], [0.145 * s, 0.09, -0.7], 0.047, 0.047, 1, 0.04);
    c('hd' + q, [0.145 * s, 0.062, -0.68], [0.145 * s, 0.055, -0.61], 0.052, 0.054, 1.1, 0.04);
    for (const t of [-0.032, 0.0, 0.032]) c('hd' + q, [(0.145 + t) * s, 0.04, -0.6], [(0.145 + t * 1.1) * s, 0.034, -0.572], 0.029, 0.025, 1, 0.015);
  }
  return P;
}
const EX = 0.054, EY = 1.084, uEyeZ = uniform(1);
// где поверхность морды проходит через глазницу
function eyeDepth(g) { const p = g.attributes.position; let z = 0; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - EX, p.getY(i) - EY) < 0.016) z = Math.max(z, p.getZ(i)); return z; }
function furMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.78 });
  const p = varying(positionGeometry), n = varying(normalGeometry);
  m.colorNode = Fn(() => {
    const ax = abs(p.x), side = vec2(p.z, p.y);
    const wob = texture(noiseTex, side.mul(vec2(0.55, 0.5)).add(p.x.greaterThan(0).select(0.0, 0.37))).b, fine = texture(noiseTex, vec2(p.z.mul(3.2).add(p.x.mul(2)), p.y.mul(9))).a;
    const legs = smoothstep(0.62, 0.48, p.y).mul(smoothstep(-1.0, -0.84, p.z)), tail = smoothstep(-0.88, -0.98, p.z), head = smoothstep(0.7, 0.8, p.z);
    // вертикальные полосы тела; на лапах, хвосте и лбу — поперёк
    const body = sin(p.z.mul(60).add(wob.sub(0.5).mul(21)).add(p.y.mul(6))).add(sin(p.z.mul(27).add(p.y.mul(9)).add(wob.mul(9))).mul(0.45));
    const leg = sin(p.y.mul(62).add(wob.sub(0.5).mul(12)).add(p.z.mul(9))).sub(0.25), tl = sin(p.z.mul(46).add(p.y.mul(-20))).add(0.1), hd = sin(p.z.mul(105).sub(ax.mul(70)).add(p.y.mul(30)).add(wob.mul(5))).sub(0.28);
    let s = mix(mix(body, leg, legs), tl, tail); s = mix(s, hd, head);
    s = s.sub(smoothstep(0.24, 0.1, vec2(p.z.sub(0.29), p.y.sub(0.66)).length()).mul(1.5));   // на плече полосы редеют
    const low = smoothstep(0.52, 0.8, p.y).mul(0.32).add(0.3);
    const stripe = smoothstep(float(0.98).sub(low), float(1.22).sub(low), s.add(fine.sub(0.5).mul(0.35)));
    const white = max(max(smoothstep(-0.4, -0.8, n.y).mul(smoothstep(0.3, 0.5, p.y)), smoothstep(-0.25, -0.7, n.x.mul(p.x.sign())).mul(legs).mul(0.6)),
      head.mul(max(smoothstep(1.03, 0.995, p.y), smoothstep(0.97, 1.0, p.z).mul(smoothstep(1.062, 1.03, p.y)))));
    const brow = head.mul(smoothstep(0.026, 0.012, vec2(ax.sub(0.052).mul(0.75), p.y.sub(1.122)).length()).mul(0.75));
    const orange = mix(vec3(0.55, 0.20, 0.036), vec3(0.34, 0.105, 0.018), smoothstep(0.85, 1.0, p.y).mul(head.oneMinus()));
    let c = mix(orange, vec3(0.62, 0.50, 0.34), max(white, brow));
    c = mix(c, vec3(0.012, 0.01, 0.009), stripe.mul(smoothstep(0.955, 0.93, p.z).mul(head).add(head.oneMinus())).mul(white.mul(0.35).oneMinus()));
    const eye = smoothstep(0.031, 0.021, vec3(ax.sub(EX), p.y.sub(EY).mul(1.25), p.z.sub(uEyeZ)).length());
    const nose = smoothstep(0.026, 0.02, vec3(p.x.mul(0.8), p.y.sub(1.047), p.z.sub(1.098)).length());
    const mouth = smoothstep(0.007, 0.002, abs(p.y.sub(0.992).add(ax.mul(0.22)))).mul(smoothstep(0.94, 0.97, p.z));
    const ears = smoothstep(1.175, 1.19, p.y).mul(smoothstep(0.785, 0.765, p.z)).mul(head);
    c = mix(c, vec3(0.01), max(max(eye, mouth.mul(0.85)), ears)); c = mix(c, vec3(0.42, 0.13, 0.10), nose);
    return c.mul(fine.mul(0.42).add(0.8));
  })();
  m.emissiveNode = vec3(0.30, 0.17, 0.07).mul(U.lit).mul(pow(float(1).sub(max(dot(normalView, positionViewDirection), 0)), 3.5)).mul(0.35);
  return m;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();

// ---------- копытные: те же имена костей, другие пропорции ----------
const rig = (o) => BONES.map(([n, par, ...p]) => { const s = /[LR]$/.test(n) ? (n.endsWith('L') ? 1 : -1) : 0, q = o[s ? n.slice(0, -1) : n]; return [n, par, s ? q[0] * s : q[0], q[1], q[2]]; });
const legs = (c, R, th) => { for (const [q, s] of [['L', 1], ['R', -1]]) { const m = (v) => [v[0] * s, v[1], v[2]], P = (b, a, d, r1, r2, sx = 1, k = 0.05) => c(b + q, m(a), m(d), r1 * th, r2 * th, sx, k);
  P('fa', [R.fa[0] * 0.85, R.fa[1] + 0.03, R.fa[2] - 0.05], R.fb, 2.6, 1.3, 0.8, 0.08); P('fb', R.fb, R.fc, 1.2, 0.8); P('fc', R.fc, [R.fc[0], 0.07, R.fc[2] + 0.01], 0.82, 0.72); P('fc', [R.fc[0], 0.05, R.fc[2] + 0.02], [R.fc[0], 0.03, R.fc[2] + 0.05], 0.95, 0.95, 1, 0.02);
  P('ha', [R.ha[0] * 0.8, R.ha[1], R.ha[2]], R.hb, 3.3, 1.6, 0.75, 0.09); P('hb', R.hb, R.hc, 1.45, 0.85); P('hc', R.hc, [R.hd[0], 0.1, R.hd[2]], 0.85, 0.75); P('hd', [R.hd[0], 0.07, R.hd[2]], [R.hd[0], 0.03, R.hd[2] + 0.05], 0.85, 0.95, 1, 0.02); } };
const make = (fn) => { const P = []; fn((bone, a, b, ra, rb, sx = 1, k = 0.06) => P.push({ bone: B[bone], a, b, ra, rb, sx, k })); return P; };

const DEER = { hips: [0, 0.92, -0.5], spine: [0, 0.93, -0.15], chest: [0, 0.9, 0.25], neck: [0, 1.0, 0.45], head: [0, 1.42, 0.68], jaw: [0, 1.36, 0.78], t1: [0, 0.96, -0.68], t2: [0, 0.88, -0.75], t3: [0, 0.8, -0.78], t4: [0, 0.75, -0.8], fa: [0.1, 0.82, 0.32], fb: [0.105, 0.54, 0.28], fc: [0.1, 0.27, 0.32], ha: [0.1, 0.86, -0.5], hb: [0.12, 0.62, -0.38], hc: [0.11, 0.42, -0.62], hd: [0.11, 0.1, -0.56] };
const deerShape = (antlers) => () => make((c) => {
  c('hips', [0, 0.9, -0.56], [0, 0.9, -0.3], 0.15, 0.165, 0.84); c('spine', [0, 0.88, -0.32], [0, 0.86, 0.02], 0.165, 0.175, 0.84, 0.1); c('chest', [0, 0.87, 0.02], [0, 0.88, 0.3], 0.18, 0.165, 0.8, 0.1);
  c('neck', [0, 0.95, 0.38], [0, 1.38, 0.63], 0.125, 0.066, 0.85, 0.08); c('head', [0, 1.435, 0.67], [0, 1.42, 0.76], 0.072, 0.062, 0.95, 0.05); c('head', [0, 1.4, 0.78], [0, 1.35, 0.92], 0.046, 0.033, 1, 0.04); c('jaw', [0, 1.37, 0.78], [0, 1.335, 0.89], 0.032, 0.022, 1, 0.03);
  for (const s of [1, -1]) { c('head', [0.055 * s, 1.49, 0.64], [0.15 * s, 1.53, 0.61], 0.03, 0.017, 1, 0.02); if (antlers) { const q = (a, b, r) => c('head', [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], r, r * 0.8, 1, 0.012); q([0.035, 1.49, 0.67], [0.13, 1.7, 0.56], 0.018); q([0.13, 1.7, 0.56], [0.19, 1.9, 0.62], 0.016); q([0.19, 1.9, 0.62], [0.13, 2.08, 0.7], 0.015); q([0.05, 1.54, 0.65], [0.09, 1.65, 0.77], 0.015); q([0.19, 1.88, 0.61], [0.25, 2.02, 0.57], 0.014); } }
  c('t1', [0, 0.97, -0.7], [0, 0.8, -0.78], 0.035, 0.024, 1, 0.04); legs(c, DEER, 0.03);
});
const BOAR = { hips: [0, 0.56, -0.42], spine: [0, 0.58, -0.12], chest: [0, 0.58, 0.2], neck: [0, 0.6, 0.42], head: [0, 0.56, 0.58], jaw: [0, 0.46, 0.66], t1: [0, 0.6, -0.6], t2: [0, 0.5, -0.65], t3: [0, 0.42, -0.67], t4: [0, 0.36, -0.68], fa: [0.12, 0.48, 0.26], fb: [0.125, 0.31, 0.23], fc: [0.12, 0.14, 0.26], ha: [0.12, 0.5, -0.42], hb: [0.13, 0.34, -0.34], hc: [0.12, 0.23, -0.48], hd: [0.12, 0.07, -0.44] };
const boarShape = () => make((c) => {
  c('hips', [0, 0.54, -0.46], [0, 0.56, -0.2], 0.18, 0.21, 0.82); c('spine', [0, 0.55, -0.22], [0, 0.56, 0.05], 0.21, 0.23, 0.82, 0.1); c('chest', [0, 0.57, 0.03], [0, 0.57, 0.28], 0.235, 0.215, 0.8, 0.1); c('chest', [0, 0.78, 0.2], [0, 0.74, -0.1], 0.05, 0.04, 0.6, 0.1);
  c('neck', [0, 0.58, 0.34], [0, 0.57, 0.52], 0.2, 0.155, 0.85, 0.1); c('head', [0, 0.56, 0.56], [0, 0.49, 0.74], 0.14, 0.088, 0.88, 0.06); c('head', [0, 0.47, 0.76], [0, 0.42, 0.93], 0.074, 0.052, 0.95, 0.04); c('head', [0, 0.42, 0.93], [0, 0.42, 0.95], 0.058, 0.055, 1, 0.01); c('jaw', [0, 0.42, 0.68], [0, 0.385, 0.84], 0.055, 0.034, 1, 0.03);
  for (const s of [1, -1]) { c('head', [0.085 * s, 0.66, 0.53], [0.12 * s, 0.77, 0.52], 0.04, 0.022, 1, 0.02); c('head', [0.052 * s, 0.4, 0.84], [0.085 * s, 0.475, 0.875], 0.02, 0.015, 1, 0.01); }
  c('t1', [0, 0.62, -0.62], [0, 0.42, -0.68], 0.022, 0.016, 1, 0.03); legs(c, BOAR, 0.034);
});
const BUFF = { hips: [0, 1.2, -0.85], spine: [0, 1.22, -0.28], chest: [0, 1.2, 0.35], neck: [0, 1.22, 0.78], head: [0, 1.18, 1.1], jaw: [0, 1.02, 1.28], t1: [0, 1.25, -1.2], t2: [0, 1.0, -1.28], t3: [0, 0.78, -1.3], t4: [0, 0.6, -1.31], fa: [0.24, 1.0, 0.45], fb: [0.25, 0.64, 0.4], fc: [0.24, 0.3, 0.44], ha: [0.22, 1.08, -0.82], hb: [0.26, 0.74, -0.66], hc: [0.24, 0.48, -0.92], hd: [0.24, 0.12, -0.84] };
const buffShape = () => make((c) => {
  c('hips', [0, 1.14, -0.88], [0, 1.16, -0.45], 0.34, 0.39, 0.84, 0.1); c('spine', [0, 1.13, -0.45], [0, 1.13, 0.1], 0.41, 0.43, 0.84, 0.2); c('chest', [0, 1.14, 0.08], [0, 1.16, 0.5], 0.43, 0.37, 0.8, 0.2); c('chest', [0, 1.46, 0.4], [0, 1.4, -0.1], 0.13, 0.1, 0.8, 0.2);
  c('neck', [0, 1.18, 0.62], [0, 1.2, 1.0], 0.3, 0.2, 0.8, 0.15); c('head', [0, 1.23, 1.06], [0, 1.12, 1.3], 0.175, 0.13, 0.95, 0.08); c('head', [0, 1.09, 1.32], [0, 0.99, 1.52], 0.12, 0.1, 1.1, 0.06); c('jaw', [0, 1.02, 1.25], [0, 0.94, 1.44], 0.08, 0.06, 1, 0.05);
  for (const s of [1, -1]) { c('head', [0.15 * s, 1.27, 1.04], [0.37 * s, 1.21, 1.0], 0.055, 0.035, 1, 0.03); const q = (a, b, r1, r2) => c('head', [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], r1, r2, 1, 0.02); q([0.06, 1.38, 1.09], [0.34, 1.42, 0.98], 0.075, 0.06); q([0.34, 1.42, 0.98], [0.56, 1.52, 0.8], 0.058, 0.045); q([0.56, 1.52, 0.8], [0.58, 1.72, 0.62], 0.044, 0.028); }
  c('t1', [0, 1.27, -1.2], [0, 0.95, -1.28], 0.05, 0.035, 1, 0.05); c('t3', [0, 0.95, -1.28], [0, 0.62, -1.31], 0.034, 0.05, 1, 0.03); legs(c, BUFF, 0.062);
});

// ---------- раскраска ----------
const hot = (m) => { const e = m.emissiveNode; m.emissiveNode = (e ? vec3(e) : vec3(0)).add(vec3(9, 0, 9).mul(U.hot)); return m; };   // тепловизор видит зверей светлыми
const rim = (c, k) => c.mul(U.lit).mul(pow(float(1).sub(max(dot(normalView, positionViewDirection), 0)), 3.5)).mul(k);
function leopardMaterial(black) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: black ? 0.5 : 0.78 }), p = varying(positionGeometry), n = varying(normalGeometry);
  m.colorNode = Fn(() => {
    const ax = abs(p.x), head = smoothstep(0.7, 0.8, p.z), small = max(head, max(smoothstep(0.6, 0.48, p.y), smoothstep(-0.9, -1.0, p.z)));
    const fine = texture(noiseTex, vec2(p.z.mul(3.2).add(p.x.mul(2)), p.y.mul(9))).a, w1 = mx_worley_noise_float(p.mul(12.5)), w2 = mx_worley_noise_float(p.mul(24));
    const ring = smoothstep(0.46, 0.38, w1).mul(smoothstep(0.2, 0.28, w1)), dots = smoothstep(0.34, 0.26, w2), spot = mix(ring, dots, small);
    const white = max(smoothstep(-0.35, -0.8, n.y).mul(smoothstep(0.3, 0.5, p.y)), head.mul(smoothstep(1.03, 0.995, p.y)));
    const eye = smoothstep(0.031, 0.021, vec3(ax.sub(EX), p.y.sub(EY).mul(1.25), p.z.sub(uEyeZ)).length()), nose = smoothstep(0.026, 0.02, vec3(p.x.mul(0.8), p.y.sub(1.047), p.z.sub(1.098)).length()), mouth = smoothstep(0.007, 0.002, abs(p.y.sub(0.992).add(ax.mul(0.22)))).mul(smoothstep(0.94, 0.97, p.z));
    if (black) return mix(vec3(0.021, 0.019, 0.02), vec3(0.007), spot).mul(fine.mul(0.5).add(0.75)).add(nose.mul(0.02));
    let c = mix(vec3(0.56, 0.32, 0.10), vec3(0.62, 0.5, 0.34), white); c = mix(c, vec3(0.40, 0.19, 0.05), smoothstep(0.32, 0.22, w1).mul(small.oneMinus()).mul(0.6)); c = mix(c, vec3(0.014, 0.011, 0.009), spot); c = mix(c, vec3(0.01), max(eye, mouth.mul(0.85))); return mix(c, vec3(0.3, 0.1, 0.08), nose).mul(fine.mul(0.42).add(0.8));
  })();
  m.emissiveNode = rim(black ? vec3(0.10, 0.12, 0.15) : vec3(0.3, 0.19, 0.09), black ? 0.6 : 0.35); return hot(m);
}
function hoofMaterial(kind) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: kind === 'buffalo' ? 0.6 : 0.85 }), p = varying(positionGeometry), n = varying(normalGeometry);
  m.colorNode = Fn(() => {
    const fine = texture(noiseTex, vec2(p.z.mul(2.6).add(p.x.mul(2)), p.y.mul(7))).a, big = texture(noiseTex, p.zy.mul(0.7)).b, hoof = smoothstep(kind === 'buffalo' ? 0.1 : 0.065, 0.04, p.y);
    let c;
    if (kind === 'deer') {
      const g = vec2(p.z.mul(9), p.y.mul(11).add(p.z.mul(1.5))), cell = floor(g), jit = vec2(fract(sin(cell.x.mul(12.9).add(cell.y.mul(78.2))).mul(43758)), fract(sin(cell.x.mul(39.3).add(cell.y.mul(11.1))).mul(24634))).sub(0.5).mul(0.4);
      const spots = smoothstep(0.21, 0.13, fract(g).sub(0.5).sub(jit).length()).mul(smoothstep(0.76, 0.84, p.y)).mul(smoothstep(0.36, 0.28, p.z)).mul(smoothstep(0.5, 0.2, abs(n.z)));
      const pale = max(smoothstep(-0.3, -0.75, n.y).mul(smoothstep(0.5, 0.7, p.y)), max(smoothstep(-0.62, -0.7, p.z).mul(smoothstep(0.7, 0.8, p.y)), smoothstep(1.36, 1.33, p.y).mul(smoothstep(0.6, 0.72, p.z))));
      c = mix(vec3(0.36, 0.165, 0.06), vec3(0.2, 0.085, 0.035), smoothstep(0.98, 1.08, p.y).mul(smoothstep(0.35, 0.2, p.z))); c = mix(c, vec3(0.72, 0.62, 0.46), max(spots, pale));
      c = mix(c, vec3(0.27, 0.2, 0.12), smoothstep(1.53, 1.58, p.y)); c = mix(c, vec3(0.012), smoothstep(0.035, 0.028, vec3(p.x, p.y.sub(1.345), p.z.sub(0.95)).length()));
    } else if (kind === 'boar') {
      c = mix(vec3(0.055, 0.04, 0.028), vec3(0.17, 0.125, 0.08), smoothstep(0.35, 0.75, fine.mul(0.7).add(big.mul(0.4)))); c = mix(c, vec3(0.03, 0.022, 0.018), smoothstep(0.72, 0.8, p.y).mul(smoothstep(0.45, 0.35, p.z))); c = mix(c, vec3(0.2, 0.1, 0.085), smoothstep(0.925, 0.95, p.z));
      c = mix(c, vec3(0.8, 0.72, 0.55), smoothstep(0.066, 0.074, abs(p.x)).mul(smoothstep(0.815, 0.83, p.z)).mul(smoothstep(0.52, 0.5, p.y)));
    } else { c = mix(vec3(0.05, 0.045, 0.043), vec3(0.115, 0.1, 0.09), big.mul(0.7).add(fine.mul(0.35))); c = mix(c, vec3(0.2, 0.18, 0.15).mul(sin(abs(p.x).mul(95)).mul(0.18).add(0.85)), smoothstep(1.36, 1.41, p.y).mul(smoothstep(0.06, 0.12, abs(p.x))).mul(smoothstep(0.52, 0.58, p.z))); }
    return mix(c, vec3(0.018), hoof).mul(fine.mul(0.4).add(0.8));
  })();
  m.emissiveNode = rim(vec3(0.2, 0.14, 0.08), 0.3); return hot(m);
}

// hit — множитель хитбоксов, H — высота таза, side — на сколько лечь на бок
const CAT = { bones: BONES, shape, cell: 0.021, H: 0.84, side: 0.17, eye: 'cat' };
export const KINDS = {
  tiger: { ...CAT, name: 'Тигр', count: 1, scale: 1.08, hp: 100, score: 500, bite: 22, run: 11.5, sense: 55, mat: () => hot(furMaterial()), hunter: true },
  leopard: { ...CAT, name: 'Леопард', count: 2, scale: 0.78, hp: 75, score: 380, bite: 17, run: 12, sense: 42, mat: () => leopardMaterial(false), hunter: true },
  panther: { ...CAT, name: 'Чёрная пантера', count: 1, scale: 0.82, hp: 80, score: 650, bite: 20, run: 12.3, sense: 46, mat: () => leopardMaterial(true), hunter: true, green: true },
  stag: { bones: rig(DEER), shape: deerShape(true), cell: 0.0195, H: 0.92, side: 0.13, eye: [0.062, 1.45, 0.745, 0.015], name: 'Олень', count: 3, scale: 1, hp: 70, score: 160, run: 12.5, sense: 40, mat: () => hoofMaterial('deer'), key: 'deer', graze: 0.95, herd: 1 },
  doe: { bones: rig(DEER), shape: deerShape(false), cell: 0.0195, H: 0.92, side: 0.13, eye: [0.062, 1.45, 0.745, 0.015], name: 'Самка оленя', count: 6, scale: 0.88, hp: 55, score: 90, run: 12.5, sense: 42, key: 'deer', graze: 0.95, herd: 1 },
  boar: { bones: rig(BOAR), shape: boarShape, cell: 0.0205, H: 0.56, side: 0.18, eye: [0.098, 0.585, 0.655, 0.012], name: 'Кабан', count: 6, scale: 1.12, hp: 95, score: 180, bite: 15, run: 8.5, sense: 24, mat: () => hoofMaterial('boar'), graze: 0.3, herd: 2, brave: true },
  buffalo: { bones: rig(BUFF), shape: buffShape, cell: 0.041, H: 1.2, side: 0.33, eye: [0.158, 1.215, 1.2, 0.026], name: 'Буйвол', count: 4, scale: 1.05, hp: 230, score: 420, bite: 34, run: 9.2, sense: 26, mat: () => hoofMaterial('buffalo'), graze: 0.45, herd: 3, brave: true, hit: 1.75 },
};
const CACHE = {};
function assets(kind) {
  if (CACHE[kind]) return CACHE[kind];
  const K = KINDS[kind], sharedGeo = K.eye === 'cat' ? 'cat' : kind, sharedMat = K.key || kind;
  const geo = (CACHE['g' + sharedGeo] ||= meshSDF(K.shape(), K.cell, BONES.length)); if (K.eye === 'cat') uEyeZ.value = eyeDepth(geo);
  const lite = (CACHE['l' + sharedGeo] ||= meshSDF(K.shape(), K.cell * 1.9, BONES.length));
  return (CACHE[kind] = { geo, lite, mat: (CACHE['m' + sharedMat] ||= (K.mat || KINDS.stag.mat)()) });
}

export class Beast {
  constructor(scene, kind, seed = 5) {
    const K = (this.K = KINDS[kind]), A = assets(kind); this.kind = kind;
    this.bones = K.bones.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
    K.bones.forEach(([, par, x, y, z], i) => { const q = par ? K.bones[B[par]] : [0, 0, 0, 0, 0]; this.bones[i].position.set(x - q[2], y - q[3], z - q[4]); if (par) this.bones[B[par]].add(this.bones[i]); });
    this.mesh = new THREE.SkinnedMesh(A.geo, A.mat); this.mesh.add(this.bones[0]); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.lite = new THREE.SkinnedMesh(A.lite, A.mat); this.lite.receiveShadow = false; this.lite.castShadow = false; this.lite.frustumCulled = false; this.lite.renderOrder = 1; this.lite.visible = false;
    const cat = K.eye === 'cat', r = cat ? 0.0175 : K.eye[3], hb = K.bones[B.head], em = (CACHE['e' + (cat ? (K.green ? 'g' : 'c') : 'd')] ||= (() => {
      const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.06 }); if (!cat) { m.color.setScalar(0.008); return m; }
      m.colorNode = Fn(() => { const q = positionGeometry.div(0.0175), l = q.xy.length(); return mix(vec3(0.005), K.green ? vec3(0.45, 0.62, 0.1) : vec3(0.75, 0.42, 0.05), smoothstep(0.3, 0.38, l)).mul(smoothstep(0.86, 0.7, l)); })(); m.emissiveNode = K.green ? vec3(0.09, 0.15, 0.02) : vec3(0.10, 0.055, 0.008); return m; })());
    const eg = (CACHE['s' + r] ||= new THREE.SphereGeometry(r, 12, 10));
    for (const s of [1, -1]) { const e = new THREE.Mesh(eg, em); if (cat) e.position.set(EX * s, EY - 1.06, uEyeZ.value - 0.0105 - 0.84); else e.position.set(K.eye[0] * s, K.eye[1] - hb[3], K.eye[2] - hb[4]); e.rotation.y = 0.32 * s; this.b('head').add(e); }
    this.root = new THREE.Group(); this.root.scale.setScalar(K.scale); this.root.add(this.mesh, this.lite); this.lite.bind(this.mesh.skeleton, this.mesh.bindMatrix); scene.add(this.root);
    this.rnd = rng(seed); this.pos = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.spawn(0, 0);
  }
  b(n) { return this.bones[B[n]]; }
  spawn(x, z) { this.pos.set(x, height(x, z), z); this.hp = this.K.hp; this.state = 'wander'; this.speed = 0; this.yaw = this.rnd() * 6.28; this.ph = this.rnd() * 6; this.dead = 0; this.crouch = 0; this.t = 0; this.cd = 0; this.goal = null; this.rest = 0; this.flinch = 0; this.anger = 0; this.eat = 0; this.lunge = 0; this.look = 0; this.turn = 0; }
  detail(near) { this.mesh.visible = near; this.lite.visible = !near; }
  free(x, z) { return Math.hypot(x, z) < LIMIT && depthAt(x, z) < 0.55 && slope(x, z) < 0.42; }
  // ctx: { charging — сколько хищников уже нападает, herd — вожак стада, fear — позиция ближнего хищника }
  update(dt, player, trunks, on, ctx) {
    const K = this.K; this.t -= dt; this.cd -= dt; this.flinch = Math.max(0, this.flinch - dt * 3);
    if (this.state === 'dead') { this.dead += dt; this.speed = 0; this.pose(dt); return; }
    _v.copy(player.pos).sub(this.pos); _v.y = 0; const d = _v.length(), toP = Math.atan2(_v.x, _v.z);
    let want = 0, goal = this.yaw, crouch = 0, eat = 0; const senses = K.sense * (player.crouch ? 0.45 : player.loud ? 1.7 : 1);
    if (this.state === 'wander') {
      const lead = ctx.herd && ctx.herd !== this && ctx.herd.state !== 'dead' ? ctx.herd.pos : this.pos;
      if (!this.goal || this.t < 0 || Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) < 2) {
        for (let i = 0; i < 20; i++) { const a = this.rnd() * 6.28, r = (ctx.herd ? 3 : 10) + this.rnd() * (lead === this.pos ? 25 : 9), x = lead.x + Math.cos(a) * r, z = lead.z + Math.sin(a) * r; if (this.free(x, z)) { this.goal = { x, z }; break; } }
        this.t = 16; this.rest = this.rnd() < (K.graze ? 0.8 : 0.35) ? 3 + this.rnd() * 7 : 0;
      }
      this.rest -= dt; want = this.rest > 0 ? 0 : 1.25; eat = K.graze && this.rest > 0.6 ? 1 : 0; if (this.goal && this.rest <= 0) goal = Math.atan2(this.goal.x - this.pos.x, this.goal.z - this.pos.z);
      if (K.hunter) { if (d < senses && !player.safe) { this.state = 'stalk'; this.t = 25; } }
      else if (d < senses * (K.brave ? 0.5 : 0.8)) { this.state = 'flee'; this.t = 5 + this.rnd() * 3; }
      else if (ctx.fear && ctx.fear.distanceTo(this.pos) < 14) { this.state = 'flee'; this.t = 4; this.away = ctx.fear; }
    } else if (this.state === 'stalk') {
      goal = toP + Math.sin(performance.now() * 0.0002 + this.ph * 0.01) * 0.7; want = d < 22 && ctx.charging ? 0 : 1.0; crouch = 1;
      if ((d < 16 && !ctx.charging && !player.safe) || this.anger > 0) { this.state = 'charge'; this.t = 9; on.roar(d, this); } else if (d > 110 || this.t < 0) { this.state = 'wander'; this.goal = null; }
    } else if (this.state === 'charge') {
      goal = toP; want = K.run; if (d < 1.3 + K.scale * 0.8 * (K.hit || 1)) { want = 2; if (this.cd < 0) { this.cd = 1.3; this.lunge = 1; if (!player.safe) on.bite(K.bite, this); } }
      if (this.t < 0 || player.health <= 0 || player.safe) { this.state = 'flee'; this.t = 6; this.anger = 0; }
    } else if (this.state === 'flee') {
      if (this.away) { _u.copy(this.away).sub(this.pos); goal = Math.atan2(_u.x, _u.z) + Math.PI; } else goal = toP + Math.PI + Math.sin(this.ph * 0.3) * 0.35; want = K.run * 0.92; if (this.t < 0) { this.state = 'wander'; this.goal = null; this.anger = 0; this.away = null; }
    }
    let best = goal; for (const o of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.6]) { const a = goal + o, L = 1.5 + this.speed * 0.45; if (this.free(this.pos.x + Math.sin(a) * L, this.pos.z + Math.cos(a) * L)) { best = a; break; } }
    const turn = want > 0 || this.state !== 'wander' ? wrap(best - this.yaw) : 0, rate = this.speed > 4 ? 3.4 : 2; this.turn = THREE.MathUtils.clamp(turn, -1, 1); this.yaw += THREE.MathUtils.clamp(turn, -rate * dt, rate * dt);
    want *= Math.max(0.35, Math.cos(Math.min(1.3, Math.abs(turn)))); this.speed += (want - this.speed) * Math.min(1, dt * (want > this.speed ? 2.2 : 4)); this.crouch += (crouch * 1 - this.crouch) * Math.min(1, dt * 2.5); this.eat += (eat - this.eat) * Math.min(1, dt * 1.8);
    this.pos.x += Math.sin(this.yaw) * this.speed * dt; this.pos.z += Math.cos(this.yaw) * this.speed * dt; trunks.push(this.pos, 0.35 * (K.hit || 1));
    this.look = THREE.MathUtils.clamp(wrap(toP - this.yaw), -1, 1) * (this.state === 'wander' ? 0 : 0.8); this.pose(dt);
  }
  pose(dt) {
    const y = height(this.pos.x, this.pos.z); this.pos.y += (y - this.pos.y) * Math.min(1, dt * 14);
    const n = normalAt(this.pos.x, this.pos.z, 1); this.up.lerp(_w.set(...n), Math.min(1, dt * 5)).normalize();
    const f = _v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), x = new THREE.Vector3().crossVectors(this.up, f).normalize(), z = new THREE.Vector3().crossVectors(x, this.up);
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, this.up, z));
    const R = (n2, a, b = 0, c = 0) => this.b(n2).rotation.set(a, b, c), dead = Math.min(1, this.dead * 1.5), ez = dead * dead * (3 - 2 * dead);
    this.root.position.copy(this.pos);
    const v = this.speed, run = THREE.MathUtils.smoothstep(v, 3, 7), stride = 1.25 + run * 2.5;
    this.ph += (v / stride) * dt * Math.PI * 2;
    const A = Math.min(1, v / 0.8) * (0.42 + run * 0.35), cr = this.crouch, now = performance.now() * 0.001, br = Math.sin(now * 1.9) * 0.012;
    this.lunge = Math.max(0, (this.lunge || 0) - dt * 1.8);
    const gait = { faL: [0.5, 0.12], faR: [0, 0.0], haL: [0.25, 0.55], haR: [0.75, 0.47] };
    const phase = (k) => this.ph + Math.PI * 2 * (gait[k][0] * (1 - run) + gait[k][1] * run);
    const hb = this.b('hips');
    hb.position.y = this.K.H - cr * 0.17 + Math.abs(Math.sin(this.ph)) * 0.02 * A + run * Math.sin(this.ph) * 0.05;
    R('hips', run * Math.sin(this.ph + 0.6) * 0.12 - this.lunge * 0.25, Math.sin(this.ph) * 0.05 * (1 - run) * A);
    R('spine', run * Math.sin(this.ph + 2.2) * 0.17 + br, this.turn * 0.18 || 0); R('chest', run * Math.sin(this.ph + 2.8) * -0.12, this.turn * 0.14 || 0);
    const gz = (this.K.graze || 0) * this.eat;
    R('neck', gz * 1.35 + cr * 0.42 + run * 0.12 - this.lunge * 0.2, (this.look || 0) * 0.45); R('head', gz * 0.25 + Math.sin(now * 5) * 0.04 * gz - cr * 0.36 - run * 0.1 + Math.sin(this.ph * 2) * 0.03 * A, (this.look || 0) * 0.5, this.flinch * 0.4);
    R('jaw', this.state === 'charge' && this.K.hunter ? 0.42 : 0.03 + dead * 0.2);
    ['t1', 't2', 't3', 't4'].forEach((t, i) => R(t, -run * 0.28 + Math.sin(now * 1.1 - i * 0.7) * 0.07 + (i === 3 ? 0.1 : 0), Math.sin(now * (1.4 + run * 4) - i * 0.8) * (0.1 + 0.05 * i)));
    for (const s of ['L', 'R']) {
      const p = phase('fa' + s), sw = Math.max(0, Math.cos(p));            // cos>0 — лапа идёт вперёд
      R('fa' + s, -Math.sin(p) * A - cr * 0.42 - this.lunge * 0.9); R('fb' + s, -sw * (0.75 + run * 0.6) * Math.min(1, A * 2) + cr * 0.0 - cr * 0.25 + Math.sin(p) * 0.1 * A); R('fc' + s, sw * 0.85 * Math.min(1, A * 2) + Math.sin(p) * A * 0.5 + cr * 0.6);
      const q = phase('ha' + s), hw = Math.max(0, Math.cos(q));
      R('ha' + s, -Math.sin(q) * A * 0.95 - cr * 0.5); R('hb' + s, hw * (0.55 + run * 0.4) * Math.min(1, A * 2) + cr * 0.85); R('hc' + s, -hw * 0.75 * Math.min(1, A * 2) - cr * 0.75); R('hd' + s, hw * 0.5 * Math.min(1, A * 2) + Math.sin(q) * A * 0.4 + cr * 0.4);
    }
    if (dead) {   // заваливается на бок
      this.root.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(_v.set(0, 0, 1), ez * 1.5));
      this.root.position.addScaledVector(this.up, this.K.side * this.K.scale * ez); this.root.position.addScaledVector(x, this.K.H * 0.7 * ez);
      hb.position.y = this.K.H; for (const s of ['L', 'R']) { R('fa' + s, -0.35 * ez); R('fb' + s, 0.1); R('ha' + s, 0.25 * ez); }
      R('neck', 0.25 * ez); R('head', -0.1, 0, 0);
    }
  }
  // попадание: сферы на костях, часть тела решает урон
  hit(o, d) {
    if (this.state === 'dead') return null;
    this.root.updateMatrixWorld(true);
    let best = null;
    for (const [bone, r, dmg, part, dy = 0, dz = 0] of [['head', 0.15, 999, 'в голову', 0, 0.06], ['neck', 0.17, 130, 'в шею'], ['chest', 0.2, 125, 'в сердце', -0.08, 0.1], ['chest', 0.28, 60, 'в корпус'], ['spine', 0.27, 45, 'в корпус'], ['hips', 0.26, 40, 'в корпус'], ['fbL', 0.12, 22, 'в лапу'], ['fbR', 0.12, 22, 'в лапу'], ['hbL', 0.14, 22, 'в лапу'], ['hbR', 0.14, 22, 'в лапу']]) {
      const k = this.K.scale * (this.K.hit || 1), c = this.b(bone).localToWorld(new THREE.Vector3(0, dy, dz)), t = c.clone().sub(o).dot(d);
      if (t < 0 || c.distanceToSquared(o.clone().addScaledVector(d, t)) > r * r * k * k) continue;
      if (!best || dmg > best.dmg) best = { t, dmg, part: this.K.eye === 'cat' ? part : part.replace('лапу', 'ногу') };
    }
    return best;
  }
  damage(h, player) {
    this.hp -= h.dmg; this.flinch = 1;
    if (this.hp <= 0) { this.state = 'dead'; this.dead = 0.001; return true; }
    const near = (this.K.hunter || this.K.brave) && this.pos.distanceTo(player.pos) < 75; this.anger = near ? 1 : 0; this.away = null; this.state = near ? 'charge' : 'flee'; this.t = near ? 14 : 8;
    return false;
  }
}
