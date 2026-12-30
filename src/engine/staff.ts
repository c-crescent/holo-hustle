// People the player can hire for the shop. Each does a job every open hour within the limits they were given, and
// makes the business run a little better in a week they work. They leave everything they may not decide to the player.
import { EVENT_KINDS, forWish, grant, plan, today, type EventKind } from './community';
import { CONFIG as C } from './config';
import { signs, type Traits } from './fakes';
import { atShare, guidePrice, myListings, note, sell, sellBulk, bulkPrice, slots, slotsUsed, spares, type Game, type Refusal } from './game';
import { worth } from './grading';
import { bills } from './offers';
import { acceptAsk, counterAsk, guideFor, isOpen, order, wholesale, type Shop } from './shop';
import { acceptSeller, caseRoom, counterSeller, fitsCase, putInCase } from './singles';

const S = C.staff;
export type Role = keyof typeof S.people;
export const ROLES = Object.keys(S.people) as Role[];
/** What somebody did in one day, by kind of work, and what it brought in. */
export interface Work { day: number; did: Record<string, number>; cents: number }
export interface Worker {
  /** When the week they were paid for ends. */
  due: number;
  /** Whether they work this week. Without the money for their wage they stay home. */
  here: boolean;
  /** The clerk's lowest price, the buyer's highest or the seller's lowest, as a percentage of the market price. */
  percent: number;
  /** Deals worth more than this are left to the player. */
  most: number;
  /** The events the host may plan. */
  events: EventKind[];
  /** The last seven days they did something, oldest first. */
  days: Work[];
}
export type Staff = Partial<Record<Role, Worker>>;
/** The names the player gave people. They keep them when they are let go and hired again. */
export type Names = Partial<Record<Role, string>>;

/** Whether somebody is working this week, so their bonus counts. */
export const works = (g: Game, role: Role) => !!g.shop?.staff[role]?.here;
/** What a bonus is worth now, or what counts without it. */
export const bonus = <T,>(g: Game, role: Role, on: T, off: T) => works(g, role) ? on : off;
/** Staff never take the player's cash below this. */
const reserve = (g: Game) => Math.max(S.reserve, bills(g));

export const nameOf = (g: Game, role: Role) => g.shop?.names[role] ?? S.people[role].name;
const tidy = (name: string) => [...name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, S.longest).join('').trim();
/** Gives somebody another name. Without one they get their first name back. */
export function rename(g: Game, role: Role, to: string): Refusal {
  const s = g.shop, name = tidy(to);
  if (!s) return 'You don’t have a shop.';
  if (ROLES.some(r => r !== role && nameOf(g, r).toLowerCase() === (name || S.people[role].name).toLowerCase())) return `Someone else is already called ${name || S.people[role].name}.`;
  if (name && name !== S.people[role].name) s.names[role] = name;
  else delete s.names[role];
  return null;
}

export function hire(g: Game, role: Role): Refusal {
  const s = g.shop, { wage } = S.people[role], name = nameOf(g, role);
  if (!s) return 'You don’t have a shop.';
  if (s.staff[role]) return `${name} already works for you.`;
  if (g.cash - wage < S.reserve) return `You need $${(wage + S.reserve) / 100}, so there’s money left after the first week’s wage.`;
  s.staff[role] = { due: g.hour + 168, here: true, percent: S.people[role].percent, most: S.people[role].most, events: EVENT_KINDS.filter(k => k !== 'cup'), days: [] };
  pay(g, s, role);
  return null;
}
function pay(g: Game, s: Shop, role: Role): void {
  const { wage } = S.people[role];
  g.cash -= wage;
  s.today.wages += wage;
  note(g, 'shop', `Paid ${nameOf(g, role)} for the week`, -wage);
}
export function dismiss(g: Game, role: Role): Refusal {
  if (!g.shop?.staff[role]) return 'They don’t work for you.';
  delete g.shop.staff[role];
  return null;
}
export function setLimit(g: Game, role: Role, limit: Partial<Pick<Worker, 'percent' | 'most' | 'events'>>): Refusal {
  const w = g.shop?.staff[role];
  if (!w) return 'They don’t work for you.';
  if (limit.percent !== undefined) w.percent = Math.min(150, Math.max(30, Math.round(limit.percent)));
  if (limit.most !== undefined) w.most = Math.max(0, Math.round(limit.most));
  if (limit.events) w.events = EVENT_KINDS.filter(k => limit.events!.includes(k));
  return null;
}

