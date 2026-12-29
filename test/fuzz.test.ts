import { expect, it } from 'vitest';
import { fuzz } from '../tools/fuzz';

// `npm run fuzz` plays many more of these.
it.each([1, 2, 3, 4, 5, 6])('survives a player who does anything at any time, game %i', seed => {
  expect(fuzz(seed, 60).problem).toBeUndefined();
});
