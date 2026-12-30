// The player's own shop: a lease, boxes from a distributor, shelves with a price rule, and customers who walk in.
import { BY_ID, out, SETS, type CardSet } from './catalog';
import { nextPayment, overdue } from './bank';
import { CONFIG as C } from './config';
import { eventCrowd, forWish, newClub, planned, prizes, readClub, spare, today, turnout, type Club } from './community';
import { caught } from './fakes';
import { asset, credit, delivery, guidePrice, hourOf, level, note, stranger, type Game, type Refusal } from './game';
import { newCounter, sellSingle, runCounter, type Counter } from './singles';
import { wanted } from './news';
import { bonus, readNames, readStaff, type Names, type Staff } from './staff';
import { isObject, list, whole } from './read';
import { between, normal, rand } from './rng';

export type Kind = 'pack' | 'box';
/** One shelf holds one thing, at a price that follows the guide. */
export interface Shelf { set: string; kind: Kind; left: number; /** Percentage of the guide price. */ percent: number }
/** Someone who wants a box for less than the shelf price. */
export interface Ask { id: number; from: string; set: string; /** The card in the case they want. Without one, they want a box. */ item?: number; cash: number; /** Hidden: the most they will pay. */ limit: number; patience: number; said: string; ends: number }
export type Outcome = 'bought' | 'dear' | 'empty' | 'asked';
/** Someone who came in lately. The screen uses these to show people in the shop. */
export interface Visit { id: number; hour: number; shelf: number; outcome: Outcome; cents: number }
/** One day in the shop. `goods` is what the things that sold had cost, and `by` counts them for each product. */
export interface Tally { visitors: number; buyers: number; dear: number; empty: number; sales: number; costs: number; goods: number; rent: number; ads: number; wages: number; by: Record<string, { sold: number; dear: number }> }

export interface Shop {
  rentDue: number;
  owes: number;
  opens: number; closes: number;
  shelves: Shelf[];
  /** Sealed boxes in the stock room, by set. */
  back: Record<string, number>;
  /** Single packs in the stock room, from shelves that changed. They go back on a shelf first. */
  loose: Record<string, number>;
  /** Boxes taken home this week. */
  taken: number;
  orders: { set: string; arrives: number }[];
  /** Boxes the distributor still has for the player this week, by set. */
  supply: Record<string, number>;
  /** Boxes to order by itself every week, by set. */
  repeat: Record<string, number>;
  asks: Ask[];
  counter: Counter;
  club: Club;
  visits: Visit[];
  staff: Staff;
  names: Names;
  /** The campaign that is running. */
  ad?: { kind: AdKind; ends: number };
  today: Tally;
  /** The last two weeks, oldest first. */
  days: Tally[];
}

