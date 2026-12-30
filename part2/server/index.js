// Hunter Father 2 — сервер комнат.
//   POST /api/rooms {t, w}  → создать комнату (время суток и погода), вернуть код
//   GET  /api/rooms/:code   → есть ли комната и сколько в ней охотников
//   GET  /ws/:code          → WebSocket; первое сообщение {t:'hello', nick, g, key}
// Зверей считают сами игроки: каждый ведёт тех, что живут вокруг него. Сервер пересылает, считает очки и следит за машинами.
import { DurableObject } from 'cloudflare:workers';

const MAX = 8, TICK = 100, CODE = '0123456789', LEN = 5, DAY = 864e5, CARS = 2, SEATS = 2;
const KINDS = ['tiger', 'leopard', 'panther', 'stag', 'doe', 'boar', 'buffalo'], SCORE = [500, 380, 650, 160, 90, 180, 420];
const TIMES = ['dawn', 'day', 'sunset', 'night', 'cycle'], WEATHER = ['clear', 'rain', 'auto'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
// новые коды из цифр: их не путает русская раскладка; старые комнаты с буквами тоже открываются
const good = (c) => typeof c === 'string' && c.length === LEN && /^[A-Z0-9]+$/.test(c);
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>&"'`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : 0));
const nums = (l, n) => Array.isArray(l) && l.length === n && l.every(Number.isFinite);

export default {
  async fetch(req, env) {
    const p = new URL(req.url).pathname.split('/').filter(Boolean); if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const room = (c) => env.ROOMS.get(env.ROOMS.idFromName(c));
    if (p[0] === 'api' && p[1] === 'rooms' && !p[2] && req.method === 'POST') {
      let o = {}; try { o = (await req.json()) || {}; } catch {}
      for (let i = 0; i < 12; i++) { const c = [...crypto.getRandomValues(new Uint32Array(LEN))].map((x) => CODE[x % CODE.length]).join(''); if (await room(c).create(c, TIMES.includes(o.t) ? o.t : 'sunset', WEATHER.includes(o.w) ? o.w : 'clear')) return json({ code: c }); }
      return json({ error: 'Не удалось создать комнату' }, 500);
    }
    if (p[0] === 'api' && p[1] === 'rooms' && p[2]) { const c = p[2].toUpperCase(); return json(good(c) ? await room(c).info() : { exists: false }); }
    if (p[0] === 'ws' && p[1]) { const c = p[1].toUpperCase(); if (!good(c)) return new Response('bad code', { status: 400 }); if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 }); return room(c).fetch(req); }
    if (!p.length || p[0] === 'health') return json({ ok: true, name: 'hunter-father-2' });
    return new Response('not found', { status: 404, headers: CORS });
  },
};

