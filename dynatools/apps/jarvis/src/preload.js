const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('J', { on: (c, f) => ipcRenderer.on(c, (_, d) => f(d)), send: (c, d) => ipcRenderer.send('j:' + c, d), ask: (c, d) => ipcRenderer.invoke('j:' + c, d) });
