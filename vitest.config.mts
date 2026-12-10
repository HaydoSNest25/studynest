import { defineConfig } from "vitest/config";
import path from "node:path";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
};

export default defineConfig({
  resolve: { alias },
  test: {
    coverage: { provider: "v8", include: ["src/lib/**", "src/modules/**"] },
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["src/**/*.test.ts"], exclude: ["src/**/*.db.test.ts"] } },
      // Database tests need TEST_DATABASE_URL pointing at a throwaway *_test database.
      { resolve: { alias }, test: { name: "db", include: ["src/**/*.db.test.ts"], fileParallelism: false } },
    ],
  },
});
