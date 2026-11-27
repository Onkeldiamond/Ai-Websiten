/**
 * Erstellt die DEMO-Datenbank neu – ausschließlich mit FIKTIVEN Daten.
 * Aufruf: npm run demo:reset
 *
 * Sicherheitsregel: Das Skript arbeitet nur auf einer Datei, die als Demo
 * markiert ist (meta.mode = 'demo') oder noch nicht existiert.
 */
import fs from 'node:fs';
import { hashPassword } from '../server/auth.js';
import { loadEnv } from '../server/config.js';
import { getMeta, openDatabase, setMeta, type DB } from '../server/db/connection.js';
import { normalizeEmail, normalizePhone } from '../server/lib/normalize.js';
import { berlinDate, addDays } from '../server/lib/time.js';

export const DEMO_PASSWORD = 'demo-passwort';

export function seedDemo(db: DB, now = new Date()) {
  setMeta(db, 'mode', 'demo');
  let seed = 20261127;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const iso = (d: Date) => d.toISOString();
  const H = 3600000;
  const D = 86400000;
  const pw = hashPassword(DEMO_PASSWORD);
  const ts = iso(new Date(now.getTime() - 90 * D));

  const insUser = db.prepare('INSERT INTO users (email, name, role, team_id, password_hash, created_at) VALUES (?,?,?,?,?,?)');
  const user = (email: string, name: string, role: string, team: number | null) =>
    Number(insUser.run(email, name, role, team, pw, ts).lastInsertRowid);
  const team = (name: string) => Number(db.prepare('INSERT INTO teams (name, created_at) VALUES (?,?)').run(name, ts).lastInsertRowid);

  const nord = team('Team Nord');
  const sued = team('Team Süd');
  const admin = user('admin@demo.local', 'Anna Berger', 'admin', null);
  const leadN = user('teamleitung.nord@demo.local', 'Markus Feld', 'teamleiter', nord);
  const leadS = user('teamleitung.sued@demo.local', 'Sabine Kurz', 'teamleiter', sued);
  const pN1 = user('partner.nord1@demo.local', 'Jonas Wirth', 'partner', nord);
  const pN2 = user('partner.nord2@demo.local', 'Lea Hoffmann', 'partner', nord);
  const pS1 = user('partner.sued1@demo.local', 'Can Yilmaz', 'partner', sued);
  const pS2 = user('partner.sued2@demo.local', 'Mara Engel', 'partner', sued);
  db.prepare('UPDATE teams SET leader_id = ? WHERE id = ?').run(leadN, nord);
  db.prepare('UPDATE teams SET leader_id = ? WHERE id = ?').run(leadS, sued);

  const owners = [
    { id: pN1, team: nord, w: 5 },
    { id: pN2, team: nord, w: 3 },
    { id: leadN, team: nord, w: 2 },
    { id: pS1, team: sued, w: 4 },
    { id: pS2, team: sued, w: 1 }, // wenig Aktivität → Unterstützungshinweis
    { id: leadS, team: sued, w: 2 },
  ];
  const ownerPool = owners.flatMap((o) => Array(o.w).fill(o));
  const nameOf = (id: number) => (db.prepare('SELECT name FROM users WHERE id=?').get(id) as { name: string }).name;

  const first = ['Lukas', 'Sophie', 'Felix', 'Marie', 'Paul', 'Emma', 'Tim', 'Laura', 'Jan', 'Julia', 'David', 'Nina', 'Simon', 'Clara', 'Ben', 'Hannah', 'Erik', 'Lena', 'Moritz', 'Carla', 'Niklas', 'Ida', 'Tobias', 'Greta', 'Florian', 'Paula', 'Daniel', 'Frieda', 'Max', 'Alina'];
  const last = ['Albrecht', 'Brandt', 'Conrad', 'Dietz', 'Ebert', 'Franke', 'Graf', 'Hahn', 'Imhof', 'Jäger', 'Kessler', 'Lorenz', 'Martens', 'Nowak', 'Otto', 'Pohl', 'Quast', 'Roth', 'Sauer', 'Thiel', 'Ulrich', 'Vogt', 'Winter', 'Zander'];
  const stages = db.prepare('SELECT id, key FROM pipeline_stages ORDER BY sort_order').all() as { id: number; key: string }[];
  const S = Object.fromEntries(stages.map((s) => [s.key, s.id]));
  const order = ['neu', 'kontaktiert', 'termin', 'gespraech', 'antrag'];

  const insContact = db.prepare(
    `INSERT INTO contacts (first_name,last_name,email,email_normalized,phone,phone_normalized,source,owner_id,team_id,inviter_name,group_code,webinar_origin,created_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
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
    `INSERT INTO tasks (contact_id,opportunity_id,title,details,due_date,assignee_id,team_id,completed_at,completed_by,created_by,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insAct = db.prepare('INSERT INTO activities (contact_id,opportunity_id,type,body,occurred_at,user_id,created_at) VALUES (?,?,?,?,?,?,?)');
  const today = berlinDate(now);
  const clamp = (t: number) => Math.min(t, now.getTime() - 5 * 60000);

  for (let i = 0; i < 64; i++) {
    const o = pick(ownerPool);
    const fn = first[i % first.length];
    const ln = pick(last);
    const created = now.getTime() - int(0, 58) * D - int(1, 10) * H;
    const source = pick(['webinar', 'webinar', 'webinar', 'empfehlung', 'eigenkontakt', 'social_media', 'landingpage']);
    const email = `${fn}.${ln}${i}@example.com`.toLowerCase().replace('ä', 'ae');
    const phone = rnd() < 0.7 ? `0170 ${int(1000000, 9999999)}` : null;
    const webinar = source === 'webinar';
    const cid = Number(
      insContact.run(fn, ln, email, normalizeEmail(email), phone, normalizePhone(phone), source, o.id, o.team, webinar ? nameOf(pick(owners).id) : null,
        webinar ? (o.team === nord ? 'GRP-NORD-01' : 'GRP-SUED-01') : null, webinar ? 'Vermögen neu denken (Demo-Webinar)' : null,
        o.id, iso(new Date(created)), iso(new Date(created))).lastInsertRowid,
    );
    // Aktivitäten
    for (let k = 0; k < int(0, 3); k++) {
      const at = clamp(created + int(1, 20) * D);
      insAct.run(cid, null, pick(['anruf', 'whatsapp', 'notiz', 'email']), pick(['Erstkontakt nach Webinar, Interesse an Sparplan-Grundlagen.', 'Rückruf vereinbart, Fragen zu Lagerung und Kosten.', 'Unterlagen-Wunsch notiert (keine Versendung über das System).', 'Kurz per WhatsApp nachgefasst.']), iso(new Date(at)), o.id, iso(new Date(at)));
    }

    if (rnd() < 0.18) continue; // Kontakt ohne Verkaufschance
    const r = rnd();
    const finalKey = r < 0.14 ? 'neu' : r < 0.3 ? 'kontaktiert' : r < 0.46 ? 'termin' : r < 0.6 ? 'gespraech' : r < 0.72 ? 'antrag' : r < 0.86 ? 'abgeschlossen' : 'verloren';
    const steps = finalKey === 'abgeschlossen' ? [...order, 'abgeschlossen'] : finalKey === 'verloren' ? [...order.slice(0, int(1, 4)), 'verloren'] : order.slice(0, order.indexOf(finalKey) + 1);
    let t = created + int(1, 6) * H;
    const times: number[] = [];
    for (const _ of steps) {
      times.push(clamp(t));
      t += int(1, 4) * D + int(0, 8) * H;
    }
    const last_t = times[times.length - 1];
    const appIdx = steps.indexOf('antrag');
    const appAt = appIdx >= 0 ? iso(new Date(times[appIdx])) : null;
    const rate = appIdx >= 0 ? int(5, 30) * 1000 : null;
    const open = !['abgeschlossen', 'verloren'].includes(finalKey);
    const nextStepDue = open && rnd() < 0.5 ? addDays(today, int(-6, 10)) : null;
    const oppId = Number(
      insOpp.run(cid, 'Edelmetall-Sparplan', pick(['Sparplan Gold', 'Sparplan Gold/Silber', 'Sparplan Silber']), S[finalKey], o.id, o.team,
        open ? pick(['Rückruf zur Klärung offener Fragen', 'Gesprächstermin abstimmen', 'Antragsunterlagen besprechen', null]) : null, nextStepDue,
        finalKey === 'verloren' ? pick(['Kein Bedarf', 'Anderer Anbieter', 'Kein Budget / zu hohe Sparrate', 'Nicht mehr erreichbar']) : null,
        rate, appAt, finalKey === 'abgeschlossen' ? iso(new Date(last_t)) : null, finalKey === 'verloren' ? iso(new Date(last_t)) : null,
        iso(new Date(last_t)), o.id, iso(new Date(times[0])), iso(new Date(last_t))).lastInsertRowid,
    );
    steps.forEach((k, idx) => insChange.run(oppId, idx === 0 ? null : S[steps[idx - 1]], S[k], idx > 3 && rnd() < 0.3 ? (o.team === nord ? leadN : leadS) : o.id, iso(new Date(times[idx])), idx === 0 ? 'Verkaufschance angelegt' : null));

    // Termin, sobald "Termin vereinbart" erreicht wurde
    const tIdx = steps.indexOf('termin');
    if (tIdx >= 0) {
      const booked = times[tIdx];
      const starts = booked + int(1, 6) * D + int(0, 6) * H;
      let status: string;
      let confirmed: string | null = null;
      if (starts < now.getTime()) {
        if (steps.includes('gespraech')) status = 'wahrgenommen';
        else status = pick(['nicht_erschienen', 'bestaetigt', 'abgesagt', 'geplant']);
      } else status = pick(['geplant', 'bestaetigt', 'bestaetigt']);
      if (status === 'wahrgenommen' || status === 'bestaetigt' || (status === 'nicht_erschienen' && rnd() < 0.5)) confirmed = iso(new Date(booked + 12 * H));
      insAppt.run(cid, oppId, o.id, o.team, 'Erstgespräch Sparplan', 'erstgespraech', pick(['zoom', 'zoom', 'telefon', 'vor_ort']), iso(new Date(starts)), 45, status, confirmed,
        iso(new Date(Math.min(starts, now.getTime()))), null, o.id, iso(new Date(booked)), iso(new Date(booked)));
    }
    // Aufgaben
    if (open && rnd() < 0.65) {
      insTask.run(cid, oppId, pick(['Nachfassen nach Gespräch', 'Rückruf', 'Termin bestätigen lassen', 'Fragen zu Lagerung beantworten']), null,
        addDays(today, int(-7, 9)), o.id, o.team, null, null, o.id, iso(new Date(last_t)), iso(new Date(last_t)));
    }
    if (rnd() < 0.5) {
      const done = clamp(last_t + int(0, 2) * D);
      insTask.run(cid, oppId, 'Gesprächsnotiz vervollständigen', null, berlinDate(new Date(last_t)), o.id, o.team, iso(new Date(done)), o.id, o.id, iso(new Date(times[0])), iso(new Date(done)));
    }
  }

  // Eine bewusst angelegte Dublette (gleiche E-Mail, andere Schreibweise)
  const anyC = db.prepare('SELECT * FROM contacts WHERE owner_id = ? ORDER BY id LIMIT 1').get(pN1) as any;
  const dupEmail = '  ' + anyC.email.toUpperCase() + ' ';
  insContact.run(anyC.first_name, anyC.last_name, dupEmail.trim(), normalizeEmail(dupEmail), null, null, 'webinar', pN2, nord, null, 'GRP-NORD-02',
    'Vermögen neu denken (Demo-Webinar)', pN2, iso(new Date(now.getTime() - 2 * D)), iso(new Date(now.getTime() - 2 * D)));

  return { admin, leadN, leadS, pN1, pN2, pS1, pS2, nord, sued };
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
  console.log(`  ${c('users')} Zugänge, ${c('contacts')} Kontakte, ${c('opportunities')} Verkaufschancen, ${c('appointments')} Termine, ${c('tasks')} Aufgaben`);
  console.log(`  Passwort aller Demo-Zugänge: ${DEMO_PASSWORD}  (siehe README)`);
  db.close();
}
