import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { db } from "./db";
import { deleteOwnerData } from "./accounts";

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

/** True once the Google OAuth client is set in .env.local. */
export const googleEnabled = Boolean(googleId && googleSecret);

// The app answers on localhost and, while sharing, on a public tunnel address
// (PUBLIC_URL, e.g. https://divider-xyz.ngrok-free.app). Sign-in works on both:
// Better Auth builds its URLs from whichever of these hosts the request came to.
const LOCAL_URL = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const PUBLIC_URL = process.env.PUBLIC_URL?.replace(/\/$/, "") || undefined;
const hostOf = (url: string) => new URL(url).host;

export const auth = betterAuth({
  database: db,
  baseURL: {
    allowedHosts: [hostOf(LOCAL_URL), ...(PUBLIC_URL ? [hostOf(PUBLIC_URL)] : [])],
    fallback: LOCAL_URL,
  },
  trustedOrigins: [LOCAL_URL, ...(PUBLIC_URL ? [PUBLIC_URL] : [])],
  // ngrok tells us the original https protocol through X-Forwarded-Proto.
  advanced: { trustedProxyHeaders: true },
  secret: process.env.BETTER_AUTH_SECRET,
  socialProviders: googleEnabled
    ? { google: { clientId: googleId!, clientSecret: googleSecret!, prompt: "select_account" } }
    : {},
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh once a day
  },
  plugins: [
    // "Try the demo": a throwaway guest account.
    anonymous({
      emailDomainName: "demo.divider.invalid",
      generateName: () => "Guest",
      // A guest who then signs in with Google starts clean; drop the demo data.
      onLinkAccount: ({ anonymousUser }) => deleteOwnerData(anonymousUser.user.id),
    }),
    nextCookies(), // must be last: lets server actions set auth cookies
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
