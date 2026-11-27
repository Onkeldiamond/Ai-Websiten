import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DB } from './db/connection.js';
import { HttpError } from './lib/http.js';

export type Role = 'admin' | 'teamleiter' | 'partner';
export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  team_id: number | null;
  manager_id: number | null;
  /** Teams, die diese Person leitet (Beschriftung/Filter, nicht für Rechte). */
  ledTeamIds: number[];
  /** Gesamte Unterstruktur (rekursiv über die zuständige Führungsperson), ohne die Person selbst. */
  downlineIds: number[];
}

/** Rekursive Unterstruktur einer Person (UNION verhindert Endlosschleifen). */
export function downlineOf(db: DB, userId: number): number[] {
  return (
    db
      .prepare(
        `WITH RECURSIVE d(id) AS (
           SELECT id FROM users WHERE manager_id = ?
           UNION SELECT u.id FROM users u JOIN d ON u.manager_id = d.id
         ) SELECT id FROM d`,
      )
      .all(userId) as { id: number }[]
  ).map((r) => r.id);
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export const SESSION_COOKIE = 'sc_session';
const SESSION_DAYS = 7;

// ---- Passwörter (scrypt aus node:crypto, keine Zusatzpakete) ----
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return ['scrypt', '16384', salt.toString('base64'), hash.toString('base64')].join('$');
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, n, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, actual);
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function createSession(db: DB, userId: number): { token: string; expires: Date } {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000);
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    sha256(token),
    userId,
    now.toISOString(),
    expires.toISOString(),
  );
  return { token, expires };
}

export function destroySession(db: DB, token: string) {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256(token));
}

export function loadUser(db: DB, userId: number): SessionUser | null {
  const u = db.prepare('SELECT id, name, email, role, team_id, manager_id FROM users WHERE id = ? AND active = 1').get(userId) as
    | Omit<SessionUser, 'ledTeamIds' | 'downlineIds'>
    | undefined;
  if (!u) return null;
  const led = (db.prepare('SELECT id FROM teams WHERE leader_id = ?').all(userId) as { id: number }[]).map((t) => t.id);
  return { ...u, ledTeamIds: led, downlineIds: downlineOf(db, userId) };
}

export function authMiddleware(db: DB) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      const s = db.prepare('SELECT user_id, expires_at FROM sessions WHERE id = ?').get(sha256(token)) as
        | { user_id: number; expires_at: string }
        | undefined;
      if (s && s.expires_at > new Date().toISOString()) req.user = loadUser(db, s.user_id) ?? undefined;
    }
    next();
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Bitte anmelden.'));
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Bitte anmelden.'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'Keine Berechtigung für diesen Bereich.'));
    next();
  };

/**
 * Einfacher CSRF-Schutz: Ändernde Anfragen müssen einen eigenen Header tragen.
 * Zusammen mit SameSite=Lax-Cookies können fremde Seiten keine Aktionen auslösen.
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'StrukturCockpit') return next(new HttpError(403, 'Ungültige Anfrage.'));
  next();
}

/** Login-Bremse gegen Durchprobieren (im Arbeitsspeicher, pro IP + E-Mail). */
const attempts = new Map<string, { n: number; until: number }>();
export function loginThrottle(key: string): void {
  const a = attempts.get(key);
  if (a && a.n >= 8 && a.until > Date.now())
    throw new HttpError(429, 'Zu viele Anmeldeversuche. Bitte in 15 Minuten erneut versuchen.');
}
export function loginFailed(key: string) {
  const a = attempts.get(key);
  attempts.set(key, { n: a && a.until > Date.now() ? a.n + 1 : 1, until: Date.now() + 15 * 60000 });
}
export function loginSucceeded(key: string) {
  attempts.delete(key);
}