/** Writes down what somebody did today. */
export function did(g: Game, role: Role, what: string, count: number, cents = 0): void {
  const w = g.shop?.staff[role];
  if (!w || !count) return;
  let d = w.days.at(-1);
  if (d?.day !== today(g)) w.days = [...w.days, d = { day: today(g), did: {}, cents: 0 }].slice(-7);
  d.did[what] = (d.did[what] ?? 0) + count;
  d.cents += cents;
}
/** Everything they did in the last so many days. */
export function lately(g: Game, w: Worker, days = 7): Omit<Work, 'day'> {
  const all: Omit<Work, 'day'> = { did: {}, cents: 0 };
  for (const d of w.days) if (d.day > today(g) - days) {
    all.cents += d.cents;
    for (const [k, n] of Object.entries(d.did)) all.did[k] = (all.did[k] ?? 0) + n;
  }
  return all;
}

/** Something about it looks wrong, so the player should look first. One small flaw alone is common on real cards. */
const doubtful = (x: Traits) => { const odd = signs(x, false); return odd.length > 1 || odd.some(o => o.sure); };

/** One hour of work. */
export function runStaff(g: Game): void {
  const s = g.shop;
  if (!s) return;
  for (const role of ROLES) {
    const w = s.staff[role], { wage } = S.people[role];
    if (!w || g.hour < w.due) continue;
    w.due += 168;
    const before = w.here;
    w.here = g.cash - wage >= S.reserve;
    if (w.here) pay(g, s, role);
    else if (before) note(g, 'shop', `There wasn’t enough money for ${nameOf(g, role)}, who stays home this week`, 0);
  }
  if (!isOpen(g)) return;
  const opening = g.hour % 24 === s.opens;
  for (const role of ROLES) { const w = s.staff[role]; if (w?.here) JOBS[role](g, s, w, opening); }
}

