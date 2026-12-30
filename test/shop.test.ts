import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/engine/config';
import { guidePrice, netWorth, newGame, step, type Game } from '../src/engine/game';
import { payOverdue } from '../src/engine/bank';
import { acceptSeller, casePrice, counterSeller, fillCase, fitsCase, putInCase, takeFromCase } from '../src/engine/singles';
import { restore, serialize } from '../src/engine/save';
import {
  acceptAsk, addShelf, counterAsk, endLease, guideFor, isOpen, lastDays, needs, order, orderAll, profit, total, PER_BOX, room, setHours, setPercent, setRepeat, setShelf, shelfPrice, shopWorth, signLease, takeBox, wholesale,
} from '../src/engine/shop';

const S = CONFIG.shop, start = newGame(31);
/** A player who can afford a shop, with or without having signed for it. */
function rich(signed = true): Game {
  const g = structuredClone(start);
  g.cash = 500_000; g.sold = CONFIG.reputation[S.level].sold;
  if (signed) signLease(g);
  return g;
}
const run = (g: Game, hours: number) => { for (let i = 0; i < hours; i++) step(g); };
const all = (g: Game, set: string) => g.shop!.back[set] * PER_BOX + g.shop!.loose[set]
  + g.shop!.shelves.filter(s => s.set === set).reduce((n, s) => n + (s.kind === 'box' ? s.left * PER_BOX : s.left), 0);

it('takes the deposit and a week of rent, for players who are known well enough', () => {
  const g = rich(false);
  g.sold = 0;
  expect(signLease(g)).not.toBeNull();
  g.sold = CONFIG.reputation[S.level].sold; g.cash = S.deposit;
  expect(signLease(g)).not.toBeNull();
  g.cash = S.deposit + S.rent;
  const before = netWorth(g);
  expect(signLease(g)).toBeNull();
  expect(g.cash).toBe(0);
  expect(netWorth(g)).toBe(before - S.rent);
  expect(signLease(g)).not.toBeNull();
});

it('delivers boxes to the shelves and limits how many can be ordered', () => {
  const g = rich(), cash = g.cash, cost = wholesale(g, 'base1');
  expect(order(g, 'base1', S.boxes[S.level] + 1)).not.toBeNull();
  expect(order(g, 'base1')).toBeNull();
  expect(g.cash).toBe(cash - cost);
  setShelf(g, 0, 'base1', 'pack');
  g.shop!.closes = g.shop!.opens;   // nobody can come in and buy
  run(g, 24 * CONFIG.deliveryDays[1] + 1);
  expect(all(g, 'base1')).toBe(PER_BOX);
  expect(g.shop!.shelves.find(s => s.set === 'base1')!.left).toBe(PER_BOX);
});

it('sells to customers during opening hours only, without a fee', () => {
  const g = rich(), shop = g.shop!;
  for (const s of shop.shelves) s.left = room('pack');
  let sold = 0;
  for (let h = 0; h < 24 * 14; h++) {
    const before = shop.shelves.reduce((n, s) => n + s.left, 0);
    step(g);
    const now = shop.shelves.reduce((n, s) => n + s.left, 0);
    if (now < before) { sold += before - now; expect(isOpen(g)).toBe(true); }
  }
  expect(sold).toBeGreaterThan(30);
  expect(g.sold).toBeGreaterThan(CONFIG.reputation[S.level].sold);
  expect(g.log.some(e => e.text.startsWith('Your shop:'))).toBe(true);
});

it('follows the price rule, and high prices send people away', () => {
  const buyers = (percent: number) => {
    const g = rich();
    let n = 0;
    for (let i = 0; i < 3; i++) setPercent(g, i, percent);
    for (let h = 0; h < 24 * 28; h++) { for (const s of g.shop!.shelves) s.left = 50; step(g); if (h % 24 === 22) n += g.shop!.days.at(-1)?.buyers ?? 0; }
    return n;
  };
  const g = rich(), s = g.shop!.shelves[0];
  setPercent(g, 0, 110);
  expect(shelfPrice(g, s)).toBe(Math.round(guideFor(g, s.set, 'pack') * 1.1));
  expect(buyers(100)).toBeGreaterThan(buyers(130) * 1.5);
  expect(buyers(130)).toBeGreaterThan(buyers(170));
});

