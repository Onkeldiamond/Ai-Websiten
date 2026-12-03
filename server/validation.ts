/** Serverseitige Eingabeprüfung (zod) mit deutschen Fehlermeldungen. */
import { z } from 'zod';
import {
  ACTIVITY_TYPES,
  APPOINTMENT_CHANNELS,
  APPOINTMENT_KINDS,
  APPOINTMENT_STATUS,
  ARCHIVE_REASONS,
  CAREER_LEVELS,
  CONTACT_SOURCES,
  ROLES,
  keys,
} from '../shared/enums.js';

z.setErrorMap((issue, ctx) => {
  switch (issue.code) {
    case 'invalid_type':
      return { message: issue.received === 'undefined' || issue.received === 'null' ? 'Pflichtfeld.' : 'Ungültiger Wert.' };
    case 'too_small':
      return { message: issue.type === 'string' ? (issue.minimum === 1 ? 'Pflichtfeld.' : `Mindestens ${issue.minimum} Zeichen.`) : 'Wert zu klein.' };
    case 'too_big':
      return { message: issue.type === 'string' ? `Höchstens ${issue.maximum} Zeichen.` : 'Wert zu groß.' };
    case 'invalid_string':
      return { message: issue.validation === 'email' ? 'Bitte eine gültige E-Mail-Adresse eingeben.' : 'Ungültiges Format.' };
    case 'invalid_enum_value':
      return { message: 'Bitte einen gültigen Eintrag auswählen.' };
    default:
      return { message: ctx.defaultError };
  }
});

const trimmed = (max: number) => z.string().trim().max(max);
/** Leere Strings werden zu null (optionale Textfelder). */
const optText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), trimmed(max).nullable().optional());
const optId = z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().positive().nullable().optional());
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT.');
const optYmd = z.preprocess((v) => (v === '' ? null : v), ymd.nullable().optional());
const isoDateTime = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Ungültiger Zeitpunkt.')
  .transform((s) => new Date(s).toISOString());

export const loginSchema = z.object({ email: z.string().trim().min(1), password: z.string().min(1) });

export const contactBase = z.object({
  first_name: trimmed(80).min(1),
  last_name: trimmed(80).default(''),
  email: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().email().max(200).nullable().optional(),
  ),
  phone: optText(40),
  source: z.enum(keys(CONTACT_SOURCES)),
  owner_id: optId,
  team_id: optId,
  inviter_name: optText(120),
  group_code: optText(60),
  webinar_origin: optText(160),
});
export const contactCreate = contactBase.extend({ confirm_duplicate: z.boolean().optional() });
export const contactUpdate = contactBase.partial().extend({ confirm_duplicate: z.boolean().optional() });
export const archiveSchema = z.object({ reason: z.enum(keys(ARCHIVE_REASONS)) });

const euroToCents = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce.number().min(0).max(1_000_000).nullable().transform((n) => (n === null ? null : Math.round(n * 100))),
);

export const opportunityCreate = z.object({
  contact_id: z.coerce.number().int().positive(),
  title: trimmed(160).min(1),
  product: optText(120),
  stage_id: optId,
  owner_id: optId,
  next_step: optText(240),
  next_step_due: optYmd,
  monthly_rate_eur: euroToCents.optional(),
});
export const opportunityUpdate = z.object({
  title: trimmed(160).min(1).optional(),
  product: optText(120),
  owner_id: optId,
  next_step: optText(240),
  next_step_due: optYmd,
  monthly_rate_eur: euroToCents.optional(),
});
export const stageChangeSchema = z.object({
  stage_id: z.coerce.number().int().positive(),
  lost_reason: optText(240),
  note: optText(500),
  next_step: optText(240),
  next_step_due: optYmd,
});

export const appointmentCreate = z.object({
  contact_id: z.coerce.number().int().positive(),
  opportunity_id: optId,
  owner_id: optId,
  title: trimmed(160).min(1),
  kind: z.enum(keys(APPOINTMENT_KINDS)),
  channel: z.enum(keys(APPOINTMENT_CHANNELS)),
  starts_at: isoDateTime,
  duration_min: z.coerce.number().int().min(5).max(600).default(45),
  status: z.enum(keys(APPOINTMENT_STATUS)).default('geplant'),
  notes: optText(2000),
});
export const appointmentUpdate = appointmentCreate.omit({ contact_id: true }).partial();

export const taskCreate = z.object({
  contact_id: optId,
  opportunity_id: optId,
  title: trimmed(200).min(1),
  details: optText(2000),
  due_date: ymd,
  assignee_id: optId,
  related_user_id: optId,
});
export const taskUpdate = taskCreate.omit({ contact_id: true, opportunity_id: true }).partial();

export const activityCreate = z.object({
  contact_id: z.coerce.number().int().positive(),
  opportunity_id: optId,
  type: z.enum(keys(ACTIVITY_TYPES)).refine((t) => t !== 'eingang', 'Bitte einen gültigen Eintrag auswählen.'),
  body: trimmed(4000).min(1),
  occurred_at: isoDateTime.optional(),
});

export const userCreate = z.object({
  name: trimmed(120).min(1),
  email: z.string().trim().email().max(200),
  role: z.enum(keys(ROLES)),
  team_id: optId,
  manager_id: optId,
  career_level: z.preprocess((v) => (v === '' ? null : v), z.enum(keys(CAREER_LEVELS)).nullable().optional()),
  /** leer = Einladungslink, die Person setzt ihr Passwort selbst */
  password: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10, 'Mindestens 10 Zeichen.').max(200).optional()),
});
export const userUpdate = z.object({
  name: trimmed(120).min(1).optional(),
  role: z.enum(keys(ROLES)).optional(),
  team_id: optId,
  manager_id: optId,
  career_level: z.preprocess((v) => (v === '' ? null : v), z.enum(keys(CAREER_LEVELS)).nullable().optional()),
  active: z.boolean().optional(),
  password: z.string().min(10, 'Mindestens 10 Zeichen.').max(200).optional(),
});
export const teamSchema = z.object({ name: trimmed(80).min(1), leader_id: optId });
export const stageUpdate = z.object({
  name: trimmed(60).min(1).optional(),
  sort_order: z.coerce.number().int().optional(),
  active: z.boolean().optional(),
});
export const stageCreate = z.object({ name: trimmed(60).min(1), sort_order: z.coerce.number().int() });

export const periodQuery = z.object({
  from: ymd.optional(),
  to: ymd.optional(),
  team_id: optId,
  owner_id: optId,
  person_id: optId,
  scope: z.enum(['own', 'team', 'structure']).optional(),
  origin: z.enum(['webinar', 'produkt', 'recruiting', 'other']).optional(),
  origin_webinar_id: optId,
});

export const conversationSchema = z.object({
  contact_id: z.coerce.number().int().positive(),
  occurred_at: isoDateTime.optional(),
  summary: trimmed(4000).min(1),
  appointment_id: optId,
  opportunity_id: optId,
  move_stage: z.boolean().default(true),
  next_step: optText(240),
  next_step_due: optYmd,
  followup_title: optText(200),
  followup_due: optYmd,
});
