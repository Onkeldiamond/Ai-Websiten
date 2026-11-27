import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { openDatabase, setMeta, type DB } from '../server/db/connection.js';

export const PW = 'test-passwort-123';

export function tmpDbFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-test-'));
  return path.join(dir, 'test.sqlite');
}

/** Kontrollierte Teststruktur: zwei Teams, je ein Teamleiter, drei Partner, ein Admin. */
export function seedStructure(db: DB) {
  setMeta(db, 'mode', 'test');
  const ts = '2026-01-01T00:00:00.000Z';
  const pw = hashPassword(PW);
  const team = (n: string) => Number(db.prepare('INSERT INTO teams (name, created_at) VALUES (?,?)').run(n, ts).lastInsertRowid);
  const user = (e: string, n: string, r: string, t: number | null) =>
    Number(db.prepare('INSERT INTO users (email,name,role,team_id,password_hash,created_at) VALUES (?,?,?,?,?,?)').run(e, n, r, t, pw, ts).lastInsertRowid);
  const A = team('Team A');
  const B = team('Team B');
  const ids = {
    teamA: A,
    teamB: B,
    admin: user('admin@test.local', 'Admin', 'admin', null),
    leadA: user('lead.a@test.local', 'Leitung A', 'teamleiter', A),
    leadB: user('lead.b@test.local', 'Leitung B', 'teamleiter', B),
    pA1: user('p.a1@test.local', 'Partner A1', 'partner', A),
    pA2: user('p.a2@test.local', 'Partner A2', 'partner', A),
    pB1: user('p.b1@test.local', 'Partner B1', 'partner', B),
  };
  db.prepare('UPDATE teams SET leader_id=? WHERE id=?').run(ids.leadA, A);
  db.prepare('UPDATE teams SET leader_id=? WHERE id=?').run(ids.leadB, B);
  // Struktur: Admin → Leitungen → Partner
  const mgr = db.prepare('UPDATE users SET manager_id=? WHERE id=?');
  mgr.run(ids.admin, ids.leadA);
  mgr.run(ids.admin, ids.leadB);
  mgr.run(ids.leadA, ids.pA1);
  mgr.run(ids.leadA, ids.pA2);
  mgr.run(ids.leadB, ids.pB1);
  return ids;
}

export function makeApp(file: string, now?: () => Date) {
  const db = openDatabase(file);
  const app = createApp({
    db,
    config: { appName: 'Test', appTagline: '', cookieSecure: false },
    now: now ?? (() => new Date()),
  });
  return { db, app };
}

/** Eingeloggter Client; setzt den CSRF-Header automatisch. */
export async function login(app: Parameters<typeof request>[0], email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').set('X-Requested-With', 'StrukturCockpit').send({ email, password: PW });
  if (res.status !== 200) throw new Error('Login fehlgeschlagen: ' + JSON.stringify(res.body));
  const H = { 'X-Requested-With': 'StrukturCockpit' };
  return {
    get: (u: string) => agent.get(u),
    post: (u: string, b?: object) => agent.post(u).set(H).send(b ?? {}),
    patch: (u: string, b: object) => agent.patch(u).set(H).send(b),
  };
}
