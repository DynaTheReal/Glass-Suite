// Custom installer: the portable "Rewind Setup x.y.z.exe" copies itself into
// %LOCALAPPDATA%\Programs\Rewind, creates shortcuts, uninstall entry and autostart.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const sys = require('./system');

const ROOT = path.join(__dirname, '..');
let win;
const isUpdateArg = process.argv.includes('--update');

function installedVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(sys.INSTALL_DIR, 'resources', 'app', 'package.json'), 'utf8')).version; } catch { return null; }
}

function listFiles(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(p, base, out);
    else out.push({ rel: path.relative(base, p), size: fs.statSync(p).size });
  }
  return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function stopRunning() {
  if (!sys.IS_WIN) return;
  const ps = `Get-Process -Name Rewind -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('${sys.INSTALL_DIR.replace(/'/g, "''")}', 'OrdinalIgnoreCase') } | Stop-Process -Force`;
  await sys.exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], 10000);
  await sleep(700);
}

async function install(opts, progress) {
  const demo = !!process.env.REWIND_INST_DEMO;
  const src = path.dirname(process.execPath);
  const dst = sys.INSTALL_DIR;
  progress(2, 'Rewind wird beendet …');
  if (!demo) await stopRunning();
  progress(5, 'Dateien werden vorbereitet …');
  if (demo) {
    for (let p = 5; p <= 92; p += 3) { progress(p, 'Dateien werden kopiert …'); await sleep(60); }
  } else {
    const files = listFiles(src);
    const total = files.reduce((a, f) => a + f.size, 0) || 1;
    // clean old app code (keeps nothing stale between versions)
    for (let i = 0; i < 5; i++) {
      try { fs.rmSync(path.join(dst, 'resources', 'app'), { recursive: true, force: true }); break; }
      catch { await stopRunning(); await sleep(800); }
    }
    let done = 0;
    for (const f of files) {
      const to = path.join(dst, f.rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      let ok = false;
      for (let i = 0; i < 6 && !ok; i++) {
        try { await fs.promises.copyFile(path.join(src, f.rel), to); ok = true; }
        catch (e) { if (i === 5) throw new Error('Datei gesperrt: ' + f.rel); await stopRunning(); await sleep(600); }
      }
      done += f.size;
      progress(5 + Math.round(done / total * 85), 'Dateien werden kopiert …');
    }
  }
  progress(92, 'Verknüpfungen …');
  if (!demo && sys.IS_WIN) {
    const { startMenu, desktop } = sys.shortcutPaths();
    const link = { target: sys.EXE, icon: sys.EXE, iconIndex: 0, appUserModelId: 'app.rewind.clips', description: 'Rewind – Clips & Highlights' };
    try { fs.mkdirSync(path.dirname(startMenu), { recursive: true }); shell.writeShortcutLink(startMenu, 'replace', link); } catch {}
    if (opts.desktop) { try { shell.writeShortcutLink(desktop, fs.existsSync(desktop) ? 'replace' : 'create', link); } catch {} }
    else if (!isUpdateArg) { try { fs.rmSync(desktop); } catch {} }
    progress(95, 'Registrierung …');
    const K = sys.UNINSTALL_KEY;
    const add = (n, t, d) => sys.reg(['add', K, '/v', n, '/t', t, '/d', d, '/f']);
    let kb = 0; try { kb = Math.round(listFiles(sys.INSTALL_DIR).reduce((a, f) => a + f.size, 0) / 1024); } catch {}
    await add('DisplayName', 'REG_SZ', 'Rewind');
    await add('DisplayVersion', 'REG_SZ', app.getVersion());
    await add('Publisher', 'REG_SZ', 'Rewind');
    await add('DisplayIcon', 'REG_SZ', sys.EXE);
    await add('InstallLocation', 'REG_SZ', sys.INSTALL_DIR);
    await add('UninstallString', 'REG_SZ', `"${sys.EXE}" --uninstall`);
    await add('NoModify', 'REG_DWORD', '1');
    await add('NoRepair', 'REG_DWORD', '1');
    if (kb) await add('EstimatedSize', 'REG_DWORD', String(kb));
    if (opts.autostart) await sys.reg(['add', sys.RUN_KEY, '/v', 'Rewind', '/t', 'REG_SZ', '/d', `"${sys.EXE}" --hidden`, '/f']);
    else if (!isUpdateArg) await sys.reg(['delete', sys.RUN_KEY, '/v', 'Rewind', '/f']);
    // pass the autostart choice to the app's settings
    if (!isUpdateArg) {
      try {
        const cfgFile = path.join(app.getPath('appData'), 'Rewind', 'config.json');
        let c = {}; try { c = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch {}
        c.autostart = !!opts.autostart;
        fs.mkdirSync(path.dirname(cfgFile), { recursive: true }); fs.writeFileSync(cfgFile, JSON.stringify(c, null, 2));
      } catch {}
    }
  }
  progress(100, 'Fertig');
}

function run() {
  app.whenReady().then(() => {
    win = new BrowserWindow({
      width: 860, height: 540, frame: false, transparent: true, resizable: false, show: false, backgroundColor: '#00000000',
      icon: path.join(ROOT, 'assets', 'icon.ico'), title: 'Rewind Setup',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false },
    });
    win.loadFile(path.join(ROOT, 'ui', 'installer.html'));
    win.once('ready-to-show', () => win.show());
    ipcMain.handle('inst:info', () => ({
      version: app.getVersion(), installed: installedVersion(), update: isUpdateArg, dir: sys.INSTALL_DIR,
    }));
    let wasInstalled = false;
    ipcMain.handle('inst:install', async (_e, opts) => {
      wasInstalled = !!installedVersion();
      try { await install(opts || {}, (p, label) => win.webContents.send('inst:progress', { p, label })); return { ok: true }; }
      catch (e) { return { ok: false, error: String(e.message || e) }; }
    });
    ipcMain.handle('inst:launch', () => {
      if (sys.IS_WIN && !process.env.REWIND_INST_DEMO) {
        const args = wasInstalled ? [`--updated=${app.getVersion()}`] : ['--first-run'];
        spawn(sys.EXE, args, { detached: true, stdio: 'ignore', cwd: sys.INSTALL_DIR }).unref();
      }
      setTimeout(() => app.quit(), 300);
    });
    ipcMain.on('inst:close', () => app.quit());
    if (process.env.REWIND_SHOT) {
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.REWIND_SHOT, img.toPNG());
        if (!process.env.REWIND_KEEP) app.quit();
      }, +(process.env.REWIND_SHOT_DELAY || 2500));
    }
  });
  app.on('window-all-closed', () => app.quit());
}

module.exports = { run };
