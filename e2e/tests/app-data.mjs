// The main app's data routes, answered in the browser with the unit tests' own sample data (typed
// against the API's contract, so the type check keeps it true), and what each test may change.
// Nothing here reaches MusicBrainz or any other source.
import {
  collab,
  EXPECTATIONS,
  expectationsDetails,
  killBill,
  OLIVIA,
  oliviaDetails,
  OPHELIA,
  opheliaDetails,
  PATIENT_ZERO,
  patientZeroDetails,
  PHOEBE,
  phoebe,
  phoebeDetails,
  PUNISHER,
  similarWeb,
  soundOk,
  TAYLOR,
  taylorDetails,
  VAMPIRE,
  vampireDetails,
} from "./fixtures.mjs";

export { EXPECTATIONS, killBill, OLIVIA, OPHELIA, PATIENT_ZERO, PHOEBE, PUNISHER, similarWeb, soundOk, TAYLOR, VAMPIRE };

const DETAILS = {
  [OLIVIA]: oliviaDetails,
  [TAYLOR]: taylorDetails,
  [PHOEBE]: phoebeDetails,
  [VAMPIRE]: vampireDetails,
  [OPHELIA]: opheliaDetails,
  [EXPECTATIONS]: expectationsDetails,
  [PATIENT_ZERO]: patientZeroDetails,
  [killBill.id]: { ...expectationsDetails, id: killBill.id, title: "Kill Bill", artists: killBill.artists },
};

const credits = {
  collaborators: [
    {
      source: "genius",
      id: "77",
      name: "Only On Genius",
      url: "https://genius.com/artists/Only-on-genius",
      roles: { a: ["songwriting"], b: ["producer"] },
      count: { a: 1, b: 1 },
      evidence: {
        a: [{ title: "Song One", url: "https://genius.com/song-one", year: "2021" }],
        b: [{ title: "Song Two", url: "https://genius.com/song-two", year: "2020" }],
      },
    },
  ],
  direct: [],
  sources: [
    { source: "Genius", status: "ok", scanned: { a: 30, b: 30 }, unit: "songs" },
    { source: "Discogs", status: "no-match" },
  ],
};

const insights = {
  a: {
    id: OLIVIA,
    facts: {
      wikidataUrl: "https://www.wikidata.org/wiki/Q1",
      description: "American singer",
      activeFrom: "2015",
      awards: [{ id: "Q9", name: "Grammy Award for Best New Artist", year: "2022" }],
      nominations: [],
      labels: [],
      wikipedia: { url: "https://en.wikipedia.org/wiki/Olivia_Rodrigo", extract: "Olivia Rodrigo is a singer.", imageUrl: null },
    },
    audience: { listenBrainz: { listeners: 18915, listens: 1329454, url: "https://listenbrainz.org/artist/x" }, lastFm: null },
  },
  b: { id: TAYLOR, facts: null, audience: { listenBrainz: null, lastFm: null } },
  shared: { awards: [], labels: [{ id: "Q5", name: "Republic Records", year: "" }], similarArtists: [] },
  sources: [
    { source: "Wikidata", status: "ok" },
    { source: "ListenBrainz", status: "ok" },
    { source: "Last.fm", status: "no-key" },
  ],
};

const listeners = (text) => [{ kind: "listeners", text }];
/** A map of one playlist, or of two once a friend's is there. */
const taste = {
  nodes: [
    { kind: "artist", id: "artist:sza", name: "SZA", subtitle: "", mbid: PHOEBE, imageUrl: null, group: "shared", weight: 4, reasons: listeners("On both playlists.") },
    {
      kind: "artist",
      id: "artist:k",
      name: "Kendrick Lamar",
      subtitle: "",
      mbid: TAYLOR,
      imageUrl: null,
      group: "for-me",
      weight: 2,
      reasons: listeners("You might like this: people who play SZA often play Kendrick Lamar too."),
    },
    { kind: "song", id: "song:kb", name: "Kill Bill", subtitle: "SZA", artist: "SZA", mbid: null, imageUrl: null, group: "shared", weight: 1, reasons: listeners("On both of your playlists.") },
  ],
  links: [
    { from: "artist:sza", to: "song:kb", kind: "contains" },
    { from: "artist:sza", to: "artist:k", kind: "similar" },
  ],
  stats: { mineSongs: 2, mineArtists: 1, friendSongs: 3, friendArtists: 2, sharedArtists: 1, sharedSongs: 1, similarLinks: 1 },
  sources: [{ source: "ListenBrainz", status: "ok" }],
};

