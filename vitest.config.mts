import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    // Each test file gets a fresh in-process Postgres (PGlite), never your real data.
    env: { DATABASE_URL: "pglite://memory" },
    setupFiles: ["./src/test-setup.ts"],
  },
});
