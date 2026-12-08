// @vitest-environment jsdom
// Library's music apps in a browser: choosing an app, importing files, the imports kept, everything
// together, signing in with Spotify (and coming back from it), and YouTube likes.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/discover/library" }));
vi.mock("../lib/imports", async (actual) => ({ ...(await actual<typeof import("../lib/imports")>()), readExports: vi.fn() }));

import BrandMark from "../components/BrandMark";
import Library, { together } from "../components/Library";
import { leave } from "../components/SpotifyPanel";
import { readExports, type Tally } from "../lib/imports";
import { importsIn, IMPORTS_KEY, type Imported } from "../lib/music-apps";
import { SAMPLE_KIND } from "../lib/sample-imports";
import { connectedIn, SERVICES_KEY } from "../lib/services";
import { SPOTIFY_FLOW_KEY, SPOTIFY_TOKENS_KEY, tokensIn } from "../lib/spotify";
import type { ArtistRef } from "../lib/types";
import { all, box, click, find, mount, render, unmount } from "./dom";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const person = (n: number, name: string): ArtistRef => ({ id: id(n), name, note: `note ${n}`, listeners: null, photo: null });
const ADELE = person(1, "Adele");
const DRAKE = person(2, "Drake");
const KNOWN: Record<string, ArtistRef> = { Adele: ADELE, Drake: DRAKE };
const SPOTIFY = { spotify: "0123456789abcdef0123456789abcdef", youtube: null };
const YOUTUBE = { spotify: null, youtube: "google-client" };

type Handler = (url: URL, init?: RequestInit) => unknown;
let handlers: Record<string, Handler> = {};
const flush = async (turns = 8) => {
  for (let i = 0; i < turns; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/discover/library");
  handlers = {
    "/api/discover/match": (_url, init) => ({ artists: (JSON.parse(String(init!.body)).names as string[]).map((n) => KNOWN[n] ?? null) }),
    "/api/discover/nexus": () => ({ artists: [], linked: [], between: [] }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, window.location.origin);
      const key = url.origin === window.location.origin ? url.pathname : `${url.origin}${url.pathname}`;
      const reply = await handlers[key](url, init);
      if (typeof reply === "number") return { ok: false, status: reply, json: async () => ({ error: `Refused (${reply})` }) };
      return { ok: true, status: 200, json: async () => reply };
    }),
  );
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 0));
  mount();
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.mocked(readExports).mockReset();
  delete (window as { google?: unknown }).google;
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

