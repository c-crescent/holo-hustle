import { expect, it } from 'vitest';
import { buyPacks, guidePrice, myListings, newGame, openPack, repriceMany, sellMany, slots, trend, week } from '../src/engine/game';

function opened(packs = 2) {
  const g = newGame(8);
  g.cash = 100_000; g.store.base1 = packs;
  buyPacks(g, 'base1', packs);
  for (const x of [...g.items]) openPack(g, x.id);
  return g;
}

it('lists several cards at a share of their guide prices, and reprices them', () => {
  const g = opened(1), ids = g.items.slice(-3).map(x => x.id);
  expect(sellMany(g, ids, 90)).toBeNull();
  expect(myListings(g)).toHaveLength(3);
  for (const l of myListings(g)) expect(l.cents).toBe(Math.max(5, Math.round(guidePrice(g, l.product) * 0.9)));
  expect(repriceMany(g, myListings(g).map(l => l.id), 110)).toBeNull();
  for (const l of myListings(g)) expect(l.cents).toBe(Math.max(5, Math.round(guidePrice(g, l.product) * 1.1)));
});

it('lists nothing when there are more cards than places', () => {
  const g = opened(2), count = g.items.length;
  expect(count).toBeGreaterThan(slots(g));
  expect(sellMany(g, g.items.map(x => x.id), 100)).toContain('10 selling places left');
  expect([g.items.length, myListings(g).length]).toEqual([count, 0]);
});

it('sums up a week, with the best card pulled', () => {
  const g = opened(2), w = week(g), rares = g.items.filter((_, i) => i % 11 === 10);
  expect(w.in).toBe(0);
  expect(w.out).toBe(100_000 - g.cash);
  expect(w.value).toBe(Math.max(...rares.map(x => guidePrice(g, x.product))));
  g.hour += 168;
  expect(week(g).out).toBe(0);
  expect(week(g, 1).out).toBe(w.out);
});

it('shows a trend only when a price has clearly moved', () => {
  const g = newGame(8), m = g.markets['base1-4'];
  m.history = [100, 100, 100, 100, 100];
  m.guide = 102; expect(trend(g, 'base1-4')).toBeNull();
  m.guide = 110; expect(trend(g, 'base1-4')).toBe('up');
  m.guide = 90; expect(trend(g, 'base1-4')).toBe('down');
});
