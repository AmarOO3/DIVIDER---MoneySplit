import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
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

const memberId = (groupId: number, name: string) =>
  (db.prepare("SELECT id FROM members WHERE group_id = ? AND name = ?").get(groupId, name) as { id: number }).id;

function addExpense(groupId: number, by: string, payer: number, amount: number, among: number[]) {
  const split = { type: "equal" as const, personIds: among };
  const id = Number(
    db
      .prepare(
        `INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on, created_by)
         VALUES (?, 'Test', ?, 'equal', ?, '2026-12-01', ?)`,
      )
      .run(groupId, amount, JSON.stringify(split), by).lastInsertRowid,
  );
  db.prepare("INSERT INTO expense_payers VALUES (?, ?, ?)").run(id, payer, amount);
  for (const s of computeShares(amount, split, payer)) {
    db.prepare("INSERT INTO expense_shares VALUES (?, ?, ?)").run(id, s.personId, s.amount);
  }
  return id;
}

beforeAll(() => {
  for (const [id, name] of [["ana", "Ana"], ["ravi", "Ravi Kumar"], ["maya", "Maya"], ["zed", "Zed"], ["imp", "Imposter"]]) {
    ensureProfile(id, name, null);
  }
  trip = createGroupFor("ana", { name: "Trip", emoji: "🏖️", friendMemberIds: [], newNames: ["Ravi", "Sam"] });
  ids.ana = memberId(trip, "Ana");
  ids.ravi = memberId(trip, "Ravi");
  ids.sam = memberId(trip, "Sam");
  // ₹300 dinner paid by Ana, split three ways, added before anyone joined.
  ids.dinner = addExpense(trip, "ana", ids.ana, 30000, [ids.ana, ids.ravi, ids.sam]);
});

describe("access", () => {
  it("outsiders can't see or change a group", () => {
    expect(getGroup("zed", trip)).toBeNull();
    expect(getGroupLedger("zed", trip)).toBeNull();
    expect(getExpense("zed", ids.dinner)).toBeNull();
    expect(() => getOrCreateInviteToken("zed", trip, false)).toThrow(MembershipError);
    expect(() => addPeopleToGroup("zed", trip, [], ["Hacker"])).toThrow(MembershipError);
  });

  it("guests can't make invite links", () => {
    expect(() => getOrCreateInviteToken("ana", trip, true)).toThrow(MembershipError);
  });
});

describe("joining by link", () => {
  it("the invite link is stable until reset", () => {
    token = getOrCreateInviteToken("ana", trip, false);
    expect(token.length).toBeGreaterThan(10);
    expect(getOrCreateInviteToken("ana", trip, false)).toBe(token);
  });

  it("claiming a name makes its history yours", () => {
    expect(joinByInvite("ravi", token, ids.ravi)).toBe(trip);
    const g = getGroup("ravi", trip)!;
    expect(g.myMemberId).toBe(ids.ravi);
    expect(g.isAdmin).toBe(false);
    // Shown with his profile name now, and he owes Ana his ₹100 share.
    const ledger = getGroupLedger("ravi", trip)!;
    expect(ledger.members.find((m) => m.id === ids.ravi)!.name).toBe("Ravi Kumar");
    expect(getOverview("ravi").iOwe).toBe(10000);
    expect(getOverview("ana").owedToMe).toBe(20000);
  });

  it("a claimed name can't be claimed again", () => {
    expect(() => joinByInvite("imp", token, ids.ravi)).toThrow(/already joined/);
    expect(getGroup("imp", trip)).toBeNull();
  });

  it("joining twice changes nothing", () => {
    const before = getGroupLedger("ana", trip)!.members.length;
    expect(joinByInvite("ravi", token, null)).toBe(trip);
    expect(getGroupLedger("ana", trip)!.members.length).toBe(before);
  });

  it("someone not on the list joins as a new member", () => {
    joinByInvite("maya", token, null);
    const g = getGroup("maya", trip)!;
    expect(getGroupLedger("maya", trip)!.members.find((m) => m.id === g.myMemberId)!.name).toBe("Maya");
  });

  it("only the admin can reset the link, and the old one stops working", () => {
    expect(() => resetInviteToken("ravi", trip, false)).toThrow(MembershipError);
    const fresh = resetInviteToken("ana", trip, false);
    expect(fresh).not.toBe(token);
    expect(() => joinByInvite("zed", token, null)).toThrow(/expired/);
    token = fresh;
  });
});

describe("leaving and removing", () => {
  it("you can't leave while you owe money, and the admin can't leave", () => {
    expect(() => leaveGroup("ravi", trip)).toThrow(/settle up/);
    expect(() => leaveGroup("ana", trip)).toThrow(MembershipError);
  });

  it("a settled member can leave and come back as the same member", () => {
    const mine = getGroup("maya", trip)!.myMemberId;
    leaveGroup("maya", trip);
    expect(getGroup("maya", trip)).toBeNull();
    joinByInvite("maya", token, null);
    expect(getGroup("maya", trip)!.myMemberId).toBe(mine);
  });

  it("only the admin removes people, and only once they're settled", () => {
    expect(() => removeMember("ravi", trip, ids.sam)).toThrow(MembershipError);
    expect(() => removeMember("ana", trip, ids.sam)).toThrow(/settle up/);
    db.prepare(
      "INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on, created_by) VALUES (?, ?, ?, 10000, '2026-12-02', 'ana')",
    ).run(trip, ids.sam, ids.ana);
    removeMember("ana", trip, ids.sam);
    const sam = getGroupLedger("ana", trip)!.members.find((m) => m.id === ids.sam)!;
    expect(sam.left).toBe(true); // kept, because the dinner still mentions him
  });

  it("an unused name is deleted outright", () => {
    addPeopleToGroup("ravi", trip, [], ["Typo"]);
    const typo = memberId(trip, "Typo");
    removeMember("ana", trip, typo);
    expect(getGroupLedger("ana", trip)!.members.some((m) => m.id === typo)).toBe(false);
  });
});

describe("friends across groups", () => {
  it("adding a joined friend to a new group shares it with them right away", () => {
    const dinner = createGroupFor("ana", {
      name: "Dinner",
      emoji: "🍕",
      friendMemberIds: [ids.ravi, ids.ravi], // duplicates are skipped
      newNames: [],
    });
    expect(listGroups("ravi").map((g) => g.id)).toContain(dinner);
    expect(getGroupLedger("ana", dinner)!.members).toHaveLength(2);
  });
});
