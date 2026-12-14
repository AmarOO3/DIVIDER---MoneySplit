# Divider

**Split shared expenses with friends. No ads, no daily limits.**

Divider is a mobile-first expense splitter. You add groups, log who paid for what,
and it works out who owes whom, with the fewest payments needed to settle up.

**Live:** [divider-money-split.vercel.app](https://divider-money-split.vercel.app) · try the demo, no sign-up needed.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/welcome.png" width="200" alt="Welcome slides: split bills, not friendships"><br><sub>Welcome</sub></td>
    <td align="center"><img src="docs/screenshots/home.png" width="200" alt="Home: overall balance, what you get back and pay back, balances by friend"><br><sub>Home</sub></td>
    <td align="center"><img src="docs/screenshots/group.png" width="200" alt="A group: who owes whom, with simplify debts on"><br><sub>Group</sub></td>
    <td align="center"><img src="docs/screenshots/add-expense.png" width="200" alt="Add an expense: who paid and five ways to split"><br><sub>Add expense</sub></td>
  </tr>
</table>

## Features

- **Onboarding:** four animated intro slides, then sign in with Google, then a quick setup screen.
- **Try the demo:** one tap, no sign-up. Each visitor gets a private copy of three demo groups that
  deletes itself after 24 hours.
- **Shared groups:** invite friends with a link. They sign in with Google, tap "That's me" on their name,
  and every expense already under that name becomes theirs. From then on everyone sees the same group.
- **Roles:** the group's creator is its admin. Members add expenses and payments, edit or delete their
  own, add people and share the link. Only the admin changes other people's entries, resets the link,
  removes people, toggles simplify or deletes the group.
- **Leave or remove** people once their balance in the group is ₹0, so no debt disappears.
- **Live updates:** open group and home screens refresh themselves every 10 seconds.
- Friends who haven't joined yet are just names, so you can start splitting before anyone signs up.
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
| Database | Postgres: Neon in production, PGlite locally and in tests |
| Hosting | Vercel (Singapore region, next to the database) |
| Tests | Vitest |

## Getting started

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill it in (see below)
npm run db:local             # terminal 1: local Postgres on port 5433 (data in ./data, git-ignored)
npm run dev                  # terminal 2: http://localhost:3000 (creates the tables first)
npm test                     # money math, privacy, sharing (uses an in-memory Postgres)
npm run db:reset             # wipe all accounts and data
```

`npm run db:local` runs [PGlite](https://pglite.dev), a full Postgres in one process, so there is nothing
to install. Any other Postgres works too: point `DATABASE_URL` at it.

### Google sign-in setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. **APIs & Services → OAuth consent screen:** choose *External*, name it *Divider*, add your email, and
   publish the app so any Google account can sign in. The basic email/profile scopes need no review.
3. **Credentials → Create credentials → OAuth client ID → Web application.** Add the authorized redirect
   URIs `http://localhost:3000/api/auth/callback/google` and
   `https://<your-app>.vercel.app/api/auth/callback/google`.
4. Put the client ID and secret into `.env.local` (and Vercel, below) as `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`, along with a random `BETTER_AUTH_SECRET`.

The demo works without any Google setup.

## Deploying (Vercel + Neon, free tiers)

1. **Vercel:** sign in with GitHub at [vercel.com](https://vercel.com) and import this repository. Keep the
   default settings: `npm run build` creates or updates the database tables, then builds the app.
2. **Database:** in the Vercel project, open **Storage → Create → Neon** and pick the Singapore region
   (`aws-ap-southeast-1`), next to the app's `sin1` region set in `vercel.json`. Connecting it adds
   `DATABASE_URL` to the project.
3. **Environment variables** (Settings → Environment Variables): `BETTER_AUTH_SECRET` (a new random
   value), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The app's address comes from Vercel itself
   (`VERCEL_PROJECT_PRODUCTION_URL`), so `BETTER_AUTH_URL` is only needed off Vercel.
4. **Redeploy** so the build sees the database and the variables.

In production, Better Auth rate-limits sign-ins (stored in Postgres, so the limits hold across serverless
instances). "Try the demo" allows 10 new guests per visitor every 10 minutes.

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

## How sharing works

- A **member** is a person inside one group (`members` table). A member is either a plain name or
  linked to an account (`user_id`). Joining by link with "That's me" fills in `user_id` on that row, so
  their past expenses don't move.
- **Access rule:** you can see a group only if you have an active member row in it. Every read in
  `src/lib/queries.ts` goes through that check.
- **Permissions** live in one pure function, `can()` in `src/lib/permissions.ts`, used by both the server
  actions (to enforce) and the screens (to hide buttons).
- Every server action re-checks the session, the membership and the role. Ids from the browser are
  never trusted.
- Multi-step writes (creating a group, saving an expense with its shares, joining) run in a single
  Postgres transaction.
- Dashboards load every group's ledger in a fixed handful of queries (`= ANY($1)`), however many groups
  you have, since each query is a network hop to the database.

## Project structure

```
src/
  app/
    welcome/           intro slides + sign-in + "Try the demo"
    join/[token]/      invite link landing: "That's me" and join
    setup/             first-login setup
    actions.ts         every write, each one permission-checked
    api/auth/          Better Auth endpoints
  components/          UI: ExpenseForm, PeoplePicker, Sheet, BottomNav…
  lib/
    splits.ts          split algorithms (pure, tested)
    balances.ts        net, simplified and pairwise debts (pure, tested)
    auth.ts            Better Auth config (Google + guest)
    session.ts         requireUser() for pages and actions
    db.ts              Postgres pool (Neon) or in-process PGlite (tests)
    schema.ts          tables, created by `npm run db:migrate`
    permissions.ts     who can do what in a group (pure, tested)
    membership.ts      invites, joining, leaving, removing (tested)
    queries.ts         membership-scoped read models
    demo.ts            demo data for guest accounts
    accounts.ts        account data deletion + 24-hour demo cleanup
  proxy.ts             redirects signed-out visitors
```

## Roadmap

- [x] **v1: local.** Groups, splits, balances, settle up.
- [x] **v1.5: accounts.** Intro tutorial, Google sign-up, private data, guest demo.
- [x] **v3: friends.** Invite links, shared groups, roles, live updates.
- [x] **v2: cloud.** Postgres (Neon) on Vercel, Google sign-in in production, rate limits.
