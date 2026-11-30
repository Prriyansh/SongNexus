// Explore in a real browser: two artists or two songs side by side, the collaborators they share and
// the graph of what connects them, with its data answered in the browser.
import { EXPECTATIONS, kept, killBill, OLIVIA, OPHELIA, PATIENT_ZERO, PHOEBE, stubApp, TAYLOR, VAMPIRE } from "./app-data.mjs";
import { expect, test } from "./page.mjs";

const ARTISTS = `/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`;
const SONGS = `/compare/songs?songA=${VAMPIRE}&songB=${OPHELIA}`;
const query = (page) => new URL(page.url()).searchParams;

/** Nothing wider than the screen. */
async function fits(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

test.describe("2 Artist Comparison", () => {
  test("puts two artists side by side with facts and credits from every source, each saying what was checked", async ({ page }) => {
    await stubApp(page);
    await page.goto(ARTISTS);
    const details = page.locator(".comparison-details").first();
    await expect(details).toContainText("Born 2003-02-20");
    await expect(details).toContainText("Shared genres");
    await expect(details).toContainText("Only On Genius");
    await expect(details).toContainText("Genius: checked 30 and 30 songs.");
    const facts = page.locator(".artist-insights");
    await expect(facts).toContainText("Olivia Rodrigo is a singer.");
    await expect(facts).toContainText("18,915 listeners");
    await expect(facts).toContainText("Last.fm isn’t set up here.");
    await expect(page.locator(".insights")).toContainText("Mutual collaborators");
    await fits(page);
  });

  test("swaps an artist from the picker, keeps the pair in the address, and goes back", async ({ page }) => {
    await stubApp(page);
    await page.goto(ARTISTS);
    await page.locator(".chooser-button").nth(1).click();
    await page.getByLabel("Search artists").fill("Phoebe");
    await page.locator(".chooser-option").filter({ hasText: "Phoebe Bridgers" }).click();
    await expect(page.locator(".selected-cards")).toContainText("Phoebe Bridgers");
    expect(query(page).get("artistB")).toBe(PHOEBE);
    await page.goBack();
    await expect(page.locator(".selected-cards")).toContainText("Taylor Swift");
  });

  test("opens an artist's details to save them, and compares the two artists' top songs", async ({ page }) => {
    await stubApp(page);
    await page.goto(ARTISTS);
    await page.locator(".selected-card").first().click();
    await expect(page.locator(".detail-drawer")).toContainText("GUTS");
    await page.getByRole("button", { name: "Add to your taste" }).click();
    await expect.poll(async () => (await kept(page, "song-nexus-profile"))?.artists[0]?.id).toBe(OLIVIA);
    await page.keyboard.press("Escape");
    await expect(page.locator(".detail-drawer")).toHaveCount(0);
    await page.getByRole("button", { name: "Compare their top songs" }).click();
    await expect(page).toHaveURL(new RegExp(`songA=${EXPECTATIONS}&songB=${PATIENT_ZERO}`));
  });

  test("shares the comparison as a link whose note opens with the same pair", async ({ page }) => {
    await stubApp(page);
    await page.goto(ARTISTS);
    await page.locator(".top-share").click();
    await page.locator("#share-note").fill("same mixer!");
    const link = await page.locator("#share-url").inputValue();
    expect(link).toContain("note=same+mixer%21");
    await page.goto(new URL(link).pathname + new URL(link).search);
    await expect(page.getByText("same mixer!")).toBeVisible();
    await expect(page.locator(".selected-cards")).toContainText("Olivia Rodrigo");
  });

  test("retries a busy source by itself, then offers to try again", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    const { world } = await stubApp(page);
    world.failures[`/api/musicbrainz/details:${TAYLOR}`] = 2;
    await page.goto(ARTISTS);
    await expect(page.getByText("MusicBrainz is busy right now.").first()).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).first().click();
    await expect(page.locator(".selected-cards")).toContainText("Taylor Swift");
  });
});

test.describe("Collaborations", () => {
  test("lists who both artists worked with, by role, with the songs that show it", async ({ page }) => {
    await stubApp(page);
    await page.goto(ARTISTS);
    const list = page.locator(".collab-list").first();
    await expect(list).toContainText("Serban Ghenea");
    await expect(page.getByText(/Scanned all 3 of Olivia Rodrigo’s studio albums/)).toBeVisible();
    const role = page.getByLabel("Filter collaborators by role");
    await role.selectOption("producer");
    await expect(page).toHaveURL(/role=producer/);
    await expect(list).toContainText("Dan Nigro");
    await expect(list).not.toContainText("Serban Ghenea");
    await role.selectOption("all");
    await page.getByRole("button", { name: "Compare “vampire” and “The Fate of Ophelia”" }).first().click();
    await expect(page).toHaveURL(new RegExp(`songA=${VAMPIRE}&songB=${OPHELIA}`));
    await expect(page.getByText("vampire → Olivia Rodrigo → Serban Ghenea → Taylor Swift → The Fate of Ophelia").first()).toBeVisible();
  });
});

