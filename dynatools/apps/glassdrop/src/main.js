// GlassDrop – Hauptprozess (v1.1: Geräte-Suche + direkte P2P-Übertragung)
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, screen, nativeImage, dialog, globalShortcut, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn, exec } = require('child_process');
const QRCode = require('qrcode');

const HUB = typeof DYNA !== 'undefined'; // läuft als Teil von DynaTools
const VERSION = app.getVersion();
const isHidden = process.argv.includes('--hidden');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', (_e, argv) => { if (!argv.includes('--hidden')) showMain(); });
app.setAppUserModelId('com.glassdrop.app');
// mqtt.js hält Electron sonst für Node.js → normalen Chrome-User-Agent nutzen
app.userAgentFallback = app.userAgentFallback.replace(/ Electron\/\S+/i, '').replace(/ GlassDrop\/\S+/i, '');
// WebRTC/Netz soll auch im versteckten Fenster voll laufen
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
if (process.env.GD_TEST_BROKER) app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');

// ---------- Pfade & Einstellungen ----------
const ROOT = path.join(app.getPath('documents'), 'GlassDrop');
const RECEIVED = path.join(ROOT, 'Empfangen');
const OUTBOX = path.join(app.getPath('userData'), 'outbox');
const TMP = path.join(app.getPath('userData'), 'tmp');
const CFG_FILE = path.join(app.getPath('userData'), 'config.json');
const DB_FILE = path.join(app.getPath('userData'), 'drops.json');
[ROOT, RECEIVED, OUTBOX, TMP].forEach(d => fs.mkdirSync(d, { recursive: true }));
try { for (const f of fs.readdirSync(TMP)) fs.rmSync(path.join(TMP, f), { recursive: true, force: true }); } catch {}

const readJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };
const writeJSON = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
const code6 = () => Array.from(crypto.randomBytes(6), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

let cfg = Object.assign({
  id: crypto.randomBytes(8).toString('hex'),
  name: os.hostname(),
  pairCode: code6(),
  website: '',
  autostart: true, lastVersion: null, firewallDone: false,
  sendPreset: 'original', trusted: [], lastPhone: '', hotkey: 'Home', public: true, lobbies: []
}, readJSON(CFG_FILE, {}));
const saveCfg = () => writeJSON(CFG_FILE, cfg);
saveCfg();
let db = Object.assign({ inbox: [], outbox: null }, readJSON(DB_FILE, {}));
const saveDb = () => writeJSON(DB_FILE, db);

function applyAutostart() { app.setLoginItemSettings({ openAtLogin: !!cfg.autostart, path: process.execPath, args: ['--hidden'] }); }

// ---------- FFmpeg / Qualität ----------
let FFMPEG = null;
try { FFMPEG = require('ffmpeg-static'); if (FFMPEG) FFMPEG = FFMPEG.replace('app.asar', 'app.asar.unpacked'); } catch { FFMPEG = null; }
if (HUB && process.platform === 'win32') FFMPEG = path.join(process.resourcesPath, 'ffmpeg.exe');
const PRESETS = {
  original: null,
  ultra: { short: 2160, img: 3840, crf: 18, q: 2 },
  hoch: { short: 1080, img: 2560, crf: 21, q: 3 },
  mittel: { short: 720, img: 1920, crf: 24, q: 4 },
  klein: { short: 480, img: 1280, crf: 28, q: 6 }
};
const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff', '.heic', '.heif', '.avif', '.gif'];
const VID_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.3gp', '.wmv'];
const kindOf = n => { const e = path.extname(n).toLowerCase(); return IMG_EXT.includes(e) ? 'image' : VID_EXT.includes(e) ? 'video' : 'file'; };
const safeName = n => String(n || 'Datei').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '').slice(0, 180) || 'Datei';

