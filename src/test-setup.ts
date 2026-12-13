import { beforeAll } from "vitest";
import { db } from "./lib/db";
import { migrate } from "./lib/schema";

// App tables, plus a minimal stand-in for Better Auth's tables (the real ones
// come from `npm run db:migrate`).
beforeAll(async () => {
  await migrate(db);
  await db.query(`CREATE TABLE IF NOT EXISTS "user" (id TEXT PRIMARY KEY, "createdAt" TIMESTAMPTZ NOT NULL, "isAnonymous" BOOLEAN)`);
  await db.query(`CREATE TABLE IF NOT EXISTS "session" (id TEXT PRIMARY KEY, "userId" TEXT NOT NULL)`);
  await db.query(`CREATE TABLE IF NOT EXISTS "account" (id TEXT PRIMARY KEY, "userId" TEXT NOT NULL)`);
});
