const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('gl',{send:(c,d)=>ipcRenderer.send(c,d),call:(c,d)=>ipcRenderer.invoke(c,d),on:(c,f)=>ipcRenderer.on(c,(_,d)=>f(d))});
