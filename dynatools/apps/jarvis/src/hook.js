// Eigener kleiner Prozess nur für Mouse 4 (und Mausrad, solange Mouse 4 gehalten wird)
const fs = require('fs'), koffi = require('koffi'), [,, btn = '1', ppid = '0'] = process.argv;
const u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll'), out = s => { try { fs.writeSync(1, s + '\n'); } catch { process.exit(0); } };
const MS = koffi.struct('MS', { x: 'int32', y: 'int32', data: 'uint32', flags: 'uint32', time: 'uint32', ex: 'uintptr_t' }), MSG = koffi.struct('MSG', { h: 'intptr_t', m: 'uint32', w: 'uintptr_t', l: 'intptr_t', t: 'uint32', x: 'int32', y: 'int32', p: 'uint32' });
const Proc = koffi.proto('intptr_t __stdcall LLProc(int n, uintptr_t w, void *l)');
const SetHook = u.func('intptr_t __stdcall SetWindowsHookExW(int id, LLProc *cb, intptr_t m, uint32 t)'), Next = u.func('intptr_t __stdcall CallNextHookEx(intptr_t h, int n, uintptr_t w, void *l)'), GetMsg = u.func('int __stdcall GetMessageW(_Out_ MSG *m, intptr_t h, uint32 a, uint32 b)'), SetTimer = u.func('uintptr_t __stdcall SetTimer(intptr_t h, uintptr_t id, uint32 ms, void *cb)'), Mod = k.func('intptr_t __stdcall GetModuleHandleW(void *n)'), Open = k.func('intptr_t __stdcall OpenProcess(uint32 a, bool i, uint32 p)'), Wait = k.func('uint32 __stdcall WaitForSingleObject(intptr_t h, uint32 ms)');
let held = false, lastClick = 0, links = null, zieht = false; const want = +btn, parent = +ppid ? Open(0x100000, false, +ppid) : 0;
const cb = koffi.register((n, w, l) => {
  try {
    if (n >= 0 && w === 0x200) { if (links && !zieht) { const d = koffi.decode(l, MS); if (Math.abs(d.x - links.x) + Math.abs(d.y - links.y) > 14) { zieht = true; out('Z'); } } }
    else if (n >= 0) {
      if (w === 0x20B || w === 0x20C) { const d = koffi.decode(l, MS); if ((d.data >>> 16) === want) { if (w === 0x20B) { if (!held) { held = true; out('D'); } } else { held = false; out('U'); } return 1; } }
      else if (w === 0x20A && held) { const d = koffi.decode(l, MS); out((d.data >>> 16) > 32767 ? 'W-' : 'W+'); return 1; }
      else if (w === 0x202) { links = null; if (zieht) { zieht = false; out('L'); } }
      else if (w === 0x201) { const t = Date.now(), d = koffi.decode(l, MS); links = { x: d.x, y: d.y }; if (t - lastClick > 700) { lastClick = t; out('C ' + d.x + ' ' + d.y); } }
    }
  } catch {}
  return Next(0, n, w, l);
}, koffi.pointer(Proc));
const h = SetHook(14, cb, Mod(null), 0); out(h ? 'READY' : 'FAIL'); if (!h) process.exit(1);
SetTimer(0, 0, 2000, null); const m = {};
while (GetMsg(m, 0, 0, 0) > 0) { if (m.m === 0x113 && parent && Wait(parent, 0) === 0) process.exit(0); }
