import { all, db } from "./db";

/**
 * Deletes one account's data: the groups it created (with everything in them)
 * and its profile. In groups other people made, its member rows turn back into
 * plain names so their ledgers stay intact.
 */
export async function deleteOwnerData(userId: string) {
  await db.transaction(async (tx) => {
    // Groups cascade to members, expenses, payers, shares and settlements.
    await tx.query("DELETE FROM expense_groups WHERE created_by = $1", [userId]);
    await tx.query("UPDATE members SET user_id = NULL WHERE user_id = $1", [userId]);
    await tx.query("DELETE FROM profiles WHERE user_id = $1", [userId]);
  });
}

export const DEMO_TTL_MS = 24 * 60 * 60 * 1000;

/** Removes guest-demo accounts (and their data) older than 24 hours. Returns how many were removed. */
export async function cleanupExpiredDemos(now = Date.now()): Promise<number> {
  const cutoff = new Date(now - DEMO_TTL_MS);
  let expired: { id: string }[];
  try {
    expired = await all<{ id: string }>(
      `SELECT id FROM "user" WHERE "isAnonymous" = true AND "createdAt" < $1`,
      [cutoff],
    );
  } catch {
    return 0; // auth tables not created yet
  }
  for (const { id } of expired) {
    await deleteOwnerData(id);
    // Sessions and linked accounts are removed with the user (foreign keys cascade).
    await db.query(`DELETE FROM "session" WHERE "userId" = $1`, [id]);
    await db.query(`DELETE FROM "account" WHERE "userId" = $1`, [id]);
    await db.query(`DELETE FROM "user" WHERE id = $1`, [id]);
  }
  return expired.length;
}
