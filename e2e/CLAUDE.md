# e2e/

Browser tests of the whole app, against the production build. They have their own `package.json`, so the
app's dependencies don't change. `.github/workflows/discover.yml` runs them on pull requests.

```bash
npm run build                          # in the repository's root
cd e2e && npm ci
npx playwright install chromium        # once
npm test
npm run build:connected && npm run test:connected   # the site with every setting, its services stood in for
npm run test:live      # the deployed site (LIVE_URL=https://… for another)
```

`E2E_BROWSER=msedge npm test` uses a browser already on the machine instead. The test server keeps
leaderboards, accounts and Around You in memory (`SONG_NEXUS_MEMORY_STORE=1`); to reuse a server you
started yourself, start it with that set: `SONG_NEXUS_MEMORY_STORE=1 npx next start -H 127.0.0.1 -p 3100`.

## Files

- `playwright.config.mjs` — a desktop and a phone, and the server they test.
- `tests/page.mjs` — what every test starts from. Pictures are stand-ins, any other outside request
  fails the test, and so does any error in the console. It waits until a page is interactive.
- `tests/quality.spec.mjs` — every page, the newer ones too (and Library with an app opened): WCAG A and AA, width, titles and link
  previews, weight, not found, no scripts, photos that don't load.
- `tests/journeys.spec.mjs` — search, Six Degrees, Collaborators and the sidebar, as someone uses them.
- `tests/features.spec.mjs` — Stories, Ask, For you, the games (to the leaderboard), Library (a
  username, and importing a Spotify zip, a YouTube Music Takeout and an Apple Music CSV made in the
  test, then everything together), Friend paths, You and Around You as someone uses them; the health check, security headers, and personal
  pages kept out of search engines.
- `tests/explore.spec.mjs`, `connection-web.spec.mjs`, `about.spec.mjs`, `friends.spec.mjs` — the main
  app as someone uses it: comparisons, collaborators and the graph; the Connection Web's modes, mouse
  and wheel; About Me, genres, playlist files, the first-visit questions; Friends by code and link.
  `app-quality.spec.mjs` — every page of it: WCAG A and AA, and width. `app-data.mjs` answers its data
  routes with the unit tests' typed fixtures, so nothing reaches MusicBrainz. `zip.mjs` makes data files.
- `connected.config.mjs`, `connected/` — a site with every setting (`settings.mjs`, none a real key).
  `fake-services.mjs`, loaded into the server, answers Google's keys, Gemini, Redis, the sound service,
  ListenBrainz, Last.fm and Deezer, so the server's own code runs whole; a service with no stand-in
  fails the run. `login`, `around`, `music` (Spotify, YouTube, usernames), `services` (AI search, room
  codes, sound, safeguards), and `outage` (storage down, last and alone). `people.mjs` signs people in.
- `live.config.mjs`, `live/live.spec.mjs` — every feature on the deployed site with its real services,
  named as the team's list names it; what needs a setting the site lacks is skipped, naming it.
- `tests/tour.spec.mjs` — the walkthrough on a first visit, all the way through both halves of the
  app (every step lit, the menu standing in for the sidebar on a phone), the Tour button, Back, ✕
  and Esc. The app's own data routes are answered as busy, so nothing reaches the internet.

Every other test starts as a returning visitor, so the walkthrough doesn't open over it;
`test.use({ firstVisit: true })` is a first visit.

Files are `.mjs` so the app's type check, which has no browser packages, leaves them alone.
