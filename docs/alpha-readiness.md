# Alpha readiness

What to set up and check before an alpha deployment on Vercel, and what the alpha deliberately
leaves out.

## 1. Settings in Vercel

Everything runs without any of these; each turns something on.

| Variable | Turns on | Without it |
| --- | --- | --- |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` (Vercel KV / Upstash Redis integration) | Leaderboards, accounts, Around You, short Friends codes, shared rate-limit counts | Those say they aren't set up; limits count per server instance |
| `GOOGLE_CLIENT_ID`, `SESSION_SECRET` (32+ random characters) | Sign in with Google on You | Everything is kept in the browser |
| `GEMINI_API_KEY` (free, from Google AI Studio) | AI search in Ask | Ask reads questions with its patterns only |
| `AI_DAILY_LIMIT` (default 200), `GEMINI_MODELS` | The day's AI readings, and which free models to try | The defaults |
| `LASTFM_API_KEY` | Last.fm in Explore and Library | Last.fm is skipped |
| `SPOTIFY_CLIENT_ID` | "Connect with Spotify" in Library (see below) | Spotify comes in by its data file only |
| `YOUTUBE_CONNECT=1`, with `GOOGLE_CLIENT_ID` | "Connect YouTube" in Library: liked music (see below) | YouTube Music comes in by a Takeout only |
| `GENIUS_ACCESS_TOKEN`, `DISCOGS_TOKEN` | More credits in Explore | Genius is skipped; Discogs runs slower |
| `SONG_COMPARE_URL` | Sound and lyrics in song comparisons (the `song_compare` project's URL) | Song comparisons say sound and lyrics are unavailable |
| `AROUND_YOU_SAMPLES=0` | Turns off the made-up members in two sample communities (UW–Madison and the United States), labelled as such, which are on by default so Around You has charts to demo, even without Redis | Only real members; charts open at 5 |

For sign-in, the Google OAuth client's **Authorized JavaScript origins** must include the deployment's
URL (and `http://localhost:3000` for local use). Never set `SONG_NEXUS_MEMORY_STORE` in Vercel: it
is for browser tests and one-server demos, and loses data between instances.

Library reads both sign-ins when the site is built, so redeploy after changing them.

**Spotify.** At developer.spotify.com/dashboard, create an app for the Web API with the redirect URIs
`https://<the deployment's domain>/discover/library` and, for local use,
`http://127.0.0.1:3000/discover/library` (Spotify refuses `localhost`), and set `SPOTIFY_CLIENT_ID`
to its client ID. Since February 2026 an app in development mode works only while its owner has
Spotify Premium, and only for the five people added under User Management; anyone else is told to
import their data instead. More needs Spotify's extended quota, which it gives organizations, not
class projects.

**YouTube.** In the Google Cloud project behind `GOOGLE_CLIENT_ID`, switch on the YouTube Data API v3
and add the `https://www.googleapis.com/auth/youtube.readonly` scope to the OAuth consent screen, then
set `YOUTUBE_CONNECT=1`. Until Google verifies the app, people see an "unverified app" warning and
only its test users (up to 100) can connect.

## 2. Check the deployment

1. Open `/api/health`. `ok` should be `true` and `problems` empty; `features` shows what is on. It
   never shows a secret's value.
2. Click through: `/discover` (search, today's story), `/discover/stories`, `/discover/ask` (ask
   "Who produced Umbrella?"), `/discover/games` (play one), `/discover/library` (open Spotify, and
   import a data file),
   `/discover/friends`, `/discover/around`, `/discover/you`, and the app at `/` (Explore, About Me,
   Connection Web, Friends).
3. Run `cd e2e && npm run test:live` (with `LIVE_URL=https://…` for a deployment other than the main
   one). It uses every feature on the deployed site and skips, by name, what a missing setting keeps off.
4. With sign-in on: sign in on You, play a game, sign in from another browser, and see the result
   there.

## 3. What CI holds

Pull requests to `main` run (`.github/workflows/`):

- lint, typecheck, and every Vitest test at **100%** statement, branch, function and line coverage
  for `src/` (unit tests, route tests against in-memory storage, whole-app tests in jsdom, pages
  rendered whole on the server, and a check that server code takes only components and types from
  client modules);
- `song_compare` (pytest) and the catalog export at 100% coverage;
- the production build;
- browser tests against the production build on a desktop and a phone, of the whole app: every page for
  WCAG A/AA and width, and every feature used end to end. They run twice: on a site with no settings,
  and on one with every setting, its services (Google, Gemini, Redis, Spotify, YouTube, the sound
  service, ListenBrainz, Last.fm, Deezer) stood in for, including sign-in, accounts, Around You and
  storage going down.

## 4. Safeguards

- **Limits** (an hour at a time, `src/discover/lib/limits.ts`). Per person, where a route knows
  who: scores 30 per player, saves 600 and community changes 30 per account. Per network address
  (IPv6 by its /64, so a campus or dorm behind a few addresses still has room): Connect steps and
  quiz answers 6,000, scores 600, sign-ins 300, saves 6,000, community changes 600, listening reads
  600, Your Nexus 3,000, AI readings 60. Over a limit: 429 with `Retry-After`. If Redis fails or
  takes over 1.5 s, each instance counts for itself, so the games keep working.
- **Deleted accounts stay deleted**: a deletion is marked first, sessions from before it are signed
  out in every browser, and a save or community join racing the deletion takes itself back.
- **Music apps**: data files are read in the browser; only artist names reach the server
  (`/api/discover/match`, 1,200 requests an hour per address), and only each artist's count is kept,
  in the browser. Spotify and YouTube sign-ins are read in the browser, never stored, and shown in
  their own panels with links back, as their developer terms ask: their data never feeds Your Nexus,
  Friend paths, Around You, the games or AI search. Each app's mark is shown unaltered.
- **AI search** is capped per day, remembers readings, never logs a question, stores nothing on
  Google's side, and the Ask page says that questions it reads go to Google.
- **Security headers** on every response (no sniffing, no framing by other sites, no camera,
  microphone or location, strict referrers, HSTS); personal pages are kept out of search engines;
  changes to accounts must come from the site itself; sessions are signed, HTTP-only cookies.
- **MusicBrainz** is called only from the server, throttled to about one request a second and cached.

## 5. Known limits of the alpha

- Discover's catalog is a fixed sample: a missing credit doesn't mean two artists never met.
- Spotify's sign-in works for five people at most (development mode). Everyone else imports
  Spotify's data file, which Spotify takes up to 5 days to prepare (up to 30 for the whole history).
- Apple Music has no sign-in (MusicKit needs a paid Apple Developer membership), so it comes in
  by its data file; TIDAL, SoundCloud and Amazon Music come in as playlist files.
- A data file is the person's own copy of their data, read at their choice and used across Discover
  like any other listening. If the app ever went commercial, that reading deserves a legal review.
- Rolling Stone's 500 Greatest Albums is left out on purpose (copyright).
- On Gemini's free tier, Google may use the questions AI search reads to improve its products.
- No Content Security Policy yet: Google's sign-in script and the app's inline styles need one
  written with care.
- The browser tests stand in for every outside service, so nothing but `npm run test:live` meets the
  real ones; it can't sign in with a person's Google, Spotify or YouTube account, so do that by hand.

## 6. If something goes wrong

Vercel keeps every deployment: **Instant Rollback** in the project's Deployments tab returns to the
previous one in seconds. Redis data (leaderboards, accounts, communities) is unaffected by a rollback.
