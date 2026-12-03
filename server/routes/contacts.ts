import { Router } from 'express';
import type { SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { CONTACT_SOURCES, ARCHIVE_REASONS } from '../../shared/enums.js';
import { audit } from '../lib/audit.js';
import { toCsv } from '../lib/csv.js';
import { HttpError, h, idParam, notFound, parse } from '../lib/http.js';
import { normalizeEmail, normalizePhone } from '../lib/normalize.js';
import { resolveAssignment, scopeSql } from '../scope.js';
import { archiveSchema, contactCreate, contactUpdate } from '../validation.js';
import { z } from 'zod';

export interface DuplicateResult {
  visible: { id: number; name: string; email: string | null; phone: string | null; owner_name: string; match: 'email' | 'phone'; archived: boolean }[];
  hiddenCount: number;
}

/**
 * Dublettenprüfung: gleiche normalisierte E-Mail (starker Hinweis) oder
 * gleiche normalisierte Telefonnummer (schwacher Hinweis).
 * Fremde Datensätze werden nur gezählt, nie mit Details ausgegeben.
 */
export function findDuplicates(
  db: DB,
  user: SessionUser,
  emailNorm: string | null,
  phoneNorm: string | null,
  excludeId?: number,
): DuplicateResult {
  if (!emailNorm && !phoneNorm) return { visible: [], hiddenCount: 0 };
  const rows = db
    .prepare(
      `SELECT c.id, c.first_name, c.last_name, c.email, c.phone, c.email_normalized, c.owner_id, c.team_id, c.archived_at, u.name AS owner_name
       FROM contacts c JOIN users u ON u.id = c.owner_id
       WHERE c.id != ? AND ((? IS NOT NULL AND c.email_normalized = ?) OR (? IS NOT NULL AND c.phone_normalized = ?))`,
    )
    .all(excludeId ?? 0, emailNorm, emailNorm, phoneNorm, phoneNorm) as any[];
  const scope = scopeSql(user, 'owner_id', 'team_id');
  const visibleIds = new Set(
    rows.length
      ? (
          db
            .prepare(`SELECT id FROM contacts WHERE id IN (${rows.map(() => '?').join(',')}) AND ${scope.sql}`)
            .all(...rows.map((r) => r.id), ...scope.params) as { id: number }[]
        ).map((r) => r.id)
      : [],
  );
  const result: DuplicateResult = { visible: [], hiddenCount: 0 };
  for (const r of rows) {
    if (!visibleIds.has(r.id)) {
      result.hiddenCount++;
      continue;
    }
    result.visible.push({
      id: r.id,
      name: `${r.first_name} ${r.last_name}`.trim(),
      email: r.email,
      phone: r.phone,
      owner_name: r.owner_name,
      match: emailNorm && r.email_normalized === emailNorm ? 'email' : 'phone',
      archived: !!r.archived_at,
    });
  }
  return result;
}

/** Erstkontakt einmalig festhalten (Grundlage für „Kontaktierte Interessenten“). */
export function markContacted(db: DB, contactId: number, at: string) {
  db.prepare('UPDATE contacts SET first_contacted_at = ? WHERE id = ? AND (first_contacted_at IS NULL OR first_contacted_at > ?)').run(at, contactId, at);
}

export function loadContactScoped(db: DB, user: SessionUser, id: number) {
  const s = scopeSql(user, 'c.owner_id', 'c.team_id');
  const row = db
    .prepare(
      `SELECT c.*, u.name AS owner_name, t.name AS team_name, cb.name AS created_by_name
       FROM contacts c JOIN users u ON u.id = c.owner_id LEFT JOIN teams t ON t.id = c.team_id
       LEFT JOIN users cb ON cb.id = c.created_by
       WHERE c.id = ? AND ${s.sql}`,
    )
    .get(id, ...s.params) as any;
  if (!row) throw notFound('Kontakt');
  return row;
}

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  owner_id: z.coerce.number().int().optional(),
  team_id: z.coerce.number().int().optional(),
  source: z.string().optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  origin: z.enum(['webinar', 'produkt', 'recruiting', 'other']).optional(),
  webinar_id: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

function buildListWhere(user: SessionUser, q: z.infer<typeof listQuery>) {
  const s = scopeSql(user, 'c.owner_id', 'c.team_id');
  const where = [s.sql];
  const params: unknown[] = [...s.params];
  if (q.status === 'active') where.push('c.archived_at IS NULL');
  if (q.status === 'archived') where.push('c.archived_at IS NOT NULL');
  if (q.owner_id) (where.push('c.owner_id = ?'), params.push(q.owner_id));
  if (q.team_id) (where.push('c.team_id = ?'), params.push(q.team_id));
  if (q.source) (where.push('c.source = ?'), params.push(q.source));
  if (q.origin === 'webinar') where.push('c.origin_webinar_id IS NOT NULL');
  if (q.origin === 'other') where.push('c.origin_webinar_id IS NULL');
  if (q.origin === 'produkt' || q.origin === 'recruiting') (where.push('c.origin_webinar_id IN (SELECT id FROM webinars WHERE kind = ?)'), params.push(q.origin));
  if (q.webinar_id) (where.push('c.id IN (SELECT contact_id FROM webinar_registrations WHERE webinar_id = ?)'), params.push(q.webinar_id));
  if (q.q) {
    const like = `%${q.q.toLowerCase()}%`;
    where.push(
      `(lower(c.first_name || ' ' || c.last_name) LIKE ? OR c.email_normalized LIKE ? OR c.phone LIKE ? OR lower(coalesce(c.group_code,'')) LIKE ? OR lower(coalesce(c.inviter_name,'')) LIKE ?)`,
    );
    params.push(like, like, `%${q.q}%`, like, like);
  }
  return { sql: where.join(' AND '), params };
}

export function contactsRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const q = parse(listQuery, req.query);
      const w = buildListWhere(req.user!, q);
      const total = (db.prepare(`SELECT COUNT(*) n FROM contacts c WHERE ${w.sql}`).get(...w.params) as { n: number }).n;
      const rows = db
        .prepare(
          `SELECT c.id, c.first_name, c.last_name, c.email, c.phone, c.source, c.owner_id, c.team_id, c.group_code,
                  c.inviter_name, c.webinar_origin, c.created_at, c.archived_at, c.recruiting_status,
                  (SELECT w.title || '|' || w.kind FROM webinars w WHERE w.id = c.origin_webinar_id) AS origin_webinar,
                  u.name AS owner_name, t.name AS team_name,
                  (SELECT COUNT(*) FROM opportunities o JOIN pipeline_stages s ON s.id = o.stage_id
                     WHERE o.contact_id = c.id AND s.kind = 'open') AS open_opportunities,
                  (SELECT MIN(due_date) FROM tasks k WHERE k.contact_id = c.id AND k.completed_at IS NULL) AS next_task_due,
                  (SELECT s.name FROM opportunities o JOIN pipeline_stages s ON s.id = o.stage_id
                     WHERE o.contact_id = c.id ORDER BY (s.kind = 'open') DESC, o.stage_changed_at DESC LIMIT 1) AS status_stage,
                  (SELECT COUNT(*) FROM contacts d WHERE d.id != c.id AND c.email_normalized IS NOT NULL
                     AND d.email_normalized = c.email_normalized) AS duplicate_count
           FROM contacts c JOIN users u ON u.id = c.owner_id LEFT JOIN teams t ON t.id = c.team_id
           WHERE ${w.sql}
           ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
        )
        .all(...w.params, q.limit, q.offset);
      res.json({ total, rows });
    }),
  );

  r.get(
    '/export.csv',
    h((req, res) => {
      const q = parse(listQuery, { ...req.query, limit: 500 });
      const w = buildListWhere(req.user!, q);
      const rows = db
        .prepare(
          `SELECT c.*, u.name AS owner_name, t.name AS team_name FROM contacts c
           JOIN users u ON u.id = c.owner_id LEFT JOIN teams t ON t.id = c.team_id WHERE ${w.sql} ORDER BY c.id`,
        )
        .all(...w.params) as any[];
      const csv = toCsv(
        ['ID', 'Vorname', 'Nachname', 'E-Mail', 'Telefon', 'Quelle', 'Betreuung', 'Team', 'Einladender', 'Gruppencode', 'Webinar-Herkunft', 'Angelegt am', 'Archiviert am'],
        rows.map((c) => [
          c.id, c.first_name, c.last_name, c.email, c.phone,
          CONTACT_SOURCES[c.source as keyof typeof CONTACT_SOURCES] ?? c.source,
          c.owner_name, c.team_name, c.inviter_name, c.group_code, c.webinar_origin, c.created_at, c.archived_at,
        ]),
      );
      audit(db, req.user!.id, 'contact', null, 'export', { count: rows.length });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="kontakte-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send(csv);
    }),
  );

  r.post(
    '/duplicate-check',
    h((req, res) => {
      const b = parse(z.object({ email: z.string().optional(), phone: z.string().optional(), exclude_id: z.coerce.number().optional() }), req.body);
      res.json(findDuplicates(db, req.user!, normalizeEmail(b.email), normalizePhone(b.phone), b.exclude_id));
    }),
  );

  r.post(
    '/',
    h((req, res) => {
      const user = req.user!;
      const b = parse(contactCreate, req.body);
      const { ownerId, teamId } = resolveAssignment(db, user, b.owner_id, b.team_id);
      const emailN = normalizeEmail(b.email);
      const phoneN = normalizePhone(b.phone);
      const dups = findDuplicates(db, user, emailN, phoneN);
      const emailDup = dups.visible.some((d) => d.match === 'email') || dups.hiddenCount > 0;
      if ((dups.visible.length || dups.hiddenCount) && !b.confirm_duplicate) {
        throw new HttpError(409, emailDup ? 'Mögliche Dublette: Diese Kontaktdaten sind bereits erfasst.' : 'Mögliche Dublette gefunden.', dups);
      }
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO contacts (first_name, last_name, email, email_normalized, phone, phone_normalized, source, owner_id, team_id,
             inviter_name, group_code, webinar_origin, created_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(b.first_name, b.last_name, b.email ?? null, emailN, b.phone ?? null, phoneN, b.source, ownerId, teamId,
          b.inviter_name ?? null, b.group_code ?? null, b.webinar_origin ?? null, user.id, now, now);
      const id = Number(info.lastInsertRowid);
      audit(db, user.id, 'contact', id, 'create', dups.visible.length || dups.hiddenCount ? { duplicate_confirmed: true } : undefined);
      res.status(201).json(loadContactScoped(db, user, id));
    }),
  );

  r.get(
    '/:id',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const contact = loadContactScoped(db, user, id);
      const so = scopeSql(user, 'o.owner_id', 'o.team_id');
      const opportunities = db
        .prepare(
          `SELECT o.*, s.name AS stage_name, s.kind AS stage_kind, u.name AS owner_name FROM opportunities o
           JOIN pipeline_stages s ON s.id = o.stage_id JOIN users u ON u.id = o.owner_id
           WHERE o.contact_id = ? AND ${so.sql} ORDER BY o.created_at DESC`,
        )
        .all(id, ...so.params) as any[];
      const sa = scopeSql(user, 'a.owner_id', 'a.team_id');
      const appointments = db
        .prepare(
          `SELECT a.*, u.name AS owner_name FROM appointments a JOIN users u ON u.id = a.owner_id
           WHERE a.contact_id = ? AND ${sa.sql} ORDER BY a.starts_at DESC`,
        )
        .all(id, ...sa.params);
      const st = scopeSql(user, 't.assignee_id', 't.team_id');
      const tasks = db
        .prepare(
          `SELECT t.*, u.name AS assignee_name FROM tasks t JOIN users u ON u.id = t.assignee_id
           WHERE t.contact_id = ? AND ${st.sql} ORDER BY t.completed_at IS NOT NULL, t.due_date`,
        )
        .all(id, ...st.params);
      const activities = db
        .prepare(
          `SELECT a.*, u.name AS user_name FROM activities a JOIN users u ON u.id = a.user_id
           WHERE a.contact_id = ? ORDER BY a.occurred_at DESC, a.id DESC`,
        )
        .all(id);
      const oppIds = opportunities.map((o) => o.id);
      const stageHistory = oppIds.length
        ? db
            .prepare(
              `SELECT sc.*, fs.name AS from_name, ts.name AS to_name, u.name AS changed_by_name, o.title AS opportunity_title
               FROM stage_changes sc JOIN opportunities o ON o.id = sc.opportunity_id
               LEFT JOIN pipeline_stages fs ON fs.id = sc.from_stage_id JOIN pipeline_stages ts ON ts.id = sc.to_stage_id
               JOIN users u ON u.id = sc.changed_by
               WHERE sc.opportunity_id IN (${oppIds.map(() => '?').join(',')}) ORDER BY sc.changed_at DESC, sc.id DESC`,
            )
            .all(...oppIds)
        : [];
      const duplicates = findDuplicates(db, user, contact.email_normalized, contact.phone_normalized, id);
      const inbound = db
        .prepare(`SELECT i.*, u.name AS assigned_name FROM inbound_requests i LEFT JOIN users u ON u.id = i.assigned_to WHERE i.contact_id = ? ORDER BY i.received_at DESC`)
        .all(id);
      const webinars = db
        .prepare(
          `SELECT r.*, w.title, w.kind, w.starts_at, (c.origin_webinar_id = w.id) AS is_origin
           FROM webinar_registrations r JOIN webinars w ON w.id = r.webinar_id JOIN contacts c ON c.id = r.contact_id
           WHERE r.contact_id = ? ORDER BY w.starts_at DESC`,
        )
        .all(id);
      const partnerUser = contact.partner_user_id
        ? db.prepare('SELECT id, name FROM users WHERE id = ?').get(contact.partner_user_id)
        : null;
      res.json({ contact, opportunities, appointments, tasks, activities, stageHistory, duplicates, inbound, webinars, partnerUser });
    }),
  );

  r.patch(
    '/:id',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const cur = loadContactScoped(db, user, id);
      const b = parse(contactUpdate, req.body);
      const ownerChanged = b.owner_id !== undefined && b.owner_id !== null && b.owner_id !== cur.owner_id;
      const teamChanged = b.team_id !== undefined && b.team_id !== cur.team_id;
      let ownerId = cur.owner_id as number;
      let teamId = cur.team_id as number | null;
      if (ownerChanged || teamChanged) {
        const a = resolveAssignment(db, user, b.owner_id ?? cur.owner_id, b.team_id === undefined ? (ownerChanged ? undefined : cur.team_id) : b.team_id);
        ownerId = a.ownerId;
        teamId = a.teamId;
      }
      const email = b.email === undefined ? cur.email : b.email;
      const phone = b.phone === undefined ? cur.phone : b.phone;
      const emailN = normalizeEmail(email);
      const phoneN = normalizePhone(phone);
      if ((emailN !== cur.email_normalized || phoneN !== cur.phone_normalized) && !b.confirm_duplicate) {
        const dups = findDuplicates(db, user, emailN !== cur.email_normalized ? emailN : null, phoneN !== cur.phone_normalized ? phoneN : null, id);
        if (dups.visible.length || dups.hiddenCount) throw new HttpError(409, 'Mögliche Dublette: Diese Kontaktdaten sind bereits erfasst.', dups);
      }
      const next = {
        first_name: b.first_name ?? cur.first_name,
        last_name: b.last_name ?? cur.last_name,
        source: b.source ?? cur.source,
        inviter_name: b.inviter_name === undefined ? cur.inviter_name : b.inviter_name,
        group_code: b.group_code === undefined ? cur.group_code : b.group_code,
        webinar_origin: b.webinar_origin === undefined ? cur.webinar_origin : b.webinar_origin,
      };
      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare(
          `UPDATE contacts SET first_name=?, last_name=?, email=?, email_normalized=?, phone=?, phone_normalized=?, source=?,
             owner_id=?, team_id=?, inviter_name=?, group_code=?, webinar_origin=?, updated_at=? WHERE id=?`,
        ).run(next.first_name, next.last_name, email, emailN, phone, phoneN, next.source, ownerId, teamId,
          next.inviter_name, next.group_code, next.webinar_origin, now, id);
        if (ownerId !== cur.owner_id || teamId !== cur.team_id) {
          // Offene Vorgänge wandern mit der Betreuung mit; Abgeschlossenes bleibt unverändert (Nachvollziehbarkeit).
          db.prepare(
            `UPDATE opportunities SET owner_id=?, team_id=?, updated_at=? WHERE contact_id=? AND stage_id IN (SELECT id FROM pipeline_stages WHERE kind='open')`,
          ).run(ownerId, teamId, now, id);
          db.prepare(`UPDATE tasks SET assignee_id=?, team_id=?, updated_at=? WHERE contact_id=? AND completed_at IS NULL`).run(ownerId, teamId, now, id);
          db.prepare(
            `UPDATE appointments SET owner_id=?, team_id=?, updated_at=? WHERE contact_id=? AND starts_at >= ? AND status IN ('geplant','bestaetigt')`,
          ).run(ownerId, teamId, now, id, now);
        }
        const changed: Record<string, unknown> = {};
        for (const k of ['first_name', 'last_name', 'source', 'inviter_name', 'group_code', 'webinar_origin'] as const)
          if (next[k] !== cur[k]) changed[k] = next[k];
        if (email !== cur.email) changed.email = email;
        if (phone !== cur.phone) changed.phone = phone;
        if (ownerId !== cur.owner_id) changed.owner_id = ownerId;
        if (teamId !== cur.team_id) changed.team_id = teamId;
        audit(db, user.id, 'contact', id, 'update', changed);
      })();
      res.json(loadContactScoped(db, user, id));
    }),
  );

  r.post(
    '/:id/archive',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      loadContactScoped(db, user, id);
      const b = parse(archiveSchema, req.body);
      db.prepare('UPDATE contacts SET archived_at=?, archived_by=?, archive_reason=?, updated_at=? WHERE id=?').run(
        new Date().toISOString(), user.id, b.reason, new Date().toISOString(), id,
      );
      audit(db, user.id, 'contact', id, 'archive', { reason: ARCHIVE_REASONS[b.reason] });
      res.json(loadContactScoped(db, user, id));
    }),
  );

  r.post(
    '/:id/unarchive',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      loadContactScoped(db, user, id);
      db.prepare('UPDATE contacts SET archived_at=NULL, archived_by=NULL, archive_reason=NULL, updated_at=? WHERE id=?').run(new Date().toISOString(), id);
      audit(db, user.id, 'contact', id, 'unarchive');
      res.json(loadContactScoped(db, user, id));
    }),
  );

  return r;
}

/** Übersicht möglicher Dubletten im sichtbaren Bereich (gleiche normalisierte E-Mail). */
export function duplicatesRouter(ctx: AppContext) {
  const r = Router();
  r.get(
    '/',
    h((req, res) => {
      const s = scopeSql(req.user!, 'c.owner_id', 'c.team_id');
      const rows = ctx.db
        .prepare(
          `SELECT c.id, c.first_name, c.last_name, c.email, c.phone, c.email_normalized, c.created_at, c.archived_at, u.name AS owner_name
           FROM contacts c JOIN users u ON u.id = c.owner_id
           WHERE ${s.sql} AND c.email_normalized IN (
             SELECT email_normalized FROM contacts WHERE email_normalized IS NOT NULL GROUP BY email_normalized HAVING COUNT(*) > 1)
           ORDER BY c.email_normalized, c.created_at`,
        )
        .all(...s.params) as any[];
      const groups = new Map<string, any[]>();
      for (const row of rows) groups.set(row.email_normalized, [...(groups.get(row.email_normalized) ?? []), row]);
      res.json({
        groups: [...groups.entries()].filter(([, c]) => c.length > 1).map(([email, contacts]) => ({ email, contacts })),
        rule: 'Gleiche E-Mail-Adresse nach Normalisierung (Leerzeichen entfernt, Kleinschreibung). Es wird nichts automatisch zusammengeführt.',
      });
    }),
  );
  return r;
}
