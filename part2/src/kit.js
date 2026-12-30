// Снаряжение: скрытый инвентарь (Tab), телефон с картой, спецзрение, вид от третьего лица
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, uv, uniform, mix, smoothstep, dot, exp, sin, fract, time, float, clamp, min } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Screen } from './gfx.js';
import { riverDist, riverHalf, trailDist, fbm, HALF, CAMPS, TOWERS, TEMPLE, waterAt } from './world.js';

const $ = (s) => document.querySelector(s);
export const ITEMS = [['rifle', 'Винтовка'], ['sniper', 'Снайперская'], ['binoc', 'Бинокль'], ['phone', 'Телефон'], ['thermal', 'Тепловизор'], ['light', 'Фонарик'], ['med', 'Аптечка']];

export class Kit {
  constructor(game) {
    this.g = game; this.slot = 'rifle'; this.gun = 'rifle'; this.light = false; this.med = 3; this.open = false; this.trophies = {};
    const box = $('#items'); box.innerHTML = ''; ITEMS.forEach(([k, n], i) => { const b = document.createElement('button'); b.dataset.k = k; b.innerHTML = `<i>${i + 1}</i><b>${n}</b><small></small>`; b.onclick = () => { this.use(k); if (k !== 'light' && k !== 'med') this.show(false); }; box.append(b); });
    $('#kit-close').onclick = () => this.show(false);
    addEventListener('keydown', (e) => {
      if (!this.g.live || this.g.paused) return;
      if (e.code === 'Tab' || e.code === 'KeyI') { e.preventDefault(); if (!e.repeat) this.show(!this.open); return; }
      if (e.code === 'Escape' && this.open) { this.show(false); return; }
      const n = /^Digit([1-7])$/.exec(e.code), k = n ? ITEMS[n[1] - 1][0] : { KeyB: 'binoc', KeyM: 'phone', KeyL: 'light' }[e.code]; if (k && !e.repeat) this.use(k);
    });
  }
  show(v) {
    this.open = v; $('#kit').hidden = !v; this.g.input.on = !v; this.g.input.k.clear(); this.g.input.aim = false; this.draw();
    if (this.g.touch) return; if (v) document.exitPointerLock?.(); else this.g.input.lock($('#game'));
  }
  use(k) {
    const g = this.g, h = g.hunter; if (h.health <= 0) return;
    if (k === 'light') { this.light = !this.light; g.sound.click?.(0, 2600, 0.35); }
    else if (k === 'med') { if (h.health >= 100) g.msg('Здоровье и так полное'); else if (this.med > 0) { this.med--; h.health = Math.min(100, h.health + 60); g.msg('Перевязались: +60 здоровья'); } else g.msg('Аптечки закончились. Новые лежат в лагере', true); }
    else { this.slot = k === this.slot && k !== this.gun ? this.gun : k; if (k === 'rifle' || k === 'sniper') { this.gun = k; h.setWeapon(k); } }
    this.draw();
  }
  get armed() { return this.slot === 'rifle' || this.slot === 'sniper'; }
  draw() {
    const h = this.g.hunter, w = h.weapons, t = { rifle: `${w.rifle.ammo} / ${w.rifle.reserve}`, sniper: `${w.sniper.ammo} / ${w.sniper.reserve}`, binoc: 'дальномер', phone: 'карта и звери', thermal: 'видит тепло', light: this.light ? 'включён' : 'выключен', med: `осталось ${this.med}` };
    for (const b of document.querySelectorAll('#items button')) { const k = b.dataset.k; b.querySelector('small').textContent = t[k]; b.classList.toggle('on', k === this.slot || (k === 'light' && this.light)); }
    const e = Object.entries(this.trophies); $('#trophies').textContent = e.length ? e.map(([n, c]) => `${n} ×${c}`).join(' · ') : 'Пока пусто. Первый трофей ждёт в лесу.';
  }
}

