// Runs after `npm install` and makes sure Electron's app files are actually there:
// - npm 11+ skips dependencies' install scripts by default, so Electron's own installer
//   may never have run. We run it here.
// - Older Electron installers unpacked with a library that silently stops partway on
//   Node 26+. If unpacking still came up short, we unpack the same verified download
//   with the operating system's own tool.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const electronDir = join(root, 'node_modules', 'electron');
const BINARY = {
  darwin: 'Electron.app/Contents/MacOS/Electron',
  win32: 'electron.exe',
  linux: 'electron',
}[process.platform];

if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD || !BINARY || !existsSync(electronDir)) process.exit(0);

const { version } = JSON.parse(readFileSync(join(electronDir, 'package.json'), 'utf8'));
const dist = join(electronDir, 'dist');

function installed() {
  try {
    return readFileSync(join(dist, 'version'), 'utf8').replace(/^v/, '').trim() === version
      && readFileSync(join(electronDir, 'path.txt'), 'utf8') === BINARY
      && existsSync(join(dist, BINARY))
      && (process.platform !== 'darwin' || existsSync(join(dist, 'Electron.app/Contents/Frameworks/Electron Framework.framework')));
  } catch {
    return false;
  }
}

if (installed()) process.exit(0);

console.log(`Installing Electron ${version}…`);
try {
  execFileSync(process.execPath, [join(electronDir, 'install.js')], { stdio: 'inherit' });
} catch {
  // Fall through to the manual unpack below.
}
if (installed()) process.exit(0);
console.log(`Electron ${version} didn't unpack fully; repairing it…`);

// Same download (and checksum check) Electron's installer uses; reuses its cache.
const require = createRequire(join(electronDir, 'install.js'));
const { downloadArtifact } = require('@electron/get');
let arch = process.arch;
if (process.platform === 'darwin' && arch === 'x64') {
  try {
    if (execFileSync('sysctl', ['-in', 'sysctl.proc_translated']).toString().trim() === '1') arch = 'arm64';
  } catch {
    // Not running under Rosetta.
  }
}
const zip = await downloadArtifact({
  version,
  artifactName: 'electron',
  platform: process.platform,
  arch,
  checksums: require(join(electronDir, 'checksums.json')),
});

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
if (process.platform === 'darwin') execFileSync('ditto', ['-x', '-k', zip, dist]);
else if (process.platform === 'win32') execFileSync('tar', ['-xf', zip, '-C', dist]);
else execFileSync('unzip', ['-q', '-o', zip, '-d', dist]);
writeFileSync(join(electronDir, 'path.txt'), BINARY);

if (!installed()) {
  console.error('Electron is still incomplete. Try Node 22 (brew install node@22) and run npm install again.');
  process.exit(1);
}
console.log('Electron repaired.');
