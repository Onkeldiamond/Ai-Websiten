# Go-live: Struktur Cockpit für Tom

Ziel: Tom und sein Team arbeiten unter einer eigenen Webadresse mit echten Zugängen.
Zusätzlich gibt es eine öffentliche Demo-Adresse mit fiktiven Daten zum Zeigen (auch auf iPad/Handy).

---

## 1. Was ich von euch brauche

### Von dir (Deimantas) – für den technischen Start
| # | Was | Warum |
|---|---|---|
| 1 | **GitHub-Zugriff für Claude freischalten** (claude.ai → Einstellungen → Connectors → GitHub, Claude-App für das Repository installieren) | Der Code liegt bisher nur in dieser Sitzung. Render holt ihn von GitHub. |
| 2 | **Render-Konto** (render.com, mit deiner Firmen-E-Mail) und Zahlungsmittel | Hosting in Frankfurt. Echtbetrieb nach meinem Kenntnisstand ca. 7–8 USD/Monat (Plan „Starter“ + 1 GB Laufwerk), Demo kostenlos – bitte aktuelle Preise bei Render prüfen. |
| 3 | Entscheidung: **eigene Adresse?** (z. B. `cockpit.domain-von-tom.de`) | Ohne eigene Domain läuft es unter `…onrender.com`. Mit Domain: einen DNS-Eintrag beim Domain-Anbieter setzen. |

### Von Tom – fachlich (kann nach dem Start ergänzt werden)
| # | Was | Format |
|---|---|---|
| 1 | **Toms Login-E-Mail** und Name, wie er angezeigt werden soll | Text |
| 2 | **Struktur:** alle Teamleiter und Partner mit Führungsperson, Karrierestufe, Team | `vorlagen/struktur-import.csv` ausfüllen |
| 3 | **Karrierestufen-Bezeichnungen**, wie Tom sie verwendet (falls abweichend) | Liste |
| 4 | **Zuteilungsregeln** für neue Interessenten bestätigen oder anpassen (siehe Seite „Eingang“) | kurze Rückmeldung |
| 5 | **Kursinhalte:** Skool-Links bzw. Video-Links je Lektion, ggf. weitere Lektionen | Liste: Lektion → Link |
| 6 | **Bestehende Interessenten** aus Google Sheets (optional) | `vorlagen/kontakte-import.csv` |
| 7 | **Wer führt welche Reviews**, welcher Mentor für welche neue Person | kurze Liste |
| 8 | Optional: **Logo und Farben** | Datei / Hex-Werte |

### Rechtlich – vor dem Eintragen echter Kundendaten zu klären (nicht technisch lösbar)
- **Wer ist Verantwortlicher** für die Kundendaten (Tom persönlich, seine Firma, die Vertriebsgesellschaft)? Bei selbstständigen Partnern im Strukturvertrieb ist das nicht selbstverständlich.
- **Auftragsverarbeitungsvertrag** mit Render (Render bietet ein DPA an) und ggf. zwischen dir und Tom, wenn du den Betrieb übernimmst.
- Kurze **Datenschutzinformation** für Interessenten (woher die Daten kommen, wofür sie genutzt werden).
- **Lösch- und Aufbewahrungsfristen** (z. B. nach wie vielen Monaten ohne Kontakt archiviert/gelöscht wird).
Diese Punkte bitte mit Datenschutzberatung/Anwalt klären. Das System speichert bewusst nur Kontakt- und Vertriebsdaten.

---

## 2. Einrichtung auf Render (ca. 20 Minuten)

1. Code auf GitHub bringen (erledige ich, sobald der GitHub-Zugriff freigeschaltet ist).
2. Bei Render: **New → Blueprint** → Repository `Ai-Websiten` wählen → Render liest `render.yaml` und schlägt zwei Dienste vor:
   - `struktur-cockpit` (Echtbetrieb, Frankfurt, Plan „Starter“, Laufwerk 1 GB)
   - `struktur-cockpit-demo` (Demo, kostenlos)
3. Beim Echtbetrieb diese Werte eintragen:
   - `BOOTSTRAP_ADMIN_EMAIL` = Toms E-Mail
   - `BOOTSTRAP_ADMIN_NAME` = z. B. „Tom Weigl“
   - `PUBLIC_URL` = die spätere Adresse, z. B. `https://struktur-cockpit.onrender.com`
4. **Apply** → Render baut beide Dienste (einige Minuten).
5. Im Dienst `struktur-cockpit` → **Logs** öffnen. Dort steht einmalig:
   `Ersteinrichtung: Admin-Zugang für … angelegt. Passwort festlegen über diesen Link: https://…/einladung/…`
   Diesen Link **persönlich an Tom** geben. Er legt sein Passwort selbst fest (Link 14 Tage gültig, einmal nutzbar).
6. Optional eigene Domain: Dienst → Settings → Custom Domains → Anweisung von Render beim Domain-Anbieter eintragen. Danach `PUBLIC_URL` anpassen.

Die Demo-Adresse (`struktur-cockpit-demo…onrender.com`) kann sofort geteilt werden. Sie schläft nach Inaktivität und braucht beim ersten Aufruf ca. 30–60 Sekunden; bei jedem Neustart werden die Beispieldaten neu erzeugt.

---

## 3. Erste Schritte für Tom im System

Die Startseite zeigt eine Karte „Erste Schritte“, solange die Struktur leer ist:
1. **Verwaltung → Struktur importieren** (`vorlagen/struktur-import.csv`) → Vorschau prüfen → „Zugänge anlegen“.
2. **Einladungslinks** an Teamleiter und Partner weitergeben (z. B. per WhatsApp). Jede Person legt ihr Passwort selbst fest. Das System verschickt nichts.
3. **Kurse → Lektion bearbeiten:** Video- oder Skool-Links eintragen.
4. **CSV-Import:** bestehende Interessenten übernehmen (Dubletten werden übersprungen).
5. Für neue Partner auf der Personenseite **„Onboarding starten“** (Standardplan nach den fünf Cs mit Mentor und Buddy).

Passwort vergessen? Verwaltung → Zugang → **„Passwort-Link“** erzeugen und weitergeben.

---

## 4. Betrieb

| Thema | Umsetzung |
|---|---|
| Datenhaltung | SQLite-Datei auf dem dauerhaften Render-Laufwerk (`/var/data/crm.sqlite`) |
| Sicherung | automatisch täglich in `/var/data/backups`, 14 Tage aufbewahrt. **Zusätzlich empfohlen:** monatlich eine Sicherung herunterladen (Render Shell) – das Laufwerk selbst ist keine externe Sicherung. |
| Updates | neue Version auf GitHub → Render baut automatisch neu; Datenbank-Migrationen laufen beim Start |
| Sicherheit | HTTPS durch Render, Secure-Cookies, Passwörter als scrypt-Hash, Einladungslinks nur als Hash gespeichert, Rechte serverseitig |
| Überwachung | Render prüft `/api/health`; bei Ausfall E-Mail-Benachrichtigung in Render aktivieren |

**Grenzen der jetzigen Lösung:** Eine Instanz mit SQLite reicht für Tom und ein Team bis in die niedrige dreistellige Personenzahl. Darüber hinaus oder bei mehreren Strukturen: Umzug auf PostgreSQL. Keine Zwei-Faktor-Anmeldung, kein E-Mail-Versand, keine historische Strukturzuordnung (siehe README).
