/** Termine, Aufgaben und Aktivitäten (Gesprächsnotizen, Anrufe, WhatsApp …). */
import { Router } from 'express';
import { z } from 'zod';
import type { SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { addDays, berlinDate } from '../lib/time.js';
import { badRequest, h, idParam, notFound, parse } from '../lib/http.js';
import { resolveAssignment, scopeSql } from '../scope.js';
import { activityCreate, appointmentCreate, appointmentUpdate, conversationSchema, taskCreate, taskUpdate } from '../validation.js';
import { loadContactScoped, markContacted } from './contacts.js';
import { changeStage, loadOpportunityScoped } from './opportunities.js';
import { canSeeUser } from '../scope.js';

// ---------------------------------------------------------------- Termine

function loadAppointmentScoped(db: DB, user: SessionUser, id: number) {
  const s = scopeSql(user, 'a.owner_id', 'a.team_id');
  const row = db
    .prepare(
      `SELECT a.*, u.name AS owner_name, c.first_name || ' ' || c.last_name AS contact_name
       FROM appointments a JOIN users u ON u.id = a.owner_id JOIN contacts c ON c.id = a.contact_id
       WHERE a.id = ? AND ${s.sql}`,
    )
    .get(id, ...s.params) as any;
  if (!row) throw notFound('Termin');
  return row;
}

/** Ein Termin gilt als bestätigt, sobald er „bestätigt“ oder direkt „wahrgenommen“ wurde. */
function confirmedAtFor(status: string, current: string | null, now: string) {
  if (current) return current;
  return status === 'bestaetigt' || status === 'wahrgenommen' ? now : null;
}

const apptList = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.string().optional(),
  owner_id: z.coerce.number().int().optional(),
  team_id: z.coerce.number().int().optional(),
  view: z.enum(['upcoming', 'past_open', 'all']).default('upcoming'),
});

export function appointmentsRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const user = req.user!;
      const q = parse(apptList, req.query);
      const s = scopeSql(user, 'a.owner_id', 'a.team_id');
      const where = [s.sql];
      const params: unknown[] = [...s.params];
      const nowIso = ctx.now().toISOString();
      if (q.view === 'upcoming') (where.push('a.starts_at >= ?'), params.push(nowIso));
      if (q.view === 'past_open') (where.push(`a.starts_at < ? AND a.status IN ('geplant','bestaetigt')`), params.push(nowIso));
      if (q.status) (where.push('a.status = ?'), params.push(q.status));
      if (q.owner_id) (where.push('a.owner_id = ?'), params.push(q.owner_id));
      if (q.team_id) (where.push('a.team_id = ?'), params.push(q.team_id));
      const order = q.view === 'upcoming' ? 'ASC' : 'DESC';
      const rows = db
        .prepare(
          `SELECT a.*, u.name AS owner_name, c.first_name || ' ' || c.last_name AS contact_name
           FROM appointments a JOIN users u ON u.id = a.owner_id JOIN contacts c ON c.id = a.contact_id
           WHERE ${where.join(' AND ')} ORDER BY a.starts_at ${order} LIMIT 300`,
        )
        .all(...params);
      res.json({ rows });
    }),
  );

  r.post(
    '/',
    h((req, res) => {
      const user = req.user!;
      const b = parse(appointmentCreate, req.body);
      const contact = loadContactScoped(db, user, b.contact_id);
      if (b.opportunity_id) {
        const o = loadOpportunityScoped(db, user, b.opportunity_id);
        if (o.contact_id !== contact.id) throw badRequest('Die Verkaufschance gehört zu einem anderen Kontakt.');
      }
      const owner = b.owner_id ?? contact.owner_id;
      const { ownerId, teamId } = resolveAssignment(db, user, owner, owner === contact.owner_id ? contact.team_id : undefined);
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO appointments (contact_id, opportunity_id, owner_id, team_id, title, kind, channel, starts_at, duration_min,
             status, confirmed_at, status_changed_at, notes, created_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(contact.id, b.opportunity_id ?? null, ownerId, teamId, b.title, b.kind, b.channel, b.starts_at, b.duration_min,
          b.status, confirmedAtFor(b.status, null, now), now, b.notes ?? null, user.id, now, now);
      const id = Number(info.lastInsertRowid);
      audit(db, user.id, 'appointment', id, 'create', { status: b.status });
      res.status(201).json(loadAppointmentScoped(db, user, id));
    }),
  );

  r.patch(
    '/:id',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const cur = loadAppointmentScoped(db, user, id);
      const b = parse(appointmentUpdate, req.body);
      let ownerId = cur.owner_id;
      let teamId = cur.team_id;
      if (b.owner_id && b.owner_id !== cur.owner_id) {
        const a = resolveAssignment(db, user, b.owner_id, undefined);
        ownerId = a.ownerId;
        teamId = a.teamId;
      }
      if (b.opportunity_id) {
        const o = loadOpportunityScoped(db, user, b.opportunity_id);
        if (o.contact_id !== cur.contact_id) throw badRequest('Die Verkaufschance gehört zu einem anderen Kontakt.');
      }
      const now = new Date().toISOString();
      const status = b.status ?? cur.status;
      const statusChanged = status !== cur.status;
      db.prepare(
        `UPDATE appointments SET opportunity_id=?, owner_id=?, team_id=?, title=?, kind=?, channel=?, starts_at=?, duration_min=?,
           status=?, confirmed_at=?, status_changed_at=?, notes=?, updated_at=? WHERE id=?`,
      ).run(
        b.opportunity_id === undefined ? cur.opportunity_id : b.opportunity_id,
        ownerId,
        teamId,
        b.title ?? cur.title,
        b.kind ?? cur.kind,
        b.channel ?? cur.channel,
        b.starts_at ?? cur.starts_at,
        b.duration_min ?? cur.duration_min,
        status,
        confirmedAtFor(status, cur.confirmed_at, now),
        statusChanged ? now : cur.status_changed_at,
        b.notes === undefined ? cur.notes : b.notes,
        now,
        id,
      );
      audit(db, user.id, 'appointment', id, statusChanged ? 'status' : 'update', statusChanged ? { from: cur.status, to: status } : b);
      res.json(loadAppointmentScoped(db, user, id));
    }),
  );

  return r;
}

