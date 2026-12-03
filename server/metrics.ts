/**
 * Kennzahlen – zentrale, dokumentierte Definitionen (siehe docs/KENNZAHLEN.md).
 *
 * Grundsätze:
 *  - Jede Kennzahl ist eine Menge von Datensätzen. Zählwert und Drilldown-Liste
 *    entstehen aus derselben Abfrage und stimmen daher immer überein.
 *  - Quoten bestehen aus Zähler und Nenner derselben Grundgesamtheit
 *    (der Zähler ist immer eine Teilmenge des Nenners).
 *  - Zeitraumkennzahlen filtern nach genau einem dokumentierten Datum.
 *    Stichtagskennzahlen (Stand jetzt) ignorieren den Zeitraum.
 *  - Berechtigungen (scopeSql) gelten immer zusätzlich.
 *  - Kontakte, die als „Testeintrag“ oder „Dublette“ archiviert wurden,
 *    werden samt ihrer Vorgänge nicht mitgezählt.
 */
import type { SessionUser } from './auth.js';
import type { DB } from './db/connection.js';
import { addDays, berlinDate, type Period } from './lib/time.js';
import { scopeSql } from './scope.js';

export type Entity = 'contact' | 'appointment' | 'task' | 'opportunity' | 'activity';

interface EntityCfg {
  from: string;
  idCol: string;
  ownerCol: string;
  teamCol: string;
  /** Ausschluss von Test-/Dublettendaten */
  validity: string;
}

const EXCLUDED = `('testeintrag','dublette')`;
const ENTITIES: Record<Entity, EntityCfg> = {
  contact: {
    from: 'contacts c',
    idCol: 'c.id',
    ownerCol: 'c.owner_id',
    teamCol: 'c.team_id',
    validity: `(c.archive_reason IS NULL OR c.archive_reason NOT IN ${EXCLUDED})`,
  },
  appointment: {
    from: 'appointments a JOIN contacts c ON c.id = a.contact_id',
    idCol: 'a.id',
    ownerCol: 'a.owner_id',
    teamCol: 'a.team_id',
    validity: `(c.archive_reason IS NULL OR c.archive_reason NOT IN ${EXCLUDED})`,
  },
  task: {
    from: 'tasks t LEFT JOIN contacts c ON c.id = t.contact_id',
    idCol: 't.id',
    ownerCol: 't.assignee_id',
    teamCol: 't.team_id',
    validity: `(c.id IS NULL OR c.archive_reason IS NULL OR c.archive_reason NOT IN ${EXCLUDED})`,
  },
  activity: {
    from: 'activities act JOIN contacts c ON c.id = act.contact_id',
    idCol: 'act.id',
    ownerCol: 'act.user_id',
    teamCol: 'c.team_id',
    validity: `(c.archive_reason IS NULL OR c.archive_reason NOT IN ${EXCLUDED})`,
  },
  opportunity: {
    from: 'opportunities o JOIN pipeline_stages st ON st.id = o.stage_id JOIN contacts c ON c.id = o.contact_id',
    idCol: 'o.id',
    ownerCol: 'o.owner_id',
    teamCol: 'o.team_id',
    validity: `(c.archive_reason IS NULL OR c.archive_reason NOT IN ${EXCLUDED})`,
  },
};

export interface MetricContext {
  period: Period;
  nowIso: string;
  today: string;
}

export interface MetricDef {
  key: string;
  label: string;
  entity: Entity;
  kind: 'period' | 'snapshot';
  /** Nach welchem Datum gefiltert wird (Klartext für die Oberfläche) */
  basis: string;
  definition: string;
  where: (m: MetricContext) => { sql: string; params: unknown[] };
}

const inPeriod = (col: string) => (m: MetricContext) => ({
  sql: `${col} >= ? AND ${col} < ?`,
  params: [m.period.fromUtc, m.period.toUtcExcl],
});

