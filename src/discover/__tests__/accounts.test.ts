// Accounts: synced data, accounts as stored, and the routes that sign in, save and delete.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteRoute, GET as accountRoute } from "@/app/api/discover/account/route";
import { PUT as dataRoute } from "@/app/api/discover/account/data/route";
import { DELETE as signOutRoute, POST as signInRoute } from "@/app/api/discover/account/session/route";
import {
  adopt,
  clearSynced,
  IN_STEP_KEY,
  inStepIn,
  keepInStep,
  markOf,
  mergeSynced,
  OWNER_KEY,
  ownerIn,
  sameSynced,
  syncedFrom,
  syncedIn,
  takeOver,
  topIn,
  TOP_KEY,
  writeSynced,
} from "../lib/account-data";
import { deleteAccount, MAX_SYNCED, outlived, readAccount, saveSynced, signedIn } from "../lib/accounts";
import { forgetKeys, ownerOf, SESSION_COOKIE, sessionValue, type Session } from "../lib/auth";
import { join, memberships } from "../lib/communities";
import { GAMES_KEY } from "../lib/game-info";
import { SERVICES_KEY } from "../lib/services";
import { HIDDEN_KEY } from "../lib/stored";
import { memoryStore, store, type Store } from "../lib/store";
import { CLIENT_ID, googleToken, keyServer } from "./token";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const artist = (n: number) => ({ id: id(n), name: `Artist ${n}`, note: "", photo: null });
const result = (score: number, submitted = false) => ({ score, gaveUp: false, submitted, answers: [] });
const SECRET = "s".repeat(32);
const ADA = { sub: "1234567890", name: "Ada Lovelace", picture: null, domain: "wisc.edu" };