/**
 * Answers the app's data routes for this page, as a returning visitor past the first-visit questions
 * (`firstQuestions` leaves them), with this About Me `profile` if any. `world` is what a test may change as it goes; `asked` is every
 * route asked, in order; `server` names routes left to the server.
 */
export async function stubApp(page, { server = [], firstQuestions = false, profile = null } = {}) {
  const asked = [];
  const world = {
    /** Requests by "path:id" to fail this many times first, as a busy MusicBrainz. */
    failures: {},
    similar: similarWeb,
    sound: soundOk,
    soundSearch: { status: "unavailable" },
    roomsUnavailable: false,
    room: { host: { name: "Priya", songs: [{ title: "vampire", artist: "Olivia Rodrigo" }] }, guest: null },
  };
  if (!firstQuestions) await page.addInitScript(() => localStorage.setItem("song-nexus-setup", JSON.stringify({ done: true, name: "", discover: null })));
  if (profile)
    await page.addInitScript((p) => {
      if (!localStorage.getItem("song-nexus-profile")) localStorage.setItem("song-nexus-profile", p);
    }, JSON.stringify({ artists: [], songs: [], albums: [], genres: [], ...profile }));
  const answered = (url) =>
    url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/discover/") && !server.some((path) => url.pathname.startsWith(path));
  await page.route(answered, async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams;
    const body = route.request().postData() ? route.request().postDataJSON() : null;
    asked.push({ path: url.pathname + url.search, body });
    const reply = (json, status = 200) => route.fulfill({ status, json });
    const key = `${url.pathname}:${q.get("id") ?? ""}`;
    if (world.failures[key] > 0) {
      world.failures[key]--;
      return reply({ error: "MusicBrainz is busy right now.", retryable: true }, 503);
    }
    switch (url.pathname) {
      case "/api/musicbrainz/details":
        // Anyone else (a collaborator the graph draws) is an artist with little known.
        return reply({ details: DETAILS[q.get("id")] ?? { ...phoebeDetails, id: q.get("id"), name: "Someone", disambiguation: "", genres: [], links: [] } });
      case "/api/musicbrainz/collaborators":
        return reply({ collaborators: collab });
      case "/api/similar":
        return reply({ similar: world.similar });
      case "/api/taste":
        return reply({ taste });
      case "/api/rooms":
        return world.roomsUnavailable ? reply({ error: "Short codes aren’t set up on this server.", unavailable: true }, 503) : reply({ code: "ABC234" });
      case "/api/rooms/ABC234":
        if (body) world.room = { ...world.room, guest: { name: body.name, songs: body.songs } };
        return reply({ room: world.room });
      case "/api/credits":
        return reply({ credits });
      case "/api/artist-insights":
        return reply({ insights });
      case "/api/top-track":
        return reply({ track: q.get("id") === OLIVIA ? expectationsDetails : patientZeroDetails });
      case "/api/sound":
        return reply(world.sound);
      case "/api/sound/search":
        return reply(world.soundSearch);
      case "/api/musicbrainz/search": {
        const query = q.get("q") ?? "";
        if (q.get("type") === "artist") return reply({ results: /phoebe/i.test(query) ? [phoebe] : [] });
        return reply({ results: /vampire/i.test(query) ? [{ ...vampireDetails }] : /Kill Bill/i.test(query) ? [killBill] : [] });
      }
      default:
        return reply({ error: "That code doesn’t match a room." }, 404);
    }
  });
  return { world, asked, was: (part) => asked.some((a) => a.path.includes(part)) };
}

/** What the app keeps in this browser. */
export const kept = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), key);
