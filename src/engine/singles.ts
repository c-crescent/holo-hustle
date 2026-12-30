// Single cards in the player's shop: a display case with price rules, and people who bring cards to sell.
import { BY_ID, pool, type Rarity } from './catalog';
import { CONFIG as C } from './config';
import { credit, guidePrice, level, note, saleRate, stranger, truePrice, type Game, type Item, type Refusal, KEPT } from './game';
import { doubt, FAKE, receive, sentBack, traits, type Traits } from './fakes';
import { factor, worth, type Priced } from './grading';
import { between, happens, normal, pick, rand } from './rng';
import { bonus } from './staff';
import { CASE, crowd, isOpen, seen, type Ask } from './shop';

/** Someone at the counter with a card or a whole collection to sell. */
export interface Seller {
  id: number; from: string;
  cards: ({ product: string } & Traits)[];
  /** How many of the cards the player can see before buying. The rest are a surprise. */
  shown: number;
  /** What they ask, and hidden: the least they take. */
  cash: number; limit: number;
  patience: number; said: string; ends: number;
}
export interface Counter {
  /** Cards on show, taken out of the inventory. */
  cards: Item[];
  places: number;
  /** The price of a card as a percentage of the guide, for each value band. */
  prices: number[];
  /** What the player pays for cheap cards people bring in, as a percentage of the guide. 0 is nothing. */
  buys: number;
  /** Fills free places from the inventory every morning. */
  fills: boolean;
  sellers: Seller[];
}
const S = C.singles;
export const newCounter = (): Counter => ({ cards: [], places: S.places, prices: S.bands.map(b => b.percent), buys: 0, fills: false, sellers: [] });
export const bandOf = (cents: number) => S.bands.findIndex(b => cents < b.below);
/** What a card costs in the case. */
export const casePrice = (g: Game, x: Priced) => { const guide = worth(g, x); return Math.max(5, Math.round((guide * g.shop!.counter.prices[bandOf(guide)]) / 100)); };

/** What could go into the case, the most valuable first. */
export function fitsCase(g: Game): Item[] {
  const copies = new Map<string, number>();
  for (const x of g.items) if (!x.exposed && x.copy === undefined) copies.set(x.product, (copies.get(x.product) ?? 0) + 1);
  return g.items.filter(x => x.arrives <= g.hour && BY_ID.get(x.product)!.rarity !== 'pack' && !x.exposed && !x.keep && x.copy === undefined && worth(g, x) >= S.least).sort((a, b) => worth(g, b) - worth(g, a)).filter(x => {
    if (!g.keepOne) return true;
    const left = copies.get(x.product)! - 1;
    if (left > 0) copies.set(x.product, left);
    return left > 0;
  });
}
export const caseRoom = (g: Game) => g.shop ? g.shop.counter.places - g.shop.counter.cards.length : 0;
export function putInCase(g: Game, ids: number[]): Refusal {
  if (!g.shop) return 'You don’t have a shop.';
  const items = g.items.filter(x => ids.includes(x.id) && x.arrives <= g.hour && BY_ID.get(x.product)!.rarity !== 'pack');
  if (!items.length) return 'You don’t have those any more.';
  if (items.some(x => x.exposed)) return FAKE;
  if (items.some(x => x.keep)) return KEPT;
  if (items.length > caseRoom(g)) return `The case has room for ${caseRoom(g)} more.`;
  g.items = g.items.filter(x => !items.includes(x));
  g.offers = g.offers.filter(o => !items.some(x => x.id === o.item));
  g.shop.counter.cards.push(...items);
  return null;
}
export function fillCase(g: Game): Refusal {
  const best = fitsCase(g).slice(0, caseRoom(g));
  return best.length ? putInCase(g, best.map(x => x.id)) : caseRoom(g) ? `You have no cards worth ${`$${(S.least / 100).toFixed(2)}`} or more to put in.` : 'The case is full.';
}
export function takeFromCase(g: Game, id: number): Refusal {
  const c = g.shop?.counter, item = c?.cards.find(x => x.id === id);
  if (!c || !item) return 'It isn’t in the case any more.';
  c.cards = c.cards.filter(x => x !== item);
  g.shop!.asks = g.shop!.asks.filter(a => a.item !== id);
  g.items.push(item);
  return null;
}
export function setCasePrice(g: Game, band: number, percent: number): Refusal {
  if (!g.shop || g.shop.counter.prices[band] === undefined) return 'You don’t have a shop.';
  g.shop.counter.prices[band] = Math.min(200, Math.max(50, Math.round(percent)));
  return null;
}
export function setBuying(g: Game, percent: number): Refusal {
  if (!g.shop) return 'You don’t have a shop.';
  g.shop.counter.buys = Math.min(100, Math.max(0, Math.round(percent)));
  return null;
}
export function growCase(g: Game): Refusal {
  const c = g.shop?.counter;
  if (!c) return 'You don’t have a shop.';
  if (c.places >= S.mostPlaces) return 'There’s no room for a bigger case.';
  if (g.cash < S.growCost) return 'You don’t have enough cash.';
  g.cash -= S.growCost;
  c.places += S.growBy;
  note(g, 'shop', 'Bought a bigger display case', -S.growCost);
  return null;
}

