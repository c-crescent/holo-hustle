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
const START = new Date(CONFIG.startDate).getUTCFullYear();
/**
 * Every set in the order it comes out in the game. `line` is the year its line starts from, `year` the one it really came
 * out in, and `from` the hour it comes out, long ago for the ones the game starts with.
 */
export const SETS = data.sets.map(s => {
  const line = 'line' in s ? s.line as number : START, year = Number(s.released.slice(0, 4));
  const day = Date.parse(`${year - line + START}${s.released.slice(4)}`), from = Math.round((day - CONFIG.startDate) / 3_600_000);
  return { id: s.id, name: s.name, color: s.color, logo: s.logo, cover: s.cover, line, year, day, from: from > 0 ? from : -Infinity };
}).sort((a, b) => a.day - b.day);
export type CardSet = (typeof SETS)[number];

const views = SETS.map((_, i) => {
  const sets = SETS.slice(0, i + 1), products = PRODUCTS.filter(p => sets.some(s => s.id === p.set));
  const stocked = sets.filter(s => sets.filter(o => o.line === s.line).slice(-CONFIG.stockedSets).includes(s));
  const byRarity = Object.groupBy(products, p => p.rarity) as Record<Rarity, Product[]>, offered = Object.groupBy(products.filter(p => !p.scarce), p => p.rarity) as Record<Rarity, Product[]>;
  return { sets, products, byRarity, offered, stocked, retired: sets.filter(s => !stocked.includes(s)) };
});
/** What is out at this point of the game. Shops stock the newest sets, and older ones are out of print. */
export const out = (g: { hour: number }) => views[SETS.findLastIndex(s => s.from <= g.hour)];
/** Cards of a rarity that are out now. Only some sets have shining cards, so before those it gives holos. */
export const pool = (g: { hour: number }, r: Rarity) => out(g).offered[r] ?? out(g).offered.holo;
/** The set that leaves the shops when this one comes out, if there is one. */
export const replaced = (s: CardSet): CardSet | undefined => { const line = SETS.filter(o => o.line === s.line); return line[line.indexOf(s) - CONFIG.stockedSets]; };
/** What comes out next: usually one set, sometimes two on the same day, or none. */
export const nextSets = (g: { hour: number }) => { const next = SETS.find(s => s.from > g.hour); return SETS.filter(s => s.from === next?.from); };
