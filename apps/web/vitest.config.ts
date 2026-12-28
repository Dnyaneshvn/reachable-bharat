import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["**/*.test.ts"],
    exclude: ["node_modules", ".next"],
    // Keep the 2,000-shop mark test within its timeout while the UI suites load.
    maxWorkers: 4,
  },
});
