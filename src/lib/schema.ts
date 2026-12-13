import type { Queryable } from "./db";
import type { SplitInput } from "./splits";

/**
 * App tables (Better Auth creates its own: "user", "session", "account", …).
 * Everything is IF NOT EXISTS, so `migrate` is safe to run on every build.
 *
 * Money is integer paise. Dates the user picks (spent_on, paid_on) are plain
 * 'YYYY-MM-DD' text so no time zone can shift them.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS profiles (
  user_id     TEXT PRIMARY KEY,               -- Better Auth user id
  name        TEXT NOT NULL,
  image_url   TEXT,
  onboarded   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expense_groups (
  id            SERIAL PRIMARY KEY,
  created_by    TEXT NOT NULL,                -- the group's admin
  name          TEXT NOT NULL,
  emoji         TEXT NOT NULL DEFAULT '🍕',
  simplify      BOOLEAN NOT NULL DEFAULT true,
  invite_token  TEXT UNIQUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A person inside one group. user_id is NULL until a friend joins and claims it.
CREATE TABLE IF NOT EXISTS members (
  id          SERIAL PRIMARY KEY,
  group_id    INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  user_id     TEXT,
  left_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id           SERIAL PRIMARY KEY,
  group_id     INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  description  TEXT NOT NULL,
  amount       INTEGER NOT NULL,              -- paise
  split_type   TEXT NOT NULL,
  split_input  TEXT NOT NULL,                 -- JSON of the form input (member ids), for editing
  spent_on     TEXT NOT NULL,                 -- YYYY-MM-DD
  created_by   TEXT,                          -- user id of whoever added it
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expense_payers (
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES members(id) DEFERRABLE INITIALLY DEFERRED,
  amount      INTEGER NOT NULL,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS expense_shares (
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id   INTEGER NOT NULL REFERENCES members(id) DEFERRABLE INITIALLY DEFERRED,
  amount      INTEGER NOT NULL,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS settlements (
  id          SERIAL PRIMARY KEY,
  group_id    INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  from_id     INTEGER NOT NULL REFERENCES members(id) DEFERRABLE INITIALLY DEFERRED,
  to_id       INTEGER NOT NULL REFERENCES members(id) DEFERRABLE INITIALLY DEFERRED,
  amount      INTEGER NOT NULL,
  paid_on     TEXT NOT NULL,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_members_group ON members(group_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_group_user ON members(group_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_groups_creator ON expense_groups(created_by);
CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_shares_person ON expense_shares(person_id);
CREATE INDEX IF NOT EXISTS idx_payers_person ON expense_payers(person_id);
CREATE INDEX IF NOT EXISTS idx_settlements_group ON settlements(group_id);
`;

/** Creates any missing app tables. */
export async function migrate(db: Queryable) {
  for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) {
    await db.query(stmt);
  }
}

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
