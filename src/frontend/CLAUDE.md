# src/frontend/

The UI: Helen's design (see `docs/design/`) running on live API data. Browser-only; loaded by
`ClientApp.tsx` with `ssr: false`.

## Files at this level

- `ClientApp.tsx` — loads `App` with `next/dynamic` and `ssr: false`; used by `app/page.tsx`.
- `App.tsx` — routing state and navigation (`go()`, back/forward, first-visit setup), choosing
  the page, and the drawer, share and setup dialogs. The screens themselves are in `components/`.
- `explore-text.ts` — the sentences in Explore's "What connects them?" panel and graph status.
- `share.ts` — what the Share button shares from each page, the line naming it, and the link.
- `api.ts` — the only place that calls the server (`/api/...`), including `soundComparison` for
  song pairs. Memoises lookups per id for the page's lifetime, retries a retryable error
  (MusicBrainz busy) once after 1.5 s, and drops failures so "Try again" refetches.
- `useAsync.ts` — load data for a key; `loading` stays true until that key's result arrives.
- `routing.ts` — URL ↔ state. `/about`, `/about/manual`, `/compare/artists?artistA&artistB`,
  `/compare/songs?songA&songB`, optional `role` and `note`; invalid ids fall back to defaults.
- `graph.ts` — builds the connection web from details + collaborators; `graph-layout.ts`
  (Helen's) positions and routes it.
- `profile.ts` — About Me favourites as snapshots in localStorage (`song-nexus-profile`);
  validates stored and shared profiles.
- `setup.ts` — first-visit setup answers (`song-nexus-setup`: done, name, how you discover), merging
  them into the profile.
- `playlist.ts` — parses CSV/JSON/TXT exports; matches rows via MusicBrainz search.
- `resolve.ts` — `findRecording(title, artist)`: the MusicBrainz recording of a dataset song
  (earliest official release). Used by the song pickers and the similar-songs list.
- `tour.ts` — the walkthrough's 18 steps (page, what to light up, what to light instead on a phone,
  words) and its pure helpers: which page a step is on, where its bubble goes, what is kept
  (`song-nexus-tour` in sessionStorage for the step, `song-nexus-tour-seen` in localStorage), and
  `TOUR_EVENT`, which both top bars' Tour buttons send. `tour.css` styles it; the root layout loads it.
- `types.ts` — `EntityType` (`'artist' | 'song'`), `Selection` (what the details drawer shows),
  `Details` (an artist's or song's details) and `nameOf`.
- `model.ts` — display helpers: colours, born/formed labels, album-count text, artist cover
  (`artistCover`), the "First 6 of 18 studio albums" note, link names, role names.
- `genres.ts` — genres you can add in About Me, grouped by family (MusicBrainz genre names).
- `styles.css` → `product.css` → `integration.css` — global CSS, loaded in that order by
  `app/layout.tsx`. Helen's two files define the look; put new states in `integration.css`.
- `CLAUDE.md` — this guide.

## Folders

- `components/` — the screen components (see `components/CLAUDE.md`).
- `__tests__/` — unit and integration tests (see `__tests__/CLAUDE.md`).

## Conventions

- Adapt screens to what the API returns; don't fake missing data. Show loading and error
  states, with "Try again" for retryable errors.
- Navigation goes through `go()` in `App.tsx` (pushState/replaceState + state); back/forward
  are handled by `popstate`.
- React 19 hook lint rules apply: no synchronous `setState` in effect bodies and no ref writes
  during render. Derive state from keys (see `useAsync`, the graph's view state) instead.
- Keep Helen's class names and markup structure so her CSS keeps working.
- Search inputs debounce 300 ms and abort the previous request.

- `credits.ts` — merges MusicBrainz collaborators with Genius/Discogs and words what each source checked.
- `similar-web.ts` — layout and lines for the similarity map; `taste.ts` — playlists in links and storage, and the playlist map's layout. `web-navigation.ts` — the map camera.
- `similar-detail.ts` — Helen's zoom-dependent detail on the similarity map; `useSimilarDiscovery.ts` — artists added on zoom-in (`/api/similar?songs=0`).
- `connection-web.ts`, `web-detail.ts`, `useWebDiscovery.ts` — Helen's two-artist Comparison mode (credits, genre journey, neighborhood discovery).
