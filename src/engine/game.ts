import { inDemand, newsPull, newsPulls, runNews, type Story } from './news';
import { debt, runBank, type Loan } from './bank';
import { checkGoals } from './goals';
import { banned, BANNED, isOver, runShady, type Shady } from './copies';
import { pull, runCommunity, type Cup } from './community';
import { auctions, held, myAuctions, openAuctions, YOU, type Auction } from './auctions';
import { BY_ID, isHolo, nextPrint, out, pool, PRODUCTS, replaced, SETS, type CardSet, type Product, type Rarity } from './catalog';
// Money is always whole cents and time is always whole in-game hours.
import { CONFIG as C } from './config';
import { FAKE, receive, sentBack, traits, type Traits } from './fakes';
import { factor, returnGraded, worth, type Priced } from './grading';
import { strangers, type Offer } from './offers';
import { bonus, did, runStaff } from './staff';
import { newInShop, runShop, shopWorth, type Shop } from './shop';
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
  /** Latest sales as [hour, cents, grade if it had one], newest first. */
  sales: [number, number, number?][];
}

/** A card's condition is hidden and runs from 0 to 1, and its grade from 1 to 10. */
export interface Item extends Traits {
  id: number;
  product: string;
  cost: number;
  arrives: number;
  /** Set while it is away being graded. It comes back when it arrives. */
  grading?: true;
  /** Set once a fake has been found out. */
  exposed?: true;
  /** In the player's own collection, so nothing sells it. */
  keep?: true;
}

export interface Listing extends Traits {
  id: number;
  product: string;
  cents: number;
  seller: string;
  listed: number;
  ends: number;
  /** Set when the player is the seller. */
  item?: Item;
  /** Set when the player's staff put it up, so they look after its price. */
  staff?: true;
}

export interface Entry { hour: number; kind: 'bought' | 'sold' | 'opened' | 'traded' | 'arrived' | 'money' | 'goal' | 'won' | 'outbid' | 'returned' | 'shady' | 'event' | 'regular' | 'cup' | 'set' | 'fake' | 'grading' | 'graded' | 'shop' | 'delivered' | 'late' | 'case' | 'bank' | 'bankrupt' | 'milestone' | 'news'; text: string; cents: number; /** The best card, for an opened pack. */ product?: string }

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
  packsOpened: number;
  holosPulled: number;
  /** Which version of the starting prices this game uses. See restore. */
  prices: 2;
  offers: Offer[];
  auctions: Auction[];
  /** The player's own shop, once they rent one. */
  shop?: Shop;
  loan?: Loan;
  /** The next big tournament elsewhere. */
  cup?: Cup;
  /** Stories in the news, newest first. */
  news?: Story[];
  shady?: Shady;
  /** When bills first went unpaid. Gone once everything is paid. */
  lateSince?: number;
  /** When the player last went bankrupt. */
  bankruptAt?: number;
  /** The hour each milestone was reached, by its id. */
  goals: Record<string, number>;
  /** The most valuable card pulled from a pack, and its guide price then. */
  best?: { product: string; cents: number };
  /** Never sell the last copy of a common or uncommon together with others. */
  keepOne: boolean;
  /** Packs left in the store this week, by set. */
  store: Record<string, number>;
  /** The value of everything sold so far, in cents. It sets the reputation level. */
  sold: number;
  /** How much haggling each seller will still put up with, once you have made them an offer. */
  patience: Record<number, number>;
  /** Take small cash offers by themselves: buy at up to, and sell from, this percentage of the guide price. 0 is off. */
  autoBuy: number;
  autoSell: number;
}

const WARMUP_WEEKS = 26;
/** Older guide prices are dropped, so a long game still fits in the browser's storage. The chart shows all of this. */
export const HISTORY_WEEKS = 52;
const NAMES_A = ['holo', 'mint', 'binder', 'pixel', 'dial_up', 'cardboard', 'sleeve', 'lucky', 'attic', 'mall', 'recess', 'garage'];
const NAMES_B = ['hunter', 'king', 'kid', 'mom', 'trader', 'fan', 'dealer', 'wizard', 'cat', 'collector'];

