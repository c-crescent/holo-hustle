import { expect, it } from 'vitest';
import { auctions, bid, startAuction } from '../src/engine/auctions';
import { BY_ID } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { doubt, signs, throwAway } from '../src/engine/fakes';
import { buyPacks, guidePrice, myListings, netWorth, newGame, openPack, sell, step, type Game, type Item } from '../src/engine/game';
import { gradeOf, sendToGrade, worth } from '../src/engine/grading';
import { acceptOffer, makeOffer } from '../src/engine/offers';
import { restore, serialize } from '../src/engine/save';
import { acceptAsk, signLease } from '../src/engine/shop';
import { acceptSeller, putInCase } from '../src/engine/singles';

const start = newGame(21), CARD = 'base1-4', G = CONFIG.grading;
const fresh = (): Game => { const g = structuredClone(start); g.sold = CONFIG.reputation[4].sold; g.cash = 200_000; return g; };
/** A condition for which a fake does, or doesn't, give itself away in hand. */
const plain = [...Array(500)].map((_, i) => 0.3 + i / 1000).find(condition => !signs({ condition, fake: true }, false).some(s => s.sure))!;
const obvious = [...Array(500)].map((_, i) => 0.3 + i / 1000).find(condition => signs({ condition, fake: true }, false).some(s => s.sure))!;
function own(g: Game, condition = plain, fake = true): Item {
  const item: Item = { id: g.nextId++, product: CARD, condition, cost: 900, arrives: g.hour, fake };
  g.items.push(item);
  return item;
}

it('never makes real cards look clearly fake, catches most fakes in hand, and fewer from photos', () => {
  const share = (fake: boolean, photos: boolean, sure: boolean) => {
    let n = 0;
    for (let i = 0; i < 4000; i++) if (signs({ condition: i / 4000, fake }, photos).some(s => s.sure || !sure)) n++;
    return n / 4000;
  };
  expect(share(false, false, true)).toBe(0);
  expect(share(true, false, true)).toBeGreaterThan(0.75);
  expect(share(true, true, true)).toBeGreaterThan(0.3);
  expect(share(true, true, true)).toBeLessThan(0.45);
  expect(share(false, true, false)).toBeLessThan(0.3);
  expect(share(true, true, false)).toBeGreaterThan(0.65);
  expect(signs({ condition: 0.4, fake: true }, true)).toEqual(signs({ condition: 0.4, fake: true }, true));
  expect(signs({ condition: 0.4 }, false)).toEqual([]);
});

it('leaves newcomers, cheap cards and packs alone', () => {
  const g = fresh();
  let fakes = 0;
  for (let i = 0; i < 3000; i++) if (doubt(g, CARD).fake) fakes++;
  expect(fakes / 3000).toBeCloseTo(CONFIG.fakes.chance, 1);
  expect(doubt(g, 'base1-pack')).toEqual({});
  expect(doubt(g, 'base1-58')).toEqual({});
  g.sold = 0;
  expect(doubt(g, CARD)).toEqual({});
  g.store.base1 = 10; g.sold = CONFIG.reputation[4].sold;
  buyPacks(g, 'base1', 10);
  for (const x of [...g.items]) openPack(g, x.id);
  expect(g.items.every(x => x.fake === undefined)).toBe(true);
  for (let h = 0; h < 24 * 30; h++) step(g);
  expect(g.listings.every(l => l.fake === undefined)).toBe(true);
  expect(g.auctions.some(a => a.fake !== undefined)).toBe(true);
  expect(g.auctions.every(a => !a.grade || a.fake === undefined)).toBe(true);
});

it('finds an obvious fake when it arrives, and makes it worthless but not lost', () => {
  const g = fresh(), item = own(g, obvious), quiet = own(g, plain);
  item.arrives = quiet.arrives = g.hour + 1;
  step(g);
  expect(item.exposed).toBe(true);
  expect(quiet.exposed).toBeUndefined();
  expect(worth(g, item)).toBe(0);
  expect(g.log.some(e => e.kind === 'fake')).toBe(true);
  for (const refused of [sell(g, item.id, 500), startAuction(g, item.id, 500, 3), sendToGrade(g, item.id)]) expect(refused).toContain('fake');
  expect(throwAway(g, quiet.id)).not.toBeNull();
  expect(restore(serialize(g))).toEqual(g);
  const before = netWorth(g);
  expect(throwAway(g, item.id)).toBeNull();
  expect(netWorth(g)).toBe(before);
  expect(g.items).not.toContain(item);
});

it('gives the buyer their money back when they were sold a fake', () => {
  const g = fresh(), item = own(g);
  sell(g, item.id, 5);
  const other = own(g), cash = g.cash, sold = g.sold;
  startAuction(g, other.id, 5, 1);
  for (let h = 0; h < 24 * 8; h++) auctions(Object.assign(g, { hour: g.hour + 1 }));
  expect(g.items.find(x => x.id === other.id)?.exposed).toBe(true);
  for (let h = 0; h < 24 * 60 && myListings(g).length; h++) { step(g); g.offers = []; }
  expect(g.items.find(x => x.id === item.id)?.exposed).toBe(true);
  expect(g.sold).toBe(sold);
  expect(g.log.filter(e => e.kind === 'sold')).toHaveLength(0);
  expect(g.cash).toBeGreaterThanOrEqual(cash);
});

