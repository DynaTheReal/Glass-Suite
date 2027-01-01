// Ein Postfach: Verbindung, Listen von Posteingang, Spam und Papierkorb, Öffnen, Verschieben, Senden.
const { ImapFlow, simpleParser, nodemailer, MailComposer } = require('post');
const V = require('./vertrauen'), fs = require('fs'), path = require('path');
const wait = ms => new Promise(r => setTimeout(r, ms)), N = 80, TEST = process.env.DYNAMAIL_TEST ? JSON.parse(process.env.DYNAMAIL_TEST) : null;
const SERVER = (art, mail) => TEST ? TEST[art] : art === 'gmail' ? { imap: 'imap.gmail.com', smtp: 'smtp.gmail.com' } : /@gmx\.(?:com|us|co\.uk)$/i.test(mail) ? { imap: 'imap.gmx.com', smtp: 'mail.gmx.com' } : { imap: 'imap.gmx.net', smtp: 'mail.gmx.net' };
const NAME = { spam: /^(?:.*[./\]])?(?:spam|junk|spamverdacht|junk-?e?-?mail|spam-?verdacht|unbekannt)$/i, weg: /^(?:.*[./\]])?(?:trash|papierkorb|gel(?:ö|oe)scht(?:e.*)?|deleted.*|bin)$/i, raus: /^(?:.*[./\]])?(?:sent.*|gesendet.*)$/i }, USE = { spam: '\\Junk', weg: '\\Trash', raus: '\\Sent' };
// Nur der Anfang vom Text, für die zweite Zeile in der Liste
function textTeil(s) { if (!s) return null; let html = null; const geh = (n, nr) => { if (n.childNodes) { for (const c of n.childNodes) { const r = geh(c, c.part); if (r) return r; } return null; } if (n.disposition === 'attachment') return null; if (n.type === 'text/plain') return { key: n.part || nr || '1', enc: n.encoding, cs: n.parameters && n.parameters.charset }; if (n.type === 'text/html' && !html) html = { key: n.part || nr || '1', enc: n.encoding, cs: n.parameters && n.parameters.charset, html: true }; return null; }; return geh(s, '1') || html; }
const anhang = s => { let j = false; const geh = n => { if (n.childNodes) n.childNodes.forEach(geh); else if (n.disposition === 'attachment' || n.dispositionParameters && n.dispositionParameters.filename && !/^image\//.test(n.type || '')) j = true; }; if (s) geh(s); return j; };
function lesbar(b, t) {
  let r = b; const e = String(t.enc || '').toLowerCase(); if (e === 'base64') { const x = b.toString('latin1').replace(/[^A-Za-z0-9+/]/g, ''); r = Buffer.from(x.slice(0, x.length - x.length % 4), 'base64'); } else if (e === 'quoted-printable') r = Buffer.from(b.toString('latin1').replace(/=\r?\n/g, '').replace(/=[0-9A-F]?$/i, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
  let s = ''; try { s = new TextDecoder(t.cs || 'utf-8').decode(r); } catch { s = r.toString('utf8'); } s = s.replace(/\uFFFD+$/, '');
  if (t.html) s = s.replace(/<(style|script|head|title)[\s\S]*?(?:<\/\1>|$)/gi, ' ').replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/<[^>]*(?:>|$)/g, ' ');
  return s.replace(/&nbsp;|&#160;|&zwnj;|&#8199;|&#847;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return ''; } }).replace(/&uuml;/g, 'ü').replace(/&ouml;/g, 'ö').replace(/&auml;/g, 'ä').replace(/&szlig;/g, 'ß').replace(/https?:\/\/\S{30,}/g, '').replace(/[\u034f\u200b-\u200f\u2060\ufeff\u00ad]/g, '').replace(/[-=_*~]{4,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
}
const adr = l => (l && l[0] ? { n: l[0].name || '', a: String(l[0].address || '').toLowerCase() } : { n: '', a: '' });

// Kleines Protokoll für die Fehlersuche, neben dem Programm. Ohne Adresse und ohne Passwort.
const ablage = () => /[\\/]apps[\\/]mail[\\/]/.test(__dirname) ? path.join(__dirname, '..', '..') : require('electron').app.getPath('userData');
const sagt = e => `${e.message || ''} ${e.responseText || ''} ${e.serverResponseCode || ''} ${e.code || ''}`.replace(/\s+/g, ' ').trim().slice(0, 300);
function notiz(k, z) {
  try {
    const f = path.join(ablage(), 'diagnose.txt'); let alt = ''; try { alt = fs.readFileSync(f, 'utf8').slice(-6000); } catch {} let t = z.join('\n'); for (const x of [k.mail, k.mail.split('@')[0], k.pass]) if (x && x.length > 2) t = t.split(x).join('***');
    fs.writeFileSync(f, `${alt}${new Date().toISOString()} ${k.art} (${k.mail.split('@')[1]})${/[^\x20-\x7e]/.test(k.pass || '') ? ', Passwort mit Sonderzeichen wie ä oder ß' : ''}\n${t}\n\n`);
  } catch {}
}

class Post {
  constructor(k, x) { this.k = k; this.x = x; this.b = {}; this.l = { ein: [], spam: [], weg: [] }; this.v = {}; this.status = 'verbindet'; this.grund = ''; this.aus = false; this.n = 0; this.offen = new Map(); this.reihe = Promise.resolve(); }
  neuC() { const s = SERVER(this.k.art, this.k.mail); return new ImapFlow({ host: s.imap, port: s.port || 993, secure: !s.klar, ...(s.klar ? { tls: { rejectUnauthorized: false }, doSTARTTLS: false } : { tls: { ca: V.liste() } }), auth: { user: this.k.mail, pass: this.k.pass, ...(this.k.weg ? { loginMethod: this.k.weg } : {}) }, logger: false, clientInfo: { name: 'DynaMail' }, connectionTimeout: 20000, greetingTimeout: 15000, socketTimeout: 6 * 60e3 }); }
  setz(s, g = '') { if (this.status === s && this.grund === g) return; this.status = s; this.grund = g; this.x.neu(); }
  async start() {
    while (!this.aus) {
      try { await this.verbinde(); this.n = 0; this.setz('an'); await this.alle(); await new Promise(r => { this.zu = r; if (!this.c || !this.c.usable) r(); }); if (!this.aus) this.setz('verbindet'); }
      catch (e) { if (this.aus) return; const g = grund(e, this.k); this.x.log(`${this.k.art}: ${e.message} ${e.responseText || ''}`); this.setz('fehler', g); if (e.authenticationFailed) return; }
      try { this.c && this.c.close(); } catch {} if (this.aus) return; await wait(Math.min(120, 3 * 2 ** Math.min(6, this.n++)) * 1000);
    }
  }
  async verbinde() {
    try { return await this.verbinde1(); } catch (e) {
      // Mail-Prüfer wie der von Norton kommen mit der üblichen Anmeldung nicht immer klar. Dann einmal der einfache Weg, genauso verschlüsselt.
      if (e.authenticationFailed) {
        const c1 = [...((this.c && this.c.capabilities) || new Map()).keys()].join(' '), alt = this.k.weg; try { this.c.close(); } catch {} if (this.aus) throw e;
        this.k.weg = alt ? '' : 'LOGIN'; let e2 = null; try { const r = await this.verbinde1(); notiz(this.k, [`Anmeldung 1: ${sagt(e)}`, `Anmeldung 2 (${this.k.weg || 'üblich'}): geht`]); return r; } catch (x) { e2 = x; }
        this.k.weg = alt || ''; const s = SERVER(this.k.art, this.k.mail); notiz(this.k, [`Server kann: ${c1}`, `Anmeldung 1: ${sagt(e)}`, `Anmeldung 2: ${sagt(e2)}`, `Zertifikat von: ${await V.wer(s.imap, s.port || 993)}`]); throw e;
      }
      if (!V.zert(e)) { notiz(this.k, [`Fehler: ${sagt(e)}`]); throw e; } try { this.c.close(); } catch {} if (await V.mehr() && !this.aus) return this.verbinde1(); const s = SERVER(this.k.art, this.k.mail); e.wer = await V.wer(s.imap, s.port || 993); throw e; }
  }
  async verbinde1() {
    const c = this.c = this.neuC(); c.on('error', () => {}); c.on('close', () => { if (this.c === c && this.zu) this.zu(); }); await c.connect(); const l = await c.list(); this.b = { ein: 'INBOX' };
    for (const q of ['spam', 'weg', 'raus']) { const f = l.find(m => m.specialUse === USE[q]) || l.find(m => NAME[q].test(m.path)); if (f) this.b[q] = f.path; }
    const merk = e => { if (e && e.path && e.path !== 'INBOX') return; clearTimeout(this.t); this.t = setTimeout(() => this.hole('ein').catch(() => {}), 1200); }; c.on('exists', e => { if (e && e.path && e.path !== 'INBOX') return; if (!e || !(e.count <= e.prevCount)) this.hole('ein', 4).catch(() => {}); merk(e); }); c.on('expunge', merk); c.on('flags', merk);
    clearInterval(this.tP); this.tP = setInterval(() => { if (this.sicht && this.status === 'an' && !this.zuTun) this.hole('ein', 4).catch(() => {}); }, 15000);   // falls der Anbieter sich nicht von selbst meldet
  }
  // Immer nur eine Sache gleichzeitig, danach zurück in den Posteingang, damit neue Mails sofort kommen
  // Ist nichts mehr zu tun, sofort wieder lauschen: Der Server meldet neue Mails dann in dem Moment, in dem sie ankommen
  lausch() { const c = this.c; if (!this.zuTun && c && c.usable && !c.idling) c.idle().catch(() => {}); }
  tu(f) { this.zuTun = (this.zuTun || 0) + 1; const r = this.reihe.then(async () => { if (!this.c || !this.c.usable) throw Error('Gerade keine Verbindung'); try { return await f(this.c); } finally { if (this.c && this.c.usable && (!this.c.mailbox || this.c.mailbox.path !== 'INBOX')) await this.c.mailboxOpen('INBOX').catch(() => {}); } }); this.reihe = r.catch(() => {}); this.reihe.then(() => { this.zuTun--; setTimeout(() => this.lausch(), 30); }); return r; }
  async alle() { await this.hole('ein'); for (const q of ['spam', 'weg']) await this.hole(q).catch(e => this.x.log(this.k.art + ' ' + q + ': ' + e.message)); }
  // n: nur die neuesten n Mails, das geht in einem Augenblick
  hole(q, n) {
    if (!this.b[q]) return Promise.resolve(); return this.tu(async c => {
      const m = await c.mailboxOpen(this.b[q]), v = String(m.uidValidity), alt = new Map(this.v[q] === v ? this.l[q].map(x => [x.uid, x]) : []); this.v[q] = v; const o = [], frag = new Map();
      if (m.exists) for await (const s of c.fetch(`${Math.max(1, m.exists - (n || N) + 1)}:*`, { uid: true, flags: true, envelope: true, internalDate: true, bodyStructure: true, headers: ['return-path', 'delivered-to', 'x-forwarded-to', 'x-original-to', 'resent-from', 'resent-to'] })) {
        const e = s.envelope || {}, a = alt.get(s.uid), x = { uid: s.uid, neu: !s.flags.has('\\Seen'), t: +new Date(s.internalDate || e.date || Date.now()), von: adr(e.from), an: [...(e.to || []), ...(e.cc || [])].map(z => String(z.address || '').toLowerCase()).slice(0, 12), betr: e.subject || '', mid: e.messageId || '', kopf: s.headers ? s.headers.toString('utf8').toLowerCase().slice(0, 1200) : '', anh: anhang(s.bodyStructure), vor: a ? a.vor : '' };
        if (!a || a.vor === undefined) { const t = textTeil(s.bodyStructure); if (t) { if (!frag.has(t.key)) frag.set(t.key, []); frag.get(t.key).push([x, t]); } } o.push(x);
      }
      o.reverse(); if (n && alt.size) { const da = new Set(o.map(x => x.uid)), vor = this.l[q]; if (o.every(x => { const a = alt.get(x.uid); return a && a.neu === x.neu; }) && !frag.size) return; this.l[q] = [...o, ...vor.filter(x => !da.has(x.uid))].slice(0, N); } else this.l[q] = o; this.x.neu();
      for (const [key, l] of frag) { const by = new Map(l.map(y => [y[0].uid, y])); try { for await (const s of c.fetch([...by.keys()].join(','), { uid: true, bodyParts: [{ key, start: 0, maxLength: 1400 }] }, { uid: true })) { const y = by.get(s.uid), b = s.bodyParts && (s.bodyParts.get(key) || [...s.bodyParts.values()][0]); if (y && b) y[0].vor = lesbar(b, y[1]); } } catch (e) { this.x.log('Vorschau: ' + e.message); } } if (frag.size) this.x.neu(); if (q === 'ein' && alt.size && this.beiNeu) for (const x of o) if (!alt.has(x.uid)) this.beiNeu(x);
    });
  }
  finde(q, uid) { return this.l[q].find(x => x.uid === uid); }
  async oeffne(q, uid) {
    const id = q + uid; if (this.offen.has(id)) return this.offen.get(id); const p = await this.tu(async c => { await c.mailboxOpen(this.b[q]); const d = await c.download(String(uid), undefined, { uid: true, maxBytes: 30e6 }); if (!d || !d.content) throw Error('Die Mail ist nicht mehr da'); const l = []; for await (const x of d.content) l.push(x); return Buffer.concat(l); }); const m = await simpleParser(p, { skipTextToHtml: true, maxHtmlLengthToParse: 4e6 }); this.offen.set(id, m); if (this.offen.size > 12) this.offen.delete(this.offen.keys().next().value); return m;
  }
  async gelesen(q, uid, j) { const x = this.finde(q, uid); if (x) { x.neu = !j; this.x.neu(); } await this.tu(async c => { await c.mailboxOpen(this.b[q]); await c[j ? 'messageFlagsAdd' : 'messageFlagsRemove'](String(uid), ['\\Seen'], { uid: true }); }); }
  async schiebe(q, uid, z) {
    if (!this.b[z]) throw Error({ spam: 'Dieses Konto hat keinen Spam-Ordner', weg: 'Dieses Konto hat keinen Papierkorb' }[z] || 'Ordner fehlt'); const i = this.l[q].findIndex(x => x.uid === uid), x = i < 0 ? null : this.l[q].splice(i, 1)[0]; this.x.neu(); let neu = 0;
    try { await this.tu(async c => { await c.mailboxOpen(this.b[q]); const r = await c.messageMove(String(uid), this.b[z], { uid: true }); if (!r) throw Error('Das Verschieben ging nicht'); neu = r.uidMap && r.uidMap.get(uid) || 0; }); } catch (e) { if (x) this.l[q].splice(i, 0, x); this.x.neu(); throw e; }
    await this.hole(z).catch(() => {}); if (!neu && x && x.mid) { const y = this.l[z].find(y => y.mid === x.mid); if (y) neu = y.uid; } return neu;
  }
  async loesche(uid) { await this.tu(async c => { await c.mailboxOpen(this.b.weg); await c.messageDelete(String(uid), { uid: true }); }); this.l.weg = this.l.weg.filter(x => x.uid !== uid); this.x.neu(); }
  async sende(m) {
    const s = SERVER(this.k.art, this.k.mail), t = nodemailer.createTransport({ host: s.smtp, port: s.smtpPort || 465, secure: !s.klar, ...(s.klar ? { ignoreTLS: true } : { tls: { ca: V.liste() } }), auth: { user: this.k.mail, pass: this.k.pass }, ...(this.k.weg ? { authMethod: 'LOGIN' } : {}), connectionTimeout: 20000 }), o = { from: this.k.name ? { name: this.k.name, address: this.k.mail } : this.k.mail, to: m.an, subject: m.betr, text: m.text, inReplyTo: m.auf || undefined, references: m.ref || undefined };
    const roh = await new Promise((r, x) => new MailComposer(o).compile().build((e, b) => e ? x(e) : r(b))); await t.sendMail({ envelope: { from: this.k.mail, to: m.an.split(',').map(a => (a.match(/[^\s<>",;]+@[^\s<>",;]+/) || [''])[0]).filter(Boolean) }, raw: roh }); if (this.k.art !== 'gmail' && this.b.raus) await this.tu(c => c.append(this.b.raus, roh, ['\\Seen'])).catch(e => this.x.log('Gesendet ablegen: ' + e.message));
  }
  stopp() { this.aus = true; clearTimeout(this.t); clearInterval(this.tP); try { this.c && this.c.close(); } catch {} if (this.zu) this.zu(); }
}
// Google sagt selbst, woran es liegt. Das zeigen wir, statt zu raten.
function gmail(t) {
  const s = t.replace(/\[[^\]]*\]|https?:\S+|Command failed|\(Failure\)/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 90), z = s ? ` Google sagt: „${s}“` : '';
  return (/not enabled for imap|imap.{0,20}disabled/i.test(t) ? 'IMAP ist bei diesem Konto aus.' : /web.?browser|WEBALERT|web login/i.test(t) ? 'Google will erst, dass du dich einmal im Browser anmeldest und bestätigst, dass du es bist.' : /application-specific/i.test(t) ? 'Google möchte ein App-Passwort.' : /invalid credentials/i.test(t) ? 'Google kennt dieses App-Passwort für diese Adresse nicht. Meist wurde es in einem anderen Google-Konto erstellt oder gelöscht. Erstelle ein neues und achte darauf, dass oben rechts genau diese Adresse angemeldet ist.' : 'Google lässt uns nicht rein.') + z;
}
function grund(e, k) {
  if (V.zert(e)) return `Die Verbindung ist nicht sicher genug${e.wer ? `: „${e.wer}“ sitzt dazwischen und Windows kennt es nicht` : ''}. Dein Passwort wurde nicht gesendet.`;
  const t = `${e.message} ${e.responseText || ''} ${e.code || ''}`; if (e.authenticationFailed || /auth|credentials|login|password/i.test(t)) return k.art === 'gmail' ? gmail(t) : `GMX lässt uns nicht rein. Hast du dort die Zwei-Faktor-Anmeldung an, brauchst du ein anwendungsspezifisches Passwort. GMX sagt: „${String(e.responseText || e.message).replace(/\s+/g, ' ').slice(0, 90)}“`;
  return /ENOTFOUND|ETIMEDOUT|ECONN|EAI_AGAIN|timeout|network/i.test(t) ? 'Keine Verbindung. Ich versuche es gleich nochmal.' : 'Das hat nicht geklappt: ' + e.message;
}
async function teste(k) { const p = new Post(k, { neu() {}, log() {} }); try { await p.verbinde(); return { ok: true }; } catch (e) { return { fehler: grund(e, k) }; } finally { p.stopp(); } }
module.exports = { Post, teste, grund };
