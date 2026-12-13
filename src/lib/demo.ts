import { db } from "./db";
import { remapSplit } from "./schema";
import { computeShares, type SplitInput } from "./splits";

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};
const rs = (rupees: number) => Math.round(rupees * 100);

/**
 * Fills one account with three demo groups covering every split type.
 * Used by "Try the demo"; the account must already have its profile.
 * The guest is the admin of every group; the friends are placeholder names.
 */
export function seedDemo(userId: string) {
  db.transaction(() => {
    const res = db.prepare("UPDATE profiles SET name = 'Arjun', onboarded = 1 WHERE user_id = ?").run(userId);
    if (res.changes === 0) throw new Error("seedDemo: account has no profile");

    // People are per group; these markers are swapped for real member ids below.
    const ME = -1;
    const [rahul, priya, aman, neha, kabir] = [-2, -3, -4, -5, -6];
    const names = new Map([[rahul, "Rahul"], [priya, "Priya"], [aman, "Aman"], [neha, "Neha"], [kabir, "Kabir"]]);
    const me = ME;
    let ids = new Map<number, number>();
    const m = (marker: number) => ids.get(marker)!;

    const group = (name: string, emoji: string, members: number[], simplify = true) => {
      const id = Number(
        db
          .prepare("INSERT INTO expense_groups (created_by, name, emoji, simplify) VALUES (?, ?, ?, ?)")
          .run(userId, name, emoji, simplify ? 1 : 0).lastInsertRowid,
      );
      const add = db.prepare("INSERT INTO members (group_id, name, user_id) VALUES (?, ?, ?)");
      ids = new Map(
        members.map((p) => [
          p,
          Number((p === ME ? add.run(id, "Arjun", userId) : add.run(id, names.get(p)!, null)).lastInsertRowid),
        ]),
      );
      return id;
    };
    // Swaps the markers inside a split for this group's member ids.
    const real = (split: SplitInput): SplitInput => remapSplit(split, m);

    const expense = (
      groupId: number,
      description: string,
      amount: number,
      payerId: number,
      split: SplitInput,
      ago: number,
    ) => {
      split = real(split);
      payerId = m(payerId);
      const shares = computeShares(amount, split, payerId);
      const id = Number(
        db
          .prepare(
            "INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .run(groupId, description, amount, split.type, JSON.stringify(split), daysAgo(ago), userId).lastInsertRowid,
      );
      db.prepare("INSERT INTO expense_payers (expense_id, person_id, amount) VALUES (?, ?, ?)").run(id, payerId, amount);
      const addShare = db.prepare("INSERT INTO expense_shares (expense_id, person_id, amount) VALUES (?, ?, ?)");
      shares.forEach((s) => addShare.run(id, s.personId, s.amount));
    };

    const settle = (groupId: number, fromId: number, toId: number, amount: number, ago: number) =>
      db
        .prepare("INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on, created_by) VALUES (?, ?, ?, ?, ?, ?)")
        .run(groupId, m(fromId), m(toId), amount, daysAgo(ago), userId);

    // Goa trip: equal, shares and itemized splits, plus a settle-up.
    const goa = group("Goa Trip", "🏖️", [me, rahul, priya]);
    expense(goa, "Flights to Goa", rs(13500), me, { type: "equal", personIds: [me, rahul, priya] }, 20);
    expense(goa, "Beach shack villa", rs(9000), rahul, { type: "equal", personIds: [me, rahul, priya] }, 19);
    expense(
      goa,
      "Scooter rentals",
      rs(1800),
      priya,
      { type: "shares", entries: [{ personId: rahul, shares: 2 }, { personId: priya, shares: 1 }] },
      18,
    );
    expense(
      goa,
      "Seafood dinner",
      rs(2450),
      me,
      {
        type: "itemized",
        items: [
          { name: "Prawn curry", amount: rs(850), personIds: [me, priya] },
          { name: "Fish thali", amount: rs(600), personIds: [rahul] },
          { name: "Drinks", amount: rs(1000), personIds: [me, rahul, priya] },
        ],
      },
      17,
    );
    settle(goa, priya, me, rs(2000), 10);

    // Flat: rent by percentage, bills equally or exact.
    const flat = group("Flat 302", "🏠", [me, aman, neha]);
    expense(
      flat,
      "December rent",
      rs(36000),
      aman,
      {
        type: "percent",
        entries: [
          { personId: me, percent: 40 },
          { personId: aman, percent: 30 },
          { personId: neha, percent: 30 },
        ],
      },
      12,
    );
    expense(flat, "Electricity bill", rs(2340), neha, { type: "equal", personIds: [me, aman, neha] }, 6);
    expense(flat, "Groceries", rs(1875.5), me, { type: "equal", personIds: [me, aman, neha] }, 3);
    expense(
      flat,
      "Wi-Fi",
      rs(999),
      me,
      {
        type: "exact",
        entries: [
          { personId: me, amount: rs(333) },
          { personId: aman, amount: rs(333) },
          { personId: neha, amount: rs(333) },
        ],
      },
      2,
    );

    // Office lunch: not simplified, so you see who owes whom directly.
    const lunch = group("Friday Lunch", "🍕", [me, rahul, kabir], false);
    expense(lunch, "Pizza and garlic bread", rs(1260), kabir, { type: "equal", personIds: [me, rahul, kabir] }, 1);
    expense(lunch, "Cold coffee", rs(540), rahul, { type: "equal", personIds: [me, rahul, kabir] }, 1);
  })();
}