const apptsDue = (m: MetricContext) => ({
  sql: `a.starts_at >= ? AND a.starts_at < ? AND a.starts_at < ? AND a.status != 'abgesagt'`,
  params: [m.period.fromUtc, m.period.toUtcExcl, m.nowIso],
});

export const METRICS: MetricDef[] = [
  {
    key: 'contacts_new',
    label: 'Neue Interessenten',
    entity: 'contact',
    kind: 'period',
    basis: 'Anlagedatum des Kontakts',
    definition: 'Kontakte, die im Zeitraum angelegt wurden (inkl. später archivierter, ohne Testeinträge und Dubletten).',
    where: inPeriod('c.created_at'),
  },
  {
    key: 'contacts_contacted',
    label: 'Kontaktiert',
    entity: 'contact',
    kind: 'period',
    basis: 'Datum des Erstkontakts',
    definition:
      'Kontakte, die im Zeitraum erstmals kontaktiert wurden (erste Aktivität wie Anruf, WhatsApp, E-Mail oder Gespräch bzw. erster Phasenwechsel nach „Neu“). Kontakte zählen hier der Betreuungsperson.',
    where: inPeriod('c.first_contacted_at'),
  },
  {
    key: 'appts_booked',
    label: 'Termine vereinbart',
    entity: 'appointment',
    kind: 'period',
    basis: 'Buchungsdatum (Anlage des Termins)',
    definition: 'Termine, die im Zeitraum eingetragen wurden – unabhängig vom späteren Status.',
    where: inPeriod('a.created_at'),
  },
  {
    key: 'appts_booked_confirmed',
    label: 'davon bestätigt',
    entity: 'appointment',
    kind: 'period',
    basis: 'Buchungsdatum (Anlage des Termins)',
    definition:
      'Im Zeitraum vereinbarte Termine, die bestätigt wurden (Status „Bestätigt“ oder direkt „Wahrgenommen“ wurde mindestens einmal gesetzt).',
    where: (m) => {
      const p = inPeriod('a.created_at')(m);
      return { sql: `${p.sql} AND a.confirmed_at IS NOT NULL`, params: p.params };
    },
  },
  {
    key: 'appts_due',
    label: 'Termine fällig',
    entity: 'appointment',
    kind: 'period',
    basis: 'Terminzeitpunkt',
    definition: 'Termine, deren Zeitpunkt im Zeitraum liegt und bereits vergangen ist – ohne abgesagte Termine.',
    where: apptsDue,
  },
  {
    key: 'appts_attended',
    label: 'Termine wahrgenommen',
    entity: 'appointment',
    kind: 'period',
    basis: 'Terminzeitpunkt',
    definition: 'Fällige Termine im Zeitraum mit Status „Wahrgenommen“.',
    where: (m) => {
      const p = apptsDue(m);
      return { sql: `${p.sql} AND a.status = 'wahrgenommen'`, params: p.params };
    },
  },
  {
    key: 'appts_no_show',
    label: 'Nicht erschienen',
    entity: 'appointment',
    kind: 'period',
    basis: 'Terminzeitpunkt',
    definition: 'Fällige Termine im Zeitraum mit Status „Nicht erschienen“.',
    where: (m) => {
      const p = apptsDue(m);
      return { sql: `${p.sql} AND a.status = 'nicht_erschienen'`, params: p.params };
    },
  },
  {
    key: 'conversations',
    label: 'Gespräche dokumentiert',
    entity: 'activity',
    kind: 'period',
    basis: 'Gesprächsdatum',
    definition: 'Im Zeitraum dokumentierte Beratungsgespräche (Funktion „Gespräch dokumentieren“). Zählt der Person, die das Gespräch dokumentiert hat.',
    where: (m) => ({ sql: `act.type = 'gespraech' AND act.occurred_at >= ? AND act.occurred_at < ?`, params: [m.period.fromUtc, m.period.toUtcExcl] }),
  },
  {
    key: 'opps_application',
    label: 'Anträge eingereicht',
    entity: 'opportunity',
    kind: 'period',
    basis: 'Datum „Antrag eingereicht“',
    definition: 'Verkaufschancen, die im Zeitraum erstmals die Phase „Antrag eingereicht“ erreicht haben.',
    where: inPeriod('o.application_submitted_at'),
  },
  {
    key: 'opps_won',
    label: 'Abschlüsse (bestätigt)',
    entity: 'opportunity',
    kind: 'period',
    basis: 'Abschlussdatum',
    definition: 'Verkaufschancen, die im Zeitraum in die Phase „Abgeschlossen“ gesetzt wurden und dort aktuell stehen.',
    where: inPeriod('o.won_at'),
  },
  {
    key: 'opps_lost',
    label: 'Verloren',
    entity: 'opportunity',
    kind: 'period',
    basis: 'Verlustdatum',
    definition: 'Verkaufschancen, die im Zeitraum als „Verloren“ markiert wurden und dort aktuell stehen.',
    where: inPeriod('o.lost_at'),
  },
  {
    key: 'opps_closed',
    label: 'Entschieden (gewonnen + verloren)',
    entity: 'opportunity',
    kind: 'period',
    basis: 'Abschluss- bzw. Verlustdatum',
    definition: 'Verkaufschancen, die im Zeitraum abgeschlossen oder verloren wurden.',
    where: (m) => ({
      sql: `((o.won_at >= ? AND o.won_at < ?) OR (o.lost_at >= ? AND o.lost_at < ?))`,
      params: [m.period.fromUtc, m.period.toUtcExcl, m.period.fromUtc, m.period.toUtcExcl],
    }),
  },
  {
    key: 'recruits_won',
    label: 'Partner gewonnen',
    entity: 'contact',
    kind: 'period',
    basis: 'Datum, an dem der Recruiting-Status auf „Partner geworden“ gesetzt wurde',
    definition: 'Interessenten für eine Partnerschaft, die im Zeitraum als „Partner geworden“ markiert wurden. Zählt der betreuenden Person.',
    where: (m) => ({
      sql: `c.recruiting_status = 'partner_geworden' AND c.recruiting_changed_at >= ? AND c.recruiting_changed_at < ?`,
      params: [m.period.fromUtc, m.period.toUtcExcl],
    }),
  },
  {
    key: 'tasks_overdue',
    label: 'Aufgaben überfällig',
    entity: 'task',
    kind: 'snapshot',
    basis: 'Stichtag heute (Fälligkeitsdatum)',
    definition: 'Offene Aufgaben, deren Fälligkeitsdatum vor heute liegt.',
    where: (m) => ({ sql: `t.completed_at IS NULL AND t.due_date < ?`, params: [m.today] }),
  },
  {
    key: 'tasks_upcoming',
    label: 'Aufgaben fällig (7 Tage)',
    entity: 'task',
    kind: 'snapshot',
    basis: 'Stichtag heute (Fälligkeitsdatum)',
    definition: 'Offene Aufgaben, die heute oder in den nächsten 7 Tagen fällig sind.',
    where: (m) => ({ sql: `t.completed_at IS NULL AND t.due_date >= ? AND t.due_date <= ?`, params: [m.today, addDays(m.today, 7)] }),
  },
  {
    key: 'opps_no_followup',
    label: 'Chancen ohne Follow-up',
    entity: 'opportunity',
    kind: 'snapshot',
    basis: 'Stichtag heute',
    definition:
      'Offene Verkaufschancen ohne offene Aufgabe (zur Chance oder zum Kontakt), ohne kommenden Termin und ohne aktuelles Datum für den nächsten Schritt.',
    where: (m) => ({
      sql: `st.kind = 'open'
        AND NOT EXISTS (SELECT 1 FROM tasks x WHERE x.completed_at IS NULL AND (x.opportunity_id = o.id OR (x.contact_id = o.contact_id AND x.opportunity_id IS NULL)))
        AND NOT EXISTS (SELECT 1 FROM appointments y WHERE y.contact_id = o.contact_id AND y.starts_at >= ? AND y.status IN ('geplant','bestaetigt'))
        AND (o.next_step_due IS NULL OR o.next_step_due < ?)
        AND c.archived_at IS NULL`,
      params: [m.nowIso, m.today],
    }),
  },
  {
    key: 'appts_open_result',
    label: 'Termine ohne Ergebnis',
    entity: 'appointment',
    kind: 'snapshot',
    basis: 'Stichtag jetzt',
    definition: 'Vergangene Termine, die noch auf „Geplant“ oder „Bestätigt“ stehen – hier fehlt die Ergebnis-Erfassung.',
    where: (m) => ({ sql: `a.starts_at < ? AND a.status IN ('geplant','bestaetigt')`, params: [m.nowIso] }),
  },
];

