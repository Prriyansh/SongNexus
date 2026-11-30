// About Me in a real browser: the first-visit questions, favourite artists, albums, songs and genres,
// uploading a playlist file, and sharing a profile.
import { OLIVIA, PHOEBE, PUNISHER, VAMPIRE, kept, stubApp } from "./app-data.mjs";
import { expect, test } from "./page.mjs";

const profile = (page) => kept(page, "song-nexus-profile");
const search = (page) => page.getByLabel("Search music");
const cardFor = (page, name) => page.locator(".catalog-card").filter({ hasText: name });
const tab = (page, name) => page.locator(".catalog-tabs").getByRole("button", { name });

test.describe("About Me", () => {
  test("saves artists, albums, songs and genres, and shows them", async ({ page }) => {
    await stubApp(page);
    await page.goto("/about/manual");
    await search(page).fill("Phoebe");
    await cardFor(page, "Phoebe Bridgers").click();
    await expect.poll(async () => (await profile(page))?.artists[0]?.id).toBe(PHOEBE);
    await tab(page, "Albums").click();
    await expect(page.getByText("Studio albums by Phoebe Bridgers, newest first.")).toBeVisible();
    await cardFor(page, "Punisher").click();
    await expect.poll(async () => (await profile(page))?.albums[0]?.id).toBe(PUNISHER);
    await tab(page, "Songs").click();
    await search(page).fill("vampire");
    await cardFor(page, "vampire").click();
    await expect.poll(async () => (await profile(page))?.songs[0]?.id).toBe(VAMPIRE);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL(/\/about$/);
    const taste = page.locator(".main-content");
    for (const saved of ["Phoebe Bridgers", "Punisher", "vampire"]) await expect(taste).toContainText(saved);
    await page.reload();
    await expect(taste).toContainText("Phoebe Bridgers");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test("takes a favourite out again", async ({ page }) => {
    await stubApp(page, {
      profile: {
        artists: [
          { id: OLIVIA, name: "Olivia Rodrigo", subtitle: "Person" },
          { id: PHOEBE, name: "Phoebe Bridgers", subtitle: "Person" },
        ],
      },
    });
    await page.goto("/about");
    const taste = page.locator(".taste-grid");
    await expect(taste).toContainText("Olivia Rodrigo");
    await taste.locator(".favorite-item").filter({ hasText: "Olivia Rodrigo" }).hover();
    await page.getByRole("button", { name: "Remove Olivia Rodrigo" }).click();
    await expect(taste).not.toContainText("Olivia Rodrigo");
    expect((await profile(page)).artists.map((a) => a.id)).toEqual([PHOEBE]);
  });

  test("shares a profile someone else can read without changing theirs", async ({ page }) => {
    await stubApp(page, { profile: { genres: ["jazz"] } });
    const theirs = { artists: [{ id: PHOEBE, name: "Phoebe Bridgers", subtitle: "Person · US" }], songs: [], albums: [], genres: ["indie folk"] };
    await page.goto(`/about?profile=${encodeURIComponent(JSON.stringify(theirs))}&note=my%20taste`);
    await expect(page.getByText("Shared About Me").first()).toBeVisible();
    await expect(page.getByText("my taste").first()).toBeVisible();
    await expect(page.locator(".taste-grid")).toContainText("Phoebe Bridgers");
    await expect(page.locator(".remove-preference")).toHaveCount(0);
    expect((await profile(page)).genres).toEqual(["jazz"]);
  });
});

test.describe("Genre Selection", () => {
  test("finds and saves favourite genres, and takes one out", async ({ page }) => {
    await stubApp(page);
    await page.goto("/about/manual");
    await tab(page, "Genres").click();
    await search(page).fill("indie folk");
    await cardFor(page, /indie folk/i).first().click();
    await search(page).fill("jazz");
    await cardFor(page, /^jazz/i).first().click();
    await expect.poll(async () => (await profile(page))?.genres).toEqual(["indie folk", "jazz"]);
    await cardFor(page, /^jazz/i).first().click();
    await expect.poll(async () => (await profile(page))?.genres).toEqual(["indie folk"]);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.locator(".taste-grid")).toContainText(/indie folk/i);
  });

  test("leads to a genre's page in Discover, and For you suggests from it", async ({ page }) => {
    await stubApp(page, { profile: { genres: ["indie folk"] } });
    await page.goto("/discover/genre/pop");
    await expect(page.locator("h1")).toHaveText(/^pop$/i);
    await page.goto("/discover");
    await expect(page.locator(".dx-pick").filter({ visible: true }).first()).toContainText(/indie folk/i);
  });
});

test.describe("Upload Playlist", () => {
  test("reads a file, matches its songs, and adds them with their artists", async ({ page }) => {
    await stubApp(page);
    await page.goto("/about");
    await page.getByRole("button", { name: "Upload Playlist" }).click();
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "mine.csv", mimeType: "text/csv", buffer: Buffer.from("title,artist\nvampire,Olivia Rodrigo\nKill Bill,SZA\nvampire,Olivia Rodrigo\n") });
    await expect(page.locator(".upload-preview")).toContainText("2 unique matches");
    await page.getByRole("button", { name: "Import 2 songs" }).click();
    await expect.poll(async () => (await profile(page))?.songs.map((s) => s.title)).toEqual(["vampire", "Kill Bill"]);
    expect((await profile(page)).artists.map((a) => a.name)).toEqual(["Olivia Rodrigo", "SZA"]);
    await expect(page.locator(".main-content")).toContainText("Kill Bill");
  });

  test("reads the sample, and says what's wrong with a file it can't use", async ({ page }) => {
    await stubApp(page);
    await page.goto("/about");
    await page.getByRole("button", { name: "Upload Playlist" }).click();
    await page.locator("input[type=file]").setInputFiles({ name: "photo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Load Sample Playlist" }).click();
    await expect(page.locator(".upload-preview")).toContainText("2 unique matches");
  });
});

