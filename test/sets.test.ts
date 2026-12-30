import { expect, it } from 'vitest';
import { BY_ID, nextSet, out, SETS } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { buy, buyPacks, guidePrice, newGame, step, weekly, type Game } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';
import { endLease, order, setRepeat, setShelf, signLease } from '../src/engine/shop';

const start = newGame(5), [fourth, fifth] = [SETS[3], SETS[4]];
/** A rich, well-known player an hour before a set comes out. */
function before(set: { from: number }, shop = false): Game {
  const g = structuredClone(start);
  g.cash = 500_000; g.sold = CONFIG.reputation[4].sold;
  if (shop) signLease(g);
  while (g.hour < set.from - 1) step(g);
  return g;
}

it('starts with three sets, and nothing from the future', () => {
  const g = structuredClone(start);
  expect(out(g).sets.map(s => s.name)).toEqual(['Base Set', 'Jungle', 'Fossil']);
  expect(nextSet(g)!.name).toBe('Base Set 2');
  while (g.hour < 24 * 60) {
    step(g);
    for (const x of [...g.listings, ...g.auctions]) expect(out(g).sets.some(s => s.id === BY_ID.get(x.product)!.set)).toBe(true);
    for (const x of g.offers) for (const c of x.cards) expect(out(g).sets.some(s => s.id === BY_ID.get(c)!.set)).toBe(true);
  }
});

it('brings a new set to the shop, with prices that start high and settle', () => {
  const g = before(fourth);
  expect(g.markets['base4-4']).toBeUndefined();
  step(g);
  expect(g.log.some(e => e.kind === 'set')).toBe(true);
  expect(g.store).toHaveProperty(fourth.id, CONFIG.reputation[4].packs);
  expect(Object.keys(g.store)).toHaveLength(4);
  const cards = out(g).products.filter(p => p.set === fourth.id && p.rarity !== 'pack'), sum = () => cards.reduce((n, p) => n + guidePrice(g, p.id), 0), first = sum();
  expect(buyPacks(g, fourth.id, 1)).toBeNull();
  expect(restore(serialize(g))).toEqual(g);
  g.cup = { name: '', type: '', day: 1e6 };   // no tournament, which would push prices up again
  for (let h = 0; h < 24 * 60; h++) step(g);
  expect(sum()).toBeLessThan(first * 0.95);
  expect(g.listings.some(l => BY_ID.get(l.product)!.set === fourth.id)).toBe(true);
});

it('drops the oldest set once there are five, and sells it online for more and more', () => {
  const g = before(fifth);
  const usual = g.markets['base1-pack'].base;
  expect(g.listings.some(l => BY_ID.get(l.product)!.rarity === 'pack')).toBe(false);
  step(g);
  expect(Object.keys(g.store).sort()).toEqual(['base2', 'base3', 'base4', 'base5']);
  expect(buyPacks(g, 'base1', 1)).not.toBeNull();
  let online;
  for (let h = 0; h < 24 * 14; h++) { step(g); online ??= g.listings.find(l => l.product === 'base1-pack'); }
  expect(online).toBeDefined();
  const l = g.listings.find(x => x.product === 'base1-pack' && !x.item)!;
  g.cash = 1_000_000;
  expect(buy(g, l.id)).toBeNull();
  expect(g.items.at(-1)!.arrives).toBeGreaterThan(g.hour);
  expect(restore(serialize(g))).toEqual(g);
  for (let h = 0; h < 24 * 365; h++) step(g);
  expect(g.markets['base1-pack'].base).toBeGreaterThan(usual * 1.1);
  expect(g.store).toEqual(weekly(g));
});

it('moves the weekly order and an empty shelf of the shop to the new set', () => {
  const g = before(fifth, true), s = g.shop!;
  setRepeat(g, 'base1', 2); setRepeat(g, 'base2', 1);
  s.shelves = [{ set: 'base1', kind: 'pack', left: 0, percent: 130 }, { set: 'base2', kind: 'pack', left: 5, percent: 120 }];
  s.orders = []; s.back.base1 = s.loose.base1 = 0;
  step(g);
  expect(s.repeat).toMatchObject({ base1: 0, base2: 1, base5: 2 });
  expect(order(g, 'base1')).not.toBeNull();
  expect(order(g, 'base5')).toBeNull();
  for (let h = 0; h < 24; h++) step(g);
  expect(s.shelves[0]).toMatchObject({ set: 'base5', percent: 130 });
  expect(setShelf(g, 1, 'base1', 'pack')).not.toBeNull();
});

it('keeps old stock on its shelf until it is sold, and hands it back at the end of the lease', () => {
  const g = before(fifth, true), s = g.shop!;
  s.shelves = [{ set: 'base1', kind: 'pack', left: 60, percent: 300 }]; s.orders = [];
  for (let h = 0; h < 48; h++) step(g);
  expect(s.shelves[0].set).toBe('base1');
  g.items = []; s.orders = [];
  expect(endLease(g)).toBeNull();
  expect(g.items.filter(x => x.product === 'base1-pack').length).toBeGreaterThan(30);
});

it('gives an older save the sets that came out in the meantime', () => {
  const g = before(fifth), old = JSON.parse(serialize(g));
  for (const id of Object.keys(old.markets)) if (BY_ID.get(id)!.set === 'base4') delete old.markets[id];
  old.store = { base1: 1, base2: 1, base3: 1 };
  const back = restore(JSON.stringify(old))!;
  expect(back.store).toMatchObject({ base1: 1, base4: CONFIG.reputation[4].packs });
  expect(back.markets['base4-4'].guide).toBeGreaterThan(0);
  expect(back.markets['base4-4'].history.length).toBeGreaterThan(1);
  step(back); step(back);
  expect(Object.keys(back.store)).toContain('base5');
});

it('carries the shop’s weekly orders over several sets an older save missed', () => {
  const g = before(SETS[7], true);
  step(g);
  // As if the last three sets were added by an update: the save knows nothing about them.
  const old = JSON.parse(serialize(g)), known = SETS.slice(0, 5);
  for (const id of Object.keys(old.markets)) if (!known.some(o => o.id === BY_ID.get(id)!.set)) delete old.markets[id];
  old.shop.repeat = { base1: 0, base2: 1, base3: 2, base4: 3, base5: 1 };
  const back = restore(JSON.stringify(old))!;
  expect(back.shop!.repeat).toMatchObject({ base2: 0, base3: 0, base4: 0, base5: 1, gym1: 1, gym2: 2, neo1: 3 });
  expect(Object.keys(back.store).sort()).toEqual(['base5', 'gym1', 'gym2', 'neo1']);
});
