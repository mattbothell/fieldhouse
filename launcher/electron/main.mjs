// Fieldhouse Launcher: turns a Windows PC into a TV box. A full-screen home screen of
// apps (installed Windows apps and websites), driven by an IR remote through a FLIRC
// receiver, which reaches Windows as ordinary keys.
//
// The pieces here:
//   - one full-screen window (src/), started with Windows
//   - finding installed apps and their icons (windows-apps.ps1) and launching them
//   - websites open in a full-screen Microsoft Edge window (Edge plays the protected
//     video streaming sites use, which a plain Electron window can't)
//   - a system-wide Home key that brings the launcher back from any app
import { app, BrowserWindow, globalShortcut, ipcMain, nativeImage, net, protocol, screen, shell } from 'electron';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const WIN = process.platform === 'win32';
const DEV_URL = process.env.LAUNCHER_DEV_URL; // the Vite dev server, while developing

// One launcher at a time: starting it again just brings it forward.
if (!app.requestSingleInstanceLock()) app.exit(0);

// Let the remote's media keys reach us rather than Windows' media overlay, and let
// sounds play without a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([{ scheme: 'fhicon', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const dataDir = app.getPath('userData');
const iconDir = join(dataDir, 'icons');
const configPath = join(dataDir, 'launcher.json');
mkdirSync(iconDir, { recursive: true });

// --- Saved state -------------------------------------------------------------

const DEFAULTS = {
  tiles: [], // { id, kind: 'app' | 'web', name, appId?, url?, icon?, color? }
  view: 'grid', // or 'carousel'
  keys: {}, // learned remote buttons: { [KeyboardEvent.key]: action }
  homeKey: 'Ctrl+Shift+H', // system-wide: brings the launcher back from any app
  setupDone: false,
};

function readConfig() {
  try {
    return { ...DEFAULTS, ...JSON.parse(readFileSync(configPath, 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}
let config = readConfig();
function saveConfig(patch) {
  config = { ...config, ...patch };
  writeFileSync(configPath, JSON.stringify(config, null, 2));
  return config;
}

// --- The window --------------------------------------------------------------

/** @type {BrowserWindow} */
let win;
function createWindow() {
  const { bounds } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    ...bounds,
    fullscreen: true,
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: '#12100E',
    title: 'Fieldhouse Launcher',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, preload: join(here, 'preload.cjs') },
  });
  win.setMenu(null);
  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });
  // Nothing opens new windows from the home screen.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Some remotes' Back button arrives as a Windows app command rather than a key.
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') send('key', 'back');
  });
  // Once a launched app takes the screen, the "Opening…" overlay can go.
  win.on('blur', () => send('launched'));
  win.on('closed', () => (win = null));
  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(join(here, '..', 'dist', 'index.html'));
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

/** Brings the launcher back to the front, over whatever app is open. */
function goHome() {
  if (!win) return createWindow();
  closeWebsite();
  if (win.isMinimized()) win.restore();
  // Windows only lets the front app hand over the screen, but a hotkey press counts as
  // the user asking, and a brief always-on-top makes sure it sticks.
  win.setAlwaysOnTop(true, 'screen-saver');
  win.show();
  win.setFullScreen(true);
  win.focus();
  win.moveTop();
  setTimeout(() => win?.setAlwaysOnTop(false), 400);
  send('home');
}

// --- Finding installed apps --------------------------------------------------

/** The average colour of an icon's visible pixels, darkened, for its tile. */
function tileColor(img) {
  const { width, height } = img.getSize();
  if (!width || !height) return null;
  const px = img.toBitmap(); // BGRA
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a < 200) continue;
    const pb = px[i], pg = px[i + 1], pr = px[i + 2];
    const max = Math.max(pr, pg, pb), min = Math.min(pr, pg, pb);
    // Colourful pixels count more than greys, so the tile takes the icon's colour.
    const w = 1 + ((max - min) / 255) * 6;
    r += pr * w; g += pg * w; b += pb * w; n += w;
  }
  if (!n) return null;
  const f = 0.55; // dark enough for white text and a bright icon
  const hex = (v) => Math.round((v / n) * f).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function iconInfo(file) {
  if (!file || !existsSync(file)) return {};
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) return {};
  return { icon: `fhicon://icons/${basename(file)}`, color: tileColor(img) };
}

