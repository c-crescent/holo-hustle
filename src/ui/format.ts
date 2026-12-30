import type { CardSet } from '../engine/catalog';
import { PACKS } from '../engine/game';

export const money = (cents: number) =>
  (cents < 0 ? '−$' : '$') + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The game has no dates. It counts days from Day 1, and 52 weeks make a year.
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], DAYS = 7, WEEKS = 52;
const dayAt = (hour: number) => Math.floor(hour / 24);
/** The day of the game, which never starts over: "Day 400". */
export const day = (hour: number) => `Day ${dayAt(hour) + 1}`;
/** The week of the year and the year: "Week 6, Year 2". */
export const weekAndYear = (hour: number) => { const week = Math.floor(dayAt(hour) / DAYS); return `Week ${week % WEEKS + 1}, Year ${Math.floor(week / WEEKS) + 1}`; };
export const weekday = (hour: number) => WEEKDAYS[((dayAt(hour) % DAYS) + DAYS) % DAYS];
export const clock = (hour: number) => `${hour % 12 || 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;

/** What the next sets do: "Jungle comes back", or both when a new one comes out on the same day. */
export function comes(sets: CardSet[], at: number): string {
  const say = (list: CardSet[], verb: string) => list.length ? [`${list.map(s => s.name).join(' and ')} ${list.length > 1 ? 'come' : 'comes'} ${verb}`] : [];
  return [...say(sets.filter(s => s.from === at), 'out'), ...say(sets.filter(s => s.from < at), 'back')].join(', and ');
}

export function inDays(hours: number): string {
  const d = Math.max(1, Math.round(hours / 24));
  return d === 1 ? '1 day' : `${d} days`;
}
/** Time left, down to the hour. */
export const timeLeft = (hours: number) => hours >= 24 ? inDays(hours) : hours <= 1 ? 'less than an hour' : `${hours} hours`;
export const ago = (hours: number) => (hours < 24 ? 'today' : `${inDays(hours)} ago`);
/** The same, in weeks once it is long ago. */
export const longAgo = (hours: number) => hours < 24 * 14 ? ago(hours) : `${Math.round(hours / 168)} weeks ago`;

/** Reads what someone typed in a price box. Returns cents, or null if it isn't a price. */
export function parseMoney(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, '');
  return /^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}
export const RARITY = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', holo: 'Holo rare', shining: 'Shining', double: 'Double rare', illustration: 'Illustration rare', ultra: 'Ultra rare', secret: 'Secret rare', pack: 'Sealed pack' };
/** What a pack of a set holds, in words. */
export function inside(set: string): string {
  const { common, uncommon, holo, last } = PACKS[set], better = last.filter(([r]) => r !== 'rare'), one = (chance: number) => `1 pack in ${Math.max(2, Math.round(1 / chance))}`;
  const all = better.reduce((sum, [, chance]) => sum + chance, 0), [top, chance] = better[0], what = better.length > 1 ? 'a holo or better' : 'a holo';
  return `${common + uncommon + holo + 1} cards: ${common} common, ${holo ? `${holo} holo` : `${uncommon} uncommon`} and 1 rare. ${all > 0.99 ? `The last one is always ${what}` : `About ${one(all)} has ${what}`}${better.length > 1 ? `, and about ${one(chance)} has a ${RARITY[top].toLowerCase()} card` : ''}.`;
}

export const packCount = (n: number, kind = '') => `${n} ${kind}pack${n === 1 ? '' : 's'}`;
