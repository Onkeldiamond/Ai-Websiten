/** Verwaltung: Benutzer, Teams, Pipeline-Phasen (nur Administratoren) und Metadaten. */
import { Router } from 'express';
import { downlineOf, requireRole } from '../auth.js';
import { NO_PASSWORD, baseUrl, createInvite } from './accounts.js';
import { hashPassword } from '../auth.js';
import type { AppContext } from '../context.js';
import { getMeta } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { HttpError, badRequest, h, idParam, notFound, parse } from '../lib/http.js';
import { normalizeEmail } from '../lib/normalize.js';
import { visibleTeamIds, visibleUserIds } from '../scope.js';
import { stageCreate, stageUpdate, teamSchema, userCreate, userUpdate } from '../validation.js';

export function metaRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.get(
    '/',
    h((req, res) => {
      const user = req.user!;
      const vu = visibleUserIds(db, user);
      const vt = visibleTeamIds(db, user);
      const users =
        vu === 'all'
          ? db.prepare('SELECT id, name, role, team_id, manager_id, career_level, active FROM users ORDER BY name').all()
          : db.prepare(`SELECT id, name, role, team_id, manager_id, career_level, active FROM users WHERE id IN (${vu.map(() => '?').join(',')}) ORDER BY name`).all(...vu);
      const teams =
        vt === 'all'
          ? db.prepare('SELECT id, name, leader_id FROM teams ORDER BY name').all()
          : vt.length
            ? db.prepare(`SELECT id, name, leader_id FROM teams WHERE id IN (${vt.map(() => '?').join(',')}) ORDER BY name`).all(...vt)
            : [];
      res.json({
        app: { name: ctx.config.appName, tagline: ctx.config.appTagline, mode: getMeta(db, 'mode') ?? 'unbekannt' },
        mentees: (db.prepare('SELECT user_id FROM onboarding_plans WHERE mentor_id = ?').all(user.id) as { user_id: number }[]).map((x) => x.user_id),
        hasPlan: !!db.prepare('SELECT 1 FROM onboarding_plans WHERE user_id = ?').get(user.id),
        user,
        users,
        teams,
        stages: db.prepare('SELECT * FROM pipeline_stages ORDER BY sort_order').all(),
      });
    }),
  );
  return r;
}