function runFF(args) {
  return new Promise((res, rej) => {
    if (!FFMPEG || !fs.existsSync(FFMPEG)) return rej(new Error('ffmpeg fehlt'));
    const p = spawn(FFMPEG, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', d => { err += d; if (err.length > 8000) err = err.slice(-4000); });
    p.on('close', c => c === 0 ? res() : rej(new Error(err.slice(-400))));
    p.on('error', rej);
  });
}
async function processFile(src, destDir, presetKey, wantedName) {
  const preset = PRESETS[presetKey] || null;
  const kind = kindOf(wantedName), base = path.parse(wantedName).name, ext = path.extname(wantedName).toLowerCase();
  const uniq = name => { let p = path.join(destDir, name), i = 2; while (fs.existsSync(p)) { const pp = path.parse(name); p = path.join(destDir, `${pp.name} (${i++})${pp.ext}`); } return p; };
  if (preset && kind === 'video') {
    const out = uniq(base + '.mp4'), S = preset.short;
    try {
      await runFF(['-y', '-i', src, '-vf', `scale='if(lt(iw,ih),min(iw,${S}),-2)':'if(lt(iw,ih),-2,min(ih,${S}))':flags=lanczos`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(preset.crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-map_metadata', '0', out]);
      fs.rmSync(src, { force: true }); return out;
    } catch { try { fs.rmSync(out, { force: true }); } catch {} }
  } else if (preset && kind === 'image' && !['.heic', '.heif', '.gif'].includes(ext)) {
    const isPng = ext === '.png', out = uniq(base + (isPng ? '.png' : '.jpg')), M = preset.img;
    try {
      const a = ['-y', '-i', src, '-vf', `scale='min(iw,${M})':'min(ih,${M})':force_original_aspect_ratio=decrease:flags=lanczos`, '-frames:v', '1'];
      a.push(...(isPng ? ['-compression_level', '9'] : ['-q:v', String(preset.q)]), out);
      await runFF(a); fs.rmSync(src, { force: true }); return out;
    } catch { try { fs.rmSync(out, { force: true }); } catch {} }
  }
  const out = uniq(wantedName);
  try { fs.renameSync(src, out); } catch { fs.copyFileSync(src, out); fs.rmSync(src, { force: true }); }
  return out;
}
function stamp() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`; }
const fileUrl = p => require('url').pathToFileURL(p).href; // auch mit #, % und ? im Namen

// ---------- Vorschaubilder (bleiben auch, wenn die Datei verschoben wird; können auch HEIC und HEVC) ----------
const THUMBS = path.join(app.getPath('userData'), 'thumbs');
fs.mkdirSync(THUMBS, { recursive: true });
async function makeThumb(f, id) {
  if (f.kind === 'file' || f.thumb || f.noThumb || !fs.existsSync(f.path)) return false;
  const out = path.join(THUMBS, id + (/\.(png|webp|gif)$/i.test(f.name) ? '.png' : '.jpg'));
  const ok = () => { try { return fs.statSync(out).size > 0; } catch { return false; } };
  const tail = ['-map', '0:v:0?', '-frames:v', '1', '-vf', "scale='min(400,iw)':-2", '-q:v', '3', '-update', '1', out];
  for (const a of f.kind === 'video' ? [['-ss', '0.5', '-i', f.path], ['-i', f.path]] : [f.path.match(/\.hei[cf]$/i) ? null : ['-i', f.path]]) {
    if (!a || ok()) break;
    try { await runFF(['-y', ...a, ...tail]); } catch {}
  }
  // HEIC und alles andere: Vorschau von Windows holen
  if (!ok()) try { const i = await nativeImage.createThumbnailFromPath(f.path, { width: 400, height: 400 }); if (!i.isEmpty()) fs.writeFileSync(out, out.endsWith('.png') ? i.toPNG() : i.toJPEG(85)); } catch {}
  if (ok()) f.thumb = out; else f.noThumb = true;
  return true;
}
// Verschobene Dateien wiederfinden: gleicher Name und gleiche Größe in den üblichen Ordnern
const PLACES = () => ['downloads', 'desktop', 'documents', 'pictures', 'videos'].map(k => { try { return app.getPath(k); } catch { return null; } }).filter(Boolean).concat(ROOT, RECEIVED);
const lookedAt = new Map();
function relocate(f) {
  if (fs.existsSync(f.path)) return false;
  if (Date.now() - (lookedAt.get(f.path) || 0) < 20000) return false;
  lookedAt.set(f.path, Date.now());
  for (const d of PLACES()) { const p = path.join(d, f.name); try { const s = fs.statSync(p); if (s.isFile() && s.size === f.size) { f.path = p; f.moved = true; delete f.noThumb; return true; } } catch {} }
  return false;
}
let fixing = false;
async function fixInbox() {
  if (fixing) return; fixing = true; let ch = false;
  try { for (const d of [...db.inbox]) for (let i = 0; i < d.files.length; i++) if (await makeThumb(d.files[i], d.id + '-' + i)) ch = true; } finally { fixing = false; }
  if (ch) { saveDb(); if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('inbox-changed'); }
}

// ---------- Fenster ----------
let mainWin = null, toastWin = null, tray = null, toastTimer = null, pendingOpenDrop = null, askResolve = null;
const ICON = path.join(__dirname, '..', 'build', 'icon.png');

function createMain(show) {
  mainWin = new BrowserWindow({
    width: 1120, height: 720, minWidth: 900, minHeight: 600, show: false, frame: false,
    backgroundColor: '#050506', title: 'GlassDrop', icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, backgroundThrottling: false }
  });
  mainWin.loadFile(path.join(__dirname, 'app', 'app.html'));
  mainWin.on('close', e => { if (!app.isQuitting) { e.preventDefault(); mainWin.hide(); } });
  mainWin.webContents.on('did-finish-load', () => { if (pendingOpenDrop) { mainWin.webContents.send('open-drop', pendingOpenDrop); pendingOpenDrop = null; } });
  if (show) mainWin.once('ready-to-show', () => mainWin.show());
}
function showMain(dropId) {
  if (!mainWin || mainWin.isDestroyed()) { pendingOpenDrop = dropId || null; createMain(true); return; }
  if (dropId) mainWin.webContents.send('open-drop', dropId);
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show(); mainWin.focus();
}
function createToast() {
  toastWin = new BrowserWindow({
    width: 460, height: 132, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  toastWin.setAlwaysOnTop(true, 'screen-saver');
  toastWin.setVisibleOnAllWorkspaces(true);
  toastWin.loadFile(path.join(__dirname, 'app', 'toast.html'));
}
function toastSend(channel, payload, ms) {
  if (!toastWin || toastWin.isDestroyed()) createToast();
  const wa = screen.getPrimaryDisplay().workArea;
  toastWin.setBounds({ x: Math.round(wa.x + (wa.width - 460) / 2), y: wa.y + 6, width: 460, height: 132 });
  const go = () => { toastWin.webContents.send(channel, payload); toastWin.showInactive(); };
  if (toastWin.webContents.isLoading()) toastWin.webContents.once('did-finish-load', go); else go();
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(hideToast, ms);
}
function hideToast() {
  if (!toastWin || toastWin.isDestroyed()) return;
  toastWin.webContents.send('toast-hide');
  setTimeout(() => { try { toastWin.hide(); } catch {} }, 420);
}
function showDropToast(drop) {
  toastSend('toast', {
    id: drop.id, count: drop.files.length, from: drop.from,
    first: drop.files[0] && { name: drop.files[0].name, kind: drop.files[0].kind, url: fileUrl(drop.files[0].path), thumb: drop.files[0].thumb && fileUrl(drop.files[0].thumb) },
    kinds: [...new Set(drop.files.map(f => f.kind))]
  }, 7000);
}

function trayImage() { const img = nativeImage.createFromPath(ICON); return img.isEmpty() ? img : img.resize({ width: 16, height: 16 }); }
function updateTray() {
  if (!tray) return;
  const unseen = db.inbox.filter(d => !d.seen).length;
  tray.setToolTip(`GlassDrop – aktiv${unseen ? ` · ${unseen} neue Drops` : ''}`);
}
function createTray() {
  tray = new Tray(trayImage());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'GlassDrop öffnen', click: () => showMain() },
    { label: 'Empfangen-Ordner', click: () => shell.openPath(RECEIVED) },
    { type: 'separator' },
    { label: 'Beenden', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
  tray.on('click', () => showMain());
  updateTray();
}

// ---------- Firewall (einmalig, für direkte WLAN-Verbindungen) ----------
const FW = HUB ? 'DynaTools' : 'GlassDrop', FWK = HUB ? 'firewallHub' : 'firewallDone';
function setupFirewall() {
  return new Promise(resolve => {
    if (process.platform !== 'win32') return resolve(false);
    const cmd = `netsh advfirewall firewall delete rule name=${FW} & netsh advfirewall firewall add rule name=${FW} dir=in action=allow program="${process.execPath}" profile=any`;
    const ps = `Start-Process cmd -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '/c ${cmd.replace(/'/g, "''")}'`;
    exec(`powershell -NoProfile -Command "${ps.replace(/"/g, '\\"')}"`, { windowsHide: true }, err => {
      if (!err) { cfg[FWK] = true; saveCfg(); }
      resolve(!err);
    });
  });
}

