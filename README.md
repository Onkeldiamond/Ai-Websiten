# Struktur Cockpit – Vertriebs- und Führungssystem

Demo eines individuellen Systems für Tom und seine Vertriebsstruktur im Bereich Edelmetall-Sparpläne:
Interessenten, Vertriebsarbeit, Teamführung über mehrere Ebenen und Onboarding in einer Anwendung –
mit echter Datenbank, Anmeldung und serverseitig geprüften Rechten.

> **Status: Demo / Pilotversion.** Alle Beispieldaten sind fiktiv. Vor einem Produktivbetrieb müssen
> technische Sicherheit, Datenschutz, Hosting und betriebliche Zuständigkeiten gesondert geprüft werden.

**Vorführung:** [`docs/VORFUEHRUNG.md`](docs/VORFUEHRUNG.md) – fünfminütige Anleitung für das Gespräch mit Tom.
**Echtbetrieb:** [`docs/GO-LIVE.md`](docs/GO-LIVE.md) – Einrichtung bei **Hetzner** (deutscher Anbieter, Server in Deutschland) mit automatischer Server-Einrichtung (`deploy/hetzner/`), erste Schritte für Tom, Betrieb und Datenschutz.

### Version 4 – Webinare
- Neuer Bereich **Webinare**: Produkt- und Recruiting-Webinare getrennt, mit Anmeldungen, Live-Teilnahme, „bis zum Ende“, neuen Kontakten und Ergebnissen (Termine, Anträge, Abschlüsse bzw. Kennenlerngespräche und neue Partner).
- **Webinar-Leads im Vergleich** zu anderen Leads (Empfehlung, Webseite, Ads) mit allen Kennzahlen, Drilldown und Zeitraum bis 90 Tage.
- **Recruiting-Status** am Kontakt (interessiert → Kennenlerngespräch → Partner geworden), optional mit dem späteren Zugang verknüpft; Kennzahl „Partner gewonnen“.
- Webinar-Historie je Kontakt; erneute Anmeldungen erzeugen keine doppelten Kontakte. Teilnehmerlisten per CSV einem Webinar zuordnen. Herkunftsfilter in der Kontaktliste.

### Version 3 – bereit für den Echtbetrieb
- **Einladungslinks** statt Passwörter: Zugänge ohne Passwort anlegen, persönlichen Link weitergeben, Person legt Passwort selbst fest (14 Tage gültig, einmal nutzbar). „Passwort-Link“ zum Zurücksetzen, „Mein Konto“ zum Ändern.
- **Strukturimport** per CSV mit Vorschau, Fehlerprüfung (unbekannte Führungsperson, Partner als Führungsperson, Kreise) und Einladungslinks für alle (`vorlagen/struktur-import.csv`).
- **Onboarding starten** nach Standardvorlage (fünf Cs, 17 Schritte, Mentor und Buddy) direkt auf der Personenseite.
- **Kurse pflegen:** Lektionen bearbeiten und ergänzen, Video- und Skool-Links eintragen (nur Links, keine Synchronisierung).
- **Hosting:** `Dockerfile`, `render.yaml` (Echtbetrieb + öffentliche Demo, Frankfurt), Health-Check, Ersteinrichtung des Admin-Zugangs per Einladungslink im Server-Log, tägliche Datenbanksicherung (14 Tage).
- „Erste Schritte“ auf der Startseite eines leeren Systems.

---

## Schnellstart

Voraussetzung: **Node.js 20.11 oder neuer**. Keine weiteren Dienste.

```bash
npm install
npm run demo:reset      # Demo-Datenbank mit fiktiver Struktur (17 Personen)
npm run build && npm start   # http://localhost:3001
# oder zum Entwickeln: npm run dev → http://localhost:5173
```

```bash
npm test                # 49 Tests (Abläufe, Rechte, Struktur, Kennzahlen, Vorführfälle, Echtbetrieb, Webinare)
npm run typecheck
```

### Drei Perspektiven

Auf der Anmeldeseite oder oben rechts über **„Ansicht (Demo): Tom / Teamleiter / Vertriebspartner“**.
Der Wechsel ist eine **echte Anmeldung** als Beispielperson – alle Zugriffsprüfungen gelten unverändert.
Er funktioniert nur in einer als Demo markierten Datenbank (sonst HTTP 404).

