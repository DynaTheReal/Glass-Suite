// DynaTools: ein Fenster, links alle Apps. Jede App läuft als Modul (shim.js).
const { powerMonitor, app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell, dialog } = require('electron');
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const shim = require('./shim'), old = require('./old'), upd = require('./upd');
const { base: BASE, data: DATA, cmp } = global.DT;
const RAIL = 60, TOP = 40, LINK = path.join(DATA, 'link.json'), HUB = path.join(DATA, 'hub.json'), BAD = path.join(DATA, 'bad.json');
const WINP = process.platform === 'win32', HIDDEN = process.argv.includes('--hidden'), PAGE = 'https://github.com/DynaTheReal/Glass-Suite/tree/main/dynatools';
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const write = (f, v) => { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.t', JSON.stringify(v, null, 1)); fs.renameSync(f + '.t', f); } catch (e) { console.log('[save]', e.message); } };

try { if (WINP) require('os').setPriority(0); } catch {}   // von der alten Aufgabe gestartet: niedrige Priorität wieder normal
if (!app.requestSingleInstanceLock()) { app.exit(0); return; }
app.setAppUserModelId('app.dynatools');
// Damit Windows Mitteilungen von DynaTools überhaupt anzeigt, muss es den Namen und das Bild kennen
if (process.platform === 'win32') { const K = 'HKCU\\Software\\Classes\\AppUserModelId\\app.dynatools', R = (n, d) => require('child_process').execFile('reg.exe', ['add', K, '/v', n, '/t', 'REG_SZ', '/d', d, '/f'], { windowsHide: true }, () => {}); R('DisplayName', 'DynaTools'); R('IconUri', path.join(__dirname, 'img', 'dyna.png')); }
for (const s of ['disable-renderer-backgrounding', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion');
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|DynaTools)\/\S+/gi, '');

let win = null, tray = null, cur = 'rewind', quitting = false, hub = { autostart: true, design: 'black', tint: 'blau', light: false, ...read(HUB, {}) };
const DESIGNS = ['black', 'claude', 'glass', ...read(path.join(__dirname, 'designs.json'), []).map(d => d.id)];
if (!DESIGNS.includes(hub.design)) hub.design = 'black';
const TINTS = ['blau', 'lila', 'pink', 'mint', 'sunset', 'aqua', 'graphit'], theme = () => ({ design: hub.design, tint: hub.tint, light: hub.design === 'glass' && !!hub.light });
const winBg = () => hub.design === 'claude' ? '#262624' : hub.design === 'glass' ? (hub.light ? '#eef3fb' : '#0a0d16') : '#050608';
function setTheme(k, v) {
  if (k === 'design' && DESIGNS.includes(v)) hub.design = v; else if (k === 'tint' && TINTS.includes(v)) hub.tint = v; else if (k === 'light') hub.light = !!v; else return;
  write(HUB, hub); win.setBackgroundColor(winBg()); for (const a of apps.values()) if (emb(a.id)) emb(a.id).theme(); push();
}
const apps = new Map(); // id -> { info, dir, version, state, m }
let link = read(LINK, { apps: {} }); link.apps = link.apps || {}; link.exe = process.execPath;
const L = id => link.apps[id] = link.apps[id] || {};
const saveLink = () => write(LINK, link);
// Erste Einrichtung: nur auf einem neuen PC. Wer DynaTools schon benutzt, merkt davon nichts.
const FROM = argv => { const x = argv.find(v => /^--from=[a-z0-9-]+$/.test(v)); return x ? x.slice(7) : null; };
if (hub.setup === undefined) hub.setup = fs.existsSync(HUB) || Object.values(link.apps).some(l => l.on || l.choice);
if (FROM(process.argv)) hub.from = FROM(process.argv);
write(HUB, hub);
function from(id) { hub.from = null; write(HUB, hub); if (!apps.has(id)) return open(); if (apps.get(id).state !== 'on') { L(id).want = true; saveLink(); } open(id); } // schon eingerichtet: direkt diese App
function setupDone(ids) {
  ids = list().map(a => a.id).filter(id => ids.includes(id)); if (hub.setup || !ids.length) return;
  for (const id of ids) L(id).want = true; saveLink(); const first = ids.includes(hub.from) ? hub.from : ids[0];
  hub.setup = true; hub.from = null; write(HUB, hub); open(first);
}

// ---------- Apps finden: mitgeliefert, oder neuer per Update ----------
function find(id) {
  const b = path.join(BASE, 'modules', id), bi = read(path.join(b, 'dyna.json'), null); let best = bi && { dir: b, info: bi };
  const bad = read(BAD, {}); let vs = []; try { vs = fs.readdirSync(path.join(DATA, 'apps', id)); } catch {}
  for (const v of vs) { const d = path.join(DATA, 'apps', id, v), i = read(path.join(d, 'dyna.json'), null); if (i && !v.endsWith('.neu') && (bad[id] || '') !== i.version && (!best || cmp(i.version, best.info.version) > 0)) best = { dir: d, info: i }; }
  return best && { ...best, baseDir: b };
}
function scan() {
  const ids = new Set(); for (const p of [path.join(BASE, 'modules'), path.join(DATA, 'apps')]) try { for (const d of fs.readdirSync(p)) if (d !== 'core') ids.add(d); } catch {}
  for (const id of ids) { const f = find(id); if (!f) continue; const a = apps.get(id) || { id, state: 'off' }; if (a.state === 'off') Object.assign(a, f); apps.set(id, a); }
}
const list = () => [...apps.values()].sort((a, b) => (a.info.order || 99) - (b.info.order || 99));
const both = id => L(id).choice === 'both';
const dataDir = a => both(a.id) ? path.join(DATA, 'both', a.id) : path.join(app.getPath('appData'), a.info.dataName);
// alte Einzel-App da, aber noch keine Entscheidung?
const need = a => old.installed(a.info) && !['deactivate', 'both'].includes(L(a.id).choice);

function start(id) {
  const a = apps.get(id); if (!a || a.state === 'on') return;
  Object.assign(a, find(id)); a.error = ''; if (a.info.rivals) old.rivals(a.info.rivals);
  const m = a.m = { id, dir: a.dir, baseDir: a.baseDir, info: a.info, version: a.info.version, data: dataDir(a), starting: true };
  try { shim.start(m); a.state = 'on'; setTimeout(() => { m.starting = false; }, 4000); console.log('[an]', id, a.info.version); }
  catch (e) {
    console.log('[fehler]', id, e.stack); try { shim.stop(m); } catch {}
    if (a.dir !== a.baseDir && read(BAD, {})[id] !== a.info.version) { write(BAD, { ...read(BAD, {}), [id]: a.info.version }); return start(id); } // kaputtes Update: mitgelieferte Version nehmen
    a.state = 'off'; a.error = e.message;
  }
  push(); trayMenu();
}
function stop(id) { const a = apps.get(id); if (!a || a.state !== 'on') return; a.state = 'off'; shim.stop(a.m); a.m = null; push(); trayMenu(); layout(); }
function activate(id) { const a = apps.get(id); if (!a) return; if (need(a)) { push(); return; } L(id).on = true; delete L(id).want; saveLink(); start(id); if (cur === id) open(id); }
function deactivate(id) { L(id).on = false; saveLink(); stop(id); }

async function decide(id, c) {
  const a = apps.get(id); if (!a || a.busy) return; const l = L(id);
  if (c === 'back') { l.on = false; l.choice = 'back'; saveLink(); stop(id); old.launch(a.info, true); return push(); }
  a.busy = c; push();
  try {
    if (a.state === 'on') stop(id);
    if (c === 'both') { const d = path.join(DATA, 'both', id); if (!fs.existsSync(d)) { fs.mkdirSync(d, { recursive: true }); for (const f of a.info.bothCopy || []) try { fs.cpSync(path.join(app.getPath('appData'), a.info.dataName, f), path.join(d, f), { recursive: true }); } catch {} } }
    l.choice = c; l.on = true; delete l.want; saveLink(); // laufende neue Einzel-Apps beenden sich dadurch selbst
    if (c === 'deactivate') await old.deactivate(a.info);
    if (c === 'uninstall') { const ok = await old.uninstall(a.info); l.choice = ok ? null : 'deactivate'; a.error = ok ? '' : 'Die alte App ließ sich nicht ganz löschen. Sie ist aber ausgeschaltet.'; saveLink(); }
  } catch (e) { a.error = e.message; } finally { a.busy = null; }
  start(id); if (cur === id && win && win.isVisible()) open(id); push();
}
// Entscheidung kam aus der alten App ("Rewind has a new home")
let askT = null;
function asks() { clearTimeout(askT); askT = setTimeout(() => { let n = []; try { n = fs.readdirSync(DATA); } catch {} for (const f of n) { const x = /^ask-([a-z0-9-]+)\.json$/.exec(f); if (!x) continue; const a = read(path.join(DATA, f), null); if (!a) continue; try { fs.rmSync(path.join(DATA, f)); } catch {} if (apps.has(x[1]) && ['uninstall', 'deactivate', 'both', 'back'].includes(a.ask)) decide(x[1], a.ask); } }, 250); }

// ---------- Fenster ----------
let opening = false;
const emb = id => { const a = apps.get(id); return a && a.m && a.m.embedded; };
function layout() {
  if (!win || win.isDestroyed()) return; const [w, h] = win.getContentSize();
  for (const a of apps.values()) { const e = emb(a.id); if (!e) continue; const on = hub.setup && a.id === cur && e.ready && !need(a) && !a.busy; e.view.setBounds({ x: RAIL, y: TOP, width: Math.max(1, w - RAIL), height: Math.max(1, h - TOP) }); if (e.shown !== on) { e.shown = on; e.view.setVisible(on); if (on) e.webContents.focus(); } const fo = on && win.isVisible() && win.isFocused(); if (!!e.foc !== fo) { e.foc = fo; e.emit(fo ? 'focus' : 'blur'); } }
}
function createWin() {
  const b = hub.bounds || {};
  win = new BrowserWindow({ width: b.width || 1420, height: b.height || 880, x: b.x, y: b.y, minWidth: 1160, minHeight: 720, frame: false, show: false, backgroundColor: winBg(), title: 'DynaTools', icon: path.join(__dirname, 'img', process.platform === 'win32' ? 'dyna.ico' : 'dyna.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.loadFile(path.join(__dirname, 'ui.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('resize', () => { layout(); popOrt(); }); win.on('focus', () => push()); win.on('blur', () => push()); win.on('maximize', () => push()); win.on('unmaximize', () => push());
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.on('hide', () => { popWeg(); if (!win.isMaximized()) hub.bounds = win.getBounds(); write(HUB, hub); });
  for (const a of apps.values()) if (emb(a.id)) win.contentView.addChildView(emb(a.id).view);
}
function showWin() { const was = win.isVisible(); if (!was) offenSeit = Date.now(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); if (!was) { if (basisF) setTimeout(() => basisRein(true), 400); else if (Object.keys(found).some(id => !leiseNeu(id)) || coreNew) auto(); if (Date.now() - lastTry > 3000) check(); } }
function open(id) {
  if (opening) return; opening = true;
  try {
    if (id && (apps.has(id) || id === 'settings')) cur = id; hub.last = cur; if (cur === 'settings') { const n = list().filter(betaNeu).filter(x => !(hub.beta || {})[x.id]); if (n.length) { hub.beta = { ...hub.beta, ...Object.fromEntries(n.map(x => [x.id, 1])) }; write(HUB, hub); } }
    const a = apps.get(cur); showWin(); if (!hub.setup) return push();
    if (a && a.state === 'off' && L(cur).want && !need(a) && !a.busy) { L(cur).on = true; delete L(cur).want; saveLink(); start(cur); } // erst der Klick aufs Icon startet die Einrichtung dieser App
    if (a && a.state === 'on') { if (!emb(cur)) { const m = a.m, go = () => { if (a.m === m && !m.embedded) { m.byHost = true; m.app.emit('second-instance', {}, []); } }; if (m.starting) setTimeout(go, 200); else go(); } else a.m.app.emit('hub-open'); }
    layout(); push();
  } finally { opening = false; }
}
// ---------- Teilen: jede App sagt in dyna.json (share), welche Dateien sie annimmt ----------
const passt = (a, files) => { const s = a.info.share; return !!s && files.length > 0 && files.every(f => new RegExp('\\.(?:' + s.ext + ')$', 'i').test(f)); };
const ziele = (von, files) => list().filter(a => a.id !== von && hub.setup && !need(a) && !a.busy && passt(a, files) && (!a.info.share.live || a.m && a.m.kann && a.m.kann())).map(a => ({ id: a.id, name: a.info.name, text: a.info.share.text, icon: icon(a) }));
async function teile(id, files, opt) {
  files = files.filter(f => typeof f === 'string' && fs.existsSync(f) && fs.statSync(f).isFile()); const a = apps.get(id); if (!files.length) throw Error('Die Datei gibt es nicht mehr'); if (!a || !passt(a, files)) throw Error('Das geht mit dieser Datei nicht');
  if (a.state !== 'on') activate(id); const live = a.info.share.live; if (!live) open(id); for (let i = 0; i < 100 && !(a.m && a.m.nimmt && (live || emb(id) && emb(id).ready)); i++) await new Promise(r => setTimeout(r, 100)); if (!a.m || !a.m.nimmt) throw Error(a.info.name + ' antwortet nicht');
  if (!live && !emb(id).isVisible()) open(id); return a.m.nimmt(files, opt);
}
shim.setHost({
  feedback: (t, n) => FB.sende(String(t || ''), n, fbInfo(), fbId()),
  frag: (id, n, ...a) => { const x = apps.get(id), f = x && x.state === 'on' && x.m && x.m.dienste && x.m.dienste[n]; return f ? f(...a) : null; },   // Apps fragen sich gegenseitig
  ziele, teile, kopiere: files => require('./datei').kopiere(files),
  theme, themeCss: () => fs.readFileSync(path.join(__dirname, 'theme.css'), 'utf8'),
  win: () => win, visible: id => !!win && win.isVisible() && cur === id, hide: () => win.hide(), choice: id => L(id).choice,
  attach: e => win.contentView.addChildView(e.view), detach: e => { try { win.contentView.removeChildView(e.view); } catch {} },
  changed: () => { layout(); push(); },
  // "auto" = Fenster meldet sich nur fertig geladen, das darf nichts aufreißen
  open: (id, auto) => { const a = apps.get(id), m = a && a.m; if (!m || (m.embedded && !m.embedded.ready)) return; if (auto && (m.starting || m.byHost)) { m.byHost = false; return layout(); } if (cur === id && win.isVisible() && !win.isMinimized()) return layout(); open(id); },
  apps: () => list().map(a => ({ id: a.id, name: a.info.name })), openApp: id => open(id || null),
  stop: id => setTimeout(() => deactivate(id), 0), trayChanged: () => trayMenu(),
});
function trayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'DynaTools öffnen', click: () => open() }, { type: 'separator' },
    ...list().filter(a => !still(a)).map(a => a.m && a.m.tray && a.m.tray.menu ? { label: a.info.name, submenu: a.m.tray.menu } : { label: a.info.name + (a.state === 'on' ? '' : ' (aus)'), click: () => open(a.id) }),
    { type: 'separator' }, { label: 'Beenden', click: () => quit() }]));
}
function quit(neu) { quitting = true; const ab = neu === true ? null : NU.tschuess(); for (const id of apps.keys()) stop(id); if (win && !win.isMaximized()) hub.bounds = win.getBounds(); write(HUB, hub); setTimeout(() => ab ? ab.then(() => app.exit(0)) : app.exit(0), 500); }

