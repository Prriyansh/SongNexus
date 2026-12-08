// Fixed randomness: the same seed always gives the same order, so a day's games and the stories are
// the same for everyone. Not for anything secret.

/** A number from a text, to seed the shuffle. */
export function hashOf(text: string): number {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Fixed random numbers from 0 up to 1 (mulberry32): the same seed always gives the same ones. */
export function randomOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fixed shuffle: the same seed always gives the same order. */
export function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  const next = randomOf(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
