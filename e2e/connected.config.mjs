// Browser tests of a site with everything switched on: sign-in, accounts, Around You, AI search, the
// music sign-ins, room codes, leaderboards in Redis and the sound service. Build it first with
// `npm run build:connected`. Every service behind it is a stand-in (connected/fake-services.mjs).
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { NOTES, SETTINGS } from "./connected/settings.mjs";
import { soundOk } from "./tests/fixtures.mjs";

const port = Number(process.env.E2E_PORT ?? 3110);
const channel = process.env.E2E_BROWSER;

// Once per run (this file is read again by every worker): keys Google could sign with, and fresh notes.
if (!process.env.E2E_GOOGLE_KEY) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.E2E_GOOGLE_KEY = privateKey.export({ type: "pkcs8", format: "pem" });
  rmSync(NOTES, { recursive: true, force: true });
  mkdirSync(NOTES, { recursive: true });
  writeFileSync(join(NOTES, "google-keys.json"), JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" }] }));
  writeFileSync(join(NOTES, "sound.json"), JSON.stringify(soundOk));
}

export default defineConfig({
  testDir: "connected",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Longer than a busy machine pauses for.
  expect: { timeout: 10_000 },
  timeout: 60_000,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://127.0.0.1:${port}`, channel, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", testIgnore: /outage/, use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1360, height: 900 } } },
    { name: "phone", testIgnore: /outage/, use: { ...devices["Pixel 7"], channel } },
    // The games as the plain site tests them, their leaderboards in Redis.
    { name: "games", testDir: "tests", testMatch: /features/, grep: /Games/, use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1360, height: 900 } } },
    // Last, alone: it takes storage down for the whole server.
    { name: "outage", testMatch: /outage/, dependencies: ["desktop", "phone", "games"], use: { ...devices["Desktop Chrome"], channel } },
  ],
  webServer: {
    command: `npx next start -H 127.0.0.1 -p ${port}`,
    cwd: "..",
    url: `http://127.0.0.1:${port}/discover`,
    reuseExistingServer: false,
    env: { ...SETTINGS, FAKE_NOTES: NOTES, NODE_OPTIONS: `--import ${pathToFileURL(join(import.meta.dirname, "connected", "fake-services.mjs")).href}` },
    timeout: 60_000,
  },
});
