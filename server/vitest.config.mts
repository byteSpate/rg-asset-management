import { defineConfig } from "vitest/config"

// Unit + route tests: no database. Integration tests (*.int.test.ts) run
// separately via vitest.int.config.ts against a real Postgres.
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    testTimeout: 15000,
    setupFiles: ["./src/test/setup.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/*.int.test.ts"],
  },
})
