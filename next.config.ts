import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page reads live data from SQLite, so we render on each request
  // instead of using Cache Components / partial prefetching.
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