// ---------- GlassUpdate (eingebaut) ----------
let last = null, found = {}, checking = false, working = null, coreNew = null, needBase = false, checkErr = '', waiting = false, lastTry = 0; const fails = {};
// Fenster offen: alle 30 Sekunden. Fenster zu: alle 15 Minuten eine winzige Anfrage, dazu sofort beim Öffnen.
const autoAn = () => hub.autoUpd !== false;
const sichtbar = () => win && win.isVisible() && !win.isMinimized();
// Im Hintergrund nur wechseln, wenn er gerade nichts drückt. So ruckelt beim Zocken nichts.
const pause = s => { if (sichtbar()) return true; try { return powerMonitor.getSystemIdleTime() >= (+process.env.DT_IDLE || s); } catch { return true; } };
async function check(loud) {
  if (checking) return; checking = true; lastTry = Date.now(); const before = JSON.stringify([found, needBase, checkErr]); if (loud) push();
  try {
    const m = await upd.manifest(); checkErr = ''; if (m) geprueft = Date.now();
    if (m) {
      const f = {}, myBase = read(path.join(BASE, 'package.json'), {}).base || 1, t = read(path.join(DATA, 'core-try.json'), {}); needBase = false;
      for (const [id, p] of Object.entries({ ...m.apps, ...m.beta })) {
        const have = id === 'core' ? (coreNew || global.DT.coreVersion) : apps.has(id) ? apps.get(id).info.version : '0.0.0';
        if (cmp(p.version, have) <= 0 || read(BAD, {})[id] === p.version || (id === 'core' && t.version === p.version && t.fails >= 2)) continue;
        if ((p.needs || 1) > myBase) { needBase = true; continue; }
        f[id] = p;
      }
      last = m; found = f; basis = m.basis && m.basis.nr > myBase ? m.basis : null; if (basis && autoAn()) basisHolen();
    }
  } catch (e) { checkErr = e.message; console.log('[update]', e.message); } finally { checking = false; if (loud || JSON.stringify([found, needBase, checkErr]) !== before) push(); }
  if (loud || autoAn()) { await leise(); auto(loud); }
}
// Beta-Apps drängen sich nicht auf: Sie liegen still bereit, in den Einstellungen leuchtet ein Punkt, und erst der Schalter dort bringt sie in die Leiste
const still = a => !!(a && a.info.beta && a.state !== 'on' && !L(a.id).on), betaNeu = a => !!(a.info.beta && L(a.id).on === undefined), leiseNeu = id => !!(last && last.beta && last.beta[id]) && (!apps.has(id) || still(apps.get(id)));
async function leise() { for (const id of Object.keys(found)) if (leiseNeu(id) && !((fails[id] || { t: 0 }).t > Date.now())) await applyUpd(id); }
// Gerade gebraucht? (Fortnite, Clip speichern, Editor offen, Datei unterwegs, Freund verbunden, Text wird getippt)
// Antwortet eine App nicht, zählt sie nach 4 Sekunden als frei. Sonst würde ein Update für immer hängen.
const busy = a => Promise.race([busy0(a), new Promise(r => setTimeout(() => r(false), 4000))]);
async function busy0(a) {
  if (!a || !a.m) return false;
  try { if (a.m.busy && await a.m.busy()) return true; const e = a.m.embedded; if (e && win.isVisible() && cur === a.id) return await e.webContents.executeJavaScript("['INPUT','TEXTAREA','SELECT'].includes((document.activeElement||{}).tagName)&&document.hasFocus()"); } catch {}
  return false;
}
// Lädt und wechselt von allein. Wird die App gerade gebraucht, wartet das Update.
let autoRun = false, autoT = null;
let sofort = false, geprueft = 0;
async function auto(hand) {
  if (autoRun || !hand && !autoAn() && !coreNew) return; if (sichtbar() && !sofort && !geradeOffen()) { popZeig(hand); clearTimeout(autoT); autoT = setTimeout(() => auto(), 10000); return; } autoRun = true; clearTimeout(autoT); let left = false;
  try {
    for (const id of Object.keys(found)) { if ((fails[id] || { t: 0 }).t > Date.now()) { left = true; continue; } if (id !== 'core' && !sofort && (!pause(20) || await busy(apps.get(id)))) { left = true; continue; } await applyUpd(id); }
    if (coreNew) { let b = !sofort && !pause(120); if (!sofort) for (const a of apps.values()) if (a.busy || await busy(a)) b = true; if (b) left = true; else return restart(); }
  } finally { autoRun = false; const warS = sofort; sofort = false; if (warS) { popFehler = Object.keys(found).length > 0; if (popFehler) popZeig(true); else popWeg(); } if (waiting !== left) { waiting = left; push(); } if (left) autoT = setTimeout(() => auto(hand), 10000); }
}
// Auch das Grundgerüst kommt von allein: im Hintergrund laden, still installieren, wenn er 5 Minuten nichts macht, danach läuft alles weiter
let basis = null, basisF = '', basisT = null, basisBis = 0, basisLaeuft = false;
async function basisHolen() {
  if (basisLaeuft || basisF || basisBis > Date.now()) return; basisLaeuft = true; const b0 = basis;
  try { const b = b0.url ? b0 : await upd.release(); if (!b || b0.v && cmp(b.v, b0.v) < 0) { basisBis = Date.now() + 600e3; return; } basisF = await upd.fetchBasis(b); console.log('[update] Grundgerüst geladen', b.nr); clearInterval(basisT); basisT = setInterval(basisRein, 30000); if (geradeOffen()) basisRein(true); else { basisRein(); popZeig(); } } catch (e) { basisBis = Date.now() + 3600e3; console.log('[update] Grundgerüst:', e.message); } finally { basisLaeuft = false; }
}
// ---------- Pop-up: Ist DynaTools offen, zeigt es das Update mit den Neuerungen, statt einfach zu laden ----------
const PW = 336; let popMiss = false, pop = null, popV = null,   // popMiss: erst zeigen, wenn die Größe feststeht
   popH = 0, spaeter = '', offenSeit = 0, popFehler = false; const geradeOffen = () => sichtbar() && Date.now() - offenSeit < 12000;