const card = (name: string) => all("button.dx-app").find((b) => b.querySelector("strong")!.textContent === name)!;
const text = () => box.textContent!;
const button = (words: string) => all("button").find((b) => b.textContent!.includes(words))!;
const typeInto = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const choose = (files: File[]) =>
  act(async () => {
    const input = find<HTMLInputElement>("input[type=file]");
    Object.defineProperty(input, "files", { value: files, configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
const drag = (type: string, files: File[] = []) =>
  act(async () => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { files } });
    find(".dx-drop").dispatchEvent(event);
  });
const tally = (artists: [string, number, number][], extra: Partial<Tally> = {}): Tally => ({
  app: "spotify",
  kinds: ["streaming history"],
  plays: 120,
  saved: 0,
  from: "2025-01-07",
  to: "2025-11-11",
  artists: artists.map(([name, plays, saved]) => ({ name, plays, saved })),
  read: 1,
  skipped: 0,
  ...extra,
});
const stored = (imports: Partial<Imported>[]) =>
  localStorage.setItem(
    IMPORTS_KEY,
    JSON.stringify(imports.map((i, n) => ({ id: `i${n}`, app: "spotify", kinds: ["streaming history"], added: "2026-11-29", plays: 0, saved: 0, from: null, to: null, artists: [], ...i }))),
  );
const visit = (a: ArtistRef) => ({ id: a.id, name: a.name, note: a.note, photo: null });

describe("choosing an app", () => {
  it("shows every app, opens one in its address, and closes it again", async () => {
    await render(<Library />);
    expect(all("button.dx-app").map((b) => b.querySelector("strong")!.textContent)).toEqual([
      "Spotify",
      "YouTube Music",
      "Apple Music",
      "Last.fm",
      "ListenBrainz",
      "Deezer",
      "TIDAL, SoundCloud and more",
    ]);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await click(card("Spotify"));
    await flush(1);
    expect(window.location.search).toBe("?app=spotify");
    expect(card("Spotify").getAttribute("aria-expanded")).toBe("true");
    expect(card("Spotify").getAttribute("aria-controls")).toBe("music-app");
    expect(find("#music-app h3").textContent).toBe("Spotify");
    expect(text()).toContain("Spotify sign-in isn’t set up on this site.");
    expect(text()).toContain("Spotify takes up to 5 days");
    expect(find<HTMLAnchorElement>(".dx-how a").href).toBe("https://www.spotify.com/account/privacy/");
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    await click(card("Spotify"));
    expect(window.location.search).toBe("");
    await click(card("TIDAL, SoundCloud and more"));
    expect(text()).toContain("Drop your playlist file here");
    await click(find("button[aria-label='Close TIDAL, SoundCloud and more']"));
    expect(box.querySelector("#music-app")).toBeNull();
    // Back and forward change the address too.
    window.history.replaceState(null, "", "/discover/library?app=apple-music");
    await act(async () => void window.dispatchEvent(new PopStateEvent("popstate")));
    expect(find("#music-app h3").textContent).toBe("Apple Music");
    window.history.replaceState(null, "", "/discover/library?app=nonsense");
    await act(async () => void window.dispatchEvent(new PopStateEvent("popstate")));
    expect(box.querySelector("#music-app")).toBeNull();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    await click(card("Deezer"));
    expect(find("#music-app h3").textContent).toBe("Deezer");
  });

  it("connects a service by username, refusing names it couldn't have, and says so on its card", async () => {
    await render(<Library />);
    await click(card("Last.fm"));
    handlers["/api/discover/listening"] = () => ({ artists: [{ name: "Adele", plays: 40, artist: ADELE }] });
    await typeInto(find<HTMLInputElement>("#user-lastfm"), "1bad");
    await act(async () => void find("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(find("[role=alert]").textContent).toBe("That isn’t a Last.fm username.");
    await typeInto(find<HTMLInputElement>("#user-lastfm"), "rob");
    await act(async () => void find("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await flush();
    expect(connectedIn(localStorage.getItem(SERVICES_KEY))).toEqual([{ service: "lastfm", user: "rob" }]);
    expect(card("Last.fm").textContent).toContain("Connected as rob");
    expect(text()).toContain("1 artist of 1 in this catalog.");
    localStorage.setItem(SERVICES_KEY, JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ service: "deezer", user: String(i) }))));
    handlers["/api/discover/listening"] = () => ({ artists: [] });
    await act(async () => void window.dispatchEvent(new StorageEvent("storage")));
    await typeInto(find<HTMLInputElement>("#user-lastfm"), "sam");
    await act(async () => void find("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(text()).toContain("You can connect up to 6.");
  });
});

describe("importing a file", () => {
  it("reads the file, finds its artists in the catalog, keeps the import and shows it", async () => {
    vi.mocked(readExports).mockResolvedValue(
      tally([
        ["Adele", 60, 0],
        ["Some Local Band", 0, 4],
        ["Drake", 30, 2],
        ...Array.from({ length: 10 }, (_, i): [string, number, number] => [`Band ${i}`, 1, 0]),
      ]),
    );
    await render(<Library />);
    await click(card("Spotify"));
    const file = new File(["{}"], "my_spotify_data.zip");
    await choose([file]);
    await flush();
    expect(vi.mocked(readExports).mock.calls[0][0]).toEqual([{ name: "my_spotify_data.zip", blob: file }]);
    expect(find(".dx-drop [role=status]").textContent).toBe("Added 13 artists, 2 of them in this catalog.");
    const [kept] = importsIn(localStorage.getItem(IMPORTS_KEY));
    expect(kept).toMatchObject({ app: "spotify", kinds: ["streaming history"], plays: 120, from: "2025-01-07", to: "2025-11-11" });
    expect(kept.artists.slice(0, 3)).toEqual([
      { name: "Adele", plays: 60, saved: null, artist: visit(ADELE) },
      { name: "Some Local Band", plays: null, saved: 4, artist: null },
      { name: "Drake", plays: 30, saved: 2, artist: visit(DRAKE) },
    ]);
    expect(card("Spotify").textContent).toContain("Imported");
    const imported = find("[aria-label='Spotify import']");
    expect(imported.textContent).toContain("Spotify · streaming history");
    expect(imported.textContent).toContain("120 plays, 7 Jan 2025 to 11 Nov 2025 · 2 of 13 artists in this catalog · imported");
    expect(imported.textContent).toContain("60 plays");
    expect(imported.textContent).toContain("4 saved songs · not in this catalog");
    expect(imported.querySelector("summary")!.textContent).toBe("All 13 artists");
    expect(text()).toContain("13 artists from 1 source; 2 in this catalog.");
    await click(button("Remove"));
    expect(importsIn(localStorage.getItem(IMPORTS_KEY))).toEqual([]);
  });

  it("imports a sample YouTube Music file in one click, through the same reading, and says it's made up", async () => {
    vi.mocked(readExports).mockResolvedValue(tally([["Adele", 9, 0], ["Drake", 4, 0]], { app: "youtube-music", kinds: ["play history"] }));
    await render(<Library />);
    await click(card("Spotify"));
    expect(text()).not.toContain("Use a sample");
    await click(card("YouTube Music"));
    await click(button("Use a sample YouTube Music file"));
    await flush();
    const [[picked]] = vi.mocked(readExports).mock.calls[0];
    expect(picked.name).toBe("watch-history.json");
    expect(find(".dx-drop [role=status]").textContent).toBe("Added the sample’s 2 artists, 2 of them in this catalog.");
    const [kept] = importsIn(localStorage.getItem(IMPORTS_KEY));
    expect(kept).toMatchObject({ app: "youtube-music", kinds: ["play history", SAMPLE_KIND] });
    expect(find("[aria-label='YouTube Music import']").textContent).toContain(`YouTube Music · play history, ${SAMPLE_KIND}`);
  });

  it("takes dropped files, and says when they hold no listening or can't be read", async () => {
    vi.mocked(readExports).mockResolvedValueOnce(tally([])).mockResolvedValueOnce(tally([])).mockRejectedValueOnce(new Error("That zip file is damaged."));
    await render(<Library />);
    await click(card("Apple Music"));
    await drag("dragover");
    expect(find(".dx-drop").className).toContain("dx-drop-over");
    await drag("dragleave");
    expect(find(".dx-drop").className).not.toContain("dx-drop-over");
    await drag("drop", [new File(["a"], "a.csv")]);
    await flush();
    expect(find("[role=alert]").textContent).toBe("No listening found in that file. Check it’s the file from the steps above.");
    await drag("drop", [new File(["a"], "a.csv"), new File(["b"], "b.csv")]);
    await flush();
    expect(find("[role=alert]").textContent).toContain("No listening found in those files.");
    await choose([new File(["z"], "z.zip")]);
    await flush();
    expect(find("[role=alert]").textContent).toBe("That zip file is damaged.");
    await choose([]);
    expect(readExports).toHaveBeenCalledTimes(3);
  });

  it("says when the catalog can't be asked, and keeps nothing then", async () => {
    let read: (t: Tally) => void = () => {};
    vi.mocked(readExports).mockImplementation(() => new Promise((resolve) => (read = resolve)));
    handlers["/api/discover/match"] = () => 429;
    await render(<Library />);
    await click(card("YouTube Music"));
    await choose([new File(["x"], "takeout.zip")]);
    expect(find(".dx-drop [role=status]").textContent).toBe("Reading 1 file…");
    expect(find<HTMLInputElement>("input[type=file]").disabled).toBe(true);
    await act(async () => read(tally([["Adele", 1, 0]])));
    await flush();
    expect(find("[role=alert]").textContent).toBe("Refused (429)");
    expect(localStorage.getItem(IMPORTS_KEY)).toBeNull();
  });
});

describe("the imports kept, and everything together", () => {
  it("shows each import as it was, from a file of saved songs too, and counts several of an app", async () => {
    stored([
      { app: "file", kinds: ["songs"], saved: 3, artists: [{ name: "Drake", plays: null, saved: 3, artist: visit(DRAKE) }] },
      { app: "youtube-music", kinds: ["play history"], plays: 5, artists: [{ name: "Adele", plays: 5, saved: null, artist: visit(ADELE) }] },
      { app: "youtube-music", kinds: ["play history"], plays: 1, artists: [] },
    ]);
    await render(<Library />);
    expect(find("[aria-label='A file import']").textContent).toContain("3 saved songs · 1 of 1 artist in this catalog");
    expect(card("YouTube Music").textContent).toContain("2 imports");
    expect(card("TIDAL, SoundCloud and more").textContent).toContain("Imported");
    expect(text()).toContain("2 artists from 3 sources; 2 in this catalog.");
    await unmount();
    mount();
    stored([{ app: "file", kinds: ["songs"], artists: [{ name: "Counted nothing", plays: null, saved: null, artist: null }] }]);
    await render(<Library />);
    expect(find("[aria-label='A file import']").textContent).toContain("0 saved songs · not in this catalog");
  });

  it("joins every source's artists in turn, each once, naming where each came from", () => {
    const joined = together([
      { name: "Spotify file", artists: [{ name: "Adele", artist: ADELE }, { name: "Band", artist: null }] },
      { name: "Last.fm", artists: [{ name: "Drake", artist: DRAKE }, { name: "adele", artist: ADELE }, { name: "band", artist: null }] },
      { name: "Last.fm", artists: [{ name: "Adele", artist: ADELE }] },
    ]);
    expect(joined.map((j) => [j.name, j.sources])).toEqual([
      ["Adele", ["Spotify file", "Last.fm"]],
      ["Drake", ["Last.fm"]],
      ["Band", ["Spotify file", "Last.fm"]],
    ]);
    expect(together([], 5)).toEqual([]);
  });

  it("offers a way in before there is anything", async () => {
    await render(<Library />);
    expect(text()).toContain("the artists from all your apps show here in one list");
    expect(text()).not.toContain("Your sources");
  });
});

describe("signing in with Spotify", () => {
  const top = {
    items: [
      { id: "a1", name: "Adele", images: [{ url: "https://i.scdn.co/a1", width: 160 }], external_urls: { spotify: "https://open.spotify.com/artist/a1" } },
      { name: "Nobody Known", images: [] },
    ],
  };
  const tracks = {
    items: [
      { id: "t1", name: "Hello", artists: [{ name: "Adele" }], album: { name: "25", images: [{ url: "https://i.scdn.co/t1", width: 64 }] } },
      { name: "No ID", artists: [{ name: "Nobody Known" }] },
    ],
  };
  const recent = { items: [{ track: { id: "t2", name: "Hotline Bling", artists: [{ name: "Drake" }], album: { name: "Views" } }, played_at: "2026-11-28T10:00:00Z" }] };
  const signedIn = (tokens: Record<string, unknown> = { access: "acc", refresh: "ref", expires: Date.now() + 3_600_000 }) =>
    localStorage.setItem(SPOTIFY_TOKENS_KEY, JSON.stringify(tokens));
  const spotifyApi = (status?: number) => {
    const asked: string[] = [];
    const answer = (body: unknown) => (url: URL, init?: RequestInit) => {
      asked.push(`${url.pathname}${url.search} ${new Headers(init!.headers).get("Authorization")}`);
      return status ?? body;
    };
    handlers["https://api.spotify.com/v1/me/top/artists"] = answer(top);
    handlers["https://api.spotify.com/v1/me/top/tracks"] = answer(tracks);
    handlers["https://api.spotify.com/v1/me/player/recently-played"] = answer(recent);
    return asked;
  };

  it("sends people to Spotify with a PKCE challenge, keeping the verifier in this tab", async () => {
    const to = vi.spyOn(leave, "to").mockImplementation(() => {});
    window.history.replaceState(null, "", "/discover/library?app=spotify");
    await render(<Library config={SPOTIFY} />);
    await click(button("Connect with Spotify"));
    await flush();
    const url = new URL(to.mock.calls[0][0]);
    const flow = JSON.parse(sessionStorage.getItem(SPOTIFY_FLOW_KEY)!);
    expect(url.searchParams.get("client_id")).toBe(SPOTIFY.spotify);
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/discover/library");
    expect(url.searchParams.get("state")).toBe(flow.state);
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    to.mockRestore();
  });

  it("finishes the sign-in Spotify sends back, then shows Spotify's lists on their own, linked back", async () => {
    sessionStorage.setItem(SPOTIFY_FLOW_KEY, JSON.stringify({ verifier: "ver", state: "st" }));
    window.history.replaceState(null, "", "/discover/library?code=abc&state=st");
    let sent: Record<string, string> = {};
    handlers["https://accounts.spotify.com/api/token"] = (_url, init) => {
      sent = Object.fromEntries(init!.body as URLSearchParams);
      return { access_token: "acc", refresh_token: "ref", expires_in: 3600 };
    };
    const asked = spotifyApi();
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(sent).toMatchObject({ code: "abc", code_verifier: "ver", grant_type: "authorization_code" });
    expect(window.location.search).toBe("?app=spotify");
    expect(sessionStorage.getItem(SPOTIFY_FLOW_KEY)).toBeNull();
    expect(tokensIn(localStorage.getItem(SPOTIFY_TOKENS_KEY))?.access).toBe("acc");
    expect(card("Spotify").textContent).toContain("Signed in");
    expect(text()).toContain("You’re signed in. Your Spotify is below, on its own.");
    const panel = find(".dx-spotify");
    expect(panel.querySelector("img[alt=Spotify]")!.getAttribute("src")).toBe("/brands/spotify-logo-white.svg");
    expect(panel.textContent).toContain("OPEN SPOTIFY");
    expect(panel.querySelector<HTMLAnchorElement>("a[href='https://open.spotify.com/artist/a1']")!.textContent).toBe("Adele");
    expect(panel.querySelector("a[aria-label='Adele in the credits']")).not.toBeNull();
    expect(panel.querySelector("a[aria-label='Drake in the credits']")).not.toBeNull();
    expect(panel.textContent).toContain("Hotline Bling");
    expect(asked).toContain("/v1/me/top/artists?time_range=short_term&limit=50 Bearer acc");
    await click(all("[role=tab]").find((t) => t.textContent === "All time")!);
    await flush();
    expect(asked).toContain("/v1/me/top/tracks?time_range=long_term&limit=50 Bearer acc");
    await click(button("Disconnect"));
    expect(localStorage.getItem(SPOTIFY_TOKENS_KEY)).toBeNull();
    expect(box.querySelector(".dx-spotify")).toBeNull();
  });

  it("says when the sign-in wasn't allowed, didn't match, or Spotify refused it", async () => {
    window.history.replaceState(null, "", "/discover/library?error=access_denied&state=st");
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find("[role=alert]").textContent).toBe("You didn’t let Song Nexus see your Spotify listening.");
    await unmount();
    mount();
    sessionStorage.setItem(SPOTIFY_FLOW_KEY, JSON.stringify({ verifier: "ver", state: "st" }));
    window.history.replaceState(null, "", "/discover/library?code=abc&state=other");
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find("[role=alert]").textContent).toBe("Spotify didn’t sign you in. Try connecting again.");
    await unmount();
    mount();
    sessionStorage.setItem(SPOTIFY_FLOW_KEY, JSON.stringify({ verifier: "ver", state: "st" }));
    window.history.replaceState(null, "", "/discover/library?code=abc&state=st");
    handlers["https://accounts.spotify.com/api/token"] = () => 400;
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find("[role=alert]").textContent).toBe("Spotify didn’t sign you in. Try connecting again.");
    // A site without Spotify's sign-in leaves such an address alone.
    await unmount();
    mount();
    window.history.replaceState(null, "", "/discover/library?code=abc&state=st");
    await render(<Library />);
    expect(window.location.search).toBe("?code=abc&state=st");
  });

  it("renews a sign-in that ran out, and once more when Spotify says so", async () => {
    signedIn({ access: "old", refresh: "ref", expires: Date.now() - 1 });
    let renewals = 0;
    handlers["https://accounts.spotify.com/api/token"] = () => ({ access_token: `new${++renewals}`, expires_in: 3600 });
    const asked = spotifyApi();
    const fine = handlers["https://api.spotify.com/v1/me/top/artists"];
    let refused = false;
    handlers["https://api.spotify.com/v1/me/top/artists"] = (url, init) => {
      if (!refused) {
        refused = true;
        return 401;
      }
      return fine(url, init);
    };
    window.history.replaceState(null, "", "/discover/library?app=spotify");
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(renewals).toBe(2);
    expect(asked.some((a) => a.endsWith("Bearer new2"))).toBe(true);
    expect(find(".dx-spotify").textContent).toContain("Hello");
  });

  it("leaves for Spotify by changing the browser's address", () => {
    leave.to("#signing-in");
    expect(window.location.hash).toBe("#signing-in");
  });

  it("can't finish a sign-in when the browser keeps nothing for this tab", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const to = vi.spyOn(leave, "to").mockImplementation(() => {});
    window.history.replaceState(null, "", "/discover/library?code=abc&state=st");
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find("[role=alert]").textContent).toBe("Spotify didn’t sign you in. Try connecting again.");
    await click(button("Connect with Spotify"));
    await flush();
    expect(to).toHaveBeenCalled();
    getItem.mockRestore();
    setItem.mockRestore();
    to.mockRestore();
  });

  it("ends a sign-in Spotify refuses everywhere at once, when it can't be renewed", async () => {
    signedIn({ access: "acc", expires: Date.now() + 3_600_000 });
    spotifyApi(401);
    // The last list hears back after the first has ended the sign-in.
    handlers["https://api.spotify.com/v1/me/player/recently-played"] = () => new Promise((r) => setTimeout(() => r(401), 5));
    window.history.replaceState(null, "", "/discover/library?app=spotify");
    await render(<Library config={SPOTIFY} />);
    await flush(20);
    expect(localStorage.getItem(SPOTIFY_TOKENS_KEY)).toBeNull();
    expect(button("Connect with Spotify")).toBeDefined();
  });

  it("ends a sign-in that can't be renewed, and says what Spotify refused", async () => {
    signedIn({ access: "old", expires: Date.now() - 1 });
    spotifyApi();
    window.history.replaceState(null, "", "/discover/library?app=spotify");
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(localStorage.getItem(SPOTIFY_TOKENS_KEY)).toBeNull();
    expect(button("Connect with Spotify")).toBeDefined();
    await unmount();
    mount();
    signedIn();
    spotifyApi(403);
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find(".dx-spotify [role=alert]").textContent).toContain("only lets the people this site’s owner has added");
    await unmount();
    mount();
    signedIn();
    spotifyApi(500);
    handlers["https://api.spotify.com/v1/me/top/artists"] = () => Promise.reject(new TypeError("boom"));
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find(".dx-spotify [role=alert]").textContent).toBe("Spotify didn’t answer. Try again in a moment.");
  });

  it("shows Spotify's lists without links when the catalog can't be asked, and says when they're empty", async () => {
    signedIn();
    spotifyApi();
    handlers["/api/discover/match"] = () => 500;
    window.history.replaceState(null, "", "/discover/library?app=spotify");
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(find(".dx-spotify").textContent).toContain("Adele");
    expect(box.querySelector(".dx-credits-link")).toBeNull();
    await unmount();
    mount();
    handlers["https://api.spotify.com/v1/me/top/artists"] = () => ({ items: [] });
    handlers["https://api.spotify.com/v1/me/top/tracks"] = () => ({ items: [] });
    handlers["https://api.spotify.com/v1/me/player/recently-played"] = () => ({ items: [] });
    await render(<Library config={SPOTIFY} />);
    await flush();
    expect(text()).toContain("Spotify has no top artists for you over this time yet.");
    expect(text()).toContain("Spotify has no top songs for you over this time yet.");
    expect(text()).toContain("Nothing played lately.");
  });

  it("drops an answer that comes after the panel has gone", async () => {
    signedIn();
    let release = () => {};
    handlers["https://api.spotify.com/v1/me/top/artists"] = () => new Promise((resolve) => (release = () => resolve(top)));
    handlers["https://api.spotify.com/v1/me/top/tracks"] = () => tracks;
    handlers["https://api.spotify.com/v1/me/player/recently-played"] = () => recent;
    window.history.replaceState(null, "", "/discover/library?app=spotify");
    await render(<Library config={SPOTIFY} />);
    await flush(2);
    await unmount();
    release();
    await flush(2);
    mount();
    handlers["https://api.spotify.com/v1/me/top/artists"] = () => Promise.reject(new Error("late"));
    signedIn();
    await render(<Library config={SPOTIFY} />);
    await unmount();
    await flush(2);
    mount();
  });
});

