// DynaMail: GMX, Gmail und Outlook in einem Posteingang. Beta.
const E = require('electron'), { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } = E, fs = require('fs'), path = require('path'), { Post, teste } = require('./post'), { Netz, LISTE: N_LISTE, KLICK: N_KLICK, NQ } = require('./netz'), { findeCode, riecht } = require('./codes'), EF = require('./einfuegen');
const UD = app.getPath('userData'), DATEI = path.join(UD, 'konten.json'), LISTE = path.join(UD, 'liste.bin'), LOGOS = path.join(UD, 'logos'); let win = null, K = [], P = new Map(), zT = null, sT = null;
const log = t => console.log('[mail]', t), zu = s => safeStorage.encryptString(s).toString('base64'), auf = s => safeStorage.decryptString(Buffer.from(s, 'base64'));
const FARBE = { gmx: '#4f8cff', gmail: '#ff5b52', outlook: '#22c7e6' }, SEITE = { gmx: 'gmx.net', gmail: 'mail.google.com', outlook: 'outlook.live.com' }, ORDNER = ['ein', 'spam', 'weg'];
const laden = () => { try { K = JSON.parse(fs.readFileSync(DATEI, 'utf8')).map(k => { let pass = ''; if (k.p) try { pass = auf(k.p); } catch {} return { ...k, p: undefined, pass }; }); } catch { K = []; } };
// Passwörter liegen nur verschlüsselt auf diesem PC (Windows-Schutz von deinem Benutzer)
const speichern = () => { fs.mkdirSync(UD, { recursive: true }); fs.writeFileSync(DATEI + '.neu', JSON.stringify(K.map(({ pass, ...k }) => ({ ...k, p: pass ? zu(pass) : undefined })), null, 1)); fs.renameSync(DATEI + '.neu', DATEI); };
const merken = () => { clearTimeout(sT); sT = setTimeout(() => { try { const o = {}; for (const [id, p] of P) o[id] = { l: p.l, v: p.v }; fs.writeFileSync(LISTE, safeStorage.encryptString(JSON.stringify(o))); } catch (e) { log('Liste: ' + e.message); } }, 4000); };
const neu = () => { if (zT) return; zT = setTimeout(() => { zT = null; if (win && !win.isDestroyed()) win.webContents.send('stand', stand()); merken(); }, 15); };
// Kam die Mail über die Weiterleitung von Outlook? Dann gehört sie farblich zu Outlook
function gehoert(k, x) { for (const o of K) { if (o.art !== 'outlook' || o.via !== k.id) continue; const [l, d] = o.mail.split('@'); if (x.an.includes(o.mail) || x.kopf.includes(o.mail) || x.kopf.includes(l + '+srs=') || new RegExp(`return-path:[^\\n]*${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*@${d.replace(/\./g, '\\.')}`).test(x.kopf)) return o.id; } return k.id; }
// ---------- Outlook direkt: nur Seiten von Microsoft, alles andere geht in den normalen Browser ----------
const WEBP = 'persist:dynamail-outlook', T = process.env.DYNAMAIL_TEST ? JSON.parse(process.env.DYNAMAIL_TEST).web : '', WEB = T || 'https://outlook.live.com/mail/0/?prompt=select_account';
const MS = /(^|\.)(live\.com|microsoftonline\.com|microsoft\.com|office\.com|office365\.com|outlook\.com|msauth\.net|cloud\.microsoft)$/i, eigen = u => { try { const x = new URL(u); return !!T && x.origin === new URL(T).origin || x.protocol === 'https:' && MS.test(x.hostname); } catch { return false; } };
// ---------- Einstellungen und Codes ----------
const CF = path.join(UD, 'einstellungen.json'); let C = { hintergrund: true, codes: true, jarvis: true, melden: true, sofort: true }; try { C = { ...C, ...JSON.parse(fs.readFileSync(CF, 'utf8')) }; } catch {}
const WEBM = T ? T + 'mail/0/' : 'https://outlook.live.com/mail/0/', codeC = new Map(), benutzt = new Map();
// Code aus Betreff und Vorschau, sonst aus dem schon geladenen Text
function codeVon(p, m) { const voll = p.texte && p.texte.get(m.uid), key = `${m.uid}|${m.t}|${m.vor.length}|${voll ? 1 : 0}|${m.voll ? 1 : 0}`; if (codeC.has(key)) return codeC.get(key); const r = findeCode(`${m.betr}. ${m.lang || m.vor}`) || findeCode(`${m.betr}. ${s0(voll && voll.t === m.t ? voll.text : m.voll)}`); codeC.set(key, r); if (codeC.size > 400) codeC.delete(codeC.keys().next().value); return r; }
// Eingefügte Codes verschwinden aus der Liste und bleiben auch nach einem Neustart weg
const WF = path.join(UD, 'codes-weg.json'); let CW = new Set(); try { CW = new Set(JSON.parse(fs.readFileSync(WF, 'utf8'))); } catch {}
const codeWeg = code => { let n = 0; for (const p of P.values()) for (const q of ORDNER) for (const m of p.l[q]) if (m.t > Date.now() - 20 * 60e3 && !CW.has(m.uid) && (codeVon(p, m) || {}).code === code) { CW.add(m.uid); n++; } if (n) { try { fs.writeFileSync(WF, JSON.stringify([...CW].slice(-200))); } catch {} neu(); } return n; };
const codeKopiert = code => EF.warte(code, () => E.clipboard.readText(), () => codeWeg(code)), KO = new Set();
// ---------- Mitteilungen von Windows: Mail da, Mail raus. Ein Code wird sofort kopiert ----------
const gemeldet = new Set(), offenM = new Set(); let stoss = [], stossT = null;
function zeigM(titel, text, id) {
  const Nt = global.__Notification || E.Notification; if (C.melden === false || !Nt.isSupported()) return; try {
    const n = new Nt({ title: titel.slice(0, 90), body: text.slice(0, 220), icon: path.join(__dirname, 'icon.png') }); offenM.add(n); setTimeout(() => offenM.delete(n), 10 * 60e3);
    n.on('failed', (_e, f) => log('Mitteilung: ' + f)); n.on('click', () => { offenM.delete(n); try { DYNA.open('mail'); } catch {} fenster(); if (id) setTimeout(() => { if (win) win.webContents.executeJavaScript(`O='ein';F='';zeichne();oeffne(${JSON.stringify(id)});0`).catch(() => {}); }, 400); }); n.show();
  } catch (e) { log('Mitteilung: ' + e.message); }
}
async function neueMail(p, m) {
  const key = m.uid + '|' + Math.floor(m.t / 60e3); if (!m.neu || m.t < Date.now() - 10 * 60e3 || gemeldet.has(key) || K.some(k => k.mail && k.mail.toLowerCase() === m.von.a) || CW.has(m.uid)) return; gemeldet.add(key); const konto = (K.find(k => P.get(k.id) === p) || {}).id, id = `${konto}|ein|${m.uid}`; let c = null;
  if (C.codes !== false && C.sofort !== false) {
    c = codeVon(p, m); if (!c && riecht(`${m.betr} ${m.vor}`)) { try { await Promise.race([p.lies ? p.lies(m.uid) : p.oeffne('ein', m.uid).then(x => { m.voll = s0(x.text || String(x.html || '').replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]+>/gi, ' ')); }), ruh(5000)]); } catch {} c = codeVon(p, m); }
    if (c) { await E.clipboard.writeText(c.code); KO.clear(); KO.add(m.uid); codeKopiert(c.code); neu(); }
  }
  const wer = m.von.n || m.von.a || 'Unbekannt'; if (c) return zeigM(`DynaMail: ${wer}`, `Code ${c.code} wurde kopiert\n${m.betr}`, id);
  // Kommen viele auf einmal, gibt es nach der dritten nur noch eine Mitteilung für den Rest
  const j = Date.now(); stoss = stoss.filter(x => x > j - 8000); stoss.push(j); if (stoss.length > 3) { const n = stoss.length - 3; clearTimeout(stossT); stossT = setTimeout(() => zeigM('DynaMail', n === 1 ? 'Und noch eine neue Mail' : `Und noch ${n} neue Mails`), 1500); return; }
  zeigM(`DynaMail: ${wer}`, `${m.betr || 'Ohne Betreff'}${m.vor ? '\n' + m.vor : ''}`, id);
}
const gesendetM = d => zeigM('DynaMail: Mail gesendet', `An ${d.an}${d.betr ? '\n' + d.betr : ''}`);
let SI = [false, 'ein']; const s0 = x => String(x || '').slice(0, 6000), ruh = ms => new Promise(r => setTimeout(r, ms));
// „Jarvis, paste den Code rein“: neueste Mail mit Code. Ist sie noch unterwegs, wird kurz gewartet
async function code() {
  if (C.codes === false) return { fehler: '„Codes für Jarvis“ ist in DynaMail ausgeschaltet' }; if (![...P.values()].some(p => p.status === 'an')) return { fehler: 'In DynaMail ist gerade kein Konto verbunden' };
  const a = Date.now(), gelesen = new Set(), alter = (p, m) => Date.now() - Math.max(m.t - 999, p.da && p.da.get(m.uid) || 0), alle = ms => [...P.values()].flatMap(p => ['ein', 'spam'].flatMap(q => p.l[q].map(m => ({ p, q, m })))).filter(x => !(x.p.weg instanceof Map && x.p.weg.has(x.m.uid)) && alter(x.p, x.m) < ms).sort((x, y) => alter(x.p, x.m) - alter(y.p, y.m));
  for (const p of P.values()) if (p.frisch) p.frisch().catch(() => {}); else if (p.status === 'an') p.hole('ein').catch(() => {});
  try {
    for (;;) {
      const um = Date.now() - a, l = alle(15 * 60e3), tr = l.map(x => ({ ...x, c: codeVon(x.p, x.m) })).filter(x => x.c), neu = tr.filter(x => !benutzt.has(x.m.uid + x.c.code)), x = neu.find(x => alter(x.p, x.m) < 3 * 60e3) || (um > 3500 && neu[0]) || (um > 7000 && tr[0]);
      if (x) { benutzt.set(x.m.uid + x.c.code, Date.now()); return { code: x.c.code, von: x.m.von.n || x.m.von.a, ms: um }; }
      const y = l.find(x => !gelesen.has(x.m.uid) && alter(x.p, x.m) < 10 * 60e3 && !codeVon(x.p, x.m) && riecht(`${x.m.betr} ${x.m.vor}`)); if (y) { gelesen.add(y.m.uid); if (y.p.lies) await y.p.lies(y.m.uid); else { const m = await y.p.oeffne(y.q, y.m.uid).catch(() => null); if (m) y.m.voll = s0(m.text || String(m.html || '').replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]+>/gi, ' ')); } continue; }
      if (um > 45000) return { fehler: 'Es kam keine Mail mit einem Code. Schau auch mal im Spam' }; await ruh(80);
    }
  } finally { for (const p of P.values()) if (p.langsam) p.langsam(); }
}
// ---------- Für Jarvis: ansagen, vorlesen, schreiben. Alles bleibt auf diesem PC ----------
const alleM = () => [...P].flatMap(([id, p]) => (p.ansicht ? p.ansicht('ein') : p.l.ein).map(m => ({ p, k: id, m }))).sort((a, b) => b.m.t - a.m.t), glatt = x => String(x || '').toLowerCase().replace(/[^a-z0-9äöüß@.+]+/g, ' ').trim();
const passtWer = (m, q) => { const g = glatt(q), n = glatt(m.von.n), a = glatt(m.von.a); return !!g && (a === g || n.includes(g) || a.split('@')[0].replace(/[.]/g, ' ').includes(g) || (a.split('@')[1] || '').split('.').slice(0, -1).join(' ').includes(g.replace(/ /g, '')) || g.split(' ').every(w => w.length > 2 && (n + ' ' + a).includes(w))); };
const dienste = {
  bereit: () => C.jarvis === false ? { fehler: '„Jarvis und Mails“ ist in DynaMail ausgeschaltet' } : [...P.values()].some(p => p.status === 'an') ? { an: true } : P.size ? { fehler: 'DynaMail verbindet sich gerade noch' } : null,
  mails: async d => { for (const p of P.values()) if (p.frisch && p.status === 'an') { await Promise.race([p.frisch(), ruh(900)]).catch(() => {}); p.langsam(); } const q = glatt(d.suche); return alleM().filter(({ m }) => (!d.neu || m.neu) && (!d.von || passtWer(m, d.von)) && (!q || glatt(`${m.von.n} ${m.von.a} ${m.betr} ${m.lang || m.vor}`).includes(q))).slice(0, Math.min(40, d.anzahl || 10)).map(({ k, m }) => ({ id: `${k}|ein|${m.uid}`, von: m.von.n, adresse: m.von.a, betreff: m.betr, vorschau: m.vor, zeit: m.t, neu: m.neu })); },
  mailtext: async id => { const { p, q, uid } = mail(id); if (p instanceof Netz) { const r = await p.lies(uid); return r.fehler ? r : { text: r.text }; } const m = await p.oeffne(q, uid), x = p.finde(q, uid); if (x && x.neu) p.gelesen(q, uid, true).catch(() => {}); return { text: m.text || String(m.html || '').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/div|\/tr|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&uuml;/g, 'ü').replace(/&ouml;/g, 'ö').replace(/&auml;/g, 'ä').replace(/&szlig;/g, 'ß') }; },
  // Adresse zu einem Namen: nur Leute, die schon geschrieben haben. Automatische Absender zählen nicht
  kontakt: q => { const d = String(q).replace(/\s+(?:at|ät)\s+/i, '@').replace(/\s+punkt\s+/gi, '.').match(/[^\s<>,;]+@[^\s<>,;]+\.[a-z]{2,}/i); if (d) return [{ name: '', adresse: d[0].toLowerCase() }]; const o = new Map(); for (const p of P.values()) for (const m of [...p.l.ein, ...p.l.weg]) if (m.von.a && !/no-?reply|nicht-?antworten|donotreply|notification|newsletter|mailer/i.test(m.von.a) && passtWer(m, q) && !o.has(m.von.a)) o.set(m.von.a, { name: m.von.n, adresse: m.von.a }); return [...o.values()].slice(0, 6); },
  senden: async d => {
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(d.an || '')) return { fehler: 'Die Adresse stimmt nicht' }; let p = null, auf = '', ref = ''; if (d.zu) try { const x = mail(d.zu); p = x.p; if (!(p instanceof Netz)) { const m = await p.oeffne(x.q, x.uid); auf = m.messageId || ''; ref = [].concat(m.references || [], auf).filter(Boolean); } } catch {}
    if (!p || p.status !== 'an') p = [...P.values()].find(p => !(p instanceof Netz) && p.status === 'an') || [...P.values()].find(p => p.status === 'an'); if (!p) return { fehler: 'In DynaMail ist gerade kein Konto verbunden' }; const m = { an: d.an, betr: String(d.betr || '').slice(0, 300), text: String(d.text || '').slice(0, 20000), auf, ref };
    try { const r = await p.sende(m); if (!r || r.ok && !r.say) gesendetM(m); return r && (r.fehler || r.ok) ? r : { ok: 'Mail abgeschickt' }; } catch (e) { return { fehler: 'Die Mail ging nicht raus: ' + e.message }; }
  },
};
if (typeof DYNA !== 'undefined' && DYNA.dienst) { DYNA.dienst('code', code); DYNA.dienst('eingesetzt', c => codeWeg(String(c))); DYNA.dienst('kopiert', c => codeKopiert(String(c))); for (const [n, f] of Object.entries(dienste)) DYNA.dienst(n, f); }
const stand = () => ({ cfg: C, web: WEB, webp: WEBP, webm: WEBM, konten: K.map(k => { const p = P.get(k.id) || (k.via && P.get(k.via)); return { id: k.id, art: k.art, mail: k.mail, farbe: k.farbe, via: k.via || '', name: k.name || k.auto || '', webp: k.via === 'web' ? WP(k) : '', status: p ? p.status : 'aus', grund: k.via && k.via !== 'web' ? '' : p ? p.grund : '' }; }), mails: Object.fromEntries(ORDNER.map(q => [q, [...P].flatMap(([id, p]) => { const k = K.find(x => x.id === id); return k ? (p.ansicht ? p.ansicht(q) : p.l[q]).map(x => ({ code: x.t > Date.now() - 15 * 60e3 && C.codes !== false && !CW.has(x.uid) ? (codeVon(p, x) || {}).code || '' : '', kop: KO.has(x.uid), id: `${id}|${q}|${x.uid}`, k: gehoert(k, x), von: x.von, betr: x.betr, vor: x.vor, t: x.t, neu: x.neu, anh: x.anh })) : []; }).sort((a, b) => b.t - a.t).slice(0, 240)])) });
// Jedes Outlook-Konto hat seine eigene, getrennte Anmeldung. Das erste behält die alte, damit es angemeldet bleibt
const WP = k => k.wp || WEBP, FREI = ['#22c7e6', '#4f8cff', '#2fd18b', '#ffc53d', '#ff6bb0', '#a47bff', '#ff8a3d', '#b6d63a', '#ff5b52'], farbeNeu = art => K.some(k => k.farbe === FARBE[art]) ? FREI.find(f => !K.some(k => k.farbe === f) && !Object.values(FARBE).includes(f)) || FARBE[art] : FARBE[art];
// Dasselbe Outlook-Konto zweimal angemeldet? Dann fliegt das neue wieder raus
function doppelt() { for (const k of K.filter(k => k.via === 'web' && !k.fest)) { const p = P.get(k.id); if (!p || p.status !== 'an' || !p.l.ein.length) continue; const s = new Set(p.l.ein.map(m => m.key).filter(x => String(x).length > 9)), b = K.find(o => { if (o === k || o.via !== 'web' || !o.fest) return false; const q = P.get(o.id); return k.auto && /@/.test(k.auto) && k.auto === o.auto || !!q && q.l.ein.filter(m => s.has(m.key)).length >= Math.min(3, s.size || 99); }); if (b) { kontoWeg(k.id); if (win && !win.isDestroyed()) win.webContents.send('hinweis', 'Dieses Outlook-Konto ist schon drin'); } else { k.fest = true; speichern(); } } }
const starte = k => { if (k.via === 'web') { const p = new Netz(k, { neu: () => { doppelt(); neu(); }, name: n => { if (n && n !== k.auto) { k.auto = n; speichern(); neu(); } }, log, webp: WP(k), webm: WEBM, ud: UD, cfg: () => C, spiel: () => { try { return typeof DYNA !== 'undefined' && DYNA.frag('jarvis', 'spiel'); } catch { return false; } } }); P.set(k.id, p); p.beiNeu = m => neueMail(p, m).catch(e => log('Neu: ' + e.message)); p.zeig(...SI); return p; } if (k.via || !k.pass) return; const p = new Post(k, { neu, log }); p.beiNeu = m => neueMail(p, m).catch(e => log('Neu: ' + e.message)); p.sicht = SI[0]; P.set(k.id, p); return p; };
const mail = id => { const [k, q, u] = String(id).split('|'), p = P.get(k); if (!p || !ORDNER.includes(q)) throw Error('Die Mail ist nicht mehr da'); return { p, q, uid: +u, k: K.find(x => x.id === k) }; };
const han = (n, f) => ipcMain.handle(n, async (_e, ...a) => { try { return await f(...a); } catch (e) { log(n + ': ' + e.message); return { fehler: e.message }; } });
const raus = u => { try { const x = new URL(u); if (/^(https?|mailto):$/.test(x.protocol)) { if (process.env.DYNAMAIL_TEST) return log('LINK ' + x.href); shell.openExternal(x.href); } } catch {} };

