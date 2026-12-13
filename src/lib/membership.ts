import { randomBytes } from "node:crypto";
import { db } from "./db";
import { can } from "./permissions";
import { friendKey, getGroup, getGroupByInvite, getGroupLedger, getMembers, getPeopleMap, getProfile } from "./queries";

/** A rule was broken; `message` is safe to show the user. */
export class MembershipError extends Error {}

const newToken = () => randomBytes(12).toString("base64url");
const cleanName = (n: string) => n.trim().slice(0, 40);

/**
 * Adds people to a group the user is in. `friendMemberIds` are member rows from
 * the user's other groups (a linked friend stays linked); `newNames` become
 * placeholders. Anyone already in the group is skipped.
 */
export function addPeopleToGroup(
  userId: string,
  groupId: number,
  friendMemberIds: number[],
  newNames: string[],
) {
  const group = getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");

  const existing = getMembers(groupId, userId);
  const taken = new Set(existing.filter((m) => !m.left).map(friendKey));
  const known = getPeopleMap(userId);
  const insert = db.prepare("INSERT INTO members (group_id, name, user_id) VALUES (?, ?, ?)");
  const rejoin = db.prepare("UPDATE members SET left_at = NULL WHERE id = ?");

  const candidates = [
    ...friendMemberIds
      .map((id) => known.get(id))
      .filter((p) => p !== undefined)
      .map((p) => ({ name: p.name, userId: p.userId })),
    ...newNames.map(cleanName).filter(Boolean).map((name) => ({ name, userId: null })),
  ];

  db.transaction(() => {
    for (const c of candidates) {
      const key = friendKey(c);
      if (taken.has(key)) continue;
      taken.add(key);
      // Someone who left before comes back as the same member (keeps their history).
      const previous = existing.find((m) => m.left && friendKey(m) === key);
      if (previous) rejoin.run(previous.id);
      else insert.run(groupId, c.name, c.userId);
    }
  })();
}

/** Creates a group with the user as admin and first member. Returns its id. */
export function createGroupFor(
  userId: string,
  input: { name: string; emoji: string; friendMemberIds: number[]; newNames: string[] },
): number {
  const name = input.name.trim();
  if (!name) throw new MembershipError("Give the group a name");
  if (name.length > 60) throw new MembershipError("That name is a bit long");
  const profile = getProfile(userId);
  if (!profile) throw new MembershipError("Profile missing");

  const id = db.transaction(() => {
    const gid = Number(
      db
        .prepare("INSERT INTO expense_groups (created_by, name, emoji) VALUES (?, ?, ?)")
        .run(userId, name, (input.emoji || "🍕").slice(0, 8)).lastInsertRowid,
    );
    db.prepare("INSERT INTO members (group_id, name, user_id) VALUES (?, ?, ?)").run(gid, profile.name, userId);
    return gid;
  })();
  addPeopleToGroup(userId, id, input.friendMemberIds, input.newNames);
  return id;
}

/** Returns the group's invite token, creating one if needed. */
export function getOrCreateInviteToken(userId: string, groupId: number, isGuest: boolean): string {
  const group = getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("invite", { userId, createdBy: group.createdBy, isGuest })) {
    throw new MembershipError("Sign in with Google to invite friends");
  }
  if (group.inviteToken) return group.inviteToken;
  const token = newToken();
  db.prepare("UPDATE expense_groups SET invite_token = ? WHERE id = ? AND invite_token IS NULL").run(token, groupId);
  return getGroup(userId, groupId)!.inviteToken!;
}

/** Replaces the invite link; the old one stops working. Admin only. */
export function resetInviteToken(userId: string, groupId: number, isGuest: boolean): string {
  const group = getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("resetInvite", { userId, createdBy: group.createdBy, isGuest })) {
    throw new MembershipError("Only the group admin can reset the link");
  }
  const token = newToken();
  db.prepare("UPDATE expense_groups SET invite_token = ? WHERE id = ?").run(token, groupId);
  return token;
}

