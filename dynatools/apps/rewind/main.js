const { app } = require('electron');
const path = require('path');
const os = require('os');

app.setName('Rewind');
if (process.platform === 'win32') app.setAppUserModelId('app.rewind.clips');

const installDir = path.join(process.env.LOCALAPPDATA || os.homedir(), 'Programs', 'Rewind').toLowerCase();
const runningInstalled = process.execPath.toLowerCase().startsWith(installDir);
const INSTALLER = (!!process.env.PORTABLE_EXECUTABLE_FILE && !runningInstalled) || process.env.REWIND_MODE === 'installer';
// never pass the portable-installer variables on to child processes
for (const k of Object.keys(process.env)) if (k.startsWith('PORTABLE_EXECUTABLE')) delete process.env[k];

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');

if (INSTALLER) {
  app.setPath('userData', path.join(os.tmpdir(), 'rewind-setup-data'));
  require('./src/installer').run();
} else {
  if (process.env.REWIND_DATA) app.setPath('userData', process.env.REWIND_DATA);
  if (typeof DYNA !== 'undefined') require('./src/app').run(); // läuft in DynaTools
  else require('./dyna')({ id: 'rewind', name: 'Rewind', icon: path.join(__dirname, 'assets', 'logo1-256.png'), start: () => require('./src/app').run() });
}
