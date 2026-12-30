// Vollbild-Wächter: erkennt, ob gerade ein Spiel im echten (exklusiven) Vollbild läuft.
// Echtes Vollbild blendet alle Overlays aus und lässt sich vom Bildschirm nicht abfilmen.
const { spawn, execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const EventEmitter = require('events');
const IS_WIN = process.platform === 'win32';

const win = require('./win');
// Klassen von OpenGL-Spielen (Minecraft, Geometry Dash …). Deren Vollbild lässt sich nicht abfilmen,
// und eine laufende Bildschirmaufnahme macht dort den Mauszeiger unsichtbar.
const GL_CLASSES = /^(GLFW\d*|LWJGL.*|SDL_app|SFML_Window|Cocos2dxWin32)$/i;

class FullscreenWatch extends EventEmitter {
  constructor() {
    super();
    this.state = { quns: 0, proc: '', exe: '', cls: '', id: '0', cover: false, exclusive: false, hostile: false };
    if ((IS_WIN || process.env.REWIND_WIN_STUB) && win.ok()) this.start();
  }
  start() {
    this.stopped = false;
    if ((!IS_WIN && !process.env.REWIND_WIN_STUB) || !win.ok() || this.timer) return;
    // nur Windows fragen – KEIN PowerShell-Prozess mehr
    this.timer = setInterval(() => this.poll(), 250);
    this.p = true;
  }
  poll() {
    const f = win.fgInfo(); if (!f) return;
    const exclusive = f.quns === 3; // QUNS_RUNNING_D3D_FULL_SCREEN = echtes Vollbild
    const gl = GL_CLASSES.test(f.cls);
    // Nur ECHTES Vollbild ist das Problem. Randlos-Vollbild (auch das von Rewind) kann normal aufgenommen werden.
    const hostile = f.covers && exclusive;
    const st = { quns: f.quns, proc: f.proc, exe: f.exe, cls: f.cls, id: f.id, hwnd: f.hwnd, title: f.title, cover: f.covers, exclusive, hostile, gl, mon: f.mon };
    const o = this.state;
    const changed = st.id !== o.id || st.cover !== o.cover || st.exclusive !== o.exclusive || st.hostile !== o.hostile || st.proc !== o.proc;
    this.state = st;
    if (changed) this.emit('change', st, o);
  }
  stop() { this.stopped = true; clearInterval(this.timer); this.timer = null; this.p = null; }
}

// ---------- Fixes ----------
// Fortnite: in den Einstellungen „Fenster-Vollbild“ setzen (geht nur, wenn Fortnite zu ist – sonst überschreibt es die Datei)
const FN_INI = () => path.join(process.env.LOCALAPPDATA || '', 'FortniteGame', 'Saved', 'Config', 'WindowsClient', 'GameUserSettings.ini');
function fortniteMode() {
  try { const m = /^FullscreenMode=(\d)/m.exec(fs.readFileSync(FN_INI(), 'utf8')); return m ? +m[1] : null; } catch { return null; }
}
function fixFortnite() {
  const f = FN_INI(); let s = fs.readFileSync(f, 'utf8');
  for (const k of ['FullscreenMode', 'LastConfirmedFullscreenMode', 'PreferredFullscreenMode']) {
    const re = new RegExp(`^${k}=\\d`, 'm');
    s = re.test(s) ? s.replace(re, `${k}=1`) : s;
  }
  fs.copyFileSync(f, f + '.rewind-backup');
  fs.writeFileSync(f, s);
  return true;
}
// Windows-„Vollbildoptimierungen“ für das Spiel wieder einschalten (dann ist auch „Vollbild“ abfilmbar)
const LAYERS = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers';
function fsoDisabled(exe) {
  return new Promise(res => {
    if (!IS_WIN || !exe) return res(false);
    execFile('reg', ['query', LAYERS, '/v', exe], { windowsHide: true }, (e, out) => res(!e && /DISABLEDXMAXIMIZEDWINDOWEDMODE/i.test(String(out))));
  });
}
function enableFso(exe) {
  return new Promise(res => {
    execFile('reg', ['query', LAYERS, '/v', exe], { windowsHide: true }, (e, out) => {
      if (e) return res(false);
      const m = /REG_SZ\s+(.*)$/m.exec(String(out)); const v = m ? m[1].trim() : '';
      const nv = v.split(/\s+/).filter(x => x && !/DISABLEDXMAXIMIZEDWINDOWEDMODE/i.test(x)).join(' ');
      const args = nv.replace(/^~\s*$/, '') ? ['add', LAYERS, '/v', exe, '/t', 'REG_SZ', '/d', nv, '/f'] : ['delete', LAYERS, '/v', exe, '/f'];
      execFile('reg', args, { windowsHide: true }, err => res(!err));
    });
  });
}

module.exports = { FullscreenWatch, fortniteMode, fixFortnite, fsoDisabled, enableFso };
