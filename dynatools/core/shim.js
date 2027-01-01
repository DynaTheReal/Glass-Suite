// Lässt eine komplette App (Rewind, GlassDrop …) als Modul in DynaTools laufen.
// Die App glaubt, sie sei allein: eigenes "app", eigene Tasten, Timer, Fenster und Nachrichten.
const E = require('electron'), Module = require('module'), EventEmitter = require('events'), path = require('path'), fs = require('fs');
const mods = new Map();          // id -> Modul
const owner = new Map();         // webContents.id -> Modul
let host = null;                 // Fenster-Funktionen vom Kern

const bound = (o, over) => new Proxy(o, { get(t, k) { if (k in over) return over[k]; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set(t, k, v) { over[k] = v; return true; } });
const inside = (f, d) => f.startsWith(d + path.sep);
const byFile = f => { if (!f) return null; for (const m of mods.values()) if (inside(f, m.dir) || inside(f, m.baseDir)) return m; return null; };

// ---------- Nachrichten: jede App hat ihre eigenen Kanäle ----------
const realHandle = new Set(), realOn = new Set();
function wireHandle(ch) { if (realHandle.has(ch)) return; realHandle.add(ch); E.ipcMain.handle(ch, (e, ...a) => { const m = owner.get(e.sender.id), f = m && m.handlers.get(ch); if (!f) throw new Error('Kein Empfänger: ' + ch); return f(e, ...a); }); }
function wireOn(ch) { if (realOn.has(ch)) return; realOn.add(ch); E.ipcMain.on(ch, (e, ...a) => { const m = owner.get(e.sender.id); if (m) m.ipc.emit(ch, e, ...a); }); }

// ---------- Hauptfenster der App = Seite in DynaTools ----------
class Embedded extends EventEmitter {
  constructor(m, o) {
    super(); this.m = m; this.dead = false; this.wanted = false;
    this.view = new E.WebContentsView({ webPreferences: { ...o.webPreferences, session: m.session } });
    this.view.setBackgroundColor('#00000000'); this.view.setVisible(false);
    this.webContents = this.view.webContents; this.id = this.webContents.id;
    owner.set(this.webContents.id, m); m.embedded = this;
    const css = path.join(m.dir, 'hub.css');
    this.webContents.on('dom-ready', () => { this.webContents.insertCSS(host.themeCss()).catch(() => {}); this.theme(); if (fs.existsSync(css)) this.webContents.insertCSS(fs.readFileSync(css, 'utf8')).catch(() => {}); });
    this.webContents.once('did-finish-load', () => setTimeout(() => { this.ready = true; if (!this.dead) { this.auto = true; this.emit('ready-to-show'); this.auto = false; host.changed(); } }, 60));
    this.webContents.on('render-process-gone', () => { if (!this.dead && !m.stopping) setTimeout(() => { try { this.webContents.reload(); } catch {} }, 800); });
    host.attach(this);
  }
  // gemeinsames Design für alle Apps (Einstellungen von DynaTools)
  theme() { if (!this.dead) this.webContents.executeJavaScript(`(()=>{const d=document.documentElement,t=window.dtTheme=${JSON.stringify(host.theme())};const gold=t.design==='gold';d.dataset.dt=gold?'black':['black','claude'].includes(t.design)||(t.design==='glass'&&t.light)?t.design:'dglass';if(gold||['black','claude','glass'].includes(t.design))delete d.dataset.ds;else d.dataset.ds=t.design;if(gold)d.dataset.dc='gold';else delete d.dataset.dc;d.dataset.dtint=t.tint;dispatchEvent(new Event('dt-theme'))})()`).catch(() => {}); }
  loadFile(f, o) { return this.webContents.loadFile(f, o); }
  show() { host.open(this.m.id, this.auto); } showInactive() { this.show(); } focus() { this.webContents.focus(); }
  hide() { host.hide(); } close() { this.emit('close', { preventDefault() {} }); }
  destroy() { if (this.dead) return; this.dead = true; host.detach(this); owner.delete(this.id); try { this.webContents.close(); } catch {} this.emit('closed'); }
  isDestroyed() { return this.dead; } isVisible() { return !this.dead && host.visible(this.m.id); } isFocused() { return this.isVisible() && host.win().isFocused(); }
  isMinimized() { return host.win().isMinimized(); } restore() { host.win().restore(); } minimize() { host.win().minimize(); }
  isMaximized() { return host.win().isMaximized(); } maximize() { host.win().maximize(); } unmaximize() { host.win().unmaximize(); }
  getBounds() { return host.win().getBounds(); } getSize() { return host.win().getSize(); }
  setIcon() {} setTitle() {} setTitleBarOverlay() {} setBackgroundColor() {} setAlwaysOnTop() {} setMenu() {} flashFrame(b) { host.win().flashFrame(b); }
}

function build(m) {
  const over = {}; m.handlers = new Map(); m.ipc = new EventEmitter(); m.ipc.setMaxListeners(100); m.keys = new Set(); m.windows = new Set(); m.trays = new Set(); m.timers = new Set(); m.offs = [];
  m.session = E.session.fromPartition('persist:' + m.id);
  const ev = m.app = new EventEmitter(); ev.setMaxListeners(100);
  const app = over.app = new Proxy(ev, { get(t, k) {
    if (k in extra) return extra[k]; if (k in t) { const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }
    const v = E.app[k]; return typeof v === 'function' ? v.bind(E.app) : v; }, set(t, k, v) { extra[k] = v; return true; } });
  const extra = {
    getPath: n => n === 'userData' ? m.data : E.app.getPath(n), setPath() {}, setName() {}, getName: () => m.info.name, name: m.info.name, getVersion: () => m.version, isPackaged: false,
    setAppUserModelId() {}, setLoginItemSettings() {}, requestSingleInstanceLock: () => true, releaseSingleInstanceLock() {}, hasSingleInstanceLock: () => true,
    commandLine: { appendSwitch() {}, hasSwitch: () => false, getSwitchValue: () => '' }, userAgentFallback: E.app.userAgentFallback,
    quit: () => host.stop(m.id), exit: () => host.stop(m.id), relaunch() {}, whenReady: () => E.app.whenReady(), isReady: () => E.app.isReady(),
  };
  over.BrowserWindow = function (o = {}) {
    if (o.title === m.info.window && !o.transparent) return new Embedded(m, o);
    const wp = o.webPreferences || {}, w = new E.BrowserWindow({ ...o, webPreferences: { ...wp, partition: undefined, session: wp.partition ? E.session.fromPartition(wp.partition) : m.session } });
    const id = w.webContents.id; owner.set(id, m); m.windows.add(w); w.once('closed', () => { owner.delete(id); m.windows.delete(w); });
    return w;
  };
  over.BrowserWindow.getAllWindows = () => [...m.windows];
  over.ipcMain = {
    handle(ch, f) { m.handlers.set(ch, f); wireHandle(ch); }, removeHandler(ch) { m.handlers.delete(ch); },
    on(ch, f) { m.ipc.on(ch, f); wireOn(ch); return this; }, once(ch, f) { m.ipc.once(ch, f); wireOn(ch); return this; },
    removeListener(ch, f) { m.ipc.removeListener(ch, f); return this; }, removeAllListeners(ch) { m.ipc.removeAllListeners(ch); return this; },
  };
  over.globalShortcut = {
    register(a, f) { let ok = false; try { ok = E.globalShortcut.register(a, f); } catch {} if (ok) m.keys.add(a); return ok; },
    unregister(a) { if (m.keys.delete(a)) E.globalShortcut.unregister(a); }, unregisterAll() { for (const a of [...m.keys]) this.unregister(a); }, isRegistered: a => m.keys.has(a),
  };
  over.globalShortcut.unregisterAll = over.globalShortcut.unregisterAll.bind(over.globalShortcut);
  over.Tray = class extends EventEmitter { constructor() { super(); m.trays.add(this); m.tray = this; } setToolTip(t) { m.tip = t; } setContextMenu(x) { this.menu = x; host.trayChanged(); } setImage() {} destroy() { m.trays.delete(this); } isDestroyed() { return false; } };
  over.Menu = bound(E.Menu, { setApplicationMenu() {}, buildFromTemplate: t => E.Menu.buildFromTemplate(t.filter(i => i.label !== 'Beenden').filter((i, n, l) => !(i.type === 'separator' && (n === l.length - 1 || n === 0)))) });
  const real = w => w instanceof Embedded ? host.win() : w;
  over.dialog = bound(E.dialog, Object.fromEntries(['showOpenDialog', 'showSaveDialog', 'showMessageBox'].map(k => [k, (a, b) => b ? E.dialog[k](real(a), b) : E.dialog[k](a)])));
  const watch = o => ({ on(n, f) { o.on(n, f); m.offs.push(() => o.removeListener(n, f)); return this; }, once(n, f) { o.once(n, f); m.offs.push(() => o.removeListener(n, f)); return this; } });
  // screen und powerMonitor erst anfassen, wenn Electron bereit ist
  for (const n of ['screen', 'powerMonitor']) over[n] = new Proxy({}, { get(_t, k) { const o = E[n], w = watch(o); if (k in w) return w[k]; const v = o[k]; return typeof v === 'function' ? v.bind(o) : v; } });
  over.session = bound(E.session, { defaultSession: m.session });
  over.shell = bound(E.shell, { writeShortcutLink: () => true });
  over.safeStorage = m.info.ownKey ? require('./safestore').open(m.data) : E.safeStorage;
  m.electron = new Proxy({}, { get: (_t, k) => k in over ? over[k] : E[k], has: () => true, ownKeys: () => Reflect.ownKeys(E), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });

  // eigene Timer: beim Ausschalten wird wirklich alles gestoppt
  const T = m.timers, argv = [process.execPath, '--hidden'];
  m.scope = {
    setTimeout: (f, ms, ...a) => { const t = setTimeout((...x) => { T.delete(t); f(...x); }, ms, ...a); T.add(t); return t; },
    setInterval: (f, ms, ...a) => { const t = setInterval(f, ms, ...a); T.add(t); return t; },
    clearTimeout: t => { T.delete(t); clearTimeout(t); }, clearInterval: t => { T.delete(t); clearInterval(t); },
    process: new Proxy(process, { get(t, k) { if (k === 'argv') return argv; if (k === 'exit') return () => host.stop(m.id); const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } }),
    hub: { id: m.id, busy: f => { m.busy = f; }, choice: () => host.choice(m.id), base: m.baseDir, apps: () => host.apps(), open: id => host.openApp(id), nimm: (f, kann) => { m.nimmt = f; m.kann = kann; }, ziele: files => host.ziele(m.id, files), teile: (id, files, opt) => host.teile(id, files, opt), kopiere: files => host.kopiere(files), feedback: (t, n) => host.feedback(t, n), dienst: (n, f) => { (m.dienste = m.dienste || {})[n] = f; }, frag: (id, n, ...a) => host.frag(id, n, ...a) },
  };
}

const PRE = 'const {process,setTimeout,setInterval,clearTimeout,clearInterval,hub:DYNA}=globalThis.__dyna(__filename);';
globalThis.__dyna = f => byFile(f).scope;
const load0 = Module._load, comp0 = Module.prototype._compile;
Module._load = function (req, parent, ...r) { if (req === 'electron' || req === 'electron/main') { const m = parent && byFile(parent.filename); if (m) return m.electron; } return load0.call(this, req, parent, ...r); };
Module.prototype._compile = function (src, file, ...r) { const m = byFile(file); if (m && !file.includes('node_modules')) src = PRE + src; return comp0.call(this, src, file, ...r); };

function start(m) {
  mods.set(m.id, m); m.stopping = false; build(m);
  // Pakete (koffi, mqtt …) liegen nur einmal in der Grundinstallation
  const nm = path.join(m.dir, 'node_modules'), base = path.join(m.baseDir, 'node_modules');
  if (m.dir !== m.baseDir && fs.existsSync(base)) { try { fs.unlinkSync(nm); } catch { try { fs.rmdirSync(nm); } catch {} } try { fs.symlinkSync(base, nm, 'junction'); } catch (e) { console.log('[link]', e.message); } }
  fs.mkdirSync(m.data, { recursive: true });
  require(path.join(m.dir, m.info.main));
}
function stop(m) {
  if (!mods.has(m.id) || m.stopping) return; m.stopping = true;
  for (const e of ['before-quit', 'will-quit']) try { m.app.emit(e, { preventDefault() {} }); } catch (x) { console.log('[stop]', m.id, x.message); }
  for (const t of m.timers) { clearTimeout(t); clearInterval(t); } m.timers.clear();
  for (const f of m.offs) try { f(); } catch {}
  for (const a of m.keys) try { E.globalShortcut.unregister(a); } catch {}
  for (const w of [...m.windows]) try { w.destroy(); } catch {}
  if (m.embedded) m.embedded.destroy(); m.embedded = null;
  m.handlers.clear(); m.ipc.removeAllListeners(); m.app.removeAllListeners(); m.busy = null; m.nimmt = null; m.kann = null; m.dienste = null; m.tray = null;
  for (const k of Object.keys(require.cache)) if ((inside(k, m.dir) || inside(k, m.baseDir)) && !k.includes('node_modules')) delete require.cache[k];
  mods.delete(m.id);
}
module.exports = { start, stop, mods, setHost: h => { host = h; } };
