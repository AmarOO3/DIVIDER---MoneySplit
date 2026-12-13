/**
 * Database helpers.
 *   npm run db:migrate   create/update all tables (runs before `dev` and `build`)
 *   npm run db:reset     wipe all accounts and all data
 */
import { loadEnvConfig } from "@next/env";

async function main() {
  loadEnvConfig(process.cwd());
  // Import after env is loaded so the db and auth config see it.
  const { db } = await import("../src/lib/db");
  const { migrate } = await import("../src/lib/schema");
  const { auth } = await import("../src/lib/auth");
  const { getMigrations } = await import("better-auth/db/migration");

  const migrateAll = async () => {
    const { runMigrations, toBeCreated, toBeAdded } = await getMigrations(auth.options);
    await runMigrations();
    await migrate(db);
    return toBeCreated.length + toBeAdded.length;
  };

  const cmd = process.argv[2];
  if (cmd === "migrate") {
    const changed = await migrateAll();
    console.log(`Database ready${changed ? ` (${changed} sign-in table change(s))` : ""}.`);
  } else if (cmd === "reset") {
    await migrateAll();
    await db.query(`TRUNCATE expense_groups, members, expenses, expense_payers, expense_shares,
      settlements, profiles, "session", "account", "verification", "user" CASCADE`);
    console.log("All accounts and data wiped.");
  } else {
    console.log("Usage: tsx scripts/db.ts <migrate|reset>");
    process.exit(1);
  }
  await db.pool?.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
