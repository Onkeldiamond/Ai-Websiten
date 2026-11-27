/** Gemeinsame Auswahllisten für Server (Validierung) und Oberfläche (Beschriftung). */

export const ROLES = { admin: 'Administrator', teamleiter: 'Teamleiter', partner: 'Vertriebspartner' } as const;

export const CONTACT_SOURCES = {
  webinar: 'Webinar',
  empfehlung: 'Empfehlung',
  eigenkontakt: 'Eigener Kontakt',
  social_media: 'Social Media',
  landingpage: 'Landingpage / Formular',
  veranstaltung: 'Veranstaltung',
  import: 'Import',
  sonstiges: 'Sonstiges',
} as const;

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
