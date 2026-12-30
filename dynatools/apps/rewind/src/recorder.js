// Replay buffer: ffmpeg captures the screen, encodes H.264 and streams MPEG-TS to us.
// We keep the last N minutes in RAM, split into 1-second keyframe chunks.
const { spawn } = require('child_process');
const net = require('net');
const EventEmitter = require('events');
const cfg = require('./config');

const IS_WIN = process.platform === 'win32';
const TS = 188;
const OCR_W = 1280, OCR_H = 720;

// Reihenfolge: zuerst alles komplett auf der Grafikkarte (Aufnahme, Skalierung, Encoder),
// dann GPU-Encoder mit CPU-Kopie, ganz zum Schluss x264 (reine CPU).
function candidates(s, native, opts) {
  opts = opts || {};
  const t = cfg.targetSize(s, native);
  if (!IS_WIN) return [{ id: 'x11-x264', input: 'x11', enc: 'x264', label: 'x264 (CPU)' }];
  const full = []; // komplett GPU
  full.push({ id: 'dda-nvenc-gpu2', input: 'dda', enc: 'nvenc', gpu: true, gscale: true, label: 'NVIDIA NVENC · GPU' });
  full.push({ id: 'dda-amf-gpu2', input: 'dda', enc: 'amf', gpu: true, gscale: true, label: 'AMD AMF · GPU' });
  if (!t.scaled) {
    full.push({ id: 'dda-nvenc-gpu', input: 'dda', enc: 'nvenc', gpu: true, label: 'NVIDIA NVENC' });
    full.push({ id: 'dda-amf-gpu', input: 'dda', enc: 'amf', gpu: true, label: 'AMD AMF' });
  }
  full.push({ id: 'gfx-nvenc-gpu2', input: 'gfx', enc: 'nvenc', gpu: true, gscale: true, label: 'NVIDIA NVENC · WGC · GPU' });
  if (!t.scaled) full.push({ id: 'gfx-nvenc-gpu', input: 'gfx', enc: 'nvenc', gpu: true, label: 'NVIDIA NVENC · WGC' });
  const mixed = [
    { id: 'dda-nvenc', input: 'dda', enc: 'nvenc', label: 'NVIDIA NVENC' },
    { id: 'dda-amf', input: 'dda', enc: 'amf', label: 'AMD AMF' },
    { id: 'dda-qsv', input: 'dda', enc: 'qsv', label: 'Intel QuickSync' },
    { id: 'gfx-nvenc', input: 'gfx', enc: 'nvenc', label: 'NVIDIA NVENC · WGC' },
    { id: 'gfx-amf', input: 'gfx', enc: 'amf', label: 'AMD AMF · WGC' },
  ];
  const cpu = [
    { id: 'dda-x264', input: 'dda', enc: 'x264', cpu: true, label: 'x264 (CPU)' },
    { id: 'gfx-x264', input: 'gfx', enc: 'x264', cpu: true, label: 'x264 · WGC' },
    // KEIN GDI-Abgreifen mehr: das lässt in Vollbild-Spielen den Mauszeiger verschwinden/flackern
  ];
  // Normal: gleiche Reihenfolge wie früher (dda vor gfx); im GPU-Modus strikt nach CPU-Last sortiert
  let list = opts.gpuFirst ? [...full, ...mixed, ...cpu]
    : [...full.filter(c => c.input === 'dda'), ...mixed.filter(c => c.input === 'dda'), cpu[0], ...full.filter(c => c.input === 'gfx'), ...mixed.filter(c => c.input !== 'dda'), ...cpu.slice(1)];
  // Methoden, die bei dir eingefroren sind, nach hinten schieben
  const bad = new Set(cfg.get().badCapture || []);
  return [...list.filter(c => !bad.has(c.input)), ...list.filter(c => bad.has(c.input))];
}

