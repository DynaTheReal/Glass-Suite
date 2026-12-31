// „Gib ein …“: Was danach kommt, wird genau so ins Feld getippt, in dem er gerade ist
const w = s => new RegExp('(?<![\\wäöüß])(?:' + s + ')(?![\\wäöüß])', 'i'), VOR = '(?:(?:okay|ok|hey|bitte|jarvis|kannst du|könntest du|und|jetzt|mal|digga|bro)[ ,.!]+)*', FUELL = '(?:(?:bitte|mal|hier|da|dort|jetzt|einfach|das|den text|den satz|folgendes|folgenden text|in das feld|ins feld|in die suche|in die leiste)[ ,]*)*';
const NICHT = /^(?:(?:ein|eine|einen)? ?(?:beispiel|tipp|feedback|rat|witz|hinweis|paar|bisschen|wenig|stück|update|überblick|zusammenfassung|gutes|gute|guten|neues|neuer|neue)(?![\wäöüß]))/i;
const START = new RegExp('^\\s*' + VOR + '(?:' + [
  'gib?t? ' + FUELL + 'ein(?: und (?:zwar|dann(?: auch)?))?(?=[\\s,.:;!]|$)', '(?:tipp|tippe|tippt) ' + FUELL + '(?:ein|rein|hin)(?=[\\s,.:;!]|$)', '(?:schreib|schreibe) ' + FUELL + '(?:rein|hinein|hin)(?=[\\s,.:;!]|$)', '(?:eingeben|eintippen|diktat|diktier(?:e|en)?)(?=[\\s,.:;!]|$)'].join('|') + ')[\\s,.:;!„“"]*(?:(?:und zwar|und dann(?: auch)?|folgendes|den text)[\\s,.:;]+)?', 'i');
const MITTE = new RegExp('^\\s*' + VOR + '(?:gib?t?|tippe?|schreibe?)[ ,]+(?:(?:bitte|mal|jetzt|den text|den satz)[ ,]+)*(.+?)[ ,]+(?:(?:hier|bitte|mal)[ ,]+)*(ein|rein|hinein)[.!?]*$', 'i');
const TIPP = new RegExp('^\\s*' + VOR + '(?:tipp|tippe)[ ,:]+(?!auf |an )(.+)$', 'i');
function plan(roh) {
  let enter = false, s = String(roh).trim(); const ab = f => { s = s.replace(f, () => { enter = true; return ''; }); };
  if (!START.test(s) && !/^\W*(?:\S+ ){0,3}(?:gib|gibt|tipp|tippe|schreib|schreibe)(?![\wäöüß])/i.test(s)) return null;
  ab(/[\s,.]*(?:und )?(?:dann )?(?:(?:drück\w*|klick\w*)(?: auf)?|mit) (?:die )?(?:enter|eingabe)(?:-?taste)?[.!]*$/i); if (!enter) ab(/[\s,.]*und (?:dann )?(?:schick\w*|send\w*|such\w*)(?: (?:es|das|sie|danach))?(?: ab)?[.!]*$/i);
  let t = null, m; if ((m = s.match(START))) { t = s.slice(m[0].length); if (/^\s*(?:gib?t?) ein /i.test(s) && NICHT.test(t)) return null; } else if ((m = s.match(MITTE))) { t = m[1]; if (/^(?:mir|uns|ihm|ihr)(?![\wäöüß])/i.test(t) || /^schreib/i.test(s.replace(new RegExp('^' + VOR, 'i'), '')) && m[2].toLowerCase() === 'ein') return null; if (/^(?:das|es|den text|den satz|folgendes)$/i.test(t)) t = ''; } else if ((m = s.match(TIPP))) t = m[1]; if (t == null) return null;
  t = t.replace(/^[„“"\s]+|[„“"\s]+$/g, '').replace(/[ ,.]*(?<![\wäöüß])(?:neue zeile|neuer absatz|nächste zeile)(?![\wäöüß])[ ,.]*/gi, '\n'); if (!/[a-zäöüß0-9]/i.test(t)) return { text: '', enter };
  if (!/[.!?].*\s\S/.test(t.slice(0, -1))) t = t.replace(/\.$/, ''); if (t.split(/\s+/).length > 2) t = t[0].toUpperCase() + t.slice(1); return { text: t.slice(0, 4000), enter };
}
module.exports = { plan };
