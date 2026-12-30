// Events and the people behind them: evenings the player plans in their shop, regulars with their own taste,
// and big tournaments elsewhere that make some cards more wanted for a while.
import { LOVED, BY_ID, out, SETS, type Product } from './catalog';
import { CONFIG as C } from './config';
import { busy } from './news';
import { credit, guidePrice, level, note, stranger, type Game, type Item, type Refusal } from './game';
import { sentBack } from './fakes';
import { worth } from './grading';
import { describe, likes, randomTaste, type Taste } from './offers';
import { between, happens, pick, rand } from './rng';
import { customer, type Shop } from './shop';
import { bonus } from './staff';
import { casePrice, oneCard, sellSingle } from './singles';

const E = C.events;
export type EventKind = keyof typeof E.kinds;
export const EVENT_KINDS = Object.keys(E.kinds) as EventKind[];
/** Something the player planned. `day` counts from the first day of the game, and `made` is the day they planned it. */
export interface Plan { kind: EventKind; day: number; made: number; /** What a player pays to enter a tournament. */ fee: number }
/** Someone who keeps coming back. */
export interface Regular {
  id: number; name: string; taste: Taste; visits: number;
  /** From 0 to 5. Friends come more often and pay more. */
  hearts: number;
  /** A card they asked the player to find, what they pay for it, and until when. */
  wish?: { product: string; cents: number; ends: number };
}
export interface Club {
  plans: Plan[];
  regulars: Regular[];
  /** The days events took place, for how soon people want another one. */
  held: { kind: EventKind; day: number }[];
}
/** A tournament elsewhere. In the days before it, everyone wants one type of card. */
export interface Cup { name: string; type: string; day: number }

export const newClub = (): Club => ({ plans: [], regulars: [], held: [] });
export const today = (g: Game) => Math.floor(g.hour / 24);
const weekday = (day: number) => day % 7;

/** The newest set, while it is still fresh enough for a party. */
const fresh = (day: number) => SETS.find(s => s.from <= day * 24 && s.from > (day - E.partyDays) * 24);
/** Why this can't be planned for that day, or null when it can. */
export function cantPlan(g: Game, kind: EventKind, day: number): Refusal {
  const k = E.kinds[kind], now = today(g);
  if (!g.shop) return 'You don’t have a shop.';
  if (level(g) < k.level) return `That opens at the ${C.reputation[k.level].name} level.`;
  if (day <= now) return 'Pick a later day, so people can hear about it.';
  if (day > now + E.ahead) return `You can plan ${E.ahead} days ahead.`;
  if (g.shop.club.plans.some(p => p.day === day)) return 'You already planned something for that day.';
  if (kind === 'party' && !fresh(day)) return `Only in the first ${E.partyDays} days after a new set comes out.`;
  return null;
}
export function plan(g: Game, kind: EventKind, day: number, fee: number = E.fees[1]): Refusal {
  const no = cantPlan(g, kind, day), { cost, name } = E.kinds[kind];
  if (no) return no;
  if (g.cash < cost) return 'You don’t have enough cash.';
  g.cash -= cost;
  g.shop!.today.ads += cost;
  g.shop!.club.plans.push({ kind, day, made: today(g), fee: kind === 'cup' ? fee : 0 });
  g.shop!.club.plans.sort((a, b) => a.day - b.day);
  note(g, 'shop', `Planned: ${name.toLowerCase()}`, -cost);
  return null;
}
/** Calls an event off. What it cost is gone. */
export function cancel(g: Game, day: number): Refusal {
  const c = g.shop?.club;
  if (!c?.plans.some(p => p.day === day && p.day > today(g))) return 'It’s too late to call that off.';
  c.plans = c.plans.filter(p => p.day !== day);
  return null;
}

/** About how many people will come. More if they hear about it early, fewer if the last one was just days ago. */
export function turnout(g: Game, p: Plan): number {
  const club = g.shop!.club, k = E.kinds[p.kind], notice = Math.min(1, E.notice[0] + E.notice[1] * (p.day - p.made));
  const soon = [...club.held, ...club.plans.filter(x => x.day < p.day)].filter(x => x.kind === p.kind && p.day - x.day < E.rest).length;
  const price = p.fee ? E.feeTurnout[E.fees.indexOf(p.fee)] ?? 1 : 1;
  return k.people * bonus(g, 'host', C.staff.turnout, 1) * notice * E.tired ** soon * E.byDay[weekday(p.day)] * price + club.regulars.length * E.regularsCome;
}
/** Packs needed as prizes. They come out of the shop's stock. */
export const prizes = (people: number) => Math.ceil(people / E.playersPerPrize);
export const planned = (g: Game, day = today(g)) => g.shop?.club.plans.find(p => p.day === day);
/** How many more people come in on the day of an event. */
export const eventCrowd = (g: Game) => { const p = planned(g); return p ? E.kinds[p.kind].crowd * bonus(g, 'host', C.staff.crowd, 1) : 1; };