const S = C.shop;
export const PER_BOX = S.packsPerBox;
const emptyTally = (): Tally => ({ visitors: 0, buyers: 0, dear: 0, empty: 0, sales: 0, costs: 0, goods: 0, rent: 0, ads: 0, wages: 0, by: {} });
export const profit = (t: Tally) => t.sales - t.goods - t.costs - t.rent - t.ads - t.wages;
const DAYS_KEPT = 14;
/** Several days added up. */
export function total(days: Tally[]): Tally {
  const all = emptyTally();
  for (const d of days) {
    for (const k of ['visitors', 'buyers', 'dear', 'empty', 'sales', 'costs', 'goods', 'rent', 'ads', 'wages'] as const) all[k] += d[k];
    for (const [key, n] of Object.entries(d.by)) { const x = product(all, key); x.sold += n.sold; x.dear += n.dear; }
  }
  return all;
}
const product = (t: Tally, key: string) => t.by[key] ??= { sold: 0, dear: 0 };
/** The last full days, newest last. `skip` leaves out the newest ones. */
export const lastDays = (s: Shop, count: number, skip = 0) => s.days.slice(Math.max(0, s.days.length - skip - count), Math.max(0, s.days.length - skip));
const perSet = (n: number) => Object.fromEntries(SETS.map(s => [s.id, n]));
/** The week's boxes from the distributor, which only has the newest sets. */
const boxes = (g: Game) => ({ ...perSet(0), ...Object.fromEntries(out(g).stocked.map(s => [s.id, boxesAWeek(g)])) });
/** Sets that can still be on a shelf: the ones in print, and any that are left. */
export const setsFor = (g: Game, s: Shop): CardSet[] => out(g).sets.filter(o => out(g).stocked.includes(o) || inHand(s, o.id) || s.shelves.some(x => x.set === o.id && x.left));
const inHand = (s: Shop, set: string) => s.back[set] > 0 || s.loose[set] > 0 || s.orders.some(o => o.set === set);
/** A new set takes over the weekly order of the one it replaces. */
export function newInShop(g: Game, now: CardSet, gone?: CardSet): void {
  const s = g.shop;
  if (!s) return;
  s.supply[now.id] = boxesAWeek(g);
  if (gone) { s.repeat[now.id] = s.repeat[gone.id]; s.repeat[gone.id] = s.supply[gone.id] = 0; }
}
/** Once a set that is out of print has sold out, its shelf goes to the newest set that isn't on show. */
function replace(g: Game, s: Shop): void {
  const { retired, stocked } = out(g);
  for (const [i, x] of s.shelves.entries()) {
    const old = retired.find(o => o.id === x.set);
    if (!old || x.left || inHand(s, old.id)) continue;
    const next = stocked.findLast(o => !s.shelves.some(y => y.set === o.id && y.kind === x.kind)) ?? stocked.at(-1)!;
    x.set = next.id;
    note(g, 'shop', `Shelf ${i + 1} now holds ${next.name}, since ${old.name} is out of print`, 0);
  }
}
/** All sets, with the ones on show in front. Orders go in this order, in case the cash doesn't reach. */
function shownFirst(s: Shop): CardSet[] {
  const shown = (o: CardSet) => Number(s.shelves.some(x => x.set === o.id));
  return [...SETS].sort((a, b) => shown(b) - shown(a));
}
/** An empty shelf with nothing on the way for it takes a set that is waiting in the stock room and isn't on show. */
function useSpare(g: Game, s: Shop): void {
  for (const [i, x] of s.shelves.entries()) {
    if (x.left || inHand(s, x.set)) continue;
    const next = SETS.find(o => (s.back[o.id] || (x.kind === 'pack' && s.loose[o.id])) && !s.shelves.some(y => y.set === o.id));
    if (!next) continue;
    x.set = next.id;
    note(g, 'shop', `Shelf ${i + 1} was empty, so it now holds ${next.name} from the stock room`, 0);
  }
}
export const canLease = (g: Game) => level(g) >= S.level;
export const boxesAWeek = (g: Game) => S.boxes[level(g)];
/** What one pack or box is worth by the guide. A box costs less than its packs one by one. */
export const guideFor = (g: Game, set: string, kind: Kind) =>
  kind === 'pack' ? guidePrice(g, `${set}-pack`) : Math.round(guidePrice(g, `${set}-pack`) * PER_BOX * S.boxRate);
/** What a box costs from the distributor. */
export const wholesale = (g: Game, set: string) => Math.round(guidePrice(g, `${set}-pack`) * PER_BOX * S.wholesale);
export const shelfPrice = (g: Game, s: Shelf) => Math.max(5, Math.round(((guideFor(g, s.set, s.kind) * s.percent) / 100) * (ad(g)?.price ?? 1)));

