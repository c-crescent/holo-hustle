// The crooked way: ordering a copy of a card and passing it off as real. It pays now and then, but every
// buyer who notices makes people more suspicious, and that costs reputation, then selling, then the game.
import { BY_ID } from './catalog';
import { CONFIG as C } from './config';
import { guidePrice, level, note, type Game, type Item, type Refusal } from './game';
import { rand } from './rng';

const K = C.copies;
/** What the player's crooked dealings have led to. Not set for honest players. */
export interface Shady {
  /** From 0 to 100. It fades slowly. */
  suspicion: number;
  /** Times the marketplace has stopped the player from selling, and the hour the latest one ends. */
  bans: number; until: number;
  /** Copies ordered in the week that started at this hour. */
  week: number; made: number;
  /** When the marketplace threw the player out for good. The game is over then. */
  over?: number;
}
const shady = (g: Game): Shady => (g.shady ??= { suspicion: 0, bans: 0, until: 0, week: 0, made: 0 });
export const canCopy = (g: Game) => level(g) >= K.level;
export const isOver = (g: Game) => g.shady?.over !== undefined;
export const banned = (g: Game) => !!g.shady && g.hour < g.shady.until;
export const BANNED = 'The marketplace has stopped you from selling for now.';

const weekOf = (g: Game) => Math.floor(g.hour / 168) * 168;
export const copiesLeft = (g: Game) => K.aWeek - (g.shady?.week === weekOf(g) ? g.shady.made : 0);
export const copyCost = (g: Game, product: string, quality: number) => { const q = K.qualities[quality]; return q.base + Math.round(guidePrice(g, product) * q.share); };
/** Cards that are worth copying. */
export const copyable = (g: Game, product: string) => !!g.markets[product] && BY_ID.get(product)!.rarity !== 'pack' && guidePrice(g, product) >= K.from;

export function orderCopy(g: Game, product: string, quality: number): Refusal {
  const q = K.qualities[quality];
  if (!canCopy(g)) return `Nobody offers you copies until the ${C.reputation[K.level].name} level.`;
  if (!q || !BY_ID.has(product) || !copyable(g, product)) return 'Choose a card worth copying.';
  if (copiesLeft(g) < 1) return 'They make no more for you this week.';
  const cost = copyCost(g, product, quality), s = shady(g);
  if (cost > g.cash) return 'You don’t have enough cash.';
  g.cash -= cost;
  if (s.week !== weekOf(g)) { s.week = weekOf(g); s.made = 0; }
  s.made++;
  g.items.push({ id: g.nextId++, product, condition: K.condition, cost, arrives: g.hour + 24 * q.days, fake: true, copy: quality });
  note(g, 'bought', `Paid for a copy of ${BY_ID.get(product)!.name}`, -cost);
  return null;
}

/** Whether the person across the table sees that a card is a fake. */
export const noticed = (g: Game, x: { fake?: boolean; copy?: number; grade?: number }) =>
  !!x.fake && !x.grade && (x.copy === undefined || rand(g) < K.qualities[x.copy].noticed);

/** Someone caught the player with a copy they had ordered. Passing on a fake by accident is forgiven. */
export function punish(g: Game, item: Item): void {
  if (item.copy === undefined || isOver(g)) return;
  const s = shady(g), value = guidePrice(g, item.product);
  g.sold = Math.max(0, g.sold - Math.round(g.sold * K.reputation) - value);
  note(g, 'shady', `Word gets around about your fake ${BY_ID.get(item.product)!.name}, and your reputation suffers`, 0);
  // While they are shut out already, nothing worse happens for the same reason.
  s.suspicion = Math.min(banned(g) ? K.banAt - 1 : 100, s.suspicion + K.suspicion[0] + K.suspicion[1] * (value / 1000));
  if (s.suspicion < K.banAt) return;
  s.bans++;
  // Whatever is up for sale comes back. A mark below 0 means it sold a moment ago, in this same hour.
  for (const x of [...g.listings.filter(l => l.listed >= 0), ...g.auctions.filter(a => a.ends >= 0)]) if (x.item && !g.items.includes(x.item)) g.items.push(x.item);
  for (const l of g.listings) if (l.item) l.listed = -1;
  g.listings = g.listings.filter(l => !l.item);
  for (const a of g.auctions) if (a.item) a.ends = -1;
  g.auctions = g.auctions.filter(a => !a.item);
  if (s.bans >= K.bans.length + 1) {
    s.over = g.hour;
    note(g, 'shady', 'The marketplace threw you out for good', 0);
    return;
  }
  const days = K.bans[s.bans - 1];
  s.until = g.hour + 24 * days;
  s.suspicion = K.afterBan;
  note(g, 'shady', `The marketplace stops you from selling for ${days} days`, 0);
}

/** One hour of people slowly forgetting. */
export function runShady(g: Game): void {
  const s = g.shady;
  if (s && g.hour % 24 === 0) s.suspicion = Math.max(0, s.suspicion - K.fades);
}
export function readShady(x: unknown): Shady | undefined {
  const s = x as Shady, whole = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
  if (typeof x !== 'object' || x === null || typeof s.suspicion !== 'number' || ![s.bans, s.until, s.week, s.made].every(whole)) return undefined;
  return { suspicion: Math.min(100, Math.max(0, s.suspicion)), bans: s.bans, until: s.until, week: s.week, made: s.made, ...(whole(s.over) && { over: s.over }) };
}