/** Packs the shop could give away: loose ones first, then from the shelves, then from boxes in the back. */
export const spare = (s: Shop) => Object.values(s.loose).reduce((a, b) => a + b, 0) + s.shelves.reduce((n, x) => n + (x.kind === 'pack' ? x.left : 0), 0) + Object.values(s.back).reduce((a, b) => a + b, 0) * C.shop.packsPerBox;
function giveAway(g: Game, s: Shop, count: number): void {
  for (; count > 0; count--) {
    const shelf = s.shelves.filter(x => x.kind === 'pack' && x.left).sort((a, b) => b.left - a.left)[0];
    let set = Object.keys(s.loose).find(k => s.loose[k] > 0);
    if (set) s.loose[set]--;
    else if (shelf) { set = shelf.set; shelf.left--; }
    else {
      set = Object.keys(s.back).find(k => s.back[k] > 0);
      if (!set) return;
      s.back[set]--; s.loose[set] += C.shop.packsPerBox - 1;
    }
    s.today.goods += Math.round(guidePrice(g, `${set}-pack`) * C.shop.wholesale);
  }
}

/** Somebody liked it here and will be back. */
function meet(g: Game, club: Club): void {
  if (club.regulars.length >= E.mostRegulars[level(g)]) return;
  let name = stranger(g);
  while (club.regulars.some(r => r.name === name)) name = stranger(g);
  club.regulars.push({ id: g.nextId++, name, taste: randomTaste(g, g), visits: 1, hearts: 1 });
  note(g, 'regular', `${name} is now a regular. ${describe(club.regulars.at(-1)!.taste)}`, 0);
}
const warm = (r: Regular, by: number) => { r.hearts = Math.min(5, Math.max(0, r.hearts + by)); };

/** What a regular pays, against the guide. */
const pays = (r: Regular) => E.pays[0] + E.pays[1] * r.hearts;
function visit(g: Game, s: Shop, r: Regular): void {
  r.visits++;
  s.today.visitors++;
  const x = s.counter.cards.filter(c => likes(r.taste, BY_ID.get(c.product)!) && casePrice(g, c) <= worth(g, c) * pays(r) && casePrice(g, c) < C.singles.big && !s.asks.some(a => a.item === c.id))
    .sort((a, b) => worth(g, b) - worth(g, a))[0];
  if (x && rand(g) < E.buys) { s.today.buyers++; sellSingle(g, x, casePrice(g, x), r.name); warm(r, 0.5); return; }
  if (r.wish || s.club.regulars.filter(o => o.wish).length >= E.mostWishes || rand(g) > E.asks) return;
  const [lo, hi] = E.wishes[level(g)] ?? E.wishes.at(-1)!;
  const fits = out(g).products.filter(p => p.rarity !== 'pack' && likes(r.taste, p) && guidePrice(g, p.id) >= lo && guidePrice(g, p.id) <= hi);
  if (!fits.length) return;
  const p = pick(g, fits);
  r.wish = { product: p.id, cents: Math.round((guidePrice(g, p.id) * pays(r)) / 5) * 5, ends: g.hour + 24 * E.wishDays };
  note(g, 'regular', `${r.name} is looking for ${p.name}`, 0);
}
/** The copy that would go to a regular: the cheapest one that isn't up for sale elsewhere. */
export const forWish = (g: Game, r: Regular): Item | undefined => r.wish && [...g.items.filter(x => x.arrives <= g.hour && !x.exposed && !x.keep && x.copy === undefined), ...(g.shop?.counter.cards ?? []).filter(x => x.copy === undefined)]
  .filter(x => x.product === r.wish!.product).sort((a, b) => worth(g, a) - worth(g, b))[0];
export function grant(g: Game, id: number): Refusal {
  const s = g.shop, r = s?.club.regulars.find(x => x.id === id), item = r && forWish(g, r);
  if (!s || !r?.wish) return 'They don’t need it any more.';
  if (!item) return 'You don’t have that card.';
  const { cents } = r.wish;
  g.items = g.items.filter(x => x !== item);
  if (item.fake && !item.grade) {
    s.counter.cards = s.counter.cards.filter(x => x !== item);
    warm(r, -1);
    sentBack(g, item);
    return `${r.name} saw that it’s a fake. No deal.`;
  }
  g.offers = g.offers.filter(o => o.item !== item.id);
  delete r.wish;
  s.today.visitors++; s.today.buyers++;
  sellSingle(g, item, cents, r.name, true);
  warm(r, 1);
  return null;
}

const NAMES = ['City Championship', 'Regional Cup', 'Spring Open', 'Mall Tour Finals', 'State Championship', 'League Finals'];
/** The daily push on a card's price while people get ready for a tournament. */
export function pull(g: Game, p: Product): number {
  const c = g.cup, now = today(g);
  return c && p.type === c.type && now >= c.day - E.cupBuild && now < c.day ? E.cupPull : 0;
}

