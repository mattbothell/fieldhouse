// Packages the launcher as a Windows installer: release/Fieldhouse-Launcher-Setup.exe.
// Run from the repo root with: bash scripts/build-release.sh launcher
module.exports = {
  appId: 'com.mattbothell.fieldhouse.launcher',
  productName: 'Fieldhouse Launcher',
  // The launcher has no packages of its own at run time (the page is pre-built into dist/),
  // so it uses the Electron version the main app installs.
  electronVersion: require('../node_modules/electron/package.json').version,
  directories: { output: '../release/launcher', buildResources: 'build' },
  files: ['package.json', 'electron/**', 'dist/**'],
  asar: false,
  npmRebuild: false,
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.png' },
  nsis: {
    // A TV box should be easy to set up: install, then it opens straight away.
    oneClick: true,
    perMachine: false,
    runAfterFinish: true,
    shortcutName: 'Fieldhouse Launcher',
    artifactName: 'Fieldhouse-Launcher-Setup.exe',
  },
};
