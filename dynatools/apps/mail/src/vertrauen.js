// Norton und andere Virenscanner prüfen Mails unterwegs und zeigen dabei ihr eigenes Zertifikat. Windows kennt es, Electron von sich aus nicht.
// Darum zählt hier zusätzlich das, dem Windows selbst vertraut, wie im Browser. Alles andere wird weiter abgelehnt.
const tls = require('tls'), { X509Certificate } = require('crypto'), { execFile } = require('child_process');
let ca = null, nach = null;
function liste() { if (!ca) { ca = new Set(tls.rootCertificates); try { for (const c of tls.getCACertificates('system')) ca.add(c); } catch {} } return [...ca]; }
// Zweiter Weg, falls der erste auf diesem PC nichts liefert
function mehr() {
  return nach ||= new Promise(r => {
    if (process.platform !== 'win32') return r(false);
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "foreach($s in 'LocalMachine','CurrentUser'){Get-ChildItem \"Cert:\\$s\\Root\" | ForEach-Object {[Convert]::ToBase64String($_.RawData)}}"], { windowsHide: true, maxBuffer: 2e7, timeout: 20000 }, (e, o) => {
      liste(); const n = ca.size; for (const z of String(o || '').split(/\r?\n/)) try { if (z.length > 100) ca.add(new X509Certificate(Buffer.from(z.trim(), 'base64')).toString()); } catch {} r(ca.size > n);
    });
  });
}
const zert = e => /certificate|self.signed|CERT_|issuer/i.test(`${e && e.code} ${e && e.message}`);
// Nur nachsehen, wer das fremde Zertifikat ausgestellt hat. Es wird nichts gesendet.
const wer = (host, port) => new Promise(r => { const s = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout: 6000 }, () => { let n = ''; try { const i = s.getPeerCertificate().issuer || {}; n = [].concat(i.CN || i.O || '')[0] || ''; } catch {} s.destroy(); r(n); }); s.on('error', () => r('')); s.on('timeout', () => { s.destroy(); r(''); }); });
module.exports = { liste, mehr, zert, wer };
