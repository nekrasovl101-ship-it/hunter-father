// Внедорожник из первой части: езда по тропе и лесу
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { height, depthAt, trailX, trailDist, LIMIT } from './world.js';

const G = 16;
export const CARS = { rover: { name: 'Джип', url: 'models/rover.glb', len: 4.7, tire: /^Tire[1-4]$/, eye: [0.38, 1.62, 0.2], z: 30 }, pickup: { name: 'Пикап', url: 'models/pickup.glb', len: 5.4, tire: /^(BackWheels|FrontWheel_[RL])$/, eye: [0.42, 1.68, 0.4], z: 276 } };
export class Jeep {
  constructor(scene, trunks, sound, car = CARS.rover) {
    this.car = car; const z = car.z;
    Object.assign(this, { trunks, sound }); this.root = new THREE.Group(); scene.add(this.root); this.wheels = [];
    this.pos = new THREE.Vector3(trailX(z), 0, z); this.heading = Math.atan2(trailX(z + 4) - trailX(z - 4), 8); this.speed = this.steer = this.pitch = this.roll = this.rpm = 0; this.base = 2.6; this.radius = 0.4; this.on = false; this.ready = false;
    new GLTFLoader().load(car.url, (g) => this.fit(g.scene)); this.settle(1); this.place();
  }
  fit(m) {
    const size = new THREE.Vector3(), c = new THREE.Vector3(), box = new THREE.Box3().setFromObject(m); box.getSize(size); const w = new THREE.Group(); w.add(m); w.scale.setScalar(this.car.len / Math.max(size.x, size.z)); w.updateMatrixWorld(true);
    box.setFromObject(w).getCenter(c); w.position.set(-c.x, -box.min.y, -c.z); const keep = this.root.matrix.clone(); this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.add(w); this.root.updateMatrixWorld(true);
    const tires = []; m.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.renderOrder = 2; if (/glass/i.test(o.material.name)) { o.material.transparent = true; o.material.opacity = 0.45; o.material.roughness = 0.06; } let n = o; while (n && n !== m && !this.car.tire.test(n.name)) n = n.parent; if (n && n !== m && !tires.includes(n)) tires.push(n); });
    for (const t of tires) { const b = new THREE.Box3().setFromObject(t), p = b.getCenter(new THREE.Vector3()), st = new THREE.Group(), sp = new THREE.Group(); st.position.copy(p); this.root.add(st); st.add(sp); st.updateMatrixWorld(true); sp.attach(t); this.wheels.push({ st, sp, front: p.z > 0 }); this.radius = Math.max(0.25, (b.max.y - b.min.y) / 2); this.base = Math.max(this.base, Math.abs(p.z) * 2); }
    void keep; this.ready = true; this.place();
  }
  enter() { this.on = true; this.sound.engineStart?.(); }
  leave() { this.on = false; this.sound.engineStop?.(); }
  // высота и наклон по четырём колёсам
  settle(k) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading), hz = this.base / 2, hx = 0.85, H = (f, r) => height(this.pos.x + s * hz * f + c * hx * r, this.pos.z + c * hz * f - s * hx * r), a = H(1, 1), b = H(1, -1), d = H(-1, 1), e = H(-1, -1);
    this.pos.y += ((a + b + d + e) / 4 - this.pos.y) * k; this.pitch += (Math.atan2((a + b - d - e) / 2, this.base) - this.pitch) * k; this.roll += (Math.atan2((a + d - b - e) / 2, 1.7) - this.roll) * k;
  }
  update(dt, mv) {
    const moving = this.on || Math.abs(this.speed) > 0.05; if (!moving) return 0;
    const thr = this.on ? -mv.y : 0, turn = this.on ? mv.x : 0, dep = depthAt(this.pos.x, this.pos.z), max = (trailDist(this.pos.x, this.pos.z) < 3.5 ? 17 : 11) * (dep > 0.2 ? 0.45 : 1);
    this.steer += (turn * 0.58 / (1 + Math.abs(this.speed) * 0.06) - this.steer) * Math.min(1, dt * 5);
    if (Math.abs(thr) > 0.05) this.speed += thr * this.speed < -0.5 ? 16 * thr * dt : 7 * thr * Math.max(0, 1 - Math.abs(this.speed) / (thr > 0 ? max : 5)) * dt; else { const r = 2.2 * dt; this.speed = Math.abs(this.speed) < r ? 0 : this.speed - Math.sign(this.speed) * r; }
    if (Math.abs(this.speed) > max) this.speed -= this.speed * 1.5 * dt;
    if (this.on) this.speed -= G * 0.4 * Math.sin(this.pitch) * dt;
    this.heading -= (this.speed * Math.tan(this.steer)) / this.base * dt;
    const s = Math.sin(this.heading), c = Math.cos(this.heading), ox = this.pos.x, oz = this.pos.z; this.pos.x += s * this.speed * dt; this.pos.z += c * this.speed * dt; let hit = 0;
    const nose = Math.sign(this.speed) * this.base * 0.5; if (depthAt(this.pos.x + s * nose, this.pos.z + c * nose) > 1.0 || Math.hypot(this.pos.x, this.pos.z) > LIMIT - 3) { this.pos.x = ox; this.pos.z = oz; hit = Math.abs(this.speed); this.speed *= -0.2; }
    for (const f of [1, -1]) { const p = { x: this.pos.x + s * f * 1.35, y: this.pos.y, z: this.pos.z + c * f * 1.35 }, x = p.x, z = p.z; this.trunks.push(p, 0.92); if (p.x !== x || p.z !== z) { this.pos.x += p.x - x; this.pos.z += p.z - z; const n = Math.abs(this.speed) * Math.abs((p.x - x) * s + (p.z - z) * c) / (Math.hypot(p.x - x, p.z - z) || 1); if (n > 1) { hit = Math.max(hit, n); this.speed *= -0.25; } } }
    if (hit > 3) this.sound.crash?.(hit); this.settle(Math.min(1, dt * 11));
    for (const w of this.wheels) { w.sp.rotation.x += (this.speed / this.radius) * dt; if (w.front) w.st.rotation.y = -this.steer; }
    this.rpm += (Math.abs(this.speed) / 17 * 0.8 + Math.abs(thr) * 0.25 - this.rpm) * Math.min(1, dt * 4); if (this.on) this.sound.engineUpdate?.(this.rpm, Math.abs(thr)); this.place(); return hit;
  }
  // онлайн: машину ведёт друг — плавно идём за ней
  pack() { const r = (v) => Math.round(v * 100) / 100; return [r(this.pos.x), r(this.pos.z), r(Math.atan2(Math.sin(this.heading), Math.cos(this.heading))), r(this.speed), r(this.steer)]; }
  warp([x, z, a, v, st]) { this.pos.x = x; this.pos.z = z; this.heading = a; this.speed = v; this.steer = st; this.settle(1); this.pos.y = height(x, z); this.place(); }
  chase(dt, n) {
    if (Math.hypot(n[0] - this.pos.x, n[1] - this.pos.z) > 25) return this.warp(n); const k = 1 - Math.exp(-dt * 9), d = Math.atan2(Math.sin(n[2] - this.heading), Math.cos(n[2] - this.heading)); if (Math.abs(n[3]) < 0.05 && Math.abs(d) < 0.003 && Math.hypot(n[0] - this.pos.x, n[1] - this.pos.z) < 0.02) { this.speed = 0; return; }
    this.pos.x += (n[0] + Math.sin(n[2]) * n[3] * 0.08 - this.pos.x) * k; this.pos.z += (n[1] + Math.cos(n[2]) * n[3] * 0.08 - this.pos.z) * k; this.heading += d * k; this.speed = n[3]; this.steer += (n[4] - this.steer) * k; this.settle(Math.min(1, dt * 11)); for (const w of this.wheels) { w.sp.rotation.x += (this.speed / this.radius) * dt; if (w.front) w.st.rotation.y = -this.steer; } this.place();
  }
  place() { this.root.position.copy(this.pos); this.root.rotation.set(-this.pitch, this.heading, this.roll, 'YXZ'); }
  // камера: погоня сзади или с места водителя
  view(cam, look, near, dt, seat = 0) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    if (near) { this.root.updateMatrixWorld(); cam.position.set(seat ? -this.car.eye[0] : this.car.eye[0], this.car.eye[1], this.car.eye[2]).applyMatrix4(this.root.matrixWorld); cam.rotation.set(look.pitch + this.pitch * 0.7, this.heading + Math.PI + look.yaw, 0, 'YXZ'); return; }
    const a = this.heading + look.yaw, o = new THREE.Vector3(this.pos.x, this.pos.y + 2.1, this.pos.z), d = new THREE.Vector3(-Math.sin(a), 0.24 - look.pitch * 0.6, -Math.cos(a)).normalize(), r = Math.max(2.8, Math.min(7.2, this.trunks.ray(o, d, 7.6) - 0.4)); this.vr = (this.vr ?? r) + (r - (this.vr ?? r)) * Math.min(1, dt * (r < this.vr ? 14 : 3));
    cam.position.copy(o).addScaledVector(d, this.vr); cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.6); cam.lookAt(o.x + s * 2, o.y - 0.3, o.z + c * 2);
  }
}
