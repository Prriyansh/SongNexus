// Around You's sample communities: made-up members, so a demo has a campus and a country with charts
// before real people join. On unless AROUND_YOU_SAMPLES=0, and every view they're in says how many
// members are made up. Nothing is stored: the members are worked out the same way on every request,
// and real members who join are counted beside them. Server only.
import { hashOf, randomOf } from "./random";

type Env = Record<string, string | undefined>;

/** An artist (MusicBrainz ID) and how likely a member is to name them now and a week ago (0: not at all). */
type Taste = [id: string, now: number, before: number];

type Sample = {
  /** How many made-up members. */
  members: number;
  /** Each member names this many artists or more, up to `most`. */
  fewest: number;
  most: number;
  taste: Taste[];
};

export const SAMPLES: Record<string, Sample> = {
  // UW–Madison: Midwest indie and country beside the usual pop and rap, with Bon Iver from Eau Claire.
  "campus:wisc.edu": {
    members: 48,
    fewest: 8,
    most: 20,
    taste: [
      ["a2a3f910-b188-43e7-81d0-f1ac2a2f3e12", 10, 10], // Noah Kahan
      ["51e90731-08c0-4f60-89b6-5b78e5844de8", 9, 10], // Zach Bryan
      ["20244d07-534f-4eff-b4d4-930878889970", 9, 9], // Taylor Swift
      ["437a0e49-c6ae-42f6-a6c1-84f25ed366bc", 8, 8], // Bon Iver
      ["272989c8-5535-492d-a25c-9f58803e027f", 8, 7], // SZA
      ["1882fe91-cdd9-49c9-9956-8e06a3810bd4", 8, 4], // Sabrina Carpenter
      ["56a55378-f155-48de-80a5-d80104221267", 7, 2], // Chappell Roan
      ["2077273e-eaa1-4f49-903c-f286ededecb9", 7, 8], // Morgan Wallen
      ["381086ea-f511-4aba-bdf9-71c753dc5077", 7, 4], // Kendrick Lamar
      ["a0e8a1b1-5f8f-475a-a253-17415c17d0ff", 6, 7], // Mac Miller
      ["e520459c-dff4-491d-a6e4-c97be35e0044", 6, 6], // Frank Ocean
      ["f6beac20-5dfe-4d1f-ae02-0b0a740aafd6", 6, 5], // Tyler, The Creator
      ["6925db17-f35e-42f3-a4eb-84ee6bf5d4b0", 6, 7], // Olivia Rodrigo
      ["96855c21-b832-4366-ba12-0d2330c36a86", 5, 6], // Phoebe Bridgers
      ["c20ee61f-071f-4e65-9c81-45ee931a54ce", 5, 6], // Luke Combs
      ["f4abc0b5-3f7a-4eff-8f78-ac078dbce533", 5, 5], // Billie Eilish
      ["bca46a0c-25c9-42ca-98c2-e64c8a5e337e", 4, 4], // Fred again..
      ["ada7a83c-e3e1-40f1-93f9-3e73dbc9298a", 4, 5], // Arctic Monkeys
      ["63aa26c3-d59b-4da4-84ac-716b54f1ef4d", 4, 4], // Tame Impala
      ["b7539c32-53e7-4908-bda3-81449c367da6", 4, 4], // Lana Del Rey
      ["7eb1ce54-a355-41f9-8d68-e018b096d427", 3, 6], // Harry Styles
      ["9fff2f8a-21e6-47de-a2b8-7f449929d43f", 3, 6], // Drake
      ["e4a51f17-a57b-47b1-b37b-f552d0f8e9e6", 4, 4], // Travis Scott
      ["b1e26560-60e5-4236-bbdb-9aa5a8d5ee19", 4, 5], // Post Malone
      ["b29020d6-5dbf-4c99-b16f-c009f8a712ff", 3, 3], // Steve Lacy
      ["883cbf1f-dcaa-4d17-b9ed-394e1fdabc87", 3, 3], // Rex Orange County
      ["9f75277c-b283-4846-ac8c-f932255cd0ac", 3, 0], // Doechii
      ["d1393ecb-431b-4fde-a6ea-d769f2f040cb", 3, 3], // Kacey Musgraves
      ["71d58182-aa37-4c04-b21a-efe46ea0f221", 3, 3], // Chris Stapleton
      ["bd13909f-1c29-4c27-a874-d4aaf27c5b1a", 3, 3], // Fleetwood Mac
      ["58e235fc-f6ea-4614-9ed4-9855a5665ae1", 2, 2], // Bleachers
      ["a74b1b7f-71a5-4011-9441-d0b5e4122711", 2, 3], // Radiohead
      ["59db3d82-86ea-451f-881f-dffc8ec387c9", 2, 4], // Metro Boomin
      ["8fb5370b-9568-4b61-9da5-2aa12c9928db", 1, 3], // Lizzo
      ["d0c7656d-8169-4f77-9dbe-b8f24e40105d", 2, 2], // Kali Uchis
      ["201412c6-7ced-472b-87a9-9259ec3c07d3", 2, 2], // Brent Faiyaz
    ],
  },
  // The United States: the mainstream, country and Latin included.
  "country:US": {
    members: 120,
    fewest: 6,
    most: 18,
    taste: [
      ["20244d07-534f-4eff-b4d4-930878889970", 10, 10], // Taylor Swift
      ["2077273e-eaa1-4f49-903c-f286ededecb9", 9, 9], // Morgan Wallen
      ["381086ea-f511-4aba-bdf9-71c753dc5077", 9, 5], // Kendrick Lamar
      ["9fff2f8a-21e6-47de-a2b8-7f449929d43f", 7, 9], // Drake
      ["272989c8-5535-492d-a25c-9f58803e027f", 8, 8], // SZA
      ["1882fe91-cdd9-49c9-9956-8e06a3810bd4", 8, 5], // Sabrina Carpenter
      ["51e90731-08c0-4f60-89b6-5b78e5844de8", 7, 7], // Zach Bryan
      ["89aa5ecb-59ad-46f5-b3eb-2d424e941f19", 7, 7], // Bad Bunny
      ["f4abc0b5-3f7a-4eff-8f78-ac078dbce533", 6, 6], // Billie Eilish
      ["b1e26560-60e5-4236-bbdb-9aa5a8d5ee19", 6, 6], // Post Malone
      ["c8b03190-306c-4120-bb0b-6f2ebfc06ea9", 6, 6], // The Weeknd
      ["f4fdbb4c-e4b7-47a0-b83b-d91bbfcfa387", 6, 6], // Ariana Grande
      ["6925db17-f35e-42f3-a4eb-84ee6bf5d4b0", 6, 6], // Olivia Rodrigo
      ["56a55378-f155-48de-80a5-d80104221267", 6, 2], // Chappell Roan
      ["e4a51f17-a57b-47b1-b37b-f552d0f8e9e6", 5, 5], // Travis Scott
      ["c20ee61f-071f-4e65-9c81-45ee931a54ce", 5, 5], // Luke Combs
      ["859d0860-d480-4efd-970c-c05d5f1776b8", 5, 6], // Beyoncé
      ["a2a3f910-b188-43e7-81d0-f1ac2a2f3e12", 5, 5], // Noah Kahan
      ["afb680f2-b6eb-4cd7-a70b-a63b25c763d5", 5, 3], // Bruno Mars
      ["650e7db6-b795-4eb5-a702-5ea2fc46c848", 5, 3], // Lady Gaga
      ["5df62a88-cac9-490a-b62c-c7c88f4020f4", 4, 4], // Doja Cat
      ["b7539c32-53e7-4908-bda3-81449c367da6", 4, 4], // Lana Del Rey
      ["f6beac20-5dfe-4d1f-ae02-0b0a740aafd6", 4, 4], // Tyler, The Creator
      ["48262e82-db9f-4a92-b650-dfef979b73ec", 4, 4], // Future
      ["75e4f8ef-34c3-44fd-8467-88a7d9599f77", 4, 4], // Peso Pluma
      ["59db3d82-86ea-451f-881f-dffc8ec387c9", 3, 5], // Metro Boomin
      ["37b2cb82-ef79-4d46-a184-a549450aa231", 3, 3], // 21 Savage
      ["f24df11a-7e35-4979-a4db-a3b2a170ce27", 3, 3], // Jason Aldean
      ["a62e299b-4707-4ff5-ad53-d80b2b03319d", 3, 3], // Kane Brown
      ["e0140a67-e4d1-4f13-8a01-364355bee46e", 3, 3], // Justin Bieber
      ["1036b808-f58c-4a3e-b461-a2c4492ecf1b", 3, 3], // Nicki Minaj
      ["ee27b2d8-648c-4a9d-a68c-e55066959975", 3, 3], // Megan Thee Stallion
      ["875203e1-8e58-4b86-8dcb-7190faf411c5", 3, 3], // J. Cole
      ["f9133869-f87c-459c-9aa7-2f176cda7e06", 3, 1], // Tate McRae
      ["73e5e69d-3554-40d8-8516-00cb38737a1c", 3, 3], // Rihanna
      ["b8a7c51f-362c-4dcb-a259-bc6e0095f0a6", 3, 3], // Ed Sheeran
      ["6f1a58bf-9b1b-49cf-a44a-6cefad7ae04f", 3, 3], // Dua Lipa
      ["cc197bad-dc9c-440d-a5b5-d52ba2e14234", 3, 3], // Coldplay
      ["7eb1ce54-a355-41f9-8d68-e018b096d427", 3, 3], // Harry Styles
      ["9f75277c-b283-4846-ac8c-f932255cd0ac", 3, 0], // Doechii
      ["2f3c4d70-0462-40da-bba3-0aec5772c556", 2, 2], // Cardi B
      ["134cb0bc-06fa-42f7-8078-b0c858349975", 2, 3], // Jack Harlow
      ["8837b875-3689-4646-b3fd-d8b53815c7a8", 2, 3], // Lil Uzi Vert
    ],
  },
};

