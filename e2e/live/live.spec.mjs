// Every feature on the deployed site, as a visitor uses it, with nothing stood in for. Each is named as
// the team's feature list names it. A feature that needs a setting the site lacks is skipped, with the
// setting's name, so a full pass means everything is on and works. It leaves two room codes (gone in a
// week) and one AI reading behind, only where those are switched on.
import { expect, test as base } from "@playwright/test";
import { spotifyZip } from "../tests/zip.mjs";

const TAYLOR = "20244d07-534f-4eff-b4d4-930878889970";
const KENDRICK = "381086ea-f511-4aba-bdf9-71c753dc5077";
const OLIVIA = "6925db17-f35e-42f3-a4eb-84ee6bf5d4b0";

const test = base.extend({
  /** What the site says is switched on, and needs(): skips without it. */
  on: async ({ request }, provide) => provide((await (await request.get("/api/health")).json()).features),
  /** Past the first-visit questions and the walkthrough; each has a test that isn't. */
  returning: [{ tour: true, setup: true }, { option: true }],
  page: async ({ page, returning }, provide) => {
    const crashes = [];
    page.on("pageerror", (error) => crashes.push(error.message));
    await page.addInitScript(({ tour, setup }) => {
      if (tour) localStorage.setItem("song-nexus-tour-seen", "1");
      if (setup && !localStorage.getItem("song-nexus-setup")) localStorage.setItem("song-nexus-setup", JSON.stringify({ done: true, name: "", discover: null }));
    }, returning);
    await provide(page);
    expect(crashes).toEqual([]);
  },
});
const seen = (page, selector) => page.locator(selector).filter({ visible: true });
const needs = (on, feature, setting) => test.skip(!on[feature], `needs ${setting} in Vercel`);
const kept = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), key);

test("2 Song Comparison: two songs side by side", async ({ page }) => {
  await page.goto("/compare/songs");
  await expect(page.locator(".selected-card").first()).toContainText(/\d{4}/);
  await expect(page.locator(".comparison-details").first()).toContainText("Released");
  await expect(page.locator(".graph-node").first()).toBeVisible();
});

test("2 Song Comparison: the sound and lyrics analysis", async ({ page, on }) => {
  needs(on, "soundService", "SONG_COMPARE_URL");
  await page.goto("/compare/songs");
  await expect(page.locator(".match-panel")).toContainText(/\d+%/);
  await expect(page.locator(".song-analysis")).toContainText("BPM");
});

test("2 Artist Comparison", async ({ page }) => {
  await page.goto(`/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`);
  await expect(page.locator(".selected-cards")).toContainText("Taylor Swift");
  await expect(page.locator(".comparison-details").first()).toContainText("Shared genres");
  await expect(page.locator(".artist-insights")).toContainText(/Olivia Rodrigo/);
});

test("Collaborations", async ({ page }) => {
  await page.goto(`/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`);
  await expect(page.locator(".collab-list .collab-row").first()).toBeVisible();
  await page.goto(`/discover/artist/${KENDRICK}`);
  await expect(seen(page, "main")).toContainText("Collaborations by year");
  await expect(seen(page, "main")).toContainText("Worked with");
});

test("Relationship Graph", async ({ page }) => {
  await page.goto(`/compare/artists?artistA=${OLIVIA}&artistB=${TAYLOR}`);
  await expect(page.locator(".collab-list .collab-row").first()).toBeVisible();
  await page.locator(".graph-link-hit").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".graph-edge-selection")).toBeVisible();
  await page.goto(`/discover/connections?artist=${KENDRICK}`);
  await expect(seen(page, ".dx-web").first()).toBeVisible();
});

test("Connection Web", async ({ page }) => {
  await page.goto(`/connections?mode=artist&artist=${TAYLOR}`);
  const node = page.getByRole("button", { name: /^Why is this here: / }).first();
  await expect(node).toBeAttached();
  await node.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".web-info-card")).toContainText("of the closest match");
});

