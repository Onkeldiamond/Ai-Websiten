/**
 * Vertriebsstruktur, Personen-Detail, beobachtbare Unterstützungshinweise und Reviews.
 * Hinweise beschreiben Sachverhalte („3 überfällige Follow-ups“), nie eine Bewertung der Person.
 */
import { Router } from 'express';
import { z } from 'zod';
import { CAREER_LEVELS } from '../../shared/enums.js';
import { downlineOf, type SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { badRequest, forbidden, h, idParam, notFound, parse } from '../lib/http.js';
import { berlinDate, makePeriod, type Period } from '../lib/time.js';
import { FUNNEL_KEYS, METRICS, RATES, countMetric, makeMetricContext, metricByKey, rateValue } from '../metrics.js';
import { canSeeUser, personScopeIds, visibleUserIdsOf } from '../scope.js';

const periodQ = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

export function defaultPeriod(ctx: AppContext, q: { from?: string; to?: string }): Period {
  const today = berlinDate(ctx.now());
  const to = q.to ?? today;
  const from = q.from ?? to.slice(0, 8) + '01'; // laufender Monat
  if (from > to) throw badRequest('Der Zeitraum ist ungültig: „Von“ liegt nach „Bis“.');
  return makePeriod(from, to);
}

/** Kennzahlen für einen Personenkreis – immer zusätzlich durch die Rechte des Betrachters begrenzt. */
export function valuesFor(ctx: AppContext, viewer: SessionUser, period: Period, personIds: number[], keys = FUNNEL_KEYS) {
  const m = makeMetricContext(period, ctx.now());
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = countMetric(ctx.db, metricByKey.get(k)!, viewer, m, { person_ids: personIds });
  return out;
}

export function allValuesFor(ctx: AppContext, viewer: SessionUser, period: Period, personIds: number[]) {
  const values = valuesFor(ctx, viewer, period, personIds, METRICS.map((m) => m.key));
  const rates: Record<string, ReturnType<typeof rateValue>> = {};
  for (const r of RATES) rates[r.key] = rateValue(values[r.numerator], values[r.denominator]);
  return { values, rates };
}

export interface Hint {
  text: string;
  tone: 'warn' | 'info';
  kind: string;
}

/** Beobachtbare Sachverhalte zu einer Person (Stand jetzt). */
export function hintsFor(ctx: AppContext, viewer: SessionUser, personId: number): Hint[] {
  const { db } = ctx;
  const now = ctx.now();
  const today = berlinDate(now);
  const m = makeMetricContext(makePeriod(today, today), now);
  const c = (key: string) => countMetric(db, metricByKey.get(key)!, viewer, m, { person_ids: [personId] });
  const hints: Hint[] = [];
  const overdue = c('tasks_overdue');
  if (overdue) hints.push({ kind: 'tasks_overdue', tone: 'warn', text: overdue === 1 ? 'Ein überfälliges Follow-up' : `${overdue} überfällige Follow-ups` });
  const nofu = c('opps_no_followup');
  if (nofu) hints.push({ kind: 'opps_no_followup', tone: 'warn', text: nofu === 1 ? 'Eine Verkaufschance ohne nächsten Schritt' : `${nofu} Verkaufschancen ohne nächsten Schritt` });
  const noResult = c('appts_open_result');
  if (noResult) hints.push({ kind: 'appts_open_result', tone: 'warn', text: noResult === 1 ? 'Ein vergangener Termin ohne Ergebnis' : `${noResult} vergangene Termine ohne Ergebnis` });
  const uncontacted = (
    db
      .prepare(
        `SELECT COUNT(*) n FROM contacts WHERE owner_id = ? AND archived_at IS NULL AND first_contacted_at IS NULL AND created_at < ?`,
      )
      .get(personId, new Date(now.getTime() - 2 * 86400000).toISOString()) as { n: number }
  ).n;
  if (uncontacted)
    hints.push({ kind: 'uncontacted', tone: 'warn', text: uncontacted === 1 ? 'Ein neuer Interessent seit über 2 Tagen ohne Erstkontakt' : `${uncontacted} neue Interessenten seit über 2 Tagen ohne Erstkontakt` });

  const plan = db.prepare('SELECT id FROM onboarding_plans WHERE user_id = ?').get(personId) as { id: number } | undefined;
  if (plan) {
    const waiting = (
      db
        .prepare(
          `SELECT COUNT(*) n FROM onboarding_items WHERE plan_id = ? AND kind = 'praxis' AND completed_at IS NOT NULL AND verified_at IS NULL
             AND (feedback_at IS NULL OR feedback_at < completed_at)`,
        )
        .get(plan.id) as { n: number }
    ).n;
    if (waiting) hints.push({ kind: 'feedback', tone: 'info', text: waiting === 1 ? 'Eine Praxisaufgabe wartet auf Mentorfeedback' : `${waiting} Praxisaufgaben warten auf Mentorfeedback` });
    const lateItems = (
      db.prepare(`SELECT COUNT(*) n FROM onboarding_items WHERE plan_id = ? AND completed_at IS NULL AND due_date < ?`).get(plan.id, today) as { n: number }
    ).n;
    if (lateItems) hints.push({ kind: 'onboarding_late', tone: 'warn', text: lateItems === 1 ? 'Ein Onboarding-Schritt überfällig' : `${lateItems} Onboarding-Schritte überfällig` });
  }
  const role = (db.prepare('SELECT role FROM users WHERE id = ?').get(personId) as { role: string } | undefined)?.role;
  if (role !== 'admin') {
    const upcoming = db.prepare(`SELECT 1 FROM reviews WHERE partner_id = ? AND status = 'geplant' AND scheduled_at >= ?`).get(personId, now.toISOString());
    if (!upcoming) {
      const last = db
        .prepare(`SELECT MAX(scheduled_at) t FROM reviews WHERE partner_id = ? AND status = 'durchgefuehrt'`)
        .get(personId) as { t: string | null };
      if (plan) hints.push({ kind: 'review', tone: 'info', text: 'Noch kein nächster Onboarding-Review vereinbart' });
      else if (!last.t || last.t < new Date(now.getTime() - 60 * 86400000).toISOString())
        hints.push({ kind: 'review', tone: 'info', text: last.t ? 'Seit über 60 Tagen kein Entwicklungsgespräch, keines geplant' : 'Noch kein Entwicklungsgespräch vereinbart' });
    }
  }
  return hints;
}

function onboardingSummary(db: DB, personId: number) {
  const plan = db
    .prepare(
      `SELECT p.*, m.name AS mentor_name, b.name AS buddy_name FROM onboarding_plans p
       LEFT JOIN users m ON m.id = p.mentor_id LEFT JOIN users b ON b.id = p.buddy_id WHERE p.user_id = ?`,
    )
    .get(personId) as any;
  if (!plan) return null;
  const s = db
    .prepare(
      `SELECT
         SUM(kind='lektion') AS lessons, SUM(kind='lektion' AND completed_at IS NOT NULL) AS lessons_done,
         SUM(kind='praxis') AS practice, SUM(kind='praxis' AND completed_at IS NOT NULL) AS practice_done,
         SUM(kind='praxis' AND verified_at IS NOT NULL) AS verified,
         SUM(kind='kontakt') AS contacts, SUM(kind='kontakt' AND completed_at IS NOT NULL) AS contacts_done
       FROM onboarding_items WHERE plan_id = ?`,
    )
    .get(plan.id) as Record<string, number>;
  return { plan_id: plan.id, start_date: plan.start_date, mentor_id: plan.mentor_id, mentor_name: plan.mentor_name, buddy_name: plan.buddy_name, ...s };
}

interface UserRow {
  id: number;
  name: string;
  role: string;
  career_level: string | null;
  manager_id: number | null;
  team_name: string | null;
  active: number;
}

export function structureRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  /** Strukturbaum ab der eigenen Position (Admin: ab der obersten Ebene). */
  r.get(
    '/',
    h((req, res) => {
      const viewer = req.user!;
      const period = defaultPeriod(ctx, parse(periodQ, req.query));
      const ids = visibleUserIdsOf(viewer);
      const rows = (
        ids === 'all'
          ? db.prepare(`SELECT u.id, u.name, u.role, u.career_level, u.manager_id, u.active, t.name AS team_name FROM users u LEFT JOIN teams t ON t.id = u.team_id WHERE u.active = 1`).all()
          : db
              .prepare(
                `SELECT u.id, u.name, u.role, u.career_level, u.manager_id, u.active, t.name AS team_name FROM users u LEFT JOIN teams t ON t.id = u.team_id
                 WHERE u.active = 1 AND u.id IN (${ids.map(() => '?').join(',')})`,
              )
              .all(...ids)
      ) as UserRow[];
      const visible = new Set(rows.map((x) => x.id));
      const nodes = rows.map((u) => {
        const direct = rows.filter((x) => x.manager_id === u.id).map((x) => x.id);
        const structure = downlineOf(db, u.id).filter((x) => visible.has(x));
        return {
          ...u,
          career_label: u.career_level ? CAREER_LEVELS[u.career_level as keyof typeof CAREER_LEVELS] : null,
          // Wurzel: oberste sichtbare Person
          parent_id: u.manager_id && visible.has(u.manager_id) ? u.manager_id : null,
          direct_count: direct.length,
          structure_count: structure.length,
          own: valuesFor(ctx, viewer, period, [u.id]),
          total: valuesFor(ctx, viewer, period, [u.id, ...structure]),
          hints: hintsFor(ctx, viewer, u.id),
          onboarding: onboardingSummary(db, u.id),
        };
      });
      res.json({ period: { from: period.from, to: period.to }, nodes, funnel: FUNNEL_KEYS });
    }),
  );

  /** Personen-Detail */
  r.get(
    '/people/:id',
    h((req, res) => {
      const viewer = req.user!;
      const id = idParam(req);
      const isMentor = !!db.prepare('SELECT 1 FROM onboarding_plans WHERE user_id = ? AND (mentor_id = ? OR buddy_id = ?)').get(id, viewer.id, viewer.id);
      if (!canSeeUser(viewer, id) && !isMentor) throw notFound('Person');
      const period = defaultPeriod(ctx, parse(periodQ, req.query));
      const u = db
        .prepare(
          `SELECT u.id, u.name, u.email, u.role, u.career_level, u.manager_id, u.team_id, u.created_at, t.name AS team_name, m.name AS manager_name
           FROM users u LEFT JOIN teams t ON t.id = u.team_id LEFT JOIN users m ON m.id = u.manager_id WHERE u.id = ?`,
        )
        .get(id) as any;
      if (!u) throw notFound('Person');
      const direct = db
        .prepare(`SELECT id, name, role, career_level FROM users WHERE manager_id = ? AND active = 1 ORDER BY name`)
        .all(id) as any[];
      const structureIds = downlineOf(db, id);
      const teamIds = personScopeIds(db, id, 'team');
      const fullView = canSeeUser(viewer, id);
      const perf = fullView
        ? {
            own: allValuesFor(ctx, viewer, period, [id]),
            team: allValuesFor(ctx, viewer, period, teamIds),
            structure: allValuesFor(ctx, viewer, period, [id, ...structureIds]),
          }
        : null;
      const tasks = db
        .prepare(
          `SELECT t.*, a.name AS assignee_name, c.first_name || ' ' || c.last_name AS contact_name, ru.name AS related_name
           FROM tasks t JOIN users a ON a.id = t.assignee_id LEFT JOIN contacts c ON c.id = t.contact_id LEFT JOIN users ru ON ru.id = t.related_user_id
           WHERE t.completed_at IS NULL AND (t.assignee_id = ? OR t.related_user_id = ?) ORDER BY t.due_date LIMIT 50`,
        )
        .all(id, id)
        .filter((t: any) => canSeeUser(viewer, t.assignee_id) || t.related_user_id === id);
      const reviews = db
        .prepare(
          `SELECT r.*, l.name AS leader_name FROM reviews r JOIN users l ON l.id = r.leader_id WHERE r.partner_id = ? ORDER BY r.scheduled_at DESC LIMIT 20`,
        )
        .all(id);
      res.json({
        period: { from: period.from, to: period.to },
        person: { ...u, career_label: u.career_level ? CAREER_LEVELS[u.career_level as keyof typeof CAREER_LEVELS] : null },
        direct: direct.map((d) => ({ ...d, career_label: d.career_level ? CAREER_LEVELS[d.career_level as keyof typeof CAREER_LEVELS] : null })),
        structure_count: structureIds.length,
        performance: perf,
        hints: fullView ? hintsFor(ctx, viewer, id) : [],
        tasks,
        reviews,
        onboarding: onboardingSummary(db, id),
        funnel: FUNNEL_KEYS,
        can_manage: viewer.id !== id && (canSeeUser(viewer, id) || isMentor),
      });
    }),
  );

  return r;
}

