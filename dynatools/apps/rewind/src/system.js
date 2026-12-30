// Windows helpers: running processes, foreground app, autostart, uninstall, update files.
const { app, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const IS_WIN = process.platform === 'win32';
const INSTALL_DIR = IS_WIN ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'Programs', 'Rewind') : path.join(os.homedir(), '.rewind-app');
const EXE = path.join(INSTALL_DIR, 'Rewind.exe');
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Rewind';

function exec(cmd, args, timeout = 6000) {
  return new Promise(res => {
    execFile(cmd, args, { windowsHide: true, timeout }, (err, stdout) => res(err ? '' : String(stdout)));
  });
}

async function isRunning(image) {
  if (!IS_WIN) return false;
  const r = require('./win').isRunning(image); // ohne tasklist-Prozess
  if (r !== null) return r;
  const out = await exec('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/NH', '/FO', 'CSV']);
  return out.toLowerCase().includes(image.toLowerCase());
}

const FG_PS = `
Add-Type @"
using System; using System.Runtime.InteropServices;
public class RwFg { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }
"@
$p = 0; [void][RwFg]::GetWindowThreadProcessId([RwFg]::GetForegroundWindow(), [ref]$p)
$x = Get-Process -Id $p -ErrorAction SilentlyContinue
if ($x) { Write-Output ($x.ProcessName + "|" + $x.MainWindowTitle) }`;

const KNOWN = {
  'fortniteclient-win64-shipping': 'Fortnite', 'javaw': 'Minecraft', 'minecraft.windows': 'Minecraft',
  'robloxplayerbeta': 'Roblox', 'valorant-win64-shipping': 'Valorant', 'r5apex': 'Apex Legends', 'cs2': 'Counter-Strike 2',
  'rocketleague': 'Rocket League', 'geometrydash': 'Geometry Dash', 'gta5': 'GTA V', 'gta5_enhanced': 'GTA V', 'brawlhalla': 'Brawlhalla', 'cod': 'Call of Duty',
  'explorer': null, 'rewind': null, 'dynatools': null, 'electron': null,
};
function fgLine() {
  const f = require('./win').fgInfo();
  return f ? f.proc + '|' + (f.title || '') : '';
}
async function foregroundApp() {
  if (!IS_WIN) return null;
  const out = fgLine();
  if (!out) return null;
  const [proc, title] = out.split('|');
  const k = (proc || '').toLowerCase();
  if (k in KNOWN) return KNOWN[k];
  if (k === 'javaw' || /minecraft/i.test(title || '')) return 'Minecraft';
  const name = (title && title.length < 40 ? title : proc) || null;
  return name ? name.replace(/\s+-\s+.*$/, '').slice(0, 30) : null;
}

// Nur echte Spiele (kein Browser/YouTube) – für den Einfrier-Wächter
async function gameInFront() {
  if (!IS_WIN) return null;
  const out = fgLine();
  if (!out) return null;
  const [proc, title] = out.split('|');
  const k = (proc || '').toLowerCase();
  if (KNOWN[k]) return KNOWN[k];
  if (/minecraft/i.test(title || '') && k !== 'chrome' && k !== 'msedge' && k !== 'firefox' && k !== 'opera') return 'Minecraft';
  return null;
}

function reg(args) { return exec('reg.exe', args); }

async function setAutostart(on) {
  if (!IS_WIN) return;
  const exe = app.isPackaged ? process.execPath : EXE;
  if (on) {
    await reg(['add', RUN_KEY, '/v', 'Rewind', '/t', 'REG_SZ', '/d', `"${exe}" --hidden`, '/f']);
    // Zusätzlich als Aufgabe bei Anmeldung: startet ohne die ~10 s Autostart-Verzögerung von Windows
    const base = ['/Create', '/TN', 'Rewind Autostart', '/TR', `"${exe}" --hidden`, '/SC', 'ONLOGON', '/F'];
    if (!(await exec('schtasks.exe', [...base, '/RL', 'HIGHEST']))) await exec('schtasks.exe', base);
  } else {
    await reg(['delete', RUN_KEY, '/v', 'Rewind', '/f']);
    await exec('schtasks.exe', ['/Delete', '/TN', 'Rewind Autostart', '/F']);
  }
}

function shortcutPaths() {
  const startMenu = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Rewind.lnk');
  const desktop = path.join(app.getPath('desktop'), 'Rewind.lnk');
  return { startMenu, desktop };
}

async function uninstall() {
  if (!IS_WIN) return;
  await setAutostart(false);
  await reg(['delete', UNINSTALL_KEY, '/f']);
  const { startMenu, desktop } = shortcutPaths();
  for (const p of [startMenu, desktop]) try { fs.rmSync(p); } catch {}
  // remove the program folder after we exited (clips stay!)
  const cmd = `ping -n 3 127.0.0.1 >nul & rmdir /s /q "${INSTALL_DIR}"`;
  spawn('cmd.exe', ['/c', cmd], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

function cmpVer(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
}

// look for "Rewind Setup x.y.z.exe" in Documents/Downloads/Desktop
function findUpdate(current) {
  const dirs = [];
  for (const k of ['documents', 'downloads', 'desktop']) try { dirs.push(app.getPath(k)); } catch {}
  let best = null;
  for (const d of dirs) {
    let names = []; try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      const m = /^Rewind[ ._-]Setup[ ._-]?v?(\d+[._]\d+[._]\d+)\.exe$/i.exec(n);
      if (!m) continue;
      const v = m[1].replace(/_/g, '.');
      if (cmpVer(v, current) > 0 && (!best || cmpVer(v, best.version) > 0)) best = { version: v, file: path.join(d, n) };
    }
  }
  return best;
}

module.exports = { KNOWN, IS_WIN, INSTALL_DIR, EXE, RUN_KEY, UNINSTALL_KEY, exec, reg, isRunning, foregroundApp, gameInFront, setAutostart, uninstall, shortcutPaths, findUpdate, cmpVer };
