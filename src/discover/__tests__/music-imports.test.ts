// Reading music apps' data files: zips, Spotify's account data and extended history, Google Takeout
// (JSON and web page), Apple Music's CSV, and any playlist file, counted by artist.
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { artistOfChannel, csvRows, ImportError, MAX_BYTES, MAX_FILES, readExports, type Picked } from "../lib/imports";
import { SAMPLE_FILES, youtubeTakeout } from "../lib/sample-imports";
import { ZipError, zipEntries } from "../lib/zip";

type ZipFile = { name: string; data: string | Buffer; method?: number; flags?: number };

/** A zip file, as Spotify, Google and Apple make them: deflated (method 8) unless told otherwise. */
function zipOf(files: ZipFile[], comment = ""): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, method = 8, flags = 0 } of files) {
    const raw = Buffer.from(data);
    const packed = method === 8 ? deflateRawSync(raw) : raw;
    const title = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(title.length, 26);
    locals.push(local, title, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(title.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, title);
    offset += 30 + title.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...locals, directory, end, Buffer.from(comment)]);
}

const blob = (data: string | Buffer) => new Blob([new Uint8Array(Buffer.from(data))]);
const file = (name: string, data: string | Buffer): Picked => ({ name, blob: blob(data) });
const json = (value: unknown) => JSON.stringify(value);
const text = new TextDecoder();

describe("reading a zip", () => {
  it("lists its files, skipping folders and locked ones, and reads stored and deflated entries", async () => {
    const zip = zipOf(
      [
        { name: "folder/", data: "" },
        { name: "folder/a.txt", data: "deflated words" },
        { name: "b.txt", data: "stored words", method: 0 },
        { name: "locked.txt", data: "secret", flags: 1 },
      ],
      "a comment at the end",
    );
    const entries = await zipEntries(blob(zip));
    expect(entries.map((e) => [e.name, e.size])).toEqual([
      ["folder/a.txt", 14],
      ["b.txt", 12],
    ]);
    expect(text.decode(await entries[0].read())).toBe("deflated words");
    expect(text.decode(await entries[1].read())).toBe("stored words");
  });

  it("says what's wrong with what isn't a zip, one too large to read here, and a damaged one", async () => {
    await expect(zipEntries(blob("just text, no zip"))).rejects.toThrow(new ZipError("That isn’t a zip file Song Nexus can read."));
    const huge = zipOf([{ name: "a.txt", data: "a" }]);
    huge.writeUInt16LE(0xffff, huge.length - 12);
    await expect(zipEntries(blob(huge))).rejects.toThrow("too large to read here");
    const short = zipOf([{ name: "a.txt", data: "a" }]);
    short.writeUInt16LE(2, short.length - 12);
    await expect(zipEntries(blob(short))).rejects.toThrow("That zip file is damaged.");
  });

  it("refuses entries packed another way, or whose own header is damaged", async () => {
    const odd = zipOf([{ name: "a.bin", data: "x", method: 12 }]);
    const [entry] = await zipEntries(blob(odd));
    await expect(entry.read()).rejects.toThrow("a.bin is packed in a way Song Nexus can’t read.");
    const broken = zipOf([{ name: "a.txt", data: "x" }]);
    broken.writeUInt32LE(0, 0);
    const [damaged] = await zipEntries(blob(broken));
    await expect(damaged.read()).rejects.toThrow("That zip file is damaged.");
  });
});

describe("small readings", () => {
  it("takes the artist from a YouTube channel's name", () => {
    expect(artistOfChannel("Adele - Topic")).toBe("Adele");
    expect(artistOfChannel("TaylorSwiftVEVO")).toBe("TaylorSwift");
    expect(artistOfChannel("Some Channel")).toBe("Some Channel");
  });

  it("reads CSV quotes, doubled quotes, line endings and blank lines", () => {
    expect(csvRows('a,"b, c","say ""hi"""\r\n\n1,2,3\r4,5')).toEqual([
      ["a", "b, c", 'say "hi"'],
      ["1", "2", "3"],
      ["4", "5"],
    ]);
    expect(csvRows("a,b\n")).toEqual([["a", "b"]]);
  });
});

