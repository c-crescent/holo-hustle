import { BY_ID, PRODUCTS, type Rarity } from './catalog';
// Money is always whole cents and time is always whole in-game hours.
import { CONFIG as C } from './config';
import { between, happens, normal, pick, rand, type HasRng } from './rng';

/** The market for one product. Prices are fractional cents. */
export interface Market {
  /** Slow-moving value. */
  base: number;
  /** Short-term move on top of it, as a log ratio. */
  move: number;
  /** Public price guide. It trails the true price. */
  guide: number;
  /** Guide price at the end of each week, oldest first. */
  history: number[];
  /** Latest sales as [hour, cents], newest first. */
  sales: [number, number][];
}

export interface Item {
  id: number;
  product: string;
  /** Hidden condition from 0 to 1. Not used until grading arrives. */
  condition: number;
  cost: number;
  arrives: number;
}

export interface Listing {
  id: number;
  product: string;
  condition: number;
  cents: number;
  seller: string;
  listed: number;
  ends: number;
  /** Set when the player is the seller. */
  item?: Item;
}

export interface Entry { hour: number; kind: 'bought' | 'sold' | 'arrived' | 'money' | 'goal'; text: string; cents: number }

export interface Game extends HasRng {
  version: 1;
  hour: number;
  cash: number;
  markets: Record<string, Market>;
  listings: Listing[];
  items: Item[];
  log: Entry[];
  nextId: number;
  wonAt: number | null;
}

const PLAYER = 'You';
const WARMUP_WEEKS = 26;
const NAMES_A = ['holo', 'mint', 'binder', 'pixel', 'dial_up', 'cardboard', 'sleeve', 'lucky', 'attic', 'mall', 'recess', 'garage'];
const NAMES_B = ['hunter', 'king', 'kid', 'mom', 'trader', 'fan', 'dealer', 'wizard', 'cat', 'collector'];

const byRarity = Object.groupBy(PRODUCTS, p => p.rarity) as Record<Rarity, typeof PRODUCTS>;

export const truePrice = (m: Market) => m.base * Math.exp(m.move);
export const guidePrice = (g: Game, product: string) => Math.max(1, Math.round(g.markets[product].guide));
export const fee = (cents: number) => Math.ceil(cents * C.feeRate);
export const isMine = (l: Listing) => l.item !== undefined;
export const myListings = (g: Game) => g.listings.filter(isMine);

/** Cash plus everything owned at guide price, including cards in the post or up for sale. */
export function netWorth(g: Game): number {
  const owned = [...g.items, ...myListings(g)];
  return g.cash + owned.reduce((sum, x) => sum + guidePrice(g, x.product), 0);
}

/** Chance per day that an item sells, given its price relative to what it is really worth. */
export const saleRate = (ratio: number, rarity: Rarity) =>
  Math.min(C.buyRateMax, C.buyRate * Math.exp(-C.buySensitivity * (ratio - 1))) * C.demand[rarity];

/** Rough number of days until a sale, judged from the public guide only. */
export const expectedDays = (g: Game, product: string, cents: number) =>
  1 / saleRate(cents / guidePrice(g, product), BY_ID.get(product)!.rarity);

/** A market with a flat past, for a product that has no price history yet. */
export const newMarket = (cents: number): Market =>
  ({ base: cents, move: 0, guide: cents, history: Array(WARMUP_WEEKS).fill(cents), sales: [] });

export function newGame(seed: number): Game {
  const g: Game = {
    version: 1, rng: seed | 0, hour: 0, cash: C.startCash, markets: {}, listings: [], items: [],
    log: [], nextId: 1, wonAt: null,
  };
  for (const p of PRODUCTS) g.markets[p.id] = { ...newMarket(p.cents), history: [] };
  // Give every product a past, so charts and the listings page are full from the first minute.
  for (let day = 1; day <= WARMUP_WEEKS * 7; day++) movePrices(g, day % 7 === 0);
  for (let h = -14 * 24; h < 0; h++) { g.hour = h; trade(g); }
  g.hour = 0;
  const mid = PRODUCTS.filter(p => p.cents >= 250 && p.cents <= 1500);
  for (let i = 0; i < C.openingBargains; i++) {
    const l = sellerListing(g);
    l.product = pick(g, mid).id;
    l.cents = Math.round(g.markets[l.product].guide * between(g, 0.65, 0.8));
    g.listings.push(l);
  }
  return g;
}

/** Advances the game by one in-game hour. */
export function step(g: Game): void {
  g.hour++;
  for (const it of g.items)
    if (it.arrives === g.hour) note(g, 'arrived', `${BY_ID.get(it.product)!.name} arrived`, 0);
  trade(g);
  if (g.hour % 24 === 0) {
    const weekEnds = g.hour % 168 === 0;
    movePrices(g, weekEnds);
    if (weekEnds) { g.cash += C.pocketMoney; note(g, 'money', 'Pocket money', C.pocketMoney); }
  }
  if (g.wonAt === null && netWorth(g) >= C.goal) {
    g.wonAt = g.hour;
    note(g, 'goal', 'You reached $1,000 in cash and cards', 0);
  }
}

