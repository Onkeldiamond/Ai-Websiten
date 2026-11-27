# Struktur Cockpit – CRM für Vertrieb und Vertriebsstruktur

Erste funktionsfähige Version (Pilot) für den Vertrieb von Edelmetall-Sparplänen:
Interessenten, Gespräche, Termine, Follow-ups, Verkaufschancen, Teams und
nachvollziehbare Kennzahlen – mit serverseitig durchgesetzten Rollenrechten.

> Status: **Pilotversion für die lokale Demo und erste Tests mit wenigen Nutzern.**
> Vor einem Produktivbetrieb müssen technische Sicherheit, Datenschutz, Hosting und
> betriebliche Zuständigkeiten gesondert geprüft werden (siehe unten).

---

## Schnellstart (lokal)

Voraussetzung: **Node.js 20.11 oder neuer** (getestet mit Node 22). Keine weiteren Dienste nötig.

```bash
npm install
npm run demo:reset      # erstellt data/demo.sqlite mit fiktiven Beispieldaten
npm run dev             # API auf :3001, Oberfläche auf http://localhost:5173
```

Produktionsähnlicher Start (ein Prozess, Oberfläche wird vom Server ausgeliefert):

```bash
npm run build
npm start               # http://localhost:3001
```

Tests und Typprüfung:

```bash
npm test                # 26 API-Tests gegen echte Test-Datenbanken
npm run typecheck
```

### Demo-Zugänge (nur Demo-Datenbank, alle Personen fiktiv)

Passwort für alle: **`demo-passwort`**. Auf der Anmeldeseite der Demo genügt auch ein Klick auf den Namen.

| Person          | E-Mail                          | Rolle             | Sieht                       |
|-----------------|---------------------------------|-------------------|-----------------------------|
| Anna Berger     | `admin@demo.local`              | Administrator     | alles, Verwaltung           |
| Markus Feld     | `teamleitung.nord@demo.local`   | Teamleiter        | Team Nord                   |
| Sabine Kurz     | `teamleitung.sued@demo.local`   | Teamleiter        | Team Süd                    |
| Jonas Wirth     | `partner.nord1@demo.local`      | Vertriebspartner  | nur eigene Datensätze       |
| Lea Hoffmann    | `partner.nord2@demo.local`      | Vertriebspartner  | nur eigene Datensätze       |
| Can Yilmaz      | `partner.sued1@demo.local`      | Vertriebspartner  | nur eigene Datensätze       |
| Mara Engel      | `partner.sued2@demo.local`      | Vertriebspartner  | nur eigene Datensätze       |

`npm run demo:reset` setzt die Demo jederzeit auf den Ausgangszustand zurück.

### Demo- und Echtdaten sind getrennt

| | Demo | Echtbetrieb |
|---|---|---|
| Datei | `data/demo.sqlite` | `data/crm.sqlite` (frei wählbar) |
| Anlegen | `npm run demo:reset` | `npm run setup:prod` (fragt Admin-Zugang ab) |
| Kennzeichnung | Banner „Demo-Umgebung“, Demo-Zugänge auf der Anmeldeseite | kein Banner, keine Zugangsliste |
| Schutz | – | Das Seed-Skript verweigert jede Datei, die nicht als Demo markiert ist |

Umschalten über `DATABASE_PATH` in `.env` (Vorlage: `.env.example`). Datenbankdateien sind per
`.gitignore` vom Repository ausgeschlossen.

---

## Was funktioniert – implementiert, simuliert, geplant

### ✅ Implementiert (mit echter Datenhaltung, nach Neustart erhalten)

**Übersicht (Dashboard)**
- Handlungsbedarf (Stand heute): überfällige Aufgaben, Aufgaben der nächsten 7 Tage,
  Verkaufschancen ohne Follow-up, vergangene Termine ohne Ergebnis.
- Zeitraum: neue Interessenten, Termine vereinbart / fällig / wahrgenommen, Anträge, Abschlüsse –
  jeweils mit Vergleich zur gleich langen Vorperiode.
- Quoten mit sichtbarem Zähler und Nenner, „Keine Daten“ bei Nenner 0.
- Filter: letzte 7 / 30 Tage, frei wählbar, Team, zuständige Person (im URL gespeichert).
- **Jede Kennzahl öffnet die zugrunde liegenden Datensätze** (gleiche Abfrage wie der Zählwert).
- Fällige Aufgaben direkt abhaken, nächste Termine.

