# Song Nexus

Song Nexus is a music discovery app for listeners aged 15–35. Pick two artists or two songs and it
shows how they connect: the producers, mixers and featured artists they share, the genres they
have in common, and the songs that link them. It also maps similar music from an artist, a song or
your playlist, and puts your playlist next to a friend's. Credits and facts come from open sources,
led by [MusicBrainz](https://musicbrainz.org) and the [Cover Art Archive](https://coverartarchive.org);
similarity comes from what people listen to together ([ListenBrainz](https://listenbrainz.org)).

- **Live app:** <https://songnexus-five.vercel.app>
- **Repository:** <https://github.com/Prriyansh/SongNexus>

## Run it locally

Requires Node.js 20.9 or newer (`.nvmrc` pins 22). No API keys are needed.

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>.

A two-minute walkthrough opens by itself on a first visit (after the first-visit questions in the
app): the page dims, each part of the app is lit up in turn with a bubble explaining it, and ✕ in the
bubble's corner or Esc closes it. The **Tour** button in the top bar runs it again any time.

Everything runs without keys. `/api/health` shows which features a deployment has switched on and
what it is set up wrong for (never a secret); see `docs/alpha-readiness.md` before a release. These optional environment variables (in `.env.local`, or Vercel's
settings) add more; each page says which sources were checked or what isn't set up.

| Variable | Adds | Without it |
| --- | --- | --- |
| `GENIUS_ACCESS_TOKEN` | Song-level producers and writers from Genius | Genius is skipped |
| `DISCOGS_TOKEN` | A higher Discogs rate limit (60 requests a minute, not 25), so more albums per scan | Discogs still runs, more slowly |
| `LASTFM_API_KEY` | Last.fm listeners and artists similar to both; Last.fm in Discover's Library | Last.fm is skipped |
| `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) | Short friend codes when deployed (rooms are stored in Redis for a week), the games' leaderboards, accounts and Around You | In production, Friends falls back to a long link holding the playlist, and leaderboards, accounts and Around You say they aren't set up. In development, all of it lives in memory |
| `GEMINI_API_KEY` (a free key from [Google AI Studio](https://aistudio.google.com/apikey); optionally `AI_DAILY_LIMIT`, default 200 readings a day, and `GEMINI_MODELS`) | AI search in Discover's Ask on Gemini's free tier: questions the patterns can't read, or with a misspelled name, are read by a free Gemini model, and the catalog still answers. On the free tier Google may use those questions to improve its products; the Ask page says so | Ask reads questions with its patterns only |
| `SPOTIFY_CLIENT_ID` (a Spotify app's client ID; no secret: sign-in uses PKCE) | "Connect with Spotify" in Discover's Library: your top artists and songs and what you played lately, in a panel of their own. See `docs/alpha-readiness.md` for the app's setup and Spotify's five-person limit | Spotify listening comes in by importing Spotify's data file |
| `YOUTUBE_CONNECT=1` (with `GOOGLE_CLIENT_ID`, and the YouTube Data API switched on for that Google project) | "Connect YouTube" in Library: the music you liked on YouTube | YouTube Music listening comes in by importing a Google Takeout |
| `GOOGLE_CLIENT_ID` and `SESSION_SECRET` (32+ random characters) | Sign in with Google on Discover's You page, keeping games, Top 5, hidden artists and services the same in every browser, and joining Around You | Everything is kept in the browser |
| `AROUND_YOU_SAMPLES=0` | Turns off the sample communities, which are on by default: UW–Madison (`wisc.edu`, 48 made-up members) and the United States (120), with open charts and a week's moves, listed on Around You and labelled as made up. Real members who join are counted beside them. Without storage (Redis) the charts still show, from the sample members alone, and joining is off | Around You shows only real members |

The sidebar contains **About Me**, **Connection Web**, **Friends**, **Compare**, **Discover**,
**Library** and **You**. The **More to discover** section at the bottom of Discover
links to **Six Degrees**, **Collaborators**, **Stories**, **Ask**, **Games** and **Around You**
(see `src/discover/CLAUDE.md`). Library brings in
your music apps: Spotify, YouTube Music and Apple Music by their data files (zips included, read in the browser),
Last.fm, ListenBrainz and Deezer by username, and any playlist file, then shows them together. Connection Web
starts from an artist, a song or your playlist, and maps what's similar: closer means more similar,
calculated from listening data, and selecting anything says why it's there. Friends puts two playlists on
one map, joined with a 6-character code, with colors for yours, theirs, what you share and what each of
you should try. Use **Friend paths** on Friends to share your top artists and see how they connect
to a friend’s. Compare has **2 Artists** and **2 Songs** tabs for comparing credits, with sound and
lyrics analysis in **2 Songs**. The standalone comparison page at <http://localhost:5050> links
back to About Me and Compare.
Set `NEXUS_URL` for Flask if the main app uses a different address.

| URL | What it shows |
| --- | --- |
| `/` or `/about` | About Me: your favourite artists, genres, albums and songs |
| `/connections` | Connection Web: similar artists and songs from an artist, a song or your playlist |
| `/friends` | Friends: compare playlists with a friend using a short code (`/friends?code=ABC234`) |
| `/compare/artists` | Compare two artists (defaults to Olivia Rodrigo and Taylor Swift) |
| `/compare/songs` | Compare two songs |
| `/prototype` | The earlier HTML prototype |

### Demo data

So every part can be shown with no accounts, keys or Redis, a few made-up samples are built in, each
labelled as made up where it shows:

- **Friends**: the code `DEMO42` opens a room that already holds a sample friend's playlist (Sam).
  "Use the demo code" under *Got a code?* fills it in; "Try a sample" adds a sample playlist of yours.
- **Library**: the username `demo-listener` on ListenBrainz or Last.fm answers with sample listening
  ("Connect the demo listener" fills it in). Its artists then feed Your Nexus, Friend paths and Around You.
- **Library, YouTube Music**: "Use a sample YouTube Music file" imports a made-up Google Takeout
  (watch history, 15 artists) through the same reading and matching as a real one; the import is
  marked "sample data, made up".
- **Friend paths**: the dialog links to Sam's sample link, so the results page can be shown at once.
- **Around You**: opens on UW–Madison's sample chart (48 made-up members, with the week's moves), and
  the United States has one too (see the table above).

## How it works

Song Nexus is one Next.js app plus a small Python service:

```
Browser (React UI)
   │  fetch /api/...
   ▼
Next.js API routes (src/app/api)            ──►  song_compare (Python/Flask): sound & lyrics
   │                                               for two-song comparisons, via SONG_COMPARE_URL
   ▼
Source clients (src/lib)  ── cache + rate limit ──►  MusicBrainz, Cover Art Archive, ListenBrainz,
                                                     Deezer, Discogs, Wikidata, Wikipedia,
                                                     Genius and Last.fm (with keys)
```

1. **The UI** (`src/frontend`, `src/discover`) is React. Each page keeps what's selected in the
   URL, so any view can be shared or reloaded, and keeps your About Me picks and playlist in the
   browser.
2. **API routes** (`src/app/api`) are the only code that calls outside services. Every route checks
   its input, answers the same way (see `respond.ts`), and tells browsers and the CDN how long the
   answer may be reused.
3. **Source clients** (`src/lib`) do the real work:
   - **Comparisons** read both artists' album credits from MusicBrainz (plus Discogs and Genius)
     and look for the people who worked with both, such as a shared producer or mixer.
   - **Connection Web** asks ListenBrainz which artists and songs people play in the same
     listening sessions, and Deezer for related artists; closer on the map means more similar.
   - **Friends** builds the same kind of map from two playlists. Rooms (the short codes) are kept in
     Redis for a week, or in memory during development.
   - Every outside request goes through one cache and throttle in `src/lib/musicbrainz.ts`: answers
     are kept 5–30 minutes, an old answer is served for up to a day if a source is down,
     identical requests in flight are merged, and MusicBrainz is held to about one request a
     second.
4. **song_compare** (Ishita's Flask API) compares two songs' Spotify audio features, structure and
   lyrics (sentiment, themes, meaning) from a prepared catalog of 79,420 songs, and finds songs that
   sound alike.
5. **Discover** answers from a fixed catalog file (`src/discover/data/catalog.json`), so it needs no
   keys or outside calls.

More detail in [docs/architecture.md](docs/architecture.md).

## What works

- **Compare 2 Artists:** the producers, songwriters, featured artists, mixers and players both
  artists have worked with (MusicBrainz, plus Discogs and Genius), shared genres, and side-by-side
  albums, awards, labels and listener counts (Wikipedia, Wikidata, ListenBrainz, Last.fm).
- **Compare 2 Songs:** shared credits, plus sound and lyrics analysis from the `song_compare` service.
- **Connection Web and Friends:** similar artists and songs mapped from an artist, a song or a
  playlist, and two playlists on one map joined by a short code.
- **Discover:** Library imports (Spotify, YouTube Music, Apple Music, Last.fm, ListenBrainz, Deezer,
  playlist files), Six Degrees, Stories, Ask, Games and Around You.
- Every feature runs without API keys; keys only add sources. Tests cover 100% of the code.

## Known limits

- **Credit scans are capped.** Each artist's scan reads up to 25 studio albums in 20 seconds, so
  big catalogues can come back partial ("Scan more albums" continues it).
- **People are matched across sources by name,** so one person can show up twice
  ("Mark Stent" and "Mark “Spike” Stent").
- **Sources can be thin or wrong.** Wikidata is community-edited, Discogs has few credits for
  recent digital albums, and Discover's catalog is a fixed sample, so a missing credit doesn't
  mean two artists never worked together.
- **Spotify sign-in works for five people at most** (development mode); everyone else imports
  Spotify's data file. Apple Music has no sign-in.
- **No Content Security Policy yet.**

## What doesn't work (yet)

- **On the live app, accounts, the games' leaderboards and Around You are switched off.** They need
  Redis storage, which the deployment doesn't have yet (`/api/health` lists it). Without it, Friends
  shares a long link instead of a short code.
- **The live app has no optional keys set,** so Genius, Last.fm, AI search in Ask, and Spotify and
  YouTube sign-in are off there. Everything else falls back as the table under *Run it locally*
  describes.
- **The first map or comparison is slow.** A new artist can take 10–20 seconds while credits and
  listening data load. The cache lives in each server's memory, so on Vercel a fresh server starts
  empty, and the sound service takes a few extra seconds to wake after a quiet spell.
- **Some pairs have no documented connection.** If two artists share no credits in the albums
  scanned, the comparison says so rather than guessing.

See `docs/alpha-readiness.md` for the full list.

## Next steps

- Scan an artist's whole catalogue in the background instead of stopping at 25 albums.
- Match people across sources by their linked ids (MusicBrainz, Discogs, Genius) rather than by
  name, so the same person isn't counted twice.
- Apply for Spotify's extended quota so anyone can connect Spotify directly.
- Add a Content Security Policy.
- Run more user interviews on the alpha to decide which Discover features to keep.

## Share it (deploy to Vercel)

The app needs a server (its API routes call MusicBrainz), so share it by deploying it. Vercel's
free plan works with no configuration and no API keys:

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project**, import `Prriyansh/SongNexus`, keep the detected defaults
   (framework Next.js, root directory `./`), and click **Deploy**.
3. Share the `https://<project>.vercel.app` link it gives you.

Every push to `main` redeploys that link, and pull requests get their own preview links. The
in-app **Share** button builds links on whatever domain the app is served from, so comparison
and About Me links work as soon as it's deployed.

**Deploying teammates' commits.** The repository is public because Vercel's free (Hobby) plan
only deploys commits by the project owner when the repository is private; for public
repositories anyone's commits deploy. If a commit's Vercel check says *"GitHub couldn't verify an
account for the commit"*, the author's `git config user.email` isn't an email on their GitHub
account: add it under GitHub → Settings → Emails, or change the git setting to one that is.

### Deploying the sound service on Vercel

The song analysis runs as a second Vercel project from the same repository:

1. In Vercel, **Add New → Project**, import `Prriyansh/SongNexus` again, set **Root Directory**
   to `song_compare` (Vercel detects Flask) and deploy. Note its URL, e.g.
   `https://songnexus-sound.vercel.app`.
2. In the main Song Nexus project, **Settings → Environments → Production → Environment
   Variables** (older dashboards: **Settings → Environment Variables**), add
   `SONG_COMPARE_URL` with that URL (no trailing slash), then redeploy.

The first comparison after a quiet spell takes a few extra seconds while the service starts.

## Repository layout

```
SongNexus/
├── src/
│   ├── app/            Next.js routes: the pages and the JSON API under /api
│   ├── frontend/       the UI (Helen's design) and its client-side logic
│   ├── discover/       Discover: Library, Six Degrees, Stories, Ask, Games, Around You
│   ├── shared/         pieces both sides use (the dialog, map zoom)
│   └── lib/            the music sources (MusicBrainz, ListenBrainz, Deezer, Discogs, Genius,
│                       Wikidata, Last.fm...), with rate limits, caching and mapping
├── public/             static files; song-nexus.html is the prototype served at /prototype
├── song_compare/       Python API for the sound & lyrics part of song comparisons
├── e2e/                browser tests of the whole app (Playwright), including the live site
├── scripts/            builds Discover's catalog file
├── docs/
│   ├── architecture.md data sources, caching, API and frontend details
│   ├── design/         Helen's design handoff and reference screenshots
│   └── prototype/      the first HTML mockup, from the paper sketches
├── .github/workflows/  CI: lint, type checks, tests and build on every push and PR
└── package.json, next.config.ts, tsconfig.json, vitest.config.ts, eslint.config.mjs
```

Tests live in a `__tests__/` folder inside each area of `src/`. Every folder has a `CLAUDE.md`
describing the files at that level and the conventions to follow.

## Checks

```bash
npm test            # unit + integration tests (Vitest)
npm run test:coverage  # the same, failing below 100% coverage
npm run lint        # ESLint
npm run typecheck   # Next route types + tsc
npm run build       # production build
```

CI runs lint, type checks, the coverage run and the build on every push to `main` and on pull
requests, plus the `song_compare` tests.

## Sound & lyrics in song comparisons (song_compare)

Comparing two songs in Compare is mainly Ishita's sound and lyrics analysis: how alike the songs
are and why, their sound profile, structure (tempo, key, sections), lyrics (mood, themes) and
songs that sound alike. Song pickers search its library of 79,420 songs, so picks have the full
analysis. MusicBrainz release details and credits follow. The analysis comes from a separate
Python API in [song_compare/](song_compare/README.md); run it next to the app:

```bash
cd song_compare && pip install -r requirements.txt && python backend/app.py   # http://localhost:5050
```

Without it, everything else works and the comparison says the sound analysis isn't available.
On Vercel it's a second project; see [Deploying the sound service](#deploying-the-sound-service-on-vercel).

## Stack

Next.js 16 (App Router), React 19, TypeScript, Vitest. Data: MusicBrainz and the Cover Art
Archive, with Deezer used only to rank an artist's top song. Two-artist comparisons add Wikidata,
Wikipedia, ListenBrainz, Discogs, and with keys Genius and Last.fm. See
[docs/architecture.md](docs/architecture.md) for how it fits together.