// ---------- телефон: карта острова и трекер ----------
const PX = 2, B = 40;      // метров на пиксель, пикселей в блоке: карта рисуется блоками, когда до них дошли
export class Phone {
  constructor() { this.c = $('#map'); this.x = this.c.getContext('2d'); this.t = 1; this.done = new Set(); }
  bake(bx, bz) {
    const g = this.base.getContext('2d'), m = g.createImageData(B, B);
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const x = (bx * B + i) * PX - HALF, z = (bz * B + j) * PX - HALF, sh = 0.72 + fbm(x * 0.03, z * 0.03, 3, 7) * 0.55, d = riverDist(x, z) - riverHalf(z); let q = Math.max(Math.abs(x), Math.abs(z)) > HALF - 45 ? [104, 100, 82] : z < -73 ? [70, 104, 58] : [58, 96, 50]; if (d < 6) q = [150, 138, 92]; if (trailDist(x, z) < 3) q = [196, 158, 102]; if (d < 1.5) q = [58, 128, 156]; m.data.set([q[0] * sh, q[1] * sh, q[2] * sh, 255], (j * B + i) * 4); }
    g.putImageData(m, bx * B, bz * B);
  }
  update(dt, on, g) {
    $('#phone').classList.toggle('on', on); if (!on || (this.t += dt) < 0.12) return; this.t = 0; if (!this.base) { this.base = document.createElement('canvas'); this.base.width = this.base.height = (HALF * 2) / PX; }
    const x = this.x, S = this.c.width, R = 150, h = g.hunter.pos, k = S / (R * 2), cl = (v) => Math.max(-HALF + R, Math.min(HALF - R, v)), cx = cl(h.x), cz = cl(h.z), P = (a, b) => [(a - cx + R) * k, (b - cz + R) * k], q = 1 / PX, bl = (v) => Math.min((HALF * 2) / PX / B - 1, Math.floor((v + HALF) / PX / B));
    let work = 4; for (let b = bl(cz - R); b <= bl(cz + R); b++) for (let a = bl(cx - R); a <= bl(cx + R); a++) if (work && !this.done.has(a + ':' + b)) { work--; this.done.add(a + ':' + b); this.bake(a, b); }
    x.imageSmoothingEnabled = true; x.fillStyle = '#20301f'; x.fillRect(0, 0, S, S); x.drawImage(this.base, (cx - R + HALF) * q, (cz - R + HALF) * q, R * 2 * q, R * 2 * q, 0, 0, S, S);
    const dot = (p, r, f) => { const [a, b] = P(p.x, p.z); x.beginPath(); x.arc(a, b, r, 0, 6.3); x.fillStyle = f; x.fill(); x.strokeStyle = '#0009'; x.lineWidth = 1; x.stroke(); }, tag = (p, t) => { const [a, b] = P(p.x, p.z); x.fillStyle = '#fff'; x.fillText(t, a + 6, b + 4); }; x.font = '600 12px "Avenir Next",sans-serif';
    for (const [p, t] of [...CAMPS.map((c) => [c, c.name ? 'Лагерь: ' + c.name.toLowerCase() : 'Лагерь']), ...TOWERS.map((c) => [c, 'Вышка']), [TEMPLE, 'Храм'], ...g.cars.map((c) => [c.pos, c.car.name])]) { dot(p, 4, '#e8c46a'); tag(p, t); }
    let near = 0; for (const b of g.all()) if (b.state !== 'dead' && b.pos.distanceTo(h) < 120) { near++; dot(b.pos, b.K.hunter ? 4.5 : 3, b.K.hunter ? '#e5412d' : '#f0dcb8'); }
    if (g.net) for (const p of g.net.players.values()) if (p.born) { const e = { x: Math.max(cx - R + 6, Math.min(cx + R - 6, p.pos.x)), z: Math.max(cz - R + 6, Math.min(cz + R - 6, p.pos.z)) }; dot(e, 5, '#6fd3ff'); tag(e, p.nick); }
    const [a, b] = P(h.x, h.z); x.save(); x.translate(a, b); x.rotate(-g.hunter.yaw); x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.fillStyle = '#fff'; x.fill(); x.restore();
    const H = g.env.hour; $('#ph-t').textContent = `${String(Math.floor(H)).padStart(2, '0')}:${String(Math.floor((H % 1) * 60)).padStart(2, '0')}`; $('#ph-i').textContent = `Зверей рядом: ${near}`;
  }
}

