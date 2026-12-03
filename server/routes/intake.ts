/**
 * Zentraler Eingang für Interessenten.
 *
 * processInbound() ist die einzige Stelle, an der eingehende Anfragen verarbeitet werden:
 *  1. Dublettenprüfung über die normalisierte E-Mail – eine erneute Anmeldung
 *     (z. B. zweites Webinar) erzeugt KEINEN neuen Kontakt, sondern wird dem bestehenden zugeordnet.
 *  2. Nachvollziehbare Zuteilungsregel (Text wird gespeichert und angezeigt).
 *  3. Erste Aufgabe für die zuständige Person.
 *
 * Aktuell gibt es KEINE aktive Anbindung an Webseite, Meta, Zoom oder Webinar-Tools.
 * Der Demo-Button „Beispielanfrage simulieren“ ruft processInbound mit fiktiven Daten auf
 * und ist nur in einer Demo-Datenbank verfügbar.
 */
import { Router } from 'express';
import { z } from 'zod';
import { CONTACT_SOURCES, INTAKE_SOURCES } from '../../shared/enums.js';
import { SESSION_COOKIE, createSession, loadUser, type SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import { getMeta, type DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { HttpError, h, parse } from '../lib/http.js';
import { normalizeEmail, normalizePhone } from '../lib/normalize.js';
import { berlinDate } from '../lib/time.js';
import { scopeSql, visibleUserIdsOf } from '../scope.js';
import { registerForWebinar, webinarForSource } from './webinars.js';

export interface InboundInput {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  source: string;
  inviter_id?: number | null;
  group_code?: string | null;
  campaign?: string | null;
  simulated: boolean;
  external_id?: string | null;
  /** optional: konkretes Webinar; sonst wird bei Webinar-Quellen das passende ermittelt */
  webinar_id?: number | null;
}

interface Candidate {
  id: number;
  name: string;
  role: string;
  team_id: number | null;
}

function inOnboarding(db: DB, userId: number) {
  return !!db
    .prepare(
      `SELECT 1 FROM onboarding_plans p JOIN onboarding_items i ON i.plan_id = p.id
       WHERE p.user_id = ? AND i.kind = 'praxis' AND i.verified_at IS NULL LIMIT 1`,
    )
    .get(userId);
}

/** Zuteilungsregel – bewusst einfach und erklärbar. */
export function assignLead(db: DB, viewer: SessionUser, input: InboundInput): { owner: Candidate; rule: string } {
  const ids = visibleUserIdsOf(viewer);
  const pool = (
    ids === 'all'
      ? db.prepare(`SELECT id, name, role, team_id FROM users WHERE active = 1 AND role != 'admin'`).all()
      : db.prepare(`SELECT id, name, role, team_id FROM users WHERE active = 1 AND id IN (${ids.map(() => '?').join(',')})`).all(...ids)
  ) as Candidate[];
  if (!pool.length) {
    const self = db.prepare('SELECT id, name, role, team_id FROM users WHERE id = ?').get(viewer.id) as Candidate;
    return { owner: self, rule: 'Keine weiteren Personen im Bereich – Zuteilung an Sie selbst.' };
  }

  // Regel 1: Einladende Person betreut – außer sie ist noch in der Einarbeitung
  if (input.inviter_id) {
    const inviter = db.prepare('SELECT id, name, role, team_id, active FROM users WHERE id = ?').get(input.inviter_id) as (Candidate & { active: number }) | undefined;
    if (inviter?.active) {
      if (inOnboarding(db, inviter.id)) {
        const mentor = db
          .prepare(`SELECT u.id, u.name, u.role, u.team_id FROM onboarding_plans p JOIN users u ON u.id = p.mentor_id WHERE p.user_id = ? AND u.active = 1`)
          .get(inviter.id) as Candidate | undefined;
        if (mentor)
          return {
            owner: mentor,
            rule: `Regel 1b: Einladende Person (${inviter.name}) ist noch in der Einarbeitung → Betreuung durch den Mentor ${mentor.name}. ${inviter.name} bleibt als Einladende vermerkt.`,
          };
      }
      return { owner: inviter, rule: `Regel 1: Die einladende Person (${inviter.name}) betreut den Kontakt selbst.` };
    }
  }

  const openLeads = db.prepare(`SELECT COUNT(*) n FROM contacts WHERE owner_id = ? AND archived_at IS NULL AND first_contacted_at IS NULL`);
  const pick = (cands: Candidate[]) =>
    cands
      .map((c) => ({ c, n: (openLeads.get(c.id) as { n: number }).n }))
      .sort((a, b) => a.n - b.n || a.c.id - b.c.id)[0];

  // Regel 2: Karriere-Interessenten gehen an eine Führungskraft
  if (input.source === 'karriere_webinar') {
    const leaders = pool.filter((p) => p.role === 'teamleiter');
    if (leaders.length) {
      const best = pick(leaders);
      return { owner: best.c, rule: `Regel 2: Karriere-Interessenten gehen an eine Führungskraft – ${best.c.name} hat die wenigsten noch nicht kontaktierten Interessenten (${best.n}).` };
    }
  }

  // Regel 3: Partner mit den wenigsten noch nicht kontaktierten Interessenten (ohne Personen in Einarbeitung)
  const partners = pool.filter((p) => p.role === 'partner' && !inOnboarding(db, p.id));
  const best = pick(partners.length ? partners : pool);
  return {
    owner: best.c,
    rule: `Regel 3: Gleichmäßige Verteilung – ${best.c.name} hat im Bereich die wenigsten noch nicht kontaktierten Interessenten (${best.n}). Personen in Einarbeitung erhalten keine automatische Zuteilung.`,
  };
}

export function processInbound(db: DB, viewer: SessionUser, input: InboundInput, now = new Date()) {
  const nowIso = now.toISOString();
  const today = berlinDate(now);
  const emailN = normalizeEmail(input.email);
  const sourceLabel = CONTACT_SOURCES[input.source as keyof typeof CONTACT_SOURCES] ?? input.source;
  const inviter = input.inviter_id ? (db.prepare('SELECT id, name FROM users WHERE id = ?').get(input.inviter_id) as { id: number; name: string } | undefined) : undefined;
  const sim = input.simulated ? ' (Simulation)' : '';

  const webinarId = input.webinar_id ?? webinarForSource(db, input.source, now);
  return db.transaction(() => {
    const existing = emailN
      ? (db.prepare('SELECT id, owner_id, first_name, last_name FROM contacts WHERE email_normalized = ? ORDER BY id LIMIT 1').get(emailN) as
          | { id: number; owner_id: number; first_name: string; last_name: string }
          | undefined)
      : undefined;

    if (existing) {
      // Erneute Anmeldung: kein neuer Kontakt – Eingang wird dem bestehenden Kontakt zugeordnet
      const rule = 'Bekannte E-Mail-Adresse → dem bestehenden Kontakt zugeordnet, kein neuer Kontakt angelegt. Betreuung bleibt unverändert.';
      db.prepare(
        `INSERT INTO inbound_requests (contact_id, source, received_at, inviter_name, inviter_id, group_code, campaign, outcome, assigned_to, rule, is_simulated, external_id, created_by)
         VALUES (?,?,?,?,?,?,?,'bestehendem_zugeordnet',?,?,?,?,?)`,
      ).run(existing.id, input.source, nowIso, inviter?.name ?? null, inviter?.id ?? null, input.group_code ?? null, input.campaign ?? null, existing.owner_id, rule, input.simulated ? 1 : 0, input.external_id ?? null, viewer.id);
      db.prepare('INSERT INTO activities (contact_id, type, body, occurred_at, user_id, created_at) VALUES (?,?,?,?,?,?)').run(
        existing.id, 'eingang', `Erneute Anmeldung über ${sourceLabel}${sim}${input.campaign ? ` – ${input.campaign}` : ''}. ${rule}`, nowIso, viewer.id, nowIso,
      );
      if (webinarId) registerForWebinar(db, { webinar_id: webinarId, contact_id: existing.id, registered_at: nowIso, inviter_name: inviter?.name ?? null });
      const team = (db.prepare('SELECT team_id FROM users WHERE id = ?').get(existing.owner_id) as { team_id: number | null }).team_id;
      const task = db
        .prepare(`INSERT INTO tasks (contact_id, title, details, due_date, assignee_id, team_id, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(existing.id, 'Erneute Anmeldung: kurz nachfassen', `Erneut angemeldet über ${sourceLabel}.`, today, existing.owner_id, team, viewer.id, nowIso, nowIso);
      return { outcome: 'bestehendem_zugeordnet' as const, contact_id: existing.id, owner_id: existing.owner_id, rule, task_id: Number(task.lastInsertRowid) };
    }

    const { owner, rule } = assignLead(db, viewer, input);
    const c = db
      .prepare(
        `INSERT INTO contacts (first_name, last_name, email, email_normalized, phone, phone_normalized, source, owner_id, team_id,
           inviter_name, group_code, webinar_origin, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(input.first_name, input.last_name, input.email, emailN, input.phone, normalizePhone(input.phone), input.source, owner.id, owner.team_id,
        inviter?.name ?? null, input.group_code ?? null, input.campaign ?? null, viewer.id, nowIso, nowIso);
    const contactId = Number(c.lastInsertRowid);
    if (webinarId) registerForWebinar(db, { webinar_id: webinarId, contact_id: contactId, registered_at: nowIso, inviter_name: inviter?.name ?? null, is_origin: true });
    if (input.source === 'karriere_webinar')
      db.prepare(`UPDATE contacts SET recruiting_status = 'interessiert', recruiting_changed_at = ? WHERE id = ?`).run(nowIso, contactId);
    db.prepare(
      `INSERT INTO inbound_requests (contact_id, source, received_at, inviter_name, inviter_id, group_code, campaign, outcome, assigned_to, rule, is_simulated, external_id, created_by)
       VALUES (?,?,?,?,?,?,?,'neu_angelegt',?,?,?,?,?)`,
    ).run(contactId, input.source, nowIso, inviter?.name ?? null, inviter?.id ?? null, input.group_code ?? null, input.campaign ?? null, owner.id, rule, input.simulated ? 1 : 0, input.external_id ?? null, viewer.id);
    db.prepare('INSERT INTO activities (contact_id, type, body, occurred_at, user_id, created_at) VALUES (?,?,?,?,?,?)').run(
      contactId, 'eingang', `Eingang über ${sourceLabel}${sim}. Zuteilung: ${rule}`, nowIso, viewer.id, nowIso,
    );
    let oppId: number | null = null;
    if (input.source !== 'karriere_webinar') {
      const stage = db.prepare(`SELECT id FROM pipeline_stages WHERE active = 1 AND kind = 'open' ORDER BY sort_order LIMIT 1`).get() as { id: number };
      oppId = Number(
        db
          .prepare(
            `INSERT INTO opportunities (contact_id, title, stage_id, owner_id, team_id, next_step, next_step_due, stage_changed_at, created_by, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .run(contactId, 'Edelmetall-Sparplan', stage.id, owner.id, owner.team_id, 'Erstkontakt aufnehmen', today, nowIso, viewer.id, nowIso, nowIso).lastInsertRowid,
      );
      db.prepare('INSERT INTO stage_changes (opportunity_id, from_stage_id, to_stage_id, changed_by, changed_at, note) VALUES (?,?,?,?,?,?)').run(
        oppId, null, stage.id, viewer.id, nowIso, `Automatisch angelegt durch Eingang${sim}`,
      );
    }
    const taskTitle = input.source === 'karriere_webinar' ? 'Kennenlerngespräch zur Partnerschaft anbieten' : 'Erstkontakt aufnehmen (innerhalb von 24 Stunden)';
    const task = db
      .prepare(`INSERT INTO tasks (contact_id, opportunity_id, title, details, due_date, assignee_id, team_id, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(contactId, oppId, taskTitle, `Neuer Eingang über ${sourceLabel}.`, today, owner.id, owner.team_id, viewer.id, nowIso, nowIso);
    return { outcome: 'neu_angelegt' as const, contact_id: contactId, owner_id: owner.id, rule, task_id: Number(task.lastInsertRowid) };
  })();
}

const FIRST = ['Hanna', 'Leon', 'Mia', 'Elias', 'Lina', 'Noah', 'Ella', 'Finn', 'Romy', 'Henri', 'Ida', 'Matteo', 'Juna', 'Karl', 'Wilma', 'Anton'];
const LAST = ['Beck', 'Busch', 'Fuchs', 'Haas', 'Kraft', 'Lange', 'Maier', 'Nolte', 'Peters', 'Reuter', 'Seidel', 'Ulrich', 'Vogel', 'Wendt', 'Ziegler'];
const pickOne = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

const simulateSchema = z.object({ mode: z.enum(['neu', 'wiederholt']).default('neu'), source: z.enum(INTAKE_SOURCES).optional() });

export function intakeRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const s = scopeSql(req.user!, 'i.assigned_to');
      const rows = db
        .prepare(
          `SELECT i.*, c.first_name || ' ' || c.last_name AS contact_name, u.name AS assigned_name
           FROM inbound_requests i JOIN contacts c ON c.id = i.contact_id LEFT JOIN users u ON u.id = i.assigned_to
           WHERE ${s.sql} ORDER BY i.received_at DESC, i.id DESC LIMIT 200`,
        )
        .all(...s.params);
      res.json({ rows, simulation_available: getMeta(db, 'mode') === 'demo' });
    }),
  );

  r.post(
    '/simulate',
    h((req, res) => {
      if (getMeta(db, 'mode') !== 'demo') throw new HttpError(404, 'Die Simulation ist nur in der Demo-Umgebung verfügbar.');
      const viewer = req.user!;
      const b = parse(simulateSchema, req.body);
      let input: InboundInput;
      if (b.mode === 'wiederholt') {
        const s = scopeSql(viewer, 'owner_id');
        const known = db
          .prepare(`SELECT * FROM contacts WHERE email IS NOT NULL AND archived_at IS NULL AND ${s.sql} ORDER BY random() LIMIT 1`)
          .get(...s.params) as any;
        if (!known) throw new HttpError(400, 'Kein bekannter Kontakt mit E-Mail-Adresse im Bereich vorhanden.');
        input = {
          first_name: known.first_name, last_name: known.last_name, email: '  ' + String(known.email).toUpperCase(), phone: null,
          source: 'produkt_webinar', campaign: 'Vermögen neu denken – Folgetermin (Beispiel)', simulated: true,
        };
      } else {
        const source = b.source ?? pickOne(INTAKE_SOURCES);
        const fn = pickOne(FIRST);
        const ln = pickOne(LAST);
        const ids = visibleUserIdsOf(viewer);
        const people = (
          ids === 'all'
            ? db.prepare(`SELECT id FROM users WHERE active = 1 AND role != 'admin'`).all()
            : db.prepare(`SELECT id FROM users WHERE active = 1 AND id IN (${ids.map(() => '?').join(',')})`).all(...ids)
        ) as { id: number }[];
        const withInviter = source === 'empfehlung' || ((source === 'produkt_webinar' || source === 'karriere_webinar') && Math.random() < 0.6);
        input = {
          first_name: fn,
          last_name: ln,
          email: `${fn}.${ln}.${Date.now().toString(36).slice(-4)}@example.com`.toLowerCase(),
          phone: Math.random() < 0.6 ? `0151 ${Math.floor(1000000 + Math.random() * 8999999)}` : null,
          source,
          inviter_id: withInviter && people.length ? pickOne(people).id : null,
          group_code: source.includes('webinar') ? `VND-${berlinDate(ctx.now()).slice(5).replace('-', '')}` : null,
          campaign:
            source === 'produkt_webinar' ? 'Vermögen neu denken – Produkt-Webinar (Beispiel)'
            : source === 'karriere_webinar' ? 'Karriere-Webinar (Beispiel)'
            : source === 'meta_ads' ? 'Meta-Kampagne „Sparplan verstehen“ (Beispiel)'
            : null,
          simulated: true,
        };
      }
      const result = processInbound(db, viewer, input, ctx.now());
      audit(db, viewer.id, 'contact', result.contact_id, 'intake_simulated', { outcome: result.outcome });
      const contact = db
        .prepare(`SELECT c.id, c.first_name, c.last_name, c.email, c.source, c.inviter_name, c.group_code, u.name AS owner_name FROM contacts c JOIN users u ON u.id = c.owner_id WHERE c.id = ?`)
        .get(result.contact_id);
      const task = db.prepare('SELECT id, title, due_date FROM tasks WHERE id = ?').get(result.task_id);
      res.status(201).json({ ...result, contact, task, visible: !!loadUser(db, viewer.id) });
    }),
  );

  return r;
}

/**
 * Demo-Ansichtswechsel: meldet sich als hinterlegte Beispielperson an.
 * Nur in einer Demo-Datenbank. Es ist eine echte Anmeldung – alle Zugriffsprüfungen gelten unverändert.
 */
export function demoRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  const personas = () => {
    if (getMeta(db, 'mode') !== 'demo') throw new HttpError(404, 'Nur in der Demo-Umgebung verfügbar.');
    return JSON.parse(getMeta(db, 'demo_personas') ?? '{}') as Record<string, string>;
  };
  r.get(
    '/personas',
    h((_req, res) => {
      const p = personas();
      const rows = Object.entries(p).map(([key, email]) => {
        const u = db.prepare('SELECT id, name, role FROM users WHERE email = ? AND active = 1').get(email) as { id: number; name: string; role: string } | undefined;
        return { key, ...u };
      });
      res.json({ rows: rows.filter((x) => x.id) });
    }),
  );
  r.post(
    '/switch',
    h((req, res) => {
      const p = personas();
      const key = parse(z.object({ persona: z.string() }), req.body).persona;
      const email = p[key];
      const u = email ? (db.prepare('SELECT id FROM users WHERE email = ? AND active = 1').get(email) as { id: number } | undefined) : undefined;
      if (!u) throw new HttpError(404, 'Beispielperson nicht gefunden.');
      const s = createSession(db, u.id);
      res.cookie(SESSION_COOKIE, s.token, { httpOnly: true, sameSite: 'lax', secure: ctx.config.cookieSecure, expires: s.expires, path: '/' });
      audit(db, u.id, 'user', u.id, 'demo_switch', { persona: key });
      res.json({ ok: true });
    }),
  );
  return r;
}