export type AdKind = keyof typeof C.ads;
export const AD_KINDS = Object.keys(C.ads) as AdKind[];
const ad = (g: Game) => g.shop?.ad && C.ads[g.shop.ad.kind];
export function advertise(g: Game, kind: AdKind): Refusal {
  const s = g.shop, a = C.ads[kind];
  if (!s) return 'You don’t have a shop.';
  if (s.ad) return 'Wait until this campaign is over.';
  if (level(g) < a.level) return `That opens at reputation level ${a.level + 1}.`;
  if (g.cash < a.cost) return 'You don’t have enough cash.';
  g.cash -= a.cost;
  s.today.ads += a.cost;
  s.ad = { kind, ends: g.hour + a.days * 24 };
  note(g, 'shop', `Paid for advertising: ${a.name.toLowerCase()}`, -a.cost);
  return null;
}
export const room = (kind: Kind) => kind === 'pack' ? S.packsPerShelf : S.boxesPerShelf;
export const isOpen = (g: Game) => !!g.shop && !g.shop.owes && hourOf(g.hour) >= g.shop.opens && hourOf(g.hour) < g.shop.closes;

/** Stock at what it cost, cards in the case at the guide price, and the deposit. */
export function shopWorth(g: Game): number {
  const s = g.shop;
  if (!s) return 0;
  const box = (set: string) => wholesale(g, set);
  return S.deposit
    + s.shelves.reduce((sum, x) => sum + Math.round(x.left * (x.kind === 'box' ? box(x.set) : box(x.set) / PER_BOX)), 0)
    + Object.entries(s.back).reduce((sum, [set, n]) => sum + n * box(set) + Math.round((s.loose[set] * box(set)) / PER_BOX), 0) + s.orders.reduce((sum, o) => sum + box(o.set), 0)
    + s.counter.cards.reduce((sum, x) => sum + asset(g, x), 0);
}

export function signLease(g: Game): Refusal {
  if (g.shop) return 'You already have a shop.';
  if (!canLease(g)) return `You can rent a shop from reputation level ${S.level + 1}.`;
  if (g.cash < S.deposit + S.rent) return 'You don’t have enough cash.';
  g.cash -= S.deposit + S.rent;
  g.shop = {
    rentDue: g.hour + 168, owes: 0, opens: 10, closes: 19, back: perSet(0), loose: perSet(0), taken: 0, orders: [], supply: boxes(g), repeat: perSet(0),
    shelves: out(g).stocked.slice(-S.shelves).map(s => ({ set: s.id, kind: 'pack', left: 0, percent: S.percent })),
    asks: [], counter: newCounter(), club: newClub(), staff: {}, names: {}, visits: [], today: emptyTally(), days: [],
  };
  note(g, 'shop', 'Signed the lease on your shop', -(S.deposit + S.rent));
  return null;
}

/** Gives the shop back. The deposit returns, and everything in it comes home as packs. */
export function endLease(g: Game): Refusal {
  const s = g.shop;
  if (!s) return 'You don’t have a shop.';
  if (s.owes > S.deposit) return 'You owe more rent than the deposit covers. Pay some of it first.';
  if (s.orders.length) return 'Wait for your last delivery first.';
  for (const x of s.shelves) bringHome(g, x.set, x.kind === 'box' ? x.left * PER_BOX : x.left);
  for (const [set, n] of Object.entries(s.back)) bringHome(g, set, n * PER_BOX + s.loose[set]);
  g.items.push(...s.counter.cards);
  g.cash += S.deposit - s.owes;   // the deposit covers any rent still owed
  delete g.shop;
  note(g, 'shop', 'Gave up your shop', S.deposit - s.owes);
  return null;
}

function bringHome(g: Game, set: string, packs: number): void {
  const cost = Math.round(wholesale(g, set) / PER_BOX);
  for (let i = 0; i < packs; i++) g.items.push({ id: g.nextId++, product: `${set}-pack`, condition: 1, cost, arrives: g.hour });
}

