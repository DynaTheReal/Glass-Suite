// PC-Ton über eigenes kleines Programm (rwaudio.exe, WASAPI Loopback).
// Folgt automatisch dem Standard-Ausgabegerät (Headset an/aus usw.). Fällt es aus, nimmt Rewind
// den Ton wie früher über Chromium auf (Fallback).
const { spawn } = require('child_process');
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');

const BLOCK = 4800 * 4; // 100 ms, 48 kHz Stereo 16 bit

function exePath(root) {
  if (process.platform !== 'win32') return null;
  const packed = path.join(process.resourcesPath || '', 'rwaudio.exe');
  if (fs.existsSync(packed)) return packed;
  const dev = path.join(root, '..', 'native', 'rwaudio.exe');
  return fs.existsSync(dev) ? dev : null;
}

class SysAudio extends EventEmitter {
  constructor(root, log) {
    super(); this.exe = process.env.REWIND_RWAUDIO || exePath(root); this.log = log || (() => {});
    this.proc = null; this.buf = Buffer.alloc(0); this.fails = 0; this.gotData = false; this.stopped = false;
    this.zeroSince = 0; this.warned = false; this.device = '';
  }
  available() { return !!this.exe; }
  start() {
    if (!this.exe || this.proc || this.stopped) return;
    let p;
    try { p = spawn(this.exe, [], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { this.log('[ton] Start fehlgeschlagen', e.message); return this.fail(); }
    this.proc = p; const born = Date.now(); let data = false;
    p.stdout.on('data', d => {
      if (!data) { data = true; this.gotData = true; this.fails = 0; this.emit('ok'); }
      this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
      while (this.buf.length >= BLOCK) {
        const chunk = this.buf.subarray(0, BLOCK); this.buf = this.buf.subarray(BLOCK);
        const a = new Int16Array(BLOCK / 2);
        Buffer.from(a.buffer).set(chunk);
        this.watch(a);
        this.emit('pcm', Date.now(), a);
      }
    });
    let line = '';
    p.stderr.on('data', d => {
      line += d.toString('utf8'); let i;
      while ((i = line.indexOf('\n')) >= 0) {
        const l = line.slice(0, i).trim(); line = line.slice(i + 1);
        if (l.startsWith('device ')) this.device = l.slice(7);
        if (l) this.log('[ton]', l);
      }
    });
    p.on('error', e => this.log('[ton] Fehler', e.message));
    p.on('exit', code => {
      this.proc = null; this.buf = Buffer.alloc(0);
      if (this.stopped) return;
      this.log('[ton] beendet', code, data ? '' : '(keine Daten)');
      if (!data || Date.now() - born < 5000) return this.fail();
      setTimeout(() => this.start(), 1000);
    });
  }
  fail() {
    this.fails++;
    if (this.fails >= 3) { this.log('[ton] eigenes Ton-Programm geht nicht → Chromium-Ton'); this.emit('dead'); return; }
    setTimeout(() => this.start(), 1500 * this.fails);
  }
  // nur fürs Protokoll: merkt, wenn lange absolut nichts kommt
  watch(a) {
    let z = true; for (let i = 0; i < a.length; i += 7) if (a[i] !== 0) { z = false; break; }
    const now = Date.now();
    if (!z) { if (this.warned) this.log('[ton] Ton wieder da'); this.zeroSince = 0; this.warned = false; return; }
    if (!this.zeroSince) this.zeroSince = now;
    if (!this.warned && now - this.zeroSince > 120000) { this.warned = true; this.log('[ton] seit 2 Min. Stille auf', this.device || '?'); }
  }
  stop() { this.stopped = true; try { this.proc && this.proc.kill(); } catch {} this.proc = null; }
}

module.exports = { SysAudio };
