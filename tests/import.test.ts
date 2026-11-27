import { describe, expect, it } from 'vitest';
import { login, makeApp, seedStructure, tmpDbFile } from './helpers.js';
import { normalizeEmail, normalizePhone } from '../server/lib/normalize.js';

describe('Normalisierung & CSV-Import', () => {
  it('normalisiert E-Mail und Telefon konservativ', () => {
    expect(normalizeEmail('  Max.Muster@Example.COM ')).toBe('max.muster@example.com');
    expect(normalizeEmail('max+webinar@example.com')).toBe('max+webinar@example.com'); // keine Plus-Regel
    expect(normalizeEmail('   ')).toBeNull();
    expect(normalizePhone('0170 / 123 45 67')).toBe('491701234567');
    expect(normalizePhone('+49 170 1234567')).toBe('491701234567');
  });

  it('zeigt eine Vorschau mit Dubletten und importiert nur neue Zeilen', async () => {
    const m = makeApp(tmpDbFile());
    seedStructure(m.db);
    const c = await login(m.app, 'p.a1@test.local');
    await c.post('/api/contacts', { first_name: 'Bereits', last_name: 'Da', email: 'bereits@example.com', source: 'webinar' });
    const csv = [
      'Vorname;Nachname;E-Mail;Telefon;Gruppencode;Angemeldet am',
      'Anna;Neu;anna@example.com;0170 1111111;GRP-1;03.03.2026 18:30',
      'Bert;Doppelt;BEREITS@example.com;;GRP-1;',
      'Anna;Zweimal; Anna@Example.com;;GRP-1;',
      ';OhneName;x@example.com;;;',
    ].join('\n');
    const preview = await c.post('/api/import/contacts', { csv, webinar_origin: 'Testwebinar' });
    expect(preview.status).toBe(200);
    expect(preview.body.summary).toMatchObject({ total: 4, neu: 1, dublette_vorhanden: 1, dublette_in_datei: 1, fehler: 1 });
    // Vorschau speichert nichts
    expect((await c.get('/api/contacts')).body.total).toBe(1);

    const commit = await c.post('/api/import/contacts', { csv, commit: true, webinar_origin: 'Testwebinar' });
    expect(commit.body.created).toBe(1);
    const list = (await c.get('/api/contacts?q=anna')).body.rows;
    expect(list).toHaveLength(1);
    expect(list[0].webinar_origin).toBe('Testwebinar');
    expect(list[0].created_at).toBe('2026-03-03T17:30:00.000Z');
  });
});
