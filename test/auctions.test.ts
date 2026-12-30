import { expect, it } from 'vitest';
import {
  auctions, bid, cancelAuction, held, leading, myAuctions, nextBid, startAuction, type Auction,
} from '../src/engine/auctions';
import { CONFIG } from '../src/engine/config';
import { fee, netWorth, newGame, sell, slots, step, type Game } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';

const start = newGame(12);
const fresh = (): Game => { const g = structuredClone(start); g.sold = CONFIG.reputation[CONFIG.auctions.level].sold; return g; };
/** One auction with bidders we choose. */
function auction(g: Game, rivals: Auction['rivals'], extra: Partial<Auction> = {}): Auction {
  const a: Auction = {
    id: g.nextId++, product: 'base1-4', condition: 0.9, seller: 'mall_kid7', listed: g.hour, ends: g.hour + 48,
    start: 100, price: 0, bids: 0, leader: null, top: 0, rivals, ...extra,
  };
  g.auctions = [a];
  return a;
}
function own(g: Game): number {
  const id = g.nextId++;
  g.items.push({ id, product: 'base1-4', condition: 0.9, cost: 500, arrives: g.hour });
  return id;
}
const wait = (g: Game, hours: number) => { for (let i = 0; i < hours; i++) { g.hour++; auctions(g); } };

it('charges the winner just over the second-highest bid', () => {
  const g = fresh(), a = auction(g, [{ at: 5, name: 'a', limit: 1000 }]);
  expect(bid(g, a.id, 3000)).toBeNull();
  expect([a.price, a.leader, g.cash, held(g)]).toEqual([100, 'You', 7000, 3000]);
  wait(g, 48);
  expect(g.cash).toBe(10_000 - 1050);
  expect(g.items[0]).toMatchObject({ product: 'base1-4', cost: 1050, condition: 0.9 });
  expect(g.log.find(e => e.kind === 'won')?.cents).toBe(-1050);
  expect(held(g)).toBe(0);
});

it('gives the held cash back when someone bids higher', () => {
  const g = fresh(), a = auction(g, [{ at: 5, name: 'a', limit: 5000 }]), before = netWorth(g);
  bid(g, a.id, 3000);
  expect(netWorth(g)).toBe(before);
  wait(g, 5);
  expect([g.cash, held(g), a.leader]).toEqual([10_000, 0, 'a']);
  expect(g.log[0].kind).toBe('outbid');
  wait(g, 43);
  expect(g.cash).toBe(10_000);
  expect(g.items).toHaveLength(0);
});

it('raises a winning bid without paying twice, and refuses bids that make no sense', () => {
  const g = fresh(), a = auction(g, []);
  expect(bid(g, a.id, 99)).not.toBeNull();
  expect(bid(g, a.id, 10_001)).not.toBeNull();
  expect(bid(g, a.id, 1.5)).not.toBeNull();
  bid(g, a.id, 9000);
  expect(bid(g, a.id, 9000)).not.toBeNull();
  expect(bid(g, a.id, 10_001)).not.toBeNull();
  expect(bid(g, a.id, 10_000)).toBeNull();
  expect([g.cash, a.price]).toEqual([0, 100]);
});

it('loses to someone who already bid more, and to a tie', () => {
  const g = fresh(), a = auction(g, [], { leader: 'a', top: 2000, price: 100, bids: 1 });
  bid(g, a.id, 2000);
  expect([a.leader, a.price, g.cash]).toEqual(['a', 2000, 10_000]);
  expect(nextBid(a)).toBeGreaterThan(2000);
  bid(g, a.id, 2100);
  expect(leading(a)).toBe(true);
});

it('sells to the highest bidder for a fee, and counts for reputation', () => {
  const g = fresh(), id = own(g), sold = g.sold;
  expect(startAuction(g, id, 100, 3)).toBeNull();
  const a = myAuctions(g)[0];
  a.rivals = [{ at: g.hour + 1, name: 'a', limit: 2000 }, { at: a.ends, name: 'b', limit: 3000 }];
  expect(bid(g, a.id, 5000)).not.toBeNull();
  wait(g, a.ends - g.hour);
  expect(g.cash).toBe(10_000 + 2050 - fee(g, 2050));
  expect(g.sold).toBe(sold + 2050);
  expect(g.auctions).not.toContain(a);
});

it('returns a card nobody bid on, and can be called off only before the first bid', () => {
  const g = fresh(), id = own(g);
  startAuction(g, id, 100, 1);
  const a = myAuctions(g)[0];
  a.rivals = [];
  wait(g, a.ends - g.hour);
  expect(g.items.map(x => x.id)).toEqual([id]);
  startAuction(g, id, 100, 1);
  expect(cancelAuction(g, myAuctions(g)[0].id)).toBeNull();
  expect(g.items.map(x => x.id)).toEqual([id]);
  startAuction(g, id, 100, 7);
  const b = myAuctions(g)[0];
  b.rivals = [{ at: g.hour + 1, name: 'a', limit: 5000 }];
  wait(g, 1);
  expect(cancelAuction(g, b.id)).not.toBeNull();
});

it('needs the right level and a free selling place', () => {
  const g = fresh(), id = own(g);
  g.sold = 0;
  expect(startAuction(g, id, 100, 3)).not.toBeNull();
  g.sold = CONFIG.reputation[CONFIG.auctions.level].sold;
  for (let i = 0; i < slots(g); i++) startAuction(g, own(g), 100, 7);
  expect(myAuctions(g)).toHaveLength(slots(g));
  expect(startAuction(g, id, 100, 3)).not.toBeNull();
  expect(sell(g, id, 100)).not.toBeNull();
});

it('keeps auctions, bids and your own cards in a save', () => {
  const g = fresh();
  startAuction(g, own(g), 100, 7);
  const other = g.auctions.find(a => !a.item && a.leader === null) ?? g.auctions[0];
  bid(g, other.id, 5000);
  for (let h = 0; h < 6; h++) step(g);
  expect(restore(serialize(g))).toEqual(g);
});

it('gives everything back when a saved auction is damaged', () => {
  const g = fresh(), id = own(g);
  startAuction(g, id, 100, 7);
  const a = g.auctions.find(x => !x.item)!;
  Object.assign(a, { leader: null, rivals: [], start: 100 });
  bid(g, a.id, 4000);
  const s = JSON.parse(serialize(g));
  for (const x of s.auctions) x.ends = 'soon';
  const back = restore(JSON.stringify(s))!;
  expect(back.auctions).toHaveLength(0);
  expect(back.cash).toBe(10_000);
  expect(back.items.map(x => x.id)).toEqual([id]);
});

it('opens auctions in a save from before there were any', () => {
  const s = JSON.parse(serialize(fresh()));
  delete s.auctions;
  const g = restore(JSON.stringify(s))!;
  expect(g.auctions.length).toBeGreaterThan(5);
  for (let h = 0; h < 24 * 30; h++) step(g);
  expect(g.auctions.length).toBeGreaterThan(5);
});

it('never loses or makes up money, however the player bids', () => {
  const g = fresh();
  for (let h = 0; h < 24 * 120; h++) {
    step(g);
    if (h % 5 === 0) for (const a of g.auctions) if (g.cash > 500 && h % 3) bid(g, a.id, Math.min(g.cash, nextBid(a) + 40));
    expect(g.cash).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(g.cash)).toBe(true);
  }
  const logged = g.log.reduce((sum, e) => sum + e.cents, 0);
  expect(g.log.length).toBeLessThan(400);
  expect(g.cash + held(g)).toBe(10_000 + logged);
});
