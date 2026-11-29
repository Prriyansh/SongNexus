# Song Nexus architecture

How the app is put together: the frontend, the data sources, and how we stay within
MusicBrainz's rate limit. For setup, see the [README](../README.md).

## Frontend

The app is Helen's React design ([`src/frontend/`](../src/frontend/), original handoff in
[`docs/design/`](design/)), rendered as a single client page at `/` and
served by the same Next.js server as the API routes. Everything it shows comes from those routes;
it never calls MusicBrainz or Deezer directly.

| URL | Screen |
| --- | --- |
| `/`, `/about` | About Me: favourite artists, genres, albums and songs |
| `/about/manual` | Add to your taste (MusicBrainz search; albums come from an artist's studio discography) |
| `/connections?mode=comparison&artistA=&artistB=&song=` | Connection Web: two artists with genre-distance discovery; `mode=search` starts from the selected song |
| `/compare/artists?artistA=&artistB=` | Explore: two artists, side by side, connection web, insights |
| `/compare/songs?songA=&songB=` | Explore: two songs |
| `/about?profile=…` | A shared About Me snapshot (read-only) |
| `/prototype` | The earlier HTML prototype (`public/song-nexus.html`) |

- `api.ts` is the browser client for our routes; `useAsync.ts` loads data per key.
- `graph.ts` turns the collaborators response into the connection web; Helen's `graph-layout.ts`
  places and routes it. Solid lines are credits; the dashed line is shared genre tags.
- **Connection Web** (`components/ConnectionWeb.tsx`, `similar-web.ts`) starts from one artist, one song or a playlist. `/api/similar` (`src/lib/similar.ts`) combines ListenBrainz session data (`labs.api.listenbrainz.org`, by MusicBrainz id) with Deezer's related artists, top songs and photos, shared MusicBrainz tags, and, when `song_compare` is running, a calculated sound match. Distance from the center comes from `similarity`, which is relative to the closest match on that map. Lines mean "similar" or "performs this song", never a credit: credits belong to Explore. ListenBrainz's labs endpoints are unversioned, so they could change without notice.
- **My playlist** (`components/TasteWeb.tsx`, `taste.ts`) sends the songs to `/api/taste` (`src/lib/taste.ts`), which isn't stored, and keeps them in localStorage.
- **Friends** (`/friends`) uses rooms (`src/lib/rooms.ts`, `/api/rooms`): a 6-character code holds both playlists for a week in Redis, or in memory in development. The code is the only key, so anyone holding it can read both playlists; there's no rate limit on guessing yet. A room takes one friend. Without Redis in production, the page falls back to a long link holding the playlist after the `#`, which never reaches the server.
- `ConnectionWebCanvas.tsx` is the shared map: camera, panning, zoom and explanation cards. It draws whatever nodes, edges and actions it's given.
- The earlier `docs/connection-web-*.md` prompts describe the two-artist map this replaced; they're kept for history.
- `profile.ts` keeps About Me in localStorage (there are no accounts yet). Shared profile links
  are validated, and only Cover Art Archive images are allowed in them.
- `playlist.ts` reads CSV/JSON/TXT playlist exports in the browser and matches the first 50
  rows with one MusicBrainz search each (about a second per song).
- Helen's genre filter is a **role filter** here, since collaborators carry credited roles
  (producer, mixing, featured…) rather than genres.
- Tests: unit tests per module in `src/frontend/__tests__/`, and
  `app.integration.test.tsx`, which renders the whole app in jsdom against a mocked API.
  Server-side tests are in `src/lib/__tests__/`.

## SongNexus comparison data

SongNexus compares two songs or two artists using real catalogue metadata.

**Data sources**

- **MusicBrainz** (no credentials, just a User-Agent) — the backbone.
  - _Search_ (`/api/musicbrainz/search`) powers the pickers.
  - _Lookup_ (`/api/musicbrainz/details`) enriches the two selected items with
    curated **genres**, **discography** (studio and total album counts, studio
    year span), the **community rating**, and **external links** (official
    site, streaming, Bandcamp, Discogs…). An artist costs two cached requests
    (lookup + album browse); a recording costs one.
- **Cover Art Archive** (no credentials) — representative album/release artwork.
- **Deezer** (no credentials) — used *only* to pick each artist's top song for the
  "Explore track comparison" shortcut (`/api/top-track`). The song is then matched to a
  MusicBrainz recording, so the comparison itself stays on MusicBrainz data. No Deezer
  numbers (fans, plays) are shown.

**Comparison features**

- **Album counts** come from a release-group *browse* (`type=album`), because an artist
  *lookup* only returns the first 25 release-groups. Cards show studio albums plus all albums
  (live, compilations…); when an artist has more than 100 albums the studio count is shown as
  a lower bound ("12+").
- **Mutual collaborators** (`/api/musicbrainz/collaborators?a=&b=`) — people credited on both
  artists' recordings: producers, songwriters, featured artists, mixers/engineers, vocalists and
  players. Reads up to 25 studio albums per artist, newest first (one request per album, combining
  up to 5 editions and including album-wide credits and songwriters from *works*). Each artist's scan
  gets 20 s; albums are cached one by one, and an unfinished scan reports `partial`, so "Scan more
  albums" continues it. Songs count once per person across editions.
- **More credits** (`/api/credits?a=&b=`) — Genius (needs `GENIUS_ACCESS_TOKEN`) and Discogs. People
  are compared by each source's own id, so same-named people stay apart. Artists are found through
  MusicBrainz's links; Genius falls back to an exact name match, and a near match counts as not found.
  Matching a person *between* sources goes by name, so the UI says to check the links, and spellings can
  differ ("Mark Stent" and "Mark “Spike” Stent" appear as two people). Discogs' main releases are often
  thinly credited for recent digital albums, so it adds more for older catalogues.
- **Artist insights** (`/api/artist-insights?a=&b=`) — bio and photo (Wikipedia), awards, nominations,
  labels and start year (Wikidata, through MusicBrainz's link), listener counts (ListenBrainz, and
  Last.fm with `LASTFM_API_KEY`), and what both share. Wikidata is community-edited and can be
  incomplete or wrong, so the UI says "listed on Wikidata", links to it, and never presents a total.
  Last.fm "similar" is labelled as listener similarity, never a collaboration.
- **Shared genres** — genre tags both artists (or songs) have on MusicBrainz.
- **Shareable URLs** — `/compare/artists?artistA=<mbid>&artistB=<mbid>` and
  `/compare/songs?songA=<mbid>&songB=<mbid>` open straight into a comparison.
- **Not built (no data source):** monthly listeners and audio-feature radar charts.

**Deliberately not shown.** Popularity, play counts, monthly listeners and audio
features (tempo, energy, danceability, mood) are **not** provided by these
sources, so they are omitted rather than estimated. AcousticBrainz (the former
open audio-feature source) is discontinued. Spotify deprecated its audio-feature
endpoints for new apps in November 2024, so new credentials cannot supply them
either. Facts come from catalogued metadata; "insights" are derived from it and
labelled as such.

**Future (optional, needs credentials).** A Spotify integration could add
popularity, artist/album imagery and preview links via the Client Credentials
flow. It would live behind environment variables, kept separate from the
MusicBrainz path — and would still not provide audio features for a new app.

## Rate limiting & caching (serverless caveat)

MusicBrainz asks clients to average ≤ 1 request/second per IP. The integration
layer ([`src/lib/musicbrainz.ts`](../src/lib/musicbrainz.ts)) mitigates this with:

- client-side debouncing and request cancellation;
- a short-lived response cache with **stale-while-revalidate** (serves cached
  data if a refresh hits a transient error);
- **in-flight de-duplication** so concurrent identical requests share one call;
- **bounded exponential backoff with jitter**, honoring `Retry-After`;
- a best-effort ~1 req/s outbound throttle.

> **Important:** the throttle and cache live in **module memory, which is
> per-instance**. On a platform like Vercel multiple instances run concurrently,
> so this does **not** guarantee a global 1 req/s or a shared cache across the
> whole deployment. For a hard global limit, back the throttle and cache with a
> shared store such as **Upstash Redis** or **Vercel KV** (a token bucket keyed
> by provider + a shared response cache). That adds a dependency and a small
> amount of latency/cost, so it is recommended only if rate-limit errors persist
> in production.

Visitors are limited too. Discover's routes that write or call outside services
(game steps and scores, sign-in and saves, communities, Library's listening reads and
artist matching, Your Nexus, and AI readings in Ask) allow so many requests an hour: per person where
the route knows who (an account, a game's player), and per network address, with
IPv6 counted by its /64
([`src/discover/lib/limits.ts`](../src/discover/lib/limits.ts)). Past that they answer
429 with `Retry-After`. The counts live in Redis when it is configured (so they
are shared across instances), and per instance otherwise or while Redis is down or
slow. AI search also has a daily cap and remembers readings.
`docs/alpha-readiness.md` lists every limit.

Library's music apps keep listening in the browser. Data files (Spotify's, a Google Takeout,
Apple's, any playlist) are read there, zips included
([`src/discover/lib/imports.ts`](../src/discover/lib/imports.ts)); only the artist names go to
`/api/discover/match` to be found in the catalog, and only each artist's count is kept. Spotify's
sign-in (PKCE, no server secret) and YouTube's (Google's token client, read-only) call those APIs
from the browser and show what they return in panels of their own.

## Hosting

The app deploys to Vercel as-is (see the README). Notes for a public deployment:

- Keep Next.js patched. 16.4.0 had critical advisories (remote code execution); `npm audit
  --omit=dev` should report nothing before deploying.
- `/api/musicbrainz/collaborators` sets `maxDuration = 60` because a cold scan can take most of a minute.
- Serverless instances don't share the in-memory cache or throttle (see above), and Vercel's
  outbound IPs are shared with other projects, so MusicBrainz may occasionally answer 503. The
  routes retry, and the UI shows "Try again" if that isn't enough.
- No environment variables are required. Optional ones are listed in the README.
- The repository is public so Vercel's Hobby plan deploys every collaborator's commits (on a
  private repository it only deploys the owner's). Keep secrets out of the repository; there are
  none today, and any future keys belong in Vercel's environment variables.

## Sound and lyrics in song comparisons (`song_compare/`)

A two-song comparison in Explore is mainly Ishita's sound and lyrics analysis, shown first; the
MusicBrainz release details, credits and connection web follow as secondary information. Song
pickers search her dataset (`/api/sound/search`) so picks have the full analysis, then open the
pick's MusicBrainz recording (`src/frontend/resolve.ts`). The analysis comes from a separate
Python (Flask) API by Ishita:
Spotify audio features (tempo, key, energy, danceability…) from the Spotify tracks dataset, and
features derived from Genius lyrics (sentiment, themes, LSA/TF-IDF vectors; the lyric text is
never stored).

The browser calls `/api/sound`, and `src/lib/sound.ts` calls the Python API:
1. `/api/match`, once per song: the dataset is keyed by Spotify id, so songs are matched by
   title and lead artist.
2. `/api/compare` and `/api/similar`.

The route always answers with a status (`ok`, `not-found`, `same-track` or `unavailable`), so a
song missing from the 2022 dataset, or the service not running, only removes the sound rows;
the rest of the comparison is unaffected.

Locally it runs on port 5050 (`SONG_COMPARE_URL` defaults to it in development). On Vercel it
runs as a second project from the same repository, with Root Directory `song_compare`: a
Python function (`song_compare/index.py`) of about 390 MB (runtime packages + the 26 MB
catalog), under Vercel's 500 MB limit. The main project's `SONG_COMPARE_URL` points at it. The
first request after a quiet spell starts Python and loads the catalog, so the main app allows
it 20 s.