/** The hour of the day. Hours before the game starts are negative. */
export const hourOf = (hour: number) => ((hour % 24) + 24) % 24;
export const truePrice = (m: Market) => m.base * Math.exp(m.move);
/** A card that isn't out yet has no market, so it counts at its first price. */
export const guidePrice = (g: Game, product: string) => Math.max(1, Math.round(g.markets[product]?.guide ?? BY_ID.get(product)!.cents));
/** The share the marketplace keeps. A seller on the staff gets a better deal. */
export const feeRate = (g: Game) => bonus(g, 'seller', C.staff.feeRate, C.feeRate);
export const fee = (g: Game, cents: number) => Math.ceil(cents * feeRate(g));
export const isMine = (l: Listing) => l.item !== undefined;
export const myListings = (g: Game) => g.listings.filter(isMine);

/** What a thing adds to what the player is worth. A copy they ordered adds nothing. */
export const asset = (g: Game, x: Priced & { copy?: number }) => x.copy === undefined ? worth(g, x) : 0;

/** Cash plus everything owned at guide price, including cards in the post or up for sale, and cash held for bids, less any debt. */
export function netWorth(g: Game): number {
  const owned: (Priced & Traits)[] = [...g.items, ...myListings(g), ...myAuctions(g)];
  return g.cash + held(g) + shopWorth(g) + owned.reduce((sum, x) => sum + asset(g, x), 0) - debt(g);
}

/** Chance per day that an item sells, given its price relative to what it is really worth. */
export const saleRate = (ratio: number, rarity: Rarity) =>
  Math.min(C.buyRateMax, C.buyRate * Math.exp(-C.buySensitivity * (ratio - 1))) * C.demand[rarity];

/** Rough number of days until a sale, judged from the public guide only. */
export const expectedDays = (g: Game, x: Priced, cents: number) =>
  1 / saleRate(cents / worth(g, x), BY_ID.get(x.product)!.rarity);

/** A market with a flat past, for a product that has no price history yet. */
export const newMarket = (cents: number): Market =>
  ({ base: cents, move: 0, guide: cents, history: Array(WARMUP_WEEKS).fill(cents), sales: [] });

/** The player's reputation level, as a place in the list in the config. */
export const level = (g: Game) => C.reputation.findLastIndex(l => g.sold >= l.sold);
/** Where the player stands: this level, and the next one if there is one. */
export function rank(g: Game) {
  const lv = level(g), now = C.reputation[lv], next = C.reputation[lv + 1];
  return { lv, now, next };
}
/** What a reputation level opens, besides more packs and selling places. */
export const unlocks = (lv: number) => [lv === C.auctions.level && 'selling by auction', lv === C.grading.level && 'card grading', lv === C.shop.level && 'your own shop'].filter(x => x !== false);
export const slots = (g: Game) => C.reputation[level(g)].slots + bonus(g, 'seller', C.staff.slots, 0);
/** Listings and auctions share the player's selling places. */
export const slotsUsed = (g: Game) => myListings(g).length + myAuctions(g).length;
/** A full week's delivery to the shop: the same number of packs of every set it stocks. */
export const weekly = (g: Game, lv = level(g)): Record<string, number> => Object.fromEntries(out(g).stocked.map(s => [s.id, C.reputation[lv].packs]));

export function newGame(seed: number): Game {
  const g: Game = {
    version: 1, rng: seed | 0, hour: 0, cash: C.startCash, markets: {}, listings: [], items: [],
    log: [], nextId: 1, wonAt: null, packsOpened: 0, holosPulled: 0, prices: 2, offers: [], auctions: [], patience: {}, autoBuy: 0, autoSell: 0,
    store: {}, sold: 0, goals: {}, keepOne: false,
  };
  g.store = weekly(g);
  for (const p of out(g).products) g.markets[p.id] = { ...newMarket(p.cents), history: [] };
  for (const p of out(g).byRarity.pack) {
    const m = g.markets[p.id];
    m.base = m.guide = packPrice(g, p.set);
  }
  // Give every product a past, so charts and the listings page are full from the first minute.
  for (let day = 1; day <= WARMUP_WEEKS * 7; day++) movePrices(g, day % 7 === 0);
  for (let h = -14 * 24; h < 0; h++) { g.hour = h; trade(g); }
  g.hour = 0;
  const mid = out(g).products.filter(p => p.rarity !== 'pack' && p.cents >= 250 && p.cents <= 1500);
  for (let i = 0; i < C.openingBargains; i++) {
    const l = sellerListing(g);
    l.product = pick(g, mid).id;
    l.cents = Math.round(g.markets[l.product].guide * between(g, 0.65, 0.8));
    g.listings.push(l);
  }
  openAuctions(g);
  return g;
}

