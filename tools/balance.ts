/** Automated players that show whether the balance rewards good decisions. Usage: npm run balance [-- bot name] */
import { BY_ID, out } from '../src/engine/catalog';
import { canCopy, copyable, copyCost, isOver, orderCopy } from '../src/engine/copies';
import { buy, buyPacks, guidePrice, myListings, netWorth, newGame, openPack, reprice, sell, sellBulk, spares, step, type Game } from '../src/engine/game';
import { CONFIG } from '../src/engine/config';
import { bid, canAuction, leading, nextBid, startAuction } from '../src/engine/auctions';
import { canGrade, factor, look, sendToGrade, worth, type Priced } from '../src/engine/grading';
import { signs, throwAway, type Traits } from '../src/engine/fakes';
import { acceptOffer, makeOffer, offerItem, offerValue } from '../src/engine/offers';

interface Bot { name: string; everyHours: number; maxRatio: number; ask: number; trades?: boolean; store?: number; lists?: number;
  /** Bids up to this share of the guide price. */ bids?: number; /** Sells by auction instead of listing. */ auctions?: boolean;
  /** Grades cards whose look promises a profit, or everything worth more than the fee. */ grades?: 'picked' | 'all'; /** Buys cards that look good enough to grade. */ hunts?: boolean; /** Orders copies of this quality every week and lists them. */ copies?: number; /** Stops while people are suspicious. */ careful?: boolean; /** Never looks for the signs of a fake. */ blind?: boolean }
const BOTS: Bot[] = [
  { name: 'trader: sharp, haggles and takes good offers', everyHours: 6, maxRatio: 0.85, ask: 1.08, trades: true },
  { name: 'sharp: looks every 6 h, buys under 85%', everyHours: 6, maxRatio: 0.85, ask: 1.08 },
  { name: 'steady: looks once a day, buys under 92%', everyHours: 24, maxRatio: 0.92, ask: 1.05 },
  { name: 'careless: looks once a day, buys anything', everyHours: 24, maxRatio: 9, ask: 1.05 },
  { name: 'ripper: buys every pack from the store, sells the cards', everyHours: 24, maxRatio: 0, ask: 1, store: 1 },
  { name: 'both: ripper and sharp together', everyHours: 6, maxRatio: 0.85, ask: 1.05, store: 1, trades: true },
  { name: 'casual: looks every 3 days, buys half the packs, lists 2 cards at a time', everyHours: 72, maxRatio: 0, ask: 1.1, store: 0.5, lists: 2 },
  { name: 'bidder: only bids on auctions, up to 85%, twice a day', everyHours: 12, maxRatio: 0, ask: 1.05, bids: 0.85 },
  { name: 'blind bidder: the same, but never looks for signs of a fake', everyHours: 12, maxRatio: 0, ask: 1.05, bids: 0.85, blind: true },
  ...[0, 1, 2].map((copies): Bot => ({ name: `forger ${copies}: ripper who also sells three copies a week`, everyHours: 24, maxRatio: 0, ask: 1, store: 1, copies })),
  { name: 'sly forger: the same with fine copies, but waits while people are suspicious', everyHours: 24, maxRatio: 0, ask: 1, store: 1, copies: 2, careful: true },
  { name: 'auctioneer: ripper who sells by auction once that opens', everyHours: 24, maxRatio: 0, ask: 1, store: 1, auctions: true },
  { name: 'grader: ripper who grades the cards that look good', everyHours: 24, maxRatio: 0, ask: 1, store: 1, grades: 'picked' },
  { name: 'gradeall: ripper who grades every card worth more than the fee', everyHours: 24, maxRatio: 0, ask: 1, store: 1, grades: 'all' },
  { name: 'hunter: sharp who also buys cards that look good and grades them', everyHours: 6, maxRatio: 0.85, ask: 1.08, grades: 'picked', hunts: true },
  { name: 'everything: packs, bargains, trades, auctions and grading', everyHours: 6, maxRatio: 0.85, ask: 1.05, store: 1, trades: true, bids: 0.85, grades: 'picked', hunts: true },
];

/** What grading should bring in after fees, compared with selling the card as it is. */
function gain(g: Game, x: Priced & { condition: number }, photos: boolean): number {
  if (x.grade || isPack(x.product)) return -1;
  const { from, to } = look(x.condition, photos);
  let sum = 0;
  for (let grade = from; grade <= to; grade++) sum += factor({ product: x.product, grade });
  return (sum / (to - from + 1) - 1) * guidePrice(g, x.product) * (1 - CONFIG.feeRate) - CONFIG.grading.companies[0].fee;
}

const isPack = (product: string) => BY_ID.get(product)!.rarity === 'pack';