const habe = id => id === 'core' ? global.DT.coreVersion : apps.has(id) ? apps.get(id).info.version : '0.0.0', neues = (id, p) => ({ id, n: id === 'core' ? 'DynaTools' : apps.has(id) ? apps.get(id).info.name : id, v: p.version, l: (p.neu || []).filter(x => cmp(x.v, habe(id)) > 0).flatMap(x => x.l).slice(0, 7) });
function popListe() { const l = Object.entries(found).filter(([id]) => id === 'core' || apps.has(id) && !leiseNeu(id)).map(([id, p]) => neues(id, p)); if (coreNew && !found.core && last && last.apps && last.apps.core) l.push(neues('core', last.apps.core)); if (basisF && basis) l.unshift({ id: 'basis', n: 'DynaTools', v: basis.v || '', l: basis.neu || [] }); return l; }
function popZeig(immer) {
  const l = popListe(), k = l.map(x => x.id + x.v).join(); if (!l.length || !hub.setup || !sichtbar() || !immer && (k === spaeter || !autoAn())) return popWeg(); if (!pop || pop.k !== k) popMiss = true; pop = { l, gross: l.some(x => x.id === 'basis'), laeuft: !!(sofort || working), fehler: popFehler, k };
  popBau();
}
function popBau() {
  if (!popV) { popV = new (require('electron').WebContentsView)({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } }); popV.setBackgroundColor('#00000000'); popV.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); popV.webContents.loadFile(path.join(__dirname, 'pop.html')); }
  win.contentView.addChildView(popV); popOrt(); push();
}
function popOrt() { if (!popV || !pop) return; const [w, h] = win.getContentSize(), H = Math.min(h - 60, popH || 260); popV.setBounds({ x: Math.max(0, w - PW - 6), y: h - H - 6, width: PW, height: H }); popV.setVisible(!popMiss); }
function popWeg() { if (!pop) return; pop = null; if (popV) try { win.contentView.removeChildView(popV); } catch {} push(); }
let basisJetzt = false; async function basisRein(hand) {
  if (!basisF || basisJetzt || quitting) return; if (hand && !pop) for (const a of apps.values()) if (a.busy || await busy(a)) return popZeig(); if (!hand) { if (!autoAn() || sichtbar() || !pause(300)) return; for (const a of apps.values()) if (a.busy || await busy(a)) return; }
  basisJetzt = true; clearInterval(basisT); console.log('[update] Grundgerüst wird installiert'); if (process.platform !== 'win32') return; const c = require('child_process').spawn(basisF, hand === true || sichtbar() ? ['/UPDATE'] : ['/S', '/NEUSTART'], { detached: true, stdio: 'ignore' }); c.on('error', e => { basisJetzt = false; basisF = ''; basisBis = Date.now() + 6 * 3600e3; console.log('[update] Grundgerüst:', e.message); }); c.unref();
}
function restart() { app.relaunch({ args: [...process.argv.slice(1).filter(v => v !== '--hidden' && !/^--(app|from)=/.test(v)), win.isVisible() ? '--app=' + cur : '--hidden'] }); quit(true); }
async function applyUpd(id) {
  const p = found[id]; if (!p || working) return; working = id; push();
  try {
    await upd.fetchApp(id, p); delete found[id]; delete fails[id];
    if (id === 'core') coreNew = p.version;
    else { const a = apps.get(id); if (a && a.state === 'on') { stop(id); start(id); if (cur === id && win.isVisible()) open(id); } scan(); }
    if (!leiseNeu(id)) hub.upd = [{ id, v: p.version, t: Date.now() }, ...(hub.upd || []).filter(x => x.id !== id)].slice(0, 6); write(HUB, hub);
    clean(id); console.log('[update] fertig', id, p.version);
  } catch (e) { const n = ((fails[id] || {}).n || 0) + 1; fails[id] = { n, t: Date.now() + Math.min(30, 2 ** n) * 60000 }; checkErr = e.message; console.log('[update]', id, e.message); } finally { working = null; push(); }
}
function clean(id) { const d = path.join(DATA, 'apps', id); let v = []; try { v = fs.readdirSync(d).filter(x => !x.endsWith('.neu')).sort(cmp); } catch {} for (const x of v.slice(0, -2)) { const p = path.join(d, x); if (apps.get(id) && apps.get(id).dir === p) continue; try { try { fs.unlinkSync(path.join(p, 'node_modules')); } catch { try { fs.rmdirSync(path.join(p, 'node_modules')); } catch {} } fs.rmSync(p, { recursive: true, force: true }); } catch {} } }

