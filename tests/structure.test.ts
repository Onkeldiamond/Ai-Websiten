/**
 * Struktur, Perspektiven, Eingang, Onboarding und Vorführfälle – gegen die echten Demo-Daten.
 */
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { openDatabase, type DB } from '../server/db/connection.js';
import { seedDemo } from '../scripts/seed-demo.js';
import { processInbound } from '../server/routes/intake.js';
import { loadUser } from '../server/auth.js';
import { login, makeApp, seedStructure, tmpDbFile } from './helpers.js';
import { berlinDate } from '../server/lib/time.js';

const NOW = new Date('2026-11-27T10:00:00.000Z');
const H = { 'X-Requested-With': 'StrukturCockpit' };

async function as(app: any, persona: string) {
  const agent = request.agent(app);
  const r = await agent.post('/api/demo/switch').set(H).send({ persona });
  expect(r.status).toBe(200);
  return {
    get: (u: string) => agent.get(u),
    post: (u: string, b?: object) => agent.post(u).set(H).send(b ?? {}),
    patch: (u: string, b: object) => agent.patch(u).set(H).send(b),
  };
}
async function asEmail(app: any, email: string) {
  const agent = request.agent(app);
  const r = await agent.post('/api/auth/login').set(H).send({ email, password: 'demo-passwort' });
  expect(r.status).toBe(200);
  return { get: (u: string) => agent.get(u), post: (u: string, b?: object) => agent.post(u).set(H).send(b ?? {}) };
}

