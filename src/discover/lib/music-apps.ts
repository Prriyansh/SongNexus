// The music apps Library brings listening from, the ways each one connects (signing in, a data file,
// a public username), how to get each app's file, and the imports kept in this browser. Safe to import
// from client components.
import type { BrandId } from "./brands";
import { KEPT, type ImportApp } from "./imports";
import type { Service } from "./services";
import { visitOf, type Visit } from "./stored";

export type Way = "account" | "file" | "username";
export type Step = { text: string; link?: { href: string; label: string } };
export type AppId = "spotify" | "youtube-music" | "apple-music" | "lastfm" | "listenbrainz" | "deezer" | "others";
export type MusicApp = {
  id: AppId;
  name: string;
  brands: BrandId[];
  /** What it brings, in a line. */
  brings: string;
  ways: Way[];
  /** How to get the app's data file, and how long the app takes to make it. */
  steps?: Step[];
  wait?: string;
  /** The service read by public username. */
  service?: Service;
};

export const WAY_NAMES: Record<Way, string> = { account: "Sign in", file: "Import a file", username: "Username" };

export const MUSIC_APPS: MusicApp[] = [
  {
    id: "spotify",
    name: "Spotify",
    brands: ["spotify"],
    brings: "Your streaming history, liked songs and playlists, or your top artists live.",
    ways: ["account", "file"],
    steps: [
      { text: "Open Spotify’s privacy settings and sign in.", link: { href: "https://www.spotify.com/account/privacy/", label: "Spotify privacy settings" } },
      {
        text: "Under “Download your data”, tick Account data (your last year) or Extended streaming history (all of it), then choose Request data.",
      },
      { text: "Confirm the request from the email Spotify sends you." },
      { text: "When the email says your data is ready, download the zip and drop it here, just as it is." },
    ],
    wait: "Spotify takes up to 5 days for account data, and up to 30 for extended streaming history.",
  },
  {
    id: "youtube-music",
    name: "YouTube Music",
    brands: ["youtube-music"],
    brings: "Everything you played in YouTube Music, or the songs you liked.",
    ways: ["account", "file"],
    steps: [
      { text: "Open Google Takeout and choose Deselect all.", link: { href: "https://takeout.google.com/", label: "Google Takeout" } },
      {
        text: "Tick “YouTube and YouTube Music”. Under “All YouTube data included”, keep only history, so the file stays small.",
      },
      { text: "Choose Next step, then Create export. Google emails you when it’s ready." },
      { text: "Download the zip and drop it here. Only what you played in YouTube Music is counted, not other videos." },
    ],
    wait: "Google usually takes minutes to a few hours.",
  },
  {
    id: "apple-music",
    name: "Apple Music",
    brands: ["apple-music"],
    brings: "Your Apple Music play history and library.",
    ways: ["file"],
    steps: [
      { text: "Open Apple’s Data and Privacy page and sign in with your Apple Account.", link: { href: "https://privacy.apple.com/", label: "privacy.apple.com" } },
      { text: "Choose “Request a copy of your data”, tick “Apple Media Services information”, and continue." },
      { text: "Apple emails you when it’s ready." },
      { text: "Download every part and drop the zips here, or the Apple Music play history CSV inside them." },
    ],
    wait: "Apple takes up to 7 days.",
  },
  {
    id: "lastfm",
    name: "Last.fm",
    brands: ["lastfm"],
    brings: "Your most played artists of all time, scrobbled from any app.",
    ways: ["username"],
    service: "lastfm",
  },
  {
    id: "listenbrainz",
    name: "ListenBrainz",
    brands: [],
    brings: "Your most played artists of all time, as open data.",
    ways: ["username"],
    service: "listenbrainz",
  },
  {
    id: "deezer",
    name: "Deezer",
    brands: ["deezer"],
    brings: "The artists you follow, from a public profile.",
    ways: ["username"],
    service: "deezer",
  },
  {
    id: "others",
    name: "TIDAL, SoundCloud and more",
    brands: ["tidal", "soundcloud"],
    brings: "Any playlist or library you can save as a file, from Amazon Music too.",
    ways: ["file"],
    steps: [
      {
        text: "Save a playlist or your library as a CSV. Many apps and playlist-moving tools can, such as TuneMyMusic, Soundiiz, or Exportify for Spotify playlists.",
      },
      { text: "Drop the CSV here, or a JSON file, or a text file with one “Artist - Title” a line. Any column with “artist” in its name is read." },
    ],
  },
];

