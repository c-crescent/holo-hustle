import { expect, it } from 'vitest';
import { canCopy, copiesLeft, copyCost, isOver, orderCopy } from '../src/engine/copies';
import { CONFIG } from '../src/engine/config';
import { throwAway } from '../src/engine/fakes';
import { guidePrice, myListings, netWorth, newGame, sell, step, type Game } from '../src/engine/game';
import { owned } from '../src/engine/goals';
import { sendToGrade } from '../src/engine/grading';
import { acceptOffer } from '../src/engine/offers';
import { restore, serialize } from '../src/engine/save';
import { startAuction } from '../src/engine/auctions';

const K = CONFIG.copies, start = newGame(8), CARD = 'base1-4';
const crook = (): Game => { const g = structuredClone(start); g.cash = 500_000; g.sold = CONFIG.reputation[3].sold; g.items = []; return g; };
const run = (g: Game, hours: number) => { for (let i = 0; i < hours; i++) step(g); };
/** Offers a copy to a stranger, who may notice. */
function pass(g: Game, quality: number, price = 900) {
  const item = { id: g.nextId++, product: CARD, condition: 0.9, cost: 100, arrives: g.hour, fake: true, copy: quality };
  g.items.push(item);
  g.offers = [{ id: g.nextId++, from: 'mall_kid7', item: item.id, cards: [], cash: price, limit: price, patience: 3, said: '', ends: g.hour + 50 }];
  return { item, refused: acceptOffer(g, g.offers[0].id) };
}

it('takes orders from known players, a few a week, and never counts a copy as worth anything', () => {
  const g = crook();
  g.sold = 0;
  expect(canCopy(g)).toBe(false);
  expect(orderCopy(g, CARD, 1)).not.toBeNull();
  g.sold = CONFIG.reputation[3].sold;
  expect(orderCopy(g, 'base1-58', 1)).not.toBeNull();
  expect(orderCopy(g, 'base1-pack', 1)).not.toBeNull();
  const worth = netWorth(g), cost = copyCost(g, CARD, 1);
  for (let i = 0; i < K.aWeek; i++) expect(orderCopy(g, CARD, 1)).toBeNull();
  expect(orderCopy(g, CARD, 1)).not.toBeNull();
  expect(worth - netWorth(g)).toBe(cost * K.aWeek);
  expect(restore(serialize(g))).toEqual(g);
  run(g, 24 * K.qualities[1].days);
  expect(copiesLeft(g)).toBe(K.aWeek);
  expect(g.items.filter(x => x.copy === 1 && !x.exposed)).toHaveLength(K.aWeek);
  expect(owned(g).has(CARD)).toBe(false);
  const { id } = g.items.find(x => x.copy === 1)!;
  expect(sendToGrade(g, id)).not.toBeNull();
  expect(throwAway(g, id)).toBeNull();
});

it('costs more for better copies, which fewer people notice', () => {
  const g = crook();
  let last = 1;
  K.qualities.forEach((q, quality) => {
    if (quality) expect(copyCost(g, CARD, quality)).toBeGreaterThan(copyCost(g, CARD, quality - 1));
    let caught = 0;
    for (let i = 0; i < 600; i++) { delete g.shady; g.sold = 200_000; if (pass(g, quality).refused) caught++; g.items = []; }
    expect(caught / 600).toBeGreaterThan(q.noticed - 0.07);
    expect(caught / 600).toBeLessThan(q.noticed + 0.07);
    expect(caught / 600).toBeLessThan(last);
    last = caught / 600;
  });
});

it('hurts to be caught: no sale, less reputation, more suspicion that fades', () => {
  const g = crook();
  let r = pass(g, 0);
  while (!r.refused) { g.sold = 200_000; r = pass(g, 0); }
  expect(r.item).toMatchObject({ exposed: true });
  expect(g.sold).toBeLessThan(200_000);
  const { suspicion } = g.shady!;
  expect(suspicion).toBeGreaterThan(K.suspicion[0]);
  run(g, 24 * 10);
  expect(g.shady!.suspicion).toBeCloseTo(suspicion - K.fades * 10);
});