/** Advances the game by one in-game hour. */
export function step(g: Game): void {
  if (isOver(g)) return;
  g.hour++;
  runShady(g);
  if (g.hour % 24 === 0) for (const s of SETS) {
    if (nextPrint(s, g.hour - 1) === g.hour) release(g, s);
    else if (returnsIn(g, s) === C.returnDays) note(g, 'set', `${s.name} comes back to the shops in ${C.returnDays / 7} weeks. Its cards and packs get cheaper until then`, 0);
  }
  for (const it of g.items)
    if (it.arrives === g.hour) {
      if (it.grading) { returnGraded(g, it); continue; }
      note(g, 'arrived', `${BY_ID.get(it.product)!.name} arrived`, 0);
      receive(g, it);
    }
  trade(g);
  auctions(g);
  runShop(g);
  runCommunity(g);
  runStaff(g);
  runNews(g);
  runBank(g);
  strangers(g);
  if (g.hour % 24 === 0) {
    const weekEnds = g.hour % 168 === 0;
    movePrices(g, weekEnds);
    if (weekEnds) g.store = weekly(g);
    if (weekEnds) { g.cash += C.pocketMoney; note(g, 'money', 'Pocket money', C.pocketMoney); }
  }
  if (g.wonAt === null && netWorth(g) >= C.goal) {
    g.wonAt = g.hour;
    note(g, 'goal', 'You reached $1,000 in cash and cards', 0);
  }
  checkGoals(g);
}

const inSet = Object.groupBy(PRODUCTS, p => `${p.set} ${p.rarity}`);
/** What a pack of a set holds, and the chances for its last card, rarest first and adding up to 1. */
export const PACKS = Object.fromEntries(SETS.map(s => {
  const { common, uncommon, holo = 0, best } = C.packs[s.id] ?? C.lines[s.line].pack, last: [Rarity, number][] = [];
  let left = 0;   // what the rarities this set doesn't have pass on
  for (const [r, chance] of best) if (inSet[`${s.id} ${r}`]) { last.push([r, chance + left]); left = 0; } else left += chance;
  const rest = 1 - last.reduce((sum, [, chance]) => sum + chance, 0);
  if (inSet[`${s.id} rare`]) last.push(['rare', rest]); else last.at(-1)![1] += rest;
  return [s.id, { common, uncommon, holo, last }];
}));

/** What a pack should cost, given what its cards sell for after fees. See packPriceShare. */
function packPrice(g: Game, set: string): number {
  const average = (r: Rarity) => {
    const cards = inSet[`${set} ${r}`]?.filter(c => !c.scarce) ?? [];
    if (!cards.length) return 0;
    return cards.reduce((sum, c) => sum + g.markets[c.id].base, 0) / cards.length;
  };
  const { common, uncommon, holo, last } = PACKS[set], kept = 1 - C.feeRate, usual = average(last.at(-1)![0]);
  // Nobody counts on a shining card, so the price treats it as a holo.
  const lucky = last.reduce((sum, [r, chance]) => sum + chance * (average(r === 'shining' ? 'holo' : r) - usual), 0);
  return C.bulkRate * (common * average('common') + uncommon * average('uncommon')) + kept * (holo * average('holo') + usual + C.packPriceShare * lucky);
}