describe('Struktur Cockpit – Struktur & Vorführfälle', () => {
  let db: DB;
  let app: ReturnType<typeof createApp>;
  let ids: ReturnType<typeof seedDemo>;
  const Q = 'from=2026-11-01&to=2026-11-27';

  beforeAll(() => {
    db = openDatabase(tmpDbFile());
    ids = db.transaction(() => seedDemo(db, NOW))();
    app = createApp({ db, config: { appName: 'Test', appTagline: '', cookieSecure: false }, now: () => NOW });
  });

  it('Demo-Ansichtswechsel ist eine echte Anmeldung und nur in der Demo verfügbar', async () => {
    const tom = await as(app, 'tom');
    expect((await tom.get('/api/auth/me')).body.user.role).toBe('admin');
    const other = makeApp(tmpDbFile());
    seedStructure(other.db);
    const r = await request(other.app).post('/api/demo/switch').set(H).send({ persona: 'tom' });
    expect(r.status).toBe(404);
  });

  it('Sichtbarkeit folgt der verschachtelten Struktur', async () => {
    const nodes = async (p: string) => ((await (await as(app, p)).get(`/api/structure?${Q}`)).body.nodes as any[]).map((n) => n.name).sort();
    expect((await nodes('tom')).length).toBe(17);
    expect(await nodes('teamleiter')).toEqual(['Elif Demir', 'Jonas Wirth', 'Kim Vogel', 'Lea Hoffmann', 'Markus Feld', 'Nora Fink', 'Paul Brenner', 'Timo Albers']);
    expect(await nodes('partner')).toEqual(['Nora Fink']);
    const paul = await asEmail(app, 'paul.brenner@demo.local');
    const pn = ((await paul.get(`/api/structure?${Q}`)).body.nodes as any[]).map((n) => n.name).sort();
    expect(pn).toEqual(['Elif Demir', 'Nora Fink', 'Paul Brenner', 'Timo Albers']);
  });

  it('Teamleiter sieht keine Kundendetails oder Personen anderer Teams', async () => {
    const markus = await as(app, 'teamleiter');
    const canContact = (db.prepare('SELECT id FROM contacts WHERE owner_id = ? LIMIT 1').get(ids.can) as { id: number }).id;
    expect((await markus.get(`/api/contacts/${canContact}`)).status).toBe(404);
    expect((await markus.get(`/api/structure/people/${ids.sabine}`)).status).toBe(404);
    expect((await markus.get(`/api/structure/people/${ids.nora}`)).status).toBe(200);
    const list = (await markus.get('/api/contacts?limit=500')).body.rows as any[];
    const allowed = new Set([ids.markus, ids.jonas, ids.lea, ids.kim, ids.paul, ids.nora, ids.timo, ids.elif]);
    expect(list.every((c) => allowed.has(c.owner_id))).toBe(true);
    // Metriken für eine fremde Person: abgelehnt
    expect((await markus.get(`/api/metrics/dashboard?${Q}&person_id=${ids.can}&scope=own`)).status).toBe(404);
  });

  it('Summen sind konsistent: Team = eigene + direkte Partner, Unterstruktur = eigene + Unterstrukturen', async () => {
    const tom = await as(app, 'tom');
    const v = async (pid: number, scope: string) =>
      Object.fromEntries(((await tom.get(`/api/metrics/dashboard?${Q}&person_id=${pid}&scope=${scope}`)).body.metrics as any[]).map((m) => [m.key, m.value]));
    const keys = ['contacts_new', 'contacts_contacted', 'appts_booked', 'conversations', 'opps_application', 'opps_won', 'tasks_overdue'];
    const direct = [ids.jonas, ids.lea, ids.kim, ids.paul];
    const own = await v(ids.markus, 'own');
    const team = await v(ids.markus, 'team');
    const struct = await v(ids.markus, 'structure');
    const directOwn = await Promise.all(direct.map((d) => v(d, 'own')));
    const directStruct = await Promise.all(direct.map((d) => v(d, 'structure')));
    for (const k of keys) {
      expect(team[k], k).toBe(own[k] + directOwn.reduce((s, x) => s + x[k], 0));
      expect(struct[k], k).toBe(own[k] + directStruct.reduce((s, x) => s + x[k], 0));
    }
    // Gesamtstruktur Tom = alle sichtbaren Datensätze
    const all = Object.fromEntries(((await tom.get(`/api/metrics/dashboard?${Q}`)).body.metrics as any[]).map((m) => [m.key, m.value]));
    const tomStruct = await v(ids.tom, 'structure');
    for (const k of keys) expect(tomStruct[k], k).toBe(all[k]);
    expect(all.contacts_new).toBeGreaterThan(0);
  });

  it('zeigt beobachtbare Unterstützungshinweise statt Bewertungen', async () => {
    const tom = await as(app, 'tom');
    const hints = async (pid: number) => ((await tom.get(`/api/structure/people/${pid}?${Q}`)).body.hints as any[]).map((h) => h.text);
    expect(await hints(ids.jonas)).toEqual(expect.arrayContaining(['3 überfällige Follow-ups', 'Seit über 60 Tagen kein Entwicklungsgespräch, keines geplant']));
    expect((await hints(ids.mara)).join(' ')).toContain('ohne nächsten Schritt');
    expect((await hints(ids.mara)).join(' ')).toContain('ohne Ergebnis');
    expect(await hints(ids.nora)).toContain('Eine Praxisaufgabe wartet auf Mentorfeedback');
    expect(await hints(ids.timo)).toContain('2 neue Interessenten seit über 2 Tagen ohne Erstkontakt');
    expect(await hints(ids.jana)).toContain('Noch kein nächster Onboarding-Review vereinbart');
  });

  it('Fall 3: Tom vereinbart für Jonas einen Review und eine Aufgabe', async () => {
    const tom = await as(app, 'tom');
    const rv = await tom.post('/api/reviews', { partner_id: ids.jonas, kind: 'entwicklung', scheduled_at: '2026-12-02T16:00:00.000Z', agenda: 'Follow-up-Routine' });
    expect(rv.status).toBe(201);
    const t = await tom.post('/api/tasks', { title: 'Überfällige Follow-ups gemeinsam durchgehen', due_date: '2026-11-30', assignee_id: ids.jonas, related_user_id: ids.jonas });
    expect(t.status).toBe(201);
    const hints = ((await tom.get(`/api/structure/people/${ids.jonas}?${Q}`)).body.hints as any[]).map((h) => h.text);
    expect(hints.join(' ')).not.toContain('Entwicklungsgespräch');
    const jonas = await asEmail(app, 'jonas.wirth@demo.local');
    expect(((await jonas.get('/api/tasks?view=open')).body.rows as any[]).some((x) => x.id === t.body.id)).toBe(true);
    // Markus darf keine Führungsaufgabe zu Can (anderes Team) anlegen
    const markus = await as(app, 'teamleiter');
    expect((await markus.post('/api/tasks', { title: 'x', due_date: '2026-11-30', related_user_id: ids.can })).status).toBe(400);
  });

  it('Fall 1: Eingang simulieren → Zuteilung → Aufgabe → Gespräch → Antrag → Kennzahl ändert sich', async () => {
    const tom = await as(app, 'tom');
    // Gespräch und Antrag werden mit der echten Uhrzeit erfasst → Zeitraum bis heute
    const Q = `from=2026-11-01&to=${berlinDate(new Date()) > '2026-11-27' ? berlinDate(new Date()) : '2026-11-27'}`;
    const before = Object.fromEntries(((await tom.get(`/api/metrics/dashboard?${Q}`)).body.metrics as any[]).map((m) => [m.key, m.value]));
    const sim = await tom.post('/api/intake/simulate', { source: 'webseite' });
    expect(sim.status).toBe(201);
    expect(sim.body.outcome).toBe('neu_angelegt');
    expect(sim.body.rule).toMatch(/^Regel 3/);
    expect(sim.body.task.title).toContain('Erstkontakt');
    const cid = sim.body.contact_id;
    const detail = (await tom.get(`/api/contacts/${cid}`)).body;
    const opp = detail.opportunities[0];
    expect(opp.stage_name).toBe('Neu');
    const conv = await tom.post('/api/activities/conversation', { contact_id: cid, summary: 'Erstgespräch per Telefon, Interesse an Gold-Sparplan.', opportunity_id: opp.id, followup_title: 'Unterlagen-Fragen klären', followup_due: '2026-11-29' });
    expect(conv.status).toBe(201);
    expect(conv.body.stage_moved).toBe(true);
    const antrag = db.prepare(`SELECT id FROM pipeline_stages WHERE key='antrag'`).get() as { id: number };
    const moved = await tom.post(`/api/opportunities/${opp.id}/stage`, { stage_id: antrag.id, note: 'Antrag erfasst' });
    expect(moved.body.application_submitted_at).toBeTruthy();
    const after = Object.fromEntries(((await tom.get(`/api/metrics/dashboard?${Q}`)).body.metrics as any[]).map((m) => [m.key, m.value]));
    expect(after.contacts_new).toBe(before.contacts_new + 1);
    expect(after.contacts_contacted).toBe(before.contacts_contacted + 1);
    expect(after.conversations).toBe(before.conversations + 1);
    expect(after.opps_application).toBe(before.opps_application + 1);
  });

  it('erneute Anmeldung erzeugt keinen zweiten Kontakt', async () => {
    const tom = await as(app, 'tom');
    const count = () => (db.prepare('SELECT COUNT(*) n FROM contacts').get() as { n: number }).n;
    const n0 = count();
    const r = await tom.post('/api/intake/simulate', { mode: 'wiederholt' });
    expect(r.body.outcome).toBe('bestehendem_zugeordnet');
    expect(count()).toBe(n0);
    const inbound = db.prepare('SELECT COUNT(*) n FROM inbound_requests WHERE contact_id = ?').get(r.body.contact_id) as { n: number };
    expect(inbound.n).toBeGreaterThanOrEqual(1);
  });

  it('Zuteilung: Einladende in Einarbeitung → Mentor betreut, Einladende bleibt vermerkt', () => {
    const tomUser = loadUser(db, ids.tom)!;
    const r = processInbound(db, tomUser, { first_name: 'Test', last_name: 'Einladung', email: 'einladung.test@example.com', phone: null, source: 'empfehlung', inviter_id: ids.nora, simulated: true }, NOW);
    expect(r.owner_id).toBe(ids.paul);
    expect(r.rule).toContain('Einarbeitung');
    const c = db.prepare('SELECT inviter_name, owner_id FROM contacts WHERE id = ?').get(r.contact_id) as any;
    expect(c.inviter_name).toBe('Nora Fink');
  });

  it('Fall 2: Lektion bearbeiten, Praxisaufgabe melden, Mentorfeedback – getrennte Nachweise', async () => {
    const nora = await as(app, 'partner');
    const me = (await nora.get('/api/onboarding/me')).body.detail;
    expect(me.plan.mentor_name).toBe('Paul Brenner');
    expect(me.nextReview).toBeTruthy();
    const lessonItem = me.items.find((i: any) => i.title === 'Lektion: Das Erstgespräch strukturieren');
    const practice = me.items.find((i: any) => i.title.startsWith('Übungs-Erstgespräch'));
    // Lektion im Kurs bearbeiten → Lernplan-Schritt erledigt
    expect((await nora.post(`/api/courses/lessons/${lessonItem.lesson_id}/complete`)).status).toBe(200);
    // Praxisaufgabe melden
    expect((await nora.post(`/api/onboarding/items/${practice.id}/complete`, { note: 'Mit Timo geübt.' })).status).toBe(200);
    // Selbst überprüfen ist nicht möglich
    expect((await nora.post(`/api/onboarding/items/${practice.id}/feedback`, { feedback: 'gut', verified: true })).status).toBe(403);
    let d = (await nora.get('/api/onboarding/me')).body.detail;
    expect(d.items.find((i: any) => i.id === lessonItem.id).completed_at).toBeTruthy();
    expect(d.items.find((i: any) => i.id === practice.id).verified_at).toBeNull();
    // Teamleiter (Führungskraft über Paul) gibt Feedback und bestätigt
    const markus = await as(app, 'teamleiter');
    expect((await markus.get('/api/onboarding/plans')).body.rows.some((p: any) => p.plan.user_id === ids.nora)).toBe(true);
    expect((await markus.post(`/api/onboarding/items/${practice.id}/feedback`, { feedback: 'Struktur sitzt, Bedarfsfragen gut gestellt.', verified: true })).status).toBe(200);
    d = (await nora.get('/api/onboarding/me')).body.detail;
    expect(d.items.find((i: any) => i.id === practice.id).verified_at).toBeTruthy();
    // Andere Teams sehen den Plan nicht
    const sabine = await asEmail(app, 'sabine.kurz@demo.local');
    expect((await sabine.get(`/api/onboarding/plans/${ids.nora}`)).status).toBe(404);
  });

  it('Änderungen bleiben nach erneutem Öffnen (neue Verbindung) erhalten', async () => {
    const file = tmpDbFile();
    const d1 = openDatabase(file);
    d1.transaction(() => seedDemo(d1, NOW))();
    const a1 = createApp({ db: d1, config: { appName: 'T', appTagline: '', cookieSecure: false }, now: () => NOW });
    const tom = await as(a1, 'tom');
    const sim = await tom.post('/api/intake/simulate', { source: 'meta_ads' });
    d1.close();
    const d2 = openDatabase(file);
    const a2 = createApp({ db: d2, config: { appName: 'T', appTagline: '', cookieSecure: false }, now: () => NOW });
    const tom2 = await as(a2, 'tom');
    expect((await tom2.get(`/api/contacts/${sim.body.contact_id}`)).status).toBe(200);
    expect((await tom2.get('/api/intake')).body.rows[0].contact_id).toBe(sim.body.contact_id);
  });

  it('Verwaltung verhindert Kreise in der Struktur', async () => {
    const tom = await as(app, 'tom');
    const r = await tom.patch(`/api/admin/users/${ids.markus}`, { manager_id: ids.paul });
    expect(r.status).toBe(400);
    void login;
  });
});
