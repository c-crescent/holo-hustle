import { CONFIG } from '../engine/config';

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
export const RARITY = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', holo: 'Holo rare', shining: 'Shining', pack: 'Sealed pack' };
