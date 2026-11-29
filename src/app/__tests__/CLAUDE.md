# src/app/__tests__/

Tests for the Next.js wiring. Run with `npm test` from the repository root.

## Files at this level

- `routes.test.ts` — checks the rewrites in `next.config.ts`: `/about`, `/about/manual` and
  `/compare/(artists|songs)` load the app page, `/prototype` serves the old HTML, and `/` is
  not rewritten.
- `layout.test.tsx` — the root layout keeps `suppressHydrationWarning` on `<body>` (extensions
  inject attributes there before React loads), and puts the walkthrough beside `#root`.
- `sound-route.test.ts` — `/api/sound` and `/api/sound/search`: input validation, caching and
  the development hint.
- `api-config.test.ts` — the collaborators route allows enough time (`maxDuration`) for a cold scan.
- `api-contract.test.ts` — every other route's promises with its library replaced: statuses and
  bodies for good input, bad input, a busy source and a crash; caching; logging; rooms end to end
  on a memory store.
- `page.test.tsx` — `/` sends only the loading placeholder; the app itself needs the browser.
- `respond.test.ts` — the shared route wrapper lets Next's own signals (a route found dynamic while
  prerendering, `notFound`) through instead of answering 500.
- `CLAUDE.md` — this guide.

Discover's pages and API routes are tested in `src/discover/__tests__/`.

What the routes call is tested in `src/lib/__tests__/`. Routes answer through `src/app/api/respond.ts`.
