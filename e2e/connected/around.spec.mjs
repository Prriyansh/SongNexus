// Around You with sign-in on: a campus and a country joined from a browser, a chart that opens with
// its fifth member and shows only artists several named, and leaving.
import { randomInt } from "node:crypto";
import { ABBA, expect, KENDRICK, TAYLOR, test } from "../tests/page.mjs";
import { signIn, signInQuietly, someone } from "./people.mjs";

/** Other members, who share these artists without a browser. */
async function members(playwright, baseURL, id, domain, lists) {
  for (const artists of lists) {
    const request = await playwright.request.newContext({ baseURL });
    const ask = await signInQuietly(request, someone("A Member", domain), baseURL);
    expect((await ask("POST", "communities", { id, artists })).status()).toBe(200);
    await request.dispose();
  }
}
const pickTop = async (page, text, name) => {
  await page.getByRole("combobox", { name: "Add an artist" }).fill(text);
  await page.locator("[role=option]").filter({ visible: true }).first().waitFor();
  await page.getByRole("combobox", { name: "Add an artist" }).press("Enter");
  await expect(page.locator(".dx-top").first()).toContainText(name);
};

test.describe("Around You", () => {
  test("opens a campus's chart with its fifth member, and shows only artists several named", async ({ page, playwright, baseURL }) => {
    const domain = `campus-${randomInt(1e9)}.edu`;
    await members(playwright, baseURL, `campus:${domain}`, domain, [[ABBA, TAYLOR], [ABBA, TAYLOR], [ABBA], [ABBA, KENDRICK]]);
    await signIn(page, someone("Fifth Member", domain));
    await pickTop(page, "abba", "ABBA");
    await page.goto(`/discover/around?c=${encodeURIComponent(`campus:${domain}`)}`);
    const campus = page.locator(`section[aria-label="${domain}"]`);
    await expect(campus).toContainText("The chart opens when 1 more member");
    await campus.getByRole("button", { name: "Join and share my artists" }).click();
    await expect(campus).toContainText("5 members, 5 sharing");
    await expect(campus.getByRole("link", { name: /ABBA/ })).toBeVisible();
    await expect(campus.getByRole("link", { name: /Taylor Swift/ })).toBeVisible();
    // Only one member named Kendrick Lamar, so no one can be picked out by him.
    await expect(campus).not.toContainText("Kendrick Lamar");
    await campus.getByRole("button", { name: "Leave" }).click();
    await expect(campus).toContainText("The chart opens when 1 more member");
  });

  test("offers someone their own campus, and lets no one else into it", async ({ page, playwright, baseURL }) => {
    const domain = `campus-${randomInt(1e9)}.edu`;
    await signIn(page, someone("A Student", domain));
    await page.goto("/discover/around");
    await page.getByRole("button", { name: `Join ${domain} and share my artists` }).click();
    await expect(page.locator(`section[aria-label="${domain}"]`)).toContainText("1 member");
    const request = await playwright.request.newContext({ baseURL });
    const ask = await signInQuietly(request, someone("A Visitor"), baseURL);
    const refused = await ask("POST", "communities", { id: `campus:${domain}`, artists: [ABBA] });
    expect([refused.status(), (await refused.json()).error]).toEqual([403, `Only people signed in with a ${domain} account can join.`]);
    await request.dispose();
  });

  test("joins and leaves a country, and deleting the account leaves it too", async ({ page }) => {
    await signIn(page, someone("A Traveller"));
    await page.goto("/discover/around?c=country:IS");
    const iceland = page.locator("section[aria-label=Iceland]");
    await iceland.getByRole("button", { name: "Join and share my artists" }).click();
    await expect(iceland.getByRole("button", { name: "Leave" })).toBeVisible();
    await page.goto("/discover/around");
    await expect(page.getByRole("heading", { name: "Iceland" })).toBeVisible();
    await page.goto("/discover/you");
    await page.getByRole("button", { name: "Delete account" }).click();
    await page.getByRole("button", { name: "Delete my account and everything synced" }).click();
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    await page.goto("/discover/around");
    await expect(page.getByText("to join your campus or a country")).toBeVisible();
  });
});