// ---------- Empfangen (Handy → PC), Daten kommen vom Renderer (WebRTC) ----------
const rx = new Map(); // sid -> { req, files:[{tmp,name,ws}], cur }
ipcMain.handle('rx-request', (_e, req) => {
  if (cfg.trusted.includes(req.fromId)) return true;
  // fremdes Gerät → Annehmen/Ablehnen-Popup
  if (askResolve) askResolve(false);
  const n = req.files.length;
  toastSend('toast-ask', { from: req.from, fromType: req.fromType, stranger: !!req.stranger, count: n, total: req.total, kinds: [...new Set(req.files.map(f => kindOf(f.name)))] }, 0);
  return new Promise(res => {
    const t = setTimeout(() => { askResolve = null; hideToast(); res(false); }, 90000);
    askResolve = ok => {
      clearTimeout(t); askResolve = null; hideToast();
      if (ok && !cfg.trusted.includes(req.fromId)) { cfg.trusted.push(req.fromId); saveCfg(); }
      res(ok);
    };
  });
});
ipcMain.on('toast-answer', (_e, ok) => askResolve && askResolve(ok));
ipcMain.handle('rx-start', (_e, sid, req, i) => {
  let s = rx.get(sid);
  if (!s) { s = { req, files: [] }; rx.set(sid, s); }
  const name = safeName(req.files[i].name);
  const tmp = path.join(TMP, crypto.randomBytes(8).toString('hex') + path.extname(name));
  s.cur = { tmp, name, ws: fs.createWriteStream(tmp) };
  s.files[i] = s.cur;
  return true;
});
ipcMain.on('rx-chunk', (_e, sid, buf) => { const s = rx.get(sid); if (s && s.cur) s.cur.ws.write(Buffer.from(buf)); });
ipcMain.handle('rx-end', (_e, sid) => new Promise(res => { const s = rx.get(sid); if (!s || !s.cur) return res(false); s.cur.ws.end(() => res(true)); }));
ipcMain.handle('rx-abort', (_e, sid) => { const s = rx.get(sid); if (!s) return; s.files.forEach(f => { try { f.ws.destroy(); fs.rmSync(f.tmp, { force: true }); } catch {} }); rx.delete(sid); });
ipcMain.handle('rx-finish', async (_e, sid) => {
  const s = rx.get(sid); if (!s) return { ok: false };
  rx.delete(sid);
  const preset = (s.req.meta && s.req.meta.preset) || 'original';
  const dir = path.join(RECEIVED, stamp());
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (const f of s.files.filter(Boolean)) {
    const out = await processFile(f.tmp, dir, preset, f.name);
    files.push({ name: path.basename(out), path: out, size: fs.statSync(out).size, kind: kindOf(out) });
  }
  const drop = { id: Date.now().toString(36), time: Date.now(), from: s.req.from, dir, preset, files, seen: false };
  await Promise.race([Promise.all(files.map((f, i) => makeThumb(f, drop.id + '-' + i))), new Promise(r => setTimeout(r, 4000))]);
  db.inbox.unshift(drop); db.inbox = db.inbox.slice(0, 200); saveDb();
  showDropToast(drop);
  mainWin && mainWin.webContents.send('inbox-changed');
  updateTray();
  return { count: files.length };
});

