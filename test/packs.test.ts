import { expect, it } from 'vitest';
import { out, BY_ID, SETS, type Rarity } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { bulkPrice, buyPacks, fee, guidePrice, level, newGame, openPack, PACKS, sell, sellBulk, slots, spares, step, type Game, type Item, weekly } from '../src/engine/game';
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

it('holds commons, uncommons and one better card from its own set, with no repeats', () => {
  for (const [seed, { id }] of SETS.entries()) for (let i = 0, g = fresh(seed); i < 50; i++) {
    g.items = [];
    const cards = open(g, id), got = rarities(cards), { common, uncommon, holo, last } = PACKS[id];
    expect(got.slice(0, -1)).toEqual([...Array<Rarity>(common).fill('common'), ...Array<Rarity>(uncommon).fill('uncommon'), ...Array<Rarity>(holo).fill('holo')]);
    expect(last.map(([r]) => r)).toContain(got.at(-1));
    expect(cards.every(c => BY_ID.get(c.product)!.set === id)).toBe(true);
    expect(new Set(cards.map(c => c.product)).size).toBe(cards.length);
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

/** What a pack bought at guide price earns after fees, as a share of its price. */
function profit(g: Game, set: string): number {
  const price = guidePrice(g, `${set}-pack`), cards = open(g, set, price), top = guidePrice(g, cards.at(-1)!.product);
  g.items = [];
  return (bulkPrice(g, cards.slice(0, -1)) + top - fee(g, top)) / price - 1;
}

it('pays off to open packs from every set, now and after two years', () => {
  // Many games with a few packs each, so that one unlucky market doesn't decide the result.
  const games = Array.from({ length: 16 }, (_, i) => newGame(11 + i)), packs = 100;
  for (const years of [0, 2]) {
    for (const g of games) for (let h = 0; h < years * 8760; h++) step(g);
    for (const { id } of out(games[0]).stocked) {
      const all = games.flatMap(g => Array.from({ length: packs }, () => profit(g, id)));
      const days = Array.from({ length: all.length / 5 }, (_, i) => all.slice(i * 5, i * 5 + 5).reduce((a, b) => a + b) / 5).sort((a, b) => a - b);
      expect(all.reduce((a, b) => a + b) / all.length).toBeGreaterThan(0.1);
      expect(days[Math.floor(days.length / 10)]).toBeGreaterThan(-0.2);
    }
  }
}, 180_000);   // plays 32 years, about 25 seconds here and twice that on a busy server

it('sells commons and uncommons in one go, and nothing else', () => {
  const g = fresh(), cards = open(g), extra = spares(g), price = bulkPrice(g, extra);
  expect(extra).toEqual(cards.slice(0, 10));
  expect(sellBulk(g, cards.map(c => c.id))).toBeNull();
  expect(g.cash).toBe(start.cash + price);
  expect(g.items).toEqual([cards[10]]);
  expect(sellBulk(g, cards.map(c => c.id))).not.toBeNull();
  expect(sell(g, cards[10].id, 500)).toBeNull();
});

it('moves older saves to the new prices once', () => {
  const old = JSON.parse(serialize(fresh()));
  delete old.prices;
  for (const p of out({ hour: 0 }).products) for (const k of ['base', 'guide']) old.markets[p.id][k] = p.dataCents;
  const g = restore(JSON.stringify(old))!;
  for (const p of out({ hour: 0 }).products) expect(g.markets[p.id].guide).toBeCloseTo(p.cents, 6);
  expect(restore(serialize(g))).toEqual(g);
});

it('sells packs from the store until they run out, and restocks every week', () => {
  const g = fresh();
  g.cash = 10_000; g.store.base2 = 2;
  const price = guidePrice(g, 'base2-pack');
  expect(buyPacks(g, 'base2', 2)).toBeNull();
  expect(g.cash).toBe(10_000 - 2 * price);
  expect(g.items).toHaveLength(2);
  expect(typeof openPack(g, g.items[0].id)).toBe('object');
  for (const [set, n] of [['base2', 1], ['base1', 3], ['base1', 0], ['base1', -1], ['nope', 1]] as [string, number][])
    expect(buyPacks(g, set, n)).not.toBeNull();
  for (let h = 0; h < 168; h++) step(g);
  expect(Object.keys(g.store).sort()).toEqual(['base1', 'base2', 'base3', 'swsh10', 'swsh10.5', 'swsh11']);
  expect(g.store).toEqual(weekly(g));
  g.cash = 1;
  expect(buyPacks(g, 'base1', 1)).not.toBeNull();
});

it('earns reputation by the value of what is sold, which unlocks more', () => {
  const g = fresh(), [, second] = CONFIG.reputation;
  buyPacks(g, 'base1', 1);
  g.items = [];
  g.sold = second.sold - 100;
  const cards = open(g);
  expect(level(g)).toBe(0);
  expect(sellBulk(g, cards.map(c => c.id))).toBeNull();
  expect(level(g)).toBe(1);
  expect(slots(g)).toBe(second.slots);
  expect(g.store).toEqual({ ...weekly(g), base1: second.packs - 1 });
  for (let h = 0; h < 168; h++) step(g);
  expect(g.store).toEqual(weekly(g));
  expect(restore(serialize(g))).toEqual(g);
});

it('gives older saves the reputation their history shows', () => {
  const g = fresh();
  sellBulk(g, open(g).map(c => c.id));
  const { store, sold, ...old } = JSON.parse(serialize(g));
  expect(restore(JSON.stringify(old))).toMatchObject({ sold: g.sold, store: weekly(g) });
});

it('stocks a set that came out after the save', () => {
  const g = fresh(), old = JSON.parse(serialize(g));
  old.store = { base1: 0, base2: 1 };
  expect(restore(JSON.stringify(old))!.store).toEqual({ ...weekly(g), base1: 0, base2: 1 });
});

it('counts sales to the marketplace at their price', () => {
  const g = fresh(), top = open(g)[10];
  sell(g, top.id, 50);
  for (let h = 0; h < 24 * 60 && !g.sold; h++) step(g);
  expect(g.sold).toBe(50);
});
