"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, one } from "@/lib/db";
import { cleanupExpiredDemos } from "@/lib/accounts";
import { seedDemo } from "@/lib/demo";
import {
  addPeopleToGroup,
  createGroupFor,
  getOrCreateInviteToken,
  joinByInvite,
  leaveGroup as leave,
  MembershipError,
  removeMember as remove,
  resetInviteToken,
} from "@/lib/membership";
import { can } from "@/lib/permissions";
import { getExpense, getGroup, getMembers, listGroups } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { computeShares, splitPersonIds, SplitError, type SplitInput } from "@/lib/splits";

// Every action re-checks the session, that the user is in the group, and what
// their role allows (lib/permissions.ts). Never trust ids from the client.

export type ActionResult = { error: string } | undefined;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function refreshAll() {
  revalidatePath("/", "layout");
}

/** Runs a membership rule; turns its error into a message for the form. */
async function attempt(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof MembershipError) return { error: e.message };
    throw e;
  }
}

// ---------------------------------------------------------------- groups

export async function createGroup(input: {
  name: string;
  emoji: string;
  memberIds: number[];
  newMemberNames: string[];
}): Promise<ActionResult> {
  const { userId } = await requireUser();
  let groupId = 0;
  const res = await attempt(async () => {
    groupId = await createGroupFor(userId, {
      name: input.name,
      emoji: input.emoji,
      friendMemberIds: input.memberIds,
      newNames: input.newMemberNames,
    });
  });
  if (res) return res;
  refreshAll();
  redirect(`/groups/${groupId}`);
}

export async function addMembers(input: {
  groupId: number;
  memberIds: number[];
  newMemberNames: string[];
}): Promise<ActionResult> {
  const { userId } = await requireUser();
  const res = await attempt(() => addPeopleToGroup(userId, input.groupId, input.memberIds, input.newMemberNames));
  refreshAll();
  return res;
}

export async function setSimplify(groupId: number, simplify: boolean): Promise<void> {
  const { userId } = await requireUser();
  const group = await getGroup(userId, groupId);
  if (group && can("toggleSimplify", { userId, createdBy: group.createdBy })) {
    await db.query("UPDATE expense_groups SET simplify = $1 WHERE id = $2", [simplify, groupId]);
  }
  refreshAll();
}

export async function deleteGroup(groupId: number): Promise<void> {
  const { userId } = await requireUser();
  const group = await getGroup(userId, groupId);
  if (group && can("deleteGroup", { userId, createdBy: group.createdBy })) {
    await db.query("DELETE FROM expense_groups WHERE id = $1", [groupId]);
  }
  refreshAll();
  redirect("/groups");
}

// --------------------------------------------------------------- sharing

/** The group's invite token (created on first use). The browser builds the link from it. */
export async function getInviteToken(groupId: number): Promise<{ token?: string; error?: string }> {
  const { userId, isGuest } = await requireUser();
  try {
    const token = await getOrCreateInviteToken(userId, groupId, isGuest);
    refreshAll();
    return { token };
  } catch (e) {
    if (e instanceof MembershipError) return { error: e.message };
    throw e;
  }
}

export async function resetInvite(groupId: number): Promise<{ token?: string; error?: string }> {
  const { userId, isGuest } = await requireUser();
  try {
    const token = await resetInviteToken(userId, groupId, isGuest);
    refreshAll();
    return { token };
  } catch (e) {
    if (e instanceof MembershipError) return { error: e.message };
    throw e;
  }
}

export async function joinGroup(token: string, claimMemberId: number | null): Promise<ActionResult> {
  const { userId, isGuest } = await requireUser();
  if (isGuest) return { error: "Sign in with Google to join a group" };
  let groupId = 0;
  const res = await attempt(async () => {
    groupId = await joinByInvite(userId, token, claimMemberId);
  });
  if (res) return res;
  refreshAll();
  redirect(`/groups/${groupId}`);
}

export async function leaveGroup(groupId: number): Promise<ActionResult> {
  const { userId } = await requireUser();
  const res = await attempt(() => leave(userId, groupId));
  if (res) return res;
  refreshAll();
  redirect("/groups");
}

export async function removeMember(groupId: number, memberId: number): Promise<ActionResult> {
  const { userId } = await requireUser();
  const res = await attempt(() => remove(userId, groupId, memberId));
  refreshAll();
  return res;
}

// -------------------------------------------------------------- expenses

