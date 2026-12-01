// Friends in a real browser: two playlists on one map, joined by a short code, an invitation link, or
// a long link where codes aren't set up, and links with a note.
import { TAYLOR, VAMPIRE, kept, stubApp } from "./app-data.mjs";
import { expect, test } from "./page.mjs";

const paste = (page) => page.getByLabel("Paste a playlist");
const use = async (page, songs = "vampire - Olivia Rodrigo") => {
  await paste(page).fill(songs);
  await page.getByRole("button", { name: "Use pasted songs" }).click();
};

test.describe("Friends", () => {
  test("opens Friend paths in a dialog and lets you cancel or copy your link", async ({ page, context }) => {
    await stubApp(page, { profile: { artists: [{ id: TAYLOR, name: "Taylor Swift" }] } });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/friends");
    const trigger = page.getByRole("button", { name: "Friend paths", exact: true });
    const dialog = page.getByRole("dialog", { name: "Send your artists to a friend" });
    const name = dialog.getByPlaceholder("Your name (optional)");
    await expect(page.locator('.sidebar a[href="/discover/friends"]')).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    await trigger.click();
    await name.fill("Draft");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL("/friends");
    await trigger.click();
    await expect(name).toHaveValue("");
    await name.fill("Alex");
    await dialog.getByRole("button", { name: "Copy your link" }).click();
    await expect(dialog.getByText("Copied", { exact: true })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Alex’s artists" })).toBeVisible();
  });

  test("gives a short code and opens the map once a friend joins with it", async ({ page }) => {
    const { world } = await stubApp(page);
    await page.goto("/friends");
    await expect(page.getByRole("button", { name: "Use pasted songs" })).toBeDisabled();
    await use(page);
    await page.getByRole("button", { name: "Get a code to share" }).click();
    await expect(page.locator(".room-code")).toHaveText("ABC234");
    await expect(page.locator(".room-waiting")).toContainText("Waiting for your friend");
    world.room = { ...world.room, guest: { name: "Sam", songs: [{ title: "Kill Bill", artist: "SZA" }] } };
    await expect(page.locator(".web-live-label")).toContainText("YOU AND SAM", { timeout: 15_000 });
    await expect(page.locator(".taste-legend")).toContainText("You should listen");
    await expect(page.getByRole("button", { name: "Why is this here: SZA" })).toHaveCount(1);
    await page.reload();
    await expect(page.locator(".web-live-label")).toContainText("YOU AND SAM");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test("lets a friend join from the link, with the songs they saved", async ({ page }) => {
    const { asked } = await stubApp(page);
    await page.goto("/friends?code=ABC234");
    await expect(page.getByRole("heading", { name: "Priya wants to compare playlists" })).toBeVisible();
    await page.evaluate(
      (id) => localStorage.setItem("song-nexus-profile", JSON.stringify({ artists: [], songs: [{ id, title: "vampire", artist: "Olivia Rodrigo" }], albums: [], genres: [] })),
      VAMPIRE,
    );
    await page.reload();
    await expect(paste(page)).toHaveValue("");
    await page.getByRole("button", { name: "Autofill from About Me" }).click();
    await expect(paste(page)).toHaveValue("vampire - Olivia Rodrigo");
    await page.getByRole("button", { name: "Use pasted songs" }).click();
    await expect(page.locator(".web-live-label")).toContainText("YOU AND PRIYA");
    expect(asked.find((a) => a.path === "/api/rooms/ABC234" && a.body).body.songs).toEqual([{ title: "vampire", artist: "Olivia Rodrigo" }]);
  });

  test("takes a code typed in, and says when it's wrong", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    await stubApp(page);
    await page.goto("/friends");
    await page.getByLabel("Room code").fill("nope22");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText(/doesn’t match a room/)).toBeVisible();
    await page.getByLabel("Room code").fill("abc234");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Priya wants to compare playlists" })).toBeVisible();
  });

  test("falls back to a long link where codes aren't set up, which opens as an invitation", async ({ page, allowed }) => {
    allowed.push(/Failed to load resource/);
    const { world, asked } = await stubApp(page);
    world.roomsUnavailable = true;
    await page.goto("/friends");
    await use(page, "vampire - Olivia Rodrigo\nKill Bill - SZA");
    await page.getByRole("button", { name: "Get a code to share" }).click();
    const link = new URL(await page.getByLabel("Your friend link").inputValue());
    expect(link.pathname + link.hash).toMatch(/^\/friends#a=/);
    await page.evaluate(() => localStorage.clear());
    await page.goto("/about");
    const before = asked.length;
    await page.goto(link.pathname + link.hash);
    await expect(page.locator(".taste-box h3").filter({ hasText: "wants to compare playlists" })).toBeVisible();
    // The playlist is in the part of the link a browser never sends.
    expect(asked.slice(before).some((a) => a.path.includes("vampire"))).toBe(false);
    await use(page, "Dancing Queen - ABBA");
    await expect(page.getByRole("button", { name: "Why is this here: SZA" })).toHaveCount(1);
    expect(await kept(page, "song-nexus-room")).toBeNull();
  });
});
