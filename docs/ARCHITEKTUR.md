# Architektur, Berechtigungen und Ausbaustufen

## Datenmodell (Version 1)

```
teams ──< users (team_id = Mitgliedschaft)      teams.leader_id → users (Teamleitung)
users ──< contacts (owner_id = Betreuung)        contacts.team_id = Teamzuordnung (getrennt!)
contacts ──< opportunities ──< stage_changes     (lückenloses Phasenprotokoll)
contacts ──< appointments  (optional → opportunity)
contacts ──< tasks         (optional → opportunity; Kontakt optional)
contacts ──< activities    (Notizen, Anrufe, WhatsApp …)
pipeline_stages            (konfigurierbar: Name, Reihenfolge, aktiv; Art open/won/lost fest)
audit_log                  (wer hat wann was geändert)
meta                       (u. a. mode = demo | production)
```

Jeder Vorgang (Chance, Termin, Aufgabe) trägt eigene `owner_id`/`assignee_id` und `team_id`.
So greift ein einheitlicher Berechtigungsfilter, und die Historie bleibt korrekt, auch wenn
ein Kontakt später umverteilt wird (abgeschlossene Vorgänge behalten ihre Zuständigkeit).

## Berechtigungen

Zentral in `server/scope.ts`:

| Rolle | Lesen/Ändern | Zuordnen an |
|---|---|---|
| Administrator | alles | alle aktiven Personen und Teams |
| Teamleiter | Datensätze der geleiteten Teams + eigene | sich selbst und Mitglieder der geleiteten Teams |
| Vertriebspartner | nur eigene | nur sich selbst, nur eigenes Team |

- Durchsetzung **in jeder SQL-Abfrage**, nicht in der Oberfläche.
- Nicht sichtbare Datensätze → HTTP 404 (keine Existenzauskunft).
- Kinddatensätze (Notiz, Aufgabe, Termin, Chance) nur an sichtbaren Kontakten.
- Dublettenprüfung meldet fremde Treffer nur als Anzahl.
- Später möglich: Hierarchie (Teams in Teams / Downline) über `teams.parent_id` und rekursiven Scope –
  bewusst noch nicht gebaut, weil die Struktur noch nicht festgelegt ist.

## Ausbaustufen – vorgesehene Anknüpfungspunkte

Jedes Modul bekommt eigene Tabellen, Routen und Seiten. Der Kern (Kontakte, Personen, Teams, Aufgaben,
Berechtigungen, Kennzahlen) wird wiederverwendet.

### Recruiting
- Tabelle `applicants` (Herkunft: Ads, Empfehlung, Karriere-Webinar; Phase; nächster Schritt; Verantwortlich).
- Eigene, konfigurierbare Phasen analog `pipeline_stages` (z. B. `pipeline_stages.pipeline = 'recruiting'`).
- Übergabe „angenommen“ → legt `users`-Zugang (inaktiv) und Onboarding-Plan an.

### Onboarding (5 Cs)
- `onboarding_plans` (Person, Mentor, Start), `onboarding_items` (Kategorie: Compliance, Clarity, Culture,
  Connection, Check-back; Aufgabe, Lernmaterial-Link, Review-Termin, erledigt/geprüft von).
- Fortschritt = erledigte **und geprüfte** Einträge ÷ alle Einträge; getrennt nach den fünf Cs.
- Review-Termine nutzen die bestehende Termin-Logik.

### Kurse (Skool)
- Zunächst nur `course_links` (Titel, URL, Modul) und Verknüpfung mit Onboarding-Einträgen.
- **Keine** Skool-API und keine automatische Fortschrittsübernahme. Fortschritt wird manuell bestätigt.

### Webinare
- `webinars` (Titel, Typ Produkt/Recruiting, Datum, Kampagne), `webinar_registrations`
  (Kontakt, Einladende, Gruppencode, angemeldet, live, bis zum Ende, Aufzeichnung).
- Kontakte behalten ihre Historie über mehrere Webinare. Das heutige Feld `webinar_origin` wird zur Erstquelle.
- Kennzahlen pro Webinar und pro Einladendem (Registrierung → Teilnahme → Termin → Antrag).

### Integrationen (nach CSV)
Grundsätze für jede echte Anbindung (Tally, Make, Zoom, Brevo, Google Sheets, Teaching Socials):
1. Eingehende Daten über einen **dokumentierten Webhook-Endpunkt** mit eigenem Token je Quelle.
2. **Idempotenz**: Tabelle `inbound_events (source, external_id UNIQUE, payload, status, error)` –
   doppelte Zustellungen werden erkannt und nicht doppelt verarbeitet.
3. Verarbeitung nutzt dieselbe Validierung und Dublettenprüfung wie die Oberfläche.
4. Fehler landen sichtbar in einer Fehlerliste mit Wiederholungsmöglichkeit.
5. Ausgehende Nachrichten (E-Mail/WhatsApp) nur nach separater Freigabe und mit Einwilligungsnachweis.

Zu **Teaching Socials**: Schnittstellen sind unbekannt. Es wird keine Kompatibilität behauptet.
Der Weg wäre: deren Datenformat dokumentieren lassen → Abgleichsregeln festlegen (Quelle der Wahrheit je Feld) →
Import/Webhook nach den Grundsätzen oben.

### KI (später)
- Zusammenfassung des Kontaktverlaufs und Vorschlag für den nächsten Schritt – als Entwurf, den ein Mensch übernimmt.
- **Keine** autonomen Produktberatungen, Finanzempfehlungen oder Nachrichten an Kunden.
- Vorab klären: Datenverarbeitung beim KI-Anbieter, Auftragsverarbeitung, welche Felder übermittelt werden.

## Betrieb

- Eine Datei = eine Datenbank (`DATABASE_PATH`). Backup: Datei bei gestopptem Server kopieren oder
  `sqlite3 data/crm.sqlite ".backup backup.sqlite"`.
- Migrationen laufen beim Start automatisch (`schema_migrations`).
- Für Mehrbenutzerbetrieb im Internet: Hosting mit HTTPS, `COOKIE_SECURE=true`, regelmäßige Backups;
  ab mehreren Teams/hoher Last Wechsel auf PostgreSQL erwägen.
