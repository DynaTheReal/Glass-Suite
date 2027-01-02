// Outlook ohne Umweg: Eine unsichtbare Outlook-Seite mit deiner Anmeldung läuft im Hintergrund, auch wenn DynaMail zu ist.
// Gelesen wird nur, was auf der Seite steht. Passwort und Anmeldedaten fasst DynaMail nicht an.
const E = require('electron'), crypto = require('crypto'), fs = require('fs'), path = require('path'), { findeCode, riecht } = require('./codes');
const s = (x, n) => String(x == null ? '' : x).slice(0, n), rein = x => String(x || '').replace(/[\u034f\u200b-\u200f\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim(), ruh = ms => new Promise(r => setTimeout(r, ms)), uidVon = k => parseInt(crypto.createHash('sha1').update(k).digest('hex').slice(0, 12), 16);
const NQ = { ein: '', spam: 'junkemail', weg: 'deleteditems' };
// ---------- Läuft in der Outlook-Seite ----------
const inSeite = f => `(${f})`;
const ZEILEN = `const zeilen=()=>{let r=[...document.querySelectorAll('[data-convid]')];if(!r.length)r=[...document.querySelectorAll('[role=listbox] [role=option]')];return r.filter(e=>!r.some(o=>o!==e&&o.contains(e)))},schl=e=>e.getAttribute('data-convid')||e.id||'';`;
const LISTE = inSeite(`()=>{${ZEILEN}
  const ZR=/^(?:\\d{1,2}:\\d{2}(?:\\s?[AP]M)?|(?:mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?(?:\\s+\\d{1,2}[:.\\/]\\d{1,2}.*)?|\\d{1,2}[.\\/]\\d{1,2}[.\\/]?(?:\\d{2,4})?(?:\\s+\\d{1,2}:\\d{2})?|gestern.*|yesterday.*)$/i;
  const T=(document.body.innerText||'');return {host:location.hostname,pfad:location.pathname,form:/^login\\.|^account\\./.test(location.hostname)||/^\\/login/.test(location.pathname)?!!document.querySelector('input[type=email],input[type=password],input[name=loginfmt],[data-test-id],#r'):false,leer:!!document.querySelector('[id^=EmptyState i]')||/(^|\\n)(nichts|nothing) in |nichts zu sehen|alles erledigt|(ordner|posteingang) ist leer|keine (nachrichten|elemente|mails|e-mails)|all done|nothing (here|to see)|(folder|inbox) is empty|no messages|genießen sie ihr/i.test(T),liste:!!document.querySelector('[role=listbox],[data-convid]'),oben:(()=>{let e=zeilen()[0];while(e&&!(e.scrollHeight>e.clientHeight+40&&/auto|scroll/.test(getComputedStyle(e).overflowY)))e=e.parentElement;if(!e)return true;const o=zeilen()[0].getBoundingClientRect();return e.scrollTop<8&&o.top-e.getBoundingClientRect().top<Math.max(110,o.height*1.5)})(),zeilen:zeilen().map(e=>{
    const lab=e.getAttribute('aria-label')||'',w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),L=[];let n;
    while(n=w.nextNode()){const t=n.nodeValue.replace(/\\s+/g,' ').trim(),p=n.parentElement;if(!t||/^[\\uE000-\\uF8FF\\s]+$/.test(t)||p.closest('[role=img],[role=checkbox],button'))continue;const ti=p.closest('[title]');L.push({t,ti:ti&&e.contains(ti)?ti.getAttribute('title')||'':'',p,f:+getComputedStyle(p).fontWeight||400})}
    const vonE=e.querySelector('[title*="@"]');let n0='',a='';if(vonE){n0=vonE.textContent.trim();a=((vonE.getAttribute('title')||'').match(/[^\\s<>;,]+@[^\\s<>;,]+/)||[''])[0]}
    let R=L.filter(x=>!(vonE&&vonE.contains(x.p)));if(R.length&&/^[A-ZÄÖÜ0-9]{1,2}$/.test(R[0].t))R.shift();const zi=R.findIndex(x=>ZR.test(x.t)&&(x.t.length<24));let z={t:'',ti:''};if(zi>=0){z=R[zi];R.splice(zi,1)}
    R=R.filter(x=>!/^\\[?(entwurf|draft)\\]?$/i.test(x.t)&&!/^\\(?\\d{1,3}\\)?$/.test(x.t));if(!n0&&R.length)n0=R.shift().t;const b=R.shift(),vor=R.map(x=>x.t).join(' ');
    return{key:schl(e),n:n0,a,betr:b?b.t:'',vor,z:z.t,zt:z.ti,neu:/ungelesen|unread/i.test(lab.slice(0,80))||!!(b&&b.f>=600),anh:/anlage|anhang|attachment/i.test(lab)||!!e.querySelector('[data-icon-name*="ttach"]')}}).filter(x=>x.key)}
}`) + '()';
const ROLL = inSeite(`(wie)=>{${ZEILEN}let e=zeilen()[0];while(e&&!(e.scrollHeight>e.clientHeight+40&&/auto|scroll/.test(getComputedStyle(e).overflowY)))e=e.parentElement;if(!e)return false;const v=e.scrollTop;e.scrollTop=wie?v+e.clientHeight*.85:0;return e.scrollTop!==v}`);
const REITER = inSeite(`(i)=>{const r=[...document.querySelectorAll('[role=tab]')].filter(e=>/^(relevant|fokussiert|focused|sonstige|andere|other)/i.test((e.getAttribute('name')||e.textContent||'').trim()));if(i<0)return r.length;if(r[i])r[i].click();return r.length}`);
// Passt auf der Seite auf und meldet sich sofort, wenn oben in der Liste oder am Zähler vom Posteingang etwas passiert
const WACHE = inSeite(`(wort)=>{if(window.__dmW===document.body)return 1;window.__dmW=document.body;${ZEILEN}let v='',b='',t=0;const schau=()=>{t=0;const l=zeilen().slice(0,6).map(e=>schl(e)+(e.getAttribute('aria-label')||'').slice(0,60)).join('|'),z=[...document.querySelectorAll('[role=treeitem]')].filter(e=>/posteingang|inbox/i.test((e.title||'')+(e.getAttribute('aria-label')||'')+e.textContent.slice(0,40))).slice(0,2).map(e=>(e.title||'')+e.textContent).join('|').slice(0,200)+document.title;if(l&&l!==v){const erst=!v;v=l;if(!erst)console.debug(wort+'L')}if(z!==b){const erst=!b;b=z;if(!erst)console.debug(wort+'Z')}};new MutationObserver(()=>{if(!t)t=setTimeout(schau,25)}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','title']});schau();return 2}`);
const KLICK = inSeite(`(k)=>{${ZEILEN}const e=zeilen().find(x=>schl(x)===k);if(!e)return false;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect(),o={bubbles:true,cancelable:true,composed:true,view:window,button:0,clientX:b.left+b.width/2,clientY:b.top+b.height/2};for(const t of['pointerdown','mousedown','pointerup','mouseup','click'])e.dispatchEvent(new(t[0]==='p'?PointerEvent:MouseEvent)(t,o));return true}`);
const TEXTE = `const texte=()=>{${ZEILEN}const z=zeilen(),r=[...document.querySelectorAll('[id^=UniqueMessageBody],[aria-label="Nachrichtentext"],[aria-label="Message body"],[role=document]')].filter(e=>!z.some(x=>x.contains(e)||e.contains(x))&&e.innerText.trim()+e.querySelectorAll('img').length);return r.filter(e=>!r.some(o=>o!==e&&o.contains(e))).slice(0,6)};`;
const TEXT = inSeite(`()=>{${TEXTE}const t=texte();return{html:t.map(e=>e.innerHTML).join('<hr>').slice(0,3e6),text:t.map(e=>e.innerText).join('\\n\\n').slice(0,2e5)}}`) + '()';
// Wem gehört das Konto? Steht im Titel der Seite oder oben am eigenen Bild. Nur zum Auseinanderhalten mehrerer Konten
const WER = inSeite(`()=>{const A=/[^\\s<>;,()]+@(?:outlook|hotmail|live|msn)\\.[a-z.]{2,6}/i;for(const e of document.querySelectorAll('[role=tree],[role=tree] [title],[role=treeitem],#O365_MainLink_Me,[aria-label*="Konto-Manager"],[aria-label*="Account manager"]')){const m=((e.getAttribute('title')||'')+' '+(e.getAttribute('aria-label')||'')).match(A);if(m)return m[0].toLowerCase()}const t=document.title.match(/^.{3,24}?\\s[–-]\\s(.{2,60}?)\\s[–-]\\soutlook/i);if(t)return t[1].trim();for(const e of document.querySelectorAll('#O365_MainLink_Me,[aria-label*="Konto-Manager"],[aria-label*="Account manager"]')){const m=(e.getAttribute('aria-label')||'').match(/(?:für|for)\\s+(.{2,60})$/i);if(m)return m[1].trim()}return''}`) + '()';
// Nur das Gerüst für die Fehlersuche: aus jedem Buchstaben wird x, aus jeder Ziffer 9
const GERUEST = inSeite(`()=>{${ZEILEN}${TEXTE}const m=s=>String(s).replace(/[0-9]/g,'9').replace(/\\p{L}/gu,'x').slice(0,90),O=[],g=(e,t)=>{if(t>14||O.length>420)return;const a=[...e.attributes].filter(x=>!/^(class|style|d|src|href|srcset)$/.test(x.name)).map(x=>x.name+'='+(/^(role|tabindex|data-icon-name|aria-selected|aria-expanded)$/.test(x.name)?x.value.slice(0,40):m(x.value))).join(' ');const tx=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>m(n.nodeValue.trim())).join('|');O.push(' '.repeat(t)+e.tagName+' '+a+(tx?' "'+tx+'"':''));if(e.tagName!=='SVG'&&e.tagName!=='svg')for(const c of e.children)g(c,t+1)};
  const z=zeilen();O.push('host '+location.hostname+' zeilen '+z.length+' convid '+document.querySelectorAll('[data-convid]').length+' listbox '+document.querySelectorAll('[role=listbox]').length+' option '+document.querySelectorAll('[role=option]').length+' tab '+document.querySelectorAll('[role=tab]').length);z.slice(0,2).forEach(e=>g(e,1));if(!z.length){const T=document.body.innerText||'';O.push('fenster '+innerWidth+'x'+innerHeight+' versteckt '+document.hidden+' zeichen '+T.length+' woerter '+['nichts','leer','keine','erledigt','geladen','laden','Fehler','Problem','erneut','Relevant','Sonstige','Posteingang','Inbox','Focused','nothing','empty','loading','error','wrong','genießen','Cookie','Werbung','Premium','Willkommen','Design','offline','Browser'].filter(w=>T.toLowerCase().includes(w.toLowerCase())).join(','));for(const e of document.querySelectorAll('[role=dialog],[role=complementary],[role=main]')){const b=e.getBoundingClientRect();O.push('BEREICH '+Math.round(b.left)+','+Math.round(b.top)+' '+Math.round(b.width)+'x'+Math.round(b.height));const v=O.length;g(e,1);if(O.length>v+130)O.length=v+130}}
  O.push('texte '+texte().length);for(const e of texte()){let p=e;for(let i=0;i<6&&p;i++,p=p.parentElement)O.push('  '.repeat(i)+p.tagName+' role='+p.getAttribute('role')+' id='+m(p.id)+' label='+m(p.getAttribute('aria-label')||''))}return O.join('\\n')}`) + '()';
const SCHREIB = inSeite(`(o)=>{const k=[...document.querySelectorAll('button,[role=button]')].find(b=>/^(senden|send)$/i.test((b.getAttribute('aria-label')||b.getAttribute('name')||b.textContent||'').trim())&&b.getClientRects().length&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'),T=(document.body.innerText||'')+' '+[...document.querySelectorAll('input,textarea')].map(e=>e.value).join(' ')+' '+[...document.querySelectorAll('[title],[aria-label]')].map(e=>(e.title||'')+' '+(e.getAttribute('aria-label')||'')).join(' '),t=T.replace(/\\s+/g,' ').toLowerCase(),r={login:/^login\\./.test(location.hostname)&&!!document.querySelector('input[type=email],input[type=password]'),knopf:!!k,an:t.includes(o.an.toLowerCase()),text:!o.text||t.includes(o.text.toLowerCase())};if(o.klick&&k&&r.an&&r.text){k.click();r.klick=true}return r}`);
// ---------- Läuft in DynaMail ----------
const TAG = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
function netzZeit(z, zt, i) {
  for (const s of [zt, z]) {
    if (!s) continue; const h = s.match(/(\d{1,2}):(\d{2})\s*([AP]M)?/i), st = h ? (+h[1] % (h[3] ? 12 : 24)) + (/pm/i.test(h[3] || '') ? 12 : 0) : 12, mi = h ? +h[2] : 0, j = new Date(); let m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})?/);
    if (m) { const d = new Date(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : j.getFullYear(), m[2] - 1, +m[1], st, mi); if (!m[3] && d > Date.now() + 864e5) d.setFullYear(d.getFullYear() - 1); return +d - i; }
    if (m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/)) return +new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], m[1] - 1, +m[2], st, mi) - i;
    const w = s.match(/^(sun|mon|tue|wed|thu|fri|sat|so|mo|di|mi|do|fr|sa)/i), d = new Date(); d.setHours(st, mi, 0, 0); if (/^(gestern|yesterday)/i.test(s)) return +d - 864e5 - i; if (w) { let n = (d.getDay() - TAG[w[1].toLowerCase()] + 7) % 7; if (!n && d > Date.now()) n = 7; return +d - n * 864e5 - i; } if (h) return +d - i;
  }
  return 0;
}