test("Genre Selection", async ({ page }) => {
  await page.goto("/about/manual");
  await page.locator(".catalog-tabs").getByRole("button", { name: "Genres" }).click();
  await page.getByLabel("Search music").fill("jazz");
  await page.locator(".catalog-card").filter({ hasText: /^jazz/i }).first().click();
  await expect.poll(async () => (await kept(page, "song-nexus-profile"))?.genres).toEqual(["jazz"]);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".taste-grid")).toContainText(/jazz/i);
  await page.goto("/discover/genre/pop");
  await expect(page.locator("h1")).toHaveText(/^pop$/i);
});

test("Platform Connection: data files and public usernames", async ({ page }) => {
  await page.goto("/discover/library?app=spotify");
  await page.getByLabel("Choose your Spotify file").setInputFiles({ name: "my_spotify_data.zip", mimeType: "application/zip", buffer: spotifyZip() });
  await expect(page.getByText("Added 4 artists, 3 of them in this catalog.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The people between them" })).toBeVisible();
  await page.getByRole("button", { name: /^ListenBrainz/ }).click();
  await page.getByLabel(/ListenBrainz username/).fill("rob");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByLabel("ListenBrainz: rob")).toContainText(/plays/);
});

test("Platform Connection: Spotify's sign-in is ready", async ({ page, on }) => {
  needs(on, "spotifySignIn", "SPOTIFY_CLIENT_ID");
  await page.goto("/discover/library?app=spotify");
  await page.getByRole("button", { name: "Connect with Spotify" }).click();
  await page.waitForURL(/accounts\.spotify\.com/);
  await expect(page.locator("body")).not.toContainText(/INVALID_CLIENT|redirect_uri: /);
});

test("Platform Connection: YouTube's sign-in is ready", async ({ page, on }) => {
  needs(on, "youtubeSignIn", "YOUTUBE_CONNECT=1 and GOOGLE_CLIENT_ID");
  await page.goto("/discover/library?app=youtube-music");
  await expect(page.getByRole("button", { name: "Connect YouTube" })).toBeVisible();
});

test("Platform Connection: Last.fm", async ({ request, on }) => {
  needs(on, "lastFm", "LASTFM_API_KEY");
  expect((await request.get("/api/discover/listening?service=lastfm&user=rj")).status()).toBe(200);
});

test("Friend recommendation: playlists by link, and Friend paths", async ({ page, on }) => {
  await page.goto("/friends");
  await page.getByLabel("Paste a playlist").fill("vampire - Olivia Rodrigo\nKill Bill - SZA");
  await page.getByRole("button", { name: "Use pasted songs" }).click();
  await page.getByRole("button", { name: "Get a code to share" }).click();
  await expect(on.leaderboards ? page.locator(".room-code") : page.getByLabel("Your friend link")).toBeVisible();
  await page.goto("/discover");
  await page.evaluate((id) => localStorage.setItem("song-nexus-top", JSON.stringify([{ id, name: "Taylor Swift", note: "", photo: null }])), TAYLOR);
  await page.goto(`/discover/friends?with=${KENDRICK}&name=Sam`);
  await expect(page.getByRole("heading", { name: "From your artists to Sam’s" })).toBeVisible();
});

test("Friend recommendation: short codes", async ({ request, on }) => {
  needs(on, "leaderboards", "Redis (KV_REST_API_URL, KV_REST_API_TOKEN)");
  const made = await request.post("/api/rooms", { data: { name: "Live check", songs: [{ title: "vampire", artist: "Olivia Rodrigo" }] } });
  expect((await request.get(`/api/rooms/${(await made.json()).code}`)).status()).toBe(200);
});

