// Время суток, погода и мелкая жизнь: светлячки, птицы, дождь
import * as THREE from 'three/webgpu';
import { vec2, vec3, vec4, attribute, positionGeometry, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, time, sin, cos, mod, uv, smoothstep, uniform, positionWorld } from 'three/tsl';
import { SUN, U } from './gfx.js';
import { rng } from './world.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
// sun/si — цвет и сила солнца (ночью луны), sky/gnd/hi — рассеянный свет, zen/hor — небо, air/glow — дымка, lit — яркость воды и пены
const DAY = { sun: C(1, 0.83, 0.58), si: 5.2, sky: C(0.62, 0.8, 0.86), gnd: C(0.15, 0.17, 0.07), hi: 1.45, zen: C(0.13, 0.33, 0.62), hor: C(0.55, 0.68, 0.68), air: C(0.17, 0.27, 0.255), glow: C(0.82, 0.58, 0.3), lit: C(1, 1, 1), night: 0, ex: 1 };
const DAWN = { sun: C(1, 0.62, 0.42), si: 3.8, sky: C(0.62, 0.62, 0.8), gnd: C(0.2, 0.14, 0.1), hi: 1.15, zen: C(0.16, 0.26, 0.5), hor: C(0.85, 0.52, 0.42), air: C(0.25, 0.23, 0.27), glow: C(1.1, 0.55, 0.35), lit: C(0.8, 0.66, 0.62), night: 0, ex: 1.05 };
const SUNSET = { sun: C(1, 0.52, 0.2), si: 6.2, sky: C(0.5, 0.52, 0.72), gnd: C(0.22, 0.17, 0.09), hi: 1.85, zen: C(0.12, 0.15, 0.4), hor: C(1.05, 0.4, 0.17), air: C(0.27, 0.155, 0.16), glow: C(1.5, 0.52, 0.14), lit: C(0.86, 0.55, 0.42), night: 0.05, ex: 1.08 };
const DUSK = { sun: C(1, 0.3, 0.16), si: 1.4, sky: C(0.36, 0.32, 0.62), gnd: C(0.12, 0.07, 0.07), hi: 0.95, zen: C(0.04, 0.05, 0.19), hor: C(0.5, 0.17, 0.2), air: C(0.1, 0.07, 0.115), glow: C(0.5, 0.16, 0.14), lit: C(0.34, 0.24, 0.32), night: 0.5, ex: 1.2 };
const NIGHT = { sun: C(0.5, 0.66, 1), si: 0.85, sky: C(0.2, 0.32, 0.58), gnd: C(0.035, 0.05, 0.05), hi: 0.62, zen: C(0.006, 0.013, 0.04), hor: C(0.025, 0.05, 0.1), air: C(0.014, 0.03, 0.052), glow: C(0.05, 0.09, 0.16), lit: C(0.1, 0.15, 0.22), night: 1, ex: 1.35 };
const DARK = { ...NIGHT, si: 0, night: 0.85, zen: C(0.015, 0.02, 0.08), hor: C(0.13, 0.06, 0.11) };
const KEYS = [[0, NIGHT], [5, NIGHT], [5.7, DARK], [6.5, DAWN], [8.5, DAY], [15.3, DAY], [17.1, SUNSET], [17.5, SUNSET], [18.1, DUSK], [18.4, DARK], [19.3, NIGHT], [24, NIGHT]];
export const HOURS = { sunset: 17.25, day: 11, dawn: 6.7, night: 22 };

