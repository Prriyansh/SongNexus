"use client";

import { ExternalLink, FileText, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { nexus, type Nexus } from "../api";
import { topIn, TOP_KEY } from "../lib/account-data";
import { appOf, IMPORT_APPS, importsIn, IMPORTS_KEY, type AppId, type Imported, type MusicConfig } from "../lib/music-apps";
import { connectedIn, DEMO_USER, isDemoUser, isUser, MAX_CONNECTED, SERVICE_INFO, SERVICES_KEY, type Connected, type Service } from "../lib/services";
import { favouritesIn, PROFILE_KEY, readStored, writeStored, type Visit } from "../lib/stored";
import type { ArtistRef } from "../lib/types";
import BrandMark from "./BrandMark";
import { AppDetail, AppGrid, AppMarks, FileSteps, useChosenApp } from "./MusicApps";
import { AppLink, ArtistCard, ArtistLink, More, plural, Reasons, Section, Skeleton } from "./parts";
import { SpotifyPanel, SpotifySignIn, useSpotify } from "./SpotifyPanel";
import { keyOf, myArtists, useListening, type Heard } from "./useListening";
import { useStored } from "./useStored";
import { useYouTube, YouTubePanel, YouTubeSignIn } from "./YouTubePanel";

/** Your Nexus looks at this many of your artists. */
export const NEXUS_ARTISTS = 25;
/** "Your music, together" lists this many. */
export const TOGETHER = 30;

const refOf = (visit: Visit): ArtistRef => ({ ...visit, listeners: null });
const dateOf = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function UsernameForm({ service, connected }: { service: Service; connected: Connected[] }) {
  const info = SERVICE_INFO[service];
  const [user, setUser] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = (typed = user) => {
    const name = typed.trim();
    if (!isUser(service, name)) return setProblem(`That isn’t a ${info.name} username.`);
    if (connected.length >= MAX_CONNECTED) return setProblem(`You can connect up to ${MAX_CONNECTED}.`);
    setProblem(null);
    setUser("");
    writeStored(SERVICES_KEY, [...connectedIn(readStored(SERVICES_KEY)), { service, user: name }]);
  };
  return (
    <form
      className="dx-way dx-search dx-ask"
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <h4>
        <label htmlFor={`user-${service}`}>Your {info.user}</label>
      </h4>
      <div className="dx-ask-row">
        <div className="dx-field">
          <input id={`user-${service}`} value={user} onChange={(event) => setUser(event.target.value)} autoComplete="off" spellCheck={false} />
        </div>
        <button type="submit" className="dx-button">
          Connect
        </button>
      </div>
      <p className="dx-hint" role={problem ? "alert" : undefined}>
        {problem ?? `${info.hint} Read from the public profile; only the username is kept, in this browser.`}
      </p>
      {isDemoUser(service, DEMO_USER) && (
        <p className="dx-hint">
          Trying it out?{" "}
          <button type="button" className="dx-text-button" onClick={() => add(DEMO_USER)}>
            Connect the demo listener ({DEMO_USER})
          </button>
          , a made-up listener with sample plays.
        </p>
      )}
    </form>
  );
}

function Listening({ connected, heard }: { connected: Connected; heard: Heard | undefined }) {
  const info = SERVICE_INFO[connected.service];
  const disconnect = () =>
    writeStored(SERVICES_KEY, connectedIn(readStored(SERVICES_KEY)).filter((c) => keyOf(c) !== keyOf(connected)));
  const artists = heard && "artists" in heard ? heard.artists : null;
  const demo = isDemoUser(connected.service, connected.user);
  const found = artists?.filter((a) => a.artist).length ?? 0;
  return (
    <section className="dx-feed" aria-label={`${info.name}: ${connected.user}`}>
      <header className="dx-line">
        <div className="dx-feed-title">
          <AppMarks app={appOf(connected.service)} size={40} />
          <div>
            <h3>
              {info.name} ·{" "}
              {demo ? (
                connected.user
              ) : (
                <a href={info.profile(connected.user)} target="_blank" rel="noreferrer">
                  {connected.user} <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
            </h3>
            {demo && <p>Sample listening, made up for the demo, not a real profile.</p>}
            {artists && (
              <p>
                {plural(found, "artist")} of {artists.length} in this catalog.
              </p>
            )}
          </div>
        </div>
        <button type="button" className="dx-button dx-quiet" onClick={disconnect}>
          <X size={16} aria-hidden="true" /> Disconnect
        </button>
      </header>
      {!heard && <Skeleton panels={1} />}
      {heard && "error" in heard && (
        <p className="dx-hint" role="alert">
          {heard.error}
        </p>
      )}
      {artists && !artists.length && <p className="dx-hint">No listening there yet.</p>}
      {artists && artists.length > 0 && (
        <ol className="dx-heard">
          {artists.map((a, i) => (
            <li key={`${a.name}-${i}`}>
              {a.artist ? (
                <ArtistLink artist={a.artist}>{a.plays === null ? a.artist.note : plural(a.plays, "play")}</ArtistLink>
              ) : (
                <span className="dx-heard-missing">
                  <strong>{a.name}</strong>
                  <small>{a.plays === null ? "Not in this catalog" : `${plural(a.plays, "play")} · not in this catalog`}</small>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const countOf = (a: { plays: number | null; saved: number | null }) =>
  a.plays ? plural(a.plays, "play") : plural(a.saved ?? 0, "saved song");

function ImportedArtists({ list }: { list: Imported["artists"] }) {
  return (
    <ol className="dx-heard">
      {list.map((a) => (
        <li key={a.name}>
          {a.artist ? (
            <ArtistLink artist={refOf(a.artist)}>{countOf(a)}</ArtistLink>
          ) : (
            <span className="dx-heard-missing">
              <strong>{a.name}</strong>
              <small>{countOf(a)} · not in this catalog</small>
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function ImportCard({ imported }: { imported: Imported }) {
  const info = IMPORT_APPS[imported.app];
  const app = appOf(info.app);
  const found = imported.artists.filter((a) => a.artist).length;
  const remove = () =>
    writeStored(
      IMPORTS_KEY,
      importsIn(readStored(IMPORTS_KEY)).filter((i) => i.id !== imported.id),
    );
  const what = imported.plays ? plural(imported.plays, "play") : plural(imported.saved, "saved song");
  const when = imported.from && imported.to ? `, ${dateOf(imported.from)} to ${dateOf(imported.to)}` : "";
  return (
    <section className="dx-feed" aria-label={`${info.name} import`}>
      <header className="dx-line">
        <div className="dx-feed-title">
          {app.brands[0] && imported.app !== "file" ? (
            <BrandMark brand={app.brands[0]} size={40} decorative />
          ) : (
            <span className="dx-brand dx-brand-plain">
              <FileText size={20} aria-hidden="true" />
            </span>
          )}
          <div>
            <h3>
              {info.name} · {imported.kinds.join(", ")}
            </h3>
            <p>
              {what}
              {when} · {found} of {plural(imported.artists.length, "artist")} in this catalog · imported {dateOf(imported.added)}
            </p>
          </div>
        </div>
        <button type="button" className="dx-button dx-quiet" onClick={remove}>
          <Trash2 size={16} aria-hidden="true" /> Remove
        </button>
      </header>
      <ImportedArtists list={imported.artists.slice(0, 10)} />
      {imported.artists.length > 10 && (
        <More label={`All ${imported.artists.length} artists`}>
          <ImportedArtists list={imported.artists.slice(10)} />
        </More>
      )}
    </section>
  );
}

type Source = { name: string; artists: { name: string; artist: ArtistRef | null }[] };
type Joined = { key: string; name: string; artist: ArtistRef | null; sources: string[] };

/** Every source's artists in one list: each source's first, then each one's second, and so on. */
export function together(sources: Source[], max = TOGETHER): Joined[] {
  const joined = new Map<string, Joined>();
  const longest = Math.max(0, ...sources.map((s) => s.artists.length));
  for (let i = 0; i < longest; i++)
    for (const source of sources) {
      const a = source.artists[i];
      if (!a) continue;
      const key = a.artist?.id ?? a.name.toLowerCase();
      const entry = joined.get(key) ?? { key, name: a.name, artist: a.artist, sources: [] };
      if (!entry.sources.includes(source.name)) entry.sources.push(source.name);
      joined.set(key, entry);
    }
  return [...joined.values()].slice(0, max);
}

function Together({ sources }: { sources: Source[] }) {
  const list = together(sources);
  if (!list.length)
    return (
      <p className="dx-hint">
        Import a file or connect a username above, and the artists from all your apps show here in one list.
      </p>
    );
  const found = list.filter((j) => j.artist).length;
  return (
    <>
      <p className="dx-hint">
        {plural(list.length, "artist")} from {plural(sources.length, "source")}; {found} in this catalog.
      </p>
      <ol className="dx-heard dx-together">
        {list.map((j) => (
          <li key={j.key}>
            {j.artist ? (
              <ArtistLink artist={j.artist}>{j.sources.join(" · ")}</ArtistLink>
            ) : (
              <span className="dx-heard-missing">
                <strong>{j.name}</strong>
                <small>{j.sources.join(" · ")} · not in this catalog</small>
              </span>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function YourNexus({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  const [result, setResult] = useState<{ key: string; nexus: Nexus | null } | null>(null);
  useEffect(() => {
    if (ids.length < 2) return;
    const controller = new AbortController();
    nexus(ids, controller.signal)
      .then((found) => setResult({ key, nexus: found }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, nexus: null });
      });
    return () => controller.abort();
    // `key` stands for the artists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (ids.length < 2)
    return (
      <p className="dx-hint">
        Bring in an app above, or add favourites in <AppLink href="/about">About Me</AppLink>, and this shows how your
        artists are connected.
      </p>
    );
  if (result?.key !== key) return <Skeleton panels={1} />;
  if (!result.nexus)
    return (
      <p className="dx-hint" role="alert">
        Your Nexus didn’t load. Try again in a moment.
      </p>
    );
  const { linked, between } = result.nexus;
  return (
    <>
      <h3>Your artists who worked together</h3>
      {linked.length ? (
        <Reasons reasons={linked.map((l) => l.reason)} total={linked.length} />
      ) : (
        <p className="dx-hint">None of them share a credit in this catalog.</p>
      )}
      <h3>The people between them</h3>
      {between.length ? (
        <div className="dx-portraits">
          {between.map((b) => (
            <div key={b.artist.id} className="dx-pick">
              <ArtistCard artist={b.artist} />
              <small>Worked with {b.with.map((a) => a.name).join(", ")}</small>
            </div>
          ))}
        </div>
      ) : (
        <p className="dx-hint">No one in this catalog worked with more than one of them.</p>
      )}
    </>
  );
}

const SERVICE_APPS: Partial<Record<AppId, Service>> = { lastfm: "lastfm", listenbrainz: "listenbrainz", deezer: "deezer" };

/**
 * Library: the music apps you use, brought in by signing in, importing their data files or a public
 * username; everything together; and how your artists are connected.
 */
export default function Library({ config = { spotify: null, youtube: null } }: { config?: MusicConfig }) {
  const { connected, heard, imports } = useListening();
  const favourites = favouritesIn(useStored(PROFILE_KEY)).artists;
  const top = topIn(useStored(TOP_KEY)).map((v) => v.id);
  const spotify = useSpotify(config.spotify);
  const youtube = useYouTube(config.youtube);
  const [chosen, choose] = useChosenApp();
  const waiting = connected.some((c) => !heard[keyOf(c)]);

  const imported = (app: AppId) => imports.filter((i) => IMPORT_APPS[i.app].app === app).length;
  const states: Partial<Record<AppId, string>> = {};
  for (const app of ["spotify", "youtube-music", "apple-music", "others"] as const)
    if (imported(app)) states[app] = imported(app) > 1 ? `${imported(app)} imports` : "Imported";
  if (spotify.signedIn) states.spotify = "Signed in";
  if (youtube.token) states["youtube-music"] = "Signed in";
  for (const c of connected) states[c.service] = `Connected as ${c.user}`;

  const sources: Source[] = [
    ...imports.map((i) => ({
      name: `${IMPORT_APPS[i.app].name} file`,
      artists: i.artists.map((a) => ({ name: a.name, artist: a.artist && refOf(a.artist) })),
    })),
    ...connected.flatMap((c) => {
      const found = heard[keyOf(c)];
      return found && "artists" in found ? [{ name: SERVICE_INFO[c.service].name, artists: found.artists }] : [];
    }),
  ];

  const detail = (app: AppId) => {
    const service = SERVICE_APPS[app];
    if (service) return <UsernameForm service={service} connected={connected} />;
    return (
      <>
        {app === "spotify" && (
          <>
            <SpotifySignIn spotify={spotify} />
            {spotify.signedIn && <SpotifyPanel spotify={spotify} />}
          </>
        )}
        {app === "youtube-music" && (
          <>
            <YouTubeSignIn youtube={youtube} />
            {youtube.token && <YouTubePanel youtube={youtube} />}
          </>
        )}
        <FileSteps app={appOf(app)} />
      </>
    );
  };

  return (
    <>
      <Section
        title="Your music apps"
        note="Bring in what you listen to, from any app. Files are read in this browser; only artist names are sent, to find them in the catalog."
      >
        <AppGrid
          chosen={chosen}
          states={states}
          onChoose={(app) => {
            choose(app);
            requestAnimationFrame(() => document.getElementById("music-app")?.scrollIntoView?.({ block: "nearest" }));
          }}
        />
        {chosen && (
          <AppDetail app={appOf(chosen)} onClose={() => choose(null)}>
            {detail(chosen)}
          </AppDetail>
        )}
      </Section>
      {(imports.length > 0 || connected.length > 0) && (
        <Section title="Your sources" note="Each import and username on its own. Kept in this browser until you remove it.">
          <div className="dx-feeds">
            {imports.map((i) => (
              <ImportCard key={i.id} imported={i} />
            ))}
            {connected.map((c) => (
              <Listening key={keyOf(c)} connected={c} heard={heard[keyOf(c)]} />
            ))}
          </div>
        </Section>
      )}
      <Section
        title="Your music, together"
        note="Your imports and usernames in one list, each source’s favourites in turn. Spotify and YouTube sign-ins stay in their own panels, as those apps ask."
      >
        <Together sources={sources} />
      </Section>
      <Section title="Your Nexus" note="The artists you play most and your About Me favourites, in the credits.">
        {waiting ? (
          <Skeleton panels={1} />
        ) : (
          <YourNexus ids={myArtists(connected, heard, favourites, top, imports).slice(0, NEXUS_ARTISTS)} />
        )}
      </Section>
      <Section title="Playlist maps">
        <p className="dx-hint">
          Map a playlist, or put yours beside a friend’s, in <AppLink href="/friends">Friends</AppLink>.
        </p>
      </Section>
    </>
  );
}