export interface RateDef {
  key: string;
  label: string;
  numerator: string;
  denominator: string;
  definition: string;
}

export const RATES: RateDef[] = [
  {
    key: 'rate_confirmation',
    label: 'Bestätigungsquote',
    numerator: 'appts_booked_confirmed',
    denominator: 'appts_booked',
    definition: 'Bestätigte ÷ vereinbarte Termine. Grundgesamtheit: im Zeitraum gebuchte Termine.',
  },
  {
    key: 'rate_attendance',
    label: 'Wahrnehmungsquote',
    numerator: 'appts_attended',
    denominator: 'appts_due',
    definition: 'Wahrgenommene ÷ fällige Termine ohne Absagen. Grundgesamtheit: Termine mit Zeitpunkt im Zeitraum, bereits vergangen.',
  },
  {
    key: 'rate_win',
    label: 'Gewinnquote',
    numerator: 'opps_won',
    denominator: 'opps_closed',
    definition: 'Abgeschlossene ÷ entschiedene Verkaufschancen. Grundgesamtheit: im Zeitraum gewonnene oder verlorene Chancen.',
  },
];

export const metricByKey = new Map(METRICS.map((m) => [m.key, m]));

export type Origin = 'webinar' | 'produkt' | 'recruiting' | 'other';
export interface MetricFilter {
  team_id?: number | null;
  owner_id?: number | null;
  /** Herkunft des Kontakts (Erstkontakt): Webinar-Leads, nach Webinar-Art, oder andere Quelle */
  origin?: Origin | null;
  /** nur Kontakte, die über genau dieses Webinar gekommen sind */
  origin_webinar_id?: number | null;
  /** Personenkreis (eigene Leistung / Team / Unterstruktur); leer = alle sichtbaren */
  person_ids?: number[] | null;
}