it('forgives players who pass on a fake without knowing', () => {
  const g = crook();
  g.items.push({ id: g.nextId++, product: CARD, condition: 0.9, cost: 100, arrives: g.hour, fake: true });
  g.offers = [{ id: g.nextId++, from: 'mall_kid7', item: g.items[0].id, cards: [], cash: 900, limit: 900, patience: 3, said: '', ends: g.hour + 50 }];
  expect(acceptOffer(g, g.offers[0].id)).not.toBeNull();
  expect(g.shady).toBeUndefined();
  expect(g.sold).toBe(CONFIG.reputation[3].sold);
});

it('stops the player from selling, gives everything back once, and ends the game the third time', () => {
  const g = crook();
  for (let ban = 1; ban <= K.bans.length; ban++) {
    const real = Array.from({ length: 3 }, () => { const id = g.nextId++; g.items.push({ id, product: 'base1-2', condition: 0.9, cost: 100, arrives: g.hour }); return id; });
    sell(g, real[0], 99_999); sell(g, real[1], 99_999); startAuction(g, real[2], 99_999, 7);
    while (g.shady?.bans !== ban) pass(g, 0);
    expect(myListings(g)).toHaveLength(0);
    expect(g.auctions.filter(a => a.item)).toHaveLength(0);
    for (const id of real) expect(g.items.filter(x => x.id === id)).toHaveLength(1);
    expect(sell(g, real[0], 100)).not.toBeNull();
    expect(startAuction(g, real[0], 100, 3)).not.toBeNull();
    expect(restore(serialize(g))).toEqual(g);
    run(g, 24 * K.bans[ban - 1]);
    expect(isOver(g)).toBe(false);
    expect(sell(g, real[0], 100)).toBeNull();
    g.items = [];
  }
  while (!isOver(g)) pass(g, 0);
  const { hour } = g;
  run(g, 48);
  expect(g.hour).toBe(hour);
  expect(isOver(restore(serialize(g))!)).toBe(true);
});

it('never loses or doubles a card when a ban comes from an ordinary sale', () => {
  for (let i = 0; i < 40; i++) {
    const g = crook(); g.rng += i * 99;
    g.shady = { suspicion: K.banAt - 1, bans: 0, until: 0, week: 0, made: 0 };
    const ids: number[] = [];
    for (let n = 0; n < 12; n++) {
      const id = g.nextId++; ids.push(id);
      g.items.push({ id, product: CARD, condition: 0.9, cost: 100, arrives: g.hour, ...(n % 2 && { fake: true, copy: 0 }) });
      if (n < 8) sell(g, id, Math.round(guidePrice(g, CARD) * (n % 2 ? 0.5 : 3))); else startAuction(g, id, 100, 1);
    }
    for (let h = 0; h < 24 * 5; h++) {
      step(g); g.offers = [];
      const all = [...g.items, ...g.listings.flatMap(l => l.item ?? []), ...g.auctions.flatMap(a => a.item ?? [])].map(x => x.id);
      expect(new Set(all).size).toBe(all.length);
      if (g.shady!.bans) { expect(myListings(g)).toHaveLength(0); expect(g.auctions.some(a => a.item)).toBe(false); break; }
    }
  }
});

it('never gives back something that sold in the same hour as a ban', () => {
  let both = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const g = crook();
    g.rng = seed * 99; g.listings = []; g.auctions = [];
    g.shady = { suspicion: K.banAt - 1, bans: 0, until: 0, week: 0, made: 0 };
    const add = (copy?: number) => { const id = g.nextId++; g.items.push({ id, product: CARD, condition: 0.9, cost: 100, arrives: g.hour, ...(copy !== undefined && { fake: true, copy }) }); return id; };
    const real = Array.from({ length: 9 }, () => add()), copies = Array.from({ length: 9 }, () => add(0));
    for (const id of [...real, ...copies]) expect(sell(g, id, 100)).toBeNull();
    while (!g.shady!.bans && myListings(g).length) {
      const before = g.log.length;
      step(g);
      const sold = g.log.slice(0, g.log.length - before).filter(e => e.kind === 'sold').length;
      if (g.shady!.bans && sold) both++;
    }
    const sales = g.log.filter(e => e.kind === 'sold').length;
    expect(g.items.filter(x => x.product === CARD).length + myListings(g).length + sales).toBe(18);
  }
  expect(both).toBeGreaterThan(0);
});
