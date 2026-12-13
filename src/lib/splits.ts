import { formatINR } from "./money";

export type SplitType = "equal" | "exact" | "percent" | "shares" | "itemized";

export type SplitItem = { name: string; amount: number; personIds: number[] };

export type SplitInput =
  | { type: "equal"; personIds: number[] }
  | { type: "exact"; entries: { personId: number; amount: number }[] }
  | { type: "percent"; entries: { personId: number; percent: number }[] }
  | { type: "shares"; entries: { personId: number; shares: number }[] }
  | { type: "itemized"; items: SplitItem[] };

export type Share = { personId: number; amount: number };

export class SplitError extends Error {}

/**
 * Splits `total` paise in proportion to `weights` using the largest-remainder
 * method: everyone gets the floor of their exact share, then leftover paise go
 * to the biggest fractional parts. Ties go to whoever comes first in the list.
 * The result always sums to exactly `total`.
 */
export function allocate(total: number, weights: number[]): number[] {
  if (!Number.isInteger(total) || total < 0) {
    throw new SplitError("Amount must be a whole number of paise");
  }
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new SplitError("Split values can't be negative");
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw new SplitError("There's nobody to split this between");

  const raw = weights.map((w) => (total * w) / sum);
  const result = raw.map(Math.floor);
  let leftover = total - result.reduce((a, b) => a + b, 0);

  const order = raw
    .map((r, i) => ({ i, frac: r - result[i], w: weights[i] }))
    .filter((x) => x.w > 0)
    .sort((a, b) => b.frac - a.frac || a.i - b.i);

  for (let k = 0; leftover > 0; k++, leftover--) {
    result[order[k % order.length].i]++;
  }
  return result;
}

function assertUnique(ids: number[]) {
  if (new Set(ids).size !== ids.length) {
    throw new SplitError("The same person appears twice in the split");
  }
}

/** Puts `firstId` at the front so they absorb any leftover paisa on ties. */
function payerFirst<T>(list: T[], idOf: (t: T) => number, firstId?: number): T[] {
  if (firstId === undefined) return list;
  const idx = list.findIndex((t) => idOf(t) === firstId);
  if (idx <= 0) return list;
  return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
}

/** Total of an itemized bill, in paise. */
export function itemsTotal(items: SplitItem[]): number {
  return items.reduce((a, it) => a + it.amount, 0);
}

/**
 * Works out how much of `total` paise each person owes.
 * `payerId`, if given, absorbs any leftover paisa when the split is otherwise even.
 */
export function computeShares(total: number, split: SplitInput, payerId?: number): Share[] {
  if (!Number.isInteger(total) || total <= 0) {
    throw new SplitError("Enter an amount greater than ₹0");
  }

  const acc = new Map<number, number>();
  const add = (personId: number, amount: number) =>
    acc.set(personId, (acc.get(personId) ?? 0) + amount);

  switch (split.type) {
    case "equal": {
      if (split.personIds.length === 0) throw new SplitError("Pick at least one person");
      assertUnique(split.personIds);
      const ids = payerFirst(split.personIds, (x) => x, payerId);
      allocate(total, ids.map(() => 1)).forEach((amt, i) => add(ids[i], amt));
      break;
    }
    case "exact": {
      const entries = split.entries;
      if (entries.length === 0) throw new SplitError("Pick at least one person");
      assertUnique(entries.map((e) => e.personId));
      for (const e of entries) {
        if (!Number.isInteger(e.amount) || e.amount < 0) {
          throw new SplitError("Amounts can't be negative");
        }
      }
      const sum = entries.reduce((a, e) => a + e.amount, 0);
      if (sum !== total) {
        throw new SplitError(
          `Amounts add up to ${formatINR(sum)}, but the total is ${formatINR(total)}`,
        );
      }
      entries.forEach((e) => add(e.personId, e.amount));
      break;
    }
    case "percent": {
      const entries = payerFirst(split.entries, (e) => e.personId, payerId);
      if (entries.length === 0) throw new SplitError("Pick at least one person");
      assertUnique(entries.map((e) => e.personId));
      const sum = entries.reduce((a, e) => a + e.percent, 0);
      if (Math.abs(sum - 100) > 0.001) {
        throw new SplitError(`Percentages add up to ${+sum.toFixed(2)}%, not 100%`);
      }
      allocate(total, entries.map((e) => e.percent)).forEach((amt, i) =>
        add(entries[i].personId, amt),
      );
      break;
    }
    case "shares": {
      const entries = payerFirst(split.entries, (e) => e.personId, payerId);
      if (entries.length === 0) throw new SplitError("Pick at least one person");
      assertUnique(entries.map((e) => e.personId));
      allocate(total, entries.map((e) => e.shares)).forEach((amt, i) =>
        add(entries[i].personId, amt),
      );
      break;
    }
    case "itemized": {
      if (split.items.length === 0) throw new SplitError("Add at least one item");
      for (const item of split.items) {
        if (!Number.isInteger(item.amount) || item.amount <= 0) {
          throw new SplitError(`"${item.name || "Item"}" needs a price above ₹0`);
        }
        if (item.personIds.length === 0) {
          throw new SplitError(`Pick who had "${item.name || "this item"}"`);
        }
        assertUnique(item.personIds);
      }
      const sum = itemsTotal(split.items);
      if (sum !== total) {
        throw new SplitError(
          `Items add up to ${formatINR(sum)}, but the total is ${formatINR(total)}`,
        );
      }
      for (const item of split.items) {
        const ids = payerFirst(item.personIds, (x) => x, payerId);
        allocate(item.amount, ids.map(() => 1)).forEach((amt, i) => add(ids[i], amt));
      }
      break;
    }
    default:
      throw new SplitError("Unknown split type");
  }

  return [...acc.entries()]
    .filter(([, amount]) => amount > 0)
    .map(([personId, amount]) => ({ personId, amount }));
}

/** Every person mentioned in a split, in order. */
export function splitPersonIds(split: SplitInput): number[] {
  switch (split.type) {
    case "equal":
      return split.personIds;
    case "itemized":
      return [...new Set(split.items.flatMap((i) => i.personIds))];
    default:
      return split.entries.map((e) => e.personId);
  }
}
