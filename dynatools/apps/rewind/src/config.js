const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULT_RULES = [
  { id: 'victory', label: 'Victory Royale', icon: 'crown', kw: ['VICTORY ROYALE', 'VICTORYROYALE', 'SIEG ROYALE'], on: true },
  { id: 'death', label: 'Ausgeschieden', icon: 'skull', kw: ['ELIMINATED BY', 'YOU PLACED', 'ELIMINIERT VON', 'DU HAST PLATZ'], on: true },
  { id: 'knockedby', label: 'Niedergeschlagen', icon: 'down', kw: ['KNOCKED BY', 'KNOCKED DOWN BY', 'NIEDERGESTRECKT VON'], on: true },
  { id: 'elim', label: 'Eliminierung', icon: 'target', kw: ['ELIMINATED', 'ELIMINIERT'], on: true },
  { id: 'knock', label: 'Knock', icon: 'bolt', kw: ['KNOCKED', 'NIEDERGESTRECKT'], on: true },
  { id: 'pirate', label: 'Pirate Token gezogen', icon: 'coin', kw: ['PIRATE TOKEN', 'PIRATEN TOKEN', 'PIRATENMARKE'], on: true },
  { id: 'medallion', label: 'Medaillon gezogen', icon: 'medal', kw: ['MEDALLION', 'MEDAILLON'], on: true },
  { id: 'mythic', label: 'Mythic gezogen', icon: 'star', kw: ['MYTHIC', 'MYTHISCH'], on: true },
  { id: 'crown', label: 'Victory Crown', icon: 'crown', kw: ['VICTORY CROWN', 'SIEGESKRONE'], on: true },
  { id: 'revive', label: 'Wiederbelebt', icon: 'heart', kw: ['REVIVED', 'WIEDERBELEBT'], on: true },
  { id: 'reboot', label: 'Reboot', icon: 'reboot', kw: ['REBOOTED', 'NEU GESTARTET'], on: true },
  { id: 'bounty', label: 'Kopfgeld', icon: 'coin', kw: ['BOUNTY', 'KOPFGELD'], on: true },
  { id: 'levelup', label: 'Level Up', icon: 'up', kw: ['LEVEL UP', 'STUFENAUFSTIEG'], on: true },
];

function defaults() {
  let videos;
  try { videos = app.getPath('videos'); } catch { videos = app.getPath('home'); }
  return {
    setupDone: false,
    bufferMin: 10,
    resolution: 'native', // native | 1440 | 1080 | 720
    fps: 60,
    quality: 'high', // normal | high | ultra
    recording: true,
    perf: 'auto', // 'auto' = bei CPU-Überlast auf Grafikkarte umschalten, 'gpu' = immer GPU-Modus
    mic: false,
    voice: true, // Stimme (Mikro) immer als eigene Spur mit aufnehmen
    soundPack: 'glass',
    popupLook: 'keys',
    skin: 'glass', tint: 'blau', dark: true, darkStd: 1, logo: 1,
    autoBorderless: [], // Spiele, die Rewind automatisch randlos macht (z. B. javaw, geometrydash)
    audioOffsetMs: 0,
    hotkeyClip: 'F8',
    hotkeyShot: 'F7',
    popupSec: 5,
    keys: { 1: 60, 2: 120, 3: 180, 4: 240, 5: 300, 6: 360, 7: 420, 8: 480, 9: 540, 0: 600 },
    detection: true,
    detectAlways: false,
    playerName: '',
    rules: DEFAULT_RULES.map(r => ({ ...r })),
    folder: path.join(videos, 'Rewind'),
    autostart: true,
    encoder: null,
    cloud: { auto: true, limitGB: 0.9 },
  };
}

let file, data;
function load() {
  file = path.join(app.getPath('userData'), 'config.json');
  const d = defaults();
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    data = { ...d, ...saved, keys: { ...d.keys, ...(saved.keys || {}) } };
    if (!saved.darkStd) data.dark = true; // seit 1.7.5 ist dunkel Standard, gilt einmal auch für alle bisherigen Nutzer
    // merge new default rules (keep user toggles/edits)
    const have = new Set((data.rules || []).map(r => r.id));
    for (const r of DEFAULT_RULES) if (!have.has(r.id)) data.rules.push({ ...r });
  } catch { data = d; }
  return data;
}
function get() { return data || load(); }
function set(patch) {
  data = { ...get(), ...patch };
  save();
  return data;
}
function save() {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); } catch {}
}

const QUALITY_BASE = { normal: 12, high: 22, ultra: 40 }; // Mbit/s at 1080p60
function targetSize(s, native) {
  if (s.resolution === 'native' || !s.resolution) return { w: native.w, h: native.h, scaled: false };
  const h = Math.min(+s.resolution, native.h);
  const w = Math.round(native.w * h / native.h / 2) * 2;
  return { w, h, scaled: h !== native.h };
}
function bitrateMbps(s, native) {
  const { w, h } = targetSize(s, native);
  const px = (w * h) / (1920 * 1080);
  const f = s.fps >= 60 ? 1 : 0.65;
  return Math.max(4, Math.round(QUALITY_BASE[s.quality || 'high'] * Math.pow(px, 0.85) * f));
}
function ramMB(s, native) {
  const sec = s.bufferMin * 60 + 5;
  const video = bitrateMbps(s, native) / 8 * sec;
  const audio = 0.192 * sec;
  return Math.round(video + audio + 60);
}

module.exports = { load, get, set, save, defaults, DEFAULT_RULES, bitrateMbps, ramMB, targetSize };
