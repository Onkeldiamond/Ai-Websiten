-- Version 2: verschachtelte Vertriebsstruktur, Eingang, Reviews, Onboarding (5 Cs), Kurse

-- Struktur: zuständige Führungsperson (Quelle der Wahrheit für Struktur und Sichtbarkeit)
ALTER TABLE users ADD COLUMN manager_id INTEGER REFERENCES users(id);
-- Karrierestufe: rein beschreibend, KEIN Einfluss auf Teamzuordnung oder Rechte
ALTER TABLE users ADD COLUMN career_level TEXT;
CREATE INDEX idx_users_manager ON users(manager_id);

-- Bisherige Teamleitungen als Führungspersonen übernehmen
UPDATE users SET manager_id = (SELECT t.leader_id FROM teams t WHERE t.id = users.team_id AND t.leader_id != users.id)
WHERE manager_id IS NULL;

-- Strukturwechsel nachvollziehbar protokollieren
CREATE TABLE structure_changes (
  id             INTEGER PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  old_manager_id INTEGER REFERENCES users(id),
  new_manager_id INTEGER REFERENCES users(id),
  changed_by     INTEGER REFERENCES users(id),
  changed_at     TEXT NOT NULL
);

-- Erstkontakt (für "Kontaktierte Interessenten")
ALTER TABLE contacts ADD COLUMN first_contacted_at TEXT;
UPDATE contacts SET first_contacted_at = (
  SELECT MIN(t) FROM (
    SELECT MIN(a.occurred_at) AS t FROM activities a WHERE a.contact_id = contacts.id AND a.type != 'notiz'
    UNION ALL
    SELECT MIN(sc.changed_at) FROM stage_changes sc
      JOIN opportunities o ON o.id = sc.opportunity_id
      JOIN pipeline_stages s ON s.id = sc.to_stage_id
      WHERE o.contact_id = contacts.id AND s.key != 'neu'
  ) WHERE t IS NOT NULL
);

-- Aktivitätstyp "gespraech" (dokumentiertes Beratungsgespräch) ergänzen: Tabelle neu aufbauen
CREATE TABLE activities_v2 (
  id             INTEGER PRIMARY KEY,
  contact_id     INTEGER NOT NULL REFERENCES contacts(id),
  opportunity_id INTEGER REFERENCES opportunities(id),
  type           TEXT NOT NULL CHECK (type IN ('notiz','anruf','whatsapp','email','zoom','treffen','gespraech','eingang','sonstiges')),
  body           TEXT NOT NULL,
  occurred_at    TEXT NOT NULL,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  created_at     TEXT NOT NULL
);
INSERT INTO activities_v2 SELECT id, contact_id, opportunity_id, type, body, occurred_at, user_id, created_at FROM activities;
DROP TABLE activities;
ALTER TABLE activities_v2 RENAME TO activities;
CREATE INDEX idx_activities_contact ON activities(contact_id);
CREATE INDEX idx_activities_user ON activities(user_id, occurred_at);

-- Führungsaufgaben: Bezug auf eine Person der Struktur
ALTER TABLE tasks ADD COLUMN related_user_id INTEGER REFERENCES users(id);

-- Zentraler Eingang: jede eingehende Anfrage/Anmeldung, auch wenn sie einem bestehenden Kontakt zugeordnet wird
CREATE TABLE inbound_requests (
  id           INTEGER PRIMARY KEY,
  contact_id   INTEGER NOT NULL REFERENCES contacts(id),
  source       TEXT NOT NULL,
  received_at  TEXT NOT NULL,
  inviter_name TEXT,
  inviter_id   INTEGER REFERENCES users(id),
  group_code   TEXT,
  campaign     TEXT,
  outcome      TEXT NOT NULL CHECK (outcome IN ('neu_angelegt','bestehendem_zugeordnet')),
  assigned_to  INTEGER REFERENCES users(id),
  rule         TEXT,
  is_simulated INTEGER NOT NULL DEFAULT 0,
  external_id  TEXT,               -- für spätere Integrationen (Schutz vor Doppelverarbeitung)
  created_by   INTEGER REFERENCES users(id),
  UNIQUE (source, external_id)
);
CREATE INDEX idx_inbound_contact ON inbound_requests(contact_id);
CREATE INDEX idx_inbound_received ON inbound_requests(received_at);

-- Reviews / Mentorengespräche / Entwicklungsgespräche
CREATE TABLE reviews (
  id           INTEGER PRIMARY KEY,
  partner_id   INTEGER NOT NULL REFERENCES users(id),
  leader_id    INTEGER NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL CHECK (kind IN ('onboarding','entwicklung')),
  scheduled_at TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'geplant' CHECK (status IN ('geplant','durchgefuehrt','abgesagt')),
  agenda       TEXT,
  notes        TEXT,
  next_steps   TEXT,
  created_by   INTEGER NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX idx_reviews_partner ON reviews(partner_id);
CREATE INDEX idx_reviews_leader ON reviews(leader_id);

-- Kurse (Inhalte später eigene Videos oder Links, z. B. zu Skool – keine Synchronisierung)
CREATE TABLE courses (
  id          INTEGER PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE course_modules (
  id         INTEGER PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  title      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE course_lessons (
  id            INTEGER PRIMARY KEY,
  module_id     INTEGER NOT NULL REFERENCES course_modules(id),
  title         TEXT NOT NULL,
  summary       TEXT,
  duration_min  INTEGER,
  video_url     TEXT,           -- eigenes Video oder Link (leer = Platzhalter)
  external_url  TEXT,           -- z. B. Skool-Lektion (nur Link)
  materials     TEXT,           -- JSON-Liste von Materialbezeichnungen
  practice_task TEXT,
  sort_order    INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE lesson_progress (
  user_id      INTEGER NOT NULL REFERENCES users(id),
  lesson_id    INTEGER NOT NULL REFERENCES course_lessons(id),
  completed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id)
);

-- Onboarding nach den fünf Cs
CREATE TABLE onboarding_plans (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL UNIQUE REFERENCES users(id),
  mentor_id   INTEGER REFERENCES users(id),
  buddy_id    INTEGER REFERENCES users(id),
  start_date  TEXT NOT NULL,
  goal        TEXT,
  created_at  TEXT NOT NULL
);
CREATE TABLE onboarding_items (
  id              INTEGER PRIMARY KEY,
  plan_id         INTEGER NOT NULL REFERENCES onboarding_plans(id),
  area            TEXT NOT NULL CHECK (area IN ('compliance','clarity','culture','connection','checkback')),
  kind            TEXT NOT NULL CHECK (kind IN ('lektion','praxis','kontakt')),
  title           TEXT NOT NULL,
  description     TEXT,
  due_date        TEXT,
  lesson_id       INTEGER REFERENCES course_lessons(id),
  completed_at    TEXT,     -- Lektion bearbeitet / Praxisaufgabe durchgeführt / Kontakt stattgefunden
  completion_note TEXT,
  feedback        TEXT,     -- Rückmeldung der Mentorin/des Mentors
  feedback_at     TEXT,
  feedback_by     INTEGER REFERENCES users(id),
  verified_at     TEXT,     -- Fähigkeit durch Mentor überprüft (nur Praxisaufgaben)
  verified_by     INTEGER REFERENCES users(id),
  sort_order      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_onb_items_plan ON onboarding_items(plan_id);
