/**
 * Onboarding nach den fünf Cs und Kursbereich.
 *
 * Drei getrennte Nachweise:
 *  - Lerninhalt bearbeitet      (Lektion als bearbeitet markiert – KEIN Kompetenznachweis)
 *  - Praxisaufgabe durchgeführt (von der neuen Person gemeldet)
 *  - Fähigkeit überprüft        (nur durch Mentor/Führungskraft, mit Rückmeldung)
 *
 * Zugriff auf einen Plan: die Person selbst, Mentor, Buddy und Führungskräfte darüber.
 * Rückmeldung und Überprüfung: nur Mentor oder Führungskraft – nie die Person selbst.
 */
import { Router } from 'express';
import { z } from 'zod';
import type { SessionUser } from '../auth.js';
import type { AppContext } from '../context.js';
import type { DB } from '../db/connection.js';
import { audit } from '../lib/audit.js';
import { badRequest, forbidden, h, idParam, notFound, parse } from '../lib/http.js';
import { berlinDate } from '../lib/time.js';
import { canSeeUser, visibleUserIdsOf } from '../scope.js';
import { createOnboardingPlan } from '../templates.js';
import { requireRole } from '../auth.js';

interface Plan {
  id: number;
  user_id: number;
  mentor_id: number | null;
  buddy_id: number | null;
}

function planAccess(viewer: SessionUser, plan: Plan): 'self' | 'mentor' | 'leader' | 'buddy' | null {
  if (plan.user_id === viewer.id) return 'self';
  if (plan.mentor_id === viewer.id) return 'mentor';
  if (canSeeUser(viewer, plan.user_id)) return 'leader';
  if (plan.buddy_id === viewer.id) return 'buddy';
  return null;
}

export function planDetail(db: DB, userId: number, now: Date) {
  const plan = db
    .prepare(
      `SELECT p.*, u.name AS user_name, u.career_level, m.name AS mentor_name, b.name AS buddy_name
       FROM onboarding_plans p JOIN users u ON u.id = p.user_id LEFT JOIN users m ON m.id = p.mentor_id LEFT JOIN users b ON b.id = p.buddy_id
       WHERE p.user_id = ?`,
    )
    .get(userId) as any;
  if (!plan) return null;
  const items = db
    .prepare(
      `SELECT i.*, l.title AS lesson_title, cm.course_id, fb.name AS feedback_by_name, vb.name AS verified_by_name
       FROM onboarding_items i LEFT JOIN course_lessons l ON l.id = i.lesson_id LEFT JOIN course_modules cm ON cm.id = l.module_id
       LEFT JOIN users fb ON fb.id = i.feedback_by LEFT JOIN users vb ON vb.id = i.verified_by
       WHERE i.plan_id = ? ORDER BY i.sort_order, i.id`,
    )
    .all(plan.id) as any[];
  const nextReview = db
    .prepare(
      `SELECT r.*, l.name AS leader_name FROM reviews r JOIN users l ON l.id = r.leader_id
       WHERE r.partner_id = ? AND r.status = 'geplant' AND r.scheduled_at >= ? ORDER BY r.scheduled_at LIMIT 1`,
    )
    .get(userId, now.toISOString());
  const lastReview = db
    .prepare(
      `SELECT r.*, l.name AS leader_name FROM reviews r JOIN users l ON l.id = r.leader_id
       WHERE r.partner_id = ? AND r.status = 'durchgefuehrt' ORDER BY r.scheduled_at DESC LIMIT 1`,
    )
    .get(userId);
  const count = (f: (i: any) => boolean) => items.filter(f).length;
  const progress = {
    lessons: count((i) => i.kind === 'lektion'),
    lessons_done: count((i) => i.kind === 'lektion' && i.completed_at),
    practice: count((i) => i.kind === 'praxis'),
    practice_done: count((i) => i.kind === 'praxis' && i.completed_at),
    verified: count((i) => i.kind === 'praxis' && i.verified_at),
    contacts: count((i) => i.kind === 'kontakt'),
    contacts_done: count((i) => i.kind === 'kontakt' && i.completed_at),
    waiting_feedback: count((i) => i.kind === 'praxis' && i.completed_at && !i.verified_at && (!i.feedback_at || i.feedback_at < i.completed_at)),
    overdue: count((i) => !i.completed_at && i.due_date && i.due_date < berlinDate(now)),
  };
  return { plan, items, progress, nextReview: nextReview ?? null, lastReview: lastReview ?? null };
}

