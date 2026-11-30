# Importvorlagen

Beide Dateien lassen sich in Excel, Numbers oder Google Sheets öffnen, ausfüllen und wieder als **CSV** speichern
(Trennzeichen Semikolon oder Komma, UTF-8). Die Beispielzeilen sind fiktiv und vor dem Import zu ersetzen.

## struktur-import.csv – Personen und Struktur (Verwaltung → „Struktur importieren“)

| Spalte | Pflicht | Hinweis |
|---|---|---|
| Name | ja | Vor- und Nachname |
| E-Mail | ja | wird der Login; jede E-Mail nur einmal |
| Rolle | ja | `Administrator`, `Teamleiter` oder `Vertriebspartner` – entscheidet über die Sichtbarkeit |
| Führungsperson (E-Mail) | nein | E-Mail der zuständigen Führungsperson (muss Rolle Teamleiter/Administrator haben); leer = oberste Ebene |
| Karrierestufe | nein | `Einsteiger`, `Vertriebspartner`, `Senior-Partner`, `Teamleiter-Stufe`, `Direktor` – rein beschreibend |
| Team | nein | Name des Teams; wird bei Bedarf angelegt |

Wer selbst Personen führt, braucht die Rolle **Teamleiter** – unabhängig von der Karrierestufe.
Nach dem Import erhält jede Person einen persönlichen Einladungslink (14 Tage gültig).

## kontakte-import.csv – Interessenten (CSV-Import)

Erkannte Spalten: Vorname, Nachname (oder Name), E-Mail, Telefon, Quelle, Einladender, Gruppencode, Webinar, Angemeldet am (TT.MM.JJJJ HH:MM).
Bereits vorhandene E-Mail-Adressen werden übersprungen, nicht überschrieben.
