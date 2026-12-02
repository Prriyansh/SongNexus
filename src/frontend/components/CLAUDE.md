# src/frontend/components/

React components for Helen's screens. Markup and class names follow her design; styles are in
`../styles.css`, `../product.css` and `../integration.css`.

## Files at this level

- `AppFrame.tsx` — the sidebar (one entry per page, plus Discover's links), the top bar (with the
  Tour button) and the footer crediting every data source. The sidebar's links scroll between its logo
  and its foot, with no scrollbar (`../integration.css`, for Discover's sidebar too).
- `Tour.tsx` — the walkthrough (steps in `../tour.ts`). Rendered once by `app/layout.tsx`, beside
  `#root`, which it makes inert while it runs. It dims the page, lights each step's part (clicking it
  moves on, as Next does) with a bubble beside it, and follows it as the page moves. It moves between
  the app's pages without a reload (pushState and a popstate the app already handles) and to Discover
  with one, carrying on from sessionStorage. It opens by itself once on a first visit to `/`, `/about`
  or `/discover` (in the app, after first-visit setup, which starts it), and from either Tour button.
  ✕, Esc and "Not now" close it; arrow keys move.
- `Explore.tsx` — the Explore page: pickers, selected cards, song analysis or artist facts,
  `ComparisonDetails`, the graph and "What connects them?" (wording in `../explore-text.ts`).
  Song pickers search the sound dataset first and open the MusicBrainz version of the pick.
- `DetailDrawer.tsx` — the side drawer for an artist, a song or a saved album.
- `ShareModal.tsx` — the Share dialog; what it shares comes from `../share.ts`. Falls back to
  `execCommand('copy')` where the Clipboard API is refused.
- `MiniArtist.tsx`, `LoadError.tsx` — a small artist row; a failed lookup with "Try again".
- `AboutMe.tsx` — About Me overview and the "Add to your music taste" screen (MusicBrainz
  search; albums come from the picked artist's studio discography; genres from `../genres.ts`).
  Exports `useTaste`, which the details drawer reuses to add and remove favourites.
- `ComparisonDetails.tsx` — the MusicBrainz side-by-side table. For artists it's the main
  table; for songs it's secondary ("07 More about these songs", after `SongAnalysis`): artist,
  release, album, length, genres, rating, links, shared genres and mutual collaborators.
- `ConnectionGraph.tsx` — interactive graph (select, hover, zoom, pan, "Show more"). The parent
  keys it by comparison, so a new pair gets a fresh view; zoom/pan reset when the graph changes.
- `RadarChart.tsx` — a spider graph in plain SVG for two songs on several 0–1 measures (pink and
  purple, like the comparison's bars); used by `SongAnalysis` for the sound profile and lyric emotions.
- `SongAnalysis.tsx` — the main part of a two-song comparison: Ishita's sound and lyrics
  analysis from `/api/sound`. Sections 02–06: how alike (overall match, sound/lyric scores,
  reasons, shared credits), sound profile spider graph, structure table, lyrics (with a lyric emotions spider graph), and songs that sound
  alike (clicking one opens a comparison). One panel explains when the data is missing.
- `PlaylistUpload.tsx` — reads a local file, then matches rows one by one (first 50) through
  the search route, with progress and abort on close.
- `src/shared/Modal.tsx` — the dialog and drawer component handles focus, Escape and scroll lock.
- `Artwork.tsx` — `AlbumCover` (Cover Art Archive art with a disc fallback); `ArtistAvatar` (the
  artist's first studio album cover, as in the earlier prototype, falling back to initials;
  MusicBrainz has no artist photos); `ArtistPicture` (an `ArtistAvatar` that looks up the
  artist's details to find that cover; each new artist costs a lookup, so keep it out of long lists).
- `CLAUDE.md` — this guide.

Components take data and callbacks as props; fetching happens through `../api.ts` (via
`useAsync` or event handlers), never with `fetch` directly.

- `ArtistInsightsPanel.tsx` — bio, awards, labels, audience and shared facts on a two-artist comparison.
- `TasteWeb.tsx` — the My playlist option and the Friends page.
- `ConnectionWeb.tsx` — the Connection Web modes: Artist, Song, My playlist, and Helen's Comparison (`ComparisonWeb.tsx` on `ComparisonWebCanvas.tsx`).
- `TasteSetup.tsx` — first-visit questions on About Me (genres, artists, songs, how you discover, name), shown once on a first visit.
