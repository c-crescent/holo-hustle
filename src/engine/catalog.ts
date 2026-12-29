import data from '../data/cards.json';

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
}

const setName = new Map(data.sets.map(s => [s.id, s.name]));

export const PRODUCTS: Product[] = [
  ...data.sets.map(s => ({
    id: `${s.id}-pack`, name: `${s.name} booster pack`, set: s.id, setName: s.name, num: 0,
    rarity: 'pack' as Rarity, type: 'Pack', art: null, cents: s.packCents,
  })),
  ...data.cards.map(c => ({ ...c, rarity: c.rarity as Rarity, setName: setName.get(c.set)! })),
];

export const BY_ID = new Map(PRODUCTS.map(p => [p.id, p]));
export const SETS = data.sets.map(s => ({ id: s.id, name: s.name }));
