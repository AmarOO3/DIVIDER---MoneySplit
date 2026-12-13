import { db } from "./db";
import { computeShares, type SplitInput } from "./splits";

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};
const rs = (rupees: number) => Math.round(rupees * 100);

/**
 * Fills one account with three demo groups covering every split type.
 * Used by "Try the demo"; the account must already have its "me" row.
 */
export function seedDemo(ownerId: string) {
  db.transaction(() => {
    const meRow = db.prepare("SELECT id FROM people WHERE owner_id = ? AND is_me = 1").get(ownerId) as
      | { id: number }
      | undefined;
    if (!meRow) throw new Error("seedDemo: account has no profile row");
    const me = meRow.id;
    db.prepare("UPDATE people SET name = 'Arjun', onboarded = 1 WHERE id = ?").run(me);

    const person = (name: string) =>
      Number(db.prepare("INSERT INTO people (owner_id, name) VALUES (?, ?)").run(ownerId, name).lastInsertRowid);
    const [rahul, priya, aman, neha, kabir] = ["Rahul", "Priya", "Aman", "Neha", "Kabir"].map(person);

    const group = (name: string, emoji: string, members: number[], simplify = true) => {
      const id = Number(
        db
          .prepare("INSERT INTO expense_groups (owner_id, name, emoji, simplify) VALUES (?, ?, ?, ?)")
          .run(ownerId, name, emoji, simplify ? 1 : 0).lastInsertRowid,
      );
      const add = db.prepare("INSERT INTO group_members (group_id, person_id) VALUES (?, ?)");
      members.forEach((p) => add.run(id, p));
      return id;
    };

    const expense = (
      groupId: number,
      description: string,
      amount: number,
      payerId: number,
      split: SplitInput,
      ago: number,
    ) => {
      const shares = computeShares(amount, split, payerId);
      const id = Number(
        db
          .prepare(
            "INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .run(groupId, description, amount, split.type, JSON.stringify(split), daysAgo(ago)).lastInsertRowid,
      );
      db.prepare("INSERT INTO expense_payers (expense_id, person_id, amount) VALUES (?, ?, ?)").run(id, payerId, amount);
      const addShare = db.prepare("INSERT INTO expense_shares (expense_id, person_id, amount) VALUES (?, ?, ?)");
      shares.forEach((s) => addShare.run(id, s.personId, s.amount));
    };

    const settle = (groupId: number, fromId: number, toId: number, amount: number, ago: number) =>
      db
        .prepare("INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on) VALUES (?, ?, ?, ?, ?)")
        .run(groupId, fromId, toId, amount, daysAgo(ago));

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
