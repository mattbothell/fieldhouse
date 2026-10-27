// Exposes the few desktop-only actions the web app can ask for.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fieldhouse', {
  // Chromium can't AirPlay, so the native helper does it (see native/airplay).
  airplay: {
    status: () => ipcRenderer.invoke('airplay:status'),
    open: (opts) => ipcRenderer.invoke('airplay:open', opts),
    control: (cmd, seconds) => ipcRenderer.invoke('airplay:control', cmd, seconds),
    onEvent: (callback) => {
      const listener = (_event, data) => callback(data);
      ipcRenderer.on('airplay:event', listener);
      return () => ipcRenderer.removeListener('airplay:event', listener);
    },
  },
});
