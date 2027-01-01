const { contextBridge: c, ipcRenderer: i } = require('electron');
c.exposeInMainWorld('M', { frag: (n, ...a) => i.invoke(n, ...a), on: (n, f) => i.on(n, (_e, d) => f(d)), link: u => i.send('link', u) });
