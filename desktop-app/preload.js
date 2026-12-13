const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ludoDesktop', {
    getSystemInfo: () => ipcRenderer.invoke('get-system-info')
});