const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const cfg = require('./config');
const { writeWav } = require('./audio');

let file, db = { clips: [], shots: [] };
function load() {
  file = path.join(app.getPath('userData'), 'library.json');
  try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { db = { clips: [], shots: [], recs: [] }; }
  db.recs = (db.recs || []).filter(c => fs.existsSync(c.file));
  db.clips = (db.clips || []).filter(c => fs.existsSync(c.file));
  db.shots = (db.shots || []).filter(c => fs.existsSync(c.file));
  return db;
}
function save() { try { fs.writeFileSync(file, JSON.stringify(db, null, 1)); } catch {} }
function thumbsDir() { const d = path.join(app.getPath('userData'), 'thumbs'); fs.mkdirSync(d, { recursive: true }); return d; }
function url(p) { return p ? pathToFileURL(p).href : null; }

function view() {
  return {
    clips: db.clips.map(c => ({ ...c, url: url(c.file), thumbUrl: url(c.thumb), voiceUrl: c.voice && fs.existsSync(c.voice) ? url(c.voice) : null })).sort((a, b) => b.created - a.created),
    shots: db.shots.map(s => ({ ...s, url: url(s.file) })).sort((a, b) => b.created - a.created),
    recs: (db.recs || []).map(r => ({ ...r, url: url(r.file), thumbUrl: url(r.thumb), stripUrl: url(r.strip), exports: (r.exports || []).filter(e => fs.existsSync(e.file)).map(e => ({ ...e, url: url(e.file) })) })).sort((a, b) => b.created - a.created),
  };
}

