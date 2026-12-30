// Bildschirmaufnahme (Recording-Tab / F8 halten): eigener ffmpeg-Prozess für den gewählten Monitor,
// PC-Ton wird parallel als PCM mitgeschrieben und beim Stoppen dazugemischt.
const { app } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EventEmitter = require('events');
const cfg = require('./config');
const lib = require('./library');

const IS_WIN = process.platform === 'win32';
const QBASE = { normal: 14, high: 26, ultra: 45 }; // Mbit/s bei 1080p60

function stamp(d = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
}

class ScreenRec extends EventEmitter {
  constructor({ ffmpeg }) {
    super();
    this.ffmpeg = ffmpeg;
    this.proc = null; this.state = 'idle'; // idle | countdown | rec | saving
    this.t0 = 0; this.videoT0 = 0; this.pcm = null; this.pcmT0 = 0; this.encIdx = 0; this.timer = null;
  }
  settings() {
    const r = cfg.get().rec || {};
    return { monitor: 0, fps: 60, quality: 'high', countdown: 3, maxMin: 0, cursor: true, indicator: true, audio: true, ...r };
  }
  info() { return { state: this.state, t0: this.t0, elapsed: this.state === 'rec' ? (Date.now() - this.t0) / 1000 : 0, settings: this.settings() }; }
  set(state) { this.state = state; this.emit('state', this.info()); }

  candidates(display) {
    const s = this.settings();
    const fps = s.fps >= 60 ? 60 : 30;
    const px = display ? display.w * display.h : 1920 * 1080;
    const br = Math.max(6, Math.round(QBASE[s.quality] * Math.pow(px / 2073600, 0.85) * (fps === 60 ? 1 : 0.65)));
    const B = br + 'M', B2 = br * 2 + 'M';
    const enc = {
      nvenc: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-b:v', B, '-maxrate', B2, '-bufsize', B2, '-g', String(fps * 2)],
      amf: ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', B, '-maxrate', B2, '-g', String(fps * 2)],
      qsv: ['-c:v', 'h264_qsv', '-preset', 'medium', '-b:v', B, '-maxrate', B2, '-g', String(fps * 2)],
      x264: ['-c:v', 'libx264', '-preset', 'veryfast', '-b:v', B, '-maxrate', B2, '-bufsize', B2, '-g', String(fps * 2), '-pix_fmt', 'yuv420p'],
    };
    const idx = s.monitor || 0, mouse = s.cursor ? 1 : 0;
    const dda = ['-f', 'lavfi', '-i', `ddagrab=output_idx=${idx}:framerate=${fps}:draw_mouse=${mouse}`];
    const list = [];
    if (!IS_WIN) {
      list.push([...['-f', 'x11grab', '-framerate', String(fps), '-draw_mouse', String(mouse), '-i', process.env.DISPLAY || ':0'], ...enc.x264]);
      return list;
    }
    list.push([...dda, ...enc.nvenc]);                                                         // GPU direkt
    list.push([...dda, ...enc.amf]);
    for (const e of ['nvenc', 'amf', 'qsv', 'x264']) list.push([...dda, '-vf', `hwdownload,format=bgra,format=${e === 'nvenc' ? 'bgr0' : e === 'x264' ? 'yuv420p' : 'nv12'}`, ...enc[e]]);
    // Windows Graphics Capture (wie OBS)
    const gfx = ['-f', 'lavfi', '-i', `gfxcapture=monitor_idx=${idx}:max_framerate=${fps}:capture_cursor=${mouse}`];
    list.push([...gfx, '-vf', `fps=${fps}`, ...enc.nvenc]);
    for (const e of ['nvenc', 'x264']) list.push([...gfx, '-vf', `fps=${fps},hwdownload,format=bgra,format=${e === 'nvenc' ? 'bgr0' : 'yuv420p'}`, ...enc[e]]);
    // Wenn Clips bei dir mit Desktop Duplication eingefroren sind → WGC zuerst
    if ((cfg.get().badCapture || []).includes('dda')) { const g = list.splice(list.length - 3, 3); list.unshift(...g); }
    if (display) {                                                                              // Fallback GDI mit Monitor-Ausschnitt
      const g = ['-f', 'gdigrab', '-framerate', String(fps), '-draw_mouse', String(mouse), '-offset_x', String(display.x), '-offset_y', String(display.y), '-video_size', `${display.w}x${display.h}`, '-i', 'desktop'];
      list.push([...g, ...enc.nvenc], [...g, ...enc.x264]);
    }
    return list;
  }

