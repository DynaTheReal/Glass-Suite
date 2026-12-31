// KI-Anbieter: wechselt selbst weiter, wenn einer voll, langsam oder gesperrt ist
const fetch = require('./netfetch');
const S = require('./store'); const cool = new Map(), dead = new Map(), plain = new Set();
const G = () => process.env.JARVIS_MOCK || 'https://generativelanguage.googleapis.com', Q = () => process.env.JARVIS_MOCK || 'https://api.groq.com', O = () => process.env.JARVIS_MOCK || 'https://openrouter.ai';
const GEM = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'], GRQ = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'], ORT = ['openrouter/free'];
const NAME = { gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter' };
class ApiErr extends Error { constructor(st, msg, wait) { super(msg); this.status = st; this.wait = wait; } }
function waitOf(t, h) { const ra = +(h && h.get('retry-after')); if (ra) return ra * 1000; if (/per ?day|PerDay|daily|\bRPD\b|\bTPD\b/i.test(t)) return 3 * 3600e3; const g = t.match(/"retryDelay":\s*"([\d.]+)s"/); if (g) return +g[1] * 1000 + 500; const q = t.match(/try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/); if (q) return ((+q[1] || 0) * 3600 + (+q[2] || 0) * 60 + (+q[3] || 0)) * 1000 + 500; return 60e3; }
async function http(url, opt, signal, ms = 14000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(new Error('Zeit abgelaufen')), ms), ab = () => ac.abort(signal.reason); if (signal) { if (signal.aborted) throw signal.reason || Error('abgebrochen'); signal.addEventListener('abort', ab); }
  try { const r = await fetch(url, { ...opt, signal: ac.signal }), tx = await r.text(); if (!r.ok) { let m = tx; try { const j = JSON.parse(tx); m = (j.error && (j.error.message || j.error)) || tx; } catch {} throw new ApiErr(r.status, String(m).slice(0, 300), waitOf(tx, r.headers)); } return JSON.parse(tx); } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', ab); }
}
const cid = c => c.key.slice(-6) + '|' + c.model;
function punish(c, e) {
  if (!(e instanceof ApiErr)) { cool.set(cid(c), Date.now() + 120e3); return; }
  if (e.status === 404 || /not found|decommission|no longer|not supported for/i.test(e.message)) cool.set(cid(c), Date.now() + 24 * 3600e3);
  else if (e.status === 401 || e.status === 403 || /api key not valid|invalid api key|API_KEY_INVALID/i.test(e.message)) dead.set(c.key, e.message.slice(0, 120));
  else cool.set(cid(c), Date.now() + (e.status === 429 ? e.wait : e.status === 413 ? 60e3 : e.status === 503 ? 120e3 : 25e3));
}
const free = c => !dead.has(c.key) && !(cool.get(cid(c)) > Date.now());
function chain(mode, all, denk) {
  const ks = p => S.cfg.keys.filter(k => k.provider === p).map(k => k.key), gem = GEM.flatMap(m => ks('gemini').map(key => ({ p: 'gemini', key, model: m }))), grq = GRQ.flatMap(m => ks('groq').map(key => ({ p: 'groq', key, model: m }))), ort = ORT.flatMap(m => ks('openrouter').map(key => ({ p: 'openrouter', key, model: m })));
  const best = m => /flash$/.test(m.model) ? 0 : 1, vision = mode === 'vision' || mode === 'point', first = S.cfg.prefer; const l = vision ? [...(mode === 'point' ? [...gem].sort((a, b) => best(a) - best(b)) : gem), ...grq.filter(c => /qwen/.test(c.model)), ...ort]   : denk ? [...[...gem].sort((a, b) => best(a) - best(b)).filter(c => best(c) === 0), ...grq.filter(c => /120b/.test(c.model)), ...gem.filter(c => best(c)), ...grq.filter(c => !/120b/.test(c.model)), ...ort] : first === 'gemini' ? [...gem, ...grq, ...ort] : [...grq, ...gem, ...ort];
  return all ? l : l.filter(free);
}
// ---------- Formate ----------
function toGemini(msgs) {
  const out = []; for (const m of msgs) {
    if (m.role === 'user') out.push({ role: 'user', parts: [{ text: m.text }, ...(m.images || []).map(d => ({ inlineData: { mimeType: 'image/jpeg', data: d } }))] });
    else if (m.role === 'model') out.push({ role: 'model', parts: m.gem || [...(m.text ? [{ text: m.text }] : []), ...(m.calls || []).map((c, i) => ({ functionCall: { name: c.name, args: c.args }, ...(i ? {} : { thoughtSignature: 'skip_thought_signature_validator' }) }))] });
    else out.push({ role: 'user', parts: m.results.map(r => ({ functionResponse: { ...(r.gid ? { id: r.gid } : {}), name: r.name, response: { result: r.out } } })) });
  } return out;
}
function toOpenAI(sys, msgs) {
  const out = [{ role: 'system', content: sys }]; for (const m of msgs) {
    if (m.role === 'user') out.push({ role: 'user', content: m.images && m.images.length ? [{ type: 'text', text: m.text }, ...m.images.map(d => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + d } }))] : m.text });
    else if (m.role === 'model') out.push({ role: 'assistant', content: m.text || '', ...(m.calls && m.calls.length ? { tool_calls: m.calls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) });
    else for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: typeof r.out === 'string' ? r.out : JSON.stringify(r.out) });
  } return out;
}
const up = o => { if (Array.isArray(o)) return o.map(up); if (!o || typeof o !== 'object') return o; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = k === 'type' && typeof v === 'string' ? v.toUpperCase() : up(v); return r; };
const STUFE = { minimal: 0, low: 1, medium: 2, high: 3 };
async function one(c, { system, messages, tools, temp = .4, max = 3000, signal, audio, denk, ms }) {
  const st = audio ? 'minimal' : denk || 'low';
  if (c.p === 'gemini') {
    const body = { systemInstruction: { parts: [{ text: system }] }, contents: toGemini(messages), generationConfig: { temperature: temp, maxOutputTokens: max + (STUFE[st] > 1 ? 7000 : 2500) } };
    if (audio) body.contents[body.contents.length - 1].parts.push({ inlineData: { mimeType: 'audio/wav', data: audio } });
    if (!plain.has(c.model)) body.generationConfig.thinkingConfig = { thinkingLevel: st === 'minimal' && /3\.8/.test(c.model) ? 'low' : st };
    if (tools && tools.length) body.tools = [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: up(t.parameters) })) }];
    let j; try { j = await http(`${G()}/v1beta/models/${c.model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.key }, body: JSON.stringify(body) }, signal, ms || (STUFE[st] > 1 ? 24000 : 14000)); } catch (e) { if (e.status === 400 && /thinking/i.test(e.message) && !plain.has(c.model)) { plain.add(c.model); return one(c, { system, messages, tools, temp, max, signal, audio, denk, ms }); } throw e; }
    const ps = (((j.candidates || [])[0] || {}).content || {}).parts || []; const calls = ps.filter(p => p.functionCall).map(p => ({ id: 'c' + S.id(), gid: p.functionCall.id, name: p.functionCall.name, args: p.functionCall.args || {} })), text = ps.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    if (!calls.length && !text) throw new ApiErr(500, 'leere Antwort'); return { text, calls, gem: ps };
  }
  const url = c.p === 'groq' ? Q() + '/openai/v1/chat/completions' : O() + '/api/v1/chat/completions';
  const body = { model: c.model, messages: toOpenAI(system, messages), temperature: temp, max_completion_tokens: max }; if (tools && tools.length) { body.tools = tools.map(t => ({ type: 'function', function: t })); body.tool_choice = 'auto'; } if (/gpt-oss/.test(c.model)) body.reasoning_effort = STUFE[st] > 1 ? 'medium' : 'low';
  const j = await http(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.key }, body: JSON.stringify(body) }, signal, ms || 14000), m = ((j.choices || [])[0] || {}).message || {};
  const calls = (m.tool_calls || []).map(t => { let a = {}; try { a = JSON.parse(t.function.arguments || '{}'); } catch {} return { id: t.id || 'c' + S.id(), name: t.function.name, args: a }; }), text = String(m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!calls.length && !text) throw new ApiErr(500, 'leere Antwort'); return { text, calls };
}
// Fragt die schnellste KI. Kommt nach 3,5 Sekunden nichts, fragt er zusätzlich die nächste: Wer zuerst antwortet, gewinnt.
const sieht = () => chain('vision', true).some(c => !dead.has(c.key));
const HEDGE = () => +process.env.JARVIS_HEDGE || 3500;
async function chat(o) {
  let l = chain(o.mode, false, o.denk === 'medium'); if (!l.length) { const w = Math.min(...chain(o.mode, true).filter(c => !dead.has(c.key)).map(c => (cool.get(cid(c)) || 0) - Date.now())); if (w > 0 && w < (o.geduld || 12000)) { await new Promise(r => setTimeout(r, w + 150)); l = chain(o.mode, false, o.denk === 'medium'); } }
  if (!l.length) throw Object.assign(Error(S.cfg.keys.length ? 'Die KI-Limits sind gerade voll' : 'Es fehlt noch ein API-Key'), { none: true });
  const stick = o.stick && l.findIndex(c => cid(c) === o.stick.id); if (stick > 0) l.unshift(l.splice(stick, 1)[0]);
  return new Promise((res, rej) => {
    let i = 0, act = 0, done = false, last = null, T; const acs = [], end = () => { done = true; clearTimeout(T); acs.forEach(a => a.abort()); if (o.signal) o.signal.removeEventListener('abort', stop); }, stop = () => { if (!done) { end(); rej(Error('abgebrochen')); } }; if (o.signal) { if (o.signal.aborted) return rej(Error('abgebrochen')); o.signal.addEventListener('abort', stop); }
    const next = () => { if (done) return; clearTimeout(T); while (i < l.length && !free(l[i])) i++; if (i >= l.length || act >= 3) { if (!act) { end(); rej(Object.assign(Error('Gerade antwortet keine KI'), { none: true, last })); } return; } const c = l[i++], ac = new AbortController(), t0 = Date.now(); acs.push(ac); act++; T = setTimeout(next, o.hedge || HEDGE());
      one(c, { ...o, signal: ac.signal }).then(r => { if (done) return; end(); r.via = NAME[c.p] + ' · ' + c.model.replace(/^.*\//, ''); r.ms = Date.now() - t0; if (o.stick) o.stick.id = cid(c); res(r); }, e => { act--; if (done) return; punish(c, e); last = e; S.log && S.log(`KI ${c.p}/${c.model}: ${e.status || ''} ${String(e.message).slice(0, 170)}`); next(); }); };
    next();
  });
}
async function test(k) { const p = S.kind(k); if (!p) return { ok: false, msg: 'Das sieht nicht wie ein Key aus' }; dead.delete(k); try { if (p === 'gemini') await http(G() + '/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': k } }, null, 12000); else await http(p === 'groq' ? Q() + '/openai/v1/models' : O() + '/api/v1/key', { headers: { authorization: 'Bearer ' + k } }, null, 12000); return { ok: true, msg: 'Funktioniert' }; } catch (e) { if (e.status === 401 || e.status === 403 || e.status === 400) dead.set(k, 'ungültig'); return { ok: false, msg: e.status ? 'Key wird nicht angenommen' : 'Keine Verbindung' }; } }
const status = k => dead.has(k) ? 'ungültig' : [...cool].some(([i, t]) => i.startsWith(k.slice(-6) + '|') && t > Date.now()) ? 'teilweise voll' : 'bereit';
module.exports = { sieht, chat, test, status, http, cool, dead, NAME, Q, reset: () => { cool.clear(); dead.clear(); }, any: () => chain('smart').length > 0 };
