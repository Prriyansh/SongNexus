// Library's music apps: the list and what each one needs, the imports kept in a browser, signing in
// with Spotify and reading it, reading YouTube likes, and the route that finds names in the catalog.
import { describe, expect, it, vi } from "vitest";
import { POST as matchRoute } from "@/app/api/discover/match/route";
import { BRANDS } from "../lib/brands";
import { KEPT } from "../lib/imports";
import { artistNamed } from "../lib/listening";
import { appOf, importsIn, IMPORT_APPS, isAppId, MAX_IMPORTS, MUSIC_APPS, musicConfig } from "../lib/music-apps";
import { graph } from "../lib/server";
import {
  authorizeUrl,
  challengeOf,
  exchangeCode,
  flowIn,
  NOT_ADDED,
  randomText,
  recentlyPlayed,
  refreshTokens,
  SPOTIFY_SCOPES,
  SpotifyError,
  tokensIn,
  topArtists,
  topTracks,
} from "../lib/spotify";
import { visitOf } from "../lib/stored";
import { isMusic, likedMusic, YouTubeError } from "../lib/youtube";

const ID = "00000000-0000-4000-8000-000000000001";
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe("the apps", () => {
  it("each have their marks, ways in, and the steps to get their file where they have one", () => {
    for (const app of MUSIC_APPS) {
      for (const brand of app.brands) expect(BRANDS[brand].path).toMatch(/^M/);
      expect(app.ways.length).toBeGreaterThan(0);
      expect(Boolean(app.steps)).toBe(app.ways.includes("file"));
      expect(Boolean(app.service)).toBe(app.ways.includes("username"));
    }
    expect(isAppId("spotify")).toBe(true);
    expect([isAppId("myspace"), isAppId(null)]).toEqual([false, false]);
    expect(appOf("apple-music").name).toBe("Apple Music");
    for (const { app } of Object.values(IMPORT_APPS)) expect(appOf(app).ways).toContain("file");
  });

  it("offer Spotify's sign-in only with a real client ID, and YouTube's only when asked for, with Google's client", () => {
    expect(musicConfig({})).toEqual({ spotify: null, youtube: null });
    expect(musicConfig({ SPOTIFY_CLIENT_ID: " 0123456789abcdef0123456789ABCDEF ", GOOGLE_CLIENT_ID: "g", YOUTUBE_CONNECT: "1" })).toEqual({
      spotify: "0123456789abcdef0123456789ABCDEF",
      youtube: "g",
    });
    expect(musicConfig({ SPOTIFY_CLIENT_ID: "short", GOOGLE_CLIENT_ID: "g" })).toEqual({ spotify: null, youtube: null });
    expect(musicConfig({ YOUTUBE_CONNECT: "1" }).youtube).toBeNull();
  });
});

describe("imports kept in a browser", () => {
  const good = {
    id: "abc-1",
    app: "spotify",
    kinds: ["streaming history", 7, "x".repeat(61)],
    added: "2026-11-29",
    plays: 12.7,
    saved: -3,
    from: "2025-01-01",
    to: "nope",
    artists: [
      { name: "Adele", plays: 9, saved: 0, artist: { id: ID, name: "Adele", note: "UK", photo: "https://upload.wikimedia.org/a.jpg" } },
      { name: "Gone", plays: "9", saved: 2, artist: { id: "not-an-id", name: "Gone" } },
      { name: 4, plays: 1 },
    ],
  };

  it("are checked when read: fields cleaned, broken entries and repeats left out", () => {
    const kept = importsIn(
      JSON.stringify([good, { ...good }, { ...good, id: "bad id!" }, { ...good, id: "b", app: "napster" }, { ...good, id: "c", added: "yesterday" }, null]),
    );
    expect(kept).toEqual([
      {
        id: "abc-1",
        app: "spotify",
        kinds: ["streaming history"],
        added: "2026-11-29",
        plays: 12,
        saved: 0,
        from: "2025-01-01",
        to: null,
        artists: [
          { name: "Adele", plays: 9, saved: null, artist: { id: ID, name: "Adele", note: "UK", photo: "https://upload.wikimedia.org/a.jpg" } },
          { name: "Gone", plays: null, saved: 2, artist: null },
        ],
      },
    ]);
    expect(importsIn(null)).toEqual([]);
    expect(importsIn("{broken")).toEqual([]);
    expect(importsIn(JSON.stringify({ not: "a list" }))).toEqual([]);
  });

  it("keep at most so many imports, and so many artists each", () => {
    const many = Array.from({ length: MAX_IMPORTS + 2 }, (_, i) => ({ ...good, id: `i${i}`, artists: Array.from({ length: KEPT + 5 }, (_, n) => ({ name: `A${n}` })) }));
    const kept = importsIn(JSON.stringify(many));
    expect(kept).toHaveLength(MAX_IMPORTS);
    expect(kept[0].artists).toHaveLength(KEPT);
  });

  it("read artists the way other stored lists do", () => {
    expect(visitOf({ id: ID, name: "A", note: 3, photo: "https://elsewhere/a.jpg" })).toEqual({ id: ID, name: "A", note: "", photo: null });
    expect([visitOf(null), visitOf({ id: ID, name: "" }), visitOf({ id: "x", name: "A" })]).toEqual([null, null, null]);
  });
});

