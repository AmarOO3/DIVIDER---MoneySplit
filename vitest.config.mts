import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    // Tests never touch your real data file.
    env: { DIVIDER_DB_PATH: ":memory:" },
  },
});