  // Beginnt die eigentliche Aufnahme (Countdown läuft vorher in der Overlay-Oberfläche)
  async start(display) {
    if (this.proc) return;
    const s = this.settings();
    const dir = path.join(cfg.get().folder, 'Recordings');
    fs.mkdirSync(dir, { recursive: true });
    this.tmp = path.join(os.tmpdir(), `rewind-rec-${Date.now()}`);
    const list = this.candidates(display);
    for (let i = this.encIdx; i < list.length; i++) {
      const ok = await this.tryStart(list[i]);
      if (ok) { this.encIdx = i; break; }
      if (i === list.length - 1) { this.set('idle'); throw new Error('Aufnahme konnte nicht starten'); }
    }
    this.t0 = Date.now();
    if (s.audio) { this.pcm = fs.createWriteStream(this.tmp + '.pcm'); this.pcmT0 = Date.now(); this.pcmBytes = 0; }
    this.set('rec');
    clearTimeout(this.timer);
    if (s.maxMin > 0) this.timer = setTimeout(() => this.emit('autostop'), s.maxMin * 60000);
  }

  tryStart(args) {
    return new Promise(res => {
      const out = this.tmp + '.mkv';
      const p = spawn(this.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-progress', 'pipe:1', '-nostats', out], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let started = false, err = '';
      p.stdout.on('data', d => {
        const m = /frame=(\d+)/.exec(String(d));
        if (!started && m && +m[1] > 0) { started = true; this.videoT0 = Date.now() - 300; this.proc = p; res(true); }
      });
      p.stderr.on('data', d => { err = (err + d).slice(-1500); });
      p.on('error', () => { if (!started) res(false); });
      p.on('exit', code => {
        if (!started) { console.log('[screenrec] start failed', err.trim().split('\n').pop()); res(false); }
        else if (this.proc === p && this.state === 'rec') { this.proc = null; this.emit('crashed', err); }
      });
      setTimeout(() => { if (!started) { try { p.kill(); } catch {} res(false); } }, 8000);
    });
  }

  pushAudio(i16) {
    if (!this.pcm || this.state !== 'rec') return;
    const b = Buffer.from(i16.buffer, i16.byteOffset, i16.byteLength);
    this.pcm.write(b); this.pcmBytes += b.length;
  }

  async stop() {
    if (this.state !== 'rec' || !this.proc) return null;
    clearTimeout(this.timer);
    this.set('saving');
    const p = this.proc; this.proc = null;
    const t1 = Date.now();
    await new Promise(r => { p.on('exit', r); try { p.stdin.write('q'); } catch { p.kill(); } setTimeout(() => { try { p.kill(); } catch {} }, 6000); });
    const pcmFile = this.pcm ? this.tmp + '.pcm' : null;
    if (this.pcm) await new Promise(r => this.pcm.end(r));
    this.pcm = null;
    const dir = path.join(cfg.get().folder, 'Recordings');
    const out = path.join(dir, `Rewind_Aufnahme_${stamp(new Date(this.t0))}.mp4`);
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', this.tmp + '.mkv'];
    const hasAudio = pcmFile && this.pcmBytes > 48000 * 4 * 0.5;
    if (hasAudio) {
      const skip = Math.max(0, (this.videoT0 - this.pcmT0) / 1000);
      args.push('-f', 's16le', '-ar', '48000', '-ac', '2', '-ss', skip.toFixed(3), '-i', pcmFile, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-shortest');
    }
    args.push('-c:v', 'copy', '-movflags', '+faststart', out);
    try { await lib.run(this.ffmpeg, args, 600000); }
    finally { fs.rm(this.tmp + '.mkv', () => {}); if (pcmFile) fs.rm(pcmFile, () => {}); }
    const rec = await lib.addRecording({ ffmpeg: this.ffmpeg, file: out, created: this.t0, duration: (t1 - this.t0) / 1000, monitor: this.settings().monitor });
    this.set('idle');
    return rec;
  }

  cancel() {
    clearTimeout(this.timer);
    if (this.proc) { try { this.proc.kill(); } catch {} this.proc = null; }
    if (this.pcm) { this.pcm.end(); this.pcm = null; }
    this.set('idle');
  }
}

module.exports = { ScreenRec };
