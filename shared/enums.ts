/** Gemeinsame Auswahllisten für Server (Validierung) und Oberfläche (Beschriftung). */

export const ROLES = { admin: 'Administrator', teamleiter: 'Teamleiter', partner: 'Vertriebspartner' } as const;

export const CONTACT_SOURCES = {
  webseite: 'Webseite',
  meta_ads: 'Meta Ads',
  produkt_webinar: 'Produkt-Webinar',
  karriere_webinar: 'Karriere-Webinar',
  empfehlung: 'Empfehlung',
  eigenkontakt: 'Eigener Kontakt',
  veranstaltung: 'Veranstaltung',
  import: 'Import',
  sonstiges: 'Sonstiges',
  // ältere Schlüssel aus Version 1 (bleiben gültig)
  webinar: 'Webinar (allgemein)',
  social_media: 'Social Media',
  landingpage: 'Landingpage / Formular',
} as const;

/** Quellen, die der zentrale Eingang beispielhaft simuliert. */
export const INTAKE_SOURCES = ['webseite', 'meta_ads', 'produkt_webinar', 'karriere_webinar', 'empfehlung'] as const;

/** Karrierestufe – beschreibend, unabhängig von Rolle, Teamzuordnung und Rechten. */
export const CAREER_LEVELS = {
  einsteiger: 'Einsteiger',
  partner: 'Vertriebspartner',
  senior_partner: 'Senior-Partner',
  teamleiter: 'Teamleiter-Stufe',
  direktor: 'Direktor',
} as const;

export const ONBOARDING_AREAS = {
  compliance: { label: 'Compliance', hint: 'Zugänge, relevante Regeln, Zuständigkeiten und Grenzen' },
  clarity: { label: 'Clarity', hint: 'Rolle, Qualitätskriterien und nächste vereinbarte Ziele' },
  culture: { label: 'Culture', hint: 'Kundenkommunikation, Verlässlichkeit, Umgang mit Fehlern' },
  connection: { label: 'Connection', hint: 'Mentor, Buddy und Teamkontakte kennenlernen' },
  checkback: { label: 'Check-back', hint: 'Regelmäßige Reviews und nachverfolgte nächste Schritte' },
} as const;

export const WEBINAR_KINDS = { produkt: 'Produkt-Webinar', recruiting: 'Recruiting-Webinar' } as const;

export const RECRUITING_STATUS = {
  interessiert: 'Interessiert',
  kennenlernen: 'Kennenlerngespräch',
  partner_geworden: 'Partner geworden',
  kein_interesse: 'Kein Interesse',
} as const;

export const ONBOARDING_KINDS = { lektion: 'Lerninhalt', praxis: 'Praxisaufgabe', kontakt: 'Kennenlernen' } as const;

export const REVIEW_KINDS = { onboarding: 'Onboarding-Review', entwicklung: 'Entwicklungsgespräch' } as const;
export const REVIEW_STATUS = { geplant: 'Geplant', durchgefuehrt: 'Durchgeführt', abgesagt: 'Abgesagt' } as const;

export const APPOINTMENT_KINDS = {
  erstgespraech: 'Erstgespräch',
  beratung: 'Beratungsgespräch',
  folgegespraech: 'Folgegespräch',
  sonstiges: 'Sonstiges',
} as const;

export const APPOINTMENT_CHANNELS = { zoom: 'Zoom', telefon: 'Telefon', vor_ort: 'Vor Ort', sonstiges: 'Sonstiges' } as const;

export const APPOINTMENT_STATUS = {
  geplant: 'Geplant',
  bestaetigt: 'Bestätigt',
  wahrgenommen: 'Wahrgenommen',
  nicht_erschienen: 'Nicht erschienen',
  abgesagt: 'Abgesagt',
} as const;

export const ACTIVITY_TYPES = {
  notiz: 'Notiz',
  anruf: 'Anruf',
  whatsapp: 'WhatsApp',
  email: 'E-Mail',
  zoom: 'Zoom',
  treffen: 'Treffen',
  gespraech: 'Gespräch dokumentiert',
  eingang: 'Eingang',
  sonstiges: 'Sonstiges',
} as const;

export const ARCHIVE_REASONS = {
  kein_interesse: 'Kein Interesse',
  dublette: 'Dublette',
  testeintrag: 'Testeintrag',
  nicht_erreichbar: 'Dauerhaft nicht erreichbar',
  widerspruch: 'Kontaktwunsch widerrufen',
  sonstiges: 'Sonstiges',
} as const;

export const LOST_REASONS = {
  kein_bedarf: 'Kein Bedarf',
  kein_budget: 'Kein Budget / zu hohe Sparrate',
  anderer_anbieter: 'Anderer Anbieter',
  nicht_erreichbar: 'Nicht mehr erreichbar',
  vertagt: 'Auf unbestimmte Zeit vertagt',
  sonstiges: 'Sonstiges',
} as const;

export type Keys<T> = Extract<keyof T, string>;
export const keys = <T extends object>(o: T) => Object.keys(o) as [Keys<T>, ...Keys<T>[]];
