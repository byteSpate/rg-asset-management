import { defineConfig } from "vitest/config"

// Integration tests: real Postgres (docker compose, port 5433, db assets_test).
// globalSetup applies migrations; each file resets tables in beforeEach.
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    testTimeout: 30000,
    include: ["**/*.int.test.ts"],
    exclude: ["**/node_modules/**"],
    setupFiles: ["./src/test/setup.int.ts"],
    globalSetup: ["./src/test/global-setup.int.ts"],
    fileParallelism: false,
  },
})
