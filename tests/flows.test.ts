import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { login, makeApp, seedStructure, tmpDbFile } from './helpers.js';

describe('Kernabläufe', () => {
  const file = tmpDbFile();
  let ids: ReturnType<typeof seedStructure>;
  let app: ReturnType<typeof makeApp>['app'];

  beforeAll(() => {
    const m = makeApp(file);
    ids = seedStructure(m.db);
    app = m.app;
  });

  it('verweigert Zugriff ohne Anmeldung und mit falschem Passwort', async () => {
    expect((await request(app).get('/api/contacts')).status).toBe(401);
    const bad = await request(app).post('/api/auth/login').set('X-Requested-With', 'StrukturCockpit').send({ email: 'admin@test.local', password: 'falsch' });
    expect(bad.status).toBe(401);
  });

  it('blockiert ändernde Anfragen ohne CSRF-Header', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'x' });
    expect(res.status).toBe(403);
  });

  it('legt einen Kontakt an und findet ihn nach einem Neustart wieder', async () => {
    const c = await login(app, 'p.a1@test.local');
    const res = await c.post('/api/contacts', { first_name: 'Erika', last_name: 'Muster', email: 'Erika.Muster@Example.com ', source: 'webinar', group_code: 'GRP-1' });
    expect(res.status).toBe(201);
    expect(res.body.email_normalized).toBe('erika.muster@example.com');
    expect(res.body.owner_id).toBe(ids.pA1);
    expect(res.body.team_id).toBe(ids.teamA);
    const id = res.body.id;

    // "Neustart": komplett neue Datenbankverbindung und neue App-Instanz auf derselben Datei
    const restarted = makeApp(file).app;
    const c2 = await login(restarted, 'p.a1@test.local');
    const found = await c2.get('/api/contacts?q=muster');
    expect(found.body.rows.map((r: any) => r.id)).toContain(id);
    const detail = await c2.get(`/api/contacts/${id}`);
    expect(detail.body.contact.group_code).toBe('GRP-1');
  });

  it('validiert Eingaben serverseitig', async () => {
    const c = await login(app, 'p.a1@test.local');
    const res = await c.post('/api/contacts', { first_name: '', email: 'keine-mail', source: 'erfunden' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields)).toEqual(expect.arrayContaining(['first_name', 'email', 'source']));
  });

  it('zeigt einen Dublettenhinweis bei gleicher normalisierter E-Mail und führt nichts automatisch zusammen', async () => {
    const c = await login(app, 'p.a1@test.local');
    await c.post('/api/contacts', { first_name: 'Max', last_name: 'Doppelt', email: 'max.doppelt@example.com', source: 'empfehlung' });
    const dup = await c.post('/api/contacts', { first_name: 'Maximilian', last_name: 'Doppelt', email: '  MAX.Doppelt@EXAMPLE.com', source: 'webinar' });
    expect(dup.status).toBe(409);
    expect(dup.body.details.visible[0].match).toBe('email');

    // Ein Partner aus einem anderen Team erhält nur einen Hinweis ohne fremde Details
    const other = await login(app, 'p.b1@test.local');
    const hidden = await other.post('/api/contacts', { first_name: 'X', email: 'max.doppelt@example.com', source: 'webinar' });
    expect(hidden.status).toBe(409);
    expect(hidden.body.details.visible).toHaveLength(0);
    expect(hidden.body.details.hiddenCount).toBe(1);

    // Bewusst bestätigte Anlage ist möglich – beide Datensätze bleiben getrennt bestehen
    const ok = await c.post('/api/contacts', { first_name: 'Maximilian', last_name: 'Doppelt', email: 'MAX.doppelt@example.com', source: 'webinar', confirm_duplicate: true });
    expect(ok.status).toBe(201);
    const detail = await c.get(`/api/contacts/${ok.body.id}`);
    expect(detail.body.duplicates.visible).toHaveLength(1);
  });

  it('verschiebt eine Verkaufschance und protokolliert den Phasenwechsel', async () => {
    const c = await login(app, 'p.a1@test.local');
    const contact = (await c.post('/api/contacts', { first_name: 'Paula', last_name: 'Pipeline', email: 'paula@example.com', source: 'webinar' })).body;
    const opp = await c.post('/api/opportunities', { contact_id: contact.id, title: 'Sparplan Gold', monthly_rate_eur: '150,00'.replace(',', '.') });
    expect(opp.status).toBe(201);
    expect(opp.body.stage_name).toBe('Neu');
    expect(opp.body.monthly_rate_cents).toBe(15000);

    const meta = (await c.get('/api/meta')).body;
    const stage = (k: string) => meta.stages.find((s: any) => s.key === k).id;

    const moved = await c.post(`/api/opportunities/${opp.body.id}/stage`, { stage_id: stage('antrag'), note: 'Antrag mit Tom besprochen' });
    expect(moved.status).toBe(200);
    expect(moved.body.application_submitted_at).toBeTruthy();
    expect(moved.body.won_at).toBeNull();

    // Antrag eingereicht ≠ abgeschlossen
    const won = await c.post(`/api/opportunities/${opp.body.id}/stage`, { stage_id: stage('abgeschlossen') });
    expect(won.body.won_at).toBeTruthy();
    expect(won.body.application_submitted_at).toBe(moved.body.application_submitted_at);

    const hist = (await c.get(`/api/opportunities/${opp.body.id}`)).body.history;
    expect(hist).toHaveLength(3);
    expect(hist[0].to_name).toBe('Abgeschlossen');
    expect(hist[1].note).toBe('Antrag mit Tom besprochen');
    expect(hist[1].changed_by_name).toBe('Partner A1');
    expect(hist.every((h: any) => h.changed_at)).toBe(true);
  });

  it('verlangt beim Verlust einen Grund', async () => {
    const c = await login(app, 'p.a1@test.local');
    const contact = (await c.post('/api/contacts', { first_name: 'Vera', last_name: 'Verlust', email: 'vera@example.com', source: 'webinar' })).body;
    const opp = (await c.post('/api/opportunities', { contact_id: contact.id, title: 'Sparplan Silber' })).body;
    const meta = (await c.get('/api/meta')).body;
    const lost = meta.stages.find((s: any) => s.key === 'verloren').id;
    expect((await c.post(`/api/opportunities/${opp.id}/stage`, { stage_id: lost })).status).toBe(400);
    const ok = await c.post(`/api/opportunities/${opp.id}/stage`, { stage_id: lost, lost_reason: 'Kein Bedarf', next_step: 'In 6 Monaten erneut melden' });
    expect(ok.body.lost_reason).toBe('Kein Bedarf');
    expect(ok.body.next_step).toBe('In 6 Monaten erneut melden');
  });

  it('legt eine Aufgabe an, erkennt sie als überfällig und schließt sie ab', async () => {
    const c = await login(app, 'p.a1@test.local');
    const contact = (await c.post('/api/contacts', { first_name: 'Tara', last_name: 'Task', email: 'tara@example.com', source: 'webinar' })).body;
    const task = await c.post('/api/tasks', { contact_id: contact.id, title: 'Rückruf', due_date: '2020-01-01' });
    expect(task.status).toBe(201);
    expect(task.body.assignee_id).toBe(ids.pA1);
    const overdue = await c.get('/api/tasks?view=overdue');
    expect(overdue.body.rows.map((t: any) => t.id)).toContain(task.body.id);
    const done = await c.post(`/api/tasks/${task.body.id}/complete`);
    expect(done.body.completed_at).toBeTruthy();
    expect(done.body.completed_by).toBe(ids.pA1);
    const after = await c.get('/api/tasks?view=overdue');
    expect(after.body.rows.map((t: any) => t.id)).not.toContain(task.body.id);
  });

  it('setzt beim Termin-Status "bestätigt" einmalig den Bestätigungszeitpunkt', async () => {
    const c = await login(app, 'p.a1@test.local');
    const contact = (await c.post('/api/contacts', { first_name: 'Theo', last_name: 'Termin', email: 'theo@example.com', source: 'webinar' })).body;
    const a = await c.post('/api/appointments', { contact_id: contact.id, title: 'Erstgespräch', kind: 'erstgespraech', channel: 'zoom', starts_at: '2030-05-01T10:00:00.000Z' });
    expect(a.body.status).toBe('geplant');
    expect(a.body.confirmed_at).toBeNull();
    const b = await c.patch(`/api/appointments/${a.body.id}`, { status: 'bestaetigt' });
    expect(b.body.confirmed_at).toBeTruthy();
    const w = await c.patch(`/api/appointments/${a.body.id}`, { status: 'wahrgenommen' });
    expect(w.body.confirmed_at).toBe(b.body.confirmed_at);
  });

  it('exportiert Kontakte als CSV nur im eigenen Bereich', async () => {
    const c = await login(app, 'p.b1@test.local');
    const res = await c.get('/api/contacts/export.csv');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('erika.muster');
  });
});