// ---------- тепловизор и ночной прицел ----------
export class Vision {
  constructor(renderer, col) {
    this.mode = uniform(0); this.post = new Screen(renderer, Fn(() => {
      const c = col.rgb, l = dot(c, vec3(0.2126, 0.7152, 0.0722)), n = fract(sin(dot(uv().mul(800).add(fract(time.mul(7))), vec2(12.9898, 78.233))).mul(43758.5)).sub(0.5);
      const heat = min(c.r, c.b).sub(c.g.mul(1.6)), hot = smoothstep(0.35, 2.2, heat), cold = clamp(l.mul(0.5).add(0.04), 0, 0.27), th = vec3(mix(cold, 1, hot).add(n.mul(0.03))).mul(vec3(0.96, 0.98, 1));
      const nv = vec3(0.22, 1, 0.32).mul(float(1).sub(exp(l.mul(-26))).add(n.mul(0.09)).mul(sin(uv().y.mul(900)).mul(0.06).add(0.94)).max(0));
      return vec4(mix(th, nv, this.mode), 1);
    })());
  }
}

// ---------- фигура охотника для вида со стороны ----------
const SIT = [-1.45, -1.3, -0.5, -0.7];
const T = { q: new THREE.Quaternion(), p: new THREE.Quaternion(), m: new THREE.Matrix4(), n: new THREE.Matrix4() }; for (const k of 'abcdeghk') T[k] = new THREE.Vector3();
const FIGURES = {}, figure = (f) => (FIGURES[f] ||= new GLTFLoader().loadAsync(f));     // модель одна на всех, у каждого охотника своя копия скелета
const FLOAT = -0.3, CARRY = { at: [0.24, 1.165, 0.345], dir: [0.88, -0.3, 0.27], up: [0, 1, 0.25],     // ствол вдоль dir, начало координат ружья в точке at
  R: { p: [0.035, -0.03, 0.47], y: [-0.35, -0.55, -0.7], x: [1, 0, 0], pole: [-0.5, -0.8, -0.4] }, L: { p: [-0.07, -0.05, 0.12], y: [0.75, 0.05, -0.6], x: [0, 1, 0], pole: [0.8, -0.7, -0.1] } };
