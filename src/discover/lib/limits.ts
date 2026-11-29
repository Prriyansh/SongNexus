// Per-visitor limits on what writes or costs something, an hour at a time, so one visitor can't flood
// a leaderboard, sign in endlessly, or use up a free daily quota. Where a route knows who is asking (a
// signed-in account, a game's player), that person has their own limit; every request also counts
// toward its network address, with room for a campus or dorm behind a few shared addresses. Counted
// in shared storage, or per server instance without it, or while storage is down. Server only.
import { store, type Store } from "./store";

export type Limit = {
  name: string;
  seconds: number;
  /** For each network address, however many people share it. */
  perAddress: number;
  /** For each person, where the route knows who is asking. */
  perPerson?: number;
};

const HOUR = 3600;
export const LIMITS = {
  /** Connect steps and quiz answers. */
  play: { name: "play", seconds: HOUR, perAddress: 6000 },
  score: { name: "score", seconds: HOUR, perAddress: 600, perPerson: 30 },
  signIn: { name: "sign-in", seconds: HOUR, perAddress: 300 },
  sync: { name: "sync", seconds: HOUR, perAddress: 6000, perPerson: 600 },
  community: { name: "community", seconds: HOUR, perAddress: 600, perPerson: 30 },
  /** Calls to ListenBrainz, Last.fm or Deezer. */
  listening: { name: "listening", seconds: HOUR, perAddress: 600 },
  /** Finding an import's or a sign-in's artists in the catalog. */
  match: { name: "match", seconds: HOUR, perAddress: 1200 },
  /** Friend paths and Your Nexus: path searches over the whole graph. */
  nexus: { name: "nexus", seconds: HOUR, perAddress: 3000 },
  /** Questions read by AI, inside the day's overall limit. */
  ai: { name: "ai", seconds: HOUR, perAddress: 60 },
} satisfies Record<string, Limit>;

/**
 * The network an address belongs to: an IPv4 address itself, and for IPv6 its /64, since one
 * household or phone holds a whole /64 and could take a new address for every request.
 */
export function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped) return mapped[1];
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/**
 * Who is asking: the network of the address Vercel forwarded, or "unknown". Vercel replaces any
 * X-Forwarded-For a client sends; the last entry is the one the nearest proxy saw, so it's used.
 */
export function visitorOf(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || headers.get("x-real-ip")?.trim();
  return forwarded && /^[0-9a-f.:]{2,45}$/i.test(forwarded) ? networkOf(forwarded) : "unknown";
}

const counts = new Map<string, number>();
/** Per-instance counts are dropped wholesale past this many, which only ever forgives. */
const MAX_COUNTS = 10_000;
/** How long to wait for shared storage before counting here instead. */
export const STORAGE_WAIT_MS = 1500;

function countHere(key: string): number {
  if (counts.size >= MAX_COUNTS) counts.clear();
  const count = (counts.get(key) ?? 0) + 1;
  counts.set(key, count);
  return count;
}

/** Waits for `work`, giving up after `ms`. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * Counts one more under `key`. A limit never stops the app working: when storage is down, over its
 * quota or slow, this instance counts instead.
 */
async function count(key: string, seconds: number, kept: Store | null): Promise<number> {
  if (!kept) return countHere(key);
  try {
    return await within(kept.increment(key, seconds), STORAGE_WAIT_MS);
  } catch (error) {
    console.error(`[limits] shared counts unavailable, counting here: ${error instanceof Error ? error.message : String(error)}`);
    return countHere(key);
  }
}

/** Counts one more for this visitor (and person, if known); true while both are within the limit. */
export async function withinLimit(
  visitor: string,
  limit: Limit,
  kept: Store | null = store(),
  now = Date.now(),
  person?: string,
): Promise<boolean> {
  const window = Math.floor(now / (limit.seconds * 1000));
  if ((await count(`limit:${limit.name}:${visitor}:${window}`, limit.seconds, kept)) > limit.perAddress) return false;
  if (person === undefined || limit.perPerson === undefined) return true;
  return (await count(`limit:${limit.name}:person:${person}:${window}`, limit.seconds, kept)) <= limit.perPerson;
}

/** The 429 to send a visitor over a limit, or null to go ahead. */
export async function tooMany(
  request: Request,
  limit: Limit,
  kept: Store | null = store(),
  now = Date.now(),
  person?: string,
): Promise<Response | null> {
  if (await withinLimit(visitorOf(request.headers), limit, kept, now, person)) return null;
  const windowEnds = (Math.floor(now / (limit.seconds * 1000)) + 1) * limit.seconds * 1000;
  return Response.json(
    { error: "That’s a lot of tries for one hour. Try again a little later." },
    { status: 429, headers: { "Retry-After": String(Math.ceil((windowEnds - now) / 1000)), "Cache-Control": "no-store" } },
  );
}

/** Forgets per-instance counts. For tests. */
export const forgetCounts = () => counts.clear();