export class Env {
  constructor(scene, renderer, sun, hemi, tier) {
    Object.assign(this, { scene, renderer, sun, hemi, tier }); this.baseEx = renderer.toneMappingExposure; this.vision = 1; this.rain = 0; this.want = 0; this.rainT = 90; this.mode = 'sunset'; this.weather = 'clear'; this.t = 0; this.s = { sun: C(0, 0, 0), sky: C(0, 0, 0), gnd: C(0, 0, 0), zen: C(0, 0, 0), hor: C(0, 0, 0), air: C(0, 0, 0), glow: C(0, 0, 0), lit: C(0, 0, 0) };
    this.life();
  }
  // онлайн: у всех в комнате одно и то же время; комната живёт age секунд
  sync(age) { if (this.mode !== 'cycle') return; const step = (h, s) => (h + (s / 40) * (h > 16.6 && h < 18 ? 0.45 : 1)) % 24; if (!this.loop) { let h = 0, t = 0; while (h < 23.99 && t < 5000) { h = step(h, 0.5) || 24; t += 0.5; } this.loop = t; } let h = 16.2; for (let t = age % this.loop; t > 0; t -= 0.5) h = step(h, 0.5); this.hour = h; }
  set(mode, weather) { this.mode = mode; this.weather = weather; this.hour = HOURS[mode] ?? 16.2; this.want = weather === 'rain' ? 1 : 0; this.apply(); }
  apply() {
    const h = this.hour, s = this.s; let i = 0; while (KEYS[i + 1][0] < h) i++;
    const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1], k = (h - h0) / (h1 - h0), w = this.rain;
    for (const q in s) s[q].copy(a[q]).lerp(b[q], k);
    const L = (q) => a[q] + (b[q] - a[q]) * k, moon = h > 18.4 || h < 5.7;
    if (moon) SUN.set(0.32, 0.62, -0.72).normalize();
    else { const e = THREE.MathUtils.degToRad(62 * Math.pow(Math.max(0.02, Math.sin(((h - 5.7) / 12.7) * Math.PI)), 0.72)), az = THREE.MathUtils.degToRad(((h - 5.7) / 12.7) * 112); SUN.set(Math.cos(az) * Math.cos(e), Math.sin(e), -Math.sin(az) * Math.cos(e)); }
    // дождь: солнце прячется, воздух сереет
    const grey = (c, m) => { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(this._g ||= C(0, 0, 0), 0); c.r += (l * 0.95 - c.r) * m; c.g += (l * 1.02 - c.g) * m; c.b += (l * 1.08 - c.b) * m; };
    for (const q of ['zen', 'hor', 'air', 'glow', 'sky']) grey(s[q], w * 0.7);
    this.night = L('night');
    this.sun.color.copy(s.sun); this.sun.intensity = L('si') * (1 - w * 0.82); this.hemi.color.copy(s.sky); this.hemi.groundColor.copy(s.gnd); this.hemi.intensity = L('hi') * (1 + w * 0.15);
    U.zen.value.copy(s.zen); U.hor.value.copy(s.hor); U.air.value.copy(s.air); U.glow.value.copy(s.glow).multiplyScalar(1 - w * 0.75); U.lit.value.copy(s.lit).multiplyScalar(1 - w * 0.25);
    U.sunC.value.copy(s.sun).multiplyScalar((L('si') / 5.2) * (1 - w * 0.85)); U.night.value = this.night; U.rain.value = w;
    this.renderer.toneMappingExposure = this.baseEx * L('ex') * this.vision;
  }
  update(dt, sound, p) {
    U.ground.value += (p.y - U.ground.value) * Math.min(1, dt); const b = this.birds.position, k = Math.min(1, dt * 0.15); b.x += (p.x - b.x) * k; b.z += (p.z + 50 - b.z) * k; b.y += (Math.max(0, p.y) - b.y) * k;
    if (this.mode === 'cycle') { const slow = this.hour > 16.6 && this.hour < 18 ? 0.45 : 1; this.hour = (this.hour + (dt / 40) * slow) % 24; }    // сутки ≈ 17 минут, закат тянется дольше
    if (this.weather === 'auto' && this.clock) this.want = (this.clock() + 110) % 200 < 50 ? 1 : 0; else if (this.weather === 'auto') { this.rainT -= dt; if (this.rainT < 0) { this.want = this.want ? 0 : 1; this.rainT = this.want ? 50 : 150; } }
    const old = this.rain; this.rain += Math.max(-dt / 8, Math.min(dt / 8, this.want - this.rain));
    this.t += dt; if (this.t > 0.25 || old !== this.rain) { this.t = 0; this.apply(); }
    this.drops.visible = this.rain > 0.02; this.flies.visible = this.night > 0.04 && this.rain < 0.5; this.birds.visible = this.night < 0.6 && this.rain < 0.6;
    if (this._rs !== Math.round(this.rain * 20)) { this._rs = Math.round(this.rain * 20); sound?.rain?.(this.rain); }
  }
  life() {
    const inst = (n, fill, base = new THREE.PlaneGeometry(1, 1)) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes = { ...base.attributes }; const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(fill(i), i * 4); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g; };
    const add = (g, m, o) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = o; this.scene.add(q); return q; }, r = rng(17), R = attribute('iR', 'vec4'), P = positionGeometry;
    // дождь — облако капель вокруг камеры
    const rm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), box = vec3(26, 16, 26);
    const c0 = mod(R.xyz.mul(box).add(vec3(0.6, time.mul(-15).mul(R.w.mul(0.4).add(0.8)), 0)).sub(cameraPosition), box).sub(box.mul(0.5)).add(cameraPosition);
    rm.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(c0.add(vec3(P.y.mul(0.04), P.y.mul(0.62), 0)), 1)).add(vec4(P.x.mul(0.007), 0, 0, 0)));
    rm.colorNode = U.lit.mul(0.75).add(0.03); rm.opacityNode = smoothstep(0, 0.5, uv().y).mul(0.32).mul(U.rain);
    this.drops = add(inst(this.tier.post ? 2600 : 1100, () => [r(), r(), r(), r()]), rm, 95);
    // светлячки над водой и поляной
    const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), t = time.mul(0.35).add(R.w.mul(40));
    const fb = vec2(70, 70), fw = mod(R.xz.mul(70).sub(cameraPosition.xz), fb).sub(35).add(cameraPosition.xz), fc = vec3(fw.x, U.ground.add(R.y), fw.y).add(vec3(sin(t).add(sin(t.mul(2.3)).mul(0.4)), sin(t.mul(1.7)).mul(0.35), cos(t.mul(1.2)).mul(1.1)));
    const blink = smoothstep(0.1, 0.9, sin(t.mul(5)).mul(0.5).add(0.5)), d = uv().sub(0.5).length();
    fm.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(fc, 1)).add(vec4(P.xy.mul(0.13), 0, 0)));
    fm.colorNode = vec4(vec3(1.5, 1.25, 0.32).mul(smoothstep(0.5, 0, d).pow(3).mul(5)).mul(blink).mul(smoothstep(0, 0.3, U.night)), 1);
    this.flies = add(inst(170, () => [r(), 0.3 + r() * 2.6, r(), r()]), fm, 92);
    // стая птиц
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.32, 0, 0, -0.3, 1, 0, -0.12, 0, 0, 0.32, -1, 0, -0.12, 0, 0, -0.3], 3)); bg.setIndex([0, 1, 2, 3, 4, 5]);
    const bm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }), a = time.mul(0.055).add(R.x), rad = R.y.add(70), f = sin(time.mul(7).add(R.w.mul(30))).mul(P.x.abs()).mul(0.6);
    const px = cos(a).mul(P.x.mul(0.9)).sub(sin(a).mul(P.z)), pz = sin(a).mul(P.x.mul(0.9)).add(cos(a).mul(P.z));
    bm.positionNode = vec3(cos(a).mul(rad).add(px), R.z.add(f), sin(a).mul(rad).add(-50).add(pz)); bm.colorNode = U.air.mul(0.35);
    this.birds = add(inst(13, (i) => [i * 0.035 + (i > 6 ? 2.6 : 0) + r() * 0.02, Math.abs((i % 7) - 3) * 3 + r() * 2, 47 + r() * 3 - (i > 6 ? 9 : 0), r()], bg), bm, 48);
  }
}
