// Direkter Zugriff auf Windows (ohne Hilfsprogramme im Hintergrund)
const WIN = process.platform === 'win32';
if (!WIN) { module.exports = require('./win32-stub'); return; }
let koffi; try { koffi = require('koffi'); } catch (e) { module.exports = { ...require('./win32-stub'), error: e.message }; return; }
// In DynaTools kann Jarvis mehrmals starten, Typnamen dürfen dabei nicht doppelt sein
const Q = 'JV' + (globalThis.__jvN = (globalThis.__jvN || 0) + 1) + '_';
const u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll'), ole = koffi.load('ole32.dll');
let dwm = null; try { dwm = koffi.load('dwmapi.dll'); } catch {}
const RECT = koffi.struct(Q + 'RECT', { l: 'int', t: 'int', r: 'int', b: 'int' });
const PE32 = koffi.struct(Q + 'PROCESSENTRY32W', { dwSize: 'uint32', cntUsage: 'uint32', pid: 'uint32', heap: 'uintptr_t', mod: 'uint32', threads: 'uint32', ppid: 'uint32', pri: 'int32', flags: 'uint32', exe: koffi.array('uint16', 260) });
const KI = koffi.struct(Q + 'KEYBDINPUT', { wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', extra: 'uintptr_t', pad: 'uint64' });
const INPUT = koffi.struct(Q + 'INPUT', { type: 'uint32', ki: KI });
const EnumProc = koffi.proto('bool __stdcall ' + Q + 'EnumProc(intptr_t h, intptr_t l)');
const f = (lib, s) => lib.func('__stdcall ' + s.split('|')[1], s.split('|')[0], s.split('|')[2] ? s.split('|')[2].split(',') : []);
const CURSOR = koffi.struct(Q + 'CURSORINFO', { cb: 'uint32', flags: 'uint32', cur: 'intptr_t', x: 'int32', y: 'int32' }), GetCursorInfo = u.func(`bool __stdcall GetCursorInfo(_Inout_ ${Q}CURSORINFO *c)`), GetClipCursor = u.func(`bool __stdcall GetClipCursor(_Out_ ${Q}RECT *r)`), GetSystemMetrics = u.func('int __stdcall GetSystemMetrics(int i)');
const GetForegroundWindow = u.func('intptr_t __stdcall GetForegroundWindow()'), GetWindowThreadProcessId = u.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)'),
  GetWindowTextW = u.func('int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16 *s, int n)'), GetClassNameW = u.func('int __stdcall GetClassNameW(intptr_t h, _Out_ uint16 *s, int n)'),
  GetWindowRect = u.func(`bool __stdcall GetWindowRect(intptr_t h, _Out_ ${Q}RECT *r)`), IsWindowVisible = u.func('bool __stdcall IsWindowVisible(intptr_t h)'), IsIconic = u.func('bool __stdcall IsIconic(intptr_t h)'),
  EnumWindows = u.func(`bool __stdcall EnumWindows(${Q}EnumProc *cb, intptr_t l)`), ShowWindow = u.func('bool __stdcall ShowWindow(intptr_t h, int c)'), IsZoomed = u.func('bool __stdcall IsZoomed(intptr_t h)'),
  SetWindowPos = u.func('bool __stdcall SetWindowPos(intptr_t h, intptr_t a, int x, int y, int w, int hh, uint32 fl)'), SetForegroundWindow = u.func('bool __stdcall SetForegroundWindow(intptr_t h)'),
  BringWindowToTop = u.func('bool __stdcall BringWindowToTop(intptr_t h)'), AttachThreadInput = u.func('bool __stdcall AttachThreadInput(uint32 a, uint32 b, bool c)'),
  PostMessageW = u.func('bool __stdcall PostMessageW(intptr_t h, uint32 m, uintptr_t w, intptr_t l)'), GetWindowLongW = u.func('int32 __stdcall GetWindowLongW(intptr_t h, int i)'),
  keybd_event = u.func('void __stdcall keybd_event(uint8 vk, uint8 sc, uint32 fl, uintptr_t ex)'), MapVirtualKeyW = u.func('uint32 __stdcall MapVirtualKeyW(uint32 c, uint32 t)'),
  SetCursorPos = u.func('bool __stdcall SetCursorPos(int x, int y)'), mouse_event = u.func('void __stdcall mouse_event(uint32 fl, uint32 x, uint32 y, int32 d, uintptr_t ex)'),
  SendInput = u.func(`uint32 __stdcall SendInput(uint32 n, ${Q}INPUT *p, int sz)`),
  GetCurrentThreadId = k.func('uint32 __stdcall GetCurrentThreadId()'), OpenProcess = k.func('intptr_t __stdcall OpenProcess(uint32 a, bool i, uint32 p)'), CloseHandle = k.func('bool __stdcall CloseHandle(intptr_t h)'),
  TerminateProcess = k.func('bool __stdcall TerminateProcess(intptr_t h, uint32 c)'), QueryFullProcessImageNameW = k.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 fl, _Out_ uint16 *s, _Inout_ uint32 *n)'),
  CreateToolhelp32Snapshot = k.func('intptr_t __stdcall CreateToolhelp32Snapshot(uint32 f, uint32 p)'), Process32FirstW = k.func(`bool __stdcall Process32FirstW(intptr_t h, _Inout_ ${Q}PROCESSENTRY32W *p)`), Process32NextW = k.func(`bool __stdcall Process32NextW(intptr_t h, _Inout_ ${Q}PROCESSENTRY32W *p)`);