describe("YouTube likes", () => {
  type Options = { callback: (r: { access_token?: string }) => void; error_callback: (e: { type?: string }) => void; scope: string; client_id: string };
  let options: Options;
  const google = () => {
    const oauth2 = {
      initTokenClient: vi.fn((o: Options) => {
        options = o;
        return { requestAccessToken: vi.fn() };
      }),
      revoke: vi.fn(),
    };
    (window as { google?: unknown }).google = { accounts: { oauth2 } };
    return oauth2;
  };
  const likes = (items: unknown[]) => () => ({ items });

  it("loads Google's sign-in, asks for read-only access, and shows the music liked, linked back", async () => {
    handlers["https://www.googleapis.com/youtube/v3/videos"] = likes([
      { id: "v1", snippet: { categoryId: "10", title: "Hello", channelTitle: "Adele - Topic", thumbnails: { medium: { url: "https://i.ytimg.com/1.jpg" } } } },
      { id: "v2", snippet: { categoryId: "10", title: "Other", channelTitle: "Someone" } },
    ]);
    window.history.replaceState(null, "", "/discover/library?app=youtube-music");
    await render(<Library config={YOUTUBE} />);
    await click(button("Connect YouTube"));
    const script = document.head.querySelector<HTMLScriptElement>("script[src='https://accounts.google.com/gsi/client']")!;
    const oauth2 = google();
    await act(async () => void script.onload!(new Event("load")));
    expect(options).toMatchObject({ client_id: "google-client", scope: "https://www.googleapis.com/auth/youtube.readonly" });
    await act(async () => options.callback({ access_token: "yt" }));
    await flush();
    expect(card("YouTube Music").textContent).toContain("Signed in");
    const panel = find(".dx-youtube");
    expect(panel.querySelector("[role=img]")!.getAttribute("aria-label")).toBe("YouTube");
    expect(panel.querySelector<HTMLAnchorElement>("a[href='https://music.youtube.com/watch?v=v1']")!.textContent).toBe("Hello");
    expect(panel.querySelector("a[aria-label='Adele in the credits']")).not.toBeNull();
    expect(panel.textContent).toContain("YouTube Terms of Service");
    await click(button("Disconnect"));
    expect(oauth2.revoke).toHaveBeenCalledWith("yt");
    expect(box.querySelector(".dx-youtube")).toBeNull();
  });

  it("says when Google's sign-in didn't load, closed, or gave no permission", async () => {
    window.history.replaceState(null, "", "/discover/library?app=youtube-music");
    await render(<Library config={YOUTUBE} />);
    await click(button("Connect YouTube"));
    await act(async () => void document.head.querySelector<HTMLScriptElement>("script")!.onerror!(new Event("error")));
    expect(find("[role=alert]").textContent).toBe("Google’s sign-in didn’t load. Check your connection and try again.");
    google();
    await click(button("Connect YouTube"));
    await act(async () => options.error_callback({ type: "popup_closed" }));
    expect(find("[role=alert]").textContent).toBe("The Google window closed before you chose.");
    await act(async () => options.error_callback({}));
    expect(find("[role=alert]").textContent).toContain("Allow pop-ups for this site");
    await act(async () => options.callback({}));
    expect(find("[role=alert]").textContent).toBe("YouTube didn’t give Song Nexus permission. Try again.");
  });

  it("says when there are no liked songs, when YouTube refuses, and finds no links when the catalog is down", async () => {
    google();
    handlers["https://www.googleapis.com/youtube/v3/videos"] = likes([]);
    window.history.replaceState(null, "", "/discover/library?app=youtube-music");
    await render(<Library config={YOUTUBE} />);
    await click(button("Connect YouTube"));
    await act(async () => options.callback({ access_token: "yt" }));
    await flush();
    expect(text()).toContain("No liked music yet");
    await unmount();
    mount();
    handlers["https://www.googleapis.com/youtube/v3/videos"] = () => 403;
    await render(<Library config={YOUTUBE} />);
    await click(button("Connect YouTube"));
    await act(async () => options.callback({ access_token: "yt" }));
    await flush();
    expect(find(".dx-youtube [role=alert]").textContent).toContain("Its YouTube connection may not be fully set up.");
    await unmount();
    mount();
    handlers["https://www.googleapis.com/youtube/v3/videos"] = likes([{ id: "v1", snippet: { categoryId: "10", title: "Hello", channelTitle: "Adele - Topic" } }]);
    handlers["/api/discover/match"] = () => 500;
    await render(<Library config={YOUTUBE} />);
    await click(button("Connect YouTube"));
    await act(async () => options.callback({ access_token: "yt" }));
    await flush();
    expect(find(".dx-youtube").textContent).toContain("Hello");
    expect(box.querySelector(".dx-credits-link")).toBeNull();
    // Leaving before the likes arrive drops them.
    handlers["https://www.googleapis.com/youtube/v3/videos"] = () => new Promise(() => {});
    await click(button("Disconnect"));
    await click(button("Connect YouTube"));
    await act(async () => options.callback({ access_token: "yt2" }));
    await unmount();
    mount();
    handlers["https://www.googleapis.com/youtube/v3/videos"] = () => Promise.reject(new Error("late"));
    await render(<Library config={YOUTUBE} />);
    await click(button("Connect YouTube"));
    await act(async () => options.callback({ access_token: "yt3" }));
    await unmount();
    await flush(2);
    mount();
  });

  it("says YouTube's sign-in isn't set up when it isn't", async () => {
    window.history.replaceState(null, "", "/discover/library?app=youtube-music");
    await render(<Library />);
    expect(text()).toContain("YouTube sign-in isn’t set up on this site.");
  });
});

describe("a brand's mark", () => {
  it("is named when it stands alone, and hidden when its name is beside it", async () => {
    await render(
      <>
        <BrandMark brand="tidal" />
        <BrandMark brand="spotify" size={20} decorative bare />
      </>,
    );
    const [named, bare] = all("svg");
    expect([named.getAttribute("role"), named.getAttribute("aria-label"), named.getAttribute("width")]).toEqual(["img", "TIDAL", "26"]);
    expect([bare.getAttribute("aria-hidden"), bare.getAttribute("width"), bare.getAttribute("fill")]).toEqual(["true", "20", "#1ED760"]);
  });
});
