// Hört nur auf „Hey Jarvis“. Läuft komplett auf dem PC: nichts wird gespeichert oder verschickt.
const fs = require('fs'), path = require('path'), out = o => { try { fs.writeSync(1, JSON.stringify(o) + '\n'); } catch { process.exit(0); } }, p = f => path.join(process.argv[2], f);
let k, st; try { const s = require('sherpa-onnx-node'); k = new s.KeywordSpotter({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: p('encoder.onnx'), decoder: p('decoder.onnx'), joiner: p('joiner.onnx') }, tokens: p('tokens.txt'), numThreads: 1, provider: 'cpu' }, keywordsFile: p('woerter.txt'), maxActivePaths: 4 }); st = k.createStream(); out({ ready: 1 }); } catch (e) { out({ fail: e.message }); process.exit(1); }
let buf = Buffer.alloc(0), last = 0, stille = 0, vor = []; process.stdin.on('data', d => {
  buf = buf.length ? Buffer.concat([buf, d]) : d; const n = buf.length >> 1; if (n < 1600) return; const x = new Float32Array(n); let e = 0; for (let i = 0; i < n; i++) { x[i] = buf.readInt16LE(i * 2) / 32768; e += x[i] * x[i]; } buf = buf.subarray(n * 2);
  // Bei Stille wird nichts gerechnet, das spart Strom
  let l = [x]; if (Math.sqrt(e / n) < .0009) { if (++stille > 14) { vor.push(x); if (vor.length > 5) vor.shift(); return; } } else { if (stille > 14) l = [...vor, x]; vor = []; stille = 0; }
  try { for (const y of l) st.acceptWaveform({ sampleRate: 16000, samples: y }); while (k.isReady(st)) { k.decode(st); if (k.getResult(st).keyword) { k.reset(st); if (Date.now() - last > 1500) { last = Date.now(); out({ wach: 1 }); } } } } catch (e) { out({ err: e.message }); }
}); process.stdin.on('end', () => process.exit(0));
