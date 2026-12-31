const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dt', { state: () => ipcRenderer.invoke('hub:state'), do: (...a) => ipcRenderer.send('hub:do', ...a), feedback: (t, n) => ipcRenderer.invoke('hub:fb', t, n), protokoll: () => ipcRenderer.invoke('hub:log'), on: f => ipcRenderer.on('hub:state', (_e, s) => f(s)) });
