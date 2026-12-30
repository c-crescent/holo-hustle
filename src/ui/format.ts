import { CONFIG } from '../engine/config';
import { PACKS } from '../engine/game';

export const money = (cents: number) =>
  (cents < 0 ? '−$' : '$') + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const date = (hour: number) => new Date(CONFIG.startDate + hour * 3_600_000);
export const day = (hour: number) =>
  date(hour).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
export const fullDay = (hour: number) =>
  date(hour).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const weekday = (hour: number) => date(hour).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' });
export const clock = (hour: number) => date(hour).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric' });

export function inDays(hours: number): string {
  const d = Math.max(1, Math.round(hours / 24));
  return d === 1 ? '1 day' : `${d} days`;
}
/** Time left, down to the hour. */
export const timeLeft = (hours: number) => hours >= 24 ? inDays(hours) : hours <= 1 ? 'less than an hour' : `${hours} hours`;
export const ago = (hours: number) => (hours < 24 ? 'today' : `${inDays(hours)} ago`);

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