export function order(g: Game, set: string, count = 1): Refusal {
  const s = g.shop;
  if (!s) return 'You don’t have a shop.';
  if (!Number.isInteger(count) || count < 1 || count > (s.supply[set] ?? 0)) return 'The distributor has no more of those this week.';
  const cost = wholesale(g, set) * count;
  if (cost > g.cash) return 'You don’t have enough cash.';
  g.cash -= cost;
  s.supply[set] -= count;
  const arrives = delivery(g);
  for (let i = 0; i < count; i++) s.orders.push({ set, arrives });
  note(g, 'shop', `Ordered ${count === 1 ? 'a box' : `${count} boxes`} of ${name(set)}`, -cost);
  return null;
}
const name = (set: string) => SETS.find(s => s.id === set)!.name;

/** Takes a box from the stock room home, to open it. */
export function takeBox(g: Game, set: string): Refusal {
  if (!g.shop?.back[set]) return 'There’s no box of that in the stock room.';
  if (g.shop.taken >= S.homeAWeek) return 'You already took a box home this week.';
  g.shop.back[set]--;
  g.shop.taken++;
  bringHome(g, set, PER_BOX);
  return null;
}

/** Changes what a shelf holds. What was on it goes back to the stock room. */
export function setShelf(g: Game, at: number, set: string, kind: Kind): Refusal {
  const s = g.shop, x = s?.shelves[at];
  if (!s || !x) return 'You don’t have that shelf.';
  if (!setsFor(g, s).some(o => o.id === set)) return 'You can’t get that set.';
  if (x.set === set && x.kind === kind) return null;
  if (x.kind === 'box') s.back[x.set] += x.left;
  else s.loose[x.set] += x.left;
  Object.assign(x, { set, kind, left: 0 });
  fill(s);
  return null;
}
export function setPercent(g: Game, at: number, percent: number): Refusal {
  const x = g.shop?.shelves[at];
  if (!x) return 'You don’t have that shelf.';
  x.percent = Math.min(300, Math.max(50, Math.round(percent)));
  return null;
}
export function addShelf(g: Game): Refusal {
  const s = g.shop;
  if (!s) return 'You don’t have a shop.';
  if (s.shelves.length >= S.mostShelves) return 'There’s no room for more shelves.';
  if (g.cash < S.shelfCost) return 'You don’t have enough cash.';
  g.cash -= S.shelfCost;
  // A new shelf starts with whatever isn't on show yet: packs on the first four, then boxes.
  const kinds: Kind[] = s.shelves.filter(x => x.kind === 'pack').length < 4 ? ['pack', 'box'] : ['box', 'pack'];
  const free = kinds.flatMap(kind => out(g).stocked.map(o => ({ set: o.id, kind }))).find(o => !s.shelves.some(x => x.set === o.set && x.kind === o.kind));
  s.shelves.push({ ...(free ?? { set: out(g).stocked[0].id, kind: 'pack' }), left: 0, percent: S.percent });
  fill(s);
  note(g, 'shop', 'Bought a shelf', -S.shelfCost);
  return null;
}
export function setHours(g: Game, opens: number, closes: number): Refusal {
  if (!g.shop) return 'You don’t have a shop.';
  if (!S.openFrom.includes(opens) || !S.openTo.includes(closes)) return 'Choose other hours.';
  g.shop.opens = opens; g.shop.closes = closes;
  return null;
}
export function setRepeat(g: Game, set: string, count: number): Refusal {
  if (!g.shop) return 'You don’t have a shop.';
  g.shop.repeat[set] = Math.min(Math.max(...S.boxes), Math.max(0, Math.round(count)));
  return null;
}

/** Moves stock from the stock room onto shelves that have space for it. Shelves with packs come first. */
function fill(s: Shop): void {
  for (const x of [...s.shelves].sort((a, b) => Number(a.kind === 'box') - Number(b.kind === 'box'))) {
    const size = x.kind === 'pack' ? PER_BOX : 1;
    if (x.kind === 'pack') { const n = Math.min(s.loose[x.set], room('pack') - x.left); s.loose[x.set] -= n; x.left += n; }
    while (s.back[x.set] > 0 && x.left + size <= room(x.kind)) { s.back[x.set]--; x.left += size; }
  }
}

