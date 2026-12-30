// Milestones and set completion.
import { isExtra, out, PRODUCTS, SETS } from './catalog';
import { CONFIG as C } from './config';
import { guidePrice, netWorth, note, type Game } from './game';
import { lastDays, profit, total } from './shop';

// Shining cards and everything above a double rare are extras, as their numbers past the end of the set say (65 of 64).
const inSet = Object.fromEntries(SETS.map(s => [s.id, PRODUCTS.filter(p => p.set === s.id && p.rarity !== 'pack' && !isExtra(p.rarity))]));
export const cardsIn = (set: string) => inSet[set];
export const extrasIn = (set: string) => PRODUCTS.filter(p => p.set === set && isExtra(p.rarity));

/** Every card the player has at home right now. */
export const owned = (g: Game) => new Set(g.items.filter(x => !x.exposed && x.copy === undefined && (x.arrives <= g.hour || x.grading)).map(x => x.product));
export function setProgress(g: Game, set: string, have = owned(g)) {
  const missing = inSet[set].filter(p => !have.has(p.id));
  return { all: inSet[set].length, have: inSet[set].length - missing.length, missing, cost: missing.reduce((sum, p) => sum + guidePrice(g, p.id), 0) };
}
const complete = (g: Game) => { const have = owned(g); return SETS.filter(s => inSet[s.id].every(p => have.has(p.id))).length; };

export interface Goal {
  id: string; title: string;
  /** Booster packs given when it is reached. */
  packs: number;
  /** How far along the player is, as [now, target]. */
  at: (g: Game) => [number, number];
  /** The amounts are money. */
  money?: true;
}
const once = (yes: boolean): [number, number] => [yes ? 1 : 0, 1];
export const GOALS: Goal[] = [
  { id: 'sale', title: 'Sell something', packs: 1, at: g => once(g.sold > 0) },
  { id: 'holo', title: 'Pull a holo from a pack', packs: 1, at: g => once(g.holosPulled > 0) },
  { id: 'auction', title: 'Win an auction', packs: 1, at: g => once(g.log.some(e => e.kind === 'won')) },
  { id: 'thousand', title: 'Reach $1,000 in cash and cards', packs: 3, at: g => [g.wonAt !== null ? C.goal : Math.min(C.goal, netWorth(g)), C.goal], money: true },
  { id: 'ten', title: 'Own a card graded 10', packs: 2, at: g => once(g.items.some(x => x.grade === 10)) },
  { id: 'shop', title: 'Open your own shop', packs: 2, at: g => once(!!g.shop) },
  { id: 'week', title: 'Make $100 profit in the shop in 7 days', packs: 3, at: g => [g.shop ? Math.max(0, profit(total(lastDays(g.shop, 7)))) : 0, 10_000], money: true },
  { id: 'packs', title: 'Open 200 packs', packs: 3, at: g => [g.packsOpened, 200] },
  { id: 'set', title: 'Complete a set', packs: 10, at: g => [Math.min(1, complete(g)), 1] },
  { id: 'dealer', title: 'Become a Top dealer', packs: 5, at: g => [Math.min(g.sold, C.reputation[4].sold), C.reputation[4].sold], money: true },
  { id: 'sets', title: 'Complete three sets at once', packs: 15, at: g => [Math.min(3, complete(g)), 3] },
  { id: 'fortune', title: `Reach ${`$${(C.fortune / 100).toLocaleString('en-US')}`} in all`, packs: 0, at: g => [Math.max(0, netWorth(g)), C.fortune], money: true },
];

/** Notes every milestone that was just reached, and hands out its packs. */
export function checkGoals(g: Game): void {
  for (const goal of GOALS) {
    if (g.goals[goal.id] !== undefined) continue;
    const [now, target] = goal.at(g);
    if (now < target) continue;
    g.goals[goal.id] = g.hour;
    // They go in front, because the screen looks for something just bought at the end.
    for (let i = 0; i < goal.packs; i++) g.items.unshift({ id: g.nextId++, product: `${out(g).stocked[i % out(g).stocked.length].id}-pack`, condition: 1, cost: 0, arrives: g.hour });
    note(g, 'milestone', `Milestone: ${goal.title}${goal.packs ? `. You get ${goal.packs === 1 ? 'a booster pack' : `${goal.packs} booster packs`}` : ''}`, 0);
  }
}
