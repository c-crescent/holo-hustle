import { openAuctions, YOU, type Auction } from './auctions';
import { BY_ID, out, replaced, SETS } from './catalog';
import { readCup } from './community';
import { readShady } from './copies';
import { companyOf } from './grading';
import { CONFIG } from './config';
import { HISTORY_WEEKS, launch, newMarket, weekly, type Game, type Item, type Listing, type Market } from './game';
import { GOALS } from './goals';
import { readNews } from './news';
import type { Offer } from './offers';
import { newInShop, readShop } from './shop';

/** Price histories fill most of a save. As text with only the steps from week to week, they take less than half the space: 500, 503, 499 becomes "dw+3-4". */
export const pack = (history: number[]): string => history.map((c, i) => i ? (c < history[i - 1] ? '' : '+') + (c - history[i - 1]).toString(36) : c.toString(36)).join('');
export const unpack = (text: string): number[] => { let c = 0; return (text.match(/[+-]?[0-9a-z]+/g) ?? []).map(step => c += parseInt(step, 36)); };

export const serialize = (g: Game): string =>
  JSON.stringify({ ...g, markets: Object.fromEntries(Object.entries(g.markets).map(([id, m]) => [id, { ...m, history: pack(m.history) }])) });

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** Added after the first release, so older saves don't have these. */
const count = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? x as number : 0);
const isPack = (id: string) => BY_ID.get(id)?.rarity === 'pack';
/** A grade from 1 to 10, spread into the thing that has it. */
const graded = (x: unknown) => (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 10 ? { grade: x as number } : {});
/** The grading company, and whether it could be or is known to be a fake. */
const origin = (x: Record<string, unknown>) => ({
  ...(typeof x.by === 'string' && companyOf({ by: x.by }).id === x.by && { by: x.by }), ...(typeof x.fake === 'boolean' && { fake: x.fake }), ...(CONFIG.copies.qualities[x.copy as number] && { copy: x.copy as number }), ...(x.exposed === true && { exposed: true as const }),
});
const positive = (x: unknown): x is number => isNumber(x) && x > 0;

/**
 * Reads a saved game and repairs what it can, so an update never costs anyone their progress.
 * Products added since the save get a fresh market. Anything unreadable is dropped, and things
 * the player owned that no longer exist are refunded. Returns null if the save can't be used.
 */
