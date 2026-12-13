import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { db } from "./db";
import { deleteOwnerData } from "./accounts";

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

/** True once the Google OAuth client is configured. */
export const googleEnabled = Boolean(googleId && googleSecret);

/**
 * The app's public address: BETTER_AUTH_URL if set, else the production domain
 * Vercel provides automatically, else localhost for development.
 */
const baseURL =
  process.env.BETTER_AUTH_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

// Vercel's per-deployment and per-branch addresses also serve the app.
const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
  .filter(Boolean)
  .map((host) => `https://${host}`);

export const auth = betterAuth({
  database: db.pool!,
  baseURL,
  trustedOrigins: vercelOrigins,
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
      // Each demo creates an account, so keep it to a few per visitor per hour.
      "/sign-in/anonymous": { window: 60 * 60, max: 5 },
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
