import { allocate, type Share } from "./splits";

export type LedgerExpense = { payers: Share[]; shares: Share[] };
export type LedgerSettlement = { fromId: number; toId: number; amount: number };
/** `fromId` owes `toId` this many paise. */
export type Debt = { fromId: number; toId: number; amount: number };

/**
 * Net position of each person: positive means they are owed money,
 * negative means they owe money. Always sums to zero.
 */
export function netBalances(
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[],
): Map<number, number> {
  const net = new Map<number, number>();
  const add = (id: number, amt: number) => net.set(id, (net.get(id) ?? 0) + amt);

  for (const e of expenses) {
    e.payers.forEach((p) => add(p.personId, p.amount));
    e.shares.forEach((s) => add(s.personId, -s.amount));
  }
  for (const s of settlements) {
    // Paying someone back raises the payer's position and lowers the receiver's.
    add(s.fromId, s.amount);
    add(s.toId, -s.amount);
  }
  return net;
}

/**
 * Simplify debts: repeatedly match whoever owes the most with whoever is owed
 * the most. Needs at most (people − 1) payments.
 */
export function simplifyDebts(net: Map<number, number>): Debt[] {
  const byAmountThenId = (a: [number, number], b: [number, number]) =>
    b[1] - a[1] || a[0] - b[0];

  const creditors = [...net].filter(([, v]) => v > 0).sort(byAmountThenId);
  const debtors = [...net]
    .filter(([, v]) => v < 0)
    .map(([id, v]) => [id, -v] as [number, number])
    .sort(byAmountThenId);

  const debts: Debt[] = [];
  let c = 0;
  let d = 0;
  while (c < creditors.length && d < debtors.length) {
    const amount = Math.min(creditors[c][1], debtors[d][1]);
    debts.push({ fromId: debtors[d][0], toId: creditors[c][0], amount });
    creditors[c][1] -= amount;
    debtors[d][1] -= amount;
    if (creditors[c][1] === 0) c++;
    if (debtors[d][1] === 0) d++;
  }
  return debts;
}

/**
 * Debts without simplifying: who owes whom directly, from each expense,
 * netted out per pair of people.
 */
export function pairwiseDebts(
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[],
): Debt[] {
  // owed.get("a:b") = how much a owes b (a < b); negative means b owes a.
  const owed = new Map<string, number>();
  const addOwes = (from: number, to: number, amount: number) => {
    if (from === to || amount === 0) return;
    const [lo, hi, sign] = from < to ? [from, to, 1] : [to, from, -1];
    const key = `${lo}:${hi}`;
    owed.set(key, (owed.get(key) ?? 0) + sign * amount);
  };

  for (const e of expenses) {
    const paidTotal = e.payers.reduce((a, p) => a + p.amount, 0);
    if (paidTotal === 0) continue;
    for (const share of e.shares) {
      const parts = allocate(
        share.amount,
        e.payers.map((p) => p.amount),
      );
      e.payers.forEach((p, i) => addOwes(share.personId, p.personId, parts[i]));
    }
  }
  for (const s of settlements) {
    // A payment from X to Y means Y now "owes" X that much back.
    addOwes(s.toId, s.fromId, s.amount);
  }

  const debts: Debt[] = [];
  for (const [key, amount] of owed) {
    const [lo, hi] = key.split(":").map(Number);
    if (amount > 0) debts.push({ fromId: lo, toId: hi, amount });
    else if (amount < 0) debts.push({ fromId: hi, toId: lo, amount: -amount });
  }
  return debts.sort((a, b) => b.amount - a.amount);
}
