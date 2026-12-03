/**
 * Erstellt die DEMO-Datenbank neu – ausschließlich mit FIKTIVEN Daten.
 * Aufruf: npm run demo:reset
 *
 * Sicherheitsregel: Das Skript arbeitet nur auf einer Datei, die als Demo
 * markiert ist (meta.mode = 'demo') oder noch nicht existiert.
 *
 * Struktur (fiktiv):
 *   Tom (Demo) – Strukturleitung
 *   ├─ Markus Feld (Team Nord)
 *   │   ├─ Jonas Wirth, Lea Hoffmann, Kim Vogel (in Einarbeitung)
 *   │   └─ Paul Brenner (Unterteam Nord-Ost)
 *   │        └─ Nora Fink (in Einarbeitung), Timo Albers, Elif Demir
 *   ├─ Sabine Kurz (Team Süd)
 *   │   ├─ Can Yilmaz, Mara Engel
 *   │   └─ Felix Lang (Unterteam Süd-West)
 *   │        └─ Jana Roth (in Einarbeitung), Ole Peters
 *   └─ Lisa Brandt, Ben Kraus (direkt bei Tom)
 */
import fs from 'node:fs';
import { hashPassword } from '../server/auth.js';
import { loadEnv } from '../server/config.js';
import { getMeta, openDatabase, setMeta, type DB } from '../server/db/connection.js';
import { normalizeEmail, normalizePhone } from '../server/lib/normalize.js';
import { addDays, berlinDate, dayStartUtc } from '../server/lib/time.js';
import { registerForWebinar } from '../server/routes/webinars.js';

export const DEMO_PASSWORD = 'demo-passwort';

type Special = 'overdue' | 'nofollow' | 'noresult' | 'uncontacted';