describe("signing in with Spotify", () => {
  it("keeps tokens and the sign-in under way only when they're whole", () => {
    expect(tokensIn(JSON.stringify({ access: "a", refresh: "r", expires: 5 }))).toEqual({ access: "a", refresh: "r", expires: 5 });
    expect(tokensIn(JSON.stringify({ access: "a", expires: 5 }))).toEqual({ access: "a", refresh: null, expires: 5 });
    expect([tokensIn(JSON.stringify({ access: "a" })), tokensIn("{broken"), tokensIn(null)]).toEqual([null, null, null]);
    expect(flowIn(JSON.stringify({ verifier: "v", state: "s" }))).toEqual({ verifier: "v", state: "s" });
    expect(flowIn(JSON.stringify({ verifier: "v" }))).toBeNull();
  });

  it("makes the PKCE challenge as the standard's own example does, from random text", async () => {
    expect(await challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(randomText()).toMatch(/^[\w-]{64}$/);
    expect(randomText(16)).not.toBe(randomText(16));
  });

  it("sends people to Spotify with the client, the return address, the challenge, the scopes and the state", () => {
    const url = new URL(authorizeUrl("client", "https://song.nexus/discover/library", "chal", "st"));
    expect(url.origin + url.pathname).toBe("https://accounts.spotify.com/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client",
      response_type: "code",
      redirect_uri: "https://song.nexus/discover/library",
      code_challenge_method: "S256",
      code_challenge: "chal",
      scope: SPOTIFY_SCOPES,
      state: "st",
    });
  });

  it("swaps the code for tokens, and renews them, keeping the refresh token Spotify doesn't resend", async () => {
    const fetchImpl = vi.fn(async () => reply({ access_token: "acc", refresh_token: "ref", expires_in: 3600 }));
    expect(await exchangeCode("client", "https://r", "code", "ver", fetchImpl, 1000)).toEqual({ access: "acc", refresh: "ref", expires: 3_601_000 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://accounts.spotify.com/api/token");
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      client_id: "client",
      grant_type: "authorization_code",
      code: "code",
      redirect_uri: "https://r",
      code_verifier: "ver",
    });
    const renewed = await refreshTokens("client", "old", vi.fn(async () => reply({ access_token: "new", expires_in: "soon" })), 0);
    expect(renewed).toEqual({ access: "new", refresh: "old", expires: 3_600_000 });
    expect((await exchangeCode("c", "r", "x", "v", vi.fn(async () => reply({ access_token: "a" })), 0)).refresh).toBeNull();
    expect((await exchangeCode("c", "r", "x", "v", vi.fn(async () => reply({ access_token: "a" })))).expires).toBeGreaterThan(Date.now());
    expect((await refreshTokens("c", "r", vi.fn(async () => reply({ access_token: "a" })))).refresh).toBe("r");
  });

  it("says when Spotify refuses or doesn't answer the sign-in", async () => {
    await expect(exchangeCode("c", "r", "x", "v", vi.fn(async () => reply({ error: "invalid_grant" }, 400)))).rejects.toThrow(
      "Spotify didn’t sign you in. Try connecting again.",
    );
    await expect(exchangeCode("c", "r", "x", "v", vi.fn(async () => ({ ok: true, status: 200, json: async () => Promise.reject(new Error("x")) }) as unknown as Response))).rejects.toThrow(
      "Spotify didn’t sign you in.",
    );
    const offline = (await exchangeCode("c", "r", "x", "v", vi.fn(async () => Promise.reject(new TypeError("offline")))).catch((e: SpotifyError) => e)) as SpotifyError;
    expect([offline.message, offline.status]).toEqual(["Spotify didn’t answer. Try again in a moment.", 0]);
  });
});