it('closes the shop while rent is owed, and never takes more than there is', () => {
  const g = rich();
  g.cash = 1000; g.items = [];
  g.shop!.rentDue = g.hour + 1;
  step(g);
  expect(g.cash).toBe(0);
  expect(g.shop!.owes).toBe(S.rent - 1000);
  for (const s of g.shop!.shelves) s.left = 50;
  run(g, 24 * 3);
  expect(isOpen(g)).toBe(false);
  expect(g.shop!.today.visitors).toBe(0);
  g.cash = S.rent;
  expect(payOverdue(g)).toBeNull();
  expect([g.shop!.owes, g.cash]).toEqual([0, 1000]);
});

it('keeps every pack when shelves change, and gives everything back at the end', () => {
  const g = rich(), shop = g.shop!;
  shop.back.base1 = 2; shop.shelves[0] = { set: 'base1', kind: 'pack', left: 50, percent: 120 };
  const before = all(g, 'base1');
  setShelf(g, 0, 'base1', 'box');
  expect(all(g, 'base1')).toBe(before);
  setShelf(g, 0, 'base2', 'pack');
  setShelf(g, 0, 'base1', 'pack');
  expect(all(g, 'base1')).toBe(before);
  expect(g.items).toHaveLength(0);
  expect(setShelf(g, 9, 'base1', 'pack')).not.toBeNull();
  expect(setShelf(g, 0, 'nope', 'pack')).not.toBeNull();
  const cash = g.cash;
  expect(endLease(g)).toBeNull();
  expect(g.shop).toBeUndefined();
  expect(g.cash).toBe(cash + S.deposit);
  expect(g.items).toHaveLength(before);
});

it('lets one box a week go home, to be opened', () => {
  const g = rich();
  g.shop!.back.base1 = 3;
  expect(takeBox(g, 'base1')).toBeNull();
  expect(g.items).toHaveLength(PER_BOX);
  expect(takeBox(g, 'base1')).not.toBeNull();
  run(g, 168);
  g.shop!.back.base1 = 1;
  expect(takeBox(g, 'base1')).toBeNull();
});

it('repeats an order every week, but keeps enough for the rent', () => {
  const g = rich();
  setRepeat(g, 'base2', 1);
  run(g, 168);
  expect(g.shop!.orders.filter(o => o.set === 'base2')).toHaveLength(1);
  g.cash = S.rent; g.shop!.orders = [];
  g.shop!.today.costs = 0;
  run(g, 24 * 6);
  g.cash = S.rent + 500;
  run(g, 24);
  expect(g.shop!.orders).toHaveLength(0);
});

it('puts waiting stock on an empty shelf, and orders what is on show first', () => {
  const g = rich(), shop = g.shop!, hidden = 'swsh9';
  expect(shop.shelves.some(x => x.set === hidden)).toBe(false);
  shop.back[hidden] = 1;
  run(g, 24);
  expect(shop.shelves[0]).toMatchObject({ set: hidden });
  expect(shop.shelves.slice(1).some(x => x.set === hidden)).toBe(false);
  // Cash for one box goes to a set on show, not to the first one in the list.
  const h = rich(), shown = h.shop!.shelves[2].set;
  for (const id of ['base1', shown]) setRepeat(h, id, 1);
  run(h, 24 * 6);
  h.cash = S.rent * 2 + wholesale(h, shown) + 2_000;
  h.shop!.rentDue = h.hour + 24 * 9; h.shop!.closes = h.shop!.opens;
  run(h, 24);
  expect(h.shop!.orders.map(o => o.set)[0]).toBe(shown);
});

