// Signing in with Spotify from the browser (Authorization Code with PKCE, so the server holds no secret)
// and reading the person's top artists and tracks and what they played lately. Spotify's developer terms
// ask that its data be shown on its own, credited and linked back to Spotify: it is shown in its own
// panel, never stored, mixed with other apps' listening, or sent anywhere but to find an artist in the
// catalog. Safe to import from client components.

export const SPOTIFY_TOKENS_KEY = "song-nexus-spotify";
/** The sign-in under way, kept in this tab only. */
export const SPOTIFY_FLOW_KEY = "song-nexus-spotify-flow";
export const SPOTIFY_SCOPES = "user-top-read user-read-recently-played";
const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";

/** Why Spotify couldn't be read, in words for the reader, with Spotify's status (0: no answer). */
export class SpotifyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const NOT_ADDED =
  "Spotify only lets the people this site’s owner has added sign in while its Spotify app is in development mode. Import your Spotify data instead.";

export type SpotifyTokens = { access: string; refresh: string | null; expires: number };
export type Flow = { verifier: string; state: string };

const field = (value: unknown, key: string): unknown =>
  value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
const textOf = (value: unknown) => (typeof value === "string" ? value : "");
function parse(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** The tokens kept in this browser, or null when there are none to use. */
export function tokensIn(raw: string | null): SpotifyTokens | null {
  const value = parse(raw);
  const access = textOf(field(value, "access"));
  const refresh = textOf(field(value, "refresh"));
  const expires = field(value, "expires");
  return access && typeof expires === "number" ? { access, refresh: refresh || null, expires } : null;
}

export function flowIn(raw: string | null): Flow | null {
  const value = parse(raw);
  const verifier = textOf(field(value, "verifier"));
  const state = textOf(field(value, "state"));
  return verifier && state ? { verifier, state } : null;
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Random text for the code verifier and the state, from the browser's own random numbers. */
export function randomText(size = 48): string {
  return base64url(crypto.getRandomValues(new Uint8Array(size)));
}

export async function challengeOf(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

export function authorizeUrl(clientId: string, redirect: string, challenge: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirect,
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SPOTIFY_SCOPES,
    state,
  });
  return `${ACCOUNTS}/authorize?${params}`;
}

type Fetch = typeof fetch;
const NO_ANSWER = "Spotify didn’t answer. Try again in a moment.";

async function tokenRequest(body: Record<string, string>, fetchImpl: Fetch, now: number): Promise<SpotifyTokens> {
  let response: Response;
  try {
    response = await fetchImpl(`${ACCOUNTS}/api/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    });
  } catch {
    throw new SpotifyError(NO_ANSWER, 0);
  }
  const data: unknown = await response.json().catch(() => null);
  const access = textOf(field(data, "access_token"));
  if (!response.ok || !access) throw new SpotifyError("Spotify didn’t sign you in. Try connecting again.", response.status);
  const seconds = Number(field(data, "expires_in"));
  return {
    access,
    // A refresh may come back without a new refresh token: the old one still works.
    refresh: textOf(field(data, "refresh_token")) || body.refresh_token || null,
    expires: now + (Number.isFinite(seconds) && seconds > 0 ? seconds : 3600) * 1000,
  };
}

export const exchangeCode = (clientId: string, redirect: string, code: string, verifier: string, fetchImpl: Fetch = fetch, now = Date.now()) =>
  tokenRequest({ client_id: clientId, grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier }, fetchImpl, now);

export const refreshTokens = (clientId: string, refresh: string, fetchImpl: Fetch = fetch, now = Date.now()) =>
  tokenRequest({ client_id: clientId, grant_type: "refresh_token", refresh_token: refresh }, fetchImpl, now);

async function spotifyGet(path: string, token: string, fetchImpl: Fetch): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new SpotifyError(NO_ANSWER, 0);
  }
  if (response.status === 401) throw new SpotifyError("Your Spotify sign-in ran out. Connect again.", 401);
  if (response.status === 403) throw new SpotifyError(NOT_ADDED, 403);
  if (response.status === 429) throw new SpotifyError("Spotify is busy. Try again in a minute.", 429);
  if (!response.ok) throw new SpotifyError(NO_ANSWER, response.status);
  return response.json();
}

export type Range = "short_term" | "medium_term" | "long_term";
export const RANGES: { id: Range; name: string }[] = [
  { id: "short_term", name: "Last 4 weeks" },
  { id: "medium_term", name: "Last 6 months" },
  { id: "long_term", name: "All time" },
];

export type SpotifyArtist = { id: string; name: string; url: string; image: string | null; genres: string[] };
export type SpotifyTrack = { id: string; name: string; artists: string[]; album: string; url: string; image: string | null; playedAt: string | null };

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The artwork closest to 160 pixels wide, as Spotify serves it. */
function imageOf(images: unknown): string | null {
  const urls = list(images)
    .map((i) => ({ url: textOf(field(i, "url")), width: Number(field(i, "width")) || 0 }))
    .filter((i) => i.url.startsWith("https://i.scdn.co/"))
    .sort((a, b) => Math.abs(a.width - 160) - Math.abs(b.width - 160));
  return urls[0]?.url ?? null;
}

/** Where the item is on Spotify: the link Spotify gives, or one made from its ID. */
function urlOf(item: unknown, kind: string): string {
  const given = textOf(field(field(item, "external_urls"), "spotify"));
  return given.startsWith("https://open.spotify.com/") ? given : `https://open.spotify.com/${kind}/${encodeURIComponent(textOf(field(item, "id")))}`;
}

const artistOf = (a: unknown): SpotifyArtist => ({
  id: textOf(field(a, "id")),
  name: textOf(field(a, "name")),
  url: urlOf(a, "artist"),
  image: imageOf(field(a, "images")),
  genres: list(field(a, "genres")).filter((g): g is string => typeof g === "string"),
});

const trackOf = (t: unknown, playedAt: unknown = null): SpotifyTrack => ({
  id: textOf(field(t, "id")),
  name: textOf(field(t, "name")),
  artists: list(field(t, "artists"))
    .map((a) => textOf(field(a, "name")))
    .filter(Boolean),
  album: textOf(field(field(t, "album"), "name")),
  url: urlOf(t, "track"),
  image: imageOf(field(field(t, "album"), "images")),
  playedAt: textOf(playedAt) || null,
});

export async function topArtists(token: string, range: Range, fetchImpl: Fetch = fetch): Promise<SpotifyArtist[]> {
  const data = await spotifyGet(`/me/top/artists?time_range=${range}&limit=50`, token, fetchImpl);
  return list(field(data, "items"))
    .map(artistOf)
    .filter((a) => a.name);
}

export async function topTracks(token: string, range: Range, fetchImpl: Fetch = fetch): Promise<SpotifyTrack[]> {
  const data = await spotifyGet(`/me/top/tracks?time_range=${range}&limit=50`, token, fetchImpl);
  return list(field(data, "items"))
    .map((t) => trackOf(t))
    .filter((t) => t.name);
}

export async function recentlyPlayed(token: string, fetchImpl: Fetch = fetch): Promise<SpotifyTrack[]> {
  const data = await spotifyGet("/me/player/recently-played?limit=50", token, fetchImpl);
  return list(field(data, "items"))
    .map((item) => trackOf(field(item, "track"), field(item, "played_at")))
    .filter((t) => t.name);
}