/** One hour of events and regulars. */
export function runCommunity(g: Game): void {
  if (g.hour % 24 === 0) {
    if (g.cup && today(g) > g.cup.day) delete g.cup;
    if (!g.cup && !busy(g) && happens(g, 24 / E.cupEvery)) {
      g.cup = { name: pick(g, NAMES), type: pick(g, LOVED), day: today(g) + E.cupNotice };
      // They play on a Saturday.
      g.cup.day += (12 - weekday(g.cup.day)) % 7;
      note(g, 'cup', `${g.cup.name} is coming, and ${g.cup.type} decks look strong`, 0);
    }
  }
  const s = g.shop, club = s?.club;
  if (!s || !club) return;
  const at = g.hour % 24;
  for (const r of club.regulars) if (r.wish && g.hour >= r.wish.ends) delete r.wish;
  if (at >= s.opens && at < s.closes && !s.owes) {
    const hours = s.closes - s.opens;
    for (const r of [...club.regulars]) if (rand(g) < (E.visitsAWeek * (0.6 + 0.2 * r.hearts)) / 7 / hours) visit(g, s, r);
    if (s.shelves.some(x => x.left) && rand(g) < (E.meetADay * bonus(g, 'host', C.staff.meets, 1)) / hours) meet(g, club);
  }
  if (at === E.hour) hold(g, s, club);
  if (g.hour % 168 === 0) {
    club.held = club.held.filter(x => today(g) - x.day < 28);
    // People drift away slowly if nothing happens, but nobody is lost for good.
    for (const r of club.regulars) warm(r, r.hearts > 1 ? -0.25 : 0);
  }
}

function hold(g: Game, s: Shop, club: Club): void {
  const p = planned(g);
  if (!p) return;
  club.plans = club.plans.filter(x => x !== p);
  const k = E.kinds[p.kind];
  if (s.owes) { note(g, 'event', `The shop was closed, so nobody could come to your ${k.name.toLowerCase()}`, 0); return; }
  const people = Math.max(2, Math.round(turnout(g, p) * between(g, 0.8, 1.2)));
  if (p.kind === 'cup' && spare(s) < prizes(people)) {
    for (const r of club.regulars) warm(r, -0.5);
    note(g, 'event', `Your tournament was called off, because there weren’t ${prizes(people)} packs for prizes`, 0);
    return;
  }
  club.held.push({ kind: p.kind, day: p.day });
  for (const r of club.regulars) if (rand(g) < E.regularsCome) { r.visits++; warm(r, 0.5); }
  let text = `${k.name}: ${people} people came`, earned = 0;
  if (p.kind === 'cup') {
    const won = rand(g) < 0.5 && club.regulars.length ? pick(g, club.regulars) : undefined;
    earned = people * p.fee;
    g.cash += earned; s.today.sales += earned;
    credit(g, earned);
    giveAway(g, s, prizes(people));
    if (won) warm(won, 1);
    text += `, and ${won?.name ?? stranger(g)} won`;
  }
  for (let i = 0; i < people; i++) customer(g, s, E.keen);
  if (p.kind === 'trade') for (let i = Math.round(people * E.bring); i > 0; i--) oneCard(g, s.counter, E.tradeSellers);
  for (let i = Math.round(people * k.meets * between(g, 0.5, 1.5)); i > 0; i--) meet(g, club);
  // People look into the display case while they are there.
  for (const x of [...s.counter.cards].sort(() => rand(g) - 0.5).slice(0, Math.round(people * k.browse))) {
    const price = casePrice(g, x);
    if (price < C.singles.big && price <= worth(g, x) * between(g, 1, 1.35) && !s.asks.some(a => a.item === x.id)) { s.today.buyers++; sellSingle(g, x, price); }
  }
  note(g, 'event', text, earned);
}

const isObject = (o: unknown): o is Record<string, any> => typeof o === 'object' && o !== null && !Array.isArray(o);
const whole = (o: unknown): o is number => Number.isInteger(o) && (o as number) >= 0;
export function readClub(x: unknown): Club {
  const c = newClub(), list = (o: unknown): unknown[] => (Array.isArray(o) ? o : []), kind = (k: unknown) => EVENT_KINDS.includes(k as EventKind);
  if (!isObject(x)) return c;
  c.plans = list(x.plans).filter((p): p is Plan => isObject(p) && kind(p.kind) && [p.day, p.made, p.fee].every(whole));
  c.held = list(x.held).filter((p): p is Club['held'][number] => isObject(p) && kind(p.kind) && whole(p.day));
  for (const r of list(x.regulars)) {
    if (!isObject(r) || !whole(r.id) || typeof r.name !== 'string' || !whole(r.visits) || typeof r.hearts !== 'number' || !isObject(r.taste)) continue;
    const t = r.taste;
    if (!(SETS.some(s => s.id === t.set) || typeof t.type === 'string' || t.holo === true)) continue;
    const { wish, ...rest } = r;
    c.regulars.push({ ...rest, ...(isObject(wish) && BY_ID.has(wish.product) && whole(wish.cents) && whole(wish.ends) && { wish }) } as Regular);
  }
  return c;
}
export const readCup = (x: unknown): Cup | undefined => isObject(x) && typeof x.name === 'string' && LOVED.includes(x.type) && whole(x.day) ? { name: x.name, type: x.type, day: x.day } : undefined;
