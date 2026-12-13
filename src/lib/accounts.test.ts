import { beforeAll, describe, expect, it } from "vitest";
import { all, db } from "./db";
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

// Auth tables come from src/test-setup.ts.
async function makeAccount(id: string, { anonymous = false, ageMs = 0 } = {}) {
  await db.query(`INSERT INTO "user" (id, "createdAt", "isAnonymous") VALUES ($1, $2, $3)`, [
    id,
    new Date(Date.now() - ageMs),
    anonymous,
  ]);
  await db.query(`INSERT INTO "session" (id, "userId") VALUES ($1, $2)`, [`s-${id}`, id]);
  await ensureProfile(id, "You", null);
  await seedDemo(id);
}

describe("per-account data", () => {
  beforeAll(async () => {
    await makeAccount("alice");
    await makeAccount("bob");
  });

  it("each account sees only its own groups and friends", async () => {
    expect(await listGroups("alice")).toHaveLength(3);
    expect(await listGroups("bob")).toHaveLength(3);
    const aliceGroupIds = new Set((await listGroups("alice")).map((g) => g.id));
    expect((await listGroups("bob")).some((g) => aliceGroupIds.has(g.id))).toBe(false);
    expect((await listFriends("alice")).map((f) => f.name)).toEqual(["Aman", "Kabir", "Neha", "Priya", "Rahul"]);
  });

  it("can't open another account's group or expense by id", async () => {
    const aliceGroup = (await listGroups("alice"))[0];
    expect(await getGroup("bob", aliceGroup.id)).toBeNull();
    expect(await getGroupLedger("bob", aliceGroup.id)).toBeNull();
    const expenseId = (await getGroupLedger("alice", aliceGroup.id))!.expenses[0].id;
    expect(await getExpense("alice", expenseId)).not.toBeNull();
    expect(await getExpense("bob", expenseId)).toBeNull();
  });

  it("demo balances are consistent", async () => {
    const { owedToMe, iOwe, net, friends } = await getOverview("alice");
    expect(net).toBe(owedToMe - iOwe);
    expect(friends.reduce((a, f) => a + f.net, 0)).toBe(net);
    for (const g of await listGroups("alice")) {
      const ledger = (await getGroupLedger("alice", g.id))!;
      expect([...ledger.net.values()].reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it("deleting one account's data leaves others alone", async () => {
    await makeAccount("carol");
    await deleteOwnerData("carol");
    expect(await listGroups("carol")).toHaveLength(0);
    expect(await getProfile("carol")).toBeNull();
    expect(await listGroups("alice")).toHaveLength(3);
  });
});

describe("demo cleanup", () => {
  it("removes only guest accounts older than 24 hours", async () => {
    await makeAccount("old-guest", { anonymous: true, ageMs: DEMO_TTL_MS + 60_000 });
    await makeAccount("new-guest", { anonymous: true, ageMs: 60_000 });
    await makeAccount("old-real", { anonymous: false, ageMs: DEMO_TTL_MS * 3 });

    expect(await cleanupExpiredDemos()).toBe(1);

    const userIds = (await all<{ id: string }>(`SELECT id FROM "user"`)).map((r) => r.id);
    expect(userIds).not.toContain("old-guest");
    expect(userIds).toEqual(expect.arrayContaining(["new-guest", "old-real"]));
    expect(await listGroups("old-guest")).toHaveLength(0);
    expect(await listGroups("new-guest")).toHaveLength(3);
    expect(await listGroups("old-real")).toHaveLength(3);
    expect(await all(`SELECT 1 FROM "session" WHERE "userId" = 'old-guest'`)).toHaveLength(0);
  });
});