function loadItem(db: DB, viewer: SessionUser, id: number) {
  const item = db
    .prepare('SELECT i.*, p.user_id, p.mentor_id, p.buddy_id FROM onboarding_items i JOIN onboarding_plans p ON p.id = i.plan_id WHERE i.id = ?')
    .get(id) as any;
  if (!item) throw notFound('Onboarding-Schritt');
  const access = planAccess(viewer, { id: item.plan_id, user_id: item.user_id, mentor_id: item.mentor_id, buddy_id: item.buddy_id });
  if (!access) throw notFound('Onboarding-Schritt');
  return { item, access };
}

const completeSchema = z.object({ note: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable().optional()) });
const feedbackSchema = z.object({ feedback: z.string().trim().min(1).max(2000), verified: z.boolean().default(false) });
const itemCreate = z.object({
  area: z.enum(['compliance', 'clarity', 'culture', 'connection', 'checkback']),
  kind: z.enum(['lektion', 'praxis', 'kontakt']),
  title: z.string().trim().min(1).max(200),
  description: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable().optional()),
  due_date: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
});

export function onboardingRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/me',
    h((req, res) => {
      res.json({ detail: planDetail(db, req.user!.id, ctx.now()) });
    }),
  );

  /** Betreuerseite: Pläne, die ich als Mentor begleite, und Pläne in meiner Unterstruktur. */
  r.get(
    '/plans',
    h((req, res) => {
      const viewer = req.user!;
      const ids = visibleUserIdsOf(viewer);
      const plans = db.prepare('SELECT * FROM onboarding_plans').all() as Plan[];
      const rows = plans
        .filter((p) => p.user_id !== viewer.id && (p.mentor_id === viewer.id || p.buddy_id === viewer.id || ids === 'all' || ids.includes(p.user_id)))
        .map((p) => ({ ...planDetail(db, p.user_id, ctx.now())!, role: p.mentor_id === viewer.id ? 'mentor' : p.buddy_id === viewer.id ? 'buddy' : 'leader' }))
        .map(({ items, ...rest }) => ({ ...rest, waiting: items.filter((i: any) => i.kind === 'praxis' && i.completed_at && !i.verified_at && (!i.feedback_at || i.feedback_at < i.completed_at)) }));
      res.json({ rows });
    }),
  );

  /** Onboarding nach Standardvorlage starten (Admin oder Führungskraft der Person). */
  r.post(
    '/plans',
    h((req, res) => {
      const viewer = req.user!;
      const b = parse(
        z.object({
          user_id: z.coerce.number().int().positive(),
          mentor_id: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().positive().nullable().optional()),
          buddy_id: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().positive().nullable().optional()),
          start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT.'),
          goal: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(500).nullable().optional()),
        }),
        req.body,
      );
      if (b.user_id === viewer.id || !canSeeUser(viewer, b.user_id)) throw forbidden('Onboarding starten Führungskräfte für Personen ihres Bereichs.');
      if (db.prepare('SELECT 1 FROM onboarding_plans WHERE user_id = ?').get(b.user_id)) throw badRequest('Für diese Person gibt es bereits einen Onboarding-Plan.');
      for (const pid of [b.mentor_id, b.buddy_id])
        if (pid && !db.prepare('SELECT 1 FROM users WHERE id = ? AND active = 1').get(pid)) throw badRequest('Mentor oder Buddy nicht gefunden.');
      const id = createOnboardingPlan(db, { user_id: b.user_id, mentor_id: b.mentor_id ?? viewer.id, buddy_id: b.buddy_id ?? null, start_date: b.start_date, goal: b.goal ?? null });
      audit(db, viewer.id, 'onboarding_plan', id, 'create', { user_id: b.user_id });
      res.status(201).json({ id });
    }),
  );

  r.get(
    '/plans/:id',
    h((req, res) => {
      const viewer = req.user!;
      const userId = idParam(req);
      const plan = db.prepare('SELECT * FROM onboarding_plans WHERE user_id = ?').get(userId) as Plan | undefined;
      if (!plan) throw notFound('Onboarding-Plan');
      const access = planAccess(viewer, plan);
      if (!access) throw notFound('Onboarding-Plan');
      res.json({ detail: planDetail(db, userId, ctx.now()), access });
    }),
  );

  r.post(
    '/items/:id/complete',
    h((req, res) => {
      const viewer = req.user!;
      const { item, access } = loadItem(db, viewer, idParam(req));
      if (access === 'buddy') throw forbidden('Buddys können Schritte nicht abhaken.');
      if (item.kind !== 'kontakt' && access !== 'self') throw forbidden('Lerninhalte und Praxisaufgaben meldet die Person selbst als erledigt.');
      const b = parse(completeSchema, req.body);
      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare('UPDATE onboarding_items SET completed_at = coalesce(completed_at, ?), completion_note = ? WHERE id = ?').run(now, b.note ?? item.completion_note, item.id);
        if (item.kind === 'lektion' && item.lesson_id)
          db.prepare('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id, completed_at) VALUES (?,?,?)').run(item.user_id, item.lesson_id, now);
      })();
      audit(db, viewer.id, 'onboarding_item', item.id, 'complete');
      res.json({ ok: true });
    }),
  );

  r.post(
    '/items/:id/reopen',
    h((req, res) => {
      const viewer = req.user!;
      const { item, access } = loadItem(db, viewer, idParam(req));
      if (access === 'buddy' || (access === 'self' && item.verified_at)) throw forbidden('Ein überprüfter Schritt kann nur vom Mentor zurückgesetzt werden.');
      db.prepare('UPDATE onboarding_items SET completed_at = NULL, verified_at = NULL, verified_by = NULL WHERE id = ?').run(item.id);
      audit(db, viewer.id, 'onboarding_item', item.id, 'reopen');
      res.json({ ok: true });
    }),
  );

  r.post(
    '/items/:id/feedback',
    h((req, res) => {
      const viewer = req.user!;
      const { item, access } = loadItem(db, viewer, idParam(req));
      if (access !== 'mentor' && access !== 'leader') throw forbidden('Rückmeldungen geben Mentor oder Führungskraft.');
      const b = parse(feedbackSchema, req.body);
      if (b.verified && (item.kind !== 'praxis' || !item.completed_at))
        throw badRequest('Überprüft werden können nur durchgeführte Praxisaufgaben.');
      const now = new Date().toISOString();
      db.prepare('UPDATE onboarding_items SET feedback = ?, feedback_at = ?, feedback_by = ?, verified_at = ?, verified_by = ? WHERE id = ?').run(
        b.feedback,
        now,
        viewer.id,
        b.verified ? now : null,
        b.verified ? viewer.id : null,
        item.id,
      );
      audit(db, viewer.id, 'onboarding_item', item.id, b.verified ? 'verify' : 'feedback');
      res.json({ ok: true });
    }),
  );

  r.post(
    '/plans/:id/items',
    h((req, res) => {
      const viewer = req.user!;
      const userId = idParam(req);
      const plan = db.prepare('SELECT * FROM onboarding_plans WHERE user_id = ?').get(userId) as Plan | undefined;
      if (!plan) throw notFound('Onboarding-Plan');
      const access = planAccess(viewer, plan);
      if (access !== 'mentor' && access !== 'leader') throw forbidden('Schritte vereinbaren Mentor oder Führungskraft.');
      const b = parse(itemCreate, req.body);
      const max = (db.prepare('SELECT MAX(sort_order) m FROM onboarding_items WHERE plan_id = ?').get(plan.id) as { m: number | null }).m ?? 0;
      const info = db
        .prepare('INSERT INTO onboarding_items (plan_id, area, kind, title, description, due_date, sort_order) VALUES (?,?,?,?,?,?,?)')
        .run(plan.id, b.area, b.kind, b.title, b.description ?? null, b.due_date ?? null, max + 1);
      audit(db, viewer.id, 'onboarding_item', Number(info.lastInsertRowid), 'create');
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );

  return r;
}

export function coursesRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();

  r.get(
    '/',
    h((req, res) => {
      const rows = db
        .prepare(
          `SELECT c.*,
             (SELECT COUNT(*) FROM course_modules m WHERE m.course_id = c.id) AS modules,
             (SELECT COUNT(*) FROM course_lessons l JOIN course_modules m ON m.id = l.module_id WHERE m.course_id = c.id) AS lessons,
             (SELECT COUNT(*) FROM lesson_progress p JOIN course_lessons l ON l.id = p.lesson_id JOIN course_modules m ON m.id = l.module_id
                WHERE m.course_id = c.id AND p.user_id = ?) AS done
           FROM courses c ORDER BY c.sort_order, c.id`,
        )
        .all(req.user!.id);
      res.json({ rows });
    }),
  );

  r.get(
    '/:id',
    h((req, res) => {
      const viewer = req.user!;
      const id = idParam(req);
      const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
      if (!course) throw notFound('Kurs');
      const modules = db.prepare('SELECT * FROM course_modules WHERE course_id = ? ORDER BY sort_order, id').all(id) as any[];
      const lessons = db
        .prepare(
          `SELECT l.*, p.completed_at,
             (SELECT i.id FROM onboarding_items i JOIN onboarding_plans op ON op.id = i.plan_id WHERE op.user_id = ? AND i.lesson_id = l.id LIMIT 1) AS plan_item_id
           FROM course_lessons l JOIN course_modules m ON m.id = l.module_id
           LEFT JOIN lesson_progress p ON p.lesson_id = l.id AND p.user_id = ?
           WHERE m.course_id = ? ORDER BY m.sort_order, l.sort_order, l.id`,
        )
        .all(viewer.id, viewer.id, id) as any[];
      res.json({
        course,
        modules: modules.map((m) => ({
          ...m,
          lessons: lessons.filter((l) => l.module_id === m.id).map((l) => ({ ...l, materials: l.materials ? JSON.parse(l.materials) : [] })),
        })),
      });
    }),
  );

  // ---- Kursinhalte pflegen (nur Administratoren)
  const lessonSchema = z.object({
    title: z.string().trim().min(1).max(200),
    summary: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(4000).nullable().optional()),
    duration_min: z.preprocess((v) => (v === '' || v === null ? null : v), z.coerce.number().int().min(1).max(600).nullable().optional()),
    video_url: z.preprocess((v) => (v === '' ? null : v), z.string().trim().url('Bitte eine vollständige Adresse mit https:// eingeben.').max(500).nullable().optional()),
    external_url: z.preprocess((v) => (v === '' ? null : v), z.string().trim().url('Bitte eine vollständige Adresse mit https:// eingeben.').max(500).nullable().optional()),
    materials: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    practice_task: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable().optional()),
  });
  r.patch(
    '/lessons/:id',
    requireRole('admin'),
    h((req, res) => {
      const id = idParam(req);
      if (!db.prepare('SELECT 1 FROM course_lessons WHERE id = ?').get(id)) throw notFound('Lektion');
      const b = parse(lessonSchema, req.body);
      db.prepare('UPDATE course_lessons SET title=?, summary=?, duration_min=?, video_url=?, external_url=?, materials=?, practice_task=? WHERE id=?').run(
        b.title, b.summary ?? null, b.duration_min ?? null, b.video_url ?? null, b.external_url ?? null, JSON.stringify(b.materials), b.practice_task ?? null, id,
      );
      audit(db, req.user!.id, 'lesson', id, 'update');
      res.json({ ok: true });
    }),
  );
  r.post(
    '/modules/:id/lessons',
    requireRole('admin'),
    h((req, res) => {
      const mid = idParam(req);
      if (!db.prepare('SELECT 1 FROM course_modules WHERE id = ?').get(mid)) throw notFound('Modul');
      const b = parse(lessonSchema, req.body);
      const max = (db.prepare('SELECT MAX(sort_order) m FROM course_lessons WHERE module_id = ?').get(mid) as { m: number | null }).m ?? 0;
      const info = db
        .prepare('INSERT INTO course_lessons (module_id, title, summary, duration_min, video_url, external_url, materials, practice_task, sort_order) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(mid, b.title, b.summary ?? null, b.duration_min ?? null, b.video_url ?? null, b.external_url ?? null, JSON.stringify(b.materials), b.practice_task ?? null, max + 1);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );
  r.post(
    '/:id/modules',
    requireRole('admin'),
    h((req, res) => {
      const cid = idParam(req);
      if (!db.prepare('SELECT 1 FROM courses WHERE id = ?').get(cid)) throw notFound('Kurs');
      const b = parse(z.object({ title: z.string().trim().min(1).max(200) }), req.body);
      const max = (db.prepare('SELECT MAX(sort_order) m FROM course_modules WHERE course_id = ?').get(cid) as { m: number | null }).m ?? 0;
      const info = db.prepare('INSERT INTO course_modules (course_id, title, sort_order) VALUES (?,?,?)').run(cid, b.title, max + 1);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );
  r.post(
    '/',
    requireRole('admin'),
    h((req, res) => {
      const b = parse(z.object({ title: z.string().trim().min(1).max(200), description: z.string().trim().max(1000).optional() }), req.body);
      const max = (db.prepare('SELECT MAX(sort_order) m FROM courses').get() as { m: number | null }).m ?? 0;
      const info = db.prepare('INSERT INTO courses (title, description, sort_order) VALUES (?,?,?)').run(b.title, b.description ?? null, max + 1);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    }),
  );

  /** Lektion als bearbeitet markieren (eigener Fortschritt; kein Kompetenznachweis). */
  r.post(
    '/lessons/:id/complete',
    h((req, res) => {
      const viewer = req.user!;
      const id = idParam(req);
      if (!db.prepare('SELECT 1 FROM course_lessons WHERE id = ?').get(id)) throw notFound('Lektion');
      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id, completed_at) VALUES (?,?,?)').run(viewer.id, id, now);
        db.prepare(
          `UPDATE onboarding_items SET completed_at = coalesce(completed_at, ?)
           WHERE kind = 'lektion' AND lesson_id = ? AND plan_id IN (SELECT id FROM onboarding_plans WHERE user_id = ?)`,
        ).run(now, id, viewer.id);
      })();
      res.json({ ok: true });
    }),
  );

  return r;
}
