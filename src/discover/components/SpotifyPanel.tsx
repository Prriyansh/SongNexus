"use client";

import { ExternalLink, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { matchArtists } from "../api";
import {
  authorizeUrl,
  challengeOf,
  exchangeCode,
  flowIn,
  randomText,
  RANGES,
  recentlyPlayed,
  refreshTokens,
  SPOTIFY_FLOW_KEY,
  SPOTIFY_TOKENS_KEY,
  SpotifyError,
  tokensIn,
  topArtists,
  topTracks,
  type Range,
  type SpotifyArtist,
  type SpotifyTokens,
  type SpotifyTrack,
} from "../lib/spotify";
import { readStored, writeStored } from "../lib/stored";
import type { ArtistRef } from "../lib/types";
import BrandMark from "./BrandMark";
import { CreditsLink, Skeleton } from "./parts";
import { useStored } from "./useStored";

/** Spotify sends people back here, so this address must be in the Spotify app's redirect URIs. */
export const SPOTIFY_RETURN = "/discover/library";
export const redirectOf = () => `${window.location.origin}${SPOTIFY_RETURN}`;
/** Leaving for Spotify's sign-in page (an object, so a test can stand in for the browser leaving). */
export const leave = { to: (url: string) => window.location.assign(url) };

const session = {
  read: (key: string) => {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (key: string, value: string | null) => {
    try {
      if (value === null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, value);
    } catch {
      // Blocked storage only means the sign-in can't finish; it says so.
    }
  },
};

/** Renewals under way, by refresh token: lists loading together share one instead of each renewing. */
const renewing = new Map<string, Promise<SpotifyTokens>>();

export type Spotify = {
  enabled: boolean;
  signedIn: boolean;
  problem: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  /** Runs a call with a working token: refreshed when it has run out, once more if Spotify says so. */
  run: <T>(call: (token: string) => Promise<T>) => Promise<T>;
};

/** Signing in with Spotify, finishing a sign-in Spotify sent back, and calls with a fresh token. */
export function useSpotify(clientId: string | null): Spotify {
  const signedIn = tokensIn(useStored(SPOTIFY_TOKENS_KEY)) !== null;
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId) return;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");
    if (!code && !error) return;
    const flow = flowIn(session.read(SPOTIFY_FLOW_KEY));
    session.write(SPOTIFY_FLOW_KEY, null);
    const state = url.searchParams.get("state");
    for (const key of ["code", "error", "state"]) url.searchParams.delete(key);
    url.searchParams.set("app", "spotify");
    window.history.replaceState(window.history.state, "", url);
    const finish = async () => {
      if (!code || !flow || flow.state !== state)
        throw new SpotifyError(error === "access_denied" ? "You didn’t let Song Nexus see your Spotify listening." : "Spotify didn’t sign you in. Try connecting again.", 0);
      writeStored(SPOTIFY_TOKENS_KEY, await exchangeCode(clientId, redirectOf(), code, flow.verifier));
      setProblem(null);
    };
    finish().catch((e: Error) => setProblem(e.message));
  }, [clientId]);

  const fresh = async (force: boolean): Promise<string> => {
    const tokens = tokensIn(readStored(SPOTIFY_TOKENS_KEY));
    if (!tokens) throw new SpotifyError("Connect Spotify first.", 401);
    if (!force && tokens.expires - 60_000 > Date.now()) return tokens.access;
    if (!tokens.refresh) throw new SpotifyError("Your Spotify sign-in ran out. Connect again.", 401);
    let pending = renewing.get(tokens.refresh);
    if (!pending) {
      pending = refreshTokens(clientId!, tokens.refresh).finally(() => renewing.delete(tokens.refresh!));
      renewing.set(tokens.refresh, pending);
    }
    const renewed = await pending;
    writeStored(SPOTIFY_TOKENS_KEY, renewed);
    return renewed.access;
  };

  return {
    enabled: clientId !== null,
    signedIn,
    problem,
    connect: async () => {
      const verifier = randomText(64);
      const state = randomText(16);
      session.write(SPOTIFY_FLOW_KEY, JSON.stringify({ verifier, state }));
      leave.to(authorizeUrl(clientId!, redirectOf(), await challengeOf(verifier), state));
    },
    disconnect: () => {
      writeStored(SPOTIFY_TOKENS_KEY, null);
      setProblem(null);
    },
    run: async (call) => {
      try {
        return await call(await fresh(false));
      } catch (error) {
        if (!(error instanceof SpotifyError) || error.status !== 401) throw error;
        try {
          return await call(await fresh(true));
        } catch (again) {
          // A sign-in that can't be renewed is over: connecting again starts a new one.
          writeStored(SPOTIFY_TOKENS_KEY, null);
          throw again;
        }
      }
    },
  };
}

/** Signing in with Spotify: offered when this site has a Spotify app, with what it means. */
export function SpotifySignIn({ spotify }: { spotify: Spotify }) {
  return (
    <div className="dx-way">
      <h4>Sign in</h4>
      {!spotify.enabled && <p className="dx-hint">Spotify sign-in isn’t set up on this site. Importing your data, below, works for everyone.</p>}
      {spotify.enabled && spotify.signedIn && <p className="dx-hint">You’re signed in. Your Spotify is below, on its own.</p>}
      {spotify.enabled && !spotify.signedIn && (
        <>
          <button type="button" className="dx-button dx-spotify-connect" onClick={() => void spotify.connect()}>
            <BrandMark brand="spotify" size={24} decorative bare /> Connect with Spotify
          </button>
          <p className="dx-hint">
            Your top artists and songs and what you played lately, read from Spotify each visit and never stored. While this site’s
            Spotify app is in development mode, only people its owner has added can sign in; importing works for everyone.
          </p>
        </>
      )}
      {spotify.problem && (
        <p className="dx-hint" role="alert">
          {spotify.problem}
        </p>
      )}
    </div>
  );
}

