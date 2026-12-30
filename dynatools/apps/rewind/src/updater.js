// Updates von GitHub: neueste Veröffentlichung finden, Setup laden, prüfen.
const { app, net } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cmpVer } = require('./system');

const U = {
  api: 'https://api.github.com/repos/DynaTheReal/Rewind/releases?per_page=20',
  files: 'https://github.com/DynaTheReal/Rewind/releases/download/', // nur von hier wird geladen
};
const NAME = /^Rewind[ ._-]Setup[ ._-]?v?(\d+[._]\d+[._]\d+)\.exe$/i;
const dir = () => path.join(app.getPath('userData'), 'updates');

async function latest(current) {
  const r = await net.fetch(U.api, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('GitHub antwortet nicht (' + r.status + ')');
  let best = null;
  for (const rel of await r.json()) {
    if (rel.draft || rel.prerelease) continue;
    for (const a of rel.assets || []) {
      const m = NAME.exec(a.name || '');
      if (!m || a.state !== 'uploaded' || !String(a.browser_download_url).startsWith(U.files)) continue;
      const v = m[1].replace(/_/g, '.');
      if (cmpVer(v, current) > 0 && (!best || cmpVer(v, best.version) > 0)) {
        best = { version: v, url: a.browser_download_url, size: a.size, sha: /^sha256:([0-9a-f]{64})$/i.test(a.digest || '') ? a.digest.slice(7).toLowerCase() : '' };
      }
    }
  }
  return best;
}

async function hashOf(file) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(file)) h.update(c);
  return h.digest('hex');
}

let cur = null;
function cancel() { if (cur) cur.abort(); }
// Automatik versucht jede Version nur einmal, sonst gäbe es eine Endlosschleife, wenn z. B. der Virenschutz blockt
const triedFile = () => path.join(dir(), 'tried.json');
function tried(v) { try { return JSON.parse(fs.readFileSync(triedFile(), 'utf8')).version === v; } catch { return false; } }
function markTried(v) { try { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(triedFile(), JSON.stringify({ version: v })); } catch {} }

async function download(u, onP) {
  const file = path.join(dir(), `Rewind Setup ${u.version}.exe`), part = file + '.part';
  fs.mkdirSync(dir(), { recursive: true });
  if (u.sha && fs.existsSync(file) && await hashOf(file) === u.sha) return file;
  const ac = cur = new AbortController(); let idle;
  const alive = () => { clearTimeout(idle); idle = setTimeout(() => ac.abort(new Error('Internet ist weg oder zu langsam')), 30000); };
  const fd = await fs.promises.open(part, 'w');
  let got = 0; const h = crypto.createHash('sha256');
  try {
    alive();
    const r = await net.fetch(u.url, { cache: 'no-store', signal: ac.signal });
    if (!r.ok || !r.body) throw new Error('Download ging nicht (' + r.status + ')');
    const rd = r.body.getReader();
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      alive(); await fd.writeFile(value); h.update(value); got += value.length;
      onP(Math.min(1, got / (u.size || got)));
    }
  } catch (e) { await fd.close(); clearTimeout(idle); fs.rmSync(part, { force: true }); throw e; }
  clearTimeout(idle); await fd.close();
  if ((u.size && got !== u.size) || (u.sha && h.digest('hex') !== u.sha)) { fs.rmSync(part, { force: true }); throw new Error('Datei ist nicht vollständig angekommen'); }
  fs.rmSync(file, { force: true }); fs.renameSync(part, file);
  return file;
}

// alte Setups wegräumen, die schon installiert sind
function cleanup(current) {
  let n = []; try { n = fs.readdirSync(dir()); } catch { return; }
  for (const f of n) { const m = NAME.exec(f); if (f.endsWith('.part') || (m && cmpVer(m[1].replace(/_/g, '.'), current) <= 0)) { try { fs.rmSync(path.join(dir(), f), { force: true }); } catch {} } }
}

module.exports = { U, latest, download, cancel, tried, markTried, cleanup };
