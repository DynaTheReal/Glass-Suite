// Fragt Claude Code ab und zu, wie viel vom Claude-Limit schon verbraucht ist, und entscheidet, wie oft Claude ran darf.
// Kostet keine Nachricht und liest keine Anmeldedaten: Claude Code antwortet selbst (get_usage).
const S = require('./store'); let X = null, lauf = null, L = { t: 0, da: false, h: null, w: null };
const fenster = f => f && Number.isFinite(+f.utilization) && f.utilization !== null ? { p: Math.max(0, Math.min(100, +f.utilization)), bis: f.resets_at ? Date.parse(f.resets_at) || 0 : 0 } : null;
const jetzt = f => f ? f.bis && f.bis < Date.now() ? 0 : f.p : null;   // Fenster schon neu gestartet: wieder leer
function hol() {
  if (lauf) return lauf; if (!X.da()) return Promise.resolve(L); return lauf = new Promise(res => {
    let b = '', c, zu = false; const ende = r => { if (zu) return; zu = true; clearTimeout(t); try { c.stdin.end(); } catch {} setTimeout(() => { try { c.exitCode === null && c.kill(); } catch {} }, 700); lauf = null; L.versuch = Date.now(); const rl = r && r.rate_limits; if (rl) { const h = fenster(rl.five_hour), w = fenster(rl.seven_day); if (h || w) { L = { t: Date.now(), versuch: Date.now(), da: true, h, w, abo: r.subscription_type || '' }; S.log(`Claude-Limit: 5 Stunden ${h ? h.p : '?'} %, Woche ${w ? w.p : '?'} %, Stufe ${stufe()}`); if (X.neu) X.neu(); } } else if (r) S.log('Claude-Limit: keine Angabe'); res(L); };
    const t = setTimeout(() => ende(null), 20000); try { c = X.starte(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--strict-mcp-config', '--tools', '', '--no-session-persistence']); } catch { return ende(null); }
    c.on('error', () => ende(null)); c.on('close', () => ende(null)); c.stdin.on('error', () => {}); c.stderr.resume(); c.stdout.setEncoding('utf8'); c.stdout.on('data', d => { b += d; const l = b.split('\n'); b = l.pop(); for (const x of l) { let j; try { j = JSON.parse(x); } catch { continue; } if (j.type === 'control_response') ende((j.response || {}).response || {}); } });
    c.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'limit', request: { subtype: 'get_usage', skip_behaviors: true } }) + '\n');
  });
}
// Während Claude arbeitet, meldet er selbst, wenn es eng wird
function meldung(i) { if (!i || !i.rateLimitType) return; const k = i.rateLimitType === 'five_hour' ? 'h' : /^seven_day/.test(i.rateLimitType) ? 'w' : ''; if (!k) return; let u = Number.isFinite(i.utilization) ? (i.utilization <= 1 ? i.utilization * 100 : i.utilization) : null; if (i.status === 'rejected') u = 100; else if (u == null && i.status === 'allowed_warning') u = Math.max(80, jetzt(L[k]) || 0); if (u == null) return; L[k] = { p: Math.min(100, u), bis: i.resetsAt ? i.resetsAt * 1000 : (L[k] || {}).bis || 0 }; L.da = true; }
// alles: fast immer Claude · schwer: nur Schweres · wenig: nur, was sonst keiner kann · selten: nur, wenn er es ausdrücklich sagt · voll
function stufe() {
  if (!L.da) return 'schwer'; const w = jetzt(L.w), h = jetzt(L.h), W = w == null ? 0 : w, H = h == null ? 0 : h; const ab = Math.max(30, Math.min(100, +S.cfg.claudeBis || 90)), oft = S.cfg.claudeOft || 'auto'; if (W >= 100 || H >= 100) return 'voll'; if (W >= ab || H >= 97) return 'selten'; if (oft === 'viel') return 'alles'; if (oft === 'wenig') return W >= ab - 10 || H >= 85 ? 'wenig' : 'schwer'; if (W >= ab - 7 || H >= 88) return 'wenig'; if (W >= ab - 35 || H >= 65) return 'schwer';
  if (L.w && L.w.bis > Date.now()) { const rum = 100 * (1 - (L.w.bis - Date.now()) / (7 * 86400e3)); if (W >= 25 && W > rum + 25) return 'schwer'; }   // er verbraucht viel schneller, als die Woche vergeht
  return 'alles';
}
const TXT = { get selten() { return `Deine Grenze von ${Math.max(30, Math.min(100, +S.cfg.claudeBis || 90))} % ist erreicht. Claude kommt nur noch, wenn du „nimm Claude“ sagst.`; }, alles: 'Noch viel frei, Claude macht fast alles.', schwer: 'Claude macht nur schwere Sachen.', wenig: 'Wird knapp, Claude macht nur noch PC, Bauen und 3D.', voll: 'Voll, Claude macht gerade Pause.' };
const wann = b => { if (!b || b < Date.now()) return ''; const d = new Date(b), u = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `um ${u} Uhr` : d.toLocaleDateString('de-DE', { weekday: 'long' }) + ` um ${u} Uhr`; };
const stand = () => ({ da: L.da, t: L.t, h: jetzt(L.h), w: jetzt(L.w), hBis: wann((L.h || {}).bis), wBis: wann((L.w || {}).bis), stufe: stufe(), text: L.da ? TXT[stufe()] : 'Claude sagt gerade nicht, wie viel frei ist. Ich nehme ihn nur für schwere Sachen.' });
// Ab und zu nachschauen, nie warten lassen
function auffrischen(alt = 15 * 60e3) { if (S.cfg.claude && Date.now() - Math.max(L.t, (L.versuch || 0) + (L.da ? 0 : 5 * 60e3)) > alt) hol().catch(() => {}); }
const grund = () => { const v = jetzt(L.w) >= 100 ? L.w : L.h; const b = wann((v || {}).bis); return `Dein Claude-Limit ist voll${b ? `, ${b} geht es weiter` : ''}.`; };
module.exports = { init: x => { X = x; }, hol, meldung, stufe, stand, auffrischen, grund, TXT, _setz: x => { L = x; } };
