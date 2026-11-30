// Platform Connection with every sign-in on: Spotify there and back, YouTube's permission, public
// usernames, and everything together, with each service's own replies stood in for.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../tests/page.mjs";
import { googleAnswers } from "./people.mjs";
import { SPOTIFY_CLIENT } from "./settings.mjs";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const picture = (n) => [{ url: `https://i.scdn.co/image/${n}`, width: 160, height: 160 }];
const artist = (id, name) => ({ id, name, images: picture(id), genres: [], external_urls: { spotify: `https://open.spotify.com/artist/${id}` } });
const song = (id, name, by) => ({ id, name, artists: [{ name: by }], album: { name: "Album", images: picture(id) }, external_urls: { spotify: `https://open.spotify.com/track/${id}` } });

/** Spotify's sign-in page and API. `world` changes what they answer; `asked` is every API call. */
async function spotifyAnswers(page, world = {}) {
  const asked = [];
  await page.route("https://accounts.spotify.com/authorize**", (route) => {
    const q = new URL(route.request().url()).searchParams;
    world.sent = Object.fromEntries(q);
    const back = world.denied ? `error=access_denied&state=${q.get("state")}` : `code=the-code&state=${q.get("state")}`;
    return route.fulfill({ status: 302, headers: { location: `${q.get("redirect_uri")}?${back}` } });
  });
  await page.route("https://accounts.spotify.com/api/token", (route) => {
    world.swapped = Object.fromEntries(new URLSearchParams(route.request().postData()));
    return route.fulfill({ headers: cors, json: { access_token: "tok", refresh_token: "ref", expires_in: 3600 } });
  });
  await page.route("https://api.spotify.com/**", (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(route.request().url());
    asked.push(url.pathname + url.search);
    if (world.status) return route.fulfill({ status: world.status, headers: cors, json: {} });
    const items = url.pathname.endsWith("/artists")
      ? [artist("a1", "Taylor Swift"), artist("a2", "A band no one knows")]
      : url.pathname.endsWith("/tracks")
        ? [song("t1", "Not Like Us", "Kendrick Lamar")]
        : [{ track: song("t2", "Espresso", "Sabrina Carpenter"), played_at: "2026-11-28T10:00:00Z" }];
    return route.fulfill({ headers: cors, json: { items } });
  });
  return asked;
}

test.describe("Platform Connection: Spotify", () => {
  test("signs in there and back, and shows its lists on their own, credited and linked", async ({ page }) => {
    const world = {};
    const asked = await spotifyAnswers(page, world);
    await page.goto("/discover/library?app=spotify");
    await page.getByRole("button", { name: "Connect with Spotify" }).click();
    const panel = page.locator(".dx-spotify");
    await expect(panel.getByRole("heading", { name: "Your Spotify" })).toBeVisible();
    expect(world.sent).toMatchObject({ client_id: SPOTIFY_CLIENT, code_challenge_method: "S256", scope: "user-top-read user-read-recently-played" });
    expect(world.sent.redirect_uri).toBe(new URL("/discover/library", page.url()).href);
    expect(world.swapped).toMatchObject({ code: "the-code", grant_type: "authorization_code" });
    await expect(page).toHaveURL(/\/discover\/library\?app=spotify$/);
    await expect(panel.getByRole("img", { name: "Spotify" })).toBeVisible();
    await expect(panel.getByRole("link", { name: "Taylor Swift", exact: true })).toHaveAttribute("href", "https://open.spotify.com/artist/a1");
    await expect(panel.getByRole("link", { name: "Kendrick Lamar in the credits" })).toBeVisible();
    await expect(panel).toContainText("Espresso");
    await panel.getByRole("tab", { name: "All time" }).click();
    await expect.poll(() => asked.some((a) => a.includes("top/artists?time_range=long_term"))).toBe(true);
    // What Spotify said stays in its panel: nothing of it is kept, or listed with other apps'.
    await expect(page.getByLabel("Your music, together")).not.toContainText("Taylor Swift");
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => localStorage[k].includes("Taylor Swift")))).toEqual([]);
    const { violations } = await new AxeBuilder({ page }).include(".dx-app-detail").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
    await page.reload();
    await expect(panel.getByRole("heading", { name: "Your Spotify" })).toBeVisible();
    await panel.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("button", { name: "Connect with Spotify" })).toBeVisible();
  });

  test("says when someone doesn't allow it, or isn't on the site's list, and points to importing", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    const world = { denied: true };
    await spotifyAnswers(page, world);
    await page.goto("/discover/library?app=spotify");
    await page.getByRole("button", { name: "Connect with Spotify" }).click();
    await expect(page.getByText("You didn’t let Song Nexus see your Spotify listening.")).toBeVisible();
    Object.assign(world, { denied: false, status: 403 });
    await page.getByRole("button", { name: "Connect with Spotify" }).click();
    await expect(page.getByText(/only lets the people this site’s owner has added/)).toBeVisible();
    await expect(page.getByLabel("Choose your Spotify file")).toBeAttached();
  });

  test("won't finish a sign-in this browser didn't start", async ({ page }) => {
    const world = {};
    await spotifyAnswers(page, world);
    await page.goto("/discover/library?code=someone-elses&state=not-ours");
    await expect(page.getByText("Spotify didn’t sign you in. Try connecting again.")).toBeVisible();
    expect(world.swapped).toBeUndefined();
  });
});

