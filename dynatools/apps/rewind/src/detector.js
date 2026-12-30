// Fortnite event detection: reads HUD text from low-res grayscale frames (OCR) and
// turns known phrases into timeline events (eliminations, Victory Royale, items …).
const path = require('path');
const EventEmitter = require('events');
const cfg = require('./config');

// Screen regions (fractions of the screen)
const REGIONS = [
  { id: 'center', box: [0.27, 0.50, 0.73, 0.84], scale: 2, rules: null },
  { id: 'top', box: [0.18, 0.06, 0.82, 0.44], scale: 1, rules: null },
  { id: 'right', box: [0.60, 0.36, 1.0, 0.86], scale: 2, rules: null },
  { id: 'feed', box: [0.0, 0.52, 0.40, 0.90], scale: 2, rules: null, needName: true },
];

function norm(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9ÄÖÜ#]+/g, ' ').replace(/\s+/g, ' ').trim(); }

function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = new Array(n + 1).fill(0).map((_, i) => i), cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
// fuzzy word-sequence search: every keyword word must match one text word
// (short words exactly, long words with 1-2 OCR mistakes). Returns char index or -1.
function wordTol(w) { return w.length <= 3 ? 0 : w.length <= 6 ? 1 : 2; }
function fuzzyFind(text, kw) {
  const i = text.indexOf(kw); if (i >= 0 && (i === 0 || text[i - 1] === ' ')) return i;
  const tw = text.split(' '), kws = kw.split(' ');
  const starts = []; let pos = 0; for (const w of tw) { starts.push(pos); pos += w.length + 1; }
  for (let k = 0; k + kws.length <= tw.length; k++) {
    let ok = true;
    for (let j = 0; j < kws.length && ok; j++) ok = lev(tw[k + j], kws[j]) <= wordTol(kws[j]);
    if (ok) return starts[k];
  }
  return -1;
}

function matchRules(rawText, rules, playerName) {
  const text = norm(rawText);
  if (!text) return [];
  const hits = [];
  const taken = [];
  const name = norm(playerName);
  for (const r of rules) {
    if (!r.on) continue;
    for (const kwRaw of r.kw) {
      const kw = norm(kwRaw); if (!kw) continue;
      const at = fuzzyFind(text, kw);
      if (at < 0) continue;
      // don't let "ELIMINATED" re-match inside "ELIMINATED BY"
      if (taken.some(([a, b]) => at >= a && at < b)) continue;
      taken.push([at, at + kw.length + 1]);
      const after = text.slice(at + kw.length).trim().split(' ').slice(0, 2).join(' ');
      hits.push({ rule: r, key: r.id + ':' + after.slice(0, 12), detail: after });
      break;
    }
  }
  return hits;
}

class Detector extends EventEmitter {
  constructor() {
    super();
    this.worker = null; this.initing = null; this.busy = false;
    this.last = new Map(); this.lastAny = 0; this.lastSig = {};
    this.events = []; // {t,type,label,icon,text}
  }
  async init() {
    if (this.worker) return this.worker;
    if (Date.now() < (this.failUntil || 0)) throw new Error('ocr backoff');
    if (this.initing) return this.initing;
    this.initing = (async () => {
      const { createWorker } = require('tesseract.js');
      const zlib = require('zlib');
      const fs = require('fs');
      const dataDir = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
      const { app } = require('electron');
      const cacheDir = path.join(app.getPath('userData'), 'ocr');
      const td = path.join(cacheDir, 'eng.traineddata');
      if (!fs.existsSync(td)) {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(td, zlib.gunzipSync(fs.readFileSync(path.join(dataDir, '4.0.0', 'eng.traineddata.gz'))));
      }
      // loads from the cache file first (works inside Electron, no download)
      const w = await createWorker('eng', 1, { cachePath: cacheDir, cacheMethod: 'readOnly', langPath: 'http://127.0.0.1:9/none', gzip: false });
      await w.setParameters({ tessedit_pageseg_mode: '11' }); // sparse text
      this.worker = w; return w;
    })();
    try { return await this.initing; }
    catch (e) { console.log('[ocr] init failed', e && e.message); this.initing = null; this.failUntil = Date.now() + 60000; throw e; }
  }
  async stop() { if (this.worker) { try { await this.worker.terminate(); } catch {} this.worker = null; this.initing = null; } }

  region(frame, r) {
    const { w: W, h: H, data: g } = frame;
    const [x0, y0, x1, y1] = r.box;
    const X = Math.round(x0 * W), Y = Math.round(y0 * H);
    const w = Math.round((x1 - x0) * W), h = Math.round((y1 - y0) * H);
    // brightness pre-check + signature
    let bright = 0, sig = 0;
    for (let y = 0; y < h; y += 3) {
      const row = (Y + y) * W + X;
      for (let x = 0; x < w; x += 3) { if (g[row + x] > 205) { bright++; sig = (sig * 31 + x * 7 + y) >>> 0; } }
    }
    const minBright = 25;
    if (bright < minBright) return null;
    if (this.lastSig[r.id] === sig) return null;
    this.lastSig[r.id] = sig;
    const sc = r.scale, ow = w * sc, oh = h * sc;
    const out = Buffer.alloc(ow * oh);
    for (let y = 0; y < oh; y++) {
      const sy = (Y + ((y / sc) | 0)) * W + X;
      for (let x = 0; x < ow; x++) out[y * ow + x] = g[sy + ((x / sc) | 0)] > 195 ? 0 : 255;
    }
    return Buffer.concat([Buffer.from(`P5\n${ow} ${oh}\n255\n`), out]);
  }

  async process(frame) {
    if (this.busy) return;
    this.busy = true;
    try {
      const w = await this.init();
      const s = cfg.get();
      for (const r of REGIONS) {
        if (r.needName && !s.playerName) continue;
        const img = this.region(frame, r);
        if (!img) continue;
        const { data } = await w.recognize(img);
        this.handleText(data.text || '', frame.t, r.id, s);
      }
    } catch (e) { /* ignore single frame errors */ }
    finally { this.busy = false; }
  }

  handleText(text, t, regionId, s) {
    let rules = s.rules;
    if (regionId === 'feed') {
      // kill feed: only count lines that start with your own name
      const name = norm(s.playerName); const T = norm(text);
      const lines = String(text).split('\n').map(norm).filter(l => l.startsWith(name) && /ELIMINATED|KNOCKED|ELIMINIERT/.test(l));
      text = lines.map(l => l.slice(name.length)).join('\n');
      rules = rules.filter(r => r.id === 'elim' || r.id === 'knock');
      if (!text.trim() || !T) return;
    }
    const hits = matchRules(text, rules, s.playerName);
    for (const h of hits) this.add(h, t, text);
  }

  add(hit, t, text) {
    const id = hit.rule.id;
    const prev = this.last.get(hit.key);
    const prevType = this.last.get('type:' + id);
    if (id === 'elim' || id === 'knock') {
      if (prev && t - prev < 7000) return;               // same victim still on screen
      if (prevType && t - prevType < 900) return;
    } else {
      const cool = id === 'victory' || id === 'death' ? 60000 : 15000;
      if (prevType && t - prevType < cool) return;
    }
    this.last.set(hit.key, t); this.last.set('type:' + id, t);
    const ev = { t, type: id, label: hit.rule.label, icon: hit.rule.icon || 'dot', text: String(text).replace(/\s+/g, ' ').slice(0, 80) };
    this.events.push(ev);
    const cut = Date.now() - 45 * 60000;
    while (this.events.length && this.events[0].t < cut) this.events.shift();
    this.emit('event', ev);
  }

  between(t0, t1) { return this.events.filter(e => e.t >= t0 && e.t <= t1 + 1500); }
}

module.exports = { Detector, matchRules, norm, fuzzyFind, REGIONS };
