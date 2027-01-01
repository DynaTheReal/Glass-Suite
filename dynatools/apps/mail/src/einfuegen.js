// Merkt, wann ein kopierter Code wirklich eingefügt wurde. Schaut nur auf Strg+V (und Umschalt+Einfg), nur solange der Code in der Zwischenablage liegt.
// Andere Tasten werden nie angeschaut und nichts wird gespeichert.
let taste = null, t = null;
function lade() { if (taste) return taste; if (global.__taste) return taste = global.__taste; if (process.platform !== 'win32') return null; try { const f = require('koffi').load('user32.dll').func('short __stdcall GetAsyncKeyState(int k)'); return taste = k => f(k); } catch { return null; } }
function warte(code, lies, fertig) {
  clearInterval(t); const f = lade(); if (!f) return false; const ende = Date.now() + 15 * 60e3; let n = 0; const da = async () => { try { return String(await lies()).trim(); } catch { return ''; } }; f(0x56); f(0x2D);
  const dies = t = setInterval(() => {
    const strg = f(0x11) & 0x8000, um = f(0x10) & 0x8000, v = f(0x56) & 0x8001, e = f(0x2D) & 0x8001;
    if (strg && v || um && e) { clearInterval(dies); setTimeout(async () => { if (await da() === code) fertig(); }, 120); return; }
    if (++n % 25 === 0) { if (Date.now() > ende) clearInterval(dies); else da().then(x => { if (x !== code) clearInterval(dies); }); }   // etwas anderes kopiert: der Code bleibt stehen
  }, 20); return true;
}
module.exports = { warte, aus: () => clearInterval(t) };
