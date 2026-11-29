// The music someone liked on YouTube, read in the browser with their permission (Google's token client,
// read-only, an hour at a time). YouTube's API terms ask that its data be shown with YouTube's name and
// links back, and not combined with other data: it is shown in its own panel, linked to each song on
// YouTube Music, and never stored or mixed with other apps' listening. Safe for client components.
import { artistOfChannel } from "./imports";

export const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
/** Pages of 50 likes read, newest first. */
export const LIKED_PAGES = 4;

export class YouTubeError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type LikedSong = { id: string; title: string; artist: string; image: string | null; url: string };

const field = (value: unknown, key: string): unknown =>
  value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** A like is music when YouTube files it under Music, or it comes from an artist's own Topic channel. */
export function isMusic(snippet: unknown): boolean {
  return field(snippet, "categoryId") === "10" || / - Topic$/.test(textOf(field(snippet, "channelTitle")));
}

function imageOf(thumbnails: unknown): string | null {
  const url = textOf(field(field(thumbnails, "medium"), "url")) || textOf(field(field(thumbnails, "default"), "url"));
  return url.startsWith("https://i.ytimg.com/") ? url : null;
}

type Fetch = typeof fetch;

export async function likedMusic(token: string, fetchImpl: Fetch = fetch, pages = LIKED_PAGES): Promise<LikedSong[]> {
  const songs: LikedSong[] = [];
  let pageToken = "";
  for (let page = 0; page < pages; page++) {
    const params = new URLSearchParams({ part: "snippet", myRating: "like", maxResults: "50" });
    if (pageToken) params.set("pageToken", pageToken);
    let response: Response;
    try {
      response = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?${params}`, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      throw new YouTubeError("YouTube didn’t answer. Try again in a moment.", 0);
    }
    if (response.status === 401) throw new YouTubeError("Your YouTube sign-in ran out. Connect again.", 401);
    if (response.status === 403)
      throw new YouTubeError("YouTube didn’t let this site read your likes. Its YouTube connection may not be fully set up.", 403);
    if (!response.ok) throw new YouTubeError("YouTube didn’t answer. Try again in a moment.", response.status);
    const data: unknown = await response.json();
    for (const item of Array.isArray(field(data, "items")) ? (field(data, "items") as unknown[]) : []) {
      const snippet = field(item, "snippet");
      const id = textOf(field(item, "id"));
      if (!id || !isMusic(snippet)) continue;
      songs.push({
        id,
        title: textOf(field(snippet, "title")),
        artist: artistOfChannel(textOf(field(snippet, "channelTitle"))),
        image: imageOf(field(snippet, "thumbnails")),
        url: `https://music.youtube.com/watch?v=${encodeURIComponent(id)}`,
      });
    }
    pageToken = textOf(field(data, "nextPageToken"));
    if (!pageToken) break;
  }
  return songs;
}
