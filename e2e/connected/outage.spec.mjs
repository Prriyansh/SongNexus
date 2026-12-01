// Storage down for the whole server, which is why this runs last and alone: what doesn't need it goes
// on, what does says so, and it all comes back. Then: was anything asked that has no stand-in?
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../tests/page.mjs";
import { googleAnswers, someone, tokenFor } from "./people.mjs";
import { NOTES } from "./settings.mjs";

const DOWN = join(NOTES, "redis-down");
test.describe.configure({ mode: "serial" });
test.afterEach(() => rmSync(DOWN, { force: true }));

test("without storage, the games, Library and Discover go on", async ({ page, allowed }) => {
  allowed.push(/Failed to load resource/);
  writeFileSync(DOWN, "");
  await page.goto("/discover/games/connect");
  const start = (await page.locator(".dx-connect-face > span:last-child").filter({ visible: true }).first().textContent()).trim();
  expect(start).not.toBe("");
  await page.getByRole("combobox").first().fill("abba");
  await page.locator("[role=option]").filter({ visible: true }).first().waitFor();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toContainText(/ABBA/);
  await page.goto("/discover/library");
  await page.getByRole("button", { name: /^ListenBrainz/ }).click();
  await page.getByLabel(/ListenBrainz username/).fill("rob");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByLabel("ListenBrainz: rob")).toContainText("120 plays");
  await page.goto("/discover/ask?q=Who%20produced%20Umbrella%3F");
  await expect(page.locator("h2.dx-answer").filter({ visible: true })).toHaveText("Who produced “Umbrella”");
});

test("signing in says it couldn't, and works once storage is back", async ({ page, allowed }) => {
  allowed.push(/Failed to load resource/);
  writeFileSync(DOWN, "");
  const ada = someone("After The Outage");
  await googleAnswers(page, tokenFor(ada));
  await page.goto("/discover/you");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.locator("main [role=alert]").first()).toBeVisible();
  rmSync(DOWN);
  await page.reload();
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.locator(".dx-you")).toContainText("After The Outage");
});

test("the server asked nothing outside that isn't known about", () => {
  const log = join(NOTES, "unexpected.log");
  expect(existsSync(log) ? readFileSync(log, "utf8") : "").toBe("");
});
