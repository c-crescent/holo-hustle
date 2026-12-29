// Condition, inspection and grading. Every card has a hidden condition from 0 to 1. The player sees
// clues about it, and a grading company turns it into a grade from 1 to 10 that changes its value.
import { BY_ID } from './catalog';
import { CONFIG as C } from './config';
import { expose, FAKE } from './fakes';
import { guidePrice, level, note, type Game, type Item, type Refusal } from './game';
import { between, rand } from './rng';

/** A card as far as its value goes. */
export interface Priced { product: string; grade?: number; /** The company that graded it, if it isn't the first one. */ by?: string; /** Known to be a fake. */ exposed?: true }

export type Company = (typeof C.grading.companies)[number];
export const companyOf = (x: { by?: string }): Company => C.grading.companies.find(c => c.id === x.by) ?? C.grading.companies[0];

/** How much a grade changes what a card is worth. Cards without a grade count as 1. */
export function factor(x: Priced): number {
  if (!x.grade) return 1;
  const value = C.grading.value[x.grade - 1];
  // A top grade means less on a plain card than on a holo, and less from a company few people trust.
  return value > 1 ? 1 + (value - 1) * C.grading.premium[BY_ID.get(x.product)!.rarity] * companyOf(x).trust : value;
}
/** What the public guide says this card is worth, with its grade if it has one. */
export const worth = (g: Game, x: Priced) => x.exposed ? 0 : x.grade ? Math.max(1, Math.round(guidePrice(g, x.product) * factor(x))) : guidePrice(g, x.product);

/** The grade a condition earns. Some companies are stricter than others. */
export const gradeOf = (condition: number, by?: Company) => 1 + C.grading.steps.filter(least => condition + (by?.shift ?? 0) >= least).length;

export interface Look {
  /** The lowest and highest grade it could get. The real one is always in between. */
  from: number; to: number;
  /** How good each area looks, from 1 to 5, or null if the photos don't show it. */
  areas: { name: string; score: number | null; says: string }[];
}
const AREAS: [name: string, inPhotos: boolean, says: string[]][] = [
  ['Corners', true, ['Bent', 'Rounded', 'Soft', 'Nearly sharp', 'Sharp']],
  ['Edges', false, ['Chipped', 'Worn', 'Some whitening', 'Nearly clean', 'Clean']],
  ['Surface', false, ['Creased', 'Scratched', 'Light scratches', 'Nearly flawless', 'Flawless']],
  ['Centering', true, ['Far off', 'Off', 'A little off', 'Nearly even', 'Even']],
];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * What the player can tell by looking, in hand or from a seller's photos. It follows from the
 * condition alone, so looking twice shows the same thing and nothing needs saving.
 */
export function look(condition: number, photos: boolean, by?: Company): Look {
  const s = { rng: Math.floor(condition * 2 ** 31) }, hand = between(s, -1, 1), photo = between(s, -1, 1);
  const error = photos ? C.grading.photoError : C.grading.handError, seen = condition + (photos ? photo : hand) * error;
  return {
    from: gradeOf(seen - error, by), to: gradeOf(seen + error, by),
    areas: AREAS.map(([name, inPhotos, says]) => {
      const score = Math.round(clamp(1 + 4 * (seen + between(s, -0.1, 0.1)), 1, 5));
      return photos && !inPhotos ? { name, score: null, says: 'Can’t tell from photos' } : { name, score, says: says[score - 1] };
    }),
  };
}

export const canGrade = (g: Game) => level(g) >= C.grading.level;
export const canRush = (g: Game) => level(g) >= C.grading.fastLevel;

/** Sends a card to the grading company. It is out of the player's hands until it comes back. */
export function sendToGrade(g: Game, itemId: number, company = C.grading.companies[0].id, fast = false): Refusal {
  const item = g.items.find(x => x.id === itemId), p = item && BY_ID.get(item.product)!;
  if (!item || !p) return 'You don’t have that any more.';
  if (!canGrade(g)) return `Grading opens at reputation level ${C.grading.level + 1}.`;
  if (p.rarity === 'pack') return 'Only cards can be graded.';
  if (item.arrives > g.hour) return 'It hasn’t arrived yet.';
  if (item.grade) return 'It already has a grade.';
  if (item.exposed) return FAKE;
  if (item.copy !== undefined) return 'Every grading company would spot that copy.';
  if (fast && !canRush(g)) return `Faster grading opens at reputation level ${C.grading.fastLevel + 1}.`;
  const by = companyOf({ by: company }), { fee, days } = fast ? by.fast : by;
  if (fee > g.cash) return 'You don’t have enough cash.';
  g.cash -= fee;
  item.cost += fee;
  item.arrives = g.hour + 24 * days;
  if (by !== C.grading.companies[0]) item.by = by.id;
  item.grading = true;
  g.offers = g.offers.filter(o => o.item !== item.id);
  note(g, 'grading', `Sent ${p.name} to ${by.name}`, -fee);
  return null;
}

/** A graded card comes home, unless the company saw that it is a fake. */
export function returnGraded(g: Game, item: Item): void {
  const by = companyOf(item);
  if (item.fake && rand(g) < by.catches) {
    delete item.by;
    return expose(g, item, `${by.name} found that ${BY_ID.get(item.product)!.name} is a fake`);
  }
  item.grade = gradeOf(item.condition, by);
  delete item.grading;
  note(g, 'graded', `${BY_ID.get(item.product)!.name} came back as a grade ${item.grade}`, 0);
}
