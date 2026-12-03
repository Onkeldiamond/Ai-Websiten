/**
 * CSV-Import für Kontakte (z. B. Webinar-Anmeldungen aus Google Sheets).
 * Zweistufig: Vorschau (nichts wird gespeichert) → Übernahme.
 * Dubletten werden nie automatisch zusammengeführt, sondern übersprungen.
 */
import { Router } from 'express';
import { z } from 'zod';
import { CONTACT_SOURCES } from '../../shared/enums.js';
import type { AppContext } from '../context.js';
import { audit } from '../lib/audit.js';
import { parseCsv } from '../lib/csv.js';
import { badRequest, h, parse } from '../lib/http.js';
import { normalizeEmail, normalizePhone } from '../lib/normalize.js';
import { dayStartUtc } from '../lib/time.js';
import { resolveAssignment } from '../scope.js';
import { registerForWebinar } from './webinars.js';
const yes = (v: string | undefined) => !!v && /^(ja|j|yes|y|x|1|true|wahr)$/i.test(v.trim());

const HEADER_MAP: Record<string, string> = {
  vorname: 'first_name', firstname: 'first_name', 'first name': 'first_name', first_name: 'first_name',
  nachname: 'last_name', lastname: 'last_name', 'last name': 'last_name', last_name: 'last_name',
  name: 'full_name', 'vollständiger name': 'full_name',
  'e-mail': 'email', email: 'email', mail: 'email', 'e-mail-adresse': 'email', 'email address': 'email',
  telefon: 'phone', telefonnummer: 'phone', phone: 'phone', handy: 'phone', mobil: 'phone', whatsapp: 'phone',
  gruppencode: 'group_code', gruppe: 'group_code', group: 'group_code', group_code: 'group_code',
  einladender: 'inviter_name', 'eingeladen von': 'inviter_name', inviter: 'inviter_name', einladendencode: 'inviter_name',
  webinar: 'webinar_origin', 'webinar-herkunft': 'webinar_origin', webinar_origin: 'webinar_origin',
  quelle: 'source', source: 'source',
  live: 'attended', 'live dabei': 'attended', teilnahme: 'attended', teilgenommen: 'attended', attended: 'attended',
  'bis zum ende': 'stayed', 'bis ende': 'stayed',
  'angemeldet am': 'created_at', anmeldedatum: 'created_at', datum: 'created_at', 'submitted at': 'created_at', zeitstempel: 'created_at',
};

const bodySchema = z.object({
  csv: z.string().min(1, 'Bitte eine CSV-Datei auswählen.').max(5_000_000),
  commit: z.boolean().default(false),
  owner_id: z.coerce.number().int().positive().optional(),
  default_source: z.enum(Object.keys(CONTACT_SOURCES) as [string, ...string[]]).default('webinar'),
  webinar_origin: z.string().trim().max(160).optional(),
  webinar_id: z.coerce.number().int().positive().optional(),
});

