// System audio (loopback) ring buffer in RAM. 48 kHz, stereo, 16-bit.
const fs = require('fs');
const RATE = 48000, CH = 2;

class AudioRing {
  constructor() { this.chunks = []; this.base = null; this.s = 0; this.lastT = 0; this.bytes = 0; this.keepMs = 11 * 60000; }
  push(t, i16) {
    const frames = i16.length / CH;
    const startT = t - frames / RATE * 1000;
    const expected = this.base === null ? null : this.base + this.s / RATE * 1000;
    if (expected === null || Math.abs(expected - startT) > 250) { this.base = startT; this.s = 0; }
    this.chunks.push({ base: this.base, s: this.s, frames, data: i16 });
    this.s += frames; this.bytes += i16.byteLength; this.lastT = t;
    const cut = t - this.keepMs;
    while (this.chunks.length && this.chunks[0].base + (this.chunks[0].s + this.chunks[0].frames) / RATE * 1000 < cut) this.bytes -= this.chunks.shift().data.byteLength;
  }
  setKeep(ms) { this.keepMs = ms; }
  active() { return Date.now() - this.lastT < 3000; }
  slice(t0, t1) {
    if (!this.chunks.length) return null;
    const n = Math.max(0, Math.round((t1 - t0) / 1000 * RATE));
    const out = new Int16Array(n * CH);
    let any = false;
    for (const c of this.chunks) {
      const off = Math.round((c.base - t0) / 1000 * RATE) + c.s;
      if (off + c.frames <= 0 || off >= n) continue;
      const a = Math.max(0, -off), b = Math.min(c.frames, n - off);
      out.set(c.data.subarray(a * CH, b * CH), (off + a) * CH);
      any = true;
    }
    return any ? out : null;
  }
  clear() { this.chunks = []; this.base = null; this.s = 0; this.bytes = 0; }
}

function writeWav(file, i16) {
  const data = Buffer.from(i16.buffer, i16.byteOffset, i16.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(CH, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * CH * 2, 28); h.writeUInt16LE(CH * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

module.exports = { AudioRing, writeWav, RATE, CH };
