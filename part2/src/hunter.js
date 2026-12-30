// Охотник: ходьба, прицел, винтовка с руками, ввод (клавиатура/мышь и сенсор), звук джунглей
import * as THREE from 'three/webgpu';
import { Fn, vec3, positionLocal, texture, positionGeometry, normalView, mix, uniform } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sound } from '../../src/core/audio.js';
import { meshSDF } from './sdf.js';
import { noiseTex } from './gfx.js';
import { height, slope, depthAt, waterAt, LIMIT, START, FALL_Z, riverX, riverDist } from './world.js';

const $ = (s) => document.querySelector(s);
export const isTouch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');

export class Input {
  constructor(canvas) {
    this.k = new Set(); this.edge = new Set(); this.dx = this.dy = 0; this.mx = this.my = 0; this.aim = false; this.on = false;
    const act = { Space: 'jump', KeyR: 'reload', KeyC: 'crouch', KeyF: 'use', KeyE: 'use', KeyV: 'view' };
    addEventListener('keydown', (e) => { if (!this.on) return; if (e.code === 'Space') e.preventDefault(); if (!e.repeat && act[e.code]) this.edge.add(act[e.code]); this.k.add(e.code); });
    addEventListener('keyup', (e) => this.k.delete(e.code));
    addEventListener('blur', () => { this.k.clear(); this.aim = false; });
    if (!isTouch) {
      canvas.addEventListener('mousedown', (e) => { if (!this.on) return; if (document.pointerLockElement !== canvas) { this.lock(canvas); return; } if (e.button === 0) this.edge.add('fire'); if (e.button === 2) this.aim = true; });
      addEventListener('mouseup', (e) => { if (e.button === 2) this.aim = false; });
      addEventListener('contextmenu', (e) => e.preventDefault());
      addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { this.dx += e.movementX; this.dy += e.movementY; } });
    } else this.touch(canvas);
  }
  lock(c) { const p = c.requestPointerLock?.(); p?.catch?.(() => {}); }
  touch(canvas) {
    let joy = null, look = null;
    const knob = $('#knob');
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * 0.42 && !joy) joy = { id: t.identifier, x: t.clientX, y: t.clientY }; else if (!look) look = { id: t.identifier, x: t.clientX, y: t.clientY }; } }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (joy?.id === t.identifier) { const x = (t.clientX - joy.x) / 52, y = (t.clientY - joy.y) / 52, l = Math.max(1, Math.hypot(x, y)); this.mx = x / l; this.my = y / l; knob.style.transform = `translate(${this.mx * 38}px,${this.my * 38}px)`; }
        if (look?.id === t.identifier) { this.dx += (t.clientX - look.x) * 2.4; this.dy += (t.clientY - look.y) * 2.4; look.x = t.clientX; look.y = t.clientY; }
      }
    }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) { if (joy?.id === t.identifier) { joy = null; this.mx = this.my = 0; knob.style.transform = ''; } if (look?.id === t.identifier) look = null; } };
    canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
    for (const b of document.querySelectorAll('#touch button')) b.addEventListener('touchstart', (e) => { e.preventDefault(); if (b.dataset.a === 'aim') this.aim = !this.aim; else this.edge.add(b.dataset.a); }, { passive: false });
  }
  take(a) { return this.edge.delete(a); }
  move() {
    const h = (...c) => c.some((q) => this.k.has(q)), x = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0) + this.mx, y = (h('KeyS', 'ArrowDown') ? 1 : 0) - (h('KeyW', 'ArrowUp') ? 1 : 0) + this.my, l = Math.max(1, Math.hypot(x, y));
    return { x: x / l, y: y / l, run: h('ShiftLeft', 'ShiftRight') || Math.hypot(this.mx, this.my) > 0.96 };
  }
}

