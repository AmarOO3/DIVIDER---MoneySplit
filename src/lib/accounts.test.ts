import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { cleanupExpiredDemos, deleteOwnerData, DEMO_TTL_MS } from "./accounts";
import { seedDemo } from "./demo";
import {
  ensureProfile,
  getExpense,
  getGroup,
  getGroupLedger,
  getOverview,
  getProfile,
  listFriends,
  listGroups,
} from "./queries";

// Minimal stand-in for Better Auth's tables (the real ones come from `npm run db:migrate`).
beforeAll(() => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS "user" (id TEXT PRIMARY KEY, createdAt TEXT NOT NULL, isAnonymous INTEGER);
    CREATE TABLE IF NOT EXISTS "session" (id TEXT PRIMARY KEY, userId TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS "account" (id TEXT PRIMARY KEY, userId TEXT NOT NULL);
  `);
});

function makeAccount(id: string, { anonymous = false, ageMs = 0 } = {}) {
  db.prepare(`INSERT INTO "user" (id, createdAt, isAnonymous) VALUES (?, ?, ?)`).run(
    id,
    new Date(Date.now() - ageMs).toISOString(),
    anonymous ? 1 : 0,
  );
  db.prepare(`INSERT INTO "session" (id, userId) VALUES (?, ?)`).run(`s-${id}`, id);
  ensureProfile(id, "You", null);
  seedDemo(id);
}

describe("per-account data", () => {
  beforeAll(() => {
    makeAccount("alice");
    makeAccount("bob");
  });

  it("each account sees only its own groups and friends", () => {
    expect(listGroups("alice")).toHaveLength(3);
    expect(listGroups("bob")).toHaveLength(3);
    const aliceGroupIds = new Set(listGroups("alice").map((g) => g.id));
    expect(listGroups("bob").some((g) => aliceGroupIds.has(g.id))).toBe(false);
    expect(listFriends("alice").map((f) => f.name)).toEqual(["Aman", "Kabir", "Neha", "Priya", "Rahul"]);
  });

  it("can't open another account's group or expense by id", () => {
    const aliceGroup = listGroups("alice")[0];
    expect(getGroup("bob", aliceGroup.id)).toBeNull();
    expect(getGroupLedger("bob", aliceGroup.id)).toBeNull();
    const expenseId = getGroupLedger("alice", aliceGroup.id)!.expenses[0].id;
    expect(getExpense("alice", expenseId)).not.toBeNull();
    expect(getExpense("bob", expenseId)).toBeNull();
  });

  it("demo balances are consistent", () => {
    const { owedToMe, iOwe, net, friends } = getOverview("alice");
    expect(net).toBe(owedToMe - iOwe);
    expect(friends.reduce((a, f) => a + f.net, 0)).toBe(net);
    for (const g of listGroups("alice")) {
      const ledger = getGroupLedger("alice", g.id)!;
      expect([...ledger.net.values()].reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it("deleting one account's data leaves others alone", () => {
    makeAccount("carol");
    deleteOwnerData("carol");
    expect(listGroups("carol")).toHaveLength(0);
    expect(getProfile("carol")).toBeNull();
    expect(listGroups("alice")).toHaveLength(3);
  });
});

describe("demo cleanup", () => {
  it("removes only guest accounts older than 24 hours", () => {
    makeAccount("old-guest", { anonymous: true, ageMs: DEMO_TTL_MS + 60_000 });
    makeAccount("new-guest", { anonymous: true, ageMs: 60_000 });
    makeAccount("old-real", { anonymous: false, ageMs: DEMO_TTL_MS * 3 });

    expect(cleanupExpiredDemos()).toBe(1);

    const userIds = (db.prepare(`SELECT id FROM "user"`).all() as { id: string }[]).map((r) => r.id);
    expect(userIds).not.toContain("old-guest");
    expect(userIds).toEqual(expect.arrayContaining(["new-guest", "old-real"]));
    expect(listGroups("old-guest")).toHaveLength(0);
    expect(listGroups("new-guest")).toHaveLength(3);
    expect(listGroups("old-real")).toHaveLength(3);
    expect(db.prepare(`SELECT 1 FROM "session" WHERE userId = 'old-guest'`).get()).toBeUndefined();
  });
});