/** Reihenfolge der Vertriebsaktivitäten (keine Kohorte – jede Zahl mit eigenem Datum). */
export const FUNNEL_KEYS = ['contacts_new', 'contacts_contacted', 'appts_booked', 'appts_attended', 'conversations', 'opps_application', 'opps_won'];

function buildQuery(def: MetricDef, user: SessionUser, m: MetricContext, f: MetricFilter) {
  const e = ENTITIES[def.entity];
  const scope = scopeSql(user, e.ownerCol, e.teamCol);
  const w = def.where(m);
  const where = [scope.sql, e.validity, w.sql];
  const params: unknown[] = [...scope.params, ...w.params];
  if (f.team_id) (where.push(`${e.teamCol} = ?`), params.push(f.team_id));
  if (f.owner_id) (where.push(`${e.ownerCol} = ?`), params.push(f.owner_id));
  if (f.origin === 'webinar') where.push('c.origin_webinar_id IS NOT NULL');
  if (f.origin === 'other') where.push('c.origin_webinar_id IS NULL');
  if (f.origin === 'produkt' || f.origin === 'recruiting')
    (where.push(`c.origin_webinar_id IN (SELECT id FROM webinars WHERE kind = ?)`), params.push(f.origin));
  if (f.origin_webinar_id) (where.push('c.origin_webinar_id = ?'), params.push(f.origin_webinar_id));
  if (f.person_ids) {
    if (!f.person_ids.length) where.push('0=1');
    else (where.push(`${e.ownerCol} IN (${f.person_ids.map(() => '?').join(',')})`), params.push(...f.person_ids));
  }
  return { from: e.from, idCol: e.idCol, where: where.join(' AND '), params };
}