**Kontakte**
- Anlegen, bearbeiten, suchen (Name, E-Mail, Telefon, Gruppencode, Einladende), filtern, archivieren
  mit Grund, wiederherstellen.
- Betreuungsperson und Teamzuordnung getrennt; Einladende, Gruppencode, Webinar-Herkunft.
- Verlauf: Notizen und Aktivitäten (Anruf, WhatsApp, E-Mail, Zoom, Treffen), Phasenwechsel,
  Termine, erledigte Aufgaben – chronologisch.
- Mehrere Verkaufschancen je Person.
- E-Mail-Normalisierung und **Dublettenhinweis** (gleiche E-Mail stark, gleiche Telefonnummer schwach);
  Anlage nur nach bewusster Bestätigung, **keine automatische Zusammenführung**.
  Fremde Datensätze werden dabei nicht offengelegt („bereits in einem anderen Bereich erfasst“).
- Dubletten-Übersicht, CSV-Export (Excel-tauglich, Schutz vor Formel-Injektion).
- Umverteilung an eine andere Betreuung nimmt offene Chancen, offene Aufgaben und künftige Termine mit.

**Pipeline**
- Phasen: Neu → Kontakt aufgenommen → Termin vereinbart → Gespräch durchgeführt →
  Antrag eingereicht → Abgeschlossen / Verloren (Namen, Reihenfolge, weitere offene Phasen konfigurierbar).
- Wechsel per Auswahlfeld **oder** Drag-and-drop; optionaler Kommentar und nächster Schritt.
- Jeder Wechsel wird mit Zeitpunkt, Person, Von/Nach protokolliert (`stage_changes`).
- Verlustgrund ist Pflicht bei „Verloren“.
- „Antrag eingereicht“ (Datum bleibt erhalten) und „Abgeschlossen“ werden getrennt erfasst.

**Termine, Aufgaben, Follow-ups**
- Termine mit Art, Kanal, Status (geplant, bestätigt, wahrgenommen, nicht erschienen, abgesagt);
  Bestätigungszeitpunkt wird einmalig gespeichert.
- Ansicht „Ergebnis fehlt“ für vergangene Termine ohne Status-Pflege.
- Aufgaben mit Fälligkeit, Zuständigkeit, Bezug zu Kontakt/Chance; abschließen, wieder öffnen,
  überfällige erkennen.

**Team, Rollen, Berechtigungen**
- Administrator, Teamleiter, Vertriebspartner – **serverseitig bei jeder Abfrage durchgesetzt**
  (zentral in `server/scope.ts`). Fremde Datensätze liefern 404, ohne ihre Existenz zu verraten.
- Verwaltung (nur Admin): Zugänge, Teams und Teamleitung, Pipeline-Phasen, Änderungsprotokoll.
- Deaktivierte Zugänge verlieren sofort alle Sitzungen.

**Auswertung**
- Team-Übersicht je Person mit Quoten (Zähler/Nenner), Summenzeile und neutralen
  **Unterstützungshinweisen** (überfällige Aufgaben, Chancen ohne Follow-up, Termine ohne Ergebnis,
  keine erfassten Aktivitäten).
- Definitionen aller Kennzahlen in der Oberfläche und in [`docs/KENNZAHLEN.md`](docs/KENNZAHLEN.md).

**CSV-Import** (z. B. Webinar-Anmeldungen aus Google Sheets)
- Vorschau ohne Speichern, Spaltenerkennung, Fehler- und Dublettenprüfung (gegen Bestand und innerhalb der Datei),
  Übernahme nur neuer Zeilen, Anmeldedatum wird übernommen.

**Technik & Sicherheit**
- Passwörter mit scrypt gehasht, HttpOnly-Session-Cookies (SameSite=Lax), CSRF-Header,
  Login-Bremse, Sicherheits-Header (helmet), serverseitige Validierung (zod) mit deutschen Meldungen.
- Änderungsprotokoll (`audit_log`) für Anlage, Änderung, Archivierung, Statuswechsel, Export, Import.
- SQL-Migrationen (`server/db/migrations`), keine Geheimnisse im Frontend oder Repository.

### 🟡 Simuliert / bewusst eingeschränkt
- **Keine echten Nachrichten**: Termine und Aufgaben sind interne Hinweise; es werden keine E-Mails,
  WhatsApp-Nachrichten oder Kalendereinladungen versendet.