| Ansicht | Beispielperson | Startseite |
|---|---|---|
| Tom | Tom (Demo), Administrator, Direktor | **Gesamtstruktur** – „Wie läuft meine Struktur und wo braucht jemand Unterstützung?“ |
| Teamleiter | Markus Feld, Team Nord (mit Unterteam) | **Mein Team** – eigene Arbeit, direkte Partner, Unterteams, Einarbeitung |
| Vertriebspartner | Nora Fink, in Einarbeitung | **Mein Tag** – „Was mache ich als Nächstes?“ |

Alle weiteren Demo-Zugänge (Passwort `demo-passwort`) stehen aufklappbar auf der Anmeldeseite.

### Fiktive Beispielstruktur

```
Tom (Demo) – Direktor
├─ Markus Feld – Teamleiter · Team Nord
│   ├─ Jonas Wirth, Lea Hoffmann (Senior-Partner), Kim Vogel (in Einarbeitung)
│   └─ Paul Brenner – führt Unterteam Nord-Ost, Stufe Senior-Partner
│        └─ Nora Fink (in Einarbeitung), Timo Albers, Elif Demir
├─ Sabine Kurz – Teamleiterin · Team Süd
│   ├─ Can Yilmaz, Mara Engel
│   └─ Felix Lang – führt Unterteam Süd-West, Stufe Vertriebspartner
│        └─ Jana Roth (in Einarbeitung), Ole Peters
└─ Lisa Brandt, Ben Kraus – direkt bei Tom
```
Zwei Führungsebenen unter Tom, 12 Vertriebspartner, 4 Führungskräfte. Paul und Felix zeigen, dass
**Karrierestufe und Führungsverantwortung getrennt** sind.

---

## Änderungen in dieser Überarbeitung (Version 2)

- **Verschachtelte Struktur:** zuständige Führungsperson je Person; Sichtbarkeit für Teamleiter = gesamte Unterstruktur (rekursiv, serverseitig). Karrierestufe als eigenes Feld ohne Einfluss auf Rechte. Zyklenschutz und Protokoll für Strukturwechsel.
- **Drei Startseiten** (Gesamtstruktur / Mein Team / Mein Tag) und **Demo-Ansichtswechsel**.
- **Strukturbaum** (ausklappbar, auf dem Handy als Liste) und **Personen-Detail** mit eigener Leistung, direktem Team, gesamter Unterstruktur, offenen Aufgaben, Reviews, Onboarding und Hinweisen; Aktionen „Aufgabe vereinbaren“ und „Review vereinbaren“.
- **Zentraler Eingang** mit Quellen Webseite, Meta Ads, Produkt-Webinar, Karriere-Webinar, Empfehlung; nachvollziehbare Zuteilungsregel; erste Aufgabe; Schutz vor Doppelkontakten bei erneuter Anmeldung. **„Beispielanfrage simulieren“** (nur Demo).
- **Gespräch dokumentieren** als ein Vorgang (Notiz, Termin wahrgenommen, Phase, nächster Schritt, Follow-up); Schnellaktionen **Antrag erfassen / Abschluss dokumentieren / Verlust**.
- **Kennzahlen:** neu „Kontaktiert“ und „Gespräche dokumentiert“; Filter **Letzte 7 Tage / Laufender Monat / Benutzerdefiniert** und **Eigene Leistung / Direktes Team / Gesamte Unterstruktur**.
- **Hinweise als beobachtbare Sachverhalte** (überfällige Follow-ups, Chancen ohne nächsten Schritt, Termine ohne Ergebnis, Interessenten ohne Erstkontakt, Feedback offen, kein Review geplant).
- **Onboarding nach den fünf Cs** mit Mentor, Buddy, Fälligkeiten, Feedback, Reviews und drei getrennten Nachweisen; **Betreuerseite** für Mentoren und Führungskräfte.
- **Kursbereich** mit Modulen, Lektionen, Video-Platzhalter, Materialien und Praxisaufgabe, verbunden mit dem Lernplan.
- Datenbank-Migration `002` – bestehende Datenbanken aus Version 1 werden ohne Datenverlust angehoben (geprüft).

---

## Funktionierend · Simuliert · Noch nicht umgesetzt

