import { expect, it } from 'vitest';
import { buy, guidePrice, myListings, newGame, sell, step, type Game } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';

/** A game with something in the binder and something up for sale. */
function played(): Game {
  const g = newGame(21);
  for (let i = 0; i < 2; i++) buy(g, [...g.listings].sort((a, b) => a.cents - b.cents)[0].id);
  for (let h = 0; h < 100; h++) step(g);
  sell(g, g.items[0].id, 90_000);
  return g;
}
const edited = (change: (s: any) => void) => {
  const s = JSON.parse(serialize(played()));
  change(s);
  return restore(JSON.stringify(s));
};

it('gives back exactly the same game', () => {
  const g = played();
  expect(restore(serialize(g))).toEqual(g);
});

it('refuses text that is not a usable save', () => {
  for (const bad of ['', '{oops', 'null', '[]', '7', '{"version":1}', '{"version":99}']) expect(restore(bad)).toBeNull();
  expect(edited(s => { s.cash = 'lots'; })).toBeNull();
  expect(edited(s => { s.cash = -5; })).toBeNull();
});

it('adds a market for a card set that came out after the save', () => {
  const g = edited(s => { for (const id in s.markets) if (id.startsWith('base3')) delete s.markets[id]; })!;
  expect(guidePrice(g, 'base3-1')).toBeGreaterThan(0);
  expect(g.markets['base3-1'].history.length).toBeGreaterThan(1);
  for (let h = 0; h < 500; h++) step(g);
});

it('refunds cards that no longer exist, in the binder or up for sale', () => {
  const before = played();
  const g = edited(s => {
    s.items[0].product = 'gone';
    const mine = s.listings.find((l: any) => l.item);
    mine.product = mine.item.product = 'gone';
  })!;
  expect(g.items).toHaveLength(0);
  expect(myListings(g)).toHaveLength(0);
  expect(g.cash).toBe(before.cash + before.items[0].cost + myListings(before)[0].item!.cost);
});

it('returns a card to the binder when only its listing is damaged', () => {
  const g = edited(s => { s.listings.find((l: any) => l.item).cents = null; })!;
  expect(g.items).toHaveLength(2);
});

it('drops damaged entries and keeps going', () => {
  const g = edited(s => { s.listings.push(null, { id: 1 }); s.items.push('x'); s.markets['base1-4'].history = null; s.log = 'no'; s.nextId = 1; })!;
  expect(g.nextId).toBeGreaterThan(Math.max(...g.listings.map(l => l.id)));
  for (let h = 0; h < 500; h++) step(g);
  expect(g.cash).toBeGreaterThanOrEqual(0);
});

it('older saves lose the pack listings strangers used to post, and packs in the post arrive', () => {
  const g = newGame(5), old = JSON.parse(serialize(g));
  const pack = { condition: 0.9, seller: 'Sam', listed: 0, ends: 999 };
  old.listings.push({ id: 9001, product: 'base3-pack', cents: 300, ...pack });
  old.listings.push({ id: 9002, product: 'base3-pack', cents: 400, ...pack, item: { id: 9003, product: 'base3-pack', cost: 300, condition: 0.9, arrives: 0 } });
  old.items.push({ id: 9004, product: 'base3-pack', cost: 300, condition: 0.9, arrives: 72 });
  const back = restore(JSON.stringify(old))!;
  expect(back.listings.filter(l => l.product === 'base3-pack').map(l => l.id)).toEqual([9002]);
  expect(back.items.find(x => x.id === 9004)!.arrives).toBe(back.hour);
});
