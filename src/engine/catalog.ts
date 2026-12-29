import data from '../data/cards.json';
import { CONFIG } from './config';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'holo' | 'pack';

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

export const BY_ID = new Map(PRODUCTS.map(p => [p.id, p]));
export const SETS = data.sets.map(s => ({ id: s.id, name: s.name, year: s.year }));
