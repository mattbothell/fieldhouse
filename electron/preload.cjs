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
  // The TV box app (see src/tv).
  tv: {
    getAutostart: () => ipcRenderer.invoke('tv:get-autostart'),
    setAutostart: (on) => ipcRenderer.invoke('tv:set-autostart', on),
    quit: () => ipcRenderer.invoke('tv:quit'),
    onKey: (callback) => {
      const listener = (_event, key) => callback(key);
      ipcRenderer.on('tv:key', listener);
      return () => ipcRenderer.removeListener('tv:key', listener);
    },
  },
});
