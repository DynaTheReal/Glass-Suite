// ChatGPT mit dem eigenen Konto, ohne API-Key. Nutzt das unveränderte Codex von OpenAI (app-server), in dem er selbst angemeldet ist.
// Eigener Ordner, eigene Anmeldung: Jarvis liest die Anmeldedaten nie, und sein normales Codex bleibt, wie es ist.
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto'), { spawn } = require('child_process');
const S = require('./store'), W = require('./win32'); let H = null; const wait = ms => new Promise(r => setTimeout(r, ms));
const DIR = () => process.env.JARVIS_GPT_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'JarvisChatGPT'), HEIM = () => path.join(DIR(), 'konto'), ARB = () => path.join(DIR(), 'arbeit');
const PLATT = process.arch === 'arm64' ? ['win32-arm64', 'aarch64-pc-windows-msvc'] : ['win32-x64', 'x86_64-pc-windows-msvc'];
const info = () => { try { return JSON.parse(fs.readFileSync(path.join(DIR(), 'version.json'), 'utf8')); } catch { return {}; } };
function finde() { if (process.env.JARVIS_GPT) return process.env.JARVIS_GPT; const v = info().v, p = v && path.join(DIR(), v, 'vendor', PLATT[1], 'bin', 'codex.exe'); try { return p && fs.statSync(p).isFile() ? p : ''; } catch { return ''; } }
const toete = c => { try { W.WIN && c.pid ? spawn('taskkill.exe', ['/pid', String(c.pid), '/t', '/f'], { windowsHide: true }) : c.kill('SIGKILL'); } catch {} };
// ---------- Laden: direkt von der offiziellen Quelle, mit Prüfsumme, ohne PowerShell ----------
// Packt ein .tgz beim Laden aus, damit nichts doppelt auf der Platte liegt
function auspacken(ziel) {
  let rest = Buffer.alloc(0), f = null, offen = 0, fuell = 0, lang = ''; const txt = b => b.toString('utf8').replace(/\0.*$/s, '');
  return { dazu(b) {
    let d = rest.length ? Buffer.concat([rest, b]) : b, i = 0; rest = Buffer.alloc(0);
    while (i < d.length) {
      if (offen) { const n = Math.min(offen, d.length - i); if (f !== null) fs.writeSync(f, d, i, n); i += n; offen -= n; if (!offen && f !== null) { fs.closeSync(f); f = null; } continue; }
      if (fuell) { const n = Math.min(fuell, d.length - i); i += n; fuell -= n; continue; }
      if (d.length - i < 512) { rest = Buffer.from(d.subarray(i)); return; } const k = d.subarray(i, i + 512); i += 512; if (!k[0]) continue;
      const art = String.fromCharCode(k[156]), gr = parseInt(txt(k.subarray(124, 136)).trim() || '0', 8), vor = txt(k.subarray(345, 500)), name = (vor ? vor + '/' : '') + txt(k.subarray(0, 100)); fuell = (512 - gr % 512) % 512;
      if (art === '0' || art === '\0') { const p = path.resolve(ziel, name.replace(/^package\//, '')); if (!p.startsWith(path.resolve(ziel) + path.sep)) throw Error('Paket ist komisch'); fs.mkdirSync(path.dirname(p), { recursive: true }); f = fs.openSync(p, 'w'); if (!gr) { fs.closeSync(f); f = null; } } offen = gr;
    } }, zu() { if (f !== null) try { fs.closeSync(f); } catch {} f = null; } };
}
async function laden(sag, L) {
  const U = 'https://registry.npmjs.org/@openai/codex', v = (await (await fetch(U + '/latest', { signal: AbortSignal.timeout(20000) })).json()).version; if (!/^\d+\.\d+\.\d+$/.test(v)) throw Error('Version unklar'); if (info().v === v && finde()) return v;
  const m = (await (await fetch(`${U}/${v}-${PLATT[0]}`, { signal: AbortSignal.timeout(20000) })).json()).dist; if (!m || !/^sha512-/.test(m.integrity) || !/^https:\/\/registry\.npmjs\.org\/@openai\/codex\//.test(m.tarball)) throw Error('Prüfsumme fehlt');
  const neu = path.join(DIR(), v + '.neu'), ziel = path.join(DIR(), v); fs.rmSync(neu, { recursive: true, force: true }); fs.mkdirSync(neu, { recursive: true }); const r = await fetch(m.tarball, { signal: AbortSignal.timeout(1800e3) }); if (!r.ok) throw Error('Server: ' + r.status);
  const ges = +r.headers.get('content-length') || 1.75e8, h = crypto.createHash('sha512'), z = zlib.createGunzip(), a = auspacken(neu); let n = 0, alt = -1, fe = null; z.on('data', b => { try { if (!fe) a.dazu(b); } catch (e) { fe = e; } }); const fertig = new Promise((ok, x) => { z.on('end', ok); z.on('error', x); }); fertig.catch(() => {});
  try { for await (const b of r.body) { if (L.aus) throw Error('abgebrochen'); if (fe) throw fe; h.update(b); n += b.length; if (!z.write(b)) await new Promise(x => { z.once('drain', x); z.once('error', x); }); const p = Math.min(99, Math.floor(n / ges * 100)); if (p !== alt) sag(alt = p); } z.end(); await fertig; if (fe) throw fe; } finally { a.zu(); }
  if ('sha512-' + h.digest('base64') !== m.integrity) { fs.rmSync(neu, { recursive: true, force: true }); throw Error('Prüfsumme falsch'); }
  aus(); await wait(600); fs.rmSync(ziel, { recursive: true, force: true }); fs.renameSync(neu, ziel); const weg = info().v; fs.writeFileSync(path.join(DIR(), 'version.json'), JSON.stringify({ v, t: Date.now() })); if (weg && weg !== v) fs.rm(path.join(DIR(), weg), { recursive: true, force: true }, () => {}); return v;
}
// ---------- Der Dienst: läuft nur, wenn er gebraucht wird ----------
let P = null, ruhT = null, TOK = ''; const horcher = new Set();
const AUS = Object.fromEntries(['shell_tool', 'unified_exec', 'apps', 'plugins', 'remote_plugin', 'browser_use', 'browser_use_external', 'computer_use', 'in_app_browser', 'image_generation', 'goals', 'hooks', 'multi_agent', 'tool_suggest', 'sleep_tool', 'view_image', 'worktrees', 'skill_mcp_dependency_install', 'daemon_auto_start', 'daemon_updates'].map(k => [k, false]));
function dienst() {
  clearTimeout(ruhT); ruhT = setTimeout(() => { if (P && !P.arbeit && S.reihe()[0] !== 'gpt') aus(); }, 15 * 60e3); ruhT.unref && ruhT.unref(); if (P) return P.da; fs.mkdirSync(HEIM(), { recursive: true }); fs.mkdirSync(ARB(), { recursive: true });
  const e = { ...process.env, CODEX_HOME: HEIM(), JARVIS_TOK: TOK }; for (const k of Object.keys(e)) if (/^(ELECTRON_|OPENAI_|CODEX_(?!HOME))/i.test(k)) delete e[k]; e.NO_PROXY = [e.NO_PROXY, '127.0.0.1'].filter(Boolean).join(',');
  const c = spawn(finde(), ['app-server', ...(process.env.JARVIS_GPT_ARGS ? JSON.parse(process.env.JARVIS_GPT_ARGS) : [])], { windowsHide: true, env: e, cwd: ARB(), stdio: ['pipe', 'pipe', 'pipe'] }), p = P = { c, n: 0, w: new Map(), arbeit: 0, err: '' }; let b = '';
  const ende = t => { if (P === p) P = null; for (const f of p.w.values()) f({ error: { message: t } }); p.w.clear(); for (const f of [...horcher]) f({ method: 'zu', params: {} }); };
  c.stdin.on('error', () => {}); c.on('error', x => ende(x.message)); c.on('close', k => ende('Codex wurde beendet (' + k + ') ' + p.err.slice(-200))); c.stderr.on('data', d => p.err = (p.err + d).slice(-800)); c.stdout.setEncoding('utf8');
  c.stdout.on('data', d => { b += d; const l = b.split('\n'); b = l.pop(); for (const x of l) { let m; try { m = JSON.parse(x); } catch { continue; } if (m.id != null && !m.method) { const f = p.w.get(m.id); p.w.delete(m.id); if (f) f(m); continue; }
    // Codex darf hier selbst nichts am PC ändern, dafür gibt es nur die Werkzeuge von Jarvis
    if (m.id != null) { c.stdin.write(JSON.stringify(m.method === 'mcpServer/elicitation/request' ? { id: m.id, result: { action: m.params && m.params.serverName === 'jarvis' ? 'accept' : 'decline', content: {} } } : /requestApproval$/.test(m.method) ? { id: m.id, result: { decision: 'decline' } } : { id: m.id, error: { code: -32601, message: 'Gibt es hier nicht' } }) + '\n'); continue; }
    if (m.method === 'account/rateLimits/updated') setz(m.params && m.params.rateLimits); for (const f of [...horcher]) f(m); } });
  p.ruf = (method, params = {}, ms = 30000) => new Promise((r, x) => { const id = ++p.n, t = setTimeout(() => { p.w.delete(id); x(Error('Codex antwortet nicht')); }, ms); p.w.set(id, m => { clearTimeout(t); m.error ? x(Error(m.error.message || 'Fehler')) : r(m.result); }); c.stdin.write(JSON.stringify({ method, id, params }) + '\n'); });
  return p.da = (async () => { await p.ruf('initialize', { clientInfo: { name: 'jarvis_assistent', title: 'Jarvis', version: '1' } }); c.stdin.write('{"method":"initialized","params":{}}\n'); return p; })();
}
function aus() { if (P) { const p = P; P = null; toete(p.c); } }
const ruf = async (m, p, ms) => (await dienst()).ruf(m, p, ms);
// ---------- Konto und Limit ----------
let K = { t: 0, da: false, plan: '', mail: '' }, L = { t: 0, l: [] }, wahl = null; const PLAN = { free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro', prolite: 'Pro', team: 'Team', business: 'Business', edu: 'Edu', enterprise: 'Enterprise' };
function setz(r) { if (!r) return; const l = [r.primary, r.secondary].filter(x => x && Number.isFinite(+x.usedPercent)).map(x => ({ p: Math.max(0, Math.min(100, +x.usedPercent)), min: +x.windowDurationMins || 0, bis: x.resetsAt ? x.resetsAt * 1000 : 0 })); if (l.length) L = { t: Date.now(), l }; if (r.planType) K.plan = r.planType; if (l.length) heute(); }
// OpenAI nennt je nach Konto nur Woche oder Monat. Was heute dazukam, zählt Jarvis selbst mit
function heute(neu) { const t = new Date().toLocaleDateString('sv-SE'), p = hoch(); let h = S.cfg.gptTag; if (!h || h.d !== t) h = S.cfg.gptTag = { d: t, start: h && h.p <= p ? h.p : p, p, n: 0 }; if (p < h.start) h.start = 0; h.p = p; if (neu) h.n++; if (neu || h.alt !== p) { h.alt = p; S.save('cfg'); } return h; }
const jetzt = x => x.bis && x.bis < Date.now() ? 0 : x.p, ab = () => Math.max(30, Math.min(100, +S.cfg.gptBis || 90)), hoch = () => Math.max(0, ...L.l.map(jetzt));
async function status(neu) { if (!finde()) return { da: false, an: false }; if (neu || Date.now() - K.t > 20 * 60e3) try { const r = await ruf('account/read', { refreshToken: false }); const a = r && r.account; K = { t: Date.now(), da: !!a && a.type === 'chatgpt' || !!process.env.JARVIS_GPT_ARGS && !!S.cfg.gpt, plan: a && a.planType || '', mail: '' }; if (K.da) { await limit(); modell(true).catch(() => {}); } } catch (e) { S.log('ChatGPT Status: ' + e.message); K.t = Date.now() - 19 * 60e3; } return { da: true, login: K.da, an: !!S.cfg.gpt, plan: PLAN[K.plan] || '', limit: stand() }; }
async function limit() { try { const r = await ruf('account/rateLimits/read', null); const alle = Object.values(r.rateLimitsByLimitId || {}).filter(x => x && (x.primary || x.secondary)), b = r.rateLimits && (r.rateLimits.primary || r.rateLimits.secondary) ? r.rateLimits : alle.find(x => x.limitId === 'codex') || alle[0]; setz(b || r.rateLimits); S.log('ChatGPT-Limit: ' + (L.l.map(x => `${Math.round(x.min / 60)} Std ${x.p} %`).join(', ') || 'keine Angabe')); } catch (e) { S.log('ChatGPT Limit: ' + e.message); } }
const wann = b => { if (!b || b < Date.now()) return ''; const d = new Date(b), u = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `um ${u} Uhr` : d.toLocaleDateString('de-DE', { weekday: 'long' }) + ` um ${u} Uhr`; };
const stand = () => ({ heute: L.l.length ? (h => ({ p: Math.max(0, h.p - h.start), n: h.n }))(heute()) : null, l: L.l.map(x => ({ n: !x.min ? 'Limit' : x.min >= 40000 ? 'Monat' : x.min >= 9000 ? 'Woche' : x.min >= 1440 ? Math.round(x.min / 1440) === 1 ? 'Tag' : Math.round(x.min / 1440) + ' Tage' : Math.round(x.min / 60) + ' Stunden', p: jetzt(x), bis: wann(x.bis) })), text: hoch() >= 100 ? 'Voll, ChatGPT macht gerade Pause.' : hoch() >= ab() ? `Deine Grenze von ${ab()} % ist erreicht. ChatGPT kommt nur noch, wenn du „nimm ChatGPT“ sagst.` : L.l.length ? '' : 'ChatGPT sagt gerade nicht, wie viel frei ist.' });
const an = () => !!S.cfg.gpt && !!finde(), frei = klar => an() && hoch() < (klar ? 100 : ab()) && Date.now() > pauseBis; let pauseBis = 0;
// Luna ist schnell und verbraucht wenig, Sol ist klüger. Welche es gerade gibt, sagt Codex selbst.
async function modell(stark) { if (!wahl || Date.now() - wahl.t > 6 * 3600e3) try { const r = await ruf('model/list', {}); const l = (r.data || []).filter(m => !m.hidden).map(m => ({ id: m.model || m.id, std: m.isDefault })), nimm = q => (l.find(m => q.test(m.id)) || {}).id; wahl = { t: Date.now(), klein: nimm(/luna|mini/i), gross: nimm(/sol/i) || (l.find(m => m.std) || {}).id }; } catch (e) { S.log('ChatGPT Modelle: ' + e.message); wahl = { t: Date.now() - 6 * 3600e3 + 300e3 }; } return (stark && !/^(free|go)$/.test(K.plan) ? wahl.gross : wahl.klein) || undefined; }
// ---------- Einrichten auf Knopfdruck ----------
let setup = null;
async function einrichten(sag, oeffne) {
  if (setup) return; const X = setup = { aus: false }, melde = (s, t, x = {}) => { if (!X.aus) sag({ s, t, ...x }); }, ende = (t, s) => melde(s, t, { fehler: true });
  try {
    if (!finde()) { let o = ''; melde(0, 'Lade das Programm von OpenAI, etwa 175 MB.'); try { await laden(p => melde(0, `Lade das Programm von OpenAI: ${p} %`), X); } catch (e) { o = e.message; } if (X.aus) return; S.log('ChatGPT laden: ' + (o || 'fertig')); if (!finde()) return ende(/EACCES|EPERM|EBUSY|virus/i.test(o) ? 'Dein Virenschutz hat das Laden blockiert.' : /ENOSPC/.test(o) ? 'Auf deiner Festplatte ist zu wenig Platz. Es braucht etwa 600 MB.' : 'Das Laden hat nicht geklappt. Prüf dein Internet und versuch es nochmal.', 0); }
    melde(1, 'Prüfe, ob du schon angemeldet bist'); await status(true); if (X.aus) return;
    if (!K.da) {
      let fertig = null; const h = m => { if (m.method === 'account/login/completed' && (!X.id || m.params.loginId === X.id)) fertig = m.params; if (m.method === 'zu') fertig = { success: false, error: 'beendet' }; }; horcher.add(h);
      try { const r = await ruf('account/login/start', { type: 'chatgpt' }); X.id = r.loginId; X.url = r.authUrl; if (!/^https:\/\/([a-z0-9-]+\.)*(openai|chatgpt)\.com\//.test(r.authUrl)) throw Error('Adresse unklar'); melde(1, 'Dein Browser geht auf. Melde dich mit deinem ChatGPT-Konto an und bestätige.'); oeffne(r.authUrl); const t0 = Date.now(); while (!X.aus && !fertig && Date.now() - t0 < 600e3) await wait(300); if (X.aus) return; if (!fertig) return ende('Die Anmeldung hat zu lange gedauert. Drück nochmal auf den Knopf.', 1); if (!fertig.success) { S.log('ChatGPT Anmeldung: ' + fertig.error); return ende('Die Anmeldung wurde nicht fertig. Drück nochmal auf den Knopf.', 1); } } finally { horcher.delete(h); }
      await status(true); if (!K.da) return ende('Die Anmeldung hat nicht geklappt. Drück nochmal auf den Knopf.', 1);
    }
    if (X.aus) return; melde(2, 'Teste die Verbindung'); pauseBis = 0; const r = await frage({ system: 'Antworte nur mit: OK', text: 'Test', klein: true, signal: AbortSignal.timeout(90000) }); if (X.aus) return; if (!r.ok) { S.log('ChatGPT Test: ' + r.fehler); return ende(r.voll ? 'Angemeldet, aber dein ChatGPT-Limit ist gerade leer. Versuch es später nochmal.' : `Angemeldet, aber ChatGPT antwortet nicht.${/^free$/.test(K.plan) ? ' Mit dem kostenlosen Konto geht es vielleicht noch nicht.' : ''}`, 2); }
    S.cfg.gpt = true; S.save('cfg'); H.changed(); melde(3, 'Fertig! ChatGPT ist verbunden.', { fertig: true });
  } catch (e) { S.log('ChatGPT einrichten: ' + e.stack); ende(/address|port|1455/i.test(e.message) ? 'Ein anderes Programm blockiert die Anmeldung. Schließ Codex, falls es offen ist, und drück nochmal.' : 'Da ging etwas schief: ' + e.message, 1); } finally { if (setup === X) setup = null; }
}
const einrichtenStopp = () => { if (!setup) return; setup.aus = true; if (setup.id && P) P.ruf('account/login/cancel', { loginId: setup.id }).catch(() => {}); setup = null; };
async function trennen() { S.cfg.gpt = false; S.save('cfg'); try { await ruf('account/logout', null); } catch (e) { S.log('ChatGPT trennen: ' + e.message); } K = { t: 0, da: false, plan: '', mail: '' }; L = { t: 0, l: [] }; aus(); H.changed(); }
// ---------- Fragen ----------
// mcp: Adresse der Jarvis-Werkzeuge auf diesem PC. an(e): sagt Bescheid, was gerade passiert.
async function frage({ system, text, mcp, web, klein, effort = 'low', signal, strom, sag, such, nochmal, faden, merkTh }) {
  let p, name = '', th = '', tu = '', h, out = '', fe = null, t0 = Date.now(); const st = () => { if (P === p && p && th && tu) p.ruf('turn/interrupt', { threadId: th, turnId: tu }).catch(() => {}); };
  try {
    p = await dienst(); p.arbeit++; if (!nochmal) heute(true); const m = await modell(!klein); if (signal && signal.aborted) throw Error('abgebrochen');
    const r = faden ? { thread: { id: faden, model: m } } : await p.ruf('thread/start', { cwd: ARB(), ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never', baseInstructions: system, model: m, config: { features: AUS, web_search: web ? 'live' : 'disabled', project_doc_max_bytes: 0, mcp_servers: mcp ? { jarvis: { url: mcp, bearer_token_env_var: 'JARVIS_TOK', default_tools_approval_mode: 'approve', tool_timeout_sec: 3600, startup_timeout_sec: 20, required: true } } : {} } }, 45000); th = r.thread.id; merkTh && merkTh(th, p); name = String(r.thread.model || m || '').replace(/^gpt-/i, '').replace(/-/g, ' ').replace(/(^| )[a-z]/g, x => x.toUpperCase()); S.log(`ChatGPT: ${r.thread.model || m || ''}, bereit nach ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await new Promise((ok, x) => {
      let vor = '', roh = 0; const weg = () => { st(); x(Error('abgebrochen')); }; if (signal) { if (signal.aborted) return weg(); signal.addEventListener('abort', weg, { once: true }); } let wT = null, zu = false; const lebt = ms => { clearTimeout(wT); if (!zu) wT = setTimeout(() => { st(); fertig(Error('ChatGPT antwortet nicht')); }, ms); }, fertig = f => { zu = true; clearTimeout(wT); if (signal) signal.removeEventListener('abort', weg); f ? x(f) : ok(); };
      h = e => { if (e.method === 'zu') return fertig(Error('Codex wurde beendet')); const d = e.params || {}; if (d.threadId !== th) return; const i = d.item || {}; if (e.method !== 'error') lebt(e.method === 'item/started' && i.type === 'mcpToolCall' ? 3600e3 : mcp && !klein ? 180e3 : 45e3);
        if (e.method === 'turn/started') tu = d.turn.id; else if (e.method === 'item/started' && i.type === 'agentMessage') { if (strom) strom.neu(); } else if (e.method === 'item/agentMessage/delta') { if (strom) strom.dazu(d.delta); }
        else if (e.method === 'item/started' && i.type === 'mcpToolCall' && vor) { sag && sag(vor); vor = ''; } else if (e.method === 'item/completed' && i.type === 'agentMessage' && String(i.text || '').trim()) { out = i.text.trim(); vor = out; }
        else if (/^item\/(started|completed)$/.test(e.method) && i.type === 'webSearch') { such && e.method === 'item/completed' && such(i.query || ''); } else if (e.method === 'error') { fe = d.error; if (!d.willRetry) roh = 1; else if (++roh > 6) { st(); fertig(Error((fe || {}).message || 'Fehler')); } }
        else if (e.method === 'turn/completed') { const u = d.turn; if (faden && u.id !== tu) return; if (u.status === 'completed') return fertig(); fe = u.error || fe; fertig(Error((fe || {}).message || u.status)); } }; horcher.add(h); lebt(mcp && !klein ? 90e3 : 45e3);
      (faden ? wait(700) : Promise.resolve()).then(() => p.ruf('turn/start', { threadId: th, effort, input: [{ type: 'text', text }] }, 45000)).then(q => { tu = tu || q.turn.id; }, fertig);
    });
    return out ? { ok: true, text: out, modell: name } : { ok: false, fehler: 'Keine Antwort' };
  } catch (e) {
    if (signal && signal.aborted) return { ok: false, fehler: e.message, ab: true }; const t = e.message + ' ' + JSON.stringify((fe || {}).codexErrorInfo || '') + ' ' + ((fe || {}).additionalDetails || '');
    // OpenAI lässt nur neue Versionen zu: einmal selbst erneuern und nochmal fragen
    if (!nochmal && !process.env.JARVIS_GPT && /newer version|upgrade|update (?:codex|to)|not supported|no longer/i.test(t) && Date.now() - (info().t || 0) > 3600e3) { S.log('ChatGPT: brauche die neue Version'); wahl = null; try { await laden(() => {}, {}); return await frage({ system, text, mcp, web, klein, effort, signal, strom, sag, such, nochmal: true }); } catch (x) { S.log('ChatGPT erneuern: ' + x.message); } }
    const voll = /usage.?limit|rate.?limit|quota|credits/i.test(t), raus = /unauthori|log ?in|sign in|auth/i.test(t); if (voll) { limit().catch(() => {}); pauseBis = Date.now() + 5 * 60e3; } if (raus) K.t = 0; return { ok: false, fehler: t.slice(0, 400), voll, raus, fadenWeg: !!faden && /thread|not found|unknown/i.test(t) && !voll };
  } finally { if (h) horcher.delete(h); if (p) { p.arbeit = Math.max(0, p.arbeit - 1); if (P === p && th && !(merkTh && signal && signal.aborted)) p.ruf('thread/unsubscribe', { threadId: th }).catch(() => {}); } }
}
// Hält das Programm aktuell, still im Hintergrund und höchstens einmal am Tag
const frisch = () => { if (!an() || process.env.JARVIS_GPT || setup || P && P.arbeit || Date.now() - (info().g || info().t || 0) < 86400e3) return; const i = info(); fs.writeFileSync(path.join(DIR(), 'version.json'), JSON.stringify({ ...i, g: Date.now() })); if (Date.now() - i.t > 7 * 86400e3) laden(() => {}, {}).then(v => S.log('ChatGPT-Programm ist auf ' + v), e => S.log('ChatGPT erneuern: ' + e.message)); };
module.exports = { lebt: p => !!p && P === p, init: (h, tok) => { H = h; TOK = tok; setInterval(frisch, 3600e3).unref(); setTimeout(() => { if (an()) status(true).catch(() => {}); }, 6000).unref(); }, finde, an, frei, status, stand, einrichten, einrichtenStopp, wieder: () => setup && setup.url, trennen, frage, laden, auspacken, stopp: () => { einrichtenStopp(); aus(); }, _setz: setz };
