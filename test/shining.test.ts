import { expect, it } from 'vitest';
import { BY_ID, PRODUCTS, SETS } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { newGame, openPack, step } from '../src/engine/game';
import { cardsIn, setProgress, shiningIn } from '../src/engine/goals';
import { restore, serialize } from '../src/engine/save';

const g = newGame(3), neo4 = SETS.find(s => s.id === 'neo4')!;
while (g.hour < neo4.from) step(g);
const pull = (set: string, n: number) => Array.from({ length: n }, (_, i) => {
  g.items = [{ id: 1e6 + i, product: `${set}-pack`, condition: 1, cost: 1, arrives: 0 }];
  return BY_ID.get((openPack(g, 1e6 + i) as { product: string }[])[10].product)!.rarity;
});

it('puts a shining card in about 1 pack in 72, in place of a holo, and only in sets that have them', () => {
  const all = pull('neo4', 20_000), share = (r: string) => all.filter(x => x === r).length / all.length;
  expect(share('shining')).toBeCloseTo(CONFIG.pack.shiningChance, 2);
  expect(share('shining')).toBeGreaterThan(0.01);
  expect(share('holo') + share('shining')).toBeCloseTo(CONFIG.pack.holoChance, 1);
  expect(pull('neo1', 2_000)).not.toContain('shining');
});

it('counts a set as complete without its shining cards', () => {
  expect([shiningIn('neo3').length, shiningIn('neo4').length, shiningIn('base1').length]).toEqual([2, 8, 0]);
  g.items = cardsIn('neo4').map((p, i) => ({ id: 2e6 + i, product: p.id, condition: 1, cost: 1, arrives: 0 }));
  expect(setProgress(g, 'neo4')).toMatchObject({ all: 105, have: 105, cost: 0 });
});

it('gives a save from before them their markets', () => {
  const old = JSON.parse(serialize(g));
  for (const p of PRODUCTS) if (p.rarity === 'shining') delete old.markets[p.id];
  expect(restore(JSON.stringify(old))!.markets['neo4-107'].guide).toBe(BY_ID.get('neo4-107')!.cents);
});

it('lists one now and then', () => {
  let seen = 0;
  for (let h = 0; h < 24 * 200; h++) { const top = g.nextId; step(g); seen += [...g.listings, ...g.auctions].filter(l => l.id >= top && BY_ID.get(l.product)!.rarity === 'shining').length; }
  expect(seen).toBeGreaterThan(5);
  expect(seen).toBeLessThan(100);
});
