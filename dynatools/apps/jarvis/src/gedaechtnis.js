// Gedächtnis: speichert immer sofort und sortiert danach in Ruhe
const S = require('./store'); let H = { changed() {} };
const CAT = ['regel', 'mag', 'ich']; const clip = (s, n = 240) => String(s).replace(/\s+/g, ' ').trim().slice(0, n);
const cat = t => /(?<![\wäöüß])(wenn ich|immer wenn|sobald|sollst du|soll er|soll jarvis|öffne\w* .*(?<![\wäöüß])(im|in|mit)(?![\wäöüß])|nie(mals)?\b.*(?<![\wäöüß])(öffn|sag|mach)|nenn mich)(?![\wäöüß])/i.test(t) ? 'regel' : /(?<![\wäöüß])(mag|liebe|gern\w*|liebling\w*|hasse|am liebsten|spiele|gucke|schaue|höre)(?![\wäöüß])/i.test(t) ? 'mag' : 'ich';
const LEER = new Set('ich du er sie es mein meine meinen meinem sein seine seinen ein eine einen der die das den dem ist sind bin hat habe hab haben heisst heisse heissen namens name und dass gern gerne mag auch noch ja mit im in von zu nutzer user'.split(' '));
const kern = t => new Set(require('./apps').norm(t).split(' ').filter(w => w.length > 1 && !LEER.has(w)));
// Gleicher Inhalt, nur anders gesagt? „Ich habe einen Hund, Olli“ = „Hat einen Hund namens Olli“
const NEIN = /(?<![\wäöüß])(?:nicht|kein\w*|nie|niemals|hasst?e?|ungern)(?![\wäöüß])/i;
const same = (a, b) => { if (NEIN.test(a) !== NEIN.test(b)) return false; const A = require('./apps'), x = A.norm(a), y = A.norm(b); if (x === y) return true; const p = kern(a), q = kern(b), n = Math.min(p.size, q.size); if (!n) return false; const g = [...p].filter(w => q.has(w)).length; return n > 1 ? g === n : g === 1 && p.size === q.size; };
function add(text, o = {}) { text = clip(text); if (!text) return null; const t = text[0].toUpperCase() + text.slice(1), old = S.facts.find(f => same(f.text, t)), f = old || { id: S.id(), at: Date.now() }; if (old && old.text.length > t.length + 6) { if (o.open) { old.open = o.open; S.save('facts'); } return Object.assign(old, { schon: true }); } Object.assign(f, { text: t, at: Date.now(), cat: CAT.includes(o.cat) ? o.cat : f.cat || cat(t) }); if (o.open) f.open = o.open; if (!old) S.facts.push(f); while (S.facts.length > 200) S.facts.splice(Math.max(0, S.facts.findIndex(x => !x.pin)), 1); S.save('facts'); S.flush('facts'); H.changed(); return f; }
// „Merk dir, dass …“ → der Teil, um den es geht
const MERK = /^(?:(?:ey|hey|okay|ok|und|jarvis|bitte|digga|bro|kannst du|könntest du)[ ,]+)*(?:merke?(?:n)?(?: du)?(?: dir| er sich| es dir)?|vergiss nicht|denk dran|behalt\w*(?: im kopf| dir))(?: bitte| mal| auch| noch| das| jetzt| für immer)*[ ,:]+(?:dass |das )?(.{4,})$/i;
const wish = t => { const m = String(t).trim().match(MERK); return m ? m[1].replace(/[.!]+$/, '').replace(/,? ?(?:merken|okay|ja|bitte)$/i, '').trim() : null; };
// Macht aus dem gesprochenen Satz im Hintergrund saubere Einträge. Klappt das nicht, bleibt der Satz stehen.
async function tidy(f, raw) {
  const r = await require('./ai').chat({ system: 'Du ordnest das Gedächtnis eines Assistenten. Zerleg den Satz des Nutzers in 1 bis 4 kurze, klare Einträge auf Deutsch über IHN in der dritten Person ohne Namen (z.B. "Guckt gerne YouTube", "Bei „Öffne YouTube“ im Browser öffnen"). Nichts dazuerfinden. Antworte NUR mit JSON: {"e":[{"text":"","cat":"regel|mag|ich","app":"","ziel":""}]}. regel = wie der Assistent etwas machen soll. app und ziel nur, wenn er sagt, womit etwas geöffnet werden soll: app = was er sagt (z.B. youtube), ziel = Internetadresse (https://…) oder App-Name.', messages: [{ role: 'user', text: raw }], temp: .1, max: 600, signal: AbortSignal.timeout(15000) });
  const j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)), l = (j.e || []).filter(x => x && typeof x.text === 'string' && x.text.trim().length > 2).slice(0, 4); if (!l.length || !S.facts.includes(f)) return;
  if (S.facts.some(x => x === f && x.text !== f.text)) return; const at = S.facts.indexOf(f); S.facts.splice(at, 1); for (const x of l) add(x.text, { cat: x.cat, open: x.app && x.ziel && x.ziel.length < 200 ? { app: clip(x.app, 40).toLowerCase(), to: clip(x.ziel, 200) } : undefined });
}
function remember(raw) { const f = add(raw); if (!f) return null; tidy(f, raw).catch(e => S.log && S.log('Gedächtnis: ' + e.message)); return f; }
// Hat er gesagt, womit das geöffnet werden soll?
function opener(q) { const A = require('./apps'); for (const f of [...S.facts].reverse()) if (f.open && A.score(q, f.open.app) > .86) return f.open.to; for (const f of [...S.facts].reverse()) { const m = f.text.match(/öffne\w* ([\wäöüß .-]{2,30}?)["“”]?(?:,| (?:soll|im|in|dann|öffne))/i); if (m && /(?<![\wäöüß])(web|browser|internet|webseite|website)(?![\wäöüß])/i.test(f.text) && A.score(q, m[1]) > .86) return 'web'; } return null; }
const facts = () => { const g = c => S.facts.filter(f => (f.cat || cat(f.text)) === c), l = (t, a) => a.length ? t + '\n' + a.map(f => '- ' + f.text).join('\n') + '\n' : ''; return l('SEINE REGELN, halte dich immer daran', g('regel').slice(-25)) + l('DAS MAG ER', g('mag').slice(-20)) + l('ÜBER IHN', g('ich').slice(-20)); };
// Ist das eine Frage? Dann wird nichts gemerkt, sondern geantwortet
const FRAGE = /\?\s*$|^(?:(?:und|ey|hey|jarvis|digga|bro|okay|ok|sag mal|sag)[ ,]+)*(?:hab\w*|bin|ist|sind|war|hat|mag|weißt|kennst|kannst|glaubst|wer|wie|was|wo|wann|warum|wieso|welche\w*|wieviel|rat\w*)(?![\wäöüß])/i;
const frage = t => FRAGE.test(String(t).trim()) && !wish(t);
module.exports = { frage, same, add, remember, wish, opener, facts, cat, init: h => { H = h; } };
