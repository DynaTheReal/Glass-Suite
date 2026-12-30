const $ = s => document.querySelector(s); let S = null, sig = '';
const h = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, v] of Object.entries(p)) if (v !== false && v != null) a === 'class' ? e.className = v : a.startsWith('on') ? e[a] = v : e.setAttribute(a, v); e.append(...k.filter(x => x != null && x !== false)); return e; };
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = d; return s; };
const I = { warn: '<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.3v.1"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>', two: '<rect x="3" y="7" width="12" height="12" rx="3"/><path d="M9 4h9a3 3 0 013 3v9"/>' };
const tg = (on, f, l) => h('button', { class: 'tg', role: 'switch', 'aria-checked': String(!!on), 'aria-label': l, onclick: f });
const row = (t, s, ...c) => h('div', { class: 'r' }, h('div', {}, h('b', {}, t), h('small', {}, s)), ...c);

function rail() {
  $('#nav').replaceChildren(...S.apps.map(a => h('button', { class: 'app' + (S.cur === a.id ? ' sel' : '') + (a.on ? '' : ' off') + (a.need ? ' warn' : '') + (a.busy || S.working === a.id ? ' load' : ''), title: a.name + (a.on ? '' : ' (aus)'), 'aria-label': a.name, onclick: () => dt.do('open', a.id) },
    h('span', { class: 'ic' }, h('img', { src: a.icon, alt: '' }), a.need ? h('i', { class: 'dot' }, '!') : null))));
  $('#set').classList.toggle('sel', S.cur === 'settings');
  const n = S.apps.filter(a => a.update).length + (S.core ? 1 : 0), u = $('#upd'); u.hidden = !(S.working || n || S.restart); u.disabled = !!S.working;
  u.textContent = S.working ? 'Lädt …' : n ? 'Update' : 'Neu starten'; u.onclick = () => dt.do(n ? 'update' : 'restart');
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
const nr = t => t ? 'Zuletzt geprüft um ' + new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr' : 'Prüft gleich zum ersten Mal';
const GT = { blau: '47,123,255', lila: '138,61,255', pink: '235,45,120', mint: '0,165,130', sunset: '255,106,61', aqua: '0,160,214', graphit: '90,102,125' };
function design() {
  const T = S.theme, d = (k, n, s, c, st) => h('button', { class: 'd', 'aria-pressed': String(T.design === k), onclick: () => dt.do('theme', 'design', k) }, h('span', { class: 'pv ' + c, style: st || null }, h('i'), h('u'), h('s')), h('b', {}, n), h('small', {}, s));
  return h('div', { class: 'glass card' }, h('div', { class: 'ds' }, d('black', 'Schwarz', 'Standard, mit Partikeln', 'black'), d('claude', 'Claude', 'Ruhig, wie die Claude-App', 'claude'), d('glass', 'Liquid Glass', 'Glas mit deiner Farbe', 'glass2', `--g:${GT[T.tint]};--gb:${S.light ? '#eef3fb' : '#0a0d16'}`)),
    T.design === 'glass' ? row('Farbe', 'Gilt für alle Apps', h('div', { class: 'tints', style: 'flex:none' }, ...Object.entries(GT).map(([k, c]) => h('button', { class: 'tint', 'aria-pressed': String(T.tint === k), 'aria-label': k, title: k[0].toUpperCase() + k.slice(1), style: `background:rgb(${c})`, onclick: () => dt.do('theme', 'tint', k) })))) : null,
    T.design === 'glass' ? row('Helligkeit', 'Gilt für alle Apps', h('div', { class: 'seg', style: 'flex:none' }, ...[['Hell', true], ['Dunkel', false]].map(([n, v]) => h('button', { 'aria-pressed': String(S.light === v), onclick: () => dt.do('theme', 'light', v) }, n)))) : null);
}
function settings() {
  const n = S.apps.filter(a => a.update).length + (S.core ? 1 : 0), olds = S.apps.filter(a => a.old && ['deactivate', 'both', 'back'].includes(a.choice));
  return h('div', { class: 'set' }, h('h1', {}, 'Einstellungen'), design(),
    h('div', { class: 'glass card' }, ...S.apps.map(a => { const r = row(a.name, a.error || 'Version ' + a.version + (a.update ? ', Update ' + a.update + ' ist da' : ''), a.update ? h('button', { class: 'b sm', onclick: () => dt.do('update', a.id) }, 'Update') : null, a.need ? h('button', { class: 'b sm', onclick: () => dt.do('open', a.id) }, 'Action required') : tg(a.on, () => dt.do(a.on ? 'off' : 'on', a.id), a.name + ' an oder aus')); r.prepend(h('img', { src: a.icon, alt: '' })); return r; })),
    olds.length ? h('div', { class: 'glass card' }, ...olds.map(a => row('Alte ' + a.name + '-App', a.choice === 'deactivate' ? 'Installiert, aber ausgeschaltet' : a.choice === 'both' ? 'Läuft zusätzlich, das macht alles doppelt' : 'Eingeschaltet, dafür ist ' + a.name + ' hier aus',
      a.choice === 'deactivate' ? h('button', { class: 'b sm', onclick: () => dt.do('decide', a.id, 'back') }, 'Wieder einschalten') : h('button', { class: 'b sm', onclick: () => dt.do('decide', a.id, 'deactivate') }, 'Ausschalten'), h('button', { class: 'b sm', onclick: () => dt.do('decide', a.id, 'uninstall') }, 'Deinstallieren')))) : null,
    h('div', { class: 'glass card' }, row('Updates', S.checking ? 'Sucht …' : S.checkErr ? 'Keine Verbindung zu GitHub' : n ? 'Update gefunden' : nr(S.lastCheck) + '. Es wird nur geladen, was neu ist.', h('button', { class: 'b sm', onclick: () => dt.do(n ? 'update' : 'check') }, n ? 'Alle updaten' : 'Jetzt suchen')),
      S.needBase ? row('Neues DynaTools-Setup', 'Für das nächste Update brauchst du einmal das neue Setup', h('button', { class: 'b sm', onclick: () => dt.do('page') }, 'Herunterladen')) : null,
      row('Mit Windows starten', 'Startet unsichtbar im Hintergrund', tg(S.autostart, () => dt.do('autostart'), 'Mit Windows starten')), row('DynaTools', 'Version ' + S.version)));
}
function draw(s) {
  S = s; const T = s.theme, de = document.documentElement, k0 = T.design === 'glass' && !T.light ? 'dglass' : T.design;
  if (de.dataset.dt !== k0 || de.dataset.dtint !== T.tint) { de.dataset.dt = k0; de.dataset.dtint = T.tint; readLook(); }
  rail(); anim(s.focus && T.design !== 'claude'); const a = s.apps.find(x => x.id === s.cur), k = JSON.stringify([s.cur, a || { ...s, focus: 0, max: 0, cur: 0 }]);
  if (k === sig) return; sig = k; const y = $('#main').scrollTop; $('#main').replaceChildren(a ? appPage(a) : settings()); $('#main').scrollTop = y;
}
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => dt.do(b.dataset.w)); $('#set').onclick = () => dt.do('open', 'settings');
// Partikel nur, solange das Fenster vorne ist (kostet beim Zocken nichts)
let fx = null; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const anim = on => { if (on && !fx && !calm) fx = Particles($('#p')); else if (!on && fx) { fx.stop(); fx = null; } };
dt.on(draw); dt.state().then(draw);
