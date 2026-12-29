import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // .tsx tests render real components in JSDOM; each one opts in with `// @vitest-environment jsdom`
  test: { environment: "node", include: ["lib/**/*.test.ts", "app/**/*.test.tsx", "components/**/*.test.tsx"] },
});