/** Something sold in the shop. No fee, and it counts for reputation. */
function sold(g: Game, x: Shelf, count: number, cents: number): void {
  x.left -= count;
  g.cash += cents;
  g.shop!.today.buyers++;
  book(g, x.set, x.kind, count, cents);
  credit(g, cents);
}

/** Writes a sale into today's results. */
function book(g: Game, set: string, kind: Kind, count: number, cents: number): void {
  const t = g.shop!.today;
  t.sales += cents;
  t.goods += Math.round((wholesale(g, set) * count) / (kind === 'box' ? 1 : PER_BOX));
  product(t, `${set} ${kind}`).sold += count;
}

/** Where people stand for the display case, in a visit. */
export const CASE = 99;
export function seen(g: Game, shelf: number, outcome: Outcome, cents = 0): void {
  const { visits } = g.shop!;
  visits.push({ id: g.nextId++, hour: g.hour, shelf, outcome, cents });
  if (visits.length > 12) visits.shift();
}

/** The set somebody wants most. News makes some sets more or less likely. */
function favourite(g: Game, sets: CardSet[]): string {
  let r = rand(g) * sets.reduce((sum, o) => sum + wanted(g, o.id), 0);
  return (sets.find(o => (r -= wanted(g, o.id)) < 0) ?? sets[0]).id;
}

/** Someone who came in. `keen` is how much more than usual they pay, for people at an event. */
export function customer(g: Game, s: Shop, keen = 0): void {
  s.today.visitors++;
  const kind: Kind = rand(g) < S.boxBuyers * (ad(g)?.boxes ?? 1) ? 'box' : 'pack', wish = favourite(g, setsFor(g, s));
  const stocked = (x: Shelf) => x.kind === kind && x.left > 0;
  // They look for their favourite set first. Half of them settle for another.
  let at = s.shelves.findIndex(x => stocked(x) && x.set === wish);
  if (at < 0 && rand(g) < S.flexible) at = s.shelves.findIndex(stocked);
  if (at < 0) {
    // People who only came for a box they never expected to find don't count as disappointed.
    if (kind === 'pack' || s.shelves.some(x => x.kind === 'box')) s.today.empty++; else s.today.visitors--;
    if (kind === 'pack') seen(g, Math.max(0, s.shelves.findIndex(x => x.set === wish)), 'empty');
    return;
  }
  const x = s.shelves[at], price = shelfPrice(g, x), most = guideFor(g, x.set, kind) * (S.pays[0] + keen + S.pays[1] * normal(g));
  if (price <= most) {
    const count = kind === 'box' ? 1 : Math.min(x.left, 1 + Math.floor(rand(g) ** 2 * S.mostPacks));
    sold(g, x, count, price * count);
    return seen(g, at, 'bought', price * count);
  }
  s.today.dear++;
  product(s.today, `${x.set} ${kind}`).dear++;
  if (kind === 'box' && most > price * S.askFrom && s.asks.length < S.mostAsks) {
    s.asks.push({
      id: g.nextId++, from: stranger(g), set: x.set, cash: Math.round(most * between(g, 0.88, 0.97)), limit: Math.round(most),
      patience: 3, said: `Would like a box of ${name(x.set)}, for less.`, ends: g.hour + 48,
    });
    return seen(g, at, 'asked');
  }
  seen(g, at, 'dear');
}

/** How busy this hour is, as a share of an ordinary day. */
export const crowd = (g: Game) => ((S.byHour[hourOf(g.hour) - 9] ?? 0) / 9) * S.byDay[Math.floor(g.hour / 24) % 7] * (ad(g)?.crowd ?? 1) * eventCrowd(g);

