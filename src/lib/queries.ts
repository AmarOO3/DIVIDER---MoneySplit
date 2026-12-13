import { db } from "./db";
import {
  netBalances,
  pairwiseDebts,
  simplifyDebts,
  type Debt,
  type LedgerExpense,
} from "./balances";
import type { Share, SplitInput, SplitType } from "./splits";

export type Person = { id: number; name: string; isMe: boolean; imageUrl: string | null };
export type Me = Person & { onboarded: boolean };
export type Group = { id: number; name: string; emoji: string; simplify: boolean };

export type ExpenseRow = {
  kind: "expense";
  id: number;
  groupId: number;
  description: string;
  amount: number;
  splitType: SplitType;
  splitInput: SplitInput;
  date: string;
  createdAt: string;
  payers: Share[];
  shares: Share[];
};

export type SettlementRow = {
  kind: "settlement";
  id: number;
  groupId: number;
  fromId: number;
  toId: number;
  amount: number;
  date: string;
  createdAt: string;
};

type PersonDb = { id: number; name: string; is_me: number; image_url: string | null; onboarded: number };
const toPerson = (r: PersonDb): Person => ({
  id: r.id,
  name: r.name,
  isMe: r.is_me === 1,
  imageUrl: r.image_url,
});

type GroupDb = { id: number; name: string; emoji: string; simplify: number };
const toGroup = (r: GroupDb): Group => ({
  id: r.id,
  name: r.name,
  emoji: r.emoji,
  simplify: r.simplify === 1,
});

// Every read below is scoped to one account (ownerId = Better Auth user id).

export function getMe(ownerId: string): Me | null {
  const row = db.prepare("SELECT * FROM people WHERE owner_id = ? AND is_me = 1").get(ownerId) as
    | PersonDb
    | undefined;
  return row ? { ...toPerson(row), onboarded: row.onboarded === 1 } : null;
}

/** Returns the account's own "me" row, creating it on first sign-in. */
export function ensureMe(ownerId: string, name: string, imageUrl: string | null): Me {
  const existing = getMe(ownerId);
  if (existing) return existing;
  db.prepare("INSERT OR IGNORE INTO people (owner_id, name, is_me, image_url) VALUES (?, ?, 1, ?)").run(
    ownerId,
    name.trim() || "You",
    imageUrl,
  );
  return getMe(ownerId)!;
}

export function listPeople(ownerId: string): Person[] {
  return (
    db
      .prepare("SELECT * FROM people WHERE owner_id = ? ORDER BY is_me DESC, name COLLATE NOCASE")
      .all(ownerId) as PersonDb[]
  ).map(toPerson);
}

export function listGroups(ownerId: string): Group[] {
  return (
    db
      .prepare("SELECT * FROM expense_groups WHERE owner_id = ? ORDER BY created_at DESC, id DESC")
      .all(ownerId) as GroupDb[]
  ).map(toGroup);
}

export function getGroup(ownerId: string, id: number): Group | null {
  const row = db
    .prepare("SELECT * FROM expense_groups WHERE id = ? AND owner_id = ?")
    .get(id, ownerId) as GroupDb | undefined;
  return row ? toGroup(row) : null;
}

/** Members of a group. Callers must have checked the group belongs to the account. */
export function getMembers(groupId: number): Person[] {
  return (
    db
      .prepare(
        `SELECT p.* FROM people p JOIN group_members gm ON gm.person_id = p.id
         WHERE gm.group_id = ? ORDER BY p.is_me DESC, p.name COLLATE NOCASE`,
      )
      .all(groupId) as PersonDb[]
  ).map(toPerson);
}

type ExpenseDb = {
  id: number;
  group_id: number;
  description: string;
  amount: number;
  split_type: SplitType;
  split_input: string;
  spent_on: string;
  created_at: string;
};

function hydrateExpenses(rows: ExpenseDb[]): ExpenseRow[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => "?").join(",");
  const lines = (table: string) =>
    db
      .prepare(`SELECT expense_id, person_id, amount FROM ${table} WHERE expense_id IN (${marks})`)
      .all(...ids) as { expense_id: number; person_id: number; amount: number }[];

  const group = (list: ReturnType<typeof lines>) => {
    const m = new Map<number, Share[]>();
    for (const l of list) {
      if (!m.has(l.expense_id)) m.set(l.expense_id, []);
      m.get(l.expense_id)!.push({ personId: l.person_id, amount: l.amount });
    }
    return m;
  };
  const payers = group(lines("expense_payers"));
  const shares = group(lines("expense_shares"));

  return rows.map((r) => ({
    kind: "expense",
    id: r.id,
    groupId: r.group_id,
    description: r.description,
    amount: r.amount,
    splitType: r.split_type,
    splitInput: JSON.parse(r.split_input) as SplitInput,
    date: r.spent_on,
    createdAt: r.created_at,
    payers: payers.get(r.id) ?? [],
    shares: shares.get(r.id) ?? [],
  }));
}

