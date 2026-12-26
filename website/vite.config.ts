import { defineConfig } from "vitest/config";
import { contentSecurityPolicy, serviceWorker } from "./vite-plugins.ts";

export default defineConfig({
  // Relative links, so the site works at /Seminar_Day_Planner/ and on a custom domain.
  base: "./",
  plugins: [contentSecurityPolicy(), serviceWorker()],
  build: { target: "es2022", assetsInlineLimit: 0 },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
  server: { fs: { allow: [".."] } }, // The demo files and templates live in the repository root.
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/parity/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    testTimeout: 60_000,
  },
});