test.describe("Relationship Graph", () => {
  const stage = (page) => page.locator(".graph-stage").evaluate((e) => [e.style.left, e.style.top].join());

  test("explains a line with its sources, and shows the songs behind a person", async ({ page }) => {
    await stubApp(page);
    await page.goto(ARTISTS);
    const serban = page.locator(".graph-node").filter({ hasText: "Serban Ghenea" });
    await expect(serban).toBeVisible();
    await page.locator(".graph-link-hit").first().focus();
    await expect(page.getByRole("tooltip")).toContainText("Select connection for details");
    await page.keyboard.press("Enter");
    await expect(page.locator(".graph-edge-selection")).toContainText("documented relationship");
    await expect(page.locator(".graph-sources a").first()).toBeVisible();
    await page.getByRole("button", { name: "Clear connection selection" }).click();
    await serban.click();
    await expect(page.locator(".graph-selection")).toBeVisible();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(page.locator(".graph-node.is-song").first()).toBeVisible();
    await page.getByRole("button", { name: "Initial comparison" }).click();
    await expect(page.locator(".graph-node.is-song")).toHaveCount(0);
  });

  test("moves by mouse and by keys, and zooms", async ({ page, isMobile }) => {
    test.skip(isMobile, "mouse and keys only");
    await stubApp(page);
    await page.goto(ARTISTS);
    const canvas = page.locator(".graph-canvas");
    await expect(page.locator(".graph-node").first()).toBeVisible();
    await canvas.scrollIntoViewIfNeeded();
    const before = await stage(page);
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + 12, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + box.height / 2 - 40, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => stage(page)).not.toBe(before);
    const moved = await stage(page);
    await canvas.focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => stage(page)).not.toBe(moved);
    const zoom = page.locator(".graph-controls span").first();
    const at = await zoom.textContent();
    await page.locator(".graph-controls").getByRole("button", { name: "Zoom in" }).click();
    await expect(zoom).not.toHaveText(at);
  });
});

test.describe("2 Song Comparison", () => {
  test("leads with the sound and lyrics, then the release details and credits", async ({ page }) => {
    const { was } = await stubApp(page);
    await page.goto(SONGS);
    const match = page.locator(".match-panel");
    await expect(match).toContainText("71%");
    await expect(match).toContainText("Keys are compatible (closely related key).");
    const analysis = page.locator(".song-analysis");
    for (const part of ["Energy", "Tempo", "138 BPM", "A# major", "Negative (-0.30)", "Themes", "Songs that sound like these"])
      await expect(analysis).toContainText(part);
    await expect(page.locator(".comparison-details:not(.structure-panel)").first()).toContainText("Released");
    expect(was("/api/sound?aTitle=vampire&aArtist=Olivia+Rodrigo")).toBe(true);
    await fits(page);
  });

  test("goes on to a song that sounds alike", async ({ page }) => {
    await stubApp(page);
    await page.goto(SONGS);
    await page.locator(".song-analysis").getByRole("button", { name: /Kill Bill/ }).click();
    await expect.poll(() => query(page).get("songB")).toBe(killBill.id);
  });

  test("picks a song from the sound library, and from MusicBrainz when the library is away", async ({ page }) => {
    const { world } = await stubApp(page);
    world.soundSearch = { status: "ok", results: [{ id: "sp-kb", title: "Kill Bill", artists: ["SZA"], album: "SOS", genre: "r-n-b", has_lyrics: true }] };
    await page.goto(SONGS);
    await page.locator(".chooser-button").nth(1).click();
    await page.getByLabel("Search songs").fill("kill bill");
    await expect(page.getByText("Songs with full sound and lyrics analysis")).toBeVisible();
    await page.locator(".chooser-option").filter({ hasText: "Kill Bill" }).click();
    await expect.poll(() => query(page).get("songB")).toBe(killBill.id);
    world.soundSearch = { status: "unavailable" };
    await page.locator(".chooser-button").first().click();
    await page.getByLabel("Search songs").fill("vampire");
    await expect(page.getByText("From MusicBrainz. Sound and lyrics analysis isn’t available right now.")).toBeVisible();
  });

  test("says plainly when a song isn't in the library or the analysis is away, and keeps the rest", async ({ page }) => {
    const { world } = await stubApp(page);
    world.sound = { status: "not-found", missing: ["b"] };
    await page.goto(SONGS);
    await expect(page.locator(".match-panel")).toContainText("“The Fate of Ophelia” isn’t in the song library");
    await expect(page.locator(".comparison-details").first()).toContainText("Released");
    world.sound = { status: "unavailable" };
    await page.reload();
    await expect(page.locator(".match-panel")).toContainText("isn’t available right now");
  });
});
