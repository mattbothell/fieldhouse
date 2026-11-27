// One-time setup and deploy of the fieldhousetv.app website on Cloudflare.
// Run after `npx wrangler login`. Safe to run again: it skips what already exists.
//
//   node cloud/setup.mjs
//
// 1. Creates the "fieldhouse" D1 database and records its id in wrangler.jsonc.
// 2. Creates the tables.
// 3. Creates the DATA_KEY secret that encrypts each account's saved data (once only:
//    replacing it would make existing saved data unreadable).
// 4. Builds and deploys the site to fieldhousetv.app.
// 5. Creates the admin account with a temporary password, written to
//    cloud/ADMIN-TEMP-PASSWORD.txt (only the first time, unless --reset-admin).
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = join(root, 'wrangler.jsonc');
const run = (args, opts = {}) => execFileSync('npx', ['wrangler', ...args], { cwd: root, encoding: 'utf8', ...opts });
const step = (text) => console.log(`\n▸ ${text}`);

step('Database');
let text = readFileSync(config, 'utf8');
if (text.includes('REPLACED_BY_SETUP')) {
  const list = JSON.parse(run(['d1', 'list', '--json']));
  let db = list.find((d) => d.name === 'fieldhouse');
  if (!db) {
    run(['d1', 'create', 'fieldhouse'], { stdio: 'inherit' });
    db = JSON.parse(run(['d1', 'list', '--json'])).find((d) => d.name === 'fieldhouse');
  }
  text = text.replace('REPLACED_BY_SETUP', db.uuid);
  writeFileSync(config, text);
  console.log(`  Using database ${db.uuid}`);
} else {
  console.log('  Already set up.');
}

step('Tables');
run(['d1', 'execute', 'fieldhouse', '--remote', `--file=${join('cloud', 'schema.sql')}`], { stdio: ['ignore', 'ignore', 'inherit'] });
console.log('  Ready.');

step('Encryption key');
let secrets = [];
try {
  secrets = JSON.parse(run(['secret', 'list', '--format', 'json']));
} catch {
  // No worker deployed yet, so no secrets yet.
}
if (!secrets.some((s) => s.name === 'DATA_KEY')) {
  // Needs a deployed worker to attach to; deploy first if this is the very first run.
  if (!secrets.length) {
    step('First deploy');
    execFileSync('npm', ['run', 'web:deploy'], { cwd: root, stdio: 'inherit' });
  }
  run(['secret', 'put', 'DATA_KEY'], { input: randomBytes(32).toString('base64'), stdio: ['pipe', 'ignore', 'inherit'] });
  console.log('  Created (kept only in Cloudflare).');
} else {
  console.log('  Already set.');
}

step('Deploy');
execFileSync('npm', ['run', 'web:deploy'], { cwd: root, stdio: 'inherit' });

step('Admin account');
const out = join(root, 'cloud', 'ADMIN-TEMP-PASSWORD.txt');
const exists = run(['d1', 'execute', 'fieldhouse', '--remote', '--json', '--command', "SELECT COUNT(*) AS n FROM users WHERE username = 'admin'"]);
const hasAdmin = JSON.parse(exists)[0]?.results?.[0]?.n > 0;
if (!hasAdmin || process.argv.includes('--reset-admin')) {
  execFileSync('node', [join('cloud', 'create-admin.mjs'), '--remote'], { cwd: root, stdio: 'inherit' });
} else {
  console.log(`  Already exists.${existsSync(out) ? ` Temporary password: ${out}` : ''}`);
}

console.log('\nDone: https://fieldhousetv.app');
