// What needs a service behind it, with one there: AI search in Ask, room codes between two people, the
// sound and lyrics analysis, and the safeguards a full setup turns on.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OPHELIA, stubApp, VAMPIRE } from "../tests/app-data.mjs";
import { expect, test } from "../tests/page.mjs";
import { NOTES } from "./settings.mjs";

test.describe("AI search in Ask", () => {
  const ask = (page, question) => page.goto(`/discover/ask?q=${encodeURIComponent(question)}`);
  const read = (page) => page.getByText("Read by AI as the question below.").filter({ visible: true });

  test("reads a misspelled question, and the credits answer it", async ({ page }) => {
    await page.goto("/discover/ask");
    await expect(page.getByText(/are read by AI: they’re sent to Google’s Gemini/)).toBeVisible();
    await page.getByLabel("Ask about the credits").fill("who made the beat on umbrela");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(read(page)).toBeVisible();
    await expect(page.locator("h2.dx-answer").filter({ visible: true })).toHaveText("Who produced “Umbrella”");
    await ask(page, "how r taylr swfit n kendrick lamarr linked");
    await expect(read(page)).toBeVisible();
    await expect(page.locator("main")).toContainText("Kendrick Lamar");
  });

  test("leaves questions it can already read to the patterns, unsent", async ({ page }) => {
    await ask(page, "Who produced Umbrella?");
    await expect(page.locator("h2.dx-answer").filter({ visible: true })).toHaveText("Who produced “Umbrella”");
    await expect(read(page)).toHaveCount(0);
    expect(readFileSync(join(NOTES, "gemini.log"), "utf8")).not.toContain("Who produced Umbrella?");
  });

  test("tries the next free model when one is over its limit, and answers without AI when all are", async ({ page }) => {
    await ask(page, "first model busy kendrik lamaar");
    await expect(read(page)).toBeVisible();
    const tried = readFileSync(join(NOTES, "gemini.log"), "utf8").split("\n").filter((l) => l.includes("first model busy"));
    expect(new Set(tried.map((l) => l.split(" ")[0])).size).toBe(2);
    await ask(page, "everything is down kendrik lamaar");
    await expect(read(page)).toHaveCount(0);
    await expect(page.locator("main h1")).toBeVisible();
  });
});

test.describe("Friend recommendation: room codes", () => {
  test("join two people's playlists through a code kept on the server, and no third", async ({ page, browser, contextOptions, playwright, baseURL }) => {
    await stubApp(page, { server: ["/api/rooms"] });
    await page.goto("/friends");
    await page.getByLabel("Paste a playlist").fill("vampire - Olivia Rodrigo");
    await page.getByRole("button", { name: "Use pasted songs" }).click();
    await page.getByRole("button", { name: "Get a code to share" }).click();
    const code = (await page.locator(".room-code").textContent()).trim();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    const context = await browser.newContext({ ...contextOptions, baseURL });
    const friend = await context.newPage();
    await friend.addInitScript(() => localStorage.setItem("song-nexus-tour-seen", "1"));
    await stubApp(friend, { server: ["/api/rooms"] });
    await friend.goto(`/friends?code=${code}`);
    await expect(friend.locator(".taste-box h3").filter({ hasText: "wants to compare playlists" })).toBeVisible();
    await friend.getByLabel("Paste a playlist").fill("Kill Bill - SZA");
    await friend.getByRole("button", { name: "Use pasted songs" }).click();
    await expect(friend.locator(".web-live-label")).toContainText(/YOU AND/);
    await expect(page.locator(".web-live-label")).toContainText(/YOU AND/, { timeout: 15_000 });
    await context.close();

    const request = await playwright.request.newContext({ baseURL });
    const third = await request.post(`/api/rooms/${code}`, { data: { name: "Third", songs: [{ title: "Waterloo", artist: "ABBA" }] } });
    expect(third.status()).toBe(409);
    const room = (await (await request.get(`/api/rooms/${code}`)).json()).room;
    expect([room.host.songs[0].title, room.guest.songs[0].title]).toEqual(["vampire", "Kill Bill"]);
    expect((await request.get("/api/rooms/ZZZZZZ")).status()).toBe(404);
    await request.dispose();
  });
});

test.describe("2 Song Comparison: the sound service", () => {
  test("shows its analysis, and its songs in the picker", async ({ page }) => {
    await stubApp(page, { server: ["/api/sound"] });
    await page.goto(`/compare/songs?songA=${VAMPIRE}&songB=${OPHELIA}`);
    await expect(page.locator(".match-panel")).toContainText("71%");
    await expect(page.locator(".song-analysis")).toContainText("138 BPM");
    await page.locator(".chooser-button").nth(1).click();
    await page.getByLabel("Search songs").fill("kill bill");
    await expect(page.getByText("Songs with full sound and lyrics analysis")).toBeVisible();
  });

  test("says which song the library lacks", async ({ request }) => {
    const found = await (await request.get("/api/sound?aTitle=vampire&aArtist=Olivia%20Rodrigo&bTitle=Nobody%20has%20this")).json();
    expect(found).toMatchObject({ status: "not-found", missing: ["b"] });
  });
});

test.describe("Safeguards and health check", () => {
  test("reports everything switched on and nothing wrong, and no setting's value", async ({ request }) => {
    const response = await request.get("/api/health");
    const health = await response.json();
    expect(health).toMatchObject({ ok: true, storage: "redis", problems: [] });
    expect(Object.entries(health.features).filter(([, on]) => !on)).toEqual([]);
    expect(JSON.stringify(health)).not.toMatch(/only-for-tests|redis\.test|sound\.test|apps\.googleusercontent/);
  });

  test("stop one player flooding a leaderboard, and no one else on their network", async ({ request }) => {
    const send = (player) => request.post("/api/discover/games/score", { data: { game: "connect", day: "2026-11-28", player, name: "Flood", answers: [] } });
    const player = randomUUID();
    const answers = [];
    for (let i = 0; i < 31; i++) answers.push(await send(player));
    expect(answers.slice(0, 30).every((r) => r.status() !== 429)).toBe(true);
    expect(answers[30].status()).toBe(429);
    expect(Number(answers[30].headers()["retry-after"])).toBeGreaterThan(0);
    expect((await send(randomUUID())).status()).not.toBe(429);
  });

  test("answer bad requests plainly, and keep anyone's answers out of shared caches", async ({ request }) => {
    for (const [path, data] of [
      ["match", { names: "everyone" }],
      ["match", { names: Array(101).fill("a") }],
      ["games/step", {}],
      ["games/score", { player: "x" }],
    ]) {
      const response = await request.post(`/api/discover/${path}`, { data });
      expect(response.status(), path).toBe(400);
      expect((await response.json()).error).toMatch(/^[A-Z]/);
    }
    const listening = await request.get("/api/discover/listening?service=listenbrainz&user=rob");
    expect(listening.headers()["cache-control"]).toContain("private");
    expect((await request.get("/api/discover/account")).headers()["cache-control"]).toContain("no-store");
  });
});
