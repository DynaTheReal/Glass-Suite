// Cloud sync: alles über Firebase – Login, Clip-Liste und die Videos selbst (in Stücken in Firestore).
// Every saved clip gets a small phone version (720p30, ~8 % of the HD size) that is
// uploaded in the background. When the cloud is (almost) full, the oldest clips are
// removed from the cloud – the HD originals always stay on the PC.
const { app } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { lowPriority } = require('./perf');
const EventEmitter = require('events');
const cfg = require('./config');
const lib = require('./library');

const AUTH = process.env.REWIND_FB_AUTH || 'https://identitytoolkit.googleapis.com/v1';
const TOKEN = process.env.REWIND_FB_TOKEN || 'https://securetoken.googleapis.com/v1/token';
const FS = process.env.REWIND_FS_BASE || 'https://firestore.googleapis.com/v1';

const BUILTIN = require('./builtin');
const DEFAULT_LIMIT = 0.9; // GB – Firestore Spark: 1 GiB gratis
const CHUNK = 900 * 1024;  // Firestore-Dokument max. 1 MiB
function conf() {
  const c = { ...(cfg.get().cloud || {}) };
  if (BUILTIN.firebase) c.firebase = BUILTIN.firebase;
  if (BUILTIN.r2) c.r2 = BUILTIN.r2;
  if (!c.limitGB || c.limitGB > 1) c.limitGB = DEFAULT_LIMIT; // Firestore: max. 1 GB gratis
  return c;
}
function setConf(patch) { const c = { ...(cfg.get().cloud || {}), ...patch }; if (BUILTIN.firebase) delete c.firebase; if (BUILTIN.r2) delete c.r2; cfg.set({ cloud: c }); return c; }

