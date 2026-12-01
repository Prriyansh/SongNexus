// Loaded into the test server before Next starts (node --import): every service it would call is
// answered here, so the server's own code runs whole and nothing reaches the internet. A service not
// listed fails the request and is noted, which fails the run (safeguards.spec.mjs).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const notes = process.env.FAKE_NOTES;
const real = globalThis.fetch;
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });
const note = (name) => join(notes, name);

/** Redis over Upstash's REST API: the commands Song Nexus sends, on a Map. */
const data = new Map();
const live = (key) => {
  const entry = data.get(key);
  if (entry && entry.expires <= Date.now()) data.delete(key);
  return data.get(key);
};
const put = (key, value, seconds) => data.set(key, { value, expires: seconds ? Date.now() + seconds * 1000 : Infinity });
const ranked = (key) => [...(live(key)?.value ?? new Map())].sort(([x, p], [y, q]) => p - q || (x < y ? -1 : 1));
const REDIS = {
  SET: (key, value, _ex, ttl, nx) => (nx === "NX" && live(key) ? null : (put(key, value, ttl), "OK")),
  GET: (key) => live(key)?.value ?? null,
  DEL: (key) => (data.delete(key) ? 1 : 0),
  INCR: (key) => {
    const entry = live(key);
    const next = Number(entry?.value ?? 0) + 1;
    data.set(key, { value: String(next), expires: entry?.expires ?? Infinity });
    return next;
  },
  EXPIRE: (key, ttl) => (live(key) ? ((data.get(key).expires = Date.now() + ttl * 1000), 1) : 0),
  ZADD: (key, _nx, score, member) => {
    const list = live(key)?.value ?? new Map();
    if (list.has(member)) return 0;
    data.set(key, { value: list.set(member, Number(score)), expires: live(key)?.expires ?? Infinity });
    return 1;
  },
  ZREM: (key, member) => (live(key)?.value.delete(member) ? 1 : 0),
  ZRANGE: (key, from, to) => ranked(key).slice(from, Number(to) + 1).flatMap(([member, score]) => [member, String(score)]),
  ZCARD: (key) => ranked(key).length,
  ZRANK: (key, member) => {
    const at = ranked(key).findIndex(([m]) => m === member);
    return at < 0 ? null : at;
  },
};

/** Gemini reading questions into Ask's fixed set. A question says which model should be over its limit. */
const BLANK = { intent: "unknown", a: "", b: "", song: "", role: "all", type: "any", direction: "none", strongest: false };
const READINGS = [
  [/umbrela/i, { intent: "credits", song: "Umbrella", role: "producer" }],
  [/kendrik/i, { intent: "lookup", a: "Kendrick Lamar" }],
  [/taylr swfit.*lamarr/i, { intent: "path", a: "Taylor Swift", b: "Kendrick Lamar" }],
];
function gemini(body) {
  const { model, input } = JSON.parse(body);
  appendFileSync(note("gemini.log"), `${model} ${JSON.stringify(input)}\n`);
  const busy = (code) => json({ error: { code, message: "busy", status: "RESOURCE_EXHAUSTED" } }, code);
  if (/everything is down/i.test(input)) return busy(503);
  if (/first model busy/i.test(input) && /lite/.test(model)) return busy(429);
  const reading = READINGS.find(([pattern]) => pattern.test(input))?.[1] ?? {};
  const text = JSON.stringify({ ...BLANK, ...reading });
  return json({ id: "i", object: "interaction", status: "completed", model, created: new Date().toISOString(), updated: new Date().toISOString(), steps: [{ type: "model_output", content: [{ type: "text", text }] }] });
}

/** The sound service: the unit tests' own comparison, left here by connected.config.mjs. */
const heard = () => JSON.parse(readFileSync(note("sound.json"), "utf8"));
function sound(url) {
  const { comparison, similar } = heard();
  const title = url.searchParams.get("title") ?? "";
  if (url.pathname === "/api/match") return /nobody has this/i.test(title) ? json({ error: "Not in the dataset." }, 404) : json({ track: { ...comparison.b, ...(title === "vampire" ? comparison.a : {}) } });
  if (url.pathname === "/api/compare") return json(comparison);
  if (url.pathname.startsWith("/api/similar/")) return json({ results: similar.a });
  if (url.pathname === "/api/search") return json({ results: /kill/i.test(url.searchParams.get("q")) ? [{ id: "sp-kb", title: "Kill Bill", artists: ["SZA"], album: "SOS", genre: "r-n-b", has_lyrics: true }] : [] });
  return json({ error: "Not found" }, 404);
}

const TAYLOR = "20244d07-534f-4eff-b4d4-930878889970";
const KENDRICK = "381086ea-f511-4aba-bdf9-71c753dc5077";
const SERVICES = {
  "redis.test": (_url, body) => {
    if (existsSync(note("redis-down"))) throw new TypeError("fetch failed");
    const [command, ...args] = JSON.parse(body);
    if (!REDIS[command]) return json({ error: `ERR unknown command ${command}` }, 400);
    return json({ result: REDIS[command](...args) });
  },
  "www.googleapis.com": (url) => (url.pathname === "/oauth2/v3/certs" ? json(JSON.parse(readFileSync(note("google-keys.json"), "utf8")), 200, { "cache-control": "max-age=60" }) : json({}, 404)),
  "generativelanguage.googleapis.com": (_url, body) => gemini(body),
  "sound.test": sound,
  "api.listenbrainz.org": (url) =>
    /\/user\/nobody\//.test(url.pathname)
      ? json({ error: "no such user" }, 404)
      : json({
          payload: {
            artists: [
              { artist_name: "Taylor Swift", artist_mbids: [TAYLOR], listen_count: 120 },
              { artist_name: "Kendrick Lamar", artist_mbids: [KENDRICK], listen_count: 80 },
              { artist_name: "A band no one knows", artist_mbids: [], listen_count: 5 },
            ],
          },
        }),
  "ws.audioscrobbler.com": (url) =>
    url.searchParams.get("user") === "nobody"
      ? json({ error: 6, message: "User not found" }, 404)
      : json({ topartists: { artist: [{ name: "SZA", mbid: "", playcount: "64" }, { name: "Kendrick Lamar", mbid: KENDRICK, playcount: "12" }] } }),
  "api.deezer.com": (url) => (url.pathname.includes("/user/404/") ? json({ error: { code: 800, message: "no data" } }) : json({ data: [{ name: "ABBA" }, { name: "Drake" }] })),
};

globalThis.fetch = async function fetch(input, init) {
  const url = new URL(typeof input === "string" ? input : (input.url ?? String(input)));
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return real(input, init);
  const service = SERVICES[url.hostname];
  if (!service) {
    appendFileSync(note("unexpected.log"), `${url.href}\n`);
    throw new TypeError(`fetch failed: ${url.hostname} has no stand-in`);
  }
  const body = init?.body ?? (input instanceof Request ? await input.clone().text() : undefined);
  return service(url, body instanceof Uint8Array ? Buffer.from(body).toString("utf8") : body);
};
