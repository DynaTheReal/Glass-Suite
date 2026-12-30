const { lowPriority } = require('./perf');
// Einfacher Editor-Export: behaltene Teile aneinanderhängen, Tempo, Ton, Auflösung.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const lib = require('./library');

const ENCS = [
  ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '0'],
  ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', '20', '-qp_p', '22'],
  ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '22'],
  ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'],
];
let encIdx = 0;

function atempo(speed) {
  // atempo erlaubt 0.5–2 pro Stufe → für 0.25 / 4 verketten
  const parts = []; let s = speed;
  while (s > 2) { parts.push('atempo=2'); s /= 2; }
  while (s < 0.5) { parts.push('atempo=0.5'); s /= 0.5; }
  parts.push(`atempo=${s.toFixed(4)}`);
  return parts.join(',');
}

async function exportEdit({ ffmpeg, src, segments, speed = 1, mute = false, height = 0, voice = null, out, onProgress }) {
  const keep = segments.filter(s => s.on && s.b - s.a > 0.05);
  if (!keep.length) throw new Error('Nichts zum Exportieren – alle Teile gelöscht');
  const game = !mute && await lib.hasAudio(ffmpeg, src);
  const vox = voice && voice.file && fs.existsSync(voice.file) && (voice.vol === undefined || voice.vol > 0) ? voice : null;
  const f = [];
  keep.forEach((s, i) => {
    const tr = `start=${s.a.toFixed(3)}:end=${s.b.toFixed(3)}`;
    f.push(`[0:v]trim=${tr},setpts=PTS-STARTPTS[v${i}]`);
    if (game) f.push(`[0:a]atrim=${tr},asetpts=PTS-STARTPTS[a${i}]`);
    // Stimme: gleiche Schnitte, bei Bedarf mit Stille aufgefüllt
    if (vox) f.push(`[1:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=${tr},asetpts=PTS-STARTPTS[s${i}]`);
  });
  const ins = keep.map((_, i) => `[v${i}]` + (game ? `[a${i}]` : '') + (vox ? `[s${i}]` : '')).join('');
  const na = (game ? 1 : 0) + (vox ? 1 : 0);
  f.push(`${ins}concat=n=${keep.length}:v=1:a=${na}[vc]${game ? '[gc]' : ''}${vox ? '[sc]' : ''}`);
  let v = '[vc]', a = '[ac]';
  const audio = na > 0;
  if (game && vox) f.push(`[sc]volume=${(vox.vol ?? 1).toFixed(2)}[sv];[gc][sv]amix=inputs=2:normalize=0:duration=first[ac]`);
  else if (game) a = '[gc]';
  else if (vox) f.push(`[sc]volume=${(vox.vol ?? 1).toFixed(2)}[ac]`);
  const post = [];
  if (speed !== 1) post.push(`setpts=PTS/${speed}`);
  if (height) post.push(`scale=-2:${height}:flags=bicubic`);
  post.push('format=yuv420p');
  f.push(`${v}${post.join(',')}[vo]`); v = '[vo]';
  if (audio && speed !== 1) { f.push(`${a}${atempo(speed)}[ao]`); a = '[ao]'; }
  const total = keep.reduce((x, s) => x + (s.b - s.a), 0) / speed;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const tryOne = i => new Promise((res, rej) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-hwaccel', 'auto', '-i', src];
    if (vox) args.push('-i', vox.file);
    args.push('-filter_complex', f.join(';'), '-map', v);
    if (audio) args.push('-map', a, '-c:a', 'aac', '-b:a', '192k');
    args.push(...ENCS[i], '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', out);
    const p = spawn(ffmpeg, args, { windowsHide: true });
    lowPriority(p);
    let err = '';
    p.stdout.on('data', d => { const m = /out_time_ms=(\d+)/.exec(String(d)); if (m && onProgress) onProgress(Math.min(1, +m[1] / 1e6 / total)); });
    p.stderr.on('data', d => { err = (err + d).slice(-1500); });
    p.on('error', rej);
    p.on('exit', code => code === 0 ? res() : rej(new Error(err.trim().split('\n').pop() || 'ffmpeg ' + code)));
  });
  let last;
  for (let i = encIdx; i < ENCS.length; i++) {
    try { await tryOne(i); encIdx = i; last = null; break; } catch (e) { last = e; }
  }
  if (last) throw last;
  return { file: out, duration: total, size: fs.statSync(out).size };
}

module.exports = { exportEdit };
