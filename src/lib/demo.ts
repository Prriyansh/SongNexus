// A sample friend for demos, made up and labelled as such wherever it shows. Friends' demo room code
// opens a room that already holds Sam's playlist, so joining with it works without storage and
// without a second person. Safe for the browser: no imports.

/** Friends' demo room code. It has an O, which real codes never do, so no real room can take it. */
export const DEMO_ROOM_CODE = "DEMO42";

const songs = (rows: [title: string, artist: string][]) => rows.map(([title, artist]) => ({ title, artist }));

/** The sample friend's playlist, already in the demo room. */
export const DEMO_FRIEND = {
  name: "Sam",
  songs: songs([
    ["HUMBLE.", "Kendrick Lamar"], ["Money Trees", "Kendrick Lamar"], ["Kill Bill", "SZA"], ["Snooze", "SZA"],
    ["Blinding Lights", "The Weeknd"], ["Save Your Tears", "The Weeknd"], ["Pink + White", "Frank Ocean"], ["Nights", "Frank Ocean"],
    ["Anti-Hero", "Taylor Swift"], ["Heat Waves", "Glass Animals"], ["See You Again", "Tyler, The Creator"], ["Get Lucky", "Daft Punk"],
  ]),
};

/** A sample playlist of your own, to try a map or join the demo room without a file. */
export const DEMO_MINE = {
  name: "You",
  songs: songs([
    ["vampire", "Olivia Rodrigo"], ["good 4 u", "Olivia Rodrigo"], ["Anti-Hero", "Taylor Swift"], ["cardigan", "Taylor Swift"],
    ["Kill Bill", "SZA"], ["Good Days", "SZA"], ["Espresso", "Sabrina Carpenter"], ["bad guy", "Billie Eilish"],
    ["Levitating", "Dua Lipa"], ["Motion Sickness", "Phoebe Bridgers"], ["Royals", "Lorde"], ["As It Was", "Harry Styles"],
  ]),
};
