// Counterfeits. Strangers sometimes pass them on in auctions, trades and at the counter, never in packs
// or ordinary listings. They look a little off and often cost too little. A fake that is found out is worthless.
import { BY_ID } from './catalog';
import { CONFIG as C } from './config';
import { noticed, punish } from './copies';
import { guidePrice, level, note, type Game, type Item, type Refusal, KEPT } from './game';
import { rand } from './rng';

/** What stays with a card when it changes hands. */
export interface Traits {
  condition: number; grade?: number; by?: string;
  /** Hidden. Not set when the card is known to be real, otherwise whether it is a fake. */
  fake?: boolean;
  /** Set when the player ordered it, to the place of its quality in the config. */
  copy?: number;
}
export const traits = (x: Traits): Traits => ({
  condition: x.condition, ...(x.grade && { grade: x.grade }), ...(x.by && { by: x.by }), ...(x.fake !== undefined && { fake: x.fake }), ...(x.copy !== undefined && { copy: x.copy }),
});

/** Whether a stranger's card is a fake. Cheap ones aren't worth faking, and newcomers are left alone. */
export function doubt(g: Game, product: string): { fake?: boolean } {
  if (level(g) < C.fakes.level || BY_ID.get(product)!.rarity === 'pack' || guidePrice(g, product) < C.fakes.from) return {};
  return { fake: rand(g) < C.fakes.chance };
}

export interface Sign { says: string; /** Real cards never look like this. */ sure: boolean }
const CHECKS: [inPhotos: boolean, unsure: string, sure: string][] = [
  [true, 'The print looks a little soft', 'The print is blurry'],
  [true, 'The colours look a bit pale', 'The colours are wrong'],
  [false, 'It feels a little light', 'The card is too thin'],
  [false, 'The back looks a shade dark', 'The back is the wrong blue'],
];
/** What looks wrong with a card. Like its condition, this always comes out the same, and photos show less. */
export function signs(x: Traits, photos: boolean): Sign[] {
  if (x.fake === undefined || x.grade || x.copy !== undefined) return [];
  const s = { rng: Math.floor(x.condition * 2 ** 31) ^ 0x5bd1e995 }, F = C.fakes;
  const [sure, unsure] = !x.fake ? [0, F.odd] : photos ? F.photo : F.hand;
  return CHECKS.flatMap(([inPhotos, maybe, bad]) => {
    const r = rand(s);
    return (photos && !inPhotos) || r >= unsure ? [] : [{ says: r < sure ? bad : maybe, sure: r < sure }];
  });
}

/** From now on everyone can tell, so it can only be kept or thrown away. */
export function expose(g: Game, item: Item, says: string): void {
  item.exposed = true;
  delete item.grading;
  g.offers = g.offers.filter(o => o.item !== item.id);
  note(g, 'fake', says, 0);
}
/** A card reaches the player's hands, where most fakes give themselves away. */
export function receive(g: Game, item: Item): void {
  if (!item.exposed && signs(item, false).some(s => s.sure)) expose(g, item, `${BY_ID.get(item.product)!.name} is a fake. ${signs(item, false).find(s => s.sure)!.says}`);
}
/** A buyer looks closely, and won't pay for a fake. Only a grading company's label can fool them. */
export function sentBack(g: Game, item: Item): boolean {
  if (!noticed(g, item)) return false;
  g.items.push(item);
  expose(g, item, `The buyer saw that ${BY_ID.get(item.product)!.name} is a fake and sent it back`);
  punish(g, item);
  return true;
}
/** Why a trade is off, when one of the player's cards turns out to be a fake. */
export function caught(g: Game, items: Item[]): Refusal {
  const bad = items.filter(x => noticed(g, x));
  for (const x of bad) {
    // Off the marketplace and out of the case with it.
    g.listings = g.listings.filter(l => l.item !== x);
    if (g.shop) { g.shop.asks = g.shop.asks.filter(a => a.item !== x.id); g.shop.counter.cards = g.shop.counter.cards.filter(c => c !== x); }
    if (!g.items.includes(x)) g.items.push(x);
    expose(g, x, `They saw that ${BY_ID.get(x.product)!.name} is a fake`);
    punish(g, x);
  }
  return bad.length ? `Hold on, that ${BY_ID.get(bad[0].product)!.name} is a fake. No deal.` : null;
}
export const FAKE = 'It’s a fake, so nobody will take it.';

export function throwAway(g: Game, id: number): Refusal {
  const item = g.items.find(x => x.id === id);
  if (!item?.exposed && item?.copy === undefined) return 'Only fakes can be thrown away.';
  if (item.keep) return KEPT;
  g.items = g.items.filter(x => x !== item);
  return null;
}
