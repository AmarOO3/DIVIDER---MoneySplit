import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page reads live data from SQLite, so we render on each request
  // instead of using Cache Components / partial prefetching.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