// ---------------------------------------------------------------- Aufgaben

function loadTaskScoped(db: DB, user: SessionUser, id: number) {
  const s = scopeSql(user, 't.assignee_id', 't.team_id');
  const row = db
    .prepare(
      `SELECT t.*, u.name AS assignee_name, c.first_name || ' ' || c.last_name AS contact_name
       FROM tasks t JOIN users u ON u.id = t.assignee_id LEFT JOIN contacts c ON c.id = t.contact_id
       WHERE t.id = ? AND ${s.sql}`,
    )
    .get(id, ...s.params) as any;
  if (!row) throw notFound('Aufgabe');
  return row;
}

const taskList = z.object({
  view: z.enum(['open', 'overdue', 'upcoming', 'done', 'all']).default('open'),
  assignee_id: z.coerce.number().int().optional(),
  team_id: z.coerce.number().int().optional(),
});

export function tasksRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const user = req.user!;
      const q = parse(taskList, req.query);
      const today = berlinDate(ctx.now());
      const s = scopeSql(user, 't.assignee_id', 't.team_id');
      const where = [s.sql];
      const params: unknown[] = [...s.params];
      if (q.view === 'open') where.push('t.completed_at IS NULL');
      if (q.view === 'overdue') (where.push('t.completed_at IS NULL AND t.due_date < ?'), params.push(today));
      if (q.view === 'upcoming')
        (where.push('t.completed_at IS NULL AND t.due_date >= ? AND t.due_date <= ?'), params.push(today, addDays(today, 7)));
      if (q.view === 'done') where.push('t.completed_at IS NOT NULL');
      if (q.assignee_id) (where.push('t.assignee_id = ?'), params.push(q.assignee_id));
      if (q.team_id) (where.push('t.team_id = ?'), params.push(q.team_id));
      const rows = db
        .prepare(
          `SELECT t.*, u.name AS assignee_name, c.first_name || ' ' || c.last_name AS contact_name, o.title AS opportunity_title,
                  ru.name AS related_name
           FROM tasks t JOIN users u ON u.id = t.assignee_id LEFT JOIN contacts c ON c.id = t.contact_id
           LEFT JOIN opportunities o ON o.id = t.opportunity_id LEFT JOIN users ru ON ru.id = t.related_user_id
           WHERE ${where.join(' AND ')}
           ORDER BY ${q.view === 'done' ? 't.completed_at DESC' : 't.due_date ASC, t.id ASC'} LIMIT 500`,
        )
        .all(...params);
      res.json({ rows, today });
    }),
  );

  r.post(
    '/',
    h((req, res) => {
      const user = req.user!;
      const b = parse(taskCreate, req.body);
      let contactId = b.contact_id ?? null;
      let teamFromContact: number | null | undefined;
      let contactOwner: number | undefined;
      if (b.opportunity_id) {
        const o = loadOpportunityScoped(db, user, b.opportunity_id);
        if (contactId && contactId !== o.contact_id) throw badRequest('Die Verkaufschance gehört zu einem anderen Kontakt.');
        contactId = o.contact_id;
      }
      if (contactId) {
        const c = loadContactScoped(db, user, contactId);
        teamFromContact = c.team_id;
        contactOwner = c.owner_id;
      }
      const assignee = b.assignee_id ?? contactOwner ?? user.id;
      const isMentor = (pid: number) => !!db.prepare('SELECT 1 FROM onboarding_plans WHERE user_id = ? AND mentor_id = ?').get(pid, user.id);
      if (b.related_user_id && !canSeeUser(user, b.related_user_id) && !isMentor(b.related_user_id))
        throw badRequest('Führungsaufgaben sind nur für Personen Ihres Bereichs möglich.');
      // Mentoren dürfen ihren Mentees Aufgaben zuweisen, auch außerhalb der eigenen Unterstruktur
      const { ownerId, teamId } =
        b.related_user_id && assignee === b.related_user_id && isMentor(assignee)
          ? { ownerId: assignee, teamId: (db.prepare('SELECT team_id FROM users WHERE id = ?').get(assignee) as { team_id: number | null }).team_id }
          : resolveAssignment(db, user, assignee, assignee === contactOwner ? teamFromContact : undefined);
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO tasks (contact_id, opportunity_id, title, details, due_date, assignee_id, team_id, related_user_id, created_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(contactId, b.opportunity_id ?? null, b.title, b.details ?? null, b.due_date, ownerId, teamId, b.related_user_id ?? null, user.id, now, now);
      const id = Number(info.lastInsertRowid);
      audit(db, user.id, 'task', id, 'create');
      res.status(201).json(loadTaskScoped(db, user, id));
    }),
  );

  r.patch(
    '/:id',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const cur = loadTaskScoped(db, user, id);
      const b = parse(taskUpdate, req.body);
      let assignee = cur.assignee_id;
      let teamId = cur.team_id;
      if (b.assignee_id && b.assignee_id !== cur.assignee_id) {
        const a = resolveAssignment(db, user, b.assignee_id, undefined);
        assignee = a.ownerId;
        teamId = a.teamId;
      }
      db.prepare('UPDATE tasks SET title=?, details=?, due_date=?, assignee_id=?, team_id=?, updated_at=? WHERE id=?').run(
        b.title ?? cur.title,
        b.details === undefined ? cur.details : b.details,
        b.due_date ?? cur.due_date,
        assignee,
        teamId,
        new Date().toISOString(),
        id,
      );
      audit(db, user.id, 'task', id, 'update', b);
      res.json(loadTaskScoped(db, user, id));
    }),
  );

  r.post(
    '/:id/complete',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const cur = loadTaskScoped(db, user, id);
      if (!cur.completed_at) {
        const now = new Date().toISOString();
        db.prepare('UPDATE tasks SET completed_at=?, completed_by=?, updated_at=? WHERE id=?').run(now, user.id, now, id);
        audit(db, user.id, 'task', id, 'complete');
      }
      res.json(loadTaskScoped(db, user, id));
    }),
  );

  r.post(
    '/:id/reopen',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      loadTaskScoped(db, user, id);
      db.prepare('UPDATE tasks SET completed_at=NULL, completed_by=NULL, updated_at=? WHERE id=?').run(new Date().toISOString(), id);
      audit(db, user.id, 'task', id, 'reopen');
      res.json(loadTaskScoped(db, user, id));
    }),
  );

  return r;
}