export function adminRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.use(requireRole('admin'));

  /** Führungsperson prüfen: existiert, aktiv, Führungsrolle, keine Zyklen in der Struktur. */
  const checkManager = (userId: number | null, managerId: number | null) => {
    if (!managerId) return;
    const m = db.prepare('SELECT role, active FROM users WHERE id = ?').get(managerId) as { role: string; active: number } | undefined;
    if (!m || !m.active) throw badRequest('Die gewählte Führungsperson ist nicht verfügbar.');
    if (m.role === 'partner') throw badRequest('Führungsperson muss die Rolle Teamleiter oder Administrator haben.');
    if (userId && (managerId === userId || downlineOf(db, userId).includes(managerId)))
      throw badRequest('Diese Zuordnung würde einen Kreis in der Struktur erzeugen.');
  };

  // ---- Benutzer
  r.get(
    '/users',
    h((_req, res) => {
      res.json({
        rows: db
          .prepare(
            `SELECT u.id, u.name, u.email, u.role, u.team_id, u.manager_id, u.career_level, u.active, u.created_at, t.name AS team_name,
               (u.password_hash = '${NO_PASSWORD}') AS invite_pending,
               (SELECT MAX(created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login,
               (SELECT name FROM users m WHERE m.id = u.manager_id) AS manager_name,
               (SELECT group_concat(name, ', ') FROM teams WHERE leader_id = u.id) AS leads
             FROM users u LEFT JOIN teams t ON t.id = u.team_id ORDER BY u.active DESC, u.name`,
          )
          .all(),
      });
    }),
  );
  r.post(
    '/users',
    h((req, res) => {
      const b = parse(userCreate, req.body);
      const email = normalizeEmail(b.email)!;
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
        throw new HttpError(409, 'Diese E-Mail-Adresse ist bereits als Zugang vergeben.', { fields: { email: 'Bereits vergeben.' } });
      if (b.team_id && !db.prepare('SELECT 1 FROM teams WHERE id = ?').get(b.team_id)) throw badRequest('Team nicht gefunden.');
      checkManager(null, b.manager_id ?? null);
      const info = db
        .prepare('INSERT INTO users (email, name, role, team_id, manager_id, career_level, password_hash, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(email, b.name, b.role, b.team_id ?? null, b.manager_id ?? null, b.career_level ?? null, b.password ? hashPassword(b.password) : NO_PASSWORD, new Date().toISOString());
      const id = Number(info.lastInsertRowid);
      audit(db, req.user!.id, 'user', id, 'create', { role: b.role });
      const invite = b.password ? null : createInvite(db, id, req.user!.id);
      res.status(201).json({ id, link: invite ? `${baseUrl(req)}/einladung/${invite.token}` : null, expires_at: invite?.expires_at ?? null });
    }),
  );
  r.patch(
    '/users/:id',
    h((req, res) => {
      const id = idParam(req);
      const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
      if (!cur) throw notFound('Benutzer');
      const b = parse(userUpdate, req.body);
      if (id === req.user!.id && (b.active === false || (b.role && b.role !== 'admin')))
        throw badRequest('Sie können sich nicht selbst deaktivieren oder Ihre Administratorrolle entfernen.');
      if (b.team_id && !db.prepare('SELECT 1 FROM teams WHERE id = ?').get(b.team_id)) throw badRequest('Team nicht gefunden.');
      const managerId = b.manager_id === undefined ? cur.manager_id : b.manager_id;
      if (managerId !== cur.manager_id) {
        checkManager(id, managerId);
        db.prepare('INSERT INTO structure_changes (user_id, old_manager_id, new_manager_id, changed_by, changed_at) VALUES (?,?,?,?,?)').run(
          id, cur.manager_id, managerId, req.user!.id, new Date().toISOString(),
        );
      }
      db.prepare('UPDATE users SET manager_id=?, career_level=? WHERE id=?').run(managerId, b.career_level === undefined ? cur.career_level : b.career_level, id);
      db.prepare('UPDATE users SET name=?, role=?, team_id=?, active=?, password_hash=? WHERE id=?').run(
        b.name ?? cur.name,
        b.role ?? cur.role,
        b.team_id === undefined ? cur.team_id : b.team_id,
        b.active === undefined ? cur.active : b.active ? 1 : 0,
        b.password ? hashPassword(b.password) : cur.password_hash,
        id,
      );
      if (b.active === false || b.password) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      const { password: _p, ...logged } = b;
      audit(db, req.user!.id, 'user', id, 'update', { ...logged, password_changed: !!b.password });
      res.json({ ok: true });
    }),
  );

  // ---- Teams
  r.get(
    '/teams',
    h((_req, res) => {
      res.json({
        rows: db
          .prepare(
            `SELECT t.*, u.name AS leader_name, (SELECT COUNT(*) FROM users m WHERE m.team_id = t.id AND m.active = 1) AS members
             FROM teams t LEFT JOIN users u ON u.id = t.leader_id ORDER BY t.name`,
          )
          .all(),
      });
    }),
  );
  const checkLeader = (leaderId: number | null | undefined) => {
    if (!leaderId) return;
    const u = db.prepare('SELECT role, active FROM users WHERE id = ?').get(leaderId) as { role: string; active: number } | undefined;
    if (!u || !u.active) throw badRequest('Teamleitung nicht gefunden.');
    if (u.role === 'partner') throw badRequest('Die Teamleitung muss die Rolle Teamleiter oder Administrator haben.');
  };
  r.post(
    '/teams',
    h((req, res) => {
      const b = parse(teamSchema, req.body);
      checkLeader(b.leader_id);
      if (db.prepare('SELECT 1 FROM teams WHERE name = ?').get(b.name)) throw badRequest('Ein Team mit diesem Namen existiert bereits.');
      const info = db.prepare('INSERT INTO teams (name, leader_id, created_at) VALUES (?,?,?)').run(b.name, b.leader_id ?? null, new Date().toISOString());
      audit(db, req.user!.id, 'team', Number(info.lastInsertRowid), 'create', b);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );
  r.patch(
    '/teams/:id',
    h((req, res) => {
      const id = idParam(req);
      if (!db.prepare('SELECT 1 FROM teams WHERE id = ?').get(id)) throw notFound('Team');
      const b = parse(teamSchema, req.body);
      checkLeader(b.leader_id);
      db.prepare('UPDATE teams SET name=?, leader_id=? WHERE id=?').run(b.name, b.leader_id ?? null, id);
      audit(db, req.user!.id, 'team', id, 'update', b);
      res.json({ ok: true });
    }),
  );

  // ---- Pipeline-Phasen (Name, Reihenfolge, aktiv; Art und Logik bleiben fest)
  r.patch(
    '/stages/:id',
    h((req, res) => {
      const id = idParam(req);
      const cur = db.prepare('SELECT * FROM pipeline_stages WHERE id = ?').get(id) as any;
      if (!cur) throw notFound('Phase');
      const b = parse(stageUpdate, req.body);
      if (b.active === false) {
        if (cur.kind !== 'open') throw badRequest('Die Phasen „Abgeschlossen“ und „Verloren“ sind fest und können nicht deaktiviert werden.');
        const used = (db.prepare('SELECT COUNT(*) n FROM opportunities WHERE stage_id = ?').get(id) as { n: number }).n;
        if (used) throw badRequest(`Diese Phase enthält noch ${used} Verkaufschance(n). Bitte zuerst verschieben.`);
      }
      db.prepare('UPDATE pipeline_stages SET name=?, sort_order=?, active=? WHERE id=?').run(
        b.name ?? cur.name,
        b.sort_order ?? cur.sort_order,
        b.active === undefined ? cur.active : b.active ? 1 : 0,
        id,
      );
      audit(db, req.user!.id, 'stage', id, 'update', b);
      res.json({ ok: true });
    }),
  );
  r.post(
    '/stages',
    h((req, res) => {
      const b = parse(stageCreate, req.body);
      const key = 'custom_' + Date.now().toString(36);
      const info = db.prepare(`INSERT INTO pipeline_stages (key, name, sort_order, kind) VALUES (?,?,?,'open')`).run(key, b.name, b.sort_order);
      audit(db, req.user!.id, 'stage', Number(info.lastInsertRowid), 'create', b);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );

  // ---- Protokoll
  r.get(
    '/audit',
    h((_req, res) => {
      res.json({
        rows: db
          .prepare(
            `SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 300`,
          )
          .all(),
      });
    }),
  );

  return r;
}
