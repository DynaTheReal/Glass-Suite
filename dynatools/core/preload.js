const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dt', { state: () => ipcRenderer.invoke('hub:state'), do: (...a) => ipcRenderer.send('hub:do', ...a), on: f => ipcRenderer.on('hub:state', (_e, s) => f(s)) });
