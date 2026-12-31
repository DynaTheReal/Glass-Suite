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
    if (!m) { const L = launcherVon(a) || a; S.log('Minecraft: ' + (kaputt ? 'Direktstart ' + kaputt : 'kein Spielfenster nach dem Start')); if (kaputt && L !== a) { H.step('Horizon muss erst vorbereitet werden'); await H.launch(L.target); await wait(3500); } return { launcher: true, stand: `Minecraft läuft noch nicht. ${kaputt ? 'Der Direktstart ging nicht, weil Horizon nach einem Update erst neu vorbereitet werden muss.' : ''} Offen ist der Launcher „${L.name}“. Ruf bildschirm mit fenster „${L.name.replace(/ ?\(.+\)$/, '')}“ auf, klick dort auf Play, Spielen, Update oder „Vorbereiten & spielen“ und ruf SOFORT danach spiel_warten auf. Das meldet sich in dem Moment, in dem das Spiel offen ist. Nie mit warten oder ablauf überbrücken.` }; }
    H.step('Warte, bis Minecraft geladen ist'); const lg = path.join(HZ(), 'logs', 'latest.log'); for (let i = 0; i < 80; i++) { weg(); if (m.horizon ? /first frame after|audio output/i.test(ab(lg, 0)) && Date.now() - We.mt(lg) < 60e3 : i > 12) break; await wait(500); } await wait(1500); m = Mc.find() || m;
  }
  S.cfg.mcMit = m.horizon ? 'horizon' : S.cfg.mcMit || ''; const name = m.horizon ? 'Horizon (ein eigenes Minecraft, sieht fast gleich aus)' : 'Minecraft Java'; if (!neu && await drin(m)) { const f = await require('./bau').finde(m); return f.server ? { server: true, stand: '' } : { drin: true, m, stand: `${name} läuft, und er steht schon in seiner eigenen Welt. Leg sofort los.` }; }
  H.step('Gehe in eine Welt'); return insMenue(m);
}
function insMenue(m) {
  const l = welten(m), n = l.find(w => w.cheats) || null, name = m.horizon ? 'Horizon (ein eigenes Minecraft, sieht fast gleich aus)' : 'Minecraft Java';
  return { m, stand: `${name} läuft, ist aber noch im Hauptmenü. Geh selbst mit bildschirm und klick in eine Einzelspieler-Welt (Singleplayer / Einzelspieler). ${n ? `Nimm die Welt „${n.name}“, dort sind Befehle erlaubt${n.kreativ ? ' und es ist Kreativ' : ''}.` : 'Nimm die oberste Welt.'} Gibt es keine Welt oder sind dort Befehle aus: Neue Welt erstellen, Spielmodus Kreativ, Befehle erlauben an. Ändere und lösche keine anderen Welten. Gleich nach dem Doppelklick auf die Welt: spiel_warten mit welt=true. Sobald er drin steht, bau sofort, ohne ihn zu fragen.` };
}
// Wartet genau so lange, bis das Spiel da ist oder er in der Welt steht. Kostet kein Claude-Limit.
async function warte(sig, welt) {
  const t0 = Date.now(), max = welt ? 120e3 : 9 * 60e3, lg = path.join(HZ(), 'logs', 'latest.log'); let m = null, gut = 0; H.step(welt ? 'Warte, bis die Welt geladen ist' : 'Warte, bis Minecraft offen ist');
  while (Date.now() - t0 < max) { if (sig && sig.aborted) throw Error('Er hat Stopp gesagt'); m = Mc.find();
    if (m && welt) { if (!m.front) await W.raise(m.h); if (W.mouseCaught(m.h)) { if (++gut > 1) { S.log(`Minecraft: in der Welt nach ${((Date.now() - t0) / 1000).toFixed(1)} s`); return 'Er steht jetzt in der Welt. Leg sofort los.'; } } else gut = 0; if (!m.horizon && Date.now() - t0 > 40e3 && await drin(m)) return 'Er steht jetzt in der Welt. Leg sofort los.'; }
    else if (m && (!m.horizon || /first frame after/i.test(ab(lg, 0)) && Date.now() - We.mt(lg) < 10 * 60e3)) { await wait(700); if (!m.front) await W.raise(m.h); S.log(`Minecraft: offen nach ${((Date.now() - t0) / 1000).toFixed(1)} s`); return 'Das Spiel ist offen. ' + insMenue(Mc.find() || m).stand; }
    await wait(250); }
  return welt ? 'Nach 2 Minuten steht er noch in keiner Welt. Schau mit bildschirm nach, was los ist.' : 'Das Spiel ist nach 9 Minuten noch nicht offen. Schau mit bildschirm nach, was im Launcher steht.';
}
// Nur „Öffne Horizon“: Startet es nach einem Update nicht direkt, drückt Jarvis im Launcher selbst auf Play. Arbeitet schon jemand, erfährt der es sofort.
async function los(a, arbeitet) {
  const hz = /^horizon \(/i.test(a.name), l0 = gr(HLOG()); await H.launch(a.target); if (!hz) return ''; if (!arbeitet) { wache(a, l0); return ''; }
  for (let i = 0; i < 9; i++) { await wait(400); if (Mc.find()) return ''; if (/CLI play: failed/i.test(ab(HLOG(), l0))) { const L = launcherVon(a); if (L) await H.launch(L.target); return 'Der Direktstart ging nicht, Horizon muss nach einem Update erst vorbereitet werden. Ich habe den „Horizon Launcher“ geöffnet: Klick dort auf „Vorbereiten & spielen“ und ruf sofort danach spiel_warten auf. Danach machst du mit seinem Auftrag weiter.'; } } return '';
}
function wache(a, l0) { (async () => { for (let i = 0; i < 24; i++) { await wait(500); if (Mc.find()) return; if (i > 1 && /CLI play: failed/i.test(ab(HLOG(), l0))) { const L = launcherVon(a); S.log('Horizon: Direktstart ging nicht, nehme den Launcher'); if (!L) return; await H.launch(L.target); await wait(3500); return H.auftrag('Steuere meinen PC: Bring im Fenster „Horizon Launcher“ Horizon zum Laufen. Klick dort auf Play, Spielen, Update oder „Vorbereiten & spielen“ und ruf sofort danach spiel_warten auf. Ist das Spiel offen, bist du fertig.'); } } })().catch(e => S.log('Horizon: ' + e.message)); }
module.exports = { warte, los, wache, init: (h, s) => { H = h; S = s; }, bereit, starter, genannt, merke, drin, welten, HZ };
