# Divider

**Split shared expenses with friends. No ads, no daily limits.**

Divider is a mobile-first expense splitter. You add groups, log who paid for what,
and it works out who owes whom, with the fewest payments needed to settle up.

Version 1 runs locally on one machine with a SQLite database. It's built so the same code can move to the
cloud (v2) and then become multi-user (v3).

## Features

- **Groups** with members. Friends are just names and don't need accounts.
- **Five ways to split:** equally, exact amounts, percentages, shares (e.g. 2:1), and itemized bills
  (who had which dish).
- **Live preview** while you type: each person's share, plus "₹X left" or "% left" hints.
- **Simplify debts** (per-group toggle): collapses a web of IOUs into the fewest payments.
- **Settle up:** record payments made outside the app, with one-tap suggested amounts.
- **Balances everywhere:** overall total, per group and per friend.
- Edit and delete expenses and payments.
- Dark, mobile-first UI with gradient cards, bottom sheets and motion.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Server Components, Server Actions) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Database | SQLite via `better-sqlite3` |
| Tests | Vitest |

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # split and balance math tests
npm run db:demo  # load demo data (3 groups) for screenshots
npm run db:reset # wipe everything and start fresh
```

Requires Node.js 22 or newer.

The database is created automatically at `data/divider.db` (git-ignored). To use a different path, set
`DIVIDER_DB_PATH`.

## How the money math works

All amounts are stored as **whole paise (integers)**, never floating-point rupees, so totals can't drift.

- **Splitting** (`src/lib/splits.ts`) uses the *largest remainder method*: everyone gets the floor of their
  exact share, and leftover paise go to the largest fractional parts. ₹100 split three ways becomes
  ₹33.34 / ₹33.33 / ₹33.33, with the extra paisa going to whoever paid.
- **Net balances** (`src/lib/balances.ts`): for each person, what they paid minus their share, adjusted by
  settle-up payments. The balances always sum to zero.
- **Simplify debts:** repeatedly match whoever owes the most with whoever is owed the most. This takes at
  most *n − 1* payments for *n* people.
- **Pairwise debts** (simplify off): direct "who owes whom" from each expense, netted per pair of people.

## Project structure

```
src/
  app/                 routes (Home, Groups, Friends, You) and server actions
    actions.ts         every write: groups, expenses, settlements
  components/          UI: ExpenseForm, PeoplePicker, Sheet, BottomNav…
  lib/
    splits.ts          split algorithms (pure, tested)
    balances.ts        net, simplified and pairwise debts (pure, tested)
    db.ts              SQLite connection and schema
    queries.ts         read models for the screens
```

## Roadmap

- [x] **v1: local.** Single user on one machine.
- [ ] **v2: cloud.** Deploy, swap SQLite for hosted Postgres, add a login for the owner.
- [ ] **v3: friends.** Accounts, invites, and shared access to groups.