/** Every app in the Start menu (desktop programs and Microsoft Store apps), with icons. */
async function listApps() {
  if (!WIN) return SAMPLE_APPS;
  const script = join(here, 'windows-apps.ps1');
  const out = await new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-OutDir', iconDir],
      { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 120000 },
      (err, stdout, stderr) => (err ? reject(new Error(stderr?.trim() || err.message)) : resolve(stdout)),
    );
  });
  const list = JSON.parse(out.trim() || '[]');
  return (Array.isArray(list) ? list : [list])
    .map((a) => ({ name: a.name, appId: a.appId, ...iconInfo(a.icon) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// For trying the launcher on a Mac while developing.
const SAMPLE_APPS = ['Fieldhouse TV', 'Kodi', 'Plex', 'Spotify', 'Steam', 'VLC media player'].map((name) => ({ name, appId: name }));

// --- Launching -----------------------------------------------------------------

function edgePath() {
  const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  for (const r of roots) {
    const p = join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    if (existsSync(p)) return p;
  }
  return null;
}

/** The open website's Edge window, closed when the launcher comes back. */
let website = null;
function closeWebsite() {
  if (website && website.exitCode === null) {
    // Edge runs several processes; end the whole tree.
    execFile('taskkill', ['/PID', String(website.pid), '/T', '/F'], { windowsHide: true }, () => {});
  }
  website = null;
}

let launchFallback;
async function launch(tile) {
  clearTimeout(launchFallback);
  if (tile.kind === 'web') {
    if (!/^https?:\/\//i.test(tile.url)) {
      // Other links (steam://open/bigpicture and the like) go to the app that owns them.
      await shell.openExternal(tile.url);
    } else {
      const edge = WIN && edgePath();
      if (!edge) {
        await shell.openExternal(tile.url);
      } else {
        closeWebsite();
        // Its own Edge profile, so sign-ins on the TV stay put and don't mix with the PC's
        // own browser, and closing it doesn't close anyone's tabs.
        website = spawn(
          edge,
          [
            `--app=${tile.url}`,
            '--start-fullscreen',
            `--user-data-dir=${join(dataDir, 'edge-profile')}`,
            '--no-first-run',
            '--no-default-browser-check',
            '--autoplay-policy=no-user-gesture-required',
          ],
          { detached: true, stdio: 'ignore' },
        );
        website.on('error', () => (website = null));
        website.unref();
      }
    }
  } else if (WIN) {
    // Start-menu apps of both kinds open through the shell's Apps folder.
    spawn('explorer.exe', [`shell:AppsFolder\\${tile.appId}`], { detached: true, stdio: 'ignore' }).unref();
  } else {
    await new Promise((r) => setTimeout(r, 1500));
  }
  // If the app opened behind us (or not at all), step aside after a while rather than
  // sitting on "Opening…"; Home brings the launcher back.
  launchFallback = setTimeout(() => {
    if (win?.isFocused()) {
      send('launched');
      if (WIN) win.minimize();
    }
  }, 12000);
  return { ok: true };
}

// --- Website icons ---------------------------------------------------------------

/** The site's own app icon (apple-touch-icon), saved for its tile. */
async function websiteIcon(url) {
  let origin;
  try {
    origin = new URL(url).origin;
    if (!/^https?:/.test(origin)) return {};
  } catch {
    return {};
  }
  const file = join(iconDir, `web-${createHash('sha1').update(origin).digest('hex').slice(0, 16)}.png`);
  if (!existsSync(file)) {
    for (const path of ['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/favicon.ico']) {
      try {
        const res = await net.fetch(origin + path, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) continue;
        const img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()));
        if (img.isEmpty() || img.getSize().width < 32) continue;
        writeFileSync(file, img.toPNG());
        break;
      } catch {}
    }
  }
  return iconInfo(file);
}

// --- Fieldhouse's live games, for its top shelf -------------------------------------

const LEAGUES = [
  ['football', 'nfl'],
  ['basketball', 'nba'],
  ['baseball', 'mlb'],
  ['hockey', 'nhl'],
  ['football', 'college-football'],
  ['basketball', 'mens-college-basketball'],
];
async function games() {
  const results = await Promise.allSettled(
    LEAGUES.map(async ([sport, league]) => {
      const res = await net.fetch(`https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.events ?? []).map((ev) => {
        const comp = ev.competitions?.[0];
        const away = comp?.competitors?.find((c) => c.homeAway === 'away')?.team;
        const home = comp?.competitors?.find((c) => c.homeAway === 'home')?.team;
        const state = ev.status?.type?.state;
        return {
          id: ev.id,
          league: league.toUpperCase().replace(/-/g, ' '),
          title: away && home ? `${away.shortDisplayName} at ${home.shortDisplayName}` : ev.shortName,
          status: ev.status?.type?.shortDetail ?? '',
          live: state === 'in',
          upcoming: state === 'pre',
          start: ev.date,
          colors: [away?.color, home?.color].map((c) => (c ? `#${c}` : '#3A3631')),
        };
      });
    }),
  );
  const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const live = all.filter((g) => g.live);
  const soon = all.filter((g) => g.upcoming).sort((a, b) => a.start.localeCompare(b.start));
  return [...live, ...soon].slice(0, 8);
}

