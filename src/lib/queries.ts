import { db } from "./db";
import {
  netBalances,
  pairwiseDebts,
  simplifyDebts,
  type Debt,
  type LedgerExpense,
} from "./balances";
import type { Share, SplitInput, SplitType } from "./splits";

// Access rule for everything below: you can see a group if and only if you have
// an active (not left) member row in it that is linked to your account.

export type Profile = {
  userId: string;
  name: string;
  imageUrl: string | null;
  onboarded: boolean;
  /** Stable number for picking your avatar colour. */
  avatarId: number;
};

/** A person inside one group, as seen by the viewer. `id` is the member id. */
export type Person = {
  id: number;
  name: string;
  isMe: boolean;
  imageUrl: string | null;
  userId: string | null;
  left: boolean;
};

export type Group = {
  id: number;
  name: string;
  emoji: string;
  simplify: boolean;
  createdBy: string;
  inviteToken: string | null;
};

/** A group the viewer belongs to. */
export type GroupAccess = Group & { myMemberId: number; isAdmin: boolean };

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
  createdBy: string | null;
  createdByName: string | null;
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
  createdBy: string | null;
  createdByName: string | null;
};

// ---------------------------------------------------------------- profiles

const avatarIdFor = (userId: string) =>
  [...userId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100_000, 7);

type ProfileDb = { user_id: string; name: string; image_url: string | null; onboarded: number };
const toProfile = (r: ProfileDb): Profile => ({
  userId: r.user_id,
  name: r.name,
  imageUrl: r.image_url,
  onboarded: r.onboarded === 1,
  avatarId: avatarIdFor(r.user_id),
});

export function getProfile(userId: string): Profile | null {
  const row = db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId) as ProfileDb | undefined;
  return row ? toProfile(row) : null;
}

/** Returns the account's profile, creating it on first sign-in and keeping the photo fresh. */
export function ensureProfile(userId: string, name: string, imageUrl: string | null): Profile {
  const existing = getProfile(userId);
  if (existing) {
    if (imageUrl && existing.imageUrl !== imageUrl) {
      db.prepare("UPDATE profiles SET image_url = ? WHERE user_id = ?").run(imageUrl, userId);
      return { ...existing, imageUrl };
    }
    return existing;
  }
  db.prepare("INSERT OR IGNORE INTO profiles (user_id, name, image_url) VALUES (?, ?, ?)").run(
    userId,
    name.trim().slice(0, 40) || "You",
    imageUrl,
  );
  return getProfile(userId)!;
}

// ------------------------------------------------------------------ groups

type GroupDb = {
  id: number;
  name: string;
  emoji: string;
  simplify: number;
  created_by: string;
  invite_token: string | null;
  my_member_id: number;
};

const toGroupAccess = (r: GroupDb, userId: string): GroupAccess => ({
  id: r.id,
  name: r.name,
  emoji: r.emoji,
  simplify: r.simplify === 1,
  createdBy: r.created_by,
  inviteToken: r.invite_token,
  myMemberId: r.my_member_id,
  isAdmin: r.created_by === userId,
});

const GROUP_FOR_USER = `
  SELECT g.*, m.id AS my_member_id
  FROM expense_groups g JOIN members m ON m.group_id = g.id
  WHERE m.user_id = ? AND m.left_at IS NULL`;

export function listGroups(userId: string): GroupAccess[] {
  return (
    db.prepare(`${GROUP_FOR_USER} ORDER BY g.created_at DESC, g.id DESC`).all(userId) as GroupDb[]
  ).map((r) => toGroupAccess(r, userId));
}

/** The group, if the user is an active member of it. */
export function getGroup(userId: string, id: number): GroupAccess | null {
  const row = db.prepare(`${GROUP_FOR_USER} AND g.id = ?`).get(userId, id) as GroupDb | undefined;
  return row ? toGroupAccess(row, userId) : null;
}

/** Public preview of a group for the join screen (no balances). */
export function getGroupByInvite(token: string): (Group & { members: Person[] }) | null {
  if (!token) return null;
  const row = db.prepare("SELECT * FROM expense_groups WHERE invite_token = ?").get(token) as
    | Omit<GroupDb, "my_member_id">
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    simplify: row.simplify === 1,
    createdBy: row.created_by,
    inviteToken: row.invite_token,
    members: getMembers(row.id, "").filter((m) => !m.left),
  };
}

