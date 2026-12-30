// Онлайн: комнаты до 8 охотников. Каждый ведёт зверей вокруг себя, остальные видят их через сервер.
import * as THREE from 'three/webgpu';
import { Beast, KINDS } from './beasts.js';
import { Avatar } from './kit.js';
import { height } from './world.js';
import { Voice } from '../../src/net/voice.js';

const Q = new URLSearchParams(location.search), local = import.meta.env.DEV && Q.has('local');
const BASE = local ? `http://${location.hostname}:8788` : 'https://hunter-father-2.nekrasovl101.workers.dev';
const IDS = Object.keys(KINDS), STATES = ['wander', 'stalk', 'charge', 'flee', 'dead'], WHY = { 4001: 'Комната заполнена: в ней уже 8 охотников', 4004: 'Комнаты с таким кодом нет', 4009: 'Игра открыта в другом окне' };
const F = { swim: 1, crouch: 2, armed: 4, dead: 8, loud: 16, safe: 32, aim: 64 }, r2 = (v) => Math.round(v * 100) / 100, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function createRoom(t, w) { let r; for (let i = 0; i < 3 && !r?.ok; i++) { if (i) await nap(900 * i); r = await fetch(BASE + '/api/rooms', { method: 'POST', body: JSON.stringify({ t, w }), signal: AbortSignal.timeout(9000) }).catch(() => null); } if (!r?.ok) throw new Error('Сервер не отвечает. Проверь интернет и попробуй ещё раз'); return (await r.json()).code; }

