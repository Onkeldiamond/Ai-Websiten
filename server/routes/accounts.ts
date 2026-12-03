/**
 * Zugänge im Echtbetrieb:
 *  - Einladungslinks: Neue Personen setzen ihr Passwort selbst (Tom verschickt keine Passwörter).
 *    Der Link wird persönlich weitergegeben (z. B. per WhatsApp); das System versendet nichts.
 *  - Passwort ändern / zurücksetzen (Reset = neuer Einladungslink durch Admin)
 *  - Strukturimport per CSV (Name, E-Mail, Rolle, Führungsperson, Karrierestufe, Team)
 */
import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { CAREER_LEVELS, ROLES } from '../../shared/enums.js';
import { SESSION_COOKIE, createSession, downlineOf, hashPassword, requireRole, verifyPassword } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { parseCsv } from '../lib/csv.js';
import { HttpError, badRequest, h, idParam, notFound, parse } from '../lib/http.js';
import { normalizeEmail } from '../lib/normalize.js';

/** Platzhalter für Konten ohne Passwort – kann nie erfolgreich geprüft werden. */
export const NO_PASSWORD = '!einladung-offen';
const INVITE_DAYS = 14;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function baseUrl(req: Request) {
  return (process.env.PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

export function createInvite(
  db: DB,
  userId: number,
  createdBy: number | null,
  purpose: 'einladung' | 'passwort_reset' = 'einladung',
  presetToken?: string,
) {
  const token = presetToken ?? crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  // Ältere offene Links derselben Person werden ungültig
  db.prepare('UPDATE invites SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now.toISOString(), userId);
  db.prepare('INSERT INTO invites (token_hash, user_id, purpose, expires_at, created_by, created_at) VALUES (?,?,?,?,?,?)').run(
    sha256(token), userId, purpose, new Date(now.getTime() + INVITE_DAYS * 86400000).toISOString(), createdBy, now.toISOString(),
  );
  return { token, expires_at: new Date(now.getTime() + INVITE_DAYS * 86400000).toISOString() };
}

function loadInvite(db: DB, token: string) {
  const inv = db
    .prepare(`SELECT i.*, u.name, u.email, u.active FROM invites i JOIN users u ON u.id = i.user_id WHERE i.token_hash = ?`)
    .get(sha256(token)) as any;
  if (!inv) throw notFound('Einladung');
  if (inv.used_at) throw new HttpError(410, 'Dieser Link wurde bereits verwendet oder durch einen neueren ersetzt.');
  if (inv.expires_at < new Date().toISOString()) throw new HttpError(410, 'Dieser Link ist abgelaufen. Bitte einen neuen Link anfordern.');
  if (!inv.active) throw new HttpError(410, 'Dieser Zugang ist deaktiviert.');
  return inv;
}

const passwordSchema = z.string().min(10, 'Mindestens 10 Zeichen.').max(200);

/** Öffentlich: Einladung prüfen und Passwort setzen. */
export function inviteRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.get(
    '/:token',
    h((req, res) => {
      const inv = loadInvite(db, req.params.token);
      res.json({ name: inv.name, email: inv.email, purpose: inv.purpose, expires_at: inv.expires_at });
    }),
  );
  r.post(
    '/:token',
    h((req, res) => {
      const inv = loadInvite(db, req.params.token);
      const b = parse(z.object({ password: passwordSchema }), req.body);
      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(b.password), inv.user_id);
        db.prepare('UPDATE invites SET used_at = ? WHERE id = ?').run(now, inv.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(inv.user_id);
      })();
      audit(db, inv.user_id, 'user', inv.user_id, inv.purpose === 'einladung' ? 'invite_accepted' : 'password_reset');
      const s = createSession(db, inv.user_id);
      res.cookie(SESSION_COOKIE, s.token, { httpOnly: true, sameSite: 'lax', secure: ctx.config.cookieSecure, expires: s.expires, path: '/' });
      res.json({ ok: true });
    }),
  );
  return r;
}

/** Angemeldet: eigenes Passwort ändern. */
export function accountRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.post(
    '/password',
    h((req, res) => {
      const b = parse(z.object({ current: z.string().min(1), password: passwordSchema }), req.body);
      const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
      if (!verifyPassword(b.current, u.password_hash)) throw new HttpError(400, 'Das aktuelle Passwort ist nicht korrekt.', { fields: { current: 'Nicht korrekt.' } });
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(b.password), req.user!.id);
      // andere Sitzungen beenden, aktuelle behalten
      const token = req.cookies?.[SESSION_COOKIE];
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(req.user!.id, token ? sha256(token) : '');
      audit(db, req.user!.id, 'user', req.user!.id, 'password_changed');
      res.json({ ok: true });
    }),
  );
  return r;
}

