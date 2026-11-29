// Per-visitor limits: who is asking, counting in storage or per instance, and every limited route
// answering 429 once a visitor is over.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUT as dataRoute } from "@/app/api/discover/account/data/route";
import { POST as signInRoute } from "@/app/api/discover/account/session/route";
import { DELETE as leaveRoute, POST as joinRoute } from "@/app/api/discover/communities/route";
import { POST as answerRoute } from "@/app/api/discover/games/answer/route";
import { POST as scoreRoute } from "@/app/api/discover/games/score/route";
import { POST as stepRoute } from "@/app/api/discover/games/step/route";
import { GET as listeningRoute } from "@/app/api/discover/listening/route";
import { POST as matchRoute } from "@/app/api/discover/match/route";
import { GET as nexusRoute } from "@/app/api/discover/nexus/route";
import { askWithAi, forgetReadings } from "../lib/ai-ask";
import { SESSION_COOKIE, sessionValue } from "../lib/auth";
import { forgetCounts, LIMITS, networkOf, STORAGE_WAIT_MS, tooMany, visitorOf, withinLimit, type Limit } from "../lib/limits";
import { graph } from "../lib/server";
import { memoryStore, store, type Store } from "../lib/store";

const IP = "198.51.100.23";
const HOUR = 3_600_000;
const PLAYER = "00000000-0000-4000-8000-000000000001";

afterEach(() => {
  forgetCounts();
  vi.unstubAllEnvs();
});

