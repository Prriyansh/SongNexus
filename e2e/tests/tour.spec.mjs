// The walkthrough as a first-time visitor meets it: it opens by itself once, lights up each part of
// the app in turn across both halves, and closes from its corner.
import { expect, test } from "./page.mjs";

const bubble = (page) => page.getByRole("dialog");
const title = (page) => bubble(page).getByRole("heading", { level: 2 });

test.use({ firstVisit: true });

test.beforeEach(async ({ page, allowed }) => {
  // The app's own pages ask MusicBrainz and other sources through these routes; answered here as
  // busy, so no test reaches the internet. The pages say so, and the tour goes on.
  allowed.push(/Failed to load resource/);
  await page.route(
    (url) => url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/discover/"),
    (route) => route.fulfill({ status: 503, json: { error: "Not in this test.", retryable: false } }),
  );
});

test("opens once on a first visit and walks through the whole app", async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await page.goto("/discover");
  await expect(title(page)).toHaveText("Welcome to Song Nexus");
  await expect(page.locator(".tour-blocker.dim")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start the tour" })).toBeFocused();

  const titles = [];
  const lit = [];
  for (;;) {
    const name = await title(page).textContent();
    titles.push(name);
    if (name === "That’s the tour") break;
    await page.keyboard.press("ArrowRight");
    // The next step's bubble, once it has found its part (or given up looking).
    await expect(title(page)).not.toHaveText(name);
    await expect(bubble(page)).toHaveCSS("visibility", "visible", { timeout: 10_000 });
    lit.push(await page.locator(".tour-spot").isVisible());
    // On a phone the sidebar is tucked away: its steps light the menu button and say so.
    if (isMobile && ["Ask", "Games", "You"].includes(await title(page).textContent()))
      await expect(bubble(page)).toContainText("Open the menu to find it.");
  }
  expect(titles).toHaveLength(18);
  expect(titles).toEqual(expect.arrayContaining(["About Me", "Explore", "Connection Web", "Friends", "Discover", "Games", "You"]));
  // Every step after the welcome lights something up.
  expect(lit.every(Boolean)).toBe(true);
  expect(new URL(page.url()).pathname).toBe("/discover");

  await page.getByRole("button", { name: "Finish" }).click();
  await expect(bubble(page)).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(bubble(page)).toHaveCount(0);
});

test("starts from the Tour button, goes back, and closes from its corner", async ({ page }) => {
  await page.goto("/discover/games");
  await page.waitForTimeout(1200);
  await expect(bubble(page)).toHaveCount(0); // not a home page: it waits to be asked
  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(title(page)).toHaveText("Welcome to Song Nexus");
  await page.getByRole("button", { name: "Start the tour" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(title(page)).toHaveText("About Me");
  await expect(page.locator(".tour-spot")).toBeVisible();
  // First-visit setup waits while the tour runs.
  await expect(page.getByRole("dialog", { name: "Set up your music taste" })).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/compare\/artists$/);
  await expect(title(page)).toHaveText("Explore");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(title(page)).toHaveText("About Me");
  await page.getByRole("button", { name: "Close the tour" }).click();
  await expect(bubble(page)).toHaveCount(0);
  await expect(page.locator(".tour-blocker")).toHaveCount(0);
});

test("closes with Escape and gives the page back", async ({ page }) => {
  await page.goto("/discover");
  await expect(title(page)).toHaveText("Welcome to Song Nexus");
  await page.keyboard.press("Escape");
  await expect(bubble(page)).toHaveCount(0);
  await expect(page.locator("#root")).not.toHaveAttribute("inert", "");
  await page.getByRole("combobox", { name: "Search Discover" }).fill("abba");
  await expect(page.getByRole("option").first()).toBeVisible();
});