export function seedDemo(db: DB, now = new Date()) {
  setMeta(db, 'mode', 'demo');
  let seed = 20261127;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const iso = (t: number) => new Date(t).toISOString();
  const H = 3600000;
  const D = 86400000;
  const T = now.getTime();
  const today = berlinDate(now);
  const pw = hashPassword(DEMO_PASSWORD);
  const ts = iso(T - 120 * D);
  const clamp = (t: number) => Math.min(t, T - 10 * 60000);
  /** Zeitpunkt auf eine Berliner Uhrzeit am selben Tag setzen (z. B. 18 = 18:00 Uhr). */
  const atHour = (t: number, h: number) => Date.parse(dayStartUtc(berlinDate(new Date(t)))) + h * H;

  // ------------------------------------------------------------ Teams & Personen
  const team = (name: string) => Number(db.prepare('INSERT INTO teams (name, created_at) VALUES (?,?)').run(name, ts).lastInsertRowid);
  const tDir = team('Direktion');
  const tNord = team('Team Nord');
  const tNordOst = team('Team Nord-Ost');
  const tSued = team('Team Süd');
  const tSuedWest = team('Team Süd-West');

  const insUser = db.prepare(
    'INSERT INTO users (email, name, role, team_id, manager_id, career_level, password_hash, created_at) VALUES (?,?,?,?,?,?,?,?)',
  );
  const user = (email: string, name: string, role: string, teamId: number, manager: number | null, level: string, createdDaysAgo = 120) =>
    Number(insUser.run(email, name, role, teamId, manager, level, pw, iso(T - createdDaysAgo * D)).lastInsertRowid);

  const tom = user('tom@demo.local', 'Tom (Demo)', 'admin', tDir, null, 'direktor');
  const markus = user('markus.feld@demo.local', 'Markus Feld', 'teamleiter', tDir, tom, 'teamleiter');
  const sabine = user('sabine.kurz@demo.local', 'Sabine Kurz', 'teamleiter', tDir, tom, 'teamleiter');
  const lisa = user('lisa.brandt@demo.local', 'Lisa Brandt', 'partner', tDir, tom, 'senior_partner');
  const ben = user('ben.kraus@demo.local', 'Ben Kraus', 'partner', tDir, tom, 'partner', 70);
  const jonas = user('jonas.wirth@demo.local', 'Jonas Wirth', 'partner', tNord, markus, 'partner');
  const lea = user('lea.hoffmann@demo.local', 'Lea Hoffmann', 'partner', tNord, markus, 'senior_partner');
  const kim = user('kim.vogel@demo.local', 'Kim Vogel', 'partner', tNord, markus, 'einsteiger', 25);
  // Paul führt ein Unterteam, ist aber (noch) Senior-Partner: Stufe ≠ Führungsverantwortung
  const paul = user('paul.brenner@demo.local', 'Paul Brenner', 'teamleiter', tNord, markus, 'senior_partner');
  const nora = user('nora.fink@demo.local', 'Nora Fink', 'partner', tNordOst, paul, 'einsteiger', 10);
  const timo = user('timo.albers@demo.local', 'Timo Albers', 'partner', tNordOst, paul, 'partner');
  const elif = user('elif.demir@demo.local', 'Elif Demir', 'partner', tNordOst, paul, 'partner');
  const can = user('can.yilmaz@demo.local', 'Can Yilmaz', 'partner', tSued, sabine, 'partner');
  const mara = user('mara.engel@demo.local', 'Mara Engel', 'partner', tSued, sabine, 'partner');
  // Felix führt ein Unterteam mit der Stufe „Vertriebspartner“
  const felix = user('felix.lang@demo.local', 'Felix Lang', 'teamleiter', tSued, sabine, 'partner');
  const jana = user('jana.roth@demo.local', 'Jana Roth', 'partner', tSuedWest, felix, 'einsteiger', 13);
  const ole = user('ole.peters@demo.local', 'Ole Peters', 'partner', tSuedWest, felix, 'partner');

  const setLeader = db.prepare('UPDATE teams SET leader_id = ? WHERE id = ?');
  setLeader.run(tom, tDir);
  setLeader.run(markus, tNord);
  setLeader.run(paul, tNordOst);
  setLeader.run(sabine, tSued);
  setLeader.run(felix, tSuedWest);
  setMeta(db, 'demo_personas', JSON.stringify({ tom: 'tom@demo.local', teamleiter: 'markus.feld@demo.local', partner: 'nora.fink@demo.local' }));

  const teamOf = (id: number) => (db.prepare('SELECT team_id FROM users WHERE id = ?').get(id) as { team_id: number }).team_id;
  const nameOf = (id: number) => (db.prepare('SELECT name FROM users WHERE id = ?').get(id) as { name: string }).name;

  // ------------------------------------------------------------ Kontakte & Vertrieb
  const firstNames = ['Lukas', 'Sophie', 'Felix', 'Marie', 'Paul', 'Emma', 'Tim', 'Laura', 'Jan', 'Julia', 'David', 'Nina', 'Simon', 'Clara', 'Ben', 'Hannah', 'Erik', 'Lena', 'Moritz', 'Carla', 'Niklas', 'Ida', 'Tobias', 'Greta', 'Florian', 'Paula', 'Daniel', 'Frieda', 'Max', 'Alina', 'Jakob', 'Mila'];
  const lastNames = ['Albrecht', 'Brandt', 'Conrad', 'Dietz', 'Ebert', 'Franke', 'Graf', 'Hahn', 'Imhof', 'Jäger', 'Kessler', 'Lorenz', 'Martens', 'Nowak', 'Otto', 'Pohl', 'Quast', 'Roth', 'Sauer', 'Thiel', 'Ulrich', 'Vogt', 'Winter', 'Zander'];
  const stages = db.prepare('SELECT id, key FROM pipeline_stages ORDER BY sort_order').all() as { id: number; key: string }[];
  const S = Object.fromEntries(stages.map((s) => [s.key, s.id]));
  const order = ['neu', 'kontaktiert', 'termin', 'gespraech', 'antrag'];
  const SOURCES = ['produkt_webinar', 'produkt_webinar', 'empfehlung', 'empfehlung', 'webseite', 'meta_ads', 'eigenkontakt'];

  const insContact = db.prepare(
    `INSERT INTO contacts (first_name,last_name,email,email_normalized,phone,phone_normalized,source,owner_id,team_id,inviter_name,group_code,webinar_origin,first_contacted_at,created_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insOpp = db.prepare(
    `INSERT INTO opportunities (contact_id,title,product,stage_id,owner_id,team_id,next_step,next_step_due,lost_reason,monthly_rate_cents,application_submitted_at,won_at,lost_at,stage_changed_at,created_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insChange = db.prepare('INSERT INTO stage_changes (opportunity_id,from_stage_id,to_stage_id,changed_by,changed_at,note) VALUES (?,?,?,?,?,?)');
  const insAppt = db.prepare(
    `INSERT INTO appointments (contact_id,opportunity_id,owner_id,team_id,title,kind,channel,starts_at,duration_min,status,confirmed_at,status_changed_at,notes,created_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insTask = db.prepare(
    `INSERT INTO tasks (contact_id,opportunity_id,title,details,due_date,assignee_id,team_id,related_user_id,completed_at,completed_by,created_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insAct = db.prepare('INSERT INTO activities (contact_id,opportunity_id,type,body,occurred_at,user_id,created_at) VALUES (?,?,?,?,?,?,?)');
  const insInbound = db.prepare(
    `INSERT INTO inbound_requests (contact_id, source, received_at, inviter_name, inviter_id, group_code, campaign, outcome, assigned_to, rule, is_simulated, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
  );
  const allPeople = [markus, sabine, lisa, ben, jonas, lea, kim, paul, nora, timo, elif, can, mara, felix, jana, ole];

  // ------------------------------------------------------------ Webinare (fiktiv)
  const insWebinar = db.prepare('INSERT INTO webinars (title, kind, starts_at, group_code, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?)');
  const webinar = (title: string, kind: string, days: number, code: string) =>
    ({ id: Number(insWebinar.run(title, kind, iso(atHour(T + days * D, 19)), code, 'Beispiel-Webinar (fiktive Daten)', tom, iso(T - 60 * D)).lastInsertRowid), at: atHour(T + days * D, 19) });
  const productWebinars = [
    webinar('Vermögen neu denken – Grundlagen', 'produkt', -45, 'VND-A'),
    webinar('Vermögen neu denken – Sparplan verstehen', 'produkt', -24, 'VND-B'),
    webinar('Vermögen neu denken – Fragen & Antworten', 'produkt', -4, 'VND-C'),
    webinar('Vermögen neu denken – Grundlagen', 'produkt', 9, 'VND-D'),
  ];
  const recruitingWebinars = [
    webinar('Karriere-Webinar: Nebenberuflich starten', 'recruiting', -38, 'KAR-A'),
    webinar('Karriere-Webinar: Nebenberuflich starten', 'recruiting', -12, 'KAR-B'),
    webinar('Karriere-Webinar: Nebenberuflich starten', 'recruiting', 16, 'KAR-C'),
  ];
  /** Webinar, zu dem sich jemand zum Zeitpunkt t angemeldet hat: das nächste danach. */
  const nextWebinar = (list: { id: number; at: number }[], t: number) => list.find((w) => w.at >= t) ?? list[list.length - 1];
  let n = 0;

  const makeContact = (owner: number, special?: Special, forcedFinal?: string) => {
    n++;
    const fn = firstNames[n % firstNames.length];
    const ln = pick(lastNames);
    const tm = teamOf(owner);
    const r = rnd();
    let finalKey =
      forcedFinal ??
      (r < 0.1 ? 'neu' : r < 0.26 ? 'kontaktiert' : r < 0.42 ? 'termin' : r < 0.56 ? 'gespraech' : r < 0.7 ? 'antrag' : r < 0.85 ? 'abgeschlossen' : 'verloren');
    if (special === 'overdue' || special === 'nofollow') finalKey = forcedFinal ?? pick(['kontaktiert', 'gespraech']);
    if (special === 'noresult') finalKey = 'termin';
    if (special === 'uncontacted') finalKey = 'neu';
    let created = T - int(1, 55) * D - int(1, 10) * H;
    if (finalKey === 'neu') created = special === 'uncontacted' ? T - int(4, 6) * D : T - int(2, 30) * H;
    const source = pick(SOURCES);
    const email = `${fn}.${ln}${n}@example.com`.toLowerCase().replace('ä', 'ae');
    const phone = rnd() < 0.7 ? `0170 ${int(1000000, 9999999)}` : null;
    const inviter = source === 'empfehlung' || (source === 'produkt_webinar' && rnd() < 0.5) ? pick(allPeople) : null;
    const isWebinar = source === 'produkt_webinar';

    const steps =
      finalKey === 'abgeschlossen' ? [...order, 'abgeschlossen']
      : finalKey === 'verloren' ? [...order.slice(0, int(1, 4)), 'verloren']
      : order.slice(0, order.indexOf(finalKey) + 1);
    let t = created + int(2, 8) * H;
    const times: number[] = [];
    for (const _ of steps) {
      times.push(clamp(t));
      t += int(1, 4) * D + int(0, 8) * H;
    }
    const firstContact = steps.length > 1 ? iso(times[1]) : null;
    const cid = Number(
      insContact.run(fn, ln, email, normalizeEmail(email), phone, normalizePhone(phone), source, owner, tm, inviter ? nameOf(inviter) : null,
        isWebinar ? 'VND-' + (tm === tSued || tm === tSuedWest ? 'SUED' : 'NORD') : null,
        isWebinar ? 'Vermögen neu denken – Produkt-Webinar (Beispiel)' : null, firstContact, owner, iso(created), iso(created)).lastInsertRowid,
    );
    if (isWebinar) {
      const w = nextWebinar(productWebinars, created);
      const past = w.at < T;
      const attended = past && (steps.length >= 3 || rnd() < 0.55);
      registerForWebinar(db, { webinar_id: w.id, contact_id: cid, registered_at: iso(created), inviter_name: inviter ? nameOf(inviter) : null, attended, stayed_to_end: attended && rnd() < 0.82, is_origin: true });
    }
    if (source !== 'eigenkontakt') {
      insInbound.run(cid, source, iso(created), inviter ? nameOf(inviter) : null, inviter, isWebinar ? 'VND' : null, isWebinar ? 'Vermögen neu denken (Beispiel)' : null,
        'neu_angelegt', owner, 'Beispieleingang aus der Vergangenheit (fiktiv)', tom);
      insAct.run(cid, null, 'eingang', `Eingang über ${source.replace('_', '-')} (Beispieldaten).`, iso(created), owner, iso(created));
    }
    if (firstContact) insAct.run(cid, null, pick(['anruf', 'whatsapp', 'email']), pick(['Erstkontakt, Interesse an Grundlagen des Sparplans.', 'Kurz telefoniert, Rückfragen zu Lagerung und Kosten notiert.', 'Per WhatsApp gemeldet, Termin angeboten.']), firstContact, owner, firstContact);

    const appIdx = steps.indexOf('antrag');
    const appAt = appIdx >= 0 ? iso(times[appIdx]) : null;
    const lastT = times[times.length - 1];
    const open = !['abgeschlossen', 'verloren'].includes(finalKey);
    let nextStep: string | null = open ? pick(['Rückfragen klären', 'Gesprächstermin abstimmen', 'Antragsunterlagen besprechen']) : null;
    let nextDue: string | null = null;
    let needsTask = false;
    if (open && finalKey !== 'termin' && finalKey !== 'neu') {
      if (special === 'nofollow') nextDue = addDays(today, -int(3, 8));
      else if (special !== 'overdue' && rnd() < 0.4) nextDue = addDays(today, int(1, 10));
      else if (special !== 'overdue') needsTask = true;
    }
    if (finalKey === 'neu') nextStep = 'Erstkontakt aufnehmen';
    if (special === 'noresult') nextDue = addDays(today, 3);
    const oppId = Number(
      insOpp.run(cid, 'Edelmetall-Sparplan', pick(['Sparplan Gold', 'Sparplan Gold/Silber', 'Sparplan Silber']), S[finalKey], owner, tm, nextStep, nextDue,
        finalKey === 'verloren' ? pick(['Kein Bedarf', 'Anderer Anbieter', 'Kein Budget / zu hohe Sparrate', 'Nicht mehr erreichbar']) : null,
        appIdx >= 0 ? int(5, 30) * 1000 : null, appAt, finalKey === 'abgeschlossen' ? iso(lastT) : null, finalKey === 'verloren' ? iso(lastT) : null,
        iso(lastT), owner, iso(times[0]), iso(lastT)).lastInsertRowid,
    );
    steps.forEach((k, idx) => insChange.run(oppId, idx === 0 ? null : S[steps[idx - 1]], S[k], owner, iso(times[idx]), idx === 0 ? 'Verkaufschance angelegt' : null));

    const tIdx = steps.indexOf('termin');
    if (tIdx >= 0) {
      const booked = times[tIdx];
      let starts = booked + int(1, 5) * D + int(0, 6) * H;
      let status: string;
      if (special === 'noresult') {
        starts = atHour(T - 2 * D, 18);
        status = 'bestaetigt';
      } else if (finalKey === 'termin') {
        starts = atHour(T + int(1, 7) * D, int(17, 20));
        status = pick(['geplant', 'bestaetigt', 'bestaetigt']);
      } else if (steps.includes('gespraech')) {
        starts = Math.min(atHour(starts, int(17, 20)), times[steps.indexOf('gespraech')] - H);
        status = 'wahrgenommen';
      } else {
        starts = atHour(Math.min(starts, T - D), int(17, 20));
        status = pick(['nicht_erschienen', 'abgesagt']);
      }
      const confirmed = status === 'wahrgenommen' || status === 'bestaetigt' || (status === 'nicht_erschienen' && rnd() < 0.5) ? iso(booked + 6 * H) : null;
      insAppt.run(cid, oppId, owner, tm, 'Erstgespräch Sparplan', 'erstgespraech', pick(['zoom', 'zoom', 'telefon', 'vor_ort']), iso(starts), 45, status, confirmed,
        iso(Math.min(starts, T)), null, owner, iso(booked), iso(booked));
    }
    const gIdx = steps.indexOf('gespraech');
    if (gIdx >= 0)
      insAct.run(cid, oppId, 'gespraech', pick(['Beratungsgespräch geführt: Ziele, monatlicher Spielraum und Fragen zur Lagerung besprochen.', 'Gespräch durchgeführt, Unterschiede Gold/Silber erklärt, Bedenkzeit vereinbart.', 'Gespräch mit Partnerin des Interessenten, offene Fragen zur Laufzeit notiert.']),
        iso(times[gIdx]), owner, iso(times[gIdx]));

    if (finalKey === 'neu') insTask.run(cid, oppId, 'Erstkontakt aufnehmen (innerhalb von 24 Stunden)', null, special === 'uncontacted' ? addDays(today, -3) : today, owner, tm, null, null, null, owner, iso(created), iso(created));
    if (needsTask) insTask.run(cid, oppId, pick(['Nachfassen nach Gespräch', 'Rückruf', 'Fragen zu Lagerung beantworten']), null, addDays(today, int(0, 8)), owner, tm, null, null, null, owner, iso(lastT), iso(lastT));
    if (special === 'overdue') insTask.run(cid, oppId, pick(['Nachfassen nach Gespräch', 'Rückruf vereinbart', 'Unterlagen-Fragen klären']), null, addDays(today, -int(2, 6)), owner, tm, null, null, null, owner, iso(lastT), iso(lastT));
    if (rnd() < 0.4 && steps.length > 1) {
      const done = clamp(times[1] + D);
      insTask.run(cid, oppId, 'Gesprächsnotiz vervollständigen', null, berlinDate(new Date(times[1])), owner, tm, null, iso(done), owner, owner, iso(times[0]), iso(done));
    }
    return cid;
  };

  const plan: [number, number, Special[]][] = [
    [tom, 3, []],
    [markus, 5, []],
    [sabine, 5, []],
    [lisa, 6, []],
    [ben, 4, []],
    [jonas, 6, ['overdue', 'overdue', 'overdue']], // Fall 3: drei überfällige Follow-ups
    [lea, 7, []],
    [kim, 3, []],
    [paul, 4, []],
    [nora, 2, []],
    [timo, 4, ['uncontacted', 'uncontacted']],
    [elif, 4, ['nofollow']],
    [can, 6, ['overdue']],
    [mara, 2, ['nofollow', 'nofollow', 'noresult']],
    [felix, 4, []],
    [jana, 1, []],
    [ole, 4, ['overdue', 'overdue']],
  ];
  const contactsByOwner = new Map<number, number[]>();
  for (const [owner, count, specials] of plan) {
    const ids: number[] = [];
    for (const sp of specials) ids.push(makeContact(owner, sp));
    for (let i = 0; i < count; i++) ids.push(makeContact(owner));
    contactsByOwner.set(owner, ids);
  }
  // Weitere Webinar-Anmeldungen ohne Verkaufschance (angemeldet, teils nicht erschienen, nachgefasst)
  const followers = [lisa, ben, jonas, lea, timo, elif, can, ole];
  const extraNames = ['Anja', 'Bruno', 'Celine', 'Dennis', 'Eva', 'Fabian', 'Gina', 'Hugo', 'Iris', 'Jens', 'Katrin', 'Lars', 'Merle', 'Nils', 'Olga', 'Pia'];
  let ex = 0;
  productWebinars.forEach((w, wi) => {
    const count = wi === 3 ? 6 : 9;
    for (let i = 0; i < count; i++) {
      const owner = followers[(ex + i) % followers.length];
      const fn = extraNames[ex % extraNames.length];
      const ln = pick(lastNames);
      ex++;
      const past = w.at < T;
      const created = past ? w.at - int(2, 9) * D : T - int(4, 36) * H;
      const email = `${fn}.${ln}.w${ex}@example.com`.toLowerCase().replace('ä', 'ae');
      const attended = past && rnd() < 0.5;
      const contacted = past ? iso(clamp(w.at + int(1, 3) * D)) : null;
      const archived = past && !attended && rnd() < 0.5;
      const cid = Number(
        insContact.run(fn, ln, email, normalizeEmail(email), null, null, 'produkt_webinar', owner, teamOf(owner), null, w === productWebinars[0] ? 'VND-A' : 'VND',
          'Vermögen neu denken (Beispiel)', contacted, owner, iso(created), iso(created)).lastInsertRowid,
      );
      if (archived) db.prepare(`UPDATE contacts SET archived_at = ?, archive_reason = 'kein_interesse', archived_by = ? WHERE id = ?`).run(contacted, owner, cid);
      registerForWebinar(db, { webinar_id: w.id, contact_id: cid, registered_at: iso(created), attended, stayed_to_end: attended && rnd() < 0.7, is_origin: true });
      insInbound.run(cid, 'produkt_webinar', iso(created), null, null, 'VND', 'Vermögen neu denken (Beispiel)', 'neu_angelegt', owner, 'Beispieleingang aus der Vergangenheit (fiktiv)', tom);
      if (contacted) insAct.run(cid, null, 'anruf', attended ? 'Nach dem Webinar angerufen, aktuell kein Bedarf – später erneut melden.' : 'Nicht erschienen, Aufzeichnung angeboten.', contacted, owner, contacted);
    }
  });
  // Bestehende Kontakte, die sich zusätzlich zu einem späteren Webinar angemeldet haben (Historie, keine neue Zuordnung)
  for (const cid of (db.prepare(`SELECT id FROM contacts WHERE source = 'empfehlung' ORDER BY id LIMIT 4`).all() as { id: number }[]).map((r) => r.id))
    registerForWebinar(db, { webinar_id: productWebinars[2].id, contact_id: cid, registered_at: iso(productWebinars[2].at - 3 * D), attended: true, stayed_to_end: true });

  // Recruiting-Interessenten aus den Karriere-Webinaren
  const recruit = (w: { id: number; at: number }, fn: string, ln: string, owner: number, status: string | null, changedDaysAgo: number | null, partnerUser: number | null = null) => {
    const past = w.at < T;
    const created = past ? w.at - int(2, 8) * D : T - int(4, 30) * H;
    const email = `${fn}.${ln}.karriere@example.com`.toLowerCase().replace('ö', 'oe');
    const contacted = past ? iso(clamp(w.at + D)) : null;
    const cid = Number(
      insContact.run(fn, ln, email, normalizeEmail(email), null, null, 'karriere_webinar', owner, teamOf(owner), null, 'KAR', 'Karriere-Webinar (Beispiel)', contacted, owner, iso(created), iso(created)).lastInsertRowid,
    );
    const changed = changedDaysAgo === null ? iso(created) : iso(T - changedDaysAgo * D);
    db.prepare('UPDATE contacts SET recruiting_status = ?, recruiting_changed_at = ?, partner_user_id = ? WHERE id = ?').run(status, changed, partnerUser, cid);
    if (status === 'kein_interesse') db.prepare(`UPDATE contacts SET archived_at = ?, archive_reason = 'kein_interesse', archived_by = ? WHERE id = ?`).run(changed, owner, cid);
    const attended = past && status !== null && status !== 'interessiert' ? true : past && rnd() < 0.5;
    registerForWebinar(db, { webinar_id: w.id, contact_id: cid, registered_at: iso(created), attended, stayed_to_end: attended && status !== 'kein_interesse', is_origin: true });
    insInbound.run(cid, 'karriere_webinar', iso(created), null, null, 'KAR', 'Karriere-Webinar (Beispiel)', 'neu_angelegt', owner,
      'Regel 2: Karriere-Interessenten gehen an eine Führungskraft (Beispiel).', tom);
    if (contacted) insAct.run(cid, null, 'zoom', status === 'partner_geworden' ? 'Kennenlerngespräch geführt, Einstieg als Partnerin/Partner besprochen.' : 'Nach dem Karriere-Webinar Kontakt aufgenommen.', contacted, owner, contacted);
    return cid;
  };
  const [r1, r2, r3] = recruitingWebinars;
  recruit(r1, 'Nora', 'Fink', paul, 'partner_geworden', 11, nora);
  recruit(r1, 'Jana', 'Roth', felix, 'partner_geworden', 14, jana);
  recruit(r1, 'Tilo', 'Brandt', markus, 'kennenlernen', 20);
  recruit(r1, 'Sven', 'Albrecht', sabine, 'kein_interesse', 30);
  recruit(r1, 'Ute', 'Graf', markus, 'kein_interesse', 31);
  recruit(r1, 'Rafael', 'Ebert', felix, 'kein_interesse', 29);
  recruit(r1, 'Kerstin', 'Lorenz', sabine, 'interessiert', null);
  recruit(r2, 'Mehmet', 'Kaya', markus, 'partner_geworden', 3);
  recruit(r2, 'Selin', 'Otto', sabine, 'kennenlernen', 6);
  recruit(r2, 'Bastian', 'Pohl', paul, 'kennenlernen', 5);
  recruit(r2, 'Vanessa', 'Thiel', felix, 'interessiert', null);
  recruit(r2, 'Marco', 'Winter', tom, 'interessiert', null);
  recruit(r2, 'Ilka', 'Sauer', sabine, 'kein_interesse', 8);
  recruit(r3, 'Pascal', 'Vogt', markus, 'interessiert', null);
  recruit(r3, 'Leonie', 'Hahn', sabine, 'interessiert', null);
  recruit(r3, 'Tom', 'Zander', felix, 'interessiert', null);

  // Nora: ein frischer Interessent mit offener Erstkontakt-Aufgabe für „Mein Tag“
  makeContact(nora, undefined, 'neu');

  // Erneute Webinar-Anmeldung einer bekannten Person (kein neuer Kontakt)
  const leaContact = contactsByOwner.get(lea)![0];
  insInbound.run(leaContact, 'produkt_webinar', iso(T - 3 * D), null, null, 'VND', 'Vermögen neu denken – Folgetermin (Beispiel)', 'bestehendem_zugeordnet', lea,
    'Bekannte E-Mail-Adresse → dem bestehenden Kontakt zugeordnet, kein neuer Kontakt angelegt.', tom);
  insAct.run(leaContact, null, 'eingang', 'Erneute Anmeldung über Produkt-Webinar (Beispieldaten). Dem bestehenden Kontakt zugeordnet.', iso(T - 3 * D), lea, iso(T - 3 * D));

  // ------------------------------------------------------------ Reviews & Führungsaufgaben
  const insReview = db.prepare(
    `INSERT INTO reviews (partner_id, leader_id, kind, scheduled_at, status, agenda, notes, next_steps, created_by, created_at, completed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const review = (partner: number, leader: number, kind: string, daysFromNow: number, status: string, nextSteps: string | null = null, agenda: string | null = null) => {
    // feste Uhrzeit: 18:00 bzw. 19:00 Uhr (Berlin, Winterzeit)
    const at = Date.parse(dayStartUtc(addDays(today, daysFromNow))) + (daysFromNow % 2 ? 19 : 18) * H;
    insReview.run(partner, leader, kind, iso(at), status, agenda, status === 'durchgefuehrt' ? 'Gespräch geführt (Beispiel).' : null, nextSteps, leader, iso(at - 7 * D), status === 'durchgefuehrt' ? iso(at) : null);
  };
  // Durchgeführte Entwicklungsgespräche (Beispiel)
  for (const [p, l, d] of [[markus, tom, -20], [sabine, tom, -15], [lisa, tom, -25], [ben, tom, -12], [lea, markus, -18], [paul, markus, -10], [timo, paul, -21], [elif, paul, -30], [can, sabine, -14], [felix, sabine, -9], [ole, felix, -16]] as const)
    review(p, l, 'entwicklung', d, 'durchgefuehrt', 'Wochenplanung beibehalten; zwei neue Termine pro Woche als Ziel vereinbart.');
  review(jonas, markus, 'entwicklung', -70, 'durchgefuehrt', 'Follow-up-Routine einführen.'); // > 60 Tage → Hinweis
  review(mara, sabine, 'entwicklung', -95, 'durchgefuehrt', null);
  // Geplante Gespräche
  review(sabine, tom, 'entwicklung', 6, 'geplant', null, 'Teamplanung Süd für Dezember');
  review(lea, markus, 'entwicklung', 9, 'geplant', null, 'Nächste Karrierestufe besprechen');
  review(paul, markus, 'entwicklung', 4, 'geplant', null, 'Unterteam Nord-Ost: Einarbeitung Nora');
  review(timo, paul, 'entwicklung', 12, 'geplant');
  review(ole, felix, 'entwicklung', 8, 'geplant');
  review(can, sabine, 'entwicklung', 16, 'geplant');
  review(felix, sabine, 'entwicklung', 20, 'geplant');
  review(lisa, tom, 'entwicklung', 14, 'geplant');
  review(markus, tom, 'entwicklung', 11, 'geplant');
  review(ben, tom, 'entwicklung', 18, 'geplant');
  review(elif, paul, 'entwicklung', 5, 'geplant');

  const leadTask = (assignee: number, related: number, title: string, dueOffset: number, details: string | null = null) =>
    insTask.run(null, null, title, details, addDays(today, dueOffset), assignee, teamOf(assignee), related, null, null, assignee, iso(T - 3 * D), iso(T - 3 * D));
  leadTask(tom, sabine, 'Mit Sabine Teamplanung Süd vorbereiten', 3);
  leadTask(tom, markus, 'Markus beim Aufbau von Paul als Unterteamleiter unterstützen', 7);
  leadTask(markus, kim, 'Onboarding-Review mit Kim vorbereiten', 2);
  leadTask(markus, paul, 'Mit Paul Mentoring-Plan für Nora abstimmen', 1);
  leadTask(sabine, felix, 'Felix: Einarbeitung von Jana gemeinsam ansehen', 4);
  leadTask(paul, nora, 'Feedback zur Praxisaufgabe von Nora geben', 0);

  // ------------------------------------------------------------ Kurse
  const insCourse = db.prepare('INSERT INTO courses (title, description, sort_order) VALUES (?,?,?)');
  const insModule = db.prepare('INSERT INTO course_modules (course_id, title, sort_order) VALUES (?,?,?)');
  const insLesson = db.prepare(
    'INSERT INTO course_lessons (module_id, title, summary, duration_min, video_url, external_url, materials, practice_task, sort_order) VALUES (?,?,?,?,?,?,?,?,?)',
  );
  const c1 = Number(insCourse.run('Start als Vertriebspartner', 'Grundlagenkurs für die ersten Wochen. Beispielinhalte – Videos und Unterlagen stellt Tom bereit.', 1).lastInsertRowid);
  const m1 = Number(insModule.run(c1, 'Start & Compliance', 1).lastInsertRowid);
  const m2 = Number(insModule.run(c1, 'Rolle & Qualität', 2).lastInsertRowid);
  const m3 = Number(insModule.run(c1, 'Kundenkommunikation', 3).lastInsertRowid);
  const lesson = (m: number, title: string, summary: string, dur: number, materials: string[], practice: string | null, order: number) =>
    Number(insLesson.run(m, title, summary, dur, null, null, JSON.stringify(materials), practice, order).lastInsertRowid);
  const L1 = lesson(m1, 'Zugänge und Werkzeuge einrichten', 'Welche Zugänge du brauchst (CRM, Kalender, Videokonferenz) und wie du sie testest.', 12, ['Checkliste Zugänge (Beispiel)'], 'Alle Zugänge testen und die Checkliste abhaken.', 1);
  const L2 = lesson(m1, 'Regeln, Zuständigkeiten und Grenzen', 'Was du als Partner übernimmst, wofür Tom oder Fachstellen zuständig sind und wo deine Grenzen liegen. Platzhalter – der verbindliche Inhalt wird von Tom bereitgestellt.', 18, ['Übersicht Zuständigkeiten (Platzhalter)'], null, 2);
  const L3 = lesson(m2, 'Deine Rolle und Qualitätskriterien', 'Woran gute Arbeit im Team erkannt wird: Erreichbarkeit, Dokumentation, verlässliche Follow-ups.', 15, ['Qualitätskriterien (Beispiel)'], null, 1);
  const L4 = lesson(m2, 'Ziele für die ersten 90 Tage', 'Realistische Aktivitätsziele formulieren – ohne Umsatzversprechen.', 10, ['Vorlage 90-Tage-Plan (Beispiel)'], 'Eigene 90-Tage-Ziele formulieren und mit dem Mentor abstimmen.', 2);
  const L5 = lesson(m3, 'Das Erstgespräch strukturieren', 'Ablauf eines Erstgesprächs: Kennenlernen, Bedarf verstehen, nächsten Schritt vereinbaren. Keine Produktberatung ohne Grundlage.', 20, ['Gesprächsleitfaden (Platzhalter)', 'Notizvorlage Erstgespräch (Beispiel)'], 'Ein Übungs-Erstgespräch mit dem Buddy führen und kurz reflektieren.', 1);
  const L6 = lesson(m3, 'Verlässlich nachfassen', 'Follow-ups planen und im Struktur Cockpit dokumentieren.', 12, ['Beispiel-Wochenplan'], 'Drei Follow-ups vollständig im CRM dokumentieren.', 2);
  const L7 = lesson(m3, 'Umgang mit Fehlern', 'Fehler offen ansprechen, korrigieren und daraus lernen – Beispiele aus dem Teamalltag.', 9, [], null, 3);
  const c2 = Number(insCourse.run('Führung im Team', 'Für Teamleiter und Mentoren: Einarbeitung begleiten und Reviews führen. Beispielinhalte.', 2).lastInsertRowid);
  const m4 = Number(insModule.run(c2, 'Einarbeitung begleiten', 1).lastInsertRowid);
  lesson(m4, 'Die fünf Cs im Onboarding', 'Compliance, Clarity, Culture, Connection und Check-back praktisch anwenden.', 14, ['Leitfaden Onboarding (Beispiel)'], null, 1);
  lesson(m4, 'Praxisaufgaben überprüfen und Feedback geben', 'Warum ein angesehenes Video kein Kompetenznachweis ist – und wie du eine Fähigkeit überprüfst.', 11, [], 'Ein Feedbackgespräch zu einer Praxisaufgabe führen.', 2);
  lesson(m4, 'Reviews vorbereiten und nachhalten', 'Agenda, beobachtbare Sachverhalte statt Bewertungen, nächste Schritte festhalten.', 10, ['Review-Vorlage (Beispiel)'], null, 3);

  // ------------------------------------------------------------ Onboarding
  const insPlan = db.prepare('INSERT INTO onboarding_plans (user_id, mentor_id, buddy_id, start_date, goal, created_at) VALUES (?,?,?,?,?,?)');
  const insItem = db.prepare(
    `INSERT INTO onboarding_items (plan_id, area, kind, title, description, due_date, lesson_id, completed_at, completion_note, feedback, feedback_at, feedback_by, verified_at, verified_by, sort_order)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const lp = db.prepare('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id, completed_at) VALUES (?,?,?)');
  const template = [
    { area: 'connection', kind: 'kontakt', title: 'Kennenlerngespräch mit dem Mentor', d: 2 },
    { area: 'compliance', kind: 'lektion', title: 'Lektion: Zugänge und Werkzeuge einrichten', d: 3, lesson: L1 },
    { area: 'connection', kind: 'kontakt', title: 'Kennenlernen mit dem Buddy', d: 4 },
    { area: 'compliance', kind: 'lektion', title: 'Lektion: Regeln, Zuständigkeiten und Grenzen', d: 5, lesson: L2 },
    { area: 'compliance', kind: 'praxis', title: 'Zugänge testen: CRM, Kalender, Videokonferenz', d: 5 },
    { area: 'clarity', kind: 'lektion', title: 'Lektion: Deine Rolle und Qualitätskriterien', d: 7, lesson: L3 },
    { area: 'checkback', kind: 'kontakt', title: 'Review nach Woche 1', d: 7 },
    { area: 'connection', kind: 'kontakt', title: 'Erstes Teammeeting besuchen', d: 9 },
    { area: 'clarity', kind: 'lektion', title: 'Lektion: Ziele für die ersten 90 Tage', d: 10, lesson: L4 },
    { area: 'culture', kind: 'lektion', title: 'Lektion: Das Erstgespräch strukturieren', d: 10, lesson: L5 },
    { area: 'clarity', kind: 'praxis', title: '90-Tage-Ziele formulieren und mit dem Mentor abstimmen', d: 12 },
    { area: 'culture', kind: 'praxis', title: 'Übungs-Erstgespräch mit dem Buddy führen und reflektieren', d: 14 },
    { area: 'culture', kind: 'lektion', title: 'Lektion: Verlässlich nachfassen', d: 14, lesson: L6 },
    { area: 'checkback', kind: 'praxis', title: 'Vereinbarte nächste Schritte aus Review 1 umsetzen', d: 16 },
    { area: 'culture', kind: 'praxis', title: 'Drei Follow-ups vollständig im CRM dokumentieren', d: 18 },
    { area: 'culture', kind: 'lektion', title: 'Lektion: Umgang mit Fehlern', d: 18, lesson: L7 },
    { area: 'checkback', kind: 'kontakt', title: 'Review nach Woche 4', d: 28 },
  ] as const;

  /** status je Schritt: 'offen' | 'erledigt' | 'gemeldet' (Praxis wartet auf Feedback) | 'nacharbeit' | 'ueberprueft' */
  const makePlan = (person: number, mentor: number, buddy: number, startDaysAgo: number, status: (idx: number, item: (typeof template)[number]) => string, goal: string) => {
    const start = T - startDaysAgo * D;
    const pid = Number(insPlan.run(person, mentor, buddy, berlinDate(new Date(start)), goal, iso(start)).lastInsertRowid);
    template.forEach((it, idx) => {
      const st = status(idx, it);
      const due = berlinDate(new Date(start + it.d * D));
      const doneAt = st === 'offen' ? null : iso(Math.min(start + (it.d - 1) * D + 10 * H, T - 2 * H));
      const fbAt = st === 'nacharbeit' || st === 'ueberprueft' ? iso(Math.min(Date.parse(doneAt!) + D, T - H)) : null;
      insItem.run(pid, it.area, it.kind, it.title, 'lesson' in it ? 'Zugehörige Lektion im Kurs „Start als Vertriebspartner“.' : null, due, 'lesson' in it ? it.lesson : null,
        doneAt, st === 'gemeldet' ? 'Erledigt, Notizen liegen im CRM.' : null,
        st === 'nacharbeit' ? 'Guter Anfang. Bitte die Bedarfsfragen noch einmal üben und das Gespräch erneut melden.' : st === 'ueberprueft' ? 'Sicher umgesetzt – passt.' : null,
        fbAt, fbAt ? mentor : null, st === 'ueberprueft' ? fbAt : null, st === 'ueberprueft' ? mentor : null, idx);
      if (doneAt && 'lesson' in it) lp.run(person, it.lesson, doneAt);
    });
    return pid;
  };
  // Kim: fast fertig, ein Praxisschritt in Nacharbeit
  makePlan(kim, markus, lea, 24, (_i, it) => (it.title.includes('Review nach Woche 4') ? 'offen' : it.title.startsWith('Drei Follow-ups') ? 'nacharbeit' : it.kind === 'praxis' ? 'ueberprueft' : 'erledigt'),
    'Bis Ende Januar selbstständig Erstgespräche führen.');
  // Nora: Woche 2 – Fall 2 der Vorführung (Lektion Erstgespräch offen, Übungsgespräch offen, Ziele warten auf Feedback)
  const noraOpen = ['Erstes Teammeeting besuchen', 'Lektion: Das Erstgespräch strukturieren', 'Übungs-Erstgespräch mit dem Buddy führen und reflektieren', 'Lektion: Verlässlich nachfassen',
    'Vereinbarte nächste Schritte aus Review 1 umsetzen', 'Drei Follow-ups vollständig im CRM dokumentieren', 'Lektion: Umgang mit Fehlern', 'Review nach Woche 4'];
  makePlan(nora, paul, timo, 9, (_i, it) => (noraOpen.includes(it.title) ? 'offen' : it.title.startsWith('90-Tage') ? 'gemeldet' : it.kind === 'praxis' ? 'ueberprueft' : 'erledigt'),
    'In den ersten 90 Tagen sicher Erstgespräche führen und verlässlich nachfassen.');
  // Jana: im Rückstand, kein Review geplant
  makePlan(jana, felix, ole, 12, (i) => (i <= 3 ? (template[i].kind === 'praxis' ? 'ueberprueft' : 'erledigt') : 'offen'), 'Grundlagen sicher beherrschen, erste eigene Termine vereinbaren.');
  // Reviews im Onboarding
  review(nora, paul, 'onboarding', -2, 'durchgefuehrt', 'Lektion „Erstgespräch strukturieren“ bearbeiten; Übungsgespräch mit Timo führen; 90-Tage-Ziele abstimmen.');
  review(nora, paul, 'onboarding', 5, 'geplant', null, 'Review Woche 2: Übungsgespräch und Ziele');
  review(kim, markus, 'onboarding', -17, 'durchgefuehrt', 'Erste eigene Termine vereinbaren.');
  review(kim, markus, 'onboarding', 4, 'geplant', null, 'Review nach Woche 4');
  review(jana, felix, 'onboarding', -5, 'durchgefuehrt', 'Zugänge testen; Lektion Rolle bearbeiten.');

  return { tom, markus, sabine, paul, felix, nora, kim, jana, jonas, lea, mara, timo, elif, can, ole, lisa, ben, teams: { tDir, tNord, tNordOst, tSued, tSuedWest } };
}

// ---- CLI
const isCli = process.argv[1]?.endsWith('seed-demo.ts');
if (isCli) {
  loadEnv();
  const file = process.env.DEMO_DATABASE_PATH ?? 'data/demo.sqlite';
  if (fs.existsSync(file)) {
    const probe = openDatabase(file);
    const mode = getMeta(probe, 'mode');
    probe.close();
    if (mode !== 'demo') {
      console.error(`Abbruch: ${file} ist keine Demo-Datenbank (Modus: ${mode ?? 'unbekannt'}). Es wird nichts verändert.`);
      process.exit(1);
    }
    for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(file + suffix)) fs.unlinkSync(file + suffix);
  }
  const db = openDatabase(file);
  db.transaction(() => seedDemo(db))();
  const c = (t: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
  console.log(`Demo-Datenbank neu erstellt: ${file}`);
  console.log(`  ${c('users')} Personen, ${c('contacts')} Kontakte, ${c('opportunities')} Verkaufschancen, ${c('appointments')} Termine, ${c('tasks')} Aufgaben, ${c('onboarding_items')} Onboarding-Schritte`);
  console.log(`  Passwort aller Demo-Zugänge: ${DEMO_PASSWORD}  (siehe README)`);
  db.close();
}