// ---------- Firestore value conversion ----------
function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Buffer.isBuffer(v)) return { bytesValue: v.toString('base64') };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  return { mapValue: { fields: toFields(v) } };
}
function toFields(o) { const f = {}; for (const [k, v] of Object.entries(o)) if (v !== undefined) f[k] = toValue(v); return f; }
function fromValue(v) {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('bytesValue' in v) return Buffer.from(v.bytesValue, 'base64');
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
function fromFields(f) { const o = {}; for (const [k, v] of Object.entries(f || {})) o[k] = fromValue(v); return o; }

// parse "const firebaseConfig = { apiKey: "...", ... }" pasted from the Firebase console
function parseFirebaseConfig(text) {
  const out = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const m = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`).exec(text || '');
    if (m) out[k] = m[1].trim();
  }
  return out.apiKey && out.projectId ? out : null;
}

function fmtErr(j, status) {
  const msg = (j && j.error && (j.error.message || j.error.status)) || ('HTTP ' + status);
  const map = {
    EMAIL_EXISTS: 'Diese E-Mail hat schon ein Konto – bitte anmelden',
    EMAIL_NOT_FOUND: 'Kein Konto mit dieser E-Mail', INVALID_PASSWORD: 'Falsches Passwort',
    INVALID_LOGIN_CREDENTIALS: 'E-Mail oder Passwort falsch', WEAK_PASSWORD: 'Passwort zu kurz (mind. 6 Zeichen)',
    INVALID_EMAIL: 'Ungültige E-Mail', OPERATION_NOT_ALLOWED: 'In Firebase „E-Mail/Passwort“-Login aktivieren',
    PERMISSION_DENIED: 'Firestore-Regeln fehlen oder sind falsch', API_KEY_INVALID: 'Firebase apiKey ist falsch',
  };
  const key = Object.keys(map).find(k => String(msg).includes(k));
  return new Error(key ? map[key] : String(msg).slice(0, 160));
}

async function jfetch(url, opts = {}) {
  const r = await fetch(url, opts);
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : {}; } catch { j = { raw: t }; }
  if (!r.ok) throw fmtErr(j, r.status);
  return j;
}

class Cloud extends EventEmitter {
  constructor({ ffmpeg }) {
    super();
    this.ffmpeg = ffmpeg;
    this.idToken = null; this.tokenExp = 0;
    this.busy = false; this.current = null; this.last = null; this.stats = null;
    this.timer = setInterval(() => this.pump(), 20000);
  }

  // ---------- state ----------
  configured() {
    const c = conf();
    return !!(c.firebase && c.firebase.apiKey && c.firebase.projectId);
  }
  loggedIn() { const c = conf(); return !!(c.refreshToken && c.uid); }
  active() { return this.configured() && this.loggedIn() && conf().auto !== false; }
  state() {
    const c = conf();
    const clips = lib.db().clips;
    const queued = clips.filter(x => x.cloud && ['queued', 'uploading', 'error'].includes(x.cloud.state)).length;
    return {
      configured: this.configured(), loggedIn: this.loggedIn(), email: c.email || null, auto: c.auto !== false,
      limitGB: c.limitGB || DEFAULT_LIMIT, firebase: c.firebase ? { projectId: c.firebase.projectId } : null,
      lockedFirebase: !!BUILTIN.firebase, lockedR2: !!BUILTIN.r2,
      r2: c.r2 ? (BUILTIN.r2 ? { bucket: c.r2.bucket } : { ...c.r2, secret: c.r2.secret ? '••••••••' : '' }) : null,
      current: this.current, last: this.last, stats: this.stats, queued, eco: !!this.eco,
    };
  }
  push(extra) { this.emit('state', { ...this.state(), ...(extra || {}) }); }

  saveSettings(p) {
    const c = conf();
    const next = { ...c };
    if (p.firebaseText !== undefined && !BUILTIN.firebase) {
      const fb = parseFirebaseConfig(p.firebaseText);
      if (!fb) throw new Error('Firebase-Config nicht erkannt – den ganzen firebaseConfig-Block einfügen');
      if (c.firebase && c.firebase.projectId !== fb.projectId) { next.refreshToken = null; next.uid = null; next.email = null; }
      next.firebase = fb;
    }
    if (p.r2 && !BUILTIN.r2) {
      const r2 = { ...(c.r2 || {}) };
      for (const k of ['accountId', 'bucket', 'accessKey', 'publicUrl']) if (p.r2[k] !== undefined) r2[k] = String(p.r2[k]).trim();
      if (p.r2.secret && !/^•+$/.test(p.r2.secret)) r2.secret = String(p.r2.secret).trim();
      if (r2.publicUrl) { r2.publicUrl = r2.publicUrl.replace(/\/+$/, ''); if (!/^https?:\/\//.test(r2.publicUrl)) r2.publicUrl = 'https://' + r2.publicUrl; }
      next.r2 = r2;
    }
    if (p.limitGB !== undefined) next.limitGB = Math.max(0.1, Math.min(1, +p.limitGB || DEFAULT_LIMIT));
    if (p.auto !== undefined) next.auto = !!p.auto;
    setConf(next);
    this.push();
    if (p.auto) this.pump();
    return this.state();
  }

  // ---------- Firebase auth ----------
  async auth(kind, email, password) {
    const c = conf();
    if (!c.firebase) throw new Error('Zuerst die Firebase-Config einfügen');
    const url = `${AUTH}/accounts:${kind === 'signup' ? 'signUp' : 'signInWithPassword'}?key=${encodeURIComponent(c.firebase.apiKey)}`;
    const j = await jfetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
    this.idToken = j.idToken; this.tokenExp = Date.now() + (+j.expiresIn || 3600) * 1000;
    setConf({ refreshToken: j.refreshToken, uid: j.localId, email: j.email || email, ...(kind === 'signup' ? { limitGB: 0.2 } : {}) });   // 1 GB gratis teilen sich alle Konten
    this.push();
    this.pump();
    return this.state();
  }
  signOut() { this.idToken = null; setConf({ refreshToken: null, uid: null, email: null }); this.push(); return this.state(); }

  async token() {
    if (this.idToken && Date.now() < this.tokenExp - 60000) return this.idToken;
    const c = conf();
    if (!c.refreshToken) throw new Error('Nicht angemeldet');
    const r = await fetch(`${TOKEN}?key=${encodeURIComponent(c.firebase.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(c.refreshToken)}`,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { if (r.status === 400) setConf({ refreshToken: null }); throw fmtErr(j, r.status); }
    this.idToken = j.id_token; this.tokenExp = Date.now() + (+j.expires_in || 3600) * 1000;
    if (j.refresh_token && j.refresh_token !== c.refreshToken) setConf({ refreshToken: j.refresh_token });
    return this.idToken;
  }

  // ---------- Firestore ----------
  docBase() { const c = conf(); return `${FS}/projects/${c.firebase.projectId}/databases/(default)/documents/users/${c.uid}`; }
  async fsReq(method, sub, body) {
    const tok = await this.token();
    return jfetch(`${this.docBase()}/${sub}`, {
      method, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  async listCloud() {
    const out = []; let pageToken = '';
    do {
      const j = await this.fsReq('GET', `clips?pageSize=300${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`);
      for (const d of j.documents || []) out.push({ docId: d.name.split('/').pop(), ...fromFields(d.fields) });
      pageToken = j.nextPageToken || '';
    } while (pageToken);
    return out;
  }
  async commit(writes) {
    const c = conf(); const tok = await this.token();
    return jfetch(`${FS}/projects/${c.firebase.projectId}/databases/(default)/documents:commit`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }),
    });
  }
  docName(sub) { const c = conf(); return `projects/${c.firebase.projectId}/databases/(default)/documents/users/${c.uid}/${sub}`; }
  setDoc(sub, obj) { return this.fsReq('PATCH', sub, { fields: toFields(obj) }); }
  delDoc(sub) { return this.fsReq('DELETE', sub); }

  // ---------- phone version ----------
  transcode(input, output, onProgress, duration, voice) {
    const vox = voice && voice.file && fs.existsSync(voice.file) ? voice : null;
    const encs = [
      // komplett auf der NVIDIA-Karte: dekodieren (CUDA), verkleinern, encodieren
      { full: true, args: ['-c:v', 'h264_nvenc', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'p5', '-rc', 'vbr', '-b:v', '850k', '-maxrate', '1200k', '-bufsize', '1700k', '-g', '60', '-bf', '0'] },
      ['-c:v', 'h264_nvenc', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'p5', '-rc', 'vbr', '-b:v', '850k', '-maxrate', '1200k', '-bufsize', '1700k', '-g', '60', '-bf', '0'],
      ['-c:v', 'h264_amf', '-profile:v', 'main', '-level', '31', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '850k', '-maxrate', '1200k', '-g', '60'],
      ['-c:v', 'h264_qsv', '-profile:v', 'main', '-preset', 'medium', '-b:v', '850k', '-maxrate', '1200k', '-g', '60'],
      ['-c:v', 'libx264', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'veryfast', '-b:v', '850k', '-maxrate', '1200k', '-bufsize', '1700k', '-g', '60'],
    ];
    const start = this.encIdx || 0;
    const tryOne = i => new Promise((res, rej) => {
      const e = encs[i], full = !!e.full, enc = full ? e.args : e;
      const x264 = enc[1] === 'libx264';
      const pre = full ? ['-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda'] : ['-hwaccel', 'auto']; // Dekodieren über die Grafikkarte
      const vf = full ? "scale_cuda=-2:'min(540,ih)':format=nv12,fps=30" : "scale=-2:'min(540,ih)':flags=bicubic,fps=30,format=yuv420p";
      const thr = x264 && this.eco ? ['-threads', '2'] : [];
      // Stimme fürs Handy dazumischen (auf dem PC bleibt sie eine eigene Spur)
      const mix = vox ? ['-i', vox.file, '-filter_complex', vox.game ? '[0:a][1:a]amix=inputs=2:normalize=0:duration=first[ax]' : '[1:a]apad[ax]', '-map', '0:v:0', '-map', '[ax]', '-shortest'] : [];
      const args = ['-hide_banner', '-loglevel', 'error', '-y', ...pre, '-i', input, ...mix,
        '-vf', vf, ...enc, ...thr,
        '-c:a', 'aac', '-b:a', '64k', '-ac', '2', '-ar', '48000', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-frag_duration', '2000000', '-progress', 'pipe:1', '-nostats', output];
      const p = spawn(this.ffmpeg, args, { windowsHide: true });
      lowPriority(p);
      let err = '';
      p.stdout.on('data', d => { const m = /out_time_ms=(\d+)/.exec(String(d)); if (m && duration) onProgress(Math.min(1, +m[1] / 1e6 / duration)); });
      p.stderr.on('data', d => { err = (err + d).slice(-1500); });
      p.on('error', rej);
      p.on('exit', code => code === 0 ? res() : rej(new Error(err.trim().split('\n').pop() || 'ffmpeg ' + code)));
    });
    return (async () => {
      let last;
      for (let i = start; i < encs.length; i++) {
        try { await tryOne(i); this.encIdx = i; return; } catch (e) { last = e; }
      }
      throw last;
    })();
  }

  // ---------- queue ----------
  enqueue(id) {
    const c = lib.find('clip', id); if (!c) return;
    c.cloud = { state: 'queued', t: Date.now() };
    lib.save(); this.emit('library'); this.push(); this.pump();
  }
  setClip(c, patch) { c.cloud = { ...(c.cloud || {}), ...patch }; lib.save(); this.emit('library'); }

  // CPU am Limit → Handy-Versionen erst später erstellen
  setEco(on) {
    this.eco = !!on;
    if (!on) setTimeout(() => this.pump(), 1000);
    this.push();
  }

  async pump() {
    if (this.busy || !this.configured() || !this.loggedIn()) return;
    if (this.eco && this.ecoDefer !== false) { clearTimeout(this._ecoT); this._ecoT = setTimeout(() => this.pump(), 30000); return; }
    const clips = lib.db().clips;
    const next = clips.filter(c => c.cloud && (c.cloud.state === 'queued' || (c.cloud.state === 'error' && Date.now() - (c.cloud.t || 0) > 120000)))
      .sort((a, b) => a.created - b.created)[0];
    if (!next) return;
    this.busy = true;
    try { await this.upload(next); }
    catch (e) {
      console.log('[cloud]', e.message);
      this.setClip(next, { state: 'error', error: String(e.message || e), t: Date.now() });
      this.last = { ok: false, title: next.title, msg: String(e.message || e), t: Date.now() };
    } finally {
      this.busy = false; this.current = null; this.push();
      setTimeout(() => this.pump(), 500);
    }
  }

  async upload(clip) {
    const c = conf();
    let lastR = '';
    const report = (stage, p) => { const k = stage + Math.round(p * 100); if (k === lastR) return; lastR = k; this.current = { id: clip.id, title: clip.title, stage, p: Math.round(p * 100) }; this.setClip(clip, { state: 'uploading', stage, p: Math.round(p * 100) }); this.push(); };
    report('Handy-Version', 0);
    const tmp = path.join(os.tmpdir(), `rewind-m-${clip.id}.mp4`);
    await this.transcode(clip.file, tmp, p => report('Handy-Version', p * 0.6), clip.duration, clip.voice ? { file: clip.voice, game: clip.audio !== false } : null);
    const video = fs.readFileSync(tmp); fs.rm(tmp, () => {});
    let thumb = null; try { if (clip.thumb) thumb = fs.readFileSync(clip.thumb); } catch {}
    const need = video.length + (thumb ? thumb.length : 0);
    const limit = (c.limitGB || DEFAULT_LIMIT) * 1e9;
    if (need > limit) throw new Error('Clip ist größer als das Cloud-Limit');

    // make room: remove oldest cloud clips until the new one fits
    report('Platz prüfen', 0.62);
    let list = (await this.listCloud()).filter(x => x.docId !== clip.id).sort((a, b) => a.created - b.created);
    let used = list.reduce((a, x) => a + (x.bytes || 0), 0);
    while (used + need > limit && list.length) {
      const old = list.shift();
      await this.removeCloud(old);
      used -= old.bytes || 0;
      const local = lib.find('clip', old.docId);
      if (local) this.setClip(local, { state: 'removed', t: Date.now() });
    }

    // video in ~900-KB-Stücken direkt in Firestore
    const parts = Math.ceil(video.length / CHUNK);
    let done = 0;
    const put = async i => {
      await this.setDoc(`clips/${clip.id}/parts/${String(i).padStart(4, '0')}`, { i, data: video.subarray(i * CHUNK, (i + 1) * CHUNK) });
      done++; report('Hochladen', 0.66 + 0.3 * done / parts);
    };
    const idx = [...Array(parts).keys()];
    await Promise.all(Array.from({ length: Math.min(4, parts) }, async () => { while (idx.length) await put(idx.shift()); }));
    if (thumb) await this.setDoc(`thumbs/${clip.id}`, { data: thumb });
    report('Speichern', 0.97);
    const teil = clip.share !== undefined ? clip.share : cfg.get().freunde === 'ja'; if (teil && clip.share === undefined) clip.share = true;   // für Freunde sichtbar
    const doc = {
      id: clip.id, title: clip.title, game: clip.game || '', created: clip.created, duration: clip.duration,
      events: (clip.events || []).map(e => ({ at: Math.round(e.at * 10) / 10, type: e.type, label: e.label, icon: e.icon })),
      parts, chunk: CHUNK, hasThumb: !!thumb, frag: true, codec: 'video/mp4; codecs="avc1.4D401F, mp4a.40.2"',
      bytes: need, videoBytes: video.length, hdBytes: clip.size || 0, uploaded: Date.now(), sharedAt: teil ? Date.now() : 0,
    };
    await this.setDoc(`clips/${clip.id}`, doc);
    used += need;
    await this.setDoc('meta/cloud', { limitBytes: limit, usedBytes: used, count: list.length + 1, updated: Date.now() });
    this.stats = { usedBytes: used, limitBytes: limit, count: list.length + 1 };
    this.setClip(clip, { state: 'done', bytes: need, t: Date.now(), stage: null, p: 100, error: null });
    this.last = { ok: true, title: clip.title, t: Date.now() };
  }

  async removeCloud(doc) {
    const id = doc.docId || doc.id;
    const names = [];
    for (let i = 0; i < (doc.parts || 0); i++) names.push(this.docName(`clips/${id}/parts/${String(i).padStart(4, '0')}`));
    names.push(this.docName(`thumbs/${id}`), this.docName(`clips/${id}`));
    for (let k = 0; k < names.length; k += 400) await this.commit(names.slice(k, k + 400).map(n => ({ delete: n })));
  }

  async refreshStats() {
    if (!this.configured() || !this.loggedIn()) return this.state();
    const list = await this.listCloud();
    const limit = (conf().limitGB || DEFAULT_LIMIT) * 1e9;
    const used = list.reduce((a, x) => a + (x.bytes || 0), 0);
    this.stats = { usedBytes: used, limitBytes: limit, count: list.length };
    try { await this.setDoc('meta/cloud', { limitBytes: limit, usedBytes: used, count: list.length, updated: Date.now() }); } catch {}
    this.push();
    return this.state();
  }

  async deleteFromCloud(id) {
    const list = await this.listCloud();
    const d = list.find(x => x.docId === id);
    if (d) await this.removeCloud(d);
    const local = lib.find('clip', id); if (local) this.setClip(local, { state: 'removed', t: Date.now() });
    return this.refreshStats();
  }

  // connection test: Firestore write + delete
  async test() {
    const steps = [];
    try { await this.setDoc('meta/test', { t: Date.now(), data: Buffer.from('rewind') }); await this.delDoc('meta/test'); steps.push('Firestore schreiben ✓'); }
    catch (e) { throw new Error('Firebase: ' + e.message); }
    await this.refreshStats(); steps.push('Speicher ✓');
    return steps;
  }

  // phone web app with the Firebase config baked in
  exportPhoneApp(dir) {
    const c = conf();
    if (!c.firebase) throw new Error('Zuerst die Firebase-Config einfügen');
    const src = path.join(__dirname, '..', 'mobile');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(src)) {
      let data = fs.readFileSync(path.join(src, f));
      if (f === 'index.html') {
        const config = { firebase: c.firebase, limitGB: c.limitGB || DEFAULT_LIMIT };
        data = Buffer.from(String(data).replace('/*REWIND_CONFIG*/null', JSON.stringify(config)));
      }
      fs.writeFileSync(path.join(dir, f), data);
    }
    return dir;
  }
}

module.exports = { Cloud, parseFirebaseConfig, toFields, fromFields };