it('haggles over a box', () => {
  const g = rich(), shop = g.shop!;
  const ask = (id: number) => { shop.back.base1 = 1; shop.asks = [{ id, from: 'mall_kid7', set: 'base1', cash: 10_000, limit: 11_000, patience: 3, said: '', ends: g.hour + 48 }]; };
  const cash = g.cash;
  ask(1);
  expect(acceptAsk(g, 1)).toBeNull();
  expect([g.cash, shop.back.base1]).toEqual([cash + 10_000, 0]);
  expect(acceptAsk(g, 1)).not.toBeNull();
  ask(2);
  expect(counterAsk(g, 2, 10_900).done).toBe(true);
  expect(g.cash).toBe(cash + 20_900);
  ask(3);
  expect(counterAsk(g, 3, 20_000).done).toBe(false);
  expect(shop.asks[0].cash).toBe(10_500);
  counterAsk(g, 3, 20_000); counterAsk(g, 3, 20_000);
  expect(shop.asks).toHaveLength(0);
  ask(4);
  shop.back.base1 = 0;
  expect(acceptAsk(g, 4)).not.toBeNull();
  expect(shop.asks).toHaveLength(1);
});

it('limits shelves and hours', () => {
  const g = rich();
  while (g.shop!.shelves.length < S.mostShelves) expect(addShelf(g)).toBeNull();
  expect(addShelf(g)).not.toBeNull();
  expect(new Set(g.shop!.shelves.map(s => s.set + s.kind)).size).toBe(S.mostShelves);
  expect(setHours(g, 3, 19)).not.toBeNull();
  expect(setHours(g, 12, 21)).toBeNull();
});

it('survives saving, and repairs a damaged shop', () => {
  const g = rich();
  for (const set of Object.keys(g.shop!.repeat)) setRepeat(g, set, 2);
  addShelf(g);
  run(g, 24 * 20 + 15);
  expect(restore(serialize(g))).toEqual(g);
  const s = JSON.parse(serialize(g));
  s.shop = { shelves: [{ set: 'gone', kind: 'pack', left: 3, percent: 100 }], orders: 'no', back: { base1: -4 }, opens: 99 };
  const back = restore(JSON.stringify(s))!;
  expect(back.shop!.shelves).toHaveLength(1);
  expect(back.shop!.back.base1).toBe(0);
  run(back, 24 * 20);
  expect(restore(serialize(newGame(3)))!.shop).toBeUndefined();
});

it('counts stock at cost, so ordering a box changes nothing', () => {
  const g = rich(), before = netWorth(g);
  order(g, 'base3');
  expect(netWorth(g)).toBe(before);
  expect(shopWorth(g)).toBe(S.deposit + wholesale(g, 'base3'));
});

it('explains its results: what came in, what the stock cost, and what is left', () => {
  const g = rich(), shop = g.shop!;
  for (const x of shop.shelves) x.left = 72;
  const before = netWorth(g), stock = () => shop.shelves.reduce((n, x) => n + x.left, 0), had = stock();
  g.items = []; g.listings = g.listings.filter(l => l.item === undefined);
  const worth = netWorth(g);
  run(g, 24 * 7 + 23);
  const week = total(shop.days);
  expect(before).toBeGreaterThanOrEqual(worth);
  expect(shop.days).toHaveLength(8);
  expect(Object.values(week.by).reduce((n, x) => n + x.sold, 0)).toBe(had - stock());
  expect(week.rent).toBe(S.rent);
  expect(profit(week)).toBe(week.sales - week.goods - week.costs - S.rent);
  expect(lastDays(shop, 7, 7)).toHaveLength(1);
  run(g, 24 * 20);
  expect(shop.days).toHaveLength(14);
});

