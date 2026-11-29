// Accounts as stored: the person Google named and their synced data, under their Google ID. Kept a
// year from the last change; deleting an account removes everything. Server only.
import { syncedIn, type Synced } from "./account-data";
import { SESSION_DAYS, type Person, type Session } from "./auth";
import { leaveAll } from "./communities";
import type { Store } from "./store";

const TTL = 400 * 86_400;
/** Synced data bigger than this is refused: no one's games and artists need more. */
export const MAX_SYNCED = 200_000;

type Account = { person: Person; synced: Synced; created: number };

const keyOf = (sub: string) => `account:${sub}`;
/**
 * When an account was deleted. Kept as long as a session lasts, since by then every session that
 * started before the deletion has ended.
 */
const deletedKey = (sub: string) => `account-deleted:${sub}`;

export async function readAccount(store: Store, sub: string): Promise<Account | null> {
  const raw = await store.get(keyOf(sub));
  if (!raw) return null;
  const account = JSON.parse(raw) as Account;
  return { ...account, synced: syncedIn(account.synced) };
}

/**
 * Whether this session started before its account was deleted: then it is over, wherever it is
 * still open. Only a deletion counts, never a missing account, so a storage miss (another server's
 * memory, a lagging copy) can't sign anyone out. A sign-in after the deletion starts afresh.
 */
export async function outlived(store: Store, session: Session): Promise<boolean> {
  const deleted = await store.get(deletedKey(session.person.sub));
  return deleted !== null && session.started <= Number(deleted);
}

/** Saves who signed in, keeping their data; a first sign-in starts with nothing synced. */
export async function signedIn(store: Store, person: Person, now = Date.now()): Promise<Account> {
  const known = await readAccount(store, person.sub);
  const account = { person, synced: known?.synced ?? syncedIn({}), created: known?.created ?? now };
  await store.set(keyOf(person.sub), JSON.stringify(account), TTL);
  return account;
}

/**
 * Saves synced data for this session's account, making it again if storage lost it; null when the
 * session outlived its account. A deletion that lands while this is saving marked the account first,
 * so the check after writing sees it and takes the write back.
 */
export async function saveSynced(store: Store, session: Session, synced: Synced, now = Date.now()): Promise<Synced | null> {
  if (await outlived(store, session)) return null;
  const { person } = session;
  const account = await readAccount(store, person.sub);
  await store.set(keyOf(person.sub), JSON.stringify({ person, synced, created: account?.created ?? now }), TTL);
  if (!(await outlived(store, session))) return synced;
  await store.del(keyOf(person.sub));
  return null;
}

/**
 * Deletes an account, everything synced to it and its communities. Marked deleted first, so a save
 * or a join already under way sees it and undoes itself.
 */
export async function deleteAccount(store: Store, sub: string, now = Date.now()) {
  await store.set(deletedKey(sub), String(now), SESSION_DAYS * 86_400);
  await store.del(keyOf(sub));
  await leaveAll(store, sub);
}