function act(g: Game, b: Bot): void {
  const odd = (x: Traits) => !b.blind && signs(x, true).length > 0;
  for (const x of [...g.items]) if (x.exposed) throwAway(g, x.id);
  if (b.trades) {
    for (const o of [...g.offers]) {
      const item = offerItem(g, o), value = offerValue(g, o);
      if (o.looks?.some(odd)) continue;
      if (item ? value >= guidePrice(g, item.product) * 0.95 : value >= -o.cash * 0.2) acceptOffer(g, o.id);
    }
    for (const l of [...g.listings]) {
      if (l.item || l.cents < 200 || l.cents > g.cash * 0.6 || l.cents > guidePrice(g, l.product) || g.patience[l.id] !== undefined || g.items.length >= 12) continue;
      makeOffer(g, l.id, Math.round(Math.min(l.cents * 0.9, guidePrice(g, l.product) * 0.85)), []);
    }
  }
  if (b.copies !== undefined && canCopy(g) && !(b.careful && (g.shady?.suspicion ?? 0) > 20))
    for (const p of [...out(g).products].sort((a, z) => guidePrice(g, z.id) - guidePrice(g, a.id)).filter(p => copyable(g, p.id) && copyCost(g, p.id, b.copies!) < g.cash * 0.4).slice(0, 3)) orderCopy(g, p.id, b.copies);
  if (b.bids) for (const a of g.auctions) {
    const most = Math.round(worth(g, a) * b.bids);
    if (!odd(a) && !a.item && !leading(a) && most >= nextBid(a) && most <= g.cash * 0.6) bid(g, a.id, most);
  }
  if (b.hunts && canGrade(g)) for (const l of [...g.listings])
    if (!l.item && l.cents <= g.cash * 0.6 && gain(g, l, true) > l.cents - guidePrice(g, l.product) + 100) buy(g, l.id);
  if (b.store) {
    for (const set in g.store) {
      const afford = Math.floor(g.cash / guidePrice(g, `${set}-pack`));
      buyPacks(g, set, Math.min(afford, Math.ceil(g.store[set] * b.store)));
    }
    for (const it of g.items) if (isPack(it.product)) openPack(g, it.id);
    sellBulk(g, spares(g).map(it => it.id));
  }
  if (b.grades && canGrade(g)) for (const it of [...g.items])
    if (it.arrives <= g.hour && (b.grades === 'all' ? !isPack(it.product) && !it.grade && worth(g, it) > CONFIG.grading.companies[0].fee : gain(g, it, false) > 50)) sendToGrade(g, it.id);
  for (const l of [...g.listings].sort((a, z) => z.cents - a.cents))
    if (!l.item && l.cents >= 50 && l.cents <= g.cash * 0.6 && l.cents <= guidePrice(g, l.product) * b.maxRatio
      && g.items.length < 12) buy(g, l.id);
  if (b.auctions && canAuction(g)) for (const it of [...g.items]) if (it.arrives <= g.hour && worth(g, it) >= 150) startAuction(g, it.id, Math.round(worth(g, it) * 0.4), 3);
  let lists = b.lists ?? Infinity;
  for (const it of [...g.items].sort((a, z) => worth(g, z) - worth(g, a)))
    if (it.arrives <= g.hour && lists-- > 0) sell(g, it.id, Math.round(worth(g, it) * b.ask));
  for (const l of myListings(g))
    if (g.hour - l.listed > 240) reprice(g, l.id, Math.round(worth(g, l) * 0.92));
}

const RUNS = 24, YEARS = 4;
for (const b of BOTS.filter(x => x.name.startsWith(process.argv[2] ?? ''))) {
  let over = 0, bans = 0;
  const won: number[] = [], year: number[] = [], opened: number[][] = [[], []];
  for (let seed = 1; seed <= RUNS; seed++) {
    const g = newGame(seed * 7919);
    for (let h = 1; h <= 24 * 365 * YEARS && g.wonAt === null && !isOver(g); h++) {
      step(g);
      if (h % b.everyHours === 0) act(g, b);
      for (const lv of [1, 2]) if (g.sold >= CONFIG.reputation[lv].sold && opened[lv - 1].length < seed) opened[lv - 1].push(h / 24);
      if (h === 24 * 365) year.push(netWorth(g));
    }
    if (isOver(g)) over++;
    bans += g.shady?.bans ?? 0;
    won.push(g.wonAt === null ? Infinity : g.wonAt / 24);
  }
  if (b.copies !== undefined) console.log(`thrown out in ${over} of ${RUNS} games, ${bans} bans in all`);
  won.sort((a, z) => a - z); year.sort((a, z) => a - z);
  const mins = (d: number) => Number.isFinite(d) ? `${Math.round(d)} days (${Math.round(d * CONFIG.msPerDay / 60000)} min)` : 'never';
  const mid = (xs: number[]) => xs.sort((a, z) => a - z)[xs.length >> 1] ?? Infinity;
  console.log(`${b.name}\n  levels 2 and 3 after ${mins(mid(opened[0]))} and ${mins(mid(opened[1]))}\n  goal reached: fastest ${mins(won[0])}, typical ${mins(won[RUNS / 2])}, slowest ${mins(won[RUNS - 1])}` +
    (year.length ? `\n  after a year: $${(year[year.length >> 1] / 100).toFixed(0)}` : ''));
}
const g = newGame(1); console.log('listings at start', g.listings.length, 'save size KB', Math.round(JSON.stringify(g).length / 1024));