// ---------------------------------------------------------------- Aktivitäten

export function activitiesRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.post(
    '/',
    h((req, res) => {
      const user = req.user!;
      const b = parse(activityCreate, req.body);
      loadContactScoped(db, user, b.contact_id);
      if (b.opportunity_id) {
        const o = loadOpportunityScoped(db, user, b.opportunity_id);
        if (o.contact_id !== b.contact_id) throw badRequest('Die Verkaufschance gehört zu einem anderen Kontakt.');
      }
      const now = new Date().toISOString();
      const info = db
        .prepare('INSERT INTO activities (contact_id, opportunity_id, type, body, occurred_at, user_id, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(b.contact_id, b.opportunity_id ?? null, b.type, b.body, b.occurred_at ?? now, user.id, now);
      if (b.type !== 'notiz') markContacted(db, b.contact_id, b.occurred_at ?? now);
      const row = db
        .prepare('SELECT a.*, u.name AS user_name FROM activities a JOIN users u ON u.id = a.user_id WHERE a.id = ?')
        .get(Number(info.lastInsertRowid));
      res.status(201).json(row);
    }),
  );

  /**
   * „Gespräch dokumentieren“ – ein Vorgang in einer Transaktion:
   * Gesprächsnotiz, Termin als wahrgenommen, Phase „Gespräch durchgeführt“, nächster Schritt, Follow-up-Aufgabe.
   */
  r.post(
    '/conversation',
    h((req, res) => {
      const user = req.user!;
      const b = parse(conversationSchema, req.body);
      const contact = loadContactScoped(db, user, b.contact_id);
      const at = b.occurred_at ?? new Date().toISOString();
      const now = new Date().toISOString();
      let opp: any = null;
      if (b.opportunity_id) {
        opp = loadOpportunityScoped(db, user, b.opportunity_id);
        if (opp.contact_id !== contact.id) throw badRequest('Die Verkaufschance gehört zu einem anderen Kontakt.');
      }
      if (b.appointment_id) {
        const a = loadAppointmentScoped(db, user, b.appointment_id);
        if (a.contact_id !== contact.id) throw badRequest('Der Termin gehört zu einem anderen Kontakt.');
      }
      const result = db.transaction(() => {
        const act = db
          .prepare('INSERT INTO activities (contact_id, opportunity_id, type, body, occurred_at, user_id, created_at) VALUES (?,?,?,?,?,?,?)')
          .run(contact.id, opp?.id ?? null, 'gespraech', b.summary, at, user.id, now);
        markContacted(db, contact.id, at);
        if (b.appointment_id)
          db.prepare(
            `UPDATE appointments SET status='wahrgenommen', confirmed_at=coalesce(confirmed_at, ?), status_changed_at=?, updated_at=? WHERE id=?`,
          ).run(now, now, now, b.appointment_id);
        let moved = false;
        if (opp && b.move_stage) {
          const target = db.prepare(`SELECT * FROM pipeline_stages WHERE key = 'gespraech' AND active = 1`).get() as any;
          const cur = db.prepare('SELECT sort_order, kind FROM pipeline_stages WHERE id = ?').get(opp.stage_id) as any;
          if (target && cur.kind === 'open' && cur.sort_order < target.sort_order) {
            changeStage(db, user, opp.id, { stage_id: target.id, note: 'Gespräch dokumentiert', next_step: b.next_step ?? undefined, next_step_due: b.next_step_due ?? undefined });
            moved = true;
          }
        }
        if (opp && !moved && (b.next_step || b.next_step_due))
          db.prepare('UPDATE opportunities SET next_step=coalesce(?, next_step), next_step_due=coalesce(?, next_step_due), updated_at=? WHERE id=?').run(
            b.next_step ?? null, b.next_step_due ?? null, now, opp.id,
          );
        let taskId: number | null = null;
        if (b.followup_title && b.followup_due)
          taskId = Number(
            db
              .prepare(`INSERT INTO tasks (contact_id, opportunity_id, title, due_date, assignee_id, team_id, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
              .run(contact.id, opp?.id ?? null, b.followup_title, b.followup_due, contact.owner_id, contact.team_id, user.id, now, now).lastInsertRowid,
          );
        return { activity_id: Number(act.lastInsertRowid), stage_moved: moved, task_id: taskId };
      })();
      audit(db, user.id, 'contact', contact.id, 'conversation', result);
      res.status(201).json(result);
    }),
  );
  return r;
}
