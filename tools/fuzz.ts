// A player who does anything at any time. Checks after every hour that nothing impossible has happened.
// Usage: npm run fuzz -- [games] [days] [days before the player starts]
import { writeFileSync } from 'node:fs';
import * as A from '../src/engine/auctions';
import * as B from '../src/engine/bank';
import { out, PRODUCTS } from '../src/engine/catalog';
import * as E from '../src/engine/community';
import { CONFIG } from '../src/engine/config';
import * as K from '../src/engine/copies';
import { throwAway } from '../src/engine/fakes';
import * as G from '../src/engine/game';
import { checkGoals } from '../src/engine/goals';
import { sendToGrade } from '../src/engine/grading';
import * as O from '../src/engine/offers';
import { restore, serialize } from '../src/engine/save';
import * as S from '../src/engine/shop';
import * as C from '../src/engine/singles';
import * as T from '../src/engine/staff';

/** Where two saves differ, or null. The order of fields doesn't matter. */
function differs(a: any, b: any, at = ''): string | null {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return a === b ? null : `${at}: ${JSON.stringify(a)} became ${JSON.stringify(b)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differs(a[k], b[k], `${at}.${k}`); if (d) return d; }
  return null;
}

/** `age` is how many quiet days have passed before the player does anything. */
export function fuzz(seed: number, days: number, age = 0): { game: G.Game; problem?: string; used: Record<string, number> } {
  let g = G.newGame(seed), r = seed * 7919 + 1, doing = 'start';
  const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) | 0; return ((r >>> 8) & 0xffffff) / 0x1000000; };
  const one = <T,>(xs: readonly T[]): T | undefined => xs[Math.floor(rnd() * xs.length)], int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  for (let h = 0; h < age * 24; h++) G.step(g);
  const used: Record<string, number> = {}, gone = new Set<number>();
  let here = new Set<number>(), held = new Set<number>();
  if (rnd() < 0.7) { g.cash = int(1000, 3_000_000); g.sold = int(0, 900_000); }
  const item = () => one(g.items)?.id ?? -1, set = () => one(out(g).sets)!.id, cents = () => rnd() < 0.05 ? -5 : Math.round(10 ** (rnd() * 5));
  const near = (p?: string) => p ? Math.round(G.guidePrice(g, p) * (0.4 + rnd() * 1.2)) : cents();
  const acts: Record<string, () => unknown> = {
    buy: () => G.buy(g, one(g.listings)?.id ?? -1), packs: () => G.buyPacks(g, set(), int(0, 9)),
    open: () => { for (const x of g.items.filter(o => o.product.endsWith('-pack')).slice(0, int(1, 20))) G.openPack(g, x.id); },
    sell: () => { const x = one(g.items); return G.sell(g, x?.id ?? -1, near(x?.product)); }, sellMany: () => G.sellMany(g, g.items.filter(() => rnd() < 0.1).map(x => x.id), int(50, 130)),
    bulk: () => G.sellBulk(g, G.spares(g).map(x => x.id)), keep: () => { g.keepOne = !g.keepOne; }, collect: () => G.collect(g, g.items.filter(() => rnd() < 0.05).map(x => x.id)), uncollect: () => { const x = one(g.items.filter(o => o.keep)); if (x) { G.collect(g, [x.id], false); held.delete(x.id); } }, auto: () => { g.autoSell = one([0, 80, 90, 100])!; g.autoBuy = one([0, 80, 100])!; },
    reprice: () => G.reprice(g, one(G.myListings(g))?.id ?? -1, cents()), repriceMany: () => G.repriceMany(g, G.myListings(g).map(l => l.id), int(50, 130)), down: () => G.takeDown(g, one(G.myListings(g))?.id ?? -1),
    offer: () => { const l = one(g.listings); if (l) O.makeOffer(g, l.id, Math.min(g.cash, int(0, l.cents)), rnd() < 0.5 ? [...new Set([item(), item()])].filter(i => i > 0) : []); },
    accept: () => O.acceptOffer(g, one(g.offers)?.id ?? -1), decline: () => O.declineOffer(g, one(g.offers)?.id ?? -1), counter: () => { const o = one(g.offers); if (o) O.counterOffer(g, o.id, o.cash + int(-500, 1500)); },
    bid: () => { const a = one(g.auctions); if (a) A.bid(g, a.id, A.nextBid(a) + int(-50, 4000)); }, auction: () => { const x = one(g.items); return A.startAuction(g, x?.id ?? -1, near(x?.product), one(CONFIG.auctions.lengths)!); }, stop: () => A.cancelAuction(g, one(A.myAuctions(g))?.id ?? -1),
    grade: () => sendToGrade(g, item(), one(CONFIG.grading.companies)!.id, rnd() < 0.5), toss: () => throwAway(g, one(g.items.filter(x => x.exposed || x.copy !== undefined))?.id ?? -1),
    copy: () => K.orderCopy(g, one(PRODUCTS)!.id, int(0, 2)), copyBig: () => K.orderCopy(g, 'base1-4', int(0, 2)), sellCopies: () => { for (const x of g.items.filter(o => o.copy !== undefined)) if (rnd() < 0.5) G.sell(g, x.id, near(x.product)); else A.startAuction(g, x.id, 100, 1); },
    borrow: () => B.borrow(g, one([5000, 20_000, 100_000])!), repay: () => B.repay(g, cents()), pay: () => B.payOverdue(g),
    lease: () => S.signLease(g), give: () => rnd() < 0.05 ? S.endLease(g) : null, order: () => S.order(g, set(), int(1, 3)), orderAll: () => S.orderAll(g), take: () => S.takeBox(g, set()),
    shelf: () => S.setShelf(g, int(0, 6), set(), one(['pack', 'box'] as const)!), percent: () => S.setPercent(g, int(0, 6), int(0, 400)), add: () => S.addShelf(g), hours: () => S.setHours(g, one(CONFIG.shop.openFrom)!, one(CONFIG.shop.openTo)!), repeat: () => S.setRepeat(g, set(), int(0, 4)),
    ad: () => S.advertise(g, one(S.AD_KINDS)!), ask: () => S.acceptAsk(g, one(g.shop?.asks ?? [])?.id ?? -1), askMore: () => { const a = one(g.shop?.asks ?? []); if (a) S.counterAsk(g, a.id, a.cash + int(0, 3000)); }, askNo: () => S.declineAsk(g, one(g.shop?.asks ?? [])?.id ?? -1),
    put: () => C.putInCase(g, [item()]), fill: () => C.fillCase(g), out: () => C.takeFromCase(g, one(g.shop?.counter.cards ?? [])?.id ?? -1), price: () => C.setCasePrice(g, int(0, 3), int(40, 210)), buying: () => C.setBuying(g, int(0, 100)), grow: () => C.growCase(g), fills: () => { if (g.shop) g.shop.counter.fills = !g.shop.counter.fills; },
    seller: () => C.acceptSeller(g, one(g.shop?.counter.sellers ?? [])?.id ?? -1), sellerLess: () => { const x = one(g.shop?.counter.sellers ?? []); if (x) C.counterSeller(g, x.id, Math.round(x.cash * (0.5 + rnd() / 2))); }, sellerNo: () => C.declineSeller(g, one(g.shop?.counter.sellers ?? [])?.id ?? -1),
    plan: () => E.plan(g, one(E.EVENT_KINDS)!, E.today(g) + int(0, 15), one(CONFIG.events.fees)), cancel: () => E.cancel(g, one(g.shop?.club.plans ?? [])?.day ?? -1), grant: () => E.grant(g, one(g.shop?.club.regulars.filter(x => x.wish) ?? [])?.id ?? -1),
    rename: () => T.rename(g, one(T.ROLES)!, one(['', 'Robin', 'Ash', '  Misty  ', 'x'.repeat(40)])!),
    hire: () => T.hire(g, one(T.ROLES)!), dismiss: () => rnd() < 0.2 ? T.dismiss(g, one(T.ROLES)!) : null, limit: () => T.setLimit(g, one(T.ROLES)!, { percent: int(0, 200), most: cents(), events: E.EVENT_KINDS.filter(() => rnd() < 0.5) }),
    needs: () => { S.needs(g); O.valueTo(g, { holo: true }, g.items); }, load: () => { const t = serialize(g), h = restore(t); if (!h) throw Error('A save could not be read'); const d = differs(JSON.parse(t), JSON.parse(serialize(h))); if (d) throw Error(`A save came back different: ${d}`); g = h; },
  };
  const names = Object.keys(acts);
  const check = (): string | undefined => {
    const all = [...g.items, ...g.listings.flatMap(l => l.item ?? []), ...g.auctions.flatMap(a => a.item ?? []), ...(g.shop?.counter.cards ?? [])], ids = all.map(x => x.id), now = new Set(ids);
    if (now.size !== ids.length) return 'the same thing is in two places';
    for (const id of ids) if (gone.has(id)) return `item ${id} came back after it was gone`;
    for (const id of here) if (!now.has(id)) gone.add(id);
    here = now;
    // Only a bank can take a card out of the collection, and it takes everything else first.
    const mine = new Set(g.items.map(x => x.id));
    for (const id of held) if (!mine.has(id) && g.bankruptAt !== g.hour) return `item ${id} left the collection`;
    held = new Set(g.items.filter(x => x.keep).map(x => x.id));
    if (all.some(x => x.keep && !mine.has(x.id))) return 'something from the collection is up for sale';
    for (const [k, n] of Object.entries({ cash: g.cash, sold: g.sold, owes: g.shop?.owes ?? 0, left: g.loan?.left ?? 0, late: g.loan?.late ?? 0 })) if (!Number.isInteger(n) || n < 0) return `${k} is ${n}`;
    if (!Number.isFinite(G.netWorth(g))) return 'what the player is worth is not a number';
    for (const x of all) if (!Number.isInteger(x.cost) || x.cost < 0 || !(x.condition >= 0 && x.condition <= 1) || !Number.isInteger(x.arrives)) return `a broken item: ${JSON.stringify(x)}`;
    for (const l of g.listings) if (!Number.isInteger(l.cents) || l.cents < 1) return `a listing costs ${l.cents}`;
    for (const a of g.auctions) if (!Number.isInteger(a.price) || (a.leader === A.YOU && !(a.mine! >= a.price))) return `a broken auction: ${JSON.stringify(a)}`;
    for (const o of g.offers) if (!Number.isInteger(o.cash)) return `an offer of ${o.cash}`;
    if (G.slotsUsed(g) > 25 + CONFIG.staff.slots) return 'too many things are up for sale';
    const s = g.shop;
    if (s) {
      for (const x of [...Object.values(s.back), ...Object.values(s.loose), ...Object.values(s.supply), ...s.shelves.map(o => o.left)]) if (!Number.isInteger(x) || x < 0) return `stock of ${x}`;
      for (const x of s.shelves) if (x.left > S.room(x.kind)) return `a shelf holds ${x.left}`;
      if (s.counter.cards.length > s.counter.places) return 'the case is too full';
      if (s.counter.cards.some(x => x.exposed)) return 'a known fake is in the case';
    }
    for (const [id, m] of Object.entries(g.markets)) if (!(m.base > 0 && m.guide > 0 && Number.isFinite(m.move)) || m.guide > 1e8) return `the market for ${id} is broken`;
  };
  // Most players use some features more than others, so every game has its own favourites.
  const often = names.map(() => rnd() ** 2);
  try {
    for (let h = 0; h < days * 24 && !K.isOver(g); h++) {
      for (let n = rnd() < 0.3 ? int(1, 6) : 0; n > 0; n--) {
        const i = Math.floor(rnd() * names.length);
        if (rnd() > often[i]) continue;
        doing = names[i];
        const why = acts[doing]();
        if (why === null || why === undefined) used[doing] = (used[doing] ?? 0) + 1;
        checkGoals(g);
        const problem = check();
        if (problem) return { game: g, problem: `seed ${seed}, hour ${g.hour}, after ${doing}: ${problem}`, used };
      }
      doing = 'an hour passes';
      G.step(g);
      const problem = check();
      if (problem) return { game: g, problem: `seed ${seed}, hour ${g.hour}, after ${doing}: ${problem}`, used };
    }
  } catch (e) { return { game: g, problem: `seed ${seed}, hour ${g.hour}, during ${doing}: ${(e as Error).stack}`, used }; }
  return { game: g, used };
}

if (process.argv[1]?.includes('vite-node') && !process.env.VITEST) {
  const [games = 40, days = 200, age = 0] = process.argv.slice(2).filter(a => a !== '--').map(Number), all: Record<string, number> = {};
  let bad = 0, over = 0, broke = 0;
  for (let seed = 1; seed <= games; seed++) {
    const { problem, game, used } = fuzz(seed, days, age);
    if (K.isOver(game)) over++;
    if (game.bankruptAt !== undefined) broke++;
    for (const [k, n] of Object.entries(used)) all[k] = (all[k] ?? 0) + n;
    if (problem) { bad++; console.log(problem); if (process.env.OUT) writeFileSync(process.env.OUT, serialize(game)); }
  }
  console.log(`${games} games of ${days} days: ${bad} went wrong, ${over} thrown out, ${broke} bankrupt`);
  console.log(Object.entries(all).map(([k, n]) => `${k} ${n}`).join(', '));
}
