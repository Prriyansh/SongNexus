// Addresses that carry a whole view, so any of them can be shared. Used by server and client code.
import type { PathOrder } from "./paths";
import { isDefaultCategories, type ArtistRef, type Category } from "./types";

export type SixDegreesState = {
  from: ArtistRef | null;
  to: ArtistRef | null;
  categories: Category[];
  order: PathOrder;
  avoid: ArtistRef[];
};

type Ends = { from: ArtistRef | null; to: ArtistRef | null };

export function sixDegreesHref(state: Ends & Partial<SixDegreesState>): string {
  const { from, to, categories = [], order = "shortest", avoid = [] } = state;
  const params = new URLSearchParams();
  if (from) params.set("from", from.id);
  if (to) params.set("to", to.id);
  if (categories.length && !isDefaultCategories(categories))
    params.set("via", categories.join(","));
  if (order !== "shortest") params.set("order", order);
  if (avoid.length) params.set("avoid", avoid.map((a) => a.id).join(","));
  const query = params.toString();
  return query ? `/discover/six-degrees?${query}` : "/discover/six-degrees";
}

export const storyHref = (n: number) => `/discover/stories?story=${n}`;

export const FRIEND_PATHS_HREF = "/discover/friends";

/** Friend paths compare this many artists from each side. */
export const FRIEND_SIDE = 5;

/**
 * A sample friend's link for demos: Sam's top artists, the same as the playlist in Friends' demo room
 * (Kendrick Lamar, SZA, The Weeknd, Frank Ocean, Tyler, The Creator). Made up, and said to be.
 */
export const DEMO_FRIEND_NAME = "Sam";
export const DEMO_FRIEND_ARTISTS = [
  "381086ea-f511-4aba-bdf9-71c753dc5077",
  "272989c8-5535-492d-a25c-9f58803e027f",
  "c8b03190-306c-4120-bb0b-6f2ebfc06ea9",
  "e520459c-dff4-491d-a6e4-c97be35e0044",
  "f6beac20-5dfe-4d1f-ae02-0b0a740aafd6",
];

/** A link carrying someone's top artists, and the name they give if any. */
export function friendHref(ids: string[], name: string): string {
  const params = new URLSearchParams({ with: ids.join(",") });
  if (name.trim()) params.set("name", name.trim());
  return `${FRIEND_PATHS_HREF}?${params}`;
}

/**
 * Where the sidebars' Friends link goes for now (the class presentation): Sam's sample Friend paths.
 * The playlist rooms are still at /friends, and the tour still opens them.
 */
export const FRIENDS_LINK_HREF = friendHref(DEMO_FRIEND_ARTISTS, DEMO_FRIEND_NAME);

/** `opened` are the artists whose connections were opened after the starting one, in order. */
export function connectionsHref(
  artist: string,
  categories: readonly Category[],
  opened: readonly string[] = [],
): string {
  const params = new URLSearchParams({ artist });
  if (!isDefaultCategories(categories)) params.set("via", categories.join(","));
  if (opened.length) params.set("open", opened.join(","));
  return `/discover/connections?${params}`;
}
