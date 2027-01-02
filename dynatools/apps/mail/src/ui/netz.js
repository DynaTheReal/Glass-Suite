// Anmeldung bei Outlook und die echte Outlook-Seite. Gelesen werden die Mails im Hintergrund, siehe ../netz.js
let wLogin = false, SK = null; const ruh = ms => new Promise(r => setTimeout(r, ms)); M.frag('netz-skripte').then(s => { SK = s; });
const ruf = (c, f) => Promise.race([c.executeJavaScript(f, true), ruh(8000).then(() => { throw Error('Outlook antwortet nicht'); })]);
async function netzSeite(u) {
  let h; try { h = new URL(u); } catch { return; } if (!Wauto) return; const id = W;
  if (/^login\./.test(h.hostname) || /^\/login/.test(h.pathname)) { wLogin = true; $('#web').classList.add('bereit'); return; }
  if (/microsoft-365\/outlook/.test(h.pathname)) { wv.src = S.web; return; } // Werbeseite: gleich weiter zur Anmeldung
  if (!wLogin || !/^\/mail/.test(h.pathname)) return;
  // Angemeldet. Das Fenster verschwindet, die Seite darf unsichtbar fertig werden, sonst gilt die Anmeldung nicht
  wLogin = false; const v = wv; Wende = true; await M.frag('netz-stand', id, 'verbindet', '');
  for (let i = 0; i < 180 && wv === v; i++) { await ruh(250); const r = await ruf(v, SK.LISTE).catch(() => null); if (r && (r.zeilen.length || r.leer || r.liste && i > 40)) break; if (r && r.form && i > 16) { Wende = false; wLogin = true; await M.frag('netz-stand', id, 'anmelden', ''); return; } }
  Wende = false; if (wv && wv === v) { wv.remove(); wv = null; $('#web').classList.remove('bereit'); } webZeig(); await M.frag('netz-neu', id);
}
// Dieselbe Mail auf der echten Outlook-Seite zeigen, zum Antworten und für Anhänge
async function netzAuf(id, kid) {
  const k = konto(kid || String(id).split('|')[0]), x = id ? await M.frag('netz-key', id) : null; W = k.id; Wauto = Wlog = false; ov(''); zeichne(); if (!x || x.fehler || !wv) return; const u = S.webm + SK.NQ[x.q]; try { if (!wv.getURL().startsWith(u) || x.q === 'ein' && /junk|deleted/.test(wv.getURL())) wv.src = u; } catch { wv.src = u; }
  for (let i = 0; i < 60; i++) { await ruh(300); if (await ruf(wv, SK.KLICK + `(${JSON.stringify(x.key)})`).catch(() => false)) return; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a=netzauf],[data-a=netzseite],[data-code]'); if (!b) return; e.stopImmediatePropagation(); if (b.dataset.code) return M.frag('kopier', b.dataset.code).then(() => { b.classList.add('kop'); b.title = 'Kopiert. Nach dem Einfügen verschwindet er'; toast('Code kopiert. Nach dem Einfügen verschwindet er'); }); b.dataset.a === 'netzauf' ? netzAuf(A) : netzAuf('', b.dataset.id); }, true);
// Wird DynaMail gerade angeschaut? Dann schaut der Hintergrund öfter nach
let sichtV = ''; const sicht = () => { const v = !document.hidden + O; if (v !== sichtV) { sichtV = v; M.frag('sicht', !document.hidden, O); } }; document.addEventListener('visibilitychange', sicht); setInterval(sicht, 400); sicht();
// ---------- Einstellungen ----------
function einstell() {
  const z = (k, t, d) => `<button class="ein" data-cfg="${k}" role="switch" aria-checked="${S.cfg[k] !== false}"><span><b>${t}</b><small>${d}</small></span><i></i></button>`;
  ov(`<h2>Einstellungen</h2>${z('hintergrund', 'Im Hintergrund laden', 'Neue Mails sind schon da, wenn du DynaMail öffnest')}${z('melden', 'Mitteilungen', 'Windows zeigt unten rechts an, wenn eine Mail kommt oder rausgeht')}${z('sofort', 'Codes sofort kopieren', 'Kommt eine Mail mit einem Code, liegt er gleich in der Zwischenablage. Mit Strg+V fügst du ihn ein')}${z('codes', 'Codes für Jarvis', 'Sag „Paste den Code rein“, und Jarvis fügt den Code aus deiner neuesten Mail ein')}${z('jarvis', 'Jarvis und Mails', 'Zum Beispiel: „Habe ich neue Mails?“, „Lies mir die letzte Mail vor“ oder „Schreib eine Mail an …“')}<p class="klein">Codes, Ansagen und Vorlesen laufen nur auf diesem PC. Nur wenn Jarvis eine Mail schreiben oder zusammenfassen soll, geht der Text an deine KI. Abgeschickt wird erst, wenn du Ja sagst.</p><div class="un"><button class="b p" data-a="zu">Fertig</button></div>`);
}
document.addEventListener('click', async e => { const b = e.target.closest('[data-cfg],[data-a=einstell]'); if (!b) return; e.stopImmediatePropagation(); if (!b.dataset.cfg) return einstell(); const an = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', an); S.cfg = await M.frag('cfg', { [b.dataset.cfg]: an }); }, true);
