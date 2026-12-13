import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

// Bump when the app tables change shape. Older local data is dropped (v1 had no accounts).
const SCHEMA_VERSION = 2;

const DROP_APP_TABLES = `
DROP TABLE IF EXISTS settlements;
DROP TABLE IF EXISTS expense_shares;
DROP TABLE IF EXISTS expense_payers;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS group_members;
DROP TABLE IF EXISTS expense_groups;
DROP TABLE IF EXISTS people;
`;

// owner_id is the Better Auth user id: every person and group belongs to one account.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS people (
  id          INTEGER PRIMARY KEY,
  owner_id    TEXT    NOT NULL,
  name        TEXT    NOT NULL,
  is_me       INTEGER NOT NULL DEFAULT 0,
  image_url   TEXT,
  onboarded   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_groups (
  id          INTEGER PRIMARY KEY,
  owner_id    TEXT    NOT NULL,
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

CREATE INDEX IF NOT EXISTS idx_people_owner ON people(owner_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_people_me ON people(owner_id) WHERE is_me = 1;
CREATE INDEX IF NOT EXISTS idx_groups_owner ON expense_groups(owner_id);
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
  if ((db.pragma("user_version", { simple: true }) as number) < SCHEMA_VERSION) {
    db.exec(DROP_APP_TABLES);
  }
  db.exec(SCHEMA);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
  return db;
}

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __dividerDb?: Database.Database };
export const db = globalForDb.__dividerDb ?? open();
if (process.env.NODE_ENV !== "production") globalForDb.__dividerDb = db;
