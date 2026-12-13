/**
 * Database helpers.
 *   npm run db:migrate   create/update the sign-in tables (also runs before `npm run dev`)
 *   npm run db:reset     wipe all accounts and all data
 */
import { loadEnvConfig } from "@next/env";

async function main() {
  loadEnvConfig(process.cwd());
  // Import after env is loaded so the auth config sees it.
  const { db } = await import("../src/lib/db");
  const { auth } = await import("../src/lib/auth");
  const { getMigrations } = await import("better-auth/db/migration");

  const cmd = process.argv[2];
  if (cmd === "migrate") {
    const { runMigrations, toBeCreated, toBeAdded } = await getMigrations(auth.options);
    await runMigrations();
    const changed = toBeCreated.length + toBeAdded.length;
    console.log(changed ? `Sign-in tables updated (${changed} change(s)).` : "Sign-in tables up to date.");
  } else if (cmd === "reset") {
    const { runMigrations } = await getMigrations(auth.options);
    await runMigrations();
    db.exec(`
      DELETE FROM expense_groups;
      DELETE FROM profiles;
      DELETE FROM "session";
      DELETE FROM "account";
      DELETE FROM "verification";
      DELETE FROM "user";
    `);
    console.log("All accounts and data wiped.");
  } else {
    console.log("Usage: tsx scripts/db.ts <migrate|reset>");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