function parseDate(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/);
  if (de) {
    const ymd = `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}`;
    const base = Date.parse(dayStartUtc(ymd));
    return new Date(base + (Number(de[4] ?? 0) * 60 + Number(de[5] ?? 0)) * 60000).toISOString();
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function importRouter(ctx: AppContext) {
  const { db } = ctx;
  const r = Router();
  r.post(
    '/contacts',
    h((req, res) => {
      const user = req.user!;
      const b = parse(bodySchema, req.body);
      const { ownerId, teamId } = resolveAssignment(db, user, b.owner_id, undefined);
      const table = parseCsv(b.csv);
      if (table.length < 2) throw badRequest('Die Datei enthält keine Datenzeilen.');
      if (table.length > 2001) throw badRequest('Bitte höchstens 2.000 Zeilen pro Import.');
      const headers = table[0].map((x) => x.trim().toLowerCase());
      const mapping = headers.map((x) => HEADER_MAP[x] ?? null);
      if (!mapping.includes('email') && !mapping.includes('phone'))
        throw badRequest('Es wurde keine Spalte für E-Mail oder Telefon erkannt. Erwartet z. B. „E-Mail“, „Telefon“.');
      if (!mapping.includes('first_name') && !mapping.includes('full_name'))
        throw badRequest('Es wurde keine Spalte für den Namen erkannt. Erwartet „Vorname“/„Nachname“ oder „Name“.');

      const seenEmails = new Set<string>();
      const sourceByLabel = new Map(Object.entries(CONTACT_SOURCES).map(([k, v]) => [v.toLowerCase(), k]));
      const rows = table.slice(1).map((cells, i) => {
        const rec: Record<string, string> = {};
        mapping.forEach((m, j) => {
          if (m && cells[j] !== undefined && !rec[m]) rec[m] = cells[j].trim();
        });
        if (rec.full_name && !rec.first_name) {
          const parts = rec.full_name.split(/\s+/);
          rec.last_name = parts.length > 1 ? parts.pop()! : '';
          rec.first_name = parts.join(' ');
        }
        const errors: string[] = [];
        const email = rec.email || null;
        if (!rec.first_name) errors.push('Name fehlt');
        if (email && !z.string().email().safeParse(email).success) errors.push('E-Mail ungültig');
        if (!email && !rec.phone) errors.push('Weder E-Mail noch Telefon');
        const emailN = normalizeEmail(email);
        const phoneN = normalizePhone(rec.phone);
        let status: 'neu' | 'dublette_vorhanden' | 'dublette_in_datei' | 'fehler' = 'neu';
        if (errors.length) status = 'fehler';
        else if (emailN && seenEmails.has(emailN)) status = 'dublette_in_datei';
        else if (emailN && db.prepare('SELECT 1 FROM contacts WHERE email_normalized = ?').get(emailN)) status = 'dublette_vorhanden';
        if (emailN) seenEmails.add(emailN);
        const srcRaw = (rec.source ?? '').toLowerCase();
        const source = (CONTACT_SOURCES as Record<string, string>)[srcRaw] ? srcRaw : (sourceByLabel.get(srcRaw) ?? b.default_source);
        return {
          line: i + 2,
          status,
          errors,
          data: {
            first_name: rec.first_name ?? '',
            last_name: rec.last_name ?? '',
            email,
            email_normalized: emailN,
            phone: rec.phone || null,
            phone_normalized: phoneN,
            group_code: rec.group_code || null,
            inviter_name: rec.inviter_name || null,
            webinar_origin: rec.webinar_origin || b.webinar_origin || null,
            source,
            created_at: (rec.created_at && parseDate(rec.created_at)) || null,
          },
          attended: yes(rec.attended),
          stayed: yes(rec.stayed),
        };
      });

      const summary = {
        total: rows.length,
        neu: rows.filter((x) => x.status === 'neu').length,
        dublette_vorhanden: rows.filter((x) => x.status === 'dublette_vorhanden').length,
        dublette_in_datei: rows.filter((x) => x.status === 'dublette_in_datei').length,
        fehler: rows.filter((x) => x.status === 'fehler').length,
      };
      const recognized = headers.map((x, j) => ({ header: table[0][j], field: mapping[j] }));

      if (!b.commit) return res.json({ summary, recognized, rows: rows.slice(0, 500) });

      const now = new Date().toISOString();
      const insert = db.prepare(
        `INSERT INTO contacts (first_name, last_name, email, email_normalized, phone, phone_normalized, source, owner_id, team_id,
           inviter_name, group_code, webinar_origin, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      );
      let created = 0;
      let registered = 0;
      const webinar = b.webinar_id ? (db.prepare('SELECT id, kind FROM webinars WHERE id = ?').get(b.webinar_id) as { id: number; kind: string } | undefined) : undefined;
      if (b.webinar_id && !webinar) throw badRequest('Webinar nicht gefunden.');
      db.transaction(() => {
        for (const row of rows) {
          const d = row.data;
          if (row.status === 'neu') {
            const id = Number(
              insert.run(d.first_name, d.last_name, d.email, d.email_normalized, d.phone, d.phone_normalized, d.source, ownerId, teamId,
                d.inviter_name, d.group_code, d.webinar_origin, user.id, d.created_at ?? now, now).lastInsertRowid,
            );
            created++;
            if (webinar) {
              registerForWebinar(db, { webinar_id: webinar.id, contact_id: id, registered_at: d.created_at ?? now, inviter_name: d.inviter_name, attended: row.attended, stayed_to_end: row.stayed, is_origin: true });
              if (webinar.kind === 'recruiting') db.prepare(`UPDATE contacts SET recruiting_status = 'interessiert', recruiting_changed_at = ? WHERE id = ? AND recruiting_status IS NULL`).run(now, id);
              registered++;
            }
          } else if (webinar && row.status === 'dublette_vorhanden' && d.email_normalized) {
            // Bekannte Person: kein neuer Kontakt, aber die Anmeldung zu diesem Webinar wird ergänzt
            const existing = db.prepare('SELECT id FROM contacts WHERE email_normalized = ? ORDER BY id LIMIT 1').get(d.email_normalized) as { id: number };
            registerForWebinar(db, { webinar_id: webinar.id, contact_id: existing.id, registered_at: d.created_at ?? now, inviter_name: d.inviter_name, attended: row.attended, stayed_to_end: row.stayed });
            registered++;
          }
        }
      })();
      audit(db, user.id, 'contact', null, 'import', { ...summary, created, registered, webinar_id: webinar?.id });
      res.json({ summary, created, registered });
    }),
  );
  return r;
}