it('calls off trades and shop deals when a card of the player is a fake', () => {
  const g = fresh(), item = own(g), l = g.listings.find(x => !x.item && x.cents < guidePrice(g, CARD) / 2)!;
  const reply = makeOffer(g, l.id, 0, [item.id]);
  expect(reply).toMatchObject({ done: false });
  expect(item.exposed).toBe(true);
  expect(g.listings).toContain(l);

  const listed = own(g);
  sell(g, listed.id, 900);
  g.offers = [{ id: g.nextId++, from: 'mall_kid7', item: listed.id, cards: [], cash: 900, limit: 900, patience: 3, said: '', ends: g.hour + 50 }];
  const cash = g.cash;
  expect(acceptOffer(g, g.offers[0].id)).toContain('fake');
  expect(g.cash).toBe(cash);
  expect(myListings(g)).toHaveLength(0);
  expect(g.items.filter(x => x.id === listed.id)).toHaveLength(1);

  signLease(g);
  const shown = own(g);
  putInCase(g, [shown.id]);
  g.shop!.asks = [{ id: g.nextId++, from: 'mall_kid7', set: 'base1', item: shown.id, cash: 900, limit: 900, patience: 3, said: '', ends: g.hour + 50 }];
  expect(acceptAsk(g, g.shop!.asks[0].id)).toContain('fake');
  expect(g.shop!.counter.cards).toHaveLength(0);
  expect(g.items.find(x => x.id === shown.id)?.exposed).toBe(true);
});

it('hands over what the stranger showed, fake or not', () => {
  const g = fresh();
  g.offers = [{ id: g.nextId++, from: 'mall_kid7', cards: [CARD], looks: [{ condition: plain, fake: true }], cash: -500, limit: 100, patience: 3, said: '', ends: g.hour + 50 }];
  expect(restore(serialize(g))!.offers).toEqual(g.offers);
  acceptOffer(g, g.offers[0].id);
  expect(g.items.at(-1)).toMatchObject({ condition: plain, fake: true });
  g.auctions = g.auctions.slice(0, 1);
  Object.assign(g.auctions[0], { product: CARD, condition: 0.44, fake: false, rivals: [], leader: null, price: 0, ends: g.hour + 1, start: 100 });
  delete g.auctions[0].grade;
  bid(g, g.auctions[0].id, 100);
  step(g);
  expect(g.items.at(-1)).toMatchObject({ product: CARD, condition: 0.44, fake: false });
  signLease(g);
  g.shop!.counter.sellers = [{ id: g.nextId++, from: 'attic_mom2', cards: [{ product: CARD, condition: obvious, fake: true }], shown: 1, cash: 600, limit: 500, patience: 3, said: '', ends: g.hour + 50 }];
  acceptSeller(g, g.shop!.counter.sellers[0].id);
  expect(g.items.at(-1)).toMatchObject({ exposed: true, cost: 600 });
});

it('lets grading companies differ in price, speed, strictness and trust', () => {
  const g = fresh();
  for (const c of G.companies) for (const fast of [false, true]) {
    const item = own(g, 0.94, false), cash = g.cash, { fee, days } = fast ? c.fast : c;
    expect(sendToGrade(g, item.id, c.id, fast)).toBeNull();
    expect(cash - g.cash).toBe(fee);
    expect(item.arrives - g.hour).toBe(days * 24);
    expect(restore(serialize(g))).toEqual(g);
    for (let h = 0; h < days * 24; h++) step(g);
    expect(item.grade).toBe(gradeOf(0.94, c));
  }
  const at = (by: string) => worth(g, { product: CARD, grade: 10, by });
  expect(at('north')).toBeGreaterThan(at('lantern'));
  expect(at('lantern')).toBeGreaterThan(at('pocket'));
  expect(gradeOf(0.93, G.companies[1])).toBe(10);
  expect(gradeOf(0.96, G.companies[2])).toBe(9);
  g.sold = CONFIG.reputation[G.level].sold;
  expect(sendToGrade(g, own(g, 0.9, false).id, 'lantern', true)).not.toBeNull();
});

it('keeps the fee when a company finds a fake, and lets some slip past the careless one', () => {
  const g = fresh(), n = 60, count = (by: string) => {
    const items = Array.from({ length: n }, () => own(g));
    for (const x of items) sendToGrade(g, x.id, by);
    for (let h = 0; h < 24 * 21; h++) step(g);
    expect(items.every(x => x.exposed ? !x.grade && !x.grading : !!x.grade)).toBe(true);
    return items.filter(x => x.exposed).length;
  };
  expect(count('north')).toBe(n);
  const pocket = count('pocket');
  expect(pocket).toBeGreaterThan(n * 0.5);
  expect(pocket).toBeLessThan(n);
  expect(BY_ID.get(CARD)!.rarity).toBe('holo');
});

it('makes every company the best choice for some card', () => {
  // Average profit over ungraded for a card that looks near perfect, at three prices.
  const best = (guide: number, lo: number, hi: number) => {
    const score = G.companies.map(c => {
      let sum = 0, n = 0;
      for (let x = lo; x < hi; x += 0.001) {
        const value = G.value[gradeOf(x, c) - 1];
        sum += guide * (value > 1 ? 1 + (value - 1) * c.trust : value) - guide; n++;
      }
      return sum / n * 0.9 - c.fee;
    });
    return G.companies[score.indexOf(Math.max(...score))].id;
  };
  expect(best(350, 0.9, 1)).toBe('pocket');
  expect(best(1_200, 0.9, 1)).toBe('lantern');
  expect(best(6_000, 0.94, 1)).toBe('north');
});
