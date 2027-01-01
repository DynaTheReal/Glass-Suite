// „Paste den Code rein“: holt den Anmelde-Code aus der neuesten Mail und tippt ihn ins Feld. Ohne KI, deshalb sofort.
// Den Code liefert eine Mail-App in DynaTools, die den Dienst „code“ anbietet. Gibt es keine, läuft alles wie bisher.
const C = '(?:(?:bestätigungs|sicherheits|verifizierungs|anmelde|einmal|login|mail|e-?mail|zugangs)[- ]?)?(?:code|codes|kode|kod|cod|koad|pin)', VOR = '(?:(?:okay|ok|hey|bitte|jarvis|kannst du|könntest du|und|jetzt|mal|digga|bro|so)[ ,.!]+)*';
const TUN = '(?:paste?|pased?|pasted?|past|päst(?:e|et)?|peste?|pest|pays?t|füge?|gib|gibt|tippe?|schreibe?|setze?|hole?|kopiere?|trage?|mache?|packe?|haue?|nimm)', ENDE = '(?:rein|ein|hinein|hier|hier rein|da rein|ins feld|in das feld|aus der (?:e-?)?mail|von der (?:e-?)?mail|aus meiner (?:e-?)?mail|reinpasten|einfügen|eingeben|reinmachen|reinschreiben|eintippen|rein ?pasten)';
const A = new RegExp(`^${VOR}${TUN}(?: (?:mir|bitte|mal|jetzt|schnell|hier|da|kurz|einfach))* (?:den|die|das|meinen|denn|dem|der)? ?${C}(?: (?:bitte|mal|jetzt|schnell|hier|da|kurz|einfach|von der (?:e-?)?mail|aus der (?:e-?)?mail|aus meiner (?:e-?)?mail))* ?(?:${ENDE})?$`), B = new RegExp(`^${VOR}(?:den |die |meinen )?${C}(?: (?:bitte|mal|jetzt|schnell|hier|aus der (?:e-?)?mail))* (?:${ENDE}|paste?n?|einfügen|eingeben)$`), NUR_PASTE = /^(?:paste?|pased?|past|päst|peste?)/;
function passt(t) { const l = String(t || '').toLowerCase().replace(/[.,!?„“"]+/g, ' ').replace(/\s+/g, ' ').trim(); if (l.length > 90) return false; if (B.test(l)) return true; if (!A.test(l)) return false; const r = l.replace(new RegExp('^' + VOR), ''); return NUR_PASTE.test(r) || new RegExp(`(?:^|\\s)${ENDE}$`).test(r); }
const da = () => typeof DYNA !== 'undefined' && DYNA.frag;
// x: { W, noCheat, island, log }
let laeuft = false;
function los(x) {
  if (!da() || laeuft) return laeuft; const p = DYNA.frag('mail', 'code'); if (!p) return false; laeuft = true; const a = Date.now(), v0 = x.W.foreground(), h0 = v0 && v0.h; const t = setTimeout(() => x.island({ text: 'Warte auf die Mail mit dem Code', kind: 'think', ms: 46000 }), 500);
  Promise.resolve(p).then(async r => {
    clearTimeout(t); if (!r || !r.code) return x.island({ text: r && r.fehler || 'Ich habe keinen Code gefunden', kind: 'info', ms: 4200 }); const n = x.noCheat(); if (n) return x.island({ text: 'In diesem Spiel tippe ich nichts', kind: 'info', ms: 3000 });
    const v = x.W.foreground(); if (Date.now() - a > 1500 && h0 && v && v.h !== h0) { x.kopiere(r.code); DYNA.frag('mail', 'kopiert', r.code); return x.island({ text: 'Der Code ist da und kopiert. Klick ins Feld und drück Strg+V', kind: 'done', ms: 5200 }); }
    for (const c of r.code) { x.W.type(c); await new Promise(z => setTimeout(z, 9)); } DYNA.frag('mail', 'eingesetzt', r.code); x.log(`Code eingefügt nach ${Date.now() - a} ms`); x.island({ text: 'Code eingefügt' + (r.von ? ', von ' + String(r.von).slice(0, 28) : ''), kind: 'done', ms: 2200 });
  }).catch(e => { clearTimeout(t); x.log('Code: ' + e.message); x.island({ text: 'Das mit dem Code ging nicht', kind: 'info', ms: 3000 }); }).finally(() => { laeuft = false; });
  return true;
}
module.exports = { passt, los };
