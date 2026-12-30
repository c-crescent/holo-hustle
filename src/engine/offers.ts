// Deals made person to person: your offers on listings, and strangers' offers to you.
// They carry no fee, and cards can change hands instead of cash.
import { nextPayment, overdue } from './bank';
import { LOVED, BY_ID, out, SETS, type Product } from './catalog';
import { CONFIG as C } from './config';
import {
  credit, delivery, guidePrice, isMine, myListings, note, recordSale, stranger, type Game, type Item, type Listing, type Refusal,
} from './game';
import { caught, doubt, traits, type Traits } from './fakes';
import { worth } from './grading';
import { between, happens, pick, rand, type HasRng } from './rng';

/** What someone likes. They value matching cards above the guide price and everything else below it. */
export type Taste = { set: string } | { type: string } | { holo: true };

/** Something a stranger proposes. Cash is what they pay you, or what you pay them when it is negative. */
export interface Offer {
  id: number;
  from: string;
  /** The item of yours they want. Without one, they are selling you something. */
  item?: number;
  cards: string[];
  /** The condition of each of those cards, and hidden: whether it is a fake. */
  looks?: Traits[];
  cash: number;
  /** Hidden: the most they will part with, counting cards at guide price. */
  limit: number;
  patience: number;
  said: string;
  ends: number;
}

export const likes = (t: Taste, p: Product) => 'set' in t ? p.set === t.set : 'type' in t ? p.type === t.type : p.rarity === 'holo' || p.rarity === 'shining';
export const describe = (t: Taste) =>
  'set' in t ? `Collects ${SETS.find(s => s.id === t.set)!.name}` : 'type' in t ? `Loves ${t.type} cards` : 'Hunts for holos';

export function randomTaste(s: HasRng, g: Game): Taste {
  const r = rand(s);
  return r < 0.45 ? { set: pick(s, out(g).sets).id } : r < 0.8 ? { type: pick(s, LOVED) } : { holo: true };
}

/** A seller's taste and lowest price. They follow from the listing, so they never need saving. */
function seller(g: Game, l: Listing): { taste: Taste; lowest: number } {
  const s = { rng: Math.imul(l.id, 7919) ^ Math.imul(l.cents, 31) ^ l.listed }, taste = randomTaste(s, g);
  const cheap = l.cents < worth(g, l) * 0.9;
  return { taste, lowest: Math.round(l.cents * (1 - between(s, ...(cheap ? C.offers.giveCheap : C.offers.give)))) };
}
export const sellerTaste = (g: Game, l: Listing) => seller(g, l).taste;
export const patienceLeft = (g: Game, l: Listing) => g.patience[l.id] ?? C.offers.patience;

/** What a seller thinks your cards are worth. */
export const valueTo = (g: Game, t: Taste, items: Item[]) => items.reduce((sum, x) =>
  sum + Math.round(worth(g, x) * (likes(t, BY_ID.get(x.product)!) ? C.offers.liked : C.offers.other)), 0);

/** Takes things out of the inventory, or off the marketplace if they were up for sale. */
function handOver(g: Game, ids: number[]): Item[] {
  const owned = [...g.items, ...myListings(g).map(l => l.item!)].filter(x => ids.includes(x.id));
  g.items = g.items.filter(x => !ids.includes(x.id));
  g.listings = g.listings.filter(l => !l.item || !ids.includes(l.item.id));
  g.offers = g.offers.filter(o => o.item === undefined || !ids.includes(o.item));
  return owned;
}

const names = (products: string[]) => products.map(p => BY_ID.get(p)!.name).join(', ');
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const listOf = (parts: string[]) => parts.filter(Boolean).join(' and ');

/** `more` is the extra cash that would settle it, when the seller is still willing to talk. */
export type Reply = { done: true } | { done: false; said: string; more?: number };

