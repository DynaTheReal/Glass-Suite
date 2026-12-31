// Läuft während der Installation: eine Reise durch die vier Apps, am Ende wacht Jarvis auf.
// Das Setup schreibt den Fortschritt (0 bis 100) in eine Datei, diese Show liest ihn und startet am Ende DynaTools.
const { app, BrowserWindow, ipcMain, screen } = require('electron'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
module.exports = dir => {
  const TEST = process.env.DT_SHOWTEST, f = n => path.join(dir, n), lies = () => { try { return Math.max(0, Math.min(100, parseFloat(fs.readFileSync(f('p.txt'), 'utf8')) || 0)); } catch { return -1; } };
  app.setPath('userData', path.join(app.getPath('temp'), 'DynaTools-Show')); app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); let w = null, p = 0, weg = 0, fertig = false, gestartet = false;
  const start = () => { if (gestartet) return; gestartet = true; if (TEST) return; const e = { ...process.env }; delete e.ELECTRON_RUN_AS_NODE; spawn(process.execPath, process.argv.filter(a => /^--from=/.test(a)), { detached: true, stdio: 'ignore', cwd: path.dirname(process.execPath), env: e }).unref(); };
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    const a = screen.getPrimaryDisplay().workArea, W = Math.min(1080, a.width - 40), H = Math.min(660, a.height - 40);
    w = new BrowserWindow({ x: Math.round(a.x + (a.width - W) / 2), y: Math.round(a.y + (a.height - H) / 2), width: W, height: H, show: false, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, title: 'DynaTools Setup', icon: path.join(__dirname, '..', 'core', 'img', 'dyna.png'), webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'vor.js'), backgroundThrottling: false } });
    w.setMenu(null); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', e => e.preventDefault()); w.loadFile(path.join(__dirname, 'show.html'), process.argv.includes('--kurz') ? { hash: 'kurz' } : {});
    w.once('ready-to-show', () => { w.show(); w.focus(); try { fs.writeFileSync(f('bereit'), '1'); } catch {} });
    const t = setInterval(() => { const n = lies(); if (n < 0) { if (++weg > 50 && !fertig) { clearInterval(t); app.quit(); } return; } weg = 0; if (n !== p) { p = n; w.webContents.send('p', p); } if (p >= 100 && !fertig) { fertig = true; clearInterval(t); try { fs.writeFileSync(f('gelesen'), '1'); } catch {} setTimeout(() => { start(); app.quit(); }, 60000); } }, 120);
    ipcMain.on('start', start); ipcMain.on('ende', () => { start(); if (TEST) return; setTimeout(() => app.quit(), 200); }); ipcMain.on('klein', () => w.minimize());
    if (TEST) global.__show = { w, p: () => p, gestartet: () => gestartet };
  });
};
