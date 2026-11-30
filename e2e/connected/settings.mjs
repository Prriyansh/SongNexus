// The settings a site has once everything is switched on, with stand-ins for every service behind
// them (fake-services.mjs). None is a real key. Built and run with the same ones, as Vercel does.
import { tmpdir } from "node:os";
import { join } from "node:path";

export const GOOGLE_CLIENT = "song-nexus-tests.apps.googleusercontent.com";
export const SPOTIFY_CLIENT = "0123456789abcdef0123456789abcdef";

export const SETTINGS = {
  GOOGLE_CLIENT_ID: GOOGLE_CLIENT,
  SESSION_SECRET: "only-for-tests-".padEnd(40, "x"),
  SPOTIFY_CLIENT_ID: SPOTIFY_CLIENT,
  YOUTUBE_CONNECT: "1",
  KV_REST_API_URL: "https://redis.test",
  KV_REST_API_TOKEN: "test",
  GEMINI_API_KEY: "test",
  LASTFM_API_KEY: "test",
  GENIUS_ACCESS_TOKEN: "test",
  DISCOGS_TOKEN: "test",
  SONG_COMPARE_URL: "https://sound.test",
};

/** Where the tests and the stand-in services leave notes for each other. */
export const NOTES = join(tmpdir(), "song-nexus-connected");
