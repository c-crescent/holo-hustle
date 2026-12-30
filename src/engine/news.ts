// News about cards, invented like the prices. A story moves the prices of some cards for a while, then they come back.
import { BY_ID, isHolo, LOVED, out, PRODUCTS, SETS, type Product } from './catalog';
import { CONFIG as C } from './config';
import { hourOf, note, type Game } from './game';
import { pick, rand } from './rng';

const N = C.news;
type About = keyof typeof N.kinds;
const KINDS = Object.keys(N.kinds) as About[];
/** What a story is about: a Pokémon, a set's id, a type, or everything. */
export interface Topic { about: About; key: string }
export interface Story extends Topic {
  id: number;
  /** The day it came out. */
  day: number;
  up: boolean;
  /** Which of the headlines it has. */
  line: number;
  rumour: boolean;
  /** Whether a rumour is true. The player finds out on the day it shows. */
  true: boolean;
}

/** The Pokémon on a card, whoever owns it and whatever form it is in. */
const species = new Map(PRODUCTS.filter(p => p.rarity !== 'pack' && p.type !== 'Trainer' && p.type !== 'Energy')
  .map(p => [p.id, p.name.replace(/^(Dark|Light|Shining|Radiant|Hisuian|Galarian|Alolan|Paldean|Origin Forme|Single Strike|Rapid Strike|Mega|M|.+['’]s) /, '').replace(/( [XY])? ex$| (V|VMAX|VSTAR|EX|GX|BREAK|LEGEND|\[.\])$| ?[♀♂]$/, '')]));
export const isAbout = (t: Topic, p: Product): boolean =>
  t.about === 'all' || (t.about === 'set' ? p.set === t.key : t.about === 'type' ? p.type === t.key : species.get(p.id) === t.key);

const dayOf = (g: Game) => Math.floor(g.hour / 24);
/** The day it shows whether a rumour is true. */
const shows = (s: Story) => s.day + N.shows;
export const ends = (s: Story) => s.day + (s.true ? N.days[2] : 2 * N.shows);
/** Still moving prices, so another story may have to wait. */
export const current = (g: Game) => (g.news ?? []).filter(s => dayOf(g) <= ends(s));
/** What the player can know about a story now. */
export function stage(g: Game, s: Story): 'rumour' | 'false' | 'moving' | 'steady' | 'fading' | 'over' {
  const day = dayOf(g), age = day - s.day;
  if (s.rumour && day < shows(s)) return 'rumour';
  if (!s.true) return 'false';
  return age < N.days[0] ? 'moving' : age < N.days[1] ? 'steady' : day <= ends(s) ? 'fading' : 'over';
}

/** How much of a story is in the prices so many days after it. One that isn't true gets halfway. */
function share(s: Story, age: number): number {
  const [full, until, over] = N.days;
  if (age <= 0) return 0;
  if (!s.true) return Math.max(0, Math.min(age, 2 * N.shows - age) / (2 * N.shows));
  return Math.min(1, age / full, Math.max(0, (over - age) / (over - until)));
}
/** What each story does to its prices tonight. Part of every move is gone a day later, so this makes up for that. */
export function newsPulls(g: Game): [Story, number][] {
  return (g.news ?? []).flatMap((s): [Story, number][] => {
    const age = dayOf(g) - s.day, change = share(s, age) - C.moveMemory * share(s, age - 1);
    return change ? [[s, Math.log(1 + N.kinds[s.about].size) * (s.up ? 1 : -1) * change]] : [];
  });
}
export const newsPull = (pulls: [Story, number][], p: Product) => pulls.reduce((sum, [s, push]) => sum + (isAbout(s, p) ? push : 0), 0);

/** Rares and holos that more people than usual list this morning, because they are in the news. */
export const inDemand = (g: Game): string[] => (g.news ?? []).filter(s => dayOf(g) - s.day < N.days[0] && (s.true || dayOf(g) < shows(s))).flatMap(s => {
  const cards = out(g).products.filter(p => (p.rarity === 'rare' || isHolo(p.rarity)) && isAbout(s, p));
  return cards.length ? Array.from({ length: N.listings }, () => pick(g, cards).id) : [];
});
/** How many times as likely a customer is to ask for this set. */
export function wanted(g: Game, set: string): number {
  const s = current(g).find(x => x.about === 'set' && x.key === set && (x.true || dayOf(g) < shows(x)));
  return s ? (s.up ? N.customers : 1 / N.customers) : 1;
}

/** News comes in the morning, but never while enough is going on already. A big tournament counts too. */
export function runNews(g: Game): void {
  if (hourOf(g.hour) !== N.hour) return;
  const day = dayOf(g);
  for (const s of g.news ?? []) if (s.rumour && day === shows(s)) note(g, 'news', `${s.true ? 'It was true' : 'It wasn’t true'}: ${headline(s)}`, 0);
  if (day < N.from || busy(g) || rand(g) >= 1 / N.every) return;
  const story = write(g, day);
  g.news = [story, ...g.news ?? []].slice(0, N.kept);
  note(g, 'news', `${story.rumour ? 'Rumour' : 'News'}: ${headline(story)}`, 0);
}
export const busy = (g: Game) => current(g).length + (g.cup ? 1 : 0) >= N.most;

function write(g: Game, day: number): Story {
  const o = out(g);
  let about: About, key: string;
  do {
    let r = rand(g);
    about = KINDS.find(k => (r -= N.kinds[k].share) < 0) ?? 'set';
    key = about === 'pokemon' ? species.get(pick(g, o.products.filter(p => (p.rarity === 'rare' || isHolo(p.rarity)) && species.has(p.id))).id)!
      : about === 'set' ? pick(g, o.sets).id : about === 'type' ? pick(g, LOVED) : '';
  } while (current(g).some(s => s.about === about && s.key === key) || (about === 'type' && g.cup?.type === key));
  const up = rand(g) < 0.5, rumour = rand(g) < N.rumours;
  return { id: g.nextId++, about, key, day, up, line: Math.floor(rand(g) * LINES[about][up ? 0 : 1].length), rumour, true: !rumour || rand(g) < N.trueRumours };
}

/** Headlines for good and bad news. The name goes where the * is. */
const LINES: Record<About, [up: string[], down: string[]]> = {
  pokemon: [
    ['Everyone wants * after Saturday’s cartoon', 'A fan club is buying every * card it can find', '* is on the cover of a card magazine', 'Kids trade two holos for one *'],
    ['Fewer people collect * this month', 'A big collector is selling all their * cards', '* dropped out of the fans’ top ten', 'Boxes full of * cards turned up at a fair'],
  ],
  set: [
    ['Collectors rediscover *', 'A magazine calls * the best-looking set of all', 'People line up to complete *'],
    ['Collectors are tired of *', 'A warehouse full of * packs was found', 'A magazine calls * the dullest set of all'],
  ],
  type: [
    ['* decks keep winning', 'A * deck won three league nights in a row', 'A new way to play * decks surprises everyone'],
    ['* decks keep losing', 'Everybody knows how to beat * decks now', 'League players put their * decks away'],
  ],
  all: [
    ['Card shows are packed this month', 'A TV report calls trading cards the hobby of the year'],
    ['Schools ban trading cards at recess', 'Many collectors are saving their money this month'],
  ],
};
export const topicName = (t: Topic) => t.about === 'set' ? SETS.find(s => s.id === t.key)!.name : t.key;
export const headline = (s: Story) => LINES[s.about][s.up ? 0 : 1][s.line].replace('*', topicName(s));

/** A topic from a save or a filter. Null if the game doesn't know it. */
export function readTopic(about: unknown, key: unknown): Topic | null {
  if (!KINDS.includes(about as About) || typeof key !== 'string') return null;
  const t = { about: about as About, key };
  return (t.about === 'all' ? key === '' : [...BY_ID.values()].some(p => isAbout(t, p))) ? t : null;
}
export function readNews(x: unknown): Story[] {
  return (Array.isArray(x) ? x : []).flatMap((s): Story[] => {
    const t = readTopic(s?.about, s?.key), up = s?.up === true;
    if (!t || !Number.isInteger(s.id) || !Number.isInteger(s.day)) return [];
    return [{ ...t, id: s.id, day: s.day, up, line: LINES[t.about][up ? 0 : 1][s.line] ? s.line : 0, rumour: s.rumour === true, true: s.true !== false }];
  }).slice(0, N.kept);
}
