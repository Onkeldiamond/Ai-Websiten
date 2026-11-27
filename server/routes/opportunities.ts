import { Router } from 'express';
import { z } from 'zod';
import type { SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { badRequest, h, idParam, notFound, parse } from '../lib/http.js';
import { resolveAssignment, scopeSql } from '../scope.js';
import { opportunityCreate, opportunityUpdate, stageChangeSchema } from '../validation.js';
import { loadContactScoped, markContacted } from './contacts.js';

interface Stage {
  id: number;
  key: string;
  name: string;
  kind: 'open' | 'won' | 'lost';
  marks_application: number;
  active: number;
  sort_order: number;
}

export function loadOpportunityScoped(db: DB, user: SessionUser, id: number) {
  const s = scopeSql(user, 'o.owner_id', 'o.team_id');
  const row = db
    .prepare(
      `SELECT o.*, s.name AS stage_name, s.kind AS stage_kind, u.name AS owner_name,
              c.first_name || ' ' || c.last_name AS contact_name
       FROM opportunities o JOIN pipeline_stages s ON s.id = o.stage_id JOIN users u ON u.id = o.owner_id
       JOIN contacts c ON c.id = o.contact_id
       WHERE o.id = ? AND ${s.sql}`,
    )
    .get(id, ...s.params) as any;
  if (!row) throw notFound('Verkaufschance');
  return row;
}

/**
 * Phasenwechsel – die einzige Stelle, an der stage_id geändert wird.
 * Protokolliert immer Zeitpunkt, verantwortliche Person und optionalen Kommentar.
 */
export function changeStage(
  db: DB,
  user: SessionUser,
  oppId: number,
  input: z.infer<typeof stageChangeSchema>,
  at: Date = new Date(),
) {
  const opp = loadOpportunityScoped(db, user, oppId);
  const stage = db.prepare('SELECT * FROM pipeline_stages WHERE id = ?').get(input.stage_id) as Stage | undefined;
  if (!stage || !stage.active) throw badRequest('Diese Phase ist nicht verfügbar.');
  if (stage.id === opp.stage_id) throw badRequest('Die Verkaufschance befindet sich bereits in dieser Phase.');
  if (stage.kind === 'lost' && !input.lost_reason) {
    throw badRequest('Bitte einen Verlustgrund angeben.', { fields: { lost_reason: 'Pflichtfeld bei „Verloren“.' } });
  }
  const now = at.toISOString();
  const wonAt = stage.kind === 'won' ? now : null;
  const lostAt = stage.kind === 'lost' ? now : null;
  const lostReason = stage.kind === 'lost' ? input.lost_reason : null;
  const applicationAt = stage.marks_application ? (opp.application_submitted_at ?? now) : opp.application_submitted_at;

  db.transaction(() => {
    db.prepare(
      `UPDATE opportunities SET stage_id=?, stage_changed_at=?, won_at=?, lost_at=?, lost_reason=?, application_submitted_at=?,
         next_step=coalesce(?, next_step), next_step_due=coalesce(?, next_step_due), updated_at=? WHERE id=?`,
    ).run(stage.id, now, wonAt, lostAt, lostReason, applicationAt, input.next_step ?? null, input.next_step_due ?? null, now, oppId);
    db.prepare(
      'INSERT INTO stage_changes (opportunity_id, from_stage_id, to_stage_id, changed_by, changed_at, note) VALUES (?,?,?,?,?,?)',
    ).run(oppId, opp.stage_id, stage.id, user.id, now, input.note ?? (lostReason ? `Verlustgrund: ${lostReason}` : null));
    if (stage.key !== 'neu' && stage.kind !== 'lost') markContacted(db, opp.contact_id, now);
  })();
  return loadOpportunityScoped(db, user, oppId);
}

const listQuery = z.object({
  owner_id: z.coerce.number().int().optional(),
  team_id: z.coerce.number().int().optional(),
  q: z.string().trim().max(100).optional(),
  closed_days: z.coerce.number().int().min(0).max(3650).default(30),
});

export function opportunitiesRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const user = req.user!;
      const q = parse(listQuery, req.query);
      const s = scopeSql(user, 'o.owner_id', 'o.team_id');
      const where = [s.sql, 'c.archived_at IS NULL'];
      const params: unknown[] = [...s.params];
      // Abgeschlossene/verlorene nur der letzten X Tage, damit das Board übersichtlich bleibt
      const since = new Date(ctx.now().getTime() - q.closed_days * 86400000).toISOString();
      where.push(`(st.kind = 'open' OR o.stage_changed_at >= ?)`);
      params.push(since);
      if (q.owner_id) (where.push('o.owner_id = ?'), params.push(q.owner_id));
      if (q.team_id) (where.push('o.team_id = ?'), params.push(q.team_id));
      if (q.q) {
        where.push(`(lower(o.title) LIKE ? OR lower(c.first_name || ' ' || c.last_name) LIKE ?)`);
        params.push(`%${q.q.toLowerCase()}%`, `%${q.q.toLowerCase()}%`);
      }
      const rows = db
        .prepare(
          `SELECT o.id, o.title, o.product, o.stage_id, o.owner_id, o.team_id, o.next_step, o.next_step_due, o.monthly_rate_cents,
                  o.stage_changed_at, o.application_submitted_at, o.won_at, o.lost_at, o.lost_reason, o.contact_id,
                  c.first_name || ' ' || c.last_name AS contact_name, u.name AS owner_name, st.kind AS stage_kind
           FROM opportunities o JOIN contacts c ON c.id = o.contact_id JOIN users u ON u.id = o.owner_id
           JOIN pipeline_stages st ON st.id = o.stage_id
           WHERE ${where.join(' AND ')} ORDER BY o.stage_changed_at DESC`,
        )
        .all(...params);
      const stages = db.prepare('SELECT * FROM pipeline_stages WHERE active = 1 ORDER BY sort_order').all();
      res.json({ stages, rows, closed_days: q.closed_days });
    }),
  );

  r.post(
    '/',
    h((req, res) => {
      const user = req.user!;
      const b = parse(opportunityCreate, req.body);
      const contact = loadContactScoped(db, user, b.contact_id);
      const owner = b.owner_id ?? contact.owner_id;
      const { ownerId, teamId } = resolveAssignment(db, user, owner, owner === contact.owner_id ? contact.team_id : undefined);
      const stage = (
        b.stage_id
          ? db.prepare('SELECT * FROM pipeline_stages WHERE id = ? AND active = 1').get(b.stage_id)
          : db.prepare(`SELECT * FROM pipeline_stages WHERE active = 1 AND kind = 'open' ORDER BY sort_order LIMIT 1`).get()
      ) as Stage | undefined;
      if (!stage) throw badRequest('Diese Phase ist nicht verfügbar.');
      if (stage.kind !== 'open') throw badRequest('Neue Verkaufschancen starten in einer offenen Phase.');
      const now = new Date().toISOString();
      const id = db.transaction(() => {
        const info = db
          .prepare(
            `INSERT INTO opportunities (contact_id, title, product, stage_id, owner_id, team_id, next_step, next_step_due,
               monthly_rate_cents, application_submitted_at, stage_changed_at, created_by, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .run(contact.id, b.title, b.product ?? null, stage.id, ownerId, teamId, b.next_step ?? null, b.next_step_due ?? null,
            b.monthly_rate_eur ?? null, stage.marks_application ? now : null, now, user.id, now, now);
        const oppId = Number(info.lastInsertRowid);
        db.prepare('INSERT INTO stage_changes (opportunity_id, from_stage_id, to_stage_id, changed_by, changed_at, note) VALUES (?,?,?,?,?,?)').run(
          oppId, null, stage.id, user.id, now, 'Verkaufschance angelegt',
        );
        return oppId;
      })();
      audit(db, user.id, 'opportunity', id, 'create');
      res.status(201).json(loadOpportunityScoped(db, user, id));
    }),
  );

  r.get(
    '/:id',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const opportunity = loadOpportunityScoped(db, user, id);
      const history = db
        .prepare(
          `SELECT sc.*, fs.name AS from_name, ts.name AS to_name, u.name AS changed_by_name
           FROM stage_changes sc LEFT JOIN pipeline_stages fs ON fs.id = sc.from_stage_id
           JOIN pipeline_stages ts ON ts.id = sc.to_stage_id JOIN users u ON u.id = sc.changed_by
           WHERE sc.opportunity_id = ? ORDER BY sc.changed_at DESC, sc.id DESC`,
        )
        .all(id);
      res.json({ opportunity, history });
    }),
  );

  r.patch(
    '/:id',
    h((req, res) => {
      const user = req.user!;
      const id = idParam(req);
      const cur = loadOpportunityScoped(db, user, id);
      const b = parse(opportunityUpdate, req.body);
      let ownerId = cur.owner_id;
      let teamId = cur.team_id;
      if (b.owner_id && b.owner_id !== cur.owner_id) {
        const a = resolveAssignment(db, user, b.owner_id, undefined);
        ownerId = a.ownerId;
        teamId = a.teamId;
      }
      const pick = <K extends keyof typeof b>(k: K, curVal: unknown) => (b[k] === undefined ? curVal : b[k]);
      db.prepare(
        `UPDATE opportunities SET title=?, product=?, owner_id=?, team_id=?, next_step=?, next_step_due=?, monthly_rate_cents=?, updated_at=? WHERE id=?`,
      ).run(
        b.title ?? cur.title,
        pick('product', cur.product),
        ownerId,
        teamId,
        pick('next_step', cur.next_step),
        pick('next_step_due', cur.next_step_due),
        pick('monthly_rate_eur', cur.monthly_rate_cents),
        new Date().toISOString(),
        id,
      );
      audit(db, user.id, 'opportunity', id, 'update', b);
      res.json(loadOpportunityScoped(db, user, id));
    }),
  );

  r.post(
    '/:id/stage',
    h((req, res) => {
      const b = parse(stageChangeSchema, req.body);
      res.json(changeStage(db, req.user!, idParam(req), b));
    }),
  );

  return r;
}
