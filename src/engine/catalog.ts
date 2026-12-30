import data from '../data/cards.json';
import { CONFIG } from './config';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'holo' | 'shining' | 'double' | 'illustration' | 'ultra' | 'secret' | 'pack';
/** A holo or anything better. */
export const isHolo = (r: Rarity) => r !== 'common' && r !== 'uncommon' && r !== 'rare' && r !== 'pack';
/** Cards that are extras. A set is complete without them. */
export const isExtra = (r: Rarity) => r === 'shining' || r === 'illustration' || r === 'ultra' || r === 'secret';

/** Anything that can be bought or sold: a single card or a sealed pack. */
export interface Product {
  id: string;
  name: string;
  set: string;
  setName: string;
  /** Bonus cards have a letter in it, such as TG05. */
  num: number | string;
  rarity: Rarity;
  type: string;
  art: string | null;
  /** Hardly any pack has one, and strangers never offer one. */
  scarce?: boolean;
  /** Starting price in cents. */
  cents: number;
  /** The price in the data, before the balance boost. */
  dataCents: number;
}

const setName = new Map(data.sets.map(s => [s.id, s.name]));

const startPrice = (cents: number, r: Rarity) => Math.max(CONFIG.priceFloor[r], cents + CONFIG.priceBoost[r]);

export const PRODUCTS: Product[] = [
  ...data.sets.map(s => ({
    id: `${s.id}-pack`, name: `${s.name} booster pack`, set: s.id, setName: s.name, num: 0,
    rarity: 'pack' as Rarity, type: 'Pack', art: null, cents: s.packCents, dataCents: s.packCents,
  })),
  ...data.cards.map(c => ({ ...c, dataCents: c.cents, cents: startPrice(c.cents, c.rarity as Rarity), rarity: c.rarity as Rarity, setName: setName.get(c.set)! })),
];

/** Card types with their colours. People collect the loved ones. */
export const TYPES: { name: string; color: string; loved?: boolean }[] = data.types;
export const LOVED = TYPES.filter(t => t.loved !== false).map(t => t.name);

export const BY_ID = new Map(PRODUCTS.map(p => [p.id, p]));
const START = new Date(CONFIG.startDate).getUTCFullYear(), HOUR = 3_600_000, WEEK = 168;
/**
 * Every set in the order it first comes out in the game. `line` is the year its line starts from, `year` the one it really
 * came out in, and `from` the hour it first comes out, which is below 0 for the ones the game starts with. Each line is a
 * loop: after its newest set the oldest comes back, so every set is printed again `every` so many hours. The gap before a
 * line starts over is as long as its gaps are on average. A line that never lets a set go has nothing to bring back.
 */
export const SETS = data.sets.map(s => {
  const line = 'line' in s ? s.line as number : START, year = Number(s.released.slice(0, 4));
  const from = Math.round((Date.parse(`${year - line + START}${s.released.slice(4)}`) - CONFIG.startDate) / HOUR);
  return { id: s.id, name: s.name, color: s.color, logo: s.logo, cover: s.cover, line, year, from, every: Infinity };
}).sort((a, b) => a.from - b.from);
export type CardSet = (typeof SETS)[number];
const LINES = Object.groupBy(SETS, s => s.line) as Record<number, CardSet[]>;
for (const line of Object.values(LINES)) if (line.length > CONFIG.stockedSets) {
  const span = line.at(-1)!.from - line[0].from, every = Math.round(span * line.length / (line.length - 1) / WEEK) * WEEK;
  for (const s of line) s.every = every;
}

/** The hour a set last came out or came back, if it has been out at all. */
export const lastPrint = (s: CardSet, hour: number): number | undefined =>
  hour < s.from ? undefined : s.every === Infinity ? s.from : s.from + Math.floor((hour - s.from) / s.every) * s.every;
/** The hour it comes out or comes back next. */
export const nextPrint = (s: CardSet, hour: number): number => { const last = lastPrint(s, hour); return last === undefined ? s.from : last + s.every; };

const products = SETS.map((_, i) => {
  const sets = SETS.slice(0, i + 1), ids = new Set(sets.map(s => s.id)), products = PRODUCTS.filter(p => ids.has(p.set));
  const byRarity = Object.groupBy(products, p => p.rarity) as Record<Rarity, Product[]>, offered = Object.groupBy(products.filter(p => !p.scarce), p => p.rarity) as Record<Rarity, Product[]>;
  return { sets, products, byRarity, offered };
});
function look(hour: number) {
  const known = products[SETS.findLastIndex(s => s.from <= hour)], last = (s: CardSet) => lastPrint(s, hour)!;
  const newest = known.sets.toSorted((a, b) => last(a) - last(b));
  const stocked = newest.filter(s => newest.filter(o => o.line === s.line).slice(-CONFIG.stockedSets).includes(s));
  return { ...known, stocked, retired: known.sets.filter(s => !stocked.includes(s)) };
}
let seen = { from: 0, until: 0, view: look(0) };
/** What is out at this point of the game. Shops stock the sets that came out or came back last, newest at the end, and the others are out of print. */
export function out(g: { hour: number }) {
  const hour = Math.max(0, g.hour);   // the past of a new game knows the sets it starts with
  if (hour < seen.from || hour >= seen.until) seen = { from: hour, until: Math.min(...SETS.map(s => nextPrint(s, hour))), view: look(hour) };
  return seen.view;
}
/** Cards of a rarity that are out now. Only some sets have shining cards, so before those it gives holos. */
export const pool = (g: { hour: number }, r: Rarity) => out(g).offered[r] ?? out(g).offered.holo;
/** The set that leaves the shops when this one comes out or comes back at that hour, if there is one. */
export function replaced(s: CardSet, hour: number): CardSet | undefined {
  const line = LINES[s.line], i = line.indexOf(s) - CONFIG.stockedSets;
  return i >= 0 ? line[i] : hour > s.from ? line.at(i) : undefined;
}
/** What comes out or comes back next, and when: usually one set, sometimes two on the same day. */
export function nextSets(g: { hour: number }): { at: number; sets: CardSet[] } {
  const at = Math.min(...SETS.map(s => nextPrint(s, g.hour)));
  return { at, sets: at === Infinity ? [] : SETS.filter(s => nextPrint(s, g.hour) === at) };
}