export class Jungle extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'); this.sql.exec('CREATE TABLE IF NOT EXISTS score (key TEXT PRIMARY KEY, score INTEGER, kills INTEGER)');
    this.players = new Map(); this.cars = Array.from({ length: CARS }, () => ({ s: null, seats: Array(SEATS).fill(0) }));
    for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.nick) this.players.set(a.id, this.make(a, ws)); }
    this.next = Math.max(0, ...this.players.keys()) + 1; if (this.players.size) this.run();
  }
  meta(k) { return this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]?.v; }
  create(code, t, w) {
    // цифровых кодов немного: пустая комната старше суток отдаёт свой код новой
    if (this.meta('code')) { if (this.players.size || Date.now() - +this.meta('at') < DAY) return false; this.sql.exec('DELETE FROM meta'); this.sql.exec('DELETE FROM score'); this.cars.forEach((c) => { c.s = null; }); }
    this.sql.exec("INSERT INTO meta (k, v) VALUES ('code', ?), ('t', ?), ('w', ?), ('at', ?)", code, t, w, String(Date.now())); return true; }
  info() { return { exists: !!this.meta('code'), players: this.players.size, max: MAX }; }
  make(a, ws) { return { ...a, ws, st: null, b: null, seen: Date.now(), moved: 0, car: 0, seat: 0 }; }
  async fetch() {
    const [client, ws] = Object.values(new WebSocketPair()), no = (c, r) => { ws.accept(); ws.close(c, r); return new Response(null, { status: 101, webSocket: client }); };
    if (!this.meta('code')) return no(4004, 'Комната не найдена'); if (this.players.size >= MAX) return no(4001, 'Комната заполнена');
    this.ctx.acceptWebSocket(ws); ws.serializeAttachment({ id: this.next++ }); return new Response(null, { status: 101, webSocket: client });
  }
  run() { this.timer ||= setInterval(() => this.tick(), TICK); }
  tick() {
    const now = Date.now(); for (const p of [...this.players.values()]) if (now - p.seen > 75000) { try { p.ws.close(4008, 'timeout'); } catch {} this.leave(p.id); }
    if (!this.players.size) { clearInterval(this.timer); this.timer = null; return; }
    const p = [], b = []; for (const q of this.players.values()) if (q.st) { p.push([q.id, ...q.st, now - q.moved > 1500 ? 1 : 0]); if (q.b) { b.push([q.id, q.b]); q.b = null; } }
    this.all({ t: 'snap', p, b, c: this.cars.map((c) => c.s) });
  }
  send(p, m) { try { p.ws.send(JSON.stringify(m)); } catch {} }
  all(m, except = 0) { const s = JSON.stringify(m); for (const p of this.players.values()) if (p.id !== except) { try { p.ws.send(s); } catch {} } }
  save(p) { p.ws.serializeAttachment({ id: p.id, nick: p.nick, g: p.g, key: p.key, score: p.score, kills: p.kills }); if (p.key) this.sql.exec('INSERT OR REPLACE INTO score (key, score, kills) VALUES (?, ?, ?)', p.key, p.score, p.kills); }
  list() { return [...this.players.values()].map((p) => ({ id: p.id, nick: p.nick, g: p.g, score: p.score, kills: p.kills })); }
  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 24000) return; let m; try { m = JSON.parse(raw); } catch { return; } const a = ws.deserializeAttachment(); if (!a || !m) return; const now = Date.now();
    let p = this.players.get(a.id);
    if (!p) {
      if (m.t !== 'hello') return; if (this.players.size >= MAX) { ws.close(4001, 'Комната заполнена'); return; }
      const key = /^[a-z0-9]{8,40}$/i.test(m.key) ? m.key : '', old = key && this.sql.exec('SELECT score, kills FROM score WHERE key = ?', key).toArray()[0];
      for (const q of [...this.players.values()]) if (key && q.key === key) { try { q.ws.close(4009, 'Открыто в другом окне'); } catch {} this.leave(q.id); }    // тот же игрок переподключился
      p = this.make({ id: a.id, nick: clean(m.nick, 16) || (m.g === 'f' ? 'Охотница' : 'Охотник'), g: m.g === 'f' ? 'f' : 'm', key, score: old?.score || 0, kills: old?.kills || 0 }, ws); this.players.set(p.id, p); this.save(p); this.run();
      this.send(p, { t: 'welcome', id: p.id, code: this.meta('code'), time: this.meta('t'), weather: this.meta('w'), age: (now - +this.meta('at')) / 1000, players: this.list(), cars: this.cars }); this.all({ t: 'join', id: p.id, players: this.list() }, p.id); return;
    }
    p.seen = now; const to = () => { const q = this.players.get(m.to | 0); return q && q !== p ? q : null; };
    switch (m.t) {
      // [x, y, z, поворот, наклон, скорость, признаки], звери рядом с друзьями, машина за рулём
      case 'st':
        if (nums(m.s, 7)) { p.st = m.s; p.moved = now; }
        if (Array.isArray(m.b) && m.b.length <= 64 && m.b.every((q) => nums(q, 8))) p.b = m.b;
        if (p.car && p.seat === 0 && nums(m.c, 5)) this.cars[p.car - 1].s = m.c; break;
      case 'shot': if (nums(m.o, 3) && now - (p.shotAt || 0) > 250) { p.shotAt = now; this.all({ t: 'shot', id: p.id, o: m.o, deck: m.deck ? 1 : 0 }, p.id); } break;
      // попал в зверя, которого ведёт другой: решает хозяин зверя
      case 'hit': { const q = to(); if (q) this.send(q, { t: 'hit', from: p.id, b: m.b | 0, dmg: num(m.dmg, 0, 2000), dist: num(m.dist, 0, 400), part: clean(m.part, 14) }); break; }
      case 'kill': {
        const k = m.k | 0, q = this.players.get(m.by | 0); if (!q || !(k in SCORE) || now - (p.killAt || 0) < 120) break; p.killAt = now;
        const dist = Math.round(num(m.dist, 0, 300)), pts = SCORE[k] + dist * 3 + (m.head ? 100 : 0); q.score += pts; q.kills++; this.save(q);
        this.all({ t: 'kill', by: q.id, k: KINDS[k], pts, dist, part: clean(m.part, 14), score: q.score, kills: q.kills }); break;
      }
      case 'bite': { const q = to(); if (q && m.k in SCORE) this.send(q, { t: 'bite', dmg: num(m.dmg, 0, 40), k: KINDS[m.k] }); break; }
      case 'warn': { const q = to(); if (q && m.k in SCORE) this.send(q, { t: 'warn', k: KINDS[m.k], d: num(m.d, 0, 200) }); break; }
      case 'enter': { const c = this.cars[m.c | 0], seat = c && !p.car ? c.seats.indexOf(0) : -1; if (seat >= 0) { c.seats[seat] = p.id; p.car = (m.c | 0) + 1; p.seat = seat; if (seat === 0 && nums(m.s, 5)) c.s = m.s; this.all({ t: 'seats', c: m.c | 0, seats: c.seats, by: p.id, on: 1 }); } break; }
      case 'exit': if (p.car && p.seat === 0 && nums(m.s, 5)) this.cars[p.car - 1].s = m.s; this.out(p); break;
      case 'chat': { const s = clean(m.s, 160); if (s && now - (p.chatAt || 0) > 500) { p.chatAt = now; this.all({ t: 'chat', id: p.id, nick: p.nick, s }); } break; }
      case 'rtc': { const q = to(); if (q) this.send(q, { t: 'rtc', from: p.id, data: m.data }); break; }     // голос идёт напрямую между игроками, здесь только знакомство
      case 'mic': this.all({ t: 'mic', id: p.id, on: !!m.on }, p.id); break;
      case 'ping': this.send(p, { t: 'pong', age: (now - +this.meta('at')) / 1000 }); break;
    }
  }
  out(p) { if (!p.car) return; const i = p.car - 1, c = this.cars[i]; c.seats = c.seats.map((q) => (q === p.id ? 0 : q)); if (p.seat === 0 && c.s) { c.s[3] = 0; } p.car = 0; this.all({ t: 'seats', c: i, seats: c.seats, by: p.id, on: 0 }); }
  leave(id) { const p = this.players.get(id); if (!p) return; this.out(p); this.players.delete(id); this.all({ t: 'leave', id, nick: p.nick, g: p.g }); }
  webSocketClose(ws) { const a = ws.deserializeAttachment(); if (a) this.leave(a.id); try { ws.close(); } catch {} }
  webSocketError(ws) { const a = ws.deserializeAttachment(); if (a) this.leave(a.id); }
}