/**
 * Joins a group through its invite link. `claimMemberId` is the placeholder the
 * user says is them ("That's me"); null joins as a new member.
 * Returns the group id. Joining twice is a no-op.
 */
export function joinByInvite(userId: string, token: string, claimMemberId: number | null): number {
  const preview = getGroupByInvite(token);
  if (!preview) throw new MembershipError("This invite link has expired. Ask for a new one.");
  if (getGroup(userId, preview.id)) return preview.id;
  const profile = getProfile(userId);
  if (!profile) throw new MembershipError("Profile missing");

  db.transaction(() => {
    const previous = db
      .prepare("SELECT id FROM members WHERE group_id = ? AND user_id = ?")
      .get(preview.id, userId) as { id: number } | undefined;
    if (previous) {
      // Left earlier and came back: same member, same history.
      db.prepare("UPDATE members SET left_at = NULL WHERE id = ?").run(previous.id);
    } else if (claimMemberId !== null) {
      const res = db
        .prepare(
          `UPDATE members SET user_id = ? WHERE id = ? AND group_id = ? AND user_id IS NULL AND left_at IS NULL`,
        )
        .run(userId, claimMemberId, preview.id);
      if (res.changes === 0) throw new MembershipError("Someone already joined as that person");
    } else {
      db.prepare("INSERT INTO members (group_id, name, user_id) VALUES (?, ?, ?)").run(
        preview.id,
        profile.name,
        userId,
      );
    }
    // Arriving through an invite counts as being set up.
    db.prepare("UPDATE profiles SET onboarded = 1 WHERE user_id = ?").run(userId);
  })();
  return preview.id;
}

function assertSettled(userId: string, groupId: number, memberId: number, who: string) {
  const ledger = getGroupLedger(userId, groupId)!;
  if ((ledger.net.get(memberId) ?? 0) !== 0) {
    throw new MembershipError(`${who} need${who === "You" ? "" : "s"} to settle up to ₹0 first`);
  }
}

/** Leaves a group. Not for the admin, and only once your balance there is ₹0. */
export function leaveGroup(userId: string, groupId: number) {
  const group = getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("leave", { userId, createdBy: group.createdBy })) {
    throw new MembershipError("You made this group, so you can delete it but not leave it");
  }
  assertSettled(userId, groupId, group.myMemberId, "You");
  db.prepare("UPDATE members SET left_at = datetime('now') WHERE id = ?").run(group.myMemberId);
}

/** Admin removes someone (only when their balance is ₹0). Unused placeholders are deleted outright. */
export function removeMember(userId: string, groupId: number, memberId: number) {
  const group = getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("removeMember", { userId, createdBy: group.createdBy })) {
    throw new MembershipError("Only the group admin can remove people");
  }
  if (memberId === group.myMemberId) throw new MembershipError("You can't remove yourself");
  const member = getMembers(groupId, userId).find((m) => m.id === memberId && !m.left);
  if (!member) throw new MembershipError("That person isn't in this group");
  assertSettled(userId, groupId, memberId, member.name);

  const used = db
    .prepare(
      `SELECT 1 FROM expense_payers p JOIN expenses e ON e.id = p.expense_id WHERE e.group_id = ? AND p.person_id = ?
       UNION SELECT 1 FROM expense_shares s JOIN expenses e ON e.id = s.expense_id WHERE e.group_id = ? AND s.person_id = ?
       UNION SELECT 1 FROM settlements WHERE group_id = ? AND (from_id = ? OR to_id = ?)
       LIMIT 1`,
    )
    .get(groupId, memberId, groupId, memberId, groupId, memberId, memberId);
  if (used) db.prepare("UPDATE members SET left_at = datetime('now') WHERE id = ?").run(memberId);
  else db.prepare("DELETE FROM members WHERE id = ?").run(memberId);
}
