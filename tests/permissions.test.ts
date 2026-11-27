import { beforeAll, describe, expect, it } from 'vitest';
import { login, makeApp, seedStructure, tmpDbFile } from './helpers.js';

describe('Berechtigungen (serverseitig)', () => {
  let app: ReturnType<typeof makeApp>['app'];
  let ids: ReturnType<typeof seedStructure>;
  const rec: Record<string, number> = {};

  beforeAll(async () => {
    const m = makeApp(tmpDbFile());
    ids = seedStructure(m.db);
    app = m.app;
    // Je ein Kontakt mit Chance, Termin und Aufgabe für Partner A1, A2 und B1
    for (const [key, email] of [['a1', 'p.a1@test.local'], ['a2', 'p.a2@test.local'], ['b1', 'p.b1@test.local']] as const) {
      const c = await login(app, email);
      const contact = (await c.post('/api/contacts', { first_name: 'Kunde', last_name: key.toUpperCase(), email: `kunde.${key}@example.com`, source: 'webinar' })).body;
      rec[`contact_${key}`] = contact.id;
      rec[`opp_${key}`] = (await c.post('/api/opportunities', { contact_id: contact.id, title: 'Sparplan' })).body.id;
      rec[`appt_${key}`] = (await c.post('/api/appointments', { contact_id: contact.id, title: 'Gespräch', kind: 'erstgespraech', channel: 'zoom', starts_at: '2030-01-01T10:00:00Z' })).body.id;
      rec[`task_${key}`] = (await c.post('/api/tasks', { contact_id: contact.id, title: 'Rückruf', due_date: '2030-01-01' })).body.id;
    }
  });

  it('Partner sieht in Listen nur eigene Datensätze', async () => {
    const c = await login(app, 'p.a1@test.local');
    const contacts = (await c.get('/api/contacts')).body.rows.map((r: any) => r.id);
    expect(contacts).toEqual([rec.contact_a1]);
    const opps = (await c.get('/api/opportunities')).body.rows.map((r: any) => r.id);
    expect(opps).toEqual([rec.opp_a1]);
    const tasks = (await c.get('/api/tasks?view=all')).body.rows.map((r: any) => r.id);
    expect(tasks).toEqual([rec.task_a1]);
    const appts = (await c.get('/api/appointments?view=all')).body.rows.map((r: any) => r.id);
    expect(appts).toEqual([rec.appt_a1]);
  });

  it('Partner kann fremde Datensätze weder lesen noch ändern (404, keine Existenzauskunft)', async () => {
    const c = await login(app, 'p.a1@test.local');
    expect((await c.get(`/api/contacts/${rec.contact_a2}`)).status).toBe(404);
    expect((await c.get(`/api/contacts/${rec.contact_b1}`)).status).toBe(404);
    expect((await c.patch(`/api/contacts/${rec.contact_a2}`, { first_name: 'Gehackt' })).status).toBe(404);
    expect((await c.post(`/api/contacts/${rec.contact_a2}/archive`, { reason: 'sonstiges' })).status).toBe(404);
    expect((await c.get(`/api/opportunities/${rec.opp_b1}`)).status).toBe(404);
    expect((await c.post(`/api/opportunities/${rec.opp_a2}/stage`, { stage_id: 2 })).status).toBe(404);
    expect((await c.patch(`/api/appointments/${rec.appt_a2}`, { status: 'abgesagt' })).status).toBe(404);
    expect((await c.post(`/api/tasks/${rec.task_a2}/complete`)).status).toBe(404);
    // Keine Kinddatensätze an fremden Kontakten
    expect((await c.post('/api/tasks', { contact_id: rec.contact_a2, title: 'x', due_date: '2030-01-01' })).status).toBe(404);
    expect((await c.post('/api/activities', { contact_id: rec.contact_b1, type: 'notiz', body: 'x' })).status).toBe(404);
    expect((await c.post('/api/opportunities', { contact_id: rec.contact_b1, title: 'x' })).status).toBe(404);
  });

  it('Partner kann Datensätze nicht anderen Personen oder Teams zuordnen', async () => {
    const c = await login(app, 'p.a1@test.local');
    expect((await c.post('/api/contacts', { first_name: 'X', source: 'webinar', owner_id: ids.pA2 })).status).toBe(403);
    expect((await c.post('/api/contacts', { first_name: 'X', source: 'webinar', team_id: ids.teamB })).status).toBe(403);
    expect((await c.patch(`/api/contacts/${rec.contact_a1}`, { owner_id: ids.pB1 })).status).toBe(403);
  });

  it('Teamleiter sieht ausschließlich sein Team (plus eigene Datensätze)', async () => {
    const c = await login(app, 'lead.a@test.local');
    const contacts = (await c.get('/api/contacts')).body.rows.map((r: any) => r.id).sort();
    expect(contacts).toEqual([rec.contact_a1, rec.contact_a2].sort());
    expect((await c.get(`/api/contacts/${rec.contact_a2}`)).status).toBe(200);
    expect((await c.get(`/api/contacts/${rec.contact_b1}`)).status).toBe(404);
    expect((await c.get(`/api/opportunities/${rec.opp_b1}`)).status).toBe(404);
    expect((await c.post(`/api/tasks/${rec.task_b1}/complete`)).status).toBe(404);
    // Darf innerhalb des Teams umverteilen, aber nicht ins fremde Team
    expect((await c.patch(`/api/contacts/${rec.contact_a1}`, { owner_id: ids.pA2 })).status).toBe(200);
    expect((await c.patch(`/api/contacts/${rec.contact_a2}`, { owner_id: ids.pB1 })).status).toBe(403);
    // Meta liefert nur Personen und Teams des eigenen Bereichs
    const meta = (await c.get('/api/meta')).body;
    expect(meta.users.map((u: any) => u.id).sort()).toEqual([ids.leadA, ids.pA1, ids.pA2].sort());
    expect(meta.teams.map((t: any) => t.id)).toEqual([ids.teamA]);
    // Teamübersicht ohne fremde Personen
    const team = (await c.get('/api/metrics/team')).body.rows.map((r: any) => r.user.id);
    expect(team).not.toContain(ids.pB1);
    expect(team).not.toContain(ids.leadB);
  });

  it('Umverteilung nimmt offene Vorgänge mit', async () => {
    const c = await login(app, 'lead.a@test.local');
    const detail = (await c.get(`/api/contacts/${rec.contact_a1}`)).body;
    expect(detail.contact.owner_id).toBe(ids.pA2);
    expect(detail.opportunities[0].owner_id).toBe(ids.pA2);
    expect(detail.tasks[0].assignee_id).toBe(ids.pA2);
  });

  it('Kennzahlen eines Partners zählen keine fremden Datensätze', async () => {
    const c = await login(app, 'p.b1@test.local');
    const d = (await c.get('/api/metrics/dashboard')).body;
    const v = Object.fromEntries(d.metrics.map((m: any) => [m.key, m.value]));
    expect(v.contacts_new).toBe(1);
    const recs = (await c.get('/api/metrics/records/contacts_new')).body.rows.map((r: any) => r.id);
    expect(recs).toEqual([rec.contact_b1]);
    // Filter auf eine fremde Person liefert nichts (der Scope bleibt bestehen)
    const f = (await c.get(`/api/metrics/dashboard?owner_id=${ids.pA2}`)).body;
    expect(f.metrics.find((m: any) => m.key === 'contacts_new').value).toBe(0);
  });

  it('Verwaltung ist nur für Administratoren erreichbar', async () => {
    const lead = await login(app, 'lead.a@test.local');
    expect((await lead.get('/api/admin/users')).status).toBe(403);
    expect((await lead.post('/api/admin/users', { name: 'X', email: 'x@test.local', role: 'admin', password: '1234567890' })).status).toBe(403);
    const admin = await login(app, 'admin@test.local');
    expect((await admin.get('/api/admin/users')).status).toBe(200);
    expect((await admin.get(`/api/contacts/${rec.contact_b1}`)).status).toBe(200);
  });

  it('deaktivierte Zugänge verlieren sofort den Zugriff', async () => {
    const p = await login(app, 'p.a2@test.local');
    const admin = await login(app, 'admin@test.local');
    expect((await admin.patch(`/api/admin/users/${ids.pA2}`, { active: false })).status).toBe(200);
    expect((await p.get('/api/contacts')).status).toBe(401);
  });
});
