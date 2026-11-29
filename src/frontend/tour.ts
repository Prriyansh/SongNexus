// The walkthrough: its steps across both halves of the app, where each one happens, and the small
// pure helpers the Tour component uses (which page a step is on, where its bubble goes, what is
// remembered). Runs in the browser; storage access is guarded so it never throws.

export type TourStep = {
  /** The page the step is on; without one, it shows wherever the tour is. */
  path?: string;
  /** What to light up (a CSS selector); without one, the bubble sits in the middle. */
  target?: string;
  /** What to light up instead when the target is off the screen: the way to it. */
  fallback?: string;
  title: string;
  body: string;
};

/** On a phone the sidebar is tucked away behind this button. */
const MENU = '.mobile-menu';

/** About two minutes at a few seconds a step. Selectors are checked against the pages in tests. */
export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Song Nexus',
    body: 'A two-minute tour of everything here. Song Nexus shows how artists and songs connect, from credits in MusicBrainz and other open sources. Use Next or the arrow keys, and close it any time with ✕ or Esc.',
  },
  {
    path: '/about',
    target: '.taste-actions',
    title: 'About Me',
    body: 'Add your favourite artists, albums, songs and genres, or upload a playlist. The rest of the app puts what you like first.',
  },
  {
    path: '/compare/artists',
    target: '.compare-switch',
    title: 'Explore',
    body: 'Compare two artists or two songs. Switch between them here.',
  },
  {
    path: '/compare/artists',
    target: '.selection-panel',
    title: 'Pick any two',
    body: 'Search MusicBrainz for each side. Artist pairs get facts, awards and audiences side by side; song pairs get a sound and lyrics analysis.',
  },
  {
    path: '/compare/artists',
    target: '.graph-panel',
    title: 'How they’re connected',
    body: 'Shared collaborators, credits and genres, drawn as a graph. Select a person to see the songs that connect them.',
  },
  {
    path: '/connections',
    target: '.web-mode',
    title: 'Connection Web',
    body: 'A map of similar music around one artist, one song, your playlist, or two artists at once. Choose where to start here.',
  },
  {
    path: '/connections',
    target: '.web-map',
    title: 'Find your way around',
    body: 'The closer to the centre, the more alike. Drag to move, zoom in to find more, and select anything to see why it’s there.',
  },
  {
    path: '/friends',
    target: '.web-workspace',
    title: 'Friends',
    body: 'Compare your playlist with a friend’s: share a short code or a link, and see where your music meets.',
  },
  {
    path: '/friends',
    target: '.top-share',
    title: 'Share anything',
    body: 'Every view lives in its address. Share gives you a link that opens exactly what you see.',
  },
  {
    path: '/discover',
    target: '.dx-hero .dx-search',
    title: 'Discover',
    body: 'The people behind the music. Search the catalog for any artist, song, label or genre, all linked by real credits.',
  },
  {
    path: '/discover',
    target: '.dx-today',
    title: 'Today’s story',
    body: 'A story found in the credits each day, the same for everyone: a shared producer, a session musician, a sample.',
  },
  {
    path: '/discover',
    target: '.sidebar a[aria-label="Six Degrees"]',
    fallback: MENU,
    title: 'Six Degrees',
    body: 'The chain of people between any two artists. Collaborators, just below, opens one artist’s web of who they worked with.',
  },
  {
    path: '/discover',
    target: '.sidebar a[aria-label="Ask"]',
    fallback: MENU,
    title: 'Ask',
    body: 'Ask in plain words, like how two artists are connected or who played on a song. Answers come from the credits.',
  },
  {
    path: '/discover',
    target: '.sidebar a[aria-label="Games"]',
    fallback: MENU,
    title: 'Games',
    body: 'Three daily games, the same for everyone: Connect, Credit check and The missing link, with streaks and a leaderboard.',
  },
  {
    path: '/discover',
    target: '.sidebar a[aria-label="Library"]',
    fallback: MENU,
    title: 'Library',
    body: 'Bring your listening from Spotify, YouTube Music, Apple Music, Last.fm and more, see how the artists you play hang together, then the paths to a friend’s.',
  },
  {
    path: '/discover',
    target: '.sidebar a[aria-label="Around You"]',
    fallback: MENU,
    title: 'Around You',
    body: 'Campus and country charts, made from the artists members choose to share.',
  },
  {
    path: '/discover',
    target: '.sidebar a[aria-label="You"]',
    fallback: MENU,
    title: 'You',
    body: 'Sign in with Google to keep your games, Top 5 and hidden artists on every device, or keep it all in this browser.',
  },
  {
    path: '/discover',
    target: '.tour-button',
    title: 'That’s the tour',
    body: 'Take it again any time from here. Enjoy finding the connections.',
  },
];

