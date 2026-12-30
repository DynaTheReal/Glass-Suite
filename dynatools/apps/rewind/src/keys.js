// Tasten ohne globalen Maus-/Tastatur-Hook: Windows wird nur kurz gefragt, ob eine Taste gedrückt ist.
// (Low-Level-Hooks können in Vollbild-Spielen die Maus verschwinden lassen – deshalb keine Hooks mehr.)
const EventEmitter = require('events');
const IS_WIN = process.platform === 'win32';

const VK = { Delete: 0x2e };
for (let i = 1; i <= 24; i++) VK['F' + i] = 0x6f + i;
for (let d = 0; d <= 9; d++) { VK[String(d)] = 0x30 + d; VK['num' + d] = 0x60 + d; }

class KeyPoller extends EventEmitter {
  constructor() {
    super();
    this.ok = false; this.watch = new Set(); this.down = new Map(); this.lastInput = 0;
    if (!IS_WIN) return;
    const W = require('./win').W;
    if (W) { this.W = W; this.GetAsyncKeyState = W.GetAsyncKeyState; this.ok = true; }
  }
  // welche Tasten beobachtet werden (z. B. ['F8'] oder ['F8','1',…,'Delete'])
  set(keys) { this.watch = new Set(keys.filter(k => VK[k] !== undefined)); for (const k of [...this.down.keys()]) if (!this.watch.has(k)) this.down.delete(k); }
  start() {
    if (!this.ok || this.timer) return;
    // Startzustand merken, damit eine schon gedrückte Taste nicht sofort auslöst
    for (const k of this.watch) this.down.set(k, !!(this.GetAsyncKeyState(VK[k]) & 0x8000));
    this.timer = setInterval(() => {
      for (const k of this.watch) {
        const now = !!(this.GetAsyncKeyState(VK[k]) & 0x8000), was = !!this.down.get(k);
        if (now !== was) { this.down.set(k, now); this.emit(now ? 'down' : 'up', k); }
      }
    }, 20);
    // Aktivität (für den Einfrier-Wächter): letzte Eingabe irgendwo im System
    this.actTimer = setInterval(() => {
      try { const li = { cbSize: 8, dwTime: 0 }; if (this.W.GetLastInputInfo(li) && li.dwTime !== this.lastInput) { this.lastInput = li.dwTime; this.emit('input'); } } catch {}
    }, 1000);
  }
  stop() { clearInterval(this.timer); clearInterval(this.actTimer); this.timer = this.actTimer = null; }
}
module.exports = { KeyPoller, VK };