/** How many people walk by and come in, at this hour of the week. */
export function traffic(g: Game, s: Shop): number {
  const day = Math.floor(g.hour / 24) % 7, variety = new Set(s.shelves.filter(x => x.left > 0).map(x => `${x.set} ${x.kind}`)).size;
  return S.customers * (S.byHour[hourOf(g.hour) - 9] ?? 0) * S.byDay[day] * (S.variety[0] + S.variety[1] * variety) * (ad(g)?.crowd ?? 1) * eventCrowd(g) * bonus(g, 'clerk', C.staff.customers, 1);
}

/** One hour in the shop. */
export function runShop(g: Game): void {
  const s = g.shop;
  if (!s) return;
  const due = s.orders.filter(o => o.arrives <= g.hour);
  if (due.length) {
    s.orders = s.orders.filter(o => o.arrives > g.hour);
    for (const o of due) s.back[o.set]++;
    fill(s);
    note(g, 'delivered', `${due.length === 1 ? 'A box' : `${due.length} boxes`} arrived at your shop`, 0);
  }
  s.asks = s.asks.filter(a => g.hour < a.ends);
  if (s.ad && g.hour >= s.ad.ends) { note(g, 'shop', `Your advertising is over: ${C.ads[s.ad.kind].name.toLowerCase()}`, 0); delete s.ad; }
  if (g.hour >= s.rentDue) {
    s.rentDue += 168;
    const paid = Math.min(g.cash, S.rent);
    g.cash -= paid; s.owes += S.rent - paid;
    s.today.rent += S.rent;
    note(g, s.owes ? 'late' : 'shop', s.owes ? 'You couldn’t pay the rent, so your shop is closed' : 'Paid the rent', -paid);
  }
  if (g.hour % 168 === 0) {
    s.supply = boxes(g);
    s.taken = 0;
    for (const { id } of shownFirst(s)) {
      const afford = Math.floor(Math.max(0, g.cash - S.rent) / wholesale(g, id)), space = S.mostStored - s.back[id] - s.orders.filter(o => o.set === id).length;
      const count = Math.min(s.repeat[id] ?? 0, s.supply[id], afford, space);
      if (count > 0) order(g, id, count);
    }
  }
  if (hourOf(g.hour) === s.opens) { replace(g, s); useSpare(g, s); fill(s); }
  if (isOpen(g)) {
    s.today.costs += S.hourCost;
    const n = traffic(g, s);
    for (let i = Math.floor(n + rand(g)); i > 0; i--) customer(g, s);
  }
  runCounter(g);
  if (hourOf(g.hour) === s.closes && s.today.costs) {
    const costs = Math.min(g.cash, s.today.costs), t = s.today;
    g.cash -= costs;
    note(g, 'shop', `Your shop: ${t.buyers} of ${t.visitors} customers bought something`, t.sales - costs);
    s.days = [...s.days, t].slice(-DAYS_KEPT); s.today = emptyTally();
  }
}