export class Online {
  constructor(game) { this.g = game; this.id = 0; this.players = new Map(); this.far = []; this.pool = {}; this.byKey = new Map(); this.t = 0; this.n = 0; this.names = []; this.ok = false; try { this.key = sessionStorage.hf2_key ||= Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join(''); } catch { this.key = ''; } }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  // сеть моргнула (бывает, что и сам браузер обрывает вход сразу): пробуем ещё, до 15 секунд, но не если комнаты нет или она полная
  async join(...a) { const t = performance.now(); for (let i = 1; ; i++) try { return await this.connect(...a); } catch (e) { if (e.final || i === 7 || performance.now() - t > 15000) throw e; await nap(250 * i); } }
  connect(code, nick, who) {
    Object.assign(this, { code, nick, who }); return new Promise((done, fail) => {
      const ws = (this.ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws/' + encodeURIComponent(code))); let hi = false; const late = setTimeout(() => { if (!hi) ws.close(); }, 12000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', nick, g: who, key: this.key }));
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'welcome') { hi = true; clearTimeout(late); this.welcome(m); done(m); } else if (hi) this['on_' + m.t]?.(m); };
      ws.onclose = (e) => { clearTimeout(late); if (ws !== this.ws) return; this.ok = false; clearInterval(this.beat); const why = WHY[e.code] || 'Нет связи с сервером. Проверь интернет'; if (!hi) fail(Object.assign(new Error(why), { final: e.code in WHY })); else if (!this.over) this.lost(e.code in WHY ? why : ''); };
    });
  }
  // связь пропала: пробуем вернуться в ту же комнату, очки сервер помнит
  async lost(why) {
    const g = this.g; for (const id of [...this.players.keys()]) this.drop(id); this.clearFar(); g.alight?.(false); for (const c of g.cars) c.seats = null; if (why) { g.msg(esc(why), true); this.board(); return; } g.msg('Связь пропала, возвращаемся в комнату…', true); this.board();
    for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 1000 + i * 1200)); try { await this.connect(this.code, this.nick, this.who); g.msg('Снова на связи'); return; } catch {} } g.msg('Вернуться не получилось. Обнови страницу, чтобы зайти снова', true);
  }
  welcome(m) {
    this.ok = true; this.id = m.id; this.code = m.code; this.time = m.time; this.weather = m.weather; this.age = m.age; this.at = performance.now(); clearInterval(this.beat); this.beat = setInterval(() => this.send({ t: 'ping' }), 15000);
    this.me = m.players.find((p) => p.id === m.id); this.g.score = this.me.score; this.g.kills = this.me.kills; this.g.cars.forEach((c, i) => { c.seats = m.cars[i].seats; c.net = m.cars[i].s; if (c.net) c.warp(c.net); }); for (const p of m.players) if (p.id !== m.id) this.add(p);
    this.voice?.close(); this.voice = new Voice(this, this.g.sound); this.voice.onChange = () => this.board(); this.voice.callAll(m.players.map((p) => p.id)); this.board();
  }
  add(p) { let q = this.players.get(p.id); if (q) return Object.assign(q, { score: p.score, kills: p.kills }); const a = new Avatar(this.g.scene, true, p.g); if (this.g.hunter.rifleModel) a.arm(this.g.hunter.rifleModel); q = { ...p, avatar: a, tag: this.label(p.nick), pos: new THREE.Vector3(), to: new THREE.Vector3(), yaw: 0, ty: 0, speed: 0, f: 0, health: 100, born: false }; this.g.scene.add(q.tag); this.players.set(p.id, q); return q; }
  drop(id) { const q = this.players.get(id); if (!q) return; this.g.scene.remove(q.avatar.root, q.tag); q.tag.material.map.dispose(); q.tag.material.dispose(); this.players.delete(id); this.voice?.remove(id); for (const b of [...this.far]) if (b.owner === id) this.free(b); }
  label(t) {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 512; c.height = 96; x.font = '600 52px "Avenir Next",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 10; x.lineJoin = 'round'; x.strokeStyle = 'rgba(8,16,11,.75)'; x.strokeText(t, 256, 48, 490); x.fillStyle = '#ffe2b8'; x.fillText(t, 256, 48, 490);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; const m = new THREE.SpriteNodeMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }), s = new THREE.Sprite(m); s.renderOrder = 95; s.visible = false; return s;
  }
  // --- чужие звери: берём из запаса, чтобы не строить заново
  free(b) { b.root.visible = false; this.byKey.delete(b.key); this.far.splice(this.far.indexOf(b), 1); (this.pool[b.kind] ||= []).push(b); }
  clearFar() { for (const b of [...this.far]) this.free(b); }
  beasts(owner, list) {
    const now = performance.now(); for (const [i, k, x, z, yaw, v, st, fl] of list) {
      const key = owner + ':' + i, kind = IDS[k]; if (!kind) continue; let b = this.byKey.get(key); if (b && b.kind !== kind) { this.free(b); b = null; }
      if (!b) { b = this.pool[kind]?.pop() || new Beast(this.g.scene, kind, 9); Object.assign(b, { owner, idx: i, key, net: { x, z, yaw, v } }); this.byKey.set(key, b); this.far.push(b); b.spawn(x, z); b.yaw = yaw; b.state = 'new'; }
      if (Math.hypot(b.pos.x - x, b.pos.z - z) > 18) { b.spawn(x, z); b.yaw = yaw; }
      const s = STATES[st] || 'wander'; if (s === 'charge' && b.state !== 'charge' && b.state !== 'new') { const d = b.pos.distanceTo(this.g.hunter.pos); b.K.hunter ? this.g.sound.roar(d) : this.g.sound.grunt(d); }
      if (s === 'dead' && b.state !== 'dead') b.dead = b.state === 'new' ? 3 : 0.001; b.state = s; b.net = { x, z, yaw, v }; b.eatT = fl & 1; b.seenAt = now;
    }
  }
  // --- сообщения сервера
  on_snap(m) {
    const now = performance.now(); for (const [id, x, y, z, yaw, pitch, speed, f, away] of m.p) { if (id === this.id) continue; const q = this.players.get(id); if (!q) continue; q.to.set(x, y, z); q.ty = yaw; q.speed = speed; q.f = f; q.away = away; q.health = f & F.dead ? 0 : 100; q.at = now; if (!q.born || q.pos.distanceTo(q.to) > 14) { q.pos.copy(q.to); q.yaw = yaw; q.born = true; } }
    for (const [id, l] of m.b) if (id !== this.id && this.players.has(id)) this.beasts(id, l); m.c.forEach((s, i) => { if (s) this.g.cars[i].net = s; });
  }
  on_join(m) { for (const p of m.players) if (p.id !== this.id) this.add(p); const p = this.players.get(m.id); if (p) this.g.msg(`<b>${esc(p.nick)}</b> теперь с нами`); this.board(); }
  on_leave(m) { this.drop(m.id); this.g.msg(`${esc(m.nick)} ${m.g === 'f' ? 'ушла' : 'ушёл'}`); this.board(); }
  on_shot(m) { const h = this.g.hunter.pos, d = Math.hypot(m.o[0] - h.x, m.o[2] - h.z); if (d < 400) this.g.sound.shot(d); this.g.alarm({ x: m.o[0], z: m.o[2] }, m.deck); }
  on_hit(m) { const b = this.g.beasts[m.b], p = this.players.get(m.from); if (!b || !p || b.state === 'dead') return; if (b.damage(m, p)) this.kill(b, m.from, m); }
  kill(b, by, h) { this.send({ t: 'kill', by, k: IDS.indexOf(b.kind), dist: h.dist ?? h.t, head: h.dmg > 900 ? 1 : 0, part: h.part }); }
  on_kill(m) {
    const n = KINDS[m.k].name, g = this.g; if (m.by === this.id) { g.score = m.score; g.kills = m.kills; g.kit.trophies[n] = (g.kit.trophies[n] || 0) + 1; g.msg(`${n}: точно ${esc(m.part)}, ${m.dist} м <b>+${m.pts}</b>`); Object.assign(this.me, m); }
    else { const p = this.players.get(m.by); if (p) { p.score = m.score; p.kills = m.kills; g.msg(`${esc(p.nick)}: ${n.toLowerCase()} <b>+${m.pts}</b>`); } } this.board();
  }
  on_bite(m) { if (!this.g.hunter.health || this.g.calm > 0) return; this.g.bitten(m.dmg, KINDS[m.k]); }
  on_warn(m) { const K = KINDS[m.k]; this.g.msg(`${K.name} атакует!`, true); }
  on_seats(m) { const c = this.g.cars[m.c]; c.seats = m.seats; if (m.by !== this.id) return; if (m.on) this.g.board(c, m.seats.indexOf(this.id)); }
  on_chat(m) { this.say(m.nick, m.s, m.id === this.id); }
  on_rtc(m) { if (this.players.has(m.from)) this.voice?.signal(m.from, m.data); }
  on_mic(m) { const p = this.players.get(m.id); if (p) p.mic = m.on; this.board(); }
  on_pong(m) { this.age = m.age; this.at = performance.now(); if (this.g.live && this.time === 'cycle') this.g.env.sync(m.age); }
  now() { return this.age + (performance.now() - this.at) / 1000; }
  // --- список охотников и чат
  board() {
    const l = [...(this.me ? [{ ...this.me, me: 1, mic: this.voice?.talking }] : []), ...this.players.values()].sort((a, b) => b.score - a.score), box = $('#crew'); box.hidden = false; box.replaceChildren(Object.assign(document.createElement('b'), { textContent: this.ok ? 'Комната ' + this.code : 'Нет связи' }), ...l.map((p) => { const e = document.createElement('div'); e.textContent = `${p.nick}${p.mic ? ' 🎤' : ''} · ${p.score}`; if (p.me) e.className = 'me'; return e; }));
  }
  say(nick, s, me) { const e = document.createElement('div'), b = document.createElement('b'); b.textContent = nick + ': '; if (me) e.className = 'me'; e.append(b, s); $('#chat').append(e); while ($('#chat').children.length > 6) $('#chat').firstChild.remove(); setTimeout(() => e.remove(), 14000); }
  // --- для зверей: кто ближе, на того и смотрят
  targets(me) { const l = [me]; for (const p of this.players.values()) if (p.born) l.push({ id: p.id, pos: p.pos, health: p.health, loud: p.f & F.loud, crouch: p.f & F.crouch, safe: !!(p.f & F.safe) || p.away }); return l; }
  // рядом с друзьями зверей делим поровну, чтобы лес не переполнялся
  mine(i) { const h = this.g.hunter.pos, l = [this.id]; for (const p of this.players.values()) if (p.born && !p.away && p.pos.distanceTo(h) < 150) l.push(p.id); l.sort((a, b) => a - b); return i % l.length === l.indexOf(this.id); }
  close(pos, r) { for (const p of this.players.values()) if (p.born && p.pos.distanceTo(pos) < r) return true; return false; }
  update(dt) {
    const g = this.g, h = g.hunter, now = performance.now(), cam = g.camera.position; if (!this.ok) return;
    for (const p of this.players.values()) {
      if (!p.born) continue; const k = 1 - Math.exp(-dt * 11), v = p.f & F.dead ? 0 : p.speed, car = g.cars.find((c) => c.seats?.includes(p.id));
      if (car) { p.pos.copy(car.pos); p.yaw = car.heading + Math.PI; } else { p.pos.x += (p.to.x - p.pos.x) * k; p.pos.z += (p.to.z - p.pos.z) * k; p.pos.y += (p.to.y - p.pos.y) * k; p.yaw += wrap(p.ty - p.yaw) * k; }
      const d = p.pos.distanceTo(cam), on = d < 260, a = p.avatar; if (car) a.sit(car, car.seats.indexOf(p.id), on, dt); else a.update(dt, { pos: p.pos, yaw: p.yaw, speed: v, swim: !!(p.f & F.swim), crouch: !!(p.f & F.crouch), armed: !!(p.f & F.armed), health: p.health }, on);
      const s = p.tag, w = Math.max(1.1, d * 0.1) * (g.camera.fov / 70); s.visible = d < 500 && !g.special; s.scale.set(w, w * 0.1875, 1); s.position.set(p.pos.x, p.pos.y + (car ? 2.3 : p.f & F.swim ? 0.9 : 2.1) + w * 0.09, p.pos.z);
    }
    const f = this._f ||= new THREE.Vector3(); g.camera.getWorldDirection(f);
    for (const b of [...this.far]) {
      if (now - b.seenAt > 1600) { this.free(b); continue; } const n = b.net, age = Math.min(0.3, (now - b.seenAt) / 1000), k = 1 - Math.exp(-dt * 7), d = b.pos.distanceTo(cam); b.acc = (b.acc || 0) + dt;
      if (b.state === 'dead') b.dead += dt; else { b.pos.x += (n.x + Math.sin(n.yaw) * n.v * age - b.pos.x) * k; b.pos.z += (n.z + Math.cos(n.yaw) * n.v * age - b.pos.z) * k; const t = wrap(n.yaw - b.yaw); b.turn = Math.max(-1, Math.min(1, t)); b.yaw += t * k; }
      b.speed += ((b.state === 'dead' ? 0 : n.v) - b.speed) * k; b.crouch += ((b.state === 'stalk' ? 1 : 0) - b.crouch) * Math.min(1, dt * 2.5); b.eat += (b.eatT - b.eat) * Math.min(1, dt * 1.8); b.flinch = Math.max(0, b.flinch - dt * 3);
      b.pos.y = height(b.pos.x, b.pos.z); 
      b.root.visible = d < g.tier.far * 0.75 && (d < 20 || g.seen(b)); b.detail(d < (g.camera.fov < 30 ? 120 : 34)); b.mesh.castShadow = d < 45; if (!b.root.visible) { b.root.position.copy(b.pos); b.root.rotation.set(0, b.yaw, 0); }     // место нужно и невидимым: по нему считаются попадания
      if (b.root.visible && (d < 45 || (g.frameN + b.idx) % 2 === 0)) { b.pose(Math.min(0.12, b.acc)); b.acc = 0; }
    }
    g.cars.forEach((c) => { if (c.net && !(g.ride && g.jeep === c && !g.pass)) c.chase(dt, c.net); });
    this.voice?.update(g.camera, (id) => { const p = this.players.get(id); return p?.born ? { x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z } : null; });
    if ((this.t += dt) < 0.1) return; this.t = 0; this.n++;
    const m = { t: 'st', s: [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z), r2(h.yaw), r2(h.pitch), r2(h.speed), (h.swim ? F.swim : 0) | (h.crouch ? F.crouch : 0) | (h.armed && !g.ride ? F.armed : 0) | (h.health <= 0 ? F.dead : 0) | (g.noisy ? F.loud : 0) | (g.hidden ? F.safe : 0) | (h.aimT > 0.5 ? F.aim : 0)] };
    if (g.ride && !g.pass) m.c = g.jeep.pack(); if (this.n % 2 && this.players.size) { m.b = []; g.beasts.forEach((b, i) => { if (!b.bench && m.b.length < 64 && this.close(b.pos, 170)) m.b.push([i, IDS.indexOf(b.kind), r2(b.pos.x), r2(b.pos.z), r2(wrap(b.yaw)), r2(b.speed), STATES.indexOf(b.state), b.eat > 0.5 ? 1 : 0]); }); }
    this.send(m);
  }
}