export class Avatar {
  constructor(scene, small, who = 'm') {
    this.who = who; const file = `models/${who === 'f' ? 'huntress2' : 'hunter2'}${small ? '_m' : ''}.glb`, tall = who === 'f' ? 1.79 : 1.9;
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root); this.cur = null;
    this.loaded = figure(file).then((g) => {
      const m = clone(g.scene), b = new THREE.Box3().setFromObject(m), k = tall / (b.max.y - b.min.y); m.scale.multiplyScalar(k); m.position.y = -b.min.y * k; m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.renderOrder = 1; } }); this.root.add(m);
      this.mix = new THREE.AnimationMixer(m); this.a = {}; for (const n of ['Idle_Neutral', 'Walk', 'Run', 'Death']) { const c = g.animations.find((q) => q.name === n); if (c) this.a[n] = this.mix.clipAction(c); } if (this.a.Death) { this.a.Death.setLoop(THREE.LoopOnce); this.a.Death.clampWhenFinished = true; }
      this.bones(m); this.wrist = this.B.R_Hand; this.arm();
    }, (e) => { delete FIGURES[file]; console.warn('модель', e); });
  }
  arm(rifle = this.rifle) {
    this.rifle = rifle; if (!rifle || !this.wrist || this.gun) return; const r = rifle.clone(true); r.traverse((o) => { o.castShadow = true; }); r.position.set(0, 0, 0); this.gun = new THREE.Group(); this.gun.add(r); this.root.add(this.gun);
  }
  // кости и поза покоя: по ним руки сами дотягиваются до ружья и до воды
  bones(m) {
    const B = this.B = {}; m.traverse((o) => { if (o.isBone) B[o.name] = o; }); const sk = m.getObjectByProperty('isSkinnedMesh', true).skeleton; this.rest = {}; sk.bones.forEach((b, i) => { this.rest[b.name] = sk.boneInverses[i].clone().invert(); });
    this.fing = []; for (const s of ['L', 'R']) for (const f of ['Index', 'Mid', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i < 4; i++) { const b = B[`${s}_${f}${i}`]; if (b) this.fing.push([b, b.quaternion.clone(), s === 'L' ? -1 : 1, f === 'Thumb' ? 0.3 : 1]); }
  }
  curl(c) { if (this._c === c) return; this._c = c; const z = new THREE.Vector3(0, 0, 1); for (const [b, q, s, k] of this.fing) b.quaternion.copy(q).multiply(T.q.setFromAxisAngle(z, s * k * c)); }
  // поворот кости в мире с весом w
  turn(b, q, w) { b.parent.getWorldQuaternion(T.p).invert(); T.p.multiply(q); b.quaternion.slerp(T.p, w); b.updateWorldMatrix(false, true); }
  // рука из двух костей: запястье в точку P, локоть смотрит на pole, кисть повёрнута как H
  reach(s, P, pole, H, w) {
    const U = this.B[s + '_Upperarm'], F = this.B[s + '_Forearm'], N = this.B[s + '_Hand'], a = T.a.setFromMatrixPosition(U.matrixWorld), l1 = T.b.setFromMatrixPosition(F.matrixWorld).distanceTo(a), l2 = T.c.setFromMatrixPosition(N.matrixWorld).distanceTo(T.b), d = T.d.copy(P).sub(a), L = Math.min(d.length(), (l1 + l2) * 0.995); d.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = T.e.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), E = new THREE.Vector3().copy(a).addScaledVector(d, x).addScaledVector(n, y), q = new THREE.Quaternion(), r = new THREE.Quaternion(), end = new THREE.Vector3().copy(a).addScaledVector(d, L);
    r.setFromUnitVectors(T.b.sub(a).normalize(), T.c.copy(E).sub(a).normalize()); this.turn(U, r.multiply(U.getWorldQuaternion(q)), w);
    T.b.setFromMatrixPosition(F.matrixWorld); T.c.setFromMatrixPosition(N.matrixWorld).sub(T.b).normalize(); r.setFromUnitVectors(T.c, T.a.copy(end).sub(T.b).normalize()); this.turn(F, r.multiply(F.getWorldQuaternion(q)), w); if (H) this.turn(N, H, w);
  }
  // ружьё наперевес: стволом вниз-влево, правая рука у спуска, левая на цевье
  carry(w) {
    const g = this.gun, C = CARRY, S = T.m.copy(this.B.Spine02.matrixWorld).multiply(T.n.copy(this.rest.Spine02).invert()), f = new THREE.Vector3(...C.dir).normalize(), x = new THREE.Vector3().crossVectors(f, new THREE.Vector3(...C.up)).normalize(), u = new THREE.Vector3().crossVectors(x, f), G = new THREE.Matrix4().makeBasis(x, u, f.clone().negate()); G.setPosition(new THREE.Vector3(...C.at)); G.premultiply(S);
    const loc = new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(G); loc.decompose(g.position, g.quaternion, g.scale); g.scale.setScalar(1); const Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(G)), M = new THREE.Matrix4(), V = (a) => new THREE.Vector3(...a);
    for (const [s, h] of [['R', C.R], ['L', C.L]]) { const Y = V(h.y).normalize(), X = V(h.x), k = V(h.x).addScaledVector(Y, -X.dot(Y)).normalize(), Z = V(h.x).crossVectors(k, Y), H = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(k, Y, Z)).premultiply(Q), P = V(h.p).applyMatrix4(G); this.reach(s, P, V(h.pole).applyQuaternion(this.root.quaternion), H, w); }
  }
  // кроль: руки по кругу, ноги ножницами, голова смотрит вперёд
  crawl(dt, v, w) {
    const f = (this.ph = (this.ph || 0) + dt * (2 + v * 1.5)), B = this.B, X = new THREE.Vector3(1, 0, 0), tilt = (b, a) => { b.quaternion.multiply(T.q.setFromAxisAngle(X, a * w)); }, roll = Math.sin(f) * 0.3 * w;
    B.Waist.quaternion.multiply(T.q.setFromAxisAngle(T.e.set(0, 1, 0), roll)); tilt(B.NeckTwist01, -0.45); tilt(B.Head, -0.55); B.Head.quaternion.multiply(T.q.setFromAxisAngle(T.e.set(0, 1, 0), -roll));
    for (const [s, k] of [['L', 0], ['R', Math.PI]]) { const a = Math.sin(f * 2 + k); tilt(B[s + '_Thigh'], a * 0.26); tilt(B[s + '_Calf'], -0.22 - a * 0.2); tilt(B[s + '_Foot'], -0.8); }
    this.root.updateMatrixWorld(true); const q = this.root.quaternion;
    for (const [s, k, m] of [['L', 0, 1], ['R', Math.PI, -1]]) { const a = f + k, c = Math.cos(a), n = Math.sin(a), P = T.g.setFromMatrixPosition(B[s + '_Upperarm'].matrixWorld).add(T.h.set(m * (0.03 + 0.06 * Math.abs(n)), c * 0.53, n > 0 ? n * 0.4 : n * 0.3).applyQuaternion(q)); this.reach(s, P, T.k.set(m * 0.7, 0.15, -0.7).applyQuaternion(q), null, w); }
  }
  // в машине: сидит рядом с водителем или за рулём
  sit(car, seat, on, dt) {
    this.root.visible = on; if (!on || !this.mix) return; const X = T.e.set(1, 0, 0), t = (n, a) => this.B[n].quaternion.multiply(T.q.setFromAxisAngle(X, a)); if (this.gun) this.gun.visible = false; if (this.cur !== 'Idle_Neutral') { this.a[this.cur]?.stop(); this.a.Idle_Neutral.reset().play(); this.cur = 'Idle_Neutral'; } if (this.base) for (const [b, q] of this.base) b.quaternion.copy(q); this.mix.update(dt); this.held = 0;
    this.root.position.set((seat ? -1 : 1) * car.car.eye[0], car.car.eye[1] - 1.6, car.car.eye[2] - 0.12).applyQuaternion(car.root.quaternion).add(car.root.position); this.root.quaternion.copy(car.root.quaternion); for (const s of ['L', 'R']) { t(s + '_Thigh', SIT[0]); t(s + '_Calf', SIT[1]); if (!seat) { t(s + '_Upperarm', SIT[2]); t(s + '_Forearm', SIT[3]); } }
  }
  update(dt, h, on) {
    this.root.visible = on; if (!on || !this.mix) return; this.root.position.copy(h.pos); if (h.crouch) this.root.position.y -= 0.12; this.root.rotation.set(0, h.yaw + Math.PI, 0, 'YXZ'); const lie = this.lie = (this.lie || 0) + ((h.swim ? 1 : 0) - (this.lie || 0)) * Math.min(1, dt * 4), dead = h.health <= 0;
    if (lie > 0.01) { const q = waterAt(h.pos.x, h.pos.z), s = Math.sin(h.yaw), c = Math.cos(h.yaw); this.root.rotation.x = lie * 1.3; this.root.position.x += s * lie * 1.0; this.root.position.z += c * lie * 1.0; this.root.position.y += ((q > -50 ? q + FLOAT : this.root.position.y) - this.root.position.y) * lie; }
    const v = h.speed, n = dead ? 'Death' : h.swim ? 'Idle_Neutral' : v < 0.4 ? 'Idle_Neutral' : v > 4.5 ? 'Run' : 'Walk'; if (n !== this.cur && this.a[n]) { this.a[this.cur]?.fadeOut(0.2); this.a[n].reset().fadeIn(0.2).play(); this.cur = n; }
    if (this.a[n] && n !== 'Death') this.a[n].timeScale = n === 'Walk' ? Math.max(0.5, v / 2) : n === 'Run' ? v / 5.6 : 1; if (this.base) for (const [b, q] of this.base) b.quaternion.copy(q); this.mix.update(dt); this.base ||= ['Waist', 'NeckTwist01', 'Head', ...['L', 'R'].flatMap((s) => ['Upperarm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot'].map((k) => `${s}_${k}`))].map((k) => [this.B[k], new THREE.Quaternion()]); for (const [b, q] of this.base) q.copy(b.quaternion); this.root.updateMatrixWorld(true);
    const hold = this.gun && h.armed !== false && !dead && lie < 0.4; if (this.gun) this.gun.visible = hold || (dead && lie < 0.4); this.held = (this.held || 0) + ((hold ? 1 : 0) - (this.held || 0)) * Math.min(1, dt * 9); this.curl(hold ? 1 : lie > 0.4 ? 0.06 : 0.28);
    if (dead && this.gun) { this.gun.position.set(-0.75, 0.05, 0.25); this.gun.rotation.set(0, 0.7, Math.PI / 2); }    // ружьё лежит рядом
    if (this.held > 0.01 && this.gun && !dead) this.carry(this.held); if (lie > 0.01 && !dead) this.crawl(dt, v, lie);
  }
}
