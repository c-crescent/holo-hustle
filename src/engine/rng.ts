/** Seeded random numbers (mulberry32). The seed lives in the saved game, so runs can be replayed. */
export interface HasRng { rng: number }

export function rand(s: HasRng): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const between = (s: HasRng, lo: number, hi: number) => lo + (hi - lo) * rand(s);
export const pick = <T>(s: HasRng, xs: readonly T[]): T => xs[Math.floor(rand(s) * xs.length)];

/** A normally distributed number with mean 0 and standard deviation 1. */
export const normal = (s: HasRng) =>
  Math.sqrt(-2 * Math.log(1 - rand(s))) * Math.cos(2 * Math.PI * rand(s));

/** Turns a rate per day into a yes or no for one hour. */
export const happens = (s: HasRng, perDay: number) => rand(s) < 1 - Math.exp(-perDay / 24);
