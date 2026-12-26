import { defineConfig, devices } from "@playwright/test";

/** Tests the built site, at the same path GitHub Pages serves it from. Run "npm run build" first. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,
  use: { baseURL: "http://localhost:4173/Seminar_Day_Planner/" },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: {
    command: "npm run preview",
    url: "http://localhost:4173/Seminar_Day_Planner/",
    reuseExistingServer: !process.env.CI,
  },
});