function movePrices(g: Game, weekEnds: boolean): void {
  for (const p of PRODUCTS) {
    const m = g.markets[p.id];
    const growth = Math.log(1 + (p.rarity === 'pack' ? C.packGrowthPerYear : C.cardGrowthPerYear));
    m.base *= Math.exp(growth / 365 + (C.growthSpread / Math.sqrt(365)) * normal(g));
    m.move = m.move * C.moveMemory + C.noise.find(([below]) => m.base < below)![1] * normal(g);
    if (rand(g) < C.spikesPerDay)
      m.move += between(g, C.spikeSize[0], C.spikeSize[1]) * (rand(g) < C.spikeUpShare ? 1 : -1);
    m.guide += (truePrice(m) - m.guide) / C.guideLagDays;
    if (weekEnds) m.history.push(Math.round(m.guide));
  }
}

/** One hour of buying and listing by simulated people. */
function trade(g: Game): void {
  const cheapest = new Map<string, number>();
  for (const l of g.listings) cheapest.set(l.product, Math.min(l.cents, cheapest.get(l.product) ?? Infinity));

  g.listings = g.listings.filter(l => {
    const m = g.markets[l.product], rarity = BY_ID.get(l.product)!.rarity;
    const undercut = l.cents > cheapest.get(l.product)! ? C.undercutPenalty : 1;
    if (happens(g, saleRate(l.cents / truePrice(m), rarity) * undercut)) {
      recordSale(g, l);
      if (l.item) {
        const earned = l.cents - fee(l.cents);
        g.cash += earned;
        note(g, 'sold', `Sold ${BY_ID.get(l.product)!.name}`, earned);
      }
      return false;
    }
    return l.item !== undefined || g.hour < l.ends;
  });

  if (happens(g, C.arrivalsPerDay)) g.listings.push(sellerListing(g));
}

function sellerListing(g: Game): Listing {
  let r = rand(g);
  const rarity = (Object.keys(C.supply) as Rarity[]).find(k => (r -= C.supply[k]) < 0) ?? 'rare';
  const product = pick(g, byRarity[rarity]).id;
  let q = rand(g);
  const [, lo, hi] = C.sellers.find(([share]) => (q -= share) < 0) ?? C.sellers[0];
  return {
    id: g.nextId++, product, condition: rand(g),
    cents: Math.max(5, Math.round(g.markets[product].guide * between(g, lo, hi))),
    seller: `${pick(g, NAMES_A)}_${pick(g, NAMES_B)}${Math.floor(between(g, 1, 99))}`,
    listed: g.hour, ends: g.hour + Math.round(24 * between(g, C.listingLifeDays[0], C.listingLifeDays[1])),
  };
}

function recordSale(g: Game, l: Listing): void {
  const { sales } = g.markets[l.product];
  sales.unshift([g.hour, l.cents]);
  if (sales.length > 6) sales.length = 6;
}

function note(g: Game, kind: Entry['kind'], text: string, cents: number): void {
  g.log.unshift({ hour: g.hour, kind, text, cents });
  if (g.log.length > 200) g.log.length = 200;
}

/** Player actions return a message when they are refused, or null when they worked. */
export type Refusal = string | null;

export function buy(g: Game, listingId: number): Refusal {
  const l = g.listings.find(x => x.id === listingId);
  if (!l) return 'Someone else bought it first.';
  if (isMine(l)) return 'That one is yours.';
  if (l.cents > g.cash) return 'You don’t have enough cash.';
  g.cash -= l.cents;
  g.listings = g.listings.filter(x => x !== l);
  recordSale(g, l);
  g.items.push({
    id: g.nextId++, product: l.product, condition: l.condition, cost: l.cents,
    arrives: g.hour + Math.round(24 * between(g, C.deliveryDays[0], C.deliveryDays[1])),
  });
  note(g, 'bought', `Bought ${BY_ID.get(l.product)!.name}`, -l.cents);
  return null;
}

export function sell(g: Game, itemId: number, cents: number): Refusal {
  const item = g.items.find(x => x.id === itemId);
  if (!item) return 'You don’t have that any more.';
  if (item.arrives > g.hour) return 'It hasn’t arrived yet.';
  if (!Number.isInteger(cents) || cents < 5) return 'The lowest price is $0.05.';
  if (myListings(g).length >= C.listingSlots) return `You can sell ${C.listingSlots} things at a time.`;
  g.items = g.items.filter(x => x !== item);
  g.listings.push({
    id: g.nextId++, product: item.product, condition: item.condition, cents, seller: PLAYER,
    listed: g.hour, ends: Infinity, item,
  });
  return null;
}

export function reprice(g: Game, listingId: number, cents: number): Refusal {
  const l = g.listings.find(x => x.id === listingId && isMine(x));
  if (!l) return 'It has already sold.';
  if (!Number.isInteger(cents) || cents < 5) return 'The lowest price is $0.05.';
  l.cents = cents;
  return null;
}

export function takeDown(g: Game, listingId: number): Refusal {
  const l = g.listings.find(x => x.id === listingId && isMine(x));
  if (!l) return 'It has already sold.';
  g.listings = g.listings.filter(x => x !== l);
  g.items.push(l.item!);
  return null;
}
