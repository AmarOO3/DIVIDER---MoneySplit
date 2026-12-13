import { describe, expect, it } from "vitest";
import { originOf, resolveAuthURLs } from "./auth-url";

const prod = "divider-money-split.vercel.app";

describe("originOf", () => {
  it("accepts full URLs, bare hosts, quotes, spaces and trailing slashes", () => {
    for (const v of [`https://${prod}`, `https://${prod}/`, prod, ` "https://${prod}/" `, `https://${prod}/api/auth`]) {
      expect(originOf(v)).toBe(`https://${prod}`);
    }
    expect(originOf("http://localhost:3000")).toBe("http://localhost:3000");
  });

  it("rejects things that aren't addresses", () => {
    for (const v of [undefined, "", "   ", "aB3xYz-not-a-url_9Qw", "https://"]) expect(originOf(v)).toBeUndefined();
  });
});

describe("resolveAuthURLs", () => {
  it("uses Vercel's production domain in production, whatever BETTER_AUTH_URL says", () => {
    for (const typed of [undefined, `https://${prod}`, "https://YOUR-DOMAIN", "pasted-the-secret-here"]) {
      const r = resolveAuthURLs({
        VERCEL_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: prod,
        VERCEL_URL: "divider-money-split-abc123.vercel.app",
        BETTER_AUTH_URL: typed,
      });
      expect(r.baseURL).toBe(`https://${prod}`);
      expect(r.trustedOrigins).toEqual([`https://${prod}`, "https://divider-money-split-abc123.vercel.app"]);
      expect(Boolean(r.warning)).toBe(typed !== undefined && typed !== `https://${prod}`);
    }
  });

  it("uses BETTER_AUTH_URL locally, defaulting to localhost", () => {
    expect(resolveAuthURLs({}).baseURL).toBe("http://localhost:3000");
    expect(resolveAuthURLs({ BETTER_AUTH_URL: "http://localhost:3001/" }).baseURL).toBe("http://localhost:3001");
  });
});
