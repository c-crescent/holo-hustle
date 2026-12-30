import { expect, it } from 'vitest';
import { BY_ID } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { guidePrice, isMine, myListings, newGame, sell, step, type Game } from '../src/engine/game';
import {
  acceptOffer, counterOffer, declineOffer, makeOffer, offerItem, offerValue, patienceLeft, type Offer,
} from '../src/engine/offers';
import { restore, serialize } from '../src/engine/save';

const start = newGame(8);
const fresh = (): Game => structuredClone(start);
/** Puts a card in the inventory and returns its id. */
function own(g: Game, product: string, cost = 100): number {
  const id = g.nextId++;
  g.items.push({ id, product, condition: 1, cost, arrives: g.hour });
  return id;
}
/** The dearest listing, with enough cash to buy it. */
function target(g: Game) {
  g.cash = 100_000;
  return g.listings.filter(l => !isMine(l)).sort((a, b) => b.cents - a.cents)[0];
}
function offer(g: Game, o: Partial<Offer>): number {
  const id = g.nextId++;
  g.offers.push({ id, from: 'mall_kid7', cards: [], cash: 0, limit: 0, patience: 3, said: '', ends: g.hour + 48, ...o });
  return id;
}

it('sells at the asking price, in cash', () => {
  const g = fresh(), l = target(g);
  expect(makeOffer(g, l.id, l.cents, [])).toEqual({ done: true });
  expect(g.cash).toBe(100_000 - l.cents);
  expect(g.items[0]).toMatchObject({ product: l.product, cost: l.cents });
  expect(g.items[0].arrives).toBeGreaterThan(g.hour);
  expect(g.listings).not.toContain(l);
});

it('takes what the seller asks for in a counter-offer', () => {
  const g = fresh(), l = target(g), low = Math.round(l.cents * 0.7), r = makeOffer(g, l.id, low, []);
  if (r.done || r.more === undefined) throw new Error('expected a counter-offer');
  expect(low + r.more).toBeLessThanOrEqual(l.cents);
  expect(g.cash).toBe(100_000);
  expect(makeOffer(g, l.id, low + r.more, []).done).toBe(true);
});

it('runs out of patience, and full price still works', () => {
  const g = fresh(), l = target(g);
  for (let i = 0; i < 5; i++) expect(makeOffer(g, l.id, 1, []).done).toBe(false);
  expect(patienceLeft(g, l)).toBe(0);
  expect(makeOffer(g, l.id, l.cents, []).done).toBe(false);
  expect(g.listings).toContain(l);
});

it('takes cards instead of cash, and carries their cost over', () => {
  const g = fresh(), l = target(g), zard = own(g, 'base1-4', 700), other = own(g, 'base1-4', 300);
  l.cents = 1000;
  expect(makeOffer(g, l.id, 25, [zard, other]).done).toBe(true);
  expect(g.items).toHaveLength(1);
  expect(g.items[0]).toMatchObject({ product: l.product, cost: 1025 });
});

it('refuses cash and cards the player doesn’t have', () => {
  const g = fresh(), l = target(g), zard = own(g, 'base1-4');
  g.items[0].arrives = g.hour + 5;
  for (const [cash, ids] of [[100_001, []], [-5, []], [0, []], [1.5, []], [500, [zard]], [500, [999_999]]] as [number, number[]][])
    expect(makeOffer(g, l.id, cash, ids).done).toBe(false);
  expect(patienceLeft(g, l)).toBe(CONFIG.offers.patience);
  expect(g.cash).toBe(100_000);
});

it('swaps cards and cash when an offer is accepted, even for something up for sale', () => {
  const g = fresh(), item = own(g, 'base1-4', 900);
  sell(g, item, 9000);
  const id = offer(g, { item, cards: ['base2-1', 'base2-2'], cash: 400 });
  const rival = offer(g, { item, cash: 5 });
  expect(acceptOffer(g, id)).toBeNull();
  expect(g.cash).toBe(start.cash + 400);
  expect(myListings(g)).toHaveLength(0);
  expect(g.items.map(x => x.product)).toEqual(['base2-1', 'base2-2']);
  expect(g.items.reduce((sum, x) => sum + x.cost, 0)).toBe(500);
  expect(acceptOffer(g, rival)).not.toBeNull();
});

it('buys from a stranger, but only with enough cash', () => {
  const g = fresh(), id = offer(g, { cards: ['base1-4'], cash: -20_000 });
  expect(acceptOffer(g, id)).not.toBeNull();
  g.cash = 20_000;
  expect(acceptOffer(g, id)).toBeNull();
  expect(g.cash).toBe(0);
  expect(g.items[0]).toMatchObject({ product: 'base1-4', cost: 20_000 });
});

