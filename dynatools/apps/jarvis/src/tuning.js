// Der Teil vom PC-Doktor, der den PC schneller macht: Einstellungen, Autostart, Aufräumen.
// Nur, was wirklich etwas bringt, und alles lässt sich zurückstellen. Keine „Wunder-Tweaks“, nichts am Virenschutz, nichts an Treibern.
const fs = require('fs'), path = require('path'), { app } = require('electron'), R = require('./reg'), S = require('./store'), wait = ms => new Promise(r => setTimeout(r, ms));
let ruf = async () => '', energieAn = async () => 'FEHLER'; const CU = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\', LM = 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\', GRAFIK = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', CDM = CU + 'ContentDeliveryManager', DX = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', BALANCE = '381b4222-f694-41f0-9685-ff5bb260df2e';
const datei = () => path.join(app.getPath('userData'), 'optimierung.json'), lies = () => { try { return JSON.parse(fs.readFileSync(datei(), 'utf8')); } catch { return {}; } }, schreib = o => { try { fs.writeFileSync(datei(), JSON.stringify(o)); } catch (e) { S.log('Optimierung merken: ' + e.message); } };
const num = (p, n, soll, norm) => ({ p, n, soll, norm });
// r: 1 = empfohlen, 2 = Geschmackssache. w: Werte in der Registrierung (soll = schnell, norm = so liefert Windows es aus)
const LISTE = [
  { id: 'hz', r: 1, t: 'Monitor auf volle Hertz' },
  { id: 'energie', r: 1, t: 'Energieplan „Höchstleistung“', d: 'Der Prozessor bremst sich nicht mehr selbst. Braucht etwas mehr Strom.' },
  { id: 'aufnahme', r: 1, t: 'Xbox-Aufnahme aus', d: 'Die eingebaute Aufnahme von Windows läuft beim Zocken nicht mehr nebenbei. Deine Clips macht Rewind.', w: [num(CU + 'GameDVR', 'AppCaptureEnabled', 0, 1), num(CU + 'GameDVR', 'HistoricalCaptureEnabled', 0, 0), num('HKCU\\System\\GameConfigStore', 'GameDVR_Enabled', 0, 1)] },
  { id: 'spielmodus', r: 1, t: 'Spielmodus an', d: 'Beim Zocken hält Windows Updates und andere Programme zurück.', w: [num('HKCU\\Software\\Microsoft\\GameBar', 'AutoGameModeEnabled', 1, 1)] },
  { id: 'fenster', r: 1, t: 'Spiele im Fenster schneller', d: 'Ältere Spiele reagieren im Fenstermodus direkter auf Maus und Tastatur.' },
  { id: 'werbung', r: 1, t: 'Werbung von Windows aus', d: 'Windows lädt keine Werbe-Apps mehr von selbst und zeigt keine Tipps.', w: ['SilentInstalledAppsEnabled', 'SystemPaneSuggestionsEnabled', 'SoftLandingEnabled', 'SubscribedContent-338388Enabled', 'SubscribedContent-338389Enabled', 'SubscribedContent-338393Enabled', 'SubscribedContent-353694Enabled', 'SubscribedContent-353696Enabled'].map(n => num(CDM, n, 0, 1)) },
  { id: 'maus', r: 2, t: 'Maus ohne Beschleunigung', d: 'Gleiche Handbewegung, gleicher Weg. Gut zum Zielen, fühlt sich am Anfang aber anders an.' },
  { id: 'glas', r: 2, t: 'Durchsichtige Fenster aus', d: 'Spart ein bisschen Grafikleistung. Windows sieht dann schlichter aus.', w: [num(CU + 'Themes\\Personalize', 'EnableTransparency', 0, 1)] },
  { id: 'animation', r: 2, t: 'Fenster-Animationen aus', d: 'Fenster gehen sofort auf. Gilt ab dem nächsten Anmelden.', w: [num('HKCU\\Control Panel\\Desktop\\WindowMetrics', 'MinAnimate', '0', '1'), num(CU + 'Explorer\\Advanced', 'TaskbarAnimations', 0, 1)] },
  { id: 'hags', r: 2, t: 'Grafikkarte plant selbst', d: 'Entlastet den Prozessor. Hilft in manchen Spielen, in anderen gar nicht. Windows fragt nach Erlaubnis, danach neu starten.', admin: true, w: [num(GRAFIK, 'HwSchMode', 2, 1)] }
];
const plan = async () => ((await ruf('powercfg.exe', ['/getactivescheme'])).match(/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})[^(]*(?:\((.*)\))?/i) || []), schnell = p => /^8c5e7fda-|^e9a42b02-/i.test(p[1] || '') || /höchst|hoechst|h.chstleistung|high perf|ultimat/i.test(p[2] || '');
const fensterAn = () => /SwapEffectUpgradeEnable=1/.test(R.get(DX, 'DirectXUserGlobalSettings') || '');
async function ist(x) {
  if (x.id === 'energie') { const p = await plan(); return p[1] ? { an: schnell(p) } : null; }
  if (x.id === 'hz') { const l = R.hz().filter(m => m.hz > 1); if (!l.length) return null; const z = l.filter(m => m.max > m.hz + 2); return { an: !z.length, d: z.length ? z.map(m => `${m.haupt ? 'Hauptmonitor' : 'Zweiter Monitor'} läuft mit ${m.hz}, kann aber ${m.max} Hertz.`).join(' ') + ' Das Bild wird flüssiger.' : `Läuft schon voll: ${l.map(m => m.hz + ' Hertz').join(' und ')}.` }; }
  if (x.id === 'fenster') return { an: fensterAn() };
  if (x.id === 'maus') { const m = R.maus(); return m ? { an: !m[2] } : null; }
  if (x.id === 'hags' && R.get(GRAFIK, 'HwSchMode') == null) return null; // Die Grafikkarte kann es nicht
  return { an: x.w.every(w => { const v = R.get(w.p, w.n); return (v == null ? w.norm : v) === w.soll; }) };
}
async function liste() { const r = []; for (const x of LISTE) try { const i = await ist(x); if (i) r.push({ id: x.id, r: x.r, t: x.t, d: i.d || x.d, an: i.an }); } catch (e) { S.log(`Optimierung ${x.id}: ${e.message}`); } return r; }
// Werte, für die Windows Admin-Rechte will: erst selbst versuchen, dann fragt Windows
async function setz(w, v) {
  if (v === null ? R.del(w.p, w.n) : R.set(w.p, w.n, v)) return true; if (!/^HKLM/.test(w.p) || /["%]/.test(w.p + w.n)) return false;
  const wert = Buffer.isBuffer(v) ? `/t REG_BINARY /d ${v.toString('hex')}` : `/t REG_DWORD /d ${v}`; if (await R.starte('reg.exe', v === null ? `delete "${w.p}" /v "${w.n}" /f` : `add "${w.p}" /v "${w.n}" ${wert} /f`, { admin: true, still: true }) <= 32) return false;
  const gleich = () => { const x = R.get(w.p, w.n); return Buffer.isBuffer(v) ? !!x && v.equals(Buffer.from(x)) : x === v; }; for (let i = 0; i < 25; i++) { if (gleich()) return true; await wait(200); } return false;
}
let hzT = null;
async function schalte(id, an, hzFertig) {
  const x = LISTE.find(y => y.id === id), i = x && await ist(x); if (!i) return { fehler: 'Das gibt es an diesem PC nicht' }; if (i.an === an) return { ok: 'Ist schon so' }; const alt = lies(); let gut = true;
  if (id === 'hz') {
    if (an) { const l = R.hz().filter(m => m.max > m.hz + 2), g = l.filter(m => R.hzSetz(m.d, m.max, false)); if (!g.length) return { fehler: 'Der Monitor wollte das nicht' }; alt.hz = [...(alt.hz || []), ...g.map(m => ({ d: m.d, hz: m.hz }))]; schreib(alt); clearTimeout(hzT); // Erst zur Probe. Ohne Klick auf „Behalten“ geht es nach 15 Sekunden zurück, falls das Bild weg ist
      const ende = ok => { clearTimeout(hzT); hzT = null; if (ok) for (const m of g) R.hzSetz(m.d, m.max, true); else { for (const m of g) R.hzSetz(m.d); const o = lies(); delete o.hz; schreib(o); } hzFertig && hzFertig(ok); }; hzT = setTimeout(() => ende(false), 15000); return { ok: 'Siehst du das Bild?', probe: ende }; }
    for (const m of alt.hz || []) gut = R.hzSetz(m.d, m.hz, true) && gut; if (!alt.hz) return { fehler: 'Stell das in den Windows-Einstellungen unter Anzeige um' }; delete alt.hz; schreib(alt); return gut ? { ok: 'Zurückgestellt' } : { fehler: 'Hat nicht geklappt' };
  }
  if (an && !(id in alt)) { alt[id] = id === 'energie' ? (await plan())[1] : id === 'maus' ? R.maus() : id === 'fenster' ? { v: R.get(DX, 'DirectXUserGlobalSettings') } : x.w.map(w => R.get(w.p, w.n)); schreib(alt); }
  if (id === 'energie') { if (an) gut = /^OK/.test(await energieAn()); else await ruf('powercfg.exe', ['/setactive', /^[0-9a-f-]{36}$/i.test(alt.energie || '') ? alt.energie : BALANCE]); }
  else if (id === 'maus') gut = R.mausSetz(an ? [0, 0, 0] : alt.maus && alt.maus[2] ? alt.maus : [6, 10, 1]);
  else if (id === 'fenster') { const v = String(R.get(DX, 'DirectXUserGlobalSettings') || '').split(';').filter(y => y && !/^SwapEffectUpgradeEnable=/.test(y)); gut = R.set(DX, 'DirectXUserGlobalSettings', [...v, 'SwapEffectUpgradeEnable=' + (an ? 1 : 0)].join(';') + ';'); }
  else for (let k = 0; k < x.w.length; k++) { const w = x.w[k], o = alt[id] && alt[id][k] !== w.soll ? alt[id][k] : undefined; if (!await setz(w, an ? w.soll : o === undefined ? w.norm : o)) gut = false; }
  if (!an) { delete alt[id]; schreib(alt); } const j = await ist(x); gut = gut && !!j && j.an === an; S.log(`Optimierung ${id} ${an ? 'an' : 'zurück'}: ${gut ? 'ok' : 'FEHLER'}`); return gut ? { ok: an ? 'Eingeschaltet' : 'Zurückgestellt' } : { fehler: x.admin ? 'Windows hat es nicht erlaubt' : 'Hat nicht geklappt' };
}
const geaendert = () => Object.keys(lies());
// ---------- Autostart ----------
const AP = 'Explorer\\StartupApproved\\', RUNS = [[CU + 'Run', CU + AP + 'Run'], [LM + 'Run', LM + AP + 'Run'], ['HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', LM + AP + 'Run32']], SAD = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\';
// Virenschutz, Treiber und Ton bleiben außen vor
const BLEIBT = /security|defender|norton|nortonlifelock|avast|avg|mcafee|kaspersky|bitdefender|malwarebytes|eset|rtk|realtek|nvidia|nvbackend|radeon|amdnoise|igfx|synaptics|dynatools|ctfmon/i, UNNOETIG = /steam|epic|discord|spotify|teams|skype|opera|edge|chrome|brave|gog ?galaxy|eadm|ea ?desktop|ubisoft|uplay|battle\.?net|riot|rockstar|adobe|ccleaner|overwolf|cortana|itunes|zoom|curseforge|roblox|whatsapp|telegram|copilot|phone ?link|yourphone|xbox|medal|outplayed|blitz|faceit|java ?update|sunjava|gaming ?app|canva|slack|dropbox/i;
const schoen = n => /^MicrosoftEdgeAutoLaunch/i.test(n) ? 'Microsoft Edge' : n.replace(/^electron\.app\./i, '').replace(/^com\.squirrel\.(\w+)\..*/i, '$1').replace(/_[0-9a-f]{16,}$/i, '').replace(/\.(lnk|exe|url)$/i, '').replace(/([a-zäöü])([A-ZÄÖÜ])/g, '$1 $2').replace(/[_]+/g, ' ').trim();
const exeVon = c => { const m = String(c || '').match(/^\s*"([^"]+?\.exe)"|^\s*(.+?\.exe)\b/i); return m ? (m[1] || m[2]).replace(/%(\w+)%/g, (_, v) => process.env[v] || '') : ''; };
const aktiv = (ap, n) => { const v = R.get(ap, n); return !v || !v.length || !(v[0] & 1); };
function autostart() {
  const r = [], neu = (id, n, an, exe, x) => { if (!n || BLEIBT.test(n + ' ' + exe)) return; r.push({ id, n: schoen(n), an, exe, unn: UNNOETIG.test(n + ' ' + path.win32.basename(exe || '')), ...x }); };
  RUNS.forEach(([run, ap], i) => { for (const [n, c] of Object.entries(R.values(run))) if (n && typeof c === 'string' && c.trim()) neu(`r${i}|${n}`, n, aktiv(ap, n), exeVon(c), { ap, name: n }); });
  const E = process.env; [[path.join(E.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs\\Startup'), CU], [path.join(E.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs\\Startup'), LM]].forEach(([d, w], i) => { let l = []; try { l = fs.readdirSync(d); } catch {} for (const f of l) if (/\.(lnk|exe|url|bat|cmd|vbs)$/i.test(f)) neu(`o${i}|${f}`, f, aktiv(w + AP + 'StartupFolder', f), path.join(d, f), { ap: w + AP + 'StartupFolder', name: f }); });
  for (const p of R.keys(SAD + 'SystemAppData')) for (const t of R.keys(SAD + 'SystemAppData\\' + p)) { const s = R.get(`${SAD}SystemAppData\\${p}\\${t}`, 'State'); if (![0, 1, 2].includes(s) || R.get(`${SAD}SystemAppData\\${p}\\${t}`, 'UserEnabledStartupOnce') == null && s === 0) continue; neu(`s|${p}|${t}`, storeName(p), s === 2, '', { store: `${SAD}SystemAppData\\${p}\\${t}` }); }
  const da = new Set(); return r.filter(x => { const k = x.n.toLowerCase() + x.an; if (x.store && da.has(k)) return false; da.add(k); return true; }).sort((a, b) => b.an - a.an || b.unn - a.unn || a.n.localeCompare(b.n, 'de'));
}
const storeName = p => { const [n, h] = [p.replace(/_[^_]+$/, ''), p.slice(p.lastIndexOf('_') + 1)], f = R.keys(SAD + 'Repository\\Packages').find(k => k.startsWith(n + '_') && k.endsWith('_' + h)), t = f ? R.text(R.get(SAD + 'Repository\\Packages\\' + f, 'DisplayName') || '') : ''; return t && !/^ms-resource|^@/.test(t) ? t : n.split('.').slice(-1)[0]; };
async function autoSetz(id, an) {
  const x = autostart().find(y => y.id === id); if (!x) return { fehler: 'Den Eintrag gibt es nicht mehr' }; let gut; if (x.store) gut = R.set(x.store, 'State', an ? 2 : 1); else { const b = Buffer.alloc(12); b[0] = an ? 2 : 3; if (!an) b.writeBigUInt64LE((BigInt(Date.now()) + 11644473600000n) * 10000n, 4); gut = await setz({ p: x.ap, n: x.name }, b); }
  S.log(`Autostart ${x.n} ${an ? 'an' : 'aus'}: ${gut ? 'ok' : 'FEHLER'}`); return gut ? { ok: `${x.n} startet ${an ? 'wieder' : 'nicht mehr'} mit Windows` } : { fehler: 'Windows hat es nicht erlaubt' };
}
// ---------- Aufräumen ----------
// Läuft in kleinen Häppchen, damit dabei nichts ruckelt
async function lauf(ordner, { alt = 0, loesch = false, nur = null, tief = 9, ms = 15000 } = {}) {
  const ende = Date.now() + ms, vor = Date.now() - alt; let g = 0, n = 0; const geh = async (p, t, drin) => { let l = []; try { l = await fs.promises.readdir(p, { withFileTypes: true }); } catch { return; } for (const e of l) { if (Date.now() > ende) return; const q = path.join(p, e.name); try { if (e.isSymbolicLink()) continue; if (e.isDirectory()) { if (t < tief) await geh(q, t + 1, drin || nur(path.join(path.basename(p), e.name))); if (loesch && drin) await fs.promises.rmdir(q).catch(() => {}); continue; } if (!drin) continue; const s = await fs.promises.lstat(q); if (s.mtimeMs > vor) continue; if (loesch) await fs.promises.unlink(q); g += s.size; n++; } catch {} } };
  for (const o of ordner) if (o && o.length > 8) await geh(o, 0, !nur); return { g, n };
}
const LA = () => process.env.LOCALAPPDATA || '', RA = () => process.env.APPDATA || '', ZW = p => /^(?:Cache[\\/]Cache_Data|[^\\/]+[\\/]Code Cache)$/i.test(p);
// Nur Zwischenspeicher, nie Anmeldungen, Verlauf oder Spielstände
const PUTZ = [
  { id: 'temp', t: 'Alte Temp-Dateien', d: 'Reste von Programmen, älter als zwei Tage.', o: () => [app.getPath('temp')], alt: 2 * 864e5 },
  { id: 'absturz', t: 'Absturzberichte', d: 'Große Protokolle von abgestürzten Spielen und Programmen.', o: () => [path.join(LA(), 'CrashDumps'), path.join(LA(), 'Microsoft/Windows/WER/ReportArchive'), path.join(LA(), 'Microsoft/Windows/WER/ReportQueue')] },
  { id: 'browser', t: 'Zwischenspeicher vom Browser', d: 'Du bleibst überall angemeldet. Websites laden beim ersten Mal etwas langsamer.', o: () => ['Google/Chrome/User Data', 'Microsoft/Edge/User Data', 'BraveSoftware/Brave-Browser/User Data', 'Opera Software'].map(x => path.join(LA(), x)), nur: ZW, zu: { chrome: 'Chrome', msedge: 'Edge', opera: 'Opera', brave: 'Brave' } },
  { id: 'launcher', t: 'Zwischenspeicher von Discord, Epic und Steam', d: 'Spiele und Anmeldungen bleiben. Bilder werden neu geladen.', o: () => [path.join(RA(), 'discord'), path.join(LA(), 'EpicGamesLauncher/Saved'), path.join(LA(), 'Steam/htmlcache')], nur: ZW, zu: { discord: 'Discord', epicgameslauncher: 'Epic Games', steam: 'Steam' } },
  { id: 'papierkorb', t: 'Papierkorb', d: 'Was drin liegt, ist danach endgültig weg.' }
];
let prozesse = () => [], leere = () => false; const offen = x => x.zu ? [...new Set(prozesse().map(p => x.zu[String(p.exe).replace(/\.exe$/i, '').toLowerCase()]).filter(Boolean))] : [];
async function putzListe() { const r = []; for (const x of PUTZ) { const g = x.id === 'papierkorb' ? R.muelleimer() : (await lauf(x.o(), { alt: x.alt, nur: x.nur, ms: 6000 })).g; r.push({ id: x.id, t: x.t, d: x.d, g, offen: offen(x) }); } return r; }
async function putz(id) {
  const x = PUTZ.find(y => y.id === id); if (!x) return { fehler: 'Das kenne ich nicht' }; if (id === 'papierkorb') return leere() ? { ok: 'Papierkorb ist leer', g: 0 } : { fehler: 'Hat nicht geklappt' }; const o = offen(x); if (o.length) return { fehler: `Schließ zuerst ${o.join(' und ')}` };
  const r = await lauf(x.o(), { alt: x.alt, nur: x.nur, loesch: true, ms: 60000 }); S.log(`Aufgeräumt ${id}: ${Math.round(r.g / 1e6)} MB, ${r.n} Dateien`); return { ok: `${groesse(r.g)} frei gemacht`, g: r.g };
}
const groesse = b => b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b > 0 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : '0 MB';
module.exports = { init: o => { ({ ruf, energieAn, prozesse, leere } = o); }, liste, schalte, geaendert, autostart, autoSetz, putzListe, putz, lauf, groesse, exeVon, storeName, SAD, LISTE };
