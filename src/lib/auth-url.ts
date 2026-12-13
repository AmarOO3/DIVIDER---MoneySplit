/** The origin (scheme + host) of a URL or bare host name, or undefined if it isn't one. */
export function originOf(value: string | undefined): string | undefined {
  const v = value?.trim().replace(/^["']|["']$/g, "").trim();
  if (!v) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return url.hostname.includes(".") || url.hostname === "localhost" ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

type Env = Partial<Record<string, string>>;

/**
 * Where the app lives, and which addresses may call its auth endpoints.
 *
 * On Vercel the production domain comes from Vercel itself
 * (VERCEL_PROJECT_PRODUCTION_URL), so a mistyped BETTER_AUTH_URL can't break
 * sign-in. Elsewhere BETTER_AUTH_URL is used, defaulting to localhost.
 */
export function resolveAuthURLs(env: Env) {
  const configured = originOf(env.BETTER_AUTH_URL);
  const production = originOf(env.VERCEL_PROJECT_PRODUCTION_URL);
  const baseURL =
    (env.VERCEL_ENV === "production" && production) || configured || production || "http://localhost:3000";

  const trustedOrigins = [
    ...new Set(
      [baseURL, production, originOf(env.VERCEL_URL), originOf(env.VERCEL_BRANCH_URL)].filter(
        (o): o is string => Boolean(o),
      ),
    ),
  ];
  const warning =
    env.BETTER_AUTH_URL && configured !== baseURL
      ? `BETTER_AUTH_URL (${JSON.stringify(env.BETTER_AUTH_URL)}) doesn't match this deployment; using ${baseURL}`
      : undefined;
  return { baseURL, trustedOrigins, warning };
}
