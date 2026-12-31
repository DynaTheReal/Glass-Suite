// Legt Dateien in die Windows-Zwischenablage, so wie Strg+C im Explorer. Danach geht Strg+V in Discord, WhatsApp oder im Ordner.
// Direkt über Windows, ohne PowerShell: Norton blockiert die gern, und es geht sofort.
const path = require('path'); let U = null;
function lade() {
  if (U) return U; const k = require(path.join(global.DT.base, 'modules', 'rewind', 'node_modules', 'koffi')), u = k.load('user32.dll'), n = k.load('kernel32.dll');
  return U = { auf: u.func('int __stdcall OpenClipboard(void *h)'), leer: u.func('int __stdcall EmptyClipboard()'), setz: u.func('void *__stdcall SetClipboardData(uint32_t f, void *h)'), zu: u.func('int __stdcall CloseClipboard()'), neu: n.func('void *__stdcall GlobalAlloc(uint32_t f, size_t n)'), halt: n.func('void *__stdcall GlobalLock(void *h)'), los: n.func('int __stdcall GlobalUnlock(void *h)'), frei: n.func('void *__stdcall GlobalFree(void *h)'), kopie: n.func('void __stdcall RtlMoveMemory(void *d, const uint8_t *s, size_t n)') };
}
async function kopiere(files) {
  if (process.platform !== 'win32') return global.__kopiert = files; const w = lade(), kopf = Buffer.alloc(20); kopf.writeUInt32LE(20, 0); kopf.writeUInt32LE(1, 16);
  const b = Buffer.concat([kopf, Buffer.from(files.map(f => path.resolve(f) + '\0').join('') + '\0', 'utf16le')]), h = w.neu(2, b.length); if (!h) throw Error('Kein Speicher'); w.kopie(w.halt(h), b, b.length); w.los(h);
  for (let i = 0; i < 12; i++) { if (w.auf(null)) { w.leer(); const ok = w.setz(15, h); w.zu(); if (ok) return true; break; } await new Promise(r => setTimeout(r, 60)); } w.frei(h); throw Error('Die Zwischenablage ist gerade belegt');
}
module.exports = { kopiere };
