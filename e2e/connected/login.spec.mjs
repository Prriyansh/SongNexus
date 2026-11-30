// Signing in with Google, for real as far as Song Nexus goes: its own routes check a signed token,
// keep a session, sync what's saved between browsers, and delete an account for good.
import { ABBA, expect, KENDRICK, test } from "../tests/page.mjs";
import { googleAnswers, signIn, signInQuietly, someone, tokenFor } from "./people.mjs";

/** Another browser of the same kind, set up as page.mjs sets up the first. */
async function another(browser, page, options) {
  const context = await browser.newContext(options);
  const other = await context.newPage();
  await other.addInitScript(() => localStorage.setItem("song-nexus-tour-seen", "1"));
  await other.route("https://**", (route) => route.fulfill({ contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") }));
  return other;
}
const pickTop = async (page, text, name) => {
  await page.getByRole("combobox", { name: "Add an artist" }).fill(text);
  await page.locator("[role=option]").filter({ visible: true }).first().waitFor();
  await page.getByRole("combobox", { name: "Add an artist" }).press("Enter");
  await expect(page.locator(".dx-top").first()).toContainText(name);
};

test.describe("Login", () => {
  test("keeps a Top 5 the same in every browser someone signs in from, and signs out clean", async ({ page, browser, contextOptions }) => {
    const ada = someone();
    await signIn(page, ada);
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/discover/account/data") && r.request().method() === "PUT" && r.ok());
    await pickTop(page, "abba", "ABBA");
    await saved;
    const elsewhere = await another(browser, page, contextOptions);
    await signIn(elsewhere, ada);
    await expect(elsewhere.locator(".dx-top").first()).toContainText("ABBA");
    await elsewhere.context().close();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    await expect(page.locator(".dx-top").first()).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  });

  test("stays signed in across pages and reloads, in a cookie scripts can't read", async ({ page, context }) => {
    await signIn(page, someone("Grace Hopper"));
    await page.goto("/discover/around");
    await expect(page.getByRole("heading", { name: "Your communities" })).toBeVisible();
    await page.goto("/discover/you");
    await expect(page.locator(".dx-you")).toContainText("Grace Hopper");
    const session = (await context.cookies()).find((c) => /session/i.test(c.name));
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax" });
    expect(await page.evaluate(() => document.cookie)).not.toContain(session.value);
  });

  test("keeps one person's things from the next on a shared computer", async ({ page }) => {
    await signIn(page, someone("First Person"));
    await pickTop(page, "abba", "ABBA");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign in with Google" }).waitFor();
    const second = someone("Second Person");
    await googleAnswers(page, tokenFor(second));
    await page.reload();
    await page.getByRole("button", { name: "Sign in with Google" }).click();
    await expect(page.locator(".dx-you")).toContainText("Second Person");
    await expect(page.locator("main")).not.toContainText("ABBA");
  });

  test("refuses a token someone else signed, one for another site, and one that ran out", async ({ page, allowed, request, baseURL }) => {
    allowed.push(/Failed to load resource/);
    const eve = someone("Eve");
    for (const token of [tokenFor(eve, { forged: true }), tokenFor(eve, { aud: "another-site" }), tokenFor(eve, { exp: 1000 }), "not.a.token"]) {
      const response = await request.post("/api/discover/account/session", { headers: { origin: baseURL }, data: { credential: token } });
      expect(response.status()).toBe(401);
      expect(response.headers()["set-cookie"] ?? "").not.toMatch(/session=[^;]{10}/);
    }
    await googleAnswers(page, tokenFor(eve, { forged: true }));
    await page.goto("/discover/you");
    await page.getByRole("button", { name: "Sign in with Google" }).click();
    await expect(page.locator("main [role=alert]").first()).toBeVisible();
    await expect(page.locator(".dx-you")).toHaveCount(0);
  });

  test("takes changes only from the site itself", async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    const ask = await signInQuietly(request, someone(), baseURL);
    expect((await ask("PUT", "account/data", { games: {}, hidden: [], top: [], services: [] })).status()).toBe(200);
    for (const headers of [{ origin: "https://elsewhere.example" }, { origin: "null" }, {}])
      expect((await ask("PUT", "account/data", { games: {}, hidden: [], top: [], services: [] }, headers)).status()).toBe(403);
    await request.dispose();
  });

  test("deletes an account for good: every browser is signed out, and nothing can bring it back", async ({ page, browser, contextOptions, playwright, baseURL, allowed }) => {
    allowed.push(/Failed to load resource/);
    const ada = someone("Going Away");
    await signIn(page, ada);
    await pickTop(page, "abba", "ABBA");
    const request = await playwright.request.newContext({ baseURL });
    const ask = await signInQuietly(request, ada, baseURL);
    expect((await ask("PUT", "account/data", { games: {}, hidden: [], top: [], services: [] })).status()).toBe(200);
    const elsewhere = await another(browser, page, contextOptions);
    await signIn(elsewhere, ada);

    await page.getByRole("button", { name: "Delete account" }).click();
    await page.getByRole("button", { name: "Delete my account and everything synced" }).click();
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    // Another browser, still holding its session, can neither save nor join.
    expect((await ask("PUT", "account/data", { games: {}, hidden: [], top: [{ id: ABBA, name: "ABBA", note: "", photo: null }], services: [] })).status()).toBe(401);
    expect((await ask("POST", "communities", { id: "country:SE", artists: [KENDRICK] })).status()).toBe(401);
    await elsewhere.reload();
    await expect(elsewhere.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    // Signing in again starts empty.
    const fresh = await (await request.post("/api/discover/account/session", { headers: { origin: baseURL }, data: { credential: tokenFor(ada, { iat: 1 }) } })).json();
    expect(fresh.synced.top).toEqual([]);
    await elsewhere.context().close();
    await request.dispose();
  });
});
