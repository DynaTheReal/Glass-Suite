// Fehlersuche-Protokoll: Dokumente\Rewind-Diagnose.txt (max. ~2 MB, wird danach rotiert).
// Hält fest, was im Vordergrund läuft, was Rewind gerade tut und wie es dem Mauszeiger geht.
const fs = require('fs');
const path = require('path');

let file = null, lastCursor = '', timer = null;

function init(app) {
  try {
    file = path.join(app.getPath('documents'), 'Rewind-Diagnose.txt');
    try { if (fs.statSync(file).size > 2 * 1024 * 1024) fs.renameSync(file, file.replace(/\.txt$/, '.alt.txt')); } catch {}
    log('==== Rewind ' + app.getVersion() + ' gestartet ====');
  } catch { file = null; }
}

function stamp() { const d = new Date(); return d.toLocaleTimeString('de-DE') + '.' + String(d.getMilliseconds()).padStart(3, '0'); }
function log(...a) {
  if (!file) return;
  const line = stamp() + '  ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\r\n';
  fs.appendFile(file, line, () => {});
}

// Zeiger-Zustand alle 1,5 s protokollieren, solange ein Fenster den ganzen Bildschirm abdeckt
function watchCursor(getFg, cursorInfo) {
  clearInterval(timer);
  timer = setInterval(() => {
    const fg = getFg(); if (!fg || !fg.cover) { lastCursor = ''; return; }
    const c = cursorInfo(); if (!c) return;
    // flags: 1 = Zeiger sichtbar, 0 = versteckt, 2 = unterdrückt (Touch)
    const key = `${c.flags}|${c.cursor}|${c.under}|${c.underProc}`;
    if (key === lastCursor) return;
    lastCursor = key;
    log('[maus]', `flags=${c.flags} (${c.flags & 1 ? 'sichtbar' : 'VERSTECKT'})`, `zeiger=${c.cursor}`, `pos=${c.x},${c.y}`, `unter-maus=${c.under}/${c.underProc}`);
  }, 1500);
}

module.exports = { init, log, watchCursor, get file() { return file; } };
