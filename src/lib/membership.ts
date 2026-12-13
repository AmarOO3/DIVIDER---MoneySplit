import { randomBytes } from "node:crypto";
import { db, one, type Queryable } from "./db";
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
export async function addPeopleToGroup(
  userId: string,
  groupId: number,
  friendMemberIds: number[],
  newNames: string[],
  c: Queryable = db,
) {
  const group = await getGroup(userId, groupId, c);
  if (!group) throw new MembershipError("Group not found");

  const [existing, known] = await Promise.all([getMembers(groupId, userId, c), getPeopleMap(userId, c)]);
  const taken = new Set(existing.filter((m) => !m.left).map(friendKey));
  const candidates = [
    ...friendMemberIds
      .map((id) => known.get(id))
      .filter((p) => p !== undefined)
      .map((p) => ({ name: p.name, userId: p.userId })),
    ...newNames.map(cleanName).filter(Boolean).map((name) => ({ name, userId: null })),
  ];

  for (const cand of candidates) {
    const key = friendKey(cand);
    if (taken.has(key)) continue;
    taken.add(key);
    // Someone who left before comes back as the same member (keeps their history).
    const previous = existing.find((m) => m.left && friendKey(m) === key);
    if (previous) await c.query("UPDATE members SET left_at = NULL WHERE id = $1", [previous.id]);
    else await c.query("INSERT INTO members (group_id, name, user_id) VALUES ($1, $2, $3)", [groupId, cand.name, cand.userId]);
  }
}

/** Creates a group with the user as admin and first member. Returns its id. */
export async function createGroupFor(
  userId: string,
  input: { name: string; emoji: string; friendMemberIds: number[]; newNames: string[] },
): Promise<number> {
  const name = input.name.trim();
  if (!name) throw new MembershipError("Give the group a name");
  if (name.length > 60) throw new MembershipError("That name is a bit long");
  const profile = await getProfile(userId);
  if (!profile) throw new MembershipError("Profile missing");

  return db.transaction(async (tx) => {
    const { id } = (await one<{ id: number }>(
      "INSERT INTO expense_groups (created_by, name, emoji) VALUES ($1, $2, $3) RETURNING id",
      [userId, name, (input.emoji || "🍕").slice(0, 8)],
      tx,
    ))!;
    await tx.query("INSERT INTO members (group_id, name, user_id) VALUES ($1, $2, $3)", [id, profile.name, userId]);
    await addPeopleToGroup(userId, id, input.friendMemberIds, input.newNames, tx);
    return id;
  });
}

/** Returns the group's invite token, creating one if needed. */
export async function getOrCreateInviteToken(userId: string, groupId: number, isGuest: boolean): Promise<string> {
  const group = await getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("invite", { userId, createdBy: group.createdBy, isGuest })) {
    throw new MembershipError("Sign in with Google to invite friends");
  }
  if (group.inviteToken) return group.inviteToken;
  await db.query("UPDATE expense_groups SET invite_token = $1 WHERE id = $2 AND invite_token IS NULL", [
    newToken(),
    groupId,
  ]);
  return (await getGroup(userId, groupId))!.inviteToken!;
}

/** Replaces the invite link; the old one stops working. Admin only. */
export async function resetInviteToken(userId: string, groupId: number, isGuest: boolean): Promise<string> {
  const group = await getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("resetInvite", { userId, createdBy: group.createdBy, isGuest })) {
    throw new MembershipError("Only the group admin can reset the link");
  }
  const token = newToken();
  await db.query("UPDATE expense_groups SET invite_token = $1 WHERE id = $2", [token, groupId]);
  return token;
}

/**
 * Joins a group through its invite link. `claimMemberId` is the placeholder the
 * user says is them ("That's me"); null joins as a new member.
 * Returns the group id. Joining twice is a no-op.
 */
export async function joinByInvite(userId: string, token: string, claimMemberId: number | null): Promise<number> {
  const preview = await getGroupByInvite(token);
  if (!preview) throw new MembershipError("This invite link has expired. Ask for a new one.");
  if (await getGroup(userId, preview.id)) return preview.id;
  const profile = await getProfile(userId);
  if (!profile) throw new MembershipError("Profile missing");

  await db.transaction(async (tx) => {
    const previous = await one<{ id: number }>(
      "SELECT id FROM members WHERE group_id = $1 AND user_id = $2",
      [preview.id, userId],
      tx,
    );
    if (previous) {
      // Left earlier and came back: same member, same history.
      await tx.query("UPDATE members SET left_at = NULL WHERE id = $1", [previous.id]);
    } else if (claimMemberId !== null) {
      const res = await tx.query(
        "UPDATE members SET user_id = $1 WHERE id = $2 AND group_id = $3 AND user_id IS NULL AND left_at IS NULL",
        [userId, claimMemberId, preview.id],
      );
      if (res.rowCount === 0) throw new MembershipError("Someone already joined as that person");
    } else {
      await tx.query("INSERT INTO members (group_id, name, user_id) VALUES ($1, $2, $3)", [
        preview.id,
        profile.name,
        userId,
      ]);
    }
    // Arriving through an invite counts as being set up.
    await tx.query("UPDATE profiles SET onboarded = true WHERE user_id = $1", [userId]);
  });
  return preview.id;
}

async function assertSettled(userId: string, groupId: number, memberId: number, who: string) {
  const ledger = (await getGroupLedger(userId, groupId))!;
  if ((ledger.net.get(memberId) ?? 0) !== 0) {
    throw new MembershipError(`${who} need${who === "You" ? "" : "s"} to settle up to ₹0 first`);
  }
}

/** Leaves a group. Not for the admin, and only once your balance there is ₹0. */
export async function leaveGroup(userId: string, groupId: number) {
  const group = await getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("leave", { userId, createdBy: group.createdBy })) {
    throw new MembershipError("You made this group, so you can delete it but not leave it");
  }
  await assertSettled(userId, groupId, group.myMemberId, "You");
  await db.query("UPDATE members SET left_at = now() WHERE id = $1", [group.myMemberId]);
}

/** Admin removes someone (only when their balance is ₹0). Unused placeholders are deleted outright. */
export async function removeMember(userId: string, groupId: number, memberId: number) {
  const group = await getGroup(userId, groupId);
  if (!group) throw new MembershipError("Group not found");
  if (!can("removeMember", { userId, createdBy: group.createdBy })) {
    throw new MembershipError("Only the group admin can remove people");
  }
  if (memberId === group.myMemberId) throw new MembershipError("You can't remove yourself");
  const member = (await getMembers(groupId, userId)).find((m) => m.id === memberId && !m.left);
  if (!member) throw new MembershipError("That person isn't in this group");
  await assertSettled(userId, groupId, memberId, member.name);

  const used = await one(
    `SELECT 1 FROM expense_payers WHERE person_id = $1
     UNION ALL SELECT 1 FROM expense_shares WHERE person_id = $1
     UNION ALL SELECT 1 FROM settlements WHERE from_id = $1 OR to_id = $1
     LIMIT 1`,
    [memberId],
  );
  if (used) await db.query("UPDATE members SET left_at = now() WHERE id = $1", [memberId]);
  else await db.query("DELETE FROM members WHERE id = $1", [memberId]);
}
