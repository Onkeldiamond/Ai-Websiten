-- Version 3: Einladungslinks (Passwort selbst setzen), Vorbereitung Produktivbetrieb

CREATE TABLE invites (
  id         INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,          -- SHA-256 des Tokens, nie das Token selbst
  user_id    INTEGER NOT NULL REFERENCES users(id),
  purpose    TEXT NOT NULL CHECK (purpose IN ('einladung','passwort_reset')),
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_invites_user ON invites(user_id);
