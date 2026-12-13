import { all, db, one, type Queryable } from "./db";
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
// Ledgers are loaded in bulk (a fixed handful of queries, however many groups),
// which matters once the database is a network hop away.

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

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

// ---------------------------------------------------------------- profiles

const avatarIdFor = (userId: string) =>
  [...userId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100_000, 7);

type ProfileDb = { user_id: string; name: string; image_url: string | null; onboarded: boolean };
const toProfile = (r: ProfileDb): Profile => ({
  userId: r.user_id,
  name: r.name,
  imageUrl: r.image_url,
  onboarded: r.onboarded,
  avatarId: avatarIdFor(r.user_id),
});

export async function getProfile(userId: string, c: Queryable = db): Promise<Profile | null> {
  const row = await one<ProfileDb>("SELECT * FROM profiles WHERE user_id = $1", [userId], c);
  return row ? toProfile(row) : null;
}

/** Returns the account's profile, creating it on first sign-in and keeping the photo fresh. */
export async function ensureProfile(userId: string, name: string, imageUrl: string | null): Promise<Profile> {
  const existing = await getProfile(userId);
  if (existing) {
    if (imageUrl && existing.imageUrl !== imageUrl) {
      await db.query("UPDATE profiles SET image_url = $1 WHERE user_id = $2", [imageUrl, userId]);
      return { ...existing, imageUrl };
    }
    return existing;
  }
  await db.query(
    "INSERT INTO profiles (user_id, name, image_url) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING",
    [userId, name.trim().slice(0, 40) || "You", imageUrl],
  );
  return (await getProfile(userId))!;
}

// ------------------------------------------------------------------ groups

type GroupDb = {
  id: number;
  name: string;
  emoji: string;
  simplify: boolean;
  created_by: string;
  invite_token: string | null;
  my_member_id: number;
};

const toGroupAccess = (r: GroupDb, userId: string): GroupAccess => ({
  id: r.id,
  name: r.name,
  emoji: r.emoji,
  simplify: r.simplify,
  createdBy: r.created_by,
  inviteToken: r.invite_token,
  myMemberId: r.my_member_id,
  isAdmin: r.created_by === userId,
});

const GROUP_FOR_USER = `
  SELECT g.*, m.id AS my_member_id
  FROM expense_groups g JOIN members m ON m.group_id = g.id
  WHERE m.user_id = $1 AND m.left_at IS NULL`;

export async function listGroups(userId: string, c: Queryable = db): Promise<GroupAccess[]> {
  return (await all<GroupDb>(`${GROUP_FOR_USER} ORDER BY g.created_at DESC, g.id DESC`, [userId], c)).map(
    (r) => toGroupAccess(r, userId),
  );
}

/** The group, if the user is an active member of it. */
export async function getGroup(userId: string, id: number, c: Queryable = db): Promise<GroupAccess | null> {
  if (!Number.isInteger(id)) return null;
  const row = await one<GroupDb>(`${GROUP_FOR_USER} AND g.id = $2`, [userId, id], c);
  return row ? toGroupAccess(row, userId) : null;
}

/** Public preview of a group for the join screen (no balances). */
export async function getGroupByInvite(token: string): Promise<(Group & { members: Person[] }) | null> {
  if (!token) return null;
  const row = await one<Omit<GroupDb, "my_member_id">>("SELECT * FROM expense_groups WHERE invite_token = $1", [token]);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    simplify: row.simplify,
    createdBy: row.created_by,
    inviteToken: row.invite_token,
    members: (await getMembers(row.id, "")).filter((m) => !m.left),
  };
}

type MemberDb = {
  id: number;
  group_id: number;
  name: string;
  user_id: string | null;
  left_at: unknown;
  image_url: string | null;
};
const toPerson = (r: MemberDb, viewerId: string): Person => ({
  id: r.id,
  name: r.name,
  isMe: r.user_id !== null && r.user_id === viewerId,
  imageUrl: r.image_url,
  userId: r.user_id,
  left: r.left_at !== null,
});

const MEMBER_SELECT = `
  SELECT m.id, m.group_id, COALESCE(p.name, m.name) AS name, m.user_id, m.left_at, p.image_url
  FROM members m LEFT JOIN profiles p ON p.user_id = m.user_id`;
const MEMBER_ORDER = `ORDER BY COALESCE(m.user_id = $2, false) DESC, m.left_at IS NOT NULL, lower(COALESCE(p.name, m.name))`;

/**
 * Everyone in a group, including people who left (their history stays).
 * Callers must have checked the viewer can see the group.
 */
export async function getMembers(groupId: number, viewerId: string, c: Queryable = db): Promise<Person[]> {
  return (await all<MemberDb>(`${MEMBER_SELECT} WHERE m.group_id = $1 ${MEMBER_ORDER}`, [groupId, viewerId], c)).map(
    (r) => toPerson(r, viewerId),
  );
}

