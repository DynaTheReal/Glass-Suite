// Startet den neuesten Kern: mitgeliefert oder per Update geladen. Stürzt ein Update ab, wird es übersprungen.
const { app } = require('electron');
const show = process.argv.find(a => a.startsWith('--setup-show='));
if (show) { require('./show/show.js')(show.slice(13)); return; }   // läuft nur während der Installation
const fs = require('fs'), path = require('path');
app.setName('DynaTools');
if (process.env.DT_DATA) app.setPath('userData', path.join(process.env.DT_DATA, 'DynaTools'));
else app.setPath('userData', path.join(app.getPath('appData'), 'DynaTools'));
const DATA = app.getPath('userData'), read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const own = path.join(__dirname, 'core'), tryF = path.join(DATA, 'core-try.json');
let dir = own, ver = read(path.join(own, 'core.json')).version;
const up = path.join(DATA, 'apps', 'core'), bad = read(tryF);
try {
  for (const v of fs.readdirSync(up)) {
    const j = read(path.join(up, v, 'core.json'));
    if (j && cmp(j.version, ver) > 0 && !(bad && bad.version === j.version && bad.fails >= 2)) { ver = j.version; dir = path.join(up, v); }
  }
} catch {}
if (dir !== own && !app.commandLine.hasSwitch('second')) {
  fs.writeFileSync(tryF, JSON.stringify({ version: ver, fails: bad && bad.version === ver ? bad.fails + 1 : 1 }));
}
global.DT = { base: __dirname, core: dir, coreVersion: ver, data: DATA, cmp, coreOk: () => { try { fs.rmSync(tryF, { force: true }); } catch {} } };
require(path.join(dir, 'core.js'));
