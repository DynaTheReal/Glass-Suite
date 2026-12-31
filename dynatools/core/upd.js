// Eingebautes GlassUpdate: holt nur die Apps, für die es wirklich eine neue Version gibt.
const { net } = require('electron'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const BASE = process.env.DT_UPD || 'https://raw.githubusercontent.com/DynaTheReal/Glass-Suite/main/dynatools/packages/';
async function get(u, ms) { const r = await net.fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('GitHub antwortet nicht (' + r.status + ')'); return Buffer.from(await r.arrayBuffer()); }
// GitHub erlaubt ohne Konto nur etwa 60 Anfragen pro Stunde und Adresse. Darum abwechselnd zwei Adressen, und mit ETag
// kommt nur eine winzige Antwort zurück, solange sich nichts geändert hat. Bei "zu oft" macht die Adresse Pause.
const SRC = (process.env.DT_UPD ? [BASE + 'manifest.json'] : ['https://api.github.com/repos/DynaTheReal/Glass-Suite/contents/dynatools/packages/manifest.json', BASE + 'manifest.json']).map(url => ({ url, etag: '', until: 0, wait: 0 }));
let turn = 0, last = null;
async function manifest() {
  const now = Date.now(); let s = SRC[turn++ % SRC.length]; if (s.until > now) s = SRC.find(x => x.until <= now); if (!s) return last;
  const r = await net.fetch(s.url, { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json', ...(s.etag ? { 'If-None-Match': s.etag } : {}) }, signal: AbortSignal.timeout(15000) });
  if (r.status === 304) { s.wait = 0; return last; }
  if (r.status === 403 || r.status === 429) { s.wait = Math.min(30 * 60000, (s.wait || 60000) * 2); s.until = now + Math.max(s.wait, (+r.headers.get('retry-after') || 0) * 1000); return last; }
  if (!r.ok) throw new Error('GitHub antwortet nicht (' + r.status + ')');
  const m = JSON.parse(await r.text()); s.etag = r.headers.get('etag') || ''; s.wait = 0; return last = m;
}
async function fetchApp(id, p) {
  if (!/^[a-z0-9-]+$/.test(id) || !/^\d+\.\d+\.\d+$/.test(p.version) || !/^[\w.-]+$/.test(p.file)) throw new Error('Ungültiges Paket');
  const b = await get(BASE + p.file, 180000);
  if (crypto.createHash('sha256').update(b).digest('hex') !== p.sha256) throw new Error('Paket ist nicht vollständig angekommen');
  const j = JSON.parse(zlib.gunzipSync(b).toString('utf8')); if (j.id !== id || j.version !== p.version) throw new Error('Falsches Paket');
  const to = path.join(global.DT.data, 'apps', id, p.version), tmp = to + '.neu';
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const [f, d] of Object.entries(j.files)) { const t = path.resolve(tmp, f); if (!t.startsWith(path.resolve(tmp) + path.sep)) throw new Error('Ungültiger Pfad'); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, Buffer.from(d, 'base64')); }
  fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(tmp, to); return to;
}
// Das neueste Setup, das auf GitHub als Release liegt. Prüfsumme und Größe kommen von GitHub selbst.
async function release() {
  const r = await net.fetch(process.env.DT_UPD ? BASE + 'release.json' : 'https://api.github.com/repos/DynaTheReal/Glass-Suite/releases/latest', { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; const j = await r.json(), a = (j.assets || []).find(x => /^DynaTools-Setup\.exe$/i.test(x.name)), v = String(j.tag_name || '').match(/\d+\.\d+\.\d+/) || String(j.name || '').match(/\d+\.\d+\.\d+/), h = String(a && a.digest || '').match(/^sha256:([a-f0-9]{64})$/); return a && v && h ? { v: v[0], url: a.browser_download_url, size: a.size, sha256: h[1] } : null;
}
// Neues Grundgerüst (das ganze Setup). Nur von unserem GitHub und nur, wenn die Prüfsumme stimmt.
async function fetchBasis(b, weiter) {
  if (!/^[a-f0-9]{64}$/.test(b.sha256 || '') || !(process.env.DT_UPD ? /^http/ : /^https:\/\/github\.com\/DynaTheReal\/[\w-]+\/releases\/download\//).test(b.url || '')) throw new Error('Ungültiges Setup'); const to = path.join(global.DT.data, 'DynaTools-Setup.exe'), hash = async f => { const h = crypto.createHash('sha256'); for await (const d of fs.createReadStream(f)) h.update(d); return h.digest('hex'); };
  try { if (fs.statSync(to).size === b.size && await hash(to) === b.sha256) return to; } catch {}
  const r = await net.fetch(b.url, { signal: AbortSignal.timeout(3600e3) }); if (!r.ok) throw new Error('Setup liegt noch nicht bereit (' + r.status + ')'); const h = crypto.createHash('sha256'), o = fs.createWriteStream(to + '.neu'); let n = 0;
  try { for await (const d of r.body) { h.update(d); n += d.length; if (n > b.size + 1000) throw new Error('Setup ist zu groß'); if (!o.write(d)) await new Promise(x => o.once('drain', x)); weiter && weiter(n / b.size); } } finally { await new Promise(x => o.end(x)); }
  if (h.digest('hex') !== b.sha256) { fs.rmSync(to + '.neu', { force: true }); throw new Error('Setup ist nicht vollständig angekommen'); } fs.rmSync(to, { force: true }); fs.renameSync(to + '.neu', to); return to;
}
module.exports = { manifest, fetchApp, fetchBasis, release };