it('points out what needs attention', () => {
  const g = rich(), kinds = () => needs(g).map(n => n.kind);
  expect(kinds()).toEqual(['empty', 'empty', 'empty']);
  const cash = g.cash;
  expect(orderAll(g)).toBeNull();
  expect(g.cash).toBeLessThan(cash);
  expect(g.shop!.orders).toHaveLength(2 * CONFIG.stockedSets * S.boxes[S.level]);
  expect(kinds()).toEqual([]);
  expect(orderAll(g)).not.toBeNull();
  g.cash = 0; g.shop!.rentDue = g.hour + 24;
  expect(kinds()).toEqual(['rent']);
  g.shop!.owes = 100;
  expect(kinds()).toEqual(['owed']);
});

describe('single cards', () => {
  const give = (g: Game, product: string, n = 1) => { for (let i = 0; i < n; i++) g.items.push({ id: g.nextId++, product, condition: 0.7, cost: 100, arrives: g.hour }); };
  const dear = 'base1-4', cheap = 'base1-58';

  it('go into the case by value, and come back out', () => {
    const g = rich(), before = netWorth(g);
    give(g, dear); give(g, cheap); give(g, 'base1-pack');
    const worthThen = netWorth(g);
    expect(worthThen).toBeGreaterThan(before);
    expect(fillCase(g)).toBeNull();
    expect(g.shop!.counter.cards.map(x => x.product)).toEqual([dear]);
    expect(netWorth(g)).toBe(worthThen);
    expect(casePrice(g, { product: dear })).toBe(Math.round(guidePrice(g, dear) * 1.1));
    expect(takeFromCase(g, g.shop!.counter.cards[0].id)).toBeNull();
    expect(g.items).toHaveLength(3);
    g.shop!.counter.places = 0;
    expect(putInCase(g, [g.items[0].id])).not.toBeNull();
  });
  it('keep the last copy at home when the player wants one of each', () => {
    const g = rich();
    give(g, dear, 3);
    g.keepOne = true;
    expect(fitsCase(g)).toHaveLength(2);
  });
  it('sell from the case, with a talk about the expensive ones', () => {
    const g = rich(), c = g.shop!.counter;
    give(g, dear); give(g, 'base1-10', 10);
    fillCase(g);
    c.prices = c.prices.map(() => 80);
    run(g, 24 * 40);
    expect(c.cards.filter(x => x.product !== dear).length).toBeLessThan(5);
    expect(g.log.some(e => e.kind === 'case')).toBe(true);
    expect(c.cards.some(x => x.product === dear)).toBe(true);
    const item = c.cards.find(x => x.product === dear)!, cash = g.cash;
    g.shop!.asks = [{ id: 9_000, from: 'a', set: 'base1', item: item.id, cash: 5_000, limit: 5_500, patience: 3, said: '', ends: g.hour + 9 }];
    expect(counterAsk(g, 9_000, 5_400).done).toBe(true);
    expect([g.cash, c.cards.includes(item), g.shop!.asks.length]).toEqual([cash + 5_400, false, 0]);
  });
  it('are bought by the rule, and only when there is one', () => {
    const bought = (buys: number) => { const g = rich(); g.shop!.counter.buys = buys; run(g, 24 * 60); return g.log.filter(e => e.text.endsWith('at the counter')).length; };
    expect(bought(0)).toBe(0);
    expect(bought(75)).toBeGreaterThan(bought(50));
  });
  it('come in collections, with only the first few in sight', () => {
    const g = rich();
    let x;
    for (let h = 0; h < 24 * 90 && !x; h++) { step(g); x = g.shop!.counter.sellers.find(o => o.cards.length > 1); }
    expect(x!.shown).toBeLessThan(x!.cards.length);
    const cash = g.cash = 100_000, had = g.items.length, n = x!.cards.length;
    expect(counterSeller(g, x!.id, 1).done).toBe(false);
    expect(counterSeller(g, x!.id, x!.cash).done).toBe(true);
    expect(g.items).toHaveLength(had + n);
    expect(g.cash).toBeLessThan(cash);
    expect(acceptSeller(g, x!.id)).not.toBeNull();
    expect(restore(serialize(g))).toEqual(g);
  });
});
