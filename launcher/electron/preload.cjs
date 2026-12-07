// What the home screen (src/) can ask of Windows. See main.mjs.
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (callback) => {
  const listener = (_e, ...args) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('launcher', {
  state: () => ipcRenderer.invoke('state'),
  save: (patch) => ipcRenderer.invoke('save', patch),
  listApps: () => ipcRenderer.invoke('list-apps'),
  launch: (tile) => ipcRenderer.invoke('launch', tile),
  websiteIcon: (url) => ipcRenderer.invoke('website-icon', url),
  games: () => ipcRenderer.invoke('games'),
  setAutostart: (on) => ipcRenderer.invoke('set-autostart', on),
  pauseHomeKey: () => ipcRenderer.invoke('pause-home-key'),
  setHomeKey: (accel) => ipcRenderer.invoke('set-home-key', accel),
  power: (action) => ipcRenderer.invoke('power', action),
  onHome: on('home'),
  onLaunched: on('launched'),
  onKey: on('key'),
});
