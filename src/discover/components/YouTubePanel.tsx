"use client";

import { ExternalLink, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { matchArtists } from "../api";
import type { ArtistRef } from "../lib/types";
import { likedMusic, YOUTUBE_SCOPE, type LikedSong } from "../lib/youtube";
import BrandMark from "./BrandMark";
import { CreditsLink, Skeleton } from "./parts";
import { GOOGLE_SCRIPT } from "./You";

type TokenClient = { requestAccessToken: () => void };
type OAuth2 = {
  initTokenClient: (options: {
    client_id: string;
    scope: string;
    callback: (response: { access_token?: string; error?: string }) => void;
    error_callback?: (error: { type?: string }) => void;
  }) => TokenClient;
  revoke: (token: string, done?: () => void) => void;
};
const oauth2 = () => (window as unknown as { google?: { accounts?: { oauth2?: OAuth2 } } }).google?.accounts?.oauth2;

export type YouTube = {
  enabled: boolean;
  token: string | null;
  problem: string | null;
  connect: () => void;
  disconnect: () => void;
};

/** Google's permission to read YouTube likes, asked in a popup and kept in memory for its hour. */
export function useYouTube(clientId: string | null): YouTube {
  const [token, setToken] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const ask = () => {
    const client = oauth2()!.initTokenClient({
      client_id: clientId!,
      scope: YOUTUBE_SCOPE,
      callback: (response) => {
        if (response.access_token) {
          setProblem(null);
          setToken(response.access_token);
        } else setProblem("YouTube didn’t give Song Nexus permission. Try again.");
      },
      error_callback: (error) =>
        setProblem(error.type === "popup_closed" ? "The Google window closed before you chose." : "Google’s sign-in didn’t open. Allow pop-ups for this site and try again."),
    });
    client.requestAccessToken();
  };

  return {
    enabled: clientId !== null,
    token,
    problem,
    connect: () => {
      if (oauth2()) return ask();
      const script = document.createElement("script");
      script.src = GOOGLE_SCRIPT;
      script.async = true;
      script.onload = ask;
      script.onerror = () => setProblem("Google’s sign-in didn’t load. Check your connection and try again.");
      document.head.appendChild(script);
    },
    disconnect: () => {
      // Only offered while signed in, so Google's sign-in is loaded and there is a token.
      oauth2()!.revoke(token!);
      setToken(null);
    },
  };
}

/** Signing in with Google to read YouTube likes: offered when this site has its YouTube connection set up. */
export function YouTubeSignIn({ youtube }: { youtube: YouTube }) {
  return (
    <div className="dx-way">
      <h4>Sign in</h4>
      {!youtube.enabled && <p className="dx-hint">YouTube sign-in isn’t set up on this site. Importing your Takeout, below, works for everyone.</p>}
      {youtube.enabled && youtube.token && <p className="dx-hint">You’re signed in. The music you liked is below, on its own.</p>}
      {youtube.enabled && !youtube.token && (
        <>
          <button type="button" className="dx-button dx-youtube-connect" onClick={youtube.connect}>
            <BrandMark brand="youtube" size={24} decorative bare /> Connect YouTube
          </button>
          <p className="dx-hint">The songs you liked on YouTube and YouTube Music, read with your permission for an hour and never stored.</p>
        </>
      )}
      {youtube.problem && (
        <p className="dx-hint" role="alert">
          {youtube.problem}
        </p>
      )}
    </div>
  );
}

/** The music you liked on YouTube, on its own and linked back to YouTube Music, as YouTube asks. */
export function YouTubePanel({ youtube }: { youtube: YouTube }) {
  const [result, setResult] = useState<{ token: string; songs?: LikedSong[]; found?: Map<string, ArtistRef>; problem?: string } | null>(null);
  const token = youtube.token!;

  useEffect(() => {
    let live = true;
    (async () => {
      const songs = await likedMusic(token);
      const names = [...new Set(songs.map((s) => s.artist).filter(Boolean))].slice(0, 100);
      // Finding the artists in the catalog only adds links: the likes show without them.
      const { artists } = await matchArtists(names).catch(() => ({ artists: [] as (ArtistRef | null)[] }));
      return { songs, found: new Map(names.flatMap((name, i) => (artists[i] ? [[name, artists[i]!] as const] : []))) };
    })()
      .then(({ songs, found }) => live && setResult({ token, songs, found }))
      .catch((error: Error) => live && setResult({ token, problem: error.message }));
    return () => {
      live = false;
    };
  }, [token]);

  const ready = result?.token === token ? result : null;
  return (
    <section className="dx-panel dx-youtube" aria-labelledby="youtube-heading">
      <header className="dx-spotify-head">
        <span className="dx-youtube-mark">
          <BrandMark brand="youtube" size={40} />
          <strong>YouTube</strong>
        </span>
        <div className="dx-actions">
          <a className="dx-button dx-quiet" href="https://music.youtube.com/" target="_blank" rel="noreferrer">
            Open YouTube Music <ExternalLink size={14} aria-hidden="true" />
          </a>
          <button type="button" className="dx-button dx-quiet" onClick={youtube.disconnect}>
            <LogOut size={16} aria-hidden="true" /> Disconnect
          </button>
        </div>
      </header>
      <h3 id="youtube-heading">Music you liked on YouTube</h3>
      <p className="dx-hint">
        From YouTube, read with your permission for an hour and never stored. By connecting you agree to the{" "}
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
          YouTube Terms of Service
        </a>
        , and{" "}
        <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
          Google’s Privacy Policy
        </a>{" "}
        applies. Revoke access any time in{" "}
        <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
          your Google Account
        </a>
        .
      </p>
      {!ready && <Skeleton panels={1} />}
      {ready?.problem && (
        <p className="dx-hint" role="alert">
          {ready.problem}
        </p>
      )}
      {ready?.songs && !ready.songs.length && <p className="dx-hint">No liked music yet: like songs in YouTube Music and they show here.</p>}
      {ready?.songs && ready.songs.length > 0 && (
        <ol className="dx-spotify-tracks dx-youtube-songs">
          {ready.songs.map((song) => {
            const artist = ready.found!.get(song.artist);
            return (
              <li key={song.id} className="dx-spotify-item">
                {song.image ? (
                  // YouTube's thumbnail, as YouTube serves it.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="dx-art dx-art-wide" src={song.image} alt="" width={80} height={45} loading="lazy" referrerPolicy="no-referrer" />
                ) : (
                  <span className="dx-art dx-art-wide" />
                )}
                <span>
                  <a href={song.url} target="_blank" rel="noreferrer">
                    {song.title}
                  </a>
                  <small>{song.artist}</small>
                </span>
                {artist && <CreditsLink artist={artist} />}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