export const isAppId = (value: string | null): value is AppId => MUSIC_APPS.some((a) => a.id === value);
export const appOf = (id: AppId) => MUSIC_APPS.find((a) => a.id === id)!;

/** The app each kind of import belongs to. */
export const IMPORT_APPS: Record<ImportApp, { name: string; app: AppId }> = {
  spotify: { name: "Spotify", app: "spotify" },
  "youtube-music": { name: "YouTube Music", app: "youtube-music" },
  "apple-music": { name: "Apple Music", app: "apple-music" },
  file: { name: "A file", app: "others" },
};

export type MusicConfig = { spotify: string | null; youtube: string | null };

/** Which sign-ins this site has: Spotify's needs its app's client ID, YouTube's its Google client and a yes. */
export function musicConfig(env: Record<string, string | undefined>): MusicConfig {
  const spotify = env.SPOTIFY_CLIENT_ID?.trim() ?? "";
  const google = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  return {
    spotify: /^[0-9a-f]{32}$/i.test(spotify) ? spotify : null,
    youtube: env.YOUTUBE_CONNECT === "1" && google ? google : null,
  };
}

export const IMPORTS_KEY = "song-nexus-imports";
export const MAX_IMPORTS = 8;

export type ImportedArtist = { name: string; plays: number | null; saved: number | null; artist: Visit | null };
export type Imported = {
  id: string;
  app: ImportApp;
  kinds: string[];
  /** The day it was imported (YYYY-MM-DD). */
  added: string;
  plays: number;
  saved: number;
  from: string | null;
  to: string | null;
  artists: ImportedArtist[];
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOrNull = (value: unknown) => (typeof value === "string" && DAY.test(value) ? value : null);
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
const countOrNull = (value: unknown) => (count(value) > 0 ? count(value) : null);
const field = (value: unknown, key: string): unknown =>
  value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The imports kept in this browser, each checked, the newest first. */
export function importsIn(raw: string | null): Imported[] {
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : [];
  } catch {
    parsed = [];
  }
  const seen = new Set<string>();
  const out: Imported[] = [];
  for (const item of list(parsed)) {
    const id = field(item, "id");
    const app = field(item, "app");
    const added = dayOrNull(field(item, "added"));
    if (typeof id !== "string" || !/^[\w-]{1,40}$/.test(id) || seen.has(id) || typeof app !== "string" || !(app in IMPORT_APPS) || !added)
      continue;
    seen.add(id);
    out.push({
      id,
      app: app as ImportApp,
      kinds: list(field(item, "kinds"))
        .filter((k): k is string => typeof k === "string" && k.length <= 60)
        .slice(0, 6),
      added,
      plays: count(field(item, "plays")),
      saved: count(field(item, "saved")),
      from: dayOrNull(field(item, "from")),
      to: dayOrNull(field(item, "to")),
      artists: list(field(item, "artists"))
        .map((a) => ({
          name: typeof field(a, "name") === "string" ? (field(a, "name") as string).slice(0, 200) : "",
          plays: countOrNull(field(a, "plays")),
          saved: countOrNull(field(a, "saved")),
          artist: visitOf(field(a, "artist")),
        }))
        .filter((a) => a.name)
        .slice(0, KEPT),
    });
  }
  return out.slice(0, MAX_IMPORTS);
}
