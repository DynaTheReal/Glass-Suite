// Liest und schreibt geschützte Daten genau wie die einzelne App (gleicher Schlüssel in "Local State").
// So bleiben z. B. die Freunde aus GlassLink erhalten, egal ob die App einzeln oder in DynaTools läuft.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
let api = null;
function dpapi() {
  if (api) return api;
  const koffi = require(path.join(global.DT.base, 'modules', 'glasslink', 'node_modules', 'koffi'));
  const c = koffi.load('crypt32.dll'), k = koffi.load('kernel32.dll');
  koffi.struct('DT_BLOB', { cbData: 'uint32', pbData: 'void *' });
  const P = c.func('int __stdcall CryptProtectData(_In_ DT_BLOB *i, void *d, void *e, void *r, void *p, uint32 f, _Out_ DT_BLOB *o)');
  const U = c.func('int __stdcall CryptUnprotectData(_In_ DT_BLOB *i, void *d, void *e, void *r, void *p, uint32 f, _Out_ DT_BLOB *o)');
  const free = k.func('void * __stdcall LocalFree(void *p)');
  const run = (f, b) => { const o = {}; if (!f({ cbData: b.length, pbData: b }, null, null, null, null, 0, o)) throw new Error('DPAPI'); const r = Buffer.from(koffi.decode(o.pbData, koffi.array('uint8', o.cbData))); free(o.pbData); return r; };
  return api = { protect: b => run(P, b), unprotect: b => run(U, b) };
}
function open(dir, test) {
  const E = require('electron'); if (process.platform !== 'win32' && !test) return E.safeStorage;
  const D = test || dpapi(), f = path.join(dir, 'Local State'); let key = null;
  const get = () => {
    if (key) return key;
    let j = {}; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
    const e = j.os_crypt && j.os_crypt.encrypted_key;
    if (e) return key = D.unprotect(Buffer.from(e, 'base64').subarray(5));
    key = crypto.randomBytes(32); fs.mkdirSync(dir, { recursive: true });
    j.os_crypt = { ...j.os_crypt, encrypted_key: Buffer.concat([Buffer.from('DPAPI'), D.protect(key)]).toString('base64') };
    fs.writeFileSync(f, JSON.stringify(j)); return key;
  };
  return {
    isEncryptionAvailable: () => { try { return !!get(); } catch { return false; } },
    encryptString(s) { const n = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', get(), n); return Buffer.concat([Buffer.from('v10'), n, c.update(s, 'utf8'), c.final(), c.getAuthTag()]); },
    decryptString(b) { b = Buffer.from(b); if (b.subarray(0, 3).toString() !== 'v10') return D.unprotect(b).toString('utf8'); const d = crypto.createDecipheriv('aes-256-gcm', get(), b.subarray(3, 15)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(15, -16)), d.final()]).toString('utf8'); },
  };
}
module.exports = { open, dpapi };