test.describe("first-visit setup", () => {
  test("asks five questions, fills About Me and opens the Connection Web on the artist picked", async ({ page }) => {
    await stubApp(page, { firstQuestions: true });
    await page.goto("/about");
    const setup = page.getByRole("dialog", { name: "Set up your music taste" });
    await expect(setup).toContainText("Step 1 of 5");
    await expect(setup.getByRole("button", { name: "Next" })).toBeDisabled();
    await setup.getByRole("button", { name: "Indie Folk" }).click();
    await setup.getByRole("button", { name: "Next" }).click();
    await setup.getByLabel("Search artists").fill("phoebe");
    await setup.getByRole("button", { name: /Phoebe Bridgers/ }).first().click();
    await setup.getByRole("button", { name: "Next" }).click();
    await setup.getByLabel("Search songs").fill("vampire");
    await setup.getByRole("button", { name: /vampire/ }).first().click();
    await setup.getByRole("button", { name: "Next" }).click();
    await setup.getByRole("button", { name: "Similar to what I love" }).click();
    await setup.getByRole("button", { name: "Next" }).click();
    await page.locator("#setup-name").fill("Alka");
    await setup.getByRole("button", { name: "Finish", exact: true }).click();
    await expect(setup).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/connections\\?.*artist=${PHOEBE}`));
    expect(await profile(page)).toMatchObject({ genres: ["indie folk"], artists: [{ id: PHOEBE }], songs: [{ id: VAMPIRE }] });
    expect(await kept(page, "song-nexus-setup")).toEqual({ done: true, name: "Alka", discover: "similar" });
    await page.goto("/about");
    await expect(page.locator("h1")).toHaveText("Alka’s taste. Your starting point.");
    await expect(setup).toHaveCount(0);
  });

  test("can be skipped, keeps what was picked, and isn't asked again", async ({ page }) => {
    await stubApp(page, { firstQuestions: true });
    await page.goto("/about");
    const setup = page.getByRole("dialog", { name: "Set up your music taste" });
    await setup.getByRole("button", { name: "Jazz", exact: true }).click();
    await setup.getByRole("button", { name: "Skip setup" }).click();
    await expect(setup).toHaveCount(0);
    expect((await profile(page)).genres).toEqual(["jazz"]);
    await page.reload();
    await expect(page.locator(".taste-grid")).toBeVisible();
    await expect(setup).toHaveCount(0);
  });

  test("never interrupts a link someone was sent", async ({ page }) => {
    await stubApp(page, { firstQuestions: true });
    await page.goto("/compare/artists");
    await expect(page.locator(".selected-cards")).toContainText("Olivia Rodrigo");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
