const fs = require('fs'), path = require('path'); let UD;
const DEF = { keys: [], name: '', voice: true, voiceId: 9, voiceRate: 1.08, volumeStep: 4, button: 1, micId: '', micWarm: false, autostart: true, keepBoard: 0, city: '', words: [], setupDone: false, lastVersion: '', prefer: 'auto', reihe: [], oeff: false, sounds: true, claude: false, claudeBis: 90, claudeOft: 'auto', gpt: false, gptBis: 90, mcMit: '', claudeGross: 'opus', look: {}, schritte: true, keysPc: false, ohneFragen: false, heyJarvis: false, ps: false, kopien: false, freunde: true, hoer: {} };
const S = { cfg: { ...DEF }, facts: [], skills: [], todos: [], timers: [], chats: [], widgets: [], waechter: [], vorgemacht: [], handy: {}, spotify: {} };
const file = n => path.join(UD, n + '.json');
const read = (n, d) => { for (const p of [file(n), file(n) + '.bak']) try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch {} return d; };
const pend = {}; function write(n, v) { try { if (fs.existsSync(file(n))) fs.copyFileSync(file(n), file(n) + '.bak'); fs.writeFileSync(file(n) + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(file(n) + '.tmp', file(n)); } catch (e) { S.log && S.log('Speichern ' + n + ': ' + e.message); } }
const W = require('./win32'), enc = s => { try { const e = W.protect(s); if (W.unprotect(e) === s) return 'win:' + e; } catch {} return s; };
const dec = s => { if (!/^win:/.test(s)) return s; try { return W.unprotect(s.slice(4)); } catch { return ''; } };
let lost = [];   // Keys, die sich nicht lesen lassen, nie überschreiben
S.init = ud => { UD = ud; fs.mkdirSync(UD, { recursive: true }); S.cfg = { ...DEF, ...read('config', {}) }; S.cfg.keys = (S.cfg.keys || []).map(k => { const key = dec(k.key || ''); if (!key && k.key) lost.push(k); return { provider: k.provider, key }; }).filter(k => k.key); S.lost = lost.length; for (const n of ['facts', 'skills', 'todos', 'timers', 'chats', 'widgets', 'waechter', 'vorgemacht', 'handy', 'spotify', 'fort', 'bauplan']) { S[n] = read(n, n === 'handy' || n === 'spotify' || n === 'bauplan' ? {} : []); if (n === 'facts') { const M = require('./gedaechtnis'), o = []; for (const f of S.facts) { const i = o.findIndex(x => M.same(x.text, f.text)); if (i < 0) o.push(f); else if (f.text.length > o[i].text.length) o[i] = f; } if (o.length !== S.facts.length) { S.facts = o; S.save('facts'); } } if (n === 'chats') for (const c of S.chats) c.msgs = (c.msgs || []).filter(m => m.t !== '(Nicht für mich)'); } return S; };
S.save = n => { clearTimeout(pend[n]); pend[n] = setTimeout(() => S.flush(n), 250); };
S.flush = n => { for (const x of n ? [n] : Object.keys(pend)) { clearTimeout(pend[x]); delete pend[x]; if (x === 'cfg') write('config', { ...S.cfg, keys: [...S.cfg.keys.map(k => ({ provider: k.provider, key: enc(k.key) })), ...lost] }); else write(x, S[x]); } };
// ---------- Schlüssel erkennen und aus Haze/Nova übernehmen ----------
S.kind = k => /^gsk_\w{20,}$/.test(k) ? 'groq' : /^sk-or-[\w-]{20,}$/.test(k) ? 'openrouter' : /^AIza[\w-]{30,}$/.test(k) || /^AQ\.[\w.-]{20,}$/.test(k) ? 'gemini' : '';
// In welcher Reihenfolge die KIs drankommen. Ist eine leer, kommt die nächste
const ALLE = ['claude', 'gpt', 'openrouter', 'groq', 'gemini', 'public']; S.reihe = () => { const r = (Array.isArray(S.cfg.reihe) ? S.cfg.reihe : []).filter((x, i, l) => ALLE.includes(x) && l.indexOf(x) === i); return [...r, ...ALLE.filter(x => !r.includes(x))]; };
S.hatKI = () => !!(S.cfg.keys.length || S.cfg.oeff);
S.addKey = k => { k = String(k || '').trim(); const p = S.kind(k); if (!p) return ''; if (!S.cfg.keys.some(x => x.key === k)) { S.cfg.keys.push({ provider: p, key: k }); S.save('cfg'); } return p; };
S.importHaze = appData => {
  const r = { keys: 0, todos: 0, facts: 0, models: 0, from: '' };
  for (const n of ['Haze', 'Nova']) {
    const d = path.join(appData, n); if (!fs.existsSync(d)) continue;
    const before = S.cfg.keys.length; let old = {};
    for (const c of ['config.json', 'config.json.bak']) { let t = ''; try { t = fs.readFileSync(path.join(d, c), 'utf8'); } catch { continue; } try { const j = JSON.parse(t); if (!old.keys) old = j; } catch {} for (const m of t.match(/"(gsk_\w{20,}|sk-or-[\w-]{20,}|AIza[\w-]{30,}|AQ\.[\w.-]{20,})"/g) || []) S.addKey(m.slice(1, -1)); }
    r.keys += S.cfg.keys.length - before; if (r.keys && !r.from) r.from = n;
    if (!S.cfg.city && typeof old.city === 'string') S.cfg.city = old.city; if (Array.isArray(old.words) && !S.cfg.words.length) S.cfg.words = old.words.filter(w => typeof w === 'string' && !/^(haze|nova)$/i.test(w)).slice(0, 60);
    try { const t = JSON.parse(fs.readFileSync(path.join(d, 'todos.json'), 'utf8')), walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { const s = x.text || x.title || x.t; if (typeof s === 'string' && s && !Array.isArray(x.items)) { if (!S.todos.some(y => y.text === s)) { S.todos.push({ id: id(), text: s.slice(0, 200), done: !!(x.done || x.checked) }); r.todos++; } } else Object.values(x).forEach(walk); } }; walk(t); } catch {}
    try { const t = JSON.parse(fs.readFileSync(path.join(d, 'about.json'), 'utf8')), walk = x => { if (typeof x === 'string') { if (x.length > 5 && x.length < 300 && / /.test(x) && !S.facts.some(y => y.text === x)) { S.facts.push({ id: id(), text: x, at: Date.now() }); r.facts++; } } else if (x && typeof x === 'object') Object.values(x).forEach(walk); }; walk(t); } catch {}
    try { const md = path.join(d, 'models'), to = path.join(UD, 'models'); for (const m of fs.readdirSync(md)) if (/^ggml.*\.bin$/.test(m) && !fs.existsSync(path.join(to, m))) { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(path.join(md, m), path.join(to, m)); r.models++; } } catch {}
  }
  for (const n of ['cfg', 'todos', 'facts']) S.save(n); return r;
};
const id = () => Math.random().toString(36).slice(2, 9); S.id = id; module.exports = S;