/** Gives a new set's cards and packs a market. Everyone wants them at first, so they start above their usual level. */
export function launch(g: Game, set: string): void {
  const start = (id: string, cents: number, move: number) => { const guide = cents * Math.exp(move); g.markets[id] = { base: cents, move, guide, history: [Math.round(guide), Math.round(guide)], sales: [] }; };
  for (const p of PRODUCTS) if (p.set === set && p.rarity !== 'pack') start(p.id, p.cents, C.launch.card);
  start(`${set}-pack`, packPrice(g, set), C.launch.pack);
}
/** Days until a set that is out of print comes back, or Infinity for one that was never out or still is. */
const returnsIn = (g: Game, s: CardSet) => g.hour >= s.from && out(g).retired.includes(s) ? (nextPrint(s, g.hour) - g.hour) / 24 : Infinity;
/** A set comes out, or comes back. Shops make room for it by dropping the oldest one they have. */
function release(g: Game, s: CardSet): void {
  const { packs } = C.reputation[level(g)], gone = replaced(s, g.hour), pack = `${s.id}-pack`, back = g.hour > s.from;
  if (back) {
    // Shops sell its packs again, so strangers stop, and what they cost follows their cards from the first day.
    g.listings = g.listings.filter(l => l.item || l.product !== pack);
    const m = g.markets[pack];
    m.base = m.guide = packPrice(g, s.id); m.move = 0;
  } else launch(g, s.id);
  g.store[s.id] = packs;
  if (gone) delete g.store[gone.id];
  newInShop(g, s, gone);
  note(g, 'set', `${s.name} is ${back ? 'back in the shops' : 'out'}${gone ? `, and shops no longer stock ${gone.name}` : ''}`, 0);
}

function movePrices(g: Game, weekEnds: boolean): void {
  const { products, retired } = out(g), news = newsPulls(g);
  const returns = new Map(retired.map(s => [s.id, returnsIn(g, s)] as const).filter(([, days]) => days <= C.returnDays));
  for (const p of products) {
    const m = g.markets[p.id];
    m.base *= Math.exp(Math.log(1 + C.growthPerYear[p.rarity]) / 365 + (C.growthSpread / Math.sqrt(365)) * normal(g));
    const days = returns.get(p.set);
    if (days) {
      // The new print run is coming. Prices get there on the last day, and cards that are cheap already stay so.
      const to = p.rarity === 'pack' ? packPrice(g, p.set) : Math.min(m.base, p.cents);
      m.base *= (to / m.base) ** (1 / days);
    } else if (p.rarity === 'pack') {
      if (retired.some(s => s.id === p.set)) m.base *= (1 + C.retiredPerYear) ** (1 / 365);
      else m.base += (packPrice(g, p.set) - m.base) * C.packPricePull;
    }
    m.move = m.move * C.moveMemory + C.noise.find(([below]) => m.base < below)![1] * normal(g) + pull(g, p) + (news.length ? newsPull(news, p) : 0);
    if (rand(g) < C.spikesPerDay)
      m.move += between(g, C.spikeSize[0], C.spikeSize[1]) * (rand(g) < C.spikeUpShare ? 1 : -1);
    m.guide += (truePrice(m) - m.guide) / C.guideLagDays;
    if (weekEnds) m.history.push(Math.round(m.guide));
    if (m.history.length > HISTORY_WEEKS) m.history.shift();
  }
}

/** Adds a sale to the player's reputation. A new level tops up the local game shop right away. */
export function credit(g: Game, cents: number): void {
  const before = level(g);
  g.sold += Math.max(0, cents);
  const now = level(g);
  if (now === before) return;
  const { name, packs } = C.reputation[now], more = packs - C.reputation[before].packs;
  for (const s of out(g).stocked) g.store[s.id] = (g.store[s.id] ?? 0) + more;
  note(g, 'goal', `Reputation level ${now + 1}: ${name}`, 0);
}