/** Offers cash, cards or both for a stranger's listing. */
export function makeOffer(g: Game, listingId: number, cash: number, itemIds: number[]): Reply {
  const l = g.listings.find(x => x.id === listingId);
  const items = g.items.filter(x => itemIds.includes(x.id) && x.arrives <= g.hour && !x.exposed && !x.keep);
  const no = (said: string): Reply => ({ done: false, said });
  if (!l || isMine(l)) return no('Someone else bought it first.');
  if (patienceLeft(g, l) <= 0) return no('They’re done haggling.');
  if (!Number.isInteger(cash) || cash < 0 || cash > g.cash) return no('You don’t have that much cash.');
  if (items.length !== itemIds.length) return no('You don’t have all of those cards any more.');
  if (!cash && !items.length) return no('Offer some cash or a card.');

  const { taste, lowest } = seller(g, l), value = cash + valueTo(g, taste, items);
  if (value >= lowest) {
    const off = caught(g, items);
    if (off) { g.patience[l.id] = 0; return no(off); }
    const given = handOver(g, itemIds);
    g.cash -= cash;
    g.listings = g.listings.filter(x => x !== l);
    delete g.patience[l.id];
    recordSale(g, l);
    g.items.push({
      id: g.nextId++, product: l.product, ...traits(l), arrives: delivery(g),
      cost: cash + given.reduce((sum, x) => sum + x.cost, 0),
    });
    const name = BY_ID.get(l.product)!.name;
    note(g, given.length ? 'traded' : 'bought',
      given.length ? `Traded ${listOf([names(given.map(x => x.product)), cash ? dollars(cash) : ''])} for ${name}` : `Bought ${name}`, -cash);
    credit(g, given.reduce((sum, x) => sum + worth(g, x), 0));
    return { done: true };
  }

  const left = patienceLeft(g, l) - (value < lowest * 0.6 ? 2 : 1);
  g.patience[l.id] = Math.max(0, left);
  if (left <= 0) return no(`I’m done haggling. The price is ${dollars(l.cents)}.`);
  const wanted = Math.round(lowest + ((l.cents - lowest) * left) / C.offers.patience), more = wanted - value;
  return { done: false, more, said: value < lowest * 0.6 ? `That’s far too low. Add ${dollars(more)}.` : `Close. Add ${dollars(more)} and it’s yours.` };
}

/** What an offer brings you, counting cards at guide price. */
export const offerValue = (g: Game, o: Offer) => o.cash + o.cards.reduce((sum, p) => sum + guidePrice(g, p), 0);
export const offerItem = (g: Game, o: Offer): Item | undefined =>
  g.items.find(x => x.id === o.item) ?? myListings(g).find(l => l.item!.id === o.item)?.item;

/** One hour of strangers getting in touch. */
export function strangers(g: Game): void {
  if (g.offers.length) g.offers = g.offers.filter(o => g.hour < o.ends && (o.item === undefined || offerItem(g, o)));
  for (const id in g.patience) if (g.hour % 24 === 0 && !g.listings.some(l => l.id === Number(id))) delete g.patience[id];
  if (g.offers.length >= C.offers.mostOpen) return;

  const wanted = [...g.items.filter(x => x.arrives <= g.hour && !x.keep), ...myListings(g).map(l => l.item!)]
    .filter(x => worth(g, x) >= C.offers.smallest && !g.offers.some(o => o.item === x.id));
  if (happens(g, Math.min(C.offers.perDayMax, C.offers.perItemPerDay * wanted.length))) add(g, wantsYours(g, pick(g, wanted)));
  if (happens(g, C.offers.salesPerDay)) add(g, sellsTheirs(g));
}

function add(g: Game, o: Offer): void {
  g.offers.push(o);
  const item = offerItem(g, o);
  if (item) {
    // Swaps are neither a purchase nor a sale, so they wait for the player.
    const guide = worth(g, item);
    if (g.autoSell && !o.cards.length && item.copy === undefined && guide < C.offers.big && o.cash >= (guide * g.autoSell) / 100) acceptOffer(g, o.id);
  } else {
    const guide = offerValue(g, o) - o.cash;
    if (g.autoBuy && guide < C.offers.big && -o.cash <= (guide * g.autoBuy) / 100 && g.cash + o.cash >= bills(g)) acceptOffer(g, o.id);
  }
}
/** What is overdue, and the next rent and loan payment. Auto-buy leaves this much alone. */
export const bills = (g: Game) => overdue(g) + nextPayment(g) + (g.shop ? C.shop.rent : 0);

const someone = (g: Game) => ({ id: g.nextId++, from: stranger(g), patience: C.offers.patience, ends: g.hour + 24 * C.offers.days });