describe("who is asking", () => {
  it("is the address the nearest proxy saw, or the real IP, or unknown", () => {
    // A client can put anything first; the proxy adds what it saw last.
    expect(visitorOf(new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }))).toBe("203.0.113.7");
    expect(visitorOf(new Headers({ "x-forwarded-for": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(visitorOf(new Headers({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8:0:0::/64");
    expect(visitorOf(new Headers({ "x-forwarded-for": "<script>" }))).toBe("unknown");
    expect(visitorOf(new Headers())).toBe("unknown");
  });

  it("counts IPv6 by its /64, which one person holds, and IPv4 by address", () => {
    expect(networkOf("198.51.100.23")).toBe("198.51.100.23");
    expect(networkOf("::ffff:198.51.100.23")).toBe("198.51.100.23");
    expect(networkOf("2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:db8:1:2::9")).toBe(networkOf("2001:db8:1:2:ffff::1"));
    expect(networkOf("2001:db8:1:3::9")).not.toBe(networkOf("2001:db8:1:2::9"));
    expect(networkOf("::1")).toBe("0:0:0:0::/64");
    expect(networkOf("2001:db8::")).toBe("2001:db8:0:0::/64");
  });
});

describe("counting", () => {
  const tight: Limit = { name: "test", perAddress: 2, seconds: 3600 };
  const personal: Limit = { name: "personal", perAddress: 3, perPerson: 1, seconds: 3600 };

  it("gives each person their own limit inside their network's", async () => {
    const kept = memoryStore();
    expect(await withinLimit(IP, personal, kept, 0, "ada")).toBe(true);
    expect(await withinLimit(IP, personal, kept, 0, "ada")).toBe(false);
    // Someone else on the same network still can, until the network's limit.
    expect(await withinLimit(IP, personal, kept, 0, "bob")).toBe(true);
    expect(await withinLimit(IP, personal, kept, 0, "cy")).toBe(false);
    // Without a person, or a limit for people, only the network counts.
    expect(await withinLimit("other", personal, kept, 0)).toBe(true);
    expect(await withinLimit("other", tight, kept, 0, "ada")).toBe(true);
  });

  it("counts here when shared storage fails or is slow, rather than failing the request", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = (increment: Store["increment"]): Store => ({ ...memoryStore(), increment });
    expect(await withinLimit(IP, tight, broken(async () => Promise.reject(new Error("Storage returned an error (500)."))), 0)).toBe(true);
    expect(await withinLimit(IP, tight, broken(async () => Promise.reject("down")), 0)).toBe(true);
    expect(await withinLimit(IP, tight, broken(async () => Promise.reject(new Error("x"))), 0)).toBe(false);
    expect(errors.mock.calls.map(([line]) => line)).toEqual([
      "[limits] shared counts unavailable, counting here: Storage returned an error (500).",
      "[limits] shared counts unavailable, counting here: down",
      "[limits] shared counts unavailable, counting here: x",
    ]);
    vi.useFakeTimers();
    try {
      const slow = withinLimit("slow", tight, broken(() => new Promise(() => {})), 0);
      await vi.advanceTimersByTimeAsync(STORAGE_WAIT_MS);
      expect(await slow).toBe(true);
      expect(errors.mock.lastCall![0]).toContain(`no answer in ${STORAGE_WAIT_MS} ms`);
    } finally {
      vi.useRealTimers();
      errors.mockRestore();
    }
  });

  it("allows so many an hour in shared storage, then again the next hour", async () => {
    const kept = memoryStore();
    const tries = [0, 1, 2].map(() => withinLimit(IP, tight, kept, 0));
    expect(await Promise.all(tries)).toEqual([true, true, false]);
    expect(await withinLimit("another", tight, kept, 0)).toBe(true);
    expect(await withinLimit(IP, tight, kept, HOUR)).toBe(true);
  });

  it("counts per instance without storage, forgetting everything once there's too much to keep", async () => {
    for (let i = 0; i < 2; i++) await withinLimit(IP, tight, null, 0);
    expect(await withinLimit(IP, tight, null, 0)).toBe(false);
    for (let i = 0; i < 10_000; i++) await withinLimit(`v${i}`, tight, null, 0);
    expect(await withinLimit(IP, tight, null, 0)).toBe(true);
  });

  it("answers 429 with when to try again", async () => {
    const kept = memoryStore();
    const request = new Request("http://x/", { headers: { "x-forwarded-for": IP } });
    for (let i = 0; i < 2; i++) expect(await tooMany(request, tight, kept, 1000)).toBeNull();
    const refused = (await tooMany(request, tight, kept, 1000))!;
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("3599");
    expect((await refused.json()).error).toContain("Try again a little later");
  });
});

describe("every limited route", () => {
  const SECRET = "s".repeat(32);
  const cookie = `${SESSION_COOKIE}=${sessionValue({ sub: "1", name: "A", picture: null, domain: null }, SECRET)}`;
  /** Puts this visitor at the limit, so their next request is over it. */
  const exhaust = async ({ name, perAddress, seconds }: Limit) =>
    store()!.set(`limit:${name}:${IP}:${Math.floor(Date.now() / (seconds * 1000))}`, String(perAddress), seconds);
  const request = (method: string, path = "/", body?: unknown) =>
    new Request(`http://song.nexus/api${path}`, {
      method,
      headers: { "x-forwarded-for": IP, origin: "http://song.nexus", cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  beforeEach(() => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "client");
    vi.stubEnv("SESSION_SECRET", SECRET);
  });

  it.each([
    ["a Connect step", LIMITS.play, () => stepRoute(request("POST", "/", {}))],
    ["a quiz answer", LIMITS.play, () => answerRoute(request("POST", "/", {}))],
    ["a score", LIMITS.score, () => scoreRoute(request("POST", "/", {}))],
    ["a sign-in", LIMITS.signIn, () => signInRoute(request("POST", "/", {}))],
    ["a save", LIMITS.sync, () => dataRoute(request("PUT", "/", {}))],
    ["joining a community", LIMITS.community, () => joinRoute(request("POST", "/", { id: "country:SE" }))],
    ["leaving a community", LIMITS.community, () => leaveRoute(request("DELETE", "?id=country:SE"))],
    ["reading listening", LIMITS.listening, () => listeningRoute(request("GET", "?service=listenbrainz&user=rob"))],
    ["Your Nexus", LIMITS.nexus, () => nexusRoute(request("GET", "?artists="))],
    ["finding artists in the catalog", LIMITS.match, () => matchRoute(request("POST", "/", { names: [] }))],
  ])("refuses %s over its limit", async (_what, limit, call) => {
    await exhaust(limit);
    const response = await call();
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
  });

  it.each([
    ["a score", LIMITS.score, "player", () => scoreRoute(request("POST", "/", { player: PLAYER }))],
    ["a save", LIMITS.sync, "account", () => dataRoute(request("PUT", "/", {}))],
    ["joining a community", LIMITS.community, "account", () => joinRoute(request("POST", "/", { id: "country:SE" }))],
    ["leaving a community", LIMITS.community, "account", () => leaveRoute(request("DELETE", "?id=country:SE"))],
  ])("refuses %s once that %s is over its own limit", async (_what, limit, _who, call) => {
    const person = limit === LIMITS.score ? PLAYER : "1";
    await store()!.set(`limit:${limit.name}:person:${person}:${Math.floor(Date.now() / (limit.seconds * 1000))}`, String(limit.perPerson), limit.seconds);
    expect((await call()).status).toBe(429);
  });

  it("stops reading questions with AI for a visitor over theirs", async () => {
    forgetReadings();
    await exhaust(LIMITS.ai);
    const read = vi.fn(async () => ({ intent: "lookup", text: "Adele" }) as const);
    const asked = await askWithAi(graph(), "what is the meaning of life", { read, env: { GEMINI_API_KEY: "k" }, kept: store(), visitor: IP });
    expect(asked.ai).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });
});