// ---------------------------------------------------------------- Admin: Einladung & Strukturimport

const ROLE_BY_LABEL = new Map<string, string>([
  ...Object.entries(ROLES).map(([k, v]) => [v.toLowerCase(), k] as [string, string]),
  ...Object.keys(ROLES).map((k) => [k, k] as [string, string]),
  ['admin', 'admin'], ['partner', 'partner'], ['teamleitung', 'teamleiter'], ['führungskraft', 'teamleiter'],
]);
const LEVEL_BY_LABEL = new Map<string, string>([
  ...Object.entries(CAREER_LEVELS).map(([k, v]) => [v.toLowerCase(), k] as [string, string]),
  ...Object.keys(CAREER_LEVELS).map((k) => [k, k] as [string, string]),
]);
const HEADERS: Record<string, string> = {
  name: 'name', 'vollständiger name': 'name',
  'e-mail': 'email', email: 'email', mail: 'email',
  rolle: 'role', role: 'role',
  führungsperson: 'manager', 'führungsperson (e-mail)': 'manager', 'zuständige führungsperson': 'manager', upline: 'manager', manager: 'manager',
  karrierestufe: 'level', stufe: 'level',
  team: 'team',
};

interface ImportRow {
  line: number;
  name: string;
  email: string;
  role: string;
  managerEmail: string | null;
  level: string | null;
  team: string | null;
  errors: string[];
  status: 'neu' | 'vorhanden' | 'fehler';
}

function analyseImport(db: DB, csv: string): ImportRow[] {
  const table = parseCsv(csv);
  if (table.length < 2) throw badRequest('Die Datei enthält keine Datenzeilen.');
  if (table.length > 501) throw badRequest('Bitte höchstens 500 Personen pro Import.');
  const map = table[0].map((x) => HEADERS[x.trim().toLowerCase()] ?? null);
  for (const need of ['name', 'email', 'role'])
    if (!map.includes(need)) throw badRequest('Erwartete Spalten: Name; E-Mail; Rolle; Führungsperson (E-Mail); Karrierestufe; Team.');
  const rows: ImportRow[] = table.slice(1).map((cells, i) => {
    const rec: Record<string, string> = {};
    map.forEach((m, j) => m && (rec[m] = (cells[j] ?? '').trim()));
    const errors: string[] = [];
    const email = normalizeEmail(rec.email) ?? '';
    if (!rec.name) errors.push('Name fehlt');
    if (!z.string().email().safeParse(email).success) errors.push('E-Mail ungültig');
    const role = ROLE_BY_LABEL.get((rec.role ?? '').toLowerCase());
    if (!role) errors.push('Rolle unbekannt (Administrator, Teamleiter oder Vertriebspartner)');
    const level = rec.level ? (LEVEL_BY_LABEL.get(rec.level.toLowerCase()) ?? null) : null;
    if (rec.level && !level) errors.push(`Karrierestufe unbekannt (${Object.values(CAREER_LEVELS).join(', ')})`);
    return { line: i + 2, name: rec.name ?? '', email, role: role ?? '', managerEmail: normalizeEmail(rec.manager), level, team: rec.team || null, errors, status: 'neu' };
  });
  const inFile = new Map(rows.map((r) => [r.email, r]));
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.email)) r.errors.push('E-Mail mehrfach in der Datei');
    seen.add(r.email);
    if (r.managerEmail) {
      if (r.managerEmail === r.email) r.errors.push('Person kann nicht ihre eigene Führungsperson sein');
      const m = inFile.get(r.managerEmail);
      const existing = db.prepare('SELECT role FROM users WHERE email = ?').get(r.managerEmail) as { role: string } | undefined;
      const mRole = m?.role ?? existing?.role;
      if (!mRole) r.errors.push(`Führungsperson ${r.managerEmail} nicht gefunden`);
      else if (mRole === 'partner') r.errors.push(`Führungsperson ${r.managerEmail} hat die Rolle Vertriebspartner – bitte Rolle „Teamleiter“ vergeben`);
    }
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(r.email)) r.status = 'vorhanden';
    if (r.errors.length) r.status = 'fehler';
  }
  // Kreise innerhalb der Datei erkennen
  for (const r of rows) {
    let cur = r.managerEmail;
    const path = new Set([r.email]);
    while (cur && inFile.has(cur)) {
      if (path.has(cur)) {
        r.errors.push('Kreis in der Struktur');
        r.status = 'fehler';
        break;
      }
      path.add(cur);
      cur = inFile.get(cur)!.managerEmail;
    }
  }
  return rows;
}

