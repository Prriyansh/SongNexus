// Listening read from the files music apps give people who ask for their data: Spotify's account data
// and extended streaming history, a Google Takeout of YouTube Music, Apple's Apple Music activity, and
// any playlist or library file with an artist column (CSV, JSON, or "Artist - Title" lines). Read in
// the browser, zips included; only how often each artist came up is kept. Safe for client components.
import { zipEntries } from "./zip";

export type ImportApp = "spotify" | "youtube-music" | "apple-music" | "file";
export type Counted = { name: string; plays: number; saved: number };
export type Tally = {
  app: ImportApp;
  /** What was found, in words: "streaming history", "liked songs", "playlists"… */
  kinds: string[];
  plays: number;
  saved: number;
  /** The first and last day played (YYYY-MM-DD), when the files say. */
  from: string | null;
  to: string | null;
  artists: Counted[];
  /** Files read, and files that held nothing Song Nexus could read. */
  read: number;
  skipped: number;
};

/** A play counts once it lasted 30 seconds, as Spotify counts a stream. */
export const PLAYED_MS = 30_000;
export const MAX_FILES = 60;
/** Larger files are left out, so a whole Takeout with videos can't use up the browser's memory. */
export const MAX_BYTES = 400 * 1024 * 1024;
/** Artists kept per import, most played first. */
export const KEPT = 100;

/** Why files couldn't be read, in words for the person who chose them. */
export class ImportError extends Error {}

type Row = { artist: string; plays?: number; saved?: number; at?: string | null };
type Parsed = { app: ImportApp; kind: string; rows: Row[] };

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const objects = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isObject) : []);
const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const dayOf = (value: unknown) => {
  const match = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(textOf(value));
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
};
const countOf = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(textOf(value));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** The artist behind a YouTube channel: "Adele - Topic" is YouTube's own channel for Adele. */
export function artistOfChannel(channel: string): string {
  return channel
    .replace(/\s+-\s+Topic$/i, "")
    .replace(/VEVO$/, "")
    .trim();
}

/** Which app a file came from, by the folders it sat in, when its contents don't say. */
const appOfPath = (path: string): ImportApp =>
  /apple music/i.test(path) ? "apple-music" : /youtube/i.test(path) ? "youtube-music" : "file";

function fromJson(path: string, data: unknown): Parsed | null {
  const list = objects(data);
  const first = list[0];
  // Spotify's extended streaming history: one record per play, podcasts with no artist.
  if (first && "ms_played" in first && "ts" in first)
    return {
      app: "spotify",
      kind: "extended streaming history",
      rows: list
        .filter((r) => countOf(r.ms_played) >= PLAYED_MS)
        .map((r) => ({ artist: textOf(r.master_metadata_album_artist_name), plays: 1, at: dayOf(r.ts) })),
    };
  // Spotify's account data: StreamingHistory_music_0.json and the like.
  if (first && "artistName" in first && "msPlayed" in first)
    return {
      app: "spotify",
      kind: "streaming history",
      rows: list
        .filter((r) => countOf(r.msPlayed) >= PLAYED_MS)
        .map((r) => ({ artist: textOf(r.artistName), plays: 1, at: dayOf(r.endTime) })),
    };
  // Google Takeout's watch history: only what was played in YouTube Music, by the channel's artist.
  if (first && "header" in first && "title" in first)
    return {
      app: "youtube-music",
      kind: "play history",
      rows: list
        .filter((r) => r.header === "YouTube Music")
        .map((r) => ({ artist: artistOfChannel(textOf(objects(r.subtitles)[0]?.name)), plays: 1, at: dayOf(r.time) })),
    };
  if (isObject(data)) {
    // Spotify's YourLibrary.json: liked songs, saved albums and followed artists.
    if (Array.isArray(data.tracks) || Array.isArray(data.albums))
      return {
        app: "spotify",
        kind: "liked songs",
        rows: [...objects(data.tracks), ...objects(data.albums)].map((r) => ({ artist: textOf(r.artist), saved: 1 })),
      };
    // Spotify's Playlist1.json.
    if (Array.isArray(data.playlists))
      return {
        app: "spotify",
        kind: "playlists",
        rows: objects(data.playlists).flatMap((p) =>
          objects(p.items).map((item) => ({ artist: textOf(isObject(item.track) ? item.track.artistName : ""), saved: 1 })),
        ),
      };
    return null;
  }
  // Anything else: a list of songs with an artist, like Apple Music's library tracks.
  const key = first && Object.keys(first).find((k) => /^artist(s|name|_name| name)?$/i.test(k));
  if (!key) return null;
  const plays = Object.keys(first).find((k) => /^(play ?count|plays|playcount|scrobbles)$/i.test(k));
  return {
    app: appOfPath(path),
    kind: "songs",
    rows: list.map((r) => {
      const value = r[key];
      const artist = textOf(Array.isArray(value) ? value[0] : value);
      return plays ? { artist, plays: countOf(r[plays]) } : { artist, saved: 1 };
    }),
  };
}