/** Whether this deployment shows the sample communities: yes, unless AROUND_YOU_SAMPLES=0. */
export const samplesOn = (env: Env = process.env) => env.AROUND_YOU_SAMPLES !== "0";

/** The community Around You opens on when the address names none: UW–Madison's sample, while samples are on. */
export const firstSample = (env: Env = process.env) => (samplesOn(env) ? "campus:wisc.edu" : null);

/** The sample communities' IDs, or none when they're off. */
export const sampleIds = (env: Env = process.env) => (samplesOn(env) ? Object.keys(SAMPLES) : []);

/** Made-up members' artists, now and a week ago; null for a community without samples, or with them off. */
export type SampleLists = { now: string[][]; before: string[][] };

/** The artists `n` names, most likely first. The same random numbers both weeks, so most stay. */
function namedBy(id: string, sample: Sample, n: number): { now: string[]; before: string[] } {
  const next = randomOf(hashOf(`${id}:${n}`));
  const count = sample.fewest + Math.floor(next() * (sample.most - sample.fewest + 1));
  // A weighted draw without replacement (Efraimidis–Spirakis): the largest u^(1/weight) are picked.
  const draws = sample.taste.map(([artist, now, before]) => ({ artist, u: next(), now, before }));
  const pick = (weight: "now" | "before") =>
    draws
      .filter((d) => d[weight] > 0)
      .map((d) => ({ artist: d.artist, key: d.u ** (1 / d[weight]) }))
      .sort((x, y) => y.key - x.key)
      .slice(0, count)
      .map((d) => d.artist);
  return { now: pick("now"), before: pick("before") };
}

export function sampleOf(id: string, env: Env = process.env): SampleLists | null {
  if (!samplesOn(env) || !Object.hasOwn(SAMPLES, id)) return null;
  const sample = SAMPLES[id];
  const members = Array.from({ length: sample.members }, (_, n) => namedBy(id, sample, n));
  return { now: members.map((m) => m.now), before: members.map((m) => m.before) };
}