function wantsYours(g: Game, item: Item): Offer {
  const p = BY_ID.get(item.product)!, guide = worth(g, item), taste = randomTaste(g, g);
  const limit = Math.round(guide * between(g, ...(likes(taste, p) ? C.offers.payLiked : C.offers.pay)));
  const opening = limit * between(g, ...C.offers.opening), style = rand(g), cards: string[] = [];
  if (style > 0.45) {
    // Swap for a card worth most of it, or two smaller ones, and make up the rest in cash.
    const count = style > 0.85 ? 2 : 1;
    const fits = out(g).products.filter(x => x.rarity !== 'pack' && x.id !== p.id
      && guidePrice(g, x.id) <= opening / count && guidePrice(g, x.id) >= (opening / count) * 0.55);
    if (fits.length) for (let i = 0; i < count; i++) cards.push(pick(g, fits).id);
  }
  let cash = Math.max(0, Math.round(opening) - cards.reduce((sum, x) => sum + guidePrice(g, x), 0));
  // A fake comes with a sweetener.
  const looks = cards.map((product): Traits => ({ condition: rand(g), ...doubt(g, product) }));
  if (looks.some(x => x.fake)) cash += Math.round(guide * between(g, 0.1, 0.3));
  return { ...someone(g), item: item.id, cards, looks, cash, limit, said: likes(taste, p) ? `${describe(taste)}, and really wants this one.` : describe(taste) + '.' };
}

function sellsTheirs(g: Game): Offer {
  const p = pick(g, out(g).products.filter(x => (x.rarity !== 'pack' || out(g).retired.some(s => s.id === x.set)) && guidePrice(g, x.id) >= C.offers.smallest && guidePrice(g, x.id) <= Math.max(500, g.cash)));
  const guide = guidePrice(g, p.id), look: Traits = { condition: rand(g), ...doubt(g, p.id) };
  const price = Math.round(guide * between(g, ...(look.fake ? C.fakes.sale : C.offers.sale)));
  return {
    ...someone(g), cards: [p.id], looks: [look], cash: -price, limit: guide - Math.round(price * (1 - between(g, ...C.offers.give))),
    said: 'Wants to sell this to you before listing it.',
  };
}

export function acceptOffer(g: Game, id: number): Refusal {
  const o = g.offers.find(x => x.id === id), item = o && offerItem(g, o);
  if (!o || (o.item !== undefined && !item)) return 'That offer has ended.';
  if (o.cash < 0 && -o.cash > g.cash) return 'You don’t have enough cash.';
  const off = item && caught(g, [item]);
  if (off) return off;
  const [given] = o.item === undefined ? [] : handOver(g, [o.item]);
  g.offers = g.offers.filter(x => x !== o);
  g.cash += o.cash;
  // What you paid for the old card, less the cash you got, carries over to the new ones.
  let cost = Math.max(0, (given?.cost ?? 0) - o.cash), worth = o.cards.reduce((sum, p) => sum + guidePrice(g, p), 0);
  for (const [i, product] of o.cards.entries()) {
    const value = guidePrice(g, product), share = Math.round((cost * value) / worth);
    cost -= share; worth -= value;
    g.items.push({ id: g.nextId++, product, ...(o.looks?.[i] ?? { condition: rand(g) }), cost: share, arrives: delivery(g) });
  }
  const mine = given && BY_ID.get(given.product)!.name, got = listOf([names(o.cards), o.cash > 0 && o.cards.length ? dollars(o.cash) : '']);
  if (mine && o.cards.length) note(g, 'traded', `Traded ${mine} for ${got}`, o.cash);
  else if (mine) note(g, 'sold', `Sold ${mine} to ${o.from}`, o.cash);
  else note(g, 'bought', `Bought ${got} from ${o.from}`, o.cash);
  if (mine) credit(g, offerValue(g, o));
  return null;
}

export function declineOffer(g: Game, id: number): Refusal {
  g.offers = g.offers.filter(x => x.id !== id);
  return null;
}

/** Asks for a different amount of cash. They agree, come closer, or lose patience and leave. */
export function counterOffer(g: Game, id: number, cash: number): Reply {
  const o = g.offers.find(x => x.id === id);
  if (!o) return { done: false, said: 'That offer has ended.' };
  const cards = offerValue(g, o) - o.cash, before = o.cash;
  if (cash <= o.cash || cards + cash <= o.limit) {
    // Asking for less than they already offer changes nothing for the worse.
    o.cash = Math.max(cash, o.cash);
    const refused = acceptOffer(g, id);
    if (refused) o.cash = before;
    return refused ? { done: false, said: refused } : { done: true };
  }
  o.patience -= cards + cash > o.limit * 1.5 + 100 ? 2 : 1;
  if (o.patience <= 0) {
    declineOffer(g, id);
    return { done: false, said: `${o.from} lost patience and left.` };
  }
  o.cash += Math.max(0, Math.round((o.limit - cards - o.cash) / 2));
  o.said = o.cash === before ? 'That’s the best I can do.' : o.cash < 0 ? `I could take ${dollars(-o.cash)}.` : `I can go up to ${dollars(o.cash)}.`;
  return { done: false, said: o.said };
}
