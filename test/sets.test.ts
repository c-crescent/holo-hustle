import { expect, it } from 'vitest';
import { BY_ID, lastPrint, nextPrint, nextSets, out, pool, replaced, SETS } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { cardsIn, extrasIn } from '../src/engine/goals';
import { buy, buyPacks, guidePrice, newGame, newMarket, openPack, PACKS, step, weekly, type Game, type Item } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';
import { endLease, order, setRepeat, setShelf, signLease } from '../src/engine/shop';

const start = newGame(5), of = (id: string) => SETS.find(s => s.id === id)!, fourth = of('base4'), fifth = of('base5');
/** A rich, well-known player an hour before a set comes out. */
function before(set: { from: number }, shop = false): Game {
  const g = structuredClone(start);
  g.cash = 500_000; g.sold = CONFIG.reputation[4].sold;
  if (shop) signLease(g);
  while (g.hour < set.from - 1) step(g);
  return g;
}

it('starts with the sets of 1999 and 2022, and nothing from the future', () => {
  const g = structuredClone(start);
  expect(out(g).sets.map(s => s.name)).toEqual(['Base Set', 'Brilliant Stars', 'Astral Radiance', 'Jungle', 'Pokémon GO', 'Lost Origin', 'Fossil']);
  expect(nextSets(g).sets.map(s => s.name)).toEqual(['Silver Tempest']);
  while (g.hour < 24 * 60) {
    step(g);
    for (const x of [...g.listings, ...g.auctions]) expect(out(g).sets.some(s => s.id === BY_ID.get(x.product)!.set)).toBe(true);
    for (const x of g.offers) for (const c of x.cards) expect(out(g).sets.some(s => s.id === BY_ID.get(c)!.set)).toBe(true);
  }
});

it('brings a new set to the shop, with prices that start high and settle', () => {
  const g = before(fourth);
  expect(g.markets['base4-4']).toBeUndefined();
  step(g);
  expect(g.log.some(e => e.kind === 'set')).toBe(true);
  expect(g.store).toHaveProperty(fourth.id, CONFIG.reputation[4].packs);
  expect(Object.keys(g.store)).toHaveLength(6);
  const cards = out(g).products.filter(p => p.set === fourth.id && p.rarity !== 'pack'), sum = () => cards.reduce((n, p) => n + guidePrice(g, p.id), 0), first = sum();
  expect(buyPacks(g, fourth.id, 1)).toBeNull();
  expect(restore(serialize(g))).toEqual(g);
  g.cup = { name: '', type: '', day: 1e6 };   // no tournament, which would push prices up again
  for (let h = 0; h < 24 * 60; h++) step(g);
  expect(sum()).toBeLessThan(first * 0.95);
  expect(g.listings.some(l => BY_ID.get(l.product)!.set === fourth.id)).toBe(true);
});

it('drops the oldest set of the same line once there are four, and sells it online for more and more', () => {
  const g = before(fourth);
  const usual = g.markets['base1-pack'].base;
  expect(g.listings.some(l => l.product === 'base1-pack')).toBe(false);
  step(g);
  expect(Object.keys(g.store).filter(id => of(id).line === 1999).sort()).toEqual(['base2', 'base3', 'base4']);
  expect(Object.keys(g.store).filter(id => of(id).line === 2022)).toHaveLength(3);
  expect(buyPacks(g, 'base1', 1)).not.toBeNull();
  let online;
  for (let h = 0; h < 24 * 14; h++) { step(g); online ??= g.listings.find(l => l.product === 'base1-pack'); }
  expect(online).toBeDefined();
  const l = g.listings.find(x => x.product === 'base1-pack' && !x.item)!;
  g.cash = 1_000_000;
  expect(buy(g, l.id)).toBeNull();
  expect(g.items.at(-1)!.arrives).toBeGreaterThan(g.hour);
  expect(restore(serialize(g))).toEqual(g);
  for (let h = 0; h < 24 * 365; h++) step(g);
  expect(g.markets['base1-pack'].base).toBeGreaterThan(usual * 1.1);
  expect(g.store).toEqual(weekly(g));
});