test.describe("Platform Connection: YouTube", () => {
  const likes = (page, items, status = 200) =>
    page.route("https://www.googleapis.com/youtube/v3/videos**", (route) =>
      route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ status, headers: cors, json: { items } }),
    );

  test("shows the music someone liked, linked to YouTube Music, and nothing else they liked", async ({ page }) => {
    await googleAnswers(page, null);
    await likes(page, [
      { id: "v1", snippet: { categoryId: "10", title: "Not Like Us", channelTitle: "Kendrick Lamar - Topic", thumbnails: { medium: { url: "https://i.ytimg.com/v1.jpg" } } } },
      { id: "v2", snippet: { categoryId: "15", title: "A cat", channelTitle: "Cats" } },
    ]);
    await page.goto("/discover/library?app=youtube-music");
    await page.getByRole("button", { name: "Connect YouTube" }).click();
    const panel = page.locator(".dx-youtube");
    await expect(panel.getByRole("link", { name: "Not Like Us" })).toHaveAttribute("href", "https://music.youtube.com/watch?v=v1");
    await expect(panel.getByRole("link", { name: "Kendrick Lamar in the credits" })).toBeVisible();
    await expect(panel).not.toContainText("A cat");
    await expect(panel.getByRole("link", { name: "YouTube Terms of Service" })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).include(".dx-app-detail").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
    await panel.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("button", { name: "Connect YouTube" })).toBeVisible();
  });

  test("says when the window closed, and when YouTube refuses", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    await googleAnswers(page, null, { closed: true });
    await page.goto("/discover/library?app=youtube-music");
    await page.getByRole("button", { name: "Connect YouTube" }).click();
    await expect(page.getByText("The Google window closed before you chose.")).toBeVisible();
    await page.unroute("https://accounts.google.com/gsi/client");
    await googleAnswers(page, null);
    await likes(page, [], 403);
    await page.reload();
    await page.getByRole("button", { name: "Connect YouTube" }).click();
    await expect(page.getByText(/YouTube didn’t let this site read your likes/)).toBeVisible();
  });
});

test.describe("Platform Connection: usernames", () => {
  const connect = async (page, app, label, user) => {
    await page.getByRole("button", { name: new RegExp(`^${app}`) }).click();
    await page.getByLabel(label).fill(user);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
  };

  test("reads ListenBrainz, Last.fm and Deezer, puts them together, and finds how the artists connect", async ({ page }) => {
    await page.goto("/discover/library");
    await connect(page, "ListenBrainz", /ListenBrainz username/, "rob");
    await expect(page.getByLabel("ListenBrainz: rob")).toContainText("120 plays");
    await connect(page, "Last.fm", /Last.fm username/, "rob");
    await expect(page.getByLabel("Last.fm: rob")).toContainText("64 plays");
    await connect(page, "Deezer", /Deezer profile number/, "12");
    await expect(page.getByLabel("Deezer: 12")).toContainText("ABBA");
    const together = page.getByLabel("Your music, together");
    await expect(together.getByRole("link", { name: /Kendrick Lamar/ })).toContainText("ListenBrainz · Last.fm");
    await expect(together).toContainText("A band no one knows");
    await expect(page.getByRole("heading", { name: "Your artists who worked together" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /^Last.fm/ })).toContainText("Connected as rob");
    await page.getByLabel("Deezer: 12").getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByLabel("Deezer: 12")).toHaveCount(0);
  });

  test("says when a service knows no one by that name", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    await page.goto("/discover/library");
    await connect(page, "Last.fm", /Last.fm username/, "nobody");
    await expect(page.getByText("Last.fm has no user by that name.")).toBeVisible();
    await connect(page, "Deezer", /Deezer profile number/, "404");
    await expect(page.getByText("Deezer has no public profile with that number.")).toBeVisible();
  });
});