describe("synced data", () => {
  it("is read from a browser's storage and from JSON with the same checks", () => {
    const stored: Record<string, string> = {
      [GAMES_KEY]: JSON.stringify({ connect: { "20785": result(3) } }),
      [HIDDEN_KEY]: JSON.stringify([artist(1), "bad"]),
      [TOP_KEY]: JSON.stringify([1, 2, 3, 4, 5, 6].map(artist)),
      [SERVICES_KEY]: JSON.stringify([{ service: "listenbrainz", user: "rob" }]),
    };
    const synced = syncedFrom((key) => stored[key] ?? null);
    expect(synced.games.connect["20785"].score).toBe(3);
    expect(synced.hidden).toEqual([artist(1)]);
    expect(synced.top).toHaveLength(5);
    expect(syncedIn(JSON.parse(JSON.stringify(synced)))).toEqual(synced);
    expect(syncedIn(null)).toEqual(syncedIn({}));
    expect(topIn(null)).toEqual([]);
  });

  it("knows whose data a browser holds", () => {
    expect(ownerIn(JSON.stringify("abcdefgh12"))).toBe("abcdefgh12");
    for (const bad of [null, "{x", JSON.stringify("short"), JSON.stringify(7), JSON.stringify("has spaces in it")]) expect(ownerIn(bad)).toBeNull();
  });

  it("merges data from before any sign-in, and otherwise takes the account's", () => {
    const local = syncedIn({ hidden: [artist(1)], top: [artist(5)] });
    const saved = syncedIn({ hidden: [artist(2)] });
    // Never synced: what this browser had joins the account.
    expect(adopt(local, saved, null, "me").hidden.map((a) => a.id)).toEqual([id(1), id(2)]);
    expect(adopt(local, null, null, "me").top).toEqual([artist(5)]);
    // Synced before (this account or another): the account's data wins, so removals stick and one
    // person's data never lands in someone else's account.
    expect(adopt(local, saved, "someone", "me")).toEqual(saved);
    expect(adopt(local, saved, "me", "me")).toEqual(saved);
    // Storage holds nothing for the account: this browser keeps what it synced with it, and the
    // next save puts it back, but never someone else's.
    expect(adopt(local, null, "me", "me")).toEqual(local);
    expect(adopt(local, null, "someone", "me")).toEqual(syncedIn({}));
  });

  it("keeps changes that never reached the account, with the account's own when it changed too", () => {
    const before = syncedIn({ top: [artist(1)] });
    const local = syncedIn({ top: [artist(2)], hidden: [artist(8)] });
    const elsewhere = syncedIn({ top: [artist(1)], hidden: [artist(9)] });
    const inStep = markOf(before);
    // Nothing unsaved here: the account's.
    expect(adopt(before, elsewhere, "me", "me", inStep)).toEqual(elsewhere);
    // Changed here only.
    expect(adopt(local, before, "me", "me", inStep)).toEqual(local);
    // Changed in both places, or never yet in step: everything from both.
    for (const mark of [inStep, ""]) {
      const both = adopt(local, elsewhere, "me", "me", mark);
      expect(both.hidden.map((a) => a.id)).toEqual([id(8), id(9)]);
      expect(both.top).toEqual([artist(2)]);
    }
    // Never someone else's.
    expect(adopt(local, before, "someone", "me", inStep)).toEqual(before);
  });

  it("marks what a browser and its account last held in common", () => {
    const stored: Record<string, string | null> = { [TOP_KEY]: JSON.stringify([artist(5)]) };
    const read = (key: string) => stored[key] ?? null;
    const write = (key: string, value: unknown) => void (stored[key] = value === null ? null : JSON.stringify(value));
    const mark = () => inStepIn(read(IN_STEP_KEY));
    // Joined from before signing in: not in step until a save says so.
    const held = takeOver("owner-one", syncedIn({}), read, write);
    expect(mark()).toBe("");
    keepInStep(held, write);
    expect(mark()).toBe(markOf(held));
    // A change the account hasn't had yet, found on the next page: kept, and still not in step.
    write(TOP_KEY, [artist(6)]);
    expect(takeOver("owner-one", held, read, write).top).toEqual([artist(6)]);
    expect(mark()).toBe(markOf(held));
    // Once the account has it, they are.
    const now = syncedFrom(read);
    takeOver("owner-one", now, read, write);
    expect(mark()).toBe(markOf(now));
    clearSynced(write);
    expect(mark()).toBeNull();
    expect([inStepIn("{broken"), inStepIn("7"), inStepIn(null)]).toEqual([null, null, null]);
    expect(markOf(now)).not.toBe(markOf(held));
    expect(markOf(now)).toBe(markOf(syncedIn(JSON.parse(JSON.stringify(now)))));
  });

  it("takes an account's data into a browser, marks whose it is, and clears it on sign-out", () => {
    const stored: Record<string, string | null> = { [TOP_KEY]: JSON.stringify([artist(5)]) };
    const read = (key: string) => stored[key] ?? null;
    const writes: string[] = [];
    const write = (key: string, value: unknown) => {
      writes.push(key);
      stored[key] = value === null ? null : JSON.stringify(value);
    };
    const saved = syncedIn({ hidden: [artist(2)] });
    expect(takeOver("owner-one", saved, read, write).top).toEqual([artist(5)]);
    expect(ownerIn(read(OWNER_KEY))).toBe("owner-one");
    writes.length = 0;
    // Already in step with this account: nothing to write.
    expect(takeOver("owner-one", takeOver("owner-one", saved, read, write), read, write)).toEqual(syncedFrom(read));
    const before = writes.length;
    takeOver("owner-one", syncedFrom(read), read, write);
    expect(writes.length).toBe(before);
    // Someone else signs in here: their account's data replaces it.
    expect(takeOver("owner-two", syncedIn({}), read, write).top).toEqual([]);
    expect(ownerIn(read(OWNER_KEY))).toBe("owner-two");
    clearSynced(write);
    expect([read(OWNER_KEY), read(TOP_KEY)]).toEqual([null, null]);
  });

  it("merges every result and hidden artist from both, and this browser's Top 5 when it has one", () => {
    const local = syncedIn({ games: { connect: { "1": result(3), "2": result(4) } }, hidden: [artist(1)], top: [artist(5)], services: [{ service: "deezer", user: "1" }] });
    const saved = syncedIn({ games: { connect: { "2": result(9, true), "3": result(2) } }, hidden: [artist(1), artist(2)], top: [artist(6)], services: [{ service: "deezer", user: "1" }, { service: "deezer", user: "2" }] });
    const merged = mergeSynced(local, saved);
    expect(merged.games.connect).toEqual({ "1": result(3), "2": result(4, true), "3": result(2) });
    expect(merged.hidden.map((a) => a.id)).toEqual([id(1), id(2)]);
    expect(merged.top).toEqual([artist(5)]);
    expect(merged.services).toHaveLength(2);
    expect(mergeSynced(syncedIn({}), saved).top).toEqual([artist(6)]);
    expect(sameSynced(merged, mergeSynced(local, saved))).toBe(true);
    expect(sameSynced(merged, local)).toBe(false);
    const written: Record<string, unknown> = {};
    writeSynced(merged, (key, value) => (written[key] = value));
    expect(Object.keys(written).sort()).toEqual([GAMES_KEY, HIDDEN_KEY, SERVICES_KEY, TOP_KEY].sort());
  });
});

