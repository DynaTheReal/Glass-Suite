const $ = s => document.querySelector(s); let S = null, sig = '';
const h = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, v] of Object.entries(p)) if (v !== false && v != null) a === 'class' ? e.className = v : a.startsWith('on') ? e[a] = v : e.setAttribute(a, v); e.append(...k.filter(x => x != null && x !== false)); return e; };
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = d; return s; };
const I = { warn: '<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.3v.1"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>', two: '<rect x="3" y="7" width="12" height="12" rx="3"/><path d="M9 4h9a3 3 0 013 3v9"/>' };
const tg = (on, f, l) => h('button', { class: 'tg', role: 'switch', 'aria-checked': String(!!on), 'aria-label': l, onclick: f });
const row = (t, s, ...c) => h('div', { class: 'r' }, h('div', {}, h('b', {}, t), h('small', {}, s)), ...c);

function rail() {
  $('#nav').replaceChildren(...S.apps.map(a => h('button', { class: 'app' + (S.cur === a.id ? ' sel' : '') + (a.on ? '' : ' off') + (a.need ? ' warn' : '') + (a.busy || S.working === a.id ? ' load' : ''), title: a.name + (a.on ? '' : ' (aus)'), 'aria-label': a.name, onclick: () => dt.do('open', a.id) },
    h('span', { class: 'ic' }, h('img', { src: a.icon, alt: '' }), a.need ? h('i', { class: 'dot' }, '!') : null))));
  $('#set').classList.toggle('sel', S.cur === 'settings'); const n = (S.post || []).filter(x => x.neu).length, ic = $('#set .ic'), d = ic.querySelector('.dot'); if (d) d.remove(); if (n) ic.append(h('i', { class: 'dot nb' }, String(Math.min(n, 99))));
}
const opt = (a, c, cls, i, t, s) => h('button', { class: 'o ' + cls, onclick: () => dt.do('decide', a.id, c) }, svg(I[i]), h('span', {}, h('b', {}, t), h('small', {}, s)));
function appPage(a) {
  if (a.busy) return h('div', { class: 'mid' }, h('div', { class: 'glass start' }, h('div', { class: 'spin' }), h('h1', {}, a.busy === 'uninstall' ? 'Alte App wird entfernt' : a.name + ' zieht um'), h('p', {}, 'Einen Moment. Deine Daten bleiben.')));
  if (a.need) return h('div', { class: 'mid' }, h('div', { class: 'glass act' }, h('div', { class: 'tag' }, svg(I.warn), 'Action required'),
    h('div', { class: 'top' }, h('img', { src: a.icon, alt: '' }), h('div', {}, h('h1', {}, a.name + ' is installed twice'), h('p', {}, 'Die einzelne App ist noch auf deinem PC. ' + a.twice))),
    h('div', { class: 'opts' }, opt(a, 'uninstall', 'best', 'trash', 'Uninstall old app', 'Empfohlen. ' + a.name + ' läuft dann nur noch hier, deine Daten bleiben.'),
      opt(a, 'deactivate', '', 'pause', 'Deactivate old app', 'Bleibt installiert, ist aber aus. Du kannst sie jederzeit wieder einschalten.'),
      opt(a, 'both', 'red', 'two', 'Keep both (not recommended)', a.twice))));
  if (a.on) return h('div', { class: 'mid' }, a.ready ? null : h('div', { class: 'spin' }));
  return h('div', { class: 'mid' }, h('div', { class: 'glass start' }, h('img', { src: a.icon, alt: '' }), h('h1', {}, a.name), h('p', {}, a.desc), a.error ? h('p', { class: 'err' }, a.error) : null, h('button', { class: 'b pri', onclick: () => dt.do('on', a.id) }, 'Aktivieren')));
}
// ---------- Erste Einrichtung ----------
let step = 0, picked = null;
function welcome() {
  if (!picked) picked = new Set(S.from ? [S.from] : []);
  if (!step) return h('div', { class: 'wel' }, h('div', { class: 'halo' }, h('img', { src: 'img/dyna.png', alt: '' })), h('h1', {}, 'Willkommen bei DynaTools'), h('p', {}, 'Alle deine Apps an einem Ort. In einer Minute bist du fertig.'), h('button', { class: 'b pri', onclick: () => { step = 1; paint(); } }, "Los geht's"));
  const go = h('button', { class: 'b pri', onclick: () => dt.do('setup', [...picked]) }), upd = () => { const n = S.apps.filter(a => picked.has(a.id)), f = n.find(a => a.id === S.from) || n[0]; go.disabled = !f; go.textContent = f ? f.name + ' einrichten' : 'Such dir eine App aus'; };
  const l = [...S.apps].sort((a, b) => (b.id === S.from) - (a.id === S.from)).map(a => { const t = h('span', { class: 'tg', 'aria-checked': String(picked.has(a.id)) }), c = h('button', { class: 'pick', role: 'switch', 'aria-checked': String(picked.has(a.id)), onclick: () => { picked.has(a.id) ? picked.delete(a.id) : picked.add(a.id); const o = String(picked.has(a.id)); c.setAttribute('aria-checked', o); t.setAttribute('aria-checked', o); upd(); } }, h('img', { src: a.icon, alt: '' }), h('span', {}, h('b', {}, a.name), h('small', {}, a.desc)), t); return c; });
  upd(); return h('div', { class: 'wel two' }, h('h1', {}, 'Was willst du benutzen?'), h('p', {}, 'Die anderen kannst du später jederzeit einschalten.'), h('div', { class: 'picks' }, ...l), go);
}
const paint = () => $('#main').replaceChildren(welcome());
const GT = { blau: '47,123,255', lila: '138,61,255', pink: '235,45,120', mint: '0,165,130', sunset: '255,106,61', aqua: '0,160,214', graphit: '90,102,125' };
function design() {
  const T = S.theme, d = (k, n, s, c, st) => h('button', { class: 'd', 'aria-pressed': String(T.design === k), onclick: () => dt.do('theme', 'design', k) }, h('span', { class: 'pv ' + c, style: st || null }, h('i'), h('u'), h('s')), h('b', {}, n), h('small', {}, s));
  return h('div', { class: 'glass card' }, h('div', { class: 'ds' }, d('black', 'Schwarz', 'Standard, mit Partikeln', 'black'), d('claude', 'Minimalistic', 'Ruhiges Dunkelgrau', 'claude'), d('glass', 'Liquid Glass', 'Glas mit deiner Farbe', 'glass2', `--g:${GT[T.tint]};--gb:${S.light ? '#eef3fb' : '#0a0d16'}`), ...S.extra.map(x => d(x.id, x.name, x.text, 'x', `--pb:var(--bg-${x.id});--g:${x.rgb}`))),
    T.design === 'glass' ? row('Farbe', 'Gilt für alle Apps', h('div', { class: 'tints', style: 'flex:none' }, ...Object.entries(GT).map(([k, c]) => h('button', { class: 'tint', 'aria-pressed': String(T.tint === k), 'aria-label': k, title: k[0].toUpperCase() + k.slice(1), style: `background:rgb(${c})`, onclick: () => dt.do('theme', 'tint', k) })))) : null,
    T.design === 'glass' ? row('Helligkeit', 'Gilt für alle Apps', h('div', { class: 'seg', style: 'flex:none' }, ...[['Hell', true], ['Dunkel', false]].map(([n, v]) => h('button', { 'aria-pressed': String(S.light === v), onclick: () => dt.do('theme', 'light', v) }, n)))) : null);
}
// ---------- Feedback ----------
// Das Feld bleibt immer dasselbe Element, damit beim Neuzeichnen kein Text verloren geht
let fb = null; const merk = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch { return ''; } };
function feedback() {
  if (fb) return fb; const t = h('textarea', { rows: '5', maxlength: '20000', 'aria-label': 'Dein Feedback', placeholder: 'Was geht nicht, oder was fehlt dir? Fehlertexte kannst du hier einfach reinkopieren.' }), n = h('input', { maxlength: '40', 'aria-label': 'Dein Name', placeholder: 'Dein Name' }), m = h('small', { role: 'status' }), s = h('button', { class: 'b pri sm' }, 'Abschicken');
  t.value = merk('fb-text'); n.value = merk('fb-name'); t.oninput = () => { merk('fb-text', t.value); m.textContent = ''; }; n.oninput = () => merk('fb-name', n.value); t.onblur = n.onblur = () => setTimeout(() => { if (!fb.contains(document.activeElement)) { sig = ''; draw(S); } }, 150);
  s.onclick = async () => { s.disabled = true; m.textContent = 'Wird geschickt …'; const r = await dt.feedback(t.value, n.value).catch(() => null); s.disabled = false; if (!r || r.fehler) { m.textContent = r ? r.fehler : 'Das hat nicht geklappt'; return; } t.value = ''; merk('fb-text', ''); m.textContent = r.spaeter ? 'Gespeichert. Gerade keine Verbindung, es geht später von allein raus.' : 'Abgeschickt, danke!'; };
  const p = h('button', { class: 'b sm', onclick: async () => { const l = await dt.protokoll(); if (!l) { m.textContent = 'Es gibt noch kein Protokoll von Jarvis'; return; } t.value = (t.value.trim() + '\n\n--- Protokoll von Jarvis ---\n' + l).trim(); merk('fb-text', t.value); m.textContent = 'Eingefügt. Darin steht auch, was du zuletzt zu Jarvis gesagt hast. Lösch raus, was keiner sehen soll.'; } }, 'Jarvis-Protokoll einfügen');
  return fb = h('div', { class: 'glass card fb' }, h('b', {}, 'Feedback'), h('small', {}, 'Geht direkt an DynaTheReal. Nur er kann es lesen. Deine App-Versionen werden mitgeschickt.'), t, h('div', { class: 'fbz' }, n, p, s), m);
}
let offen = null; function postfach() {
  const l = S.post; if (!l) return null; const kopf = x => (x.name || 'Ohne Namen') + ', ' + new Date(x.at).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), alles = x => 'Feedback von ' + kopf(x) + '\n' + x.info + '\n\n' + x.text;
  return h('div', { class: 'glass card' }, row('Dein Postfach', l.length ? l.filter(x => x.neu).length + ' neu, ' + l.length + ' insgesamt' : 'Noch kein Feedback da', h('button', { class: 'b sm', onclick: () => dt.do('fb-holen') }, 'Nachsehen'), l.some(x => x.neu) ? h('button', { class: 'b sm', onclick: () => dt.do('fb-gelesen') }, 'Alle gelesen') : null, l.length ? h('button', { class: 'b sm', onclick: () => dt.do('fb-kopie', l.slice(0, 15).map(alles).join('\n\n==========\n\n')) }, 'Alles kopieren') : null),
    ...l.slice(0, 30).map(x => h('div', { class: 'fbn' + (x.neu ? ' neu' : '') }, h('div', { class: 'fbk' }, h('b', {}, kopf(x)), h('button', { class: 'b sm', onclick: () => dt.do('fb-kopie', alles(x)) }, 'Kopieren'), h('button', { class: 'b sm', onclick: () => dt.do('fb-weg', x.id) }, 'Löschen')), h('small', {}, x.info), h('pre', {}, offen === x.id || x.text.length < 400 ? x.text : x.text.slice(0, 400) + ' …'), x.text.length >= 400 ? h('button', { class: 'b sm', onclick: () => { offen = offen === x.id ? null : x.id; sig = ''; draw(S); } }, offen === x.id ? 'Weniger' : 'Alles zeigen') : null)));
}
function settings() {
  const olds = S.apps.filter(a => a.old && ['deactivate', 'both', 'back'].includes(a.choice));
  return h('div', { class: 'set' }, h('h1', {}, 'Einstellungen'), design(),
    h('div', { class: 'glass card' }, ...S.apps.map(a => { const r = row(a.name, a.error || 'Version ' + a.version, a.need ? h('button', { class: 'b sm', onclick: () => dt.do('open', a.id) }, 'Action required') : tg(a.on, () => dt.do(a.on ? 'off' : 'on', a.id), a.name + ' an oder aus')); r.prepend(h('img', { src: a.icon, alt: '' })); return r; })),
    olds.length ? h('div', { class: 'glass card' }, ...olds.map(a => row('Alte ' + a.name + '-App', a.choice === 'deactivate' ? 'Installiert, aber ausgeschaltet' : a.choice === 'both' ? 'Läuft zusätzlich, das macht alles doppelt' : 'Eingeschaltet, dafür ist ' + a.name + ' hier aus',
      a.choice === 'deactivate' ? h('button', { class: 'b sm', onclick: () => dt.do('decide', a.id, 'back') }, 'Wieder einschalten') : h('button', { class: 'b sm', onclick: () => dt.do('decide', a.id, 'deactivate') }, 'Ausschalten'), h('button', { class: 'b sm', onclick: () => dt.do('decide', a.id, 'uninstall') }, 'Deinstallieren')))) : null,
    h('div', { class: 'glass card' }, row('Updates', S.working ? 'Update wird geladen …' : S.waiting ? 'Update ist da und kommt, sobald du die App gerade nicht brauchst' : S.checking ? 'Sucht …' : S.checkErr ? 'Hat nicht geklappt: ' + S.checkErr : S.da.length ? 'Neu: ' + S.da.join(', ') : 'Alles aktuell' + (S.geprueft ? ', geprüft um ' + new Date(S.geprueft).toLocaleTimeString('de-DE') : '') + (S.upd ? '. Zuletzt neu: ' + S.upd.n + ' ' + S.upd.v + ' am ' + new Date(S.upd.t).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''), h('button', { class: 'b sm', onclick: () => dt.do(S.waiting || S.neustart ? 'sofort' : 'check') }, S.waiting || S.neustart ? 'Jetzt installieren' : S.da.length ? 'Jetzt laden' : 'Jetzt suchen')),
      row('Automatische Updates', S.autoUpd ? 'Kommen von allein über GitHub, auch im Hintergrund, sobald du kurz Pause machst' : 'Aus. Neues kommt nur, wenn du auf den Knopf drückst', tg(S.autoUpd, () => dt.do('autoupd'), 'Automatische Updates')),
      S.gu ? row('GlassUpdate', S.gu === 'off' ? 'Ausgeschaltet, weil DynaTools jetzt selbst nach Updates sucht' : 'Läuft zusätzlich beim PC-Start', h('button', { class: 'b sm', onclick: () => dt.do('gu') }, S.gu === 'off' ? 'Wieder einschalten' : 'Ausschalten')) : null,
      S.needBase ? row('Neues DynaTools-Setup', S.autoUpd ? 'Wird im Hintergrund geladen und kommt von allein, wenn du kurz weg bist' : 'Für das nächste Update brauchst du einmal das neue Setup', h('button', { class: 'b sm', onclick: () => dt.do('page') }, 'Selbst laden')) : null,
      row('Mit Windows starten', 'Startet unsichtbar im Hintergrund', tg(S.autostart, () => dt.do('autostart'), 'Mit Windows starten')), row('DynaTools', 'Version ' + S.version)), postfach(), feedback());
}
function draw(s) {
  S = s; const T = s.theme, de = document.documentElement, k0 = ['black', 'claude'].includes(T.design) || (T.design === 'glass' && T.light) ? T.design : 'dglass', ds = ['black', 'claude', 'glass'].includes(T.design) ? '' : T.design;
  if (de.dataset.dt !== k0 || (de.dataset.ds || '') !== ds || de.dataset.dtint !== T.tint) { de.dataset.dt = k0; if (ds) de.dataset.ds = ds; else delete de.dataset.ds; de.dataset.dtint = T.tint; readLook(); }
  const was = document.body.classList.contains('first'); document.body.classList.toggle('first', !!s.setup); if (s.setup) { rail(); anim(s.focus && T.design !== 'claude'); const k = 'first' + s.apps.map(a => a.id) + s.from; if (k !== sig) { sig = k; if (s.from && picked && !picked.has(s.from)) picked.add(s.from); paint(); } return; } if (was) sig = '';
  rail(); anim(s.focus && T.design !== 'claude'); const a = s.apps.find(x => x.id === s.cur), k = JSON.stringify([s.cur, a || { ...s, focus: 0, max: 0, cur: 0 }]);
  if (k === sig || !a && fb && fb.isConnected && fb.contains(document.activeElement)) return; sig = k; const y = $('#main').scrollTop; $('#main').replaceChildren(a ? appPage(a) : settings()); $('#main').scrollTop = y;
}
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => dt.do(b.dataset.w)); $('#set').onclick = () => dt.do('open', 'settings');
// Partikel nur, solange das Fenster vorne ist (kostet beim Zocken nichts)
let fx = null; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const anim = on => { if (on && !fx && !calm) fx = Particles($('#p')); else if (!on && fx) { fx.stop(); fx = null; } };
dt.on(draw); dt.state().then(draw);
