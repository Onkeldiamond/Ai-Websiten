/**
 * Kennzahlen anhand kontrollierter Beispieldaten mit fester Uhr.
 * "Jetzt" = 15.03.2026, 13:00 Uhr Berlin. Zeitraum: 01.03.–14.03.2026.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { login, makeApp, seedStructure, tmpDbFile } from './helpers.js';
import { dayStartUtc, makePeriod, previousPeriod } from '../server/lib/time.js';

const NOW = new Date('2026-03-15T12:00:00.000Z');
const Q = 'from=2026-03-01&to=2026-03-14';

describe('Kennzahlen', () => {
  let app: ReturnType<typeof makeApp>['app'];

  beforeAll(() => {
    const m = makeApp(tmpDbFile(), () => NOW);
    const ids = seedStructure(m.db);
    app = m.app;
    const db = m.db;
    const u = ids.pA1;
    const T = ids.teamA;
    const contact = (created: string, reason: string | null = null) =>
      Number(
        db
          .prepare(
            `INSERT INTO contacts (first_name,last_name,source,owner_id,team_id,created_by,created_at,updated_at,archived_at,archive_reason)
             VALUES ('K','X','webinar',?,?,?,?,?,?,?)`,
          )
          .run(u, T, u, created, created, reason ? created : null, reason).lastInsertRowid,
      );
    const c1 = contact('2026-03-02T10:00:00.000Z');
    const c2 = contact('2026-03-14T22:30:00.000Z'); // Berlin: 14.03. 23:30 → im Zeitraum
    const c3 = contact('2026-02-28T23:30:00.000Z'); // Berlin: 01.03. 00:30 → im Zeitraum
    contact('2026-02-28T22:30:00.000Z'); // Berlin: 28.02. 23:30 → außerhalb
    const c5 = contact('2026-03-05T10:00:00.000Z', 'testeintrag'); // ausgeschlossen
    contact('2026-03-06T10:00:00.000Z', 'kein_interesse'); // zählt (echter Interessent)

    const appt = (created: string, starts: string, status: string, confirmed: boolean) =>
      db
        .prepare(
          `INSERT INTO appointments (contact_id,owner_id,team_id,title,kind,channel,starts_at,status,confirmed_at,status_changed_at,created_by,created_at,updated_at)
           VALUES (?,?,?,'T','erstgespraech','zoom',?,?,?,?,?,?,?)`,
        )
        .run(c1, u, T, starts, status, confirmed ? created : null, created, u, created, created);
    appt('2026-03-03T09:00:00.000Z', '2026-03-05T10:00:00.000Z', 'wahrgenommen', true); // a1
    appt('2026-03-03T09:00:00.000Z', '2026-03-06T10:00:00.000Z', 'nicht_erschienen', false); // a2
    appt('2026-03-03T09:00:00.000Z', '2026-03-07T10:00:00.000Z', 'abgesagt', true); // a3
    appt('2026-03-03T09:00:00.000Z', '2026-03-10T10:00:00.000Z', 'bestaetigt', true); // a4: vergangen, ohne Ergebnis
    appt('2026-03-03T09:00:00.000Z', '2026-03-20T10:00:00.000Z', 'geplant', false); // a5: Zukunft
    appt('2026-02-20T09:00:00.000Z', '2026-03-04T10:00:00.000Z', 'wahrgenommen', true); // a6: vor Zeitraum gebucht

    const st = (k: string) => (db.prepare('SELECT id FROM pipeline_stages WHERE key=?').get(k) as { id: number }).id;
    const opp = (contactId: number, stage: string, f: { app?: string; won?: string; lost?: string; due?: string }) =>
      db
        .prepare(
          `INSERT INTO opportunities (contact_id,title,stage_id,owner_id,team_id,application_submitted_at,won_at,lost_at,next_step_due,stage_changed_at,created_by,created_at,updated_at)
           VALUES (?,'O',?,?,?,?,?,?,?,'2026-03-01T00:00:00.000Z',?,'2026-02-01T00:00:00.000Z','2026-03-01T00:00:00.000Z')`,
        )
        .run(contactId, st(stage), u, T, f.app ?? null, f.won ?? null, f.lost ?? null, f.due ?? null, u);
    opp(c1, 'abgeschlossen', { app: '2026-03-04T10:00:00.000Z', won: '2026-03-08T10:00:00.000Z' }); // o1
    opp(c1, 'verloren', { lost: '2026-03-09T10:00:00.000Z' }); // o2
    opp(c1, 'abgeschlossen', { app: '2026-02-05T10:00:00.000Z', won: '2026-02-20T10:00:00.000Z' }); // o3: Vorperiode (15.–28.02.)
    opp(c2, 'gespraech', {}); // o4: kein Follow-up
    opp(c3, 'termin', { due: '2026-03-20' }); // o5: nächster Schritt geplant

    const task = (contactId: number | null, due: string, done = false) =>
      db
        .prepare(
          `INSERT INTO tasks (contact_id,title,due_date,assignee_id,team_id,completed_at,created_by,created_at,updated_at)
           VALUES (?,'A',?,?,?,?,?,'2026-03-01T00:00:00.000Z','2026-03-01T00:00:00.000Z')`,
        )
        .run(contactId, due, u, T, done ? '2026-03-02T00:00:00.000Z' : null, u);
    task(null, '2026-03-14'); // überfällig
    task(c3, '2026-03-15'); // heute fällig – nicht überfällig
    task(c3, '2026-03-22'); // in 7 Tagen
    task(c3, '2026-03-01', true); // erledigt
    task(c5, '2026-03-10'); // Testeintrag → ausgeschlossen
  });

  const fetchDash = async (extra = '') => {
    const c = await login(app, 'admin@test.local');
    const d = (await c.get(`/api/metrics/dashboard?${Q}${extra}`)).body;
    return {
      c,
      d,
      v: Object.fromEntries(d.metrics.map((m: any) => [m.key, m.value])) as Record<string, number>,
      r: Object.fromEntries(d.rates.map((x: any) => [x.key, x])) as Record<string, any>,
    };
  };

  it('Zeitgrenzen in Europe/Berlin', () => {
    expect(dayStartUtc('2026-03-01')).toBe('2026-02-28T23:00:00.000Z'); // Winterzeit
    expect(dayStartUtc('2026-07-01')).toBe('2026-06-30T22:00:00.000Z'); // Sommerzeit
    const p = makePeriod('2026-03-01', '2026-03-14');
    expect(previousPeriod(p).from).toBe('2026-02-15');
    expect(previousPeriod(p).to).toBe('2026-02-28');
  });

  it('zählt Zeitraum- und Stichtagskennzahlen nach Definition', async () => {
    const { v } = await fetchDash();
    expect(v.contacts_new).toBe(4);
    expect(v.appts_booked).toBe(5);
    expect(v.appts_booked_confirmed).toBe(3);
    expect(v.appts_due).toBe(4);
    expect(v.appts_attended).toBe(2);
    expect(v.appts_no_show).toBe(1);
    expect(v.appts_open_result).toBe(1);
    expect(v.opps_application).toBe(1);
    expect(v.opps_won).toBe(1);
    expect(v.opps_lost).toBe(1);
    expect(v.opps_closed).toBe(2);
    expect(v.opps_no_followup).toBe(1);
    expect(v.tasks_overdue).toBe(1);
    expect(v.tasks_upcoming).toBe(2);
  });

  it('berechnet Quoten mit sichtbarem Zähler und Nenner', async () => {
    const { r, d } = await fetchDash();
    expect(r.rate_confirmation).toMatchObject({ numerator: 3, denominator: 5, value: 0.6 });
    expect(r.rate_attendance).toMatchObject({ numerator: 2, denominator: 4, value: 0.5 });
    expect(r.rate_win).toMatchObject({ numerator: 1, denominator: 2, value: 0.5 });
    // Vorperiode: o3 gewonnen in der Vorperiode
    expect(d.metrics.find((m: any) => m.key === 'opps_won').previous).toBe(1);
  });

  it('liefert bei Nenner 0 keinen Wert (Anzeige "Keine Daten")', async () => {
    const { r, v } = await fetchDash('&team_id=2');
    expect(v.contacts_new).toBe(0);
    expect(r.rate_win).toMatchObject({ numerator: 0, denominator: 0, value: null });
    expect(r.rate_attendance.value).toBeNull();
  });

  it('Drilldown liefert genau die gezählten Datensätze', async () => {
    const { c, d } = await fetchDash();
    for (const m of d.metrics) {
      const recs = (await c.get(`/api/metrics/records/${m.key}?${Q}`)).body.rows;
      expect(recs.length, m.key).toBe(m.value);
    }
  });

  it('Teamübersicht zeigt Unterstützungshinweise', async () => {
    const { c } = await fetchDash();
    const t = (await c.get(`/api/metrics/team?${Q}`)).body;
    const a1 = t.rows.find((x: any) => x.user.name === 'Partner A1');
    expect(a1.hints.join(' ')).toContain('überfällige Aufgabe');
    expect(a1.hints.join(' ')).toContain('ohne Follow-up');
    expect(a1.hints.join(' ')).toContain('ohne Ergebnis');
  });
});
