// Checks a deployed site, feature by feature, with its real services: LIVE_URL=https://… npm run
// test:live. What needs a setting the site doesn't have is skipped, naming the setting. One test at a
// time: the site asks MusicBrainz, which allows about one request a second.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "live",
  workers: 1,
  retries: 1,
  timeout: 120_000,
  expect: { timeout: 40_000 },
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: process.env.LIVE_URL ?? "https://songnexus-five.vercel.app", channel: process.env.E2E_BROWSER, viewport: { width: 1360, height: 900 } },
});