han('stand', stand);
han('logos', async () => { fs.mkdirSync(LOGOS, { recursive: true }); const o = {}; await Promise.all(Object.entries(SEITE).map(async ([id, d]) => { const f = path.join(LOGOS, id); let b = null; try { if (Date.now() - fs.statSync(f).mtimeMs < 30 * 864e5) b = fs.readFileSync(f); } catch {} if (!b) try { const r = await E.net.fetch(`https://www.google.com/s2/favicons?domain=${d}&sz=128`, { signal: AbortSignal.timeout(12000) }); const x = Buffer.from(await r.arrayBuffer()); if (r.ok && (x[0] === 0x89 || x[0] === 0xff) && x.length < 4e5) { b = x; fs.writeFileSync(f, x); } } catch {} if (b) o[id] = `data:image/${b[0] === 0x89 ? 'png' : 'jpeg'};base64,` + b.toString('base64'); })); return o; });
han('konto-neu', async d => {
  if (d.art === 'outlook' && d.web) { const o = K.find(k => k.via === 'web' && !k.fest && P.get(k.id) && P.get(k.id).status === 'anmelden'); if (o) return { ok: true, id: o.id }; d.mail = `direkt${K.length}-${Date.now()}@outlook.com`; } const art = ['gmx', 'gmail', 'outlook'].includes(d.art) ? d.art : '', m = String(d.mail || '').trim().toLowerCase(); if (!art || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(m)) return { fehler: 'Schreib deine ganze Mail-Adresse rein' }; if (K.some(k => k.mail === m && k.art === art)) return { fehler: 'Dieses Konto ist schon drin' };
  const k = { id: Math.random().toString(36).slice(2, 9), art, mail: m, farbe: farbeNeu(art) };
  // Direkter Weg: die echte Outlook-Seite im Fenster. Angemeldet wird nur dort, DynaMail sieht kein Passwort.
  if (art === 'outlook' && d.web) { k.via = 'web'; k.mail = 'direkt@outlook.com'; k.wp = `${WEBP}-${k.id}`; K.push(k); speichern(); starte(k).start(); return { ok: true, id: k.id }; }
  if (art === 'outlook') { k.via = K.some(x => x.id === d.via && !x.via) ? d.via : (K.find(x => !x.via) || {}).id; if (!k.via) return { fehler: 'Verbinde zuerst GMX oder Gmail. Dorthin leitet Outlook weiter.' }; K.push(k); speichern(); neu(); return { ok: true }; }
  k.pass = art === 'gmail' ? String(d.pass || '').replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, '') : String(d.pass || '').trim(); if (!k.pass) return { fehler: 'Das Passwort fehlt noch' }; if (art === 'gmail' && !/^[a-z]{16}$/i.test(k.pass)) return { fehler: `Das ist kein App-Passwort. Es hat genau 16 Buchstaben, hier sind es ${k.pass.length} Zeichen. Dein normales Passwort geht nicht.` }; if (!safeStorage.isEncryptionAvailable()) return { fehler: 'Windows kann das Passwort gerade nicht verschlüsseln, deshalb speichere ich es nicht' };
  const r = await teste(k); if (r.fehler) return r; K.push(k); speichern(); starte(k).start(); neu(); return { ok: true };
});
function kontoWeg(id) { const w = K.find(k => k.id === id); if (w && w.via === 'web') E.session.fromPartition(WP(w)).clearStorageData().catch(() => {}); const p = P.get(id); if (p) p.stopp(); P.delete(id); for (const f of [`ausgeblendet-${id}.json`, `texte-${id}.bin`]) try { fs.unlinkSync(path.join(UD, f)); } catch {} K = K.filter(k => k.id !== id && k.via !== id); speichern(); neu(); return { ok: true }; }
han('konto-weg', kontoWeg); han('name', (id, n) => { const k = K.find(x => x.id === id); if (k) { k.name = String(n || '').replace(/\s+/g, ' ').trim().slice(0, 40); speichern(); neu(); } });
han('farbe', (id, f) => { const k = K.find(x => x.id === id); if (k && /^#[0-9a-f]{6}$/i.test(f)) { k.farbe = f; speichern(); neu(); } });
han('lies', async id => {
  const { p, q, uid } = mail(id); if (p instanceof Netz) return { id, ...await p.lies(uid) }; const m = await p.oeffne(q, uid); const x = p.finde(q, uid); if (x && x.neu) p.gelesen(q, uid, true).catch(e => log('Gelesen: ' + e.message)); const l = a => (a && a.value || []).flatMap(v => v.group || [v]).map(v => ({ n: v.name || '', a: v.address || '' }));
  return { id, html: m.html || '', text: m.text || '', von: l(m.from)[0] || { n: '', a: '' }, an: [m.to].flat().flatMap(l).slice(0, 30), antwort: l(m.replyTo)[0] || null, t: +(m.date || 0), betr: m.subject || '', anh: (m.attachments || []).map((a, i) => ({ i, n: a.filename || 'Anhang', g: a.size, rel: a.related })).filter(a => !a.rel) };
});
han('anhang', async (id, i) => { const { p, q, uid } = mail(id), m = await p.oeffne(q, uid), a = (m.attachments || [])[i]; if (!a) return { fehler: 'Der Anhang ist nicht mehr da' }; const n = String(a.filename || 'Anhang').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120), r = await dialog.showSaveDialog(win, { title: 'Anhang speichern', defaultPath: path.join(app.getPath('downloads'), n) }); if (r.canceled || !r.filePath) return {}; fs.writeFileSync(r.filePath, a.content); return { ok: 'Gespeichert' }; });
han('gelesen', async (id, j) => { const { p, q, uid } = mail(id); await p.gelesen(q, uid, !!j); });
han('schiebe', async (id, z) => { const { p, q, uid, k } = mail(id); if (!ORDNER.includes(z) || z === q) return {}; const u = await p.schiebe(q, uid, z); return { ok: true, neu: u ? `${k.id}|${z}|${u}` : '' }; });
han('loesche', async id => { const { p, q, uid } = mail(id); if (q !== 'weg') return {}; await p.loesche(uid); return { ok: true }; });
han('sende', async d => { let p, k, auf = '', ref = ''; if (d.zu) { const x = mail(d.zu); p = x.p; k = x.k; const m = await p.oeffne(x.q, x.uid); auf = m.messageId || ''; ref = [].concat(m.references || [], auf).filter(Boolean); } else { k = K.find(x => x.id === d.konto); p = k && P.get(k.via || k.id); } if (!p) return { fehler: 'Such dir ein Konto aus' }; if (!/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(d.an || '')) return { fehler: 'An wen? Die Adresse fehlt' }; if (!String(d.text || '').trim()) return { fehler: 'Die Mail ist noch leer' }; await p.sende({ an: String(d.an), betr: String(d.betr || '').slice(0, 300), text: String(d.text), auf, ref }); gesendetM({ an: String(d.an), betr: String(d.betr || '') }); return { ok: 'Gesendet' }; });
const netz = id => { const p = P.get(id); if (!(p instanceof Netz)) throw Error('Kein Outlook'); return p; };
han('netz-stand', (id, st, g) => { const p = netz(id); if (st === 'anmelden') p.zu(); p.setz(st, g); }); han('netz-neu', id => netz(id).neuLaden()); han('netz-skripte', () => ({ LISTE: N_LISTE, KLICK: N_KLICK, NQ }));
han('netz-key', id => { const { p, uid } = mail(id), r = p.such(uid); return r ? { q: r.q, key: r.m.key } : { fehler: 'Die Mail ist nicht mehr da' }; });
han('sicht', (an, o) => { SI = [!!an, o]; for (const p of P.values()) if (p.zeig) p.zeig(!!an, o); else p.sicht = !!an; });
han('cfg', d => { for (const k of ['hintergrund', 'codes', 'jarvis', 'melden', 'sofort']) if (k in d) C[k] = !!d[k]; fs.writeFileSync(CF, JSON.stringify(C)); for (const p of P.values()) if (p.zeig && C.hintergrund && p.status !== 'anmelden') p.auf(); neu(); return C; });
han('kopier', async t => { const c = String(t).slice(0, 40); await E.clipboard.writeText(c); codeKopiert(c); return { ok: 'Code kopiert' }; });
han('holen', async () => { await Promise.all([...P.values()].map(p => p.status === 'an' ? p.alle().catch(() => {}) : null)); return { ok: true }; });
ipcMain.on('link', (_e, u) => raus(u));

function fenster() {
  if (win && !win.isDestroyed()) { win.show(); return; } win = new BrowserWindow({ title: 'DynaMail', width: 1200, height: 800, show: false, backgroundColor: '#050608', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, webviewTag: true } });
  win.webContents.on('will-attach-webview', (e, w, p) => { delete w.preload; w.nodeIntegration = false; w.contextIsolation = true; w.sandbox = true; w.webviewTag = false; if (!K.some(k => k.via === 'web' && WP(k) === p.partition) || !eigen(p.src)) e.preventDefault(); });
  win.webContents.on('did-attach-webview', (_e, c) => {
    c.session.setPermissionRequestHandler((_c, r, ja) => ja(r === 'clipboard-sanitized-write')); const nav = (e, u) => { if (!eigen(u)) { e.preventDefault(); raus(u); } };
    c.on('will-navigate', e => nav(e, e.url)); c.setWindowOpenHandler(({ url }) => { if (/^https:\/\/login\./i.test(url) && eigen(url)) c.loadURL(url); else raus(url); return { action: 'deny' }; });
  });
  // Links aus Mails gehen nur in deinen Browser, nie in die App
  win.webContents.setWindowOpenHandler(({ url }) => { raus(url); return { action: 'deny' }; }); win.webContents.on('will-navigate', e => e.preventDefault()); win.webContents.on('will-frame-navigate', e => { if (!e.isMainFrame && !/^about:/.test(e.url)) e.preventDefault(); });
  win.loadFile(path.join(__dirname, 'ui', 'index.html')); win.once('ready-to-show', () => win.show()); win.on('closed', () => { win = null; });
}
app.whenReady().then(() => {
  try { laden(); let alt = {}; try { alt = JSON.parse(safeStorage.decryptString(fs.readFileSync(LISTE))); } catch {} for (const k of K) { const p = starte(k); if (!p) continue; const a = alt[k.id]; if (a && a.l && a.v) { for (const q of ORDNER) if (Array.isArray(a.l[q])) p.l[q] = a.l[q]; p.v = a.v; } p.start(); } } catch (e) { log('Start: ' + e.stack); }
  fenster(); setInterval(() => { for (const p of P.values()) if (p.status === 'an') p.alle().catch(() => {}); }, 4 * 60e3);
  setInterval(() => { if ([...P.values()].some(p => p.l.ein.some(m => m.t > Date.now() - 17 * 60e3))) neu(); }, 60e3);
  setInterval(() => { for (const p of P.values()) if (p.status === 'fehler' && /Keine Verbindung/.test(p.grund)) neu(); }, 60e3);
});
app.on('activate', fenster); app.on('before-quit', () => { clearTimeout(sT); EF.aus(); for (const p of P.values()) p.stopp(); });
// Mitten im Schreiben oder Einrichten kein Update einspielen
if (typeof DYNA !== 'undefined' && DYNA.busy) DYNA.busy(async () => !!win && !win.isDestroyed() && await win.webContents.executeJavaScript("!!document.querySelector('.dia')"));
if (process.env.DYNAMAIL_TEST) global.__mail = { K: () => K, P, stand };
