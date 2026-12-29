import { describe, expect, it } from 'vitest';
import { bills } from '../src/engine/shop';
import { borrow, debt, graceLeft, loanLimit, nextPayment, overdue, payOverdue, repay } from '../src/engine/bank';
import { PRODUCTS } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { netWorth, newGame, spares, step, type Game } from '../src/engine/game';
import { cardsIn, GOALS, setProgress } from '../src/engine/goals';
import { restore, serialize } from '../src/engine/save';
import { advertise, shelfPrice, signLease, traffic } from '../src/engine/shop';

const S = CONFIG.shop, L = CONFIG.loans, start = newGame(77);
const at = (lv: number, cash = 100_000): Game => { const g = structuredClone(start); g.sold = CONFIG.reputation[lv].sold; g.cash = cash; return g; };
const run = (g: Game, hours: number) => { for (let i = 0; i < hours; i++) step(g); };
const give = (g: Game, products: string[]) => { for (const product of products) g.items.push({ id: g.nextId++, product, condition: 0.7, cost: 10, arrives: g.hour }); };

describe('loans', () => {
  it('lends within the limit of the level, once at a time, without changing what the player is worth', () => {
    expect(borrow(at(0), L.smallest)).not.toBeNull();
    const g = at(3), before = netWorth(g);
    expect(borrow(g, loanLimit(g) + 1)).not.toBeNull();
    expect(borrow(g, loanLimit(g))).toBeNull();
    expect(netWorth(g)).toBe(before);
    expect(borrow(g, L.smallest)).not.toBeNull();
  });
  it('is paid back in equal weekly parts with interest', () => {
    const g = at(3, 100_000);
    borrow(g, 40_000);
    let paid = 0;
    for (let w = 0; w < L.weeks; w++) { paid += nextPayment(g); run(g, 168); }
    expect(g.loan).toBeUndefined();
    expect(paid).toBeGreaterThan(40_000);
    expect(paid).toBeLessThan(40_000 * 1.12);
    expect(g.log.some(e => e.text === 'Paid off your loan')).toBe(true);
  });
  it('can be paid back early', () => {
    const g = at(3);
    borrow(g, 20_000);
    expect(repay(g, 5_000)).toBeNull();
    expect(debt(g)).toBe(15_000);
    expect(repay(g, 99_999)).toBeNull();
    expect(g.loan).toBeUndefined();
    expect(g.cash).toBe(100_000);
  });
});

describe('unpaid bills', () => {
  const broke = () => { const g = at(3, S.deposit + S.rent); g.items = []; g.listings = g.listings.filter(l => !l.item); g.goals = Object.fromEntries(GOALS.map(x => [x.id, 0])); signLease(g); return g; };
  it('leave three weeks to pay, with warnings, and paying stops the countdown', () => {
    const g = broke();
    run(g, 168);
    expect(overdue(g)).toBeGreaterThan(0);
    expect(graceLeft(g)).toBe(L.graceDays * 24);
    run(g, 168);
    expect(g.log.some(e => e.text.startsWith('2 weeks left to pay'))).toBe(true);
    g.cash = 1_000;
    expect(payOverdue(g)).toBeNull();
    expect([g.cash, overdue(g) > 0]).toEqual([0, true]);
    g.cash = 50_000;
    step(g);
    expect([overdue(g), graceLeft(g)]).toEqual([0, null]);
    run(g, 24 * 5);
    expect(g.bankruptAt).toBeUndefined();
  });
  it('end in bankruptcy, which takes the shop and only as many cards as the debt needs', () => {
    const g = broke();
    g.shop!.owes = 30_000;
    give(g, ['base1-4', 'base1-4', 'base1-4', 'base1-4', 'base1-4', 'base1-4', 'base1-58']);
    const before = g.items.length;
    run(g, L.graceDays * 24 + 1);
    expect(g.bankruptAt).toBeDefined();
    expect([g.shop, g.loan, g.lateSince]).toEqual([undefined, undefined, undefined]);
    expect(g.items.length).toBeGreaterThan(0);
    expect(g.items.length).toBeLessThan(before);
    expect(g.cash).toBeGreaterThanOrEqual(0);
    expect(debt(g)).toBe(0);
  });
  it('never happen to someone without a shop or a loan', () => {
    const g = at(0, 0);
    run(g, 24 * 60);
    expect(g.lateSince).toBeUndefined();
    expect(g.bankruptAt).toBeUndefined();
  });
  it('are seen coming', () => {
    const g = at(3, 200_000);
    signLease(g); borrow(g, 40_000);
    expect(bills(g, 24)).toBe(0);
    expect(bills(g, 168)).toBe(S.rent + nextPayment(g));
  });
});

describe('sets and milestones', () => {
  it('counts what is missing from a set', () => {
    const g = at(0);
    g.items = [];
    const cards = cardsIn('base2');
    give(g, cards.slice(1).map(p => p.id));
    const p = setProgress(g, 'base2');
    expect([p.all, p.have, p.missing[0].id]).toEqual([cards.length, cards.length - 1, cards[0].id]);
    give(g, [cards[0].id]);
    step(g);
    expect(g.goals.set).toBe(g.hour);
    expect(g.goals.sets).toBeUndefined();
    expect(g.items.filter(x => x.product.endsWith('-pack')).length).toBeGreaterThanOrEqual(10);
  });
  it('gives each reward once, and keeps it in the save', () => {
    const g = at(0);
    g.sold = 100;
    step(g);
    const packs = () => g.items.filter(x => x.product.endsWith('-pack')).length;
    expect(g.goals.sale).toBe(1);
    const had = packs();
    run(g, 30);
    expect(packs()).toBe(had);
    expect(restore(serialize(g))).toEqual(g);
  });
  it('has unique ids and reachable targets', () => {
    expect(new Set(GOALS.map(x => x.id)).size).toBe(GOALS.length);
    for (const goal of GOALS) { const [now, target] = goal.at(start); expect(now).toBeGreaterThanOrEqual(0); expect(target).toBeGreaterThan(0); }
  });
  it('keeps one of each when asked to', () => {
    const g = at(0), [a, b] = PRODUCTS.filter(p => p.rarity === 'common');
    g.items = [];
    give(g, [a.id, a.id, b.id]);
    expect(spares(g)).toHaveLength(3);
    g.keepOne = true;
    expect(spares(g).map(x => x.product)).toEqual([a.id]);
  });
});

it('advertising brings people in for a while, and a sale lowers the prices', () => {
  const g = at(3, 200_000);
  expect(advertise(g, 'flyers')).not.toBeNull();
  signLease(g);
  g.hour = 24 * 5 + 15;
  const plain = traffic(g, g.shop!), price = shelfPrice(g, g.shop!.shelves[0]);
  expect(advertise(g, 'magazine')).not.toBeNull();
  expect(advertise(g, 'sale')).toBeNull();
  expect(traffic(g, g.shop!)).toBeGreaterThan(plain * 1.2);
  expect(shelfPrice(g, g.shop!.shelves[0])).toBeLessThan(price);
  expect(advertise(g, 'flyers')).not.toBeNull();
  expect(restore(serialize(g))!.shop!.ad).toEqual(g.shop!.ad);
  run(g, CONFIG.ads.sale.days * 24);
  expect(g.shop!.ad).toBeUndefined();
});