export async function saveExpense(input: {
  id?: number;
  groupId: number;
  description: string;
  amount: number; // paise
  payerId: number;
  split: SplitInput;
  date: string;
}): Promise<ActionResult> {
  const { userId } = await requireUser();
  const description = input.description.trim().slice(0, 80);
  if (!description) return { error: "What was this for?" };
  if (!isDate(input.date)) return { error: "Pick a valid date" };
  const group = await getGroup(userId, input.groupId);
  if (!group) return { error: "Group not found" };

  if (input.id) {
    const existing = await getExpense(userId, input.id);
    if (!existing || existing.groupId !== group.id) return { error: "Expense not found" };
    if (!can("editEntry", { userId, createdBy: group.createdBy, entryCreatedBy: existing.createdBy })) {
      return { error: "Only the person who added this, or the group admin, can change it" };
    }
  }

  // Past members stay valid on old expenses (their history is kept).
  const memberIds = new Set((await getMembers(group.id, userId)).map((m) => m.id));
  if (!memberIds.has(input.payerId)) return { error: "The payer must be in this group" };
  if (splitPersonIds(input.split).some((id) => !memberIds.has(id))) {
    return { error: "Everyone in the split must be in this group" };
  }

  let shares;
  try {
    shares = computeShares(input.amount, input.split, input.payerId);
  } catch (e) {
    if (e instanceof SplitError) return { error: e.message };
    throw e;
  }

  await db.transaction(async (tx) => {
    let id = input.id;
    const splitJson = JSON.stringify(input.split);
    if (id) {
      await tx.query(
        `UPDATE expenses SET description = $1, amount = $2, split_type = $3, split_input = $4, spent_on = $5
         WHERE id = $6 AND group_id = $7`,
        [description, input.amount, input.split.type, splitJson, input.date, id, group.id],
      );
      await tx.query("DELETE FROM expense_payers WHERE expense_id = $1", [id]);
      await tx.query("DELETE FROM expense_shares WHERE expense_id = $1", [id]);
    } else {
      id = (await one<{ id: number }>(
        `INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [group.id, description, input.amount, input.split.type, splitJson, input.date, userId],
        tx,
      ))!.id;
    }
    await tx.query("INSERT INTO expense_payers (expense_id, person_id, amount) VALUES ($1, $2, $3)", [
      id,
      input.payerId,
      input.amount,
    ]);
    for (const s of shares) {
      await tx.query("INSERT INTO expense_shares (expense_id, person_id, amount) VALUES ($1, $2, $3)", [
        id,
        s.personId,
        s.amount,
      ]);
    }
  });

  refreshAll();
  redirect(`/groups/${group.id}`);
}

export async function deleteExpense(id: number, groupId: number): Promise<void> {
  const { userId } = await requireUser();
  const [group, expense] = await Promise.all([getGroup(userId, groupId), getExpense(userId, id)]);
  if (
    group &&
    expense?.groupId === group.id &&
    can("deleteEntry", { userId, createdBy: group.createdBy, entryCreatedBy: expense.createdBy })
  ) {
    await db.query("DELETE FROM expenses WHERE id = $1", [id]);
  }
  refreshAll();
  redirect(`/groups/${groupId}`);
}

// ----------------------------------------------------------- settlements

export async function recordSettlement(input: {
  groupId: number;
  fromId: number;
  toId: number;
  amount: number; // paise
  date: string;
}): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    return { error: "Enter an amount greater than ₹0" };
  }
  if (input.fromId === input.toId) return { error: "Pick two different people" };
  if (!isDate(input.date)) return { error: "Pick a valid date" };
  const group = await getGroup(userId, input.groupId);
  if (!group) return { error: "Group not found" };
  const memberIds = new Set((await getMembers(group.id, userId)).map((m) => m.id));
  if (!memberIds.has(input.fromId) || !memberIds.has(input.toId)) {
    return { error: "Both people must be in this group" };
  }

  await db.query(
    "INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on, created_by) VALUES ($1, $2, $3, $4, $5, $6)",
    [group.id, input.fromId, input.toId, input.amount, input.date, userId],
  );

  refreshAll();
  redirect(`/groups/${group.id}`);
}

export async function deleteSettlement(id: number): Promise<void> {
  const { userId } = await requireUser();
  const row = Number.isInteger(id)
    ? await one<{ group_id: number; created_by: string | null }>(
        "SELECT group_id, created_by FROM settlements WHERE id = $1",
        [id],
      )
    : null;
  const group = row ? await getGroup(userId, row.group_id) : null;
  if (
    row &&
    group &&
    can("deleteEntry", { userId, createdBy: group.createdBy, entryCreatedBy: row.created_by })
  ) {
    await db.query("DELETE FROM settlements WHERE id = $1", [id]);
  }
  refreshAll();
}

// ---------------------------------------------------------------- profile

export async function renameMe(name: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return { error: "Name can't be empty" };
  await db.query("UPDATE profiles SET name = $1 WHERE user_id = $2", [trimmed, userId]);
  refreshAll();
}

/** Finishes first-time setup, then goes to `next` (home, or the new-group form). */
export async function completeSetup(input: { name: string; next: string }): Promise<ActionResult> {
  const { userId } = await requireUser();
  const name = input.name.trim().slice(0, 40);
  if (!name) return { error: "Tell us what to call you" };
  await db.query("UPDATE profiles SET name = $1, onboarded = true WHERE user_id = $2", [name, userId]);
  refreshAll();
  // Only allow in-app destinations.
  redirect(input.next.startsWith("/groups/new") ? input.next : "/");
}

// ------------------------------------------------------------------ demo

/** Called right after a guest signs in anonymously: fills their account with demo data. */
export async function startDemo(): Promise<void> {
  const { userId, isGuest } = await requireUser();
  await cleanupExpiredDemos();
  if (isGuest && (await listGroups(userId)).length === 0) await seedDemo(userId);
  refreshAll();
  redirect("/");
}
