import { expect, it } from 'vitest';
import { BY_ID, isHolo, out, SETS } from '../src/engine/catalog';
import { cancel, cantPlan, forWish, grant, plan, prizes, spare, today, turnout, type Plan, type Regular } from '../src/engine/community';
import { CONFIG } from '../src/engine/config';
import { guidePrice, newGame, step, type Game } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';
import { needs, signLease, traffic } from '../src/engine/shop';

const E = CONFIG.events, start = newGame(77);
/** Someone with a well-stocked shop, on a Monday morning. */
function keeper(lv = 4): Game {
  const g = structuredClone(start);
  g.cash = 500_000; g.sold = CONFIG.reputation[lv].sold;
  signLease(g);
  for (const x of g.shop!.shelves) x.left = 72;
  for (const k of ['base1', 'base2', 'base3']) g.shop!.back[k] = 4;
  return g;
}
const run = (g: Game, hours: number) => { for (let i = 0; i < hours; i++) step(g); };
const until = (g: Game, hour: number) => run(g, hour - g.hour);
const regular = (g: Game, more: Partial<Regular> = {}): Regular => {
  const r: Regular = { id: g.nextId++, name: 'mall_kid7', taste: { holo: true }, visits: 1, hearts: 2, ...more };
  g.shop!.club.regulars.push(r);
  return r;
};

it('plans one event a day, up to two weeks ahead, for players who are known well enough', () => {
  const g = keeper(3), cash = g.cash;
  expect(plan(g, 'trade', today(g))).not.toBeNull();
  expect(plan(g, 'trade', today(g) + E.ahead + 1)).not.toBeNull();
  expect(cantPlan(g, 'cup', 5)).toContain('Top dealer');
  expect(cantPlan(g, 'party', 5)).not.toBeNull();
  expect(plan(g, 'trade', 5)).toBeNull();
  expect(cash - g.cash).toBe(E.kinds.trade.cost);
  expect(plan(g, 'trade', 5)).not.toBeNull();
  expect(restore(serialize(g))).toEqual(g);
  expect(cancel(g, 5)).toBeNull();
  expect(cancel(g, 5)).not.toBeNull();
});

it('draws more people with notice, on weekends and after a break', () => {
  const g = keeper(), at = (p: Partial<Plan>) => turnout(g, { kind: 'trade', day: 12, made: 2, fee: 0, ...p });
  expect(at({ made: 11 })).toBeLessThan(at({}) * 0.7);
  expect(at({ day: 14, made: 4 })).toBeLessThan(at({}));
  const before = at({});
  g.shop!.club.held.push({ kind: 'trade', day: 8 });
  expect(at({})).toBeLessThan(before * 0.6);
  expect(turnout(g, { kind: 'cup', day: 12, made: 2, fee: 800 })).toBeLessThan(turnout(g, { kind: 'cup', day: 12, made: 2, fee: 300 }));
});

it('fills the shop on the day of a trade night, and brings cards and regulars', () => {
  let sellers = 0, met = 0, people = 0;
  for (let i = 0; i < 100; i++) {
    const g = keeper(); g.rng += i * 1000;
    plan(g, 'trade', 5);
    until(g, 5 * 24 + 12);
    const quiet = structuredClone(g); quiet.shop!.club.plans = [];
    expect(traffic(g, g.shop!)).toBeCloseTo(traffic(quiet, quiet.shop!) * E.kinds.trade.crowd);
    const before = g.shop!.counter.sellers.length, regulars = g.shop!.club.regulars.length;
    until(g, 5 * 24 + E.hour);
    const e = g.log.find(x => x.kind === 'event')!;
    expect(e.text).toMatch(/^Trade night: \d+ people came$/);
    people += Number(e.text.match(/\d+/)![0]);
    sellers += g.shop!.counter.sellers.length - before; met += g.shop!.club.regulars.length - regulars;
    expect(g.shop!.club.held).toEqual([{ kind: 'trade', day: 5 }]);
    expect(g.shop!.club.plans).toEqual([]);
  }
  expect(people / 100).toBeGreaterThan(6);
  expect(sellers / 100).toBeGreaterThan(1);
  expect(met / 100).toBeGreaterThan(0.4);
}, 20_000);   // 100 games, about 2 seconds here and twice that on a busy server

it('takes entry fees and gives packs as prizes at a tournament', () => {
  const g = keeper();
  plan(g, 'cup', 5, 500);
  until(g, 5 * 24 + E.hour - 1);
  const packs = spare(g.shop!), sold = g.shop!.today.by, had = JSON.stringify(sold);
  step(g);
  const e = g.log.find(x => x.kind === 'event')!, people = Number(e.text.match(/\d+/)![0]);
  expect(e.cents).toBe(people * 500);
  const bought = had === JSON.stringify(g.shop!.today.by) ? 0 : 60;   // customers may buy in the same hour
  expect(packs - spare(g.shop!)).toBeGreaterThanOrEqual(prizes(people));
  expect(packs - spare(g.shop!)).toBeLessThanOrEqual(prizes(people) + bought);
});

