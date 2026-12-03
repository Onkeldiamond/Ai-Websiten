# Kennzahlen – Definitionen

Quelle der Wahrheit im Code: `server/metrics.ts`. Diese Datei beschreibt dieselben Regeln in Klartext.

## Grundregeln

1. **Jede Kennzahl ist eine Menge von Datensätzen.** Zählwert und Drilldown-Liste stammen aus derselben
   Abfrage. Ein Klick auf eine Zahl zeigt genau diese Datensätze.
2. **Genau ein Filterdatum je Kennzahl.** Es wird nie „irgendein Ereignis im Zeitraum“ gezählt.
3. **Quoten**: Zähler ⊆ Nenner, beide aus derselben Grundgesamtheit. Bei Nenner 0 → „Keine Daten“.
4. **Zeitraum** = ganze Kalendertage in **Europe/Berlin**: `[Von 00:00, Bis+1 00:00)`.
   Gespeichert wird in UTC; die Umrechnung berücksichtigt Sommer-/Winterzeit.
5. **Stichtagskennzahlen** („Stand heute“) ignorieren den Zeitraum.
6. **Berechtigungen** gelten immer zusätzlich: Partner sehen eigene, Teamleiter ihre Teams, Admins alles.
   Filter nach Team/Person verengen nur innerhalb dieses Bereichs.
7. **Ausschluss**: Kontakte, die mit Grund „Testeintrag“ oder „Dublette“ archiviert wurden, zählen
   samt ihrer Termine, Chancen und Aufgaben nicht. Andere Archivgründe (z. B. „Kein Interesse“) zählen weiter,
   damit z. B. verlorene Chancen die Gewinnquote nicht verfälschen.
8. **Aktueller Stand**: Kennzahlen bewerten den heutigen Zustand der Datensätze. Wird eine abgeschlossene
   Chance wieder geöffnet, entfällt ihr Abschlussdatum. Die vollständige Historie bleibt in `stage_changes`.
9. **Vorperiode** = gleich langer Zeitraum unmittelbar davor (z. B. 30 Tage → die 30 Tage davor).
10. **Zeiträume:** „Letzte 7 Tage“ (heute und 6 Tage davor), „Laufender Monat“ (1. des Monats bis heute, Standard), „Benutzerdefiniert“.
11. **Personenkreis** relativ zu einer Person: *Eigene Leistung* (nur die Person), *Direktes Team* (Person + direkt zugeordnete Partner), *Gesamte Unterstruktur* (Person + alle Ebenen darunter). Es gilt: Team = eigene + Σ eigene der direkten Partner; Unterstruktur = eigene + Σ Unterstrukturen der direkten Partner (per Test abgesichert).
12. **Zurechnung:** zur *aktuell* verantwortlichen Person und deren *aktueller* Struktur. Eine historische Zuordnung nach Strukturwechseln ist noch nicht umgesetzt (offener Punkt).

## Vertriebsaktivitäten (Reihenfolge in der Oberfläche)

Neue Interessenten → Kontaktiert → Termine gebucht → Termine wahrgenommen → Gespräche dokumentiert → Anträge eingereicht → Abschlüsse (bestätigt).
Jede Zahl hat ihr eigenes Filterdatum. Die Reihe ist **keine Kohorte** (die Personen in den einzelnen Stufen sind nicht zwingend dieselben).

## Zeitraumkennzahlen

| Schlüssel | Bezeichnung | Gefiltert nach | Grundgesamtheit / Bedingung |
|---|---|---|---|
| `contacts_new` | Neue Interessenten | `contacts.created_at` | im Zeitraum angelegte Kontakte (Import: Anmeldedatum aus der Datei) |
| `contacts_contacted` | Kontaktiert | `contacts.first_contacted_at` | Kontakte, die im Zeitraum **erstmals** kontaktiert wurden (erste Aktivität außer Notiz/Eingang, „Gespräch dokumentieren“ oder erster Phasenwechsel nach „Neu“). Zählt der Betreuungsperson. |
| `appts_booked` | Termine vereinbart (Anzeige: „Termine gebucht“) | `appointments.created_at` (Buchung) | alle im Zeitraum eingetragenen Termine, egal welcher Status |
| `appts_booked_confirmed` | davon bestätigt | Buchung | wie oben **und** `confirmed_at` gesetzt (Status „bestätigt“ oder direkt „wahrgenommen“ wurde mindestens einmal gesetzt) |
| `appts_due` | Termine fällig | `appointments.starts_at` | Terminzeitpunkt im Zeitraum **und** bereits vergangen **und** nicht „abgesagt“ |
| `appts_attended` | Termine wahrgenommen | Terminzeitpunkt | wie `appts_due` **und** Status „wahrgenommen“ |
| `appts_no_show` | Nicht erschienen | Terminzeitpunkt | wie `appts_due` **und** Status „nicht erschienen“ |
| `conversations` | Gespräche dokumentiert | `activities.occurred_at` (Typ „gespraech“) | Mit „Gespräch dokumentieren“ erfasste Beratungsgespräche. Zählt der dokumentierenden Person. |
| `opps_application` | Anträge eingereicht | `application_submitted_at` | Chancen, die im Zeitraum **erstmals** die Phase „Antrag eingereicht“ erreicht haben |
| `opps_won` | Abschlüsse | `won_at` | Chancen, die im Zeitraum auf „Abgeschlossen“ gesetzt wurden und dort stehen |
| `opps_lost` | Verloren | `lost_at` | analog für „Verloren“ |
| `opps_closed` | Entschieden | `won_at` oder `lost_at` | gewonnen oder verloren im Zeitraum |

