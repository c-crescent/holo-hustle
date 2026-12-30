// Timed auctions. Every bidder gives the site a highest bid, and the site bids for them, only as much
// as it takes. So the winner pays a little more than the second-highest bidder was willing to.
import { BY_ID, pool, type Rarity } from './catalog';
import { CONFIG as C } from './config';
import { banned, BANNED } from './copies';
import { doubt, FAKE, sentBack, traits, type Traits } from './fakes';
import { credit, delivery, fee, level, note, recordSale, slots, slotsUsed, stranger, truePrice, type Game, type Item, type Refusal, KEPT } from './game';
import { factor, gradeOf, worth, type Priced } from './grading';
import { between, pick, rand } from './rng';

export interface Auction extends Traits {
  id: number;
  product: string;
  seller: string;
  listed: number;
  ends: number;
  /** The lowest first bid. */
  start: number;
  /** The highest bid so far, or 0 without bids. */
  price: number;
  bids: number;
  /** Who is winning: the player, somebody else, or nobody yet. */
  leader: string | null;
  /** Hidden, unless it is the player's: the most the leader will pay. */
  top: number;
  /** The player's own highest bid. While they are winning, this much cash is held. */
  mine?: number;
  /** Hidden: who will still show up, when, and how much they would pay. */
  rivals: { at: number; name: string; limit: number }[];
  /** Set when the player is the seller. */
  item?: Item;
}

export const YOU = 'You';
/** The smallest step between bids. */
export const increment = (cents: number) => C.auctions.steps.find(([below]) => cents < below)![1];
/** The lowest bid that counts right now. */
export const nextBid = (a: Auction) => a.leader === null ? a.start : a.price + increment(a.price);
export const leading = (a: Auction) => a.leader === YOU;
/** Cash held for bids that are winning. It comes back when someone bids higher. */
export const held = (g: Game) => g.auctions.reduce((sum, a) => sum + (leading(a) ? a.mine! : 0), 0);
export const myAuctions = (g: Game) => g.auctions.filter(a => a.item);
/** Auctions the player has bid on. */
export const myBids = (g: Game) => g.auctions.filter(a => a.mine !== undefined);
export const canAuction = (g: Game) => level(g) >= C.auctions.level;

function place(a: Auction, who: string, limit: number): void {
  if (limit < nextBid(a)) return;
  a.bids++;
  if (a.leader === null) { a.price = a.start; a.leader = who; a.top = limit; return; }
  // Whoever came first wins a tie.
  if (limit > a.top) { a.price = Math.min(limit, a.top + increment(a.top)); a.leader = who; a.top = limit; }
  else a.price = Math.min(a.top, limit + increment(limit));
}

/** Everyone who will turn up. More people notice a longer auction, and one with a low starting price. */
function rivals(g: Game, x: Priced & { fake?: boolean }, start: number, ends: number, draw = 1): Auction['rivals'] {
  const value = truePrice(g.markets[x.product]) * factor(x), days = (ends - g.hour) / 24, A = C.auctions;
  const crowd = (A.crowd[0] + A.crowd[1] * Math.sqrt(days)) * between(g, 0.6, 1.4) * draw * (1 - A.scare * Math.min(1, start / value));
  return Array.from({ length: Math.round(crowd) }, () => {
    const fan = rand(g) < A.fans;
    return {
      // Many wait for the last hours.
      at: rand(g) < A.late ? ends - Math.floor(between(g, 0, 6)) : Math.ceil(between(g, g.hour, ends)),
      name: stranger(g), limit: Math.round(value * (x.fake && !x.grade ? C.fakes.bids : 1) * between(g, ...(fan ? A.fanPays : A.pays))),
    };
  }).sort((a, b) => a.at - b.at);
}

/** The hour an auction started now should end: the evening nearest to that many days from now. */
function evening(g: Game, days: number): number {
  const due = g.hour + days * 24, at = Math.floor(due / 24) * 24 + Math.floor(between(g, 17, 23));
  return at - due > 12 ? at - 24 : at;
}

function theirs(g: Game, days: number): Auction {
  let r = rand(g);
  const rarity = (Object.keys(C.auctions.supply) as Rarity[]).find(k => (r -= C.auctions.supply[k]) < 0) ?? 'holo';
  const product = pick(g, pool(g, rarity)).id, condition = rand(g);
  const by = C.grading.companies[Math.max(0, Math.floor(between(g, -2, C.grading.companies.length)))];
  const x: Priced & { fake?: boolean } = rand(g) < C.auctions.graded ? { product, grade: gradeOf(condition, by), ...(by !== C.grading.companies[0] && { by: by.id }) } : { product, ...doubt(g, product) };
  const start = Math.max(5, Math.round(worth(g, x) * between(g, ...C.auctions.startAt))), ends = evening(g, days);
  return {
    id: g.nextId++, ...x, condition, seller: stranger(g), listed: g.hour, ends,
    start, price: 0, bids: 0, leader: null, top: 0, rivals: rivals(g, x, start, ends, C.auctions.quiet),
  };
}

