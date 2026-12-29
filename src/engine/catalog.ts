import data from '../data/cards.json';
import { CONFIG } from './config';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'holo' | 'shining' | 'pack';

/** Anything that can be bought or sold: a single card or a sealed pack. */
export interface Product {
  id: string;
  name: string;
  set: string;
  setName: string;
  num: number;
  rarity: Rarity;
  type: string;
  art: string | null;
  /** Starting price in 1999 cents. */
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
/** Every set in the order it came out. `from` is the hour that happens, long ago for the ones the game starts with. */
export const SETS = data.sets.map(s => {
  const from = Math.round((Date.parse(s.released) - CONFIG.startDate) / 3_600_000);
  return { id: s.id, name: s.name, color: s.color, logo: s.logo, cover: s.cover, year: Number(s.released.slice(0, 4)), from: from > 0 ? from : -Infinity };
});
export type CardSet = (typeof SETS)[number];

const views = SETS.map((_, i) => {
  const sets = SETS.slice(0, i + 1), products = PRODUCTS.filter(p => sets.some(s => s.id === p.set));
  return { sets, products, byRarity: Object.groupBy(products, p => p.rarity) as Record<Rarity, Product[]>, stocked: sets.slice(-CONFIG.stockedSets), retired: sets.slice(0, -CONFIG.stockedSets) };
});
/** What is out at this point of the game. Shops stock the newest sets, and older ones are out of print. */
export const out = (g: { hour: number }) => views[SETS.findLastIndex(s => s.from <= g.hour)];
/** Cards of a rarity that are out now. Only some sets have shining cards, so before those it gives holos. */
export const pool = (g: { hour: number }, r: Rarity) => out(g).byRarity[r] ?? out(g).byRarity.holo;
/** The next set to come out, if there is one. */
export const nextSet = (g: { hour: number }) => SETS.find(s => s.from > g.hour);
