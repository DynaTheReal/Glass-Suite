const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, nativeImage, shell, screen, dialog, session, desktopCapturer, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const cfg = require('./config');
const lib = require('./library');
const updater = require('./updater');
const sys = require('./system');
const { Recorder } = require('./recorder');
const { AudioRing } = require('./audio');
const { SysAudio } = require('./sysaudio');
const { Detector } = require('./detector');
const { Cloud } = require('./cloud');
const { ScreenRec } = require('./screenrec');
const { exportEdit } = require('./editor');
const { CpuGuard } = require('./perf');
const FS = require('./fullscreen');
const win = require('./win');
const DL = require('./diaglog');

const HUB = typeof DYNA !== 'undefined'; // Rewind läuft als Teil von DynaTools
const ROOT = path.join(__dirname, '..');
const UI = path.join(ROOT, 'ui');
const ICON = path.join(ROOT, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
function logoNo() { const n = +(cfg.get().logo || 1); return n >= 1 && n <= 4 ? n : 1; }
function logoIcon() { return path.join(ROOT, 'assets', `logo${logoNo()}${process.platform === 'win32' ? '.ico' : '.png'}`); }
// Logo gewechselt → Fenster, Tray und Verknüpfungen (Desktop/Startmenü) umstellen
function applyLogo() {
  const n = logoNo();
  try { if (mainWin && !mainWin.isDestroyed()) mainWin.setIcon(nativeImage.createFromPath(logoIcon())); } catch {}
  try { if (tray) tray.setImage(nativeImage.createFromPath(path.join(ROOT, 'assets', `tray${n}.png`))); } catch {}
  if (process.platform !== 'win32') return;
  try {
    const dst = path.join(app.getPath('userData'), `logo-${n}.ico`);
    if (!fs.existsSync(dst)) fs.copyFileSync(path.join(ROOT, 'assets', `logo${n}.ico`), dst);
    const { startMenu, desktop } = sys.shortcutPaths();
    for (const l of [startMenu, desktop]) if (l && fs.existsSync(l)) shell.writeShortcutLink(l, 'update', { icon: n === 1 ? sys.EXE : dst, iconIndex: 0 });
  } catch (e) { DL.log('[logo]', e.message); }
}

function ffmpegPath() {
  if (process.env.REWIND_FFMPEG) return process.env.REWIND_FFMPEG;
  if (process.platform !== 'win32') return 'ffmpeg';
  const packed = path.join(process.resourcesPath, 'ffmpeg.exe');
  if (fs.existsSync(packed)) return packed;
  return path.join(ROOT, 'bin', 'ffmpeg.exe');
}

let mainWin = null, popupWin = null, captureWin = null, tray = null;
let fsw = null, fsIssue = null, fsSeenAt = 0, fsPaused = null, fsF8 = null;
const borderlessDone = new Set();
const diag = { audio: true, popup: true, keys: true, watchers: true }; // Fehlersuche: Teile live an/aus
let sysAudio = null, nativeTon = false;
let recorder, audio, voice, detector, freunde, cloud, screenRec, FFMPEG, guard, ocrSkip = 0;
let countdownWin = null, indicatorWin = null;
let fortnite = false, quitting = false, updateInfo = null, lastEvent = null;
let pending = null, popupHideTimer = null, nativeSize = { w: 1920, h: 1080 };
const watch = { hash: '', changed: Date.now(), since: Date.now(), acts: [] };
let frozenBusy = false, frozenWarned = false;
async function checkFrozen() {
  if (frozenBusy || !recorder || recorder.state !== 'rec' || !hook || recorder.blocked) return;
  const now = Date.now();
  watch.acts = watch.acts.filter(t => now - t < 20000);
  // Bild steht 20 s still, obwohl du aktiv Maus/Tastatur benutzt …
  if (now - watch.since < 25000 || now - watch.changed < 20000 || watch.acts.length < 12) return;
  frozenBusy = true;
  try {
    // … und es läuft gerade wirklich ein Spiel im Vordergrund (YouTube/Browser/Desktop wird ignoriert)
    const game = await sys.gameInFront();
    if (!game) { watch.changed = Date.now(); return; }
    const from = recorder.encoder ? recorder.encoder.label : '?';
    const ok = recorder.switchMethod();
    console.log('[watch] Bild eingefroren in', game, 'bei', from, ok ? '→ Methode gewechselt (still)' : '→ keine weitere Methode');
    watch.since = Date.now(); watch.changed = Date.now();
    // Keine Meldung mehr – der Wächter arbeitet komplett still im Hintergrund
  } finally { frozenBusy = false; }
}
const startArgs = process.argv.slice(1);

function run() {
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  app.on('second-instance', (_e, argv) => {
    if (argv.includes('--uninstall')) return doUninstall();
    showMain();
  });
  app.on('window-all-closed', e => { /* keep running in background */ });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); try { sysAudio && sysAudio.stop(); } catch {} try { recorder && recorder.stop(true); } catch {} try { detector && detector.stop(); } catch {} });
  if (HUB) DYNA.busy(async () => updBlocked() || exportsNow > 0 || !!(mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && await mainWin.webContents.executeJavaScript("['editor','player'].includes(page)||!document.querySelector('#setup').hidden")));
  app.whenReady().then(start).catch(e => console.log('[start] failed', e));
}

// In DynaTools passiert vor der Einrichtung noch nichts: keine Aufnahme, keine Tasten
const live = () => !HUB || !!cfg.get().setupDone;
const recAgain = () => { if (live()) recorder.restart(); };
function goLive() { if (!process.env.REWIND_NOREC) { recorder.start(); startTon(); } setupKeyboard(); pushStatus(); }