/** Every member of every group the user is in, keyed by member id (for activity feeds). */
export async function getPeopleMap(userId: string, c: Queryable = db): Promise<Map<number, Person>> {
  const rows = await all<MemberDb>(
    `${MEMBER_SELECT} WHERE m.group_id IN
       (SELECT group_id FROM members WHERE user_id = $1 AND left_at IS NULL)`,
    [userId],
    c,
  );
  return new Map(rows.map((r) => [r.id, toPerson(r, userId)]));
}

/** Same person across groups: linked accounts by user id, placeholders by name. */
export const friendKey = (p: { userId: string | null; name: string }) =>
  p.userId ? `u:${p.userId}` : `n:${p.name.trim().toLowerCase()}`;

/**
 * People the user already shares a group with, one entry each, for "add people"
 * pickers. `id` is one of that person's member rows (used to copy them over).
 */
export async function listFriends(userId: string, excludeGroupId?: number): Promise<{ id: number; name: string }[]> {
  const rows = (
    await all<MemberDb>(
      `${MEMBER_SELECT} WHERE m.left_at IS NULL AND m.group_id IN
         (SELECT group_id FROM members WHERE user_id = $1 AND left_at IS NULL)`,
      [userId],
    )
  ).filter((r) => r.user_id !== userId);
  const exclude = new Set(rows.filter((r) => r.group_id === excludeGroupId).map((r) => friendKey(toPerson(r, userId))));
  const seen = new Map<string, { id: number; name: string }>();
  for (const r of rows) {
    const key = friendKey(toPerson(r, userId));
    if (!exclude.has(key) && !seen.has(key)) seen.set(key, { id: r.id, name: r.name });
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
  created_at: unknown;
  created_by: string | null;
  created_by_name: string | null;
};

type SettlementDb = {
  id: number;
  group_id: number;
  from_id: number;
  to_id: number;
  amount: number;
  paid_on: string;
  created_at: unknown;
  created_by: string | null;
  created_by_name: string | null;
};

async function hydrateExpenses(rows: ExpenseDb[], c: Queryable = db): Promise<ExpenseRow[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const lines = (table: string) =>
    all<{ expense_id: number; person_id: number; amount: number }>(
      `SELECT expense_id, person_id, amount FROM ${table} WHERE expense_id = ANY($1::int[])`,
      [ids],
      c,
    );
  const byExpense = (list: { expense_id: number; person_id: number; amount: number }[]) => {
    const m = new Map<number, Share[]>();
    for (const l of list) {
      if (!m.has(l.expense_id)) m.set(l.expense_id, []);
      m.get(l.expense_id)!.push({ personId: l.person_id, amount: l.amount });
    }
    return m;
  };
  const [payerRows, shareRows] = await Promise.all([lines("expense_payers"), lines("expense_shares")]);
  const payers = byExpense(payerRows);
  const shares = byExpense(shareRows);

  return rows.map((r) => ({
    kind: "expense",
    id: r.id,
    groupId: r.group_id,
    description: r.description,
    amount: r.amount,
    splitType: r.split_type,
    splitInput: JSON.parse(r.split_input) as SplitInput,
    date: r.spent_on,
    createdAt: iso(r.created_at),
    createdBy: r.created_by,
    createdByName: r.created_by_name,
    payers: payers.get(r.id) ?? [],
    shares: shares.get(r.id) ?? [],
  }));
}

const toSettlement = (r: SettlementDb): SettlementRow => ({
  kind: "settlement",
  id: r.id,
  groupId: r.group_id,
  fromId: r.from_id,
  toId: r.to_id,
  amount: r.amount,
  date: r.paid_on,
  createdAt: iso(r.created_at),
  createdBy: r.created_by,
  createdByName: r.created_by_name,
});

/** An expense, if the user is in its group. */
export async function getExpense(userId: string, id: number, c: Queryable = db): Promise<ExpenseRow | null> {
  if (!Number.isInteger(id)) return null;
  const row = await one<ExpenseDb>(
    `SELECT e.*, p.name AS created_by_name
     FROM expenses e LEFT JOIN profiles p ON p.user_id = e.created_by
     WHERE e.id = $1 AND EXISTS (SELECT 1 FROM members m
       WHERE m.group_id = e.group_id AND m.user_id = $2 AND m.left_at IS NULL)`,
    [id, userId],
    c,
  );
  return row ? (await hydrateExpenses([row], c))[0] : null;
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

/** Full ledgers for the given groups (already access-checked), in their order. */
async function loadLedgers(userId: string, groups: GroupAccess[], c: Queryable = db): Promise<GroupLedger[]> {
  if (groups.length === 0) return [];
  const ids = groups.map((g) => g.id);
  const [memberRows, expenseRows, settlementRows] = await Promise.all([
    all<MemberDb>(`${MEMBER_SELECT} WHERE m.group_id = ANY($1::int[]) ${MEMBER_ORDER}`, [ids, userId], c),
    all<ExpenseDb>(
      `SELECT e.*, p.name AS created_by_name
       FROM expenses e LEFT JOIN profiles p ON p.user_id = e.created_by
       WHERE e.group_id = ANY($1::int[]) ORDER BY e.spent_on DESC, e.created_at DESC, e.id DESC`,
      [ids],
      c,
    ),
    all<SettlementDb>(
      `SELECT s.*, p.name AS created_by_name
       FROM settlements s LEFT JOIN profiles p ON p.user_id = s.created_by
       WHERE s.group_id = ANY($1::int[]) ORDER BY s.paid_on DESC, s.created_at DESC, s.id DESC`,
      [ids],
      c,
    ),
  ]);
  const expenses = await hydrateExpenses(expenseRows, c);

  return groups.map((group) => {
    const members = memberRows.filter((m) => m.group_id === group.id).map((m) => toPerson(m, userId));
    const ex = expenses.filter((e) => e.groupId === group.id);
    const st = settlementRows.filter((s) => s.group_id === group.id).map(toSettlement);
    const ledger: LedgerExpense[] = ex;
    const net = netBalances(ledger, st);
    return {
      group,
      members,
      activeMembers: members.filter((m) => !m.left),
      expenses: ex,
      settlements: st,
      net,
      debts: group.simplify ? simplifyDebts(net) : pairwiseDebts(ledger, st),
      totalSpent: ex.reduce((a, e) => a + e.amount, 0),
    };
  });
}

export async function getGroupLedger(userId: string, groupId: number, c: Queryable = db): Promise<GroupLedger | null> {
  const group = await getGroup(userId, groupId, c);
  if (!group) return null;
  return (await loadLedgers(userId, [group], c))[0];
}

/** Every ledger the user can see. */
export async function getAllLedgers(userId: string): Promise<GroupLedger[]> {
  return loadLedgers(userId, await listGroups(userId));
}

export type GroupSummary = GroupAccess & { members: Person[]; myNet: number; expenseCount: number };

export function summarize(ledgers: GroupLedger[]): GroupSummary[] {
  return ledgers.map(({ group, activeMembers, net, expenses }) => ({
    ...group,
    members: activeMembers,
    myNet: net.get(group.myMemberId) ?? 0,
    expenseCount: expenses.length,
  }));
}

export async function getGroupSummaries(userId: string): Promise<GroupSummary[]> {
  return summarize(await getAllLedgers(userId));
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
export function friendBalances(ledgers: GroupLedger[]): FriendBalance[] {
  const map = new Map<string, FriendBalance>();
  for (const { group: g, debts, members } of ledgers) {
    const me = g.myMemberId;
    const perMember = new Map<number, number>();
    for (const d of debts) {
      if (d.toId === me) perMember.set(d.fromId, (perMember.get(d.fromId) ?? 0) + d.amount);
      if (d.fromId === me) perMember.set(d.toId, (perMember.get(d.toId) ?? 0) - d.amount);
    }
    for (const m of members) {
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

export function overview(ledgers: GroupLedger[]) {
  const friends = friendBalances(ledgers);
  const owedToMe = friends.filter((f) => f.net > 0).reduce((a, f) => a + f.net, 0);
  const iOwe = friends.filter((f) => f.net < 0).reduce((a, f) => a - f.net, 0);
  return { owedToMe, iOwe, net: owedToMe - iOwe, friends };
}

export async function getOverview(userId: string) {
  return overview(await getAllLedgers(userId));
}

export type ActivityItem = (ExpenseRow | SettlementRow) & {
  groupName: string;
  groupEmoji: string;
  myMemberId: number;
};

export function recentActivity(ledgers: GroupLedger[], limit = 8): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const { group: g, expenses, settlements } of ledgers) {
    const extra = { groupName: g.name, groupEmoji: g.emoji, myMemberId: g.myMemberId };
    expenses.forEach((e) => items.push({ ...e, ...extra }));
    settlements.forEach((s) => items.push({ ...s, ...extra }));
  }
  return sortActivity(items).slice(0, limit);
}

/** Everything the home screen needs, from one bulk load. */
export async function getHome(userId: string) {
  const ledgers = await getAllLedgers(userId);
  const people = new Map(ledgers.flatMap((l) => l.members.map((m) => [m.id, m] as const)));
  return {
    ...overview(ledgers),
    groups: summarize(ledgers),
    activity: recentActivity(ledgers, 6),
    people,
  };
}

export function sortActivity<T extends { date: string; createdAt: string }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
}
