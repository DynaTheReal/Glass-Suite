// Alte Einzel-Apps auf dem PC: erkennen, ausschalten, wieder einschalten, deinstallieren.
const { app } = require('electron');
const { execFile, spawn } = require('child_process'), fs = require('fs'), path = require('path');
const WIN = process.platform === 'win32', LOCAL = process.env.DT_LOCAL || process.env.LOCALAPPDATA || '';
const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', UN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\';
const exec = (c, a, t = 8000) => new Promise(r => execFile(c, a, { windowsHide: true, timeout: t }, (e, o) => r(e ? null : String(o))));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = i => path.join(LOCAL, 'Programs', i.old.name), exe = i => path.join(dir(i), i.old.name + '.exe');
const installed = i => !!i.old && fs.existsSync(exe(i));
const running = async i => WIN && String(await exec('tasklist', ['/FI', 'IMAGENAME eq ' + i.old.name + '.exe', '/NH', '/FO', 'CSV']) || '').toLowerCase().includes(i.old.name.toLowerCase() + '.exe');
// neue Einzel-Apps beenden sich selbst, sobald in link.json die Entscheidung steht; ältere werden geschlossen
async function kill(i) { if (!WIN || !(await running(i))) return; for (let n = 0; n < 6; n++) { await sleep(500); if (!(await running(i))) return; } await exec('taskkill', ['/F', '/T', '/IM', i.old.name + '.exe']); await sleep(500); }
async function noAutostart(i) { if (!WIN) return; for (const n of [i.old.name, ...(i.old.run || [])]) await exec('reg.exe', ['delete', RUN, '/v', n, '/f']); for (const t of i.old.tasks || []) await exec('schtasks.exe', ['/Delete', '/TN', t, '/F']); }
async function deactivate(i, quiet) {
  await noAutostart(i); await kill(i);
  // Alte App läuft mit Admin-Rechten? Dann einmal mit Windows-Nachfrage schließen (nie von allein im Hintergrund)
  if (!quiet && await running(i)) await exec('powershell.exe', ['-NoProfile', '-Command', `Start-Process taskkill -ArgumentList '/F /T /IM ${i.old.name}.exe' -Verb RunAs -WindowStyle Hidden -Wait`], 60000);
}
function launch(i, hidden) { if (installed(i)) spawn(exe(i), hidden ? ['--hidden'] : [], { detached: true, stdio: 'ignore', cwd: dir(i) }).unref(); }
async function uninstall(i) {
  await deactivate(i);
  const data = path.join(app.getPath('appData'), i.dataName), safe = path.join(app.getPath('userData'), 'backup', i.id);
  fs.rmSync(safe, { recursive: true, force: true }); fs.mkdirSync(safe, { recursive: true });
  for (const f of i.keep || []) try { fs.cpSync(path.join(data, f), path.join(safe, f), { recursive: true }); } catch {}
  const u = i.old.uninstaller && path.join(dir(i), i.old.uninstaller);
  if (WIN && u && fs.existsSync(u)) { await exec(u, ['/S'], 60000); for (let n = 0; n < 60 && (fs.existsSync(exe(i)) || fs.existsSync(u)); n++) await sleep(500); await sleep(2500); } // der alte Uninstaller arbeitet im Hintergrund weiter
  if (installed(i)) for (let n = 0; n < 8; n++) { try { fs.rmSync(dir(i), { recursive: true, force: true }); break; } catch { await sleep(700); } }
  if (WIN && !installed(i)) {
    await exec('reg.exe', ['delete', UN + i.old.name, '/f']);
    for (const l of [path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', i.old.name + '.lnk'), path.join(app.getPath('desktop'), i.old.name + '.lnk')]) try { fs.rmSync(l, { force: true }); } catch {}
  }
  // Daten, die der alte Uninstaller mitgelöscht hat, zurücklegen
  for (const wait of [0, 1500]) { await sleep(wait); for (const f of i.keep || []) { const a = path.join(safe, f), b = path.join(data, f); if (fs.existsSync(a) && !fs.existsSync(b)) try { fs.mkdirSync(data, { recursive: true }); fs.cpSync(a, b, { recursive: true }); } catch {} } }
  return !installed(i);
}
async function autostart(on) {
  if (!WIN || !app.isPackaged) return; const e = `"${process.execPath}" --hidden`;
  if (on) { await exec('reg.exe', ['add', RUN, '/v', 'DynaTools', '/t', 'REG_SZ', '/d', e, '/f']); const b = ['/Create', '/TN', 'DynaTools Autostart', '/TR', e, '/SC', 'ONLOGON', '/F']; if ((await exec('schtasks.exe', [...b, '/RL', 'HIGHEST'])) === null) await exec('schtasks.exe', b); }
  else { await exec('reg.exe', ['delete', RUN, '/v', 'DynaTools', '/f']); await exec('schtasks.exe', ['/Delete', '/TN', 'DynaTools Autostart', '/F']); }
}
// GlassUpdate (alte Update-App): Autostart aus und schließen, oder wieder an
const GU = path.join(LOCAL, 'GlassUpdate', 'GlassUpdate.exe'), gu = () => fs.existsSync(GU);
async function guSet(on) {
  if (!WIN || !gu()) return;
  if (on) return exec('reg.exe', ['add', RUN, '/v', 'GlassUpdate', '/t', 'REG_SZ', '/d', `"${GU}" --startup`, '/f']);
  if (await exec('reg.exe', ['query', RUN, '/v', 'GlassUpdate'])) await exec('reg.exe', ['delete', RUN, '/v', 'GlassUpdate', '/f']);
  if (await running({ old: { name: 'GlassUpdate' } })) await exec('taskkill', ['/F', '/IM', 'GlassUpdate.exe']);
}
// Vorgänger, die dieselbe Taste benutzen (Haze, Nova): Autostart aus und schließen, nichts löschen
async function rivals(names) { if (!WIN) return; for (const n of names) { if (!fs.existsSync(path.join(LOCAL, 'Programs', n, n + '.exe'))) continue; for (const v of [n, `app.${n.toLowerCase()}.assistant`, 'electron.app.' + n]) if (await exec('reg.exe', ['query', RUN, '/v', v])) await exec('reg.exe', ['delete', RUN, '/v', v, '/f']); if (await running({ old: { name: n } })) await exec('taskkill', ['/F', '/T', '/IM', n + '.exe']); } }
module.exports = { rivals, gu, guSet, installed, running, deactivate, uninstall, launch, autostart, exe };