export type Need = { kind: 'owed' } | { kind: 'rent' } | { kind: 'asks' } | { kind: 'wish'; regular: number } | { kind: 'prizes'; day: number; packs: number } | { kind: 'empty' | 'low'; shelf: number; set: string };
/** What the player should look at, most pressing first. */
export function needs(g: Game): Need[] {
  const s = g.shop;
  if (!s) return [];
  const all: Need[] = [], week = total(lastDays(s, 7)), days = Math.max(1, Math.min(7, s.days.length));
  if (overdue(g)) all.push({ kind: 'owed' });
  const coming = (set: string) => inHand(s, set);
  const thin = s.shelves.map((x, shelf) => ({ x, shelf })).filter(({ x }) => !coming(x.set));
  for (const { x, shelf } of thin) if (!x.left) all.push({ kind: 'empty', shelf, set: x.set });
  if (!s.owes && g.cash < bills(g, 72)) all.push({ kind: 'rent' });
  if (s.asks.length + s.counter.sellers.length) all.push({ kind: 'asks' });
  const cup = [0, 1, 2, 3].map(n => planned(g, today(g) + n)).find(p => p?.kind === 'cup'), need = cup && prizes(turnout(g, cup) * 1.2);
  if (cup && need! > spare(s)) all.push({ kind: 'prizes', day: cup.day, packs: need! });
  const wish = s.club.regulars.find(r => forWish(g, r));
  if (wish) all.push({ kind: 'wish', regular: wish.id });
  // Low means it would sell out before a new box could arrive.
  for (const { x, shelf } of thin) if (x.left && (x.left * days) / Math.max(1, week.by[`${x.set} ${x.kind}`]?.sold ?? 0) <= C.deliveryDays[1] && s.days.length >= 2) all.push({ kind: 'low', shelf, set: x.set });
  return all;
}
/** Rent and loan payments that fall due within this many hours. */
export const bills = (g: Game, hours: number) => (g.shop && g.shop.rentDue - g.hour <= hours ? S.rent : 0) + (g.loan && g.loan.due - g.hour <= hours ? nextPayment(g) : 0);
/** Sets the same price rule on every shelf. */
export function setAllPercents(g: Game, percent: number): Refusal {
  if (!g.shop) return 'You don’t have a shop.';
  g.shop.shelves.forEach((_, i) => setPercent(g, i, percent));
  return null;
}
/** Orders everything the distributor still has, as far as the cash goes. */
export function orderAll(g: Game): Refusal {
  if (!g.shop) return 'You don’t have a shop.';
  let any = false, more = true;
  while (more) { more = false; for (const { id } of shownFirst(g.shop)) if (order(g, id) === null) any = more = true; }
  return any ? null : 'There’s nothing you can order right now.';
}

/** Sells a box to someone who asked for a better price. */
function settle(g: Game, a: Ask): Refusal {
  const s = g.shop!;
  if (a.item !== undefined) {
    const item = s.counter.cards.find(o => o.id === a.item);
    if (!item) return 'That card isn’t in the case any more.';
    const off = caught(g, [item]);
    if (off) return off;
    s.today.buyers++;
    sellSingle(g, item, a.cash, a.from, true);
    return null;
  }
  const x = s.shelves.find(o => o.set === a.set && o.kind === 'box' && o.left > 0);
  if (!x && !s.back[a.set]) return 'You don’t have a box of that any more.';
  s.asks = s.asks.filter(o => o !== a);
  g.cash += a.cash;
  book(g, a.set, 'box', 1, a.cash);
  if (x) x.left--; else s.back[a.set]--;
  note(g, 'sold', `Sold a box of ${name(a.set)} to ${a.from}`, a.cash);
  credit(g, a.cash);
  return null;
}
export function acceptAsk(g: Game, id: number): Refusal {
  const a = g.shop?.asks.find(x => x.id === id);
  return a ? settle(g, a) : 'They have already left.';
}
export function declineAsk(g: Game, id: number): Refusal {
  if (g.shop) g.shop.asks = g.shop.asks.filter(a => a.id !== id);
  return null;
}
/** Asks for more. They agree, come closer, or leave. */
export function counterAsk(g: Game, id: number, cents: number): { done: boolean; said: string } {
  const a = g.shop?.asks.find(x => x.id === id);
  if (!a) return { done: false, said: 'They have already left.' };
  if (cents <= a.limit) {
    const before = a.cash;
    a.cash = Math.max(cents, a.cash);
    const refused = settle(g, a);
    if (refused) a.cash = before;
    return refused ? { done: false, said: refused } : { done: true, said: 'Deal.' };
  }
  a.patience--;
  if (a.patience <= 0) { declineAsk(g, id); return { done: false, said: `${a.from} lost patience and left.` }; }
  a.cash += Math.round((a.limit - a.cash) / 2);
  a.said = `I can go up to $${(a.cash / 100).toFixed(2)}.`;
  return { done: false, said: a.said };
}