it('moves the weekly order and an empty shelf of the shop to the new set', () => {
  const g = before(fourth, true), s = g.shop!;
  setRepeat(g, 'base1', 2); setRepeat(g, 'base2', 1);
  s.shelves = [{ set: 'base1', kind: 'pack', left: 0, percent: 130 }, { set: 'base2', kind: 'pack', left: 5, percent: 120 }];
  s.orders = []; s.back.base1 = s.loose.base1 = 0;
  step(g);
  expect(s.repeat).toMatchObject({ base1: 0, base2: 1, base4: 2 });
  expect(order(g, 'base1')).not.toBeNull();
  expect(order(g, 'base4')).toBeNull();
  for (let h = 0; h < 24; h++) step(g);
  expect(s.shelves[0]).toMatchObject({ set: 'base4', percent: 130 });
  expect(setShelf(g, 1, 'base1', 'pack')).not.toBeNull();
});

it('keeps old stock on its shelf until it is sold, and hands it back at the end of the lease', () => {
  const g = before(fourth, true), s = g.shop!;
  s.shelves = [{ set: 'base1', kind: 'pack', left: 60, percent: 300 }]; s.orders = [];
  for (let h = 0; h < 48; h++) step(g);
  expect(s.shelves[0].set).toBe('base1');
  g.items = []; s.orders = [];
  expect(endLease(g)).toBeNull();
  expect(g.items.filter(x => x.product === 'base1-pack').length).toBeGreaterThan(30);
});

it('gives an older save the sets that came out in the meantime', () => {
  const g = before(fifth), old = JSON.parse(serialize(g));
  for (const id of Object.keys(old.markets)) if (BY_ID.get(id)!.set === 'base4') delete old.markets[id];
  old.store = { base1: 1, base2: 1, base3: 1 };
  const back = restore(JSON.stringify(old))!;
  expect(back.store).toMatchObject({ base2: 1, base4: CONFIG.reputation[4].packs });
  expect(back.markets['base4-4'].guide).toBeGreaterThan(0);
  expect(back.markets['base4-4'].history.length).toBeGreaterThan(1);
  step(back); step(back);
  expect(Object.keys(back.store)).toContain('base5');
});

it('carries the shop’s weekly orders over several sets an older save missed', () => {
  const g = before(of('neo1'), true);
  step(g);
  // As if the last three sets were added by an update: the save knows nothing about them.
  const old = JSON.parse(serialize(g)), known = SETS.filter(s => s.line === 1999).slice(0, 5);
  for (const id of Object.keys(old.markets)) if (!known.some(o => o.id === BY_ID.get(id)!.set)) delete old.markets[id];
  old.shop.repeat = { base1: 0, base2: 1, base3: 2, base4: 3, base5: 1 };
  const back = restore(JSON.stringify(old))!;
  expect(back.shop!.repeat).toMatchObject({ base3: 0, base4: 0, base5: 0, gym1: 2, gym2: 3, neo1: 1 });
  expect(Object.keys(back.store).filter(id => of(id).line === 1999).sort()).toEqual(['gym1', 'gym2', 'neo1']);
});

it('brings each year of the recent sets together with one from 1999 on', () => {
  const at = (id: string) => new Date(CONFIG.startDate + of(id).from * 3_600_000).toISOString().slice(0, 10);
  expect([at('swsh12'), at('swsh12.5'), at('sv04'), at('base4')]).toEqual(['1999-11-11', '2000-01-20', '2000-11-03', '2000-02-24']);
  expect([of('sv04').year, of('base4').year]).toEqual([2023, 2000]);
});

it('has better cards than holos in recent packs, and passes on the chance of those a set doesn’t have', () => {
  expect(PACKS.swsh11.last.map(([r]) => r)).toEqual(['secret', 'ultra', 'illustration', 'double', 'holo', 'rare']);
  expect(PACKS['swsh10.5'].last.map(([r]) => r)).toEqual(['secret', 'ultra', 'double', 'holo']);
  expect(PACKS['swsh10.5'].last[2][1]).toBeCloseTo(0.26, 9);
  expect(PACKS.sv01.last.map(([r]) => r)).toEqual(['secret', 'ultra', 'illustration', 'double', 'rare']);
  expect(PACKS.base1.last[0]).toEqual(['holo', 1 / 3]);
});

