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
module.exports = { manifest, fetchApp };