const daysOpen = (g: Game) => Math.round(between(g, ...C.auctions.days));
/** Fills an empty auction page, so it looks like the site has been running for a while. */
export function openAuctions(g: Game): void {
  for (let i = 0; i < C.auctions.perDay * 3; i++) g.auctions.push(theirs(g, 1 + Math.floor(i / C.auctions.perDay)));
}

/** One hour of bidding. */
export function auctions(g: Game): void {
  for (const a of g.auctions) {
    while (a.rivals.length && a.rivals[0].at <= g.hour) {
      const r = a.rivals.shift()!, was = leading(a);
      place(a, r.name, r.limit);
      if (was && !leading(a)) {
        g.cash += a.mine!;
        note(g, 'outbid', `${a.leader} outbid you on ${BY_ID.get(a.product)!.name}`, 0);
      }
    }
    if (a.item && a.ends < 0) continue;   // a ban took it down a moment ago
    if (g.hour >= a.ends) { close(g, a); a.ends = -1; }
  }
  g.auctions = g.auctions.filter(a => g.hour < a.ends);
  if (g.hour % 24 === C.arrivalHour)
    for (let n = Math.round(C.auctions.perDay * between(g, 0.7, 1.3)); n > 0; n--) g.auctions.push(theirs(g, daysOpen(g)));
}

function close(g: Game, a: Auction): void {
  const name = BY_ID.get(a.product)!.name;
  if (a.item && a.leader !== null && sentBack(g, a.item)) return;
  if (a.leader !== null) recordSale(g, { ...a, cents: a.price });
  if (a.item) {
    if (a.leader === null) {
      g.items.push(a.item);
      note(g, 'returned', `Nobody bid on ${name}, so it’s back in your inventory`, 0);
      return;
    }
    const earned = a.price - fee(g, a.price);
    g.cash += earned;
    note(g, 'sold', `Sold ${name} at auction`, earned);
    credit(g, a.price);
  } else if (leading(a)) {
    g.cash += a.mine! - a.price;
    g.items.push({ id: g.nextId++, product: a.product, ...traits(a), cost: a.price, arrives: delivery(g) });
    note(g, 'won', `Won ${name} at auction`, -a.price);
  }
}

/** Sets the most the player will pay. Works again later, to raise it. */
export function bid(g: Game, id: number, most: number): Refusal {
  const a = g.auctions.find(x => x.id === id);
  if (!a) return 'That auction has ended.';
  if (a.item) return 'That one is yours.';
  if (!Number.isInteger(most)) return 'Enter an amount such as 4.50.';
  if (leading(a)) {
    if (most <= a.mine!) return 'You already bid that much.';
    if (most - a.mine! > g.cash) return 'You don’t have enough cash.';
    g.cash -= most - a.mine!;
    a.mine = a.top = most;
    return null;
  }
  if (most < nextBid(a)) return 'Someone already bid more than that.';
  if (most > g.cash) return 'You don’t have enough cash.';
  place(a, YOU, most);
  a.mine = most;
  if (leading(a)) g.cash -= most;
  return null;
}

/** Puts something the player owns up for auction. */
export function startAuction(g: Game, itemId: number, start: number, days: number): Refusal {
  const item = g.items.find(x => x.id === itemId);
  if (!canAuction(g)) return `Selling by auction opens at reputation level ${C.auctions.level + 1}.`;
  if (!item) return 'You don’t have that any more.';
  if (item.arrives > g.hour) return 'It hasn’t arrived yet.';
  if (item.exposed) return FAKE;
  if (item.keep) return KEPT;
  if (banned(g)) return BANNED;
  if (!Number.isInteger(start) || start < 5) return 'The lowest starting price is $0.05.';
  if (!C.auctions.lengths.includes(days)) return 'Choose how long it should run.';
  if (slotsUsed(g) >= slots(g)) return `You can sell ${slots(g)} things at a time.`;
  g.items = g.items.filter(x => x !== item);
  g.offers = g.offers.filter(o => o.item !== item.id);
  const x = { product: item.product, ...traits(item) }, ends = evening(g, days);
  g.auctions.push({
    id: g.nextId++, ...x, seller: YOU, listed: g.hour, ends, start,
    price: 0, bids: 0, leader: null, top: 0, rivals: rivals(g, { ...x, fake: false }, start, ends), item,
  });
  return null;
}

/** Takes back an auction that nobody has bid on. */
export function cancelAuction(g: Game, id: number): Refusal {
  const a = g.auctions.find(x => x.id === id && x.item);
  if (!a) return 'That auction has ended.';
  if (a.leader !== null) return 'Someone has bid, so it has to run its course.';
  g.auctions = g.auctions.filter(x => x !== a);
  g.items.push(a.item!);
  return null;
}
