import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { ensureProfile, type Profile } from "./queries";

/** The Better Auth session for this request (memoized per request). */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

export type CurrentUser = {
  userId: string;
  email: string;
  isGuest: boolean;
  profile: Profile;
};

/**
 * Use at the top of every page and server action that touches data.
 * Sends signed-out visitors to /welcome; otherwise returns the account and its profile.
 */
export async function requireUser(): Promise<CurrentUser> {
  const session = await getSession();
  if (!session) redirect("/welcome");
  const { user } = session;
  const isGuest = Boolean((user as { isAnonymous?: boolean | null }).isAnonymous);
  return {
    userId: user.id,
    email: user.email,
    isGuest,
    profile: ensureProfile(user.id, isGuest ? "You" : user.name, user.image ?? null),
  };
}