### ✅ Funktionierend (echte Speicherung, nach Neustart erhalten, serverseitig geprüft)
- Anmeldung, Sitzungen, Rollen; Sichtbarkeit nach Unterstruktur; fremde Datensätze → 404
- Kontakte (anlegen, bearbeiten, suchen, archivieren, Dublettenhinweis, CSV-Import/-Export), Herkunft, Einladende ≠ Betreuung
- Pipeline mit protokollierten Phasenwechseln, Antrag ≠ Abschluss, Verlustgrund
- Termine, Aufgaben, Führungsaufgaben mit Personenbezug, Gespräch dokumentieren
- Eingang mit Zuteilungsregel und Doppelanmeldungs-Erkennung (die Verarbeitungsfunktion ist für spätere Integrationen ausgelegt)
- Struktur, Personen-Detail, Reviews, Hinweise
- Kennzahlen aus Datensätzen, Drilldown, Quoten mit Zähler/Nenner, „Keine Daten“ bei Nenner 0
- Onboarding (5 Cs) mit getrennten Nachweisen, Mentorfeedback, Betreuerseite; Kursfortschritt
- Verwaltung: Zugänge, Führungsperson, Karrierestufe, Teams, Phasen, Änderungsprotokoll

### 🟡 Simuliert
- **Eingang:** „Beispielanfrage simulieren“ erzeugt fiktive Anfragen. **Keine** Anbindung an Webseite, Meta, Zoom oder Webinar-Tools.
- **Demo-Ansichtswechsel:** Anmeldung als Beispielperson ohne Passwort – nur in der Demo-Datenbank.
- **Kursinhalte:** Platzhalter-Texte, Video-Platzhalter, Materialnamen ohne Dateien. Keine Skool-Synchronisierung.
- Keine echten Nachrichten oder Einladungen (Aufgaben/Reviews sind interne Einträge).

### 🔜 Noch nicht umgesetzt (offene Punkte)
- **Historische Strukturzuordnung:** Ergebnisse zählen zur *aktuellen* Person und Struktur. Strukturwechsel werden protokolliert (`structure_changes`), frühere Ergebnisse aber nicht nach der damaligen Zuordnung ausgewertet.
- Recruiting-Pipeline für Karriere-Interessenten (heute: Kontakt + Aufgabe an Führungskraft, ohne eigene Bewerberphasen)
- Umsatz, Provision, Vertragsvolumen (Definitionen offen; nur optionale Sparrate als Angabe)
- Echte Integrationen (Tally, Make, Zoom, Brevo, Google Sheets, Teaching Socials), Kursverwaltung in der Oberfläche
- Freigabeprozesse, Unterschriften, KI-Funktionen
- Vergleich zwischen Teams für Teamleiter (bewusst weggelassen; wäre nur mit zusammengefassten Kennzahlen zulässig)

---

## Technik

| Bereich | Umsetzung |
|---|---|
| Server | Node.js, Express, SQLite (better-sqlite3), SQL-Migrationen in `server/db/migrations` |
| Rechte | zentral in `server/scope.ts` (Unterstruktur über `users.manager_id`, rekursiv) |
| Kennzahlen | zentral in `server/metrics.ts`, Definitionen in [`docs/KENNZAHLEN.md`](docs/KENNZAHLEN.md) |
| Oberfläche | React, Vite, eigenes CSS mit Design-Tokens (`web/src/theme.css`) |
| Tests | Vitest + Supertest gegen echte Test-Datenbanken |

Demo- und Echtdaten liegen in getrennten Dateien (`data/demo.sqlite` bzw. per `npm run setup:prod` angelegte
Echt-Datenbank). Das Demo-Skript verweigert jede Datei, die nicht als Demo markiert ist.
Architektur und Ausbaupfad: [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md).

## Vor einem Produktivbetrieb zu klären
Keine pauschale DSGVO-Konformität. Offen sind u. a. Hosting und Auftragsverarbeitung, HTTPS
(`COOKIE_SECURE=true`), Backups, Lösch- und Aufbewahrungsfristen, Rollen- und Verantwortlichkeiten
zwischen Tom und den Partnern, Passwort-Richtlinie/Zwei-Faktor-Anmeldung, Sicherheitsprüfung.
Gespeichert werden nur Kontakt- und Vertriebsdaten – keine Ausweis-, Bank- oder Vertragsunterlagen.