- **Keine Freigaben**: „Abgeschlossen“ wird nur dokumentiert – keine Unterschriften, Vertrags- oder Produktfreigaben.
- **Sparrate** ist eine optionale Angabe je Chance; **Umsatz, Provision, Vertragsvolumen** sind nicht
  implementiert, weil die betrieblichen Definitionen offen sind. Es werden keine Umsatzwerte angezeigt.
- Demo-Daten sind fiktiv und relativ zum heutigen Datum erzeugt.

### 🔜 Geplant (Architektur vorbereitet, nicht umgesetzt)
Recruiting, Onboarding (5 Cs), Kurs-Verknüpfung (Skool-Links), Webinar-Verwaltung,
Live-Integrationen (Tally, Make, Zoom, Brevo, Google Sheets), Teaching-Socials-Anbindung,
KI-Zusammenfassungen. Details und Vorgehen: [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md).

---

## Technische Entscheidungen (kurz begründet)

| Entscheidung | Begründung |
|---|---|
| **TypeScript durchgängig** | Eine Sprache für Server und Oberfläche, gemeinsame Auswahllisten (`shared/enums.ts`). |
| **Express + SQLite (better-sqlite3)** | Echte relationale Datenbank ohne Server, Betrieb ohne Kosten, Backup = Datei kopieren. Wechsel auf PostgreSQL später möglich (Standard-SQL, zentrale Datenzugriffe). |
| **SQL-Migrationen statt ORM** | Volle Transparenz über Schema und Abfragen, insbesondere für Kennzahlen und Berechtigungsfilter. |
| **React + Vite** | Verbreitet, schnell, gute Bedienbarkeit auf Desktop und iPad. |
| **Eigenes CSS mit Design-Tokens** | Ruhiges Erscheinungsbild ohne schweres UI-Framework; Farben zentral in `web/src/theme.css`. |
| **zod-Validierung auf dem Server** | Jede Eingabe wird serverseitig geprüft, unabhängig von der Oberfläche. |

Produktname und Untertitel: `APP_NAME`, `APP_TAGLINE` in `.env`. Farben/Logo: `web/src/theme.css`, `web/src/components/Layout.tsx`.

## Projektstruktur

```
server/            API (Express)
  db/migrations/   SQL-Schema (versioniert)
  routes/          Kontakte, Pipeline, Termine/Aufgaben, Kennzahlen, Import, Verwaltung
  scope.ts         zentrale Berechtigungsregeln
  metrics.ts       zentrale Kennzahl-Definitionen
shared/enums.ts    Auswahllisten für Server und Oberfläche
web/src/           Oberfläche (React)
scripts/           Demo-Daten, Admin-Einrichtung
tests/             API-Tests (Abläufe, Berechtigungen, Kennzahlen, Import)
docs/              Kennzahlen, Architektur & Ausbaustufen
```

## Was die Tests abdecken

- Kontakt anlegen und nach Neustart (neue DB-Verbindung, neue App-Instanz) wiederfinden
- Verkaufschance verschieben, Protokoll mit Zeitpunkt/Person/Kommentar, Antrag ≠ Abschluss, Verlustgrund Pflicht
- Aufgabe anlegen, als überfällig erkennen, abschließen
- Dublettenhinweis bei gleicher normalisierter E-Mail (auch bereichsübergreifend ohne Datenpreisgabe)
- Kennzahlen und Quoten anhand kontrollierter Daten mit fester Uhr, inkl. Zeitzonengrenzen, Nenner 0, Drilldown = Zählwert
- Partner kann fremde Datensätze weder lesen, ändern noch Kinddatensätze anhängen
- Teamleiter sehen ausschließlich ihren Bereich; Verwaltung nur für Admins; Deaktivierung wirkt sofort
- CSV-Import mit Vorschau, Dubletten und Fehlern

## Vor einem Produktivbetrieb zu klären

Diese Version behauptet **keine** DSGVO-Konformität. Offen sind u. a.:
Hosting (Standort, Auftragsverarbeitung), HTTPS und `COOKIE_SECURE=true`, Backups und
Wiederherstellung, Lösch- und Aufbewahrungsfristen, Auskunftsprozesse, Rollen- und
Verantwortlichkeiten (Verantwortlicher vs. Vertriebspartner), Passwort-Richtlinie und ggf.
Zwei-Faktor-Anmeldung, Penetrationstest, Protokollierung von Lesezugriffen.
Es werden bewusst **nur Kontakt- und Vertriebsdaten** gespeichert – keine Ausweis-, Bank- oder Vertragsunterlagen.