export class JungleSound extends Sound {
  _ambient() {
    const ctx = this.ctx, loop = (type, f, q, g) => { const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const a = ctx.createGain(); a.gain.value = g; s.connect(b).connect(a).connect(this.master); s.start(0, Math.random()); return a; };
    this.fall = loop('lowpass', 620, 0.4, 0); this.stream = loop('bandpass', 1500, 0.5, 0); this.crickets = loop('bandpass', 5200, 14, 0.05);
    const lfo = ctx.createOscillator(), d = ctx.createGain(); lfo.frequency.value = 13; d.gain.value = 0.03; lfo.connect(d).connect(this.crickets.gain); lfo.start();
    const bird = () => { if (ctx.state === 'running') this.bird(); setTimeout(bird, 1200 + Math.random() * 5200); }; bird();
  }
  bird() {
    const ctx = this.ctx, n = 2 + (Math.random() * 5 | 0), f = 1100 + Math.random() * 2300, up = Math.random() < 0.5 ? 1.35 : 0.72, pan = ctx.createStereoPanner(), vol = 0.012 + Math.random() * 0.03, gap = 0.1 + Math.random() * 0.16; pan.pan.value = Math.random() * 1.8 - 0.9; pan.connect(this.master); pan.connect(this.echo);
    for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * gap; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * up, t + gap * 0.7); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(1e-4, t + gap * 0.85); o.connect(g).connect(pan); o.start(t); o.stop(t + gap); }
  }
  roar(d = 10) {
    const ctx = this.ctx; if (!ctx) return; const t = ctx.currentTime, v = 0.9 / (1 + d / 22), o = ctx.createOscillator(), am = ctx.createOscillator(), ag = ctx.createGain(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(62, t); o.frequency.linearRampToValueAtTime(118, t + 0.3); o.frequency.exponentialRampToValueAtTime(46, t + 1.5); am.frequency.value = 27; ag.gain.value = 0.4 * v; f.type = 'lowpass'; f.frequency.setValueAtTime(350, t); f.frequency.linearRampToValueAtTime(1250, t + 0.35); f.frequency.linearRampToValueAtTime(260, t + 1.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.18); g.gain.exponentialRampToValueAtTime(1e-3, t + 1.6); am.connect(ag).connect(g.gain); o.connect(f).connect(g).connect(this.master); g.connect(this.echo); o.start(t); am.start(t); o.stop(t + 1.7); am.stop(t + 1.7);
    this._noise(1.4, { freq: 700, type: 'bandpass', gain: v * 0.7, attack: 0.15, decay: 1.3 });
  }
  call(d = 20) { const ctx = this.ctx; if (!ctx) return; const t = ctx.currentTime, v = 0.3 / (1 + d / 35), n = 1 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), s = t + i * 0.55; o.type = 'triangle'; o.frequency.setValueAtTime(620, s); o.frequency.exponentialRampToValueAtTime(980, s + 0.09); o.frequency.exponentialRampToValueAtTime(430, s + 0.36); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(v, s + 0.04); g.gain.exponentialRampToValueAtTime(1e-3, s + 0.4); o.connect(f).connect(g).connect(this.master); g.connect(this.echo); o.start(s); o.stop(s + 0.45); } }
  grunt(d = 10) { for (let i = 0; i < 3; i++) this._noise(0.22, { freq: 240 + i * 60, type: 'bandpass', q: 2.5, gain: 1.1 / (1 + d / 14), attack: 0.03, decay: 0.18, when: i * 0.24 }); }
  splash(v) { this._noise(0.5, { freq: 900, type: 'bandpass', q: 0.5, gain: v, attack: 0.05, decay: 0.42 }); this._noise(0.25, { freq: 2600, type: 'bandpass', q: 0.8, gain: v * 0.4, attack: 0.03, decay: 0.2, when: 0.12 }); }
  leaves(v) { this._noise(0.16, { freq: 2300, type: 'bandpass', q: 0.6, gain: v, attack: 0.02, decay: 0.14 }); }
  at(p) { if (!this.fall) return; const d = Math.hypot(p.x - riverX(FALL_Z), p.z - FALL_Z); this.fall.gain.value = 0.62 / (1 + (d / 22) ** 2); this.stream.gain.value = 0.06 / (1 + (riverDist(p.x, p.z) / 9) ** 2); }
}

