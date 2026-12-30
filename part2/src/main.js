import * as THREE from 'three/webgpu';
import { texture, vec2, pass, vec3, vec4, uv, mix, smoothstep, dot, Fn, uniform, renderOutput, float } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { Screen, TIERS, SUN, SUN_COLOR, U, makeSky, makeShafts, fogNode } from './gfx.js';
import { makeTerrain, makeWater } from './terrain.js';
import { Forest, uPlayer, uStir, uTrail, uBeast } from './plants.js';
import { makeProps } from './props.js';
import { Beast, KINDS } from './beasts.js';
import { Env } from './env.js';
import { makeCamp } from './camp.js';
import { Jeep, CARS } from './jeep.js';
import { Kit, Phone, Vision, Avatar } from './kit.js';
import { Online, createRoom } from './net.js';
import { Hunter, Input, JungleSound, isTouch } from './hunter.js';
import { height, START, riverX, riverDist, riverHalf, rng, FALL_Z, TEMPLE, CAMPS, TOWERS, LIMIT, waterAt } from './world.js';

const $ = (s) => document.querySelector(s), Q = new URLSearchParams(location.search), KEY = 'hf2_settings';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} };
const next = () => new Promise((r) => setTimeout(r, 0));

const VIEW = window.__view = { cam: [START.x + 2, START.z + 9], h: 1.5, man: [START.x, START.z], yaw: 0.4, at: [START.x - 4, START.z - 10], up: 1.4 };
class Game {
  async init(progress) {
    const key = Q.get('q') || saved.q || 'auto', tier = this.tier = { ...TIERS[key in TIERS ? key : isTouch ? 'phone' : 'high'] };
    const R = this.renderer = new THREE.WebGPURenderer({ canvas: $('#game'), antialias: !tier.post, powerPreference: 'high-performance', forceWebGL: Q.has('webgl') });
    progress(0.05, 'Видеокарта…'); await R.init();
    this.api = R.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL';
    this.basePR = Math.min(devicePixelRatio, tier.pr); this.scale = 1; R.setPixelRatio(this.basePR); R.setSize(innerWidth, innerHeight);
    R.toneMapping = tier.post ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping; R.toneMappingExposure = tier.post ? 1.42 : 0.92; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
    const S = this.scene = new THREE.Scene(), cam = this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 1200); cam.rotation.order = 'YXZ'; S.add(cam); S.fogNode = fogNode();
    const sun = this.sun = new THREE.DirectionalLight(SUN_COLOR, 5.2); sun.castShadow = true; sun.shadow.mapSize.setScalar(tier.shadow); const c = sun.shadow.camera, r = tier.shadowR; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 190; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; sun.shadow.autoUpdate = false;
    // мягкая тень за 4 выборки вместо 17 (каждая уже сглажена видеокартой)
    sun.shadow.filterNode = Fn(({ depthTexture, shadowCoord }) => { const o = 0.85 / tier.shadow, s = (x, y) => texture(depthTexture, shadowCoord.xy.add(vec2(x * o, y * o))).compare(shadowCoord.z); return s(-0.6, -1.2).add(s(1.2, -0.6)).add(s(0.6, 1.2)).add(s(-1.2, 0.6)).mul(0.25); }); S.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(new THREE.Color(0.62, 0.80, 0.86), new THREE.Color(0.15, 0.17, 0.07), 1.45); S.add(hemi); this.env = new Env(S, R, sun, hemi, tier); this.env.set(Q.get('t') || saved.t || 'sunset', Q.get('w') || saved.w || 'clear');
    progress(0.2, 'Выращиваем джунгли…'); await next();
    this.forest = new Forest(tier, this.api === 'WebGPU'); S.add(this.forest);
    progress(0.5, 'Храм и камни…'); await next(); S.add(this.props = makeProps(tier, this.forest.trunks));
    progress(0.6, 'Земля и река…'); await next(); this.terrain = makeTerrain(tier, this.forest); this.water = makeWater(); S.add(this.terrain, this.water, makeSky()); this.camp = makeCamp(S, tier, this.forest.trunks);
    const rr = rng(3), pts = []; for (let i = 0; i < 400 && pts.length < 26; i++) { const x = START.x + (rr() - 0.5) * 150, z = START.z - 20 + (rr() - 0.5) * 150; if (riverDist(x, z) > 9 || rr() < 0.3) pts.push({ x, z, y: height(x, z), w: 1.2 + rr() * 2.4, h: 17 + rr() * 9, a: rr() * 3 }); } this.shafts = makeShafts(pts); S.add(this.shafts);
    progress(0.75, 'Звери просыпаются…'); await next();
    this.input = new Input($('#game')); this.sound = new JungleSound(); this.hunter = new Hunter(cam, this.input, this.sound, this.forest.trunks);
    this.touch = isTouch; this.kit = new Kit(this); this.phone = new Phone(); this.cars = Object.values(CARS).map((c) => new Jeep(S, this.forest.trunks, this.sound, c)); this.jeep = this.cars[0]; this.avatars = {}; this.hunter.onRifle = (m) => Object.values(this.avatars).forEach((a) => a.arm(m)); this.setWho(saved.who); this.tp = !!saved.tp; this.ride = false; this.lk = { yaw: 0, pitch: 0 }; this.trail = 0; this.trailD = 0;
    const lamp = this.lamp = new THREE.SpotLight(new THREE.Color(1, 0.93, 0.8), 0, 55, 0.42, 0.6, 1.5); lamp.position.set(0.05, 0.05, -1.25); lamp.target.position.set(0, -0.05, -6); cam.add(lamp, lamp.target);
    // стада: олени с самками, семьи кабанов, буйволы; хищники по одному
    this.beasts = []; const few = !tier.post, herd = (l) => { const a = l.map((k) => new Beast(S, k, this.beasts.length * 7 + 5 + l.length)); a.forEach((b) => { b.group = a; b.herd = this.herds || 0; this.beasts.push(b); }); this.herds = (this.herds || 0) + 1; this.place(a); };
    const D = ['stag', 'doe', 'doe', 'doe'], W = ['boar', 'boar', 'boar'], X = ['buffalo', 'buffalo', 'buffalo'];
    for (const l of [['tiger'], ['leopard'], ['panther'], D, D, D, W, W, X, ...(few ? [] : [['tiger'], ['leopard'], ['leopard'], ['panther'], D, D, D, [...W, 'boar'], W, [...X, 'buffalo']])]) { herd(l); await next(); }
    this.kills = 0; this.score = 0; this.frameN = 0; this.fps = { n: 0, t: 0, low: 0, good: 0, v: 0 };
    const p = pass(S, cam, { samples: tier.msaa }), col = p.getTextureNode('output'); this.vision = new Vision(R, col);
    if (tier.post) {
      const b = bloom(col, 0.32, 0.55, 0.92); b.setResolutionScale?.(0.5); this.scenePass = p;
      this.post = new Screen(R, Fn(() => {
        const o = renderOutput(vec4(col.rgb.add(b.rgb), 1)).rgb, l = dot(o, vec3(0.2126, 0.7152, 0.0722)), d = uv().sub(0.5).length();
        const g = mix(vec3(l), o, 1.3).mul(mix(vec3(0.93, 1.0, 1.0), vec3(1.05, 1.0, 0.93), smoothstep(0.15, 0.7, l)));
        return vec4(g.sub(0.5).mul(1.16).add(0.49).mul(smoothstep(1.0, 0.3, d).mul(0.3).add(0.7)), 1);
      })());
    }
    this.hunter.update(0.016); this.follow(true); { const p = this.hunter.pos; while (this.forest.stream(p, performance.now() + 60)) await next(); progress(0.84, 'Прокладываем тропы…'); while (this.terrain.stream(p, performance.now() + 60)) await next(); this.props.update(p); } this.forest.update(cam, true); this.terrain.update(cam.position);
    progress(0.88, 'Шейдеры…'); await next(); this.draw(); await R.backend.device?.queue.onSubmittedWorkDone(); this.draw();
    addEventListener('resize', () => this.resize()); progress(1, 'Готово');
  }
  // кто охотится: 'm' — охотник, 'f' — охотница. Вторую фигуру грузим, только когда её выбрали
  setWho(w) {
    w = w === 'f' ? 'f' : 'm'; if (this.avatar?.who === w) return this.avatar.loaded; const old = this.avatar, a = (this.avatars[w] ||= new Avatar(this.scene, !this.tier.post, w)); this.avatar = a; this.hunter.girl.value = w === 'f' ? 1 : 0; if (this.hunter.rifleModel) a.arm(this.hunter.rifleModel);
    if (old) { old.root.visible = false; a.loaded.then(() => { if (this.avatar === a && this.stand && !this.live) for (let i = 0; i < 20; i++) a.update(0.05, this.stand, true); }); } return a.loaded;
  }
  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(innerWidth, innerHeight); this.forest.update(this.camera, true); }
  // стада живут вокруг охотника: ушли далеко — появляются новые там, куда он идёт, но не на глазах
  place(list) {
    const p = this.hunter.pos, far = this.placed ? 60 : 32, f = this.camera.getWorldDirection(new THREE.Vector3());
    for (let i = 0; i < 400; i++) { const a = Math.random() * 6.283, d = far + Math.random() * (132 - far), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; if (!list[0].free(x, z) || Math.hypot(x - TEMPLE.x, z - TEMPLE.z) < 12 || CAMPS.some((c) => Math.hypot(x - c.x, z - c.z) < 26)) continue;
      if (this.placed && i < 250 && (Math.cos(a) * f.x + Math.sin(a) * f.z) > 0.5) continue; if (i < 200 && this.beasts.some((b) => !list.includes(b) && Math.hypot(b.pos.x - x, b.pos.z - z) < (list[0].K.hunter && b.K.hunter ? 60 : 28))) continue;
      for (const b of list) { let q = [x, z]; for (let k = 0; k < 20; k++) { const u = x + (Math.random() - 0.5) * 11, v = z + (Math.random() - 0.5) * 11; if (b.free(u, v)) { q = [u, v]; break; } } b.spawn(...q); } return; }
    list.forEach((b, i) => b.spawn(p.x + 90, p.z + 60 + i * 2));
  }
  // тень следует за охотником рывками и пересчитывается не каждый кадр
  follow(force) {
    const every = this.tier.shadowEvery ||= this.tier.post ? 3 : 5; if (!force && this.frameN % every) return;
    const p = this.camera.position, s = (this.tier.shadowR * 2) / this.tier.shadow, d = this.camera.getWorldDirection(this._fd ||= new THREE.Vector3()), k = this.tier.shadowR * 0.5;
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), THREE.Object3D.DEFAULT_UP)), t = new THREE.Vector3(p.x + d.x * k, p.y - 1, p.z + d.z * k).applyQuaternion(q.clone().invert());
    t.x = Math.round(t.x / s) * s; t.y = Math.round(t.y / s) * s; t.applyQuaternion(q); this.sun.target.position.copy(t); this.sun.position.copy(t).addScaledVector(SUN, 95); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld(); this.sun.shadow.needsUpdate = true;
  }
  draw() { if (this.special) this.vision.post.render(); else if (this.post) this.post.render(); else this.renderer.render(this.scene, this.camera); }
  msg(t, bad) { const e = document.createElement('div'); e.innerHTML = t; if (bad) e.className = 'bad'; $('#msgs').append(e); setTimeout(() => e.remove(), 4200); }
  // свои звери и те, которых ведут друзья
  all() { return this.net?.far.length ? this.beasts.concat(this.net.far) : this.beasts; }
  step(dt) {
    const h = this.hunter, I = this.input, kit = this.kit, tr = this.forest.trunks; this.placed = true; this.net?.update(dt);
    if (I.take('inv')) kit.show(!kit.open); if (I.take('view')) { this.tp = !this.tp; saved.tp = this.tp; store(); } if (I.take('use')) this.use();
    const binoc = kit.slot === 'binoc' && !this.ride; h.armed = kit.armed && !this.ride && !h.swim; h.zoom = binoc ? 9 : kit.slot === 'thermal' && I.aim && !this.ride ? 24 : 0;
    if (this.ride) this.drive(dt); else { h.update(dt); if (!this.net) for (const c of this.cars) c.update(dt, { x: 0, y: 0 }); }
    if (this.ride) I.take('fire');
    if (I.take('fire') && h.health > 0) { const s = h.shoot(); if (s) this.fire(s); }
    // трава: упругий рывок на каждый шаг и след позади
    uPlayer.value.copy(h.pos).y += 0.4; if (h.stepped) { uStir.value = Math.max(uStir.value, h.stepped); h.stepped = 0; } uStir.value *= Math.exp(-dt * 3.2);
    for (const q of uTrail) q.value.w *= Math.exp(-dt * 0.9); this.lt ||= h.pos.clone(); if (this.lt.distanceTo(h.pos) > 1.1) { this.lt.copy(h.pos); uTrail[this.trail = (this.trail + 1) % 4].value.set(h.pos.x, h.pos.y + 0.3, h.pos.z, 1); }
    this.animals(dt); this.voices(dt); U.swim.value.set(h.pos.x, h.pos.z, h.swim ? Math.min(1, h.speed / 2) : 0, h.swim ? 1 : 0);
    const tp = this.tp && !this.ride && h.aimT < 0.3 && !h.zoom; if (tp) { const c = this.camera, d = c.getWorldDirection(new THREE.Vector3()).negate(), o = c.position.clone(); o.x += Math.cos(h.yaw) * 0.45; o.z -= Math.sin(h.yaw) * 0.45; d.y += h.swim ? 0.38 : 0.12; d.normalize(); c.position.copy(o).addScaledVector(d, Math.max(0.6, Math.min(2.9, tr.ray(o, d, 3.3) - 0.3))); c.position.y = Math.max(c.position.y, waterAt(c.position.x, c.position.z) + 0.45, height(c.position.x, c.position.z) + 0.3); h.arms.visible = false; h.gun.visible = false; } this.avatar.update(dt, h, tp);
    this.lamp.intensity = kit.light ? 90 : 0; this.env.update(dt, this.sound, h.pos); if (!(this.frameN % 40)) this.moveShafts(); this.shafts.align(); this.shafts.visible = this.env.night < 0.5; this.camp.update(performance.now() / 1000, this.env.rain, this.env.night, h.pos);
    if (CAMPS.some((c) => Math.hypot(h.pos.x - c.x, h.pos.z - c.z) < 5) && !this.ride) { const w = h.weapons; if (kit.med < 3 || w.rifle.reserve < 40 || w.sniper.reserve < 20) { kit.med = 3; w.rifle.reserve = 40; w.sniper.reserve = 20; this.msg('Лагерь: патроны и аптечки пополнены'); } }
    this.phone.update(dt, kit.slot === 'phone' && !kit.open, this);
    const th = kit.slot === 'thermal' && !this.ride, nv = !th && kit.slot === 'sniper' && h.scoped && this.env.night > 0.35; this.special = th || nv; U.hot.value = th ? 1 : 0; this.vision.mode.value = nv ? 1 : 0; this.binoc = binoc; if (binoc && !(this.frameN % 8)) this.probe();
  }
  animals(dt) {
    const h = this.hunter, cam = this.camera, f = cam.getWorldDirection(new THREE.Vector3()), pl = { pos: h.pos, health: h.health, loud: h.loud > 0 || (this.ride && Math.abs(this.jeep.speed) > 3), crouch: h.crouch && !this.ride, safe: !!h.deck || this.ride || h.swim || (this.calm = (this.calm ?? 60) - dt) > 0 }, net = this.net, who = net?.ok && net.players.size ? net.targets(pl) : null; this.noisy = pl.loud; this.hidden = pl.safe;
    const on = { roar: (d, b, mute) => { b.K.hunter ? this.sound.roar(d) : this.sound.grunt(d); if (!mute) this.msg(`${b.K.name} атакует!`, true); }, bite: (n, b) => this.bitten(n, b.K) };
    let ch = 0; for (const b of this.beasts) if (b.state === 'charge') ch++; const near = [];
    this.beasts.forEach((b, i) => {
      if (net && b === b.group[0] && (this.frameN + i) % 60 === 0) this.share(b.group, b.herd); if (b.bench) { b.root.visible = false; return; }
      const d = b.pos.distanceTo(h.pos), cx = b.pos.x - cam.position.x, cz = b.pos.z - cam.position.z, front = cx * f.x + cz * f.z > -3 || d < 18; b.root.visible = d < this.tier.far * 0.75 && front && (d < 20 || this.seen(b)); b.detail(d < (this.camera.fov < 30 ? 120 : 34)); b.mesh.castShadow = d < 45;
      // дальние и невидимые звери думают реже
      b.acc = (b.acc || 0) + dt; const every = d > 85 || !front ? 6 : d > 45 ? 2 : 1; if ((this.frameN + i) % every === 0) { let fear = null; if (!b.K.hunter) for (const q of this.beasts) if (q.K.hunter && q.state !== 'dead' && q.pos.distanceTo(b.pos) < 14) fear = q.pos; let tg = pl, re = on; if (who) { let m = d + (pl.safe ? 60 : 0); for (const q of who) { const e = q === pl ? m : q.pos.distanceTo(b.pos) + (q.safe ? 60 : 0); if (e < m) { m = e; tg = q; } } if (tg !== pl) { const k = Object.keys(KINDS).indexOf(b.kind); re = { roar: (e) => { on.roar.call(null, d, b, true); net.send({ t: 'warn', to: tg.id, k, d: e }); }, bite: (n) => net.send({ t: 'bite', to: tg.id, dmg: n, k }) }; } }
        b.update(Math.min(0.12, b.acc), tg, this.forest.trunks, re, { charging: ch, herd: b.group.find((q) => q.state !== 'dead'), fear }); b.acc = 0; }
      if (d < 25) near.push([d, b]);
      if (b.state === 'dead' && b.dead > 18 && d > 25 && !net?.close(b.pos, 25)) this.place([b]); else if (b === b.group[0] && d > 145 && b.group.every((q) => q.pos.distanceTo(h.pos) > 120 && !net?.close(q.pos, 90))) this.place(b.group);
    });
    if (net) for (const b of net.far) { const d = b.pos.distanceTo(h.pos); if (d < 25) near.push([d, b]); }
    near.sort((a, b) => a[0] - b[0]); for (let i = 0; i < 2; i++) { const q = uBeast[i].value, b = i === 0 && Math.abs(this.jeep.speed) > 0.5 ? this.jeep : near[i]?.[1]; if (b) q.set(b.pos.x, b.pos.y + 0.6, b.pos.z, 1); else q.w = 0; }
    if (h.health > 0 && h.health < 100 && !ch) h.health = Math.min(100, h.health + dt * 1.6);
  }
  bitten(n, K) { const h = this.hunter; h.hurt(n); K.hunter ? this.sound.roar(2) : this.sound.grunt(2); $('#hurt').classList.add('on'); setTimeout(() => $('#hurt').classList.remove('on'), 260); if (h.health <= 0) this.lost({ K }); }
  // онлайн: лишнее стадо уходит на отдых, пока друзья рядом; возвращается, когда разошлись
  share(g, i) { const mine = this.net.mine(i), away = (q) => q.pos.distanceTo(this.hunter.pos) > 70 && !this.net.close(q.pos, 70); if (!mine && !g[0].bench && g.every((q) => away(q) && q.state !== 'charge')) g.forEach((q) => { q.bench = true; }); else if (mine && g[0].bench) { g.forEach((q) => { q.bench = false; }); this.place(g); } }
  seen(b) { const s = this._s ||= new THREE.Sphere(), F = this._fr ||= new THREE.Frustum(); if (this._fn !== this.frameN) { this._fn = this.frameN; const c = this.camera; c.updateMatrixWorld(); F.setFromProjectionMatrix((this._m ||= new THREE.Matrix4()).multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); } s.center.copy(b.pos).y += 1; s.radius = 3.2; return F.intersectsSphere(s); }
  // лес живой: звери подают голос, по звуку можно понять, кто рядом
  voices(dt) { if ((this.vt = (this.vt ?? 5) - dt) > 0) return; this.vt = 3.5 + Math.random() * 6; const near = this.all().filter((b) => !b.bench && b.state === 'wander' && b.pos.distanceTo(this.hunter.pos) < 110), b = near[Math.floor(Math.random() * near.length)]; if (!b) return; const d = b.pos.distanceTo(this.hunter.pos); if (b.K.hunter) { if (Math.random() < 0.35) this.sound.roar(d * 1.8 + 25); } else if (b.K.key === 'deer') this.sound.call(d); else this.sound.grunt(d * (b.kind === 'buffalo' ? 0.8 : 1.4) + 8); }
  moveShafts() { const p = this.hunter.pos; let n = 0; for (const [, q] of this.shafts.list) if (Math.hypot(q.x - p.x, q.z - p.z) > 105) { const a = Math.random() * 6.283, d = 55 + Math.random() * 45; q.x = p.x + Math.cos(a) * d; q.z = p.z + Math.sin(a) * d; q.y = height(q.x, q.z); n++; } if (n) this.shafts.align(true); }
  // F: сесть в джип, подняться на вышку
  spot() { const h = this.hunter, d = (q) => Math.hypot(h.pos.x - q.x, h.pos.z - q.z); if (this.ride) return 'exit'; if (h.deck) return 'down'; if (h.swim) return null; const car = this.cars.find((c) => c.ready && d(c.pos) < 3.6 && (!this.net || c.seats?.includes(0))); if (car) { this.jeep = car; return car.seats?.[0] ? 'near' : 'jeep'; } this.tower = TOWERS.find((t) => d(t) < 3.8); if (this.tower) return 'up'; return null; }
  use() {
    const h = this.hunter, s = this.spot(), TOWER = this.tower; if (!s || h.health <= 0) return;
    if (s === 'jeep' || s === 'near') { if (this.net) this.net.send({ t: 'enter', c: this.cars.indexOf(this.jeep), s: this.jeep.pack() }); else this.board(this.jeep, 0); }
    else if (s === 'exit') this.alight();
    else if (s === 'up') { h.deck = { x: TOWER.x, y: TOWER.top, z: TOWER.z }; h.pos.set(TOWER.x - 0.4, TOWER.top, TOWER.z + 0.3); h.vy = 0; h.ground = true; this.msg('На вышке хищники вас не достанут'); }
    else { h.deck = null; h.pos.set(TOWER.x - 3.1, height(TOWER.x - 3.1, TOWER.z + 0.85), TOWER.z + 0.85); h.vy = 0; }
  }
  board(car, seat) { const h = this.hunter; this.jeep = car; this.ride = true; this.pass = seat > 0; if (!this.pass) car.enter(); this.lk.yaw = this.lk.pitch = 0; h.gun.visible = false; h.crouch = false; h.deck = null; }
  alight(tell = true) {
    if (!this.ride) return; const h = this.hunter, J = this.jeep, a = J.heading, k = this.pass ? -1.9 : 1.9; this.ride = false; if (!this.pass) { J.leave(); J.speed *= this.net ? 0 : 0.3; } if (this.net) { if (!this.pass) J.net = J.pack(); if (tell) this.net.send({ t: 'exit', ...(this.pass ? {} : { s: J.net }) }); } this.pass = false;
    h.pos.set(J.pos.x + Math.cos(a) * k, 0, J.pos.z - Math.sin(a) * k); h.pos.y = height(h.pos.x, h.pos.z); h.yaw = a + Math.PI; h.vx = h.vz = 0;
  }
  drive(dt) {
    const h = this.hunter, I = this.input, J = this.jeep, l = this.lk; l.yaw -= I.dx * 0.002; l.pitch = THREE.MathUtils.clamp(l.pitch - I.dy * 0.002, -0.7, 0.5); if (!I.dx && Math.abs(J.speed) > 2) l.yaw *= Math.exp(-dt * 1.2); I.dx = I.dy = 0; I.edge.delete('jump'); I.edge.delete('crouch');
    const hit = this.pass ? 0 : J.update(dt, I.move()); if (hit > 9) { h.hurt(Math.min(20, hit)); if (h.health <= 0) this.lost(null); }
    h.pos.copy(J.pos); h.speed = Math.abs(J.speed); h.loud = 0; h.aimT = 0; h.scoped = false; h.gun.visible = false; h.shake = 0; const c = this.camera; if (c.fov !== 70) { c.fov = 70; c.updateProjectionMatrix(); } J.view(c, l, this.tp, dt, this.pass ? 1 : 0); this.sound.at(h.pos);
  }
  probe() {
    const o = this.camera.position, d = this.camera.getWorldDirection(new THREE.Vector3()), w = this.forest.trunks.ray(o, d, 400); let n = '', t = w; for (const b of this.all()) { if (b.bench || b.state === 'dead') continue; const v = b.pos.clone(); v.y += b.K.H * b.K.scale; v.sub(o); const k = v.dot(d); if (k > 0 && k < t && v.addScaledVector(d, -k).length() < 0.9) { t = k; n = b.K.name; } }
    $('#range').textContent = (n ? n + ' · ' : '') + (t < 399 ? Math.round(t) + ' м' : 'далеко');
  }
  fire({ o, d }) {
    const wall = this.forest.trunks.ray(o, d, 260), h = this.hunter; let hit = null, B = null; const net = this.net; net?.send({ t: 'shot', o: [o.x, o.y, o.z], deck: !!h.deck });
    for (const b of this.all()) { if (b.bench) continue; const q = b.hit(o, d); if (q && q.t < wall && (!hit || q.t < hit.t)) { hit = q; B = b; } }
    if (hit) {
      hit.dmg *= h.w.power; this.sound.hit(); $('#x').classList.add('hit'); setTimeout(() => $('#x').classList.remove('hit'), 180);
      if (B.net && net) { B.flinch = 1; net.send({ t: 'hit', to: B.owner, b: B.idx, dmg: hit.dmg, dist: hit.t, part: hit.part }); this.msg(`${B.K.name}: попадание ${hit.part}`, true); }
      else if (B.damage(hit, h)) { if (net?.ok) { net.kill(B, net.id, hit); this.alarm(h.pos, h.deck, B); return; } const pts = B.K.score + Math.round(hit.t) * 3 + (hit.dmg > 900 ? 100 : 0); this.kills++; this.score += pts; this.kit.trophies[B.K.name] = (this.kit.trophies[B.K.name] || 0) + 1; this.msg(`${B.K.name}: точно ${hit.part}, ${Math.round(hit.t)} м <b>+${pts}</b>`); } else this.msg(`${B.K.name}: попадание ${hit.part}`, true);
    }
    this.alarm(h.pos, h.deck, B);
  }
  // выстрел: пугливые бегут, хищники идут на звук
  alarm(p, deck, B) { for (const b of this.beasts) { if (b === B || b.bench || b.state !== 'wander') continue; const q = Math.hypot(b.pos.x - p.x, b.pos.z - p.z); if (!b.K.hunter && q < 85) { b.state = 'flee'; b.t = 6; } else if (b.K.hunter && q < 40 && !deck) { b.state = 'stalk'; b.t = 25; } } }
  lost(b) { if (this.dying) return; this.dying = true; this.msg(`${b ? b.K.name + ' оказался сильнее' : 'Авария'}. Возвращаемся в лагерь…`.replace('пантера оказался', 'пантера оказалась'), true); setTimeout(() => { this.dying = false; const h = this.hunter; if (this.ride) { this.alight(); this.jeep.speed = 0; } h.health = 100; h.deck = null; { let c = CAMPS[0]; for (const q of CAMPS) if (Math.hypot(q.x - h.pos.x, q.z - h.pos.z) < Math.hypot(c.x - h.pos.x, c.z - h.pos.z)) c = q; h.pos.set(c.x - 3, height(c.x - 3, c.z + 4), c.z + 4); } this.calm = 20; h.crouch = false; for (const q of this.beasts) if (q.state === 'charge' || q.pos.distanceTo(h.pos) < 35) this.place([q]); }, 3500); }
  // чёткость сама подстраивается: просели кадры — чуть ниже, есть запас — обратно
  adapt(dt) {
    const f = this.fps; f.n++; f.t += dt; if (f.t < 1) return; f.v = f.n / f.t; f.n = f.t = 0; f.peak = Math.max(f.peak || 60, Math.min(120, f.v));
    if (document.hidden) return; const goal = Math.min(100, f.peak) * 0.93;
    if (f.v < goal) { f.good = 0; if (++f.low >= 2 && f.tries >= 2 && f.v < f.was * 1.08) { this.scale = f.from; f.tries = 0; f.low = -60; this.renderer.setPixelRatio(this.basePR * this.scale); }    // чёткость ни при чём (браузер сам держит 30) — вернуть
      else if (f.low >= 2 && this.scale > 0.6) { if (!f.tries) { f.from = this.scale; f.was = f.v; f.tries = 0; } f.tries++; this.scale = Math.max(0.6, this.scale - 0.1); f.low = 0; f.hold = 12; this.renderer.setPixelRatio(this.basePR * this.scale); } } else { f.low = 0; f.tries = 0; f.hold = (f.hold || 0) - 1; if (f.hold < 0 && ++f.good > 8 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.1); f.good = 0; f.hold = 20; this.renderer.setPixelRatio(this.basePR * this.scale); } }
  }
  hud() {
    const h = this.hunter, s = (e, v) => { const q = (this._h ||= {}); if (q[e] !== v) { q[e] = v; $(e).textContent = v; } };
    s('#ammo', `${h.ammo} / ${h.reserve}`); s('#score', `Добыча ${this.kills} · Очки ${this.score}`); s('#fps', `${Math.round(this.fps.v)} FPS · ${this.api} · ${Math.round(this.scale * 100)}%`); $('#hp').style.width = h.health + '%'; $('#x').style.opacity = h.aimT > 0.3 || this.ride || this.binoc ? 0 : 1; $('#ammo').style.opacity = h.armed ? 1 : 0; $('#binoc').style.display = this.binoc ? 'block' : 'none'; $('#hud').classList.toggle('bin', !!this.binoc); const sp = this.spot(); s('#hint', sp ? (isTouch ? 'Рука: ' : 'F: ') + { exit: 'выйти из машины', down: 'спуститься', jeep: 'сесть за руль', near: 'сесть рядом', up: 'подняться на вышку' }[sp] : ''); $('#scope').style.display = h.scoped ? 'block' : 'none';
  }
  frame(now) {
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; if (this.paused && !this.net) return;
    this.frameN++; this.step(dt); this.follow(); { const p = this.hunter.pos, t = performance.now(); if (!this.forest.stream(p, t + 1.6) || this.frameN % 3 === 0) this.terrain.stream(p, performance.now() + 1.6); if (this.frameN % 15 === 0) this.props.update(p); } this.forest.update(this.camera); this.terrain.update(this.camera.position); this.water.update(now / 1000); this.draw(); this.adapt(dt); this.hud();
  }
  // вход: за меню живые джунгли, охотник стоит у костра, камера чуть дышит
  menu() {
    this.beasts.forEach((b) => { b.root.visible = false; }); this.hunter.gun.visible = false; this.hunter.arms.visible = false;
    const v = VIEW, y = height(v.man[0], v.man[1]); this.stand = { pos: new THREE.Vector3(v.man[0], y, v.man[1]), yaw: v.yaw, speed: 0, health: 100 };
    const c = this.camera; this.mt = 0; for (let i = 0; i < 20; i++) this.avatar.update(0.05, this.stand, true); this.look(0); this.forest.update(c, true); this.follow(true);
    this.renderer.setAnimationLoop((t) => this.idle(t || performance.now()));
  }
  look(dt) {
    const v = VIEW, c = this.camera, calm = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 1; this.mt += dt * calm; const s = Math.sin(this.mt * 0.13), u = Math.sin(this.mt * 0.21);
    c.position.set(v.cam[0] + s * 0.5, height(v.cam[0], v.cam[1]) + v.h + u * 0.07, v.cam[1]); const tall = innerWidth < innerHeight, fov = tall ? 66 : 48; if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); } c.lookAt((tall ? v.man[0] : v.at[0]) + s * 0.2, height(v.man[0], v.man[1]) + (tall ? 0.6 : v.up), tall ? v.man[1] : v.at[1]); c.updateMatrixWorld();
  }
  idle(now) {
    if (now - (this.last || 0) < 30) return;       // меню живёт на 30 кадрах, чтобы ничего не грелось
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; this.frameN++; this.look(dt); this.avatar.update(dt, this.stand, true);
    this.env.update(dt, null, this.stand.pos); this.shafts.align(); this.shafts.visible = this.env.night < 0.5; this.camp.update(now / 1000, this.env.rain, this.env.night, this.stand.pos);
    this.follow(); this.forest.update(this.camera); this.terrain.update(this.camera.position); this.water.update(now / 1000); this.draw();
  }
  start() { if (this.net) { const n = this.net; this.env.set(n.time, n.weather); this.env.sync(n.now()); this.env.clock = () => n.now(); } this.live = true; this.env._rs = -1; this.camera.fov = 70; this.camera.updateProjectionMatrix(); this.hunter.update(0.016); this.forest.update(this.camera, true); this.follow(true); document.body.classList.toggle('touch', isTouch); this.input.on = true; this.last = 0; this.renderer.setAnimationLoop((t) => this.frame(t || performance.now())); if (!isTouch) this.input.lock($('#game')); }
  pause(v) { this.paused = v; $('#invite').hidden = !this.net; this.input.on = !v; this.last = 0; $('#pause').hidden = !v; if (!v && !isTouch) this.input.lock($('#game')); }
}

