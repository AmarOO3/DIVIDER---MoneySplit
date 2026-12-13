import { beforeAll, describe, expect, it } from "vitest";
import { db, one } from "./db";
import {
  addPeopleToGroup,
  createGroupFor,
  getOrCreateInviteToken,
  joinByInvite,
  leaveGroup,
  MembershipError,
  removeMember,
  resetInviteToken,
} from "./membership";
import { ensureProfile, getExpense, getGroup, getGroupLedger, getOverview, listGroups } from "./queries";
import { computeShares } from "./splits";

// Ana makes a group with Ravi and Sam as names, then invites people by link.
let trip = 0;
let token = "";
const ids: Record<string, number> = {};

const memberId = async (groupId: number, name: string) =>
  (await one<{ id: number }>("SELECT id FROM members WHERE group_id = $1 AND name = $2", [groupId, name]))!.id;

async function addExpense(groupId: number, by: string, payer: number, amount: number, among: number[]) {
  const split = { type: "equal" as const, personIds: among };
  const { id } = (await one<{ id: number }>(
    `INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on, created_by)
     VALUES ($1, 'Test', $2, 'equal', $3, '2026-12-01', $4) RETURNING id`,
    [groupId, amount, JSON.stringify(split), by],
  ))!;
  await db.query("INSERT INTO expense_payers VALUES ($1, $2, $3)", [id, payer, amount]);
  for (const s of computeShares(amount, split, payer)) {
    await db.query("INSERT INTO expense_shares VALUES ($1, $2, $3)", [id, s.personId, s.amount]);
  }
  return id;
}

beforeAll(async () => {
  for (const [id, name] of [["ana", "Ana"], ["ravi", "Ravi Kumar"], ["maya", "Maya"], ["zed", "Zed"], ["imp", "Imposter"]]) {
    await ensureProfile(id, name, null);
  }
  trip = await createGroupFor("ana", { name: "Trip", emoji: "🏖️", friendMemberIds: [], newNames: ["Ravi", "Sam"] });
  ids.ana = await memberId(trip, "Ana");
  ids.ravi = await memberId(trip, "Ravi");
  ids.sam = await memberId(trip, "Sam");
  // ₹300 dinner paid by Ana, split three ways, added before anyone joined.
  ids.dinner = await addExpense(trip, "ana", ids.ana, 30000, [ids.ana, ids.ravi, ids.sam]);
});

describe("access", () => {
  it("outsiders can't see or change a group", async () => {
    expect(await getGroup("zed", trip)).toBeNull();
    expect(await getGroupLedger("zed", trip)).toBeNull();
    expect(await getExpense("zed", ids.dinner)).toBeNull();
    await expect(getOrCreateInviteToken("zed", trip, false)).rejects.toThrow(MembershipError);
    await expect(addPeopleToGroup("zed", trip, [], ["Hacker"])).rejects.toThrow(MembershipError);
  });

  it("guests can't make invite links", async () => {
    await expect(getOrCreateInviteToken("ana", trip, true)).rejects.toThrow(MembershipError);
  });
});

describe("joining by link", () => {
  it("the invite link is stable until reset", async () => {
    token = await getOrCreateInviteToken("ana", trip, false);
    expect(token.length).toBeGreaterThan(10);
    expect(await getOrCreateInviteToken("ana", trip, false)).toBe(token);
  });

  it("claiming a name makes its history yours", async () => {
    expect(await joinByInvite("ravi", token, ids.ravi)).toBe(trip);
    const g = (await getGroup("ravi", trip))!;
    expect(g.myMemberId).toBe(ids.ravi);
    expect(g.isAdmin).toBe(false);
    // Shown with his profile name now, and he owes Ana his ₹100 share.
    const ledger = (await getGroupLedger("ravi", trip))!;
    expect(ledger.members.find((m) => m.id === ids.ravi)!.name).toBe("Ravi Kumar");
    expect((await getOverview("ravi")).iOwe).toBe(10000);
    expect((await getOverview("ana")).owedToMe).toBe(20000);
  });

  it("a claimed name can't be claimed again", async () => {
    await expect(joinByInvite("imp", token, ids.ravi)).rejects.toThrow(/already joined/);
    expect(await getGroup("imp", trip)).toBeNull();
  });

  it("joining twice changes nothing", async () => {
    const before = (await getGroupLedger("ana", trip))!.members.length;
    expect(await joinByInvite("ravi", token, null)).toBe(trip);
    expect((await getGroupLedger("ana", trip))!.members.length).toBe(before);
  });

  it("someone not on the list joins as a new member", async () => {
    await joinByInvite("maya", token, null);
    const g = (await getGroup("maya", trip))!;
    expect((await getGroupLedger("maya", trip))!.members.find((m) => m.id === g.myMemberId)!.name).toBe("Maya");
  });

  it("only the admin can reset the link, and the old one stops working", async () => {
    await expect(resetInviteToken("ravi", trip, false)).rejects.toThrow(MembershipError);
    const fresh = await resetInviteToken("ana", trip, false);
    expect(fresh).not.toBe(token);
    await expect(joinByInvite("zed", token, null)).rejects.toThrow(/expired/);
    token = fresh;
  });
});

describe("leaving and removing", () => {
  it("you can't leave while you owe money, and the admin can't leave", async () => {
    await expect(leaveGroup("ravi", trip)).rejects.toThrow(/settle up/);
    await expect(leaveGroup("ana", trip)).rejects.toThrow(MembershipError);
  });

  it("a settled member can leave and come back as the same member", async () => {
    const mine = (await getGroup("maya", trip))!.myMemberId;
    await leaveGroup("maya", trip);
    expect(await getGroup("maya", trip)).toBeNull();
    await joinByInvite("maya", token, null);
    expect((await getGroup("maya", trip))!.myMemberId).toBe(mine);
  });

  it("only the admin removes people, and only once they're settled", async () => {
    await expect(removeMember("ravi", trip, ids.sam)).rejects.toThrow(MembershipError);
    await expect(removeMember("ana", trip, ids.sam)).rejects.toThrow(/settle up/);
    await db.query(
      "INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on, created_by) VALUES ($1, $2, $3, 10000, '2026-12-02', 'ana')",
      [trip, ids.sam, ids.ana],
    );
    await removeMember("ana", trip, ids.sam);
    const sam = (await getGroupLedger("ana", trip))!.members.find((m) => m.id === ids.sam)!;
    expect(sam.left).toBe(true); // kept, because the dinner still mentions him
  });

  it("an unused name is deleted outright", async () => {
    await addPeopleToGroup("ravi", trip, [], ["Typo"]);
    const typo = await memberId(trip, "Typo");
    await removeMember("ana", trip, typo);
    expect((await getGroupLedger("ana", trip))!.members.some((m) => m.id === typo)).toBe(false);
  });
});

describe("friends across groups", () => {
  it("adding a joined friend to a new group shares it with them right away", async () => {
    const dinner = await createGroupFor("ana", {
      name: "Dinner",
      emoji: "🍕",
      friendMemberIds: [ids.ravi, ids.ravi], // duplicates are skipped
      newNames: [],
    });
    expect((await listGroups("ravi")).map((g) => g.id)).toContain(dinner);
    expect((await getGroupLedger("ana", dinner))!.members).toHaveLength(2);
  });
});
