-- Struktur Cockpit – Grundschema (Version 1)
-- Alle Zeitpunkte: ISO-8601 in UTC (z. B. 2026-11-27T09:30:00.000Z)
-- Alle Kalendertage (Fälligkeiten): YYYY-MM-DD, fachlich in Europe/Berlin

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE teams (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  leader_id  INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','teamleiter','partner')),
  team_id       INTEGER REFERENCES teams(id),
  password_hash TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,           -- SHA-256 des Tokens, nie das Token selbst
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE pipeline_stages (
  id                INTEGER PRIMARY KEY,
  key               TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  sort_order        INTEGER NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('open','won','lost')),
  marks_application INTEGER NOT NULL DEFAULT 0,  -- Eintritt setzt "Antrag eingereicht am"
  active            INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE contacts (
  id               INTEGER PRIMARY KEY,
  first_name       TEXT NOT NULL,
  last_name        TEXT NOT NULL DEFAULT '',
  email            TEXT,
  email_normalized TEXT,
  phone            TEXT,
  phone_normalized TEXT,
  source           TEXT NOT NULL,
  owner_id         INTEGER NOT NULL REFERENCES users(id),   -- Betreuungsperson
  team_id          INTEGER REFERENCES teams(id),            -- Teamzuordnung (getrennt!)
  inviter_name     TEXT,
  group_code       TEXT,
  webinar_origin   TEXT,
  archived_at      TEXT,
  archived_by      INTEGER REFERENCES users(id),
  archive_reason   TEXT,
  created_by       INTEGER NOT NULL REFERENCES users(id),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_contacts_email ON contacts(email_normalized);
CREATE INDEX idx_contacts_phone ON contacts(phone_normalized);
CREATE INDEX idx_contacts_owner ON contacts(owner_id);
CREATE INDEX idx_contacts_team  ON contacts(team_id);
CREATE INDEX idx_contacts_created ON contacts(created_at);

CREATE TABLE opportunities (
  id                       INTEGER PRIMARY KEY,
  contact_id               INTEGER NOT NULL REFERENCES contacts(id),
  title                    TEXT NOT NULL,
  product                  TEXT,
  stage_id                 INTEGER NOT NULL REFERENCES pipeline_stages(id),
  owner_id                 INTEGER NOT NULL REFERENCES users(id),
  team_id                  INTEGER REFERENCES teams(id),
  next_step                TEXT,
  next_step_due            TEXT,
  lost_reason              TEXT,
  monthly_rate_cents       INTEGER,         -- erfasste monatliche Sparrate (Angabe, kein Umsatz)
  application_submitted_at TEXT,
  won_at                   TEXT,
  lost_at                  TEXT,
  stage_changed_at         TEXT NOT NULL,
  created_by               INTEGER NOT NULL REFERENCES users(id),
  created_at               TEXT NOT NULL,
  updated_at               TEXT NOT NULL
);
CREATE INDEX idx_opps_contact ON opportunities(contact_id);
CREATE INDEX idx_opps_owner ON opportunities(owner_id);
CREATE INDEX idx_opps_stage ON opportunities(stage_id);

CREATE TABLE stage_changes (
  id             INTEGER PRIMARY KEY,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id),
  from_stage_id  INTEGER REFERENCES pipeline_stages(id),
  to_stage_id    INTEGER NOT NULL REFERENCES pipeline_stages(id),
  changed_by     INTEGER NOT NULL REFERENCES users(id),
  changed_at     TEXT NOT NULL,
  note           TEXT
);
CREATE INDEX idx_stage_changes_opp ON stage_changes(opportunity_id);

CREATE TABLE appointments (
  id                INTEGER PRIMARY KEY,
  contact_id        INTEGER NOT NULL REFERENCES contacts(id),
  opportunity_id    INTEGER REFERENCES opportunities(id),
  owner_id          INTEGER NOT NULL REFERENCES users(id),
  team_id           INTEGER REFERENCES teams(id),
  title             TEXT NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('erstgespraech','beratung','folgegespraech','sonstiges')),
  channel           TEXT NOT NULL CHECK (channel IN ('zoom','telefon','vor_ort','sonstiges')),
  starts_at         TEXT NOT NULL,
  duration_min      INTEGER NOT NULL DEFAULT 45,
  status            TEXT NOT NULL DEFAULT 'geplant'
                      CHECK (status IN ('geplant','bestaetigt','wahrgenommen','nicht_erschienen','abgesagt')),
  confirmed_at      TEXT,
  status_changed_at TEXT NOT NULL,
  notes             TEXT,
  created_by        INTEGER NOT NULL REFERENCES users(id),
  created_at        TEXT NOT NULL,   -- = Buchungszeitpunkt
  updated_at        TEXT NOT NULL
);
CREATE INDEX idx_appts_contact ON appointments(contact_id);
CREATE INDEX idx_appts_owner ON appointments(owner_id);
CREATE INDEX idx_appts_starts ON appointments(starts_at);

CREATE TABLE tasks (
  id             INTEGER PRIMARY KEY,
  contact_id     INTEGER REFERENCES contacts(id),
  opportunity_id INTEGER REFERENCES opportunities(id),
  title          TEXT NOT NULL,
  details        TEXT,
  due_date       TEXT NOT NULL,
  assignee_id    INTEGER NOT NULL REFERENCES users(id),
  team_id        INTEGER REFERENCES teams(id),
  completed_at   TEXT,
  completed_by   INTEGER REFERENCES users(id),
  created_by     INTEGER NOT NULL REFERENCES users(id),
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX idx_tasks_assignee ON tasks(assignee_id);
CREATE INDEX idx_tasks_due ON tasks(due_date);
CREATE INDEX idx_tasks_contact ON tasks(contact_id);

CREATE TABLE activities (
  id             INTEGER PRIMARY KEY,
  contact_id     INTEGER NOT NULL REFERENCES contacts(id),
  opportunity_id INTEGER REFERENCES opportunities(id),
  type           TEXT NOT NULL CHECK (type IN ('notiz','anruf','whatsapp','email','zoom','treffen','sonstiges')),
  body           TEXT NOT NULL,
  occurred_at    TEXT NOT NULL,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_activities_contact ON activities(contact_id);

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id),
  entity     TEXT NOT NULL,
  entity_id  INTEGER,
  action     TEXT NOT NULL,
  details    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);

INSERT INTO pipeline_stages (key, name, sort_order, kind, marks_application) VALUES
  ('neu',            'Neu',                    10, 'open', 0),
  ('kontaktiert',    'Kontakt aufgenommen',    20, 'open', 0),
  ('termin',         'Termin vereinbart',      30, 'open', 0),
  ('gespraech',      'Gespräch durchgeführt',  40, 'open', 0),
  ('antrag',         'Antrag eingereicht',     50, 'open', 1),
  ('abgeschlossen',  'Abgeschlossen',          60, 'won',  0),
  ('verloren',       'Verloren',               70, 'lost', 0);
