# Vorführanleitung für das Gespräch mit Tom (ca. 5 Minuten)

**Vorbereitung (vor dem Termin, 1 Minute)**
1. `npm run demo:reset` – setzt die Beispieldaten auf den Ausgangszustand.
2. `npm run build && npm start` – dann `http://localhost:3001` öffnen (oder `npm run dev` → `http://localhost:5173`).
3. Browserfenster auf Bildschirmfreigabe legen. Auf der Anmeldeseite **„Tom“** anklicken.

Leitsatz für den Einstieg: *„Das ist eine funktionierende Demo mit fiktiven Personen. Alles, was wir jetzt klicken, wird wirklich gespeichert und ausgewertet.“*

---

## 0:00 – 1:00 · Gesamtstruktur (Ansicht „Tom“)

- Oben: **Vertriebsaktivitäten** von „Neue Interessenten“ bis „Abschlüsse (bestätigt)“ im laufenden Monat.
  Sagen: *„Wir sehen nicht nur Ergebnisse, sondern auch die Arbeit davor – Kontakte, Termine, Gespräche.“*
- Eine Zahl anklicken (z. B. **Anträge eingereicht**) → Liste der Datensätze → **Zurück**.
  Sagen: *„Jede Zahl ist nachprüfbar. Nichts ist fest eingetragen.“*
- Filter kurz zeigen: **Bereich** auf „Eigene Leistung“ umschalten → Zahlen werden kleiner → wieder „Gesamte Unterstruktur“.
- Karte **„Wo braucht jemand Unterstützung?“**: *„Keine Bewertung von Menschen – nur beobachtbare Sachverhalte, z. B. drei überfällige Follow-ups.“*

## 1:00 – 2:15 · Fall 3: Teamführung

1. In **„Meine Teams und direkten Partner“** auf **Markus Feld** klicken.
   Zeigen: Karrierestufe und Führungsverantwortung sind getrennt; Leistung eigene / direktes Team / Unterstruktur.
2. Unter **„Direkt zugeordnete Partner“** auf **Jonas Wirth** klicken.
   Zeigen: *„3 überfällige Follow-ups“* und *„Seit über 60 Tagen kein Entwicklungsgespräch“*.
3. **„Review vereinbaren“** → Agenda z. B. „Follow-ups gemeinsam ansehen“ → speichern.
   Optional **„Aufgabe vereinbaren“** → „Drei überfällige Follow-ups bis Freitag nachholen“ (zuständig: Jonas).
4. Sagen: *„Der Hinweis ‚kein Gespräch geplant‘ ist jetzt weg, und Jonas sieht die Aufgabe in seinem Tag.“*

## 2:15 – 3:30 · Fall 1: Neuer Interessent

1. Links **Eingang** → Quelle **„Produkt-Webinar“** → **„Beispielanfrage simulieren“**.
2. Im Ergebnis zeigen: Zuständige Person und **die Regel**, nach der zugeteilt wurde; erste Aufgabe „Erstkontakt aufnehmen“.
   Sagen: *„Das ist eine Simulation. Webinar-Tool oder Meta sind noch nicht angebunden – die Logik dahinter schon.“*
3. **„Kontakt öffnen“** → **„Gespräch dokumentieren“** → kurze Zusammenfassung → **„Gespräch speichern“**
   (setzt die Phase automatisch auf „Gespräch durchgeführt“ und legt ein Follow-up an).
4. Reiter **Verkaufschancen** → **„Antrag erfassen“** → **„Phase wechseln“**.
   Sagen: *„Antrag und tatsächlicher Abschluss sind getrennte Schritte.“*
5. Links **Gesamtstruktur** → *„Gespräche dokumentiert“ und „Anträge eingereicht“ sind um eins gestiegen.*
6. Optional: **„Erneute Anmeldung simulieren“** – *„Meldet sich jemand ein zweites Mal an, entsteht kein doppelter Kontakt.“*

## 3:30 – 4:45 · Fall 2: Neuer Partner im Onboarding

1. Oben rechts **Ansicht (Demo): „Vertriebspartner“** → Startseite **„Mein Tag“** von Nora Fink.
   Sagen: *„Für Partner beantwortet die Startseite nur eine Frage: Was mache ich als Nächstes?“*
2. **„Lernplan öffnen“** → die fünf Bereiche Compliance, Clarity, Culture, Connection, Check-back zeigen.
   Oben die drei getrennten Nachweise: *bearbeitet – durchgeführt – vom Mentor überprüft*.
3. Bei **„Lektion: Das Erstgespräch strukturieren“** → **„Lektion öffnen“** → **„Lektion als bearbeitet markieren“**.
   Sagen: *„Ein angesehenes Video ist kein Kompetenznachweis.“*
4. Zurück zu **Mein Onboarding** → bei **„Übungs-Erstgespräch …“** **„Als durchgeführt melden“** → kurze Reflexion → melden.
5. Oben **„Teamleiter“** → Startseite **„Mein Team“** (Markus) → Karte „Neue Partner in Einarbeitung“ → **Nora Fink**.
6. Beim Übungsgespräch **„Feedback geben“** → Rückmeldung → Haken „Fähigkeit überprüft“ → speichern.
   Status wechselt auf **„Fähigkeit überprüft“**.

## Optional (+1 Minute) · Webinare

- Links **Webinare** → oben „Webinar-Leads im Vergleich“: *„So viele Kontakte, Abschlüsse und neue Partner kamen aus Webinaren – und so viele aus anderen Quellen.“*
- Ein Produkt-Webinar öffnen: Anmeldungen, live dabei, bis zum Ende, daraus entstandene Anträge und Abschlüsse.
- Ein Recruiting-Webinar öffnen: Nora Fink und Jana Roth sind über das Karriere-Webinar gekommen und heute Partnerinnen in Einarbeitung.

## 4:45 – 5:00 · Abschluss

- Kurz **Struktur** zeigen (Baum ausklappen) und sagen: *„Der Teamleiter sieht nur seinen Bereich – das wird auf dem Server geprüft, nicht nur in der Oberfläche.“*
- Offene Fragen an Tom (siehe README → „Offene Punkte“): Zuteilungsregeln, Definition von Abschluss/Umsatz, wer Reviews führt, welche Kurse zuerst.

**Nach der Vorführung:** `npm run demo:reset`, damit die nächste Vorführung mit denselben Daten startet.
