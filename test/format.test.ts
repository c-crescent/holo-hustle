import { expect, it } from 'vitest';
import { SETS } from '../src/engine/catalog';
import { clock, comes, day, longAgo, weekAndYear, weekday } from '../src/ui/format';

it('counts days, weeks and years from the start, without any date', () => {
  const at = (d: number) => [weekday(d * 24), day(d * 24), weekAndYear(d * 24)];
  expect(at(0)).toEqual(['Mon', 'Day 1', 'Week 1, Year 1']);
  expect(at(6)).toEqual(['Sun', 'Day 7', 'Week 1, Year 1']);
  expect(at(7)).toEqual(['Mon', 'Day 8', 'Week 2, Year 1']);
  expect(at(363)).toEqual(['Sun', 'Day 364', 'Week 52, Year 1']);
  expect(at(364)).toEqual(['Mon', 'Day 365', 'Week 1, Year 2']);
  expect([0, 9, 12, 23, 24, 37].map(clock)).toEqual(['12 AM', '9 AM', '12 PM', '11 PM', '12 AM', '1 PM']);
  expect([3, 72, 24 * 180].map(longAgo)).toEqual(['today', '3 days ago', '26 weeks ago']);
});

it('says whether sets come out or come back', () => {
  const [a, b] = SETS;
  expect(comes([a], a.from)).toBe('Base Set comes out');
  expect(comes([a, b], 1e6)).toBe('Base Set and Brilliant Stars come back');
  expect(comes([a, { ...b, from: 1e6 }], 1e6)).toBe('Brilliant Stars comes out, and Base Set comes back');
});
