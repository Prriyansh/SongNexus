// What every page of the main app owes its readers, as quality.spec.mjs asks of Discover's: accessible,
// fits the screen, and says what it is.
import AxeBuilder from "@axe-core/playwright";
import { OLIVIA, OPHELIA, PHOEBE, stubApp, TAYLOR, VAMPIRE } from "./app-data.mjs";
import { expect, test } from "./page.mjs";

const saved = { profile: { artists: [{ id: OLIVIA, name: "Olivia Rodrigo", subtitle: "Person" }], genres: ["pop"] } };
const ready = (selector) => async (page) => expect(page.locator(selector).first()).toBeVisible();
const PAGES = [
  ["an empty About Me", "/about", {}, ready(".taste-grid")],
  ["About Me", "/about", saved, ready(".favorite-item")],
  ["adding music", "/about/manual", saved, ready(".catalog-tabs")],
  ["a shared profile", `/about?profile=${encodeURIComponent(JSON.stringify({ artists: [{ id: PHOEBE, name: "Phoebe Bridgers" }], songs: [], albums: [], genres: ["pop"] }))}`, {}, ready(".taste-grid")],
  ["two artists", `/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`, {}, ready(".collab-list")],
  ["two songs", `/compare/songs?songA=${VAMPIRE}&songB=${OPHELIA}`, {}, ready(".song-analysis")],
  ["similar artists", "/connections", {}, ready(".web-summary")],
  ["a playlist to map", "/connections?mode=playlist", {}, ready(".taste-box")],
  ["two artists on the web", `/connections?mode=comparison&artistA=${OLIVIA}&artistB=${TAYLOR}`, {}, ready(".web-map-heading")],
  ["Friends", "/friends", {}, ready(".taste-box")],
  ["an artist's details", `/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`, {}, async (page) => {
    await page.locator(".selected-card").first().click();
    await expect(page.locator(".detail-drawer")).toContainText("GUTS");
  }],
  ["sharing", `/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`, {}, async (page) => {
    await expect(page.locator(".collab-list").first()).toBeVisible();
    await page.locator(".top-share").click();
    await expect(page.locator("#share-url")).toBeVisible();
  }],
  ["the first-visit questions", "/about", { firstQuestions: true }, ready("[aria-label='Set up your music taste']")],
];

for (const [name, address, options, arrive] of PAGES)
  test(`${name}: accessible, and fits`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await stubApp(page, options);
    await page.goto(address);
    await arrive(page);
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} ${n.html.slice(0, 90)} ${n.any[0]?.message.slice(0, 140) ?? ""}`))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
    await expect(page).toHaveTitle(/Song Nexus/);
  });