describe("reading Spotify", () => {
  const art = (url: string, width: number) => ({ url, width, height: width });
  const artist = {
    id: "a1",
    name: "SZA",
    images: [art("https://i.scdn.co/640", 640), art("https://i.scdn.co/160", 160), art("https://elsewhere/150", 150), { url: "https://i.scdn.co/none" }],
    genres: ["r&b", 3],
    external_urls: { spotify: "https://open.spotify.com/artist/a1" },
  };
  const track = { id: "t1", name: "Saturn", artists: [{ name: "SZA" }, { name: "" }], album: { name: "SOS", images: [] }, external_urls: { spotify: "https://elsewhere/t1" } };

  it("reads top artists and songs over a time, and what was played lately, with artwork and links back", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("/top/artists")) return reply({ items: [artist, { name: "" }] });
      if (url.includes("/top/tracks")) return reply({ items: [track, {}] });
      return reply({ items: [{ track, played_at: "2026-11-28T10:00:00Z" }, { track: null }] });
    });
    expect(await topArtists("tok", "long_term", fetchImpl as typeof fetch)).toEqual([
      { id: "a1", name: "SZA", url: "https://open.spotify.com/artist/a1", image: "https://i.scdn.co/160", genres: ["r&b"] },
    ]);
    expect(fetchImpl.mock.calls[0]).toEqual(["https://api.spotify.com/v1/me/top/artists?time_range=long_term&limit=50", { headers: { Authorization: "Bearer tok" } }]);
    const [song] = await topTracks("tok", "short_term", fetchImpl as typeof fetch);
    expect(song).toEqual({ id: "t1", name: "Saturn", artists: ["SZA"], album: "SOS", url: "https://open.spotify.com/track/t1", image: null, playedAt: null });
    expect(await recentlyPlayed("tok", fetchImpl as typeof fetch)).toEqual([{ ...song, playedAt: "2026-11-28T10:00:00Z" }]);
    expect(await topArtists("tok", "short_term", vi.fn(async () => reply({})))).toEqual([]);
  });

  it("says what went wrong in words: a sign-in run out, someone not added in development mode, busy, or down", async () => {
    const statusOf = (status: number) =>
      topArtists("tok", "short_term", vi.fn(async () => reply({}, status))).catch((e: SpotifyError) => [e.status, e.message]);
    expect(await statusOf(401)).toEqual([401, "Your Spotify sign-in ran out. Connect again."]);
    expect(await statusOf(403)).toEqual([403, NOT_ADDED]);
    expect(await statusOf(429)).toEqual([429, "Spotify is busy. Try again in a minute."]);
    expect(await statusOf(500)).toEqual([500, "Spotify didn’t answer. Try again in a moment."]);
    const offline = await recentlyPlayed("tok", vi.fn(async () => Promise.reject(new Error("offline")))).catch((e: SpotifyError) => e.status);
    expect(offline).toBe(0);
  });
});

