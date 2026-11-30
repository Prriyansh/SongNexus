// People for the connected tests: Google ID tokens signed with the run's own key, signing in through
// a stand-in for Google's button, and signing in without a browser.
import { createPrivateKey, generateKeyPairSync, randomInt, sign } from "node:crypto";
import { expect } from "../tests/page.mjs";
import { GOOGLE_CLIENT } from "./settings.mjs";

const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const strangersKey = () => generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

/** Someone new each time: a number no other test uses, and a name. `domain` is a Workspace account. */
export const someone = (name = "Ada Lovelace", domain) => ({ sub: String(randomInt(1e9, 2e14)), name, domain });

/** A token Google could have signed for this person; `forged` is signed by someone else. */
export function tokenFor({ sub, name, domain }, { forged = false, ...claims } = {}) {
  const head = part({ alg: "RS256", kid: "test", typ: "JWT" });
  const body = part({
    iss: "https://accounts.google.com",
    aud: GOOGLE_CLIENT,
    sub,
    name,
    picture: "https://lh3.googleusercontent.com/a/photo",
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...(domain ? { hd: domain } : {}),
    ...claims,
  });
  const key = forged ? strangersKey() : createPrivateKey(process.env.E2E_GOOGLE_KEY);
  return `${head}.${body}.${sign("RSA-SHA256", Buffer.from(`${head}.${body}`), key).toString("base64url")}`;
}

/** Google's own script, as far as Song Nexus uses it: a button that answers with `token`, and permissions. */
export async function googleAnswers(page, token, { permission = { access_token: "yt-token" }, closed = false } = {}) {
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        let options;
        window.google = { accounts: {
          id: {
            initialize(o) { options = o; },
            renderButton(element) {
              const button = document.createElement("button");
              button.textContent = "Sign in with Google";
              button.onclick = () => options.callback({ credential: ${JSON.stringify(token ?? "")} });
              element.replaceChildren(button);
            },
            disableAutoSelect() {},
          },
          oauth2: {
            initTokenClient: (o) => ({ requestAccessToken: () => ${closed ? 'o.error_callback({ type: "popup_closed" })' : `o.callback(${JSON.stringify(permission)})`} }),
            revoke() {},
          },
        } };`,
    }),
  );
}

/** Signs in on You, in this page's browser. */
export async function signIn(page, person) {
  await googleAnswers(page, tokenFor(person));
  await page.goto("/discover/you");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.locator(".dx-you")).toContainText(person.name);
}

/** Signs in without a browser, and gives a way to ask as that person (their cookie needs https to be kept). */
export async function signInQuietly(request, person, baseURL) {
  const response = await request.post("/api/discover/account/session", { headers: { origin: baseURL }, data: { credential: tokenFor(person) } });
  expect(response.status()).toBe(200);
  const cookie = response.headers()["set-cookie"].split(";")[0];
  return (method, path, data, headers = { origin: baseURL }) => request.fetch(`/api/discover/${path}`, { method, headers: { ...headers, cookie }, data });
}