/** A CSV file's rows, quotes and all. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((c) => c.trim()));
}

function fromCsv(path: string, text: string): Parsed | null {
  const [head = [], ...rows] = csvRows(text);
  const header = head.map((h) => h.trim().toLowerCase());
  const at = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));
  // Apple Music's daily play history names each song "Artist - Title".
  const description = at(/^track description$/);
  const artist = description >= 0 ? description : at(/artist/);
  if (artist < 0) return null;
  const plays = at(/^(play ?count|plays|playcount|scrobbles)$/);
  const day = at(/^(date played|date|played at|time|timestamp|end ?time|ts|event start timestamp)$/);
  const history = plays >= 0 || day >= 0 || /history|activity|plays|scrobbles/i.test(path);
  const several = /\(s\)$/.test(header[artist]);
  return {
    app: description >= 0 ? "apple-music" : appOfPath(path),
    kind: history ? "play history" : "songs",
    rows: rows.map((r) => {
      let name = (r[artist] ?? "").trim();
      if (description >= 0) name = name.includes(" - ") ? name.slice(0, name.indexOf(" - ")) : "";
      // Exportify's "Artist Name(s)" lists every artist on a song: the first is the song's own.
      if (several) name = name.split(",")[0].trim();
      const count = plays >= 0 ? countOf(r[plays]) : 1;
      return history ? { artist: name, plays: count, at: day >= 0 ? dayOf(r[day]) : null } : { artist: name, saved: 1 };
    }),
  };
}

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
const decode = (html: string) =>
  html.replace(/&(#\d+|[a-z]+);/gi, (whole, code: string) =>
    code.startsWith("#") ? String.fromCharCode(Number(code.slice(1))) : (ENTITIES[code.toLowerCase()] ?? whole),
  );

/** Google Takeout's watch history as a web page: each play is a cell, YouTube Music's headed so. */
function fromHtml(html: string): Parsed | null {
  const cells = html.split('class="outer-cell').slice(1);
  if (!cells.length) return null;
  const rows: Row[] = [];
  for (const cell of cells) {
    const header = /header-cell[\s\S]*?<\/div>/.exec(cell)?.[0] ?? "";
    if (!/>\s*YouTube Music\s*</.test(header)) continue;
    const content = /content-cell[\s\S]*?<\/div>/.exec(cell)?.[0] ?? "";
    const links = [...content.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map((m) => decode(m[1]));
    rows.push({ artist: artistOfChannel(links[1] ?? ""), plays: 1 });
  }
  return { app: "youtube-music", kind: "play history", rows };
}

/** A plain list, one "Artist - Title" a line. */
function fromText(path: string, text: string): Parsed {
  return {
    app: appOfPath(path),
    kind: "songs",
    rows: text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ artist: line.split(/\s+[-–—]\s+/)[0].trim(), saved: 1 })),
  };
}

const utf8 = new TextDecoder();
const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";
const READABLE = new Set(["json", "csv", "html", "htm", "txt", "zip"]);

/** What one file holds, or null for a file that holds nothing to read. */
function parse(path: string, text: string): Parsed | null {
  const extension = extensionOf(path);
  const body = text.replace(/^﻿/, "");
  if (extension === "csv") return fromCsv(path, body);
  if (extension === "html" || extension === "htm") return fromHtml(body);
  if (extension === "txt") return fromText(path, body);
  try {
    return fromJson(path, JSON.parse(body));
  } catch {
    return null;
  }
}

type Found = { parsed: Parsed[]; skipped: number };

async function readOne(path: string, bytes: () => Promise<Uint8Array>, size: number, found: Found, depth: number): Promise<void> {
  const extension = extensionOf(path);
  if (!READABLE.has(extension) || size > MAX_BYTES) {
    found.skipped++;
    return;
  }
  const data = await bytes();
  if (extension === "zip") {
    // Apple's export holds zips inside its zip; deeper than that is no export.
    if (depth >= 2) {
      found.skipped++;
      return;
    }
    for (const entry of await zipEntries(new Blob([data as BlobPart])))
      await readOne(`${path}/${entry.name}`, entry.read, entry.size, found, depth + 1);
    return;
  }
  const parsed = parse(path, utf8.decode(data));
  if (parsed && parsed.rows.some((r) => r.artist)) found.parsed.push(parsed);
  else found.skipped++;
}

export type Picked = { name: string; blob: Blob };

/** Everything in the files chosen, counted by artist, the most played first. */
export async function readExports(files: Picked[]): Promise<Tally> {
  if (files.length > MAX_FILES) throw new ImportError(`Choose up to ${MAX_FILES} files at a time.`);
  const found: Found = { parsed: [], skipped: 0 };
  for (const file of files)
    await readOne(file.name, async () => new Uint8Array(await file.blob.arrayBuffer()), file.blob.size, found, 0);

  const by = new Map<string, Counted & { spellings: Map<string, number> }>();
  let plays = 0;
  let saved = 0;
  let from: string | null = null;
  let to: string | null = null;
  for (const { rows } of found.parsed)
    for (const row of rows) {
      if (!row.artist) continue;
      const key = row.artist.toLowerCase();
      const entry = by.get(key) ?? { name: row.artist, plays: 0, saved: 0, spellings: new Map<string, number>() };
      entry.plays += row.plays ?? 0;
      entry.saved += row.saved ?? 0;
      entry.spellings.set(row.artist, (entry.spellings.get(row.artist) ?? 0) + 1);
      by.set(key, entry);
      plays += row.plays ?? 0;
      saved += row.saved ?? 0;
      if (row.at) {
        if (from === null || row.at < from) from = row.at;
        if (to === null || row.at > to) to = row.at;
      }
    }
  const apps = new Set(found.parsed.map((p) => p.app));
  return {
    app: apps.size === 1 ? [...apps][0] : "file",
    kinds: [...new Set(found.parsed.map((p) => p.kind))],
    plays,
    saved,
    from,
    to,
    artists: [...by.values()]
      .map(({ spellings, plays, saved }) => ({
        // The way the name was written most often.
        name: [...spellings].sort((a, b) => b[1] - a[1])[0][0],
        plays,
        saved,
      }))
      .sort((a, b) => b.plays - a.plays || b.saved - a.saved || a.name.localeCompare(b.name))
      .slice(0, KEPT),
    read: found.parsed.length,
    skipped: found.skipped,
  };
}