/** A card leaves the case for cash. No fee, and it counts for reputation. */
export function sellSingle(g: Game, item: Item, cents: number, to?: string, /** They looked already. */ checked = false): void {
  const s = g.shop!;
  s.counter.cards = s.counter.cards.filter(x => x !== item);
  s.asks = s.asks.filter(a => a.item !== item.id);
  if (!checked && sentBack(g, item)) return;
  g.cash += cents;
  s.today.sales += cents; s.today.goods += item.cost;
  (s.today.by.single ??= { sold: 0, dear: 0 }).sold++;
  note(g, 'case', `Sold ${BY_ID.get(item.product)!.name}${to ? ` to ${to}` : ' from the case'}`, cents);
  credit(g, cents);
}

/** One hour at the counter. */
export function runCounter(g: Game): void {
  const s = g.shop, c = s?.counter;
  if (!s || !c) return;
  c.sellers = c.sellers.filter(x => g.hour < x.ends);
  if (g.hour % 24 === s.opens && c.fills && caseRoom(g) && fitsCase(g).length) fillCase(g);
  if (!isOpen(g)) return;
  const busy = crowd(g) * 24;   // rates are per day, but only the open hours count
  for (const x of [...c.cards]) {
    const p = BY_ID.get(x.product)!, price = casePrice(g, x);
    if (s.asks.some(a => a.item === x.id) || !happens(g, busy * S.saleRate * saleRate(price / (truePrice(g.markets[x.product]) * factor(x) * S.pays), p.rarity))) continue;
    s.today.visitors++;
    if (price < S.big) { s.today.buyers++; sellSingle(g, x, price); seen(g, CASE, 'bought', price); continue; }
    // For an expensive card they come to the counter and name a price.
    const limit = Math.round(price * between(g, 0.93, 1.02));
    const ask: Ask = { id: g.nextId++, from: stranger(g), set: p.set, item: x.id, cash: Math.round(limit * between(g, 0.86, 0.96)), limit, patience: 3, said: `Wants your ${p.name}, but not at that price.`, ends: g.hour + 48 };
    s.asks.push(ask);
    seen(g, CASE, 'asked');
  }
  if (happens(g, busy * S.sellersPerDay * bonus(g, 'buyer', C.staff.singles, 1))) oneCard(g, c);
  if (c.sellers.length < S.mostSellers && happens(g, busy * S.collectionsPerDay * bonus(g, 'buyer', C.staff.collections, 1))) c.sellers.push(collection(g));
}

/** Used cards come in every condition, though rarely perfect. */
const worn = (g: Game) => Math.min(1, Math.max(0, 0.55 + 0.22 * normal(g)));
function draw(g: Game, mix: Partial<Record<Rarity, number>>): { product: string } & Traits {
  let r = rand(g);
  const rarity = (Object.keys(mix) as Rarity[]).find(k => (r -= mix[k]!) < 0) ?? 'common';
  const product = pick(g, pool(g, rarity)).id;
  return { product, condition: worn(g), ...doubt(g, product) };
}