// Apps, die nur auf diesem PC liegen (nicht im Setup und nicht auf GitHub): Liegt eine neue Version im Ordner, läuft sie gleich, ohne Neustart
const gesehen = {}; let lokalAn = false;
async function lokal() {
  if (lokalAn || quitting || !hub.setup) return; lokalAn = true;
  try {
    let ids = []; try { ids = fs.readdirSync(path.join(DATA, 'apps')); } catch {}
    for (const id of ids) {
      if (id === 'core' || fs.existsSync(path.join(BASE, 'modules', id))) continue; const f = find(id), a = apps.get(id); if (!f || a && cmp(f.info.version, a.info.version) <= 0) continue;
      if (gesehen[id] !== f.info.version) { gesehen[id] = f.info.version; continue; } // eine Runde warten, bis alle Dateien da sind
      if (a && a.state === 'on') { if (a.busy || await busy(a)) continue; const offen = cur === id && win.isVisible(); stop(id); start(id); if (offen) open(id); } else scan();
      console.log('[lokal]', id, f.info.version); push(); layout();
    }
  } catch (e) { console.log('[lokal]', e.message); } finally { lokalAn = false; }
}
setInterval(lokal, 4000);

// ---------- Oberfläche ----------
const icons = new Map(), icon = a => { const f = path.join(a.dir, a.info.icon); if (!icons.has(f)) icons.set(f, pathToFileURL(f).href); return icons.get(f); };
const state = () => ({ setup: !hub.setup, from: hub.from || null, cur, theme: theme(), extra: read(path.join(__dirname, 'designs.json'), []), light: !!hub.light, focus: win.isFocused(), max: win.isMaximized(), version: global.DT.coreVersion, autostart: hub.autostart, checking, working, checkErr, needBase, waiting, geprueft, neustart: coreNew, pop, post: FB.post(), admin: NU.liste(), melden: hub.da || { ja: true, name: '' }, autoUpd: autoAn(), punkt: hub.setup && list().some(a => betaNeu(a) && !(hub.beta || {})[a.id]), da: Object.entries(found).filter(([id]) => !leiseNeu(id)).map(([id, p]) => (apps.has(id) ? apps.get(id).info.name : 'DynaTools') + ' ' + p.version), upd: (hub.upd || []).slice(0, 1).map(x => ({ n: apps.has(x.id) ? apps.get(x.id).info.name : 'DynaTools', v: x.v, t: x.t }))[0] || null, gu: old.gu() ? (hub.gu === 'on' ? 'on' : 'off') : null,
  apps: list().map(a => ({ id: a.id, name: a.info.name, desc: a.info.desc, does: a.info.does, twice: a.info.twice, icon: icon(a), version: a.info.version, beta: !!a.info.beta, still: still(a), frisch: betaNeu(a), on: a.state === 'on', ready: !!(emb(a.id) && emb(a.id).ready), need: need(a), choice: L(a.id).choice || null, old: old.installed(a.info), busy: a.busy || null, error: a.error || '' })) });
