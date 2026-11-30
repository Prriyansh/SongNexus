// The Connection Web in a real browser: similar music around an artist or a song, a playlist's own
// map, and two artists compared, moved about by mouse, wheel and keys.
import { OLIVIA, OPHELIA, PHOEBE, similarWeb, stubApp, TAYLOR, VAMPIRE, kept } from "./app-data.mjs";
import { expect, test } from "./page.mjs";

const query = (page) => new URL(page.url()).searchParams;
const node = (page, name) => page.getByRole("button", { name: `Why is this here: ${name}` });
const card = (page) => page.locator(".web-info-card");
/** Selects something on the map as a keyboard would, wherever the map has drawn it. */
const select = async (page, name) => {
  await node(page, name).focus();
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeVisible();
};
/** The web's controls on a phone sit behind the same buttons; only their place differs. */
const place = (page) => page.locator(".web-world").evaluate((e) => e.style.transform);

test.describe("Connection Web", () => {
  test("puts similar music around an artist, and says why each is there", async ({ page }) => {
    const { was } = await stubApp(page);
    await page.goto("/connections");
    await expect(page.getByRole("button", { name: "Selected: Olivia Rodrigo" })).toBeVisible();
    await expect(page.locator(".web-summary")).toContainText("2 artists");
    expect(was(`/api/similar?kind=artist&id=${OLIVIA}`)).toBe(true);
    await select(page, "Taylor Swift");
    await expect(card(page)).toContainText("97% of the closest match");
    await expect(card(page)).toContainText("often play Taylor Swift in the same listening sessions");
    await expect(card(page)).toContainText("Both tagged pop");
    await page.getByRole("button", { name: "Close explanation" }).click();
    await expect(card(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test("re-centres on anything, artist or song, and goes back", async ({ page }) => {
    const { was } = await stubApp(page);
    await page.goto("/connections");
    await select(page, "Taylor Swift");
    await page.getByRole("button", { name: "Explore from here" }).click();
    await expect.poll(() => query(page).get("artist")).toBe(TAYLOR);
    await page.goBack();
    await expect.poll(() => query(page).get("artist")).toBe(OLIVIA);
    await select(page, "The Fate of Ophelia");
    await page.getByRole("button", { name: "Explore from here" }).click();
    await expect.poll(() => [query(page).get("mode"), query(page).get("song")]).toEqual(["song", OPHELIA]);
    expect(was(`/api/similar?kind=song&id=${OPHELIA}`)).toBe(true);
  });

  test("hands two artists to Explore, and opens an artist's details", async ({ page }) => {
    await stubApp(page);
    await page.goto("/connections");
    await select(page, "Taylor Swift");
    await page.getByRole("button", { name: "Details" }).click();
    await expect(page.locator(".detail-drawer")).toContainText("Taylor Swift");
    await page.keyboard.press("Escape");
    await select(page, "Taylor Swift");
    await card(page).getByRole("button", { name: "Compare" }).click();
    await expect(page).toHaveURL(new RegExp(`/compare/artists\\?artistA=${OLIVIA}&artistB=${TAYLOR}`));
  });

  test("shows artists or songs alone, and starts from an artist someone searches for", async ({ page }) => {
    await stubApp(page);
    await page.goto("/connections");
    await expect(node(page, "Taylor Swift")).toHaveCount(1);
    await page.locator(".web-filter").getByRole("button", { name: "Songs" }).click();
    await expect(node(page, "Taylor Swift")).toHaveCount(0);
    await expect(node(page, "The Fate of Ophelia")).toHaveCount(1);
    await page.locator(".web-filter").getByRole("button", { name: "Both" }).click();
    await page.locator(".chooser-button").first().click();
    await page.getByLabel("Search artists").fill("Phoebe");
    await page.locator(".chooser-option").filter({ hasText: "Phoebe Bridgers" }).click();
    await expect.poll(() => query(page).get("artist")).toBe(PHOEBE);
  });

  test("moves by mouse, wheel and buttons without moving the page", async ({ page, isMobile }) => {
    test.skip(isMobile, "mouse only");
    await stubApp(page);
    await page.goto("/connections");
    await expect(page.getByRole("button", { name: "Selected: Olivia Rodrigo" })).toBeVisible();
    const map = page.locator(".web-map");
    const box = await map.boundingBox();
    const before = await place(page);
    await page.mouse.move(box.x + 30, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + box.height / 2 + 50, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => place(page)).not.toBe(before);
    const zoom = page.locator("output[aria-label='Map zoom']");
    const at = await zoom.textContent();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoom).not.toHaveText(at);
    const closer = await zoom.textContent();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 240);
    await expect(zoom).not.toHaveText(closer);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("says when the data has nothing, when it couldn't load, and recovers", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    const { world } = await stubApp(page);
    world.failures[`/api/similar:${OLIVIA}`] = 2;
    await page.goto("/connections");
    await expect(page.getByRole("alert").filter({ hasText: "couldn’t load this map" })).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: "Selected: Olivia Rodrigo" })).toBeVisible();
    world.similar = { ...similarWeb, artists: [], songs: [], links: [] };
    await page.reload();
    await expect(page.locator(".web-map-note")).toContainText("Nothing to compare yet");
  });

  test("shares the web as a link that opens it", async ({ page }) => {
    await stubApp(page);
    await page.goto(`/connections?mode=song&song=${VAMPIRE}`);
    await page.locator(".top-share").click();
    const link = new URL(await page.locator("#share-url").inputValue());
    expect(link.pathname + link.search).toContain("/connections?mode=song");
    await page.goto(link.pathname + link.search);
    await expect.poll(() => query(page).get("song")).toBe(VAMPIRE);
  });
});

test.describe("a playlist's own map", () => {
  test("is made from pasted songs, kept for next time, and can start again", async ({ page }) => {
    const { asked } = await stubApp(page);
    await page.goto("/connections?mode=playlist");
    await page.getByLabel("Paste a playlist").fill("just a title");
    await page.getByRole("button", { name: "Use pasted songs" }).click();
    await expect(page.getByText(/no artist names/)).toBeVisible();
    await page.getByLabel("Paste a playlist").fill("vampire - Olivia Rodrigo\nKill Bill - SZA");
    await page.getByRole("button", { name: "Use pasted songs" }).click();
    await expect(node(page, "SZA")).toHaveCount(1);
    expect(asked.find((a) => a.path === "/api/taste").body).toEqual({
      mine: [
        { title: "vampire", artist: "Olivia Rodrigo" },
        { title: "Kill Bill", artist: "SZA" },
      ],
    });
    await page.reload();
    await expect(node(page, "SZA")).toHaveCount(1);
    await page.getByRole("button", { name: "Change playlist" }).click();
    expect(await kept(page, "song-nexus-playlist")).toBeNull();
  });
});

test.describe("two artists compared on the web", () => {
  test("swaps them and goes back", async ({ page }) => {
    await stubApp(page);
    await page.goto(`/connections?mode=comparison&artistA=${OLIVIA}&artistB=${TAYLOR}`);
    const heading = page.locator(".web-map-heading h2");
    await expect(heading).toHaveText("Olivia Rodrigo ↔ Taylor Swift");
    await expect(page.locator(".web-selection-dock .chooser")).toHaveCount(2);
    await page.getByRole("button", { name: "Swap artists" }).click();
    await expect(heading).toHaveText("Taylor Swift ↔ Olivia Rodrigo");
    await page.locator(".web-mode").getByRole("button", { name: "Artist" }).click();
    await expect.poll(() => query(page).get("mode")).toBe("artist");
  });
});
