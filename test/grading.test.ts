import { expect, it } from 'vitest';
import { CONFIG } from '../src/engine/config';
import { buyPacks, guidePrice, myListings, netWorth, newGame, openPack, sell, sellBulk, spares, step, type Game } from '../src/engine/game';
import { factor, gradeOf, look, sendToGrade, worth } from '../src/engine/grading';
import { restore, serialize } from '../src/engine/save';

const start = newGame(12);
const fresh = (): Game => { const g = structuredClone(start); g.sold = CONFIG.reputation[CONFIG.grading.level].sold; return g; };
function own(g: Game, product = 'base1-4', condition = 0.97): number {
  const id = g.nextId++;
  g.items.push({ id, product, condition, cost: 500, arrives: g.hour });
  return id;
}

it('gives every condition a grade from 1 to 10, better ones never lower', () => {
  let last = 1;
  for (let c = 0; c <= 1; c += 0.001) { const n = gradeOf(c); expect(n).toBeGreaterThanOrEqual(last); last = n; }
  expect([gradeOf(0), gradeOf(1)]).toEqual([1, 10]);
});

it('always shows a range that holds the real grade, and shows more in hand than in photos', () => {
  let hand = 0, photos = 0;
  for (let c = 0; c <= 1; c += 0.0007) for (const byPhoto of [false, true]) {
    const l = look(c, byPhoto);
    expect(gradeOf(c)).toBeGreaterThanOrEqual(l.from);
    expect(gradeOf(c)).toBeLessThanOrEqual(l.to);
    expect(look(c, byPhoto)).toEqual(l);
    if (byPhoto) photos += l.to - l.from; else hand += l.to - l.from;
  }
  expect(photos).toBeGreaterThan(hand * 1.5);
  expect(look(0.5, true).areas.filter(a => a.score === null)).toHaveLength(2);
});

it('takes the fee, keeps the card away, and returns it with a grade that changes its value', () => {
  const g = fresh(), id = own(g), before = netWorth(g);
  expect(sendToGrade(g, id)).toBeNull();
  expect(netWorth(g)).toBe(before - CONFIG.grading.companies[0].fee);
  expect(sell(g, id, 100)).not.toBeNull();
  expect(sendToGrade(g, id)).not.toBeNull();
  const away = restore(serialize(g))!;
  expect(away).toEqual(g);
  for (let h = 0; h < CONFIG.grading.companies[0].days * 24; h++) step(g);
  const item = g.items.find(x => x.id === id)!;
  expect(item).toMatchObject({ grade: 10, cost: 500 + CONFIG.grading.companies[0].fee });
  expect(item.grading).toBeUndefined();
  expect(worth(g, item)).toBe(Math.round(guidePrice(g, 'base1-4') * CONFIG.grading.value[9]));
  expect(sendToGrade(g, id)).not.toBeNull();
  sell(g, id, worth(g, item));
  expect(myListings(g)[0].grade).toBe(10);
  expect(restore(serialize(g))).toEqual(g);
});

it('refuses packs, cards in the post, and players who are not known well enough', () => {
  const g = fresh(), id = own(g);
  g.sold = 0;
  expect(sendToGrade(g, id)).not.toBeNull();
  g.sold = CONFIG.reputation[CONFIG.grading.level].sold;
  buyPacks(g, 'base1', 1);
  expect(sendToGrade(g, g.items.at(-1)!.id)).not.toBeNull();
  g.items[0].arrives = g.hour + 5;
  expect(sendToGrade(g, id)).not.toBeNull();
  g.items[0].arrives = g.hour; g.cash = 0;
  expect(sendToGrade(g, id)).not.toBeNull();
});

it('leaves graded commons out of the bulk sale', () => {
  const g = fresh(), id = own(g, 'base1-46');
  g.items[0].grade = 9;
  expect(spares(g)).toHaveLength(0);
  expect(sellBulk(g, [id])).not.toBeNull();
});

it('rewards picking what to grade, and neither ruins nor rewards grading everything', () => {
  // Average result of grading a fresh $12 holo without looking, against its price and the fee.
  let blind = 0, picked = 0, tries = 0, n = 0;
  for (let c = 0.6; c < 1; c += 0.0005) {
    const gain = 1200 * (factor({ product: 'base1-4', grade: gradeOf(c) }) - 1) - CONFIG.grading.companies[0].fee;
    blind += gain; n++;
    if (look(c, false).from >= 9) { picked += gain; tries++; }
  }
  expect(Math.abs(blind / n)).toBeLessThan(250);
  expect(picked / tries).toBeGreaterThan(400);
});

it('gives cards from packs a condition worth grading', () => {
  const g = fresh();
  g.cash = 100_000; g.store.base1 = 20;
  buyPacks(g, 'base1', 20);
  const cards = g.items.map(x => x.id).flatMap(id => openPack(g, id) as { condition: number }[]);
  for (const c of cards) expect(gradeOf(c.condition)).toBeGreaterThanOrEqual(7);
});
