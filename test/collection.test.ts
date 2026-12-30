import { expect, it } from 'vitest';
import { startAuction } from '../src/engine/auctions';
import { collect, KEPT, newGame, sell, sellBulk, sellMany, spares, step, takeDown, type Game } from '../src/engine/game';
import { sendToGrade } from '../src/engine/grading';
import { offerItem, makeOffer } from '../src/engine/offers';
import { restore, serialize } from '../src/engine/save';
import { signLease } from '../src/engine/shop';
import { fillCase, fitsCase, putInCase } from '../src/engine/singles';
import { forWish } from '../src/engine/community';

/** A game with a shop, and one or more of these cards. */
function owning(...products: string[]): Game {
  const g = newGame(8);
  g.cash = 500_000; g.sold = 600_000;
  signLease(g);
  for (const product of products) g.items.push({ id: g.nextId++, product, condition: 1, cost: 100, arrives: g.hour });
  return g;
}

it('keeps a card from being sold, listed, auctioned, traded or put in the shop', () => {
  const g = owning('base1-4', 'base1-4'), [a, b] = g.items, dear = g.listings.find(l => l.seller !== 'you')!;
  expect(collect(g, [a.id])).toBeNull();
  expect(sell(g, a.id, 100)).toBe(KEPT);
  expect(startAuction(g, a.id, 100, 3)).toBe(KEPT);
  expect(putInCase(g, [a.id])).toBe(KEPT);
  expect(sellMany(g, [a.id], 100)).not.toBeNull();
  expect(makeOffer(g, dear.id, 0, [a.id])).toMatchObject({ done: false });
  expect(fitsCase(g).map(x => x.id)).toEqual([b.id]);
  fillCase(g);
  expect(g.items).toEqual([a]);
});

it('never sells one together with the commons, and lets it count as the one to keep', () => {
  const g = owning('base1-44', 'base1-44', 'base1-44'), [a, b, c] = g.items;
  collect(g, [c.id]);
  expect(spares(g).map(x => x.id)).toEqual([a.id, b.id]);
  g.keepOne = true;
  expect(spares(g).map(x => x.id)).toEqual([a.id, b.id]);
  expect(sellBulk(g, [a.id, b.id, c.id])).toBeNull();
  expect(g.items).toEqual([c]);
});

it('gets no offers from strangers or regulars, and ends the ones there are', () => {
  const g = owning('base1-4'), [a] = g.items;
  g.offers.push({ id: g.nextId++, from: 'mall_kid7', item: a.id, cards: [], cash: 9000, limit: 9000, patience: 3, said: '', ends: g.hour + 48 });
  collect(g, [a.id]);
  expect(g.offers.some(o => offerItem(g, o) === a)).toBe(false);
  g.autoSell = 1;
  expect(forWish(g, { wish: { product: 'base1-4', cents: 9000, ends: g.hour + 99 } } as Parameters<typeof forWish>[1])).toBeUndefined();
  for (let h = 0; h < 2000; h++) { step(g); expect(g.offers.some(o => o.item === a.id)).toBe(false); }
  expect(g.items).toContain(a);
});

it('can be taken out again, and be graded without leaving', () => {
  const g = owning('base1-4'), [a] = g.items;
  collect(g, [a.id]);
  expect(sendToGrade(g, a.id)).toBeNull();
  for (let h = 0; h < 24 * 30; h++) step(g);
  expect(a.keep).toBe(true);
  expect(a.grade).toBeGreaterThan(0);
  collect(g, [a.id], false);
  expect(sell(g, a.id, 100)).toBeNull();
});

it('takes a listed card once it is taken down, but no packs', () => {
  const g = owning('base1-4', 'base1-pack'), [a, pack] = g.items;
  sell(g, a.id, 100);
  expect(collect(g, [a.id])).not.toBeNull();
  takeDown(g, g.listings.at(-1)!.id);
  expect(collect(g, [a.id])).toBeNull();
  expect(collect(g, [pack.id])).not.toBeNull();
});

it('is saved', () => {
  const g = owning('base1-4');
  collect(g, [g.items[0].id]);
  expect(restore(serialize(g))!.items[0].keep).toBe(true);
});

it('is the last thing a bank takes', () => {
  for (const [left, stays] of [[30_000, true], [5_000_000, false]] as const) {
    const g = owning('base1-4', ...Array<string>(20).fill('base1-2')), [a] = g.items;
    collect(g, [a.id]);
    g.shop!.owes = 100;
    g.loan = { left, weekly: 1, due: g.hour + 99_999, late: 0 };
    for (let h = 0; h < 24 * 30 && g.bankruptAt === undefined; h++) { g.cash = 0; step(g); }
    expect(g.bankruptAt).toBeDefined();
    expect(g.items.length).toBeLessThan(21);
    expect(g.items.includes(a)).toBe(stays);
  }
});