class Netz {
  // x: { neu, log, webp, webm, web, ud, cfg, spiel }
  constructor(k, x) {
    this.k = k; this.x = x; this.l = { ein: [], spam: [], weg: [] }; this.v = {}; this.status = 'verbindet'; this.grund = ''; this.w = null; this.q = ''; this.reihe = Promise.resolve(); this.wartet = 0; this.zeit = {}; this.tab = 0; this.tabs = 0; this.sig = ['', '']; this.da = new Map(); this.aus = false; this.texte = new Map(); this.sicht = false; this.erst = true; this.vers = 0;
    this.fW = path.join(x.ud, `ausgeblendet-${k.id}.json`); this.fT = path.join(x.ud, `texte-${k.id}.bin`); try { this.weg = new Map(JSON.parse(fs.readFileSync(this.fW, 'utf8'))); } catch { this.weg = new Map(); }
    try { this.texte = new Map(JSON.parse(E.safeStorage.decryptString(fs.readFileSync(this.fT)))); } catch {}
  }
  setz(st, g) { st = ['an', 'anmelden', 'fehler', 'verbindet'].includes(st) ? st : 'fehler'; if (st === this.status && s(g, 200) === this.grund) return; this.status = st; this.grund = s(g, 200); this.x.neu(); }
  start() { this.lief = true; if (this.l.ein.length) this.status = 'an'; this.x.neu(); if (this.sicht || this.x.cfg().hintergrund !== false) this.auf(); }
  stopp() { this.aus = true; clearTimeout(this.t); clearTimeout(this.sT); if (this.sT) this.sichern(); this.zu(); }
  zu() { clearTimeout(this.t); this.q = ''; if (this.w) { const w = this.w; this.w = null; try { w.destroy(); } catch {} } }
  auf() {
    if (this.w || this.aus) return; const ses = E.session.fromPartition(this.x.webp), w = new E.BrowserWindow({ show: false, frame: false, skipTaskbar: true, enableLargerThanScreen: true, width: 1320, height: 1500, title: 'Outlook im Hintergrund', webPreferences: { partition: this.x.webp, offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
    if (w.webContents.session !== ses) { w.destroy(); this.x.log('Hintergrund braucht DynaTools 1.9.5'); this.t = setTimeout(() => this.auf(), 60000); return; } // älteres DynaTools: wartet, bis es sich aktualisiert hat
    this.w = w; const c = w.webContents; c.setAudioMuted(true); c.setFrameRate(8); c.setWindowOpenHandler(() => ({ action: 'deny' })); c.session.setPermissionRequestHandler((_c, r, ja) => ja(r === 'clipboard-sanitized-write'));
    c.on('render-process-gone', () => { if (this.w !== w) return; this.zu(); this.t = setTimeout(() => this.auf(), 5000); }); this.geboren = Date.now(); this.takt(50);
    this.wort = 'dm' + crypto.randomBytes(9).toString('hex'); c.on('console-message', (e, _l, t) => { const m = String(e && e.message || t || ''); if (this.w === w && m.startsWith(this.wort)) this.blitz(m.endsWith('Z')); });
  }
  // Die Seite hat sich gemeldet: sofort lesen. Nur der Zähler ist anders? Dann liegt die Mail im anderen Reiter (Relevant oder Sonstige)
  blitz(zaehler) { if (zaehler) { this.tabT = Math.min(this.tabT || 0, Date.now() - 60e3); } if (this.bl) return; this.bl = true; this.eil = true; this.tu(async () => { this.bl = false; this.eil = false; if (this.w && this.q === 'ein') await this.kurz().catch(() => {}); }).then(() => { if (zaehler && this.w && !this.wartet) this.takt(250); }); }
  neuLaden() { this.status = 'verbindet'; this.zeit = {}; this.sig = ['', '']; this.zu(); this.x.neu(); this.auf(); }
  ruf(f) { const w = this.w; if (!w || w.isDestroyed()) return Promise.reject(Error('zu')); return Promise.race([w.webContents.executeJavaScript(f, true), ruh(8000).then(() => { throw Error('Outlook antwortet nicht'); })]); }
  tu(f) { const r = this.reihe.then(f, f); this.reihe = r.catch(() => {}); return r; }
  da0(q) { try { const h = this.w.webContents.getURL(); return q === 'ein' ? /\/mail\/(?:0\/)?(?:inbox)?(?:[?#].*)?$/.test(h) : h.includes(NQ[q]); } catch { return false; } }
  async geh(q) {
    if (this.q === q) return; this.q = ''; if (!this.da0(q) || ++this.vers % 4 === 0) { this.w.webContents.loadURL(this.x.webm + NQ[q]).catch(() => {}); await ruh(300); } let form = 0;
    for (let i = 0; i < 300; i++) {
      const r = await this.ruf(LISTE).catch(() => null); if (!this.w) throw Error('zu'); if (r && (/microsoft-365\/outlook/.test(r.pfad) || r.form && ++form > 12)) throw Error('anmelden'); if (r && (!/outlook|127\.0\.0\.1/.test(r.host) || /login/.test(r.host + r.pfad))) { if (i > 150) throw Error('anmelden'); }
      else if (r && this.da0(q) && (r.zeilen.length || (r.liste || r.leer) && i > 30)) { this.vers = 0; this.q = q; if (q === 'ein') { this.tab = 0; this.tabs = await this.ruf(REITER + '(-1)'); } return; } await ruh(150);
    }
    throw Error('liste');
  }
  // Zeilen von der Seite übernehmen. ganz: die Liste ist vollständig, was fehlt, ist weg
  nimm(q, z, ganz, tab = 0) {
    const jetzt = Date.now(), alt = new Map(this.l[q].map(m => [m.key, m])), neu = [], gab = alt.size > 0 || !this.erst; let anders = false;
    z.forEach((r, i) => {
      const key = s(r.key, 400), a = alt.get(key), t0 = netzZeit(r.z, r.zt, i), t = t0 ? t0 + 999 : a ? a.t : jetzt, m = { key, uid: uidVon(key), von: { n: s(r.n, 200), a: s(r.a, 200).toLowerCase() }, betr: s(rein(r.betr), 400), vor: s(rein(r.vor), 180), lang: s(rein(r.vor), 1500), t, neu: !!r.neu, anh: !!r.anh, an: '', kopf: '', tab };
      if (a && Math.abs(a.t - m.t) < 60000) m.t = a.t; if (!a || a.neu !== m.neu || a.vor !== m.vor || a.t !== m.t || a.betr !== m.betr) anders = true; if (gab && (!a || m.t > a.t) && m.t > jetzt - 10 * 60e3) { this.da.set(m.uid, jetzt); if (q === 'ein' && this.beiNeu) setImmediate(() => this.beiNeu(m)); } const h = this.weg.get(m.uid); if (h && m.t > h.t + 999) { this.weg.delete(m.uid); this.merkWeg(); } alt.delete(key); neu.push(m);
    });
    // Fehlt eine Mail, muss sie beim zweiten Hinsehen immer noch fehlen. Sonst war die Seite nur mitten im Neuzeichnen
    const rest = [...alt.values()].filter(m => { if (ganz) return false; if (!(z.length && m.tab === tab && neu.length && m.t > neu[neu.length - 1].t + 60000)) return true; if (!m.fort) m.fort = jetzt; this.sig[tab] = ''; return jetzt - m.fort < 1400; }); if (alt.size !== rest.length) anders = true;
    const ids = new Set(); this.l[q] = [...neu, ...rest].filter(m => !ids.has(m.uid) && ids.add(m.uid)).sort((a, b) => b.t - a.t).slice(0, 120); this.v = { netz: 1 }; if (q === 'ein') this.erst = false;
    if (this.status !== 'an' || anders) { this.status = 'an'; this.grund = ''; this.x.neu(); } return anders;
  }
  async reiter(t) { if (this.tabs < 2 || this.tab === t) return; const v = (await this.ruf(LISTE)).zeilen.map(z => z.key).join(); await this.ruf(REITER + `(${t})`); this.tab = t; for (let i = 0; i < 25; i++) { await ruh(60); const r = await this.ruf(LISTE); if ((r.zeilen.length || r.leer && i > 8) && r.zeilen.map(z => z.key).join() !== v) return; } }
  // Ganze Liste: oben anfangen, ein paar Seiten weiter, bei „Relevant“ und „Sonstige“ beide
  async ganz(q) {
    const M = new Map(), nimm = async t => { const r = await this.ruf(LISTE); for (const z of r.zeilen) if (!M.has(z.key)) M.set(z.key, { ...z, tab: t }); }, n = q === 'ein' ? this.tabs : 0;
    for (let t = Math.max(1, n) - 1; t >= 0; t--) { if (n) await this.reiter(t); await this.ruf(ROLL + '(0)'); await ruh(150); await nimm(t); this.nimm(q, [...M.values()].filter(z => z.tab === t), false, t); for (let i = 0; i < 9 && M.size < 110 && !this.wartet; i++) { if (!await this.ruf(ROLL + '(1)')) break; await ruh(350); await nimm(t); } await this.ruf(ROLL + '(0)'); }
    if (this.wartet) return; const l = [...M.values()]; if (n > 1) { const t1 = new Map(l.map(z => [z.key, z.tab])); this.nimm(q, l, true); for (const m of this.l[q]) m.tab = t1.get(m.key) || 0; } else this.nimm(q, l, true); this.zeit[q] = Date.now();
  }
  async kurz() { this.ruf(WACHE + `(${JSON.stringify(this.wort)})`).catch(() => {}); const r = await this.ruf(LISTE); if (!r.zeilen.length && !r.leer) return; if (!r.oben) { await this.ruf(ROLL + '(0)'); return; } const g = r.zeilen.slice(0, 14).map(z => z.key + z.neu + z.z + z.vor.length).join(); if (g === this.sig[this.tab]) return; this.sig[this.tab] = g; this.nimm('ein', r.zeilen, false, this.tab); }
  takt(ms) { clearTimeout(this.t); if (!this.aus && this.w) this.t = setTimeout(() => this.tu(() => this.runde()).finally(() => { if (this.w) this.takt(this.status === 'anmelden' ? 0 : this.schnell ? 150 : this.ruhig ? 8000 : this.sicht ? 700 : 2000); }), ms || 50); }
  async runde() {
    if (!this.w || this.wartet) return;
    try {
      if (Date.now() - this.geboren > 4 * 36e5 && !this.sicht && !this.schnell) { this.geboren = Date.now(); this.q = ''; this.w.webContents.reload(); await ruh(1500); } this.ruhig = !this.schnell && !this.sicht && !!this.x.spiel(); this.w.webContents.setFrameRate(this.ruhig ? 1 : 8);
      await this.geh('ein'); if (!this.zeit.ein) { await this.ruf(WER).then(n => this.x.name && this.x.name(s(n, 60))).catch(() => {}); await this.ganz('ein'); return; } await this.kurz(); if (this.wartet) return;
      const z = Date.now(); if (this.tabs > 1 && z - (this.tabT || 0) > (this.schnell ? 900 : this.sicht ? 5000 : this.ruhig ? 20000 : 9000)) { this.tabT = z; for (const t of this.schnell ? [this.tab ? 0 : 1] : [1, 0]) { await this.reiter(t); await this.kurz(); } return; } if (this.schnell || this.ruhig) return;
      for (const q of ['spam', 'weg']) if (z - (this.zeit[q] || 0) > (this.zeigt === q ? 60e3 : 45 * 60e3)) { try { await this.geh(q); await this.ganz(q); } catch (e) { if (e.message === 'anmelden' || e.message === 'zu') throw e; this.nimm(q, [], true); } this.zeit[q] = Date.now(); this.q = ''; return; }
      if (z - this.zeit.ein > 10 * 60e3) return await this.ganz('ein'); await this.vorlesen();
    } catch (e) { this.q = ''; if (e.message === 'zu') return; if (e.message === 'anmelden') { this.setz('anmelden', ''); this.zu(); } else { this.x.log('Outlook: ' + e.message); if (!this.l.ein.length) this.setz('fehler', 'Die Liste von Outlook konnte ich nicht lesen'); try { bau(await this.ruf(GERUEST)); } catch {} } }
  }
  // Schon gelesene Mails im Voraus holen, dann öffnen sie sofort. Ungelesene nicht, sonst gelten sie bei Outlook als gelesen
  async vorlesen() { const m = this.l.ein.slice(0, 25).find(m => !m.neu && !this.weg.has(m.uid) && m.tab === this.tab && !this.text(m) && !(this.fehl || (this.fehl = new Set())).has(m.uid)); if (m) { const r = await this.hol('ein', m).catch(() => null); if (!r) this.fehl.add(m.uid); } }
  text(m) { const t = this.texte.get(m.uid); return t && t.t === m.t ? t : null; }
  merkText(m, r) { this.texte.delete(m.uid); this.texte.set(m.uid, { t: m.t, html: r.html, text: s(r.text, 20000) }); while (this.texte.size > 60) this.texte.delete(this.texte.keys().next().value); clearTimeout(this.sT); this.sT = setTimeout(() => this.sichern(), 8000); }
  sichern() { this.sT = null; try { let g = 0; const l = [...this.texte].reverse().filter(([, t]) => (g += t.html.length + t.text.length) < 8e6).reverse(); fs.writeFileSync(this.fT, E.safeStorage.encryptString(JSON.stringify(l))); } catch (e) { this.x.log('Texte: ' + e.message); } }
  async hol(q, m) { try { return await this.hol1(q, m); } finally { await this.ruf(ROLL + '(0)').catch(() => {}); } }
  async hol1(q, m) {
    await this.geh(q); const k = JSON.stringify(m.key), alt = (await this.ruf(TEXT)).html; let da = await this.ruf(KLICK + `(${k})`);
    for (let t = 0; t < Math.max(1, q === 'ein' ? this.tabs : 1) && !da; t++) { if (q === 'ein') await this.reiter(t); await this.ruf(ROLL + '(0)'); await ruh(150); for (let i = 0; i < 6 && !(da = await this.ruf(KLICK + `(${k})`)); i++) { if (!await this.ruf(ROLL + '(1)')) break; await ruh(250); } }
    if (!da) return null; let l = -1; for (let i = 0; i < 150; i++) { await ruh(60); if (this.eil && q === 'ein') { this.eil = false; await this.kurz().catch(() => {}); }   // neue Mail, während diese lädt: Liste kurz mitlesen, aber nie abbrechen, sonst käme der Text einer anderen Mail
       const r = await this.ruf(TEXT); if (r.html && (r.html !== alt || i > 45) && r.html.length === l) { this.merkText(m, r); this.zuletzt = m.uid; return r; } l = r.html ? r.html.length : -1; } return null;
  }
  // ---------- Für den Rest von DynaMail ----------
  such(uid) { for (const q of ['ein', 'spam', 'weg']) { const m = this.l[q].find(x => x.uid === uid); if (m) return { q, m }; } return null; }
  finde(_q, uid) { const r = this.such(uid); return r && r.m; }
  ansicht(q) { const h = m => this.weg.get(m.uid); return q === 'weg' ? [...this.l.ein.filter(m => h(m) && !h(m).ende), ...this.l.spam.filter(m => h(m) && !h(m).ende), ...this.l.weg.filter(m => !h(m))] : this.l[q].filter(m => !h(m)); }
  merkWeg() { try { fs.writeFileSync(this.fW, JSON.stringify([...this.weg].slice(-3000))); } catch (e) { this.x.log('Ausgeblendet: ' + e.message); } }
  async lies(uid) {
    const r = this.such(uid); if (!r) return { fehler: 'Die Mail ist nicht mehr da' }; const { q, m } = r, t = this.text(m), fertig = x => ({ netz: true, html: x.html, text: x.text, von: m.von, an: [], antwort: null, t: m.t, betr: m.betr, anh: [] }), gel = () => { if (m.neu) { m.neu = false; this.x.neu(); } };
    if (t) { if (m.neu) { gel(); this.tu(() => this.hol(q, m)).catch(() => {}); } return fertig(t); } if (!this.w) { if (this.status === 'anmelden') return { fehler: 'Melde dich zuerst bei Outlook an' }; this.auf(); }
    this.wartet++; let x = null; try { x = await this.tu(() => { this.wartet--; return this.hol(q, m); }); } catch (e) { this.q = ''; return { fehler: 'Outlook antwortet gerade nicht', seite: true }; } if (!x) return { fehler: 'Diese Mail konnte ich nicht lesen', seite: true }; gel(); return fertig(x);
  }
  async gelesen(_q, uid) { const r = this.such(uid); if (r && r.m.neu) { r.m.neu = false; this.x.neu(); } }
  // Löschen blendet die Mail nur hier aus. Bei Outlook bleibt sie, wie sie ist
  async schiebe(_q, uid, z) { const r = this.such(uid); if (!r) throw Error('Die Mail ist nicht mehr da'); if (z === 'weg') this.weg.set(uid, { t: r.m.t }); else if (this.weg.has(uid)) this.weg.delete(uid); else throw Error('Das geht nur auf der Outlook-Seite'); this.merkWeg(); this.x.neu(); return uid; }
  async loesche(uid) { const r = this.such(uid); this.weg.set(uid, { t: r ? r.m.t : Date.now(), ende: 1 }); this.texte.delete(uid); this.merkWeg(); this.x.neu(); }
  async alle() {}
  // Mail über die echte Outlook-Seite verschicken: eigenes unsichtbares Fenster, vor dem Klick wird geprüft, ob Empfänger und Text wirklich drinstehen
  async sende(m) {
    const w = new E.BrowserWindow({ show: false, frame: false, skipTaskbar: true, enableLargerThanScreen: true, width: 1200, height: 1000, title: 'Outlook schreiben', webPreferences: { partition: this.x.webp, offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } }), c = w.webContents; if (c.session !== E.session.fromPartition(this.x.webp)) { w.destroy(); return { fehler: 'Dafür braucht es das neueste DynaTools' }; }
    c.setAudioMuted(true); c.setFrameRate(10); c.setWindowOpenHandler(() => ({ action: 'deny' })); const lese = f => Promise.race([c.executeJavaScript(f, true), ruh(6000).then(() => null)]).catch(() => null); let geklickt = false;
    try {
      c.loadURL(`${this.x.webm}deeplink/compose?to=${encodeURIComponent(m.an)}&subject=${encodeURIComponent(m.betr)}&body=${encodeURIComponent(m.text)}`).catch(() => {}); let gut = 0;
      for (let i = 0; i < 160; i++) {
        await ruh(250); const r = await lese(SCHREIB + `(${JSON.stringify({ an: m.an, text: m.text.replace(/\s+/g, ' ').trim().slice(0, 40), klick: gut >= 3 })})`); if (!r) continue; if (r.login) return { fehler: 'Outlook will, dass du dich neu anmeldest' };
        if (r.klick) { geklickt = true; break; } gut = r.knopf && r.an && r.text ? gut + 1 : 0;
      }
      if (!geklickt) return { fehler: 'Ich konnte die Mail in Outlook nicht fertig machen. Sie wurde nicht abgeschickt' };
      for (let i = 0; i < 40; i++) { await ruh(300); const r = await lese(SCHREIB + `(${JSON.stringify({ an: m.an, text: '', klick: false })})`); if (r && !r.knopf) { await ruh(2500); return { ok: 'Mail abgeschickt' }; } }
      return { ok: 'Ich bin nicht sicher, ob die Mail raus ist', say: 'Ich bin nicht sicher, ob die Mail raus ist. Schau bitte in Outlook bei Gesendet nach.' };
    } finally { try { w.destroy(); } catch {} }
  }
  zeig(an, ordner) { const n = this.zeigt; this.sicht = an; this.zeigt = an ? ordner : ''; if (an) { if (!this.w && this.lief && this.status !== 'anmelden') this.auf(); else if (this.w && n !== this.zeigt) this.takt(50); clearTimeout(this.sZ); } else if (this.x.cfg().hintergrund === false) this.sZ = setTimeout(() => this.zu(), 180000); }
  async frisch() { if (!this.w && this.status !== 'anmelden') this.auf(); this.schnell = true; if (this.w) { this.wartet++; try { await this.tu(async () => { this.wartet--; if (this.q === 'ein') await this.kurz(); }); } catch {} this.takt(20); } }
  langsam() { this.schnell = false; }
}
// Nur der Aufbau der Seite, ohne Inhalt: Buchstaben sind schon x, Ziffern 9
function bau(t) { try { fs.writeFileSync(path.join(/[\\/]apps[\\/]mail[\\/]/.test(__dirname) ? path.join(__dirname, '..', '..') : E.app.getPath('userData'), 'aufbau.txt'), new Date().toISOString() + '\n' + s(t, 60000)); } catch {} }
module.exports = { Netz, LISTE, KLICK, NQ };
