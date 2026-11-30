// What an account keeps in step across browsers: game results, hidden artists, your Top 5 and the
// connected services. The same checks read it from this browser and from the server. Safe to import
// from client components.
import { GAMES, GAMES_KEY, resultsIn, type GameResults } from "./game-info";
import { connectedIn, SERVICES_KEY, type Connected } from "./services";
import { artistsIn, HIDDEN_KEY, hiddenArtistsIn, MAX_HIDDEN, type Visit } from "./stored";

export const TOP_KEY = "song-nexus-top";
export const MAX_TOP = 5;

/** Your Top 5: the artists you'd name first, in order. */
export const topIn = (raw: string | null) => artistsIn(raw, MAX_TOP);

export type Synced = { games: GameResults; hidden: Visit[]; top: Visit[]; services: Connected[] };

/** Everything synced, read with `read` (this browser's storage, say). */
export function syncedFrom(read: (key: string) => string | null): Synced {
  return {
    games: resultsIn(read(GAMES_KEY)),
    hidden: hiddenArtistsIn(read(HIDDEN_KEY)),
    top: topIn(read(TOP_KEY)),
    services: connectedIn(read(SERVICES_KEY)),
  };
}

/** Synced data sent as JSON, checked the same way. */
export function syncedIn(value: unknown): Synced {
  const body = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const json = (part: unknown) => (part === undefined ? null : JSON.stringify(part));
  return {
    games: resultsIn(json(body.games)),
    hidden: hiddenArtistsIn(json(body.hidden)),
    top: topIn(json(body.top)),
    services: connectedIn(json(body.services)),
  };
}

/** This browser's data with the account's: every result and hidden artist from either, this Top 5 if set. */
export function mergeSynced(local: Synced, saved: Synced): Synced {
  const games = {} as GameResults;
  for (const game of GAMES) {
    games[game] = { ...saved.games[game] };
    for (const [day, result] of Object.entries(local.games[game]))
      games[game][day] = { ...result, submitted: result.submitted || saved.games[game][day]?.submitted === true };
  }
  return {
    games,
    hidden: artistsIn(JSON.stringify([...local.hidden, ...saved.hidden]), MAX_HIDDEN),
    top: local.top.length ? local.top : saved.top,
    services: connectedIn(JSON.stringify([...local.services, ...saved.services])),
  };
}

/** Writes synced data into this browser with `write`, a key at a time. */
export function writeSynced(synced: Synced, write: (key: string, value: unknown) => void) {
  write(GAMES_KEY, synced.games);
  write(HIDDEN_KEY, synced.hidden);
  write(TOP_KEY, synced.top);
  write(SERVICES_KEY, synced.services);
}

export const sameSynced = (a: Synced, b: Synced) => JSON.stringify(a) === JSON.stringify(b);

/** Whose data this browser holds: the opaque ID of the account it last synced with. */
export const OWNER_KEY = "song-nexus-owner";

export function ownerIn(raw: string | null): string | null {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    return typeof value === "string" && /^[\w-]{8,64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** A mark of what this browser and its account last held in common; "" while they never have. */
export const IN_STEP_KEY = "song-nexus-in-step";

/** A short mark of synced data, the same for the same data. Only ever compared with marks made here. */
export function markOf(synced: Synced): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b1;
  for (const character of JSON.stringify(synced)) {
    const code = character.codePointAt(0)!;
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x5bd1e995) ^ (b >>> 13);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

export function inStepIn(raw: string | null): string | null {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** Marks that this browser and its account hold the same. */
export const keepInStep = (synced: Synced, write: (key: string, value: unknown) => void) => write(IN_STEP_KEY, markOf(synced));

/**
 * What a browser should hold once signed in. Data from before any sign-in (no owner) joins the
 * account. Data it already synced with an account gives way to the account's: with the same
 * account, so a removal made in another browser stays removed; with another account (a shared
 * computer), so one person's data never lands in someone else's account. Changes made here that
 * never reached the account (the page closed before they were saved; `inStep` is what the two last
 * had in common) are kept: alone when the account hasn't changed since, with the account's when it
 * has. When storage holds nothing for the account (`saved` null), what this browser synced with it
 * is kept, and the next save puts it back.
 */
export function adopt(
  local: Synced,
  saved: Synced | null,
  localOwner: string | null,
  owner: string,
  inStep: string | null = null,
): Synced {
  if (localOwner === null) return mergeSynced(local, saved ?? syncedIn({}));
  if (saved === null) return localOwner === owner ? local : syncedIn({});
  if (localOwner !== owner || inStep === null || markOf(local) === inStep) return saved;
  return markOf(saved) === inStep ? local : mergeSynced(local, saved);
}

/** Takes an account's data out of this browser, as signing out does. */
export function clearSynced(write: (key: string, value: unknown) => void) {
  for (const key of [GAMES_KEY, HIDDEN_KEY, TOP_KEY, SERVICES_KEY, OWNER_KEY, IN_STEP_KEY]) write(key, null);
}

/**
 * Brings this browser in step with an account, on sign-in or arrival (see `adopt`), and marks whose
 * data it now holds. Gives back what it holds.
 */
export function takeOver(
  owner: string,
  saved: Synced | null,
  read: (key: string) => string | null,
  write: (key: string, value: unknown) => void,
): Synced {
  const local = syncedFrom(read);
  const localOwner = ownerIn(read(OWNER_KEY));
  const inStep = inStepIn(read(IN_STEP_KEY));
  const next = adopt(local, saved, localOwner, owner, inStep);
  if (!sameSynced(next, local)) writeSynced(next, write);
  if (localOwner !== owner) write(OWNER_KEY, owner);
  // In step when they hold the same; a new owner's isn't yet, until a save says so.
  const mark = saved !== null && sameSynced(next, saved) ? markOf(saved) : localOwner === owner ? inStep : "";
  if (mark !== inStep) write(IN_STEP_KEY, mark);
  return next;
}
