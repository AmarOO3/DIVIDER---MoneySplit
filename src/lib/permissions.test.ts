import { describe, expect, it } from "vitest";
import { can, type GroupAction } from "./permissions";

const admin = { userId: "ana", createdBy: "ana" };
const member = { userId: "ravi", createdBy: "ana" };

describe("group permissions", () => {
  it("admin can do everything except leave", () => {
    const actions: GroupAction[] = [
      "add", "addPeople", "invite", "resetInvite", "removeMember", "toggleSimplify", "deleteGroup",
    ];
    for (const a of actions) expect(can(a, admin), a).toBe(true);
    expect(can("editEntry", { ...admin, entryCreatedBy: "ravi" })).toBe(true);
    expect(can("deleteEntry", { ...admin, entryCreatedBy: "ravi" })).toBe(true);
    expect(can("leave", admin)).toBe(false);
  });

  it("members add freely but only change their own entries", () => {
    expect(can("add", member)).toBe(true);
    expect(can("addPeople", member)).toBe(true);
    expect(can("invite", member)).toBe(true);
    expect(can("leave", member)).toBe(true);
    expect(can("editEntry", { ...member, entryCreatedBy: "ravi" })).toBe(true);
    expect(can("deleteEntry", { ...member, entryCreatedBy: "ravi" })).toBe(true);
    expect(can("editEntry", { ...member, entryCreatedBy: "ana" })).toBe(false);
    expect(can("deleteEntry", { ...member, entryCreatedBy: null })).toBe(false);
    for (const a of ["resetInvite", "removeMember", "toggleSimplify", "deleteGroup"] as const) {
      expect(can(a, member), a).toBe(false);
    }
  });

  it("guests can't invite", () => {
    expect(can("invite", { ...admin, isGuest: true })).toBe(false);
    expect(can("resetInvite", { ...admin, isGuest: true })).toBe(false);
  });
});
