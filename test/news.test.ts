import { describe, expect, it } from 'vitest';
import { BY_ID, out } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { newGame, step, truePrice, type Game } from '../src/engine/game';
import { busy, current, ends, headline, inDemand, isAbout, newsPull, newsPulls, readTopic, stage, wanted, type Story, type Topic } from '../src/engine/news';
import { restore, serialize } from '../src/engine/save';

const N = CONFIG.news;
const story = (g: Game, topic: Topic, more: Partial<Story> = {}): Story => {
  const s: Story = { id: g.nextId++, day: Math.floor(g.hour / 24), up: true, line: 0, rumour: false, true: true, ...topic, ...more };
  g.news = [s, ...g.news ?? []];
  return s;
};
const product = (name: string) => [...BY_ID.values()].find(p => p.name === name)!;
/** How far a story has moved a card's price after each day, with nothing else going on. */
function moves(topic: Topic, card: string, more: Partial<Story> = {}): number[] {
  const g = newGame(3), p = product(card), days: number[] = [];
  g.hour = 24 * 10;
  story(g, topic, more);
  let move = 0;
  for (let day = 0; day < 20; day++) {
    g.hour += 24;
    move = move * CONFIG.moveMemory + newsPull(newsPulls(g), p);
    days.push(Math.exp(move) - 1);
  }
  return days;
}

describe('a story', () => {
  it('moves prices for days, holds them, and is gone after two weeks', () => {
    const up = moves({ about: 'pokemon', key: 'Gengar' }, 'Gengar'), size = N.kinds.pokemon.size;
    expect(up[0]).toBeGreaterThan(0);
    expect(up[0]).toBeLessThan(size / 2);
    expect(up[N.days[0] - 1]).toBeCloseTo(size);
    expect(up[N.days[1] - 1]).toBeCloseTo(size);
    expect(up[N.days[2] - 1]).toBeCloseTo(0);
    expect(up.at(-1)).toBeCloseTo(0);
  });

  it('goes as far down as up, so prices stay level', () => {
    const up = moves({ about: 'set', key: 'base1' }, 'Charizard'), down = moves({ about: 'set', key: 'base1' }, 'Charizard', { up: false });
    up.forEach((x, i) => expect((1 + x) * (1 + down[i])).toBeCloseTo(1));
  });

  it('gets halfway and turns back when it isn’t true', () => {
    const all = moves({ about: 'pokemon', key: 'Gengar' }, 'Gengar', { rumour: true, true: false });
    expect(Math.log(1 + Math.max(...all))).toBeCloseTo(Math.log(1 + N.kinds.pokemon.size) / 2);
    expect(all[2 * N.shows - 1]).toBeCloseTo(0);
  });

  it('is about every card of a Pokémon, but not of one with a similar name', () => {
    const mew = { about: 'pokemon', key: 'Mew' } as const;
    expect(isAbout(mew, product('Mewtwo'))).toBe(false);
    for (const name of ['Dark Gengar', 'Sabrina\'s Gengar', 'Gengar']) expect(isAbout({ about: 'pokemon', key: 'Gengar' }, product(name))).toBe(true);
    expect(isAbout({ about: 'set', key: 'base1' }, BY_ID.get('base1-pack')!)).toBe(true);
  });

  it('keeps a rumour open until it shows', () => {
    const g = newGame(3);
    const s = story(g, { about: 'all', key: '' }, { rumour: true, true: false });
    expect(stage(g, s)).toBe('rumour');
    g.hour += 24 * N.shows;
    expect(stage(g, s)).toBe('false');
    expect(wanted(g, 'base1')).toBe(1);
  });
});

it('brings more listings of its cards, and more customers for a set', () => {
  const g = newGame(3);
  story(g, { about: 'set', key: 'base2' });
  expect(inDemand(g)).toHaveLength(N.listings);
  for (const id of inDemand(g)) expect(BY_ID.get(id)!.set).toBe('base2');
  expect(wanted(g, 'base2')).toBe(N.customers);
  expect(wanted(g, 'base1')).toBe(1);
  g.news![0].up = false;
  expect(wanted(g, 'base2')).toBe(1 / N.customers);
});

it('never has more than two stories and tournaments at once, over a year', () => {
  let stories = 0;
  for (const seed of [1, 2, 3]) {
    const g = newGame(seed), ids = new Set<number>();
    for (let h = 0; h < 24 * 365; h++) {
      step(g);
      expect(current(g).length + (g.cup ? 1 : 0)).toBeLessThanOrEqual(N.most);
      for (const s of g.news ?? []) if (!ids.has(s.id)) { ids.add(s.id); expect(headline(s)).not.toContain('*'); expect(out(g).products.some(p => isAbout(s, p))).toBe(true); }
    }
    stories += ids.size;
    expect(g.news!.length).toBeLessThanOrEqual(N.kept);
    expect(restore(serialize(g))!.news).toEqual(g.news);
  }
  expect(stories / 36).toBeGreaterThan(1.8);
  expect(stories / 36).toBeLessThan(3.2);
}, 20_000);

it('waits while two are going on', () => {
  const g = newGame(3);
  story(g, { about: 'set', key: 'base1' });
  expect(busy(g)).toBe(false);
  const s = story(g, { about: 'set', key: 'base2' });
  expect(busy(g)).toBe(true);
  g.hour = (ends(s) + 1) * 24;
  expect(busy(g)).toBe(false);
});

it('reads older saves, and drops stories it can’t use', () => {
  const g = newGame(3), s = story(g, { about: 'pokemon', key: 'Gengar' });
  const save = JSON.parse(serialize(g));
  save.news.push(null, 'x', { ...s, key: 'Nobody' }, { ...s, about: 'weather' }, { ...s, day: 'today' });
  expect(restore(JSON.stringify(save))!.news).toEqual([s]);
  delete save.news;
  const old = restore(JSON.stringify(save))!;
  expect(old.news).toBeUndefined();
  for (let h = 0; h < 48; h++) step(old);
  expect(truePrice(old.markets['base1-4'])).toBeGreaterThan(0);
  expect(readTopic('', '')).toBeNull();
  expect(readTopic('set', 'nope')).toBeNull();
});
