// Das Schritte-Menü: Bei großen Aufträgen sieht er auf dem anderen Monitor live, was Claude gerade macht.
const S = require('./store'); let X = null, f = null, A = null, zuT = null, versteckt = false, frT = null, bereit = null, letztes = '';
const lebt = () => f && !f.isDestroyed(), GROSS = /^(pc|minecraft|3d|ansicht|haus)$/, warteMs = ms => new Promise(r => setTimeout(r, ms)), cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const an = () => S.cfg.schritte !== false;
function fenster() { if (lebt()) return bereit; f = X.overlay({ x: 0, y: 0, width: 900, height: 700 }); f.setContentProtection(true); bereit = new Promise(r => f.webContents.once('did-finish-load', r)); X.page(f, 'auftrag.html'); return bereit; }
// Nie dort, wo Claude gerade klickt, und nicht dort, wo er selbst arbeitet, solange es einen freien Monitor gibt
function platz() {
  // Hat er es selbst irgendwo hingezogen, bleibt es dort, solange der Monitor da ist
  const m = S.cfg.schrittePos, md = m && X.displays().find(d => m.x + 60 >= d.workArea.x && m.x + 200 <= d.workArea.x + d.workArea.width && m.y + 10 >= d.workArea.y && m.y + 80 <= d.workArea.y + d.workArea.height); if (md) { const a = md.workArea; A.auf = md.id; A.schmal = !!m.schmal || a.width < 1000; const W = A.schmal ? Math.min(A.haus ? 430 : 390, a.width) : Math.min(A.haus ? 1240 : 1080, Math.round(a.width * (A.haus ? .7 : .62))), H = A.schmal ? Math.min(A.haus ? 600 : 540, a.height - 40) : Math.min(A.haus ? 780 : 760, Math.round(a.height * .86)); f.setBounds({ x: m.x, y: m.y, width: W, height: H }); f.setIgnoreMouseEvents(false); return; }
  const l = X.displays(), act = X.activeDisplay(), da = A.disp && A.disp.id, frei = l.filter(d => d.id !== da), d = frei.find(x => x.id !== act.id) || frei[0] || l[0], a = d.workArea, eng = d.id === da || l.length === 1; A.schmal = eng || a.width < 1000;
  const W = A.schmal ? Math.min(A.haus ? 430 : 390, a.width) : Math.min(A.haus ? 1240 : 1080, Math.round(a.width * (A.haus ? .7 : .62))), H = A.schmal ? Math.min(A.haus ? 600 : 540, a.height - 40) : Math.min(A.haus ? 780 : 760, Math.round(a.height * .86)); A.auf = d.id;
  f.setBounds(A.schmal ? { x: a.x + a.width - W - 12, y: a.y + a.height - H - 12, width: W, height: H } : { x: Math.round(a.x + (a.width - W) / 2), y: Math.round(a.y + (a.height - H) / 2), width: W, height: H }); f.setIgnoreMouseEvents(false);
}
// ---------- 3D-Haus und Live-Leiste ----------
let frage = [], tip = 0, tT = null, sT = null;
function haus(d) { if (!A) return; if (A.ende) { A.ende = ''; A.ok = false; A.t0 += Date.now() - (A.bis || Date.now()); A.bis = 0; clearTimeout(zuT); } A.haus = d; A.stand = -1; if (X.taste && !versteckt) X.taste(true); if (A.offen && lebt()) { platz(); X.tell(f, 'a-haus', d); malen(); } else auf(); }
function stand(i) { if (!A || !A.haus) return; A.stand = i; if (sT) return; sT = setTimeout(() => { sT = null; if (A && A.offen && lebt()) X.tell(f, 'a-stand', A.stand); }, 60); }
const live = (t, gut) => { if (A && A.offen && lebt()) X.tell(f, 'a-live', { t, gut }); };
// Solange er in die Leiste schreibt, fasst Jarvis Maus und Tastatur nicht an
const tippt = () => tip > Date.now();
async function warte(signal) { while (tippt()) { if (signal && signal.aborted) throw Error('abgebrochen'); await warteMs(80); } }
async function schreiben(an) {
  clearTimeout(tT); if (!lebt()) return; if (an) { const neu = !tippt(); tip = Date.now() + 25000; tT = setTimeout(() => schreiben(false), 25000); if (!neu) return; if (X.vorWas) X.vorWas(); for (let i = 0; i < 200 && X.beschaeftigt && X.beschaeftigt(); i++) await warteMs(40); if (!lebt() || !tippt()) return; f.setFocusable(true); f.focus(); f.webContents.focus(); X.tell(f, 'a-fokus'); return; }
  if (!tip) return; tip = 0; f.setFocusable(false); X.up(f); if (X.zurueck) X.zurueck();
}
function sagt(t) { t = cut(t, 400); schreiben(false); if (!t) return; if (A) dazu('Du: ' + t, 'sag'); S.log('Live-Änderung: ' + t); X.live && X.live(t); }
// Was er dazwischen geschrieben hat, bekommt die KI beim nächsten Schritt
const merke = t => { frage.push(t); }, hol = () => frage.splice(0);
const mit = () => { if (A && X.mit) X.mit({ plan: A.plan, fertig: A.fertig, jetzt: A.jetzt }); };
let mT = null; function malen() { if (!A || !A.offen || mT) return; mT = setTimeout(() => { mT = null; if (A && A.offen && lebt()) X.tell(f, 'a', { id: A.id, text: A.text, plan: A.plan, fertig: A.fertig, log: A.log.slice(-3).map(x => x.t), t0: A.t0, bis: A.bis, pause: A.pause || '', ende: A.ende, ok: A.ok, schmal: A.schmal, haus: !!A.haus, live: !!X.live && (!A.ende || !!A.haus) }); }, 40); }
async function auf() { if (!A || A.offen || versteckt || !an()) return; const a = A; a.offen = true; clearTimeout(zuT); await fenster(); if (A !== a || versteckt || !lebt()) return; platz(); X.up(f); malen(); if (a.haus) { X.tell(f, 'a-haus', a.haus); X.tell(f, 'a-stand', a.stand); } else if (a.bild) X.tell(f, 'a-bild', a.bild); S.log('Schritte-Menü offen'); }
const zuWenn = () => tippt() ? (zuT = setTimeout(zuWenn, 5000)) : zu();
function zu() { if (tippt()) schreiben(false); clearTimeout(zuT); if (!A || !A.offen) return; A.offen = false; if (X.taste) X.taste(false); if (lebt()) { X.tell(f, 'a-weg'); const a = A; setTimeout(() => { if (lebt() && !(A && A.offen)) f.hide(); if (A === a && a.ende) A = null; }, 340); } }
function start(text, art, stopp) { zu(); frage = []; A = { id: S.id(), text: cut(text.replace(/^./, c => c.toUpperCase()), 150), art, stopp, t0: Date.now(), plan: [], fertig: 0, log: [], n: 0, jetzt: '', offen: false }; versteckt = false; letztes = ''; }
// Ein unterbrochener Auftrag: gleiches Fenster, gleiche Schritte, genau dort weiter
function fort(F, stopp) { if (A && A.fort === F.id && !A.ende) { A.stopp = stopp || A.stopp; return; } start(F.text, F.art === 'haus' ? 'haus' : F.art, stopp); A.fort = F.id; A.plan = (F.plan || []).slice(); A.fertig = F.fertig || 0; A.log = (F.roh || []).slice(); A.jetzt = 'Macht genau da weiter'; if (A.plan.length > 1) auf(); malen(); mit(); }
const stand9 = () => A ? { plan: A.plan.slice(), fertig: A.fertig, roh: A.log.slice(-12), log: A.log.slice(-12).map(x => typeof x === 'string' ? x : x.t || x.text || '').filter(Boolean) } : { plan: [], fertig: 0, roh: [], log: [] };
function plan(l, n) { if (!A || A.ende) return; if (Array.isArray(l) && l.length) A.plan = l.map(x => cut(x, 70)).filter(Boolean).slice(0, 9); if (Number.isFinite(+n) && n !== null) A.fertig = Math.max(0, Math.min(A.plan.length, Math.round(+n))); if (A.plan.length > 1) auf(); malen(); mit(); }
function dazu(t, k) { if (!A || A.ende || !t || t === letztes) return; letztes = t; A.log.push({ t: cut(t, k === 'sag' ? 240 : 130), k }); if (A.log.length > 200) A.log.shift(); if (k !== 'sag') A.jetzt = cut(t, 80); malen(); mit(); }
function tat(t) { if (!A || A.ende) return; A.n++; dazu(t); if (A.n >= (GROSS.test(A.art) ? 4 : 7)) auf(); }
function bild(b, art = 'jpeg') { if (!A || A.ende) return; A.bild = `data:image/${art};base64,` + b; if (A.offen && lebt()) X.tell(f, 'a-bild', A.bild); }
function punkt(x, y) { if (A && A.offen && lebt()) X.tell(f, 'a-punkt', { x, y }); }
// Nur hinschauen verschiebt das Menü nicht. Erst wenn Claude dort klickt, wo es liegt, geht es zur Seite.
function wo(d) { if (A && d && !A.offen) A.disp = d; }
async function frei(d, ms = 900) {
  if (!A || !d) return; A.disp = d; if (!A.offen || !lebt() || A.auf !== d.id) return; if (X.displays().length > 1 && !S.cfg.schrittePos) { platz(); malen(); return warteMs(60); }
  f.setIgnoreMouseEvents(true); clearTimeout(frT); frT = setTimeout(() => lebt() && f.setIgnoreMouseEvents(false), ms); return warteMs(20);
}
function ende(t, ok) { if (!A || A.ende) return; A.bis = Date.now(); A.ok = !!ok; A.ende = cut(String(t || 'Fertig').replace(/\*\*/g, ''), 420); if (ok && !/(?<![\wäöüß])(nicht|leider|konnte|fehlt|fehlen|nur teilweise)(?![\wäöüß])/i.test(A.ende)) A.fertig = A.plan.length; if (!A.offen) { A = null; return; } clearTimeout(frT); if (lebt()) f.setIgnoreMouseEvents(false); malen(); clearTimeout(zuT); zuT = setTimeout(zuWenn, A.haus && ok ? 40000 : ok ? Math.min(7000, 3200 + A.ende.length * 20) : /^Gestoppt|^Mache/.test(A.ende) ? 650 : 3000); }
// Pausiert: Das Menü bleibt offen, die Uhr steht, und er bekommt einen Knopf zum Weitermachen
function pause(t) { if (!A || A.ende) return; if (t && !A.pause) A.pt = Date.now(); if (!t && A.pause) A.t0 += Date.now() - A.pt; A.pause = t || ''; if (t) { A.jetzt = 'Pausiert: ' + t; versteckt = false; if (A.offen) malen(); else auf(); } else { A.jetzt = 'Macht weiter'; malen(); } mit(); }
// Ziehen: Das Fenster folgt der Maus, bis er loslässt
let zT = null; function zieh(an) {
  clearInterval(zT); zT = null; if (!lebt()) return; const s = require('electron').screen; if (!an) { if (A && A.zog) { const b = f.getBounds(), d = s.getDisplayMatching(b); S.cfg.schrittePos = { x: b.x, y: b.y, schmal: !!A.schmal }; A.auf = d.id; A.zog = false; S.save('cfg'); } return; }
  const c = s.getCursorScreenPoint(), b = f.getBounds(), t0 = Date.now(); let alt = ''; zT = setInterval(() => { if (!lebt() || Date.now() - t0 > 60000) return zieh(false); const n = s.getCursorScreenPoint(), x = b.x + n.x - c.x, y = b.y + n.y - c.y; if (Math.abs(n.x - c.x) + Math.abs(n.y - c.y) < 4 && !(A && A.zog) || x + ',' + y === alt) return; alt = x + ',' + y; if (A) A.zog = true; f.setBounds({ x, y, width: b.width, height: b.height }); }, 10);
}
function klick(m) { if (m && m.live !== undefined) return sagt(m.live); if (m === 'tippt') return schreiben(true); if (m === 'weg') return schreiben(false); if (m === 'zieh') return zieh(true); if (m === 'los') return zieh(false); if (m === 'weiter') return X.weiter && X.weiter(); if (m === 'stopp') { const a = A; if (a && a.stopp) a.stopp(); if (A === a) ende('Gestoppt.', false); } else if (m === 'zu') { versteckt = true; zu(); } }
module.exports = { weiterBis: n => { if (A && !A.ende && A.plan.length && A.fertig < n) plan(null, n); }, fort, merkblatt: stand9, status: () => ({ text: A ? [A.titel || A.text, A.jetzt].filter(Boolean).join(', ') : 'ein Haus' }), fertig: () => !A || !!A.ende, stopptMit: fn => { if (A) A.stopp = fn; }, haus, stand, live, tippt, warte, merke, hol, hatHaus: () => !!(A && A.haus), pause, init: x => { X = x; }, start, plan, tat, dazu, bild, punkt, wo, frei, ende, zu, klick, zeig: () => { if (!A) return false; versteckt = false; auf(); return true; }, weg: () => { if (!A || !A.offen) return false; versteckt = true; zu(); return true; }, art: () => A ? A.art : '', da: () => !!A, offen: () => !!(A && A.offen), auf: () => A && A.offen ? A.auf : null, fenster: () => f };