// ---------- Senden (PC → Handy) ----------
async function prepareOutbox(paths, preset, target) {
  const id = Date.now().toString(36);
  for (const old of fs.readdirSync(OUTBOX)) fs.rmSync(path.join(OUTBOX, old), { recursive: true, force: true });
  const dir = path.join(OUTBOX, id);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (let i = 0; i < paths.length; i++) {
    const src = paths[i];
    if (!fs.existsSync(src) || fs.statSync(src).isDirectory()) continue;
    mainWin && mainWin.webContents.send('send-progress', { i, total: paths.length, name: path.basename(src) });
    const tmp = path.join(TMP, crypto.randomBytes(8).toString('hex') + path.extname(src));
    fs.copyFileSync(src, tmp);
    const out = await processFile(tmp, dir, preset, path.basename(src));
    files.push({ name: path.basename(out), path: out, size: fs.statSync(out).size, kind: kindOf(out) });
  }
  db.outbox = { id, time: Date.now(), preset, files, target: target || '', delivered: [] };
  saveDb();
  return db.outbox;
}
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.heic': 'image/heic', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.pdf': 'application/pdf', '.zip': 'application/zip', '.txt': 'text/plain', '.mp3': 'audio/mpeg' };
const fds = new Map();
ipcMain.handle('read-chunk', (_e, p, start, end) => {
  let fd = fds.get(p);
  if (!fd) { fd = fs.openSync(p, 'r'); fds.set(p, fd); }
  const buf = Buffer.alloc(end - start);
  fs.readSync(fd, buf, 0, end - start, start);
  if (end >= fs.fstatSync(fd).size) { fs.closeSync(fd); fds.delete(p); }
  return buf;
});
const pubOutbox = () => db.outbox && { ...db.outbox, files: db.outbox.files.filter(f => fs.existsSync(f.path)).map(f => ({ ...f, url: fileUrl(f.path), type: MIME[path.extname(f.name).toLowerCase()] || '' })) };

