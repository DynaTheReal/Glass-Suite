// Minecraft: Befehle in den Chat setzen. Ohne KI, wenn der Befehl hier steht, damit es sofort geht.
const fs = require('fs'), path = require('path'), W = require('./win32'); let last = 0;
const wait = ms => new Promise(r => setTimeout(r, ms));
// Namen und Schreibweise für die neueste Version (Spielregeln heißen seit 1.21.11 z.B. keep_inventory).
// spreadplayers sucht festen Boden, so landet er nicht im Leeren, in Lava oder auf dem Nether-Dach.
const LIST = [
  [/(?<![\wäöüß])(?:ins?|zum|im) (?:das )?end\b|\bend[- ]?dimension\b/, '/execute in minecraft:the_end run spreadplayers 20 0 0 8 false @s', 'Ab ins End'],
  [/(?<![\wäöüß])(?:in den|in die|innen|ins|in|zum|zur|im) (?:nether|netter|nether\w*|hölle)(?![\wäöüß])|\bnether(?<![\wäöüß])(?=.*(?<![\wäöüß])(?:bring|teleport|tp)(?![\wäöüß]))/, '/execute in minecraft:the_nether run spreadplayers 0 0 0 30 under 120 false @s', 'Ab in den Nether'],
  [/(?<![\wäöüß])(?:oberwelt|overworld|normale welt)(?![\wäöüß])/, '/execute in minecraft:overworld run spreadplayers ~ ~ 0 8 false @s', 'Zurück in die Oberwelt'],
  [/(?<![\wäöüß])(?:kreativ|creativ|creative)\w*\b/, '/gamemode creative', 'Kreativmodus'], [/(?<![\wäöüß])(?:überleben\w*|survival)(?![\wäöüß])/, '/gamemode survival', 'Überlebensmodus'], [/(?<![\wäöüß])(?:zuschauer\w*|spectator|spektator)(?![\wäöüß])/, '/gamemode spectator', 'Zuschauermodus'],
  [/(?<![\wäöüß])(?:inventar behalten|keep ?inventory|inventar nicht verlier\w*)(?![\wäöüß])/, t => '/gamerule keep_inventory ' + (/(?<![\wäöüß])(?:aus|off|ausmach\w*|deaktivier\w*)(?![\wäöüß])/.test(t) ? 'false' : 'true'), 'Inventar behalten'],
  [/\bnachtsicht\b/, '/effect give @s minecraft:night_vision infinite 0 true', 'Nachtsicht'], [/\bheil\w* mich\b|\bmich (?:voll )?heil\w*|\bvolle herzen\b/, '/effect give @s minecraft:instant_health 1 10 true', 'Geheilt'],
  [/(?<![\wäöüß])(?:gewitter|sturm)(?![\wäöüß])/, '/weather thunder', 'Gewitter'], [/(?<![\wäöüß])(?:regen|wetter)(?![\wäöüß]).*(?<![\wäöüß])(?:weg|aus|stopp\w*|gut|schön|klar)(?![\wäöüß])|(?<![\wäöüß])(?:sonne|sonnig|schönes wetter)(?![\wäöüß])/, '/weather clear', 'Schönes Wetter'], [/\bregen\b/, '/weather rain', 'Regen'],
  [/(?<![\wäöüß])(?:tag|morgen|hell)(?![\wäöüß])/, '/time set day', 'Es wird Tag'], [/(?<![\wäöüß])(?:nacht|dunkel)(?![\wäöüß])/, '/time set night', 'Es wird Nacht'],
];
// Horizon ist kein Java, sondern ein eigenes Programm. Es liegt in ...\horizon-launcher\run\...
const ANDERE = /^(?:horizon-launcher|minecraftlauncher|opera|chrome|msedge|firefox|brave|vivaldi|explorer|discord|claude|dynatools|electron|jarvis|code|notepad|obs64|steam|spotify|medal|rewind|applicationframehost)\.exe$/i;
const istHorizon = w => !!w && (/[\\/]horizon-launcher[\\/](?:run|versions)[\\/]/i.test(w.path || '') || !ANDERE.test(w.exe || '') && !/launcher/i.test(w.title || '') && (/^horizon[\w-]*\.exe$/i.test(w.exe || '') || /^horizon(?![\wäöüß])/i.test(w.title || '')));
const istMc = w => !!w && (istHorizon(w) || /^(javaw?|minecraft\.windows)\.exe$/i.test(w.exe) && /minecraft|oneclient|lunar|badlion|feather|horizon|fabric|forge|\d\d?\.\d/i.test(w.title) || /^minecraft\b/i.test(w.title) && !/launcher/i.test(w.title) && !ANDERE.test(w.exe || ''));
const mk = w => ({ ...w, horizon: istHorizon(w) });
const find = () => { try { const f = W.foreground(); if (istMc(f)) return { ...mk(f), front: true }; } catch {} try { const w = W.windows().filter(istMc).sort((a, b) => b.w * b.ht - a.w * a.ht)[0]; return w ? mk(w) : null; } catch { return null; } };
// Was wollte er: nur reinsetzen oder auch abschicken? Das entscheidet sein Satz, nicht die KI.
const CHAT = /\bchat\b[^.?!]*(?<![\wäöüß])(?:offen|auf|geöffnet)(?![\wäöüß])|\boffene[nr]? chat\b/i, PASTE = /(?<![\wäöüß])(?:rein|ein)(?:ge)?(?:past\w*|kopier\w*|schreib\w*|tipp\w*|füg\w*|setz\w*|mach\w*|pack\w*)(?![\wäöüß])|\bpaste\w*\b/i, SEND = /\babschick\w*|\babsend\w*|\bausführ\w*|\bschick\w*\b[^.?!]*\bab\b|\bsende?\w*\b[^.?!]*\bab\b|\benter\b/i, NOT = /(?<![\wäöüß])(?:nicht|ohne|noch nicht)(?![\wäöüß])[^.?!]{0,18}(?<![\wäöüß])(?:abschick|absend|ausführ|enter|senden)|(?<![\wäöüß])(?:schick|send)\w*\b[^.?!]{0,18}\bnicht\b/i;
const wish = t => { const chat = CHAT.test(t), paste = PASTE.test(t); return { chat, send: !NOT.test(t) && (SEND.test(t) || !(chat || paste)) }; };
function plan(text) {
  const t = String(text).toLowerCase(), w = find(), said = /\bminecraft\b/.test(t); if (!w && !said) return null;
  if (w && Date.now() - last < 180e3 && /^(?:(?:und|jetzt|okay|ok|dann|jarvis)[ ,]+)*(?:schick\w*|sende?\w*|enter|drück enter|abschicken|absenden|ausführen)(?: (?:es|ihn|den|das|befehl|command|jetzt|mal|bitte|ab|drücken))*[.!]*$/.test(t)) return { enter: true, show: 'Abgeschickt' };
  // Die vielen Sofort-Befehle: vorne im Spiel reicht der Satz, sonst muss er eindeutig sein
  { const l = require('./mcsofort').sofort(text); if (l && !/(?<![\wäöüß])(?:bau\w*|erkl[äa]r\w*|erz[äa]hl\w*|sag\w*|schreib\w*|frag\w*|merk\w*|erinner\w*|öffne\w*|starte?|spiel\w*|discord|craft\w*|youtube|spotify|musik|timer|video)(?![\wäöüß])/.test(t) && (w && w.front || said || w && l.every(x => x.klar))) { const a = wish(text); return { command: l[0].c, ...(l.length > 1 ? { mehr: l.slice(1).map(x => x.c) } : {}), ...a, show: a.send ? l.map(x => x.show).join(', ') : 'Steht im Chat' }; } }
  const go = /(?<![\wäöüß])(?:bring|teleport\w*|tp|port|beam|schick|mach\w*|stell\w*|setz\w*|gib|geb\w*|änder\w*|wechsel\w*|heil\w*|command|befehl|will)(?![\wäöüß])/.test(t) || PASTE.test(t); if (!go || t.split(' ').length > 45) return null;
  if (/^(?:(?:ey|hey|und|jarvis|digga|bro)[ ,]+)*(?:wie|was|warum|wieso|wo|wann|wer)(?![\wäöüß])/.test(t) && !PASTE.test(t)) return null;
  if (!w || !w.front) if (!said) return null;   // „Mach es hell“ zählt nur, wenn Minecraft vorne ist
  const hits = LIST.filter(([r]) => r.test(t)); if (!hits.length) return null; const h = hits[0]; if (hits.length > 1 && /\bund\b/.test(t)) return null; const a = wish(text); return { command: typeof h[1] === 'function' ? h[1](t) : h[1], ...a, show: a.send ? h[2] : 'Steht im Chat' };
}
function chatKey() { for (const p of [path.join(process.env.APPDATA || '', '.minecraft', 'options.txt')]) try { const m = fs.readFileSync(p, 'utf8').match(/^key_key\.chat:key\.keyboard\.([a-z0-9])$/m); if (m) return m[1]; } catch {} return 't'; }
async function press(k, ms = 30) { W.down(k); await wait(ms); W.up(k); }
async function until(f, ms) { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await wait(20); } return f(); }
// Clipboard retten und wieder zurücklegen (altes und neues Electron)
async function pasteText(text) {
  const { clipboard } = require('electron'); let back = null;
  try { if (clipboard.readImage) { const tx = clipboard.readText(), im = tx ? null : clipboard.readImage(); back = tx ? () => clipboard.writeText(tx) : im && !im.isEmpty() ? () => clipboard.writeImage(im) : null; } else { const l = await clipboard.read(), { ClipboardItem } = require('electron'), it = l[0], ty = it && it.types.filter(x => /^(text\/plain|text\/html|image\/png)$/.test(x)); if (ty && ty.length) { const o = {}; for (const x of ty) o[x] = await it.getType(x); back = () => clipboard.write([new ClipboardItem(o)]); } } } catch {}
  await clipboard.writeText(text); await press('ctrl+a', 25); await wait(25); await press('ctrl+v', 30); await wait(60); if (back) setTimeout(() => { try { Promise.resolve(back()).catch(() => {}); } catch {} }, 500);
}
async function run(a, cx, busy) {
  const w = find(); if (!w) return { fehler: 'Ich finde kein offenes Minecraft' }; const w0 = w.front;
  if (a.enter) { if (!w0) await W.raise(w.h); await press('enter'); last = 0; return 'Abgeschickt'; }
  let c = String(a.command || '').trim().replace(/[\r\n]+/g, ' '); if (!c) return { fehler: 'Der Befehl fehlt' }; if (!c.startsWith('/')) c = '/' + c; if (c.length > 256) return { fehler: 'Der Befehl ist zu lang für den Chat (höchstens 256 Zeichen)' };
  if (!w0) { if (!await W.raise(w.h)) return { fehler: 'Minecraft ließ sich nicht nach vorne holen' }; await wait(250); }
  const world = () => W.mouseCaught(w.h);   // Maus gefangen = er steht in der Welt, kein Menü offen
  if (!a.chat) {
    for (let i = 0; i < 3 && !world(); i++) { await press('esc', 15); await until(world, 260); }   // Inventar oder Pause zu
    if (!world()) return { fehler: 'Du bist gerade in keiner Welt' };
    await press(chatKey()); if (!await until(() => !world(), 700)) return { fehler: 'Der Chat ging nicht auf' }; await wait(50);
  }
  if (w.horizon) { await wait(60); W.type(c); await wait(70); } else await pasteText(c); last = Date.now();
  if (a.send) { if (cx && cx.web) return 'Steht im Chat. Schau kurz drüber, der Befehl kommt aus dem Internet. Dann sag „schick ab“'; await press('enter'); last = 0; if (w.horizon) await until(world, 400); return 'Abgeschickt: ' + c; }
  return 'Steht im Chat: ' + c;
}
// „Nur reinsetzen, nicht abschicken“: Nur dann bleibt der Befehl in seiner eigenen Welt im Chat stehen
const lassen = t => NOT.test(t) || /(?<![\wäöüß])nur (?:rein|ein|in den chat)/i.test(t);
// Mehrere Befehle nacheinander
async function alle(a, cx, busy) { const r = await run(a, cx, busy); if (typeof r !== 'string' || !a.send || !Array.isArray(a.mehr)) return r; for (const c of a.mehr.slice(0, 5)) { await until(() => { const w = find(); return w && W.mouseCaught(w.h); }, 700); const x = await run({ command: c, send: true, fest: true }, cx, busy); if (typeof x !== 'string') return x; } return r; }
module.exports = { alle, lassen, istMc, istHorizon, plan, run, wish, find, LIST };
