// Das Blatt: ein richtiges Fenster auf dem zweiten Monitor für PDFs, Grafiken, Bildschirmfotos, Lernhilfe und PC-Doktor.
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { BrowserWindow, clipboard, nativeImage, dialog, shell, app } = require('electron');
const S = require('./store'), Doku = require('./doku'); let X = null, f = null, bereit = null, B = null; const alt = [];
const lebt = () => f && !f.isDestroyed();
function fenster() {
  if (lebt()) return bereit; f = X.lock(new BrowserWindow({ width: 1000, height: 900, minWidth: 460, minHeight: 380, show: false, frame: false, backgroundColor: '#030914', title: 'Jarvis Blatt', icon: path.join(__dirname, 'ui', 'icon.png'), webPreferences: { ...X.web, plugins: true } })); f.setMenu(null);
  bereit = new Promise(r => f.webContents.once('did-finish-load', r)); X.page(f, 'blatt.html'); f.on('close', e => { if (!X.ende()) { e.preventDefault(); zu(); } }); return bereit;
}
function platz(mon, art, bild) {
  const d = mon ? X.pick(mon) : X.freeDisplay(), a = d.workArea; let w = Math.min(a.width - 40, Math.round(a.width * .58), 1180), h = a.height - 40; if (art === 'bild' && bild) { const k = Math.min((a.width - 60) / bild.width, (a.height - 120) / bild.height, 1.0), z = Math.min(k, .92); w = Math.max(560, Math.round(bild.width * z)); h = Math.max(420, Math.round(bild.height * z) + 56); } else if (art === 'grafik') { w = Math.min(a.width - 40, 1400); h = Math.min(a.height - 40, Math.round(w * .707) + 70); } else if (art !== 'pdf') { w = Math.min(a.width - 40, 1040); h = Math.min(a.height - 40, 860); }
  w = Math.min(w, a.width); h = Math.min(h, a.height); f.setBounds({ x: Math.round(a.x + (a.width - w) / 2), y: Math.round(a.y + (a.height - h) / 2), width: w, height: h }); return d;
}
const zeichne = () => { if (lebt() && B) X.tell(f, 'blatt', oeff(B)); };
const oeff = b => ({ id: b.id, art: b.art, titel: b.titel, url: b.url, laedt: b.laedt, gespeichert: !!b.gespeichert, lern: b.lern, doktor: b.doktor, zurueck: alt.length > 0, handy: X.teilbar(), schmal: b.schmal, wartet: b.wartet });
async function zeig(b, mon) {
  await fenster(); if (B && B.id !== b.id && !B.laedt) { alt.push(B); if (alt.length > 12) alt.shift(); } const war = f.isVisible(), gleich = B && B.art === b.art; B = b; if (!war || mon || !gleich) platz(mon, b.art, b.groesse); zeichne(); if (X.game()) { f.showInactive(); f.moveTop(); } else { if (f.isMinimized()) f.restore(); f.showInactive(); f.moveTop(); f.setAlwaysOnTop(true); setTimeout(() => lebt() && f.setAlwaysOnTop(false), 500); } return X.label(X.displayOfB(f.getBounds()));
}
let letzt = null;
function zu() { if (!lebt() || !f.isVisible()) return false; f.hide(); if (B && !B.laedt) letzt = B; B = null; alt.length = 0; X.tell(f, 'blatt', null); return true; }
// ---------- PDF und Grafik ----------
async function dokument(a, cx) {
  const art = a.art === 'grafik' ? 'grafik' : 'pdf'; let aendern = a.action === 'aendern' || a.aendern; const vor = B && /^(pdf|grafik)$/.test(B.art) && !B.laedt ? B : [...alt].reverse().find(x => /^(pdf|grafik)$/.test(x.art)); if (aendern && !vor) aendern = false;
  const art2 = aendern ? vor.art : art, warte = { id: S.id(), art: art2, titel: a.titel || (aendern ? vor.titel : 'Wird geschrieben'), laedt: true }; if (!a.inhalt) await zeig(warte, a.monitor); try {
    let t = { titel: a.titel || (aendern ? vor.titel : 'Dokument'), inhalt: a.inhalt }; if (!a.inhalt) t = await Doku.schreib({ auftrag: a.auftrag || cx.user, art: art2, titel: a.titel, alt: aendern ? vor.md : '', signal: cx.signal, name: S.cfg.name });
    if (cx.signal && cx.signal.aborted) throw Error('abgebrochen'); const d = await Doku.drucke({ titel: t.titel, untertitel: a.untertitel, art: art2, inhalt: t.inhalt, stil: a.stil }), b = { id: warte.id, art: art2, titel: t.titel, url: pathToFileURL(d.pdf).href, pfad: d.pdf, html: d.html, md: t.inhalt, groesse: null }; if (B && B.id === warte.id) { B = null; } if (aendern && alt.length && alt[alt.length - 1] === vor) alt.pop(); const wo = await zeig(b, a.monitor); S.log(`Blatt: ${art2} „${t.titel}“, ${t.inhalt.length} Zeichen`); return { ok: `„${t.titel}“ ist fertig, ${wo}`, say: `Fertig. ${art2 === 'grafik' ? 'Die Grafik' : 'Das PDF'} siehst du auf dem anderen Bildschirm.`, say1: true };
  } catch (e) { if (B && B.id === warte.id) { B = null; const v = alt.pop(); if (v) zeig(v); else if (lebt()) { f.hide(); } } throw e; }
}
async function bild(p, titel = 'Bildschirmfoto', mon) { const i = nativeImage.createFromPath(p); if (i.isEmpty()) return ''; return zeig({ id: S.id(), art: 'bild', titel, url: pathToFileURL(p).href, pfad: p, gespeichert: p, groesse: i.getSize() }, mon); }
const frei = (d, n, e) => { let p = path.join(d, n + e), i = 2; while (fs.existsSync(p)) p = path.join(d, `${n} ${i++}${e}`); return p; };
async function png(b) { const w = new BrowserWindow({ show: false, width: 1123, height: 794, useContentSize: true, title: 'Jarvis Druck', webPreferences: { javascript: false, sandbox: true, offscreen: true } }); try { await w.loadFile(b.html); w.webContents.setZoomFactor(1.0); await w.webContents.insertCSS('html{background:#fff}body{margin:45px 53px!important;width:auto!important}'); await new Promise(r => setTimeout(r, 500)); return (await w.webContents.capturePage()).toPNG(); } finally { if (!w.isDestroyed()) w.destroy(); } }
async function speichern(wie) {
  const b = B; if (!b || !b.pfad) return { fehler: 'Gerade ist nichts offen, was ich speichern kann' }; let ziel; const n = Doku.sauber(b.titel), e = wie === 'png' ? '.png' : path.extname(b.pfad);
  if (wie === 'unter') { const r = await dialog.showSaveDialog(f, { defaultPath: path.join(app.getPath('documents'), n + e), filters: [{ name: e.slice(1).toUpperCase(), extensions: [e.slice(1)] }] }); if (r.canceled || !r.filePath) return { weg: true }; ziel = r.filePath; } else { const d = path.join(app.getPath(b.art === 'bild' || wie === 'png' ? 'pictures' : 'documents'), 'Jarvis'); fs.mkdirSync(d, { recursive: true }); if (b.art === 'bild' && wie !== 'png') return { ok: 'Ist schon gespeichert', pfad: b.pfad }; ziel = frei(d, n, e); }
  if (wie === 'png' && b.html) fs.writeFileSync(ziel, await png(b)); else fs.copyFileSync(b.pfad, ziel); b.gespeichert = ziel; zeichne(); S.log('Blatt gespeichert: ' + ziel); return { ok: `Gespeichert in ${path.basename(path.dirname(ziel))}`, say: 'Gespeichert.', pfad: ziel };
}
const bildKopie = async i => { if (clipboard.writeImage) return clipboard.writeImage(i); const { ClipboardItem } = require('electron'); await clipboard.write([new ClipboardItem({ 'image/png': new Blob([i.toPNG()], { type: 'image/png' }) })]); };
async function tu(d) {
  const b = B; if (!b && d.tu !== 'zu') return null; try { switch (d.tu) {
    case 'zu': zu(); return null; case 'klein': f.minimize(); return null; case 'gross': f.isMaximized() ? f.unmaximize() : f.maximize(); return null; case 'zurueck': { const v = alt.pop(); if (v) { B = null; await zeig(v); } return null; }
    case 'speichern': case 'unter': case 'png': return await speichern(d.tu === 'speichern' ? '' : d.tu); case 'ordner': shell.showItemInFolder(b.gespeichert || b.pfad); return null;
    case 'kopieren': if (b.art === 'bild') await bildKopie(nativeImage.createFromPath(b.pfad)); else if (b.art === 'grafik') await bildKopie(nativeImage.createFromBuffer(await png(b))); else if (typeof DYNA !== 'undefined' && DYNA.kopiere) await DYNA.kopiere([await benannt(b)]); else clipboard.writeText(b.md || ''); return { ok: 'Kopiert, mit Strg + V einfügen' };
    case 'handy': await DYNA.teile('glassdrop', [await benannt(b)]); return { ok: 'Liegt in GlassDrop bereit' };
    case 'drucken': { const w = new BrowserWindow({ show: false, title: 'Jarvis Druck', webPreferences: { javascript: false, sandbox: true } }); if (b.html) await w.loadFile(b.html); else await w.loadURL(b.url); w.webContents.print({ silent: false, printBackground: true, landscape: b.art === 'grafik' }, () => { if (!w.isDestroyed()) w.destroy(); }); return null; }
    case 'aendern': X.binde(() => dokument({ action: 'aendern', auftrag: String(d.text || '').slice(0, 1500) }, { user: d.text, signal: AbortSignal.timeout(120000) })).catch(e => { S.log('Blatt ändern: ' + e.message); X.tell(f, 'blatt-info', { t: 'Das hat nicht geklappt: ' + e.message, schlecht: true }); }); return null;
    default: return X.extra ? await X.extra(d, b) : null; } } catch (e) { S.log('Blatt: ' + (e.stack || e)); return { fehler: e.message }; }
}
async function benannt(b) { const p = path.join(path.dirname(b.pfad), Doku.sauber(b.titel) + path.extname(b.pfad)); if (b.gespeichert) return b.gespeichert; if (p !== b.pfad) fs.copyFileSync(b.pfad, p); return p; }
module.exports = { init: x => { X = x; }, zeig, zu, zeichne, dokument, bild, speichern, tu, nochmal: async () => { if (B) return { ok: 'Hier ist es' }; if (!letzt) return { fehler: 'Ich habe gerade nichts, was ich zeigen kann' }; await zeig(letzt); return { ok: 'Hier ist es' }; }, offen: a => !!(lebt() && f.isVisible() && B && (!a || B.art === a)), was: () => B, fenster: () => f };
