// Direkte Windows-Abfragen (über koffi) – ersetzt tasklist/PowerShell.
// Wichtig: Rewind startet dafür KEINE Hintergrund-Prozesse mehr. Ständig neu gestartete Prozesse
// (alle paar Sekunden) können in Vollbild-Spielen den Mauszeiger kaputt machen.
const path = require('path');
const IS_WIN = process.platform === 'win32';

let W = null;
// eigener Namensraum pro Start: in DynaTools kann Rewind mehrmals gestartet werden, Typnamen dürfen nicht doppelt sein
const T = 'RWW' + (globalThis.__rwwN = (globalThis.__rwwN || 0) + 1) + '_';
function load() {
  if (W !== null) return W;
  W = false;
  const STUB = process.env.REWIND_WIN_STUB; // nur für Tests auf Linux
  if (!IS_WIN && !STUB) return W;
  try {
    const koffi = require('koffi');
    const L = n => koffi.load(STUB || n);
    const user32 = L('user32.dll'), kernel32 = L('kernel32.dll'), shell32 = L('shell32.dll');
    const RECT = koffi.struct(`${T}RECT`, { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    const POINT = koffi.struct(`${T}POINT`, { x: 'int32', y: 'int32' });
    koffi.struct(`${T}MONITORINFO`, { cbSize: 'uint32', rcMonitor: RECT, rcWork: RECT, dwFlags: 'uint32' });
    koffi.struct(`${T}CURSORINFO`, { cbSize: 'uint32', flags: 'uint32', hCursor: 'void *', pt: POINT });
    koffi.struct(`${T}LASTINPUTINFO`, { cbSize: 'uint32', dwTime: 'uint32' });
    W = {
      koffi,
      GetAsyncKeyState: user32.func('short __stdcall GetAsyncKeyState(int vKey)'),
      GetLastInputInfo: user32.func(`int __stdcall GetLastInputInfo(_Inout_ ${T}LASTINPUTINFO *p)`),
      GetForegroundWindow: user32.func('void * __stdcall GetForegroundWindow()'),
      GetWindowRect: user32.func(`int __stdcall GetWindowRect(void *h, _Out_ ${T}RECT *r)`),
      GetClassNameW: user32.func('int __stdcall GetClassNameW(void *h, void *buf, int n)'),
      GetWindowTextW: user32.func('int __stdcall GetWindowTextW(void *h, void *buf, int n)'),
      GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(void *h, _Out_ uint32_t *pid)'),
      MonitorFromWindow: user32.func('void * __stdcall MonitorFromWindow(void *h, uint32_t flags)'),
      GetMonitorInfoW: user32.func(`int __stdcall GetMonitorInfoW(void *m, _Inout_ ${T}MONITORINFO *mi)`),
      GetCursorInfo: user32.func(`int __stdcall GetCursorInfo(_Inout_ ${T}CURSORINFO *ci)`),
      GetCursorPos: user32.func(`int __stdcall GetCursorPos(_Out_ ${T}POINT *p)`),
      SetCursorPos: user32.func('int __stdcall SetCursorPos(int x, int y)'),
      WindowFromPoint: user32.func(`void * __stdcall WindowFromPoint(${T}POINT p)`),
      GetAncestor: user32.func('void * __stdcall GetAncestor(void *h, uint32_t flags)'),
      SystemParametersInfoW: user32.func('int __stdcall SystemParametersInfoW(uint32_t a, uint32_t u, void *p, uint32_t f)'),
      SHQueryUserNotificationState: shell32.func('int32_t __stdcall SHQueryUserNotificationState(_Out_ int32_t *s)'),
      OpenProcess: kernel32.func('void * __stdcall OpenProcess(uint32_t access, int inherit, uint32_t pid)'),
      CloseHandle: kernel32.func('int __stdcall CloseHandle(void *h)'),
      QueryFullProcessImageNameW: kernel32.func('int __stdcall QueryFullProcessImageNameW(void *h, uint32_t flags, void *buf, _Inout_ uint32_t *size)'),
      K32EnumProcesses: kernel32.func('int __stdcall K32EnumProcesses(void *pids, uint32_t cb, _Out_ uint32_t *needed)'),
      GetProcessTimes: kernel32.func('int __stdcall GetProcessTimes(void *h, void *c, void *e, void *k, void *u)'),
      GetWindowLongPtrW: user32.func('intptr_t __stdcall GetWindowLongPtrW(void *h, int idx)'),
      SetWindowLongPtrW: user32.func('intptr_t __stdcall SetWindowLongPtrW(void *h, int idx, intptr_t v)'),
      SetWindowPos: user32.func('int __stdcall SetWindowPos(void *h, void *after, int x, int y, int cx, int cy, uint32_t flags)'),
      IsWindow: user32.func('int __stdcall IsWindow(void *h)'),
    };
  } catch (e) { console.log('[win] koffi nicht verfügbar:', e.message); W = false; }
  return W;
}

const ok = () => !!load();
const addr = p => { try { return !p ? '0' : typeof p === 'bigint' ? String(p) : String(W.koffi.address(p)); } catch { return '0'; } }; // koffi 3 (DynaTools) liefert Zahlen, koffi 2 (einzeln) Zeiger

function className(h) {
  const b = Buffer.alloc(512); const n = W.GetClassNameW(h, b, 256);
  return n > 0 ? b.toString('utf16le', 0, n * 2) : '';
}
function windowTitle(h) {
  const b = Buffer.alloc(1024); const n = W.GetWindowTextW(h, b, 512);
  return n > 0 ? b.toString('utf16le', 0, n * 2) : '';
}
function pidOf(h) { const p = [0]; W.GetWindowThreadProcessId(h, p); return p[0] >>> 0; }
const exeCache = new Map();
function exeOf(pid) {
  if (!pid) return '';
  const c = exeCache.get(pid); if (c && Date.now() - c.t < 30000) return c.exe;
  let exe = '';
  const h = W.OpenProcess(0x1000, 0, pid); // PROCESS_QUERY_LIMITED_INFORMATION
  if (h) {
    try { const b = Buffer.alloc(2048), sz = [1024]; if (W.QueryFullProcessImageNameW(h, 0, b, sz)) exe = b.toString('utf16le', 0, sz[0] * 2); }
    finally { W.CloseHandle(h); }
  }
  exeCache.set(pid, { exe, t: Date.now() });
  if (exeCache.size > 500) exeCache.clear();
  return exe;
}
const procName = exe => path.win32.basename(exe || '').replace(/\.exe$/i, '').toLowerCase();

// Vordergrund-Fenster: Klasse, Prozess, deckt es den ganzen Bildschirm ab?
function fgInfo() {
  if (!ok()) return null;
  try {
    const h = W.GetForegroundWindow(); if (!h) return null;
    const r = {}; if (!W.GetWindowRect(h, r)) return null;
    const mi = { cbSize: W.koffi.sizeof(`${T}MONITORINFO`), rcMonitor: {}, rcWork: {}, dwFlags: 0 };
    W.GetMonitorInfoW(W.MonitorFromWindow(h, 2), mi);
    const m = mi.rcMonitor;
    const covers = r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom;
    const pid = pidOf(h), exe = exeOf(pid);
    const q = [0]; let quns = 0; try { W.SHQueryUserNotificationState(q); quns = q[0]; } catch {}
    return { id: addr(h), hwnd: h, cls: className(h), title: windowTitle(h), pid, exe, proc: procName(exe), rect: r, mon: m, covers, quns };
  } catch (e) { return null; }
}

// Maus-Infos (für die Fehlersuche)
function cursorInfo() {
  if (!ok()) return null;
  try {
    const ci = { cbSize: W.koffi.sizeof(`${T}CURSORINFO`), flags: 0, hCursor: null, pt: { x: 0, y: 0 } };
    W.GetCursorInfo(ci);
    const under = W.WindowFromPoint({ x: ci.pt.x, y: ci.pt.y });
    const root = under ? W.GetAncestor(under, 2) : null;
    const upid = root ? pidOf(root) : 0;
    return { flags: ci.flags, cursor: addr(ci.hCursor), x: ci.pt.x, y: ci.pt.y, under: root ? className(root) : '', underProc: procName(exeOf(upid)), underPid: upid };
  } catch { return null; }
}

// Fenster ohne Rand über den ganzen Bildschirm legen („Randlos-Vollbild“).
// Sieht aus wie Vollbild, aber Windows kann es aufnehmen und der Mauszeiger bleibt sichtbar.
const WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000, WS_MINIMIZEBOX = 0x00020000, WS_MAXIMIZEBOX = 0x00010000, WS_SYSMENU = 0x00080000;
const WS_EX_EDGES = 0x00000001 | 0x00000200 | 0x00020000 | 0x00000100; // DLGMODALFRAME | CLIENTEDGE | STATICEDGE | WINDOWEDGE
function hasCaption(h) { try { return !!(Number(W.GetWindowLongPtrW(h, -16)) & WS_CAPTION); } catch { return false; } }
function makeBorderless(h, mon) {
  if (!ok() || !h || !mon) return false;
  try {
    const st = Number(W.GetWindowLongPtrW(h, -16));
    const ex = Number(W.GetWindowLongPtrW(h, -20));
    W.SetWindowLongPtrW(h, -16, st & ~(WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU));
    W.SetWindowLongPtrW(h, -20, ex & ~WS_EX_EDGES);
    // SWP_FRAMECHANGED | SWP_NOOWNERZORDER | SWP_SHOWWINDOW
    return !!W.SetWindowPos(h, null, mon.left, mon.top, mon.right - mon.left, mon.bottom - mon.top + 1, 0x0020 | 0x0200 | 0x0040);
  } catch (e) { return false; }
}

// Echtes Vollbild eines OpenGL-Spiels (Minecraft, Geometry Dash) „entschärfen“: Fenster 1 Pixel höher als der
// Bildschirm machen. Dann schaltet der Grafiktreiber nicht in den exklusiven Modus, Windows setzt das Bild wieder
// normal zusammen → Aufnahme, Popup und Maus funktionieren. Sieht für dich genauso aus wie vorher.
function unexclusive(h, mon) {
  if (!ok() || !h || !mon) return false;
  try { return !!W.SetWindowPos(h, null, mon.left, mon.top, mon.right - mon.left, mon.bottom - mon.top + 1, 0x0010 | 0x0200 | 0x0004); } // NOACTIVATE|NOOWNERZORDER|NOZORDER
  catch { return false; }
}

// Mauszeiger neu laden + minimal anstupsen (holt einen „verschwundenen“ Zeiger zurück)
function refreshCursor() {
  if (!ok()) return false;
  try {
    W.SystemParametersInfoW(0x57, 0, null, 0); // SPI_SETCURSORS: System-Zeiger neu laden
    const p = {}; if (W.GetCursorPos(p)) { W.SetCursorPos(p.x + 1, p.y); W.SetCursorPos(p.x, p.y); }
    return true;
  } catch { return false; }
}

// Läuft ein Prozess? (ohne tasklist)
function runningNames() {
  if (!ok()) return null;
  try {
    const b = Buffer.alloc(4 * 4096), need = [0];
    if (!W.K32EnumProcesses(b, b.length, need)) return null;
    const n = Math.min(4096, need[0] / 4), out = new Set();
    for (let i = 0; i < n; i++) { const pid = b.readUInt32LE(i * 4); if (pid) { const nm = procName(exeOf(pid)); if (nm) out.add(nm); } }
    return out;
  } catch { return null; }
}
function isRunning(image) {
  const s = runningNames(); if (!s) return null;
  return s.has(procName(image));
}

// CPU-Zeit eines Prozesses in ms (für den CPU-Wächter)
function cpuMs(pid) {
  if (!ok() || !pid) return 0;
  const h = W.OpenProcess(0x1000, 0, pid); if (!h) return 0;
  try {
    const c = Buffer.alloc(8), e = Buffer.alloc(8), k = Buffer.alloc(8), u = Buffer.alloc(8);
    if (!W.GetProcessTimes(h, c, e, k, u)) return 0;
    return Number(k.readBigUInt64LE() + u.readBigUInt64LE()) / 10000;
  } catch { return 0; } finally { W.CloseHandle(h); }
}

module.exports = { ok, load: () => load(), fgInfo, hasCaption, makeBorderless, unexclusive, cursorInfo, refreshCursor, isRunning, runningNames, cpuMs, procName, get W() { return load(); } };
