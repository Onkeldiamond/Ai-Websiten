-- Version 4: Webinare (Produkt / Recruiting), Anmeldungen mit Teilnahme, Erstkontakt-Zuordnung, Recruiting-Status

CREATE TABLE webinars (
  id          INTEGER PRIMARY KEY,
  title       TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('produkt','recruiting')),
  starts_at   TEXT NOT NULL,
  group_code  TEXT,                -- z. B. Gruppencode aus der Einladung
  notes       TEXT,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_webinars_starts ON webinars(starts_at);

-- Jede Anmeldung einer Person zu einem Webinar (eine Person kann sich zu mehreren Webinaren anmelden)
CREATE TABLE webinar_registrations (
  id            INTEGER PRIMARY KEY,
  webinar_id    INTEGER NOT NULL REFERENCES webinars(id),
  contact_id    INTEGER NOT NULL REFERENCES contacts(id),
  registered_at TEXT NOT NULL,
  attended      INTEGER NOT NULL DEFAULT 0,   -- live dabei
  stayed_to_end INTEGER NOT NULL DEFAULT 0,   -- bis zum Ende dabei
  inviter_name  TEXT,
  created_at    TEXT NOT NULL,
  UNIQUE (webinar_id, contact_id)
);
CREATE INDEX idx_webreg_contact ON webinar_registrations(contact_id);
CREATE INDEX idx_webreg_webinar ON webinar_registrations(webinar_id);

-- Erstkontakt: Über welches Webinar ist der Kontakt ursprünglich gekommen? (leer = andere Quelle)
ALTER TABLE contacts ADD COLUMN origin_webinar_id INTEGER REFERENCES webinars(id);
CREATE INDEX idx_contacts_origin_webinar ON contacts(origin_webinar_id);

-- Recruiting: Interessenten für eine Partnerschaft
ALTER TABLE contacts ADD COLUMN recruiting_status TEXT
  CHECK (recruiting_status IS NULL OR recruiting_status IN ('interessiert','kennenlernen','partner_geworden','kein_interesse'));
ALTER TABLE contacts ADD COLUMN recruiting_changed_at TEXT;
ALTER TABLE contacts ADD COLUMN partner_user_id INTEGER REFERENCES users(id);  -- Zugang, falls Partner geworden