// --- Home key -------------------------------------------------------------------

function registerHomeKey(accel) {
  globalShortcut.unregisterAll();
  if (!accel) return false;
  try {
    return globalShortcut.register(accel, goHome);
  } catch {
    return false;
  }
}

// --- Power ---------------------------------------------------------------------

function power(action) {
  if (action === 'quit') return app.quit();
  if (!WIN) return;
  if (action === 'sleep') {
    execFile('powershell.exe', ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"], { windowsHide: true }, () => {});
  } else if (action === 'restart') {
    execFile('shutdown.exe', ['/r', '/t', '0'], { windowsHide: true }, () => {});
  } else if (action === 'shutdown') {
    execFile('shutdown.exe', ['/s', '/t', '0'], { windowsHide: true }, () => {});
  }
}

// --- IPC -------------------------------------------------------------------------

ipcMain.handle('state', () => ({
  config,
  autostart: app.getLoginItemSettings().openAtLogin,
  homeKeyWorks: globalShortcut.isRegistered(config.homeKey),
  version: app.getVersion(),
  windows: WIN,
}));
ipcMain.handle('save', (_e, patch) => saveConfig(patch));
ipcMain.handle('list-apps', () => listApps());
ipcMain.handle('launch', (_e, tile) => launch(tile));
ipcMain.handle('website-icon', (_e, url) => websiteIcon(url));
ipcMain.handle('games', () => games().catch(() => []));
ipcMain.handle('set-autostart', (_e, on) => {
  app.setLoginItemSettings({ openAtLogin: !!on });
  return app.getLoginItemSettings().openAtLogin;
});
ipcMain.handle('pause-home-key', () => globalShortcut.unregisterAll());
ipcMain.handle('set-home-key', (_e, accel) => {
  if (registerHomeKey(accel)) {
    saveConfig({ homeKey: accel });
    return true;
  }
  registerHomeKey(config.homeKey); // that one didn't take; keep the old one
  return false;
});
ipcMain.handle('power', (_e, action) => power(action));

// --- Start-up ---------------------------------------------------------------------

app.on('second-instance', goHome);
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  protocol.handle('fhicon', (req) => net.fetch(pathToFileURL(join(iconDir, basename(new URL(req.url).pathname))).toString()));
  // The installed app starts with Windows the first time it runs; Settings can turn it off.
  if (app.isPackaged && !config.setupDone) {
    app.setLoginItemSettings({ openAtLogin: true });
    saveConfig({ setupDone: true });
  }
  registerHomeKey(config.homeKey);
  createWindow();
});