it('gives every pack of 30th Celebration a Pikachu, and hardly any the scarce Mew', () => {
  expect(PACKS['30th']).toMatchObject({ common: 3, uncommon: 0, holo: 1 });
  const at = { hour: of('me06').from };
  expect(out(at).products.filter(p => p.scarce).map(p => p.name)).toEqual(['Mew', 'Mew', 'Mew']);
  expect(pool(at, 'secret').some(p => p.scarce)).toBe(false);
  const g = newGame(3);
  g.hour = of('30th').from;
  for (const p of out(g).products) g.markets[p.id] ??= newMarket(p.cents);
  let mew = 0;
  for (let i = 0; i < 20_000; i++) {
    g.items = [{ id: g.nextId++, product: '30th-pack', condition: 1, cost: 400, arrives: 0 }];
    const cards = openPack(g, g.items[0].id) as Item[];
    if (i < 200) expect(BY_ID.get(cards[3].product)!.name).toBe('Pikachu');
    if (BY_ID.get(cards[4].product)!.scarce) mew++;
  }
  expect(mew).toBeGreaterThan(0);
  expect(mew).toBeLessThan(20);
});

it('names both sets when two come out on the same day', () => {
  const next = nextSets({ hour: of('sv10').from });
  expect(next.sets.map(s => s.name)).toEqual(['Black Bolt', 'White Flare']);
  expect(next.at).toBe(of('sv10.5b').from);
});

it('counts a recent set as complete without its illustration, ultra and secret rares', () => {
  expect(cardsIn('swsh11').some(p => ['illustration', 'ultra', 'secret'].includes(p.rarity))).toBe(false);
  expect(cardsIn('swsh11').length + extrasIn('swsh11').length).toBe(247);
  expect(extrasIn('swsh11').some(p => p.num === 'TG05')).toBe(true);
});

it('starts each line over with its oldest set after its newest, again and again', () => {
  for (const line of [1999, 2022]) {
    const sets = SETS.filter(s => s.line === line), first = sets[0], last = sets.at(-1)!;
    expect(first.every % 168).toBe(0);
    expect(new Set(sets.map(s => s.every)).size).toBe(1);
    // The pause before the first set comes back is an ordinary one.
    expect((first.from + first.every - last.from) / 24).toBeGreaterThan(40);
    expect((first.from + first.every - last.from) / 24).toBeLessThan(130);
    for (const n of [1, 2, 3]) for (const [i, s] of sets.entries()) {
      const hour = s.from + n * s.every, stocked = out({ hour }).stocked.filter(o => o.line === line);
      expect([lastPrint(s, hour), nextPrint(s, hour - 1), nextPrint(s, hour)]).toEqual([hour, hour, hour + s.every]);
      expect(stocked).toHaveLength(3);
      expect(stocked).toContain(s);
      expect(replaced(s, hour)).toBe(sets.at(i - 3));
      expect(stocked).not.toContain(sets.at(i - 3));
    }
  }
});

it('brings a set back at about its first prices, after falling for six weeks', () => {
  const g = structuredClone(start), set = of('base1'), back = set.from + set.every;
  const cards = out(g).products.filter(p => p.set === 'base1' && p.rarity !== 'pack'), sum = () => cards.reduce((n, p) => n + g.markets[p.id].base, 0), first = cards.reduce((n, p) => n + p.cents, 0);
  // Years later, when everything has become dearer.
  g.hour = back - CONFIG.returnDays * 24 - 1;
  for (const p of out(g).products) { const m = g.markets[p.id] ??= newMarket(p.cents); m.base *= 2; m.guide *= 2; }
  step(g);
  expect(g.log.some(e => e.text.startsWith('Base Set comes back to the shops in 6 weeks'))).toBe(true);
  const dear = g.markets['base1-pack'].guide;
  g.items.push({ id: g.nextId++, product: 'base1-pack', condition: 1, cost: 1, arrives: back + 24 });
  while (g.hour < back - 1) step(g);
  expect(sum()).toBeLessThan(first * 1.1);
  expect(buyPacks(g, 'base1', 1)).not.toBeNull();
  step(g);
  expect(g.log.some(e => e.text.startsWith('Base Set is back in the shops'))).toBe(true);
  expect(g.store.base1).toBeGreaterThan(0);
  expect(g.listings.some(l => l.product === 'base1-pack')).toBe(false);
  expect(guidePrice(g, 'base1-pack')).toBeLessThan(dear * 0.65);
  expect(restore(serialize(g))).toEqual(g);   // the pack in the post is still on its way
  expect(buyPacks(g, 'base1', 1)).toBeNull();
});
