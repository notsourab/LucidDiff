import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/server/**"],
      // The command only parses flags and opens a browser; it is exercised by hand.
      exclude: ["src/server/cli.ts"],
      thresholds: { lines: 80 },
    },
  },
});
