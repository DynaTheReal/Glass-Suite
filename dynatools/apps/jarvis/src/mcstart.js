// Bringt Minecraft dahin, wo gebaut werden kann: startet es über seine Taskleiste, wartet, bis es da ist, und schaut, ob er schon in einer Welt steht.
const fs = require('fs'), path = require('path'), W = require('./win32'), Mc = require('./minecraft'), We = require('./welt'), Apps = require('./apps'); let H = null, S = null;
const wait = ms => new Promise(r => setTimeout(r, ms)), APP = () => process.env.APPDATA || '', HZ = () => process.env.JARVIS_HORIZON || path.join(APP(), 'horizon'), HLOG = () => process.env.JARVIS_HLOG || path.join(APP(), 'horizon-launcher', 'logs', 'launcher.log');
const gr = f => { try { return fs.statSync(f).size; } catch { return 0; } }, ab = (f, n) => { try { const b = fs.readFileSync(f); return b.subarray(b.length < n ? 0 : n).toString('utf8'); } catch { return ''; } };
// Womit startet er Minecraft? Was er sagt, dann worüber gerade geredet wurde, dann das zuletzt Benutzte. Verknüpfungen, die das Spiel direkt starten, gehen vor.
const LAUNCH = [['horizon', /(?<![\wäöüß])(?:horizon\w*|horizont\w*|reizern|horizen|horizons)(?![\wäöüß])/i], ['oneclient', /(?<![\wäöüß])(?:one ?client|wan ?client|1 ?client)(?![\wäöüß])/i], ['prism launcher', /(?<![\wäöüß])prism\w*(?![\wäöüß])/i], ['lunar client', /(?<![\wäöüß])lunar\w*(?![\wäöüß])/i], ['feather launcher', /(?<![\wäöüß])feather\w*(?![\wäöüß])/i]];
const genannt = t => (LAUNCH.find(l => l[1].test(String(t || ''))) || [])[0] || ''; let zuletzt = { n: '', t: 0 };
const merke = t => { const n = genannt(t); if (n) zuletzt = { n, t: Date.now() }; return n; };
function starter(text) {
  const n = genannt(text) || (Date.now() - zuletzt.t < 45 * 60e3 ? zuletzt.n : '') || S.cfg.mcMit || ''; const l = Apps.alle().filter(a => /horizon|oneclient|prism launcher|lunar client|feather launcher|modrinth app/i.test(a.name)), rang = a => (n && a.name.toLowerCase().includes(n.split(' ')[0]) ? 100 : 0) + (a.leiste ? 20 : 0) + (/\(.+\)$/.test(a.name) ? 15 : 0) + (/horizon/i.test(a.name) ? 3 : 0) + (/oneclient/i.test(a.name) ? 2 : 0) - (/^horizon launcher$/i.test(a.name) ? 12 : 0);
  return l.sort((a, b) => rang(b) - rang(a))[0] || Apps.alle().find(a => /^minecraft launcher$/i.test(a.name)) || null;
}
const launcherVon = a => /horizon/i.test(a.name) ? Apps.alle().find(x => /^horizon launcher$/i.test(x.name)) : null;
// Steht er in einer Welt? Offene Menüs gehen dabei zu
async function drin(m) { if (!m.front && !await W.raise(m.h)) return false; if (!m.front) await wait(300); for (let i = 0; i < 4; i++) { if (W.mouseCaught(m.h)) return true; if (i < 3) { W.keys('esc'); await wait(330); } } return false; }
function welten(m) {
  const g = m && m.horizon ? HZ() : ''; if (!g) return []; return We.ls(path.join(g, 'saves')).map(n => { const d = path.join(g, 'saves', n), t = Math.max(We.mt(path.join(d, 'level.dat')), We.mt(path.join(d, 'session.lock'))); let a = {}; try { a = We.lade(path.join(d, 'level.dat')).Data || {}; } catch {} return { ordner: n, name: a.LevelName || n, t: +a.LastPlayed || t, kreativ: a.GameType === 1, cheats: a.allowCommands === 1 || a.allowCommands === true || a.allow_commands === 1 }; }).filter(w => w.t).sort((a, b) => b.t - a.t);
}
// Startet, wenn nötig, und sagt Claude genau, wie es steht
async function bereit(cx, text) {
  merke(text); const weg = () => { if (cx.signal && cx.signal.aborted) throw Error('abgebrochen'); }; let m = Mc.find(), neu = false;
  if (!m) {
    const a = starter(text); if (!a) return { stand: 'Minecraft läuft nicht, und ich finde keinen Launcher. Such ihn mit bildschirm in der Taskleiste und starte ihn.' };
    H.step(`Starte ${a.name.replace(/ ?\((.+)\)$/, '')}`); S.log('Minecraft: starte ' + a.name + (a.leiste ? ' (Taskleiste)' : '')); const l0 = gr(HLOG()), hz = /horizon/i.test(a.name), direkt = a.leiste && /\(.+\)$/.test(a.name) || /\(.+\)$/.test(a.name); await H.launch(a.target); neu = true; let kaputt = '';
    for (let i = 0; i < (direkt ? 100 : 24) && !m; i++) { await wait(500); weg(); m = Mc.find(); if (!m && hz && i > 2) { const t = ab(HLOG(), l0); if (/CLI play: failed/i.test(t)) { kaputt = (t.match(/ERROR [^\n]*?: (failed[^\n]*)/) || [])[1] || 'fehlgeschlagen'; break; } } }
    if (!m) { const L = launcherVon(a) || a; S.log('Minecraft: ' + (kaputt ? 'Direktstart ' + kaputt : 'kein Spielfenster nach dem Start')); if (kaputt && L !== a) { H.step('Horizon muss erst vorbereitet werden'); await H.launch(L.target); await wait(3500); } return { launcher: true, stand: `Minecraft läuft noch nicht. ${kaputt ? 'Der Direktstart ging nicht, weil Horizon nach einem Update erst neu vorbereitet werden muss.' : ''} Offen ist der Launcher „${L.name}“. Ruf bildschirm mit fenster „${L.name.replace(/ ?\(.+\)$/, '')}“ auf, drück dort auf Play, Spielen, Update oder Vorbereiten und warte mit warten, bis das Spiel wirklich da ist (das kann einige Minuten dauern, bleib dran).` }; }
    H.step('Warte, bis Minecraft geladen ist'); const lg = path.join(HZ(), 'logs', 'latest.log'); for (let i = 0; i < 80; i++) { weg(); if (m.horizon ? /first frame after|audio output/i.test(ab(lg, 0)) && Date.now() - We.mt(lg) < 60e3 : i > 12) break; await wait(500); } await wait(1500); m = Mc.find() || m;
  }
  S.cfg.mcMit = m.horizon ? 'horizon' : S.cfg.mcMit || ''; const name = m.horizon ? 'Horizon (ein eigenes Minecraft, sieht fast gleich aus)' : 'Minecraft Java'; if (!neu && await drin(m)) { const f = await require('./bau').finde(m); return f.server ? { server: true, stand: '' } : { drin: true, m, stand: `${name} läuft, und er steht schon in seiner eigenen Welt. Leg sofort los.` }; }
  const l = welten(m), gut = l.find(w => w.cheats), n = gut || null; H.step('Gehe in eine Welt');
  return { m, stand: `${name} läuft, ist aber noch im Hauptmenü. Geh selbst mit bildschirm und klick in eine Einzelspieler-Welt (Singleplayer / Einzelspieler). ${n ? `Nimm die Welt „${n.name}“, dort sind Befehle erlaubt${n.kreativ ? ' und es ist Kreativ' : ''}.` : 'Nimm die oberste Welt.'} Gibt es keine Welt oder sind dort Befehle aus: Neue Welt erstellen, Spielmodus Kreativ, Befehle erlauben an. Ändere und lösche keine anderen Welten. Warte, bis er drin steht, dann bau.` };
}
// Nur „Öffne Horizon“: Startet es nach einem Update nicht direkt, drückt Jarvis im Launcher selbst auf Play
function wache(a) { if (!/horizon/i.test(a.name)) return; const l0 = gr(HLOG()); (async () => { for (let i = 0; i < 24; i++) { await wait(500); if (Mc.find()) return; if (i > 1 && /CLI play: failed/i.test(ab(HLOG(), l0))) { const L = launcherVon(a); S.log('Horizon: Direktstart ging nicht, nehme den Launcher'); if (!L) return; await H.launch(L.target); await wait(3500); return H.auftrag('Steuere meinen PC: Bring im Fenster „Horizon Launcher“ Horizon zum Laufen. Drück dort auf Play, Spielen, Update oder Vorbereiten und bleib mit warten dran, bis das Spiel offen ist.'); } } })().catch(e => S.log('Horizon: ' + e.message)); }
module.exports = { wache, init: (h, s) => { H = h; S = s; }, bereit, starter, genannt, merke, drin, welten, HZ };