export class Hunter {
  constructor(camera, input, sound, trunks) {
    Object.assign(this, { camera, input, sound, trunks });
    this.pos = new THREE.Vector3(START.x, height(START.x, START.z), START.z); this.yaw = 0.3; this.pitch = -0.02; this.vy = 0; this.vx = this.vz = 0; this.ground = true; this.crouch = false; this.eye = 1.86; this.health = 100; this.bob = 0; this.aimT = 0; this.kick = 0; this.shake = 0; this.loud = 0; this.stepD = 0; this.swayT = 0;
    this.weapons = { rifle: { ammo: 5, reserve: 40, fov: 13, power: 1 }, sniper: { ammo: 5, reserve: 20, fov: 6.5, power: 1.8 } }; this.w = this.weapons.rifle; this.state = 'ready'; this.timer = 0; this.deck = null; this.armed = true; this.zoom = 0;
    this.gun = new THREE.Group(); camera.add(this.gun); this.build();
  }
  get ammo() { return this.w.ammo; } set ammo(v) { this.w.ammo = v; }
  get reserve() { return this.w.reserve; } set reserve(v) { this.w.reserve = v; }
  setWeapon(k) { this.w = this.weapons[k]; this.state = 'ready'; this.rl = 1; this.gun.traverse((o) => { if (o.userData.col) o.material.color.copy(o.userData.col).multiplyScalar(k === 'sniper' ? 0.28 : 1); }); this.sound.bolt?.(); }
  build() {
    new GLTFLoader().load('models/rifle/bolt_action_rifle.gltf', (g) => {
      const m = g.scene; m.rotation.y = Math.PI / 2; m.position.set(0, -0.035, -0.22);
      m.traverse((o) => { if (o.isMesh) { o.renderOrder = 0; o.frustumCulled = false; o.receiveShadow = true; o.userData.col = o.material.color.clone(); if (/bullet/i.test(o.name)) o.visible = false; } }); this.rifleModel = m; this.onRifle?.(m);
      this.bolt = [m.getObjectByName('bolt_action_rifle_7_62_bolt_a'), m.getObjectByName('bolt_action_rifle_7_62_bolt_b')].filter(Boolean); this.boltX = this.bolt[0]?.position.x || 0;
      this.gun.add(m);
    });
    // руки: рукав в клетку, как на рубашке охотника, и кожаная перчатка
    const arm = (P, k) => {
      const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }), girl = this.girl ||= uniform(0);   // у охотницы рукав куртки, а не клетчатой рубашки
      mat.colorNode = Fn(() => { const p = positionGeometry, n = texture(noiseTex, p.xy.add(p.z).mul(9)).a, w = texture(noiseTex, p.zy.mul(3)).b; return k ? mix(vec3(0.10, 0.052, 0.026), vec3(0.2, 0.11, 0.055), n) : mix(mix(vec3(0.115, 0.012, 0.016), vec3(0.2, 0.028, 0.032), w.mul(0.6).add(n.mul(0.4))).mul(p.z.mul(150).sin().smoothstep(0.1, 0.5).mul(0.55).oneMinus()).mul(p.x.sub(p.y).mul(120).sin().smoothstep(0.1, 0.5).mul(0.55).oneMinus()), mix(vec3(0.03, 0.015, 0.008), vec3(0.085, 0.043, 0.021), w.mul(0.6).add(n.mul(0.4))).mul(p.z.mul(95).add(w.mul(5)).sin().smoothstep(0.55, 1).mul(0.45).oneMinus()), girl); })();
      const o = new THREE.Mesh(meshSDF(P, 0.0045), mat); o.renderOrder = 0; o.frustumCulled = false; o.receiveShadow = true; return o;
    };
    const c = (a, b, ra, rb, kk = 0.012) => ({ a, b, ra, rb, k: kk });
    const R = [c([0.03, -0.125, 0.115], [0.018, -0.1, 0.06], 0.031, 0.026, 0.03)], L = [c([-0.02, -0.115, -0.24], [-0.012, -0.108, -0.32], 0.029, 0.028, 0.03)];
    for (let i = 0; i < 4; i++) {
      const y = -0.092 - i * 0.017, z = 0.045 + i * 0.012;       // правая: хват за шейку
      R.push(c([0.032, y, z + 0.01], [0.012, y - 0.004, z - 0.032], 0.0105, 0.01), c([0.012, y - 0.004, z - 0.032], [-0.022, y, z - 0.012], 0.01, 0.0085));
      const q = -0.24 - i * 0.023;                                // левая: снизу под цевьё
      L.push(c([-0.03, -0.108, q], [-0.036, -0.078, q - 0.006], 0.0115, 0.0105), c([-0.036, -0.078, q - 0.006], [-0.026, -0.054, q - 0.008], 0.0105, 0.009));
    }
    R.push(c([0.02, -0.095, 0.1], [-0.018, -0.068, 0.07], 0.0125, 0.01)); L.push(c([-0.002, -0.112, -0.24], [0.033, -0.07, -0.268], 0.0125, 0.0105));
    this.gun.add(arm(R, 1), arm(L, 1), arm([c([0.034, -0.135, 0.135], [0.12, -0.27, 0.5], 0.037, 0.06, 0.03)], 0), arm([c([-0.024, -0.125, -0.215], [-0.17, -0.34, 0.2], 0.036, 0.06, 0.03)], 0));
    // руки пловца
    this.arms = new THREE.Group(); this.arms.visible = false; this.camera.add(this.arms);
    for (const s of [1, -1]) { const g = new THREE.Group(), H = [c([0, 0, -0.36], [0, 0.004, -0.43], 0.03, 0.034, 0.03)]; for (let i = 0; i < 4; i++) H.push(c([(i - 1.5) * 0.017, 0.004, -0.44], [(i - 1.5) * 0.019, -0.006, -0.52 + Math.abs(i - 1.4) * 0.012], 0.0105, 0.0085)); H.push(c([-0.026 * s, 0, -0.41], [-0.052 * s, 0, -0.455], 0.0125, 0.01)); g.add(arm(H, 1), arm([c([0.03 * s, -0.1, 0.12], [0, 0, -0.36], 0.062, 0.037, 0.03)], 0)); this.arms.add(g); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.3, 'rgba(255,190,80,.85)'); gr.addColorStop(1, 'rgba(255,110,10,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const fm = new THREE.SpriteNodeMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); fm.color.setScalar(5);
    this.flash = new THREE.Sprite(fm); this.flash.position.set(0, 0, -0.9); this.flash.scale.setScalar(0.4); this.flash.visible = false; this.flash.renderOrder = 90; this.gun.add(this.flash);
  }
  shoot() {
    if (this.state === 'reload' && this.ammo > 0) this.state = 'ready';
    if (this.state !== 'ready' || !this.armed) return false;
    if (!this.ammo) { this.sound.dry(); this.reload(); return false; }
    this.ammo--; this.state = 'cycle'; this.timer = 1.15; this.kick = 1; this.flashT = 0.05; this.loud = 3; this.sound.shot(0); setTimeout(() => this.sound.bolt(), 380);
    const d = this.camera.getWorldDirection(new THREE.Vector3()), s = THREE.MathUtils.lerp(0.02, 0.0006, THREE.MathUtils.smoothstep(this.aimT, 0.2, 0.8));
    d.x += (Math.random() - 0.5) * s; d.y += (Math.random() - 0.5) * s; d.z += (Math.random() - 0.5) * s; this.pitch += 0.022; this.yaw += (Math.random() - 0.5) * 0.012;
    return { o: this.camera.position.clone(), d: d.normalize() };
  }
  reload() { if (this.state === 'ready' && this.ammo < 5 && this.reserve > 0) { this.state = 'reload'; this.timer = 0.55; } }
  hurt(n) { this.health = Math.max(0, this.health - n); this.shake = 1; }
  update(dt) {
    const I = this.input, sens = (isTouch ? 0.0021 : 0.0019) * (this.camera.fov / 70);
    this.yaw -= I.dx * sens; this.pitch = THREE.MathUtils.clamp(this.pitch - I.dy * sens, -1.35, 1.35); const lx = I.dx; I.dx = I.dy = 0;
    if (I.take('crouch') && !this.swim) this.crouch = !this.crouch;
    const mv = this.health > 0 ? I.move() : { x: 0, y: 0 }, moving = Math.hypot(mv.x, mv.y), run = mv.run && mv.y < 0 && !I.aim; if (run) this.crouch = false;
    const deep = this.deck ? 0 : depthAt(this.pos.x, this.pos.z), top = waterAt(this.pos.x, this.pos.z) - 1.34; const was = this.swim; this.swim = deep > (was ? 1.36 : 1.5) && this.pos.y < top + 0.25; if (this.swim !== was) { if (this.swim) { this.sound.splash(this.vy < -4 ? 0.9 : 0.4); this.vy = 0; this.ground = true; this.crouch = false; } this.onSwim?.(this.swim); }
    const wade = this.swim ? 0 : this.deck ? 0 : THREE.MathUtils.clamp(depthAt(this.pos.x, this.pos.z), 0, 1.2), sp = this.swim ? (mv.run && mv.y < 0 ? 3.7 : 2.3) : (this.crouch ? 1.6 : run ? 6.2 : 3.3) * (I.aim ? 0.5 : 1) * (1 - wade * 0.55), s = Math.sin(this.yaw), c = Math.cos(this.yaw), k = Math.min(1, dt * (this.swim ? 2.6 : this.ground ? 11 : 2)), fl = this.swim ? 0.45 : 0;
    this.vx += ((mv.x * c + mv.y * s) * sp - this.vx) * k; this.vz += ((mv.y * c - mv.x * s) * sp - this.vz) * k;
    const nx = this.pos.x + (this.vx + (riverX(this.pos.z + 1) - riverX(this.pos.z)) * fl) * dt, nz = this.pos.z + (this.vz + fl) * dt,      // течение понемногу сносит
       T = this.deck, ok = (x, z) => T ? Math.abs(x - T.x) < 1.15 && Math.abs(z - T.z) < 1.15 : Math.hypot(x, z) < LIMIT && (depthAt(x, z) > 1.2 || slope(x, z) < 0.4 || height(x, z) <= this.pos.y + 0.02);
    if (ok(nx, nz)) { this.pos.x = nx; this.pos.z = nz; } else if (ok(nx, this.pos.z)) this.pos.x = nx; else if (ok(this.pos.x, nz)) this.pos.z = nz;
    if (!T) this.trunks.push(this.pos, 0.32);
    const g = T ? T.y : this.swim ? top + Math.sin(this.swayT * 1.7) * 0.045 : height(this.pos.x, this.pos.z);
    if (this.ground && !this.swim && I.take('jump') && this.health > 0) { this.vy = 4.6; this.ground = false; } I.edge.delete('jump');
    if (!this.ground) { this.vy -= 13 * dt; this.pos.y += this.vy * dt; if (this.pos.y <= g) { this.pos.y = g; this.ground = true; this.kick = Math.max(this.kick, 0.25); } } else if (g < this.pos.y - 0.7) { this.ground = false; this.vy = 0; } else this.pos.y += (g - this.pos.y) * Math.min(1, dt * (this.swim ? 5 : 18));
    const v = Math.hypot(this.vx, this.vz); this.speed = v; this.loud = Math.max(this.loud - dt, v > 4.5 ? 0.5 : 0);
    this.stepD += v * dt; if (this.swim) { if (this.stepD > 1.9) { this.stepD = 0; this.sound.splash(0.16); } } else if (this.ground && this.stepD > (run ? 2.3 : 1.65)) { this.stepD = 0; this.stepped = run ? 1 : this.crouch ? 0.3 : 0.65; if (wade > 0.05) this.sound.splashStep?.(); else this.sound.leaves(this.crouch ? 0.03 : run ? 0.17 : 0.09); }
    // оружие
    this.timer -= dt; if (this.state === 'cycle' && this.timer <= 0) this.state = 'ready';
    if (this.state === 'reload' && this.timer <= 0) { if (this.ammo < 5 && this.reserve > 0) { this.ammo++; this.reserve--; this.sound.reloadRound(0); this.timer = 0.42; } else { this.state = 'ready'; this.sound.bolt(); } }
    if (I.take('reload')) this.reload();
    const aim = this.armed && I.aim && this.state !== 'reload' && this.health > 0; this.aimT += ((aim ? 1 : 0) - this.aimT) * Math.min(1, dt * 9); this.kick = Math.max(0, this.kick - dt * 3.6); this.shake = Math.max(0, this.shake - dt * 2.5); this.flashT -= dt; this.flash.visible = this.flashT > 0;
    const scoped = this.aimT > 0.86, fov = this.zoom && this.health > 0 ? this.zoom : scoped ? this.w.fov : THREE.MathUtils.lerp(70, 48, this.aimT); if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } this.scoped = scoped;
    this.bob += v * dt * 1.75; this.swayT += dt;
    this.eye += ((this.health <= 0 && !this.swim ? 0.35 : this.crouch ? 1.1 : 1.86) - this.eye) * Math.min(1, dt * 8);
    const b = this.swim ? 0 : Math.min(1, v / 3) * (this.ground ? 1 : 0), sw = scoped ? (this.crouch ? 0.0009 : 0.0021) : 0;
    this.camera.position.set(this.pos.x, this.pos.y + this.eye + Math.abs(Math.sin(this.bob)) * 0.045 * b, this.pos.z);
    this.camera.rotation.set(this.pitch + this.kick * 0.03 + Math.sin(this.swayT * 1.3) * sw + Math.sin(this.swayT * 47) * this.shake * 0.02, this.yaw + Math.sin(this.swayT * 0.83) * sw, Math.cos(this.bob) * 0.006 * b + this.shake * 0.06 + (this.health <= 0 ? 0.5 : 0), 'YXZ');
    this.gx = (this.gx || 0) + (THREE.MathUtils.clamp(-lx * 0.0011, -0.05, 0.05) - (this.gx || 0)) * Math.min(1, dt * 10);
    const q = this.aimT * this.aimT * (3 - 2 * this.aimT), L = THREE.MathUtils.lerp, cyc = this.state === 'cycle' && this.timer < 0.85 ? Math.sin(Math.min(1, (0.85 - this.timer) / 0.7) * Math.PI) : 0, rl = this.rl = (this.rl || 0) + ((this.state === 'reload' ? 1 : 0) - (this.rl || 0)) * Math.min(1, dt * 8), rn = this.rn = (this.rn || 0) + ((run && moving ? 1 : 0) - (this.rn || 0)) * Math.min(1, dt * 7);
    this.gun.position.set(L(0.165, 0, q) + Math.cos(this.bob) * 0.009 * b * (1 - q) + this.gx, L(-0.155, -0.083, q) - Math.abs(Math.sin(this.bob)) * 0.01 * b - this.kick * 0.012 - rl * 0.05 - rn * 0.03, L(-0.42, -0.26, q) + this.kick * 0.09);
    this.gun.rotation.set(this.kick * 0.16 - rl * 0.2 - rn * 0.18 - cyc * 0.04, L(0.03, 0, q) + this.gx * 1.6 + rn * 0.5, cyc * 0.16 + rl * 0.5 + rn * 0.15);
    this.gun.visible = this.armed && !scoped && this.health > 0; for (const o of this.bolt || []) o.position.x = this.boltX - Math.max(cyc, rl) * 0.085;
    // гребки: руки сходятся впереди и расходятся в стороны
    this.arms.visible = this.swim && this.health > 0; if (this.swim) { this.stroke = (this.stroke || 0) + dt * (0.9 + v * 0.75); const t = (this.stroke / 2) % 1, out = t < 0.6 ? Math.sin((t / 0.6) * Math.PI * 0.5) : Math.cos(((t - 0.6) / 0.4) * Math.PI * 0.5), low = Math.sin(t * Math.PI); this.arms.children.forEach((a, i) => { const s = i ? -1 : 1; a.position.set(s * (0.13 + out * 0.1), -0.25 - low * 0.04, -0.24 - (1 - out) * 0.2); a.rotation.set(0.06 - low * 0.1, -s * (out * 0.75 - 0.16), s * out * 0.35); }); }
    this.sound.at(this.pos);
  }
}