## Webinare

| Begriff | Definition |
|---|---|
| **Webinar-Lead** | Kontakt, der über ein Webinar ins System kam (`contacts.origin_webinar_id`, Erstkontakt). Andere Leads: alle übrigen. |
| **Herkunftsfilter** | Jede Kennzahl lässt sich nach Herkunft filtern: Produkt-Webinar, Recruiting-Webinar, Webinar gesamt, andere. Es gilt: Produkt + Recruiting = Webinar; Webinar + andere = alle (per Test abgesichert). |
| **Anmeldungen** | alle Anmeldungen zu einem Webinar, auch von bereits bekannten Kontakten (Mehrfach-Anmeldungen bleiben als Historie erhalten) |
| **Live dabei / Bis zum Ende** | erfasst per CSV-Import (Spalten „Live“, „Bis zum Ende“) oder durch Abhaken; Teilnahmequote = Live ÷ Anmeldungen, nur für vergangene Webinare |
| **Neue Kontakte eines Webinars** | Kontakte, die über dieses Webinar zuerst gekommen sind |
| **Ergebnisse eines Webinars** | Kohorte der neuen Kontakte, *seit dem Webinar bis heute* (kein Zeitraumfilter): Termine wahrgenommen, Anträge, Abschlüsse (Produkt) bzw. Kennenlerngespräche, Partner geworden (Recruiting). Abschluss- bzw. Partnerquote = Kontakte mit Ergebnis ÷ neue Kontakte |
| `recruits_won` – **Partner gewonnen** | Zeitraumkennzahl, Datum: Wechsel des Recruiting-Status auf „Partner geworden“; zählt der betreuenden Person |

## Stichtagskennzahlen (Stand jetzt)

| Schlüssel | Bezeichnung | Bedingung |
|---|---|---|
| `tasks_overdue` | Aufgaben überfällig | offen, Fälligkeitsdatum **vor** heute (heute fällig ist nicht überfällig) |
| `tasks_upcoming` | Aufgaben fällig (7 Tage) | offen, fällig heute bis heute + 7 |
| `opps_no_followup` | Chancen ohne Follow-up | offene Chance, Kontakt nicht archiviert, **keine** offene Aufgabe (an der Chance oder allgemein am Kontakt), **kein** kommender Termin (geplant/bestätigt), **kein** Datum für den nächsten Schritt ab heute |
| `appts_open_result` | Termine ohne Ergebnis | Terminzeitpunkt vergangen, Status noch „geplant“ oder „bestätigt“ |

## Quoten

| Schlüssel | Bezeichnung | Zähler | Nenner |
|---|---|---|---|
| `rate_confirmation` | Bestätigungsquote | `appts_booked_confirmed` | `appts_booked` |
| `rate_attendance` | Wahrnehmungsquote | `appts_attended` | `appts_due` |
| `rate_win` | Gewinnquote | `opps_won` | `opps_closed` |

Bewusst **nicht** gebildet: eine „Abschlussquote“ aus beliebigen Ereignissen der Woche
(z. B. Abschlüsse ÷ neue Kontakte derselben Woche), weil Zähler und Nenner unterschiedliche Personen betreffen.

## Unterstützungshinweise (Stand heute)

Beobachtbare Sachverhalte je Person, keine Bewertung (`server/routes/structure.ts → hintsFor`):
- überfällige Aufgaben → „3 überfällige Follow-ups“
- offene Chancen ohne Aufgabe, kommenden Termin oder aktuelles Datum für den nächsten Schritt → „… ohne nächsten Schritt“
- vergangene Termine noch „geplant/bestätigt“ → „… ohne Ergebnis“
- Kontakte ohne Erstkontakt, älter als 2 Tage → „… seit über 2 Tagen ohne Erstkontakt“
- Onboarding: durchgeführte Praxisaufgabe ohne Rückmeldung → „wartet auf Mentorfeedback“; überfällige Schritte
- kein geplanter Review: mit Onboarding-Plan sofort, sonst wenn das letzte Gespräch > 60 Tage zurückliegt

## Geldwerte – offen

| Größe | Status |
|---|---|
| Monatliche Sparrate | optionale **Angabe** je Chance (EUR), wird angezeigt, aber nicht summiert |
| Vertragsvolumen | **Definition offen** – nicht implementiert |
| Umsatz | **Definition offen** – nicht implementiert |
| Provision | **Definition offen** – nicht implementiert |

Bevor diese Größen erscheinen, müssen mit Tom geklärt werden: Bezugsgröße (Sparrate × Laufzeit? Erstanlage?),
Zeitpunkt (Antrag, Annahme, erste Ausführung?), Stornoregeln und wer welche Werte sehen darf.
