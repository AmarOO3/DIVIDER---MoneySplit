import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // In-process Postgres used only by tests and never in production; keep it out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  images: {
    // Google profile photos.
    remotePatterns: [{ protocol: "https", hostname: "lh3.googleusercontent.com" }],
  },
  turbopack: {
    // This folder is the project root (silences a warning about a stray lockfile higher up).
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
