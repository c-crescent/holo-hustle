import { expect, it } from 'vitest';
import data from '../src/data/cards.json';
import { SETS } from '../src/engine/catalog';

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
  expect(count('common')).toBeGreaterThanOrEqual(7);
  expect(count('uncommon')).toBeGreaterThanOrEqual(3);
  expect(count('rare')).toBeGreaterThanOrEqual(1);
  expect(count('holo')).toBeGreaterThanOrEqual(1);
  expect(Number.isNaN(Date.parse(s.released))).toBe(false);
  expect(s.color).toMatch(/^#[0-9a-f]{6}$/i);
  expect(data.cards.some(c => c.id === s.cover)).toBe(true);
});

it('lists the sets in the order they came out, with at least one from the start', () => {
  const dates = data.sets.map(s => Date.parse(s.released));
  expect(dates).toEqual([...dates].sort((a, b) => a - b));
  expect(SETS[0].from).toBe(-Infinity);
});
