import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { prepareSchema } from "./schema";

function open(): Database.Database {
  const file =
    process.env.DIVIDER_DB_PATH ?? path.join(process.cwd(), "data", "divider.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });

  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  prepareSchema(db);
  return db;
}

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __dividerDb?: Database.Database };
export const db = globalForDb.__dividerDb ?? open();
if (process.env.NODE_ENV !== "production") globalForDb.__dividerDb = db;
