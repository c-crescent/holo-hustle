/** Shows whether following the news pays, for a player without a shop. Usage: npm run news [-- games [first game]] */
import { BY_ID } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { buy, buyPacks, guidePrice, myListings, netWorth, newGame, openPack, reprice, sell, sellBulk, slots, slotsUsed, spares, step } from '../src/engine/game';
import { current, isAbout } from '../src/engine/news';

const GAMES = Number(process.argv[2] ?? 24), FIRST = Number(process.argv[3] ?? 1), WEEKS = 52, { from, days } = CONFIG.news;
const isPack = (p: string) => BY_ID.get(p)!.rarity === 'pack';

/** Opens every pack from the local game shop. One who follows the news also buys the cards of good stories about a Pokémon, and holds them. */
function run(seed: number, follows: boolean) {
  const g = newGame(seed), hold = new Map<number, number>(), at = [0, 0, 0, 0];
  g.cash = 100_000; g.wonAt = 0; g.sold = 80_000;
  const start = netWorth(g);
  let stories = 0, last = 0;
  for (let h = 0; h < WEEKS * 168; h++) {
    step(g);
    if (g.hour % 24 === 12) at[current(g).length + (g.cup ? 1 : 0)]++;
    if (g.news?.[0] && g.news[0].id !== last) { stories++; last = g.news[0].id; }
    if (g.hour % 48 !== 12) continue;
    const day = Math.floor(g.hour / 24);
    for (const set in g.store) buyPacks(g, set, Math.min(Math.floor(g.cash / guidePrice(g, `${set}-pack`)), g.store[set]));
    for (const x of [...g.items]) if (isPack(x.product) && x.arrives <= g.hour) openPack(g, x.id);
    sellBulk(g, spares(g).filter(x => !hold.has(x.id)).map(x => x.id));
    for (const s of follows ? current(g) : []) {
      if (s.about !== 'pokemon' || !s.up || day - s.day > 2) continue;
      for (const l of [...g.listings]) {
        if (l.item || !isAbout(s, BY_ID.get(l.product)!) || l.cents < 200 || l.cents > g.cash / 4 || l.cents > guidePrice(g, l.product) * 1.12) continue;
        if (buy(g, l.id) === null) hold.set(g.items.at(-1)!.id, s.day + days[0] + 3);
      }
    }
    for (const x of [...g.items].sort((a, b) => guidePrice(g, b.product) - guidePrice(g, a.product)))
      if (x.arrives <= g.hour && slotsUsed(g) < slots(g) && !(hold.get(x.id)! > day)) sell(g, x.id, Math.round(guidePrice(g, x.product) * (hold.has(x.id) ? 1.1 : 1.02)));
    for (const l of myListings(g)) if (g.hour - l.listed > 168) reprice(g, l.id, Math.round(guidePrice(g, l.product) * 0.92));
  }
  return { week: (netWorth(g) - start) / WEEKS / 100, stories: stories / 12, at, buys: hold.size / WEEKS };
}

for (const [name, on, follows] of [['no news', false, false], ['ignores the news', true, false], ['follows the news', true, true]] as const) {
  CONFIG.news.from = on ? from : Infinity;
  const all = Array.from({ length: GAMES }, (_, i) => run((i + FIRST) * 104729, follows));
  const avg = (f: (x: typeof all[0]) => number) => all.reduce((n, x) => n + f(x), 0) / GAMES, weeks = all.map(x => x.week).sort((a, b) => a - b);
  const share = [0, 1, 2, 3].map(i => `${((avg(x => x.at[i]) / WEEKS / 7) * 100).toFixed(0)}%`).join(' ');
  console.log(`${name.padEnd(17)} $${avg(x => x.week).toFixed(0)} a week (${weeks[1].toFixed(0)} to ${weeks.at(-2)!.toFixed(0)}), ${avg(x => x.buys).toFixed(1)} news buys a week, ${avg(x => x.stories).toFixed(1)} stories a month, days with 0, 1, 2 or 3 stories and tournaments: ${share}`);
}
