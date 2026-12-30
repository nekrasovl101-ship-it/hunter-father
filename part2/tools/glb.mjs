// чтение и запись GLB без лишних библиотек
import fs from 'fs';
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function read(file) {
  const f = fs.readFileSync(file), n = f.readUInt32LE(12), j = JSON.parse(f.subarray(20, 20 + n)), bin = f.subarray(28 + n);
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = CT[a.componentType], c = NC[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || c * T.BYTES_PER_ELEMENT, out = new T(a.count * c); for (let k = 0; k < a.count; k++) { const s = bin.buffer.slice(bin.byteOffset + o + k * st, bin.byteOffset + o + k * st + c * T.BYTES_PER_ELEMENT); out.set(new T(s), k * c); } return out; };
  const img = (tex) => { const v = j.bufferViews[j.images[j.textures[tex].source].bufferView]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  return { j, acc, img };
}
export class Writer {
  constructor() { this.j = { asset: { version: '2.0' }, buffers: [], bufferViews: [], accessors: [] }; this.parts = []; this.len = 0; }
  view(buf, target) { const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength); this.j.bufferViews.push({ buffer: 0, byteOffset: this.len, byteLength: b.length, ...(target ? { target } : {}) }); this.parts.push(b); this.len += b.length; const p = (4 - (this.len % 4)) % 4; if (p) { this.parts.push(Buffer.alloc(p)); this.len += p; } return this.j.bufferViews.length - 1; }
  acc(arr, type, o = {}) { const ct = { Float32Array: 5126, Uint16Array: 5123, Uint8Array: 5121, Uint32Array: 5125, Int8Array: 5120, Int16Array: 5122 }[arr.constructor.name], c = NC[type], a = { bufferView: this.view(arr, o.target), componentType: ct, count: arr.length / c, type }; if (o.normalized) a.normalized = true; if (o.minmax) { a.min = Array(c).fill(Infinity); a.max = Array(c).fill(-Infinity); for (let i = 0; i < arr.length; i++) { const k = i % c; a.min[k] = Math.min(a.min[k], arr[i]); a.max[k] = Math.max(a.max[k], arr[i]); } } this.j.accessors.push(a); return this.j.accessors.length - 1; }
  save(file) { this.j.buffers = [{ byteLength: this.len }]; let s = Buffer.from(JSON.stringify(this.j)); s = Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 32)]); const h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + s.length + this.len, 8); h.writeUInt32LE(s.length, 12); h.write('JSON', 16); const b = Buffer.alloc(8); b.writeUInt32LE(this.len, 0); b.write('BIN\0', 4); fs.writeFileSync(file, Buffer.concat([h, s, b, ...this.parts])); }
}