function run(ffmpeg, args, timeout = 120000) {
  return new Promise((res, rej) => {
    const p = spawn(ffmpeg, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', d => { err = (err + d).slice(-3000); });
    const to = setTimeout(() => { try { p.kill(); } catch {} }, timeout);
    p.on('error', e => { clearTimeout(to); rej(e); });
    p.on('exit', code => { clearTimeout(to); code === 0 ? res(err) : rej(new Error(err.trim().split('\n').slice(-2).join(' ') || 'ffmpeg ' + code)); });
  });
}

function peak(i16) { let m = 0; for (let i = 0; i < i16.length; i += 7) { const v = Math.abs(i16[i]); if (v > m) m = v; } return m; }
async function writeParts(file, bufs) {
  const fh = await fs.promises.open(file, 'w');
  try { for (let i = 0; i < bufs.length; i += 32) await fh.writev(bufs.slice(i, i + 32)); }
  finally { await fh.close(); }
}
async function writeWavAsync(file, i16) {
  const { RATE, CH } = require('./audio');
  const data = Buffer.from(i16.buffer, i16.byteOffset, i16.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(CH, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * CH * 2, 28); h.writeUInt16LE(CH * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  await writeParts(file, [h, data]);
}

function stamp(d = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
}

function plural(n, one, many) { return n === 1 ? `1 ${one}` : `${n} ${many}`; }
function makeTitle(events, game) {
  const by = t => events.filter(e => e.type === t).length;
  const parts = [];
  if (by('victory')) parts.push('Epic Win');
  const el = by('elim');
  if (el) parts.push(plural(el, 'Eliminierung', 'Eliminierungen'));
  else if (by('knock')) parts.push(plural(by('knock'), 'Knock', 'Knocks'));
  const seen = new Set(['victory', 'elim', 'knock', 'death', 'knockedby']);
  for (const e of events) {
    if (seen.has(e.type)) continue; seen.add(e.type);
    parts.push(e.label);
  }
  if (!parts.length && by('death')) parts.push('Ausgeschieden');
  if (!parts.length) return game ? `${game} Clip` : 'Clip';
  return parts.slice(0, 4).join(' · ');
}

async function saveClip({ ffmpeg, recorder, audio, voice, detector, endT, durSec, game }) {
  const s = cfg.get();
  const snap = recorder.snapshot(endT, durSec);
  if (!snap) throw new Error('Noch nichts aufgenommen');
  fs.mkdirSync(s.folder, { recursive: true });
  const id = 'c' + Date.now().toString(36);
  const tmp = path.join(os.tmpdir(), `rewind-${id}`);
  const ts = tmp + '.ts', wav = tmp + '.wav';
  await writeParts(ts, snap.buffers); // asynchron – blockiert die App nicht (10 Min = über 1 GB)
  const off = s.audioOffsetMs || 0;
  const pcm = audio ? audio.slice(snap.t0 + off, snap.t1 + off) : null;
  if (pcm) await writeWavAsync(wav, pcm);
  const base = `Rewind_${(game || 'Clip').replace(/[^\w-]+/g, '')}_${stamp(new Date(endT))}`;
  const out = path.join(s.folder, base + '.mp4');
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-fflags', '+genpts', '-i', ts];
  if (pcm) args.push('-i', wav);
  args.push('-map', '0:v:0');
  if (pcm) args.push('-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k');
  args.push('-c:v', 'copy', '-movflags', '+faststart', out);
  try { await run(ffmpeg, args); }
  finally { fs.rm(ts, () => {}); if (pcm) fs.rm(wav, () => {}); }

  // Stimme als eigene Spur daneben (…voice.m4a) – nur wenn wirklich gesprochen wurde
  let voiceFile = null;
  const vpcm = voice ? voice.slice(snap.t0 + off, snap.t1 + off) : null;
  if (vpcm && peak(vpcm) > 600) {
    const vwav = tmp + '.voice.wav';
    voiceFile = path.join(s.folder, base + '.voice.m4a');
    try { await writeWavAsync(vwav, vpcm); await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', vwav, '-ac', '1', '-c:a', 'aac', '-b:a', '96k', voiceFile]); }
    catch { voiceFile = null; }
    finally { fs.rm(vwav, () => {}); }
  }

  const dur = Math.max(1, (snap.t1 - snap.t0) / 1000);
  const evs = (detector ? detector.between(snap.t0, snap.t1) : []).map(e => ({
    at: Math.max(0, Math.min(dur, (e.t - snap.t0) / 1000 - (e.type === 'elim' || e.type === 'knock' ? 0.7 : 0.3))),
    type: e.type, label: e.label, icon: e.icon,
  }));
  const thumbAt = evs.length ? evs[evs.length - 1].at : dur * 0.6;
  const thumb = path.join(thumbsDir(), id + '.jpg');
  try { await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.max(0, thumbAt - 0.2)), '-i', out, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', thumb], 20000); } catch {}
  let size = 0; try { size = fs.statSync(out).size; } catch {}
  const clip = {
    id, file: out, thumb: fs.existsSync(thumb) ? thumb : null, title: makeTitle(evs, game), game: game || null,
    created: endT, duration: Math.round(dur * 10) / 10, events: evs, size, audio: !!pcm, voice: voiceFile || undefined,
  };
  db.clips.push(clip); save();
  return clip;
}

async function saveShot({ ffmpeg, game }) {
  const s = cfg.get();
  const dir = path.join(s.folder, 'Screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `Rewind_${(game || 'Screenshot').replace(/[^\w-]+/g, '')}_${stamp()}.png`);
  const tries = process.platform === 'win32'
    ? [
      ['-f', 'lavfi', '-i', 'ddagrab=output_idx=0:framerate=10:draw_mouse=0', '-vf', 'hwdownload,format=bgra', '-frames:v', '1'],
      ['-f', 'gdigrab', '-draw_mouse', '0', '-i', 'desktop', '-frames:v', '1'],
    ]
    : [['-f', 'x11grab', '-draw_mouse', '0', '-i', process.env.DISPLAY || ':0', '-frames:v', '1']];
  let lastErr;
  for (const t of tries) {
    try { await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...t, file], 8000); lastErr = null; break; }
    catch (e) { lastErr = e; }
  }
  if (lastErr) throw lastErr;
  const shot = { id: 's' + Date.now().toString(36), file, created: Date.now(), game: game || null };
  db.shots.push(shot); save();
  return shot;
}

function probeDuration(ffmpeg, file) {
  return new Promise(res => {
    const p = spawn(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true });
    let t = ''; p.stderr.on('data', d => { t += d; });
    p.on('error', () => res(null));
    p.on('exit', () => { const m = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(t); res(m ? (+m[1] * 3600 + +m[2] * 60 + +m[3]) : null); });
  });
}
function hasAudio(ffmpeg, file) {
  return new Promise(res => {
    const p = spawn(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true });
    let t = ''; p.stderr.on('data', d => { t += d; });
    p.on('error', () => res(false)); p.on('exit', () => res(/Stream #\S+.*Audio:/.test(t)));
  });
}
async function makeStrip(ffmpeg, file, duration, id) {
  const strip = path.join(thumbsDir(), id + '-strip.jpg');
  const n = 24;
  try { await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', `fps=${(n / Math.max(1, duration)).toFixed(5)},scale=160:90:force_original_aspect_ratio=increase,crop=160:90,tile=${n}x1`, '-frames:v', '1', '-q:v', '5', strip], 120000); } catch {}
  return fs.existsSync(strip) ? strip : null;
}
async function addRecording({ ffmpeg, file, created, duration, monitor }) {
  db.recs = db.recs || [];
  const id = 'r' + Date.now().toString(36);
  const real = await probeDuration(ffmpeg, file).catch(() => null);
  const dur = real && real > 0 ? real : duration;
  const thumb = path.join(thumbsDir(), id + '.jpg');
  try { await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(2, dur / 2)), '-i', file, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', thumb], 20000); } catch {}
  const strip = await makeStrip(ffmpeg, file, dur, id);
  let size = 0; try { size = fs.statSync(file).size; } catch {}
  const rec = { id, file, thumb: fs.existsSync(thumb) ? thumb : null, strip, title: 'Aufnahme ' + new Date(created).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), created, duration: Math.round(dur * 10) / 10, size, monitor, edit: null, exports: [] };
  db.recs.push(rec); save();
  return rec;
}
// clips can be opened in the editor too: give them a strip on demand
async function ensureStrip(ffmpeg, kind, id) {
  const item = find(kind, id); if (!item) return null;
  if (!item.strip || !fs.existsSync(item.strip)) { item.strip = await makeStrip(ffmpeg, item.file, item.duration, id); save(); }
  return item;
}

function rename(id, title, kind) { const c = (kind === 'rec' ? db.recs : db.clips).find(c => c.id === id); if (c) { c.title = String(title).slice(0, 120); save(); } }
function remove(kind, id) {
  const list = kind === 'shot' ? db.shots : kind === 'rec' ? db.recs : db.clips;
  const i = list.findIndex(c => c.id === id); if (i < 0) return;
  const [c] = list.splice(i, 1);
  for (const f of [c.file, c.thumb, c.strip, c.voice]) if (f) try { fs.rmSync(f); } catch {}
  save();
}
function find(kind, id) { return (kind === 'shot' ? db.shots : kind === 'rec' ? (db.recs || []) : db.clips).find(c => c.id === id); }

// Video aus einer anderen App: Kopie anlegen (das Original bleibt, wo es ist) und so umwandeln, dass es sicher läuft
async function importVideo(ffmpeg, src, dir) {
  const eigen = [...db.clips, ...(db.recs || [])].find(x => path.resolve(x.file) === path.resolve(src)); if (eigen && (db.recs || []).includes(eigen)) return eigen;
  const info = await new Promise(res => { const p = spawn(ffmpeg, ['-hide_banner', '-i', src], { windowsHide: true }); let t = ''; p.stderr.on('data', d => { t += d; }); p.on('error', () => res('')); p.on('exit', () => res(t)); });
  if (!/Stream #\S+.*Video:/.test(info)) throw new Error('Das ist kein Video, das Rewind lesen kann');
  fs.mkdirSync(dir, { recursive: true }); const name = path.basename(src, path.extname(src)).replace(/[<>:"/\\|?*]/g, '').slice(0, 80) || 'Video'; let out = path.join(dir, name + '.mp4'), i = 2; while (fs.existsSync(out)) out = path.join(dir, name + ' (' + i++ + ').mp4');
  const gut = /Video: h264[^\n]*yuv420p/.test(info), an = /Audio: (aac|mp3)/.test(info) || !/Audio:/.test(info);
  try { await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', ...(gut ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2']), ...(an ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']), '-movflags', '+faststart', out], 30 * 60000); } catch (e) { try { fs.rmSync(out, { force: true }); } catch {} throw e; }
  const r = await addRecording({ ffmpeg, file: out, created: Date.now(), duration: await probeDuration(ffmpeg, out) || 1, monitor: null }); r.title = name; save(); return r;
}
module.exports = { importVideo, load, view, saveClip, saveShot, rename, remove, find, makeTitle, run, db: () => db, save, addRecording, ensureStrip, probeDuration, hasAudio, thumbsDir };