/** One hour of buying and listing by simulated people. */
function trade(g: Game): void {
  const cheapest = new Map<string, number>(), same = (l: Listing) => l.grade ? `${l.product} ${l.grade} ${l.by ?? ''}` : l.product;
  for (const l of g.listings) cheapest.set(same(l), Math.min(l.cents, cheapest.get(same(l)) ?? Infinity));

  g.listings = g.listings.filter(l => {
    if (l.item && l.listed < 0) return false;   // a ban took it down a moment ago
    const m = g.markets[l.product], rarity = BY_ID.get(l.product)!.rarity;
    const undercut = l.cents > cheapest.get(same(l))! ? C.undercutPenalty : 1;
    if ((l.item || g.hour - l.listed >= C.firstLook) && happens(g, saleRate(l.cents / (truePrice(m) * factor(l)), rarity) * undercut)) {
      if (l.item && sentBack(g, l.item)) return false;
      recordSale(g, l);
      if (l.item) {
        const earned = l.cents - fee(g, l.cents);
        if (l.staff) did(g, 'seller', 'sold', 1, earned);
        g.cash += earned;
        note(g, 'sold', `Sold ${BY_ID.get(l.product)!.name}`, earned);
        credit(g, l.cents);
        l.listed = -1;   // done, in case a ban comes later this hour
      }
      return false;
    }
    return l.item !== undefined || g.hour < l.ends;
  }).filter(l => !l.item || l.listed >= 0);

  if (hourOf(g.hour) === C.arrivalHour) {
    for (let n = Math.round(C.arrivalsPerDay * between(g, 0.8, 1.2)); n > 0; n--) g.listings.push(sellerListing(g));
    for (const id of inDemand(g)) g.listings.push(sellerListing(g, id));
    const { retired } = out(g), chance = Math.min(C.retiredListings, C.retiredPerDay / retired.length);
    for (const s of retired) if (rand(g) < chance) g.listings.push(sellerListing(g, `${s.id}-pack`));
  }
}

export const stranger = (g: Game) => `${pick(g, NAMES_A)}_${pick(g, NAMES_B)}${Math.floor(between(g, 1, 99))}`;
/** The hour something sent now will arrive. */
export const delivery = (g: Game) => g.hour + Math.round(24 * between(g, C.deliveryDays[0], C.deliveryDays[1]));

const choose = (g: Game, mix: Partial<Record<Rarity, number>>) => { let r = rand(g); return (Object.keys(mix) as Rarity[]).find(k => (r -= mix[k]!) < 0); };
/** Any card that is out, by how often strangers have each rarity. Some of the holos are something better. */
export function anyCard(g: Game, mix: Partial<Record<Rarity, number>>, otherwise: Rarity): Product {
  const r = choose(g, mix) ?? otherwise;
  return pick(g, pool(g, r === 'holo' ? choose(g, C.better) ?? r : r));
}
function sellerListing(g: Game, only?: string): Listing {
  const product = only ?? anyCard(g, C.supply, 'rare').id;
  let q = rand(g);
  const [, lo, hi] = C.sellers.find(([share]) => (q -= share) < 0) ?? C.sellers[0];
  return {
    id: g.nextId++, product, condition: rand(g),
    cents: Math.max(5, Math.round(g.markets[product].guide * between(g, lo, hi))),
    seller: stranger(g),
    listed: g.hour, ends: g.hour + Math.round(24 * between(g, C.listingLifeDays[0], C.listingLifeDays[1])),
  };
}

export function recordSale(g: Game, l: Priced & { cents: number }): void {
  const { sales } = g.markets[l.product];
  sales.unshift(l.grade ? [g.hour, l.cents, l.grade] : [g.hour, l.cents]);
  if (sales.length > 6) sales.length = 6;
}

export function note(g: Game, kind: Entry['kind'], text: string, cents: number, product?: string): void {
  g.log.unshift({ hour: g.hour, kind, text, cents, ...(product && { product }) });
  // Two full weeks always stay, because the weekly totals are added up from them.
  while (g.log.length > 400 && (g.log.at(-1)!.hour < g.hour - 14 * 24 || g.log.length > 3000)) g.log.pop();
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
    id: g.nextId++, product: l.product, ...traits(l), cost: l.cents,
    arrives: delivery(g),
  });
  note(g, 'bought', `Bought ${BY_ID.get(l.product)!.name}`, -l.cents);
  return null;
}

/** Buys sealed packs from the store. They are yours at once, ready to open. */
export function buyPacks(g: Game, set: string, count: number): Refusal {
  const product = `${set}-pack`, left = g.store[set] ?? 0;
  if (!Number.isInteger(count) || count < 1 || count > left) return 'The shop has sold out of those until the next restock.';
  const each = guidePrice(g, product);
  if (each * count > g.cash) return 'You don’t have enough cash.';
  g.cash -= each * count;
  g.store[set] = left - count;
  for (let i = 0; i < count; i++) g.items.push({ id: g.nextId++, product, condition: 1, cost: each, arrives: g.hour });
  note(g, 'bought', `Bought ${count > 1 ? `${count} ${BY_ID.get(product)!.name}s` : BY_ID.get(product)!.name}`, -each * count);
  return null;
}