export function adminAccountsRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.use(requireRole('admin'));

  /** Neuer Einladungs- bzw. Passwort-Link für eine Person. */
  r.post(
    '/users/:id/invite',
    h((req, res) => {
      const id = idParam(req);
      const u = db.prepare('SELECT id, name, password_hash, active FROM users WHERE id = ?').get(id) as any;
      if (!u) throw notFound('Zugang');
      if (!u.active) throw badRequest('Der Zugang ist deaktiviert.');
      const purpose = u.password_hash === NO_PASSWORD ? 'einladung' : 'passwort_reset';
      const inv = createInvite(db, id, req.user!.id, purpose);
      audit(db, req.user!.id, 'user', id, 'invite_created', { purpose });
      res.json({ link: `${baseUrl(req)}/einladung/${inv.token}`, expires_at: inv.expires_at, purpose, name: u.name });
    }),
  );

  /** Strukturimport: Vorschau (commit=false) oder Übernahme. */
  r.post(
    '/users/import',
    h((req, res) => {
      const b = parse(z.object({ csv: z.string().min(1, 'Bitte eine CSV-Datei auswählen.').max(2_000_000), commit: z.boolean().default(false) }), req.body);
      const rows = analyseImport(db, b.csv);
      const summary = {
        total: rows.length,
        neu: rows.filter((x) => x.status === 'neu').length,
        vorhanden: rows.filter((x) => x.status === 'vorhanden').length,
        fehler: rows.filter((x) => x.status === 'fehler').length,
      };
      if (!b.commit) return res.json({ summary, rows });
      if (summary.fehler) throw badRequest('Bitte zuerst alle fehlerhaften Zeilen korrigieren. Es wurde nichts übernommen.');
      const now = new Date().toISOString();
      const created: { name: string; email: string; link: string }[] = [];
      db.transaction(() => {
        const teamId = (name: string | null) => {
          if (!name) return null;
          const t = db.prepare('SELECT id FROM teams WHERE name = ?').get(name) as { id: number } | undefined;
          return t?.id ?? Number(db.prepare('INSERT INTO teams (name, created_at) VALUES (?,?)').run(name, now).lastInsertRowid);
        };
        // 1. Personen anlegen (ohne Führungsperson), 2. Führungspersonen setzen
        for (const row of rows.filter((x) => x.status === 'neu')) {
          const id = Number(
            db
              .prepare('INSERT INTO users (email, name, role, team_id, career_level, password_hash, created_at) VALUES (?,?,?,?,?,?,?)')
              .run(row.email, row.name, row.role, teamId(row.team), row.level, NO_PASSWORD, now).lastInsertRowid,
          );
          const inv = createInvite(db, id, req.user!.id);
          created.push({ name: row.name, email: row.email, link: `${baseUrl(req)}/einladung/${inv.token}` });
        }
        for (const row of rows.filter((x) => x.status === 'neu' && x.managerEmail)) {
          const m = db.prepare('SELECT id FROM users WHERE email = ?').get(row.managerEmail) as { id: number };
          const u = db.prepare('SELECT id FROM users WHERE email = ?').get(row.email) as { id: number };
          if (downlineOf(db, u.id).includes(m.id)) throw badRequest(`Kreis in der Struktur bei ${row.email}. Es wurde nichts übernommen.`);
          db.prepare('UPDATE users SET manager_id = ? WHERE id = ?').run(m.id, u.id);
        }
        // Teamleitung setzen, wo ein Team noch keine Leitung hat: Führungsperson der meisten Mitglieder
        db.prepare(
          `UPDATE teams SET leader_id = (
             SELECT u.manager_id FROM users u WHERE u.team_id = teams.id AND u.manager_id IS NOT NULL
             GROUP BY u.manager_id ORDER BY COUNT(*) DESC LIMIT 1)
           WHERE leader_id IS NULL`,
        ).run();
      })();
      audit(db, req.user!.id, 'user', null, 'structure_import', { created: created.length });
      res.json({ summary, created });
    }),
  );

  return r;
}