function buildArgs(c, s, native, ocrPort, mon) {
  mon = mon || { idx: 0, x: 0, y: 0, w: native.w, h: native.h };
  const fps = s.fps >= 60 ? 60 : 30;
  const t = cfg.targetSize(s, native);
  const B = cfg.bitrateMbps(s, native) + 'M';
  const B2 = (cfg.bitrateMbps(s, native) * 2) + 'M';
  const a = ['-hide_banner', '-loglevel', 'error', '-nostats', '-y'];
  if (c.input === 'dda') a.push('-f', 'lavfi', '-i', `ddagrab=output_idx=${mon.idx}:framerate=${fps}:draw_mouse=0`);
  else if (c.input === 'gfx') a.push('-f', 'lavfi', '-i', `gfxcapture=monitor_idx=${mon.idx}:max_framerate=${fps}:capture_cursor=0`);
  // GDI: nur den einen Monitor ausschneiden (sonst landen alle Bildschirme nebeneinander im Clip)
  else if (c.input === 'gdi') a.push('-f', 'gdigrab', '-framerate', String(fps), '-draw_mouse', '1', '-offset_x', String(mon.x), '-offset_y', String(mon.y), '-video_size', `${mon.w}x${mon.h}`, '-i', 'desktop');
  else a.push('-f', 'x11grab', '-framerate', String(fps), '-draw_mouse', '0', '-i', process.env.DISPLAY || ':0');

  const pf = { nvenc: 'bgr0', amf: 'nv12', qsv: 'nv12', x264: 'yuv420p' }[c.enc];
  const ocr = !!ocrPort;
  let fc, vmap;
  const cfr = c.input === 'gfx' ? `fps=${fps},` : ''; // WGC liefert nur bei Änderungen Bilder → feste Bildrate
  if (c.gpu && c.gscale) {
    // Alles bleibt auf der Grafikkarte: Skalieren per D3D11, OCR-Bild wird erst auf 720p verkleinert, dann kopiert
    const main = `scale_d3d11=width=${t.w}:height=${t.h}:format=nv12`;
    if (ocr) fc = `[0:v]${cfr}split=2[m][t];[m]${main}[v];[t]fps=2,scale_d3d11=width=${OCR_W}:height=${OCR_H}:format=nv12,hwdownload,format=nv12,format=gray[o]`;
    else fc = `[0:v]${cfr}${main}[v]`;
    vmap = '[v]';
  } else if (c.gpu) {
    if (ocr) { fc = `[0:v]${cfr}split=2[v][t];[t]fps=2,hwdownload,format=bgra,scale=${OCR_W}:${OCR_H},format=gray[o]`; vmap = '[v]'; }
    else if (cfr) { fc = `[0:v]${cfr.slice(0, -1)}[v]`; vmap = '[v]'; }
    else vmap = '0:v';
  } else {
    const pre = (c.input === 'dda' || c.input === 'gfx' ? 'hwdownload,format=bgra,' : '') + cfr;
    const sc = t.scaled ? `scale=${t.w}:${t.h}:flags=bicubic,` : '';
    if (ocr) fc = `[0:v]${pre}${sc}split=2[a][t];[a]format=${pf}[v];[t]fps=2,scale=${OCR_W}:${OCR_H},format=gray[o]`;
    else fc = `[0:v]${pre}${sc}format=${pf}[v]`;
    vmap = '[v]';
  }
  if (fc) a.push('-filter_complex', fc);
  a.push('-map', vmap);
  const g = String(fps);
  if (c.enc === 'nvenc') a.push('-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'hq', '-rc', 'cbr', '-b:v', B, '-maxrate', B, '-bufsize', B2, '-g', g, '-bf', '0', '-forced-idr', '1', '-zerolatency', '1');
  else if (c.enc === 'amf') a.push('-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cbr', '-b:v', B, '-maxrate', B, '-bufsize', B2, '-g', g, '-bf', '0');
  else if (c.enc === 'qsv') a.push('-c:v', 'h264_qsv', '-preset', 'faster', '-b:v', B, '-maxrate', B, '-bufsize', B2, '-g', g, '-bf', '0', '-look_ahead', '0');
  else a.push('-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-b:v', B, '-maxrate', B, '-bufsize', B2, '-g', g, '-keyint_min', g, '-sc_threshold', '0', '-pix_fmt', 'yuv420p');
  a.push('-f', 'mpegts', '-flush_packets', '1', '-muxdelay', '0', 'pipe:1');
  if (ocr) a.push('-map', '[o]', '-f', 'rawvideo', '-pix_fmt', 'gray', `tcp://127.0.0.1:${ocrPort}`);
  return a;
}

class Recorder extends EventEmitter {
  constructor({ ffmpeg, native, wantOcr, getMonitor }) {
    super();
    this.getMonitor = getMonitor || (async () => null);
    this.ffmpeg = ffmpeg;
    this.native = native; // {w,h}
    this.wantOcr = wantOcr || (() => false);
    this.chunks = [];
    this.cur = null;
    this.pat = null; this.pmt = null; this.pmtPid = 0x1000; this.videoPid = 0x100;
    this.left = null;
    this.proc = null;
    this.state = 'off';
    this.encoder = null;
    this.candIdx = 0;
    this.gen = 0;
    this.bytes = 0;
    this.ocrServer = null; this.ocrPort = 0; this.ocrBuf = Buffer.alloc(0);
    this.lastErr = '';
  }

  get settings() { return cfg.get(); }

  async ensureOcrServer() {
    if (this.ocrServer) return this.ocrPort;
    const frame = OCR_W * OCR_H;
    this.ocrServer = net.createServer(sock => {
      let parts = [], have = 0;
      sock.on('data', d => {
        parts.push(d); have += d.length;
        while (have >= frame) {
          const all = parts.length === 1 ? parts[0] : Buffer.concat(parts);
          const f = all.subarray(0, frame);
          const rest = all.subarray(frame);
          parts = rest.length ? [rest] : []; have = rest.length;
          this.emit('frame', { t: Date.now(), w: OCR_W, h: OCR_H, data: f });
        }
      });
      sock.on('error', () => {});
    });
    await new Promise(r => this.ocrServer.listen(0, '127.0.0.1', r));
    this.ocrPort = this.ocrServer.address().port;
    return this.ocrPort;
  }

  // Vollbild-Spiel, das sich nicht abfilmen lässt → Aufnahme komplett aus (kein Neustart-Karussell)
  block(on) {
    on = !!on; if (this.blocked === on) return;
    this.blocked = on;
    if (on) { this.stop(true); this.setState('paused'); }
    else { this.fails = 0; this.candIdx = 0; this.start(); }
  }

  async start() {
    this.stop(true);
    const s = this.settings;
    if (!s.recording || this.blocked) { this.setState('paused'); return; }
    const gen0 = this.gen;
    try { const m = await this.getMonitor(); if (m) { this.mon = m; this.native = { w: m.w - (m.w % 2), h: m.h - (m.h % 2) }; this.emit('monitor', m); } } catch {}
    if (gen0 !== this.gen) return;
    if (s.encoder && !s.gpu2Tried) { cfg.set({ encoder: null, gpu2Tried: true }); s.encoder = null; } // neue Voll-GPU-Methode einmal probieren
    const list = candidates(s, this.native, { gpuFirst: this.gpuFirst });
    if (s.encoder) {
      const i = list.findIndex(c => c.id === s.encoder);
      if (i >= 0 && this.candIdx === 0) this.candIdx = i;
    }
    if (this.candIdx >= list.length) { this.setState('error'); return; }
    const c = list[this.candIdx];
    const ocrPort = this.wantOcr() ? await this.ensureOcrServer() : 0;
    const args = buildArgs(c, s, this.native, ocrPort, this.mon);
    const gen = ++this.gen;
    this.reset();
    this.encoder = c;
    this.setState('starting');
    const startedAt = Date.now();
    let gotData = false;
    const p = spawn(this.ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (!c.cpu) try { require('os').setPriority(p.pid, require('os').constants.priority.PRIORITY_ABOVE_NORMAL); } catch {} // Puffer läuft auch beim Hochfahren flüssig
    this.proc = p;
    p.stdout.on('data', d => {
      if (gen !== this.gen) return;
      if (!gotData) {
        gotData = true;
        this.setState('rec');
        if (cfg.get().encoder !== c.id) cfg.set({ encoder: c.id });
      }
      this.feed(d);
    });
    let err = '';
    p.stderr.on('data', d => { err = (err + d.toString()).slice(-2000); });
    p.on('error', e => { err += String(e); });
    p.on('exit', code => {
      if (gen !== this.gen) return;
      this.proc = null;
      this.lastErr = err.trim().split('\n').slice(-3).join(' | ');
      if (this.lastErr) console.log('[rec]', c.id, 'exit', code, this.lastErr);
      if (!gotData || Date.now() - startedAt < 5000) {
        this.candIdx++;
        if (cfg.get().encoder === c.id) cfg.set({ encoder: null });
        setTimeout(() => { if (gen === this.gen) this.start(); }, 300);
      } else {
        // lief eine Weile und ist dann abgebrochen → neu starten, bei Dauerfehlern immer langsamer
        const ran = Date.now() - startedAt;
        this.fails = ran > 60000 ? 0 : (this.fails || 0) + 1;
        const wait = Math.min(30000, 1500 * Math.pow(2, Math.max(0, this.fails - 1)));
        this.setState('starting');
        setTimeout(() => { if (gen === this.gen) this.start(); }, wait);
      }
    });
  }

  restart() { this.candIdx = 0; return this.start(); }

  // Läuft die Aufnahme gerade (teilweise) über die CPU? → gibt es eine GPU-Methode davor?
  cpuHeavy() { const c = this.encoder; return !!c && !c.gpu; }
  setGpuFirst(on) {
    on = !!on; if (this.gpuFirst === on) return false;
    this.gpuFirst = on;
    if (on && this.cpuHeavy() && this.state === 'rec') {
      // gespeicherte CPU-Methode vergessen und vorne (GPU) neu anfangen
      cfg.set({ encoder: null }); this.candIdx = 0; this.start(); return true;
    }
    return false;
  }

  // Bild ist eingefroren (z. B. Vollbild-Spiel) → nächste Aufnahme-Methode probieren
  switchMethod() {
    const cur = this.encoder && this.encoder.input;
    if (!cur) return false;
    const bad = new Set(cfg.get().badCapture || []); bad.add(cur);
    const list = candidates(cfg.get(), this.native, { gpuFirst: this.gpuFirst });
    if (list.every(c => bad.has(c.input))) return false;
    cfg.set({ badCapture: [...bad], encoder: null });
    this.candIdx = 0;
    this.start();
    return true;
  }

  stop(silent) {
    this.gen++;
    if (this.proc) { try { this.proc.kill(); } catch {} this.proc = null; }
    if (!silent) this.setState(this.settings.recording ? 'off' : 'paused');
  }

  setState(st) { this.state = st; this.emit('state', st); }

  reset() { this.chunks = []; this.cur = null; this.left = null; this.bytes = 0; this.pat = null; this.pmt = null; }

  feed(d) {
    let buf = this.left ? Buffer.concat([this.left, d]) : d;
    let off = 0;
    // resync to 0x47
    while (off < buf.length && buf[off] !== 0x47) off++;
    const now = Date.now();
    let segStart = off;
    for (; off + TS <= buf.length; off += TS) {
      if (buf[off] !== 0x47) { // lost sync – skip byte
        this.flushPart(buf, segStart, off);
        while (off < buf.length && buf[off] !== 0x47) off++;
        segStart = off; off -= TS; continue;
      }
      const pid = ((buf[off + 1] & 0x1f) << 8) | buf[off + 2];
      const pusi = buf[off + 1] & 0x40;
      if (pid === 0) { this.pat = Buffer.from(buf.subarray(off, off + TS)); this.parsePat(this.pat); continue; }
      if (pid === this.pmtPid) { this.pmt = Buffer.from(buf.subarray(off, off + TS)); continue; }
      if (pid === this.videoPid && pusi) {
        const afc = (buf[off + 3] >> 4) & 3;
        const rai = (afc & 2) && buf[off + 4] > 0 && (buf[off + 5] & 0x40);
        if (rai) {
          this.flushPart(buf, segStart, off);
          segStart = off;
          this.closeChunk(now);
        }
      }
    }
    this.flushPart(buf, segStart, off);
    this.left = off < buf.length ? Buffer.from(buf.subarray(off)) : null;
  }

  parsePat(p) {
    try {
      let o = 4; if (p[1] & 0x40) o += 1 + p[4];
      // table: skip table_id..last_section (8 bytes)
      const prog = o + 8;
      const pmtPid = ((p[prog + 2] & 0x1f) << 8) | p[prog + 3];
      if (pmtPid) this.pmtPid = pmtPid;
    } catch {}
  }

  flushPart(buf, a, b) {
    if (b <= a) return;
    // copy only video & other non-table packets (tables are prepended on save)
    const part = Buffer.from(buf.subarray(a, b));
    if (!this.cur) this.cur = { t: Date.now(), parts: [], size: 0 };
    this.cur.parts.push(part); this.cur.size += part.length; this.bytes += part.length;
  }

  closeChunk(now) {
    if (this.cur && this.cur.size) {
      const c = this.cur;
      this.chunks.push({ t: c.t, buf: c.parts.length === 1 ? c.parts[0] : Buffer.concat(c.parts), size: c.size });
    }
    this.cur = { t: now, parts: [], size: 0 };
    // trim
    const keep = (cfg.get().bufferMin * 60 + 15) * 1000;
    while (this.chunks.length && this.chunks[0].t < now - keep) this.bytes -= this.chunks.shift().size;
  }

  oldestT() { return this.chunks.length ? this.chunks[0].t : (this.cur ? this.cur.t : null); }

  snapshot(endT, durSec) {
    const all = this.chunks.slice();
    if (this.cur && this.cur.size) all.push({ t: this.cur.t, buf: Buffer.concat(this.cur.parts), size: this.cur.size });
    // chunks starting at or before end (+ small grace for the chunk in progress)
    const list = all.filter(c => c.t <= endT + 150);
    if (!list.length) return null;
    const startT = endT - durSec * 1000;
    let i = 0;
    for (let k = 0; k < list.length; k++) if (list[k].t <= startT) i = k;
    const sel = list.slice(i);
    const head = [this.pat, this.pmt].filter(Boolean);
    const lastEnd = Math.min(endT, Date.now());
    return { t0: sel[0].t, t1: lastEnd, buffers: [...head, ...sel.map(c => c.buf)] };
  }

  info() {
    const o = this.oldestT();
    return {
      state: this.state,
      encoder: this.encoder ? this.encoder.label : null,
      encoderId: this.encoder ? this.encoder.id : null,
      gpuPath: this.encoder ? (this.encoder.gpu ? 'full' : this.encoder.cpu ? 'cpu' : 'mixed') : null,
      ramMB: Math.round(this.bytes / 1048576),
      bufferedSec: o ? Math.round((Date.now() - o) / 1000) : 0,
      err: this.lastErr,
    };
  }
}

module.exports = { Recorder, buildArgs, candidates };
