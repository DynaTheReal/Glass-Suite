/* Rewind – main window */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const I = n => ICONS[n] || ICONS.dot;

let S = null; // full state
let page = 'clips', filter = 'all', query = '', current = null;

function fmtT(sec) { sec = Math.max(0, sec || 0); const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return `${m}:${String(s).padStart(2, '0')}`; }
function fmtDur(sec) { sec = Math.round(sec); if (sec < 60) return `${sec} Sek`; if (sec % 60 === 0) return `${sec / 60} Min`; return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} Min`; }
function fmtSize(b) { return b > 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB'; }
function fmtRam(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1).replace('.', ',') + ' GB' : mb + ' MB'; }
function fmtDate(ts) {
  const d = new Date(ts), now = new Date();
  const hm = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return `Heute, ${hm}`;
  if (d.toDateString() === y.toDateString()) return `Gestern, ${hm}`;
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) + `, ${hm}`;
}
const GOLD = new Set(['victory', 'crown']);

let updSeen = '', updRun = false;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms);
}

// ---------- init ----------
(async function init() {
  Particles($('#particles'), { density: 0.00008 });
  S = await rw.state();
  $('#ver').textContent = 'v' + S.version;
  $$('[data-win]').forEach(b => b.onclick = () => rw.win(b.dataset.win));
  $('#darkBtn').onclick = toggleDark;
  $$('#nav a').forEach(a => a.onclick = () => go(a.dataset.page));
  $('#updateBtn').onclick = () => openUpd();
  $('#upmGo').onclick = () => runUpd(false); $('#upmNo').onclick = () => { if (updRun) rw.cancelUpdate(); else $('#upm').hidden = true; };
  rw.on('update:auto', u => { S.update = u; updSeen = u.version; renderUpdate(); $('#upm').hidden = false; runUpd(true); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#upm').hidden && !updRun) { e.stopPropagation(); $('#upm').hidden = true; } }, true);
  rw.on('update:progress', n => { $('#upmB').hidden = false; $('#upmB i').style.width = n + '%'; $('#upmT').textContent = n < 100 ? `${n} %` : 'Wird installiert …'; $('#upmNo').disabled = n >= 100; });
  rw.on('status', st => { S.status = st; renderStatus(); });
  rw.on('library', l => { S.library = l; counts(); if (page === 'clips') drawGrid(); if (page === 'shots') renderShots(); if (page === 'player') renderPlayerCloud(); if (page === 'recording') drawRecs(); if (page === 'clips' && $('#clipN')) { const a = l.clips; $('#clipN').textContent = `${a.length} Clips · ${fmtSize(a.reduce((x, c) => x + (c.size || 0), 0))}`; } });
  rw.on('update', u => { S.update = u; renderUpdate(); });
  rw.on('toast', m => toast(m, 4200));
  rw.on('event', ev => { if (S.status) S.status.lastEvent = ev; });
  rw.on('rec', st => { S.rec = st; if (page === 'recording') renderRecHero(); });
  rw.on('share:busy', on => { const o = $('#impo'); if (o) o.remove(); if (on) { const d = document.createElement('div'); d.id = 'impo'; d.className = 'ovl'; d.innerHTML = '<div class="box glass"><h3>Video wird geladen</h3><p>Gleich kannst du es bearbeiten</p></div>'; document.body.append(d); } });
  rw.on('share:fail', t => toast(t, 5000));
  rw.on('open', o => { if (o.page === 'editor') openEditor(o.kind, o.id); else go(o.page); });
  rw.on('editor:progress', ({ p }) => { const b = document.getElementById('expPct'); if (b) { b.textContent = Math.round(p * 100) + '%'; document.getElementById('expArc').style.strokeDashoffset = 339.3 * (1 - p); } });
  rw.on('cloud', st => { S.cloud = st; if (page === 'settings') renderCloudStatus(); if (page === 'player' && current) renderPlayerCloud(); if (!st.loggedIn && F) F = null; navFreunde(); if (page === 'profil' && !st.loggedIn) renderProfil(); });
  rw.on('freunde', st => { F = st; navFreunde(); if (page === 'clips') renderFeed(); if (page === 'profil' && !pAnsicht) renderProfil(); });
  renderStatus(); renderUpdate(); counts();
  const q = new URLSearchParams(location.search).get('page');
  S.rec = await rw.rec.state();
  go(q && ['clips', 'shots', 'settings', 'recording', 'profil'].includes(q) ? q : 'clips');
  rw.uiReady(); navFreunde(); if (S.cloud && S.cloud.loggedIn) rw.fr.lade();
  if (q && q.startsWith('editor:')) openEditor(q.split(':')[1], q.split(':')[2]);
  if (q === 'player' && S.library.clips[0]) openClip(S.library.clips[0].id);
  if (q && q.startsWith('setup')) openSetup(+(q.split(':')[1] || 0));
  else if (!S.settings.setupDone) openSetup(0);
  else frageFreunde();
  setInterval(() => { if (!document.hidden && page === 'clips') holFeed(); }, 60e3);
})();

function counts() { $('#navClips').textContent = S.library.clips.length; $('#navShots').textContent = S.library.shots.length; $('#navRecs').textContent = (S.library.recs || []).length; }

// ---------- Video: ruhig springen, nie hängen bleiben ----------
// Beim Ziehen am Balken läuft immer nur ein Sprung, danach kommt der neueste. Vorher waren es Hunderte auf einmal.
function ruhig(v, zeig) {
  let ziel = null, laeuft = false, T, zieht = false, lief = false; const los = () => { if (ziel === null || laeuft) return; const t = ziel; ziel = null; laeuft = true; clearTimeout(T); T = setTimeout(fertig, 2500); v.currentTime = t; }, fertig = () => { clearTimeout(T); laeuft = false; if (ziel !== null) return los(); if (!zieht && lief) { lief = false; v.play().catch(() => {}); } };
  v.addEventListener('seeked', fertig); const o = { zu(t) { ziel = o.t = t; if (zeig) zeig(t); los(); }, start() { if (zieht) return; zieht = true; lief = !v.paused; v.pause(); }, ende() { if (!zieht) return; zieht = false; if (!laeuft && ziel === null) fertig(); }, get zieht() { return zieht || laeuft || ziel !== null; }, get t() { return zieht || laeuft || ziel !== null ? o._t : v.currentTime; }, set t(x) { o._t = x; } };
  // Aufpasser: läuft die Zeit weiter, kommt aber kein neues Bild, wird das Bild neu angestoßen
  let letzte = -1, steht = 0, stufe = 0, ruheT = 0;
  const iv = setInterval(() => { if (!v.isConnected) return clearInterval(iv); if (v.paused || v.ended || document.hidden || o.zieht || !v.videoWidth) { steht = 0; letzte = -1; return; }
    const n = v.getVideoPlaybackQuality().totalVideoFrames; steht = n === letzte ? steht + 1 : 0; letzte = n; if (!steht && Date.now() - ruheT > 15000) stufe = 0; if (steht < 3 || stufe > 2) return; steht = 0; ruheT = Date.now(); const t = v.currentTime; rw.playerLog && rw.playerLog('Bild stand bei ' + t.toFixed(1) + ' s, Stufe ' + (stufe + 1));
    if (!stufe++) { v.currentTime = Math.max(0, t - .05); return; } const r = v.playbackRate, vol = v.volume, m = v.muted; v.src = v.src; v.addEventListener('loadedmetadata', () => { v.currentTime = t; v.playbackRate = r; v.volume = vol; v.muted = m; v.play().catch(() => {}); }, { once: true }); }, 500);
  return o;
}
// Altes Video wirklich schließen, sonst hält es die Grafikkarte weiter fest
function videoWeg(box) { $$('video,audio', box).forEach(v => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} }); }
// ---------- Teilen ----------
async function teilen(file, knopf) {
  const alt = $('#tmenu'); if (alt) { alt.remove(); if (alt._k === knopf) return; } const z = await rw.share.targets(file); const m = document.createElement('div'); m.id = 'tmenu'; m.className = 'tmenu glass'; m._k = knopf; const mach = (bild, t, f) => { const b = document.createElement('button'); b.innerHTML = bild; b.append(t); b.onclick = async () => { m.remove(); const r = await f(); if (r && r.ok === false) toast(r.error, 4500); }; m.append(b); };
  for (const x of z || []) mach('<img alt="" src="' + esc(x.icon) + '">', x.text, () => { $$('video').forEach(v => v.pause()); return rw.share.to(x.id, file); }); if (z) mach(I('export'), 'Kopieren für Discord und WhatsApp', async () => { const r = await rw.share.copy(file); if (r.ok) toast('Kopiert. Jetzt im Chat Strg + V drücken'); return r; }); mach(I('folder'), 'Im Ordner zeigen', () => rw.revealFile(file));
  document.body.append(m); const k = knopf.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(10, Math.min(innerWidth - w - 10, k.right - w)) + 'px'; m.style.top = (k.bottom + 8 + h > innerHeight ? Math.max(10, k.top - h - 8) : k.bottom + 8) + 'px'; m.querySelector('button').focus();
  const weg = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !m.contains(e.target)) { m.remove(); removeEventListener('mousedown', weg, true); removeEventListener('keydown', weg, true); if (e.type === 'keydown') e.stopPropagation(); } }; addEventListener('mousedown', weg, true); addEventListener('keydown', weg, true);
}
function go(p) {
  page = p; const tm = $('#tmenu'); if (tm) tm.remove();
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.page === p || (p === 'player' && a.dataset.page === 'clips') || (p === 'editor' && a.dataset.page === (edState && edState.kind === 'clip' ? 'clips' : 'recording'))));
  $$('.page').forEach(el => el.hidden = el.id !== 'page-' + p);
  const el = $('#page-' + p); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  if (p !== 'player') videoWeg($('#page-player'));
  if (p !== 'editor') videoWeg($('#page-editor'));
  if (p === 'clips') renderClips();
  if (p === 'shots') renderShots();
  if (p === 'settings') renderSettings();
  if (p === 'recording') renderRecording();
  if (p === 'profil') { pAnsicht = null; renderProfil(); holFeed(); }
  if (p === 'clips') holFeed();
}

// ---------- status ----------
function renderFsBox() {
  const box = $('#fsbox'); if (!box) return;
  const f = S.status && S.status.fullscreen, it = f && f.issue;
  if (!it && f && f.paused) { box.innerHTML = `<div class="fsbox glass"><i>${I('pause')}</i><div class="tx"><b>Aufnahme pausiert – ${esc(f.paused)} im Vollbild</b><span>Damit deine Maus sichtbar bleibt. Sobald du das Vollbild verlässt, nimmt Rewind automatisch weiter auf. Tipp: Im Spiel „Randloses Fenster“ nutzen, dann klappt beides.</span></div></div>`; return; }
  if (!it) { box.innerHTML = ''; return; }
  const fixText = it.fix === 'fortnite' ? (f.waiting ? 'Wartet, bis Fortnite zu ist …' : 'Automatisch fixen') : it.fix === 'fso' ? 'Automatisch fixen' : it.fix === 'borderless' ? 'Auto-Randlos einschalten' : null;
  const how = it.fix === 'borderless' ? `So geht beides: <b>Auto-Randlos</b> einschalten und ${esc(it.game)} auf <b>Fenster</b> stellen${it.game === 'Minecraft' ? ' (F11)' : ' (Fullscreen aus)'}. Rewind zieht das Fenster dann automatisch randlos über den ganzen Bildschirm – sieht aus wie Vollbild, aber Maus und Clips funktionieren.`
    : it.fix === 'fortnite' ? 'Rewind stellt Fortnite auf <b>Windowed Fullscreen</b> – sieht gleich aus, aber Rewind kann dann aufnehmen.'
    : it.fix === 'fso' ? 'Rewind schaltet die Windows-Vollbildoptimierungen für das Spiel wieder ein.'
    : `Stell im Spiel den Anzeigemodus auf <b>Randloses Fenster</b> bzw. <b>Fenster-Vollbild</b>${it.game === 'Minecraft' ? ' (Minecraft: Vollbild mit F11 aus, Fenster maximieren)' : ''}.`;
  box.innerHTML = `<div class="fsbox glass"><i>${I('monitor')}</i><div class="tx"><b>${it.f8 ? `Dein F8 in ${esc(it.game)} konnte nicht gespeichert werden` : `${esc(it.game)} läuft im echten Vollbild`}</b><span>Im echten Vollbild kann Windows nicht aufnehmen, ohne dass deine Maus verschwindet – deshalb macht Rewind dort Pause. ${how}</span></div>
    ${fixText ? `<button class="btn primary" id="fsfix" ${f.waiting ? 'disabled' : ''}>${I('bolt')}${fixText}</button>` : ''}<button class="btn ghost ib" id="fsx" title="Ausblenden">${I('x')}</button></div>`;
  const b = $('#fsfix'); if (b) b.onclick = async () => { b.disabled = true; const r = await rw.fullscreenFix(); toast(r.msg || (r.ok ? 'Erledigt' : 'Ging nicht')); };
  $('#fsx').onclick = () => rw.fullscreenDismiss();
}
function applySkin(s) {
  if (!s) return; const d = document.documentElement;
  const h = window.dtTheme; // DynaTools gibt das Design für alle Apps vor
  const sk = s.skin || 'glass', ti = h ? (h.design === 'glass' ? h.tint : 'blau') : s.tint || 'blau', lg = s.logo || 1;
  const skd = h ? (h.design === 'claude' ? 'dminimal' : h.design === 'glass' && h.light ? 'glass' : 'dglass') : s.dark ? 'd' + sk : sk;
  if (d.dataset.skin !== skd) d.dataset.skin = skd;
  const db = document.getElementById('darkBtn'); if (db) { db.title = s.dark ? 'Heller Modus' : 'Dunkelmodus'; db.innerHTML = s.dark ? DARK_I.sun : DARK_I.moon; }
  if (d.dataset.tint !== ti) d.dataset.tint = ti;
  delete d.dataset.look;
  const src = `../assets/logo${lg}-256.png`;
  document.querySelectorAll('img.applogo, .brand img, .hero img').forEach(i => { if (!i.src.endsWith(src.slice(2))) i.src = src; });
}
const DARK_I = { moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/></svg>', sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7"/></svg>' };
addEventListener('dt-theme', () => applySkin(S.settings || {}));
async function toggleDark() { await set({ dark: !S.settings.dark }, false); applySkin(S.settings); $$('[data-dark]').forEach(b => b.classList.toggle('on', (b.dataset.dark === '1') === !!S.settings.dark)); }
const SKINS = [['glass', 'Liquid Glass', 'Glas und Farben'], ['minimal', 'Minimalistisch', 'Schlicht und ruhig']];
const TINTS = [['blau', '#2f7bff'], ['lila', '#8a3dff'], ['pink', '#ff3d8b'], ['mint', '#00b08c'], ['sunset', '#ff6a3d'], ['aqua', '#00a0d6'], ['graphit', '#3c465a']];
function renderStatus() {
  renderFsBox();
  applySkin(S.settings);
  const st = S.status || {}, s = S.settings;
  const labels = { rec: 'Aufnahme läuft', starting: 'Startet …', paused: 'Pausiert', error: 'Encoder-Fehler', off: 'Aus' };
  $('#stDot').className = 'dot' + (st.state === 'rec' ? ' rec' : '');
  $('#stLabel').textContent = labels[st.state] || 'Startet …';
  const total = s.bufferMin * 60, have = Math.min(total, st.bufferedSec || 0);
  $('#stBuf').textContent = `${fmtT(have)} / ${fmtT(total)}`;
  $('#stMeter').style.width = (have / total * 100) + '%';
  $('#stRam').textContent = fmtRam(st.ramMB || 0);
  $('#stEnc').textContent = st.encoder ? st.encoder.replace(/ \(.*\)/, '') : '–';
  $('#stAudio').textContent = st.audio ? 'An' : 'Kein Ton';
  $('#stDet').textContent = !s.detection ? 'Aus' : st.detection ? 'Fortnite aktiv' : 'Wartet auf FN';
  const cpu = st.cpu;
  $('#stCpu').textContent = cpu ? `${cpu.sys} %` : '–';
  $('#stCpu').title = cpu ? `PC gesamt ${cpu.sys} % · Rewind ${cpu.rewind} %` : '';
  const perf = $('#stPerf'); perf.textContent = cpu && cpu.eco ? 'GPU-Modus' : st.gpuPath === 'full' ? 'Grafikkarte' : st.gpuPath === 'cpu' ? 'CPU' : st.gpuPath ? 'GPU + CPU' : '–';
  perf.classList.toggle('glowtxt', !!(cpu && cpu.eco));
  if (page === 'settings') { const pl = $('#perfLive'); if (pl) pl.textContent = perfLine(st); }
  $('#kClip').textContent = s.hotkeyClip; $('#kShot').textContent = s.hotkeyShot;
}
function perfLine(st) {
  const c = st.cpu; if (!c) return 'Wird gemessen …';
  const path = { full: 'komplett Grafikkarte', mixed: 'Grafikkarte + CPU', cpu: 'nur CPU' }[st.gpuPath] || 'startet';
  return `PC ${c.sys} % · Rewind ${c.rewind} % · Aufnahme: ${path}${c.eco ? ' · GPU-Modus an' : ''}`;
}
function renderUpdate() {
  const b = $('#updateBtn');
  b.hidden = !S.update;
  const pill = $('#updPill'); if (pill) pill.textContent = S.update ? `v${S.update.version} bereit` : 'Aktuell';
  if (!S.update) { if (!updRun) $('#upm').hidden = true; return; }
  $('#updateVer').textContent = `v${S.update.version} ist bereit`;
  // Meldung einmal pro Version und App-Start, nicht mitten in der Einrichtung
  if (!S.update.quiet && !updRun && updSeen !== S.update.version && $('#setup').hidden) { updSeen = S.update.version; openUpd(); }
}

function openUpd() {
  if (updRun || !S.update) return;
  $('#upmH').textContent = 'Neues Update verfügbar';
  $('#upmT').textContent = `Rewind ${S.update.version} ist da. Du hast ${S.version}. Deine Clips und Einstellungen bleiben.`;
  $('#upmB').hidden = true; $('#upmB i').style.width = 0; $('#upmGo').textContent = 'Jetzt aktualisieren';
  $('#upm').hidden = false; $('.upm-c').focus();
}
async function runUpd(auto) {
  updRun = true; $('#upmGo').hidden = true; $('#upmNo').textContent = 'Abbrechen'; $('.upm-c').focus();
  $('#upmH').textContent = 'Update wird geladen'; $('#upmT').textContent = `Rewind ${S.update.version}`;
  const r = await rw.applyUpdate(auto);
  $('#upmNo').textContent = 'Später';
  if (r.ok) { $('#upmNo').hidden = true; $('#upmT').textContent = 'Rewind startet gleich neu.'; return; }
  updRun = false; $('#upmGo').hidden = false; $('#upmNo').disabled = false; $('#upmB').hidden = true;
  if (r.cancelled) { $('#upm').hidden = true; return; }
  $('#upmH').textContent = 'Update hat nicht geklappt'; $('#upmT').textContent = r.error; $('#upmGo').textContent = 'Nochmal versuchen';
}

// ---------- Listen ohne Flackern ----------
// Karten bleiben stehen, nur was sich wirklich geändert hat, wird ausgetauscht.
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.isEqualNode(b)) return;
  for (const x of [...a.attributes]) if (!b.hasAttribute(x.name)) a.removeAttribute(x.name);
  for (const x of b.attributes) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  const A = [...a.childNodes], B = [...b.childNodes];
  B.forEach((n, i) => { if (A[i]) morph(A[i], n); else a.append(n); });
  A.slice(B.length).forEach(n => n.remove());
}
// items: [[id, html]] – html ohne Animation, damit sich nichts neu einblendet
function syncList(box, cls, items, make) {
  let g = box.firstElementChild;
  if (!g || !g._list) { g = document.createElement('div'); g.className = cls; g._list = new Map(); box.replaceChildren(g); }
  const old = g._list, now = new Map(), first = !old.size;
  let at = g.firstElementChild;
  items.forEach(([id, html], i) => {
    const e = old.get(id); let el;
    if (e) { el = e.el; if (e.html !== html) { const t = document.createElement('template'); t.innerHTML = html.trim(); const n = t.content.firstElementChild; if (el.classList.contains('fade-in')) { n.classList.add('fade-in'); n.style.animationDelay = el.style.animationDelay; } morph(el, n); } }
    else {
      const t = document.createElement('template'); t.innerHTML = html.trim(); el = t.content.firstElementChild;
      el.classList.add('fade-in'); el.style.animationDelay = (first ? Math.min(i, 12) * 35 : 0) + 'ms';
      el.addEventListener('animationend', ev => { if (ev.target === el) { el.classList.remove('fade-in'); el.style.animationDelay = ''; if (!el.getAttribute('style')) el.removeAttribute('style'); } });
      make(el, id);
    }
    now.set(id, { el, html });
    if (el === at) at = at.nextElementSibling; else g.insertBefore(el, at);
  });
  for (const [id, e] of old) if (!now.has(id)) e.el.remove();
  g._list = now;
}

// ---------- clips ----------
function clipBadges(c) {
  const out = [];
  const by = t => c.events.filter(e => e.type === t).length;
  if (c.fullscreen) out.push(`<span class="evb warn" title="Im echten Vollbild aufgenommen – kann eingefroren sein">${I('monitor')}Vollbild</span>`);
  if (by('victory')) out.push(`<span class="evb gold">${I('crown')}</span>`);
  if (by('elim')) out.push(`<span class="evb">${I('target')}${by('elim')}</span>`);
  else if (by('knock')) out.push(`<span class="evb">${I('bolt')}${by('knock')}</span>`);
  const seen = new Set(['victory', 'elim', 'knock', 'death', 'knockedby']);
  for (const e of c.events) { if (seen.has(e.type) || out.length >= 4) continue; seen.add(e.type); out.push(`<span class="evb">${I(e.icon)}</span>`); }
  return out.join('');
}
function filtered() {
  let list = S.library.clips;
  if (filter === 'win') list = list.filter(c => c.events.some(e => e.type === 'victory'));
  else if (filter === 'elim') list = list.filter(c => c.events.some(e => e.type === 'elim' || e.type === 'knock'));
  else if (filter === 'items') list = list.filter(c => c.events.some(e => !['victory', 'elim', 'knock', 'death', 'knockedby'].includes(e.type)));
  else if (filter.startsWith('game:')) list = list.filter(c => (c.game || 'Andere') === filter.slice(5));
  if (query) { const q = query.toLowerCase(); list = list.filter(c => (c.title + ' ' + (c.game || '') + ' ' + c.events.map(e => e.label).join(' ')).toLowerCase().includes(q)); }
  return list;
}
function renderClips() {
  const el = $('#page-clips');
  const all = S.library.clips;
  const games = [...new Set(all.map(c => c.game || 'Andere'))];
  const n = f => { const keep = filter; filter = f; const r = filtered().length; filter = keep; return r; };
  const total = all.reduce((a, c) => a + (c.size || 0), 0);
  const keep = $('#cg');
  el.innerHTML = `
    <div class="head"><div><h1>Clips</h1></div><div class="sub" id="clipN">${all.length} Clips · ${fmtSize(total)}</div><div class="grow"></div>
      <div class="searchbox">${I('search')}<input class="field" id="q" placeholder="Clips durchsuchen …" value="${esc(query)}"></div>
      <button class="btn" id="openF">${I('folder')}Ordner</button></div>
    <div id="fsbox"></div>
    <div id="frfeed"></div>
    <div class="chips">
      ${[['all', 'Alle', ''], ['win', 'Epic Wins', 'crown'], ['elim', 'Eliminierungen', 'target'], ['items', 'Items & mehr', 'star'], ...games.map(g => ['game:' + g, g, ''])]
        .map(([k, l, ic]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${esc(k)}">${ic ? I(ic) : ''}${esc(l)} <b>${n(k)}</b></button>`).join('')}
    </div>
    <div id="cg"></div>`;
  if (keep) $('#cg').replaceWith(keep); // Liste behalten, nur Kopf und Filter neu
  $('#q', el).oninput = e => { query = e.target.value; drawGrid(); };
  $('#openF', el).onclick = () => rw.openFolder();
  $$('.chip', el).forEach(b => b.onclick = () => { filter = b.dataset.f; renderClips(); });
  drawGrid();
  renderFsBox(); renderFeed();
}
function drawGrid() {
  const cg = $('#cg');
  const list = filtered();
  if (!S.library.clips.length) {
    cg.innerHTML = `<div class="empty glass fade-in"><div class="big">${I('rewind')}</div><h2>Noch keine Clips</h2>
      <p>Rewind nimmt im Hintergrund die letzten <b>${S.settings.bufferMin} Minuten</b> auf. Drück im Spiel <b>${esc(S.settings.hotkeyClip)}</b>, dann wird dein Moment gespeichert und hier mit allen Events angezeigt.</p>
      <div class="keys"><span><span class="kbd">${esc(S.settings.hotkeyClip)}</span>Clip</span><span><span class="kbd">1–0</span>Länge</span><span><span class="kbd">Entf</span>Verwerfen</span><span><span class="kbd">${esc(S.settings.hotkeyShot)}</span>Screenshot</span></div></div>`;
    return;
  }
  if (!list.length) { cg.innerHTML = `<div class="empty glass"><h2>Nichts gefunden</h2><p>Probier einen anderen Filter.</p></div>`; return; }
  syncList(cg, 'grid', list.map(c => [c.id, `
    <div class="card" data-id="${c.id}">
      <div class="thumb" style="background-image:url('${c.thumbUrl || ''}')">
        <div class="evs">${clipBadges(c)}</div>
        <div class="play">${I('play')}</div>
        <div class="game">${c.game ? esc(c.game) : ''}</div>
        <div class="dur">${fmtT(c.duration)}</div>
        ${cloudBadge(c)}
      </div>
      <div class="meta"><div class="ttl">${esc(c.title)}</div><div class="inf"><span>${fmtDate(c.created)}</span>·<span>${fmtSize(c.size || 0)}</span></div></div>
    </div>`]), (el, id) => { el.onclick = () => openClip(id); });
}

function cloudBadge(c) {
  const st = c.cloud && c.cloud.state;
  if (st === 'done') return `<div class="cb" title="In der Cloud${c.share ? ', Freunde sehen ihn' : ''}">${c.share ? FI.uu : I('cloud')}</div>`;
  if (st === 'uploading' || st === 'queued') return `<div class="cb up" title="Wird hochgeladen">${I('cloudUp')}${st === 'uploading' ? `<span>${c.cloud.p || 0}%</span>` : ''}</div>`;
  return '';
}

// ---------- player ----------
function openClip(id) {
  const c = S.library.clips.find(x => x.id === id); if (!c) return;
  current = c;
  go('player');
  const el = $('#page-player');
  const evs = [...c.events].sort((a, b) => a.at - b.at);
  videoWeg(el); el.innerHTML = `
    <div class="player-top">
      <button class="btn backb" id="back">${I('back')}</button>
      <div class="tt"><h1 id="ptitle" spellcheck="false">${esc(c.title)}</h1><div class="pm">${c.game ? esc(c.game) + ' · ' : ''}${fmtDate(c.created)} · ${fmtT(c.duration)} · ${fmtSize(c.size || 0)}${c.audio ? '' : ' · ohne Ton'}</div></div>
      <div class="actions">
        <div id="pcloud"></div>
        <button class="btn" id="cshare">${I('export')}Teilen</button>
        <button class="btn" id="cedit">${I('scissors')}Bearbeiten</button>
        <button class="btn" id="ren">${I('edit')}Umbenennen</button>
        <button class="btn" id="rev">${I('folder')}Im Ordner</button>
        <button class="btn danger" id="del">${I('trash')}Löschen</button>
      </div>
    </div>
    <div class="stage" id="stage">
      <video id="vid" src="${c.url}" preload="auto"></video>${c.voiceUrl ? `<audio id="vau" src="${c.voiceUrl}" preload="auto"></audio>` : ''}
      <div class="bigplay" id="bigplay">${I('play')}</div>
      <div class="evflash" id="evflash"><i></i><span></span></div>
    </div>
    <div class="tl glass">
      <div class="tl-ctrl">
        <button class="btn pb" id="pp">${I('play')}</button>
        <div class="time"><b id="tcur">0:00</b> / <span id="tdur">${fmtT(c.duration)}</span></div>
        <div class="sp"></div>
        <button class="btn ghost ib" id="prevEv" title="Vorheriges Event">${I('back')}</button>
        <button class="btn ghost ib" id="nextEv" title="Nächstes Event" style="transform:scaleX(-1)">${I('back')}</button>
        <select class="field rate" id="rate">${[0.25, 0.5, 1, 1.5, 2].map(r => `<option value="${r}" ${r === 1 ? 'selected' : ''}>${r}×</option>`).join('')}</select>
        ${c.voiceUrl ? `<button class="btn vbtn on" id="vtg" title="Deine Stimme an/aus">${I('mic')}Stimme</button>` : ''}
        <button class="btn ghost ib" id="mute">${I('vol')}</button>
        <input type="range" class="vol" id="vol" min="0" max="1" step="0.01" value="1" style="--p:100%">
        <button class="btn ghost ib" id="fs">${I('full')}</button>
      </div>
      <div class="track" id="track">
        <div class="rail"><div class="fill" id="fill"></div></div>
        <div class="hover" id="hov"></div>
        ${evs.map((e, i) => `<div class="mk ${GOLD.has(e.type) ? 'gold' : ''}" data-i="${i}" style="left:${(e.at / c.duration * 100).toFixed(3)}%"><span class="tip">${esc(e.label)} · ${fmtT(e.at)}</span><i>${I(e.icon)}</i></div>`).join('')}
        <div class="head" id="phead" style="left:0"></div>
        <div class="ticks">${ticks(c.duration)}</div>
      </div>
      <div class="evlist">${evs.length ? evs.map((e, i) => `<button class="chip" data-i="${i}"><i>${I(e.icon)}</i>${esc(e.label)}<time>${fmtT(e.at)}</time></button>`).join('') : '<div class="none">Keine Events in diesem Clip erkannt.</div>'}</div>
    </div>`;
  const v = $('#vid'), stage = $('#stage');
  const dur = () => (isFinite(v.duration) && v.duration > 0 ? v.duration : c.duration);
  const balken = t => { const p = t / dur() * 100; $('#fill').style.width = p + '%'; $('#phead').style.left = p + '%'; $('#tcur').textContent = fmtT(t); };
  const sprung = ruhig(v, balken), seek = t => sprung.zu(Math.max(0, Math.min(dur() - 0.05, t)));
  const toggle = () => v.paused ? v.play() : v.pause();
  $('#back').onclick = () => go('clips');
  $('#pp').onclick = toggle; $('#bigplay').onclick = toggle; v.onclick = toggle;
  v.onplay = () => { stage.classList.add('playing'); $('#pp').innerHTML = I('pause'); };
  v.onpause = () => { stage.classList.remove('playing'); $('#pp').innerHTML = I('play'); };
  v.onloadedmetadata = () => { $('#tdur').textContent = fmtT(dur()); };
  let lastFlash = -1;
  v.ontimeupdate = () => {
    if (sprung.zieht) return; balken(v.currentTime);
    $$('.mk', el).forEach(m => { const e = evs[m.dataset.i]; m.classList.toggle('near', Math.abs(e.at - v.currentTime) < 0.8); });
    const hit = evs.findIndex(e => v.currentTime >= e.at && v.currentTime < e.at + 2.2);
    if (hit >= 0 && hit !== lastFlash && !v.paused) { lastFlash = hit; flash(evs[hit]); }
    if (hit < 0) lastFlash = -1;
  };
  function flash(e) {
    const f = $('#evflash'); f.querySelector('i').innerHTML = I(e.icon); f.querySelector('span').textContent = e.label;
    f.classList.add('on'); clearTimeout(f._h); f._h = setTimeout(() => f.classList.remove('on'), 1800);
  }
  const track = $('#track');
  const posT = ev => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * dur(); };
  let drag = false;
  track.onmousedown = ev => { if (ev.target.closest('.mk')) return; drag = true; sprung.start(); seek(posT(ev)); };
  window.onmousemove = ev => {
    if (page !== 'player') return;
    const r = track.getBoundingClientRect(); const h = $('#hov');
    if (ev.clientY > r.top - 10 && ev.clientY < r.bottom && ev.clientX >= r.left && ev.clientX <= r.right) { h.style.display = 'block'; h.style.left = (ev.clientX - r.left) + 'px'; } else h.style.display = 'none';
    if (drag) seek(posT(ev));
  };
  window.onmouseup = () => { if (drag) { drag = false; sprung.ende(); } };
  const jump = i => { seek(Math.max(0, evs[i].at - 2)); v.play(); };
  $$('.mk', el).forEach(m => m.onclick = () => jump(+m.dataset.i));
  $$('.evlist .chip', el).forEach(b => b.onclick = () => jump(+b.dataset.i));
  $('#nextEv').onclick = () => { const i = evs.findIndex(e => e.at > v.currentTime + 2.1); if (i >= 0) jump(i); };
  $('#prevEv').onclick = () => { const l = evs.map((e, i) => [e, i]).filter(([e]) => e.at < v.currentTime - 2.5).pop(); if (l) jump(l[1]); else seek(0); };
  $('#rate').onchange = e => v.playbackRate = +e.target.value;
  const vol = $('#vol');
  vol.oninput = () => { v.volume = +vol.value; v.muted = false; vol.style.setProperty('--p', vol.value * 100 + '%'); $('#mute').innerHTML = I(v.volume ? 'vol' : 'mute'); };
  $('#mute').onclick = () => { v.muted = !v.muted; $('#mute').innerHTML = I(v.muted ? 'mute' : 'vol'); };
  $('#fs').onclick = () => stage.requestFullscreen();
  const vau = $('#vau'); let voiceOn = true;
  const vs = syncVoice(v, vau, () => voiceOn);
  if (vau) {
    const upd = () => { vau.volume = v.muted ? 0 : v.volume; };
    v.addEventListener('volumechange', upd);
    $('#vtg').onclick = () => { voiceOn = !voiceOn; $('#vtg').classList.toggle('on', voiceOn); vs.set(voiceOn); };
  }
  const title = $('#ptitle');
  const finishRename = async () => {
    title.contentEditable = false; const t = title.textContent.trim() || c.title;
    if (t !== c.title) { S.library = await rw.rename(c.id, t); c.title = t; toast('Umbenannt'); }
  };
  $('#ren').onclick = () => { title.contentEditable = true; title.focus(); document.getSelection().selectAllChildren(title); };
  title.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } if (e.key === 'Escape') { title.textContent = c.title; title.blur(); } };
  title.onblur = finishRename;
  $('#rev').onclick = () => rw.reveal('clip', c.id);
  $('#cshare').onclick = e => teilen(c.file, e.currentTarget);
  $('#cedit').onclick = () => openEditor('clip', c.id);
  renderPlayerCloud();
  $('#del').onclick = async () => {
    const b = $('#del');
    if (!b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = I('trash') + 'Wirklich löschen?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.innerHTML = I('trash') + 'Löschen'; } }, 3000); return; }
    v.pause(); v.removeAttribute('src'); v.load();
    S.library = await rw.remove('clip', c.id); counts(); toast('Clip gelöscht'); go('clips');
  };
  document.onkeydown = e => {
    if (page !== 'player' || e.target.isContentEditable || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    if (e.key === 'ArrowRight') seek(sprung.t + 5);
    if (e.key === 'ArrowLeft') seek(sprung.t - 5);
    if (e.key === 'Escape' && !document.fullscreenElement) go('clips');
  };
}
// Stimme (eigene Spur) synchron zum Video abspielen
function syncVoice(v, a, isOn) {
  if (!a) return;
  const on = () => isOn();
  const fix = () => { a.currentTime = v.currentTime; };
  v.addEventListener('play', () => { if (on()) { fix(); a.playbackRate = v.playbackRate; a.play().catch(() => {}); } });
  v.addEventListener('pause', () => a.pause());
  v.addEventListener('seeked', () => { if (v.paused) return; fix(); if (!v.paused && on()) a.play().catch(() => {}); });
  v.addEventListener('ratechange', () => { a.playbackRate = v.playbackRate; });
  v.addEventListener('timeupdate', () => { if (!v.paused && on() && Math.abs(a.currentTime - v.currentTime) > .15) fix(); });
  return { set(onNow) { if (onNow && !v.paused) { fix(); a.play().catch(() => {}); } else a.pause(); } };
}
function renderPlayerCloud() {
  const box = $('#pcloud'); if (!box || !current) return;
  const c = S.library.clips.find(x => x.id === current.id) || current;
  const st = c.cloud && c.cloud.state, cl = S.cloud || {};
  let html = '';
  if (st === 'done') html = `<button class="btn" id="pcb" title="Aus der Cloud entfernen">${I('cloud')}Auf dem Handy</button>`;
  else if (st === 'uploading') html = `<span class="pill">${I('cloudUp')}${esc(c.cloud.stage || 'Lädt')} ${c.cloud.p || 0}%</span>`;
  else if (st === 'queued') html = `<span class="pill">${I('cloudUp')}Wartet …</span>`;
  else if (cl.configured && cl.loggedIn) html = `<button class="btn" id="pcb">${I('cloudUp')}${st === 'error' ? 'Erneut hochladen' : 'Aufs Handy laden'}</button>`;
  box.innerHTML = teilKnopf(c) + html; bindTeil(c);
  const b = $('#pcb', box);
  if (b) b.onclick = async () => {
    if (st === 'done') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = I('cloud') + 'Aus Cloud löschen?'; return; }
      const r = await rw.cloud.remove(c.id); toast(r.ok ? 'Aus der Cloud entfernt (bleibt auf dem PC)' : r.error);
    } else { await rw.cloud.upload(c.id); toast('Wird hochgeladen …'); }
  };
}
function ticks(d) {
  const steps = [5, 10, 15, 30, 60, 120, 300];
  const st = steps.find(s => d / s <= 10) || 600;
  let out = '';
  for (let t = 0; t <= d + 0.01; t += st) out += `<span style="left:${t / d * 100}%">${fmtT(t)}</span>`;
  return out;
}

// ---------- screenshots ----------
function renderShots() {
  const el = $('#page-shots');
  const list = S.library.shots, keep = $('#sg');
  el.innerHTML = `<div class="head"><h1>Screenshots</h1><div class="sub">${list.length} Bilder · <span class="kbd">${esc(S.settings.hotkeyShot)}</span> drücken</div><div class="grow"></div>
    <button class="btn" id="tshot">${I('cam')}Jetzt testen</button><button class="btn" id="openF2">${I('folder')}Ordner</button></div>
    ${list.length ? '<div id="sg"></div>'
      : `<div class="empty glass fade-in"><div class="big">${I('cam')}</div><h2>Noch keine Screenshots</h2><p>Drück <b>${esc(S.settings.hotkeyShot)}</b> – egal in welchem Spiel. Der Screenshot landet sofort hier.</p></div>`}`;
  $('#openF2').onclick = () => rw.openFolder();
  $('#tshot').onclick = () => rw.testShot();
  if (!list.length) return;
  if (keep) $('#sg').replaceWith(keep);
  syncList($('#sg'), 'sgrid', list.map(s => [s.id, `<div class="shot" style="background-image:url('${s.url}')" data-id="${s.id}"><span>${s.game ? esc(s.game) + ' · ' : ''}${fmtDate(s.created)}</span></div>`]), (d, id) => { d.onclick = () => lightbox(id); });
}
function lightbox(id) {
  const s = S.library.shots.find(x => x.id === id); if (!s) return;
  const lb = $('#lightbox'); lb.hidden = false;
  lb.innerHTML = `<div><img src="${s.url}"><div class="lb-bar"><button class="btn" id="lbs">${I('export')}Teilen</button><button class="btn" id="lbr">${I('folder')}Im Ordner</button><button class="btn danger" id="lbd">${I('trash')}Löschen</button><button class="btn primary" id="lbc">Schließen</button></div></div>`;
  $('#lbc').onclick = () => lb.hidden = true;
  lb.onclick = e => { if (e.target === lb) lb.hidden = true; };
  $('#lbs').onclick = e => teilen(s.file, e.currentTarget);
  $('#lbr').onclick = () => rw.reveal('shot', id);
  $('#lbd').onclick = async () => { S.library = await rw.remove('shot', id); lb.hidden = true; counts(); renderShots(); };
}

// ---------- settings ----------
function ramMB(s) {
  const n = S.native, t = s.resolution === 'native' ? n : { w: Math.round(n.w * Math.min(+s.resolution, n.h) / n.h), h: Math.min(+s.resolution, n.h) };
  const base = { normal: 12, high: 22, ultra: 40 }[s.quality] || 22;
  const br = Math.max(4, Math.round(base * Math.pow(t.w * t.h / 2073600, 0.85) * (s.fps >= 60 ? 1 : 0.65)));
  const sec = s.bufferMin * 60 + 5;
  return { mb: Math.round(br / 8 * sec + 0.192 * sec + 60), br, t };
}
function ramBlock(s) {
  const r = ramMB(s), totalMB = S.totalRamGB * 1024;
  return `<div class="ram"><div class="rt"><b>${fmtRam(r.mb)}</b><span>RAM für ${s.bufferMin} Min · ${r.t.h}p${s.fps} · ${r.br} Mbit/s</span></div>
    <div class="rbar"><i style="width:${Math.min(100, r.mb / totalMB * 100).toFixed(1)}%"></i></div>
    <div class="rnote">${fmtRam(r.mb)} von ${S.totalRamGB} GB Arbeitsspeicher (${(r.mb / totalMB * 100).toFixed(1).replace('.', ',')} %) – nur solange Rewind läuft.</div></div>`;
}
const SIZES = [['keys', 'Zahlen', 'Tasten 1–0'], ['normal', 'Normal', 'Nur Text'], ['slim', 'Schmal', 'Eine Zeile'],
  ['bars', 'Balken', 'Ohne Zahlen'], ['dots', 'Punkte', 'Ohne Zahlen'], ['wave', 'Welle', 'Ohne Zahlen'], ['line', 'Leiste', 'Ohne Zahlen'], ['segs', 'Akku', 'Läuft leer'], ['orbit', 'Kreis', 'Läuft leer'],
  ['mini', 'Mini', 'Nur der Ring'], ['full', 'Groß', 'Text und Zahlen']];
const SOUNDS = [['glass', 'Glas', 'heller Akkord'], ['shutter', 'Kamera', 'Profi-Auslöser'], ['arcade', 'Arcade', '8-Bit Coin'], ['pop', 'Bubble', 'weiches Plopp'], ['synth', 'Synth', 'Neon-Akkord'], ['whoosh', 'Whoosh', 'Luftzug + Bass'], ['pling', 'Kalimba', 'sanftes Pling'], ['off', 'Aus', 'kein Ton']];
function seg(name, opts, val) { return `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function tg(name, on) { return `<div class="toggle ${on ? 'on' : ''}" data-tg="${name}"></div>`; }
function keyTile(k, sec) {
  const min = sec % 60 === 0 && sec >= 60;
  return `<div class="kt"><span class="kbd">${k}</span><div class="kin"><input class="field" type="number" min="1" max="${min ? 60 : 3600}" value="${min ? sec / 60 : sec}" data-k="${k}"><select class="field" data-ku="${k}"><option value="s" ${!min ? 'selected' : ''}>Sek</option><option value="m" ${min ? 'selected' : ''}>Min</option></select></div></div>`;
}
async function set(patch, rerender = true) { S.settings = await rw.set(patch); renderStatus(); if (rerender && page === 'settings') renderSettings(true); }

function renderSettings(keepScroll) {
  const el = $('#page-settings'); const sc = el.scrollTop; const s = S.settings;
  const enc = S.status && S.status.encoder ? S.status.encoder : 'wird erkannt …';
  el.innerHTML = `
  <div class="head"><h1>Einstellungen</h1><div class="sub">Alles wird sofort gespeichert</div><div class="grow"></div><button class="btn" id="tpop">${I('rewind')}Popup testen</button></div>
  <div class="sets">
    <div class="sec glass wide">
      <h3><i>${I('cloud')}</i>Clips teilen</h3><p class="desc">Wer deine Clips sehen kann</p>
      <div class="set"><div class="lbl"><b>Freunde sehen meine Clips</b><span>${s.freunde === 'ja' ? 'Neue Clips landen automatisch auf deinem Profil' : 'Aus. Du teilst einzelne Clips mit dem Knopf am Clip'}</span></div>${tg('frSicht', s.freunde === 'ja')}</div>
      <div class="set"><div class="lbl"><b>Clips in die Cloud hochladen</b><span>${S.cloud && S.cloud.auto === false ? 'Aus. Neue Clips bleiben nur auf diesem PC, auch Freunde sehen sie nicht' : 'Für dein Handy und dein Profil'}</span></div>${tg('frCloud', !S.cloud || S.cloud.auto)}</div>
    </div>
    <div class="sec glass">
      <h3><i>${I('rewind')}</i>Aufnahme</h3><p class="desc">Wie weit Rewind zurück speichert</p>
      <div class="set"><div class="lbl"><b>Puffer-Länge</b><span>Standard, wenn du das Popup ignorierst</span></div></div>
      <div class="buflen"><input type="range" id="buf" min="1" max="30" step="1" value="${s.bufferMin}" style="--p:${(s.bufferMin - 1) / 29 * 100}%"><output id="bufo">${s.bufferMin} Min</output></div>
      <div id="ramBox">${ramBlock(s)}</div>
      <div class="set" style="margin-top:8px"><div class="lbl"><b>Aufnahme aktiv</b><span>Läuft im Hintergrund, auch nach PC-Start</span></div>${tg('recording', s.recording)}</div>
      <div class="set"><div class="lbl"><b>Stimme mit aufnehmen</b><span>Dein Mikro landet als eigene Spur unter dem Clip – im Editor löschbar</span></div>${tg('voice', s.voice !== false)}</div>
      <div class="set"><div class="lbl"><b>Monitor für Clips</b><span>Nur dieser Bildschirm landet im Clip</span></div><select class="field" id="clipMon" style="width:190px"><option value="auto">Hauptbildschirm</option></select></div>
    </div>
    <div class="sec glass nohub">
      <h3><i>${I('spark')}</i>Design</h3><p class="desc">So sieht Rewind aus</p>
      <div class="set"><div class="lbl"><b>Helligkeit</b><span>Geht auch oben rechts mit dem Mond</span></div><div class="seg"><button data-dark="0" class="${s.dark ? '' : 'on'}">Hell</button><button data-dark="1" class="${s.dark ? 'on' : ''}">Dunkel</button></div></div>
      <div class="skins">${SKINS.map(([v, n, d]) => `<button class="skin sk-${v} ${(s.skin || 'glass') === v ? 'on' : ''}" data-skin="${v}"><div class="pv"><i></i><s></s><u></u></div><b>${n}</b><span>${d}</span></button>`).join('')}</div>
      ${(s.skin || 'glass') === 'glass' ? `<div class="set" style="margin-top:12px"><div class="lbl"><b>Farbe</b><span>Akzentfarbe von Liquid Glass</span></div><div class="tints">${TINTS.map(([v, c]) => `<button class="tint ${(s.tint || 'blau') === v ? 'on' : ''}" data-tint="${v}" title="${v}" style="background:${c}"></button>`).join('')}</div></div>` : ''}
      <div class="set" style="margin-top:12px"><div class="lbl"><b>App-Logo</b><span>Für Fenster, Taskleiste, Tray und Verknüpfungen</span></div><div class="logos">${[1, 2, 3, 4].map(n => `<button class="logo-o ${(s.logo || 1) === n ? 'on' : ''}" data-logo="${n}"><img src="../assets/logo${n}-256.png"></button>`).join('')}</div></div>
    </div>
    <div class="sec glass">
      <h3><i>${I('spark')}</i>Overlay & Sound</h3><p class="desc">So sieht und klingt das F8-Popup</p>
      <div class="set"><div class="lbl"><b>Popup</b><span>Antippen = Vorschau · 1–0 und Entf gehen immer, auch wenn sie nicht dastehen</span></div></div>
      <div class="looks">${SIZES.map(([v, n, d]) => `<button class="look ps ps-${v} ${(s.popupLook || 'keys') === v ? 'on' : ''}" data-size="${v}"><div class="pv"><u><i></i><b></b><s>${'<q></q>'.repeat(10)}</s></u></div><span>${n}</span><small>${d}</small></button>`).join('')}</div>
      <div class="set" style="margin-top:12px"><div class="lbl"><b>Sound</b><span>Beim Drücken von F8 und beim Speichern</span></div></div>
      <div class="sounds">${SOUNDS.map(([v, n, d]) => `<button class="snd ${(s.clickSound === false ? 'off' : (s.soundPack || 'glass')) === v ? 'on' : ''}" data-snd="${v}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>
    </div>
    <div class="sec glass">
      <h3><i>${I('monitor')}</i>Qualität</h3><p class="desc">HD mit Grafikkarten-Encoder – kaum FPS-Verlust</p>
      <div class="set"><div class="lbl"><b>Auflösung</b><span>Nativ = ${S.native.w}×${S.native.h}</span></div>${seg('resolution', [['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['native', 'Nativ']], s.resolution)}</div>
      <div class="set"><div class="lbl"><b>Bildrate</b><span>60 FPS für flüssige Clips</span></div>${seg('fps', [[30, '30 FPS'], [60, '60 FPS']], s.fps)}</div>
      <div class="set"><div class="lbl"><b>Qualität</b><span>Höher = schärfer, mehr RAM</span></div>${seg('quality', [['normal', 'Gut'], ['high', 'HD'], ['ultra', 'Ultra']], s.quality)}</div>
      <div class="set"><div class="lbl"><b>Encoder</b><span>${esc(enc)}</span></div><button class="btn" id="reenc">Neu erkennen</button></div>
      <div class="set"><div class="lbl"><b>Leistung</b><span>Auto: Wird die CPU zu voll, wechselt Rewind auf die Grafikkarte</span></div>${seg('perf', [['auto', 'Auto'], ['gpu', 'Immer Grafikkarte']], s.perf || 'auto')}</div>
      <div class="perfbox"><i>${I('chip')}</i><span id="perfLive">${esc(perfLine(S.status || {}))}</span></div>
    </div>
    <div class="sec glass wide">
      <h3><i>${I('key')}</i>Tasten</h3><p class="desc">Während das Popup oben ist: Zahl drücken = diese Länge speichern, <span class="kbd">Entf</span> = verwerfen</p>
      <div class="set"><div class="lbl"><b>Clip speichern</b><span>Öffnet das Popup – in jedem Spiel</span></div><div class="hk" data-hk="hotkeyClip">${esc(s.hotkeyClip)}</div></div>
      <div class="set"><div class="lbl"><b>Screenshot</b><span>Speichert sofort ein Bild</span></div><div class="hk" data-hk="hotkeyShot">${esc(s.hotkeyShot)}</div></div>
      <div class="set"><div class="lbl"><b>Popup-Dauer</b><span>Danach wird automatisch die volle Länge gespeichert</span></div>${seg('popupSec', [[3, '3 Sek'], [5, '5 Sek'], [8, '8 Sek']], s.popupSec)}</div>
      <div class="set" style="border:0;padding-bottom:4px"><div class="lbl"><b>Tasten 1 – 0</b><span>Frei einstellbar, z. B. 1 = 10 Sek</span></div><button class="btn ghost" id="kpre1">1–0 = 1–10 Min</button><button class="btn ghost" id="kpre2">Kurz-Preset</button></div>
      <div class="keygrid">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(k => keyTile(k, s.keys[k])).join('')}</div>
    </div>
    <div class="sec glass wide">
      <h3><i>${I('spark')}</i>Events & Clip-Namen</h3><p class="desc">Rewind liest das Fortnite-HUD mit und setzt Events auf die Timeline. Daraus entsteht der Clip-Name, z. B. „Epic Win · 3 Eliminierungen“.</p>
      <div class="set"><div class="lbl"><b>Fortnite-Events erkennen</b><span>Läuft nur, wenn Fortnite offen ist</span></div>${tg('detection', s.detection)}</div>
      <div class="set"><div class="lbl"><b>Dein Fortnite-Name (optional)</b><span>Damit zählen auch Kills aus dem Kill-Feed</span></div><input class="field" id="pname" style="width:220px" placeholder="z. B. Merlin" value="${esc(s.playerName)}"></div>
      <div class="set"><div class="lbl"><b>Auch ohne Fortnite erkennen</b><span>Für andere Spiele mit eigenen Wörtern</span></div>${tg('detectAlways', s.detectAlways)}</div>
      <div class="rules" style="margin-top:8px">${s.rules.map((r, i) => `<div class="rule"><i>${I(r.icon)}</i><div class="rl"><b>${esc(r.label)}</b><span>${esc(r.kw.join(', '))}</span></div>${r.custom ? `<button class="rx" data-rx="${i}" title="Entfernen">${I('x')}</button>` : ''}${tg('rule:' + i, r.on)}</div>`).join('')}</div>
      <div class="addrule"><input class="field" id="nrl" placeholder="Event-Name, z. B. Shockwave gezogen"><input class="field" id="nrk" placeholder="Wörter auf dem Bildschirm, mit Komma getrennt, z. B. SHOCKWAVE"><button class="btn" id="addr">${I('plus')}Hinzufügen</button></div>
    </div>
    <div class="sec glass wide" id="cloudSec">
      <h3><i>${I('phone')}</i>Cloud & Handy-App</h3><p class="desc">Jeder Clip wird als kleine Handy-Version (540p) in dein Firebase hochgeladen. Ist die Cloud voll, fliegt der älteste raus – auf dem PC bleibt alles.</p>
      <div id="cloudStatus"></div>
      <div class="cgrid">
        ${S.cloud && S.cloud.lockedFirebase ? `<div class="ccard locked"><b><em>1</em>Firebase</b><span>Fest eingebaut – kann in der App nicht geändert werden</span><div class="lk">${I('cloud')}<div><b>${esc(S.cloud.firebase.projectId)}</b><span>Login &amp; Clip-Liste</span></div><i>✓</i></div></div>` : `<div class="ccard"><b><em>1</em>Firebase</b><span>Firebase-Konsole → Projekteinstellungen → Web-App → <i>firebaseConfig</i> komplett einfügen</span>
          <textarea class="field ta" id="fbText" spellcheck="false" placeholder="const firebaseConfig = { … };"></textarea>
          <button class="btn" id="fbSave">Firebase speichern</button></div>`}
        <div class="ccard locked"><b><em>2</em>Video-Speicher</b><span>Die Handy-Versionen liegen auch in Firebase – keine Karte, kein zweites Konto</span><div class="lk">${I('phone')}<div><b>Firestore · 540p</b><span>ca. 1 GB gratis</span></div><i>✓</i></div></div>
      </div>
      <div id="cloudAcc"></div>
      <div class="set"><div class="lbl"><b>Clips automatisch hochladen</b><span>Direkt nach dem Speichern, im Hintergrund</span></div>${tg('cloudAuto', !S.cloud || S.cloud.auto)}</div>
      <div class="set"><div class="lbl"><b>Cloud-Limit</b><span>Firebase ist bis 1 GB gratis – 0,9 GB lässt Luft</span></div><input class="field" id="climit" type="number" min="0.1" max="1" step="0.1" style="width:80px" value="${S.cloud ? S.cloud.limitGB : 0.9}"><span style="color:var(--mute)">GB</span></div>
      <div class="set"><div class="lbl"><b>Handy-App</b><span>Erstellt den Ordner „Rewind Handy-App“ in Dokumente – den lädst du auf Netlify Drop hoch</span></div><button class="btn" id="ctest">Verbindung testen</button><button class="btn primary" id="cexp">${I('phone')}Handy-App exportieren</button></div>
    </div>
    <div class="sec glass">
      <h3><i>${I('folder')}</i>Speicherort</h3><p class="desc">Clips als MP4, Screenshots als PNG</p>
      <div class="folder"><code>${esc(s.folder)}</code><button class="btn" id="chf">Ändern</button><button class="btn" id="opf">Öffnen</button></div>
    </div>
    <div class="sec glass">
      <h3><i>${I('chip')}</i>System</h3><p class="desc">Rewind v${esc(S.version)}</p>
      <div class="set nohub"><div class="lbl"><b>Mit Windows starten</b><span>Startet unsichtbar im Hintergrund</span></div>${tg('autostart', s.autostart)}</div>
      <div class="set nohub"><div class="lbl"><b>Updates</b><span>Rewind schaut selbst auf GitHub nach neuen Versionen</span></div><span class="pill" id="updPill">${S.update ? 'v' + esc(S.update.version) + ' bereit' : 'Aktuell'}</span><button class="btn" id="updChk">Jetzt suchen</button></div>
      <div class="set"><div class="lbl"><b>Einrichtung</b><span>Assistent erneut starten</span></div><button class="btn" id="resetup">Starten</button></div>
      <div class="set nohub"><div class="lbl"><b>Rewind beenden / deinstallieren</b><span>Clips bleiben erhalten</span></div><button class="btn" id="quit">Beenden</button><button class="btn danger" id="uninst">Deinstallieren</button></div>
    </div>
  </div>`;
  if (keepScroll) el.scrollTop = sc;
  const buf = $('#buf');
  buf.oninput = () => {
    const v = +buf.value; buf.style.setProperty('--p', (v - 1) / 29 * 100 + '%'); $('#bufo').textContent = v + ' Min';
    $('#ramBox').innerHTML = ramBlock({ ...s, bufferMin: v });
  };
  buf.onchange = () => set({ bufferMin: +buf.value });
  $$('[data-seg]', el).forEach(g => $$('button', g).forEach(b => b.onclick = () => {
    const k = g.dataset.seg; const v = ['fps', 'popupSec'].includes(k) ? +b.dataset.v : b.dataset.v; set({ [k]: v });
  }));
  $$('[data-tg]', el).forEach(t => t.onclick = () => {
    const k = t.dataset.tg; t.classList.toggle('on');
    if (k.startsWith('rule:')) { const rules = s.rules.map(r => ({ ...r })); rules[+k.slice(5)].on = t.classList.contains('on'); set({ rules }, false); }
    else set({ [k]: t.classList.contains('on') }, false);
  });
  $$('[data-rx]', el).forEach(b => b.onclick = () => { const rules = s.rules.filter((_, i) => i !== +b.dataset.rx); set({ rules }); });
  $('#addr').onclick = () => {
    const label = $('#nrl').value.trim(), kw = $('#nrk').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
    if (!label || !kw.length) return toast('Name und mindestens ein Wort eingeben');
    set({ rules: [...s.rules, { id: 'c' + Date.now().toString(36), label, icon: 'spark', kw, on: true, custom: true }] }); toast('Event hinzugefügt');
  };
  $('#pname').onchange = e => set({ playerName: e.target.value.trim() }, false);
  const saveKeys = () => {
    const keys = { ...s.keys };
    $$('[data-k]', el).forEach(inp => { const k = inp.dataset.k, u = $(`[data-ku="${k}"]`, el).value; const n = Math.max(1, +inp.value || 1); keys[k] = u === 'm' ? n * 60 : n; });
    set({ keys }, false);
  };
  $$('[data-k], [data-ku]', el).forEach(i => i.onchange = saveKeys);
  $('#kpre1').onclick = () => set({ keys: { 1: 60, 2: 120, 3: 180, 4: 240, 5: 300, 6: 360, 7: 420, 8: 480, 9: 540, 0: 600 } });
  $('#kpre2').onclick = () => set({ keys: { 1: 10, 2: 20, 3: 30, 4: 45, 5: 60, 6: 120, 7: 180, 8: 300, 9: 420, 0: 600 } });
  $$('[data-hk]', el).forEach(h => h.onclick = () => listenHotkey(h));
  $('#updChk').onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Sucht …'; const r = await rw.checkUpdate(); b.disabled = false; b.textContent = 'Jetzt suchen'; if (r.update) { S.update = r.update; renderUpdate(); openUpd(); } else toast(r.ok ? 'Du hast die neueste Version' : 'Keine Verbindung zu GitHub'); };
  $('#reenc').onclick = async () => { await rw.restartRec(); toast('Encoder wird neu erkannt …'); };
  $('#tpop').onclick = () => rw.testPopup();
  $$('[data-diag]', el).forEach(b => b.onclick = async () => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); S.diag = await rw.diagSet(b.dataset.diag, on); toast(on ? 'Wieder an' : 'Aus – jetzt im Vollbild testen'); });
  $$('[data-size]', el).forEach(b => b.onclick = async () => { $$('[data-size]', el).forEach(x => x.classList.toggle('on', x === b)); await set({ popupLook: b.dataset.size }, false); rw.previewPopup(); });
  $$('[data-dark]', el).forEach(b => b.onclick = () => { if ((b.dataset.dark === '1') !== !!S.settings.dark) toggleDark(); });
  $$('[data-skin]', el).forEach(b => b.onclick = async () => { await set({ skin: b.dataset.skin }, true); applySkin(S.settings); });
  $$('[data-tint]', el).forEach(b => b.onclick = async () => { $$('[data-tint]', el).forEach(x => x.classList.toggle('on', x === b)); await set({ tint: b.dataset.tint }, false); applySkin(S.settings); });
  $$('[data-logo]', el).forEach(b => b.onclick = async () => { $$('[data-logo]', el).forEach(x => x.classList.toggle('on', x === b)); await set({ logo: +b.dataset.logo }, false); applySkin(S.settings); });
  $$('[data-snd]', el).forEach(b => b.onclick = async () => { $$('[data-snd]', el).forEach(x => x.classList.toggle('on', x === b)); await set({ soundPack: b.dataset.snd, clickSound: b.dataset.snd !== 'off' }, false); rw.previewPopup(); });
  $('#chf').onclick = async () => { S.settings = await rw.chooseFolder(); renderSettings(true); };
  $('#opf').onclick = () => rw.openFolder();
  $('#resetup').onclick = () => openSetup(0);
  bindCloud();
  const cm = $('#clipMon');
  if (cm) rw.rec.displays().then(ds => {
    cm.innerHTML = '<option value="auto">Hauptbildschirm</option>' + ds.map(d => `<option value="${d.idx}">${esc(d.name)}${d.primary ? ' (Haupt)' : ''} · ${d.w}×${d.h}</option>`).join('');
    cm.value = s.clipMonitor === undefined ? 'auto' : String(s.clipMonitor);
    cm.onchange = () => { set({ clipMonitor: cm.value === 'auto' ? 'auto' : +cm.value }, false); toast('Clip-Monitor gespeichert'); };
  });
  $('#quit').onclick = () => rw.quit();
  $('#uninst').onclick = () => rw.uninstall();
}
function listenHotkey(h) {
  if (h.classList.contains('listen')) return;
  const old = h.textContent; h.classList.add('listen'); h.textContent = 'Taste drücken …';
  const map = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: null };
  const onKey = async e => {
    e.preventDefault();
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    window.removeEventListener('keydown', onKey, true); h.classList.remove('listen');
    if (e.key === 'Escape') { h.textContent = old; return; }
    let k = e.key in map ? map[e.key] : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    const acc = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
    if (/^[0-9]$/.test(acc) || acc === 'Delete') { h.textContent = old; return toast('Zahlen und Entf sind fürs Popup reserviert'); }
    if (!(await rw.testHotkey(acc))) { h.textContent = old; return toast(`${acc} ist schon belegt`); }
    set({ [h.dataset.hk]: acc }); toast(`${acc} gespeichert`);
  };
  window.addEventListener('keydown', onKey, true);
}

// ---------- setup wizard ----------
function openSetup(step) {
  const box = $('#setup'); box.hidden = false;
  const s = { ...S.settings };
  const QUAL = [
    { id: 'smooth', t: 'Flüssig', d: '720p · 60 FPS', v: { resolution: '720', fps: 60, quality: 'high' } },
    { id: 'hd', t: 'HD', d: '1080p · 60 FPS', v: { resolution: '1080', fps: 60, quality: 'high' }, rec: true },
    { id: 'ultra', t: 'Ultra', d: 'Nativ · 60 FPS · max. Bitrate', v: { resolution: 'native', fps: 60, quality: 'ultra' } },
  ];
  const PRE = [
    { t: '1 = 1 Min … 0 = 10 Min', keys: { 1: 60, 2: 120, 3: 180, 4: 240, 5: 300, 6: 360, 7: 420, 8: 480, 9: 540, 0: 600 } },
    { t: 'Kurz: 1 = 10 Sek … 0 = 10 Min', keys: { 1: 10, 2: 20, 3: 30, 4: 45, 5: 60, 6: 120, 7: 180, 8: 300, 9: 420, 0: 600 } },
  ];
  let q = QUAL.find(x => x.v.resolution === s.resolution && x.v.quality === s.quality) || QUAL[1];
  let pre = JSON.stringify(s.keys) === JSON.stringify(PRE[1].keys) ? 1 : 0;
  const N = 6; let fr = s.freunde !== 'nein';
  function draw() {
    const steps = `<div class="steps">${Array.from({ length: N }, (_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>`;
    let body = '';
    if (step === 0) body = `<div class="hero"><img src="../assets/icon.png"><div><h2>Willkommen bei Rewind</h2><p class="lead" style="margin:0">Rewind nimmt im Hintergrund auf und speichert deine besten Momente, wann immer du willst. Die Einrichtung dauert 30 Sekunden.</p></div></div>
      <div class="feat"><div><span class="kbd">${esc(s.hotkeyClip)}</span><b>Clip speichern</b><span>Popup oben, du spielst einfach weiter</span></div><div><span class="kbd">1–0</span><b>Länge wählen</b><span>Oder ignorieren = volle Länge. Entf = verwerfen</span></div><div><span class="kbd">${esc(s.hotkeyShot)}</span><b>Screenshot</b><span>Sofort gespeichert, egal welches Spiel</span></div></div>`;
    if (step === 1) body = `<h2>Sollen deine Freunde deine Clips sehen können?</h2><p class="lead">${FTEXT}</p><div class="qcards zwei"><div class="qcard ${fr ? 'on' : ''}" data-frq="1"><b>Ja</b><span>Neue Clips kommen auf dein Profil</span></div><div class="qcard ${fr ? '' : 'on'}" data-frq="0"><b>Nein</b><span>Du teilst nur einzelne Clips selbst</span></div></div>`;
    if (step === 2) body = `<h2>Wie weit zurück?</h2><p class="lead">So viele Minuten hält Rewind immer bereit. Mehr Minuten brauchen mehr Arbeitsspeicher (RAM).</p>
      <div class="buflen"><input type="range" id="wbuf" min="1" max="30" value="${s.bufferMin}" style="--p:${(s.bufferMin - 1) / 29 * 100}%"><output id="wbo">${s.bufferMin} Min</output></div><div id="wram">${ramBlock(s)}</div>`;
    if (step === 3) body = `<h2>Qualität</h2><p class="lead">Rewind nutzt deine Grafikkarte (NVENC/AMF), damit deine FPS im Spiel oben bleiben.</p>
      <div class="qcards">${QUAL.map(x => `<div class="qcard ${x.id === q.id ? 'on' : ''}" data-q="${x.id}">${x.rec ? '<em>EMPFOHLEN</em>' : ''}<b>${x.t}</b><span>${x.d}</span></div>`).join('')}</div><div id="wram2" style="margin-top:14px">${ramBlock(s)}</div>`;
    if (step === 4) body = `<h2>Tasten 1 – 0</h2><p class="lead">Wenn nach <span class="kbd">${esc(s.hotkeyClip)}</span> das Popup oben ist, wählst du mit einer Zahl, wie viel gespeichert wird. Später frei änderbar.</p>
      <div class="presets">${PRE.map((p, i) => `<div class="preset ${i === pre ? 'on' : ''}" data-p="${i}"><b>${p.t}</b><div class="mini">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(k => `<span><i>${k}</i>${fmtDur(p.keys[k]).replace(' Min', 'm').replace(' Sek', 's')}</span>`).join('')}</div></div>`).join('')}</div>`;
    if (step === 5) body = `<div class="hero"><img src="../assets/icon.png"><div><h2>Fertig!</h2><p class="lead" style="margin:0">Rewind läuft jetzt im Hintergrund. Schließ das Fenster einfach, es nimmt weiter auf. Öffnen kannst du es über das Symbol unten rechts in der Taskleiste.</p></div></div>
      <div class="set" style="border:0"><div class="lbl"><b>Mit Windows starten</b><span>Super schnell und unsichtbar im Hintergrund</span></div>${tg('w-auto', s.autostart)}</div>
      <div class="set"><div class="lbl"><b>Fortnite-Events erkennen</b><span>Eliminierungen, Victory Royale, Pirate Token …</span></div>${tg('w-det', s.detection)}</div>`;
    box.innerHTML = `<div class="wiz glass fade-in">${steps}<div class="fade-in" style="animation-delay:.05s">${body}</div>
      <div class="foot">${step > 0 ? '<button class="btn ghost" id="wb">Zurück</button>' : ''}<div class="grow"></div>${step < N - 1 ? '<button class="btn ghost" id="wskip">Überspringen</button>' : ''}<button class="btn primary" id="wn">${step === 0 ? 'Los geht’s' : step === N - 1 ? 'Rewind starten' : 'Weiter'}</button></div></div>`;
    const wb = $('#wbuf');
    if (wb) wb.oninput = () => { s.bufferMin = +wb.value; wb.style.setProperty('--p', (s.bufferMin - 1) / 29 * 100 + '%'); $('#wbo').textContent = s.bufferMin + ' Min'; $('#wram').innerHTML = ramBlock(s); };
    $$('[data-frq]', box).forEach(c => c.onclick = () => { fr = c.dataset.frq === '1'; draw(); });
    $$('.qcard[data-q]', box).forEach(c => c.onclick = () => { q = QUAL.find(x => x.id === c.dataset.q); Object.assign(s, q.v); draw(); });
    $$('.preset', box).forEach(c => c.onclick = () => { pre = +c.dataset.p; s.keys = PRE[pre].keys; draw(); });
    $$('[data-tg]', box).forEach(t => t.onclick = () => { t.classList.toggle('on'); if (t.dataset.tg === 'w-auto') s.autostart = t.classList.contains('on'); else s.detection = t.classList.contains('on'); });
    if ($('#wb')) $('#wb').onclick = () => { step--; draw(); };
    if ($('#wskip')) $('#wskip').onclick = () => { step = N - 1; draw(); };
    $('#wn').onclick = async () => {
      if (step === 3) Object.assign(s, q.v);
      if (step === 4) s.keys = PRE[pre].keys;
      if (step < N - 1) { step++; draw(); return; }
      S.settings = await rw.set({ bufferMin: s.bufferMin, resolution: s.resolution, fps: s.fps, quality: s.quality, keys: s.keys, autostart: s.autostart, detection: s.detection, freunde: fr ? 'ja' : 'nein', setupDone: true });
      box.hidden = true; renderStatus(); go(page === 'player' ? 'clips' : page); toast(`Bereit – drück ${S.settings.hotkeyClip} im Spiel`);
    };
  }
  draw();
}


// ---------- cloud settings ----------
function fbText(fb) { return 'const firebaseConfig = {\n' + Object.entries(fb).map(([k, v]) => `  ${k}: "${v}",`).join('\n') + '\n};'; }
function gb(b) { return (b / 1e9).toFixed(b < 1e10 ? 2 : 1).replace('.', ',') + ' GB'; }
function renderCloudStatus() {
  const box = $('#cloudStatus'); if (!box) return;
  const c = S.cloud || {};
  let state = !c.configured ? ['Nicht eingerichtet', c.lockedFirebase ? 'Konto erstellen oder anmelden' : 'Schritt 1–3 ausfüllen'] : !c.loggedIn ? ['Nicht angemeldet', 'Konto erstellen oder anmelden'] : [c.auto ? 'Verbunden' : 'Verbunden · Auto-Upload aus', c.email];
  const st = c.stats;
  const pct = st ? Math.min(100, st.usedBytes / st.limitBytes * 100) : 0;
  box.innerHTML = `<div class="cstat">
    <div class="cs-l"><span class="dot ${c.configured && c.loggedIn ? 'rec' : ''}"></span><div><b>${esc(state[0])}</b><span>${esc(state[1] || '')}</span></div></div>
    <div class="cs-m">${st ? `<div class="cs-u"><b>${gb(st.usedBytes)}</b> von ${gb(st.limitBytes)} · ${st.count} Clips</div><div class="rbar"><i style="width:${pct}%"></i></div>` : c.loggedIn ? '<button class="btn ghost" id="cstats">Speicher laden</button>' : ''}</div>
    <div class="cs-r">${c.current ? `<span class="pill">${I('cloudUp')}${esc(c.current.stage)} ${c.current.p}% · ${esc(c.current.title)}</span>` : c.queued ? `<span class="pill">${c.queued} in der Warteschlange</span>` : c.last ? `<span class="pill">${c.last.ok ? '✓ ' + esc(c.last.title) : '✗ ' + esc(c.last.msg)}</span>` : ''}</div>
  </div>`;
  const b = $('#cstats'); if (b) b.onclick = async () => { const r = await rw.cloud.stats(); if (!r.ok) toast(r.error); };
  const acc = $('#cloudAcc');
  if (acc) {
    acc.innerHTML = c.loggedIn
      ? `<div class="set"><div class="lbl"><b><em class="num">3</em>Konto</b><span>Angemeldet als ${esc(c.email)} – mit diesem Konto auch in der Handy-App anmelden</span></div><button class="btn" id="cout">Abmelden</button></div>`
      : `<div class="set"><div class="lbl"><b><em class="num">3</em>Konto</b><span>Gleiches Konto später in der Handy-App benutzen</span></div><input class="field" id="cmail" type="email" placeholder="E-Mail" style="width:200px"><input class="field" id="cpw" type="password" placeholder="Passwort" style="width:150px"><button class="btn" id="cin">Anmelden</button><button class="btn primary" id="cup">Konto erstellen</button></div>`;
    const auth = async kind => {
      const r = await rw.cloud.auth(kind, $('#cmail').value.trim(), $('#cpw').value);
      if (!r.ok) return toast(r.error, 4000);
      S.cloud = r.data; renderCloudStatus(); toast(kind === 'signup' ? 'Konto erstellt' : 'Angemeldet');
      rw.cloud.stats().then(x => { if (x.ok) { S.cloud = x.data; renderCloudStatus(); } });
    };
    if ($('#cin')) { $('#cin').onclick = () => auth('signin'); $('#cup').onclick = () => auth('signup'); }
    if ($('#cout')) $('#cout').onclick = async () => { const r = await rw.cloud.signOut(); S.cloud = r.data; renderCloudStatus(); };
  }
}
function bindCloud() {
  $('[data-tg="frSicht"]').onclick = async () => { const ja = S.settings.freunde !== 'ja'; await setzFreunde(ja); renderSettings(true); if (ja && !(S.cloud && S.cloud.loggedIn)) toast('Mach dir unter „Profil“ noch ein Konto', 4000); };
  $('[data-tg="frCloud"]').onclick = async () => { const r = await rw.cloud.save({ auto: !(S.cloud && S.cloud.auto) }); if (r.ok) S.cloud = r.data; renderSettings(true); };
  renderCloudStatus();
  const save = async (p, msg) => { const r = await rw.cloud.save(p); if (!r.ok) return toast(r.error, 4000); S.cloud = r.data; renderCloudStatus(); toast(msg); };
  if ($('#fbSave')) $('#fbSave').onclick = () => save({ firebaseText: $('#fbText').value }, 'Firebase gespeichert');
  if ($('#r2Save')) $('#r2Save').onclick = () => save({ r2: { accountId: $('#r2acc').value, bucket: $('#r2bucket').value, accessKey: $('#r2key').value, secret: $('#r2sec').value, publicUrl: $('#r2url').value } }, 'R2 gespeichert');
  $('#climit').onchange = e => save({ limitGB: +e.target.value }, 'Limit gespeichert');
  const t = $('[data-tg="cloudAuto"]');
  t.onclick = () => { t.classList.toggle('on'); save({ auto: t.classList.contains('on') }, t.classList.contains('on') ? 'Auto-Upload an' : 'Auto-Upload aus'); };
  $('#ctest').onclick = async () => {
    const b = $('#ctest'); b.textContent = 'Teste …';
    const r = await rw.cloud.test(); b.textContent = 'Verbindung testen';
    toast(r.ok ? r.data.join(' · ') : r.error, 5000);
  };
  $('#cexp').onclick = async () => { const r = await rw.cloud.export(); toast(r.ok ? 'Handy-App liegt in Dokumente → Rewind Handy-App' : r.error, 4500); };
}


// ---------- Recording ----------
let displays = null;
function recSettings() { return (S.rec && S.rec.settings) || { monitor: 0, fps: 60, quality: 'high', countdown: 3, maxMin: 0, cursor: true, indicator: true, audio: true }; }
async function setRec(patch) { S.rec = await rw.rec.set(patch); renderRecording(true); }
function renderRecHero() {
  const box = $('#rhero'); if (!box) return;
  const st = S.rec || {}, rs = recSettings(), on = st.state === 'rec';
  const d = displays && displays[rs.monitor];
  box.innerHTML = `
    <button class="recbtn ${on ? 'on' : ''}" id="recbtn" title="${on ? 'Stoppen' : 'Aufnahme starten'}">${on ? I('stop') : I('recdot')}</button>
    <div class="rinfo">${on ? `<div class="tm" id="rtm">00:00</div><p>Aufnahme läuft · <span class="kbd">${esc(S.settings.hotkeyClip)}</span> oder Knopf = stoppen & speichern</p>`
      : st.state === 'countdown' ? `<h2>Countdown …</h2><p>Gleich geht’s los</p>` : st.state === 'saving' ? `<h2>Wird gespeichert …</h2><p>Einen Moment</p>`
      : `<h2>Bildschirm aufnehmen</h2><p>Klick auf den Knopf – oder überall <span class="kbd">${esc(S.settings.hotkeyClip)}</span> <b>2 Sekunden halten</b>. ${rs.countdown ? 'Nach ' + rs.countdown + ' Sek. Countdown startet' : 'Dann startet'} die Aufnahme, nochmal <span class="kbd">${esc(S.settings.hotkeyClip)}</span> speichert sie.</p>`}</div>
    <div class="rchips">
      <span>${I('monitor')}${d ? esc(d.name) : 'Monitor ' + (rs.monitor + 1)}</span><span>${I('film')}${rs.fps} FPS · ${({ normal: 'Gut', high: 'HD', ultra: 'Ultra' })[rs.quality]}</span>
      <span>${I('timer')}${rs.countdown ? rs.countdown + ' s Countdown' : 'Kein Countdown'}</span><span>${I('clock' in ICONS ? 'clock' : 'timer')}${rs.maxMin ? 'Max. ' + rs.maxMin + ' Min' : 'Ohne Limit'}</span>
    </div>`;
  $('#recbtn').onclick = () => on ? rw.rec.stop() : rw.rec.start();
  clearInterval(renderRecHero._iv);
  if (on) renderRecHero._iv = setInterval(() => { const e = $('#rtm'); if (!e) return clearInterval(renderRecHero._iv); const s = Math.floor((Date.now() - st.t0) / 1000); e.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 300);
}
async function renderRecording(keep) {
  const el = $('#page-recording'); const sc = el.scrollTop; const rs = recSettings();
  if (!S.rec) S.rec = await rw.rec.state();
  el.innerHTML = `
    <div class="head"><h1>Recording</h1><div class="sub">Bildschirmaufnahmen · ${(S.library.recs || []).length} gespeichert</div><div class="grow"></div><button class="btn" id="ropen">${I('folder')}Ordner</button></div>
    <div class="rhero glass" id="rhero"></div>
    <div class="sets">
      <div class="sec glass wide"><h3><i>${I('monitor')}</i>Monitor</h3><p class="desc">Welcher Bildschirm aufgenommen wird</p><div class="mons" id="mons"><div style="color:var(--dim);font-size:12.5px">Monitore werden geladen …</div></div></div>
      <div class="sec glass"><h3><i>${I('timer')}</i>Timer</h3><p class="desc">Countdown und automatisches Stoppen</p>
        <div class="set"><div class="lbl"><b>Countdown</b><span>Große 3 · 2 · 1 vor dem Start</span></div>${seg('r-countdown', [[0, 'Aus'], [3, '3 s'], [5, '5 s'], [10, '10 s']], rs.countdown)}</div>
        <div class="set"><div class="lbl"><b>Maximale Länge</b><span>Stoppt & speichert automatisch</span></div>${seg('r-maxMin', [[0, 'Aus'], [5, '5'], [15, '15'], [30, '30'], [60, '60 Min']], rs.maxMin)}</div>
      </div>
      <div class="sec glass"><h3><i>${I('film')}</i>Qualität</h3><p class="desc">Volle Auflösung des Monitors</p>
        <div class="set"><div class="lbl"><b>Bildrate</b><span>60 FPS für Gameplay</span></div>${seg('r-fps', [[30, '30 FPS'], [60, '60 FPS']], rs.fps)}</div>
        <div class="set"><div class="lbl"><b>Qualität</b><span>Höher = schärfer, größere Datei</span></div>${seg('r-quality', [['normal', 'Gut'], ['high', 'HD'], ['ultra', 'Ultra']], rs.quality)}</div>
      </div>
      <div class="sec glass"><h3><i>${I('mic')}</i>Ton & Anzeige</h3><p class="desc">Was mit aufgenommen wird</p>
        <div class="set"><div class="lbl"><b>PC-Ton aufnehmen</b><span>${S.settings.mic ? 'inkl. Mikrofon (siehe Einstellungen)' : 'Mikrofon kannst du in den Einstellungen dazuschalten'}</span></div>${tg('r-audio', rs.audio)}</div>
        <div class="set"><div class="lbl"><b>Mauszeiger zeigen</b><span>Im Video sichtbar</span></div>${tg('r-cursor', rs.cursor)}</div>
        <div class="set"><div class="lbl"><b>REC-Anzeige oben rechts</b><span>Wird nicht mit aufgenommen</span></div>${tg('r-indicator', rs.indicator)}</div>
      </div>
      <div class="sec glass"><h3><i>${I('key')}</i>So geht’s per Taste</h3><p class="desc">Funktioniert in jedem Spiel, App muss nicht offen sein</p>
        <div class="howto" style="grid-template-columns:1fr 1fr">
          <div><span class="kbd">${esc(S.settings.hotkeyClip)}</span><b>2 Sek. halten</b><span>Balken oben füllt sich</span></div>
          <div><span class="kbd">3·2·1</span><b>Countdown</b><span>Dann läuft die Aufnahme</span></div>
          <div><span class="kbd">${esc(S.settings.hotkeyClip)}</span><b>Nochmal drücken</b><span>Stoppt & speichert</span></div>
          <div><span class="kbd">Enter</span><b>Bearbeiten</b><span>Während „Video gespeichert“ da ist</span></div>
        </div></div>
    </div>
    <div class="head" style="margin-top:26px"><h1 style="font-size:22px">Aufnahmen</h1></div>
    <div id="rg"></div>`;
  if (keep) el.scrollTop = sc;
  renderRecHero(); drawRecs();
  $('#ropen').onclick = () => rw.openFolder();
  $$('[data-seg^="r-"]', el).forEach(g => $$('button', g).forEach(b => b.onclick = () => { const k = g.dataset.seg.slice(2); setRec({ [k]: k === 'quality' ? b.dataset.v : +b.dataset.v }); }));
  $$('[data-tg^="r-"]', el).forEach(t => t.onclick = () => { t.classList.toggle('on'); rw.rec.set({ [t.dataset.tg.slice(2)]: t.classList.contains('on') }).then(r => { S.rec = r; renderRecHero(); }); });
  const ds = displays || (displays = await rw.rec.displays());
  const mons = $('#mons'); if (!mons) return;
  mons.innerHTML = ds.length ? ds.map(d => `<div class="mon ${d.idx === rs.monitor ? 'on' : ''}" data-m="${d.idx}"><img src="${d.thumb}"><div><b>${esc(d.name)}${d.primary ? ' · Haupt' : ''}</b><span>${d.w}×${d.h}</span></div></div>`).join('') : '<div style="color:var(--dim)">Keine Monitore gefunden</div>';
  $$('.mon', mons).forEach(m => m.onclick = () => setRec({ monitor: +m.dataset.m }));
  renderRecHero();
}
function drawRecs() {
  const g = $('#rg'); if (!g) return;
  const list = S.library.recs || [];
  if (!list.length) { g.innerHTML = `<div class="empty glass"><div class="big">${I('recdot')}</div><h2>Noch keine Aufnahmen</h2><p>Halte <b>${esc(S.settings.hotkeyClip)}</b> 2 Sekunden oder klick oben auf den großen Knopf.</p></div>`; return; }
  syncList(g, 'grid', list.map(r => [r.id, `
    <div class="card rcard" data-r="${r.id}">
      <div class="thumb" style="background-image:url('${r.thumbUrl || ''}')"><div class="play">${I('play')}</div><div class="dur">${fmtT(r.duration)}</div>${r.exports && r.exports.length ? `<div class="cb">${I('export')}${r.exports.length}</div>` : ''}</div>
      <div class="meta"><div class="ttl">${esc(r.title)}</div><div class="inf"><span>${fmtDate(r.created)}</span>·<span>${fmtSize(r.size || 0)}</span></div></div>
      <div class="acts"><button class="btn primary" data-a="edit">${I('scissors')}Bearbeiten</button><button class="btn" data-a="share" title="Teilen">${I('export')}</button><button class="btn" data-a="dir" title="Im Ordner">${I('folder')}</button><button class="btn danger" data-a="del">${I('trash')}</button></div>
    </div>`]), (c, id) => {
    c.querySelector('.thumb').onclick = () => openEditor('rec', id);
    c.querySelector('[data-a=edit]').onclick = () => openEditor('rec', id);
    c.querySelector('[data-a=share]').onclick = e => teilen(S.library.recs.find(x => x.id === id).file, e.currentTarget);
    c.querySelector('[data-a=dir]').onclick = () => rw.reveal('rec', id);
    c.querySelector('[data-a=del]').onclick = async e => {
      const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = I('trash') + 'Sicher?'; return; }
      S.library = await rw.remove('rec', id); counts(); drawRecs(); toast('Aufnahme gelöscht');
    };
  });
}

// ---------- Editor ----------
let edState = null;
async function openEditor(kind, id) {
  const r = await rw.editor.load(kind, id);
  if (!r.ok) return toast(r.error);
  const it = r.data;
  const prev = it.edit || {};
  edState = { kind, id, it, segs: prev.segs || [{ a: 0, b: it.duration, on: true }], speed: prev.speed || 1, mute: !!prev.mute, height: prev.height || 0, voice: prev.voice || { on: true, vol: 1 }, sel: -1, undo: [] };
  go('editor');
  renderEditor();
}
function edSave() { clearTimeout(edSave._t); edSave._t = setTimeout(() => rw.editor.save(edState.kind, edState.id, { segs: edState.segs, speed: edState.speed, mute: edState.mute, height: edState.height, voice: edState.voice }), 300); }
function edPush() { edState.undo.push(JSON.stringify(edState.segs)); if (edState.undo.length > 60) edState.undo.shift(); }
function edKeepLen() { return edState.segs.filter(s => s.on).reduce((a, s) => a + s.b - s.a, 0) / edState.speed; }
function renderEditor() {
  const el = $('#page-editor'), E = edState, it = E.it; videoWeg(el);
  el.innerHTML = `
    <div class="ed-top">
      <button class="btn backb" id="eback">${I('back')}</button>
      <div class="tt"><h1>${esc(it.title)}</h1><div class="pm">Editor · ${fmtT(it.duration)} Original · ${fmtSize(it.size || 0)}</div></div>
      <button class="btn" id="eshare" title="Das Original teilen">${I('export')}Teilen</button>
      <button class="btn primary" id="eexp">${I('export')}Exportieren</button>
    </div>
    <div class="ed-stage"><video id="ev" src="${it.url}" preload="auto"></video>${it.voiceUrl ? `<audio id="evau" src="${it.voiceUrl}" preload="auto"></audio>` : ''}</div>
    <div class="ed-panel glass">
      <div class="ed-tools">
        <button class="btn pb" id="epp">${I('play')}</button>
        <div class="time"><b id="ecur">0:00</b> / ${fmtT(it.duration)}</div>
        <div class="sep"></div>
        <button class="btn" id="esplit" title="Am Abspielkopf schneiden">${I('scissors')}Schneiden <kbd>S</kbd></button>
        <button class="btn" id="edel" title="Markierten Teil löschen">${I('trash')}Teil löschen <kbd>Entf</kbd></button>
        <button class="btn ghost" id="eundo" title="Rückgängig">${I('undo')}<kbd>Strg+Z</kbd></button>
        <div class="grow"></div>
        ${seg('e-speed', [[0.5, '0.5×'], [1, '1×'], [1.5, '1.5×'], [2, '2×']], E.speed)}
        <button class="btn ${E.mute ? '' : 'ghost'}" id="emute" title="Spiel-Ton an/aus">${I(E.mute ? 'mute' : 'vol')}</button>
        <select class="field" id="eres" style="height:36px">${[[0, 'Original'], [1080, '1080p'], [720, '720p']].map(([v, l]) => `<option value="${v}" ${E.height === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div class="etl" id="etl" style="background-image:url('${it.stripUrl || it.thumbUrl || ''}')"></div>
      ${it.voiceUrl ? `<div class="vlane ${E.voice.on ? '' : 'off'}" id="vlane">
        <div class="vl-wave"><canvas id="vwave"></canvas><div class="vl-tag">${I('mic')}Stimme</div><div class="vl-ph" id="vph"></div></div>
        <div class="vl-ctrl">
          <button class="btn ${E.voice.on ? '' : 'ghost'}" id="vtog" title="Stimme im Clip an/aus">${I(E.voice.on ? 'mic' : 'mute')}${E.voice.on ? 'An' : 'Aus'}</button>
          <input type="range" class="vol" id="vvol" min="0" max="1.5" step="0.01" value="${E.voice.vol}" style="--p:${E.voice.vol / 1.5 * 100}%" title="Lautstärke der Stimme">
          <button class="btn danger" id="vdel" title="Stimme dauerhaft aus diesem Clip löschen">${I('trash')}Stimme löschen</button>
        </div></div>` : `<div class="vlane none">${I('mic')}<span>Keine Stimme in diesem Clip</span></div>`}
      <div class="eticks">${edTicks(it.duration)}</div>
      <div class="ed-sum" id="esum"></div>
      <div class="ed-exp" id="eexps"></div>
    </div>`;
  const v = $('#ev'); v.playbackRate = E.speed; v.muted = E.mute;
  const sprung = ruhig(v, t => { $('#ecur').textContent = fmtT(t); edPlayhead(t); }); $('#eshare').onclick = e => teilen(it.file, e.currentTarget);
  $('#eback').onclick = () => go(E.kind === 'clip' ? 'clips' : 'recording');
  $('#epp').onclick = () => v.paused ? v.play() : v.pause();
  v.onplay = () => $('#epp').innerHTML = I('pause'); v.onpause = () => $('#epp').innerHTML = I('play');
  v.ontimeupdate = () => {
    if (sprung.zieht) return; const t = v.currentTime; $('#ecur').textContent = fmtT(t); edPlayhead();
    if (!v.paused) { // gelöschte Teile beim Abspielen überspringen
      const sg = E.segs.find(s => t >= s.a && t < s.b);
      if (sg && !sg.on) { const nx = E.segs.find(s => s.on && s.a >= sg.b); if (nx) v.currentTime = nx.a; else v.pause(); }
      const last = [...E.segs].reverse().find(s => s.on); if (last && t >= last.b) { v.pause(); v.currentTime = last.b - 0.05; }
    }
  };
  v.onclick = () => v.paused ? v.play() : v.pause();
  $('#esplit').onclick = edSplit; $('#edel').onclick = edDelete; $('#eundo').onclick = edUndo;
  $$('[data-seg="e-speed"] button', el).forEach(b => b.onclick = () => { E.speed = +b.dataset.v; v.playbackRate = E.speed; $$('[data-seg="e-speed"] button', el).forEach(x => x.classList.toggle('on', x === b)); edSum(); edSave(); });
  $('#emute').onclick = () => { E.mute = !E.mute; v.muted = E.mute; $('#emute').innerHTML = I(E.mute ? 'mute' : 'vol'); $('#emute').classList.toggle('ghost', !E.mute); edSave(); };
  $('#eres').onchange = e => { E.height = +e.target.value; edSave(); };
  $('#eexp').onclick = edExport;
  // Stimm-Spur
  const ea = $('#evau');
  if (ea) {
    const vs = syncVoice(v, ea, () => E.voice.on);
    ea.volume = Math.min(1, E.voice.vol);
    $('#vtog').onclick = () => { E.voice.on = !E.voice.on; vs.set(E.voice.on); $('#vlane').classList.toggle('off', !E.voice.on); $('#vtog').innerHTML = I(E.voice.on ? 'mic' : 'mute') + (E.voice.on ? 'An' : 'Aus'); $('#vtog').classList.toggle('ghost', !E.voice.on); edSum(); edSave(); };
    const vv = $('#vvol'); vv.oninput = () => { E.voice.vol = +vv.value; ea.volume = Math.min(1, E.voice.vol); vv.style.setProperty('--p', E.voice.vol / 1.5 * 100 + '%'); edSave(); };
    $('#vdel').onclick = async () => {
      const b = $('#vdel');
      if (!b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = I('trash') + 'Wirklich? Kann nicht rückgängig'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.innerHTML = I('trash') + 'Stimme löschen'; } }, 3500); return; }
      ea.pause(); ea.removeAttribute('src');
      const lv = await rw.voiceDelete(E.id); S.library = lv; E.it.voiceUrl = null; delete E.voice; E.voice = { on: false, vol: 1 };
      toast('Stimme gelöscht – nur noch Spiel-Ton'); renderEditor();
    };
    edWave(it.voiceUrl);
  }
  edDrawTl(); edSum(); edExports();
  const tl = $('#etl');
  let drag = null;
  const tAt = ev => { const r = tl.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * it.duration; };
  tl.onmousedown = ev => {
    const h = ev.target.closest('.trim');
    sprung.start(); if (h) { edPush(); drag = h.dataset.t; return; }
    drag = 'ph'; const t = tAt(ev); sprung.zu(t);
    const i = E.segs.findIndex(s => t >= s.a && t <= s.b); E.sel = i; edDrawTl();
  };
  window.onmousemove = ev => {
    if (!drag || page !== 'editor') return;
    const t = tAt(ev);
    if (drag === 'ph') { sprung.zu(t); return; }
    const kept = E.segs.filter(s => s.on); if (!kept.length) return;
    if (drag === 'l') { const f = E.segs.find(s => s.on); f.a = Math.max(0, Math.min(t, f.b - 0.3)); sprung.zu(f.a); }
    if (drag === 'r') { const l = [...E.segs].reverse().find(s => s.on); l.b = Math.min(it.duration, Math.max(t, l.a + 0.3)); sprung.zu(Math.max(0, l.b - 0.05)); }
    if (!edDrawTl._r) edDrawTl._r = requestAnimationFrame(() => { edDrawTl._r = 0; if (page === 'editor') { edDrawTl(); edSum(); } });
  };
  window.onmouseup = () => { if (!drag) return; if (drag !== 'ph') edSave(); drag = null; sprung.ende(); };
  document.onkeydown = e => {
    if (page !== 'editor' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space') { e.preventDefault(); v.paused ? v.play() : v.pause(); }
    else if (e.key === 's' || e.key === 'S') edSplit();
    else if (e.key === 'Delete' || e.key === 'Backspace') edDelete();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') edUndo();
    else if (e.key === 'ArrowRight') sprung.zu(Math.min(it.duration, sprung.t + (e.shiftKey ? 5 : 1 / 30)));
    else if (e.key === 'ArrowLeft') sprung.zu(Math.max(0, sprung.t - (e.shiftKey ? 5 : 1 / 30)));
    else if (e.key === 'Escape') go(E.kind === 'clip' ? 'clips' : 'recording');
  };
}
// Wellenform der Stimme
let waveData = null;
async function edWave(url) {
  waveData = null;
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    const ac = new OfflineAudioContext(1, 48000, 48000);
    const ab = await ac.decodeAudioData(buf), d = ab.getChannelData(0), N = 600, step = Math.max(1, Math.floor(d.length / N)), out = new Float32Array(N);
    for (let i = 0; i < N; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step && j < d.length; j += 8) { const x = Math.abs(d[j]); if (x > m) m = x; } out[i] = m; }
    const mx = Math.max(.05, ...out); waveData = { peaks: out.map(x => x / mx), dur: ab.duration };
  } catch {}
  edWaveDraw();
}
function edWaveDraw() {
  const cv = $('#vwave'); if (!cv || !edState) return;
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, D = edState.it.duration;
  g.clearRect(0, 0, W, H);
  if (!waveData) { g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, H / 2 - 1, W, 2); return; }
  const P = waveData.peaks, bw = W / P.length;
  for (let i = 0; i < P.length; i++) {
    const t = (i / P.length) * waveData.dur, sg = edState.segs.find(s => t >= s.a && t < s.b);
    const kept = sg ? sg.on : t < D;
    const h = Math.max(1.5 * dpr, P[i] * (H * .8));
    g.fillStyle = kept ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.16)';
    g.fillRect(i * bw * (waveData.dur / D), H / 2 - h / 2, Math.max(1, bw * (waveData.dur / D) - 1), h);
  }
}
window.addEventListener('resize', () => { if (page === 'editor') edWaveDraw(); });
function edTicks(d) { const st = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(x => d / x <= 12) || 1200; let o = ''; for (let t = 0; t <= d + 0.01; t += st) o += `<span style="left:${t / d * 100}%">${fmtT(t)}</span>`; return o; }
function edDrawTl() {
  const E = edState, D = E.it.duration, tl = $('#etl'); if (!tl) return;
  const pct = t => (t / D * 100).toFixed(3) + '%';
  const kept = E.segs.filter(s => s.on);
  const first = kept[0], last = kept[kept.length - 1];
  let h = '';
  // abgeschnittene Bereiche links/rechts abdunkeln
  if (first) h += `<div class="shade" style="left:0;width:${pct(first.a)}"></div><div class="shade" style="left:${pct(last.b)};right:0"></div>`;
  E.segs.forEach((s, i) => { h += `<div class="seg ${s.on ? '' : 'off'} ${i === E.sel ? 'sel' : ''}" style="left:${pct(s.a)};width:calc(${pct(s.b - s.a)})"></div>`; if (i > 0) h += `<div class="cut" style="left:${pct(s.a)}"></div>`; });
  if (first) h += `<div class="trim l" data-t="l" style="left:${pct(first.a)}"></div><div class="trim r" data-t="r" style="left:${pct(last.b)}"></div>`;
  h += `<div class="ph" id="eph"></div>`;
  tl.innerHTML = h; edPlayhead(); edWaveDraw();
}
function edPlayhead(t) { const v = $('#ev'), p = $('#eph'), q = $('#vph'); const x = v ? ((t ?? v.currentTime) / edState.it.duration * 100) + '%' : 0; if (v && p) p.style.left = x; if (v && q) q.style.left = x; }
function edSum() {
  const E = edState, el = $('#esum'); if (!el) return;
  const parts = E.segs.filter(s => s.on).length;
  el.innerHTML = `<span>Ergebnis: <b>${fmtT(edKeepLen())}</b></span><span>${parts} Teil${parts === 1 ? '' : 'e'}</span>${E.speed !== 1 ? `<span>Tempo <b>${E.speed}×</b></span>` : ''}${E.mute ? '<span>ohne Spiel-Ton</span>' : ''}${E.it.voiceUrl ? (E.voice.on ? '<span>mit Stimme</span>' : '<span>ohne Stimme</span>') : ''}<span style="margin-left:auto">Tipp: Teil anklicken → <span class="kbd">Entf</span> löscht ihn</span>`;
}
function edSplit() {
  const E = edState, t = $('#ev').currentTime;
  const i = E.segs.findIndex(s => t > s.a + 0.1 && t < s.b - 0.1); if (i < 0) return toast('Hier kann nicht geschnitten werden');
  edPush(); const s = E.segs[i];
  E.segs.splice(i, 1, { a: s.a, b: t, on: s.on }, { a: t, b: s.b, on: s.on }); E.sel = i + 1;
  edDrawTl(); edSum(); edSave();
}
function edDelete() {
  const E = edState; if (E.sel < 0 || !E.segs[E.sel]) return toast('Zuerst einen Teil in der Zeitleiste anklicken');
  edPush(); const s = E.segs[E.sel]; s.on = !s.on;
  if (!E.segs.some(x => x.on)) { s.on = true; E.undo.pop(); return toast('Mindestens ein Teil muss bleiben'); }
  edDrawTl(); edSum(); edSave();
}
function edUndo() { const E = edState; const u = E.undo.pop(); if (!u) return; E.segs = JSON.parse(u); edDrawTl(); edSum(); edSave(); }
function edExports() {
  const E = edState, box = $('#eexps'); if (!box) return;
  const it = ((E.kind === 'rec' ? S.library.recs : S.library.clips) || []).find(x => x.id === E.id) || E.it;
  const ex = it.exports || [];
  box.innerHTML = ex.length ? ex.slice().reverse().map(x => `<div class="row">${I('export')}<b>Export · ${fmtT(x.duration)} · ${fmtSize(x.size || 0)}</b><span style="color:var(--dim)">${fmtDate(x.created)}</span><button class="btn" data-t="${esc(x.file)}">${I('export')}Teilen</button><button class="btn" data-f="${esc(x.file)}">${I('folder')}Zeigen</button></div>`).join('') : '';
  $$('[data-t]', box).forEach(b => b.onclick = () => teilen(b.dataset.t, b));
  $$('[data-f]', box).forEach(b => b.onclick = () => rw.revealFile(b.dataset.f));
}
async function edExport() {
  const E = edState;
  const ov = document.createElement('div'); ov.className = 'ovl';
  ov.innerHTML = `<div class="box glass"><div class="bring"><svg viewBox="0 0 120 120" width="120" height="120"><circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="6"/><circle id="expArc" cx="60" cy="60" r="54" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-dasharray="339.3" stroke-dashoffset="339.3" style="filter:drop-shadow(0 0 8px #fff);transition:stroke-dashoffset .3s"/></svg><b id="expPct">0%</b></div><h3>Wird exportiert …</h3><p>${fmtT(edKeepLen())} · ${E.height ? E.height + 'p' : 'Original-Qualität'}</p></div>`;
  document.body.appendChild(ov);
  const r = await rw.editor.export(E.kind, E.id, { segments: E.segs, speed: E.speed, mute: E.mute, height: E.height, voice: E.it.voiceUrl && E.voice.on ? { vol: E.voice.vol } : null });
  if (!r.ok) { ov.remove(); return toast('Export fehlgeschlagen: ' + r.error, 5000); }
  ov.querySelector('.box').innerHTML = `<div class="bring"><svg viewBox="0 0 120 120" width="120" height="120"><circle cx="60" cy="60" r="54" fill="none" stroke="#fff" stroke-width="6" style="filter:drop-shadow(0 0 8px #fff)"/></svg><b style="font-size:40px">✓</b></div><h3>Exportiert!</h3><p>${fmtT(r.data.duration)} · ${fmtSize(r.data.size)}</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn" id="xshow">${I('folder')}Im Ordner zeigen</button><button class="btn primary" id="xok">Fertig</button></div>`;
  $('#xshow').onclick = () => rw.revealFile(r.data.file); { const b = document.createElement('button'); b.className = 'btn'; b.innerHTML = I('export') + 'Teilen'; b.onclick = () => teilen(r.data.file, b); $('#xshow').before(b); }
  $('#xok').onclick = () => { ov.remove(); edExports(); };
  S.library = (await rw.state()).library; edExports();
}
