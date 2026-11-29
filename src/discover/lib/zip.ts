// Reading the files inside a .zip, as Spotify, Google Takeout and Apple deliver people's data, without
// unpacking it first. Only the parts needed are read from the file, so a large export doesn't have to
// fit in memory. Stored and deflated entries are read with the browser's own DecompressionStream.
// Safe to import from client components.

/** Why a zip couldn't be read, in words for the person who chose it. */
export class ZipError extends Error {}

export type ZipEntry = { name: string; size: number; read: () => Promise<Uint8Array> };

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** The end record is 22 bytes, after which a comment of up to 65,535 bytes may follow. */
const TAIL = 22 + 0xffff;

async function bytesOf(blob: Blob, from: number, to: number): Promise<DataView> {
  return new DataView(await blob.slice(from, to).arrayBuffer());
}

async function inflate(data: Blob): Promise<Uint8Array> {
  const stream = data.stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const names = new TextDecoder();

/** The files in a zip (folders and locked files left out), each read when asked. */
export async function zipEntries(blob: Blob): Promise<ZipEntry[]> {
  const start = Math.max(0, blob.size - TAIL);
  const tail = await bytesOf(blob, start, blob.size);
  let end = -1;
  for (let at = tail.byteLength - 22; at >= 0; at--)
    if (tail.getUint32(at, true) === END) {
      end = at;
      break;
    }
  if (end < 0) throw new ZipError("That isn’t a zip file Song Nexus can read.");
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff)
    throw new ZipError("That zip is too large to read here. Unzip it and choose the files inside instead.");

  const directory = await bytesOf(blob, offset, offset + size);
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > directory.byteLength || directory.getUint32(at, true) !== CENTRAL)
      throw new ZipError("That zip file is damaged.");
    const flags = directory.getUint16(at + 8, true);
    const method = directory.getUint16(at + 10, true);
    const packed = directory.getUint32(at + 20, true);
    const unpacked = directory.getUint32(at + 24, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extra = directory.getUint16(at + 30, true);
    const comment = directory.getUint16(at + 32, true);
    const local = directory.getUint32(at + 42, true);
    const name = names.decode(new Uint8Array(directory.buffer, directory.byteOffset + at + 46, nameLength));
    at += 46 + nameLength + extra + comment;
    // Folders hold nothing to read, and locked entries can't be read without their password.
    if (name.endsWith("/") || flags & 1) continue;
    entries.push({
      name,
      size: unpacked,
      read: async () => {
        const header = await bytesOf(blob, local, local + 30);
        if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL) throw new ZipError("That zip file is damaged.");
        const from = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        const data = blob.slice(from, from + packed);
        if (method === 0) return new Uint8Array(await data.arrayBuffer());
        if (method === 8) return inflate(data);
        throw new ZipError(`${name} is packed in a way Song Nexus can’t read. Unzip it and choose the file itself.`);
      },
    });
  }
  return entries;
}