// ---------- IPC ----------
ipcMain.handle('state', async () => {
  let moved = false; for (const d of db.inbox) for (const f of d.files) if (relocate(f)) moved = true;
  if (moved) saveDb();
  setTimeout(fixInbox, 50);
  const link = cfg.website ? cfg.website.replace(/#.*$/, '') + '#c=' + cfg.pairCode : '';
  return {
    version: VERSION, id: cfg.id, name: cfg.name, pairCode: cfg.pairCode, website: cfg.website, link,
    qr: link ? await QRCode.toDataURL(link, { margin: 1, width: 360 }) : null,
    inbox: db.inbox.map(d => ({ ...d, files: d.files.map(f => ({ ...f, url: fileUrl(f.path), thumb: f.thumb && fs.existsSync(f.thumb) ? fileUrl(f.thumb) : '', exists: fs.existsSync(f.path) })) })),
    outbox: pubOutbox(),
    cfg: { autostart: cfg.autostart, firewallDone: cfg[FWK], sendPreset: cfg.sendPreset, lastPhone: cfg.lastPhone, trustedCount: cfg.trusted.length, public: cfg.public, lobbies: cfg.lobbies },
    folder: RECEIVED, justUpdated: app._justUpdated || null, hotkey: cfg.hotkey, hotkeyLabel: keyLabel(cfg.hotkey)
  };
});
ipcMain.handle('mark-seen', (_e, id) => { db.inbox.forEach(d => { if (!id || d.id === id) d.seen = true; }); saveDb(); updateTray(); });
ipcMain.handle('open-path', (_e, p) => shell.openPath(p));
ipcMain.handle('open-drop-dir', (_e, id) => {
  const d = db.inbox.find(x => x.id === id); if (!d) return;
  const m = d.files.find(f => f.moved && fs.existsSync(f.path));
  if (m) return shell.showItemInFolder(m.path);
  return shell.openPath(fs.existsSync(d.dir) ? d.dir : RECEIVED);
});
ipcMain.handle('delete-drop', (_e, id) => {
  const d = db.inbox.find(x => x.id === id);
  if (d) d.files.forEach(f => { if (f.thumb) try { fs.rmSync(f.thumb, { force: true }); } catch {} });
  if (d) { try { fs.rmSync(d.dir, { recursive: true, force: true }); } catch {} }
  db.inbox = db.inbox.filter(x => x.id !== id); saveDb(); updateTray(); return true;
});
const info = p => ({ path: p, name: path.basename(p), size: fs.statSync(p).size, kind: kindOf(p), url: fileUrl(p) });
ipcMain.handle('pick-files', async () => { const r = await dialog.showOpenDialog(mainWin, { properties: ['openFile', 'multiSelections'] }); return r.canceled ? [] : r.filePaths.map(info); });
ipcMain.handle('file-info', (_e, paths) => paths.filter(p => fs.existsSync(p) && fs.statSync(p).isFile()).map(info));
ipcMain.handle('prepare-outbox', async (_e, paths, preset, target) => { cfg.sendPreset = preset; if (target) cfg.lastPhone = target; saveCfg(); await prepareOutbox(paths, preset, target); return pubOutbox(); });
ipcMain.handle('outbox-delivered', (_e, phoneId) => { if (db.outbox) { db.outbox.delivered.push(phoneId); saveDb(); } return pubOutbox(); });
ipcMain.handle('clear-outbox', () => { db.outbox = null; saveDb(); for (const old of fs.readdirSync(OUTBOX)) fs.rmSync(path.join(OUTBOX, old), { recursive: true, force: true }); return true; });
ipcMain.handle('set-cfg', (_e, patch) => {
  const allowed = ['autostart', 'name', 'website', 'lastPhone', 'public', 'lobbies'];
  for (const k of allowed) if (k in patch) cfg[k] = patch[k];
  saveCfg(); if ('autostart' in patch) applyAutostart(); return true;
});
ipcMain.handle('new-code', () => { cfg.pairCode = code6(); cfg.trusted = []; saveCfg(); return cfg.pairCode; });
ipcMain.handle('firewall', () => setupFirewall());
ipcMain.on('win', (_e, a) => { if (!mainWin) return; if (a === 'min') mainWin.minimize(); else if (a === 'max') mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize(); else mainWin.hide(); });
ipcMain.on('toast-click', (_e, id) => { hideToast(); if (id) openGot(id); else showMain(); });

// Bilder in der Zwischenablage: altes und neues Electron (DynaTools) haben verschiedene Befehle dafür
async function clipWriteImage(img) {
  if (clipboard.writeImage) return clipboard.writeImage(img);
  const { ClipboardItem } = require('electron');
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([img.toPNG()], { type: 'image/png' }) })]);
}
async function clipReadImage() {
  if (clipboard.readImage) return clipboard.readImage();
  try { for (const it of await clipboard.read()) { const ty = it.types.find(x => x.startsWith('image/')); if (ty) return nativeImage.createFromBuffer(Buffer.from(await (await it.getType(ty)).arrayBuffer())); } } catch {}
  return null;
}
// ---------- Empfangen-Popup: Datei ansehen und passende Knöpfe ----------
let gotWin = null, gotOpen = false;
const RUN_EXT = ['.exe', '.msi', '.bat', '.cmd', '.com', '.scr', '.ps1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.hta', '.reg', '.lnk', '.msix', '.appx', '.ahk', '.pif', '.cpl'];
const PACK_EXT = ['.zip', '.tar', '.tgz', '.tar.gz'], TXT_EXT = ['.txt', '.md', '.json', '.csv', '.log', '.ini', '.xml', '.yml', '.yaml', '.html', '.css', '.py', '.lua'];
const AUD_EXT = ['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac', '.opus', '.wma'];
const extn = f => /\.tar\.gz$/i.test(f.name) ? '.tar.gz' : path.extname(f.name).toLowerCase();
const HUBT = typeof DYNA !== 'undefined' && DYNA.nimm ? DYNA : null;
if (HUBT) HUBT.nimm(files => { showMain(); mainWin.webContents.send('add-files', files.map(info)); });
function actionsFor(f) { const l = actionsFor0(f); if (HUBT && l.length && !/\.(exe|msi|apk)$/i.test(f.path)) for (const z of HUBT.ziele([f.path])) l.push(['an:' + z.id, z.text]); return l; }
function actionsFor0(f) {
  const e = extn(f), save = ['save', 'In Downloads speichern'], dir = ['explorer', 'Im Explorer zeigen'], as = ['saveas', 'Speichern unter …'], cp = ['copyfile', 'Datei kopieren'];
  if (!fs.existsSync(f.path)) return [];
  if (e === '.exe' || e === '.msi') return [['run', (e === '.exe' ? 'EXE' : 'Installer') + ' herunterladen und ausführen'], ['save', 'Nur herunterladen'], dir, as, cp];
  if (RUN_EXT.includes(e)) return [save, ['run', 'Speichern und ausführen'], dir, cp];
  if (f.kind === 'image') return [['open', 'Bild öffnen'], save, ['copyimg', 'Bild kopieren'], dir, as];
  if (f.kind === 'video') return [['open', 'Video abspielen'], save, cp, dir, as];
  if (AUD_EXT.includes(e)) return [['open', 'Anhören'], save, cp, dir, as];
  if (PACK_EXT.includes(e)) return [['unzip', 'Entpacken und Ordner öffnen'], ['open', 'Öffnen'], save, dir, cp];
  if (e === '.apk') return [save, dir, as, cp];
  if (TXT_EXT.includes(e)) return [['open', 'Öffnen'], ['copytext', 'Text kopieren'], save, dir, as];
  return [['open', 'Öffnen'], save, dir, as, cp];
}
const pubDrop = d => ({ id: d.id, from: d.from, files: d.files.map(f => ({ name: f.name, size: f.size, kind: f.kind, ext: path.extname(f.name).slice(1, 6).toUpperCase(), url: fileUrl(f.path), thumb: f.thumb && fs.existsSync(f.thumb) ? fileUrl(f.thumb) : '', exists: fs.existsSync(f.path), run: RUN_EXT.includes(extn(f)), actions: actionsFor(f) })) });
function createGot() {
  gotWin = new BrowserWindow({
    width: 516, height: 520, frame: false, transparent: true, resizable: false, movable: false, show: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false, title: 'GlassDrop',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  gotWin.setAlwaysOnTop(true, 'screen-saver');
  gotWin.on('closed', () => { gotWin = null; gotOpen = false; });
  gotWin.loadFile(path.join(__dirname, 'app', 'got.html'));
}
function openGot(id, i) {
  const d = db.inbox.find(x => x.id === id); if (!d) return showMain();
  d.files.forEach(relocate);
  if (!gotWin || gotWin.isDestroyed()) createGot();
  d.seen = true; saveDb(); updateTray();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('inbox-changed');
  const go = () => { gotOpen = true; placeGot(gotWin.getBounds().height); gotWin.webContents.send('got', pubDrop(d), i || 0); gotWin.show(); gotWin.focus(); };
  if (gotWin.webContents.isLoading()) gotWin.webContents.once('did-finish-load', go); else go();
}
function placeGot(h) {
  const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  gotWin.setBounds({ x: Math.round(a.x + (a.width - 516) / 2), y: a.y, width: 516, height: Math.min(Math.round(h), a.height) });
}
const isGot = e => gotWin && !gotWin.isDestroyed() && e.sender === gotWin.webContents;
ipcMain.on('got-size', (e, h) => { if (isGot(e) && h > 100 && h < 1200) placeGot(h); });
ipcMain.on('got-close', e => { if (isGot(e)) { gotOpen = false; gotWin.hide(); } });
ipcMain.on('show-drop', (_e, id, i) => openGot(id, i));
const freeName = (dir, name) => { const p = path.parse(name); let o = path.join(dir, name), i = 2; while (fs.existsSync(o)) o = path.join(dir, `${p.name} (${i++})${p.ext}`); return o; };
async function toDownloads(f) {
  const dir = app.getPath('downloads');
  if (path.dirname(f.path).toLowerCase() === dir.toLowerCase()) return f.path; // liegt schon dort
  const same = path.join(dir, f.name);
  if (f.saved && fs.existsSync(f.saved) && fs.statSync(f.saved).size === f.size) return f.saved;
  const out = freeName(dir, path.basename(same)); await fs.promises.copyFile(f.path, out); f.saved = out; saveDb(); return out;
}
const psRun = (cmd, file, o = {}) => new Promise((res, rej) => exec(`powershell -NoProfile -NonInteractive -STA -Command "${cmd}"`, { windowsHide: true, timeout: o.ms || 15000, env: { ...process.env, GD_FILE: file, GD_OUT: o.GD_OUT || '' } }, e => e ? rej(e) : res()));
const opened = async (p, ok) => { const e = await shell.openPath(p); return e ? { err: 'Windows konnte die Datei nicht öffnen.' } : { ok, close: true }; };
ipcMain.handle('drop-act', async (e, id, i, a) => {
  if (!isGot(e)) return { err: 'Das hat nicht geklappt.' };
  const d = db.inbox.find(x => x.id === id), f = d && d.files[i];
  if (!f) return { err: 'Die Datei gibt es nicht mehr.' };
  try {
    if (a === 'all') { let n = 0; for (const x of d.files) if (fs.existsSync(x.path)) { await toDownloads(x); n++; } return { ok: n + ' Dateien in Downloads gespeichert', close: true }; }
    if (!fs.existsSync(f.path)) return { err: 'Die Datei wurde verschoben oder gelöscht.' };
    if (!actionsFor(f).some(x => x[0] === a)) return { err: 'Das geht mit dieser Datei nicht.' };
    if (a.startsWith('an:')) { HUBT.teile(a.slice(3), [f.path]).catch(() => {}); return { ok: 'Geöffnet', close: true }; }
    if (a === 'open') return await opened(f.path, 'Geöffnet');
    if (a === 'run') return await opened(await toDownloads(f), 'In Downloads gespeichert und gestartet');
    if (a === 'save') { await toDownloads(f); return { ok: 'In Downloads gespeichert', close: true }; }
    if (a === 'explorer') { shell.showItemInFolder(f.path); return { ok: 'Im Explorer geöffnet', close: true }; }
    if (a === 'saveas') {
      const r = await dialog.showSaveDialog(gotWin, { defaultPath: path.join(app.getPath('downloads'), f.name) });
      if (r.canceled || !r.filePath) return { cancel: true };
      if (path.resolve(r.filePath) !== path.resolve(f.path)) await fs.promises.copyFile(f.path, r.filePath);
      return { ok: 'Gespeichert', close: true };
    }
    if (a === 'copyimg') {
      let img = nativeImage.createFromPath(f.path);
      if (img.isEmpty()) { const t = path.join(TMP, 'copy.png'); try { await runFF(['-y', '-i', f.path, '-frames:v', '1', '-update', '1', t]); img = nativeImage.createFromPath(t); } catch {} }
      if (img.isEmpty()) return { err: 'Dieses Bild kann ich nicht kopieren.' };
      await clipWriteImage(img); return { ok: 'Bild kopiert, mit Strg + V einfügen', close: true };
    }
    if (a === 'copytext') { if (f.size > 5e6) return { err: 'Der Text ist zu groß zum Kopieren.' }; await clipboard.writeText(fs.readFileSync(f.path, 'utf8').replace(/^\ufeff/, '')); return { ok: 'Text kopiert', close: true }; }
    if (a === 'copyfile') { if (HUBT) await HUBT.kopiere([f.path]); else await psRun('Set-Clipboard -LiteralPath $env:GD_FILE', f.path); return { ok: 'Datei kopiert, mit Strg + V einfügen', close: true }; }
    if (a === 'unzip') {
      const out = freeName(app.getPath('downloads'), f.name.replace(/(\.tar)?\.[^.]+$/i, '') || 'Entpackt'); fs.mkdirSync(out, { recursive: true });
      const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
      let ok = await new Promise(res => { const p = spawn(tar, ['-xf', f.path, '-C', out], { windowsHide: true, stdio: 'ignore' }); p.on('error', () => res(false)); p.on('close', c => res(c === 0)); });
      if (!ok && extn(f) === '.zip' && process.platform === 'win32') ok = await psRun("Expand-Archive -LiteralPath $env:GD_FILE -DestinationPath $env:GD_OUT -Force -ErrorAction Stop", f.path, { GD_OUT: out, ms: 180000 }).then(() => true, () => false);
      if (!ok) { fs.rmSync(out, { recursive: true, force: true }); return { err: 'Entpacken hat nicht geklappt. Nimm „Öffnen“.' }; }
      return await opened(out, 'Entpackt in Downloads');
    }
  } catch { return { err: 'Das hat nicht geklappt.' }; }
});
ipcMain.on('drop-drag', (e, id, i) => {
  const d = isGot(e) && db.inbox.find(x => x.id === id), f = d && d.files[i]; if (!f || !fs.existsSync(f.path)) return;
  let ic = nativeImage.createFromPath(f.thumb && fs.existsSync(f.thumb) ? f.thumb : ICON); if (ic.isEmpty()) ic = nativeImage.createFromPath(ICON);
  try { e.sender.startDrag({ file: f.path, icon: ic.resize({ width: 64 }) }); } catch {}
});
ipcMain.on('toast-close', () => { if (askResolve) askResolve(false); hideToast(); });
ipcMain.on('info-toast', (_e, p) => toastSend('toast-info', p, 4500));


// ---------- Drop-Popup (globale Taste, Standard Pos1) ----------
let popupWin = null, popupOpen = false, lastPhones = [];
const POP_MARGIN = 28;
const keyLabel = acc => String(acc || '').split('+').map(k => ({ Home: 'Pos1', End: 'Ende', CommandOrControl: 'Strg', Control: 'Strg', Ctrl: 'Strg', Shift: 'Umschalt', Alt: 'Alt', PageUp: 'Bild↑', PageDown: 'Bild↓', Insert: 'Einfg', Delete: 'Entf', Space: 'Leertaste' }[k] || k)).join(' + ');
function createPopup() {
  popupWin = new BrowserWindow({
    width: 640, height: 470, frame: false, transparent: true, resizable: false, movable: false, show: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  popupWin.setVisibleOnAllWorkspaces(true);
  popupWin.loadFile(path.join(__dirname, 'app', 'popup.html'));
}
function placePopup(w, h) {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const W = w + POP_MARGIN * 2, H = h + POP_MARGIN + 30;
  popupWin.setBounds({ x: Math.round(d.x + (d.width - W) / 2), y: d.y, width: W, height: H });
}
function togglePopup() {
  if (!popupWin || popupWin.isDestroyed()) createPopup();
  if (popupOpen) { popupWin.webContents.send('popup-close'); popupOpen = false; return; }
  popupOpen = true;
  const go = () => {
    const cur = popupWin.getBounds();
    if (!popupWin.isVisible()) placePopup(580, 140);
    popupWin.show(); popupWin.focus();
    popupWin.webContents.send('popup-open', { hotkey: cfg.hotkey, hotkeyLabel: keyLabel(cfg.hotkey), preset: cfg.sendPreset, phones: lastPhones, lastPhone: cfg.lastPhone, pairCode: cfg.pairCode, public: cfg.public, lobbies: cfg.lobbies });
  };
  if (popupWin.webContents.isLoading()) popupWin.webContents.once('did-finish-load', go); else go();
}
let shrinkT = null;
ipcMain.on('popup-size', (_e, w, h) => {
  if (!popupWin) return;
  const b = popupWin.getBounds(), W = w + POP_MARGIN * 2, H = h + POP_MARGIN + 30;
  clearTimeout(shrinkT);
  // größer sofort, kleiner erst nach der Animation (sonst wird die Form abgeschnitten)
  if (W >= b.width && H >= b.height) placePopup(w, h);
  else if (W > b.width || H > b.height) placePopup(Math.max(w, b.width - POP_MARGIN * 2), Math.max(h, b.height - POP_MARGIN - 30));
  shrinkT = setTimeout(() => popupOpen && placePopup(w, h), 600);
});
if (process.env.GD_TEST_BROKER) ipcMain.on('test-toggle', () => togglePopup());
ipcMain.on('popup-hidden', () => { popupOpen = false; if (popupWin) popupWin.hide(); });
ipcMain.on('popup-to-app', async (_e, paths) => { showMain(); mainWin.webContents.send('add-files', paths.filter(p => fs.existsSync(p)).map(info)); });
ipcMain.handle('quick-send', async (_e, paths, preset, target) => {
  cfg.sendPreset = preset; if (target) cfg.lastPhone = target; saveCfg();
  await prepareOutbox(paths, preset, target);
  mainWin && mainWin.webContents.send('outbox-updated', pubOutbox());
  return true;
});
ipcMain.on('phones', (_e, list) => { lastPhones = list; popupWin && !popupWin.isDestroyed() && popupWin.webContents.send('phones', list); });
ipcMain.on('deliver-status', (_e, st) => { popupWin && !popupWin.isDestroyed() && popupWin.webContents.send('deliver-status', st); });

function registerHotkey(acc) {
  globalShortcut.unregisterAll();
  try { if (acc && globalShortcut.register(acc, togglePopup)) return true; } catch {}
  return false;
}
ipcMain.handle('set-hotkey', (_e, acc) => {
  const old = cfg.hotkey;
  if (registerHotkey(acc)) { cfg.hotkey = acc; saveCfg(); return { ok: true, label: keyLabel(acc) }; }
  registerHotkey(old);
  return { ok: false, label: keyLabel(old) };
});
ipcMain.handle('pause-hotkey', (_e, on) => { if (on) globalShortcut.unregisterAll(); else registerHotkey(cfg.hotkey); });

// ---------- Zwischenablage → Dateien ----------
const CLIP = path.join(app.getPath('userData'), 'clipboard');
fs.mkdirSync(CLIP, { recursive: true });
function clipFileList() {
  return new Promise(res => {
    if (process.platform !== 'win32') return res([]);
    const ps = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }";
    exec(`powershell -NoProfile -NonInteractive -Command "${ps}"`, { windowsHide: true, timeout: 6000 }, (err, out) => {
      res(err ? [] : String(out).split(/\r?\n/).map(s => s.trim()).filter(p => p && fs.existsSync(p) && fs.statSync(p).isFile()));
    });
  });
}
ipcMain.handle('clipboard-files', async () => {
  const files = await clipFileList();
  if (files.length) return files.map(info);
  const img = await clipReadImage();
  if (img && !img.isEmpty()) {
    const p = path.join(CLIP, `Zwischenablage ${stamp()}.png`);
    fs.writeFileSync(p, img.toPNG()); return [info(p)];
  }
  const txt = await clipboard.readText();
  if (txt && txt.trim()) {
    const lines = txt.split(/\r?\n/).map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
    const asPaths = lines.filter(p => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch { return false; } });
    if (asPaths.length && asPaths.length === lines.length) return asPaths.map(info);
    const p = path.join(CLIP, `Text ${stamp()}.txt`);
    fs.writeFileSync(p, txt, 'utf8'); return [info(p)];
  }
  return [];
});

if (HUB) DYNA.busy(async () => rx.size > 0 || popupOpen || gotOpen || !!(toastWin && !toastWin.isDestroyed() && toastWin.isVisible()) || !!askResolve || !!(mainWin && !mainWin.isDestroyed() && await mainWin.webContents.executeJavaScript('sending||selected.length>0')));
// ---------- Start ----------
app.whenReady().then(() => {
  const firstRun = !cfg.lastVersion;
  if (HUB) cfg.lastVersion = VERSION; // kein „Update installiert“-Fenster in DynaTools
  if (cfg.lastVersion !== VERSION) { app._justUpdated = { from: cfg.lastVersion, to: VERSION, firstRun }; cfg.lastVersion = VERSION; saveCfg(); }
  applyAutostart();
  createTray();
  createToast();
  createPopup();
  createGot();
  registerHotkey(cfg.hotkey);
  createMain(!isHidden || !!app._justUpdated);
  // höchstens einmal von selbst fragen, danach nur noch über den Knopf
  if (!cfg[FWK] && !(HUB && cfg.firewallAsked)) { if (HUB) { cfg.firewallAsked = true; saveCfg(); } setTimeout(() => setupFirewall(), 2000); }
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* läuft im Hintergrund weiter */ });
