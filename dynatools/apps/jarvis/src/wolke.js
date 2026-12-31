// Mitteilungen, auch wenn der PC aus ist: ein kleiner Dienst bei Cloudflare, den er selbst besitzt (kostenlos).
// Der PC legt dort nur fertig verschlüsselte Mitteilungen mit Uhrzeit ab. Der Dienst kann sie nicht lesen, nur pünktlich an Apple oder Google weitergeben.
const S = require('./store'), W = require('./win32'), Push = require('./push'), fetch = require('./netfetch'), crypto = require('crypto');
const API = () => process.env.JARVIS_CF || 'https://api.cloudflare.com/client/v4', NAME = 'jarvis-mitteilungen', enc = s => { try { return 'win:' + W.protect(s); } catch { return s; } }, dec = s => { try { return /^win:/.test(s) ? W.unprotect(s.slice(4)) : s; } catch { return ''; } };
const LINK = 'https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=' + encodeURIComponent('[{"key":"workers_scripts","type":"edit"},{"key":"account_settings","type":"read"}]') + '&accountId=%2A&zoneId=all&name=Jarvis';
const WORKER = `import { DurableObject } from 'cloudflare:workers';
const OK = /^https:\\/\\/(?:[\\w-]+\\.)*(?:push\\.apple\\.com|fcm\\.googleapis\\.com|push\\.services\\.mozilla\\.com|notify\\.windows\\.com)\\//;
export class Merker extends DurableObject {
  constructor(c, e) { super(c, e); this.s = c.storage.sql; this.s.exec('CREATE TABLE IF NOT EXISTS m (id TEXT PRIMARY KEY, at INTEGER, d TEXT, n INTEGER DEFAULT 0)'); }
  async weiter() { const r = this.s.exec('SELECT MIN(at) AS a FROM m').one(); if (r.a) await this.ctx.storage.setAlarm(Math.max(Date.now() + 200, r.a)); else await this.ctx.storage.deleteAlarm(); }
  async plan(l) { this.s.exec('DELETE FROM m'); for (const x of l) this.s.exec('INSERT OR REPLACE INTO m (id, at, d) VALUES (?, ?, ?)', x.id, x.at, JSON.stringify(x)); await this.weiter(); return l.length; }
  async alarm() { for (const r of [...this.s.exec('SELECT * FROM m WHERE at <= ? LIMIT 40', Date.now() + 500)]) { const x = JSON.parse(r.d); let gut = false; try { const a = await fetch(x.url, { method: 'POST', headers: x.h, body: Uint8Array.from(atob(x.b), c => c.charCodeAt(0)) }); gut = a.status < 429; } catch {} if (gut || r.n >= 4) this.s.exec('DELETE FROM m WHERE id = ?', r.id); else this.s.exec('UPDATE m SET n = n + 1, at = ? WHERE id = ?', Date.now() + 30000 * (r.n + 1), r.id); } await this.weiter(); }
}
export default { async fetch(q, env) {
  const a = new TextEncoder().encode(q.headers.get('authorization') || ''), b = new TextEncoder().encode('Bearer ' + env.GEHEIM); if (a.length !== b.length || !crypto.subtle.timingSafeEqual(a, b)) return new Response('', { status: 404 });
  if (q.method === 'GET') return Response.json({ ok: true }); if (q.method !== 'PUT') return new Response('', { status: 405 });
  const t = await q.text(); if (t.length > 900000) return new Response('', { status: 413 }); let l; try { l = JSON.parse(t); } catch { return new Response('', { status: 400 }); }
  if (!Array.isArray(l) || l.length > 200 || l.some(x => typeof x.id !== 'string' || !(x.at > 0) || !(OK.test(x.url) || env.PROBE) || typeof x.b !== 'string')) return new Response('', { status: 400 });
  return Response.json({ ok: true, n: await env.MERKER.get(env.MERKER.idFromName('alle')).plan(l) });
} };`;
let X = null, sT = null, letzt = '', fehler = '', laeuft = '';
const an = () => !!(S.handy && S.handy.wolke && S.handy.wolke.url), stand = () => ({ an: an(), laeuft, fehler, link: LINK });
async function cf(tok, m, p, body, kopf) { const r = await fetch(API() + p, { method: m, headers: { Authorization: 'Bearer ' + tok, ...(kopf || (body ? { 'content-type': 'application/json' } : {})) }, body: body && (kopf ? body : JSON.stringify(body)), signal: AbortSignal.timeout(30000) }); let j = null; try { j = await r.json(); } catch {} return { ok: r.ok && !!(j && j.success), status: r.status, r: j && j.result, f: j && j.errors && j.errors[0] && j.errors[0].message || '' }; }
const sag = t => { laeuft = t; X && X.changed(); };
// Der Schlüssel wird nur hier einmal benutzt und nirgends gespeichert
// Findet den Schlüssel auch, wenn mehr kopiert wurde, z.B. die ganze Seite
const finde = t => { t = String(t || '').trim(); if (/^[\w-]{30,200}$/.test(t)) return t; const m = t.match(/Bearer\s+["']?([\w-]{38,200})/); if (m) return m[1]; return (t.match(/(?<![\w/.-])[\w-]{40,120}(?![\w/.-])/g) || []).find(x => /[a-z]/.test(x) && /[A-Z]/.test(x) && /\d/.test(x)) || ''; };
// Lädt einen Dienst in sein eigenes Cloudflare-Konto. d: name, code, klasse, bindung, geheim?, url(sub), probe(url), sag(text)
async function hochladen(tok, d) {
  tok = finde(tok); if (!tok) return { fehler: 'In der Zwischenablage ist kein Cloudflare-Schlüssel. Drück dort zuerst auf „Copy“.' };
  try {
    d.sag('Prüfe den Schlüssel'); const k = await cf(tok, 'GET', '/accounts?per_page=5'); if (!k.ok) throw Error(k.status === 400 || k.status === 401 || k.status === 403 ? 'Cloudflare nimmt den Schlüssel nicht an. Erstell ihn nochmal über den Knopf.' : 'Cloudflare antwortet nicht: ' + (k.f || k.status)); const id = k.r && k.r[0] && k.r[0].id; if (!/^[a-f0-9]{32}$/.test(id || '')) throw Error('Ich finde dein Cloudflare-Konto nicht. Bestätige zuerst die E-Mail von Cloudflare.');
    const A = '/accounts/' + id + '/workers'; d.sag('Suche deine Adresse'); let sub = await cf(tok, 'GET', A + '/subdomain'), s = sub.ok && sub.r && sub.r.subdomain; if (!s) { s = 'jarvis-' + crypto.randomBytes(4).toString('hex'); sub = await cf(tok, 'PUT', A + '/subdomain', { subdomain: s }); if (!sub.ok) throw Error('Die Adresse ging nicht: ' + (sub.f || sub.status)); s = sub.r && sub.r.subdomain || s; }
    const url = d.url(s); if (d.url.length === 0 && !process.env.JARVIS_CF && !url.includes('.' + s + '.')) throw Error('Das ist ein anderes Cloudflare-Konto. Nimm das, in dem auch dein Mitteilungs-Dienst läuft.');
    d.sag('Lade den Dienst hoch'); const da = await cf(tok, 'GET', A + '/scripts'); if (!da.ok) throw Error('Dem Schlüssel fehlt das Recht für Workers. Erstell ihn nochmal über den Knopf.'); const alt = (da.r || []).find(x => x.id === d.name), meta = { main_module: 'dienst.mjs', compatibility_date: '2026-06-01', bindings: [{ type: 'durable_object_namespace', name: d.bindung, class_name: d.klasse }, ...(d.geheim ? [{ type: 'secret_text', name: 'GEHEIM', text: d.geheim }] : [])], ...(alt && alt.migration_tag ? {} : { migrations: { new_tag: 'v1', steps: [{ new_sqlite_classes: [d.klasse] }] } }) };
    const g = 'jv' + crypto.randomBytes(12).toString('hex'), body = Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${g}\r\nContent-Disposition: form-data; name="dienst.mjs"; filename="dienst.mjs"\r\nContent-Type: application/javascript+module\r\n\r\n${d.code}\r\n--${g}--\r\n`), up = await cf(tok, 'PUT', `${A}/scripts/${d.name}`, body, { 'content-type': 'multipart/form-data; boundary=' + g }); if (!up.ok) throw Error('Hochladen ging nicht: ' + (up.f || up.status));
    const o = await cf(tok, 'POST', `${A}/scripts/${d.name}/subdomain`, { enabled: true, previews_enabled: false }); if (!o.ok) throw Error('Einschalten ging nicht: ' + (o.f || o.status));
    d.sag('Warte, bis er antwortet'); let gut = false; for (let i = 0; i < 30 && !gut; i++) { try { gut = await d.probe(url); } catch {} if (!gut) await new Promise(r => setTimeout(r, 3000)); } if (!gut) throw Error('Der Dienst ist hochgeladen, antwortet aber noch nicht. Versuch es in ein paar Minuten nochmal.');
    return { ok: 'Fertig.', url };
  } catch (e) { S.log(d.name + ': ' + e.message); return { fehler: e.message }; } finally { d.sag(''); }
}
async function einrichten(tok) {
  fehler = ''; const geheim = crypto.randomBytes(32).toString('hex'), r = await hochladen(tok, { name: NAME, code: WORKER, klasse: 'Merker', bindung: 'MERKER', geheim, sag, url: s => process.env.JARVIS_CF_DIENST || `https://${NAME}.${s}.workers.dev/`, probe: async u => { const r = await fetch(u, { headers: { Authorization: 'Bearer ' + geheim }, signal: AbortSignal.timeout(8000) }); return r.ok && (await r.json()).ok; } });
  if (r.fehler) { fehler = r.fehler; sag(''); return { fehler }; } S.handy.wolke = { url: r.url, geheim: enc(geheim) }; S.save('handy'); letzt = ''; sag(''); S.log('Mitteilungs-Dienst steht: ' + NAME); try { await abgleich(); } catch (e) { S.log('Mitteilungs-Dienst: ' + e.message); bald(60000); } return { ok: 'Fertig. Erinnerungen kommen jetzt auch, wenn dein PC aus ist.' };
}
// Alle offenen Erinnerungen ablegen, eine Minute später als geplant: Ist der PC an, meldet er sich selbst und nimmt sie vorher weg
const PUFFER = +process.env.JARVIS_CF_PUFFER || 60000;
async function abgleich() {
  if (!an()) return; const jetzt = Date.now(), l = S.timers.filter(t => !t.power && !t.w && t.wo !== 'pc' && t.at > jetzt).sort((a, b) => a.at - b.at).slice(0, 60), dev = (S.handy.dev || []).filter(d => d.sub), k = JSON.stringify([l.map(t => [t.id, t.at, t.text]), dev.map(d => d.sub.endpoint)]); if (k === letzt) return;
  const p = []; for (const t of l) for (const d of dev) { const at = t.at + PUFFER, r = Push.paket(d.sub, { titel: 'Erinnerung', text: String(t.then ? 'Dein PC war aus, deshalb konnte ich das nicht machen: ' + t.then : t.text).slice(0, 400), id: t.id }, S.handy.vapid, at); p.push({ id: t.id + ':' + d.id, at, url: d.sub.endpoint, h: r.headers, b: r.body.toString('base64') }); }
  const r = await fetch(S.handy.wolke.url, { method: 'PUT', headers: { Authorization: 'Bearer ' + dec(S.handy.wolke.geheim), 'content-type': 'application/json' }, body: JSON.stringify(p), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('Antwort ' + r.status); letzt = k;
}
function bald(ms = 1200) { if (!an()) return; clearTimeout(sT); sT = setTimeout(() => abgleich().catch(e => { S.log('Mitteilungs-Dienst: ' + e.message); bald(60000); }), ms); }
function weg() { const w = S.handy.wolke; if (w) fetch(w.url, { method: 'PUT', headers: { Authorization: 'Bearer ' + dec(w.geheim) }, body: '[]' }).catch(() => {}); delete S.handy.wolke; S.save('handy'); letzt = ''; X.changed(); }
// Das bekommt Jarvis als Auftrag. Den Schlüssel selbst fasst er nicht an.
const ANLEITUNG = `Steuere meinen PC und bereite bei Cloudflare den Mitteilungs-Dienst vor. Schritt 1: Öffne im Browser diese Seite: ${LINK} Schritt 2: Will Cloudflare eine Anmeldung oder ein neues Konto, dann ruf pausieren auf mit: Melde dich bei Cloudflare an. Danach mach direkt weiter. Schritt 3: Bin ich angemeldet, prüf, dass bei den Rechten nur Workers Scripts Edit und Account Settings Read steht, und klick auf Continue to summary. Schritt 4: Klick nicht mit klick auf Create Token, sondern ruf schluessel_holen auf mit der Mitte vom Knopf Create Token. Das Programm drückt ihn, übernimmt den Schlüssel und richtet alles ein, ohne dass du den Schlüssel siehst. Danach bist du fertig.`;
module.exports = { hochladen, finde, init: x => { X = x; bald(4000); }, einrichten, bald, abgleich, stand, an, weg, WORKER, ANLEITUNG, LINK };
