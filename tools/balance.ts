/** Automated players that show whether the balance rewards good decisions. Usage: npm run balance [-- bot name] */
import { BY_ID } from '../src/engine/catalog';
import { buy, guidePrice, myListings, netWorth, newGame, openPack, reprice, sell, sellBulk, spares, step, type Game } from '../src/engine/game';
import { CONFIG } from '../src/engine/config';
import { acceptOffer, makeOffer, offerItem, offerValue } from '../src/engine/offers';

interface Bot { name: string; everyHours: number; maxRatio: number; ask: number; rips?: boolean; trades?: boolean }
const BOTS: Bot[] = [
  { name: 'trader: sharp, haggles and takes good offers', everyHours: 6, maxRatio: 0.85, ask: 1.08, trades: true },
  { name: 'sharp: looks every 6 h, buys under 85%', everyHours: 6, maxRatio: 0.85, ask: 1.08 },
  { name: 'steady: looks once a day, buys under 92%', everyHours: 24, maxRatio: 0.92, ask: 1.05 },
  { name: 'careless: looks once a day, buys anything', everyHours: 24, maxRatio: 9, ask: 1.05 },
  { name: 'ripper: only buys packs, opens them all', everyHours: 24, maxRatio: 1.05, ask: 1, rips: true },
];

const isPack = (product: string) => BY_ID.get(product)!.rarity === 'pack';

function act(g: Game, b: Bot): void {
  if (b.trades) {
    for (const o of [...g.offers]) {
      const item = offerItem(g, o), value = offerValue(g, o);
      if (item ? value >= guidePrice(g, item.product) * 0.95 : value >= -o.cash * 0.2) acceptOffer(g, o.id);
    }
    for (const l of [...g.listings]) {
      if (l.item || l.cents < 200 || l.cents > g.cash * 0.6 || l.cents > guidePrice(g, l.product) || g.patience[l.id] !== undefined || g.items.length >= 12) continue;
      makeOffer(g, l.id, Math.round(Math.min(l.cents * 0.9, guidePrice(g, l.product) * 0.85)), []);
    }
  }
  if (b.rips) for (const it of g.items) if (isPack(it.product)) openPack(g, it.id);
  if (b.rips) sellBulk(g, spares(g).map(it => it.id));
  for (const l of [...g.listings].sort((a, z) => z.cents - a.cents))
    if (!l.item && (!b.rips || isPack(l.product)) && l.cents >= 50 && l.cents <= g.cash * 0.6 && l.cents <= guidePrice(g, l.product) * b.maxRatio
      && (b.rips || g.items.length < 12)) buy(g, l.id);
  for (const it of [...g.items].sort((a, z) => guidePrice(g, z.product) - guidePrice(g, a.product)))
    if (it.arrives <= g.hour) sell(g, it.id, Math.round(guidePrice(g, it.product) * b.ask));
  for (const l of myListings(g))
    if (g.hour - l.listed > 240) reprice(g, l.id, Math.round(guidePrice(g, l.product) * 0.92));
}

const RUNS = 24, YEARS = 4;
for (const b of BOTS.filter(x => x.name.startsWith(process.argv[2] ?? ''))) {
  const won: number[] = [], year: number[] = [];
  for (let seed = 1; seed <= RUNS; seed++) {
    const g = newGame(seed * 7919);
    for (let h = 1; h <= 24 * 365 * YEARS && g.wonAt === null; h++) {
      step(g);
      if (h % b.everyHours === 0) act(g, b);
      if (h === 24 * 365) year.push(netWorth(g));
    }
    won.push(g.wonAt === null ? Infinity : g.wonAt / 24);
  }
  won.sort((a, z) => a - z); year.sort((a, z) => a - z);
  const mins = (d: number) => Number.isFinite(d) ? `${Math.round(d)} days (${Math.round(d * CONFIG.msPerDay / 60000)} min)` : 'never';
  console.log(`${b.name}\n  goal reached: fastest ${mins(won[0])}, typical ${mins(won[RUNS / 2])}, slowest ${mins(won[RUNS - 1])}` +
    (year.length ? `\n  after a year: $${(year[year.length >> 1] / 100).toFixed(0)}` : ''));
}
const g = newGame(1); console.log('listings at start', g.listings.length, 'save size KB', Math.round(JSON.stringify(g).length / 1024));