/** Starts the tour from anywhere: a click on a Tour button sends it. */
export const TOUR_EVENT = 'song-nexus:tour';
/** Where the tour is, for this tab: it carries on across page loads. */
export const TOUR_STEP_KEY = 'song-nexus-tour';
/** Set once the tour has opened by itself, so it only does that once. */
export const TOUR_SEEN_KEY = 'song-nexus-tour-seen';

/** The home pages, where the tour opens by itself on a first visit. */
const HOMES = new Set(['/', '/about', '/discover']);
export const isHome = (pathname: string) => HOMES.has(pathname.replace(/\/+$/, '') || '/');

/** Whether a page is the one a step is on. The app's home is About Me. */
export function isOn(step: TourStep, pathname: string): boolean {
  if (!step.path) return true;
  const here = pathname.replace(/\/+$/, '') || '/';
  return here === step.path || (step.path === '/about' && here === '/');
}

/** Discover is its own set of pages; the rest is the app, which moves between its pages without loading. */
export const sideOf = (pathname: string) => (pathname === '/discover' || pathname.startsWith('/discover/') ? 'discover' : 'app');

const tryStorage = <T>(read: () => T, fallback: T): T => {
  try {
    return read();
  } catch {
    return fallback;
  }
};

/** The step this tab's tour is on, or null when it isn't running. */
export function savedStep(): number | null {
  const raw = tryStorage(() => sessionStorage.getItem(TOUR_STEP_KEY), null);
  const step = Number(raw);
  return raw !== null && Number.isInteger(step) && step >= 0 && step < TOUR_STEPS.length ? step : null;
}

export function saveStep(step: number | null) {
  tryStorage(() => (step === null ? sessionStorage.removeItem(TOUR_STEP_KEY) : sessionStorage.setItem(TOUR_STEP_KEY, String(step))), undefined);
}

/** Whether the tour is running in this tab, so first-visit setup waits until it's over. */
export const tourRunning = () => savedStep() !== null;

export const tourSeen = () => tryStorage(() => localStorage.getItem(TOUR_SEEN_KEY) !== null, true);
export const markTourSeen = () => tryStorage(() => localStorage.setItem(TOUR_SEEN_KEY, '1'), undefined);

/** Opens the tour, unless it already opened once by itself. Used after first-visit setup. */
export function startTourOnce() {
  if (!tourSeen()) window.dispatchEvent(new Event(TOUR_EVENT));
}

export type Box = { top: number; left: number; width: number; height: number };
export type Placement = { top: number; left: number; side: 'below' | 'above' | 'right' | 'left' | 'inside' | 'center' };

const GAP = 14;
const MARGIN = 16;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

/**
 * Where a bubble of `size` goes beside `target` in a viewport: below if it fits, then above, right,
 * left, and otherwise inside the target's lower edge (a map filling the screen). Always on screen.
 * Without a target, in the middle.
 */
export function placeBubble(target: Box | null, size: { width: number; height: number }, viewport: { width: number; height: number }): Placement {
  const { width: w, height: h } = size;
  const { width: vw, height: vh } = viewport;
  const across = (left: number) => clamp(left, MARGIN, vw - w - MARGIN);
  const down = (top: number) => clamp(top, MARGIN, vh - h - MARGIN);
  if (!target) return { top: down((vh - h) / 2), left: across((vw - w) / 2), side: 'center' };
  const middleX = across(target.left + target.width / 2 - w / 2);
  const middleY = down(target.top + target.height / 2 - h / 2);
  const bottom = target.top + target.height;
  const right = target.left + target.width;
  if (bottom + GAP + h <= vh - MARGIN) return { top: bottom + GAP, left: middleX, side: 'below' };
  if (target.top - GAP - h >= MARGIN) return { top: target.top - GAP - h, left: middleX, side: 'above' };
  if (right + GAP + w <= vw - MARGIN) return { top: middleY, left: right + GAP, side: 'right' };
  if (target.left - GAP - w >= MARGIN) return { top: middleY, left: target.left - GAP - w, side: 'left' };
  return { top: down(Math.min(bottom, vh) - h - MARGIN), left: middleX, side: 'inside' };
}

/** The lit-up area: the target with room around it, kept within the viewport; null if none of it shows. */
export function spotlightOf(target: Box, viewport: { width: number; height: number }, pad = 8): Box | null {
  const top = Math.max(target.top - pad, 0);
  const left = Math.max(target.left - pad, 0);
  const bottom = Math.min(target.top + target.height + pad, viewport.height);
  const right = Math.min(target.left + target.width + pad, viewport.width);
  if (target.width === 0 || target.height === 0 || bottom - top <= pad || right - left <= pad) return null;
  return { top, left, width: right - left, height: bottom - top };
}
