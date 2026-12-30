// CPU-Wächter: misst die CPU-Last (gesamt + Rewind) und schaltet bei Überlast in den GPU-Modus.
const os = require('os');
const { execFile } = require('child_process');
const EventEmitter = require('events');

const IS_WIN = process.platform === 'win32';
const HIGH = 85, LOW = 60;        // % Gesamt-CPU
const HIGH_FOR = 10000, LOW_FOR = 60000;

function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { const t = c.times; idle += t.idle; total += t.user + t.nice + t.sys + t.idle + t.irq; }
  return { idle, total };
}

class CpuGuard extends EventEmitter {
  constructor({ appMetrics, ffmpegDir, ffPids }) {
    super();
    this.ffPids = ffPids;
    this.appMetrics = appMetrics || (() => []);
    this.ffmpegDir = ffmpegDir || '';
    this.n = os.cpus().length || 1;
    this.prev = cpuTimes();
    this.sys = 0; this.app = 0; this.ff = 0;
    this.ffPrev = null; this.ffBusy = false; this.tick = 0;
    this.highSince = 0; this.lowSince = 0;
    this.auto = false; this.forced = false;
    this.timer = setInterval(() => this.sample(), 2000);
  }

  get eco() { return this.forced || this.auto; }

  setMode(mode) { // 'auto' | 'gpu'
    const was = this.eco;
    this.forced = mode === 'gpu';
    if (was !== this.eco) this.emit('eco', this.eco, 'setting');
  }

  sample() {
    const now = cpuTimes();
    const dt = now.total - this.prev.total, di = now.idle - this.prev.idle;
    this.prev = now;
    if (dt > 0) this.sys = Math.max(0, Math.min(100, Math.round(100 * (1 - di / dt))));
    try { this.app = this.appMetrics().reduce((a, m) => a + (m.cpu ? m.cpu.percentCPUUsage : 0), 0) / this.n; } catch {}
    if (IS_WIN) this.sampleFfmpeg();
    this.decide();
    this.emit('sample', this.info());
  }

  // CPU-Zeit unserer ffmpeg-Prozesse – direkt bei Windows nachgefragt (kein PowerShell mehr)
  sampleFfmpeg() {
    try {
      const win = require('./win');
      const pids = (this.ffPids ? this.ffPids() : []).filter(Boolean);
      const ms = pids.reduce((a, p) => a + win.cpuMs(p), 0), t = Date.now();
      if (this.ffPrev && t > this.ffPrev.t && ms >= this.ffPrev.ms) this.ff = Math.round(100 * (ms - this.ffPrev.ms) / (t - this.ffPrev.t) / this.n);
      else this.ff = 0;
      this.ffPrev = { ms, t };
    } catch { this.ff = 0; }
  }

  rewindPct() { return Math.min(100, Math.round(this.app + this.ff)); }

  decide() {
    const t = Date.now();
    if (this.sys >= HIGH) { this.highSince = this.highSince || t; this.lowSince = 0; }
    else if (this.sys < LOW) { this.lowSince = this.lowSince || t; this.highSince = 0; }
    else { this.highSince = 0; this.lowSince = 0; }
    // Überlast: PC ist am Limit UND Rewind trägt spürbar dazu bei
    if (!this.auto && this.highSince && t - this.highSince >= HIGH_FOR && this.rewindPct() >= 8) {
      this.auto = true;
      if (!this.forced) this.emit('eco', true, 'cpu');
    } else if (this.auto && this.lowSince && t - this.lowSince >= LOW_FOR) {
      this.auto = false;
      if (!this.forced) this.emit('eco', false, 'cpu');
    }
  }

  info() { return { sys: this.sys, rewind: this.rewindPct(), eco: this.eco, forced: this.forced }; }
}

// Hilfs-ffmpeg (Handy-Version, Export) nie das Spiel ausbremsen lassen
function lowPriority(proc) {
  try { if (proc && proc.pid) os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
}

module.exports = { CpuGuard, lowPriority };