it('agrees to a counter within the limit, comes closer beyond it, then leaves', () => {
  const g = fresh(), item = own(g, 'base1-4');
  expect(counterOffer(g, offer(g, { item, cash: 500, limit: 800 }), 800)).toEqual({ done: true });
  expect(g.cash).toBe(start.cash + 800);

  const again = own(g, 'base1-4'), id = offer(g, { item: again, cash: 500, limit: 800 });
  expect(counterOffer(g, id, 900).done).toBe(false);
  expect(g.offers[0].cash).toBe(650);
  counterOffer(g, id, 900); counterOffer(g, id, 900);
  expect(g.offers).toHaveLength(0);
  expect(g.items.some(x => x.id === again)).toBe(true);
});

it('never pays more than it should when a counter can’t be afforded', () => {
  const g = fresh(), id = offer(g, { cards: ['base1-4'], cash: -20_000, limit: guidePrice(g, 'base1-4') - 15_000 });
  expect(counterOffer(g, id, -16_000).done).toBe(false);
  expect(g.offers[0].cash).toBe(-20_000);
  expect(g.cash).toBe(start.cash);
  declineOffer(g, id);
  expect(g.offers).toHaveLength(0);
});

it('brings fair offers for good cards over time, and none for worthless ones', () => {
  const g = fresh();
  for (let i = 0; i < 6; i++) own(g, 'base1-4');
  const seen = new Map<number, number>();
  for (let h = 0; h < 24 * 90; h++) {
    step(g);
    for (const o of g.offers) if (o.item !== undefined && !seen.has(o.id)) seen.set(o.id, offerValue(g, o) / guidePrice(g, offerItem(g, o)!.product));
    expect(g.offers.length).toBeLessThanOrEqual(CONFIG.offers.mostOpen);
  }
  const ratios = [...seen.values()];
  expect(ratios.length).toBeGreaterThan(15);
  expect(Math.min(...ratios)).toBeGreaterThan(0.4);
  expect(Math.max(...ratios)).toBeLessThan(1.5);

  const poor = fresh(), cheap = [...BY_ID.values()].filter(p => p.rarity === 'common').sort((a, b) => a.cents - b.cents)[0];
  for (let i = 0; i < 6; i++) own(poor, cheap.id);
  for (let h = 0; h < 24 * 60; h++) { step(poor); expect(poor.offers.some(o => o.item !== undefined)).toBe(false); }
});

/** Plays two months with six cards worth about $2 and these rules. Returns what was bought and sold without asking. */
function rules(set: Partial<Game>) {
  const g = Object.assign(fresh(), set), small = [...BY_ID.values()].find(p => p.rarity === 'rare' && guidePrice(g, p.id) > 120 && guidePrice(g, p.id) < 250)!;
  for (let i = 0; i < 6; i++) own(g, small.id);
  for (let h = 0; h < 24 * 60; h++) step(g);
  return { g, done: (kind: string) => g.log.filter(e => e.kind === kind) };
}

it('buys and sells small cards by itself only when told to', () => {
  const off = rules({}), sell = rules({ autoSell: 80 }), buy = rules({ autoBuy: 100 });
  for (const kind of ['bought', 'sold', 'traded']) expect(off.done(kind)).toHaveLength(0);
  expect(sell.done('sold').length).toBeGreaterThan(0);
  expect(sell.done('bought')).toHaveLength(0);
  expect(buy.done('bought').length).toBeGreaterThan(0);
  expect(buy.done('sold')).toHaveLength(0);
  for (const e of buy.done('bought')) expect(-e.cents).toBeLessThan(CONFIG.offers.big);
  // Swaps wait for the player, whatever the rules say.
  expect([...sell.done('traded'), ...buy.done('traded')]).toHaveLength(0);
});

it('leaves the money for the next bills alone when it buys', () => {
  const loan = { left: 100_000, weekly: 20_000, due: 1e6, late: 0 };
  expect(rules({ autoBuy: 100, loan, cash: 10_000 }).done('bought')).toHaveLength(0);
  expect(rules({ autoBuy: 100, loan, cash: 100_000 }).done('bought').length).toBeGreaterThan(0);
});

it('turns the old rule for small offers into auto-sell', () => {
  const { autoBuy, autoSell, ...old } = JSON.parse(serialize(fresh()));
  expect(restore(JSON.stringify({ ...old, autoAccept: 90 }))).toMatchObject({ autoBuy: 0, autoSell: 90 });
});

it('keeps offers in saves, drops damaged ones, and opens saves from before offers', () => {
  const g = fresh(), item = own(g, 'base1-4');
  offer(g, { item, cards: ['base2-1'], cash: 5, limit: 10 });
  g.patience[g.listings[0].id] = 1;
  expect(restore(serialize(g))).toEqual(g);
  const s = JSON.parse(serialize(g));
  s.offers.push(null, { id: 1 }, { ...s.offers[0], cards: ['gone'] });
  expect(restore(JSON.stringify(s))!.offers).toEqual(g.offers);
  const { offers, patience, autoBuy, autoSell, ...old } = JSON.parse(serialize(g));
  expect(restore(JSON.stringify(old))).toMatchObject({ offers: [], patience: {}, autoBuy: 0, autoSell: 0 });
});
