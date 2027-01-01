// Schach gegen Bots: liest das Brett vom Bildschirm, kennt alle Regeln, rechnet selbst und zieht erst, wenn er dran ist.
// Nur gegen Computer-Gegner. Gegen echte Menschen wäre das Betrug, da macht er nicht mit.
const wait = ms => new Promise(r => setTimeout(r, ms)), N = [-33, -31, -18, -14, 14, 18, 31, 33], D = [-17, -15, 15, 17], G = [-16, -1, 1, 16], K = [...D, ...G], WERT = [0, 100, 320, 330, 500, 900, 0], ART = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 }, MATT = 30000;
const feld = s => (8 - +s[1]) * 16 + s.charCodeAt(0) - 97, name = f => 'abcdefgh'[f & 7] + (8 - (f >> 4)), START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function laden(fen) {
  const [b, s = 'w', c = '-', e = '-'] = String(fen).trim().split(/\s+/), B = new Int8Array(128), z = b.split('/'); if (z.length !== 8) throw Error('Die Stellung ist keine gültige FEN');
  z.forEach((r, y) => { let x = 0; for (const t of r) if (/[1-8]/.test(t)) x += +t; else { const a = ART[t.toLowerCase()]; if (!a || x > 7) throw Error('Die Stellung ist keine gültige FEN'); B[y * 16 + x++] = t < 'a' ? a : -a; } if (x !== 8) throw Error('Die Stellung ist keine gültige FEN'); });
  const P = { B, s: s === 'b' ? -1 : 1, c: 0, e: /^[a-h][36]$/.test(e) ? feld(e) : -1, k: [B.indexOf(6), B.indexOf(-6)], h: 0 }; if (P.k[0] < 0 || P.k[1] < 0) throw Error('In der Stellung fehlt ein König');
  if (/K/.test(c) && B[116] === 6 && B[119] === 4) P.c |= 1; if (/Q/.test(c) && B[116] === 6 && B[112] === 4) P.c |= 2; if (/k/.test(c) && B[4] === -6 && B[7] === -4) P.c |= 4; if (/q/.test(c) && B[4] === -6 && B[0] === -4) P.c |= 8; return P;
}
function droht(P, f, s) {   // greift Seite s das Feld f an?
  const B = P.B; for (const d of s > 0 ? [15, 17] : [-15, -17]) if (!(f + d & 0x88) && B[f + d] === s) return true; for (const d of N) if (!(f + d & 0x88) && B[f + d] === 2 * s) return true; for (const d of K) if (!(f + d & 0x88) && B[f + d] === 6 * s) return true;
  for (let i = 0; i < 8; i++) { const d = K[i], l = (i < 4 ? 3 : 4) * s; for (let z = f + d; !(z & 0x88); z += d) if (B[z]) { if (B[z] === l || B[z] === 5 * s) return true; break; } } return false;
}
const schach = (P, s = P.s) => droht(P, P.k[s > 0 ? 0 : 1], -s);
// Ein Zug ist eine Zahl: von | nach << 7 | Umwandlung << 14 | Sonderzug << 17 (1 en passant, 2 Rochade)
function zuege(P, nurSchlag) {
  const { B, s } = P, L = [], add = (v, n, u = 0, x = 0) => L.push(v | n << 7 | u << 14 | x << 17);
  for (let f = 0; f < 120; f++) { if (f & 0x88) { f += 7; continue; } const t = B[f] * s; if (t <= 0) continue;
    if (t === 1) { const d = -16 * s, r = f >> 4, u = r === (s > 0 ? 1 : 6), g = (n, x) => { if (u) { add(f, n, 5); if (!nurSchlag) { add(f, n, 2); add(f, n, 4); add(f, n, 3); } } else add(f, n, 0, x); }; if (!(f + d & 0x88) && !B[f + d] && (!nurSchlag || u)) { g(f + d); if (!nurSchlag && r === (s > 0 ? 6 : 1) && !B[f + 2 * d]) add(f, f + 2 * d); } for (const q of [d - 1, d + 1]) { const n = f + q; if (n & 0x88) continue; if (B[n] * s < 0) g(n); else if (n === P.e && !B[n]) g(n, 1); } }
    else if (t === 2 || t === 6) { for (const d of t === 2 ? N : K) { const n = f + d; if (!(n & 0x88) && (nurSchlag ? B[n] * s < 0 : B[n] * s <= 0)) add(f, n); } if (t === 6 && !nurSchlag && P.c & (s > 0 ? 3 : 12) && !droht(P, f, -s)) { if (P.c & (s > 0 ? 1 : 4) && !B[f + 1] && !B[f + 2] && !droht(P, f + 1, -s)) add(f, f + 2, 0, 2); if (P.c & (s > 0 ? 2 : 8) && !B[f - 1] && !B[f - 2] && !B[f - 3] && !droht(P, f - 1, -s)) add(f, f - 2, 0, 2); } }
    else for (const d of t === 3 ? D : t === 4 ? G : K) for (let n = f + d; !(n & 0x88); n += d) { if (!B[n]) { if (!nurSchlag) add(f, n); continue; } if (B[n] * s < 0) add(f, n); break; } }
  return L;
}
const RECHT = new Uint8Array(128).fill(15); RECHT[112] = 13; RECHT[119] = 14; RECHT[116] = 12; RECHT[0] = 7; RECHT[7] = 11; RECHT[4] = 3;
function zieh(P, m) {
  const { B, s } = P, v = m & 127, n = m >> 7 & 127, u = m >> 14 & 7, x = m >> 17, alt = { t: B[n], c: P.c, e: P.e, h: P.h, f: B[v] }; B[n] = u ? u * s : B[v]; B[v] = 0; P.h = alt.t || Math.abs(alt.f) === 1 ? 0 : P.h + 1;
  if (x === 1) B[n + 16 * s] = 0; else if (x === 2) { if (n > v) { B[n - 1] = B[n + 1]; B[n + 1] = 0; } else { B[n + 1] = B[n - 2]; B[n - 2] = 0; } } if (alt.f === 6 * s) P.k[s > 0 ? 0 : 1] = n; P.c &= RECHT[v] & RECHT[n]; P.e = Math.abs(alt.f) === 1 && Math.abs(n - v) === 32 ? (n + v) / 2 : -1; P.s = -s; return alt;
}
function zurueck(P, m, a) { const s = P.s = -P.s, { B } = P, v = m & 127, n = m >> 7 & 127, x = m >> 17; B[v] = a.f; B[n] = a.t; if (x === 1) B[n + 16 * s] = -s; else if (x === 2) { if (n > v) { B[n + 1] = B[n - 1]; B[n - 1] = 0; } else { B[n - 2] = B[n + 1]; B[n + 1] = 0; } } if (a.f === 6 * s) P.k[s > 0 ? 0 : 1] = v; P.c = a.c; P.e = a.e; P.h = a.h; }
const legal = P => zuege(P).filter(m => { const a = zieh(P, m), ok = !schach(P, -P.s); zurueck(P, m, a); return ok; });
const wort = m => name(m & 127) + name(m >> 7 & 127) + ['', '', 'n', 'b', 'r', 'q'][m >> 14 & 7], schluessel = P => P.B.join('') + P.s + P.c + P.e;
// Bewertung: Figuren, Platz in der Mitte, Bauernkette, König, und am Ende den fremden König an den Rand treiben
const mitte = f => { const x = f & 7, y = f >> 4; return Math.min(x, 7 - x) + Math.min(y, 7 - y); }, MI = Int8Array.from({ length: 128 }, (_, f) => mitte(f)), rand = f => 6 - MI[f];
function wertung(P) {
  const B = P.B; let w = 0, offW = 0, offB = 0, mat = 0; const bw = [0, 0, 0, 0, 0, 0, 0, 0], bb = [0, 0, 0, 0, 0, 0, 0, 0], bau = []; let lw = 0, ls = 0;
  for (let f = 0; f < 120; f++) { if (f & 0x88) { f += 7; continue; } const t = B[f]; if (!t) continue; const s = t > 0 ? 1 : -1, a = t * s, r = s > 0 ? 7 - (f >> 4) : f >> 4, x = f & 7; let p = WERT[a]; if (a !== 6 && a !== 1) { if (s > 0) offW += p; else offB += p; } mat += a === 6 ? 0 : p;
    if (a === 1) { (s > 0 ? bw : bb)[x]++; bau.push(f); p += r * r * 1.5 + (x > 2 && x < 5 ? r * 5 + (r === 1 ? -12 : 4) : 0); } else if (a === 2) p += MI[f] * 8 - 18 - (r ? 0 : 12); else if (a === 3) { p += MI[f] * 4 - (r ? 0 : 12); if (s > 0) lw++; else ls++; } else if (a === 4) p += r === 6 ? 18 : 0; else if (a === 5) p += MI[f] * 2; w += s * p; }
  if (lw > 1) w += 30; if (ls > 1) w -= 30; for (const f of bau) { const s = B[f], x = f & 7, r = f >> 4, e = s > 0 ? bw : bb; if (e[x] > 1) w -= s * 8; if (!(e[x - 1] | e[x + 1])) w -= s * 12; let frei = true; for (let y = r - s; y >= 0 && y < 8 && frei; y -= s) for (let q = x - 1; q < x + 2; q++) if (q >= 0 && q < 8 && B[y * 16 + q] === -s) frei = false; if (frei) { const g = s > 0 ? 7 - r : r; w += s * g * g * 3; } }
  const schutz = (k, s) => { let p = 0; for (const d of [-17, -16, -15]) { const z = k + d * s; if (!(z & 0x88) && B[z] === s) p += 12; } const x = k & 7; return p + (x > 5 || x < 3 ? 22 : -14) - (s > 0 ? 7 - (k >> 4) : k >> 4) * 14; };
  w += offB > 1400 ? schutz(P.k[0], 1) : MI[P.k[0]] * 6; w -= offW > 1400 ? schutz(P.k[1], -1) : MI[P.k[1]] * 6; if (Math.abs(w) > 300 && (w > 0 ? offB : offW) < 400) { const a = P.k[0], b = P.k[1], ab = Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4))); w += (w > 0 ? 1 : -1) * (rand(w > 0 ? b : a) * 14 + (8 - ab) * 9); }
  return P.s * Math.round(w) + 8;
}
function denker(ms) {
  const ende = Date.now() + ms, H = new Int32Array(1 << 14), KI = [], TT = new Map(); let n = 0, aus = false; const zeit = () => { if (!(++n & 1023) && Date.now() > ende) aus = true; return aus; };
  const sort = (P, L, pv, t) => { const B = P.B, k = KI[t]; const W = L.map(m => m === pv ? 1e9 : B[m >> 7 & 127] ? 1e7 + WERT[Math.abs(B[m >> 7 & 127])] * 16 - WERT[Math.abs(B[m & 127])] : m >> 14 & 7 ? 9e6 : m === k ? 8e6 : H[m & 16383]); return L.map((m, i) => i).sort((a, b) => W[b] - W[a]).map(i => L[i]); };
  function still(P, a, b) { if (zeit()) return 0; const w = wertung(P); if (w >= b) return b; if (w > a) a = w; for (const m of sort(P, zuege(P, true), 0, 99)) { if (w + WERT[Math.abs(P.B[m >> 7 & 127])] + (m >> 14 & 7 ? 800 : 0) + 200 < a) continue; const z = zieh(P, m); if (schach(P, -P.s)) { zurueck(P, m, z); continue; } const v = -still(P, -b, -a); zurueck(P, m, z); if (aus) return 0; if (v >= b) return b; if (v > a) a = v; } return a; }
  function such(P, t, a, b, ply, nul) {
    if (zeit()) return 0; const im = schach(P); if (im) t++; if (t <= 0) return still(P, a, b); if (P.h >= 100) return 0; const key = t > 1 ? schluessel(P) : '', e = key && TT.get(key); if (e && e.t >= t && (e.f === 0 || e.f > 0 && e.w >= b || e.f < 0 && e.w <= a)) return e.w;
    if (!nul && !im && t > 2 && b < MATT - 99 && P.B.some(x => x * P.s > 1 && x * P.s < 6)) { const ep = P.e; P.e = -1; P.s = -P.s; const v = -such(P, t - 3, -b, -b + 1, ply + 1, true); P.s = -P.s; P.e = ep; if (aus) return 0; if (v >= b) return b; }
    let best = -1e9, bm = 0, i = 0; const a0 = a; for (const m of sort(P, zuege(P), e ? e.m : 0, ply)) { const z = zieh(P, m); if (schach(P, -P.s)) { zurueck(P, m, z); continue; } i++; let v; if (i > 4 && t > 2 && !im && !z.t && !(m >> 14 & 7)) { v = -such(P, t - 2, -a - 1, -a, ply + 1); if (v > a && !aus) v = -such(P, t - 1, -b, -a, ply + 1); } else v = -such(P, t - 1, -b, -a, ply + 1); zurueck(P, m, z); if (aus) return 0; if (v > best) { best = v; bm = m; } if (v > a) a = v; if (a >= b) { if (!z.t) { KI[ply] = m; H[m & 16383] += t * t; } break; } }
    if (!i) return im ? -MATT + ply : 0; if (key && TT.size < 4e5) TT.set(key, { t, w: best, m: bm, f: best >= b ? 1 : best <= a0 ? -1 : 0 }); return best;
  }
  return { sort, such, get aus() { return aus; } };
}
// Rechnet in kleinen Stücken, damit DynaTools dabei flüssig bleibt
async function besser(P, war = new Map(), ms = 1100, halt = () => false) {
  let L = legal(P); if (!L.length) return 0; if (L.length === 1) return L[0]; const d = denker(ms); let best = L[0], fest = -1e9; L = d.sort(P, L, 0, 0);
  for (let t = 1; t < 30 && !d.aus; t++) { let a = -1e9, bm = 0; for (const m of L) { const z = zieh(P, m); let v = (war.get(schluessel(P)) || 0) >= 1 ? 0 : -d.such(P, t - 1, -1e9, bm ? -a : 1e9, 1); if (v === 0 && war.has(schluessel(P))) v = fest > 150 ? -60 : 0; zurueck(P, m, z); await new Promise(r => setImmediate(r)); if (halt()) return 0; if (d.aus) break; if (v > a) { a = v; bm = m; } } if (bm) { best = bm; fest = a; L = [bm, ...L.filter(x => x !== bm)]; } if (Math.abs(a) > MATT - 99) break; }
  return best;
}
function vorbei(P, war) { if (!legal(P).length) return schach(P) ? 'matt' : 'patt'; if (P.h >= 100 || war && war.get(schluessel(P)) >= 3) return 'remis'; const r = [...P.B].filter(x => x && Math.abs(x) !== 6).map(Math.abs); return !r.length || r.length === 1 && r[0] < 4 && r[0] > 1 ? 'remis' : ''; }

