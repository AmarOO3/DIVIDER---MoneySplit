import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { db } from "./db";
import { deleteOwnerData } from "./accounts";
import { resolveAuthURLs } from "./auth-url";

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

/** True once the Google OAuth client is configured. */
export const googleEnabled = Boolean(googleId && googleSecret);

// The app's public address and the addresses allowed to call auth (see auth-url.ts).
const { baseURL, trustedOrigins, warning } = resolveAuthURLs(process.env);
if (warning) console.warn(`[auth] ${warning}`);

export const auth = betterAuth({
  database: db.pool!,
  baseURL,
  trustedOrigins,
  secret: process.env.BETTER_AUTH_SECRET,
  socialProviders: googleEnabled
    ? { google: { clientId: googleId!, clientSecret: googleSecret!, prompt: "select_account" } }
    : {},
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh once a day
  },
  // Stored in the database so limits hold across serverless instances.
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      // Each demo creates an account. Short window, so a shared Wi-Fi or a few
      // failed tries can't lock people out for long.
      "/sign-in/anonymous": { window: 10 * 60, max: 10 },
      "/sign-in/social": { window: 60, max: 10 },
    },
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