test("Upload Playlist", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("button", { name: "Upload Playlist" }).click();
  await page.locator("input[type=file]").setInputFiles({ name: "mine.csv", mimeType: "text/csv", buffer: Buffer.from("title,artist\nvampire,Olivia Rodrigo\nKill Bill,SZA\n") });
  await expect(page.locator(".upload-preview")).toContainText("2 unique matches", { timeout: 60_000 });
  await page.getByRole("button", { name: "Import 2 songs" }).click();
  await expect.poll(async () => (await kept(page, "song-nexus-profile"))?.songs.length).toBe(2);
});

test("For You Page, and Artist Block", async ({ page }) => {
  await page.goto("/discover");
  await page.evaluate((ids) => localStorage.setItem("song-nexus-profile", JSON.stringify({ artists: ids.map((id) => ({ id, name: "x" })), songs: [], albums: [], genres: [] })), [TAYLOR, KENDRICK]);
  await page.reload();
  const picks = seen(page, ".dx-pick");
  await expect(picks.first()).toBeVisible();
  const name = (await picks.first().locator("strong").first().textContent()).trim();
  await picks.first().getByRole("button").first().click();
  await expect(picks.filter({ has: page.getByText(name, { exact: true }) })).toHaveCount(0);
  await page.reload();
  await expect(picks.first()).toBeVisible();
  await expect(picks.filter({ has: page.getByText(name, { exact: true }) })).toHaveCount(0);
  await page.goto("/discover/you");
  await expect(page.getByRole("button", { name: "Suggest again" })).toBeVisible();
  // Going around an artist on the way between two others.
  await page.goto(`/discover/six-degrees?from=${TAYLOR}&to=${KENDRICK}&avoid=${OLIVIA}`);
  await expect(seen(page, "main")).toContainText(/\d steps? apart/);
});

test("6 Degrees of Separation", async ({ page }) => {
  await page.goto(`/discover/six-degrees?from=${TAYLOR}&to=${KENDRICK}`);
  await expect(seen(page, "main")).toContainText(/\d steps? apart/);
});

test("Top 5 Artists", async ({ page }) => {
  await page.goto("/discover/you");
  await page.getByRole("combobox", { name: "Add an artist" }).fill("abba");
  await seen(page, "[role=option]").first().waitFor();
  await page.keyboard.press("Enter");
  await expect(seen(page, ".dx-top")).toContainText("ABBA");
  await page.reload();
  await expect(seen(page, ".dx-top")).toContainText("ABBA");
});

test("Login: Google's sign-in is ready", async ({ page, on }) => {
  needs(on, "accounts", "GOOGLE_CLIENT_ID, SESSION_SECRET and Redis");
  await page.goto("/discover/you");
  await expect(page.locator(".dx-google iframe, .dx-google [role=button]").first()).toBeVisible();
});

test("University Listening Habits (Around You)", async ({ page, on }) => {
  needs(on, "aroundYou", "Redis (and sign-in, to join)");
  await page.goto("/discover/around?c=country:US");
  await expect(page.locator("section[aria-label='United States']")).toContainText(/member/);
});

test("Connection Gamification: a game from start to finish", async ({ page }) => {
  await page.goto("/discover/games/connect");
  await page.getByRole("button", { name: "Show me the answer" }).click();
  await expect(page.getByText(/^You stopped here/)).toBeVisible();
  for (const [game, total] of [["credits", 5], ["link", 3]]) {
    await page.goto(`/discover/games/${game}`);
    for (let i = 1; i <= total; i++) {
      await expect(page.getByText(`Question ${i} of ${total}`)).toBeVisible();
      await seen(page, "button.dx-option").first().click();
      await expect(seen(page, ".dx-quiz-proof .dx-reasons li").first()).toBeVisible();
      await page.getByRole("button", { name: i < total ? "Next question" : "See my score" }).click();
    }
    await expect(page.getByText(new RegExp(`^You got \\d of ${total} right\\.$`))).toBeVisible();
  }
  await page.goto("/discover/games");
  await expect(seen(page, ".dx-tally")).toContainText("1 day in a row");
});

