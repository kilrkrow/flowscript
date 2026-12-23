-- One row per address. Nothing else is kept.
CREATE TABLE IF NOT EXISTS signups (
  email      TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
