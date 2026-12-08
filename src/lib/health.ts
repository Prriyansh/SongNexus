// What a deployment has switched on and what it is set up wrong for, for /api/health. Reads only
// whether settings are there, never their values. Server only.
import { aiEnabled } from "@/discover/lib/ai-ask";
import { authConfig } from "@/discover/lib/auth";
import { musicConfig } from "@/discover/lib/music-apps";
import { samplesOn } from "@/discover/lib/samples";
import { graph } from "@/discover/lib/server";
import { store } from "@/discover/lib/store";
import { songCompareUrl } from "./sound";

type Env = Record<string, string | undefined>;

/** Where shared data lives: Redis, this server's memory, or nowhere. */
export function storageOf(env: Env): "redis" | "memory" | "none" {
  if ((env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL) && (env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN))
    return "redis";
  return store(env) ? "memory" : "none";
}

/** What a deployment has switched on, and what it is set up wrong for. Never a secret's value. */
export function healthOf(env: Env) {
  const production = env.NODE_ENV === "production";
  const storage = storageOf(env);
  const accounts = authConfig(env) !== null;
  const music = musicConfig(env);
  const problems: string[] = [];
  if (env.SPOTIFY_CLIENT_ID?.trim() && !music.spotify)
    problems.push("SPOTIFY_CLIENT_ID isn’t a Spotify client ID (32 letters and digits), so Spotify sign-in is off.");
  if (env.YOUTUBE_CONNECT === "1" && !music.youtube) problems.push("YOUTUBE_CONNECT is on, but GOOGLE_CLIENT_ID is missing, so YouTube sign-in is off.");
  if (env.GOOGLE_CLIENT_ID?.trim() && !accounts)
    problems.push("GOOGLE_CLIENT_ID is set, but SESSION_SECRET is missing or shorter than 32 characters, so sign-in is off.");
  if (production && storage === "none")
    problems.push("No Redis: leaderboards, accounts and Around You are off, and Friends falls back to long links.");
  if (production && storage === "memory")
    problems.push("Memory storage in production: each server instance has its own, and all of it goes on a restart.");
  const c = graph().catalog;
  return {
    ok: problems.length === 0,
    version: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    environment: env.VERCEL_ENV ?? env.NODE_ENV ?? null,
    catalog: { artists: c.artists.length, songs: c.songs.length },
    storage,
    // Around You's sample communities: made-up members for a demo (off with AROUND_YOU_SAMPLES=0), not a feature.
    samples: samplesOn(env),
    features: {
      leaderboards: storage !== "none",
      accounts: accounts && storage !== "none",
      aroundYou: storage !== "none",
      aiSearch: aiEnabled(env),
      spotifySignIn: music.spotify !== null,
      youtubeSignIn: music.youtube !== null,
      lastFm: Boolean(env.LASTFM_API_KEY?.trim()),
      genius: Boolean(env.GENIUS_ACCESS_TOKEN?.trim()),
      discogsToken: Boolean(env.DISCOGS_TOKEN?.trim()),
      // The same rule /api/sound follows: its URL, or the local service in development only.
      soundService: songCompareUrl(env) !== null,
    },
    problems,
  };
}