export function restore(text: string): Game | null {
  let s: unknown;
  try { s = JSON.parse(text); } catch { return null; }
  if (!isObject(s) || s.version !== 1) return null;
  if (![s.rng, s.hour, s.cash, s.nextId].every(Number.isInteger) || (s.cash as number) < 0) return null;
  if (!Array.isArray(s.items) || !Array.isArray(s.listings) || !isObject(s.markets)) return null;

  const g: Game = {
    version: 1, rng: s.rng as number, hour: s.hour as number, cash: s.cash as number, nextId: s.nextId as number,
    wonAt: isNumber(s.wonAt) ? s.wonAt : null,
    packsOpened: count(s.packsOpened), holosPulled: count(s.holosPulled), prices: 2,
    offers: [], auctions: [], patience: {}, autoBuy: count(s.autoBuy), autoSell: count(s.autoSell ?? s.autoAccept),
    goals: {}, keepOne: s.keepOne === true,
    store: {}, sold: 0, markets: {}, listings: [], items: [],
    log: Array.isArray(s.log) ? s.log.filter(e => isObject(e) && isNumber(e.hour) && isNumber(e.cents) && typeof e.text === 'string' && (e.product === undefined || BY_ID.has(e.product as string))) : [],
  };
  const now = out(g), markets = s.markets;
  for (const p of now.products) g.markets[p.id] = readMarket(markets[p.id]) ?? newMarket(p.cents);
  // A set that came out between the save and this version starts fresh, as it does during a game.
  const missed = now.sets.filter(o => markets[`${o.id}-pack`] === undefined);
  for (const { id } of missed) launch(g, id);

  // Games from before the kinder packs keep their price moves, on top of the new starting prices.
  if (s.prices !== 2) for (const p of now.products) if (markets[p.id] !== undefined) {
    const m = g.markets[p.id], factor = p.cents / p.dataCents;
    m.base *= factor; m.guide *= factor; m.history = m.history.map(c => Math.round(c * factor));
  }

  // Packs that strangers sell or have sold: those of sets that are out of print, or were before they came back.
  const old = (product: string) => { const set = SETS.find(o => o.id === BY_ID.get(product)!.set)!; return now.retired.includes(set) || g.hour >= set.from + set.every; };
  const readItem = (x: unknown): Item | null => {
    if (!isObject(x) || !isNumber(x.id) || typeof x.product !== 'string' || !isNumber(x.cost)) return null;
    if (!BY_ID.has(x.product)) { g.cash += Math.max(0, Math.round(x.cost)); return null; }
    // Packs come from the store at once now, so any still in the post have arrived, unless they are only sold online.
    const arrives = isNumber(x.arrives) ? (isPack(x.product) && !old(x.product) ? Math.min(x.arrives, g.hour) : x.arrives) : g.hour;
    return {
      id: x.id, product: x.product, cost: x.cost, condition: isNumber(x.condition) ? x.condition : 0.5, arrives,
      ...graded(x.grade), ...origin(x), ...(x.grading === true && arrives > g.hour && { grading: true as const }), ...(x.keep === true && !isPack(x.product) && { keep: true as const }),
    };
  };
  for (const x of s.items) { const item = readItem(x); if (item) g.items.push(item); }
  for (const x of s.listings) {
    if (!isObject(x)) continue;
    const item = x.item === undefined ? undefined : readItem(x.item);
    if (item === null || !isNumber(x.id) || !positive(x.cents) || !isNumber(x.listed) || !BY_ID.has(x.product as string)) {
      if (item) g.items.push(item);
      continue;
    }
    if (!item && isPack(x.product as string) && !old(x.product as string)) continue;   // strangers no longer sell packs
    const l: Listing = {
      id: x.id, product: x.product as string, cents: Math.round(x.cents), condition: isNumber(x.condition) ? x.condition : 0.5,
      seller: String(x.seller), listed: x.listed, ...graded(x.grade), ...origin(x), ends: item ? Infinity : isNumber(x.ends) ? x.ends : g.hour,
    };
    if (item) l.item = item;
    if (item && x.staff === true) l.staff = true;
    g.listings.push(l);
  }
  const readAuction = (x: unknown): Auction | null => {
    if (!isObject(x) || !BY_ID.has(x.product as string) || !Array.isArray(x.rivals)) return null;
    if (![x.id, x.condition, x.listed, x.ends, x.start, x.price, x.bids, x.top].every(isNumber) || (x.leader !== null && typeof x.leader !== 'string')) return null;
    if (x.mine !== undefined && !positive(x.mine)) return null;
    if (!x.rivals.every(r => isObject(r) && isNumber(r.at) && isNumber(r.limit) && typeof r.name === 'string')) return null;
    return x as unknown as Auction;
  };
  for (const x of Array.isArray(s.auctions) ? s.auctions : []) {
    if (!isObject(x)) continue;
    const item = x.item === undefined ? undefined : readItem(x.item), a = readAuction(x);
    if (a && item !== null) g.auctions.push(item ? { ...a, item } : a);
    // Something is wrong with it, so what the player put in comes back.
    else if (item) g.items.push(item);
    else if (x.leader === YOU && positive(x.mine)) g.cash += Math.round(x.mine);
  }
  // Games from before reputation start with what their history shows as sold.
  g.sold = s.sold === undefined ? g.log.reduce((sum, e) => sum + (e.kind === 'sold' ? Math.max(0, Math.round(e.cents)) : 0), 0) : count(s.sold);
  // A set that came out after the save starts with a full delivery.
  const full = weekly(g), left = isObject(s.store) ? s.store : {};
  g.store = Object.fromEntries(Object.keys(full).map(set => [set, set in left ? count(left[set]) : full[set]]));
  if (Array.isArray(s.offers)) g.offers = s.offers.filter((o): o is Offer => isObject(o)
    && [o.id, o.cash, o.limit, o.patience, o.ends].every(isNumber) && (o.item === undefined || isNumber(o.item))
    && typeof o.from === 'string' && typeof o.said === 'string' && Array.isArray(o.cards) && o.cards.every(c => BY_ID.has(c)) && (o.looks === undefined || (Array.isArray(o.looks) && o.looks.length === o.cards.length && o.looks.every(l => isObject(l) && isNumber(l.condition)))));
  if (isObject(s.patience)) for (const [id, left] of Object.entries(s.patience)) if (isNumber(left)) g.patience[Number(id)] = left;
  const shop = readShop(s.shop, g.hour);
  if (shop) { g.shop = shop; for (const o of missed) newInShop(g, o, replaced(o, o.from)); }
  const cup = readCup(s.cup);
  if (cup) g.cup = cup;
  const news = readNews(s.news);
  if (news.length) g.news = news;
  const shady = readShady(s.shady);
  if (shady) g.shady = shady;
  const loan = s.loan;
  if (isObject(loan) && [loan.left, loan.weekly, loan.due, loan.late].every(x => Number.isInteger(x) && (x as number) >= 0))
    g.loan = { left: loan.left as number, weekly: loan.weekly as number, due: loan.due as number, late: loan.late as number };
  if (isNumber(s.lateSince)) g.lateSince = s.lateSince;
  if (isNumber(s.bankruptAt)) g.bankruptAt = s.bankruptAt;
  if (isObject(s.goals)) for (const { id } of GOALS) if (isNumber(s.goals[id])) g.goals[id] = s.goals[id] as number;
  if (isObject(s.best) && BY_ID.has(s.best.product as string) && positive(s.best.cents)) g.best = { product: s.best.product as string, cents: s.best.cents };
  const ids = [...news, ...(shop ? [...shop.asks, ...shop.visits, ...shop.counter.cards, ...shop.counter.sellers, ...shop.club.regulars] : []), ...g.offers, ...g.auctions, ...g.auctions.flatMap(a => a.item ?? []), ...g.items, ...g.listings, ...g.listings.flatMap(l => l.item ?? [])].map(x => x.id);
  g.nextId = ids.reduce((max, id) => Math.max(max, id + 1), g.nextId);
  if (!Array.isArray(s.auctions)) openAuctions(g);   // saves from before there were auctions
  return g;
}

function readMarket(x: unknown): Market | null {
  if (!isObject(x) || !positive(x.base) || !isNumber(x.move) || !positive(x.guide)) return null;
  const history = typeof x.history === 'string' ? unpack(x.history) : x.history;   // a list in saves from before 1.9
  if (!Array.isArray(history) || history.length < 2 || !history.every(positive)) return null;
  const sales = Array.isArray(x.sales) ? x.sales.filter(e => Array.isArray(e) && isNumber(e[0]) && isNumber(e[1])) : [];
  return { base: x.base, move: x.move, guide: x.guide, history: history.slice(-HISTORY_WEEKS), sales };
}