describe("reading YouTube likes", () => {
  const like = (id: string, snippet: Record<string, unknown>) => ({ id, snippet });

  it("counts a like as music when YouTube files it so, or it's from an artist's Topic channel", () => {
    expect(isMusic({ categoryId: "10", channelTitle: "Anyone" })).toBe(true);
    expect(isMusic({ categoryId: "24", channelTitle: "Adele - Topic" })).toBe(true);
    expect([isMusic({ categoryId: "24", channelTitle: "Cats" }), isMusic(null)]).toEqual([false, false]);
  });

  it("reads the liked music, page after page, linked to YouTube Music", async () => {
    const pages = [
      {
        items: [
          like("v1", { categoryId: "10", title: "Hello", channelTitle: "Adele - Topic", thumbnails: { medium: { url: "https://i.ytimg.com/m.jpg" } } }),
          like("v2", { categoryId: "24", title: "A cat", channelTitle: "Cats" }),
          like("", { categoryId: "10", title: "No id" }),
          like("v3", { categoryId: "10", title: "Song", channelTitle: "DrakeVEVO", thumbnails: { default: { url: "https://i.ytimg.com/d.jpg" } } }),
        ],
        nextPageToken: "p2",
      },
      { items: [like("v4", { categoryId: "10", title: "Far", channelTitle: "X", thumbnails: { medium: { url: "https://elsewhere/x.jpg" } } })], nextPageToken: "p3" },
      { items: "none" },
    ];
    const fetchImpl = vi.fn(async (url: string) => reply(pages[new URL(url).searchParams.get("pageToken") === "p2" ? 1 : new URL(url).searchParams.get("pageToken") === "p3" ? 2 : 0]));
    const songs = await likedMusic("tok", fetchImpl as typeof fetch);
    expect(songs).toEqual([
      { id: "v1", title: "Hello", artist: "Adele", image: "https://i.ytimg.com/m.jpg", url: "https://music.youtube.com/watch?v=v1" },
      { id: "v3", title: "Song", artist: "Drake", image: "https://i.ytimg.com/d.jpg", url: "https://music.youtube.com/watch?v=v3" },
      { id: "v4", title: "Far", artist: "X", image: null, url: "https://music.youtube.com/watch?v=v4" },
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://www.googleapis.com/youtube/v3/videos?part=snippet&myRating=like&maxResults=50");
    expect(await likedMusic("tok", vi.fn(async () => reply({ items: [], nextPageToken: "more" })), 2)).toEqual([]);
  });

  it("says what went wrong: a sign-in run out, a connection not set up, or YouTube down", async () => {
    const statusOf = (status: number) => likedMusic("tok", vi.fn(async () => reply({}, status))).catch((e: YouTubeError) => [e.status, e.message]);
    expect(await statusOf(401)).toEqual([401, "Your YouTube sign-in ran out. Connect again."]);
    expect((await statusOf(403))[0]).toBe(403);
    expect(await statusOf(500)).toEqual([500, "YouTube didn’t answer. Try again in a moment."]);
    expect(await likedMusic("tok", vi.fn(async () => Promise.reject(new Error("x")))).catch((e: YouTubeError) => e.status)).toBe(0);
  });
});

describe("finding names in the catalog", () => {
  const c = graph().catalog;
  const post = (body: unknown) => matchRoute(new Request("http://x/api/discover/match", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

  it("matches exact names, whatever their case, accents or spaces, and nothing else", () => {
    expect(artistNamed(c, "taylor swift")?.name).toBe("Taylor Swift");
    expect(artistNamed(c, "TaylorSwift")?.name).toBe("Taylor Swift");
    expect(artistNamed(c, "Beyonce")?.name).toBe("Beyoncé");
    expect(artistNamed(c, "Taylor")).toBeNull();
    expect(artistNamed(c, "zzqx no such artist")).toBeNull();
  });

  it("answers each name in order, null where there's none, and keeps nothing in caches", async () => {
    const response = await post({ names: ["Adele", "Some Local Band", " "] });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const { artists } = await response.json();
    expect(artists.map((a: { name: string } | null) => a?.name ?? null)).toEqual(["Adele", null, null]);
  });

  it("refuses what isn't a list of up to 100 short names", async () => {
    for (const body of ["not json", {}, { names: "Adele" }, { names: [1] }, { names: ["x".repeat(201)] }, { names: Array(KEPT + 1).fill("a") }])
      expect((await post(body)).status).toBe(400);
    expect(await (await post(null)).json()).toEqual({ error: `Send up to ${KEPT} artist names.` });
  });
});
