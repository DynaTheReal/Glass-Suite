// Hört nur auf „Hey Jarvis“. Läuft komplett auf dem PC: nichts wird gespeichert oder verschickt.
const fs = require('fs'), path = require('path'), out = o => { try { fs.writeSync(1, JSON.stringify(o) + '\n'); } catch { process.exit(0); } }, p = f => path.join(process.argv[2], f);
let k, st; try { const s = require('sherpa-onnx-node'); k = new s.KeywordSpotter({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: p('encoder.onnx'), decoder: p('decoder.onnx'), joiner: p('joiner.onnx') }, tokens: p('tokens.txt'), numThreads: 1, provider: 'cpu' }, keywordsFile: p('woerter.txt'), maxActivePaths: 4 }); st = k.createStream(); out({ ready: 1 }); } catch (e) { out({ fail: e.message }); process.exit(1); }
// Der Zuhörer erkennt „Hey Jarvis“ am besten, wenn er frisch ist. Darum fängt er bei jedem neuen Satz neu an, mit einer halben Sekunde Vorlauf. In Pausen rechnet er nichts.
let laut = .3, grund = .003, buf = Buffer.alloc(0), last = 0, ruhig = 99, vor = []; process.stdin.on('data', d => {
  buf = buf.length ? Buffer.concat([buf, d]) : d; const n = buf.length >> 1; if (n < 1600) return; const x = new Float32Array(n); let e = 0, m = 0; for (let i = 0; i < n; i++) { const v = x[i] = buf.readInt16LE(i * 2) / 32768; e += v * v; m = Math.max(m, Math.abs(v)); } buf = buf.subarray(n * 2);
  const r = Math.sqrt(e / n), sprache = r > Math.max(.0005, grund * 2); grund = Math.max(.0001, Math.min(r, grund * 1.015)); if (sprache) laut = m > laut ? laut + (m - laut) * .6 : Math.max(.008, laut * .97);
  vor.push(x); if (vor.length > 5) vor.shift(); let l; if (sprache) { if (ruhig > 5) { st = k.createStream(); l = vor; } else l = [x]; ruhig = 0; } else { if (++ruhig > 11) return; l = [x]; }
  // Leises Mikro lauter machen
  const g = laut < .15 ? Math.min(12, .3 / laut) : 1;
  try { for (const y of l) st.acceptWaveform({ sampleRate: 16000, samples: g > 1 ? y.map(v => Math.max(-1, Math.min(1, v * g))) : y }); while (k.isReady(st)) { k.decode(st); if (k.getResult(st).keyword) { k.reset(st); if (Date.now() - last > 1500) { last = Date.now(); out({ wach: 1 }); } } } } catch (e) { out({ err: e.message }); }
}); process.stdin.on('end', () => process.exit(0));
