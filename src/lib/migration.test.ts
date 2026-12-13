import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { netBalances } from "./balances";
import { prepareSchema } from "./schema";
import { computeShares, type SplitInput } from "./splits";

// The v1.5 (schema 2) layout, exactly as it shipped.
const V2 = `
CREATE TABLE people (id INTEGER PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL,
  is_me INTEGER NOT NULL DEFAULT 0, image_url TEXT, onboarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE expense_groups (id INTEGER PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🍕', simplify INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE group_members (group_id INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id), PRIMARY KEY (group_id, person_id));
CREATE TABLE expenses (id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  description TEXT NOT NULL, amount INTEGER NOT NULL, split_type TEXT NOT NULL, split_input TEXT NOT NULL,
  spent_on TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE expense_payers (expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id), amount INTEGER NOT NULL, PRIMARY KEY (expense_id, person_id));
CREATE TABLE expense_shares (expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id), amount INTEGER NOT NULL, PRIMARY KEY (expense_id, person_id));
CREATE TABLE settlements (id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
  from_id INTEGER NOT NULL REFERENCES people(id), to_id INTEGER NOT NULL REFERENCES people(id),
  amount INTEGER NOT NULL, paid_on TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
PRAGMA user_version = 2;
`;

type Row = { id: number; group_id: number; amount: number; split_input: string };
type Line = { expense_id: number; person_id: number; amount: number };

/** Net balance per (group, person name), read straight from the tables. */
function netsByName(db: Database.Database, nameOf: (id: number) => string) {
  const out: Record<string, number> = {};
  const groups = db.prepare("SELECT id FROM expense_groups").all() as { id: number }[];
  for (const { id: gid } of groups) {
    const expenses = (db.prepare("SELECT * FROM expenses WHERE group_id = ?").all(gid) as Row[]).map((e) => ({
      payers: (db.prepare("SELECT * FROM expense_payers WHERE expense_id = ?").all(e.id) as Line[]).map((l) => ({ personId: l.person_id, amount: l.amount })),
      shares: (db.prepare("SELECT * FROM expense_shares WHERE expense_id = ?").all(e.id) as Line[]).map((l) => ({ personId: l.person_id, amount: l.amount })),
    }));
    const settlements = (db.prepare("SELECT from_id, to_id, amount FROM settlements WHERE group_id = ?").all(gid) as {
      from_id: number; to_id: number; amount: number;
    }[]).map((s) => ({ fromId: s.from_id, toId: s.to_id, amount: s.amount }));
    for (const [pid, n] of netBalances(expenses, settlements)) out[`${gid}:${nameOf(pid)}`] = n;
  }
  return out;
}

function insertExpense(db: Database.Database, gid: number, amount: number, payer: number, split: SplitInput) {
  const id = Number(
    db.prepare("INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on) VALUES (?, 'x', ?, ?, ?, '2026-12-01')")
      .run(gid, amount, split.type, JSON.stringify(split)).lastInsertRowid,
  );
  db.prepare("INSERT INTO expense_payers VALUES (?, ?, ?)").run(id, payer, amount);
  for (const s of computeShares(amount, split, payer)) db.prepare("INSERT INTO expense_shares VALUES (?, ?, ?)").run(id, s.personId, s.amount);
}

describe("schema 2 -> 3 migration", () => {
  it("keeps every balance and makes the owner a linked member", () => {
    const db = new Database(":memory:");
    db.exec(V2);
    const person = (name: string, isMe = 0) =>
      Number(db.prepare("INSERT INTO people (owner_id, name, is_me, onboarded) VALUES ('owner', ?, ?, ?)").run(name, isMe, isMe).lastInsertRowid);
    const me = person("Tanmay", 1);
    const [rahul, priya] = [person("Rahul"), person("Priya")];
    const group = (name: string, members: number[]) => {
      const id = Number(db.prepare("INSERT INTO expense_groups (owner_id, name) VALUES ('owner', ?)").run(name).lastInsertRowid);
      for (const m of members) db.prepare("INSERT INTO group_members VALUES (?, ?)").run(id, m);
      return id;
    };
    // Rahul is in both groups: he must become two separate members.
    const goa = group("Goa", [me, rahul, priya]);
    const lunch = group("Lunch", [me, rahul]);
    insertExpense(db, goa, 90000, me, { type: "equal", personIds: [me, rahul, priya] });
    insertExpense(db, goa, 24500, rahul, {
      type: "itemized",
      items: [{ name: "a", amount: 8500, personIds: [me, priya] }, { name: "b", amount: 16000, personIds: [rahul, priya] }],
    });
    insertExpense(db, lunch, 1000, rahul, { type: "shares", entries: [{ personId: me, shares: 2 }, { personId: rahul, shares: 1 }] });
    db.prepare("INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on) VALUES (?, ?, ?, 5000, '2026-12-02')").run(goa, priya, me);

    const names = new Map((db.prepare("SELECT id, name FROM people").all() as { id: number; name: string }[]).map((p) => [p.id, p.name]));
    const before = netsByName(db, (id) => names.get(id)!);

    prepareSchema(db);

    expect(db.pragma("user_version", { simple: true })).toBe(3);
    const members = db.prepare("SELECT id, group_id, name, user_id FROM members").all() as {
      id: number; group_id: number; name: string; user_id: string | null;
    }[];
    const memberName = new Map(members.map((m) => [m.id, m.name]));
    expect(netsByName(db, (id) => memberName.get(id)!)).toEqual(before);

    expect(members.filter((m) => m.name === "Rahul")).toHaveLength(2);
    expect(members.filter((m) => m.user_id === "owner").map((m) => m.group_id).sort()).toEqual([goa, lunch].sort());
    expect(db.prepare("SELECT name, onboarded FROM profiles WHERE user_id = 'owner'").get()).toEqual({ name: "Tanmay", onboarded: 1 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('people', 'group_members')").get()).toEqual({ n: 0 });

    // Stored splits now point at member ids, so editing still reproduces the same shares.
    for (const e of db.prepare("SELECT * FROM expenses").all() as Row[]) {
      const payer = (db.prepare("SELECT person_id FROM expense_payers WHERE expense_id = ?").get(e.id) as { person_id: number }).person_id;
      const stored = (db.prepare("SELECT person_id AS personId, amount FROM expense_shares WHERE expense_id = ? ORDER BY person_id").all(e.id));
      const recomputed = computeShares(e.amount, JSON.parse(e.split_input), payer).sort((a, b) => a.personId - b.personId);
      expect(recomputed).toEqual(stored);
    }
    expect(db.pragma("foreign_key_check")).toEqual([]);
  });
});
