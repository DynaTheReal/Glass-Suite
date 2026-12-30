// Verbindung zu DynaTools. Ohne DynaTools passiert hier gar nichts: die App startet ganz normal.
// Mit DynaTools: Umzugs-Seite zeigen und auf die Entscheidung hören (uninstall / deactivate / both).
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const HOME = path.join(process.env.DT_DATA || app.getPath('appData'), 'DynaTools'), LINK = path.join(HOME, 'link.json');
const link = () => { try { const l = JSON.parse(fs.readFileSync(LINK, 'utf8')); return l.exe && fs.existsSync(l.exe) ? l : null; } catch { return null; } };

module.exports = function gate({ id, name, icon, start }) {
  const l = link(), hidden = process.argv.includes('--hidden'), special = process.argv.some(a => /^--(uninstall|updated|first-run)/.test(a));
  const me = l && l.apps && l.apps[id] || {}, c = me.choice;
  if (!l || c === 'both' || c === 'back' || process.argv.includes('--uninstall')) return run();
  if (hidden || special) { if (c === 'deactivate' || me.on) return app.exit(0); return run(); }
  show(l, c === 'deactivate');

  function run() {
    start();
    if (!l) return;
    // Fällt in DynaTools die Entscheidung, beendet sich diese App von selbst
    try { fs.watch(HOME, (_e, f) => { if (f && !String(f).startsWith('link.json')) return; setTimeout(() => { const n = link(), x = n && n.apps && n.apps[id]; if (x && x.on && x.choice !== 'both' && x.choice !== 'back') app.quit(); }, 150); }); } catch {}
  }
  function show(l, off) {
    app.setPath('userData', path.join(os.tmpdir(), 'dynatools-' + id));
    app.whenReady().then(() => {
      const w = new BrowserWindow({ width: 660, height: off ? 450 : 610, resizable: false, frame: false, show: false, backgroundColor: '#050608', title: name, icon, webPreferences: { preload: path.join(__dirname, 'dyna-preload.js'), contextIsolation: true } });
      w.loadFile(path.join(__dirname, 'dyna.html'), { query: { n: name, off: off ? 1 : '', i: require('url').pathToFileURL(icon).href, f: id } });
      w.once('ready-to-show', () => w.show());
      ipcMain.on('dyna', (_e, a) => {
        if (a === 'close') return app.exit(0);
        if (a !== 'open') { try { fs.writeFileSync(path.join(HOME, 'ask-' + id + '.json'), JSON.stringify({ ask: a })); } catch {} }
        // DynaTools führt die Entscheidung aus. "back" und "both" lassen diese App weiterlaufen.
        spawn(l.exe, [a === 'back' ? '--hidden' : '--app=' + id], { detached: true, stdio: 'ignore' }).unref();
        w.hide();
        if (a === 'back' || a === 'both') { let n = 0; const t = setInterval(() => { const x = link(), y = x && x.apps && x.apps[id]; if ((y && y.choice === a) || ++n > 40) { clearInterval(t); app.relaunch({ args: process.argv.slice(1).filter(v => v !== '--hidden') }); app.exit(0); } }, 250); }
        else setTimeout(() => app.exit(0), 300);
      });
    });
    app.on('window-all-closed', () => app.exit(0));
  }
};
