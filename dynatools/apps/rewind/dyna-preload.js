const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dyna', a => ipcRenderer.send('dyna', a));
