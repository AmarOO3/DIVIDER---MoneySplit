import { db } from "./db";

/** Deletes every group and person that belongs to one account. */
export function deleteOwnerData(ownerId: string) {
  db.transaction(() => {
    // Groups cascade to members, expenses, payers, shares and settlements.
    db.prepare("DELETE FROM expense_groups WHERE owner_id = ?").run(ownerId);
    db.prepare("DELETE FROM people WHERE owner_id = ?").run(ownerId);
  })();
}

export const DEMO_TTL_MS = 24 * 60 * 60 * 1000;

/** Removes guest-demo accounts (and their data) older than 24 hours. Returns how many were removed. */
export function cleanupExpiredDemos(now = Date.now()): number {
  let rows: { id: string; createdAt: string | number }[];
  try {
    rows = db.prepare(`SELECT id, createdAt FROM "user" WHERE isAnonymous = 1`).all() as typeof rows;
  } catch {
    return 0; // auth tables not created yet
  }
  const expired = rows.filter((r) => now - new Date(r.createdAt).getTime() > DEMO_TTL_MS);
  db.transaction(() => {
    for (const { id } of expired) {
      deleteOwnerData(id);
      db.prepare(`DELETE FROM "session" WHERE userId = ?`).run(id);
      db.prepare(`DELETE FROM "account" WHERE userId = ?`).run(id);
      db.prepare(`DELETE FROM "user" WHERE id = ?`).run(id);
    }
  })();
  return expired.length;
}
