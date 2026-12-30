import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/engine/config';
import { bulkPrice, collect, fee, guidePrice, myListings, newGame, slots, step, type Game } from '../src/engine/game';
import { worth } from '../src/engine/grading';
import { restore, serialize } from '../src/engine/save';
import { guideFor, signLease, traffic } from '../src/engine/shop';
import { dismiss, hire, lately, nameOf, rename, ROLES, runStaff, setLimit, type Role } from '../src/engine/staff';

const S = CONFIG.staff;
/** A shop that has just opened for the day, with these people working in it. */
function shop(...team: Role[]): Game {
  const g = newGame(8);
  g.cash = 500_000; g.sold = 200_000; g.hour = 10;
  signLease(g);
  for (const role of team) expect(hire(g, role)).toBeNull();
  return g;
}
const own = (g: Game, product: string, more = {}) => { const x = { id: g.nextId++, product, condition: 0.6, cost: 100, arrives: 0, ...more }; g.items.push(x); return x; };
const ask = (g: Game, share: number, more = {}) => {
  const set = g.shop!.shelves[0].set, box = guideFor(g, set, 'box');
  g.shop!.back[set] = 1;
  g.shop!.asks.push({ id: g.nextId++, from: 'mall_kid7', set, cash: Math.round(box * share), limit: Math.round(box * share), patience: 3, said: '', ends: g.hour + 48, ...more });
};
const visitor = (g: Game, product: string, share: number, more = {}) => {
  const cash = Math.round(guidePrice(g, product) * share);
  g.shop!.counter.sellers.push({ id: g.nextId++, from: 'attic_mom3', cards: [{ product, condition: 0.6, ...more }], shown: 1, cash, limit: cash, patience: 3, said: '', ends: g.hour + 48 });
};

describe('hiring', () => {
  it('works as soon as there is a shop, and only once', () => {
    const g = newGame(8);
    expect(hire(g, 'clerk')).not.toBeNull();
    const h = shop(...ROLES);
    expect(hire(h, 'clerk')).not.toBeNull();
    expect(dismiss(h, 'clerk')).toBeNull();
    expect(h.shop!.staff.clerk).toBeUndefined();
  });

  it('takes the first wage at once, and only if enough is left', () => {
    const g = shop(), { wage } = S.people.clerk;
    g.cash = S.reserve + wage - 1;
    expect(hire(g, 'clerk')).not.toBeNull();
    g.cash++;
    expect(hire(g, 'clerk')).toBeNull();
    expect(g.cash).toBe(S.reserve);
    expect(g.shop!.today.wages).toBe(wage);
  });

  it('is paid every week, or stays home without pay and without a bonus', () => {
    const g = shop('seller'), w = g.shop!.staff.seller!, places = slots(g);
    g.hour = w.due; g.cash = S.reserve;
    runStaff(g);
    expect([w.here, g.cash]).toEqual([false, S.reserve]);
    expect(slots(g)).toBe(places - S.slots);
    g.hour = w.due; g.cash = S.reserve + S.people.seller.wage;
    runStaff(g);
    expect([w.here, g.cash]).toEqual([true, S.reserve]);
  });
});

describe('the clerk', () => {
  it('sells a box from the lowest price on, and lets lower offers go', () => {
    for (const [share, sold] of [[0.96, true], [0.94, false]] as const) {
      const g = shop('clerk'), before = g.cash;
      g.shop!.staff.clerk!.most = 1_000_000;
      for (const x of g.shop!.shelves) x.left = 72;
      ask(g, share);
      for (let i = 0; i < 4; i++) runStaff(g);
      expect(g.cash > before).toBe(sold);
      expect(g.shop!.asks).toEqual([]);
    }
  });
  it('leaves big deals to the player', () => {
    const g = shop('clerk');
    setLimit(g, 'clerk', { most: 1000 });
    ask(g, 1.1);
    runStaff(g);
    expect(g.shop!.asks).toHaveLength(1);
  });
  it('reorders what runs out, but never with money that is needed', () => {
    const g = shop('clerk'), poor = shop('clerk');
    poor.cash = S.reserve + 5000;
    runStaff(g); runStaff(poor);
    expect(g.shop!.orders.length).toBeGreaterThan(0);
    expect(poor.shop!.orders).toEqual([]);
  });
  it('brings more customers', () => {
    const g = shop(), before = traffic(g, g.shop!);
    hire(g, 'clerk');
    expect(traffic(g, g.shop!)).toBeCloseTo(before * S.customers);
  });
});

describe('the buyer', () => {
  it('buys up to the highest price', () => {
    for (const [share, bought] of [[0.69, true], [0.72, false]] as const) {
      const g = shop('buyer');
      visitor(g, 'base1-2', share);
      setLimit(g, 'buyer', { most: 100_000 });
      runStaff(g);
      expect(g.items.length).toBe(bought ? 1 : 0);
    }
  });
  it('leaves expensive cards and ones that look wrong, and keeps money for the bills', () => {
    const dear = shop('buyer'), odd = shop('buyer'), poor = shop('buyer');
    for (const g of [dear, odd, poor]) setLimit(g, 'buyer', { most: g === dear ? 100 : 100_000 });
    poor.cash = S.reserve;
    visitor(dear, 'base1-2', 0.5); visitor(poor, 'base1-2', 0.5);
    // Fakes nearly always give themselves away. This one does.
    for (let c = 0; c < 20; c++) visitor(odd, 'base1-2', 0.5, { fake: true, condition: c / 20 });
    for (const g of [dear, odd, poor]) runStaff(g);
    expect(dear.items.length + poor.items.length).toBe(0);
    expect(odd.items.length).toBeLessThan(5);
  });
});