const DwmGet = dwm && dwm.func('int32 __stdcall DwmGetWindowAttribute(intptr_t h, uint32 a, _Out_ uint32 *v, uint32 n)');
const str = b => { let s = ''; for (const c of b) { if (!c) break; s += String.fromCharCode(c); } return s; };
const text = h => { const b = new Uint16Array(512); GetWindowTextW(h, b, 511); return str(b); };
const cls = h => { const b = new Uint16Array(128); GetClassNameW(h, b, 127); return str(b); };
const pidOf = h => { const p = [0]; GetWindowThreadProcessId(h, p); return p[0]; };
const rect = h => { const r = {}; return GetWindowRect(h, r) ? { x: r.l, y: r.t, w: r.r - r.l, ht: r.b - r.t } : { x: 0, y: 0, w: 0, ht: 0 }; };
const exeCache = new Map();
function exePath(pid) { if (exeCache.has(pid)) return exeCache.get(pid); let s = ''; const h = OpenProcess(0x1000, false, pid); if (h) { const b = new Uint16Array(1024), n = [1023]; if (QueryFullProcessImageNameW(h, 0, b, n)) s = str(b); CloseHandle(h); } if (exeCache.size > 400) exeCache.clear(); exeCache.set(pid, s); return s; }
const base = p => p.replace(/^.*[\\/]/, '');
function info(h) { if (!h) return null; const pid = pidOf(h), p = exePath(pid); return { h, pid, exe: base(p), path: p, title: text(h), cls: cls(h), min: IsIconic(h), max: IsZoomed(h), ...rect(h) }; }
const SHELL = /^(Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd|Windows\.UI\.Core\.CoreWindow|XamlExplorerHostIslandWindow)$/;
function foreground() { return info(GetForegroundWindow()); }
function windows() {
  const hs = []; const cb = koffi.register(h => { if (IsWindowVisible(h)) hs.push(h); return true; }, koffi.pointer(EnumProc)); try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
  return hs.filter(h => { if (GetWindowLongW(h, -20) & 0x80) return false; if (DwmGet) { const v = [0]; try { if (DwmGet(h, 14, v, 4) === 0 && v[0]) return false; } catch {} } return true; }).map(info).filter(w => w.title && !SHELL.test(w.cls) && w.pid !== process.pid && w.w > 60);
}
// Alle sichtbaren Fenster eines Programms, auch Menüs und die Taskleiste, das vorderste zuerst
function fenster(exe) { const hs = [], n = String(exe).toLowerCase(), cb = koffi.register(h => { if (IsWindowVisible(h)) hs.push(h); return true; }, koffi.pointer(EnumProc)); try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); } return hs.filter(h => { if (DwmGet) { const v = [0]; try { if (DwmGet(h, 14, v, 4) === 0 && v[0]) return false; } catch {} } return true; }).map(info).filter(w => w && w.w > 4 && String(w.exe).toLowerCase() === n); }
// Das Spotify-Fenster, auch wenn es minimiert oder im Infobereich ist. Im Titel steht das Lied, solange etwas läuft.
let spH = 0; function spotify() { const ok = h => /^Chrome_WidgetWin/.test(cls(h)) && /^spotify\.exe$/i.test(base(exePath(pidOf(h)))); if (spH && ok(spH)) { const t = text(spH); if (t) return { h: spH, title: t }; } spH = 0; const hs = [], cb = koffi.register(h => { hs.push(h); return true; }, koffi.pointer(EnumProc)); try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); } let best = null; for (const h of hs) { if (!ok(h)) continue; const t = text(h); if (!t) continue; const r = rect(h), p = (IsWindowVisible(h) ? 1e9 : 0) + r.w * r.ht; if (!best || p > best.p) best = { h, title: t, p }; } if (best) spH = best.h; return best; }
const appcmd = (h, c) => PostMessageW(h, 0x319, h, c * 65536);
function processes() {
  const s = CreateToolhelp32Snapshot(2, 0), out = [], p = { dwSize: koffi.sizeof(PE32), cntUsage: 0, pid: 0, heap: 0, mod: 0, threads: 0, ppid: 0, pri: 0, flags: 0, exe: new Uint16Array(260) };
  if (Process32FirstW(s, p)) do out.push({ pid: p.pid, ppid: p.ppid, exe: str(p.exe) }); while (Process32NextW(s, p)); CloseHandle(s); return out;
}
const FT = koffi.struct(Q + 'FT2', { lo: 'uint32', hi: 'uint32' }), GetProcessTimes = k.func(`bool __stdcall GetProcessTimes(intptr_t h, _Out_ ${Q}FT2 *a, _Out_ ${Q}FT2 *b, _Out_ ${Q}FT2 *c, _Out_ ${Q}FT2 *d)`);
// Rechenzeit aller genannten Prozesse zusammen, in Millisekunden
function cpuZeit(pids) { let s = 0, n = 0; for (const p of pids) { const h = OpenProcess(0x1000, false, p); if (!h) continue; const a = {}, b = {}, c = {}, d = {}; if (GetProcessTimes(h, a, b, c, d)) { s += (c.hi * 2 ** 32 + c.lo + d.hi * 2 ** 32 + d.lo) / 1e4; n++; } CloseHandle(h); } return n ? s : null; }
const PMC = koffi.struct(Q + 'PMC2', { cb: 'uint32', f: 'uint32', peak: 'size_t', ws: 'size_t', a: 'size_t', b: 'size_t', c: 'size_t', d: 'size_t', pf: 'size_t', ppf: 'size_t' }); let GetMem = null; try { GetMem = k.func(`bool __stdcall K32GetProcessMemoryInfo(intptr_t h, _Out_ ${Q}PMC2 *p, uint32 n)`); } catch {}
function speicher(pid) { if (!GetMem) return 0; const h = OpenProcess(0x1000, false, pid); if (!h) return 0; const p = {}; const ok = GetMem(h, p, koffi.sizeof(PMC)); CloseHandle(h); return ok ? Number(p.ws) : 0; }
function kill(pid) { const h = OpenProcess(1, false, pid); if (!h) return false; const ok = TerminateProcess(h, 1); CloseHandle(h); return ok; }
function focus(h) {
  if (IsIconic(h)) ShowWindow(h, 9); const fg = GetForegroundWindow(), me = GetCurrentThreadId(), p = [0], a = GetWindowThreadProcessId(fg, p), b = GetWindowThreadProcessId(h, p);
  if (a && a !== me) AttachThreadInput(me, a, true); if (b && b !== me && b !== a) AttachThreadInput(me, b, true);
  BringWindowToTop(h); SetForegroundWindow(h);
  if (a && a !== me) AttachThreadInput(me, a, false); if (b && b !== me && b !== a) AttachThreadInput(me, b, false); return GetForegroundWindow() === h;
}
const nap = ms => new Promise(r => setTimeout(r, ms));
// Holt ein Fenster wirklich nach vorne. War es minimiert, wird es groß gemacht. Prüft, ob es geklappt hat.
async function raise(h) {
  if (IsIconic(h)) { const big = !!(GetWindowLongW(h, -16) & 0x10000); ShowWindow(h, big ? 3 : 9); await nap(120); if (IsIconic(h)) { PostMessageW(h, 0x112, big ? 0xF030 : 0xF120, 0); await nap(250); } if (IsIconic(h)) return false; }
  if (!IsWindowVisible(h)) ShowWindow(h, 5); if (focus(h)) return true; await nap(80); keybd_event(0x12, 0, 0, 0); keybd_event(0x12, 0, 2, 0); if (focus(h)) return true; await nap(120); return GetForegroundWindow() === h;
}
// Ist die Maus vom Spiel gefangen? Dann ist kein Menü offen.
function mouseCaught(h) {
  const c = { cb: koffi.sizeof(CURSOR), flags: 0, cur: 0, x: 0, y: 0 }; if (GetCursorInfo(c) && (!(c.flags & 1) || !c.cur)) return true;
  const r = {}; if (!GetClipCursor(r)) return false; const w = rect(h), sw = GetSystemMetrics(78), sh = GetSystemMetrics(79); return (r.r - r.l < sw - 4 || r.b - r.t < sh - 4) && r.l >= w.x - 2 && r.t >= w.y - 2 && r.r <= w.x + w.w + 2 && r.b <= w.y + w.ht + 2;
}
const show = (h, c) => ShowWindow(h, c), close = h => PostMessageW(h, 0x10, 0, 0);
function place(h, r, max) { ShowWindow(h, 4); SetWindowPos(h, 0, r.x, r.y, r.w, r.h, 0x14); if (max) ShowWindow(h, 3); }
const top = (h, on) => SetWindowPos(h, on ? -1 : -2, 0, 0, 0, 0, 0x13);
function scroll(h, notches) { const r = rect(h), x = r.x + (r.w >> 1), y = r.y + (r.ht >> 1); PostMessageW(h, 0x20A, (((notches * 120) & 0xffff) * 65536) >>> 0, ((y & 0xffff) * 65536 + (x & 0xffff)) | 0); }
const VK = { enter: 13, esc: 27, escape: 27, tab: 9, space: 32, leertaste: 32, backspace: 8, delete: 46, entf: 46, insert: 45, home: 36, end: 35, ende: 35, pageup: 33, pagedown: 34, up: 38, down: 40, left: 37, right: 39, ctrl: 17, strg: 17, control: 17, shift: 16, umschalt: 16, alt: 18, win: 91, windows: 91, plus: 187, minus: 189, printscreen: 44, druck: 44, volup: 175, voldown: 174, volmute: 173, playpause: 179, next: 176, prev: 177, stop: 178 };
for (let i = 1; i <= 24; i++) VK['f' + i] = 111 + i; for (let i = 0; i < 10; i++) VK['' + i] = 48 + i; for (let i = 65; i < 91; i++) VK[String.fromCharCode(i + 32)] = i;
const EXT = new Set([33, 34, 35, 36, 37, 38, 39, 40, 45, 46, 91, 173, 174, 175, 176, 177, 178, 179]);
const key = (vk, up) => keybd_event(vk, MapVirtualKeyW(vk, 0) & 255, (up ? 2 : 0) | (EXT.has(vk) ? 1 : 0), 0);
function keys(combo) { const ks = String(combo).toLowerCase().split('+').map(x => VK[x.trim()]).filter(Boolean); if (!ks.length || ks.length !== String(combo).split('+').length) return false; ks.forEach(v => key(v)); ks.reverse().forEach(v => key(v, true)); return true; }
const down = c => String(c).split('+').forEach(x => VK[x] && key(VK[x])), up = c => String(c).split('+').reverse().forEach(x => VK[x] && key(VK[x], true));
function type(t) { const n = koffi.sizeof(INPUT); for (const c of t) for (let i = 0; i < c.length; i++) { const sc = c.charCodeAt(i), mk = fl => ({ type: 1, ki: { wVk: c === '\n' ? 13 : 0, wScan: c === '\n' ? 0 : sc, dwFlags: fl | (c === '\n' ? 0 : 4), time: 0, extra: 0, pad: 0 } }); SendInput(1, [mk(0)], n); SendInput(1, [mk(2)], n); } }
// Zweite Maus: kurz hin, klicken, und seine eigene Maus steht wieder da, wo sie war
const curPos = () => { const c = { cb: koffi.sizeof(CURSOR), flags: 0, cur: 0, x: 0, y: 0 }; return GetCursorInfo(c) ? { x: c.x, y: c.y } : null; };
function click(x, y, art) { const o = curPos(), [a, b] = art === 'rechts' ? [8, 16] : [2, 4]; SetCursorPos(x, y); for (let i = 0; i < (art === 'doppelt' ? 2 : 1); i++) { mouse_event(a, 0, 0, 0, 0); mouse_event(b, 0, 0, 0, 0); } if (o) setTimeout(() => SetCursorPos(o.x, o.y), 60); return true; }
// Für Minecraft: Maus relativ schieben, Taste halten, Innenfläche vom Fenster
const schub = (dx, dy) => mouse_event(1, dx >>> 0, dy >>> 0, 0, 0), knopf = (b, an) => mouse_event(b === 'rechts' ? (an ? 8 : 16) : (an ? 2 : 4), 0, 0, 0, 0), zeig = (x, y) => SetCursorPos(x, y);
const POINT = koffi.struct(Q + 'POINT', { x: 'int', y: 'int' }), GetClientRect = u.func(`bool __stdcall GetClientRect(intptr_t h, _Out_ ${Q}RECT *r)`), ClientToScreen = u.func(`bool __stdcall ClientToScreen(intptr_t h, _Inout_ ${Q}POINT *p)`);
function innen(h) { const r = {}, p = { x: 0, y: 0 }; if (!GetClientRect(h, r) || !ClientToScreen(h, p)) return null; return { x: p.x, y: p.y, w: r.r, h: r.b }; }
// Hält ein anderes Programm diese Datei gesperrt? (Minecraft sperrt so die offene Welt)
const CreateFileW = k.func('intptr_t __stdcall CreateFileW(str16 n, uint32 a, uint32 s, intptr_t q, uint32 c, uint32 f, intptr_t t)'), LockFile = k.func('bool __stdcall LockFile(intptr_t h, uint32 a, uint32 b, uint32 c, uint32 d)'), UnlockFile = k.func('bool __stdcall UnlockFile(intptr_t h, uint32 a, uint32 b, uint32 c, uint32 d)');
function gesperrt(p) { const h = CreateFileW(p, 0xC0000000, 7, 0, 3, 0, 0); if (Number(h) === -1) return false; try { if (!LockFile(h, 0, 0, 1, 0)) return true; UnlockFile(h, 0, 0, 1, 0); return false; } finally { CloseHandle(h); } }
async function drag(x, y, x2, y2) { const o = curPos(); SetCursorPos(x, y); mouse_event(2, 0, 0, 0, 0); await nap(60); for (let i = 1; i <= 16; i++) { SetCursorPos(Math.round(x + (x2 - x) * i / 16), Math.round(y + (y2 - y) * i / 16)); await nap(14); } await nap(60); mouse_event(4, 0, 0, 0, 0); if (o) SetCursorPos(o.x, o.y); return true; }
function wheelAt(x, y, n) { const o = curPos(); SetCursorPos(x, y); mouse_event(0x800, 0, 0, n * 120, 0); if (o) setTimeout(() => SetCursorPos(o.x, o.y), 60); return true; }
// ---------- Ton (Core Audio) ----------
const guid = s => { const p = s.split('-'), b = Buffer.alloc(16); b.writeUInt32LE(parseInt(p[0], 16), 0); b.writeUInt16LE(parseInt(p[1], 16), 4); b.writeUInt16LE(parseInt(p[2], 16), 6); Buffer.from(p[3] + p[4], 'hex').copy(b, 8); return b; };
const CoInitializeEx = ole.func('int32 __stdcall CoInitializeEx(void *p, uint32 f)'), CoCreateInstance = ole.func('int32 __stdcall CoCreateInstance(void *c, void *o, uint32 x, void *i, _Out_ void **pp)');
const P = {}; const proto = (n, args) => P[n] = P[n] || koffi.proto(`int32 __stdcall ${Q}${n}(void *self${args ? ', ' + args : ''})`);
const pOut = proto('m_out', '_Out_ void **o'), pRel = proto('m_rel', ''), pDef = proto('m_def', 'int f, int r, _Out_ void **o'), pAct = proto('m_act', 'void *i, uint32 c, void *p, _Out_ void **o'), pSetF = proto('m_setf', 'float v, void *g'), pGetF = proto('m_getf', '_Out_ float *v'), pSetB = proto('m_setb', 'int v, void *g'), pGetI = proto('m_geti', '_Out_ int *v'), pGetU = proto('m_getu', '_Out_ uint32 *v'), pIdx = proto('m_idx', 'int i, _Out_ void **o'), pQI = proto('m_qi', 'void *i, _Out_ void **o');
const call = (o, i, p, ...a) => { const vt = koffi.decode(o, 'void *'), fn = koffi.decode(vt, i * 8, 'void *'); return koffi.call(fn, p, o, ...a); };
const rel = o => { try { o && call(o, 2, pRel); } catch {} };
function device(flow) { CoInitializeEx(null, 2); const e = [null]; if (CoCreateInstance(guid('BCDE0395-E52F-467C-8E3D-C4579291692E'), null, 23, guid('A95664D2-9614-4F35-A746-DE8DB63617E6'), e) < 0) throw Error('kein Ton'); const d = [null], r = call(e[0], 4, pDef, flow, 1, d); rel(e[0]); if (r < 0 || !d[0]) throw Error('kein Tongerät'); return d[0]; }
function endpoint(flow, fn) { const d = device(flow), v = [null]; const r = call(d, 3, pAct, guid('5CDF2C82-841E-4546-9722-0CF74078229A'), 23, null, v); rel(d); if (r < 0) throw Error('kein Tongerät'); try { return fn(v[0]); } finally { rel(v[0]); } }
const volume = { get: (fl = 0) => endpoint(fl, v => { const x = [0], m = [0]; call(v, 9, pGetF, x); call(v, 15, pGetI, m); return { v: Math.round(x[0] * 100), mute: !!m[0] }; }), set: (n, fl = 0) => endpoint(fl, v => { if (call(v, 7, pSetF, Math.max(0, Math.min(1, n / 100)), null) < 0) throw Error('Lautstärke geht nicht'); if (n > 0) call(v, 14, pSetB, 0, null); }), mute: (on, fl = 0) => endpoint(fl, v => { call(v, 14, pSetB, on ? 1 : 0, null); }) };
function sessions(fn) {
  const d = device(0), m = [null], e = [null], n = [0], out = []; let r = call(d, 3, pAct, guid('77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F'), 23, null, m); rel(d); if (r < 0) return out;
  call(m[0], 5, pOut, e); rel(m[0]); if (!e[0]) return out; call(e[0], 3, pGetI, n);
  for (let i = 0; i < n[0]; i++) { const c = [null], c2 = [null], sv = [null], pid = [0]; if (call(e[0], 4, pIdx, i, c) < 0) continue; if (call(c[0], 0, pQI, guid('BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D'), c2) >= 0) { call(c2[0], 14, pGetU, pid); if (pid[0] && call(c[0], 0, pQI, guid('87CE5498-68D6-44E5-9215-6DA47EF883D8'), sv) >= 0) { const x = [0], mu = [0]; call(sv[0], 4, pGetF, x); call(sv[0], 6, pGetI, mu); const zu = [0]; call(c[0], 3, pGetI, zu); const s = { pid: pid[0], exe: base(exePath(pid[0])), v: Math.round(x[0] * 100), mute: !!mu[0], aktiv: zu[0] === 1 }; if (fn) fn(s, y => call(sv[0], 3, pSetF, Math.max(0, Math.min(1, y / 100)), null), b => call(sv[0], 5, pSetB, b ? 1 : 0, null)); out.push(s); rel(sv[0]); } rel(c2[0]); } rel(c[0]); }
  rel(e[0]); return out;
}
// ---------- Verschlüsseln (Windows, nur für dieses Benutzerkonto lesbar) ----------
const BLOB = koffi.struct(Q + 'DATA_BLOB', { n: 'uint32', p: 'void *' }), crypt = koffi.load('crypt32.dll'), LocalFree = k.func('void * __stdcall LocalFree(void *p)');
const Prot = crypt.func(`bool __stdcall CryptProtectData(${Q}DATA_BLOB *a, void *d, void *e, void *r, void *u, uint32 f, _Out_ ${Q}DATA_BLOB *o)`), Unprot = crypt.func(`bool __stdcall CryptUnprotectData(${Q}DATA_BLOB *a, void *d, void *e, void *r, void *u, uint32 f, _Out_ ${Q}DATA_BLOB *o)`);
const dp = (fn, b) => { const o = {}; if (!fn({ n: b.length, p: b }, null, null, null, null, 1, o)) throw Error('Schutz fehlgeschlagen'); const r = Buffer.from(koffi.decode(o.p, koffi.array('uint8', o.n))); LocalFree(o.p); return r; };
const protect = s => dp(Prot, Buffer.from(s, 'utf8')).toString('base64'), unprotect = s => dp(Unprot, Buffer.from(s, 'base64')).toString('utf8');
// ---------- Windows-Kleinigkeiten, für die früher PowerShell lief ----------
const SysParam = u.func('bool __stdcall SystemParametersInfoW(uint32 a, uint32 b, str16 p, uint32 f)'), SendTime = u.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t h, uint32 m, uintptr_t w, str16 l, uint32 f, uint32 t, void *r)'), shl = koffi.load('shell32.dll'), Leeren = shl.func('int32 __stdcall SHEmptyRecycleBinW(intptr_t h, void *p, uint32 f)');
// Mit welchen Angaben wurde ein Programm gestartet? (Minecraft: --gameDir)
const NtQuery = koffi.load('ntdll.dll').func('int32 __stdcall NtQueryInformationProcess(intptr_t h, int32 c, _Out_ uint8 *p, uint32 n, void *r)');
function befehlszeile(pid) { const h = OpenProcess(0x1000, false, pid); if (!h) return ''; try { const b = Buffer.alloc(65536); if (NtQuery(h, 60, b, b.length, null) < 0) return ''; return b.toString('utf16le', 16, 16 + b.readUInt16LE(0)); } catch { return ''; } finally { CloseHandle(h); } }
// ---------- Zwischenablage ----------
const ClipNr = u.func('uint32 __stdcall GetClipboardSequenceNumber()'), FormatNr = u.func('uint32 __stdcall RegisterClipboardFormatW(str16 n)'), FormatDa = u.func('bool __stdcall IsClipboardFormatAvailable(uint32 f)'), ClipAuf = u.func('bool __stdcall OpenClipboard(intptr_t h)'), ClipZu = u.func('bool __stdcall CloseClipboard()'), ClipHol = u.func('void * __stdcall GetClipboardData(uint32 f)'), DropName = shl.func('uint32 __stdcall DragQueryFileW(void *h, uint32 i, _Out_ uint16 *s, uint32 n)'), GLock = k.func('void * __stdcall GlobalLock(void *h)'), GFrei = k.func('bool __stdcall GlobalUnlock(void *h)');
const clipNr = () => ClipNr(), fmt = {}, F_ = n => fmt[n] || (fmt[n] = FormatNr(n));
// Passwort-Programme und Browser markieren geheime Sachen. Die merkt sich Jarvis nie
function clipGeheim() { if (FormatDa(F_('ExcludeClipboardContentFromMonitorProcessing')) || FormatDa(F_('Clipboard Viewer Ignore'))) return true; const f = F_('CanIncludeInClipboardHistory'); if (!FormatDa(f) || !ClipAuf(0)) return false; try { const h = ClipHol(f), p = h && GLock(h); if (!p) return false; const v = koffi.decode(p, 'uint32'); GFrei(h); return v === 0; } finally { ClipZu(); } }
function clipFiles() { if (!FormatDa(15) || !ClipAuf(0)) return []; try { const h = ClipHol(15), o = []; if (!h) return o; const n = DropName(h, 0xffffffff, null, 0); for (let i = 0; i < Math.min(n, 50); i++) { const b = new Uint16Array(1024); DropName(h, i, b, 1023); const s = str(b); if (s) o.push(s); } return o; } finally { ClipZu(); } }
const schirmAus = () => PostMessageW(0xffff, 0x112, 0xf170, 2), themaNeu = () => SendTime(0xffff, 0x1A, 0, 'ImmersiveColorSet', 2, 400, null), hintergrund = p => SysParam(20, 0, p, 3), papierkorb = () => Leeren(0, null, 7) >= 0;
// Arbeitsspeicher-Takt aus den Gerätedaten vom Mainboard: v = möglich, k = eingestellt
const Firm = k.func('uint32 __stdcall GetSystemFirmwareTable(uint32 a, uint32 b, void *p, uint32 n)');
function ramLies(b) { const o = []; let i = 8; while (i + 4 < b.length) { const t = b[i], n = b[i + 1]; if (n < 4) break; if (t === 17 && n > 0x21) { const g = b.readUInt16LE(i + 0x0C), v = b.readUInt16LE(i + 0x15), kt = b.readUInt16LE(i + 0x20); if (g && v && v < 0xffff && kt) o.push({ v, k: kt }); } i += n; while (i + 1 < b.length && (b[i] || b[i + 1])) i++; i += 2; } return o; }
const ramTakt = () => { const n = Firm(0x52534D42, 0, null, 0); if (!n) return []; const b = Buffer.alloc(n); return Firm(0x52534D42, 0, b, n) ? ramLies(b) : []; };
// Schnelles Bild von einem Monitor direkt über Windows. Rückgabe: BGRA-Puffer in Zielgröße oder null
let gd = null; function gdi() { if (gd) return gd; const g = koffi.load('gdi32.dll'); return gd = { GetDC: u.func('intptr_t __stdcall GetDC(intptr_t h)'), ReleaseDC: u.func('int __stdcall ReleaseDC(intptr_t h, intptr_t d)'), CDC: g.func('intptr_t __stdcall CreateCompatibleDC(intptr_t d)'), CBM: g.func('intptr_t __stdcall CreateCompatibleBitmap(intptr_t d, int w, int h)'), Sel: g.func('intptr_t __stdcall SelectObject(intptr_t d, intptr_t o)'), Mode: g.func('int __stdcall SetStretchBltMode(intptr_t d, int m)'), Blt: g.func('bool __stdcall StretchBlt(intptr_t d, int x, int y, int w, int h, intptr_t s, int sx, int sy, int sw, int sh, uint32 r)'), Bits: g.func('int __stdcall GetDIBits(intptr_t d, intptr_t b, uint32 s, uint32 n, void *p, void *i, uint32 u)'), DelO: g.func('bool __stdcall DeleteObject(intptr_t o)'), DelD: g.func('bool __stdcall DeleteDC(intptr_t d)') }; }
function schirm(x, y, w, h, tw, th) {
  const G = gdi(), s = G.GetDC(0); if (!s) return null; let d = 0, b = 0, alt = 0;
  try {
    d = G.CDC(s); b = G.CBM(s, tw, th); if (!d || !b) return null; alt = G.Sel(d, b); G.Mode(d, 4); if (!G.Blt(d, 0, 0, tw, th, s, x, y, w, h, 0xCC0020)) return null; G.Sel(d, alt); alt = 0;
    const i = Buffer.alloc(40), p = Buffer.alloc(tw * th * 4); i.writeUInt32LE(40, 0); i.writeInt32LE(tw, 4); i.writeInt32LE(-th, 8); i.writeUInt16LE(1, 12); i.writeUInt16LE(32, 14); if (G.Bits(d, b, 0, th, p, i, 0) !== th) return null;
    const z = new Uint32Array(p.buffer, p.byteOffset, tw * th), e = z[0] & 0xffffff; let bunt = false; for (let n = 0; n < z.length; n++) { if (!bunt && (z[n] & 0xffffff) !== e) bunt = true; z[n] |= 0xff000000; } return bunt ? p : null;
  } finally { if (alt) G.Sel(d, alt); if (b) G.DelO(b); if (d) G.DelD(d); G.ReleaseDC(0, s); }
}
let PostThread = null; const faden = (tid, m) => { if (!PostThread) PostThread = u.func('bool __stdcall PostThreadMessageW(uint32 t, uint32 m, uintptr_t w, intptr_t l)'); return PostThread(tid, m, 0, 0); };
module.exports = { faden, fenster, info, schirm, spotify, appcmd, clipNr, clipGeheim, clipFiles, befehlszeile, schirmAus, themaNeu, hintergrund, papierkorb, ramTakt, speicher, cpuZeit, gesperrt, schub, knopf, zeig, innen, click, drag, wheelAt, raise, mouseCaught, down, up, protect, unprotect, WIN, koffi, foreground, windows, processes, kill, focus, show, close, place, top, scroll, keys, type, volume, sessions, rect, VK };