type MemberDb = { id: number; name: string; user_id: string | null; left_at: string | null; image_url: string | null };
const toPerson = (r: MemberDb, viewerId: string): Person => ({
  id: r.id,
  name: r.name,
  isMe: r.user_id !== null && r.user_id === viewerId,
  imageUrl: r.image_url,
  userId: r.user_id,
  left: r.left_at !== null,
});

const MEMBER_SELECT = `
  SELECT m.id, COALESCE(p.name, m.name) AS name, m.user_id, m.left_at, p.image_url, m.group_id
  FROM members m LEFT JOIN profiles p ON p.user_id = m.user_id`;

/**
 * Everyone in a group, including people who left (their history stays).
 * Callers must have checked the viewer can see the group.
 */
export function getMembers(groupId: number, viewerId: string): Person[] {
  return (
    db
      .prepare(
        `${MEMBER_SELECT} WHERE m.group_id = ?
         ORDER BY COALESCE(m.user_id = ?, 0) DESC, m.left_at IS NOT NULL, name COLLATE NOCASE`,
      )
      .all(groupId, viewerId) as MemberDb[]
  ).map((r) => toPerson(r, viewerId));
}

/** Every member of every group the user is in, keyed by member id (for activity feeds). */
export function getPeopleMap(userId: string): Map<number, Person> {
  const rows = db
    .prepare(
      `${MEMBER_SELECT} WHERE m.group_id IN
         (SELECT group_id FROM members WHERE user_id = ? AND left_at IS NULL)`,
    )
    .all(userId) as MemberDb[];
  return new Map(rows.map((r) => [r.id, toPerson(r, userId)]));
}

/** Same person across groups: linked accounts by user id, placeholders by name. */
export const friendKey = (p: { userId: string | null; name: string }) =>
  p.userId ? `u:${p.userId}` : `n:${p.name.trim().toLowerCase()}`;

/**
 * People the user already shares a group with, one entry each, for "add people"
 * pickers. `id` is one of that person's member rows (used to copy them over).
 */
export function listFriends(userId: string, excludeGroupId?: number): { id: number; name: string }[] {
  const exclude = new Set(
    excludeGroupId ? getMembers(excludeGroupId, userId).filter((m) => !m.left).map(friendKey) : [],
  );
  const seen = new Map<string, { id: number; name: string }>();
  for (const p of getPeopleMap(userId).values()) {
    if (p.isMe || p.left) continue;
    const key = friendKey(p);
    if (!exclude.has(key) && !seen.has(key)) seen.set(key, { id: p.id, name: p.name });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- expenses

type ExpenseDb = {
  id: number;
  group_id: number;
  description: string;
  amount: number;
  split_type: SplitType;
  split_input: string;
  spent_on: string;
  created_at: string;
  created_by: string | null;
  created_by_name: string | null;
};

const EXPENSE_SELECT = `
  SELECT e.*, p.name AS created_by_name
  FROM expenses e LEFT JOIN profiles p ON p.user_id = e.created_by`;

function hydrateExpenses(rows: ExpenseDb[]): ExpenseRow[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => "?").join(",");
  const lines = (table: string) =>
    db
      .prepare(`SELECT expense_id, person_id, amount FROM ${table} WHERE expense_id IN (${marks})`)
      .all(...ids) as { expense_id: number; person_id: number; amount: number }[];

  const byExpense = (list: ReturnType<typeof lines>) => {
    const m = new Map<number, Share[]>();
    for (const l of list) {
      if (!m.has(l.expense_id)) m.set(l.expense_id, []);
      m.get(l.expense_id)!.push({ personId: l.person_id, amount: l.amount });
    }
    return m;
  };
  const payers = byExpense(lines("expense_payers"));
  const shares = byExpense(lines("expense_shares"));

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
    createdBy: r.created_by,
    createdByName: r.created_by_name,
    payers: payers.get(r.id) ?? [],
    shares: shares.get(r.id) ?? [],
  }));
}

/** An expense, if the user is in its group. */
export function getExpense(userId: string, id: number): ExpenseRow | null {
  const row = db
    .prepare(
      `${EXPENSE_SELECT}
       WHERE e.id = ? AND EXISTS (SELECT 1 FROM members m
         WHERE m.group_id = e.group_id AND m.user_id = ? AND m.left_at IS NULL)`,
    )
    .get(id, userId) as ExpenseDb | undefined;
  return row ? hydrateExpenses([row])[0] : null;
}

function groupExpenses(groupId: number): ExpenseRow[] {
  return hydrateExpenses(
    db
      .prepare(`${EXPENSE_SELECT} WHERE e.group_id = ? ORDER BY e.spent_on DESC, e.created_at DESC, e.id DESC`)
      .all(groupId) as ExpenseDb[],
  );
}

