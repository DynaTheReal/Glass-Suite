// Kopfrechnen ohne KI: Punkt vor Strich, Klammern, Prozent, Hochzahlen. Gibt den Rechenweg und das Ergebnis zurück.
const W = { null: 0, eins: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90, hundert: 100, tausend: 1000 };
const E = '(?:ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)', Z = '(?:zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)', BIG = new RegExp(`(?<![\\wäöüß])(${E})und(${Z})(?![\\wäöüß])`, 'g'), ONE = new RegExp(`(?<![\\wäöüß])(${Object.keys(W).sort((a, b) => b.length - a.length).join('|')})(?![\\wäöüß])`, 'g');
const fmt = n => { const r = Math.round(n * 1e6) / 1e6; return r.toLocaleString('de-DE', { maximumFractionDigits: 6, useGrouping: Math.abs(r) >= 10000 }).replace('-', '−'); };
function lesen(t) {
  let s = String(t).toLowerCase().replace(/[?!=]+/g, ' ').replace(/[.]\s*$/, '').replace(/^(?:(?:hey|ey|okay|ok|und|jarvis|digga|bro|also|mal|bitte)[ ,]+)*/, '').replace(/^(?:was (?:ist|sind|macht|ergibt|gibt)(?: denn)?|wie ?viel (?:ist|sind|macht|ergibt)|rechne?(?: mir)?(?: mal)?(?: aus)?|berechne)\s+/, '').replace(/\s+(?:bitte|digga|bro|aus|ergibt|gleich)$/, '');
  s = s.replace(BIG, (_, a, b) => W[b] + W[a]).replace(ONE, m => W[m]);
  s = s.replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2').replace(/(\d+(?:\.\d+)?)\s*(?:prozent|%)\s*(?:von|aus)\s*/g, '($1/100)*').replace(/\bklammer auf\b/g, '(').replace(/\bklammer zu\b/g, ')').replace(/\b(?:die )?wurzel (?:aus|von)\s*(\d+(?:\.\d+)?)/g, '($1^0.5)').replace(/\bzum quadrat\b|\bquadrat\b|²/g, '^2').replace(/³/g, '^3').replace(/\bhoch\b|\*\*/g, '^').replace(/\bplus\b|\bund\b/g, '+').replace(/\bminus\b|[−–]/g, '-').replace(/\bgeteilt durch\b|\bgeteilt\b|\bdividiert durch\b|\bdurch\b|[÷:]/g, '/').replace(/\bmal\b|\bmultipliziert mit\b|[×·]|(?<=[\d) ])x(?=[\d( ])/g, '*').replace(/\s+(?:euro|€|stück)\b/g, '');
  return /^[\d.\s()+*/^-]+$/.test(s) && /\d\s*\)*\s*[-+*/^]\s*[-(]*\s*\d/.test(s) ? s.replace(/\s+/g, '') : '';
}
const OP = { '+': [1, (a, b) => a + b, ' + '], '-': [1, (a, b) => a - b, ' − '], '*': [2, (a, b) => a * b, ' × '], '/': [2, (a, b) => a / b, ' ÷ '], '^': [3, (a, b) => a ** b, ' hoch '] };
function rechne(text) {
  const s = lesen(text); if (!s || s.length > 160) return null; const tk = s.match(/\d+(?:\.\d+)?|[-+*/^()]/g) || []; let i = 0; const steps = [], v0 = [];
  if (tk.join('') !== s) return null;
  const atom = () => { const t = tk[i++]; if (t === '(') { const v = expr(1); if (tk[i++] !== ')') throw 0; return v; } if (t === '-') return -atom(); if (t === '+') return atom(); if (!/^\d/.test(t || '')) throw 0; return +t; };
  const expr = min => { let a = atom(); while (i < tk.length && OP[tk[i]] && OP[tk[i]][0] >= min) { const o = OP[tk[i++]], b = expr(o[0] === 3 ? 3 : o[0] + 1), r = o[1](a, b); if (!Number.isFinite(r) || Math.abs(r) > 1e15) throw 0; steps.push(`${fmt(a)}${o[2]}${fmt(b)} = ${fmt(r)}`); a = r; } return a; };
  let v; try { v = expr(1); if (i !== tk.length || !steps.length) return null; } catch { return null; }
  const show = tk.map((t, k) => OP[t] ? (t === '-' && (k === 0 || tk[k - 1] === '(' || OP[tk[k - 1]]) ? '−' : OP[t][2]) : /\d/.test(t) ? fmt(+t) : t).join(''), pct = /%|prozent/i.test(text);
  const p1 = String(text).toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(?:prozent|%)\s*(?:von|aus)\s*(\d+(?:[.,]\d+)?)\D*$/), w1 = String(text).toLowerCase().match(/wurzel (?:aus|von)\s*(\d+(?:[.,]\d+)?)\D*$/); if (p1 && steps.length === 2) return { v, weg: steps, text: `${p1[1]} % von ${p1[2]} = **${fmt(v)}**`, say: fmt(v) + '.' }; if (w1 && steps.length === 1) return { v, weg: steps, text: `Wurzel aus ${w1[1]} = **${fmt(v)}**`, say: fmt(v) + '.' };
  return { v, weg: steps, text: steps.length === 1 || pct ? `${pct ? steps[steps.length - 1].split(' = ')[0] : show} = **${fmt(v)}**` : steps.length < 7 ? `${steps.join('\n')}\nErgebnis: **${fmt(v)}**` : `${show} = **${fmt(v)}**`, say: fmt(v).replace('−', 'minus ') + '.' };
}
module.exports = { rechne, fmt };