// ---------- Sehen ----------
// b = { w, h, d } mit d in BGRA. Sucht die 9 Linien vom Brett genau, die KI zeigt es nur ungefähr
function raster(b, k) {
  const g = (x, y) => { const i = (y * b.w + x) * 4; return b.d[i] + b.d[i + 1] * 2 + b.d[i + 2]; }, gr = Math.min(k.x1 - k.x0, k.y1 - k.y0), lin = (hor, von, bis, q0, q1) => { const pad = Math.round(gr * .13), a = Math.max(1, Math.round(von - pad)), e = Math.min((hor ? b.w : b.h) - 2, Math.round(bis + pad)), p = new Float64Array(e - a + 1); for (let i = a; i <= e; i++) { let s = 0; for (let q = Math.round(q0 + gr * .02); q < q1 - gr * .02; q += 3) { const u = hor ? g(i - 1, q) : g(q, i - 1), v = hor ? g(i, q) : g(q, i); s += Math.min(90, Math.abs(u - v)); } p[i - a] = s; }
    const P = i => Math.max(p[i - a] || 0, p[i - a - 1] || 0, p[i - a + 1] || 0); let best = { s: -1 }; for (let n = Math.round((bis - von) * .87); n <= (bis - von) * 1.13; n++) for (let o = Math.round(von - gr * .075); o <= von + gr * .075; o++) { let s = 0, mi = 1e18; for (let j = 0; j < 9; j++) { const v = P(Math.round(o + n * j / 8)); s += Math.sqrt(v); if (j && j < 8 && v < mi) mi = v; } s += Math.sqrt(mi) * 4; if (s > best.s) best = { s, o, n }; } return best; };
  const x = lin(true, k.x0, k.x1, k.y0, k.y1), y = lin(false, k.y0, k.y1, k.x0, k.x1); if (x.s < 0 || y.s < 0) return null; let X = { o: x.o, n: x.n }, Y = { o: y.o, n: y.n };
  // Feiner: an echten Feldgrenzen wechselt hell und dunkel in jedem Nachbarfeld die Richtung, Muster und Figuren machen das nicht
  const fein = (hor, A, Q) => { const len = hor ? b.w : b.h, von = Math.max(4, Math.round(A.o - gr * .1)), bis = Math.min(len - 5, Math.round(A.o + A.n + gr * .1)), m = new Float64Array(len), p = new Float64Array(len); for (let i = von - 4; i <= bis + 4; i++) { let s = 0; for (let f = 0; f < 8; f++) { let z = 0, c = 0; for (const [u, v] of [[.06, .16], [.84, .94]]) for (let q = Q.o + (f + u) * Q.n / 8; q < Q.o + (f + v) * Q.n / 8; q++) { const t = Math.round(q); if (t < 0 || t >= (hor ? b.h : b.w)) continue; z += hor ? g(i, t) : g(t, i); c++; } s += (f & 1 ? -1 : 1) * z / (c || 1); } m[i] = s; }
    for (let i = von; i <= bis; i++) { let v = 0; for (let t = 0; t < 4; t++) v += m[i + t] - m[i - 1 - t]; p[i] = v; } let best = { s: -1 }; for (let n = Math.round(A.n * .92); n <= A.n * 1.08; n += .5) for (let o = A.o - gr * .06; o <= A.o + gr * .06; o += .5) { let s = 0; for (let j = 1; j < 8; j++) s += (j & 1 ? -1 : 1) * (p[Math.round(o + n * j / 8)] || 0); s = Math.abs(s); if (s > best.s) best = { s, o, n }; } return best; };
  for (let i = 0; i < 2; i++) { Y = fein(false, Y, X); X = fein(true, X, Y); } if (Math.abs(X.n - Y.n) > X.n * .03) return null; return { x: X.o, y: Y.o, n: (X.n + Y.n) / 2 };
}
// Je Feld: wie viel ist anders als der Hintergrund, und wie hell ist das
function felder(b, r) {
  const q = r.n / 8, A = [], px = (x, y) => { const i = (Math.round(y) * b.w + Math.round(x)) * 4; return [b.d[i], b.d[i + 1], b.d[i + 2]]; };
  for (let z = 0; z < 8; z++) for (let s = 0; s < 8; s++) { const X = r.x + s * q, Y = r.y + z * q, hg = [0, 0, 0]; let c = 0; for (const [u, v] of [[.9, .07], [.07, .9]]) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const p = px(X + q * u + i, Y + q * v + j); for (let k = 0; k < 3; k++) hg[k] += p[k]; c++; } for (let k = 0; k < 3; k++) hg[k] /= c; let n = 0, t = 0, h = 0; const st = Math.max(1, q / 40); for (let y = Y + q * .2; y < Y + q * .86; y += st) for (let x = X + q * .2; x < X + q * .8; x += st) { const p = px(x, y); t++; if (Math.abs(p[0] - hg[0]) + Math.abs(p[1] - hg[1]) + Math.abs(p[2] - hg[2]) > 42) { n++; h += (p[0] + p[1] * 2 + p[2]) / 4; } } A.push({ n: n / t, h: n ? h / n : 0 }); }
  return A;
}
const ort = (i, unten) => { let x = i & 7, y = i >> 3; if (unten < 0) { x = 7 - x; y = 7 - y; } return y * 16 + x; }, soll = (P, unten) => Array.from({ length: 64 }, (_, i) => Math.sign(P.B[ort(i, unten)]));
// Lernt an einer bekannten Stellung, wie leere Felder, helle und dunkle Figuren hier aussehen
function eichen(A, S) { const l = [], v = [], w = [], s = []; A.forEach((a, i) => { if (!S[i]) l.push(a.n); else { v.push(a.n); (S[i] > 0 ? w : s).push(a.h); } }); const mx = Math.max(0, ...l), mn = Math.min(...v), wm = Math.min(...w), sm = Math.max(...s); if (mn - mx < .03 || wm - sm < 12) return null; return { n: mx + (mn - mx) * .45, h: (wm + sm) / 2 }; }
const lies = (A, E) => A.map(a => a.n < E.n ? 0 : a.h > E.h ? 1 : -1), gleich = (a, b) => a.every((x, i) => x === b[i]);
// Welcher erlaubte Zug führt genau zu dem, was jetzt zu sehen ist?
function welcher(P, S, unten) { for (const m of legal(P)) { if (m >> 14 & 7 && (m >> 14 & 7) !== 5) continue; const a = zieh(P, m), ok = gleich(soll(P, unten), S); zurueck(P, m, a); if (ok) return m; } return 0; }

