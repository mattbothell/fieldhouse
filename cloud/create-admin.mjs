// Creates (or resets) the "admin" account with a new random temporary password,
// which must be changed at first sign-in. The password is written to a file that
// stays on this computer; it is never printed or committed.
//
//   node cloud/create-admin.mjs --local    (the local test database)
//   node cloud/create-admin.mjs --remote   (the live site)
import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const where = process.argv.includes('--remote') ? '--remote' : '--local';
const here = dirname(fileURLToPath(import.meta.url));

// 20 characters from an alphabet without look-alikes (no 0/O, 1/l/I).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const password = Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const salt = randomBytes(16);
const ITERATIONS = 100000;
const hash = `pbkdf2$${ITERATIONS}$${salt.toString('base64')}$${pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256').toString('base64')}`;

const sql = `INSERT INTO users (username, first_name, last_name, password_hash, status, role, must_change_password, created_at)
VALUES ('admin', 'Admin', '', '${hash}', 'approved', 'admin', 1, ${Date.now()})
ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash, status = 'approved', role = 'admin', must_change_password = 1;
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = 'admin');`;

// Only the hash goes to the database command; the password itself stays in this process.
execFileSync('npx', ['wrangler', 'd1', 'execute', 'fieldhouse', where, '--command', sql], { stdio: ['ignore', 'ignore', 'inherit'] });

const out = join(here, where === '--remote' ? 'ADMIN-TEMP-PASSWORD.txt' : '.local-admin-password.txt');
writeFileSync(out, `Fieldhouse ${where === '--remote' ? 'website' : 'local test'} admin login\nUsername: admin\nTemporary password: ${password}\n\nYou'll be asked to choose a new password the first time you sign in.\nDelete this file once you have.\n`, { mode: 0o600 });
console.log(`Admin account ready (${where.slice(2)}). The temporary password is in ${out}`);
