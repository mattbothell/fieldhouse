// Desktop wrapper: runs the Fieldhouse server on a private local port and opens it in a window.
// On macOS it also runs the native AirPlay helper (native/airplay), since Chromium can't AirPlay.
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/server.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// Saved add-ons and playlists live in the page's storage, which is tied to its address,
// so the app always uses the same port. Only if something else holds it do we pick another.
const PREFERRED_PORT = 47474;
// The TV box build (or FH_MODE=tv) runs full screen with the Apple TV-style screens, for a
// PC plugged into a TV and driven by a remote.
const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
const TV = process.env.FH_MODE === 'tv' || pkg.fieldhouseMode === 'tv';
if (TV) {
  // Let the remote's Play/Pause reach the app instead of Windows' media controls,
  // and let video start without a click.
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
}
const HELPER_PATH = join(here, '..', 'native', 'bin', 'FieldhouseAirPlay');
// Lets an Apple TV on the home network use the stream relay; new every launch.
const lanKey = randomBytes(16).toString('hex');
let baseUrl;
let port;

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 400,
    backgroundColor: '#0B0E13',
    title: 'Fieldhouse',
    ...(TV ? { fullscreen: true, autoHideMenuBar: true } : {}),
    webPreferences: { contextIsolation: true, sandbox: true, preload: join(here, 'preload.cjs') },
  });
  // Links meant to open outside (e.g. a source's own site) go to the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  if (TV) {
    win.setMenu(null);
    // Some remotes' Back button arrives as a Windows app command rather than a key.
    win.on('app-command', (_e, cmd) => {
      if (cmd === 'browser-backward') win.webContents.send('tv:key', 'back');
    });
  }
  win.loadURL(baseUrl);
}

// --- TV box ----------------------------------------------------------------

ipcMain.handle('tv:get-autostart', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('tv:set-autostart', (_e, on) => app.setLoginItemSettings({ openAtLogin: !!on }));
ipcMain.handle('tv:quit', () => app.quit());

// --- AirPlay -------------------------------------------------------------

let helper = null;
const airplayState = { supported: process.platform === 'darwin' && existsSync(HELPER_PATH), available: false, active: false, playing: false };

function broadcast(event) {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('airplay:event', event);
}

function ensureHelper() {
  if (helper) return helper;
  if (!airplayState.supported) throw new Error('AirPlay is only available in the Mac app.');
  helper = spawn(HELPER_PATH, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  createInterface({ input: helper.stdout }).on('line', (line) => {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event.event === 'routes') airplayState.available = !!event.available;
    if (event.event === 'external') airplayState.active = !!event.active;
    if (event.event === 'state') airplayState.playing = !!event.playing;
    broadcast(event);
  });
  helper.on('exit', () => {
    helper = null;
    if (airplayState.active) broadcast({ event: 'external', active: false });
    airplayState.active = false;
  });
  return helper;
}

function sendToHelper(message) {
  ensureHelper().stdin.write(JSON.stringify(message) + '\n');
}

/** This Mac's address on the home network, for the Apple TV to reach the relay. */
function lanAddress() {
  const nets = networkInterfaces();
  for (const name of ['en0', 'en1', ...Object.keys(nets)]) {
    for (const a of nets[name] ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}

ipcMain.handle('airplay:status', () => airplayState);

// opts: { url, headers?, relay?, time?, picker? }
ipcMain.handle('airplay:open', (_event, opts) => {
  const source = new URL(String(opts?.url));
  if (source.protocol !== 'http:' && source.protocol !== 'https:') throw new Error('Unsupported stream URL');
  let target = source.href;
  const headers = opts.headers && Object.keys(opts.headers).length ? opts.headers : null;
  if (opts.relay || headers) {
    const ip = lanAddress();
    if (!ip) throw new Error("This Mac isn't connected to a network the Apple TV can reach.");
    target = `http://${ip}:${port}/api/hls?url=${encodeURIComponent(source.href)}`
      + (headers ? `&h=${encodeURIComponent(JSON.stringify(headers))}` : '')
      + `&key=${lanKey}`;
  }
  const time = typeof opts.time === 'number' && Number.isFinite(opts.time) ? opts.time : undefined;
  sendToHelper({ cmd: 'open', url: target, time, picker: opts.picker !== false });
});

ipcMain.handle('airplay:control', (_event, cmd, seconds) => {
  if (!['play', 'pause', 'live', 'stop', 'skip'].includes(cmd)) throw new Error('Unknown command');
  if (!helper) return;
  if (cmd === 'skip') {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || Math.abs(seconds) > 600) throw new Error('Invalid skip');
    sendToHelper({ cmd, seconds });
  } else {
    sendToHelper({ cmd });
  }
});

// --- App lifecycle ---------------------------------------------------------

// One copy of the app at a time, so the fixed port is free; a second launch focuses the first.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  const lan = airplayState.supported ? lanKey : undefined;
  const server = await startServer({ port: PREFERRED_PORT, lanKey: lan }).catch((err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    console.warn(`Port ${PREFERRED_PORT} is busy; saved sources won't carry over this session.`);
    return startServer({ port: 0, lanKey: lan });
  });
  port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}/`;
  createWindow();
  // Start early so the AirPlay button knows whether devices are around.
  if (airplayState.supported) ensureHelper();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => helper?.kill());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