export function countMetric(db: DB, def: MetricDef, user: SessionUser, m: MetricContext, f: MetricFilter): number {
  const q = buildQuery(def, user, m, f);
  return (db.prepare(`SELECT COUNT(DISTINCT ${q.idCol}) n FROM ${q.from} WHERE ${q.where}`).get(...q.params) as { n: number }).n;
}

/** Drilldown: die Datensätze hinter einer Kennzahl. */
export function metricRecords(db: DB, def: MetricDef, user: SessionUser, m: MetricContext, f: MetricFilter) {
  const q = buildQuery(def, user, m, f);
  const ids = `SELECT DISTINCT ${q.idCol} FROM ${q.from} WHERE ${q.where}`;
  switch (def.entity) {
    case 'contact':
      return db
        .prepare(
          `SELECT c.id, c.first_name || ' ' || c.last_name AS title, c.email AS subtitle, c.created_at AS date, c.source,
                  u.name AS owner_name, c.id AS contact_id
           FROM contacts c JOIN users u ON u.id = c.owner_id WHERE c.id IN (${ids}) ORDER BY c.created_at DESC`,
        )
        .all(...q.params);
    case 'appointment':
      return db
        .prepare(
          `SELECT a.id, a.title, c.first_name || ' ' || c.last_name AS subtitle, a.starts_at AS date, a.status, a.created_at AS booked_at,
                  u.name AS owner_name, a.contact_id
           FROM appointments a JOIN contacts c ON c.id = a.contact_id JOIN users u ON u.id = a.owner_id
           WHERE a.id IN (${ids}) ORDER BY a.starts_at DESC`,
        )
        .all(...q.params);
    case 'task':
      return db
        .prepare(
          `SELECT t.id, t.title, coalesce(c.first_name || ' ' || c.last_name, '') AS subtitle, t.due_date AS date,
                  u.name AS owner_name, t.contact_id
           FROM tasks t LEFT JOIN contacts c ON c.id = t.contact_id JOIN users u ON u.id = t.assignee_id
           WHERE t.id IN (${ids}) ORDER BY t.due_date ASC`,
        )
        .all(...q.params);
    case 'activity':
      return db
        .prepare(
          `SELECT act.id, substr(act.body, 1, 90) AS title, c.first_name || ' ' || c.last_name AS subtitle, act.occurred_at AS date,
                  u.name AS owner_name, act.contact_id
           FROM activities act JOIN contacts c ON c.id = act.contact_id JOIN users u ON u.id = act.user_id
           WHERE act.id IN (${ids}) ORDER BY act.occurred_at DESC`,
        )
        .all(...q.params);
    case 'opportunity':
      return db
        .prepare(
          `SELECT o.id, o.title, c.first_name || ' ' || c.last_name AS subtitle, st.name AS stage_name,
                  coalesce(o.won_at, o.lost_at, o.application_submitted_at, o.stage_changed_at) AS date,
                  o.next_step, o.next_step_due, u.name AS owner_name, o.contact_id
           FROM opportunities o JOIN contacts c ON c.id = o.contact_id JOIN pipeline_stages st ON st.id = o.stage_id
           JOIN users u ON u.id = o.owner_id WHERE o.id IN (${ids}) ORDER BY date DESC`,
        )
        .all(...q.params);
  }
}

export function makeMetricContext(period: Period, now: Date): MetricContext {
  return { period, nowIso: now.toISOString(), today: berlinDate(now) };
}

export function rateValue(num: number, den: number) {
  return { numerator: num, denominator: den, value: den === 0 ? null : num / den };
}