const MOOD = { dawn: 'Туман ещё лежит на реке. Олени выходят к воде.', day: 'Солнце высоко. Видно далеко, и тебя тоже.', sunset: 'Солнце садится за водопад. Тигры просыпаются.', night: 'Темно. Слышно всех, видно никого.', cycle: 'Уйдёшь на закате, вернёшься ночью. Если вернёшься.' };
const mt = () => (MOOD[saved.t] ? saved.t : 'sunset'), mood = () => { $('#mood').textContent = MOOD[mt()]; for (const b of document.querySelectorAll('#times button')) b.setAttribute('aria-pressed', b.dataset.t === mt()); };
for (const b of document.querySelectorAll('#times button')) b.onclick = () => { saved.t = b.dataset.t; store(); mood(); window.__g?.env?.set(saved.t, saved.w || 'clear'); }; mood();
// мальчик или девочка: в первый раз спрашиваем до начала охоты, потом можно поменять внизу меню
const who = () => { document.body.classList.toggle('ask', !saved.who); for (const b of document.querySelectorAll('[data-who]')) b.setAttribute('aria-pressed', b.dataset.who === saved.who); };
for (const b of document.querySelectorAll('[data-who]')) b.onclick = () => { const first = !saved.who; saved.who = b.dataset.who; store(); who(); window.__g?.avatar && window.__g.setWho(saved.who); if (first) $('#go').focus({ preventScroll: true }); }; who();
$('#w').value = saved.w || 'clear'; $('#w').onchange = (e) => { saved.w = e.target.value; store(); window.__g?.env?.set(mt(), saved.w); };
$('#q').value = saved.q || 'auto'; $('#q').onchange = (e) => { saved.q = e.target.value; store(); location.reload(); };     // другая графика — другой мир, собираем заново
$('#help').innerHTML = (isTouch ? [['Слева', 'джойстик'], ['Справа', 'обзор'], ['Вид', 'увидеть себя'], ['Сумка', 'инвентарь'], ['Рука', 'машина, вышка']] : [['WASD', 'идти и плыть'], ['Shift', 'бежать'], ['Мышь', 'выстрел, правая: прицел'], ['V', 'увидеть себя со стороны'], ['Tab', 'инвентарь'], ['R', 'перезарядить'], ['F', 'машина, вышка'], ['C / Space', 'присесть, прыгнуть'], ['B / M / L', 'бинокль, карта, фонарик'], ['Enter / G', 'чат и голос в онлайне'], ['Esc', 'пауза']]).map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`).join('');
(async () => {
  const g = window.__g = new Game();
  try { await g.init((p, t) => { $('#bar').style.width = p * 100 + '%'; $('#lt').textContent = t; }); await g.setWho(saved.who); } catch (e) { console.error(e); $('#lt').textContent = 'Не удалось запустить: ' + e.message; return; }
  g.env.set(Q.get('t') || mt(), Q.get('w') || saved.w || 'clear'); g.menu(); $('#menu').classList.add('ready');
  const play = () => {
    $('#menu').hidden = true; g.sound.unlock(); $('#hud').hidden = false; $('#touch').hidden = !isTouch; g.start(); g.msg((isTouch ? 'Кнопка «Вид» покажет тебя со стороны' : 'V: увидеть себя со стороны · Tab: инвентарь'));
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !isTouch && !g.kit.open && $('#talk').hidden) g.pause(true); });
  };
  $('#go').onclick = play; friends(g, play);
})();
// вместе с друзьями: своя комната или вход по коду, приглашение ссылкой ?room=КОД
function friends(g, play) {
  const box = $('#friends'), err = (t) => { $('#f-err').textContent = t; }, code = $('#f-code'), nick = $('#f-nick'), all = box.querySelectorAll('button,input'); nick.value = saved.nick || ''; const open = (v) => { box.hidden = !v; document.body.classList.toggle('online', v); if (v && !isTouch) (nick.value ? code : nick).focus({ preventScroll: true }); };
  $('#with').onclick = () => open(true); $('#f-back').onclick = () => { open(false); err(''); }; code.oninput = () => { const v = code.value, m = /room=([A-Z0-9]{5})/i.exec(v); if (m) { code.value = m[1].toUpperCase(); err(''); return; } code.value = v.replace(/\D/g, '').slice(0, 5); err(/[^\d\s-]/.test(v) ? 'Код теперь из 5 цифр, без букв' : ''); };
  const enter = async (make) => {
    if (!make && code.value.length !== 5) { err('В коде 5 цифр. Спроси его у друга'); code.focus(); return; } saved.nick = nick.value.trim().slice(0, 16); store(); err(make ? 'Создаём комнату…' : 'Заходим…'); for (const e of all) e.disabled = true;
    try { const n = new Online(g), c = make ? await createRoom(mt(), saved.w || 'clear') : code.value; await n.join(c, saved.nick, saved.who || 'm'); g.net = n; err(''); play(); link(n); g.msg(make ? `Комната <b>${n.code}</b>. Назови код друзьям` : `Ты в комнате <b>${n.code}</b>`); } catch (e) { err(e.message); } for (const e of all) e.disabled = false;
  };
  $('#f-make').onclick = () => enter(true); $('#f-join').onclick = () => enter(false); code.onkeydown = (e) => { if (e.key === 'Enter') enter(false); };
  const r = (Q.get('room') || '').toUpperCase(); if (/^[A-Z0-9]{5}$/.test(r)) { code.value = r; open(true); }
}
function link(n) {
  const g = window.__g, u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('room', n.code); $('#in-code').textContent = n.code; history.replaceState(null, '', u);
  $('#copy').onclick = async () => { let ok = true; try { if (isTouch && navigator.share) await navigator.share({ title: 'Hunter Father 2', url: u.href }); else await navigator.clipboard.writeText(u.href); } catch (e) { ok = e.name === 'AbortError'; } $('#copy').textContent = ok ? 'Ссылка готова' : u.href; setTimeout(() => { $('#copy').textContent = 'Скопировать ссылку'; }, 2500); };
  // чат: Enter открывает строку, Enter отправляет. Голос: держать G или кнопка микрофона на телефоне
  const t = $('#talk'), i = t.querySelector('input'), show = (v) => { t.hidden = !v; g.input.on = !v; g.input.k.clear(); g.input.aim = false; if (v) { i.value = ''; i.focus(); } else { i.blur(); if (!isTouch && !g.paused) g.input.lock($('#game')); } };
  t.onsubmit = (e) => { e.preventDefault(); const s = i.value.trim(); if (s) n.send({ t: 'chat', s }); show(false); }; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') show(false); }; i.onblur = () => { if (isTouch && !t.hidden) show(false); };
  const voice = async (on) => { if (!n.voice) return; if (isTouch) await n.voice.toggleMic(); else await n.voice.setPtt(on); if (n.voice.denied && on) g.msg('Микрофон выключен. Разреши его в настройках браузера', true); $('#t-mic').classList.toggle('on', !!n.voice.talking); };
  addEventListener('keydown', (e) => { if (g.paused || g.kit.open || !t.hidden || e.repeat) return; if (e.code === 'Enter') { e.preventDefault(); show(true); } if (e.code === 'KeyG') voice(true); }); addEventListener('keyup', (e) => { if (e.code === 'KeyG') voice(false); }); addEventListener('blur', () => { if (!isTouch && n.voice?.ptt) voice(false); });
  for (const [k, f] of [['#t-chat', () => show(true)], ['#t-mic', () => voice(true)]]) { $(k).hidden = false; $(k).onclick = f; } if (!isTouch) g.msg('Enter: написать · держи G: говорить голосом');
}
// отладка: ?shot — поставить камеру и снять кадр без игры
if (Q.has('dev')) window.__shot = (x, y, z, yaw, pitch, fov = 70, gun = false) => { const g = window.__g, c = g.camera; g.paused = true; g.renderer.setAnimationLoop(null); c.position.set(x, y, z); c.rotation.set(pitch, yaw, 0, 'YXZ'); c.fov = fov; c.updateProjectionMatrix(); g.hunter.gun.visible = gun; c.updateMatrixWorld(); while (g.forest.stream(c.position, performance.now() + 50)); while (g.terrain.stream(c.position, performance.now() + 50)); g.props.update(c.position); g.forest.update(c, true); g.terrain.update(c.position); g.water.update(performance.now() / 1000); g.shafts.align(); g.follow(true); for (let i = 0; i < 2; i++) { g.renderer._nodes.nodeFrame.update(); g.draw(); } };
$('#resume').onclick = () => window.__g.pause(false);