it('warns about missing prizes, and calls the tournament off without them', () => {
  const g = keeper();
  for (const x of g.shop!.shelves) x.left = 0;
  for (const k of Object.keys(g.shop!.back)) g.shop!.back[k] = 0;
  plan(g, 'cup', 2);
  expect(needs(g).some(n => n.kind === 'prizes')).toBe(true);
  const r = regular(g);
  until(g, 2 * 24 + E.hour);
  expect(g.log.some(x => x.kind === 'event' && x.text.includes('called off'))).toBe(true);
  expect(r.hearts).toBeLessThan(2);
  expect(g.shop!.club.held).toEqual([]);
});

it('allows a release party only while a set is new', () => {
  const g = keeper(), set = SETS.find((s, i) => s.from > 0 && s.from - SETS[i - 1].from > 24 * 30)!, day = set.from / 24;
  g.hour = (day - 3) * 24;
  expect(cantPlan(g, 'party', day - 1)).not.toBeNull();
  expect(cantPlan(g, 'party', day)).toBeNull();
  expect(cantPlan(g, 'party', day + E.partyDays - 1)).toBeNull();
  expect(cantPlan(g, 'party', day + E.partyDays)).not.toBeNull();
});

it('lets regulars ask for a card, pay extra for it, and like the shop more', () => {
  const g = keeper(), r = regular(g, { wish: { product: 'base1-4', cents: 6_000, ends: g.hour + 100 } });
  expect(forWish(g, r)).toBeUndefined();
  expect(grant(g, r.id)).not.toBeNull();
  g.items.push({ id: g.nextId++, product: 'base1-4', condition: 0.8, cost: 100, arrives: g.hour, grade: 9 }, { id: g.nextId++, product: 'base1-4', condition: 0.8, cost: 100, arrives: g.hour });
  expect(needs(g).some(n => n.kind === 'wish')).toBe(true);
  expect(restore(serialize(g))).toEqual(g);
  const cash = g.cash, sold = g.sold;
  expect(grant(g, r.id)).toBeNull();
  expect(g.cash - cash).toBe(6_000);
  expect(g.sold - sold).toBe(6_000);
  expect(g.items.filter(x => x.product === 'base1-4').map(x => x.grade)).toEqual([9]);
  expect(r.hearts).toBe(3);
  expect(r.wish).toBeUndefined();
});

it('does not take a fake from the player', () => {
  const g = keeper(), r = regular(g, { wish: { product: 'base1-4', cents: 6_000, ends: g.hour + 100 } }), cash = g.cash;
  g.items.push({ id: g.nextId++, product: 'base1-4', condition: 0.8, cost: 100, arrives: g.hour, fake: true });
  expect(grant(g, r.id)).toContain('fake');
  expect(g.cash).toBe(cash);
  expect(g.items.at(-1)!.exposed).toBe(true);
});

it('has regulars come by, ask for things they like, and stay within the limit', () => {
  const g = keeper(), wishes = new Set<string>();
  for (let h = 0; h < 24 * 200; h++) {
    for (const x of g.shop!.shelves) x.left = 72;
    g.cash = 500_000; step(g);
    for (const r of g.shop!.club.regulars) if (r.wish) {
      wishes.add(`${r.id} ${r.wish.product}`);
      const p = BY_ID.get(r.wish.product)!, t = r.taste;
      expect('set' in t ? p.set === t.set : 'type' in t ? p.type === t.type : isHolo(p.rarity)).toBe(true);
      expect(out(g).sets.some(s => s.id === p.set)).toBe(true);
    }
  }
  expect(g.shop!.club.regulars.length).toBeGreaterThan(3);
  expect(g.shop!.club.regulars.length).toBeLessThanOrEqual(E.mostRegulars[4]);
  expect(wishes.size).toBeGreaterThan(8);
});

it('makes one type of card dearer before a big tournament, and lets it fall again', () => {
  const rise: number[] = [], after: number[] = [];
  for (let i = 0; i < 6; i++) {
    const g = structuredClone(start); g.rng += i * 7;
    while (!g.cup) step(g);
    const { cup } = g, cards = out(g).products.filter(p => p.type === cup.type), sum = () => cards.reduce((n, p) => n + guidePrice(g, p.id), 0);
    expect(cup.day % 7).toBe(5);
    expect(restore(serialize(g))).toEqual(g);
    const a = sum(); until(g, cup.day * 24); const b = sum(); run(g, 24 * 50); if (g.cup?.type !== cup.type) after.push(sum() / b);
    rise.push(b / a);
  }
  const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / xs.length;
  expect(mean(rise)).toBeGreaterThan(1.05);
  expect(mean(after)).toBeLessThan(1);
});
