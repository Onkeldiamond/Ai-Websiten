/**
 * Legt eine ECHT-Datenbank (Modus "production") mit einem ersten Admin-Zugang an.
 * Aufruf:  npm run setup:prod
 * Optional: DATABASE_PATH=data/crm.sqlite ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… npm run setup:prod
 */
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { hashPassword } from '../server/auth.js';
import { loadEnv } from '../server/config.js';
import { getMeta, openDatabase, setMeta } from '../server/db/connection.js';
import { normalizeEmail } from '../server/lib/normalize.js';
import { ensureCourseTemplate } from '../server/templates.js';

loadEnv();
const file = process.env.DATABASE_PATH && !process.env.DATABASE_PATH.includes('demo') ? process.env.DATABASE_PATH : 'data/crm.sqlite';
const db = openDatabase(file);
const mode = getMeta(db, 'mode');
if (mode === 'demo') {
  console.error(`Abbruch: ${file} ist eine Demo-Datenbank. Bitte einen anderen DATABASE_PATH verwenden.`);
  process.exit(1);
}
const rl = readline.createInterface({ input: stdin, output: stdout });
const ask = async (q: string, env?: string) => process.env[env ?? ''] ?? (await rl.question(q));

const email = normalizeEmail(await ask('E-Mail des Admin-Zugangs: ', 'ADMIN_EMAIL'));
const name = (await ask('Name: ', 'ADMIN_NAME')).trim();
const password = await ask('Passwort (mind. 12 Zeichen): ', 'ADMIN_PASSWORD');
rl.close();
if (!email || !name || password.length < 12) {
  console.error('Abbruch: E-Mail, Name und ein Passwort mit mindestens 12 Zeichen sind erforderlich.');
  process.exit(1);
}
if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
  console.error('Abbruch: Diese E-Mail ist bereits angelegt.');
  process.exit(1);
}
setMeta(db, 'mode', 'production');
db.prepare(`INSERT INTO users (email, name, role, team_id, password_hash, created_at) VALUES (?, ?, 'admin', NULL, ?, ?)`).run(
  email,
  name,
  hashPassword(password),
  new Date().toISOString(),
);
ensureCourseTemplate(db);
console.log(`\nEcht-Datenbank bereit: ${file}`);
console.log(`Starten mit:  DATABASE_PATH=${file} npm run dev   (oder DATABASE_PATH in .env setzen)\n`);
