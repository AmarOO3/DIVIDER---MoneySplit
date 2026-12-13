# Divider

**Split shared expenses with friends. No ads, no daily limits.**

Divider is a mobile-first expense splitter. You add groups, log who paid for what,
and it works out who owes whom, with the fewest payments needed to settle up.

## Features

- **Onboarding:** four animated intro slides, then sign in with Google, then a quick setup screen.
- **Try the demo:** one tap, no sign-up. Each visitor gets a private copy of three demo groups that
  deletes itself after 24 hours.
- **Private accounts:** anyone can sign up with Google, and each account only ever sees its own data.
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
| Auth | Better Auth (Google OAuth + anonymous guest sessions) |
| Database | SQLite via `better-sqlite3` |
| Tests | Vitest |

## Getting started

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill it in (see below)
npm run dev                  # http://localhost:3000 (creates the database on first run)
npm test                     # money math + account isolation tests
npm run db:reset             # wipe all accounts and data
```

### Google sign-in setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. **APIs & Services → OAuth consent screen:** choose *External*, name it *Divider*, add your email, and
   publish the app so any Google account can sign in. The basic email/profile scopes need no review.
3. **Credentials → Create credentials → OAuth client ID → Web application.** Add the authorized redirect
   URI `http://localhost:3000/api/auth/callback/google`.
4. Put the client ID and secret into `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, along
   with a random `BETTER_AUTH_SECRET`.

The demo works without any Google setup.

The database lives at `data/divider.db` (git-ignored). To use a different path, set `DIVIDER_DB_PATH`.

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

## How accounts stay private

- Every person and group row carries an `owner_id` (the signed-in user). Every read in
  `src/lib/queries.ts` filters by it.
- Every server action in `src/app/actions.ts` re-checks the session and verifies that each id sent from the
  browser belongs to the caller.
- `src/proxy.ts` sends signed-out visitors to `/welcome`. Pages still verify the session on the server.

## Project structure

```
src/
  app/
    welcome/           intro slides + sign-in + "Try the demo"
    setup/             first-login setup
    actions.ts         every write, each one ownership-checked
    api/auth/          Better Auth endpoints
  components/          UI: ExpenseForm, PeoplePicker, Sheet, BottomNav…
  lib/
    splits.ts          split algorithms (pure, tested)
    balances.ts        net, simplified and pairwise debts (pure, tested)
    auth.ts            Better Auth config (Google + guest)
    session.ts         requireUser() for pages and actions
    queries.ts         per-account read models
    demo.ts            demo data for guest accounts
    accounts.ts        account data deletion + 24-hour demo cleanup
  proxy.ts             redirects signed-out visitors
```

## Roadmap

- [x] **v1: local.** Groups, splits, balances, settle up.
- [x] **v1.5: accounts.** Intro tutorial, Google sign-up, private data, guest demo.
- [ ] **v2: cloud.** Deploy, swap SQLite for hosted Postgres.
- [ ] **v3: friends.** Invites and shared access to groups.
