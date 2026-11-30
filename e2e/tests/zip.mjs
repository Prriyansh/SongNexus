// Data files as music apps hand them out, made here.
import { deflateRawSync } from "node:zlib";

/** A zip file as music apps hand people their data: each file deflated. */
export function zipOf(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const raw = Buffer.from(data);
    const packed = deflateRawSync(raw);
    const title = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(title.length, 26);
    locals.push(local, title, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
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
  return Buffer.concat([...locals, directory, end]);
}

/** Spotify's account data, as its zip holds it: plays of each artist, the first of each too short to count. */
export function spotifyZip() {
  const plays = [];
  for (const [artist, count] of [["Taylor Swift", 12], ["Kendrick Lamar", 8], ["SZA", 5], ["A band no one knows", 3]])
    for (let i = 0; i < count; i++)
      plays.push({ endTime: "2025-0" + (1 + (i % 9)) + "-1" + (i % 9) + " 20:00", artistName: artist, trackName: "Song " + i, msPlayed: i === 0 ? 9000 : 200000 });
  return zipOf([
    ["Spotify Account Data/StreamingHistory_music_0.json", JSON.stringify(plays)],
    ["Spotify Account Data/Userdata.json", JSON.stringify({ username: "someone" })],
  ]);
}
