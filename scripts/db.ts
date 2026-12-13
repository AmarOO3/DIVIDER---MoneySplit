/**
 * Database helpers.
 *   npm run db:reset   wipe everything (keeps the "You" profile row)
 *   npm run db:demo    wipe, then load demo data for screenshots
 */
import { db } from "../src/lib/db";
import { computeShares, type SplitInput } from "../src/lib/splits";

function reset() {
  db.exec(`
    DELETE FROM settlements;
    DELETE FROM expense_shares;
    DELETE FROM expense_payers;
    DELETE FROM expenses;
    DELETE FROM group_members;
    DELETE FROM expense_groups;
    DELETE FROM people WHERE is_me = 0;
    UPDATE people SET name = 'You' WHERE is_me = 1;
  `);
}

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};
const rs = (rupees: number) => Math.round(rupees * 100);

function demo() {
  const me = (db.prepare("SELECT id FROM people WHERE is_me = 1").get() as { id: number }).id;
  db.prepare("UPDATE people SET name = 'Arjun' WHERE id = ?").run(me);

  const person = (name: string) =>
    Number(db.prepare("INSERT INTO people (name) VALUES (?)").run(name).lastInsertRowid);
  const [rahul, priya, aman, neha, kabir] = ["Rahul", "Priya", "Aman", "Neha", "Kabir"].map(person);

  const group = (name: string, emoji: string, members: number[], simplify = true) => {
    const id = Number(
      db.prepare("INSERT INTO expense_groups (name, emoji, simplify) VALUES (?, ?, ?)").run(name, emoji, simplify ? 1 : 0)
        .lastInsertRowid,
    );
    members.forEach((p) => db.prepare("INSERT INTO group_members (group_id, person_id) VALUES (?, ?)").run(id, p));
    return id;
  };

  const expense = (groupId: number, description: string, amount: number, payerId: number, split: SplitInput, ago: number) => {
    const shares = computeShares(amount, split, payerId);
    const id = Number(
      db
        .prepare(
          "INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(groupId, description, amount, split.type, JSON.stringify(split), daysAgo(ago)).lastInsertRowid,
    );
    db.prepare("INSERT INTO expense_payers (expense_id, person_id, amount) VALUES (?, ?, ?)").run(id, payerId, amount);
    shares.forEach((s) =>
      db.prepare("INSERT INTO expense_shares (expense_id, person_id, amount) VALUES (?, ?, ?)").run(id, s.personId, s.amount),
    );
  };

  const settle = (groupId: number, fromId: number, toId: number, amount: number, ago: number) =>
    db
      .prepare("INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on) VALUES (?, ?, ?, ?, ?)")
      .run(groupId, fromId, toId, amount, daysAgo(ago));

  // Goa trip: equal, shares and itemized splits.
  const goa = group("Goa Trip", "ðŸ–ï¸", [me, rahul, priya]);
  expense(goa, "Flights to Goa", rs(13500), me, { type: "equal", personIds: [me, rahul, priya] }, 20);
  expense(goa, "Beach shack villa", rs(9000), rahul, { type: "equal", personIds: [me, rahul, priya] }, 19);
  expense(goa, "Scooter rentals", rs(1800), priya, { type: "shares", entries: [{ personId: rahul, shares: 2 }, { personId: priya, shares: 1 }] }, 18);
  expense(
    goa,
    "Dinner at Curlies",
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

  // Flat: rent by percentage, bills equally.
  const flat = group("Flat 302", "ðŸ ", [me, aman, neha]);
  expense(flat, "December rent", rs(36000), aman, {
    type: "percent",
    entries: [
      { personId: me, percent: 40 },
      { personId: aman, percent: 30 },
      { personId: neha, percent: 30 },
    ],
  }, 12);
  expense(flat, "Electricity bill", rs(2340), neha, { type: "equal", personIds: [me, aman, neha] }, 6);
  expense(flat, "Groceries", rs(1875.5), me, { type: "equal", personIds: [me, aman, neha] }, 3);
  expense(flat, "Wi-Fi", rs(999), me, { type: "exact", entries: [{ personId: me, amount: rs(333) }, { personId: aman, amount: rs(333) }, { personId: neha, amount: rs(333) }] }, 2);

  // Office lunch: not simplified, so you see who owes whom directly.
  const lunch = group("Friday Lunch", "ðŸ•", [me, rahul, kabir], false);
  expense(lunch, "Pizza and garlic bread", rs(1260), kabir, { type: "equal", personIds: [me, rahul, kabir] }, 1);
  expense(lunch, "Cold coffee", rs(540), rahul, { type: "equal", personIds: [me, rahul, kabir] }, 1);
}

const cmd = process.argv[2];
if (cmd === "reset") {
  db.transaction(reset)();
  console.log("Database wiped.");
} else if (cmd === "demo") {
  db.transaction(() => {
    reset();
    demo();
  })();
  console.log("Demo data loaded: 3 groups, 5 friends.");
} else {
  console.log("Usage: tsx scripts/db.ts <reset|demo>");
  process.exit(1);
}
