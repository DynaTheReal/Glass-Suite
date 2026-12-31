// KI-Anbieter: wechselt selbst weiter, wenn einer voll, langsam oder gesperrt ist
const fetch = require('./netfetch');
const S = require('./store'); const cool = new Map(), dead = new Map(), plain = new Set();
const G = () => process.env.JARVIS_MOCK || 'https://generativelanguage.googleapis.com', Q = () => process.env.JARVIS_MOCK || 'https://api.groq.com', O = () => process.env.JARVIS_MOCK || 'https://openrouter.ai';
const GEM = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'], GRQ = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'], ORT = ['openrouter/free'];
const OE = () => require('./oeffentlich'), NAME = { gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter' };
class ApiErr extends Error { constructor(st, msg, wait) { super(msg); this.status = st; this.wait = wait; } }
function waitOf(t, h) { const ra = +(h && h.get('retry-after')); if (ra) return ra * 1000; if (/per ?day|PerDay|daily|\bRPD\b|\bTPD\b/i.test(t)) return 3 * 3600e3; const g = t.match(/"retryDelay":\s*"([\d.]+)s"/); if (g) return +g[1] * 1000 + 500; const q = t.match(/try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/); if (q) return ((+q[1] || 0) * 3600 + (+q[2] || 0) * 60 + (+q[3] || 0)) * 1000 + 500; return 60e3; }
async function http(url, opt, signal, ms = 14000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(new Error('Zeit abgelaufen')), ms), ab = () => ac.abort(signal.reason); if (signal) { if (signal.aborted) throw signal.reason || Error('abgebrochen'); signal.addEventListener('abort', ab); }
  try { const r = await fetch(url, { ...opt, signal: ac.signal }), tx = await r.text(); if (!r.ok) { let m = tx; try { const j = JSON.parse(tx); m = (j.error && (j.error.message || j.error)) || tx; } catch {} throw new ApiErr(r.status, String(m).slice(0, 300), waitOf(tx, r.headers)); } return JSON.parse(tx); } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', ab); }
}
// Liest die Antwort mit, während sie entsteht (Server-Sent Events)
async function sse(url, opt, signal, ms, on) {
  const ac = new AbortController(); let t = setTimeout(() => ac.abort(new Error('Zeit abgelaufen')), ms); const ab = () => ac.abort(signal.reason); if (signal) { if (signal.aborted) throw signal.reason || Error('abgebrochen'); signal.addEventListener('abort', ab); }
  try { const r = await fetch(url, { ...opt, signal: ac.signal }); if (!r.ok) { const tx = await r.text(); let m = tx; try { const j = JSON.parse(tx); m = ((j[0] || j).error && ((j[0] || j).error.message || (j[0] || j).error)) || tx; } catch {} throw new ApiErr(r.status, String(m).slice(0, 300), waitOf(tx, r.headers)); } const d = new TextDecoder(); let b = ''; const zeile = x => { x = x.trim(); if (!x.startsWith('data:')) return; x = x.slice(5).trim(); if (!x || x === '[DONE]') return; let j; try { j = JSON.parse(x); } catch { return; } if (j.error) throw new ApiErr(+j.error.code || 500, String(j.error.message || j.error).slice(0, 300), 30e3); on(j); }; for await (const c of r.body) { clearTimeout(t); t = setTimeout(() => ac.abort(new Error('Zeit abgelaufen')), ms); b += d.decode(c, { stream: true }); const l = b.split('\n'); b = l.pop(); l.forEach(zeile); } zeile(b); } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', ab); }
}
const cid = c => c.key.slice(-6) + '|' + c.model;
function punish(c, e) {
  if (c.oe && e instanceof ApiErr && (e.status === 401 || e.status === 403)) { cool.set(cid(c), Date.now() + 600e3); return; }
  if (!(e instanceof ApiErr)) { cool.set(cid(c), Date.now() + 120e3); return; }
  if (e.status === 404 || /not found|decommission|no longer|not supported for/i.test(e.message)) cool.set(cid(c), Date.now() + 24 * 3600e3);
  else if (e.status === 401 || e.status === 403 || /api key not valid|invalid api key|API_KEY_INVALID/i.test(e.message)) dead.set(c.key, e.message.slice(0, 120));
  else cool.set(cid(c), Date.now() + (e.status === 429 ? e.wait : e.status === 413 ? 60e3 : e.status === 503 ? 120e3 : 25e3));
}
const free = c => !dead.has(c.key) && !(cool.get(cid(c)) > Date.now());
function chain(mode, all, denk) {
  const ks = p => S.cfg.keys.filter(k => k.provider === p).map(k => k.key), gem = GEM.flatMap(m => ks('gemini').map(key => ({ p: 'gemini', key, model: m }))), grq = GRQ.flatMap(m => ks('groq').map(key => ({ p: 'groq', key, model: m }))), ort = ORT.flatMap(m => ks('openrouter').map(key => ({ p: 'openrouter', key, model: m })));
  const best = m => /flash$/.test(m.model) ? 0 : 1, vision = mode === 'vision' || mode === 'point', nach = { gemini: denk ? [...gem].sort((a, b) => best(a) - best(b)) : gem, groq: grq, openrouter: ort, public: [...(OE().hat('groq') ? GRQ.map(m => ({ p: 'groq', key: 'public-groq', model: m, oe: true })) : []), ...(OE().hat('openrouter') ? ORT.map(m => ({ p: 'openrouter', key: 'public-orou', model: m, oe: true })) : [])] }; const l = vision ? [...(mode === 'point' ? [...gem].sort((a, b) => best(a) - best(b)) : gem), ...grq.filter(c => /qwen/.test(c.model)), ...ort, ...nach.public.filter(c => /qwen|router/.test(c.model))]   : S.reihe().flatMap(p => nach[p] || []);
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
async function one(c, { system, messages, tools, temp = .4, max = 3000, signal, audio, denk, ms, onText }) {
  const st = audio ? 'minimal' : denk || 'low';
  if (c.p === 'gemini') {
    const body = { systemInstruction: { parts: [{ text: system }] }, contents: toGemini(messages), generationConfig: { temperature: temp, maxOutputTokens: max + (STUFE[st] > 1 ? 7000 : 2500) } };
    if (audio) body.contents[body.contents.length - 1].parts.push({ inlineData: { mimeType: 'audio/wav', data: audio } });
    if (!plain.has(c.model)) body.generationConfig.thinkingConfig = { thinkingLevel: st === 'minimal' && /3\.8/.test(c.model) ? 'low' : st };
    if (tools && tools.length) body.tools = [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: up(t.parameters) })) }];
    let j; try { if (onText) { const ps = []; await sse(`${G()}/v1beta/models/${c.model}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.key }, body: JSON.stringify(body) }, signal, ms || (STUFE[st] > 1 ? 24000 : 14000), j => { for (const p of (((j.candidates || [])[0] || {}).content || {}).parts || []) { const v = ps[ps.length - 1]; if (p.text && !p.thought) onText(p.text); if (p.text && v && v.text && !!v.thought === !!p.thought && !v.thoughtSignature && !p.functionCall) { v.text += p.text; if (p.thoughtSignature) v.thoughtSignature = p.thoughtSignature; } else ps.push({ ...p }); } }); j = { candidates: [{ content: { parts: ps } }] }; } else j = await http(`${G()}/v1beta/models/${c.model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.key }, body: JSON.stringify(body) }, signal, ms || (STUFE[st] > 1 ? 24000 : 14000)); } catch (e) { if (e.status === 400 && /thinking/i.test(e.message) && !plain.has(c.model)) { plain.add(c.model); return one(c, { system, messages, tools, temp, max, signal, audio, denk, ms, onText }); } throw e; }
    const ps = (((j.candidates || [])[0] || {}).content || {}).parts || []; const calls = ps.filter(p => p.functionCall).map(p => ({ id: 'c' + S.id(), gid: p.functionCall.id, name: p.functionCall.name, args: p.functionCall.args || {} })), text = ps.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    if (!calls.length && !text) throw new ApiErr(500, 'leere Antwort'); return { text, calls, gem: ps };
  }
  const url = c.oe ? OE().url(c.p) + 'chat/completions' : c.p === 'groq' ? Q() + '/openai/v1/chat/completions' : O() + '/api/v1/chat/completions';
  const body = { model: c.model, messages: toOpenAI(system, messages), temperature: temp, max_completion_tokens: max }; if (tools && tools.length) { body.tools = tools.map(t => ({ type: 'function', function: t })); body.tool_choice = 'auto'; } if (/gpt-oss/.test(c.model)) body.reasoning_effort = STUFE[st] > 1 ? 'medium' : 'low';
  const kopf = { 'content-type': 'application/json', authorization: 'Bearer ' + c.key }; let m; if (onText) { m = { content: '', tool_calls: [] }; let denkt = false; await sse(url, { method: 'POST', headers: kopf, body: JSON.stringify({ ...body, stream: true }) }, signal, ms || 14000, j => { const d = ((j.choices || [])[0] || {}).delta || {}; if (d.content) { m.content += d.content; if (/<think>/.test(m.content) && !/<\/think>/.test(m.content)) denkt = true; else if (denkt) denkt = false; else if (!/<think>/.test(m.content) && !/^<t?h?i?n?k?$/.test(m.content)) onText(d.content); } for (const t of d.tool_calls || []) { const i = t.index || 0, v = m.tool_calls[i] = m.tool_calls[i] || { id: '', function: { name: '', arguments: '' } }; if (t.id) v.id = t.id; if (t.function) { if (t.function.name) v.function.name += t.function.name; if (t.function.arguments) v.function.arguments += t.function.arguments; } } }); m.tool_calls = m.tool_calls.filter(Boolean); }
  else m = (((await http(url, { method: 'POST', headers: kopf, body: JSON.stringify(body) }, signal, ms || 14000)).choices || [])[0] || {}).message || {};
  const calls = (m.tool_calls || []).map(t => { let a = {}; try { a = JSON.parse(t.function.arguments || '{}'); } catch {} return { id: t.id || 'c' + S.id(), name: t.function.name, args: a }; }), text = String(m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!calls.length && !text) throw new ApiErr(500, 'leere Antwort'); return { text, calls };
}
// Fragt die schnellste KI. Kommt nach 3,5 Sekunden nichts, fragt er zusätzlich die nächste: Wer zuerst antwortet, gewinnt.
const sieht = () => chain('vision', true).some(c => !dead.has(c.key));
const HEDGE = () => +process.env.JARVIS_HEDGE || 3500;
async function chat(o) {
  const gut = l => o.stark ? l.filter(c => !/20b|openrouter\/free/.test(c.model)) : l; let l = gut(chain(o.mode, false, o.denk === 'medium')); if (!l.length && o.stark) throw Object.assign(Error('Die guten Gratis-KIs sind gerade leer'), { none: true, stark: true }); if (!l.length) { const w = Math.min(...chain(o.mode, true).filter(c => !dead.has(c.key)).map(c => (cool.get(cid(c)) || 0) - Date.now())); if (w > 0 && w < (o.geduld || 12000)) { await new Promise(r => setTimeout(r, w + 150)); l = chain(o.mode, false, o.denk === 'medium'); } }
  if (!l.length) throw Object.assign(Error(S.hatKI() ? S.cfg.keys.length ? 'Die KI-Limits sind gerade voll' : (OE().hat('groq') || OE().hat('openrouter') ? 'Der Public API Key ist gerade leer, weil ihn alle zusammen benutzen' : 'Der Public API Key ist gerade aus. Mit einem eigenen Key geht es immer') : 'Es fehlt noch ein API-Key'), { none: true });
  const stick = o.stick && l.findIndex(c => cid(c) === o.stick.id); if (stick > 0) l.unshift(l.splice(stick, 1)[0]);
  return new Promise((res, rej) => {
    let i = 0, act = 0, done = false, last = null, T, redet = 0; const acs = [], end = () => { done = true; clearTimeout(T); acs.forEach(a => a.abort()); if (o.signal) o.signal.removeEventListener('abort', stop); }, stop = () => { if (!done) { end(); rej(Error('abgebrochen')); } }; if (o.signal) { if (o.signal.aborted) return rej(Error('abgebrochen')); o.signal.addEventListener('abort', stop); }
    const next = () => { if (done) return; clearTimeout(T); while (i < l.length && !free(l[i])) i++; if (i >= l.length || act >= 3) { if (!act) { end(); rej(Object.assign(Error('Gerade antwortet keine KI'), { none: true, last })); } return; } const c = l[i++], ac = new AbortController(), t0 = Date.now(); acs.push(ac); act++; T = setTimeout(next, o.hedge || HEDGE());
      const nr = i; one(c, { ...o, signal: ac.signal, onText: o.onText && (t => { if (done) return; if (!redet) { redet = nr; clearTimeout(T); } if (redet === nr) o.onText(t); }) }).then(r => { if (done || redet && redet !== nr) return; end(); r.via = (c.oe ? 'Public Key' : NAME[c.p]) + ' · ' + c.model.replace(/^.*\//, ''); r.ms = Date.now() - t0; if (o.stick) o.stick.id = cid(c); res(r); }, e => { act--; if (done) return; if (redet === nr) redet = -1; punish(c, e); last = e; S.log && S.log(`KI ${c.p}/${c.model}: ${e.status || ''} ${String(e.message).slice(0, 170)}`); next(); }); };
    next();
  });
}
async function test(k) { const p = S.kind(k); if (!p) return { ok: false, msg: 'Das sieht nicht wie ein Key aus' }; dead.delete(k); try { if (p === 'gemini') await http(G() + '/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': k } }, null, 12000); else await http(p === 'groq' ? Q() + '/openai/v1/models' : O() + '/api/v1/key', { headers: { authorization: 'Bearer ' + k } }, null, 12000); return { ok: true, msg: 'Funktioniert' }; } catch (e) { if (e.status === 401 || e.status === 403 || e.status === 400) dead.set(k, 'ungültig'); return { ok: false, msg: e.status ? 'Key wird nicht angenommen' : 'Keine Verbindung' }; } }
const status = k => dead.has(k) ? 'ungültig' : [...cool].some(([i, t]) => i.startsWith(k.slice(-6) + '|') && t > Date.now()) ? 'teilweise voll' : 'bereit';
module.exports = { geht: p => chain('smart').some(c => p === 'public' ? c.oe : !c.oe && c.p === p), sieht, chat, test, status, http, cool, dead, NAME, Q, reset: () => { cool.clear(); dead.clear(); }, any: () => chain('smart').length > 0 };
