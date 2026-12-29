import { expect, it } from 'vitest';
import { BY_ID, SETS, type Rarity } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { newGame, openPack, type Game, type Item } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';

const start = newGame(5);
const fresh = (seed = 5): Game => ({ ...structuredClone(start), rng: seed });
function open(g: Game, set = 'base1', cost = 499): Item[] {
  const id = g.nextId++;
  g.items.push({ id, product: `${set}-pack`, condition: 1, cost, arrives: g.hour });
  const cards = openPack(g, id);
  if (typeof cards === 'string') throw new Error(cards);
  return cards;
}
const rarities = (cards: Item[]) => cards.map(c => BY_ID.get(c.product)!.rarity);

it('holds 7 commons, 3 uncommons and a rare from its own set, with no repeats', () => {
  for (const { id } of SETS) for (let i = 0; i < 50; i++) {
    const cards = open(fresh(i), id), got = rarities(cards);
    expect(got.slice(0, 10)).toEqual([...Array<Rarity>(7).fill('common'), ...Array<Rarity>(3).fill('uncommon')]);
    expect(['rare', 'holo']).toContain(got[10]);
    expect(cards.every(c => BY_ID.get(c.product)!.set === id)).toBe(true);
    expect(new Set(cards.map(c => c.product)).size).toBe(11);
  }
});

it('has a holo in about 1 pack in 3', () => {
  const g = fresh(), packs = 6000;
  for (let i = 0; i < packs; i++) { open(g); g.items = []; }
  expect(g.packsOpened).toBe(packs);
  expect(Math.abs(g.holosPulled / packs - 1 / 3)).toBeLessThan(0.03);
});

it('always gives a holo within the first protected packs', () => {
  for (let seed = 0; seed < 300; seed++) {
    const g = fresh(seed);
    for (let i = 0; i < CONFIG.protectedPacks; i++) open(g);
    expect(g.holosPulled).toBeGreaterThan(0);
  }
});

it('swaps the pack for its cards and splits its cost between them exactly', () => {
  for (const cost of [0, 3, 499, 12_345]) {
    const g = fresh(cost), cards = open(g, 'base2', cost);
    expect(g.items).toEqual(cards);
    expect(cards.reduce((sum, c) => sum + c.cost, 0)).toBe(cost);
    expect(cards.every(c => c.cost >= 0)).toBe(true);
    expect(g.cash).toBe(start.cash);
  }
});

it('refuses packs in the post, single cards and packs already opened', () => {
  const g = fresh();
  g.items.push({ id: 901, product: 'base1-pack', condition: 1, cost: 1, arrives: g.hour + 1 }, { id: 902, product: 'base1-1', condition: 1, cost: 1, arrives: 0 });
  for (const id of [901, 902, 903]) expect(typeof openPack(g, id)).toBe('string');
  expect(g.items).toHaveLength(2);
  expect(g.packsOpened).toBe(0);
});

it('keeps the pack count in saves, and starts it at zero for older saves', () => {
  const g = fresh();
  open(g);
  expect(restore(serialize(g))!.packsOpened).toBe(1);
  const { packsOpened, holosPulled, ...old } = JSON.parse(serialize(g));
  expect(restore(JSON.stringify(old))).toMatchObject({ packsOpened: 0, holosPulled: 0 });
});