// ---------------------------------------------------------------- Reviews

const reviewCreate = z.object({
  partner_id: z.coerce.number().int().positive(),
  kind: z.enum(['onboarding', 'entwicklung']).default('entwicklung'),
  scheduled_at: z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Ungültiger Zeitpunkt.').transform((s) => new Date(s).toISOString()),
  agenda: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable().optional()),
});
const reviewUpdate = z.object({
  status: z.enum(['geplant', 'durchgefuehrt', 'abgesagt']).optional(),
  scheduled_at: reviewCreate.shape.scheduled_at.optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  next_steps: z.string().trim().max(2000).nullable().optional(),
});

function canManagePerson(db: DB, viewer: SessionUser, partnerId: number) {
  if (viewer.id === partnerId) return false;
  if (canSeeUser(viewer, partnerId)) return true;
  return !!db.prepare('SELECT 1 FROM onboarding_plans WHERE user_id = ? AND mentor_id = ?').get(partnerId, viewer.id);
}

export function reviewsRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  /** Reviews, die ich führe oder die mich betreffen (plus Unterstruktur bei Führungskräften). */
  r.get(
    '/',
    h((req, res) => {
      const viewer = req.user!;
      const ids = visibleUserIdsOf(viewer);
      const scope = ids === 'all' ? '1=1' : `(r.partner_id IN (${ids.map(() => '?').join(',')}) OR r.leader_id = ?)`;
      const params = ids === 'all' ? [] : [...ids, viewer.id];
      const rows = db
        .prepare(
          `SELECT r.*, p.name AS partner_name, l.name AS leader_name FROM reviews r JOIN users p ON p.id = r.partner_id JOIN users l ON l.id = r.leader_id
           WHERE ${scope} ORDER BY r.scheduled_at ASC`,
        )
        .all(...params);
      res.json({ rows });
    }),
  );

  r.post(
    '/',
    h((req, res) => {
      const viewer = req.user!;
      const b = parse(reviewCreate, req.body);
      if (!canManagePerson(db, viewer, b.partner_id)) throw forbidden('Reviews vereinbaren Führungskräfte oder Mentoren für Personen ihres Bereichs.');
      const now = new Date().toISOString();
      const info = db
        .prepare('INSERT INTO reviews (partner_id, leader_id, kind, scheduled_at, agenda, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(b.partner_id, viewer.id, b.kind, b.scheduled_at, b.agenda ?? null, viewer.id, now);
      audit(db, viewer.id, 'review', Number(info.lastInsertRowid), 'create', { partner_id: b.partner_id });
      res.status(201).json(db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(info.lastInsertRowid)));
    }),
  );

  r.patch(
    '/:id',
    h((req, res) => {
      const viewer = req.user!;
      const id = idParam(req);
      const cur = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id) as any;
      if (!cur || !(cur.leader_id === viewer.id || canManagePerson(db, viewer, cur.partner_id))) throw notFound('Review');
      const b = parse(reviewUpdate, req.body);
      const status = b.status ?? cur.status;
      db.prepare('UPDATE reviews SET status=?, scheduled_at=?, notes=?, next_steps=?, completed_at=? WHERE id=?').run(
        status,
        b.scheduled_at ?? cur.scheduled_at,
        b.notes === undefined ? cur.notes : b.notes,
        b.next_steps === undefined ? cur.next_steps : b.next_steps,
        status === 'durchgefuehrt' ? (cur.completed_at ?? new Date().toISOString()) : null,
        id,
      );
      audit(db, viewer.id, 'review', id, 'update', { status });
      res.json(db.prepare('SELECT * FROM reviews WHERE id = ?').get(id));
    }),
  );

  return r;
}


