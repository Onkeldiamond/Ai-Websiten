/**
 * Neuen Einladungs- bzw. Passwort-Link direkt auf dem Server erzeugen (Notfall, z. B. Admin-Passwort vergessen).
 * Aufruf:  npm run invite -- tom@beispiel.de
 * Im Container: docker compose exec app npm run invite -- tom@beispiel.de
 */
import { loadEnv } from '../server/config.js';
import { openDatabase } from '../server/db/connection.js';
import { normalizeEmail } from '../server/lib/normalize.js';
import { NO_PASSWORD, createInvite } from '../server/routes/accounts.js';

loadEnv();
const email = normalizeEmail(process.argv[2]);
if (!email) {
  console.error('Bitte E-Mail angeben:  npm run invite -- name@beispiel.de');
  process.exit(1);
}
const db = openDatabase(process.env.DATABASE_PATH ?? 'data/crm.sqlite');
const u = db.prepare('SELECT id, name, password_hash, active FROM users WHERE email = ?').get(email) as
  | { id: number; name: string; password_hash: string; active: number }
  | undefined;
if (!u) {
  console.error(`Kein Zugang mit der E-Mail ${email} gefunden.`);
  process.exit(1);
}
if (!u.active) {
  console.error('Dieser Zugang ist deaktiviert.');
  process.exit(1);
}
const inv = createInvite(db, u.id, null, u.password_hash === NO_PASSWORD ? 'einladung' : 'passwort_reset');
const base = (process.env.PUBLIC_URL ?? 'http://localhost:3001').replace(/\/$/, '');
console.log(`\nLink für ${u.name} (14 Tage gültig, einmal nutzbar):\n${base}/einladung/${inv.token}\n`);
db.close();