type Listening = { artists: SpotifyArtist[]; tracks: SpotifyTrack[]; recent: SpotifyTrack[]; found: Map<string, ArtistRef> };

const byName = async (names: string[]) => {
  const unique = [...new Set(names)].slice(0, 100);
  // Finding them in the catalog only adds links: Spotify's lists show without them.
  const { artists } = await matchArtists(unique).catch(() => ({ artists: [] as (ArtistRef | null)[] }));
  return new Map(unique.flatMap((name, i) => (artists[i] ? [[name, artists[i]!] as const] : [])));
};

function Artwork({ url }: { url: string | null }) {
  // Spotify's artwork, as Spotify serves it: never cropped, covered or changed.
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img className="dx-art" src={url} alt="" width={56} height={56} loading="lazy" referrerPolicy="no-referrer" /> : <span className="dx-art" />;
}

function Track({ track, found }: { track: SpotifyTrack; found: Map<string, ArtistRef> }) {
  const artist = found.get(track.artists[0]);
  return (
    <li className="dx-spotify-item">
      <Artwork url={track.image} />
      <span>
        <a href={track.url} target="_blank" rel="noreferrer">
          {track.name}
        </a>
        <small>{track.artists.join(", ")}</small>
      </span>
      {artist && <CreditsLink artist={artist} />}
    </li>
  );
}

/** What Spotify says you play, on its own and credited to Spotify, with every item linked back to it. */
export function SpotifyPanel({ spotify }: { spotify: Spotify }) {
  const [range, setRange] = useState<Range>("short_term");
  const [result, setResult] = useState<{ range: Range; listening?: Listening; problem?: string } | null>(null);
  const { run } = spotify;

  useEffect(() => {
    let live = true;
    (async () => {
      const [artists, tracks, recent] = await Promise.all([
        run((token) => topArtists(token, range)),
        run((token) => topTracks(token, range)),
        run((token) => recentlyPlayed(token)),
      ]);
      const found = await byName([...artists.map((a) => a.name), ...tracks.map((t) => t.artists[0]), ...recent.map((t) => t.artists[0])].filter(Boolean));
      return { artists, tracks, recent, found };
    })()
      .then((listening) => live && setResult({ range, listening }))
      .catch((error: Error) => live && setResult({ range, problem: error.message }));
    return () => {
      live = false;
    };
    // `run` reads the stored sign-in each time; the range is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  const listening = result?.range === range ? result.listening : undefined;
  return (
    <section className="dx-panel dx-spotify" aria-labelledby="spotify-heading">
      <header className="dx-spotify-head">
        {/* Spotify's own full logo, white on dark as Spotify asks, at its minimum size or larger. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brands/spotify-logo-white.svg" alt="Spotify" width={110} height={30} />
        <div className="dx-actions">
          <a className="dx-button dx-spotify-open" href="https://open.spotify.com/" target="_blank" rel="noreferrer">
            OPEN SPOTIFY <ExternalLink size={14} aria-hidden="true" />
          </a>
          <button type="button" className="dx-button dx-quiet" onClick={spotify.disconnect}>
            <LogOut size={16} aria-hidden="true" /> Disconnect
          </button>
        </div>
      </header>
      <h3 id="spotify-heading">Your Spotify</h3>
      <p className="dx-hint">
        Straight from Spotify and kept apart from your other apps, as Spotify asks. Nothing here is stored. To revoke access, open{" "}
        <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noreferrer">
          Spotify’s apps page
        </a>
        .
      </p>
      <div className="dx-tabs" role="tablist" aria-label="When">
        {RANGES.map((r) => (
          <button key={r.id} type="button" role="tab" aria-selected={r.id === range} onClick={() => setRange(r.id)}>
            {r.name}
          </button>
        ))}
      </div>
      {result?.range === range && result.problem && (
        <p className="dx-hint" role="alert">
          {result.problem}
        </p>
      )}
      {result?.range !== range && <Skeleton panels={1} />}
      {listening && (
        <div className="dx-spotify-lists">
          <div>
            <h4>Top artists</h4>
            {listening.artists.length ? (
              <ol className="dx-spotify-artists">
                {listening.artists.slice(0, 12).map((a) => {
                  const artist = listening.found.get(a.name);
                  return (
                    <li key={a.id || a.name}>
                      <Artwork url={a.image} />
                      <a href={a.url} target="_blank" rel="noreferrer">
                        {a.name}
                      </a>
                      {artist && <CreditsLink artist={artist} />}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="dx-hint">Spotify has no top artists for you over this time yet.</p>
            )}
          </div>
          <div>
            <h4>Top songs</h4>
            {listening.tracks.length ? (
              <ol className="dx-spotify-tracks">
                {listening.tracks.slice(0, 10).map((t) => (
                  <Track key={t.id || t.name} track={t} found={listening.found} />
                ))}
              </ol>
            ) : (
              <p className="dx-hint">Spotify has no top songs for you over this time yet.</p>
            )}
            <h4>Played lately</h4>
            {listening.recent.length ? (
              <ol className="dx-spotify-tracks">
                {listening.recent.slice(0, 10).map((t, i) => (
                  <Track key={`${t.id}-${i}`} track={t} found={listening.found} />
                ))}
              </ol>
            ) : (
              <p className="dx-hint">Nothing played lately.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
