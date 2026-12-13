import { db, one, type Queryable } from "./db";
import { remapSplit } from "./schema";
import { computeShares, type SplitInput } from "./splits";

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};
const rs = (rupees: number) => Math.round(rupees * 100);

// People in the demo, by name. "Arjun" is the guest themself.
type Name = "Arjun" | "Rahul" | "Priya" | "Aman" | "Neha" | "Kabir";
const N: Record<Name, number> = { Arjun: -1, Rahul: -2, Priya: -3, Aman: -4, Neha: -5, Kabir: -6 };
const byMarker = new Map(Object.entries(N).map(([name, marker]) => [marker, name as Name]));

type DemoGroup = {
  name: string;
  emoji: string;
  simplify: boolean;
  people: Name[];
  expenses: { what: string; amount: number; paidBy: Name; split: SplitInput; ago: number }[];
  settlements?: { from: Name; to: Name; amount: number; ago: number }[];
};

const equal = (...people: Name[]): SplitInput => ({ type: "equal", personIds: people.map((p) => N[p]) });

/** Three groups that between them use every split type. */
const DEMO: DemoGroup[] = [
  {
    name: "Goa Trip",
    emoji: "🏖️",
    simplify: true,
    people: ["Arjun", "Rahul", "Priya"],
    expenses: [
      { what: "Flights to Goa", amount: rs(13500), paidBy: "Arjun", split: equal("Arjun", "Rahul", "Priya"), ago: 20 },
      { what: "Beach shack villa", amount: rs(9000), paidBy: "Rahul", split: equal("Arjun", "Rahul", "Priya"), ago: 19 },
      {
        what: "Scooter rentals",
        amount: rs(1800),
        paidBy: "Priya",
        split: { type: "shares", entries: [{ personId: N.Rahul, shares: 2 }, { personId: N.Priya, shares: 1 }] },
        ago: 18,
      },
      {
        what: "Seafood dinner",
        amount: rs(2450),
        paidBy: "Arjun",
        split: {
          type: "itemized",
          items: [
            { name: "Prawn curry", amount: rs(850), personIds: [N.Arjun, N.Priya] },
            { name: "Fish thali", amount: rs(600), personIds: [N.Rahul] },
            { name: "Drinks", amount: rs(1000), personIds: [N.Arjun, N.Rahul, N.Priya] },
          ],
        },
        ago: 17,
      },
    ],
    settlements: [{ from: "Priya", to: "Arjun", amount: rs(2000), ago: 10 }],
  },
  {
    name: "Flat 302",
    emoji: "🏠",
    simplify: true,
    people: ["Arjun", "Aman", "Neha"],
    expenses: [
      {
        what: "December rent",
        amount: rs(36000),
        paidBy: "Aman",
        split: {
          type: "percent",
          entries: [
            { personId: N.Arjun, percent: 40 },
            { personId: N.Aman, percent: 30 },
            { personId: N.Neha, percent: 30 },
          ],
        },
        ago: 12,
      },
      { what: "Electricity bill", amount: rs(2340), paidBy: "Neha", split: equal("Arjun", "Aman", "Neha"), ago: 6 },
      { what: "Groceries", amount: rs(1875.5), paidBy: "Arjun", split: equal("Arjun", "Aman", "Neha"), ago: 3 },
      {
        what: "Wi-Fi",
        amount: rs(999),
        paidBy: "Arjun",
        split: {
          type: "exact",
          entries: [
            { personId: N.Arjun, amount: rs(333) },
            { personId: N.Aman, amount: rs(333) },
            { personId: N.Neha, amount: rs(333) },
          ],
        },
        ago: 2,
      },
    ],
  },
  {
    // Not simplified, so you see who owes whom directly.
    name: "Friday Lunch",
    emoji: "🍕",
    simplify: false,
    people: ["Arjun", "Rahul", "Kabir"],
    expenses: [
      { what: "Pizza and garlic bread", amount: rs(1260), paidBy: "Kabir", split: equal("Arjun", "Rahul", "Kabir"), ago: 1 },
      { what: "Cold coffee", amount: rs(540), paidBy: "Rahul", split: equal("Arjun", "Rahul", "Kabir"), ago: 1 },
    ],
  },
];

async function seedGroup(tx: Queryable, userId: string, g: DemoGroup) {
  const { id: groupId } = (await one<{ id: number }>(
    "INSERT INTO expense_groups (created_by, name, emoji, simplify) VALUES ($1, $2, $3, $4) RETURNING id",
    [userId, g.name, g.emoji, g.simplify],
    tx,
  ))!;
  const ids = new Map<number, number>();
  for (const name of g.people) {
    const row = await one<{ id: number }>(
      "INSERT INTO members (group_id, name, user_id) VALUES ($1, $2, $3) RETURNING id",
      [groupId, name, name === "Arjun" ? userId : null],
      tx,
    );
    ids.set(N[name], row!.id);
  }
  const m = (marker: number) => {
    const id = ids.get(marker);
    if (id === undefined) throw new Error(`demo: ${byMarker.get(marker)} isn't in ${g.name}`);
    return id;
  };

  for (const e of g.expenses) {
    const split = remapSplit(e.split, m);
    const payer = m(N[e.paidBy]);
    const { id } = (await one<{ id: number }>(
      `INSERT INTO expenses (group_id, description, amount, split_type, split_input, spent_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [groupId, e.what, e.amount, split.type, JSON.stringify(split), daysAgo(e.ago), userId],
      tx,
    ))!;
    await tx.query("INSERT INTO expense_payers (expense_id, person_id, amount) VALUES ($1, $2, $3)", [id, payer, e.amount]);
    for (const s of computeShares(e.amount, split, payer)) {
      await tx.query("INSERT INTO expense_shares (expense_id, person_id, amount) VALUES ($1, $2, $3)", [id, s.personId, s.amount]);
    }
  }
  for (const s of g.settlements ?? []) {
    await tx.query(
      "INSERT INTO settlements (group_id, from_id, to_id, amount, paid_on, created_by) VALUES ($1, $2, $3, $4, $5, $6)",
      [groupId, m(N[s.from]), m(N[s.to]), s.amount, daysAgo(s.ago), userId],
    );
  }
}

/**
 * Fills one account with the demo groups. Used by "Try the demo"; the account
 * must already have its profile. The guest is the admin of every group and the
 * friends are placeholder names.
 */
export async function seedDemo(userId: string) {
  await db.transaction(async (tx) => {
    const res = await tx.query("UPDATE profiles SET name = 'Arjun', onboarded = true WHERE user_id = $1", [userId]);
    if (res.rowCount === 0) throw new Error("seedDemo: account has no profile");
    for (const g of DEMO) await seedGroup(tx, userId, g);
  });
}