let pt = null; function push() { layout(); if (pt) return; pt = setTimeout(() => { pt = null; if (win && !win.isDestroyed()) { const s = state(); win.webContents.send('hub:state', s); if (popV && pop) popV.webContents.send('hub:state', s); } }, 30); }
const FB = require('./feedback'), NU = require('./nutzer');
const mine = e => win && (e.sender === win.webContents || popV && e.sender === popV.webContents);
ipcMain.handle('hub:state', e => mine(e) ? state() : null);
function fbInfo() { return `DynaTools ${global.DT.coreVersion}, ` + list().map(a => `${a.info.name} ${a.info.version}${a.state === 'on' ? '' : ' (aus)'}`).join(', ') + `, Windows ${require('os').release()}`; }
function fbId() { return hub.da && hub.da.ja && hub.da.name ? hub.da.id : ''; }
ipcMain.handle('hub:fb', (e, t, n) => mine(e) ? FB.sende(String(t || ''), n, fbInfo(), fbId()) : null);
ipcMain.handle('hub:log', e => mine(e) ? FB.protokoll() : '');
ipcMain.on('hub:do', (e, a, x, y) => {
  if (!mine(e)) return;
  if (a === 'min') win.minimize(); else if (a === 'max') win.isMaximized() ? win.unmaximize() : win.maximize(); else if (a === 'close') win.hide();
  else if (a === 'setup' && Array.isArray(x)) setupDone(x); else if (a === 'open') open(x); else if (a === 'on') activate(x); else if (a === 'off') deactivate(x);
  else if (a === 'decide' && ['uninstall', 'deactivate', 'both', 'back'].includes(y)) decide(x, y);
  else if (a === 'fb-gelesen') FB.gelesen(x && String(x)); else if (a === 'fb-weg') FB.weg(String(x)); else if (a === 'fb-holen') FB.rein().then(push); else if (a === 'fb-kopie') require('electron').clipboard.writeText(String(x)); else if (a === 'check') { for (const k in fails) delete fails[k]; check(true); } else if (a === 'sofort') { sofort = true; for (const k in fails) delete fails[k]; clearTimeout(autoT); auto(true); } else if (a === 'pop') { spaeter = ''; popZeig(true); } else if (a === 'pop-h') { if (!pop || y !== pop.k) return; popH = Math.max(100, Math.min(420, +x || 0)); popMiss = false; popOrt(); } else if (a === 'pop-nein') { spaeter = pop ? pop.k : ''; popWeg(); } else if (a === 'da') { NU.antwort(!!x, String(y || '')); push(); } else if (a === 'nu-holen') { NU.rein().then(push); NU.downloads(); FB.rein().then(push); } else if (a === 'nu-weg') NU.entferne(String(x)); else if (a === 'pop-ja') { if (basisF) { pop.laeuft = true; push(); return basisRein(true); } sofort = true; popFehler = false; for (const k in fails) delete fails[k]; clearTimeout(autoT); popZeig(true); auto(true); } else if (a === 'autoupd') { hub.autoUpd = !autoAn(); write(HUB, hub); push(); if (hub.autoUpd) check(); } else if (a === 'gu') { hub.gu = hub.gu === 'on' ? 'off' : 'on'; write(HUB, hub); old.guSet(hub.gu === 'on'); push(); }
  else if (a === 'theme') setTheme(x, y); else if (a === 'page') shell.openExternal(PAGE);
  else if (a === 'autostart') { hub.autostart = !hub.autostart; write(HUB, hub); old.autostart(hub.autostart, DATA); push(); }
});

