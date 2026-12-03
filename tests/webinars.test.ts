/** Webinare: Anmeldungen, Teilnahme, Erstkontakt-Zuordnung, Recruiting und Herkunftsfilter. */
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { openDatabase, type DB } from '../server/db/connection.js';
import { seedDemo } from '../scripts/seed-demo.js';
import { tmpDbFile } from './helpers.js';

const NOW = new Date('2026-11-27T10:00:00.000Z');
const H = { 'X-Requested-With': 'StrukturCockpit' };
const Q = 'from=2026-11-01&to=2026-11-27';

async function as(app: any, persona: string) {
  const agent = request.agent(app);
  expect((await agent.post('/api/demo/switch').set(H).send({ persona })).status).toBe(200);
  return { get: (u: string) => agent.get(u), post: (u: string, b?: object) => agent.post(u).set(H).send(b ?? {}), patch: (u: string, b: object) => agent.patch(u).set(H).send(b) };
}
const values = (body: any) => Object.fromEntries(body.metrics.map((m: any) => [m.key, m.value])) as Record<string, number>;

describe('Webinare', () => {
  let db: DB;
  let app: ReturnType<typeof createApp>;
  let ids: ReturnType<typeof seedDemo>;

  beforeAll(() => {
    db = openDatabase(tmpDbFile());
    ids = db.transaction(() => seedDemo(db, NOW))();
    app = createApp({ db, config: { appName: 'Test', appTagline: '', cookieSecure: false }, now: () => NOW });
  });

  it('listet Produkt- und Recruiting-Webinare mit plausiblen Teilnahmezahlen', async () => {
    const tom = await as(app, 'tom');
    const rows = (await tom.get('/api/webinars')).body.rows as any[];
    expect(rows.filter((w) => w.kind === 'produkt')).toHaveLength(4);
    expect(rows.filter((w) => w.kind === 'recruiting')).toHaveLength(3);
    for (const w of rows) {
      expect(w.stats.attended).toBeLessThanOrEqual(w.stats.registrations);
      expect(w.stats.stayed).toBeLessThanOrEqual(w.stats.attended);
      expect(w.stats.new_contacts).toBeLessThanOrEqual(w.stats.registrations);
      if (!w.stats.past) {
        expect(w.stats.attendance_rate).toBeNull();
        expect(w.stats.attended).toBe(0);
      }
    }
    const pastProduct = rows.filter((w) => w.kind === 'produkt' && w.stats.past);
    expect(pastProduct.every((w) => w.stats.registrations > 0)).toBe(true);
    // Mehrfach-Anmeldungen: Anmeldungen > neue Kontakte beim Webinar mit zusätzlichen Anmeldungen
    expect(pastProduct.some((w) => w.stats.registrations > w.stats.new_contacts)).toBe(true);
    // Summe der Erstkontakte = alle Kontakte mit Webinar-Herkunft
    const total = (db.prepare('SELECT COUNT(*) n FROM contacts WHERE origin_webinar_id IS NOT NULL').get() as { n: number }).n;
    expect(rows.reduce((s, w) => s + w.stats.new_contacts, 0)).toBe(total);
  });

  it('Herkunftsfilter: Webinar-Leads + andere Leads = Gesamt; Produkt + Recruiting = Webinar', async () => {
    const tom = await as(app, 'tom');
    const all = values((await tom.get(`/api/metrics/dashboard?${Q}`)).body);
    const web = values((await tom.get(`/api/metrics/dashboard?${Q}&origin=webinar`)).body);
    const other = values((await tom.get(`/api/metrics/dashboard?${Q}&origin=other`)).body);
    const prod = values((await tom.get(`/api/metrics/dashboard?${Q}&origin=produkt`)).body);
    const rec = values((await tom.get(`/api/metrics/dashboard?${Q}&origin=recruiting`)).body);
    for (const k of ['contacts_new', 'contacts_contacted', 'appts_attended', 'opps_application', 'opps_won', 'recruits_won']) {
      expect(web[k] + other[k], k).toBe(all[k]);
      expect(prod[k] + rec[k], k).toBe(web[k]);
    }
    expect(web.contacts_new).toBeGreaterThan(0);
    expect(rec.recruits_won).toBe(3); // Nora, Jana, Mehmet
    // Drilldown stimmt mit der Zahl überein
    const recs = (await tom.get(`/api/metrics/records/recruits_won?${Q}&origin=recruiting`)).body.rows.map((r: any) => r.title).sort();
    expect(recs).toEqual(['Jana Roth', 'Mehmet Kaya', 'Nora Fink']);
  });

  it('Recruiting-Webinar zeigt Kennenlerngespräche und neue Partner; Kontakt verweist auf den Zugang', async () => {
    const tom = await as(app, 'tom');
    const rows = (await tom.get('/api/webinars')).body.rows as any[];
    const first = rows.filter((w) => w.kind === 'recruiting').sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1))[0];
    expect(first.stats.partners).toBe(2);
    expect(first.stats.talks).toBe(3);
    const detail = (await tom.get(`/api/webinars/${first.id}`)).body;
    const nora = detail.registrations.find((r: any) => r.contact_name === 'Nora Fink');
    expect(nora.recruiting_status).toBe('partner_geworden');
    const contact = (await tom.get(`/api/contacts/${nora.contact_id}`)).body;
    expect(contact.partnerUser.name).toBe('Nora Fink');
    expect(contact.webinars[0].is_origin).toBe(1);
  });

  it('Partner sieht nur Anmeldungen der eigenen Kontakte', async () => {
    const nora = await as(app, 'partner');
    const tom = await as(app, 'tom');
    const p = (await tom.get('/api/webinars')).body.rows.find((w: any) => w.kind === 'produkt' && w.stats.past);
    const mine = (await nora.get(`/api/webinars/${p.id}`)).body.registrations as any[];
    expect(mine.every((r) => r.owner_id === ids.nora)).toBe(true);
    const all = (await tom.get(`/api/webinars/${p.id}`)).body.registrations as any[];
    expect(all.length).toBeGreaterThan(mine.length);
    // Teilnahme bei fremdem Kontakt ändern: nicht gefunden
    const foreign = all.find((r) => r.owner_id !== ids.nora);
    expect((await nora.patch(`/api/webinars/registrations/${foreign.id}`, { attended: true })).status).toBe(404);
    // Webinare anlegen nur Admin
    expect((await nora.post('/api/webinars', { title: 'x', kind: 'produkt', starts_at: '2026-12-10T18:00:00Z' })).status).toBe(403);
  });

  it('erneute Anmeldung über den Eingang ergänzt nur die Webinar-Historie', async () => {
    const tom = await as(app, 'tom');
    const count = () => (db.prepare('SELECT COUNT(*) n FROM contacts').get() as { n: number }).n;
    const regs = () => (db.prepare('SELECT COUNT(*) n FROM webinar_registrations').get() as { n: number }).n;
    const [c0, r0] = [count(), regs()];
    const r = await tom.post('/api/intake/simulate', { mode: 'wiederholt' });
    expect(r.body.outcome).toBe('bestehendem_zugeordnet');
    expect(count()).toBe(c0);
    expect(regs()).toBeGreaterThanOrEqual(r0); // neue Anmeldung, sofern noch nicht zu diesem Webinar angemeldet
    // Neue Anfrage über Karriere-Webinar: Recruiting-Status „interessiert“ und Zuordnung zum anstehenden Webinar
    const k = await tom.post('/api/intake/simulate', { source: 'karriere_webinar' });
    const c = db.prepare('SELECT recruiting_status, origin_webinar_id FROM contacts WHERE id = ?').get(k.body.contact_id) as any;
    expect(c.recruiting_status).toBe('interessiert');
    const w = db.prepare('SELECT kind, starts_at FROM webinars WHERE id = ?').get(c.origin_webinar_id) as any;
    expect(w.kind).toBe('recruiting');
    expect(w.starts_at > NOW.toISOString()).toBe(true);
  });

  it('Recruiting-Status setzen und CSV-Import einer Teilnehmerliste', async () => {
    const markus = await as(app, 'teamleiter');
    const own = db.prepare(`SELECT id FROM contacts WHERE owner_id = ? AND recruiting_status = 'kennenlernen' LIMIT 1`).get(ids.markus) as { id: number };
    expect((await markus.patch(`/api/contacts/${own.id}/recruiting`, { status: 'partner_geworden', partner_user_id: ids.can })).status).toBe(400);
    const ok = await markus.patch(`/api/contacts/${own.id}/recruiting`, { status: 'partner_geworden' });
    expect(ok.body.recruiting_status).toBe('partner_geworden');

    const tom = await as(app, 'tom');
    const wid = (await tom.post('/api/webinars', { title: 'Test-Webinar', kind: 'produkt', starts_at: '2026-11-20T18:00:00Z' })).body.id;
    const known = db.prepare('SELECT email FROM contacts WHERE email IS NOT NULL LIMIT 1').get() as { email: string };
    const csv = ['Vorname;Nachname;E-Mail;Live;Bis zum Ende', 'Neu;Teilnehmer;neu.teilnehmer@example.com;ja;nein', `Alt;Bekannt;${known.email};ja;ja`].join('\n');
    const r = await tom.post('/api/import/contacts', { csv, commit: true, webinar_id: wid });
    expect(r.body.created).toBe(1);
    expect(r.body.registered).toBe(2);
    const detail = (await tom.get(`/api/webinars/${wid}`)).body;
    expect(detail.stats).toMatchObject({ registrations: 2, attended: 2, stayed: 1, new_contacts: 1 });
  });
});