describe("accounts as stored", () => {
  const session = (started: number): Session => ({ person: ADA, started });

  it("start empty, keep data across sign-ins, and go when deleted", async () => {
    const kept = memoryStore();
    expect(await readAccount(kept, ADA.sub)).toBeNull();
    const first = await signedIn(kept, ADA, 5);
    expect([first.created, first.synced.top]).toEqual([5, []]);
    await saveSynced(kept, session(5), syncedIn({ top: [artist(1)] }));
    const again = await signedIn(kept, { ...ADA, name: "Ada" }, 99);
    expect([again.created, again.person.name, again.synced.top]).toEqual([5, "Ada", [artist(1)]]);
    await join(kept, "country:SE", ADA.sub, [id(1)]);
    await deleteAccount(kept, ADA.sub, 100);
    expect([await readAccount(kept, ADA.sub), await memberships(kept, ADA.sub)]).toEqual([null, []]);
    // A browser still signed in elsewhere can't bring it back.
    expect(await outlived(kept, session(99))).toBe(true);
    expect(await saveSynced(kept, session(99), syncedIn({ top: [artist(1)] }))).toBeNull();
    expect(await readAccount(kept, ADA.sub)).toBeNull();
    // Signing in again afterwards starts afresh.
    expect(await outlived(kept, session(101))).toBe(false);
    expect(await saveSynced(kept, session(101), syncedIn({}), 101)).toEqual(syncedIn({}));
    expect((await readAccount(kept, ADA.sub))!.created).toBe(101);
  });

  it("make an account again when storage lost it, but never one deleted", async () => {
    const kept = memoryStore();
    // Nothing deleted, so a miss (another server's memory, say) is no reason to sign anyone out.
    expect(await outlived(kept, session(1))).toBe(false);
    expect(await saveSynced(kept, session(1), syncedIn({ top: [artist(2)] }), 7)).not.toBeNull();
    expect((await readAccount(kept, ADA.sub))!.synced.top).toEqual([artist(2)]);
  });

  it("take back a save that a deletion overtook", async () => {
    const kept = memoryStore();
    await signedIn(kept, ADA, 1);
    // The account is deleted just as the save writes.
    const racing: Store = {
      ...kept,
      set: async (key, value, ttl) => {
        await kept.set(key, value, ttl);
        if (key === `account:${ADA.sub}`) await deleteAccount(kept, ADA.sub, 50);
      },
    };
    expect(await saveSynced(racing, session(10), syncedIn({ top: [artist(1)] }))).toBeNull();
    expect(await readAccount(kept, ADA.sub)).toBeNull();
  });
});

