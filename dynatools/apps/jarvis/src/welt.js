// Liest seine offene Minecraft-Welt: wo er steht, was er dabei hat und welche Blöcke um ihn herum sind.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), os = require('os');
const ls = d => { try { return fs.readdirSync(d); } catch { return []; } }, mt = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
function nbt(b) {
  let p = 0; const s = () => { const n = b.readUInt16BE(p); p += 2 + n; return b.toString('utf8', p - n, p); };
  const v = t => { switch (t) {
    case 1: return b.readInt8(p++); case 2: p += 2; return b.readInt16BE(p - 2); case 3: p += 4; return b.readInt32BE(p - 4); case 4: p += 8; return Number(b.readBigInt64BE(p - 8)); case 5: p += 4; return b.readFloatBE(p - 4); case 6: p += 8; return b.readDoubleBE(p - 8);
    case 7: { const n = b.readInt32BE(p); p += 4 + n; return b.subarray(p - n, p); } case 8: return s(); case 9: { const e = b[p++], n = b.readInt32BE(p); p += 4; const o = []; for (let i = 0; i < n; i++) o.push(v(e)); return o; }
    case 10: { const o = {}; for (;;) { const e = b[p++]; if (!e) return o; const k = s(); o[k] = v(e); } } case 11: { const n = b.readInt32BE(p); p += 4 + n * 4; return null; } case 12: { const n = b.readInt32BE(p); p += 4 + n * 8; return b.subarray(p - n * 8, p); }
    default: throw Error('NBT ' + t); } };
  const t = b[p++]; s(); return v(t);
}
const lade = f => { const b = fs.readFileSync(f); return nbt(b[0] === 31 ? zlib.gunzipSync(b) : b[0] === 120 ? zlib.inflateSync(b) : b); };
// Minecraft sperrt session.lock, solange die Welt offen ist. Lässt sie sich nicht lesen, ist er gerade wirklich in dieser Welt.
function offen(w) { const f = path.join(w, 'session.lock'), W = require('./win32'); let h; try { if (W.gesperrt && W.gesperrt(f)) return true; } catch {} try { h = fs.openSync(f, 'r'); fs.readSync(h, Buffer.alloc(3), 0, 3, 0); return false; } catch (e) { return e.code !== 'ENOENT'; } finally { if (h !== undefined) fs.closeSync(h); } }
const welten = g => ls(path.join(g, 'saves')).map(n => path.join(g, 'saves', n)).filter(w => mt(path.join(w, 'session.lock')));
function spielerDatei(w) { const l = [path.join(w, 'players', 'data'), path.join(w, 'playerdata')].flatMap(d => ls(d).filter(n => /\.dat$/.test(n)).map(n => path.join(d, n))).map(f => [f, mt(f)]).sort((a, b) => b[1] - a[1]); return l[0] ? l[0][0] : ''; }
function spieler(w) {
  let p; const f = spielerDatei(w); if (f) p = lade(f); else { const l = lade(path.join(w, 'level.dat')); p = (l.Data || {}).Player; } if (!p || !p.Pos) return null;
  const inv = (p.Inventory || []).map(i => ({ slot: i.Slot, id: String(i.id || '').replace(/^minecraft:/, ''), n: i.count ?? i.Count ?? 1 })).filter(i => i.slot >= 0 && i.slot < 36);
  return { x: p.Pos[0], y: p.Pos[1], z: p.Pos[2], yaw: p.Rotation[0], pitch: p.Rotation[1], dim: String(p.Dimension || 'minecraft:overworld').replace(/^minecraft:/, ''), modus: p.playerGameType ?? 0, slot: p.SelectedItemSlot ?? 0, inv, rezeptbuch: !!((p.recipeBook || {}).isGuiOpen) };
}
class Karte {
  constructor(w, dim) { const alt = { overworld: '', the_nether: 'DIM-1', the_end: 'DIM1' }[dim]; this.dir = [path.join(w, 'dimensions', 'minecraft', dim, 'region'), ...(alt === undefined ? [] : [path.join(w, alt, 'region')])].find(d => ls(d).length) || ''; this.c = new Map(); this.neu = new Map(); }
  chunk(cx, cz) {
    const k = cx + ',' + cz; if (this.c.has(k)) return this.c.get(k); let r = null, h; try {
      h = fs.openSync(path.join(this.dir, `r.${cx >> 5}.${cz >> 5}.mca`), 'r'); const a = Buffer.alloc(4); fs.readSync(h, a, 0, 4, 4 * ((cx & 31) + (cz & 31) * 32)); const off = a.readUIntBE(0, 3); if (off) { const e = Buffer.alloc(5); fs.readSync(h, e, 0, 5, off * 4096); const n = e.readInt32BE(0) - 1, d = Buffer.alloc(n); fs.readSync(h, d, 0, n, off * 4096 + 5); const t = e[4], j = nbt(t === 1 ? zlib.gunzipSync(d) : t === 2 ? zlib.inflateSync(d) : d); r = new Map(); for (const s of (j.sections || (j.Level || {}).Sections || [])) { const b = s.block_states; if (b && b.palette) r.set(s.Y, { p: b.palette.map(x => String(x.Name).replace(/^minecraft:/, '')), d: b.data }); } }
    } catch { r = null; } finally { if (h !== undefined) fs.closeSync(h); } this.c.set(k, r); return r;
  }
  get(x, y, z) {
    const o = this.neu.get(x + ',' + y + ',' + z); if (o) return o; const c = this.chunk(x >> 4, z >> 4); if (!c) return null; const s = c.get(y >> 4); if (!s) return 'air'; if (s.p.length === 1 || !s.d) return s.p[0];
    const bits = Math.max(4, 32 - Math.clz32(s.p.length - 1)), per = Math.floor(64 / bits), i = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15), l = s.d.readBigUInt64BE(Math.floor(i / per) * 8); return s.p[Number((l >> BigInt((i % per) * bits)) & ((1n << BigInt(bits)) - 1n))] || 'air';
  }
  set(x, y, z, n) { this.neu.set(x + ',' + y + ',' + z, n); }
  frisch() { this.c.clear(); this.neu.clear(); }
  stand(x, z) { return mt(path.join(this.dir, `r.${x >> 9}.${z >> 9}.mca`)); }
}
// Ersatz, wenn sich die Welt nicht lesen lässt: Er steht auf einer flachen Fläche
class Flach { constructor(y) { this.y = y; this.neu = new Map(); this.blind = true; } get(x, y, z) { return this.neu.get(x + ',' + y + ',' + z) || (y < this.y ? 'stone' : 'air'); } set(x, y, z, n) { this.neu.set(x + ',' + y + ',' + z, n); } frisch() {} stand() { return 0; } }
function optionen(g) { const o = {}; try { for (const l of fs.readFileSync(path.join(g, 'options.txt'), 'utf8').split(/\r?\n/)) { const i = l.indexOf(':'); if (i > 0) o[l.slice(0, i)] = l.slice(i + 1); } } catch {} return o; }
module.exports = { nbt, lade, offen, welten, spieler, spielerDatei, Karte, Flach, optionen, mt, ls };