/** Someone brings one card. Cheap ones follow the player's rule. Good ones are worth a talk. */
export function oneCard(g: Game, c: Counter, most = S.mostSellers): void {
  const card = draw(g, S.brings), guide = guidePrice(g, card.product), p = BY_ID.get(card.product)!;
  if (guide >= S.talk) {
    if (c.sellers.length >= most) return;
    const cash = Math.round(guide * between(g, ...(card.fake ? C.fakes.sale : [0.7, 0.95] as [number, number])));
    c.sellers.push({ id: g.nextId++, from: stranger(g), cards: [card], shown: 1, cash, limit: Math.round(cash * between(g, 0.78, 0.92)), patience: 3, said: `Would you buy my ${p.name}?`, ends: g.hour + 48 });
    return;
  }
  const paid = Math.max(1, Math.round((guide * c.buys) / 100));
  if (!c.buys || c.buys < 100 * Math.min(0.85, Math.max(0.35, S.floor[0] + S.floor[1] * normal(g))) || paid > g.cash) return;
  g.cash -= paid;
  g.items.push({ id: g.nextId++, ...card, cost: paid, arrives: g.hour });
  note(g, 'bought', `Bought ${p.name} at the counter`, -paid);
}

/** A box of cards from somebody's attic. A few are on top, and the rest could be anything. */
function collection(g: Game): Seller {
  const top = S.collection.sizes[level(g)] ?? S.collection.sizes.at(-1)!, count = Math.round(between(g, S.collection.sizes[0], top)), luck = between(g, 0, 0.14);
  const mix = { holo: luck, rare: 0.18, uncommon: 0.3, common: 0.52 - luck };
  const cards = Array.from({ length: count }, () => draw(g, mix)), shown = Math.min(count, S.collection.shown), of = (x: { product: string }) => guidePrice(g, x.product);
  // The owner puts their best card on top, and doesn't really know what the others are worth.
  const best = cards.reduce((a, b) => (of(b) > of(a) ? b : a));
  cards.splice(cards.indexOf(best), 1); cards.unshift(best);
  const guess = cards.slice(0, shown).reduce((sum, x) => sum + of(x), 0) + (count - shown) * S.collection.guess;
  const cash = Math.max(500, Math.round((guess * between(g, 0.6, 0.95)) / 50) * 50);
  return { id: g.nextId++, from: stranger(g), cards, shown, cash, limit: Math.round(cash * between(g, 0.75, 0.92)), patience: 3, said: pick(g, ['Found these in the attic. Want them all?', 'My brother moved out and left these.', 'I need the space. All or nothing.']), ends: g.hour + 72 };
}

function buyFrom(g: Game, x: Seller): Refusal {
  if (x.cash > g.cash) return 'You don’t have enough cash.';
  const c = g.shop!.counter, total = x.cards.reduce((sum, o) => sum + guidePrice(g, o.product), 0);
  c.sellers = c.sellers.filter(o => o !== x);
  g.cash -= x.cash;
  // What was paid is shared out by value, so the profit on every card stays honest.
  note(g, 'bought', x.cards.length === 1 ? `Bought ${BY_ID.get(x.cards[0].product)!.name} from ${x.from}` : `Bought ${x.cards.length} cards from ${x.from}`, -x.cash);
  for (const o of x.cards) {
    const item: Item = { id: g.nextId++, product: o.product, ...traits(o), cost: Math.round((x.cash * guidePrice(g, o.product)) / total), arrives: g.hour };
    g.items.push(item);
    receive(g, item);
  }
  return null;
}
const find = (g: Game, id: number) => g.shop?.counter.sellers.find(x => x.id === id);
export function acceptSeller(g: Game, id: number): Refusal {
  const x = find(g, id);
  return x ? buyFrom(g, x) : 'They have already left.';
}
export function declineSeller(g: Game, id: number): Refusal {
  if (g.shop) g.shop.counter.sellers = g.shop.counter.sellers.filter(x => x.id !== id);
  return null;
}
/** Offers less. They agree, come closer, or leave. */
export function counterSeller(g: Game, id: number, cents: number): { done: boolean; said: string } {
  const x = find(g, id);
  if (!x) return { done: false, said: 'They have already left.' };
  if (cents >= x.limit) {
    if (Math.min(cents, x.cash) > g.cash) return { done: false, said: 'You don’t have enough cash.' };
    x.cash = Math.min(cents, x.cash);
    buyFrom(g, x);
    return { done: true, said: 'Deal.' };
  }
  x.patience--;
  if (x.patience <= 0) { declineSeller(g, id); return { done: false, said: `${x.from} packed up and left.` }; }
  x.cash -= Math.round((x.cash - x.limit) / 2);
  x.said = `I could let ${x.cards.length === 1 ? 'it' : 'them'} go for $${(x.cash / 100).toFixed(2)}.`;
  return { done: false, said: x.said };
}
