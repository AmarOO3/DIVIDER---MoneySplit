# Divider

**Split shared expenses with friends. No ads, no daily limits.**

Divider is a mobile-first expense splitter. You add groups, log who paid for what,
and it works out who owes whom, with the fewest payments needed to settle up.

## Features

- **Onboarding:** four animated intro slides, then sign in with Google, then a quick setup screen.
- **Try the demo:** one tap, no sign-up. Each visitor gets a private copy of three demo groups that
  deletes itself after 24 hours.
- **Shared groups:** invite friends with a link. They sign in with Google, tap "That's me" on their name,
  and every expense already under that name becomes theirs. From then on everyone sees the same group.
- **Roles:** the group's creator is its admin. Members add expenses and payments, edit or delete their
  own, add people and share the link. Only the admin changes other people's entries, resets the link,
  removes people, toggles simplify or deletes the group.
- **Leave or remove** people once their balance in the group is â‚¹0, so no debt disappears.
- **Live updates:** open group and home screens refresh themselves every 10 seconds.
- Friends who haven't joined yet are just names, so you can start splitting before anyone signs up.
- **Five ways to split:** equally, exact amounts, percentages, shares (e.g. 2:1), and itemized bills
  (who had which dish).
- **Live preview** while you type: each person's share, plus "â‚¹X left" or "% left" hints.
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
npm test                     # money math, privacy, sharing, migration
npm run db:reset             # wipe all accounts and data
npm run share                # public link for friends (see "Sharing before deploying")
```

### Google sign-in setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. **APIs & Services â†’ OAuth consent screen:** choose *External*, name it *Divider*, add your email, and
   publish the app so any Google account can sign in. The basic email/profile scopes need no review.
3. **Credentials â†’ Create credentials â†’ OAuth client ID â†’ Web application.** Add the authorized redirect
   URIs `http://localhost:3000/api/auth/callback/google` and, for sharing,
   `https://<your-ngrok-domain>/api/auth/callback/google`.
4. Put the client ID and secret into `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, along
   with a random `BETTER_AUTH_SECRET`.

The demo works without any Google setup.

### Sharing before deploying

Invite links need an address your friends' phones can reach. Until the app is deployed, a free
[ngrok](https://ngrok.com) tunnel gives your laptop a fixed public address:

1. Sign up at ngrok.com, claim your free static domain, and run `ngrok config add-authtoken <token>`.
2. Set `PUBLIC_URL=https://<your-domain>` in `.env.local` and add its callback URI in Google Cloud (above).
3. Run `npm run dev` and, in a second terminal, `npm run share`. Open the app at the public address and
   share invite links from there. It only works while your laptop is on.

Sign-in works on both localhost and the public address (Better Auth picks the host per request).

The database lives at `data/divider.db` (git-ignored). To use a different path, set `DIVIDER_DB_PATH`.

## How the money math works

All amounts are stored as **whole paise (integers)**, never floating-point rupees, so totals can't drift.

- **Splitting** (`src/lib/splits.ts`) uses the *largest remainder method*: everyone gets the floor of their
  exact share, and leftover paise go to the largest fractional parts. â‚¹100 split three ways becomes
  â‚¹33.34 / â‚¹33.33 / â‚¹33.33, with the extra paisa going to whoever paid.
- **Net balances** (`src/lib/balances.ts`): for each person, what they paid minus their share, adjusted by
  settle-up payments. The balances always sum to zero.
- **Simplify debts:** repeatedly match whoever owes the most with whoever is owed the most. This takes at
  most *n âˆ’ 1* payments for *n* people.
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
- The database upgrades itself: `src/lib/schema.ts` migrated the single-owner layout to shared
  members in place, with a test proving every balance stays identical.

## Project structure

```
src/
  app/
    welcome/           intro slides + sign-in + "Try the demo"
    join/[token]/      invite link landing: "That's me" and join
    setup/             first-login setup
    actions.ts         every write, each one ownership-checked
    api/auth/          Better Auth endpoints
  components/          UI: ExpenseForm, PeoplePicker, Sheet, BottomNavâ€¦
  lib/
    splits.ts          split algorithms (pure, tested)
    balances.ts        net, simplified and pairwise debts (pure, tested)
    auth.ts            Better Auth config (Google + guest)
    session.ts         requireUser() for pages and actions
    schema.ts          tables + in-place migrations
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
- [ ] **v2: cloud.** Deploy for good, swap SQLite for a hosted database.