describe('the event host', () => {
  it('plans something for the weekend, unless told not to', () => {
    const g = shop('host'), quiet = shop('host');
    setLimit(quiet, 'host', { events: [] });
    for (const x of [g, quiet]) for (let h = 0; h < 7 * 24; h++) step(x);
    expect(g.log.some(e => e.text.startsWith('Planned'))).toBe(true);
    expect(quiet.log.some(e => e.text.startsWith('Planned'))).toBe(false);
  });
  it('sells a regular the card they want, but not one from the collection', () => {
    for (const keep of [false, true]) {
      const g = shop('host'), x = own(g, 'base1-20');
      if (keep) collect(g, [x.id]);
      g.shop!.club.regulars.push({ id: g.nextId++, name: 'lucky_cat1', taste: { holo: true }, visits: 1, hearts: 1, wish: { product: 'base1-20', cents: 900, ends: g.hour + 99 } });
      runStaff(g);
      expect(g.items.includes(x)).toBe(keep);
    }
  });
});

describe('the seller', () => {
  it('sells spares, fills the case and lists the rest, but not what is big or kept', () => {
    const g = shop('seller'), kept = own(g, 'base1-20'), big = own(g, 'base1-4');
    collect(g, [kept.id]);
    const spare = own(g, 'base1-58'), others = Array.from({ length: 30 }, () => own(g, 'base1-20'));
    g.shop!.staff.seller!.most = worth(g, big) - 1;
    runStaff(g);
    expect(g.items).toContain(kept);
    expect(g.items).toContain(big);
    expect(g.items).not.toContain(spare);
    expect(g.shop!.counter.cards).toHaveLength(CONFIG.singles.places);
    expect(myListings(g)).toHaveLength(others.length - CONFIG.singles.places);
  });
  it('lowers only the prices of what they listed, and not below the limit', () => {
    const g = shop('seller');
    g.shop!.counter.places = 0;
    own(g, 'base1-20');
    runStaff(g);
    const [l] = myListings(g), start = l.cents;
    g.listings.push({ ...structuredClone(l), id: g.nextId++, staff: undefined });
    for (let i = 0; i < 5; i++) { g.hour += 240; g.shop!.staff.seller!.due = g.hour + 1; runStaff(g); }
    expect(myListings(g).map(x => x.cents)).toEqual([Math.round((worth(g, l) * S.people.seller.percent) / 100), start]);
  });
  it('gets a lower fee and a better price for spares', () => {
    const g = shop(), x = own(g, 'base1-58'), before = [fee(g, 1000), bulkPrice(g, [x])];
    hire(g, 'seller');
    expect(fee(g, 1000)).toBe(1000 * S.feeRate);
    expect([before[0], bulkPrice(g, [x])]).toEqual([100, guidePrice(g, x.product)]);
  });
});

it('keeps count of what everyone did', () => {
  const g = shop('buyer');
  setLimit(g, 'buyer', { most: 100_000 });
  visitor(g, 'base1-2', 0.5);
  runStaff(g);
  expect(lately(g, g.shop!.staff.buyer!)).toEqual({ did: { cards: 1 }, cents: guidePrice(g, 'base1-2') - Math.round(guidePrice(g, 'base1-2') * 0.5) });
  g.hour += 24 * 8;
  expect(lately(g, g.shop!.staff.buyer!).did).toEqual({});
});

it('is saved, and a shop from an older save has nobody', () => {
  const g = shop(...ROLES);
  for (let h = 0; h < 300; h++) step(g);
  expect(restore(serialize(g))!.shop!.staff).toEqual(g.shop!.staff);
  const s = JSON.parse(serialize(g));
  delete s.shop.staff;
  expect(restore(JSON.stringify(s))!.shop!.staff).toEqual({});
});

describe('names', () => {
  it('can be changed, and stay when someone is let go and hired again', () => {
    const g = shop('clerk');
    expect(rename(g, 'clerk', '  Ash \n Ketchum ')).toBeNull();
    expect(nameOf(g, 'clerk')).toBe('Ash Ketchum');
    dismiss(g, 'clerk'); hire(g, 'clerk');
    expect(g.log[0].text).toContain('Ash Ketchum');
    expect(nameOf(restore(serialize(g))!, 'clerk')).toBe('Ash Ketchum');
  });

  it('go back to the first one when left empty, and two people never share one', () => {
    const g = shop();
    rename(g, 'clerk', 'Ash');
    expect(rename(g, 'buyer', 'ash')).not.toBeNull();
    expect(nameOf(g, 'buyer')).toBe(S.people.buyer.name);
    rename(g, 'clerk', ' ');
    expect(nameOf(g, 'clerk')).toBe(S.people.clerk.name);
    rename(g, 'clerk', 'x'.repeat(50));
    expect(nameOf(g, 'clerk')).toHaveLength(S.longest);
  });

  it('are the first ones in a save without any, or with broken ones', () => {
    const s = JSON.parse(serialize(shop()));
    for (const names of [undefined, null, 'x', { clerk: 5, buyer: '  ' }]) {
      s.shop.names = names;
      expect(restore(JSON.stringify(s))!.shop!.names).toEqual({});
    }
  });
});
