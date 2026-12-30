import { expect, it } from 'vitest';
import { SETS } from '../src/engine/catalog';
import { fuzz } from '../tools/fuzz';

// `npm run fuzz` plays many more of these.
it.each([1, 2, 3, 4, 5, 6])('survives a player who does anything at any time, game %i', seed => {
  expect(fuzz(seed, 60).problem).toBeUndefined();
});

it('survives that while the first set comes back', () => {
  const back = (SETS[0].from + SETS[0].every) / 24, { game, problem } = fuzz(2, 60, back - 30);
  expect(problem).toBeUndefined();
  expect(game.hour).toBeGreaterThan(back * 24);
}, 60_000);
