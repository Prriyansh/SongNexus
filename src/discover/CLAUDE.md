# src/discover/

Discover: the people behind the music and how they connect. It is its own area at `/discover`, with
the app's sidebar. It imports nothing from `src/frontend` or `src/lib`. The app uses `components/SidebarLinks.tsx`
in its sidebar, `components/useSidebarPlace.ts` to keep how far the sidebar is scrolled from page to page, and
`components/FriendPathsShare.tsx` for the Friend paths button on Friends. Both sides use the dialog in
`src/shared/Modal.tsx`. `components/DiscoverShell.tsx` draws the same sidebar around Discover's pages (a test
compares them) and a top bar whose Tour button starts the app-wide walkthrough.

## Pages (in `src/app/discover/`)

| URL | What it shows |
| --- | --- |
| `/discover` | Home: search, today's story, For you, where you left off, and ways in by pair, artist, genre and label |
| `/discover/six-degrees` | The path between two artists (`from`, `to`, `via`, `order`, `avoid`) |
| `/discover/connections` | Collaborators: one artist's web of who they worked with (`artist`, `via`, `open`) |
| `/discover/stories` | Stories found in the credits, one at a time (`story`, counting from 1) |
| `/discover/ask` | A question in plain words, answered from the credits (`q`) |
| `/discover/games` | Today's three games, your streak and totals, and the archive |
| `/discover/games/[game]` | `connect`, `credits` or `link` for a day (`day`, `2026-11-28`; today without it) |
| `/discover/library` | Your music apps (`app`, `spotify` or another app's ID): Spotify, YouTube Music, Apple Music, Last.fm, ListenBrainz, Deezer and playlist files; your sources, everything together, and Your Nexus |
| `/discover/friends` | Friend paths results from a link (`with`, `name`). The sharing dialog opens from Friends and from the results page. |
| `/discover/around` | Around You: campus and country charts from members who share (`c`, `campus:wisc.edu` or `country:SE`) |
| `/discover/you` | Your account (sign in with Google), Top 5, hidden artists, and your data |
| `/discover/artist/[id]`, `/song/[id]`, `/label/[id]` | By MusicBrainz ID, so links work across the app |
| `/discover/genre/[id]` | By genre slug |

Every view is in its address, so any of them can be shared. The best-known artists, songs, labels and
genres are prerendered; the rest are made on their first visit and kept. `error.tsx` and
`not-found.tsx` keep the sidebar; an unknown ID is marked `noindex` (Next streams its first
visit, so that one answers 200, and 404 after).

API routes are in `src/app/api/discover/`: `search`, `neighborhood`, `reasons`, `for-you` (picks for
favourite artists and genres) and `today` (the day's story, the same for everyone until midnight UTC).
They answer from the catalog file, so they need no keys and call no other service. The games' routes are
in `games/`: `step` (one Connect step), `answer` (one quiz answer), `score` (a finished game onto the
day's leaderboard, the score worked out from its answers) and `board` (a day's leaderboard). Leaderboards
need Redis (`KV_REST_API_URL`/`TOKEN` or `UPSTASH_REDIS_REST_URL`/`TOKEN`) in production; without it
they answer 503 and the games still work. `listening` reads a service by public username (Last.fm
needs `LASTFM_API_KEY`), `match` (POST up to 100 names) finds an import's or a sign-in's artists in
the catalog, keeping nothing, and `nexus` answers how artists hang together (with `theirs`, the paths to a
friend's). `account` (who is signed in; DELETE deletes the account), `account/session` (POST signs in
with Google's ID token, DELETE signs out) and `account/data` (PUT saves synced data) need
`GOOGLE_CLIENT_ID`, `SESSION_SECRET` (32+ characters) and Redis; without them they answer 503 and
You keeps everything in the browser. `communities` shows any community's chart to anyone; joining
(POST, sharing up to 25 artists) and leaving (DELETE) need sign-in, and a campus only takes accounts
from its own Google Workspace domain.

## Files

- `data/catalog.json` — the catalog (written by `scripts/discover/export_catalog.py`; never edit by hand).
- `lib/catalog.ts` — reads and indexes it. `lib/graph.ts` — what connects two artists, and how strongly.
- `lib/paths.ts` — Six Degrees. `lib/playlist.ts` — a path as songs.
- `lib/stories.ts` — Stories: a shared producer, two steps apart, a session musician, label mates, a
  sample. Found once per server instance, the same every time; `storyOfDay` picks one a day.
- `lib/ask.ts` — Ask: reads a question into one of a fixed set (a path, a comparison, a song's
  credits, collaborators, samples, connections, a name) and answers it from the graph. The words only
  pick the question and the names; it never states anything the catalog doesn't hold, and says which
  artist or song each name was taken to be. `lib/question.ts` — telling a question from a name, the
  address that asks it, and the example questions (safe for the browser).
- `lib/ai-ask.ts` — AI search on Gemini's free tier: when the patterns can't read a question, a name
  isn't found or a search finds nothing, a free Gemini model reads it into one of Ask's questions
  (JSON schema output checked again here, worked examples in the instructions, temperature 0, least
  thinking, nothing stored on Google's side). It tries `gemini-3.5-flash-lite`, then
  `gemini-3.6-flash`, then `gemini-3.8-flash` (`GEMINI_MODELS` to change), moving on when one is over
  its free limit, unavailable or gives a bad reading, all within 12 s. The catalog still answers, and
  the page says the question was read by AI and sent to Google. Readings are remembered and capped
  per day (`AI_DAILY_LIMIT`, default 200). Needs `GEMINI_API_KEY`; without it Ask works as before.
  The question is never logged.
- `lib/limits.ts` — limits an hour at a time on Connect steps and answers, scores, sign-ins, saves,
  communities, listening, Your Nexus and AI readings: per person where a route knows who (the
  signed-in account, a game's player), and per network address (IPv6 by its /64) with room for a
  campus behind a few shared addresses. Over a limit a route answers 429 with `Retry-After`. When
  Redis is down or slow (1.5 s), each instance counts for itself, so a limit never breaks a route.
- `lib/for-you.ts` — For you: artists connected to the favourites saved in About Me (those connected
  to more of them first, each with the favourite and credit behind it), then the best-known artists
  of favourite genres. `lib/stored.ts` — what the browser keeps: About Me's favourites (read, never
  written), recently opened artists and hidden artists, all checked when read.
- `lib/games.ts` — the daily games, the same for everyone each day (a fixed shuffle seeded by the day):
  Connect (two well-known artists 3–4 steps apart), Credit check (five questions on who produced,
  is featured on or played on a song) and The missing link (three pairs with exactly one person who
  worked with both). Answers are checked on the server; the answer key never reaches the browser.
  `lib/game-info.ts` — names, rules and the results kept in this browser (safe for the browser).
  `lib/leaderboard.ts` — a day's board per game, lower scores first, ties by who finished first.
  `lib/store.ts` — Redis or memory storage (`SONG_NEXUS_MEMORY_STORE=1` allows memory in production,
  for browser tests and one-server demos only). `lib/days.ts` — day numbers (UTC) and launch day.
  `lib/random.ts` — the fixed shuffle.
- `lib/listening.ts` — top artists from ListenBrainz, Last.fm and Deezer, matched to the catalog by
  MusicBrainz ID or exact name. `lib/services.ts` — the services and the ones connected in this
  browser (safe for the browser). The username `demo-listener` (`DEMO_USER`) on ListenBrainz or
  Last.fm answers from made-up listening (`DEMO_HEARD`, every artist in the catalog) without asking
  the service; Library offers it in one click and labels its card as sample listening. `lib/links.ts`
  has Sam's sample Friend paths link (`DEMO_FRIEND_ARTISTS`), offered in the sharing dialog and marked
  as made up on the results page. `lib/nexus.ts` — which artists worked together, the people between
  them, and the shortest paths from one person's artists to another's.
- Library's music apps. `lib/music-apps.ts` — the apps, how each connects (a sign-in, a data file, a
  username), the steps to get each app's file, which sign-ins a site has (`SPOTIFY_CLIENT_ID`;
  `YOUTUBE_CONNECT=1` with `GOOGLE_CLIENT_ID`), and the imports kept in the browser.
  `lib/imports.ts` — reading data files: Spotify's account data, extended history, library and
  playlists; Google Takeout's watch history (JSON or web page, YouTube Music plays only); Apple
  Music's play history and library; any CSV, JSON or text with an artist; counted by artist, the 100
  most played kept. `lib/sample-imports.ts` — sample data files for demos (YouTube Music's
  Takeout watch history, made up, the same every time): `ImportDrop`'s "Use a sample … file" reads
  one like a chosen file and marks the import `SAMPLE_KIND`. `lib/zip.ts` — reading inside zips (and zips in zips) with the browser's
  DecompressionStream. `lib/spotify.ts` — Spotify's PKCE sign-in and its top artists, top songs and
  recent plays. `lib/youtube.ts` — YouTube likes that are music. `lib/brands.ts` — each app's mark
  (Simple Icons' copies of the official marks); Spotify's full logo is `public/brands/`.
- `lib/auth.ts` — checks Google's ID tokens against Google's published keys and keeps a signed,
  HTTP-only session cookie; changes must come from the site itself. Only Google's ID for the person,
  their name, photo and workplace domain are kept, never an email. `lib/accounts.ts` — accounts in
  storage. Deleting one marks when (for as long as a session lasts): sessions that started before are
  signed out everywhere, and a save or join already under way checks the mark after writing and takes
  itself back. An account storage simply lacks is made again by the next save, never signed out. `lib/account-data.ts` — what is synced (game results, hidden artists, Top 5, services) and
  how a browser's data merges with an account's, keeping changes that never reached it (`IN_STEP_KEY`
  marks what the two last had in common; safe for the browser).
- `lib/communities.ts` — Around You: memberships, charts (locked until 5 members share; only artists
  2+ members named), daily snapshots and the weekly recap. Deleting an account leaves every
  community. `lib/places.ts` — the countries to look around (safe for the browser).
  `lib/samples.ts` — sample communities for a demo (on unless `AROUND_YOU_SAMPLES=0`): made-up members of
  `campus:wisc.edu` and `country:US`, worked out the same on every request from weighted artist lists
  (now and a week ago, for the recap), never stored. Each view counts them in `samples` and the page
  says they are made up; real members are counted beside them. With no `c` in the address, the page
  opens on UW–Madison's sample chart (`firstSample`). Without storage, `GET communities`
  still answers, from a throwaway memory store (sample members only, `joinable: false`), so the page
  works on a deploy without Redis; joining and leaving still answer 503.
- `lib/collaborations.ts`, `lib/credits.ts` — who worked with whom, on what.
- `lib/search.ts` — names. `lib/match.ts` — marking what matched. `lib/browse.ts` — ways in.
- `lib/words.ts` — facts as sentences. `lib/metadata.ts` — titles, descriptions and link previews.
- `lib/layout.ts` — the web's layout, camera, names and arrow keys. `lib/images.ts` — photo sizes.
- `lib/links.ts`, `lib/query.ts` — writing and reading addresses.
- `lib/server.ts` — the graph, built once per server instance. `lib/types.ts` — what goes to the browser.
- `components/parts.tsx` — shared pieces; `useWeb.ts` (state and motion), `WebCanvas.tsx` (drawing) and
  `ConnectionExplorer.tsx` (the page around them) are the web. `StoryKeys.tsx` moves between stories
  (arrow keys, swipes). `TodayCard`, `ForYouShelf` and `RecentShelf` are the home page's personal
  parts, read in the browser (`useStored`); `RememberVisit` notes each artist page opened.
  `ConnectGame`, `QuizGame`, `Leaderboard` and `GameProgress` (badges and stats) are the games.
  `Library` and `FriendPaths` read the connected services and imports through `useListening`.
  `MusicApps` (the app cards and the app opened), `ImportDrop` (choosing or dropping files),
  `SpotifyPanel` and `YouTubePanel` (each sign-in and its own panel) and `BrandMark` are Library's
  music apps. `You` is the You
  page; `AccountSync` (in the shell when sign-in is set up) merges an account's data in and saves
  changes. `AroundYou` is the Around You page. `api.ts` — the
  browser's only calls.
- `discover.css` — every class starts with `dx-`. `__tests__/`.

## Tests

`npm test` runs everything in `__tests__/`: `graph`, `views`, `helpers` and `api` (logic and routes),
`properties` (rules checked on made-up catalogs, and paths against a plain search of every one),
`catalog` (the committed file), `pages` (a spread of every kind of page, rendered whole, with every
link on it followed), `components`, `shell` and `web` (controls, in jsdom), `sidebar` and
`sidebar-place` (how far it is scrolled).
`sparse-pages` renders pages from a made-up catalog with what the real one lacks (undated albums,
a photo without an author); `corners` and `corners-ui` cover the remaining small cases, so every
line and branch is tested. `stories` finds each kind of story in a made-up catalog built by name
(`world.ts`) and checks the real feed; `stories-page` and `stories-ui` cover the page and its keys.
`ai-ask` covers AI readings (the request sent, failures, cache, daily limit) with a stand-in client;
`ask-ai-page` the page with AI on. `ask` reads every form of question and answers each kind on a made-up catalog (and checks every
example question gets a real answer); `ask-page` renders each kind of answer; `ask-ui` covers asking
from the search box.
`for-you` covers the picks on made-up catalogs and the `for-you` and `today` routes; `home-ui` covers
what the browser keeps and the home page's personal parts. `games` covers making each day's games,
checking answers, results, storage and leaderboards; `games-routes`, `games-pages` and `games-ui`
cover the routes, the pages and playing. `music-imports` reads every
kind of data file and zip; `music-apps` covers the apps, the imports kept, Spotify's and YouTube's
reading and the `match` route; `music-ui` covers the page: choosing apps, importing, the imports
kept, everything together, and both sign-ins with their panels. `library`, `library-ui` and
`library-pages` cover listening,
Your Nexus and Friend paths. `auth` (with real signed tokens from `token.ts`), `accounts`,
`account-ui` and `account-pages` cover signing in, sessions, syncing and the You page. `communities`, `around-ui` and `around-pages`
cover Around You.
`dom.tsx`, `render.tsx`, `fixture.ts` and `world.ts` are helpers.

Beside them: `e2e/` (a real browser; see its guide) and `scripts/discover/test_export_catalog.py`
(`python -m unittest discover -s scripts/discover`; CI holds it at 100% coverage with
`scripts/discover/.coveragerc`).

## Rules

- Server files (`catalog`, `graph`, `server`, `search`, `words`) never reach the browser. A test follows
  every `"use client"` file's imports to check.
- Only facts a source provides. The catalog is a fixed sample: say "in this catalog", and never that
  two artists aren't connected, only that no connection was found here.
- "Collaborators" means everyone connected by a credit or a band (`WORKING_CATEGORIES`).
- Accessible: everything works with a keyboard, the web has a list with the same content, motion
  respects the viewer's setting, and text meets WCAG AA contrast.
- Sources and licenses: MusicBrainz (CC0; its genres CC BY-NC-SA 3.0), Discogs genres (CC0),
  Wikidata (CC0), ListenBrainz (CC0), Wikimedia Commons photos (CC0, CC BY, CC BY-SA or public domain;
  hot-linked, each credited on its artist's page, and left out when a license asks for a credit no
  one is named for), Cover Art Archive (hot-linked covers), Eurovision Song Contest Dataset (CC BY 4.0,
  without its lyrics). Billboard owns its charts, so only totals per artist are kept, for
  non-commercial use. Rolling Stone's list is left out: its ranks in a public repository would
  republish it.
- Music apps: a mark is each app's own, unaltered, on a white tile (Spotify allows its green mark
  only on black or white), never smaller than 22px. What a Spotify or YouTube sign-in returns stays
  in its own panel, credited and linked back, never stored, and never feeds Your Nexus, Friend
  paths, Around You, the games or AI search. Data files are the person's own copy of their data and
  are used like any other listening.
- Links into the rest of Song Nexus use `AppLink` (a full page load): that app reads the address
  when it starts.
