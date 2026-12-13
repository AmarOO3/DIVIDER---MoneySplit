"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getGroup, getMe, getMembers } from "@/lib/queries";
import { computeShares, splitPersonIds, SplitError, type SplitInput } from "@/lib/splits";

export type ActionResult = { error: string } | undefined;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function refreshAll() {
  revalidatePath("/", "layout");
}

/** Finds people by name (case-insensitive) or creates them. Returns their ids. */
function upsertPeople(names: string[]): number[] {
  const find = db.prepare("SELECT id FROM people WHERE name = ? COLLATE NOCASE AND is_me = 0");
  const insert = db.prepare("INSERT INTO people (name) VALUES (?)");
  return names
    .map((n) => n.trim())
    .filter(Boolean)
    .map((name) => {
      const row = find.get(name) as { id: number } | undefined;
      return row ? row.id : Number(insert.run(name).lastInsertRowid);
    });
}

// ---------------------------------------------------------------- groups

export async function createGroup(input: {
  name: string;
  emoji: string;
  memberIds: number[];
  newMemberNames: string[];
}): Promise<ActionResult> {
  const name = input.name.trim();
  if (!name) return { error: "Give the group a name" };
  if (name.length > 60) return { error: "That name is a bit long" };

  const me = getMe();
  const groupId = db.transaction(() => {
    const id = Number(
      db
        .prepare("INSERT INTO expense_groups (name, emoji) VALUES (?, ?)")
        .run(name, input.emoji || "🍕").lastInsertRowid,
    );
    const ids = new Set([me.id, ...input.memberIds, ...upsertPeople(input.newMemberNames)]);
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
  if (!getGroup(input.groupId)) return { error: "Group not found" };
  db.transaction(() => {
    const ids = [...input.memberIds, ...upsertPeople(input.newMemberNames)];
    const add = db.prepare("INSERT OR IGNORE INTO group_members (group_id, person_id) VALUES (?, ?)");
    ids.forEach((pid) => add.run(input.groupId, pid));
  })();
  refreshAll();
}

export async function setSimplify(groupId: number, simplify: boolean): Promise<void> {
  db.prepare("UPDATE expense_groups SET simplify = ? WHERE id = ?").run(simplify ? 1 : 0, groupId);
  refreshAll();
}

export async function deleteGroup(groupId: number): Promise<void> {
  db.prepare("DELETE FROM expense_groups WHERE id = ?").run(groupId);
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
  const description = input.description.trim();
  if (!description) return { error: "What was this for?" };
  if (!isDate(input.date)) return { error: "Pick a valid date" };
  if (!getGroup(input.groupId)) return { error: "Group not found" };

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
  db.prepare("DELETE FROM expenses WHERE id = ?").run(id);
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
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    return { error: "Enter an amount greater than ₹0" };
  }
  if (input.fromId === input.toId) return { error: "Pick two different people" };
  if (!isDate(input.date)) return { error: "Pick a valid date" };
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
  db.prepare("DELETE FROM settlements WHERE id = ?").run(id);
  refreshAll();
}

// ---------------------------------------------------------------- profile

export async function renameMe(name: string): Promise<ActionResult> {
  const trimmed = name.trim();
  if (!trimmed) return { error: "Name can't be empty" };
  db.prepare("UPDATE people SET name = ? WHERE is_me = 1").run(trimmed);
  refreshAll();
}