function groupSettlements(groupId: number): SettlementRow[] {
  return (
    db
      .prepare(
        `SELECT s.*, p.name AS created_by_name
         FROM settlements s LEFT JOIN profiles p ON p.user_id = s.created_by
         WHERE s.group_id = ? ORDER BY s.paid_on DESC, s.created_at DESC, s.id DESC`,
      )
      .all(groupId) as {
      id: number;
      group_id: number;
      from_id: number;
      to_id: number;
      amount: number;
      paid_on: string;
      created_at: string;
      created_by: string | null;
      created_by_name: string | null;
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
    createdBy: r.created_by,
    createdByName: r.created_by_name,
  }));
}

// ----------------------------------------------------------------- ledgers

export type GroupLedger = {
  group: GroupAccess;
  /** Everyone, including people who left. */
  members: Person[];
  /** People still in the group (for pickers). */
  activeMembers: Person[];
  expenses: ExpenseRow[];
  settlements: SettlementRow[];
  net: Map<number, number>;
  debts: Debt[];
  totalSpent: number;
};

export function getGroupLedger(userId: string, groupId: number): GroupLedger | null {
  const group = getGroup(userId, groupId);
  if (!group) return null;
  const expenses = groupExpenses(groupId);
  const settlements = groupSettlements(groupId);
  const ledger: LedgerExpense[] = expenses;
  const net = netBalances(ledger, settlements);
  const debts = group.simplify ? simplifyDebts(net) : pairwiseDebts(ledger, settlements);
  const members = getMembers(groupId, userId);
  return {
    group,
    members,
    activeMembers: members.filter((m) => !m.left),
    expenses,
    settlements,
    net,
    debts,
    totalSpent: expenses.reduce((a, e) => a + e.amount, 0),
  };
}

export type GroupSummary = GroupAccess & { members: Person[]; myNet: number; expenseCount: number };

export function getGroupSummaries(userId: string): GroupSummary[] {
  return listGroups(userId).map((g) => {
    const ledger = getGroupLedger(userId, g.id)!;
    return {
      ...g,
      members: ledger.activeMembers,
      myNet: ledger.net.get(g.myMemberId) ?? 0,
      expenseCount: ledger.expenses.length,
    };
  });
}

export type FriendBalance = {
  key: string;
  person: Person;
  /** Positive: they owe you. Negative: you owe them. */
  net: number;
  byGroup: { group: GroupAccess; net: number; memberId: number }[];
};

/**
 * Your balance with each person across every group you share, summed from the
 * debts shown in each group (simplified or not, following that group's setting).
 */
export function getFriendBalances(userId: string): FriendBalance[] {
  const map = new Map<string, FriendBalance>();
  for (const g of listGroups(userId)) {
    const ledger = getGroupLedger(userId, g.id)!;
    const me = g.myMemberId;
    const perMember = new Map<number, number>();
    for (const d of ledger.debts) {
      if (d.toId === me) perMember.set(d.fromId, (perMember.get(d.fromId) ?? 0) + d.amount);
      if (d.fromId === me) perMember.set(d.toId, (perMember.get(d.toId) ?? 0) - d.amount);
    }
    for (const m of ledger.members) {
      if (m.isMe) continue;
      const net = perMember.get(m.id) ?? 0;
      if (m.left && net === 0) continue;
      const key = friendKey(m);
      if (!map.has(key)) map.set(key, { key, person: m, net: 0, byGroup: [] });
      const fb = map.get(key)!;
      if (net !== 0) {
        fb.net += net;
        fb.byGroup.push({ group: g, net, memberId: m.id });
      }
    }
  }
  return [...map.values()].sort(
    (a, b) => Math.abs(b.net) - Math.abs(a.net) || a.person.name.localeCompare(b.person.name),
  );
}

export function getOverview(userId: string) {
  const friends = getFriendBalances(userId);
  const owedToMe = friends.filter((f) => f.net > 0).reduce((a, f) => a + f.net, 0);
  const iOwe = friends.filter((f) => f.net < 0).reduce((a, f) => a - f.net, 0);
  return { owedToMe, iOwe, net: owedToMe - iOwe, friends };
}

export type ActivityItem = (ExpenseRow | SettlementRow) & {
  groupName: string;
  groupEmoji: string;
  myMemberId: number;
};

export function getRecentActivity(userId: string, limit = 8): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const g of listGroups(userId)) {
    const extra = { groupName: g.name, groupEmoji: g.emoji, myMemberId: g.myMemberId };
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
