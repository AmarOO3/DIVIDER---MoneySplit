import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS people (
  id          INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL,
  is_me       INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_groups (
  id          INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL,
  emoji       TEXT    NOT NULL DEFAULT '🍕',
  simplify    INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id    INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES people(id),
  PRIMARY KEY (group_id, person_id)
);

CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY,
  group_id     INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  description  TEXT    NOT NULL,
  amount       INTEGER NOT NULL,          -- paise
  split_type   TEXT    NOT NULL,
  split_input  TEXT    NOT NULL,          -- JSON of the form input, for editing
  spent_on     TEXT    NOT NULL,          -- YYYY-MM-DD
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_payers (
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES people(id),
  amount      INTEGER NOT NULL,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS expense_shares (
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES people(id),
  amount      INTEGER NOT NULL,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS settlements (
  id          INTEGER PRIMARY KEY,
  group_id    INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  from_id     INTEGER NOT NULL REFERENCES people(id),
  to_id       INTEGER NOT NULL REFERENCES people(id),
  amount      INTEGER NOT NULL,
  paid_on     TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_settlements_group ON settlements(group_id);
`;

function open(): Database.Database {
  const file =
    process.env.DIVIDER_DB_PATH ?? path.join(process.cwd(), "data", "divider.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });

  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);

  const me = db.prepare("SELECT id FROM people WHERE is_me = 1").get();
  if (!me) db.prepare("INSERT INTO people (name, is_me) VALUES ('You', 1)").run();
  return db;
}

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __dividerDb?: Database.Database };
export const db = globalForDb.__dividerDb ?? open();
if (process.env.NODE_ENV !== "production") globalForDb.__dividerDb = db;