function readCounter(x: unknown): Counter {
  const c = newCounter(), o = (typeof x === 'object' && x !== null ? x : {}) as Partial<Counter>;
  const card = (i: { product: string; condition: number }) => BY_ID.has(i?.product) && typeof i.condition === 'number';
  if (whole(o.places)) c.places = Math.min(C.singles.mostPlaces, o.places);
  if (Array.isArray(o.prices) && o.prices.length === c.prices.length && o.prices.every(whole)) c.prices = o.prices;
  if (whole(o.buys)) c.buys = o.buys;
  c.fills = o.fills === true;
  if (Array.isArray(o.cards)) c.cards = o.cards.filter(i => card(i) && [i.id, i.cost, i.arrives].every(whole));
  if (Array.isArray(o.sellers)) c.sellers = o.sellers.filter(s => [s?.id, s?.shown, s?.cash, s?.limit, s?.patience, s?.ends].every(whole) && typeof s.from === 'string' && typeof s.said === 'string' && Array.isArray(s.cards) && s.cards.length > 0 && s.cards.every(card));
  return c;
}

/** Reads the shop from a save. Returns undefined if there isn't one that can be used. */
export function readShop(x: unknown, hour: number): Shop | undefined {
  if (!isObject(x)) return undefined;
  const known = (set: unknown) => SETS.some(s => s.id === set);
  const counts = (o: unknown, start: number) => Object.fromEntries(SETS.map(s => [s.id, isObject(o) && whole(o[s.id]) ? o[s.id] : start]));
  const tally = (o: unknown): Tally | null => {
    if (!isObject(o)) return null;
    const t = emptyTally();
    for (const k of Object.keys(t) as (keyof Tally)[]) if (k !== 'by' && whole(o[k])) t[k] = o[k];
    if (isObject(o.by)) for (const [k, n] of Object.entries(o.by)) if (isObject(n) && whole(n.sold) && whole(n.dear)) t.by[k] = { sold: n.sold, dear: n.dear };
    return t;
  };
  const shelves = list(x.shelves).filter((s): s is Shelf => isObject(s) && known(s.set) && (s.kind === 'pack' || s.kind === 'box') && whole(s.left) && whole(s.percent));
  return {
    rentDue: whole(x.rentDue) ? x.rentDue : hour + 168, owes: whole(x.owes) ? x.owes : 0,
    opens: S.openFrom.includes(x.opens) ? x.opens : 10, closes: S.openTo.includes(x.closes) ? x.closes : 19,
    shelves: shelves.length ? shelves : [{ set: SETS[0].id, kind: 'pack', left: 0, percent: S.percent }],
    back: counts(x.back, 0), loose: counts(x.loose, 0), taken: whole(x.taken) ? x.taken : 0, supply: counts(x.supply, 0), repeat: counts(x.repeat, 0),
    orders: list(x.orders).filter((o): o is Shop['orders'][number] => isObject(o) && known(o.set) && whole(o.arrives)),
    asks: list(x.asks).filter((a): a is Ask => isObject(a) && known(a.set) && [a.id, a.cash, a.limit, a.patience, a.ends].every(whole) && typeof a.from === 'string' && typeof a.said === 'string'),
    counter: readCounter(x.counter), club: readClub(x.club), staff: readStaff(x.staff), names: readNames(x.names),
    visits: list(x.visits).filter((v): v is Visit => isObject(v) && [v.id, v.hour, v.shelf, v.cents].every(whole) && typeof v.outcome === 'string'),
    ...(isObject(x.ad) && AD_KINDS.includes(x.ad.kind) && whole(x.ad.ends) && { ad: { kind: x.ad.kind, ends: x.ad.ends } }),
    today: tally(x.today) ?? emptyTally(), days: list(x.days).map(tally).filter(d => d !== null).slice(-DAYS_KEPT),
  };
}