// ---------- Spielen ----------
let stand = null;   // letzte Partie, damit „spiel weiter“ einfach weitergeht
async function spiele(o) {
  const { bild, klick, zieheMaus, halt, zeig, log } = o, ergebnis = (art, text) => ({ art, text, P: stand && stand.P }); let b = await bild(), r = raster(b, o.ecken(b)); if (!r) return ergebnis('fehler', 'Da ist kein Schachbrett mit 8×8 Feldern. Gib die Ecken genauer an');
  let A = felder(b, r), P, unten, E = null, war = new Map(); const mark = () => war.set(schluessel(P), (war.get(schluessel(P)) || 0) + 1), such = (Q, u) => { const e = eichen(A, soll(Q, u)); return e && gleich(lies(A, e), soll(Q, u)) ? e : null; };
  const S0 = laden(START), versuch = (Q, u) => { E = such(Q, u); if (E) { P = Q; unten = u; } return !!E; };
  let ok = versuch(S0, 1) || versuch(S0, -1); if (!ok) for (const m of legal(S0)) { const Q = laden(START); zieh(Q, m); if (versuch(Q, -1)) { ok = true; break; } }   // Weiß hat schon gezogen
  if (!ok && stand) { const Q = { ...stand.P, B: stand.P.B.slice(), k: [...stand.P.k] }; war = new Map(stand.war); ok = versuch(Q, stand.unten); if (!ok) for (const m of legal(Q)) { const a = zieh(Q, m); if (versuch(Q, stand.unten)) { ok = true; break; } zurueck(Q, m, a); } if (!ok) war = new Map(); }
  if (!ok && o.stellung) { const Q = laden(o.stellung); ok = versuch(Q, o.unten); if (!ok) return ergebnis('stellung', 'Die Stellung passt nicht zu dem, was auf dem Brett steht. Schau jedes Feld genau an und gib sie nochmal an'); }
  if (!ok) return ergebnis('stellung', 'Die Partie läuft schon. Gib bei stellung die genaue FEN an (mit w oder b, wer dran ist) und bei unten die Farbe unten, oder starte eine neue Partie');
  mark(); stand = { P, unten, war }; const ich = unten, sieh = async () => { b = await bild(); return lies(felder(b, r), E); }, punkt = f => { let x = f & 7, y = f >> 4; if (unten < 0) { x = 7 - x; y = 7 - y; } return [(r.x + (x + .5) * r.n / 8) / b.w, (r.y + (y + .5) * r.n / 8) / b.h]; }; let n = 0; const t0 = Date.now(); log('Schach: Brett erkannt, unten ' + (unten > 0 ? 'Weiß' : 'Schwarz'));
  const fertig = () => { const v = vorbei(P, war); if (!v) return null; stand = null; return ergebnis('ende', v === 'matt' ? (P.s === ich ? 'Verloren, der Bot hat mattgesetzt' : 'GEWONNEN, Schachmatt') : 'Unentschieden'); };
  for (;;) {
    if (halt()) return ergebnis('halt', 'Er hat Stopp gesagt'); const f = fertig(); if (f) return { ...f, zuege: n }; if (o.grenze && Date.now() - t0 > o.grenze && P.s === ich) return ergebnis('zeit', 'Die Partie läuft noch');
    if (P.s === ich) {
      const m = await besser(P, war, o.ms || 1100, halt); if (!m) continue; const v = m & 127, z = m >> 7 & 127, um = m >> 14 & 7, vor = soll(P, unten); n++; zeig(n, name(v), name(z)); zieh(P, m); const nach = soll(P, unten); let da = false;
      for (let i = 0; i < 3 && !da; i++) { const fe = i === 1 ? await zieheMaus(punkt(v), punkt(z)) : await klick(punkt(v)) || (await wait(130), await klick(punkt(z))); if (fe) { return ergebnis('fehler', fe); } if (um) { await wait(450); const e = await klick(punkt(z)); if (e) return ergebnis('fehler', e); } for (let t = Date.now(); Date.now() - t < 2600 && !da;) { await wait(130); if (halt()) return ergebnis('halt', 'Er hat Stopp gesagt'); const S = await sieh(); da = gleich(S, nach) || !gleich(S, vor) && !!welcher(P, S, unten); } }
      if (!da) { stand = null; return ergebnis('fehler', `Mein Zug ${name(v)} nach ${name(z)} kam nicht an. Liegt etwas über dem Brett?`); } mark(); log(`Schach: ${n}. ${wort(m)}`);
    } else {
      let letzt = null, gut = 0, m = 0; const t = Date.now(); while (!m) { await wait(140); if (halt()) return ergebnis('halt', 'Er hat Stopp gesagt'); const S = await sieh(); gut = letzt && gleich(S, letzt) ? gut + 1 : 0; letzt = S; if (gut >= 1) m = welcher(P, S, unten); if (!m && (Date.now() - t > 60000 || gut > 25 && !gleich(S, soll(P, unten)))) return ergebnis('bild', 'Der Gegner zieht nicht oder etwas liegt über dem Brett. Schau nach, räum es weg und ruf schach nochmal auf'); }
      zieh(P, m); mark(); log('Schach: Gegner ' + wort(m));
    }
  }
}
module.exports = { laden, legal, zieh, zurueck, schach, besser, vorbei, wort, START, raster, felder, eichen, lies, soll, welcher, spiele, schluessel, offen: () => !!stand, weg: () => { stand = null; } };