app.on('second-instance', (_e, argv) => { if (argv.includes('--hidden')) return; const f = FROM(argv); if (f && hub.setup) return from(f); if (f) { hub.from = f; write(HUB, hub); } const a = argv.find(x => x.startsWith('--app=')); open(a ? a.slice(6) : null); });
app.on('window-all-closed', () => {}); app.on('before-quit', () => { quitting = true; });
// Manche Grafikkarten zeigen Videos über eine eigene Ebene, die bei mehreren Monitoren hängen bleibt: Bild steht, Ton läuft weiter
app.commandLine.appendSwitch('disable-direct-composition-video-overlays');
process.on('uncaughtException', e => console.log('[fehler]', e.stack)); process.on('unhandledRejection', e => console.log('[fehler]', e && e.stack || e));
app.whenReady().then(() => {
  Menu.setApplicationMenu(null); scan(); saveLink();
  const a = process.argv.find(x => x.startsWith('--app=')); cur = a ? a.slice(6) : hub.last || list()[0].id; if ((!apps.has(cur) || still(apps.get(cur))) && cur !== 'settings') cur = list()[0].id;
  createWin();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'img', 'tray.png'))); tray.setToolTip('DynaTools'); tray.on('click', () => open()); trayMenu();
  // Beim PC-Start zuerst Jarvis, damit Mouse 4 sofort geht, die anderen gleich danach
  const los = list().filter(x => hub.setup && L(x.id).on && !need(x)).sort((a, b) => HIDDEN ? (b.id === 'jarvis') - (a.id === 'jarvis') : 0);
  if (HIDDEN && los.length && los[0].id === 'jarvis') { start('jarvis'); los.slice(1).forEach((x, i) => setTimeout(() => { if (!quitting && L(x.id).on) start(x.id); }, 350 + i * 250)); } else for (const x of los) start(x.id);
  if (!HIDDEN) win.webContents.once('did-finish-load', () => hub.setup && hub.from ? from(hub.from) : open(cur));
  try { fs.watch(DATA, (_t, f) => { if (!f || String(f).startsWith('ask-')) asks(); }); } catch {} asks();
  // ältere Einzel-Apps ohne Umzugs-Seite könnten beim PC-Start trotzdem angehen: zweimal nachsehen, sonst nie
  for (const t of [15000, 60000]) setTimeout(() => { for (const x of list()) if (L(x.id).choice === 'deactivate' && L(x.id).on && old.installed(x.info)) old.deactivate(x.info, true); }, t);
  setTimeout(() => { if (read(path.join(DATA, 'core-try.json'), {}).version === global.DT.coreVersion) global.DT.coreOk(); }, 20000);
  setInterval(() => { if (sichtbar()) check(); else if (autoAn() && Date.now() - lastTry > (+process.env.DT_BG || 15 * 60000)) check(); }, 30000);
  setTimeout(() => { if (autoAn() && !sichtbar()) check(); }, HIDDEN ? 45000 : 20000);
  if (hub.gu !== 'on') old.guSet(false); // GlassUpdate steckt in DynaTools, die einzelne App bleibt aus
  setTimeout(() => old.autostart(hub.autostart, DATA), HIDDEN ? 20000 : 1500);   // beim PC-Start nichts Unnötiges tun
  FB.init(push); NU.init({ hub: () => hub, neu: push, setz: d => { hub.da = d; write(HUB, hub); }, apps: () => Object.fromEntries(list().map(x => [x.id, { n: x.info.name, v: x.info.version, an: x.state === 'on' }])) });
  { let n = 0; setInterval(() => { if (cur !== 'settings' || !sichtbar()) return; FB.suchen(); if (FB.key() && n++ % 5 === 0) { NU.rein(); NU.downloads(); } }, 5000); }
  if (process.env.DT_TEST) require(process.env.DT_TEST)({ apps, shim, open, activate, deactivate, decide, check, applyUpd, state, setTheme, win: () => win, quit, found: () => found, auto, busy, link: () => link });
});