const JOBS: Record<Role, (g: Game, s: Shop, w: Worker, opening: boolean) => void> = {
  clerk(g, s, w, opening) {
    for (const a of [...s.asks]) {
      const item = a.item === undefined ? undefined : s.counter.cards.find(x => x.id === a.item);
      if (item && (item.copy !== undefined || doubtful(item))) continue;
      const market = item ? worth(g, item) : guideFor(g, a.set, 'box'), least = Math.ceil((market * w.percent) / 100);
      if (Math.max(market, a.cash) > w.most) continue;
      const before = g.cash;
      if (a.cash >= least) acceptAsk(g, a.id); else counterAsk(g, a.id, least);
      if (g.cash > before) did(g, 'clerk', 'deals', 1, g.cash - before);
    }
    if (!opening) return;
    for (const x of s.shelves) {
      const waiting = s.back[x.set] || s.orders.some(o => o.set === x.set), low = x.kind === 'pack' ? x.left < C.shop.packsPerShelf / 2 : !x.left;
      if (low && !waiting && g.cash - wholesale(g, x.set) >= reserve(g) && order(g, x.set) === null) did(g, 'clerk', 'boxes', 1);
    }
  },
  buyer(g, s, w) {
    for (const x of [...s.counter.sellers]) {
      const seen = x.cards.slice(0, x.shown);
      if (seen.some(doubtful)) continue;
      const market = seen.reduce((n, c) => n + guidePrice(g, c.product), 0) + (x.cards.length - x.shown) * C.singles.collection.guess;
      const most = Math.floor((market * w.percent) / 100), price = Math.min(x.cash, most);
      if (price > w.most || g.cash - price < reserve(g)) continue;
      const before = g.cash, value = x.cards.reduce((n, c) => n + guidePrice(g, c.product), 0);
      if (x.cash <= most) acceptSeller(g, x.id); else counterSeller(g, x.id, most);
      if (g.cash < before) did(g, 'buyer', 'cards', x.cards.length, value - (before - g.cash));
    }
  },
  host(g, s, w, opening) {
    for (const r of s.club.regulars) {
      const item = r.wish && forWish(g, r), cents = r.wish?.cents ?? 0;
      if (item && !doubtful(item) && cents <= w.most && grant(g, r.id) === null) did(g, 'host', 'wishes', 1, cents);
    }
    if (!opening) return;
    // Five days ahead is enough for word to get around, and people have time from Friday to Sunday.
    const day = today(g) + S.notice;
    if (day % 7 < 4 || s.club.plans.some(p => Math.abs(p.day - day) < 6)) return;
    for (const kind of (['party', 'trade'] as const).filter(k => w.events.includes(k)))
      if (g.cash - C.events.kinds[kind].cost >= reserve(g) && plan(g, kind, day) === null) return did(g, 'host', 'events', 1);
  },
  seller(g, _s, w, opening) {
    if (!opening) return;
    const extra = spares(g), earned = bulkPrice(g, extra);
    if (extra.length && sellBulk(g, extra.map(x => x.id)) === null) did(g, 'seller', 'spares', extra.length, earned);
    for (const l of myListings(g)) if (l.staff && g.hour > l.listed && (g.hour - l.listed) % (24 * S.staleDays) < 24) {
      const lower = Math.max(atShare(g, l, w.percent), Math.round(l.cents * S.cut));
      if (lower < l.cents) { l.cents = lower; did(g, 'seller', 'prices', 1); }
    }
    const cards = fitsCase(g).filter(x => worth(g, x) <= w.most && !doubtful(x)), shown = cards.splice(0, Math.max(0, caseRoom(g)));
    if (shown.length && putInCase(g, shown.map(x => x.id)) === null) did(g, 'seller', 'shown', shown.length);
    let listed = 0;
    for (const x of cards.slice(0, Math.max(0, slots(g) - slotsUsed(g)))) {
      if (sell(g, x.id, atShare(g, x, Math.max(100, w.percent))) !== null) break;
      g.listings.at(-1)!.staff = true;
      listed++;
    }
    did(g, 'seller', 'listed', listed);
  },
};

/** Reads the staff from a save. Shops from before there were any have nobody. */
export function readStaff(x: unknown): Staff {
  const isObject = (o: unknown): o is Record<string, any> => typeof o === 'object' && o !== null && !Array.isArray(o), whole = (o: unknown): o is number => Number.isInteger(o) && (o as number) >= 0;
  const staff: Staff = {};
  if (isObject(x)) for (const role of ROLES) {
    const w = x[role], p = S.people[role];
    if (!isObject(w) || !whole(w.due)) continue;
    staff[role] = {
      due: w.due, here: w.here === true, percent: whole(w.percent) ? w.percent : p.percent, most: whole(w.most) ? w.most : p.most,
      events: EVENT_KINDS.filter(k => Array.isArray(w.events) && w.events.includes(k)),
      days: (Array.isArray(w.days) ? w.days : []).filter((d): d is Work => isObject(d) && whole(d.day) && Number.isInteger(d.cents) && isObject(d.did) && Object.values(d.did).every(whole)).slice(-7),
    };
  }
  return staff;
}
/** Names from a save. One that is missing or can't be a name is left out. */
export function readNames(x: unknown): Names {
  const names: Names = {};
  for (const role of ROLES) {
    const name = (x as Record<string, unknown> | null | undefined)?.[role];
    if (typeof name === 'string' && tidy(name)) names[role] = tidy(name);
  }
  return names;
}