test("Connection Gamification: leaderboards", async ({ request, on }) => {
  needs(on, "leaderboards", "Redis (KV_REST_API_URL, KV_REST_API_TOKEN)");
  const today = new Date().toISOString().slice(0, 10);
  expect((await request.get(`/api/discover/games/board?game=connect&day=${today}`)).status()).toBe(200);
});

test("Discover home and search", async ({ page }) => {
  await page.goto("/discover");
  await expect(seen(page, "a.dx-today")).toBeVisible();
  await page.getByRole("combobox", { name: "Search Discover" }).fill("kendrick lamar");
  await seen(page, "[role=option]").first().waitFor();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/discover/artist/${KENDRICK}`));
});

test("Stories", async ({ page }) => {
  await page.goto("/discover/stories");
  await expect(seen(page, ".dx-story-count")).toHaveText(/^Story 1 of \d+$/);
  await seen(page, "a.dx-button").filter({ hasText: "Next" }).click();
  await expect(seen(page, ".dx-story-count")).toHaveText(/^Story 2 of/);
});

test("Ask", async ({ page }) => {
  await page.goto("/discover/ask");
  await page.getByLabel("Ask about the credits").fill("Who produced Umbrella?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(seen(page, "h2.dx-answer")).toHaveText("Who produced “Umbrella”");
});

test("AI search in Ask", async ({ page, on }) => {
  needs(on, "aiSearch", "GEMINI_API_KEY");
  await page.goto(`/discover/ask?q=${encodeURIComponent("who made the beat on umbrela by rihana")}`);
  await expect(seen(page, ".dx-ai-note").first()).toContainText("Read by AI");
});

test.describe("a first visit", () => {
  test.use({ returning: { tour: false, setup: true } });
  test("Guided walkthrough, all the way through", async ({ page }) => {
    await page.goto("/discover");
    // It opens by itself.
    const title = page.getByRole("dialog").getByRole("heading", { level: 2 });
    await expect(title).toHaveText("Welcome to Song Nexus");
    const titles = [];
    for (let i = 0; i < 18; i++) {
      const name = await title.textContent();
      titles.push(name);
      if (name === "That’s the tour") break;
      await page.keyboard.press("ArrowRight");
      await expect(title).not.toHaveText(name);
      await expect(page.getByRole("dialog")).toHaveCSS("visibility", "visible");
    }
    expect(titles).toHaveLength(18);
    await page.getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("a first visit to the app", () => {
  test.use({ returning: { tour: true, setup: false } });
  test("About Me and first-visit setup", async ({ page }) => {
    await page.goto("/about");
    const setup = page.getByRole("dialog", { name: "Set up your music taste" });
    await setup.getByRole("button", { name: "Pop", exact: true }).click();
    await setup.getByRole("button", { name: "Next" }).click();
    await setup.getByLabel("Search artists").fill("phoebe bridgers");
    await setup.getByRole("button", { name: /Phoebe Bridgers/ }).first().click();
    await setup.getByRole("button", { name: "Skip setup" }).click();
    await expect(setup).toHaveCount(0);
    await expect(page.locator(".taste-grid")).toContainText("Phoebe Bridgers");
  });
});

test("Safeguards and health check", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
  expect(headers["strict-transport-security"]).toContain("max-age");
  expect((await request.post("/api/discover/match", { data: { names: "everyone" } })).status()).toBe(400);
  expect((await request.put("/api/discover/account/data", { headers: { origin: "https://elsewhere.example" }, data: {} })).status()).toBeGreaterThanOrEqual(400);
});

test("Safeguards: limits shared between servers", async ({ on, request }) => {
  needs(on, "leaderboards", "Redis (KV_REST_API_URL, KV_REST_API_TOKEN)");
  expect((await (await request.get("/api/health")).json()).problems).toEqual([]);
});
