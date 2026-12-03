/**
 * Webinare (Produkt / Recruiting), Anmeldungen, Teilnahme und Ergebnisse.
 *
 * Zuordnung (Erstkontakt): Ein Kontakt zählt zu dem Webinar, über das er ursprünglich ins System kam
 * (contacts.origin_webinar_id). Weitere Anmeldungen derselben Person werden als Historie gespeichert
 * und bei „Anmeldungen“ mitgezählt, ändern aber nicht die Zuordnung von Abschlüssen oder neuen Partnern.
 *
 * Alle Zahlen sind auf die Kontakte beschränkt, die die angemeldete Person sehen darf.
 */
import { Router } from 'express';
import { z } from 'zod';
import { RECRUITING_STATUS, WEBINAR_KINDS } from '../../shared/enums.js';
import { requireRole, type SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { badRequest, h, idParam, notFound, parse } from '../lib/http.js';
import { canSeeUser, scopeSql } from '../scope.js';
import { loadContactScoped } from './contacts.js';

/** Anmeldung speichern (doppelte Anmeldung zum selben Webinar wird ignoriert). */
export function registerForWebinar(
  db: DB,
  input: { webinar_id: number; contact_id: number; registered_at: string; inviter_name?: string | null; attended?: boolean; stayed_to_end?: boolean; is_origin?: boolean },
) {
  db.prepare(
    `INSERT OR IGNORE INTO webinar_registrations (webinar_id, contact_id, registered_at, attended, stayed_to_end, inviter_name, created_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(input.webinar_id, input.contact_id, input.registered_at, input.attended ? 1 : 0, input.stayed_to_end ? 1 : 0, input.inviter_name ?? null, new Date().toISOString());
  if (input.attended !== undefined || input.stayed_to_end !== undefined)
    db.prepare('UPDATE webinar_registrations SET attended = MAX(attended, ?), stayed_to_end = MAX(stayed_to_end, ?) WHERE webinar_id = ? AND contact_id = ?').run(
      input.attended ? 1 : 0, input.stayed_to_end ? 1 : 0, input.webinar_id, input.contact_id,
    );
  if (input.is_origin) db.prepare('UPDATE contacts SET origin_webinar_id = coalesce(origin_webinar_id, ?) WHERE id = ?').run(input.webinar_id, input.contact_id);
}

/** Passendes Webinar für eine Webinar-Anmeldung: nächstes anstehendes der Art, sonst das zuletzt stattgefundene. */
export function webinarForSource(db: DB, source: string, now: Date): number | null {
  const kind = source === 'karriere_webinar' ? 'recruiting' : source === 'produkt_webinar' || source === 'webinar' ? 'produkt' : null;
  if (!kind) return null;
  const since = new Date(now.getTime() - 86400000).toISOString();
  const next = db.prepare('SELECT id FROM webinars WHERE kind = ? AND starts_at >= ? ORDER BY starts_at LIMIT 1').get(kind, since) as { id: number } | undefined;
  if (next) return next.id;
  return (db.prepare('SELECT id FROM webinars WHERE kind = ? ORDER BY starts_at DESC LIMIT 1').get(kind) as { id: number } | undefined)?.id ?? null;
}

/** Kennzahlen eines Webinars im Sichtbereich des Betrachters. */
function webinarStats(db: DB, viewer: SessionUser, w: { id: number; kind: string; starts_at: string }, nowIso: string) {
  const s = scopeSql(viewer, 'c.owner_id');
  const reg = db
    .prepare(
      `SELECT COUNT(*) AS registrations, coalesce(SUM(r.attended),0) AS attended, coalesce(SUM(r.stayed_to_end),0) AS stayed
       FROM webinar_registrations r JOIN contacts c ON c.id = r.contact_id WHERE r.webinar_id = ? AND ${s.sql}`,
    )
    .get(w.id, ...s.params) as { registrations: number; attended: number; stayed: number };
  const cohort = db
    .prepare(
      `SELECT COUNT(*) AS new_contacts,
         coalesce(SUM(EXISTS (SELECT 1 FROM appointments a WHERE a.contact_id = c.id AND a.status = 'wahrgenommen')),0) AS met,
         coalesce(SUM(EXISTS (SELECT 1 FROM activities x WHERE x.contact_id = c.id AND x.type = 'gespraech')),0) AS conversations,
         coalesce(SUM(EXISTS (SELECT 1 FROM opportunities o WHERE o.contact_id = c.id AND o.application_submitted_at IS NOT NULL)),0) AS applications,
         coalesce(SUM(EXISTS (SELECT 1 FROM opportunities o WHERE o.contact_id = c.id AND o.won_at IS NOT NULL)),0) AS won,
         coalesce(SUM(c.recruiting_status IN ('kennenlernen','partner_geworden')),0) AS talks,
         coalesce(SUM(c.recruiting_status = 'partner_geworden'),0) AS partners
       FROM contacts c WHERE c.origin_webinar_id = ? AND ${s.sql}`,
    )
    .get(w.id, ...s.params) as Record<string, number>;
  const past = w.starts_at < nowIso;
  return {
    ...reg,
    ...cohort,
    past,
    attendance_rate: past && reg.registrations ? reg.attended / reg.registrations : null,
    completion_rate: past && reg.attended ? reg.stayed / reg.attended : null,
    result_rate: cohort.new_contacts ? (w.kind === 'produkt' ? cohort.won : cohort.partners) / cohort.new_contacts : null,
  };
}

const webinarSchema = z.object({
  title: z.string().trim().min(1).max(200),
  kind: z.enum(['produkt', 'recruiting']),
  starts_at: z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Ungültiger Zeitpunkt.').transform((s) => new Date(s).toISOString()),
  group_code: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(60).nullable().optional()),
  notes: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable().optional()),
});

export function webinarsRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const viewer = req.user!;
      const nowIso = ctx.now().toISOString();
      const rows = (db.prepare('SELECT * FROM webinars ORDER BY starts_at DESC').all() as any[]).map((w) => ({ ...w, kind_label: WEBINAR_KINDS[w.kind as keyof typeof WEBINAR_KINDS], stats: webinarStats(db, viewer, w, nowIso) }));
      res.json({ rows });
    }),
  );

  r.post(
    '/',
    requireRole('admin'),
    h((req, res) => {
      const b = parse(webinarSchema, req.body);
      const info = db
        .prepare('INSERT INTO webinars (title, kind, starts_at, group_code, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(b.title, b.kind, b.starts_at, b.group_code ?? null, b.notes ?? null, req.user!.id, new Date().toISOString());
      audit(db, req.user!.id, 'webinar', Number(info.lastInsertRowid), 'create');
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );

  r.patch(
    '/:id',
    requireRole('admin'),
    h((req, res) => {
      const id = idParam(req);
      if (!db.prepare('SELECT 1 FROM webinars WHERE id = ?').get(id)) throw notFound('Webinar');
      const b = parse(webinarSchema, req.body);
      db.prepare('UPDATE webinars SET title=?, kind=?, starts_at=?, group_code=?, notes=? WHERE id=?').run(b.title, b.kind, b.starts_at, b.group_code ?? null, b.notes ?? null, id);
      audit(db, req.user!.id, 'webinar', id, 'update');
      res.json({ ok: true });
    }),
  );

  r.get(
    '/:id',
    h((req, res) => {
      const viewer = req.user!;
      const id = idParam(req);
      const w = db.prepare('SELECT * FROM webinars WHERE id = ?').get(id) as any;
      if (!w) throw notFound('Webinar');
      const s = scopeSql(viewer, 'c.owner_id');
      const registrations = db
        .prepare(
          `SELECT r.*, c.first_name || ' ' || c.last_name AS contact_name, c.email, c.owner_id, u.name AS owner_name,
                  c.recruiting_status, (c.origin_webinar_id = r.webinar_id) AS is_origin,
                  (SELECT st.name FROM opportunities o JOIN pipeline_stages st ON st.id = o.stage_id WHERE o.contact_id = c.id
                     ORDER BY (st.kind = 'open') DESC, o.stage_changed_at DESC LIMIT 1) AS stage_name,
                  EXISTS (SELECT 1 FROM opportunities o WHERE o.contact_id = c.id AND o.won_at IS NOT NULL) AS has_won,
                  EXISTS (SELECT 1 FROM opportunities o WHERE o.contact_id = c.id AND o.application_submitted_at IS NOT NULL) AS has_application,
                  (SELECT COUNT(*) FROM webinar_registrations r2 WHERE r2.contact_id = c.id) AS registrations_total
           FROM webinar_registrations r JOIN contacts c ON c.id = r.contact_id JOIN users u ON u.id = c.owner_id
           WHERE r.webinar_id = ? AND ${s.sql} ORDER BY r.registered_at DESC`,
        )
        .all(id, ...s.params);
      res.json({
        webinar: { ...w, kind_label: WEBINAR_KINDS[w.kind as keyof typeof WEBINAR_KINDS] },
        stats: webinarStats(db, viewer, w, ctx.now().toISOString()),
        registrations,
        can_edit: viewer.role === 'admin',
      });
    }),
  );

  /** Teilnahme erfassen (live dabei / bis zum Ende) – für Kontakte im eigenen Bereich. */
  r.patch(
    '/registrations/:id',
    h((req, res) => {
      const id = idParam(req);
      const reg = db.prepare('SELECT * FROM webinar_registrations WHERE id = ?').get(id) as any;
      if (!reg) throw notFound('Anmeldung');
      loadContactScoped(db, req.user!, reg.contact_id);
      const b = parse(z.object({ attended: z.boolean().optional(), stayed_to_end: z.boolean().optional() }), req.body);
      const attended = b.attended ?? !!reg.attended;
      const stayed = attended ? (b.stayed_to_end ?? !!reg.stayed_to_end) : false;
      db.prepare('UPDATE webinar_registrations SET attended = ?, stayed_to_end = ? WHERE id = ?').run(attended ? 1 : 0, stayed ? 1 : 0, id);
      res.json({ ok: true, attended, stayed_to_end: stayed });
    }),
  );

  /** Bestehenden Kontakt zu einem Webinar anmelden. */
  r.post(
    '/:id/registrations',
    h((req, res) => {
      const id = idParam(req);
      if (!db.prepare('SELECT 1 FROM webinars WHERE id = ?').get(id)) throw notFound('Webinar');
      const b = parse(z.object({ contact_id: z.coerce.number().int().positive(), inviter_name: z.string().trim().max(120).optional() }), req.body);
      loadContactScoped(db, req.user!, b.contact_id);
      registerForWebinar(db, { webinar_id: id, contact_id: b.contact_id, registered_at: new Date().toISOString(), inviter_name: b.inviter_name ?? null });
      res.status(201).json({ ok: true });
    }),
  );

  return r;
}

/** Recruiting-Status eines Kontakts (Interessent für eine Partnerschaft). */
export function recruitingRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.patch(
    '/:id/recruiting',
    h((req, res) => {
      const viewer = req.user!;
      const id = idParam(req);
      const cur = loadContactScoped(db, viewer, id);
      const b = parse(
        z.object({
          status: z.enum(['interessiert', 'kennenlernen', 'partner_geworden', 'kein_interesse']).nullable(),
          partner_user_id: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().positive().nullable().optional()),
        }),
        req.body,
      );
      if (b.partner_user_id) {
        if (b.status !== 'partner_geworden') throw badRequest('Ein Zugang kann nur bei „Partner geworden“ verknüpft werden.');
        if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(b.partner_user_id) || !canSeeUser(viewer, b.partner_user_id))
          throw badRequest('Dieser Zugang ist in Ihrem Bereich nicht verfügbar.');
      }
      const changed = b.status !== cur.recruiting_status;
      db.prepare('UPDATE contacts SET recruiting_status = ?, recruiting_changed_at = ?, partner_user_id = ?, updated_at = ? WHERE id = ?').run(
        b.status,
        changed ? new Date().toISOString() : cur.recruiting_changed_at,
        b.status === 'partner_geworden' ? (b.partner_user_id ?? cur.partner_user_id ?? null) : null,
        new Date().toISOString(),
        id,
      );
      audit(db, viewer.id, 'contact', id, 'recruiting', { status: b.status ? RECRUITING_STATUS[b.status] : null });
      res.json(loadContactScoped(db, viewer, id));
    }),
  );
  return r;
}
