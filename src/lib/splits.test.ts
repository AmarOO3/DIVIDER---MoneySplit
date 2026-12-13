import { describe, expect, it } from "vitest";
import { allocate, computeShares, SplitError } from "./splits";
import { netBalances, pairwiseDebts, simplifyDebts } from "./balances";

const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
const byId = (xs: { personId: number; amount: number }[]) =>
  Object.fromEntries(xs.map((x) => [x.personId, x.amount]));

describe("allocate", () => {
  it("always sums to the total", () => {
    for (const total of [1, 99, 10000, 12345, 999999]) {
      for (const w of [[1, 1, 1], [1, 2], [33.33, 33.33, 33.34], [5, 0, 7, 1]]) {
        expect(allocate(total, w).reduce((a, b) => a + b, 0)).toBe(total);
      }
    }
  });

  it("never gives leftover paise to a zero weight", () => {
    expect(allocate(100, [1, 0, 1, 1])[1]).toBe(0);
  });

  it("rejects nothing-to-split", () => {
    expect(() => allocate(100, [0, 0])).toThrow(SplitError);
  });
});

describe("computeShares", () => {
  it("equal: ₹100 three ways gives the extra paisa to the payer", () => {
    const shares = computeShares(10000, { type: "equal", personIds: [1, 2, 3] }, 2);
    expect(byId(shares)).toEqual({ 1: 3333, 2: 3334, 3: 3333 });
  });

  it("exact: must add up to the total", () => {
    expect(() =>
      computeShares(10000, { type: "exact", entries: [{ personId: 1, amount: 4000 }, { personId: 2, amount: 5000 }] }),
    ).toThrow(/add up to/);
    const ok = computeShares(10000, {
      type: "exact",
      entries: [{ personId: 1, amount: 4000 }, { personId: 2, amount: 6000 }],
    });
    expect(byId(ok)).toEqual({ 1: 4000, 2: 6000 });
  });

  it("percent: must total 100 and splits correctly", () => {
    expect(() =>
      computeShares(10000, { type: "percent", entries: [{ personId: 1, percent: 50 }, { personId: 2, percent: 40 }] }),
    ).toThrow(/100%/);
    const s = computeShares(10000, {
      type: "percent",
      entries: [{ personId: 1, percent: 33.33 }, { personId: 2, percent: 33.33 }, { personId: 3, percent: 33.34 }],
    });
    expect(sum(s)).toBe(10000);
    expect(byId(s)[3]).toBe(3334);
  });

  it("shares: 2:1 ratio", () => {
    const s = computeShares(9000, { type: "shares", entries: [{ personId: 1, shares: 2 }, { personId: 2, shares: 1 }] });
    expect(byId(s)).toEqual({ 1: 6000, 2: 3000 });
  });

  it("itemized: each item split between who had it", () => {
    const s = computeShares(
      70000,
      {
        type: "itemized",
        items: [
          { name: "Pizza", amount: 60000, personIds: [1, 2, 3] },
          { name: "Coke", amount: 10000, personIds: [2] },
        ],
      },
      1,
    );
    expect(byId(s)).toEqual({ 1: 20000, 2: 30000, 3: 20000 });
  });

  it("itemized: items must match the total", () => {
    expect(() =>
      computeShares(5000, { type: "itemized", items: [{ name: "Tea", amount: 4000, personIds: [1] }] }),
    ).toThrow(/Items add up/);
  });

  it("rejects duplicates and zero totals", () => {
    expect(() => computeShares(100, { type: "equal", personIds: [1, 1] })).toThrow(SplitError);
    expect(() => computeShares(0, { type: "equal", personIds: [1] })).toThrow(SplitError);
  });
});

describe("balances", () => {
  // A paid ₹300 for A, B, C. B paid ₹150 for B, C.
  const expenses = [
    {
      payers: [{ personId: 1, amount: 30000 }],
      shares: [{ personId: 1, amount: 10000 }, { personId: 2, amount: 10000 }, { personId: 3, amount: 10000 }],
    },
    {
      payers: [{ personId: 2, amount: 15000 }],
      shares: [{ personId: 2, amount: 7500 }, { personId: 3, amount: 7500 }],
    },
  ];

  it("net balances sum to zero", () => {
    const net = netBalances(expenses, []);
    expect(Object.fromEntries(net)).toEqual({ 1: 20000, 2: -2500, 3: -17500 });
  });

  it("simplify: C pays A directly instead of going through B", () => {
    const debts = simplifyDebts(netBalances(expenses, []));
    expect(debts).toEqual([
      { fromId: 3, toId: 1, amount: 17500 },
      { fromId: 2, toId: 1, amount: 2500 },
    ]);
  });

  it("pairwise: keeps direct debts", () => {
    const debts = pairwiseDebts(expenses, []);
    expect(debts).toEqual(
      expect.arrayContaining([
        { fromId: 2, toId: 1, amount: 10000 },
        { fromId: 3, toId: 1, amount: 10000 },
        { fromId: 3, toId: 2, amount: 7500 },
      ]),
    );
    expect(debts).toHaveLength(3);
  });

  it("settlements reduce what is owed, both ways of computing", () => {
    const settlements = [{ fromId: 3, toId: 1, amount: 10000 }];
    const net = netBalances(expenses, settlements);
    expect(Object.fromEntries(net)).toEqual({ 1: 10000, 2: -2500, 3: -7500 });
    const pair = pairwiseDebts(expenses, settlements);
    expect(pair.find((d) => d.fromId === 3 && d.toId === 1)).toBeUndefined();
  });

  it("simplify needs at most n-1 payments", () => {
    const net = new Map([[1, 500], [2, 300], [3, -200], [4, -400], [5, -200]]);
    const debts = simplifyDebts(net);
    expect(debts.length).toBeLessThanOrEqual(4);
    expect(sum(debts)).toBe(800);
  });
});
