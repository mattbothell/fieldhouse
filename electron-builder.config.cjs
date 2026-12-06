// Packaging for the downloadable desktop apps (electron-builder). One config, chosen by
// FH_TARGET:
//   mac         macOS 13+, Apple silicon and Intel        -> Fieldhouse-macOS.dmg
//   mac-legacy  macOS 10.15–12 on an older Electron       -> Fieldhouse-macOS-Legacy.dmg
//   win         Windows 10/11 installer                   -> Fieldhouse-Windows-Setup.exe
//   tvbox       Windows TV-box app (Apple TV-style UI)    -> Fieldhouse-TV-Box-Setup.exe
// The apps are unsigned (ad-hoc signed on Mac); the download page explains the first-open steps.
// See scripts/build-release.sh, which builds the web app first.

const target = process.env.FH_TARGET || 'mac';
// Electron 33+ needs macOS 11 and newer releases macOS 12, so older Macs get 32.
const LEGACY_ELECTRON = '32.3.3';

const base = {
  appId: 'com.mattbothell.fieldhouse',
  productName: 'Fieldhouse',
  directories: { output: `release/${target}`, buildResources: 'build' },
  // Everything the app needs is in these folders; the web app is pre-built into dist/.
  files: ['package.json', 'electron/**', 'server/**', 'dist/**', '!node_modules/**'],
  asar: false,
  npmRebuild: false,
  extraMetadata: { main: 'electron/main.mjs' },
};

const mac = (helper, minimumSystemVersion) => ({
  ...base,
  files: [...base.files, { from: helper, to: 'native/bin', filter: ['FieldhouseAirPlay'] }],
  mac: {
    target: [{ target: 'dmg', arch: ['universal'] }],
    icon: 'build/icon.png',
    category: 'public.app-category.sports',
    minimumSystemVersion,
    // Ad-hoc signature: required to run on Apple silicon; not notarized.
    identity: '-',
    hardenedRuntime: false,
    gatekeeperAssess: false,
    // The helper is already universal; don't try to merge it.
    x64ArchFiles: 'Contents/Resources/app/native/bin/FieldhouseAirPlay',
  },
  dmg: { title: 'Fieldhouse' },
});

const win = (name, productName, shortcutName) => ({
  ...base,
  productName,
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.png' },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    shortcutName,
    artifactName: name,
  },
});

const configs = {
  mac: { ...mac('build/helper-mac', '13.0'), dmg: { title: 'Fieldhouse', artifactName: 'Fieldhouse-macOS.dmg' } },
  'mac-legacy': {
    ...mac('build/helper-mac-legacy', '10.15'),
    electronVersion: LEGACY_ELECTRON,
    dmg: { title: 'Fieldhouse', artifactName: 'Fieldhouse-macOS-Legacy.dmg' },
  },
  win: win('Fieldhouse-Windows-Setup.exe', 'Fieldhouse', 'Fieldhouse'),
  tvbox: {
    ...win('Fieldhouse-TV-Box-Setup.exe', 'Fieldhouse TV', 'Fieldhouse TV'),
    appId: 'com.mattbothell.fieldhouse.tv',
    // The TV app starts in TV mode (see electron/main.mjs).
    extraMetadata: { main: 'electron/main.mjs', fieldhouseMode: 'tv' },
  },
};

module.exports = configs[target];
