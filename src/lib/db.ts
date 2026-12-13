import { Pool, type PoolClient } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import type { PGlite as PGliteDb } from "@electric-sql/pglite";

/**
 * Postgres access. In production this is Neon (DATABASE_URL from Vercel);
 * locally it's any Postgres, e.g. `npm run db:local` (PGlite on port 5433).
 * Tests set DATABASE_URL=pglite://memory and get an in-process database.
 */
export type Row = Record<string, unknown>;

export interface Queryable {
  /** Runs one statement with $1, $2… parameters. */
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
}

export interface Database extends Queryable {
  /** Runs `fn` in a transaction: all of it commits, or none of it. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** The pg Pool, for Better Auth (absent in in-process test mode). */
  pool?: Pool;
}

function fromPool(pool: Pool): Database {
  const wrap = (c: Pool | PoolClient): Queryable => ({
    async query<T extends Row>(text: string, params: unknown[] = []) {
      const res = await c.query(text, params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? 0 };
    },
  });
  return {
    ...wrap(pool),
    pool,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn(wrap(client));
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

async function fromPglite(): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  // PGlite runs one statement at a time, so transactions are serialized.
  let queue: Promise<unknown> = Promise.resolve();
  const q = (c: Pick<PGliteDb, "query">): Queryable => ({
    async query<T extends Row>(text: string, params: unknown[] = []) {
      const res = await c.query<T>(text, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
  });
  return {
    ...q(pg),
    transaction(fn) {
      const run = queue.then(() => pg.transaction((tx) => fn(q(tx))));
      queue = run.catch(() => {});
      return run;
    },
  };
}

function open(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See README → Getting started.");
  if (url.startsWith("pglite:")) {
    // Lazily resolved so the import never reaches the production bundle path.
    const ready = fromPglite();
    return {
      query: (t, p) => ready.then((d) => d.query(t, p)),
      transaction: (fn) => ready.then((d) => d.transaction(fn)),
    } as Database;
  }
  const pool = new Pool({
    connectionString: url,
    max: 5,
    // Neon and other hosted Postgres need TLS; a local server doesn't.
    ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: true },
  });
  // On Vercel, close idle connections before a function instance is suspended.
  if (process.env.VERCEL) attachDatabasePool(pool);
  return fromPool(pool);
}

// Reuse one pool across hot reloads in development.
const globalForDb = globalThis as unknown as { __dividerDb?: Database };
export const db = globalForDb.__dividerDb ?? open();
if (process.env.NODE_ENV !== "production") globalForDb.__dividerDb = db;

/** First row or null. */
export async function one<T extends Row>(text: string, params?: unknown[], c: Queryable = db): Promise<T | null> {
  return (await c.query<T>(text, params)).rows[0] ?? null;
}

/** All rows. */
export async function all<T extends Row>(text: string, params?: unknown[], c: Queryable = db): Promise<T[]> {
  return (await c.query<T>(text, params)).rows;
}
