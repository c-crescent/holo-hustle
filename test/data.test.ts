import { expect, it } from 'vitest';
import data from '../src/data/cards.json';
import { isHolo, SETS } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { PACKS } from '../src/engine/game';

// Anyone who swaps the card sets can run this to see whether the game can use them.
it('has cards the game can use', () => {
  const ids = data.cards.map(c => c.id), types = data.types.map(t => t.name);
  expect(new Set(ids).size).toBe(ids.length);
  for (const c of data.cards) {
    expect(data.sets.some(s => s.id === c.set), `${c.id} belongs to a set`).toBe(true);
    expect(types, `${c.id} has a known type`).toContain(c.type);
    expect(Number.isInteger(c.cents) && c.cents > 0, `${c.id} has a price`).toBe(true);
  }
});

it.each(data.sets)('can open packs of $name', s => {
  const count = (r: string) => data.cards.filter(c => c.set === s.id && c.rarity === r).length;
  expect(count('common')).toBeGreaterThanOrEqual(PACKS[s.id].common);
  expect(count('uncommon')).toBeGreaterThanOrEqual(PACKS[s.id].uncommon);
  expect(count('holo')).toBeGreaterThanOrEqual(PACKS[s.id].holo);
  expect(PACKS[s.id].last.some(([r]) => isHolo(r)), 'has a holo or better').toBe(true);
  expect(PACKS[s.id].last.reduce((sum, [, chance]) => sum + chance, 0)).toBeCloseTo(1, 9);
  expect(CONFIG.lines).toHaveProperty(`${'line' in s ? s.line : 1999}`);
  expect(Number.isNaN(Date.parse(s.released))).toBe(false);
  expect(s.color).toMatch(/^#[0-9a-f]{6}$/i);
  expect(data.cards.some(c => c.id === s.cover)).toBe(true);
});

it('lists the sets in the order they came out, with at least one from the start', () => {
  for (const line of new Set(SETS.map(s => s.line))) {
    const years = SETS.filter(s => s.line === line).map(s => Date.parse(data.sets.find(o => o.id === s.id)!.released));
    expect(years).toEqual([...years].sort((a, b) => a - b));
  }
  expect(SETS[0].from).toBeLessThanOrEqual(0);
});
