// Eingebautes GlassUpdate: holt nur die Apps, für die es wirklich eine neue Version gibt.
const { net } = require('electron'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const BASE = process.env.DT_UPD || 'https://raw.githubusercontent.com/DynaTheReal/Glass-Suite/main/dynatools/packages/';
async function get(u, ms) { const r = await net.fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('GitHub antwortet nicht (' + r.status + ')'); return Buffer.from(await r.arrayBuffer()); }
const manifest = async () => JSON.parse((await get(BASE + 'manifest.json?t=' + Date.now(), 15000)).toString('utf8'));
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
