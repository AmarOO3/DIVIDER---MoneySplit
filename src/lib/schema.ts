import type Database from "better-sqlite3";
import type { SplitInput } from "./splits";

/**
 * Schema history (stored in PRAGMA user_version):
 *   0/1  v1, single local user. Dropped on upgrade (no accounts to keep).
 *   2    v1.5, every person and group owned by one account.
 *   3    v3, shared groups: people become per-group members that a signed-in
 *        user can claim. Migrated in place from 2, no data lost.
 */
export const SCHEMA_VERSION = 3;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS profiles (
  user_id     TEXT    PRIMARY KEY,           -- Better Auth user id
  name        TEXT    NOT NULL,
  image_url   TEXT,
  onboarded   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_groups (
  id            INTEGER PRIMARY KEY,
  created_by    TEXT    NOT NULL,            -- the group's admin
  name          TEXT    NOT NULL,
  emoji         TEXT    NOT NULL DEFAULT '🍕',
  simplify      INTEGER NOT NULL DEFAULT 1,
  invite_token  TEXT    UNIQUE,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- A person inside one group. user_id is NULL until a friend joins and claims it.
CREATE TABLE IF NOT EXISTS members (
  id          INTEGER PRIMARY KEY,
  group_id    INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  user_id     TEXT,
  left_at     TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY,
  group_id     INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  description  TEXT    NOT NULL,
  amount       INTEGER NOT NULL,          -- paise
  split_type   TEXT    NOT NULL,
  split_input  TEXT    NOT NULL,          -- JSON of the form input (member ids), for editing
  spent_on     TEXT    NOT NULL,          -- YYYY-MM-DD
  created_by   TEXT,                      -- user id of whoever added it
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_payers (
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES members(id),
  amount      INTEGER NOT NULL,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS expense_shares (
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES members(id),
  amount      INTEGER NOT NULL,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS settlements (
  id          INTEGER PRIMARY KEY,
  group_id    INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  from_id     INTEGER NOT NULL REFERENCES members(id),
  to_id       INTEGER NOT NULL REFERENCES members(id),
  amount      INTEGER NOT NULL,
  paid_on     TEXT    NOT NULL,
  created_by  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_members_group ON members(group_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_group_user ON members(group_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_groups_creator ON expense_groups(created_by);
CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_settlements_group ON settlements(group_id);
`;

const DROP_V1_TABLES = `
DROP TABLE IF EXISTS settlements;
DROP TABLE IF EXISTS expense_shares;
DROP TABLE IF EXISTS expense_payers;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS group_members;
DROP TABLE IF EXISTS expense_groups;
DROP TABLE IF EXISTS people;
`;

/** Rewrites every person id inside a stored split. */
export function remapSplit(split: SplitInput, map: (id: number) => number): SplitInput {
  switch (split.type) {
    case "equal":
      return { type: "equal", personIds: split.personIds.map(map) };
    case "exact":
      return { type: "exact", entries: split.entries.map((e) => ({ ...e, personId: map(e.personId) })) };
    case "percent":
      return { type: "percent", entries: split.entries.map((e) => ({ ...e, personId: map(e.personId) })) };
    case "shares":
      return { type: "shares", entries: split.entries.map((e) => ({ ...e, personId: map(e.personId) })) };
    case "itemized":
      return {
        type: "itemized",
        items: split.items.map((it) => ({ ...it, personIds: it.personIds.map(map) })),
      };
  }
}

/**
 * v2 -> v3. Each (group, person) pair becomes a member row; the owner's own
 * "me" person becomes a member linked to their account. Every payer, share,
 * settlement and stored split is rewritten to the new member ids.
 */
function migrateV2toV3(db: Database.Database) {
  type Person = { id: number; owner_id: string; name: string; is_me: number; image_url: string | null; onboarded: number };
  const people = new Map(
    (db.prepare("SELECT * FROM people").all() as Person[]).map((p) => [p.id, p]),
  );
  const groups = db.prepare("SELECT * FROM expense_groups").all() as {
    id: number; owner_id: string; name: string; emoji: string; simplify: number; created_at: string;
  }[];
  const groupMembers = db.prepare("SELECT group_id, person_id FROM group_members").all() as {
    group_id: number; person_id: number;
  }[];
  const expenses = db.prepare("SELECT * FROM expenses").all() as {
    id: number; group_id: number; description: string; amount: number; split_type: string;
    split_input: string; spent_on: string; created_at: string;
  }[];
  const payers = db.prepare("SELECT * FROM expense_payers").all() as { expense_id: number; person_id: number; amount: number }[];
  const shares = db.prepare("SELECT * FROM expense_shares").all() as { expense_id: number; person_id: number; amount: number }[];
  const settlements = db.prepare("SELECT * FROM settlements").all() as {
    id: number; group_id: number; from_id: number; to_id: number; amount: number; paid_on: string; created_at: string;
  }[];

  db.exec(`
    DROP TABLE settlements; DROP TABLE expense_shares; DROP TABLE expense_payers;
    DROP TABLE expenses; DROP TABLE group_members; DROP TABLE expense_groups; DROP TABLE people;
  `);
  db.exec(SCHEMA);

  for (const p of people.values()) {
    if (p.is_me) {
      db.prepare("INSERT OR IGNORE INTO profiles (user_id, name, image_url, onboarded) VALUES (?, ?, ?, ?)").run(
        p.owner_id, p.name, p.image_url, p.onboarded,
      );
    }
  }

  const ownerOf = new Map<number, string>();
  for (const g of groups) {
    ownerOf.set(g.id, g.owner_id);
    db.prepare(
      "INSERT INTO expense_groups (id, created_by, name, emoji, simplify, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(g.id, g.owner_id, g.name, g.emoji, g.simplify, g.created_at);
  }

  // (group, person) -> member id. Created on demand so stray references still map.
  const memberIds = new Map<string, number>();
  const insertMember = db.prepare("INSERT INTO members (group_id, name, user_id) VALUES (?, ?, ?)");
  const memberFor = (groupId: number, personId: number): number => {
    const key = `${groupId}:${personId}`;
    let id = memberIds.get(key);
    if (id === undefined) {
      const p = people.get(personId);
      id = Number(
        insertMember.run(groupId, p?.name ?? "Someone", p?.is_me ? p.owner_id : null).lastInsertRowid,
      );
      memberIds.set(key, id);
    }
    return id;
  };
  for (const gm of groupMembers) memberFor(gm.group_id, gm.person_id);

  const groupOfExpense = new Map<number, number>();
  for (const e of expenses) {
    groupOfExpense.set(e.id, e.group_id);
    const split = remapSplit(JSON.parse(e.split_input) as SplitInput, (pid) => memberFor(e.group_id, pid));
    db.prepare(
      `INSERT INTO expenses (id, group_id, description, amount, split_type, split_input, spent_on, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(e.id, e.group_id, e.description, e.amount, e.split_type, JSON.stringify(split), e.spent_on,
      ownerOf.get(e.group_id) ?? null, e.created_at);
  }
  for (const [table, rows] of [["expense_payers", payers], ["expense_shares", shares]] as const) {
    const ins = db.prepare(`INSERT INTO ${table} (expense_id, person_id, amount) VALUES (?, ?, ?)`);
    for (const r of rows) {
      const gid = groupOfExpense.get(r.expense_id);
      if (gid !== undefined) ins.run(r.expense_id, memberFor(gid, r.person_id), r.amount);
    }
  }
  for (const s of settlements) {
    db.prepare(
      `INSERT INTO settlements (id, group_id, from_id, to_id, amount, paid_on, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(s.id, s.group_id, memberFor(s.group_id, s.from_id), memberFor(s.group_id, s.to_id), s.amount,
      s.paid_on, ownerOf.get(s.group_id) ?? null, s.created_at);
  }
}

/** Brings any database up to the current schema. Safe to run on every start. */
export function prepareSchema(db: Database.Database) {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version < SCHEMA_VERSION) {
    db.pragma("foreign_keys = OFF");
    db.transaction(() => {
      if (version === 2) migrateV2toV3(db);
      else db.exec(DROP_V1_TABLES);
      db.exec(SCHEMA);
    })();
    db.pragma("foreign_keys = ON");
  }
  db.exec(SCHEMA);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}
