"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { cleanupExpiredDemos } from "@/lib/accounts";
import { seedDemo } from "@/lib/demo";
import { getGroup, getMembers, listGroups } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { computeShares, splitPersonIds, SplitError, type SplitInput } from "@/lib/splits";

// Every action re-checks the session and that each id sent from the browser
// belongs to the signed-in account. Never trust ids from the client.

export type ActionResult = { error: string } | undefined;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function refreshAll() {
  revalidatePath("/", "layout");
}

/** Keeps only person ids owned by this account. */
function ownPersonIds(ownerId: string, ids: number[]): number[] {
  const check = db.prepare("SELECT 1 FROM people WHERE id = ? AND owner_id = ?");
  return ids.filter((id) => Number.isInteger(id) && check.get(id, ownerId));
}

/** Finds this account's people by name (case-insensitive) or creates them. Returns their ids. */
function upsertPeople(ownerId: string, names: string[]): number[] {
  const find = db.prepare(
    "SELECT id FROM people WHERE owner_id = ? AND name = ? COLLATE NOCASE AND is_me = 0",
  );
  const insert = db.prepare("INSERT INTO people (owner_id, name) VALUES (?, ?)");
  return names
    .map((n) => n.trim().slice(0, 40))
    .filter(Boolean)
    .map((name) => {
      const row = find.get(ownerId, name) as { id: number } | undefined;
      return row ? row.id : Number(insert.run(ownerId, name).lastInsertRowid);
    });
}

// ---------------------------------------------------------------- groups

export async function createGroup(input: {
  name: string;
  emoji: string;
  memberIds: number[];
  newMemberNames: string[];
}): Promise<ActionResult> {
  const { userId, me } = await requireUser();
  const name = input.name.trim();
  if (!name) return { error: "Give the group a name" };
  if (name.length > 60) return { error: "That name is a bit long" };

  const groupId = db.transaction(() => {
    const id = Number(
      db
        .prepare("INSERT INTO expense_groups (owner_id, name, emoji) VALUES (?, ?, ?)")
        .run(userId, name, (input.emoji || "🍕").slice(0, 8)).lastInsertRowid,
    );
    const ids = new Set([
      me.id,
      ...ownPersonIds(userId, input.memberIds),
      ...upsertPeople(userId, input.newMemberNames),
    ]);
    const add = db.prepare("INSERT OR IGNORE INTO group_members (group_id, person_id) VALUES (?, ?)");
    ids.forEach((pid) => add.run(id, pid));
    return id;
  })();

  refreshAll();
  redirect(`/groups/${groupId}`);
}

export async function addMembers(input: {
  groupId: number;
  memberIds: number[];
  newMemberNames: string[];
}): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!getGroup(userId, input.groupId)) return { error: "Group not found" };
  db.transaction(() => {
    const ids = [...ownPersonIds(userId, input.memberIds), ...upsertPeople(userId, input.newMemberNames)];
    const add = db.prepare("INSERT OR IGNORE INTO group_members (group_id, person_id) VALUES (?, ?)");
    ids.forEach((pid) => add.run(input.groupId, pid));
  })();
  refreshAll();
}

export async function setSimplify(groupId: number, simplify: boolean): Promise<void> {
  const { userId } = await requireUser();
  db.prepare("UPDATE expense_groups SET simplify = ? WHERE id = ? AND owner_id = ?").run(
    simplify ? 1 : 0,
    groupId,
    userId,
  );
  refreshAll();
}

export async function deleteGroup(groupId: number): Promise<void> {
  const { userId } = await requireUser();
  db.prepare("DELETE FROM expense_groups WHERE id = ? AND owner_id = ?").run(groupId, userId);
  refreshAll();
  redirect("/groups");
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
  if (!getGroup(userId, input.groupId)) return { error: "Group not found" };

  const memberIds = new Set(getMembers(input.groupId).map((m) => m.id));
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

  db.transaction(() => {
    let id = input.id;
    const splitJson = JSON.stringify(input.split);
    if (id) {
      // The group_id check (group already verified as ours) stops editing another account's expense.
      const res = db
        .prepare(
          `UPDATE expenses SET description = ?, amount = ?, split_type = ?, split_input = ?, spent_on = ?
           WHERE id = ? AND group_id = ?`,
        )
        .run(description, input.amount, input.split.type, splitJson, input.date, id, input.groupId);
      if (res.changes === 0) throw new Error("Expense not found");
      db.prepare("DELETE FROM expense_payers WHERE expense_id = ?").run(id);
      db.prepare("DELETE FROM expense_shares WHERE expense_id = ?").run(id);
    } else {
      id = Number(
        db
          .prepare(
            `INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(input.groupId, description, input.amount, input.split.type, splitJson, input.date)
          .lastInsertRowid,
      );
    }
    db.prepare("INSERT INTO expense_payers (expense_id, person_id, amount) VALUES (?, ?, ?)").run(
      id,
      input.payerId,
      input.amount,
    );
    const addShare = db.prepare(
      "INSERT INTO expense_shares (expense_id, person_id, amount) VALUES (?, ?, ?)",
    );
    shares.forEach((s) => addShare.run(id, s.personId, s.amount));
  })();

  refreshAll();
  redirect(`/groups/${input.groupId}`);
}

export async function deleteExpense(id: number, groupId: number): Promise<void> {
  const { userId } = await requireUser();
  if (getGroup(userId, groupId)) {
    db.prepare("DELETE FROM expenses WHERE id = ? AND group_id = ?").run(id, groupId);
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
  if (!getGroup(userId, input.groupId)) return { error: "Group not found" };
  const memberIds = new Set(getMembers(input.groupId).map((m) => m.id));
  if (!memberIds.has(input.fromId) || !memberIds.has(input.toId)) {
    return { error: "Both people must be in this group" };
  }

  db.prepare(
    "INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on) VALUES (?, ?, ?, ?, ?)",
  ).run(input.groupId, input.fromId, input.toId, input.amount, input.date);

  refreshAll();
  redirect(`/groups/${input.groupId}`);
}

export async function deleteSettlement(id: number): Promise<void> {
  const { userId } = await requireUser();
  db.prepare(
    `DELETE FROM settlements WHERE id = ?
     AND group_id IN (SELECT id FROM expense_groups WHERE owner_id = ?)`,
  ).run(id, userId);
  refreshAll();
}

// ---------------------------------------------------------------- profile

export async function renameMe(name: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return { error: "Name can't be empty" };
  db.prepare("UPDATE people SET name = ? WHERE owner_id = ? AND is_me = 1").run(trimmed, userId);
  refreshAll();
}

/** Finishes first-time setup, then goes to `next` (home, or the new-group form). */
export async function completeSetup(input: { name: string; next: string }): Promise<ActionResult> {
  const { userId } = await requireUser();
  const name = input.name.trim().slice(0, 40);
  if (!name) return { error: "Tell us what to call you" };
  db.prepare("UPDATE people SET name = ?, onboarded = 1 WHERE owner_id = ? AND is_me = 1").run(
    name,
    userId,
  );
  refreshAll();
  // Only allow in-app destinations.
  redirect(input.next.startsWith("/groups/new") ? input.next : "/");
}

// ------------------------------------------------------------------ demo

/** Called right after a guest signs in anonymously: fills their account with demo data. */
export async function startDemo(): Promise<void> {
  const { userId, isGuest } = await requireUser();
  cleanupExpiredDemos();
  if (isGuest && listGroups(userId).length === 0) seedDemo(userId);
  refreshAll();
  redirect("/");
}
