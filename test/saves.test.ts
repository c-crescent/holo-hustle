import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { netWorth, step } from '../src/engine/game';
import { restore, serialize } from '../src/engine/save';

// Each file is a real game played on an old version. A new version must never lose one.
const DIR = new URL('./saves/', import.meta.url);
it.each(readdirSync(DIR))('carries on with a game from %s', file => {
  const text = gunzipSync(readFileSync(new URL(file, DIR))).toString(), old = JSON.parse(text), g = restore(text)!;
  expect(g).not.toBeNull();
  expect([g.cash, g.hour, g.packsOpened]).toEqual([old.cash, old.hour, old.packsOpened ?? 0]);
  expect(g.items.map(x => x.product)).toEqual(old.items.map((x: any) => x.product));
  expect(g.listings.filter(l => l.item)).toHaveLength(old.listings.filter((l: any) => l.item).length);
  expect(!!g.shop).toBe(!!old.shop);
  expect(serialize(restore(serialize(g))!)).toBe(serialize(g));
  for (let h = 0; h < 24 * 30; h++) step(g);
  expect(Number.isInteger(netWorth(g))).toBe(true);
});
