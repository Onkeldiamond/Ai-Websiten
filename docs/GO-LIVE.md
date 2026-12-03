# Go-live: Struktur Cockpit bei Hetzner (Server in Deutschland)

Ziel: Tom und sein Team arbeiten unter einer eigenen Adresse (z. B. `https://cockpit.toms-domain.de`)
auf einem Server eines deutschen Anbieters mit Standort Deutschland.

Der Server richtet sich beim Anlegen **selbst** ein (Datei `deploy/hetzner/cloud-init.yaml`):
automatische Sicherheitsupdates, Firewall (nur SSH/HTTP/HTTPS), Schutz gegen Passwort-Raten,
Docker, HTTPS-Zertifikat (Let's Encrypt, automatische Verlängerung) und das CRM.

Auf demselben Server laufen zwei getrennte Instanzen:

| Adresse | Inhalt | Daten |
|---|---|---|
| `cockpit.<domain>` | Toms echtes CRM | eigene Datenbank, tägliche Sicherung |
| `demo.<domain>` | Vorführ-Demo (drei Ansichten, Demo-Zugänge auf der Anmeldeseite) | eigene Datenbank, nur fiktive Daten, jede Nacht frisch aufgebaut, für Suchmaschinen gesperrt |

Die Demo hat keine Verbindung zu den echten Daten. In der Demo nie echte Kundendaten eintragen – sie ist mit öffentlich sichtbaren Demo-Zugängen erreichbar.

Geprüft: Dieser Aufbau (CRM + Caddy über `docker compose`) wurde vollständig mit HTTPS, Einladungslink,
Neustart mit Datenerhalt, Notfall-Link und Sicherung getestet.

---

## 1. Was vorher da sein muss

| # | Was | Wo | Hinweis |
|---|---|---|---|
| 1 | **Hetzner-Konto** | hetzner.com → „Cloud“ → Registrieren | Identitätsprüfung kann etwas dauern. |
| 2 | **AV-Vertrag mit Hetzner** | Hetzner-Kundenkonto (accounts.hetzner.com) → Bereich zum Auftragsverarbeitungsvertrag | Online abschließen; Verantwortlicher ist, wer die Kundendaten verantwortet (mit Tom klären). |
| 3 | **Eine Domain** | beim Domain-Anbieter von Tom oder dir | Zwei Subdomains davon: `cockpit.` und `demo.`. Ohne Domain gibt es kein gültiges HTTPS. Domains mit Umlaut in der Punycode-Schreibweise eintragen (z. B. `vermögen-neu-denken.com` → `xn--vermgen-neu-denken-g3b.com`). |
| 4 | **GitHub-Lesezugriff für den Server** | github.com → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate | Resource owner: **Onkeldiamond** · Repository access: **Only select repositories → Ai-Websiten** · Permissions: **Contents: Read-only** · Gültigkeit z. B. 1 Jahr. Token kopieren (beginnt mit `github_pat_`). |
| 5 | **Toms Login-E-Mail und Name** | – | wird der erste Admin-Zugang |

---

## 2. Server anlegen (ca. 10 Minuten + 10 Minuten Wartezeit)

1. **Cloud Console** (console.hetzner.cloud) → neues Projekt „Struktur Cockpit“ → **Server hinzufügen**.
2. **Standort:** Nürnberg oder Falkenstein (Deutschland). *Nicht* Helsinki, Ashburn, Hillsboro oder Singapur.
3. **Image:** Ubuntu 24.04.
4. **Typ:** kleinster Shared-vCPU-Typ mit x86 (2 vCPU, 4 GB RAM reichen deutlich).
5. **Netzwerk:** IPv4 und IPv6 aktiviert lassen.
6. **SSH-Key:** optional. Ohne Schlüssel schickt Hetzner ein Root-Passwort per E-Mail; dann nutzt du die Web-Konsole (siehe unten). Mit Schlüssel wird SSH-Passwort-Login automatisch abgeschaltet.
7. **Backups:** **aktivieren** (kleiner Aufpreis). Das sind tägliche Abbilder des ganzen Servers, getrennt vom Server gespeichert – die wichtigste Sicherung.
8. **Cloud config:** den kompletten Inhalt von `deploy/hetzner/cloud-init.yaml` einfügen und oben **nur die Werte** im Abschnitt „BITTE AUSFÜLLEN“ ersetzen:
   ```
   DOMAIN=cockpit.toms-domain.de
   DEMO_DOMAIN=demo.toms-domain.de
   ADMIN_EMAIL=toms@email.de
   ADMIN_NAME=Tom Weigl
   GITHUB_TOKEN=github_pat_…
   INVITE_TOKEN=<zufällige Zeichenfolge, mind. 24 Zeichen>
   ```
   Mit `INVITE_TOKEN` steht Toms erster Link schon vorher fest: `https://cockpit.toms-domain.de/einladung/<INVITE_TOKEN>`.
   Den Text nach dem Erstellen nirgends aufbewahren oder weiterleiten (er enthält Token und Link).
9. **Name:** z. B. `struktur-cockpit` → **Kostenpflichtig erstellen**.
10. Die angezeigte **IPv4-Adresse** notieren.

## 3. Domain auf den Server zeigen lassen

Beim Domain-Anbieter **zwei A-Einträge** anlegen: `cockpit` → IPv4-Adresse des Servers und `demo` → dieselbe Adresse
(optional zusätzlich AAAA-Einträge mit der IPv6-Adresse).

Bei IONOS: Domains & SSL → Domain → **DNS** → Eintrag hinzufügen → Typ **A**, Hostname `cockpit`, Zeigt auf: IPv4-Adresse → Speichern; dasselbe für `demo`.
Zeigt die Domain dort auf fremde Nameserver, müssen die Einträge bei diesem Anbieter angelegt werden.
Das HTTPS-Zertifikat holt sich der Server automatisch, sobald der Eintrag wirkt (wenige Minuten bis wenige Stunden).

## 4. Einladungslink für Tom

Mit `INVITE_TOKEN` ist der Link bereits bekannt: `https://cockpit.<domain>/einladung/<INVITE_TOKEN>` – ihn **persönlich an Tom** geben,
sobald `https://cockpit.<domain>` lädt (ca. 10–20 Minuten nach dem Erstellen und dem DNS-Eintrag).

Ohne `INVITE_TOKEN` den Link in der Server-Konsole abholen:

1. In der Cloud Console beim Server oben rechts **Konsole (>_)** öffnen.
2. Anmelden als `root` (Passwort aus der Hetzner-E-Mail, beim ersten Mal muss es geändert werden).
3. Eingeben:
   ```
   cat /root/ERSTEINRICHTUNG.txt
   ```
4. Den angezeigten Link **persönlich an Tom** geben. Er legt darüber sein Passwort fest (14 Tage gültig, einmal nutzbar).

Falls die Datei noch fehlt, läuft die Einrichtung noch: `tail -f /root/struktur-cockpit-setup.log` (Beenden mit Strg+C).

---

## 5. Erste Schritte für Tom im System

Die Startseite zeigt „Erste Schritte“, solange die Struktur leer ist:
1. **Verwaltung → Struktur importieren** (`vorlagen/struktur-import.csv`) → Vorschau → „Zugänge anlegen“.
2. **Einladungslinks** persönlich an Teamleiter und Partner weitergeben. Das System verschickt nichts.
3. **Kurse → Lektion bearbeiten:** Video- oder Skool-Links eintragen.
4. **CSV-Import:** bestehende Interessenten übernehmen.
5. Für neue Partner auf der Personenseite **„Onboarding starten“**.

---

## 6. Betrieb – Befehle in der Server-Konsole

| Aufgabe | Befehl |
|---|---|
| Neue Version einspielen | `/opt/struktur-cockpit/deploy/hetzner/update.sh` |
| Einladungslink der Ersteinrichtung erneut anzeigen | `/opt/struktur-cockpit/deploy/hetzner/zugang.sh` |
| **Notfall:** neuen Passwort-Link für eine Person (z. B. Tom) | `/opt/struktur-cockpit/deploy/hetzner/zugang.sh toms@email.de` |
| Datenbank-Sicherung als Datei ablegen | `/opt/struktur-cockpit/deploy/hetzner/sicherung-export.sh` |
| Status | `cd /opt/struktur-cockpit/deploy/hetzner && docker compose ps` |

**Sicherungen (drei Ebenen):**
1. Hetzner-Backups: tägliches Abbild des ganzen Servers (getrennt gespeichert) – bei Server-Erstellung aktivieren.
2. Die Anwendung selbst: tägliche Datenbank-Sicherung im Datenlaufwerk, 14 Tage aufbewahrt.
3. Empfehlung: monatlich `sicherung-export.sh` ausführen und die Datei an einen zweiten, sicheren Ort kopieren.

**Updates:** Sicherheitsupdates des Betriebssystems laufen automatisch. Neue CRM-Versionen spielst du mit `update.sh` ein; Datenbank-Migrationen laufen beim Start.

**GitHub-Token** läuft nach der gewählten Zeit ab → dann neues Token erzeugen und auf dem Server in
`/opt/struktur-cockpit/.git/config` die Adresse ersetzen (oder mich fragen).

---

## 7. Datenschutz – was zusätzlich zu klären ist

Der deutsche Anbieter vereinfacht vieles, ersetzt aber keine Datenschutzprüfung:
- **Verantwortlicher** für die Kundendaten (Tom persönlich, seine Firma oder die Vertriebsgesellschaft) und Rolle der selbstständigen Partner
- **AV-Verträge:** mit Hetzner; zwischen dir und Tom, wenn du den Betrieb übernimmst
- **Datenschutzhinweis** für Interessenten (Webinar-Formular, Webseite)
- **Lösch- und Aufbewahrungsfristen**
- **Verzeichnis der Verarbeitungstätigkeiten** und kurze Beschreibung der technischen Schutzmaßnahmen (diese Anleitung hilft dabei)

Bitte abschließend mit Datenschutzberatung/Anwalt klären. Keine echten Kundendaten in KI-Chats kopieren.

---

## Alternative: Render (US-Anbieter, Rechenzentrum Frankfurt)

`render.yaml` liegt weiterhin bei: weniger Einrichtung und Wartung, aber US-Unternehmen (Drittlandbezug, US-Gesetze).
Für eine **öffentliche Demo mit fiktiven Daten** ist das unkritisch und kostenlos möglich (Dienst `struktur-cockpit-demo`).
