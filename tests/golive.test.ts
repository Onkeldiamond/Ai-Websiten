/** Echtbetrieb: Einladungen, Passwort, Strukturimport, Onboarding-Start, Kurspflege, Health. */
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { setMeta } from '../server/db/connection.js';
import { ensureCourseTemplate } from '../server/templates.js';
import { createInvite } from '../server/routes/accounts.js';
import crypto from 'node:crypto';
import { login, makeApp, seedStructure, tmpDbFile } from './helpers.js';

const H = { 'X-Requested-With': 'StrukturCockpit' };
const tokenOf = (link: string) => link.split('/einladung/')[1];

describe('Echtbetrieb', () => {
  let app: ReturnType<typeof makeApp>['app'];
  let db: ReturnType<typeof makeApp>['db'];
  let ids: ReturnType<typeof seedStructure>;

  beforeAll(() => {
    const m = makeApp(tmpDbFile());
    db = m.db;
    app = m.app;
    ids = seedStructure(db);
    setMeta(db, 'mode', 'production');
    ensureCourseTemplate(db);
  });

  it('Health-Check ist ohne Anmeldung erreichbar, Demo-Funktionen nicht', async () => {
    expect((await request(app).get('/api/health')).body).toMatchObject({ ok: true, mode: 'production' });
    expect((await request(app).post('/api/demo/switch').set(H).send({ persona: 'tom' })).status).toBe(404);
  });

  it('Einladung: Zugang ohne Passwort → Link → Passwort selbst setzen → angemeldet; Link nur einmal', async () => {
    const admin = await login(app, 'admin@test.local');
    const r = await admin.post('/api/admin/users', { name: 'Neue Partnerin', email: 'neu@test.local', role: 'partner', team_id: ids.teamA, manager_id: ids.leadA });
    expect(r.status).toBe(201);
    expect(r.body.link).toContain('/einladung/');
    const token = tokenOf(r.body.link);
    // vor dem Setzen: keine Anmeldung möglich
    expect((await request(app).post('/api/auth/login').set(H).send({ email: 'neu@test.local', password: '!einladung-offen' })).status).toBe(401);
    expect((await request(app).get(`/api/invite/${token}`)).body.name).toBe('Neue Partnerin');
    expect((await request(app).post(`/api/invite/${token}`).set(H).send({ password: 'kurz' })).status).toBe(400);
    const agent = request.agent(app);
    expect((await agent.post(`/api/invite/${token}`).set(H).send({ password: 'mein-sicheres-passwort' })).status).toBe(200);
    expect((await agent.get('/api/auth/me')).body.user.email).toBe('neu@test.local');
    expect((await request(app).post(`/api/invite/${token}`).set(H).send({ password: 'noch-ein-passwort' })).status).toBe(410);
    // Passwort ändern
    expect((await agent.post('/api/account/password').set(H).send({ current: 'falsch', password: 'neues-passwort-123' })).status).toBe(400);
    expect((await agent.post('/api/account/password').set(H).send({ current: 'mein-sicheres-passwort', password: 'neues-passwort-123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').set(H).send({ email: 'neu@test.local', password: 'neues-passwort-123' })).status).toBe(200);
    // Reset-Link durch Admin ersetzt alte Links
    const id = (db.prepare('SELECT id FROM users WHERE email = ?').get('neu@test.local') as { id: number }).id;
    const reset = await admin.post(`/api/admin/users/${id}/invite`);
    expect(reset.body.purpose).toBe('passwort_reset');
    // Nur Admins dürfen Links erzeugen
    const lead = await login(app, 'lead.a@test.local');
    expect((await lead.post(`/api/admin/users/${id}/invite`)).status).toBe(403);
  });

  it('Vorab festgelegter Erstlink (BOOTSTRAP_INVITE_TOKEN): nur der Hash wird gespeichert, Link einmal nutzbar', async () => {
    const preset = 'Vorab_Schluessel_0123456789abcdefXYZ';
    const uid = Number(
      db.prepare(`INSERT INTO users (email, name, role, password_hash, created_at) VALUES ('erst@test.local','Erst','admin','!einladung-offen',?)`).run(new Date().toISOString()).lastInsertRowid,
    );
    createInvite(db, uid, null, 'einladung', preset);
    const row = db.prepare('SELECT token_hash FROM invites WHERE user_id = ? AND used_at IS NULL').get(uid) as { token_hash: string };
    expect(row.token_hash).toBe(crypto.createHash('sha256').update(preset).digest('hex'));
    expect(row.token_hash).not.toContain(preset);
    expect((await request(app).get(`/api/invite/${preset}`)).status).toBe(200);
    expect((await request(app).post(`/api/invite/${preset}`).set(H).send({ password: 'ein-langes-passwort' })).status).toBe(200);
    expect((await request(app).get(`/api/invite/${preset}`)).status).toBe(410);
  });

  it('Strukturimport: Vorschau erkennt Fehler, Übernahme legt Struktur mit Einladungen an', async () => {
    const admin = await login(app, 'admin@test.local');
    const bad = [
      'Name;E-Mail;Rolle;Führungsperson;Karrierestufe;Team',
      'Anja Ast;anja@test.local;Vertriebspartner;bernd@test.local;;Team C',
      'Bernd Baum;bernd@test.local;Vertriebspartner;admin@test.local;;Team C',
      'Carl Kreis;carl@test.local;Teamleiter;dora@test.local;;',
      'Dora Kreis;dora@test.local;Teamleiter;carl@test.local;;',
    ].join('\n');
    const pv = await admin.post('/api/admin/users/import', { csv: bad });
    expect(pv.body.summary.fehler).toBe(3);
    expect(pv.body.rows[0].errors.join(' ')).toContain('Rolle Vertriebspartner');
    expect(pv.body.rows[2].errors.join(' ')).toContain('Kreis');
    expect((await admin.post('/api/admin/users/import', { csv: bad, commit: true })).status).toBe(400);

    const good = [
      'Name;E-Mail;Rolle;Führungsperson (E-Mail);Karrierestufe;Team',
      'Bernd Baum;bernd@test.local;Teamleiter;admin@test.local;Senior-Partner;Team C',
      'Anja Ast;anja@test.local;Vertriebspartner;bernd@test.local;Einsteiger;Team C',
      'Emil Eck;emil@test.local;Vertriebspartner;bernd@test.local;Vertriebspartner;Team C',
    ].join('\n');
    const ok = await admin.post('/api/admin/users/import', { csv: good, commit: true });
    expect(ok.status).toBe(200);
    expect(ok.body.created).toHaveLength(3);
    const bernd = db.prepare('SELECT id, career_level, team_id FROM users WHERE email = ?').get('bernd@test.local') as any;
    expect(bernd.career_level).toBe('senior_partner');
    expect((db.prepare('SELECT manager_id FROM users WHERE email = ?').get('anja@test.local') as any).manager_id).toBe(bernd.id);
    expect((db.prepare('SELECT leader_id FROM teams WHERE id = ?').get(bernd.team_id) as any).leader_id).toBe(bernd.id);
    // Bernd setzt Passwort und sieht seine Unterstruktur
    const agent = request.agent(app);
    await agent.post(`/api/invite/${tokenOf(ok.body.created[0].link)}`).set(H).send({ password: 'bernd-passwort-1' });
    const tree = (await agent.get('/api/structure')).body.nodes.map((n: any) => n.name).sort();
    expect(tree).toEqual(['Anja Ast', 'Bernd Baum', 'Emil Eck']);
    // erneuter Import: Personen „vorhanden“, nichts doppelt
    const again = await admin.post('/api/admin/users/import', { csv: good });
    expect(again.body.summary.vorhanden).toBe(3);
  });

  it('Onboarding nach Vorlage starten – nur Führungskräfte im eigenen Bereich', async () => {
    const lead = await login(app, 'lead.a@test.local');
    const partner = await login(app, 'p.a1@test.local');
    expect((await partner.post('/api/onboarding/plans', { user_id: ids.pA2, start_date: '2026-12-01' })).status).toBe(403);
    expect((await lead.post('/api/onboarding/plans', { user_id: ids.pB1, start_date: '2026-12-01' })).status).toBe(403);
    const r = await lead.post('/api/onboarding/plans', { user_id: ids.pA2, buddy_id: ids.pA1, start_date: '2026-12-01', goal: 'Sicher starten' });
    expect(r.status).toBe(201);
    expect((await lead.post('/api/onboarding/plans', { user_id: ids.pA2, start_date: '2026-12-01' })).status).toBe(400);
    const plan = (await lead.get(`/api/onboarding/plans/${ids.pA2}`)).body.detail;
    expect(plan.items).toHaveLength(17);
    expect(plan.plan.mentor_id).toBe(ids.leadA);
    expect(plan.items.filter((i: any) => i.lesson_id).length).toBe(7);
    expect(plan.items[0].due_date).toBe('2026-12-03');
  });

  it('Kursinhalte pflegen nur als Administrator', async () => {
    const admin = await login(app, 'admin@test.local');
    const lead = await login(app, 'lead.a@test.local');
    const lesson = db.prepare('SELECT id FROM course_lessons LIMIT 1').get() as { id: number };
    const body = { title: 'Zugänge einrichten', summary: 'Neu', video_url: 'https://example.com/video', external_url: 'https://www.skool.com/beispiel', materials: ['Checkliste'], practice_task: 'Testen' };
    expect((await lead.patch(`/api/courses/lessons/${lesson.id}`, body)).status).toBe(403);
    expect((await admin.patch(`/api/courses/lessons/${lesson.id}`, { ...body, video_url: 'keine-url' })).status).toBe(400);
    expect((await admin.patch(`/api/courses/lessons/${lesson.id}`, body)).status).toBe(200);
    const l = db.prepare('SELECT * FROM course_lessons WHERE id = ?').get(lesson.id) as any;
    expect(l.external_url).toBe('https://www.skool.com/beispiel');
  });
});