/** Opens a sealed pack. Returns its cards in reveal order, with the rare last, or why it was refused. */
export function openPack(g: Game, itemId: number): Item[] | string {
  const pack = g.items.find(x => x.id === itemId), p = pack && BY_ID.get(pack.product)!;
  if (!pack || p?.rarity !== 'pack') return 'You don’t have that pack any more.';
  if (pack.arrives > g.hour) return 'It hasn’t arrived yet.';
  g.packsOpened++;
  const due = g.packsOpened === C.protectedPacks && g.holosPulled === 0;
  const { common, uncommon, holo, last } = PACKS[p.set];
  let roll = rand(g);
  const found = last.find(([, chance]) => (roll -= chance) < 0)?.[0] ?? last.at(-1)![0];
  const best = due && !isHolo(found) ? last.findLast(([r]) => isHolo(r))![0] : found;
  if (isHolo(best)) g.holosPulled++;

  const draw = (rarity: Rarity, count: number) => {
    const all = inSet[`${p.set} ${rarity}`] ?? [], scarce = all.filter(c => c.scarce);
    const left = !scarce.length ? [...all] : rand(g) < C.scarce ? scarce : all.filter(c => !c.scarce);
    return Array.from({ length: count }, () => left.splice(Math.floor(rand(g) * left.length), 1)[0]);
  };
  const cards = [...draw('common', common), ...draw('uncommon', uncommon), ...draw('holo', holo), ...draw(best, 1)];

  // Split what the pack cost by what each card is worth, so profit on every card stays honest.
  let cost = pack.cost, worth = cards.reduce((sum, c) => sum + guidePrice(g, c.id), 0);
  const pulled = cards.map((c): Item => {
    const value = guidePrice(g, c.id), share = Math.round((cost * value) / worth);
    cost -= share; worth -= value;
    return { id: g.nextId++, product: c.id, condition: between(g, 0.6, 1), cost: share, arrives: g.hour };
  });
  g.items = [...g.items.filter(x => x !== pack), ...pulled];
  for (const c of cards) if (guidePrice(g, c.id) > (g.best?.cents ?? 0)) g.best = { product: c.id, cents: guidePrice(g, c.id) };
  note(g, 'opened', `Opened ${p.name}, with ${cards[cards.length - 1].name}`, 0, cards[cards.length - 1].id);
  return pulled;
}

export const KEPT = 'It’s in your collection. Take it out first.';
/** Puts cards into the player's own collection, or takes them out. Cards on their way can go in too. */
export function collect(g: Game, itemIds: number[], keep = true): Refusal {
  const items = g.items.filter(x => itemIds.includes(x.id) && BY_ID.get(x.product)!.rarity !== 'pack');
  if (!items.length) return 'You don’t have those any more.';
  for (const x of items) if (keep) x.keep = true; else delete x.keep;
  if (keep) g.offers = g.offers.filter(o => !items.some(x => x.id === o.item));
  return null;
}

export function sell(g: Game, itemId: number, cents: number): Refusal {
  const item = g.items.find(x => x.id === itemId);
  if (!item) return 'You don’t have that any more.';
  if (item.arrives > g.hour) return 'It hasn’t arrived yet.';
  if (item.exposed) return FAKE;
  if (item.keep) return KEPT;
  if (banned(g)) return BANNED;
  if (!Number.isInteger(cents) || cents < 5) return 'The lowest price is $0.05.';
  if (slotsUsed(g) >= slots(g)) return `You can sell ${slots(g)} things at a time.`;
  g.items = g.items.filter(x => x !== item);
  g.listings.push({
    id: g.nextId++, product: item.product, ...traits(item), cents, seller: YOU,
    listed: g.hour, ends: Infinity, item,
  });
  return null;
}

