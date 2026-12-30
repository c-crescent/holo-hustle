import { describe, expect, it } from 'vitest';
import { out, PRODUCTS } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import {
  buy, fee, guidePrice, myListings, netWorth, newGame, reprice, saleRate, sell, step, takeDown, type Game,
} from '../src/engine/game';

const run = (g: Game, hours: number) => { for (let i = 0; i < hours; i++) step(g); };
const cheapest = (g: Game) => [...g.listings].sort((a, b) => a.cents - b.cents)[0];
/** Buys something and waits for it to arrive. */
function own(g: Game) {
  expect(buy(g, cheapest(g).id)).toBeNull();
  const it = g.items[g.items.length - 1];
  run(g, CONFIG.deliveryDays[1] * 24);
  return it;
}

describe('a new game', () => {
  it('starts with $100, no cards and a full marketplace', () => {
    const g = newGame(1);
    expect(g.cash).toBe(10_000);
    expect(g.items).toEqual([]);
    expect(g.log).toEqual([]);
    expect(g.listings.length).toBeGreaterThan(30);
    expect(Object.keys(g.markets)).toHaveLength(out(g).products.length);
  });
  it('plays out the same way from the same seed, and differently from another', () => {
    const [a, b, c] = [newGame(5), newGame(5), newGame(6)];
    [a, b, c].forEach(g => run(g, 500));
    expect(a).toEqual(b);
    expect(a.markets['base1-4'].history).not.toEqual(c.markets['base1-4'].history);
  });
  it('continues identically after being saved and loaded', () => {
    const a = newGame(9);
    const it1 = own(a);
    sell(a, it1.id, 9_999_00);
    const b: Game = JSON.parse(JSON.stringify(a));
    run(a, 800); run(b, 800);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(myListings(b)).toHaveLength(1);
  });
});

describe('buying', () => {
  it('takes the money, removes the listing and delivers in 2 to 4 days', () => {
    const g = newGame(2), l = cheapest(g);
    expect(buy(g, l.id)).toBeNull();
    expect(g.cash).toBe(10_000 - l.cents);
    expect(g.listings).not.toContain(l);
    expect(g.items[0].arrives).toBeGreaterThanOrEqual(48);
    expect(g.items[0].arrives).toBeLessThanOrEqual(96);
    expect(sell(g, g.items[0].id, 100)).toMatch(/arrived/);
  });
  it('is refused without enough cash, or when the listing is gone', () => {
    const g = newGame(2), l = cheapest(g);
    g.cash = l.cents - 1;
    expect(buy(g, l.id)).toMatch(/cash/);
    expect(buy(g, -1)).toMatch(/bought it first/);
    expect(g.items).toHaveLength(0);
  });
});

describe('selling', () => {
  it('pays the price minus the fee, once', () => {
    const g = newGame(3), it = own(g);
    expect(sell(g, it.id, 5)).toBeNull();
    expect(g.items).toHaveLength(0);
    const before = g.cash;
    g.log = [];
    while (myListings(g).length) step(g);
    const pocket = g.log.filter(e => e.kind === 'money').length * CONFIG.pocketMoney;
    expect(g.cash).toBe(before + pocket + 5 - fee(g, 5));
    expect(g.log.filter(e => e.kind === 'sold')).toHaveLength(1);
  });
  it('can be repriced, taken down, and never by touching someone else’s listing', () => {
    const g = newGame(4), it = own(g), other = cheapest(g);
    sell(g, it.id, 50_000);
    const [mine] = myListings(g);
    expect(reprice(g, mine.id, 60_000)).toBeNull();
    expect(mine.cents).toBe(60_000);
    expect(reprice(g, other.id, 5)).not.toBeNull();
    expect(takeDown(g, other.id)).not.toBeNull();
    expect(buy(g, mine.id)).toMatch(/yours/);
    expect(takeDown(g, mine.id)).toBeNull();
    expect(g.items).toEqual([it]);
  });
  it('refuses bad prices and more listings than there are slots', () => {
    const g = newGame(4);
    g.items = Array.from({ length: 11 }, (_, i) => ({ id: 9000 + i, product: 'base1-58', condition: 1, cost: 10, arrives: 0 }));
    for (const bad of [0, 4, -5, 10.5, NaN]) expect(sell(g, 9000, bad)).not.toBeNull();
    for (let i = 0; i < 10; i++) expect(sell(g, 9000 + i, 90_000)).toBeNull();
    expect(sell(g, 9010, 90_000)).toMatch(/10 things/);
  });
  it('is slower at higher prices', () => {
    expect(saleRate(0.8, 'rare')).toBeGreaterThan(saleRate(1, 'rare'));
    expect(saleRate(1, 'rare')).toBeGreaterThan(saleRate(1.3, 'rare'));
  });
});

it('net worth counts cards in the post and up for sale', () => {
  const g = newGame(7), l = cheapest(g);
  buy(g, l.id);
  expect(netWorth(g)).toBe(g.cash + guidePrice(g, l.product));
  run(g, 96);
  const before = netWorth(g);
  sell(g, g.items[0].id, 90_000);
  expect(netWorth(g)).toBe(before);
});

it('reaching $1,000 is recorded once and play continues', () => {
  const g = newGame(8);
  g.cash = CONFIG.goal;
  run(g, 5);
  expect(g.wonAt).toBe(1);
  expect(g.log.filter(e => e.kind === 'goal')).toHaveLength(1);
});

it('prices stay sane over three years', () => {
  const g = newGame(11);
  run(g, 24 * 365 * 3);
  for (const p of PRODUCTS) {
    const ratio = guidePrice(g, p.id) / p.cents;
    expect(ratio).toBeGreaterThan(0.1);
    expect(ratio).toBeLessThan(12);
  }
  expect(g.listings.length).toBeGreaterThan(30);
  expect(g.listings.length).toBeLessThan(220);
}, 20_000);   // three years take a slow computer a while

it('brings in new listings once a day, and nobody else buys them on the first day', () => {
  const g = newGame(4), ids = () => new Set(g.listings.map(l => l.id));
  for (let day = 0; day < 10; day++) {
    let batches = 0, fresh = new Set<number>();
    for (let h = 0; h < 24; h++) {
      const before = ids();
      step(g);
      const added = [...ids()].filter(id => !before.has(id));
      if (!added.length) continue;
      batches++; fresh = new Set(added);
      expect(g.hour % 24).toBe(CONFIG.arrivalHour);
      expect(added.length).toBeGreaterThanOrEqual(CONFIG.arrivalsPerDay * 0.8 - 1);
    }
    expect(batches).toBe(1);
    for (const id of fresh) expect(ids().has(id)).toBe(true);
  }
});