export function getExpense(ownerId: string, id: number): ExpenseRow | null {
  const row = db
    .prepare(
      `SELECT e.* FROM expenses e JOIN expense_groups g ON g.id = e.group_id
       WHERE e.id = ? AND g.owner_id = ?`,
    )
    .get(id, ownerId) as ExpenseDb | undefined;
  return row ? hydrateExpenses([row])[0] : null;
}

function groupExpenses(groupId: number): ExpenseRow[] {
  return hydrateExpenses(
    db
      .prepare("SELECT * FROM expenses WHERE group_id = ? ORDER BY spent_on DESC, created_at DESC, id DESC")
      .all(groupId) as ExpenseDb[],
  );
}

function groupSettlements(groupId: number): SettlementRow[] {
  return (
    db
      .prepare("SELECT * FROM settlements WHERE group_id = ? ORDER BY paid_on DESC, created_at DESC, id DESC")
      .all(groupId) as {
      id: number;
      group_id: number;
      from_id: number;
      to_id: number;
      amount: number;
      paid_on: string;
      created_at: string;
    }[]
  ).map((r) => ({
    kind: "settlement",
    id: r.id,
    groupId: r.group_id,
    fromId: r.from_id,
    toId: r.to_id,
    amount: r.amount,
    date: r.paid_on,
    createdAt: r.created_at,
  }));
}

export type GroupLedger = {
  group: Group;
  members: Person[];
  expenses: ExpenseRow[];
  settlements: SettlementRow[];
  net: Map<number, number>;
  debts: Debt[];
  totalSpent: number;
};

export function getGroupLedger(ownerId: string, groupId: number): GroupLedger | null {
  const group = getGroup(ownerId, groupId);
  if (!group) return null;
  const expenses = groupExpenses(groupId);
  const settlements = groupSettlements(groupId);
  const ledger: LedgerExpense[] = expenses;
  const net = netBalances(ledger, settlements);
  const debts = group.simplify ? simplifyDebts(net) : pairwiseDebts(ledger, settlements);
  return {
    group,
    members: getMembers(groupId),
    expenses,
    settlements,
    net,
    debts,
    totalSpent: expenses.reduce((a, e) => a + e.amount, 0),
  };
}

export type GroupSummary = Group & { members: Person[]; myNet: number; expenseCount: number };

export function getGroupSummaries(ownerId: string): GroupSummary[] {
  const me = getMe(ownerId);
  return listGroups(ownerId).map((g) => {
    const ledger = getGroupLedger(ownerId, g.id)!;
    return {
      ...g,
      members: ledger.members,
      myNet: me ? ledger.net.get(me.id) ?? 0 : 0,
      expenseCount: ledger.expenses.length,
    };
  });
}

export type FriendBalance = {
  person: Person;
  /** Positive: they owe you. Negative: you owe them. */
  net: number;
  byGroup: { group: Group; net: number }[];
};

/**
 * Your balance with each person, summed from the debts shown in each group
 * (simplified or not, following that group's setting).
 */
export function getFriendBalances(ownerId: string): FriendBalance[] {
  const me = getMe(ownerId);
  if (!me) return [];
  const others = listPeople(ownerId).filter((p) => !p.isMe);
  const map = new Map<number, FriendBalance>(
    others.map((p) => [p.id, { person: p, net: 0, byGroup: [] }]),
  );

  for (const g of listGroups(ownerId)) {
    const ledger = getGroupLedger(ownerId, g.id)!;
    const perPerson = new Map<number, number>();
    for (const d of ledger.debts) {
      if (d.toId === me.id) perPerson.set(d.fromId, (perPerson.get(d.fromId) ?? 0) + d.amount);
      if (d.fromId === me.id) perPerson.set(d.toId, (perPerson.get(d.toId) ?? 0) - d.amount);
    }
    for (const [pid, net] of perPerson) {
      const fb = map.get(pid);
      if (!fb || net === 0) continue;
      fb.net += net;
      fb.byGroup.push({ group: g, net });
    }
  }
  return [...map.values()].sort(
    (a, b) => Math.abs(b.net) - Math.abs(a.net) || a.person.name.localeCompare(b.person.name),
  );
}

export function getOverview(ownerId: string) {
  const friends = getFriendBalances(ownerId);
  const owedToMe = friends.filter((f) => f.net > 0).reduce((a, f) => a + f.net, 0);
  const iOwe = friends.filter((f) => f.net < 0).reduce((a, f) => a - f.net, 0);
  return { owedToMe, iOwe, net: owedToMe - iOwe, friends };
}

export type ActivityItem = (ExpenseRow | SettlementRow) & { groupName: string; groupEmoji: string };

export function getRecentActivity(ownerId: string, limit = 8): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const g of listGroups(ownerId)) {
    const extra = { groupName: g.name, groupEmoji: g.emoji };
    groupExpenses(g.id).forEach((e) => items.push({ ...e, ...extra }));
    groupSettlements(g.id).forEach((s) => items.push({ ...s, ...extra }));
  }
  return sortActivity(items).slice(0, limit);
}

export function sortActivity<T extends { date: string; createdAt: string }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
}
