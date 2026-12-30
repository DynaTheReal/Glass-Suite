const { contextBridge, ipcRenderer, webUtils } = require('electron');
const inv = (c) => (...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('gd', {
  state: inv('state'), markSeen: inv('mark-seen'), openPath: inv('open-path'), openDropDir: inv('open-drop-dir'), deleteDrop: inv('delete-drop'),
  pickFiles: inv('pick-files'), fileInfo: inv('file-info'),
  pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch { return file.path; } },
  prepareOutbox: inv('prepare-outbox'), outboxDelivered: inv('outbox-delivered'), clearOutbox: inv('clear-outbox'),
  readChunk: inv('read-chunk'),
  setCfg: inv('set-cfg'), newCode: inv('new-code'), firewall: inv('firewall'),
  rxRequest: inv('rx-request'), rxStart: inv('rx-start'), rxEnd: inv('rx-end'), rxFinish: inv('rx-finish'), rxAbort: inv('rx-abort'),
  rxChunk: (sid, buf) => ipcRenderer.send('rx-chunk', sid, new Uint8Array(buf)),
  win: (a) => ipcRenderer.send('win', a),
  infoToast: (p) => ipcRenderer.send('info-toast', p),
  toastClick: (id) => ipcRenderer.send('toast-click', id),
  gotSize: (h) => ipcRenderer.send('got-size', h), gotClose: () => ipcRenderer.send('got-close'), showDrop: (id, i) => ipcRenderer.send('show-drop', id, i),
  dropAct: inv('drop-act'), dropDrag: (id, i) => ipcRenderer.send('drop-drag', id, i),
  toastClose: () => ipcRenderer.send('toast-close'),
  toastAnswer: (ok) => ipcRenderer.send('toast-answer', ok),
  popupSize: (w, h) => ipcRenderer.send('popup-size', w, h),
  popupHidden: () => ipcRenderer.send('popup-hidden'),
  popupToApp: (paths) => ipcRenderer.send('popup-to-app', paths),
  quickSend: inv('quick-send'), clipboardFiles: inv('clipboard-files'),
  setHotkey: inv('set-hotkey'), pauseHotkey: inv('pause-hotkey'),
  reportPhones: (l) => ipcRenderer.send('phones', l),
  deliverStatus: (s) => ipcRenderer.send('deliver-status', s),
  testToggle: () => ipcRenderer.send('test-toggle'),
  testBroker: process.env.GD_TEST_BROKER || '',
  on: (ch, fn) => ipcRenderer.on(ch, (_e, ...a) => fn(...a))
});