async function start() {
  // Rewind reagiert immer sofort auf F8 – auch wenn der PC gerade hochfährt
  try { os.setPriority(process.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch {}
  cfg.load(); lib.load();
  DL.init(app);
  // Gesperrte Aufnahme-Methoden bei jedem Start wieder freigeben (Wächter schaltet im Spiel still um)
  if ((cfg.get().badCapture || []).length) cfg.set({ badCapture: [], encoder: null });
  FFMPEG = ffmpegPath();
  const s = cfg.get();
  if (startArgs.includes('--uninstall')) return doUninstall();
  try { fs.mkdirSync(s.folder, { recursive: true }); } catch {}

  const d = screen.getPrimaryDisplay();
  nativeSize = { w: Math.round(d.size.width * d.scaleFactor / 2) * 2, h: Math.round(d.size.height * d.scaleFactor / 2) * 2 };

  audio = new AudioRing(); audio.setKeep((s.bufferMin * 60 + 20) * 1000);
  voice = new AudioRing(); voice.setKeep((s.bufferMin * 60 + 20) * 1000);
  detector = new Detector();
  detector.on('event', ev => { lastEvent = ev; send(mainWin, 'event', ev); });
  recorder = new Recorder({ ffmpeg: FFMPEG, native: nativeSize, wantOcr: () => true, getMonitor: clipMonitor });
  recorder.on('monitor', m => { nativeSize = { w: m.w, h: m.h }; });
  screen.on('display-added', recAgain); screen.on('display-removed', recAgain);
  recorder.on('state', () => pushStatus());
  recorder.on('frame', f => {
    // Einfrier-Wächter: ändert sich das Bild nicht, obwohl gespielt wird?
    const h = require('crypto').createHash('md5').update(f.data).digest('hex');
    if (h !== watch.hash) { watch.hash = h; watch.changed = Date.now(); }
    // GPU-Modus: Texterkennung nur noch 1× pro Sekunde
    if (guard && guard.eco && (ocrSkip++ % 2)) return;
    if (detectionActive()) detector.process(f);
  });
  recorder.on('state', st => { DL.log('[aufnahme]', st, recorder.encoder ? recorder.encoder.id : ''); if (st === 'rec') { watch.since = Date.now(); watch.changed = Date.now(); } });
  setInterval(checkFrozen, 3000);
  if (!process.env.REWIND_NOREC && live()) recorder.start();
  cloud = new Cloud({ ffmpeg: FFMPEG });
  cloud.on('state', st => send(mainWin, 'cloud', st));
  cloud.on('library', () => { clearTimeout(cloud._lt); cloud._lt = setTimeout(() => send(mainWin, 'library', lib.view()), 250); });
  freunde = new (require('./freunde').Freunde)(cloud, st => send(mainWin, 'freunde', st), m => {
    const t = m.art === 'anfrage' ? { title: `${m.name} will dein Freund sein`, sub: 'Annehmen kannst du in Rewind unter „Profil“' } : { title: `${m.name} ist jetzt dein Freund`, sub: 'Deine Anfrage wurde angenommen' }; DL.log('[freunde]', m.art);
    const los = n => { if (pending && n < 40) return setTimeout(() => los(n + 1), 1500); if (mainWin && !mainWin.isDestroyed() && mainWin.isFocused()) return send(mainWin, 'toast', t.title); showPopup({ mode: 'freund', size: 'normal', ...t }, 5500); }; frReihe = Math.max(Date.now(), frReihe + 6200); setTimeout(() => los(0), frReihe - Date.now());
  });
  freunde.horche();
  setTimeout(() => cloud.pump(), 45000); // Upload erst, wenn der PC fertig hochgefahren ist
  setupGuard();
  setupFullscreen();
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => { monCache = null; });
  screenRec = new ScreenRec({ ffmpeg: FFMPEG });
  screenRec.on('state', st => { send(mainWin, 'rec', st); send(indicatorWin, 'ind', st); });
  screenRec.on('autostop', () => stopScreenRec());
  screenRec.on('crashed', () => { hideIndicator(); screenRec.set('idle'); showPopup({ mode: 'error', title: 'Aufnahme abgebrochen', sub: 'Der Encoder hat sich beendet' }, 3500); });
  if (live()) setupKeyboard();

  setupIpc();
  setupRecIpc();
  if (live()) registerHotkeys();
  createTray();
  createPopup();
  if (!process.env.REWIND_NOREC && live()) startTon();

  setInterval(checkFortnite, 4000); checkFortnite();
  if (!HUB) { setInterval(checkUpdate, 15000); checkUpdate(); } // in DynaTools kommen Updates von dort
  try { updater.cleanup(app.getVersion()); } catch {}
  if (!HUB) { setTimeout(checkRemote, 6000); setInterval(checkRemote, 30 * 60000); }
  if (!HUB) setInterval(() => { if (mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && Date.now() - remoteAt > 110000) checkRemote(); }, 10000); // App offen: alle 2 Minuten
  ipcMain.on('ui:ready', () => { uiWait(); uiReadyOk(); }); ipcMain.on('update:cancel', () => updater.cancel());
  setInterval(pushStatus, 1000);

  if (sys.IS_WIN && app.isPackaged) sys.setAutostart(!!s.autostart);

  const updated = startArgs.find(a => a.startsWith('--updated'));
  if (!s.setupDone || !startArgs.includes('--hidden') || updated) showMain(updated ? { toast: `Rewind wurde auf Version ${app.getVersion()} aktualisiert` } : null);
  devHooks();
}

// ---------- Vollbild-Wächter ----------
const FN_PROC = 'fortniteclient-win64-shipping';
function gameName(proc) { return sys.KNOWN[proc] || (proc === 'javaw' || proc === 'java' ? 'Minecraft' : proc); }
const glTries = new Map();
function fixGlFullscreen(st) {
  const t = glTries.get(st.id) || { n: 0, last: 0 };
  if (t.n >= 4 || Date.now() - t.last < 1200) return;
  t.n++; t.last = Date.now(); glTries.set(st.id, t);
  const ok = win.unexclusive(st.hwnd, st.mon);
  DL.log('[fix] Vollbild entschärft (+1 px)', st.proc, ok ? 'ok' : 'ging nicht', 'Versuch', t.n);
}
function setupFullscreen() {
  fsIssue = cfg.get().fsIssue || null;
  fsw = new FS.FullscreenWatch();
  DL.watchCursor(() => fsw.state, () => win.cursorInfo());
  // Auto-Randlos: Spiel läuft im Fenster → Rewind macht daraus Vollbild ohne Rand (Maus + Clips gehen)
  const tryBorderless = st => {
    if (!st || !st.hwnd || st.cover || !st.proc) return;
    if (!(cfg.get().autoBorderless || []).includes(st.proc)) return;
    if (!win.hasCaption(st.hwnd)) return;
    const id = st.id;
    setTimeout(() => {
      const now = fsw.state; if (now.id !== id || now.cover) return;
      const ok = win.makeBorderless(now.hwnd, now.mon);
      borderlessDone.add(id);
      DL.log('[randlos]', now.proc, ok ? 'Fenster → Randlos-Vollbild' : 'ging nicht');
    }, 700);
  };
  fsw.on('change', (st, old) => {
    tryBorderless(st);
    DL.log('[vorne]', `${st.proc || '?'} klasse=${st.cls} vollbild=${st.cover ? 'ja' : 'nein'} quns=${st.quns}${st.hostile ? ' → NICHT ABFILMBAR' : ''}`);
    // Vollbild-Spiel, das sich nicht abfilmen lässt (z. B. Minecraft/Geometry Dash im Vollbild, echtes D3D-Vollbild):
    // Aufnahme SOFORT komplett aus. Eine laufende Bildschirmaufnahme lässt dort den Mauszeiger verschwinden.
    // OpenGL-Spiel im echten Vollbild → automatisch 1 px größer machen (nichts einstellen nötig)
    if (st.hostile && st.gl) fixGlFullscreen(st);
    // Fortnite im echten Vollbild → beim nächsten Schließen automatisch auf „Windowed Fullscreen“ stellen
    if (st.hostile && st.proc === FN_PROC && !cfg.get().fixFortniteOnExit && !cfg.get().noAutoFix) { cfg.set({ fixFortniteOnExit: true }); DL.log('[fix] Fortnite wird beim Schließen auf Fenster-Vollbild gestellt'); }
    if (st.hostile && !fsPaused) {
      fsPaused = st.proc || 'spiel';
      recorder.block(true);
      DL.log('[fs] Aufnahme aus (Vollbild-Spiel):', fsPaused);
      // falls der Zeiger schon „hängt“: neu laden
      setTimeout(() => { const ok = win.refreshCursor(); DL.log('[maus] Zeiger neu geladen', ok); }, 500);
      setTimeout(() => win.refreshCursor(), 2000);
      if (st.exclusive || st.hostile) {
        fsSeenAt = Date.now();
        // Hinweis in der App nur, wenn die Automatik nach 6 s nicht geklappt hat
        const id0 = st.id;
        setTimeout(() => { if (fsw.state.hostile && fsw.state.id === id0) { const st2 = fsw.state;
        const auto = (cfg.get().autoBorderless || []).includes(st2.proc);
        fsIssue = { proc: st2.proc, exe: st2.exe, game: gameName(st2.proc), gl: st2.gl, auto, fix: st2.proc === FN_PROC ? 'fortnite' : st2.gl ? 'borderless' : null, at: Date.now() };
        cfg.set({ fsIssue }); pushStatus(); } }, 6000);
      }
      pushStatus();
    } else if (!st.hostile && fsPaused) {
      DL.log('[fs] Vollbild vorbei → Aufnahme läuft weiter');
      fsPaused = null;
      setTimeout(() => { if (!fsPaused) recorder.block(false); }, 800);
      // jetzt (außerhalb vom Spiel) prüfen, ob Windows-Vollbildoptimierungen aus sind → Fix anbieten
      const it = fsIssue;
      if (it && it.exe && !it.fix) FS.fsoDisabled(it.exe).then(d => { if (d && fsIssue === it) { it.fix = 'fso'; cfg.set({ fsIssue: it }); pushStatus(); } });
      pushStatus();
    } else pushStatus();
  });
  setInterval(() => { if (fsw.state.hostile) { fsSeenAt = Date.now(); if (fsw.state.gl) fixGlFullscreen(fsw.state); } }, 1500);
  // Fortnite-Fix, sobald Fortnite geschlossen ist
  setInterval(async () => {
    if (!cfg.get().fixFortniteOnExit) return;
    if (await sys.isRunning('FortniteClient-Win64-Shipping.exe')) return;
    try { FS.fixFortnite(); cfg.set({ fixFortniteOnExit: false, fsIssue: null }); fsIssue = null; send(mainWin, 'toast', 'Fortnite steht jetzt auf Fenster-Vollbild ✓'); pushStatus(); } catch {}
  }, 5000);
}
async function fixFullscreen() {
  const it = fsIssue; if (!it) return { ok: true };
  let msg = '';
  if (it.exe && await FS.fsoDisabled(it.exe)) { await FS.enableFso(it.exe); msg = 'Vollbildoptimierungen wieder an. '; }
  if (it.fix === 'borderless') {
    const list = new Set(cfg.get().autoBorderless || []); list.add(it.proc); cfg.set({ autoBorderless: [...list] });
    fsIssue = null; cfg.set({ fsIssue: null }); pushStatus();
    return { ok: true, msg: `Auto-Randlos an – stell ${it.game} jetzt auf Fenster${it.game === 'Minecraft' ? ' (F11)' : ''}` };
  }
  if (it.fix === 'fortnite') {
    if (await sys.isRunning('FortniteClient-Win64-Shipping.exe')) { cfg.set({ fixFortniteOnExit: true }); return { ok: true, wait: true, msg: msg + 'Wird umgestellt, sobald du Fortnite schließt' }; }
    try { FS.fixFortnite(); msg += 'Fortnite steht jetzt auf Fenster-Vollbild'; } catch (e) { return { ok: false, msg: 'Fortnite-Einstellungen nicht gefunden' }; }
  }
  fsIssue = null; cfg.set({ fsIssue: null }); pushStatus();
  return { ok: true, msg: msg || 'Erledigt' };
}

// ---------- CPU-Wächter ----------
function setupGuard() {
  guard = new CpuGuard({ appMetrics: () => app.getAppMetrics(), ffmpegDir: path.dirname(FFMPEG), ffPids: () => [recorder && recorder.proc && recorder.proc.pid] });
  guard.on('eco', (on, why) => applyEco(on, why));
  guard.setMode(cfg.get().perf === 'gpu' ? 'gpu' : 'auto');
}
function applyEco(on, why) {
  console.log('[perf] GPU-Modus', on ? 'an' : 'aus', '(' + why + ')', guard.info());
  const switched = recorder.setGpuFirst(on);
  cloud.setEco(on);
  pushStatus(); DL.log('[perf] GPU-Modus', on ? 'an' : 'aus', why);
}

function detectionActive() { const s = cfg.get(); return s.detection && (fortnite || s.detectAlways); }
async function checkFortnite() {
  if (!diag.watchers) return;
  const was = fortnite;
  fortnite = await sys.isRunning('FortniteClient-Win64-Shipping.exe');
  if (was !== fortnite) {
    pushStatus();
    if (!fortnite) setTimeout(() => { if (!fortnite && !cfg.get().detectAlways) detector.stop(); }, 60000);
  }
}
let remoteUpdate = null, remoteAt = 0, updBusy = false;
async function checkRemote() {
  remoteAt = Date.now();
  try { remoteUpdate = await updater.latest(app.getVersion()); checkUpdate(); return { ok: true, update: updateInfo }; }
  catch (e) { console.log('[update]', e.message); return { ok: false, update: updateInfo }; }
}
const updView = () => updateInfo && { ...updateInfo, quiet: autoRun };
let autoRun = false, uiReady = null, uiReadyOk; const uiWait = () => uiReady || (uiReady = new Promise(r => { uiReadyOk = r; }));
const updBlocked = () => fortnite || !!pending || saving > 0 || (screenRec && screenRec.state !== 'idle');
// Rewind wurde von Hand geöffnet: gleich nachschauen und das Update ohne Nachfrage holen
async function autoUpdate() {
  if (HUB || autoRun || updBusy || !cfg.get().setupDone) return;
  autoRun = true;
  try { await Promise.race([checkRemote(), new Promise(r => setTimeout(r, 8000))]); await uiWait(); } finally { autoRun = false; }
  if (!updateInfo || updBusy) return;
  const vis = mainWin && !mainWin.isDestroyed() && mainWin.isVisible();
  if (vis && !updBlocked() && !updater.tried(updateInfo.version)) send(mainWin, 'update:auto', updView());
  else send(mainWin, 'update', updView()); // im Spiel, beim Speichern oder nach einem Fehlversuch nur die Meldung
}
function checkUpdate() {
  if (updBusy) return;
  const local = sys.findUpdate(app.getVersion());
  const u = remoteUpdate && (!local || sys.cmpVer(remoteUpdate.version, local.version) > 0) ? remoteUpdate : local;
  if (JSON.stringify(u) !== JSON.stringify(updateInfo)) {
    updateInfo = u; send(mainWin, 'update', updView());
    if (u && tray) tray.setToolTip(`Rewind – Update ${u.version} bereit`);
  }
}

// ---------- windows ----------
function send(win, ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function showMain(opts) {
  if (!opts && !(mainWin && !mainWin.isDestroyed() && mainWin.isVisible())) autoUpdate(); // von Hand geöffnet
  if (mainWin && !mainWin.isDestroyed()) {
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show(); mainWin.focus();
    if (opts && opts.toast) send(mainWin, 'toast', opts.toast);
    if (opts && opts.open) send(mainWin, 'open', opts.open);
    return;
  }
  mainWin = new BrowserWindow({
    width: 1320, height: 840, minWidth: 1040, minHeight: 680, frame: false, show: false,
    backgroundColor: cfg.get().dark ? '#050608' : '#eef3fb', icon: logoIcon(), title: 'Rewind',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, webSecurity: true },
  });
  mainWin.loadFile(path.join(UI, 'index.html'), { query: { page: process.env.REWIND_PAGE || '' } });
  mainWin.once('ready-to-show', () => { mainWin.show(); if (opts && opts.toast) setTimeout(() => send(mainWin, 'toast', opts.toast), 600); if (opts && opts.open) setTimeout(() => send(mainWin, 'open', opts.open), 700); });
  mainWin.on('close', e => { if (!quitting) { e.preventDefault(); mainWin.hide(); } });
  mainWin.on('maximize', () => send(mainWin, 'max', true));
  mainWin.on('unmaximize', () => send(mainWin, 'max', false));
}

function createPopup() {
  const d = screen.getPrimaryDisplay();
  const W = 760, H = 230;
  popupWin = new BrowserWindow({
    width: W, height: H, x: Math.round(d.bounds.x + (d.bounds.width - W) / 2), y: d.bounds.y + 18,
    frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    alwaysOnTop: true, show: false, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  popupWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  popupWin.setIgnoreMouseEvents(true);
  popupWin.setContentProtection(true); // Popup erscheint nicht in Clips/Aufnahmen
  popupReady = false;
  popupWin.webContents.once('did-finish-load', () => {
    popupReady = true;
    if (popupQueue) { const q = popupQueue; popupQueue = null; send(popupWin, 'popup', q); return; }
    // Vorwärmen: einmal unsichtbar zeigen, damit das erste echte Popup sofort da ist
    try { popupWin.setOpacity(0); popupWin.showInactive(); setTimeout(() => { if (!popupWin.isDestroyed() && !popupShownOnce) popupWin.hide(); try { popupWin.setOpacity(1); } catch {} }, 400); } catch {}
  });
  popupWin.webContents.on('render-process-gone', () => { try { popupWin.destroy(); } catch {} popupWin = null; });
  popupWin.loadFile(path.join(UI, 'popup.html'));
}
let frReihe = 0, popupReady = false, popupQueue = null, popupShownOnce = false;

function showPopup(data, hideAfterMs) {
  if (!diag.popup) return;
  if (!popupWin || popupWin.isDestroyed()) createPopup();
  clearTimeout(popupHideTimer);
  try { // Popup auf dem Monitor zeigen, auf dem gerade gespielt wird (Maus/Spiel)
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const [w] = popupWin.getSize();
    popupWin.setPosition(Math.round(d.bounds.x + (d.bounds.width - w) / 2), d.bounds.y + 18);
  } catch {}
  const cs = cfg.get();
  data = { ...data, sound: cs.clickSound === false ? 'off' : (cs.soundPack || 'glass'), size: data.size || cs.popupLook || 'keys' };
  popupShownOnce = true;
  try { popupWin.setOpacity(1); } catch {}
  if (popupReady) send(popupWin, 'popup', data); else popupQueue = data; // Seite lädt noch → sobald fertig anzeigen
  if (!popupWin.isVisible()) popupWin.showInactive();
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  if (hideAfterMs) popupHideTimer = setTimeout(hidePopup, hideAfterMs);
}
function hidePopup() {
  send(popupWin, 'popup', { mode: 'hide' });
  popupHideTimer = setTimeout(() => { if (popupWin && !popupWin.isDestroyed()) popupWin.hide(); }, 320);
}

// PC-Ton: zuerst eigenes Programm (folgt dem Standard-Ausgabegerät), sonst Chromium-Loopback
function startTon() {
  if (!sysAudio) {
    sysAudio = new SysAudio(ROOT, (...a) => DL.log(...a));
    sysAudio.on('pcm', (t, a) => { if (!diag.audio) return; if (audio) audio.push(t, a); if (screenRec) screenRec.pushAudio(a); });
    sysAudio.on('dead', () => { nativeTon = false; try { captureWin && captureWin.destroy(); } catch {} captureWin = null; createCapture(); });
  }
  nativeTon = sysAudio.available();
  if (nativeTon) sysAudio.start();
  createCapture(); // Stimme (Mikrofon) – und PC-Ton nur, wenn das eigene Programm nicht geht
}
function createCapture() {
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then(srcs => {
      if (!srcs.length) return cb({});
      cb(process.platform === 'win32' ? { video: srcs[0], audio: 'loopback' } : { video: srcs[0] });
    }).catch(() => cb({}));
  });
  captureWin = new BrowserWindow({
    show: false, width: 200, height: 100,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  captureWin.loadFile(path.join(UI, 'capture.html'));
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(ROOT, 'assets', `tray${logoNo()}.png`));
  tray = new Tray(img);
  tray.setToolTip('Rewind – nimmt im Hintergrund auf');
  const build = () => Menu.buildFromTemplate([
    { label: 'Rewind öffnen', click: () => showMain() },
    { label: `Clip speichern (${cfg.get().hotkeyClip})`, click: () => onClipKey() },
    { label: `Screenshot (${cfg.get().hotkeyShot})`, click: () => onShotKey() },
    { type: 'separator' },
    { label: cfg.get().recording ? 'Aufnahme pausieren' : 'Aufnahme fortsetzen', click: () => applySettings({ recording: !cfg.get().recording }) },
    { type: 'separator' },
    { label: 'Beenden', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(build());
  tray.on('click', () => showMain());
  tray.rebuild = () => tray.setContextMenu(build());
}

// ---------- hotkeys & popup flow ----------
function registerHotkeys() {
  globalShortcut.unregisterAll();
  const s = cfg.get();
  const ok = [];
  if (!hookHandles(s.hotkeyClip)) { try { ok.push(globalShortcut.register(s.hotkeyClip, () => onClipKey())); } catch { ok.push(false); } }
  try { ok.push(globalShortcut.register(s.hotkeyShot, onShotKey)); } catch { ok.push(false); }
  if (hook && hook.set && !pending) hook.set(hook.base());
  if (pending) registerChoiceKeys();
  return ok;
}
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
function registerChoiceKeys() {
  if (hook && hook.set) hook.set([...hook.base(), ...DIGITS, ...DIGITS.map(d => 'num' + d), 'Delete']);
  for (const d of DIGITS) {
    for (const acc of [d, 'num' + d]) try { globalShortcut.register(acc, () => chooseKey(d)); } catch {}
  }
  try { globalShortcut.register('Delete', () => discardPending()); } catch {}
}
function unregisterChoiceKeys() {
  if (hook && hook.set) hook.set(hook.base());
  for (const d of DIGITS) for (const acc of [d, 'num' + d]) try { globalShortcut.unregister(acc); } catch {}
  try { globalShortcut.unregister('Delete'); } catch {}
}

function fmtDur(sec) {
  sec = Math.round(sec);
  if (sec < 60) return `${sec} Sek`;
  if (sec % 60 === 0) return `${sec / 60} Min`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} Min`;
}

async function detectGame() {
  if (fortnite) return 'Fortnite';
  try { return await sys.foregroundApp(); } catch { return null; }
}

function onClipKey(pressT) {
  if (recorder && recorder.blocked) {
    // echtes Vollbild: nichts aufnehmbar. Kein Popup übers Spiel – nur ein kurzer Ton, Hinweis danach in der App
    DL.log('[f8] im echten Vollbild – nicht aufnehmbar');
    fsF8 = { game: gameName(fsPaused || ''), at: Date.now() };
    if (fsIssue) { fsIssue.f8 = true; cfg.set({ fsIssue }); }
    try { const cs = cfg.get(); if (popupWin && !popupWin.isDestroyed() && cs.clickSound !== false) send(popupWin, 'beep', { kind: 'error', sound: cs.soundPack || 'glass' }); } catch {}
    pushStatus();
    return;
  }
  if (pending) { finishPending(null); return; } // F8 twice = save right away
  const s = cfg.get();
  const info = recorder.info();
  if (info.state !== 'rec' && !info.bufferedSec) {
    showPopup({ mode: 'error', title: 'Aufnahme läuft nicht', sub: info.state === 'paused' ? 'Rewind ist pausiert' : 'Encoder startet noch …' }, 2600);
    return;
  }
  const endT = pressT || Date.now();
  const defaultSec = s.bufferMin * 60;
  pending = { endT, game: null, defaultSec };
  detectGame().then(g => { if (pending && pending.endT === endT) pending.game = g; else if (lastSaved && lastSaved.endT === endT) lastSaved.game = g; });
  const keys = DIGITS.map(k => ({ k, sec: Math.min(s.keys[k] || 60, defaultSec), label: fmtDur(Math.min(s.keys[k] || 60, defaultSec)) }));
  showPopup({ mode: 'choose', title: 'Clip speichern', defaultLabel: fmtDur(Math.min(defaultSec, info.bufferedSec || defaultSec)), keys, ms: s.popupSec * 1000 });
  registerChoiceKeys();
  // Countdown erst starten, wenn das Popup wirklich zu sehen ist (Bestätigung vom Popup), spätestens nach 1,5 s
  pending.startTimer = () => { if (!pending || pending.timer) return; pending.timer = setTimeout(() => finishPending(null), s.popupSec * 1000); };
  const pp = pending; setTimeout(() => { if (pending === pp) pp.startTimer(); }, 1500);
}
let lastSaved = null;
function chooseKey(k) { if (!pending) return; const s = cfg.get(); finishPending(Math.min(s.keys[k] || 60, s.bufferMin * 60)); }
ipcMain.on('popup:shown', (_e, mode) => { if (mode === 'choose' && pending && pending.startTimer) pending.startTimer(); });
function discardPending() {
  if (!pending) return;
  clearTimeout(pending.timer); pending = null; unregisterChoiceKeys();
  showPopup({ mode: 'discard', title: 'Verworfen', sub: 'Dieser Clip wurde nicht gespeichert' }, 1800);
}
let saving = 0;
async function finishPending(sec) { saving++; try { return await finishPendingNow(sec); } finally { saving--; } }
async function finishPendingNow(sec) {
  if (!pending) return;
  const p = pending; pending = null; clearTimeout(p.timer); unregisterChoiceKeys();
  const have = Math.max(1, Math.floor((p.endT - (recorder.oldestT() || p.endT)) / 1000));
  const dur = Math.min(sec || p.defaultSec, have); // nur so viel, wie wirklich aufgenommen ist
  showPopup({ mode: 'saving', fill: Math.min(1, dur / Math.max(1, cfg.get().bufferMin * 60)), title: 'Speichert …', sub: `Letzte ${fmtDur(dur)}` });
  // wait briefly for the game name lookup
  const t0 = Date.now(); while (p.game === null && Date.now() - t0 < 1500 && sys.IS_WIN) await new Promise(r => setTimeout(r, 100));
  lastSaved = p;
  try {
    const clip = await lib.saveClip({ ffmpeg: FFMPEG, recorder, audio: audio.active() || audio.chunks.length ? audio : null, voice: voice && voice.chunks.length ? voice : null, detector, endT: p.endT, durSec: dur, game: p.game || (fortnite ? 'Fortnite' : null) });
    if (clip && fsSeenAt && fsSeenAt >= p.endT - dur * 1000 - 3000) { clip.fullscreen = true; lib.save(); } // im echten Vollbild aufgenommen
    showPopup({ mode: 'saved', title: 'Gespeichert', sub: `${clip.title} · ${fmtDur(clip.duration)}${cloud && cloud.active() ? ' · wird hochgeladen' : ''}`, events: clip.events.length }, 2600);
    if (cloud && cloud.active()) cloud.enqueue(clip.id);
    send(mainWin, 'library', lib.view());
  } catch (e) {
    console.log('[save]', e);
    showPopup({ mode: 'error', title: 'Speichern fehlgeschlagen', sub: String(e.message || e).slice(0, 90) }, 3500);
  }
}

let shotBusy = false;
async function onShotKey() {
  if (shotBusy) return; shotBusy = true;
  try {
    const game = fortnite ? 'Fortnite' : await Promise.race([detectGame(), new Promise(r => setTimeout(() => r(null), 1200))]);
    const shot = await lib.saveShot({ ffmpeg: FFMPEG, game });
    showPopup({ mode: 'shot', title: 'Screenshot gespeichert', sub: path.basename(shot.file) }, 2000);
    send(mainWin, 'library', lib.view());
  } catch (e) {
    showPopup({ mode: 'error', title: 'Screenshot fehlgeschlagen', sub: String(e.message || e).slice(0, 90) }, 3000);
  } finally { shotBusy = false; }
}

// ---------- state / settings ----------
function status() {
  const r = recorder ? recorder.info() : {};
  const s = cfg.get();
  return {
    ...r, audio: audio ? audio.active() : false, fortnite, detection: detectionActive(),
    estRamMB: cfg.ramMB(s, nativeSize), bitrate: cfg.bitrateMbps(s, nativeSize), lastEvent,
    cpu: guard ? guard.info() : null,
    fullscreen: { now: !!(fsw && fsw.state.exclusive), paused: fsPaused ? gameName(fsPaused) : null, issue: fsIssue, waiting: !!cfg.get().fixFortniteOnExit },
  };
}
function pushStatus() { if (mainWin && !mainWin.isDestroyed() && mainWin.isVisible()) send(mainWin, 'status', status()); }

function fullState() {
  return {
    version: app.getVersion(), settings: cfg.get(), status: status(), library: lib.view(), update: updView(),
    native: nativeSize, totalRamGB: Math.round(os.totalmem() / 1073741824), platform: process.platform,
    defaults: { rules: require('./config').DEFAULT_RULES }, cloud: cloud ? cloud.state() : null,
  };
}

function applySettings(patch) {
  const before = cfg.get(), wasLive = live();
  const s = cfg.set(patch);
  if ('logo' in patch) applyLogo();
  const changed = k => JSON.stringify(before[k]) !== JSON.stringify(s[k]);
  if (['resolution', 'fps', 'quality', 'recording', 'detection', 'clipMonitor'].some(changed)) {
    if (changed('resolution') || changed('fps') || changed('quality')) cfg.set({ encoder: null });
    if (wasLive) recAgain();
  }
  if (changed('perf') && guard) guard.setMode(s.perf === 'gpu' ? 'gpu' : 'auto');
  if (changed('bufferMin')) { audio.setKeep((s.bufferMin * 60 + 20) * 1000); voice.setKeep((s.bufferMin * 60 + 20) * 1000); }
  if (wasLive && (changed('hotkeyClip') || changed('hotkeyShot'))) registerHotkeys();
  if (!HUB && changed('autostart')) sys.setAutostart(!!s.autostart);
  if ((changed('mic') || changed('voice')) && captureWin && !captureWin.isDestroyed()) captureWin.reload();
  if (changed('detectAlways') && !s.detectAlways && !fortnite) detector.stop();
  if (tray && tray.rebuild) tray.rebuild();
  if (!wasLive && live()) goLive();
  pushStatus();
  return s;
}

function setupIpc() {
  ipcMain.handle('state', () => fullState());
  ipcMain.handle('settings:set', (_e, patch) => applySettings(patch));
  ipcMain.handle('hotkeys:test', (_e, acc) => {
    // check whether an accelerator can be registered
    if (acc === cfg.get().hotkeyClip || acc === cfg.get().hotkeyShot) return true;
    try { const ok = globalShortcut.register(acc, () => {}); if (ok) globalShortcut.unregister(acc); return ok; } catch { return false; }
  });
  ipcMain.handle('clip:rename', (_e, id, title, kind) => { lib.rename(id, title, kind); return lib.view(); });
  ipcMain.handle('clip:delete', (_e, kind, id) => { lib.remove(kind, id); return lib.view(); });
  ipcMain.handle('clip:reveal', (_e, kind, id) => { const c = lib.find(kind, id); if (c) shell.showItemInFolder(c.file); });
  ipcMain.handle('folder:open', () => { fs.mkdirSync(cfg.get().folder, { recursive: true }); shell.openPath(cfg.get().folder); });
  ipcMain.handle('folder:choose', async () => {
    const r = await dialog.showOpenDialog(mainWin, { properties: ['openDirectory', 'createDirectory'], defaultPath: cfg.get().folder });
    if (r.canceled || !r.filePaths[0]) return cfg.get();
    return applySettings({ folder: r.filePaths[0] });
  });
  ipcMain.handle('update:check', () => checkRemote());
  ipcMain.handle('update:apply', async (_e, auto) => {
    if (!updateInfo || updBusy) return { ok: false, error: 'Kein Update da' };
    updBusy = true;
    try {
      let file = updateInfo.file, last = -1;
      if (!file) file = await updater.download(updateInfo, p => { const n = Math.floor(p * 100); if (n !== last) { last = n; send(mainWin, 'update:progress', n); } });
      if (auto) updater.markTried(updateInfo.version);
      for (let i = 0; i < 240 && (pending || saving > 0); i++) await new Promise(r => setTimeout(r, 500)); // Clip erst fertig speichern
      await new Promise((res, rej) => { const c = require('child_process').spawn(file, ['--update'], { detached: true, stdio: 'ignore' }); c.once('error', rej); c.once('spawn', () => { c.unref(); res(); }); });
      setTimeout(() => { quitting = true; app.quit(); }, 400);
      return { ok: true };
    } catch (e) {
      console.log('[update]', e.message); updBusy = false;
      return { ok: false, cancelled: e.name === 'AbortError', error: e.name === 'AbortError' ? 'Internet ist weg oder zu langsam' : /net::/.test(e.message) ? 'Keine Verbindung zu GitHub' : e.code ? 'Windows hat das Setup blockiert' : e.message };
    }
  });
  ipcMain.handle('popup:test', () => { onClipKey(); return true; });
  ipcMain.handle('diag:get', () => diag);
  ipcMain.handle('diag:set', (_e, k, on) => {
    diag[k] = !!on; console.log('[diag]', k, on);
    if (k === 'audio') { if (!on) { try { captureWin && captureWin.destroy(); } catch {} captureWin = null; } else if (!captureWin) createCapture(); }
    if (k === 'popup') { if (!on) { try { popupWin && popupWin.destroy(); } catch {} popupWin = null; } else createPopup(); }
    if (k === 'keys' && keyPoller) { if (on) keyPoller.start(); else keyPoller.stop(); }
    if (k === 'watchers') { if (on) { fsw && !fsw.p && fsw.start(); guard && guard.timer === null && (guard.timer = setInterval(() => guard.sample(), 2000)); } else { try { fsw && fsw.stop(); } catch {} if (guard) { clearInterval(guard.timer); guard.timer = null; } } }
    return diag;
  });
  ipcMain.handle('fullscreen:fix', () => fixFullscreen());
  ipcMain.handle('fullscreen:dismiss', () => { fsIssue = null; cfg.set({ fsIssue: null }); pushStatus(); return true; });
  ipcMain.handle('popup:preview', () => { const ks = cfg.get().keys || {}; showPopup({ mode: 'choose', preview: true, title: 'Clip speichern', defaultLabel: '10 Min', keys: ['1','2','3','4','5','6','7','8','9','0'].map(k => ({ k, label: ks[k] ? (ks[k] < 60 ? ks[k] + ' Sek' : Math.round(ks[k] / 60) + ' Min') : '–' })), ms: 3200 }, 3200); return true; });
  ipcMain.handle('shot:test', () => onShotKey());
  ipcMain.handle('rec:restart', () => { cfg.set({ encoder: null, badCapture: [] }); recAgain(); return true; });
  ipcMain.handle('app:uninstall', () => doUninstall());
  ipcMain.handle('app:quit', () => { quitting = true; app.quit(); });
  ipcMain.on('win', (_e, a) => {
    if (!mainWin) return;
    if (a === 'min') mainWin.minimize();
    else if (a === 'max') mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize();
    else if (a === 'close') mainWin.hide();
  });
  ipcMain.on('voice', (_e, t, buf) => { if (voice) voice.push(t, new Int16Array(buf)); });
  ipcMain.on('audio', (_e, t, buf) => { if (nativeTon) return; const a = new Int16Array(buf); if (audio) audio.push(t, a); if (screenRec) screenRec.pushAudio(a); });
  ipcMain.on('audio:status', (_e, msg) => { console.log('[audio]', msg); DL.log('[ton] capture:', msg); });
  ipcMain.handle('capture:cfg', () => ({ voice: cfg.get().voice !== false || !!cfg.get().mic, loopback: !nativeTon }));
  const wrap = fn => async (...a) => { try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } };
  ipcMain.handle('fr', wrap((_e, a, ...x) => { if (!['lade', 'feed', 'setzName', 'such', 'frage', 'ja', 'nein', 'profil', 'teile', 'schalter'].includes(a)) throw Error('Unbekannt'); if (!freunde.an() && !['lade', 'feed', 'schalter'].includes(a)) throw Error('Dafür brauchst du ein Rewind-Konto'); return freunde[a](...x); }));
  ipcMain.handle('fr:video', wrap((_e, u, id) => freunde.video(u, id, p => send(mainWin, 'fr:lad', { id, p }))));
  ipcMain.handle('cloud:state', () => cloud.state());
  ipcMain.handle('cloud:save', wrap((_e, p) => cloud.saveSettings(p)));
  ipcMain.handle('cloud:auth', wrap((_e, kind, email, pw) => cloud.auth(kind, email, pw)));
  ipcMain.handle('cloud:signout', wrap(() => cloud.signOut()));
  ipcMain.handle('cloud:test', wrap(() => cloud.test()));
  ipcMain.handle('cloud:stats', wrap(() => cloud.refreshStats()));
  ipcMain.handle('cloud:upload', wrap((_e, id) => { cloud.enqueue(id); return true; }));
  ipcMain.handle('cloud:remove', wrap((_e, id) => cloud.deleteFromCloud(id)));
  ipcMain.handle('cloud:export', wrap(async () => {
    const dir = path.join(app.getPath('documents'), 'Rewind Handy-App');
    cloud.exportPhoneApp(dir); shell.openPath(dir); return dir;
  }));
}

async function doUninstall() {
  if (HUB) return;
  const r = await dialog.showMessageBox({
    type: 'question', buttons: ['Deinstallieren', 'Abbrechen'], defaultId: 1, cancelId: 1, title: 'Rewind deinstallieren',
    message: 'Rewind wirklich deinstallieren?', detail: 'Deine Clips und Screenshots bleiben im Ordner erhalten.', icon: ICON,
  });
  if (r.response !== 0) { if (!mainWin && !tray) app.quit(); return; }
  await sys.uninstall();
  quitting = true; app.quit();
}

// ---------- F8 halten = Bildschirmaufnahme ----------
let hook = null, keyPoller = null;
const HOLD_MS = 2000;
const hk = { down: false, t: 0, t1: null, t2: null, consumed: false, long: false, shown: false };
function hookHandles(acc) { return !!(hook && /^F\d{1,2}$/.test(acc)); }
function setupKeyboard() {
  try {
    const { KeyPoller } = require('./keys');
    const kp = new KeyPoller();
    if (kp.ok) {
      const base = () => [cfg.get().hotkeyClip];
      kp.set(base());
      kp.on('down', k => {
        if (k === cfg.get().hotkeyClip) return clipKeyDown();
        if (pending) { if (/^\d$/.test(k)) chooseKey(k); else if (/^num\d$/.test(k)) chooseKey(k.slice(3)); else if (k === 'Delete') discardPending(); }
      });
      kp.on('up', k => { if (k === cfg.get().hotkeyClip) clipKeyUp(); });
      kp.on('input', () => watch.acts.push(Date.now()));
      kp.start();
      hook = kp; hook.base = base; keyPoller = kp;
      app.on('will-quit', () => kp.stop());
      console.log('[keys] Tasten-Abfrage aktiv (ohne Hook)');
    }
  } catch (e) { console.log('[keys] nicht verfügbar – nur Tippen', e.message); hook = null; }
  registerHotkeys();
}
function clipKeyDown() {
  if (hk.down) return; // auto-repeat
  Object.assign(hk, { down: true, t: Date.now(), consumed: false, long: false, shown: false });
  if (screenRec.state === 'rec') { hk.consumed = true; stopScreenRec(); return; }
  if (screenRec.state === 'countdown') { hk.consumed = true; cancelCountdown(); return; }
  if (screenRec.state === 'saving') { hk.consumed = true; return; }
  if (pending) { hk.consumed = true; finishPending(null); return; }
  hk.t1 = setTimeout(() => { hk.shown = true; showPopup({ mode: 'hold', title: 'Bildschirmaufnahme', sub: 'Gedrückt halten …', ms: HOLD_MS - 300 }); }, 300);
  hk.t2 = setTimeout(() => { hk.long = true; hidePopup(); beginScreenRec(); }, HOLD_MS);
}
function clipKeyUp() {
  if (!hk.down) return;
  hk.down = false; clearTimeout(hk.t1); clearTimeout(hk.t2);
  if (hk.consumed || hk.long) return;
  if (hk.shown) { clearTimeout(popupHideTimer); }
  onClipKey(hk.t); // kurz gedrückt = normaler Clip
}

let monCache = null;
async function clipMonitor() {
  // Bildschirmliste merken – nicht bei jedem Neustart der Aufnahme neu abfragen
  if (!monCache || Date.now() - monCache.t > 120000) monCache = { t: Date.now(), ds: await recDisplays(false) };
  const ds = monCache.ds;
  if (!ds.length) return null;
  const want = cfg.get().clipMonitor;
  return (want !== undefined && want !== 'auto' && ds[+want]) || ds.find(d => d.primary) || ds[0];
}
function recDisplays(thumbs = true) {
  return desktopCapturer.getSources({ types: ['screen'], thumbnailSize: thumbs ? { width: 384, height: 216 } : { width: 0, height: 0 } }).then(srcs => {
    const all = screen.getAllDisplays();
    return srcs.map((src, i) => {
      const d = all.find(x => String(x.id) === String(src.display_id)) || all[i] || screen.getPrimaryDisplay();
      const sf = d.scaleFactor || 1;
      return { idx: i, name: `Monitor ${i + 1}`, primary: d.id === screen.getPrimaryDisplay().id, w: Math.round(d.size.width * sf), h: Math.round(d.size.height * sf), x: Math.round(d.bounds.x * sf), y: Math.round(d.bounds.y * sf), bounds: d.bounds, thumb: thumbs ? src.thumbnail.toDataURL() : null };
    });
  }).catch(() => []);
}

let cdTimer = null;
async function beginScreenRec() {
  if (screenRec.state !== 'idle') return;
  const st = screenRec.settings();
  const ds = await recDisplays();
  const disp = ds[st.monitor] || ds[0] || null;
  screenRec.set('countdown');
  const secs = st.countdown || 0;
  if (secs > 0) {
    showCountdown(disp, secs);
    await new Promise(r => { cdTimer = setTimeout(r, secs * 1000 + 150); });
    if (screenRec.state !== 'countdown') return;
  }
  hideCountdown();
  try {
    await screenRec.start(disp);
    if (st.indicator) showIndicator(disp);
  } catch (e) {
    screenRec.set('idle');
    showPopup({ mode: 'error', title: 'Aufnahme fehlgeschlagen', sub: String(e.message || e) }, 3500);
  }
}
function cancelCountdown() { clearTimeout(cdTimer); hideCountdown(); screenRec.set('idle'); showPopup({ mode: 'discard', title: 'Abgebrochen', sub: 'Keine Aufnahme gestartet' }, 1600); }

function overlayWin(bounds, file) {
  const w = new BrowserWindow({
    x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  w.setAlwaysOnTop(true, 'screen-saver'); w.setIgnoreMouseEvents(true); w.setContentProtection(true);
  w.loadFile(path.join(UI, file));
  return w;
}
function showCountdown(disp, secs) {
  hideCountdown();
  const b = disp ? disp.bounds : screen.getPrimaryDisplay().bounds;
  countdownWin = overlayWin(b, 'countdown.html');
  countdownWin.webContents.once('did-finish-load', () => { countdownWin.showInactive(); send(countdownWin, 'cd', { secs }); });
}
function hideCountdown() { if (countdownWin && !countdownWin.isDestroyed()) countdownWin.destroy(); countdownWin = null; }
function showIndicator(disp) {
  hideIndicator();
  const b = disp ? disp.bounds : screen.getPrimaryDisplay().bounds;
  indicatorWin = overlayWin({ x: b.x + b.width - 300, y: b.y + 16, width: 284, height: 64 }, 'indicator.html');
  indicatorWin.webContents.once('did-finish-load', () => { indicatorWin.showInactive(); send(indicatorWin, 'ind', screenRec.info()); });
}
function hideIndicator() { if (indicatorWin && !indicatorWin.isDestroyed()) indicatorWin.destroy(); indicatorWin = null; }

let enterTimer = null;
async function stopScreenRec() {
  if (screenRec.state !== 'rec') return;
  hideIndicator();
  showPopup({ mode: 'saving', title: 'Aufnahme wird gespeichert …', sub: 'Einen Moment' });
  try {
    const rec = await screenRec.stop();
    send(mainWin, 'library', lib.view());
    if (!rec) return hidePopup();
    showPopup({ mode: 'recsaved', title: 'Video gespeichert', sub: `${fmtDur(rec.duration)} · Enter = im Editor öffnen`, ms: 3000 }, 3000);
    try { globalShortcut.unregister('Enter'); globalShortcut.register('Enter', () => { clearTimeout(enterTimer); try { globalShortcut.unregister('Enter'); } catch {} hidePopup(); showMain({ open: { page: 'editor', kind: 'rec', id: rec.id } }); }); } catch {}
    clearTimeout(enterTimer); enterTimer = setTimeout(() => { try { globalShortcut.unregister('Enter'); } catch {} }, 3000);
  } catch (e) {
    showPopup({ mode: 'error', title: 'Speichern fehlgeschlagen', sub: String(e.message || e).slice(0, 90) }, 3500);
    screenRec.set('idle');
  }
}

let exportsNow = 0;
function setupRecIpc() {
  const wrap = fn => async (...a) => { try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } };
  ipcMain.handle('rec:state', () => screenRec.info());
  ipcMain.handle('rec:displays', () => recDisplays());
  ipcMain.handle('clip:displays', () => recDisplays(true));
  ipcMain.handle('rec:set', (_e, patch) => { cfg.set({ rec: { ...screenRec.settings(), ...patch } }); const i = screenRec.info(); send(mainWin, 'rec', i); return i; });
  ipcMain.handle('rec:start', () => { if (mainWin && !mainWin.isDestroyed()) mainWin.minimize(); setTimeout(beginScreenRec, 350); return true; });
  ipcMain.handle('rec:stop', () => stopScreenRec());
  ipcMain.handle('editor:load', wrap(async (_e, kind, id) => {
    const it = await lib.ensureStrip(FFMPEG, kind, id); if (!it) throw new Error('Nicht gefunden');
    const v = lib.view(); return (kind === 'rec' ? v.recs : v.clips).find(x => x.id === id);
  }));
  ipcMain.handle('clip:voiceDelete', (_e, id) => { const c = lib.find('clip', id); if (c && c.voice) { try { fs.rmSync(c.voice); } catch {} delete c.voice; if (c.edit) delete c.edit.voice; lib.save(); } const v = lib.view(); send(mainWin, 'library', v); return v; });
  ipcMain.handle('editor:save', (_e, kind, id, edit) => { const it = lib.find(kind, id); if (it) { it.edit = edit; lib.save(); } return true; });
  ipcMain.handle('editor:export', wrap(async (_e, kind, id, opts) => {
    const it = lib.find(kind, id); if (!it) throw new Error('Nicht gefunden');
    const dir = path.join(cfg.get().folder, 'Exports');
    const base = path.basename(it.file, '.mp4').replace(/^Rewind_/, '');
    const out = path.join(dir, `Rewind_Edit_${base}_${Date.now().toString(36).slice(-4)}.mp4`);
    const vo = opts.voice && it.voice ? { file: it.voice, vol: +opts.voice.vol || 0 } : null;
    exportsNow++; const r = await exportEdit({ ffmpeg: FFMPEG, src: it.file, ...opts, voice: vo, out, onProgress: p => send(mainWin, 'editor:progress', { id, p }) }).finally(() => { exportsNow--; });
    it.exports = [...(it.exports || []), { file: r.file, created: Date.now(), duration: r.duration, size: r.size }];
    lib.save(); send(mainWin, 'library', lib.view());
    return r;
  }));
  // Teilen mit den anderen Apps in DynaTools
  const DT = typeof DYNA !== 'undefined' && DYNA.nimm ? DYNA : null;
  ipcMain.handle('share:targets', (_e, f) => DT ? DT.ziele([f]) : null);
  ipcMain.handle('share:to', wrap(async (_e, id, f) => { await DT.teile(id, [f]); return true; }));
  ipcMain.handle('share:copy', wrap(async (_e, f) => { await DT.kopiere([f]); return true; }));
  ipcMain.on('player:log', (_e, t) => DL.log('[player]', String(t).slice(0, 200)));
  if (DT) DT.nimm(async files => { showMain(); send(mainWin, 'share:busy', true); try { let r = null; for (const f of files) r = await lib.importVideo(FFMPEG, f, path.join(cfg.get().folder, 'Recordings')); send(mainWin, 'library', lib.view()); send(mainWin, 'share:busy', false); if (r) send(mainWin, 'open', { page: 'editor', kind: 'rec', id: r.id }); } catch (e) { send(mainWin, 'share:busy', false); send(mainWin, 'share:fail', e.message); throw e; } });
  ipcMain.handle('file:reveal', (_e, f) => shell.showItemInFolder(f));
}

// ---------- dev / preview hooks ----------
function devHooks() {
  if (process.env.REWIND_SHOT) {
    setTimeout(async () => {
      try {
        const img = await mainWin.webContents.capturePage();
        fs.writeFileSync(process.env.REWIND_SHOT, img.toPNG());
      } catch (e) { console.log('shot fail', e); }
      if (!process.env.REWIND_KEEP) { quitting = true; app.quit(); }
    }, +(process.env.REWIND_SHOT_DELAY || 3500));
  }
  if (process.env.REWIND_POPUP) {
    const demo = JSON.parse(process.env.REWIND_POPUP);
    setTimeout(() => showPopup(demo), 800);
    setTimeout(async () => {
      const img = await popupWin.webContents.capturePage();
      fs.writeFileSync(process.env.REWIND_POPUP_SHOT, img.toPNG());
      quitting = true; app.quit();
    }, +(process.env.REWIND_POPUP_DELAY || 2200));
  }
  if (process.env.REWIND_TEST) {
    const t = require(process.env.REWIND_TEST);
    t({ screenRec, beginScreenRec, stopScreenRec, clipKeyDown, clipKeyUp, cloud, onClipKey, chooseKey, discardPending, onShotKey, recorder, audio, detector, lib, cfg, applySettings, showMain, quit: () => { quitting = true; app.quit(); } });
  }
}

module.exports = { run };