/** Commons and uncommons on hand, which can be sold in one go. */
export function spares(g: Game, from = g.items): Item[] {
  const kept = new Map<string, Item>();   // the copy that stays, when the player keeps one of each
  // One in the collection counts as the one that stays.
  if (g.keepOne) for (const x of [...g.items].sort((a, b) => Number(!!b.keep) - Number(!!a.keep))) if (x.arrives <= g.hour && !x.exposed && !kept.has(x.product)) kept.set(x.product, x);
  return from.filter(x => x.arrives <= g.hour && !x.grade && !x.exposed && !x.keep && x.copy === undefined && kept.get(x.product) !== x && ['common', 'uncommon'].includes(BY_ID.get(x.product)!.rarity));
}
/** What commons and uncommons bring when they are sold together, against the market price. */
export const bulkRate = (g: Game) => bonus(g, 'seller', C.staff.bulkRate, C.bulkRate);
export const bulkPrice = (g: Game, items: Item[]) =>
  items.reduce((sum, x) => sum + Math.max(1, Math.round(guidePrice(g, x.product) * bulkRate(g))), 0);

/** Sells commons and uncommons at once, with no listing and no fee. */
export function sellBulk(g: Game, itemIds: number[]): Refusal {
  const ids = new Set(itemIds), sold = spares(g).filter(x => ids.has(x.id));
  if (!sold.length) return 'You don’t have those any more.';
  const earned = bulkPrice(g, sold), gone = new Set(sold);
  g.cash += earned;
  g.items = g.items.filter(x => !gone.has(x));
  note(g, 'sold', sold.length === 1 ? `Sold ${BY_ID.get(sold[0].product)!.name}` : `Sold ${sold.length} commons and uncommons`, earned);
  credit(g, earned);
  return null;
}

export function reprice(g: Game, listingId: number, cents: number): Refusal {
  const l = g.listings.find(x => x.id === listingId && isMine(x));
  if (!l) return 'It has already sold.';
  if (!Number.isInteger(cents) || cents < 5) return 'The lowest price is $0.05.';
  l.cents = cents;
  delete l.staff;   // the player looks after it from here
  return null;
}

/** A share of the guide price, as a price that can be asked for. */
export const atShare = (g: Game, x: Priced, percent: number) => Math.max(5, Math.round((worth(g, x) * percent) / 100));

/** Puts several cards up for sale, each at the same share of its guide price. All of them or none. */
export function sellMany(g: Game, itemIds: number[], percent: number): Refusal {
  const items = g.items.filter(x => itemIds.includes(x.id) && x.arrives <= g.hour && !x.exposed && !x.keep), free = Math.max(0, slots(g) - slotsUsed(g));
  if (!items.length) return 'You don’t have those any more.';
  if (banned(g)) return BANNED;
  if (items.length > free) return `You have ${free} selling ${free === 1 ? 'place' : 'places'} left.`;
  for (const x of items) sell(g, x.id, atShare(g, x, percent));
  return null;
}

/** Changes several asking prices to the same share of each guide price. */
export function repriceMany(g: Game, listingIds: number[], percent: number): Refusal {
  const mine = myListings(g).filter(l => listingIds.includes(l.id));
  if (!mine.length) return 'They have already sold.';
  for (const l of mine) { l.cents = atShare(g, l, percent); delete l.staff; }
  return null;
}

/** Which way a guide price has gone over the last four weeks, when it is enough to notice. */
export function trend(g: Game, product: string): 'up' | 'down' | null {
  const m = g.markets[product], before = m.history.at(-4) ?? m.guide, move = m.guide / before - 1;
  return move > 0.04 ? 'up' : move < -0.04 ? 'down' : null;
}

/** Money in and out, and the best card pulled, in the week that was `back` weeks ago. */
export function week(g: Game, back = 0) {
  const from = (Math.floor(g.hour / 168) - back) * 168, out = { in: 0, out: 0, best: null as string | null, value: 0 };
  for (const e of g.log) if (e.hour >= from && e.hour < from + 168) {
    if (e.cents > 0) out.in += e.cents; else out.out -= e.cents;
    if (e.product && guidePrice(g, e.product) > out.value) { out.best = e.product; out.value = guidePrice(g, e.product); }
  }
  return out;
}

export function takeDown(g: Game, listingId: number): Refusal {
  const l = g.listings.find(x => x.id === listingId && isMine(x));
  if (!l) return 'It has already sold.';
  g.listings = g.listings.filter(x => x !== l);
  g.items.push(l.item!);
  return null;
}