describe("reading exports", () => {
  it("counts Spotify's account data by artist, plays of 30 seconds or more, with the days played", async () => {
    const plays = [
      { endTime: "2025-03-02 10:00", artistName: "Adele", trackName: "Hello", msPlayed: 200000 },
      { endTime: "2024-12-31 23:59", artistName: "Adele", trackName: "Skyfall", msPlayed: 31000 },
      { endTime: "2025-05-01 08:00", artistName: "adele", trackName: "Easy", msPlayed: 40000 },
      { endTime: "2025-06-01 08:00", artistName: "Drake", trackName: "Skip", msPlayed: 5000 },
      { endTime: "not a day", artistName: "Drake", trackName: "Hotline", msPlayed: "45000" },
    ];
    const tally = await readExports([file("StreamingHistory_music_0.json", json(plays))]);
    expect(tally).toMatchObject({ app: "spotify", kinds: ["streaming history"], plays: 4, saved: 0, from: "2024-12-31", to: "2025-05-01", read: 1, skipped: 0 });
    expect(tally.artists).toEqual([
      { name: "Adele", plays: 3, saved: 0 },
      { name: "Drake", plays: 1, saved: 0 },
    ]);
  });

  it("reads Spotify's extended history, leaving out podcasts, and its library and playlists, from a zip", async () => {
    const extended = [
      { ts: "2023-01-02T10:00:00Z", ms_played: 180000, master_metadata_album_artist_name: "SZA" },
      { ts: "2023-01-03T10:00:00Z", ms_played: 180000, master_metadata_album_artist_name: null, episode_name: "A podcast" },
      { ts: "2023-01-04T10:00:00Z", ms_played: 1000, master_metadata_album_artist_name: "SZA" },
    ];
    const library = { tracks: [{ artist: "Drake", track: "Hotline" }, { artist: "SZA" }], albums: [{ artist: "Drake" }], artists: [] };
    const playlists = { playlists: [{ name: "Mine", items: [{ track: { artistName: "Rihanna" } }, { episode: { name: "Pod" } }, "junk"] }] };
    const zip = zipOf([
      { name: "Spotify Extended Streaming History/Streaming_History_Audio_2023.json", data: json(extended) },
      { name: "Spotify Account Data/YourLibrary.json", data: json(library) },
      { name: "Spotify Account Data/Playlist1.json", data: json(playlists) },
      { name: "Spotify Account Data/Userdata.json", data: json({ username: "x" }) },
      { name: "Spotify Account Data/ReadMeFirst.pdf", data: "%PDF" },
    ]);
    const tally = await readExports([file("my_spotify_data.zip", zip)]);
    expect(tally).toMatchObject({ app: "spotify", kinds: ["extended streaming history", "liked songs", "playlists"], plays: 1, saved: 4, read: 3, skipped: 2 });
    expect(tally.artists).toEqual([
      { name: "SZA", plays: 1, saved: 1 },
      { name: "Drake", plays: 0, saved: 2 },
      { name: "Rihanna", plays: 0, saved: 1 },
    ]);
  });

  it("counts only what was played in YouTube Music from a Takeout, as JSON or as a web page", async () => {
    const history = [
      { header: "YouTube Music", title: "Watched Hello", subtitles: [{ name: "Adele - Topic" }], time: "2025-10-01T10:00:00Z" },
      { header: "YouTube", title: "Watched a cat", subtitles: [{ name: "Cats" }], time: "2025-10-02T10:00:00Z" },
      { header: "YouTube Music", title: "Searched for x", titleUrl: "https://music.youtube.com/search" },
    ];
    const page = [
      '<html><body><div class="outer-cell mdl-cell"><div class="mdl-grid"><div class="header-cell"><p class="mdl-typography--title">YouTube Music<br></p></div>',
      '<div class="content-cell">Watched&nbsp;<a href="https://music.youtube.com/watch?v=1">Hello &amp; Goodbye &unknown;</a><br><a href="https://www.youtube.com/channel/x">Simon &#38; Garfunkel - Topic</a><br>Oct 1, 2025</div></div></div>',
      '<div class="outer-cell"><div class="header-cell"><p>YouTube<br></p></div><div class="content-cell">Watched <a href="v">Cat</a><br><a href="c">Cats</a></div></div>',
      '<div class="outer-cell"><div class="header-cell"><p>YouTube Music</p></div><div class="content-cell">Watched <a href="v">A song by no one</a> &unknown;</div></div>',
      '<div class="outer-cell">a cell with nothing in it</div><div class="outer-cell"><div class="header-cell"><p>YouTube Music</p></div></div>',
      "</body></html>",
    ].join("");
    const zip = zipOf([
      { name: "Takeout/YouTube and YouTube Music/history/watch-history.json", data: json(history) },
      { name: "Takeout/YouTube and YouTube Music/history/watch-history.html", data: page },
      { name: "Takeout/YouTube and YouTube Music/subscriptions/subscriptions.csv", data: "Channel Id,Channel Url,Channel Title\n1,u,Adele\n" },
    ]);
    const tally = await readExports([file("takeout-20251101.zip", zip)]);
    expect(tally).toMatchObject({ app: "youtube-music", kinds: ["play history"], plays: 2, from: "2025-10-01", to: "2025-10-01", read: 2, skipped: 1 });
    expect(tally.artists.map((a) => a.name)).toEqual(["Adele", "Simon & Garfunkel"]);
    expect((await readExports([file("watch-history.html", "<html>no plays</html>")])).skipped).toBe(1);
  });

  it("reads Apple Music's daily play history and library, from a zip inside a zip", async () => {
    const daily = [
      "Country,Track Identifier,Date Played,Play Duration Milliseconds,Play Count,Track Description",
      'US,1,20250103,200000,3,"Olivia Rodrigo - vampire"',
      "US,2,20250101,200000,2,Olivia Rodrigo - drivers license",
      "US,3,20250102,200000,1,A title with no artist",
    ].join("\n");
    const library = [{ Title: "Anti-Hero", Artist: "Taylor Swift", "Play Count": 7 }, { Title: "No count", Artist: "Taylor Swift", "Play Count": "x" }];
    const inner = zipOf([
      { name: "Apple Media Services information/Apple Music Activity/Apple Music - Play History Daily Tracks.csv", data: `﻿${daily}` },
      { name: "Apple Media Services information/Apple Music Activity/Apple Music Library Tracks.json", data: json(library) },
    ]);
    const tally = await readExports([file("Apple Media Services information Part 1 of 1.zip", zipOf([{ name: "Apple_Media_Services.zip", data: inner }]))]);
    expect(tally).toMatchObject({ app: "apple-music", kinds: ["play history", "songs"], plays: 12, from: "2025-01-01", to: "2025-01-03" });
    expect(tally.artists).toEqual([
      { name: "Taylor Swift", plays: 7, saved: 0 },
      { name: "Olivia Rodrigo", plays: 5, saved: 0 },
    ]);
  });

  it("reads any playlist file with an artist column, Exportify's lists of artists, JSON lists and plain text", async () => {
    const tally = await readExports([
      file("Road trip.csv", 'Track Name,Artist Name(s),Album\nA,"Drake,Rihanna",X\nB,Drake,Y\nC\n'),
      file("scrobbles.csv", "artist,track,date\nBjörk,Army of Me,2020-02-03T10:00\nBjörk,Hyper,2020-01-01\n"),
      file("liked.json", json([{ artists: ["Beyoncé", "Jay-Z"], title: "Crazy" }, { artists: "Beyoncé" }])),
      file("plays.json", json([{ artist: "Robyn", plays: "4" }])),
      file("list.txt", "ABBA - Waterloo\n\nABBA – Dancing Queen\nJust a name\n"),
    ]);
    expect(tally).toMatchObject({ app: "file", kinds: ["songs", "play history"], plays: 6, saved: 7, from: "2020-01-01", to: "2020-02-03", read: 5 });
    expect(tally.artists).toEqual([
      { name: "Robyn", plays: 4, saved: 0 },
      { name: "Björk", plays: 2, saved: 0 },
      { name: "ABBA", plays: 0, saved: 2 },
      { name: "Beyoncé", plays: 0, saved: 2 },
      { name: "Drake", plays: 0, saved: 2 },
      { name: "Just a name", plays: 0, saved: 1 },
    ]);
  });

  it("names the app by the folders a file sat in, and calls a mix of apps a file", async () => {
    const youtube = await readExports([file("Takeout/YouTube and YouTube Music/music library songs.csv", "Song Title,Artist Name 1\nHello,Adele\n")]);
    expect(youtube).toMatchObject({ app: "youtube-music", kinds: ["songs"], saved: 1 });
    const mixed = await readExports([
      file("StreamingHistory_music_0.json", json([{ endTime: "2025-01-01 10:00", artistName: "Adele", msPlayed: 60000 }])),
      file("Apple Music Library Tracks.json", json([{ Artist: "Adele" }])),
    ]);
    expect(mixed).toMatchObject({ app: "file", plays: 1, saved: 1 });
    const activity = await readExports([file("Apple Music Play Activity.csv", "Artist Name,Song Name\nAdele,Hello\nAdele,Skyfall\n")]);
    expect(activity).toMatchObject({ app: "apple-music", kinds: ["play history"], plays: 2, from: null });
    expect(mixed.artists).toEqual([{ name: "Adele", plays: 1, saved: 1 }]);
  });

  it("keeps the spelling used most, and breaks ties by saved songs and then by name", async () => {
    const tally = await readExports([file("a.txt", "the band - 1\nThe Band - 2\nThe Band - 3\nZed - 1\nAce - 1\n")]);
    expect(tally.artists.map((a) => a.name)).toEqual(["The Band", "Ace", "Zed"]);
  });

  it("skips what holds nothing to read: other files, broken JSON, files with no artists, zips too deep, files too large", async () => {
    const deep = zipOf([{ name: "one.zip", data: zipOf([{ name: "two.zip", data: zipOf([{ name: "a.txt", data: "ABBA - x" }]) }]) }]);
    const big = file("huge.json", "[]");
    Object.defineProperty(big.blob, "size", { value: MAX_BYTES + 1 });
    const tally = await readExports([
      file("photo.png", "png"),
      file("README", "ABBA - x"),
      file("broken.json", "{not json"),
      file("Userdata.json", json({ username: "x" })),
      file("empty.json", json([])),
      file("numbers.json", json([1, 2])),
      file("names.csv", "Song,Album\nA,B\n"),
      file("blank.txt", " \n"),
      file("deep.zip", deep),
      big,
    ]);
    expect(tally).toMatchObject({ app: "file", kinds: [], plays: 0, saved: 0, from: null, to: null, artists: [], read: 0, skipped: 10 });
  });

  it("refuses too many files at once, and passes on a zip's problem", async () => {
    await expect(readExports(Array.from({ length: MAX_FILES + 1 }, (_, i) => file(`${i}.txt`, "A - b")))).rejects.toThrow(
      new ImportError(`Choose up to ${MAX_FILES} files at a time.`),
    );
    await expect(readExports([file("fake.zip", "not a zip")])).rejects.toThrow(ZipError);
  });
});

describe("the sample YouTube Music file", () => {
  it("reads as a Takeout's play history, leaving out the YouTube videos, the same every time", async () => {
    const sample = SAMPLE_FILES["youtube-music"]!();
    expect(sample.name).toBe("watch-history.json");
    const tally = await readExports([{ name: sample.name, blob: sample }]);
    const music = youtubeTakeout().filter((r) => (r as { header: string }).header === "YouTube Music");
    expect(tally).toMatchObject({ app: "youtube-music", kinds: ["play history"], plays: music.length, to: "2026-11-30" });
    expect(tally.artists).toHaveLength(15);
    expect(tally.artists.slice(0, 2)).toMatchObject([{ name: "The Weeknd", plays: 34 }, { name: "Bad Bunny", plays: 29 }]);
    expect(tally.artists.map((a) => a.name)).toContain("Rihanna");
    expect(JSON.stringify(youtubeTakeout())).toBe(JSON.stringify(youtubeTakeout()));
  });
});