describe("the account routes", () => {
  const ORIGIN = "http://song.nexus";
  const cookie = `${SESSION_COOKIE}=${sessionValue(ADA, SECRET)}`;
  const call = async (
    route: (r: Request) => Promise<Response>,
    { method = "GET", body, signedIn: withCookie = false, origin = ORIGIN }: { method?: string; body?: string; signedIn?: boolean; origin?: string | null } = {},
  ) => {
    const headers: Record<string, string> = {};
    if (origin) headers.origin = origin;
    if (withCookie) headers.cookie = cookie;
    const response = await route(new Request(`${ORIGIN}/api/discover/account`, { method, body, headers }));
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie") };
  };

  beforeEach(() => {
    forgetKeys();
    vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("SESSION_SECRET", SECRET);
    vi.stubGlobal("fetch", vi.fn(keyServer()));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await store()!.del(`account:${ADA.sub}`);
    await store()!.del(`account-deleted:${ADA.sub}`);
  });

  it("say when sign-in isn't set up, or storage isn't", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    expect((await call(accountRoute)).body).toEqual({ enabled: false, person: null, owner: null, synced: null });
    expect((await call(signInRoute, { method: "POST", body: "{}" })).status).toBe(503);
    vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect((await call(accountRoute)).status).toBe(503);
  });

  it("sign in with a Google token, set the session, and answer who is signed in", async () => {
    const anonymous = await call(accountRoute);
    expect([anonymous.body, anonymous.cookie]).toEqual([{ enabled: true, person: null, owner: null, synced: null }, null]);
    const signed = await call(signInRoute, { method: "POST", body: JSON.stringify({ credential: googleToken({ hd: "wisc.edu" }) }) });
    expect(signed.status).toBe(200);
    expect(signed.body.person).toEqual({ name: "Ada Lovelace", picture: "https://lh3.googleusercontent.com/a/photo", domain: "wisc.edu" });
    expect(signed.cookie).toContain(`${SESSION_COOKIE}=`);
    expect(signed.cookie).toContain("HttpOnly");
    const me = await call(accountRoute, { signedIn: true });
    expect(me.body.person.name).toBe("Ada Lovelace");
    expect(me.body.synced.top).toEqual([]);
    // An opaque ID for the account: the same for one person, not their Google ID.
    expect(me.body.owner).toBe(ownerOf(ADA.sub, SECRET));
    expect(signed.body.owner).toBe(me.body.owner);
    expect(me.body.owner).not.toContain(ADA.sub);
    expect(ownerOf(ADA.sub, "x".repeat(32))).not.toBe(me.body.owner);
    // Storage lost the account: still signed in, with nothing stored for the next save to replace.
    await store()!.del(`account:${ADA.sub}`);
    const missing = await call(accountRoute, { signedIn: true });
    expect([missing.body.person.name, missing.body.synced, missing.cookie]).toEqual(["Ada Lovelace", null, null]);
    // Deleted elsewhere: the session is signed out.
    await deleteAccount(store()!, ADA.sub);
    const stale = await call(accountRoute, { signedIn: true });
    expect([stale.body, stale.cookie]).toEqual([{ enabled: true, person: null, owner: null, synced: null }, expect.stringContaining("Max-Age=0")]);
  });

  it("refuse sign-ins Google didn't confirm, odd bodies, other sites, and Google being away", async () => {
    expect((await call(signInRoute, { method: "POST", body: JSON.stringify({ credential: googleToken({ aud: "x" }) }) })).status).toBe(401);
    expect((await call(signInRoute, { method: "POST", body: JSON.stringify({ credential: 5 }) })).status).toBe(400);
    expect((await call(signInRoute, { method: "POST", body: JSON.stringify({ credential: "x".repeat(5000) }) })).status).toBe(400);
    expect((await call(signInRoute, { method: "POST", body: "{}", origin: "https://evil.example" })).status).toBe(403);
    expect((await call(signInRoute, { method: "POST", body: "{}", origin: null })).status).toBe(403);
    forgetKeys();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect((await call(signInRoute, { method: "POST", body: JSON.stringify({ credential: googleToken() }) })).status).toBe(502);
  });

  it("sign out", async () => {
    const out = await call(signOutRoute, { method: "DELETE", signedIn: true });
    expect([out.status, out.cookie]).toEqual([200, expect.stringContaining("Max-Age=0")]);
    expect((await call(signOutRoute, { method: "DELETE", origin: "https://evil.example" })).status).toBe(403);
  });

  it("save synced data for whoever is signed in, checked and within a size", async () => {
    await signedIn(store()!, ADA);
    const synced = { top: [artist(1)], hidden: [], games: {}, services: [], extra: "dropped" };
    const saved = await call(dataRoute, { method: "PUT", body: JSON.stringify(synced), signedIn: true });
    expect(saved.status).toBe(200);
    expect(saved.body.synced.top).toEqual([artist(1)]);
    expect(saved.body.synced.extra).toBeUndefined();
    expect((await readAccount(store()!, ADA.sub))!.synced.top).toEqual([artist(1)]);
    expect((await call(dataRoute, { method: "PUT", body: "{}" })).status).toBe(401);
    expect((await call(dataRoute, { method: "PUT", body: "{oops", signedIn: true })).status).toBe(400);
    expect((await call(dataRoute, { method: "PUT", body: "x".repeat(MAX_SYNCED + 1), signedIn: true })).status).toBe(413);
    expect((await call(dataRoute, { method: "PUT", body: "{}", signedIn: true, origin: "https://evil.example" })).status).toBe(403);
    // Storage lost it: the save makes it again.
    await store()!.del(`account:${ADA.sub}`);
    expect((await call(dataRoute, { method: "PUT", body: JSON.stringify(synced), signedIn: true })).status).toBe(200);
    // A browser still signed in after the account was deleted can't bring it back.
    await deleteAccount(store()!, ADA.sub);
    const gone = await call(dataRoute, { method: "PUT", body: JSON.stringify(synced), signedIn: true });
    expect([gone.status, gone.cookie]).toEqual([401, expect.stringContaining("Max-Age=0")]);
    expect(await readAccount(store()!, ADA.sub)).toBeNull();
  });

  it("delete an account and everything synced to it", async () => {
    await signedIn(store()!, ADA);
    const gone = await call(deleteRoute, { method: "DELETE", signedIn: true });
    expect([gone.status, gone.body, gone.cookie]).toEqual([200, { deleted: true }, expect.stringContaining("Max-Age=0")]);
    expect(await readAccount(store()!, ADA.sub)).toBeNull();
    expect((await call(deleteRoute, { method: "DELETE" })).status).toBe(401);
    expect((await call(deleteRoute, { method: "DELETE", origin: null })).status).toBe(403);
  });
});
