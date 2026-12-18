import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: "./",
    include: ["**/*.e2e-spec.ts"],
    testTimeout: 20_000,
    // Never the real project, whatever .env says
    env: {
      FIREBASE_PROJECT_ID: "demo-pretty-little-picks",
      FIREBASE_STORAGE_BUCKET: "demo-pretty-little-picks.appspot.com",
    },
  },
});
