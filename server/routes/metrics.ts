import { Router } from 'express';
import type { SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import { addDays, berlinDate, makePeriod, previousPeriod, type Period } from '../lib/time.js';
import { badRequest, h, notFound, parse } from '../lib/http.js';
import {
  METRICS,
  RATES,
  countMetric,
  makeMetricContext,
  metricByKey,
  metricRecords,
  rateValue,
  type MetricFilter,
} from '../metrics.js';
import { canSeeUser, personScopeIds, visibleUserIds } from '../scope.js';
import type { DB } from '../db/connection.js';
import { periodQuery } from '../validation.js';

function resolvePeriod(ctx: AppContext, q: { from?: string; to?: string }): Period {
  const today = berlinDate(ctx.now());
  const to = q.to ?? today;
  const from = q.from ?? to.slice(0, 8) + '01'; // Standard: laufender Monat
  if (from > to) throw badRequest('Der Zeitraum ist ungültig: „Von“ liegt nach „Bis“.');
  if (Date.parse(to) - Date.parse(from) > 3 * 366 * 86400000) throw badRequest('Bitte höchstens drei Jahre auswählen.');
  return makePeriod(from, to);
}

function computeAll(ctx: AppContext, user: SessionUser, period: Period, f: MetricFilter) {
  const m = makeMetricContext(period, ctx.now());
  const values: Record<string, number> = {};
  for (const def of METRICS) values[def.key] = countMetric(ctx.db, def, user, m, f);
  const rates: Record<string, ReturnType<typeof rateValue>> = {};
  for (const r of RATES) rates[r.key] = rateValue(values[r.numerator], values[r.denominator]);
  return { values, rates };
}

/** Personenkreis aus person_id + scope (eigene Leistung / Team / Unterstruktur). */
function personFilter(db: DB, user: SessionUser, q: { person_id?: number | null; scope?: 'own' | 'team' | 'structure' }) {
  if (!q.person_id && !q.scope) return null;
  const pid = q.person_id ?? user.id;
  if (!canSeeUser(user, pid)) throw notFound('Person');
  return personScopeIds(db, pid, q.scope ?? 'structure');
}

export function metricsRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/definitions',
    h((_req, res) => {
      res.json({
        metrics: METRICS.map(({ where: _w, ...d }) => d),
        rates: RATES,
      });
    }),
  );

  r.get(
    '/dashboard',
    h((req, res) => {
      const user = req.user!;
      const q = parse(periodQuery, req.query);
      const period = resolvePeriod(ctx, q);
      const prev = previousPeriod(period);
      const f = { team_id: q.team_id, owner_id: q.owner_id, person_ids: personFilter(db, user, q), origin: q.origin, origin_webinar_id: q.origin_webinar_id };
      const cur = computeAll(ctx, user, period, f);
      const before = computeAll(ctx, user, prev, f);
      res.json({
        period: { from: period.from, to: period.to },
        previous: { from: prev.from, to: prev.to },
        today: berlinDate(ctx.now()),
        metrics: METRICS.map(({ where: _w, ...d }) => ({
          ...d,
          value: cur.values[d.key],
          previous: d.kind === 'period' ? before.values[d.key] : null,
        })),
        rates: RATES.map((rd) => ({ ...rd, ...cur.rates[rd.key], previous: before.rates[rd.key] })),
      });
    }),
  );

  r.get(
    '/records/:key',
    h((req, res) => {
      const def = metricByKey.get(req.params.key);
      if (!def) throw notFound('Kennzahl');
      const q = parse(periodQuery, req.query);
      const period = resolvePeriod(ctx, q);
      const m = makeMetricContext(period, ctx.now());
      const rows = metricRecords(db, def, req.user!, m, { team_id: q.team_id, owner_id: q.owner_id, person_ids: personFilter(db, req.user!, q), origin: q.origin, origin_webinar_id: q.origin_webinar_id });
      const { where: _w, ...meta } = def;
      res.json({ metric: meta, period: { from: period.from, to: period.to }, rows });
    }),
  );

  /**
   * Teamübersicht: eine Zeile pro sichtbarer Person.
   * „Hinweise“ sind neutrale Signale für Unterstützungsbedarf – keine Bewertung.
   */
  r.get(
    '/team',
    h((req, res) => {
      const user = req.user!;
      const q = parse(periodQuery, req.query);
      const period = resolvePeriod(ctx, q);
      const visible = visibleUserIds(db, user);
      const where = ['u.active = 1'];
      const params: unknown[] = [];
      if (visible !== 'all') (where.push(`u.id IN (${visible.map(() => '?').join(',')})`), params.push(...visible));
      if (q.team_id) (where.push('u.team_id = ?'), params.push(q.team_id));
      const people = db
        .prepare(
          `SELECT u.id, u.name, u.role, u.team_id, t.name AS team_name FROM users u LEFT JOIN teams t ON t.id = u.team_id
           WHERE ${where.join(' AND ')} ORDER BY t.name, u.name`,
        )
        .all(...params) as { id: number; name: string; role: string; team_id: number | null; team_name: string | null }[];

      const rows = people.map((p) => {
        const { values, rates } = computeAll(ctx, user, period, { owner_id: p.id });
        const activities = (
          db
            .prepare('SELECT COUNT(*) n FROM activities WHERE user_id = ? AND occurred_at >= ? AND occurred_at < ?')
            .get(p.id, period.fromUtc, period.toUtcExcl) as { n: number }
        ).n;
        const hints: string[] = [];
        if (values.tasks_overdue > 0) hints.push(`${values.tasks_overdue} überfällige Aufgabe(n)`);
        if (values.opps_no_followup > 0) hints.push(`${values.opps_no_followup} Chance(n) ohne Follow-up`);
        if (values.appts_open_result > 0) hints.push(`${values.appts_open_result} Termin(e) ohne Ergebnis`);
        if (activities === 0 && values.appts_booked === 0) hints.push('Keine erfassten Aktivitäten oder Termine im Zeitraum');
        return { user: p, values, rates, activities, hints };
      });

      // Summenzeile über den sichtbaren Bereich (bzw. das gefilterte Team)
      const totals = computeAll(ctx, user, period, { team_id: q.team_id });
      res.json({ period: { from: period.from, to: period.to }, rows, totals });
    }),
  );

  return r;
}
