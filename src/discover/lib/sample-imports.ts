// Sample data files for demos: one click imports them through the same reading and matching as a
// person's own file, and the import says it is made up. Built in the browser; nothing is fetched.
// Safe for the browser.
import type { AppId } from "./music-apps";

/** Shown with the import, beside what kind of data it was. */
export const SAMPLE_KIND = "sample data, made up";

/** A made-up listener's YouTube Music channels and how many times each was played. */
const YOUTUBE_PLAYS: [channel: string, plays: number][] = [
  ["The Weeknd - Topic", 34],
  ["Bad Bunny - Topic", 29],
  ["SZA - Topic", 26],
  ["Dua Lipa - Topic", 22],
  ["Billie Eilish - Topic", 19],
  ["Kendrick Lamar - Topic", 17],
  ["Doja Cat - Topic", 15],
  ["Tame Impala - Topic", 13],
  ["Frank Ocean - Topic", 12],
  ["Arctic Monkeys - Topic", 10],
  ["Tyler, The Creator - Topic", 9],
  ["Coldplay - Topic", 8],
  ["RihannaVEVO", 7],
  ["Peso Pluma - Topic", 6],
  ["Ed Sheeran - Topic", 5],
];

/** Plays spread over the 120 days to the end of November 2026, the same every time. */
const LAST_DAY = Date.UTC(2026, 10, 30, 21);
const DAY_MS = 24 * 60 * 60 * 1000;

/** Google Takeout's watch-history.json: YouTube Music plays, and a few YouTube videos it leaves out. */
export function youtubeTakeout(): object[] {
  const plays = YOUTUBE_PLAYS.flatMap(([channel, count], a) =>
    Array.from({ length: count }, (_, n) => ({
      header: "YouTube Music",
      title: `Watched a song by ${channel}`,
      titleUrl: "https://music.youtube.com/",
      subtitles: [{ name: channel }],
      time: new Date(LAST_DAY - ((a * 7 + n * 11) % 120) * DAY_MS).toISOString(),
      products: ["YouTube"],
    })),
  );
  const videos = ["Cooking pasta", "Lecture recording", "Cat compilation"].map((title, n) => ({
    header: "YouTube",
    title: `Watched ${title}`,
    subtitles: [{ name: "Some channel" }],
    time: new Date(LAST_DAY - n * DAY_MS).toISOString(),
    products: ["YouTube"],
  }));
  return [...plays, ...videos];
}

/** The sample file for each app that has one, as a person would choose it. */
export const SAMPLE_FILES: Partial<Record<AppId, () => File>> = {
  "youtube-music": () =>
    new File([JSON.stringify(youtubeTakeout())], "watch-history.json", { type: "application/json" }),
};
