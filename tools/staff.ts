// What each person on the staff brings in, on top of what a player who looks in every two days earns alone.
// Usage: npm run staff -- [boxes of each set a week] [starting cash in dollars] [weeks] [games]
import { BY_ID } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { buyPacks, guidePrice, myListings, netWorth, newGame, openPack, reprice, sell, sellBulk, spares, step, type Game } from '../src/engine/game';
import { GOALS } from '../src/engine/goals';
import { worth } from '../src/engine/grading';
import { addShelf, setRepeat, signLease } from '../src/engine/shop';
import { fillCase } from '../src/engine/singles';
import { hire, ROLES, type Role } from '../src/engine/staff';

const [boxes = 1, cash = 1000, weeks = 26, games = 10] = process.argv.slice(2).filter(a => a !== '--').map(Number);
function look(g: Game): void {
  for (const set of Object.keys(g.store)) buyPacks(g, set, Math.min(g.store[set], Math.floor(g.cash / guidePrice(g, `${set}-pack`))));
  for (const x of [...g.items]) if (BY_ID.get(x.product)!.rarity === 'pack') openPack(g, x.id);
  sellBulk(g, spares(g).map(x => x.id));
  fillCase(g);
  if (g.shop!.shelves.length < (boxes > 1 ? 6 : 4) && g.cash > 30_000) addShelf(g);
  for (const x of [...g.items].sort((a, b) => worth(g, b) - worth(g, a))) if (x.arrives <= g.hour) sell(g, x.id, worth(g, x));
  for (const l of myListings(g)) if (!l.staff && g.hour - l.listed > 240) reprice(g, l.id, Math.round(worth(g, l) * 0.92));
}
let alone = 0;
for (const team of [[], ...ROLES.map(r => [r]), ROLES] as Role[][]) {
  const gains: number[] = [];
  let broke = 0, home = 0;
  for (let seed = 1; seed <= games; seed++) {
    const g = newGame(seed * 7919);
    g.cash = cash * 100; g.sold = CONFIG.reputation[CONFIG.shop.level].sold;
    signLease(g);
    for (const set of Object.keys(g.shop!.repeat)) setRepeat(g, set, boxes);
    g.shop!.counter.buys = 60;
    for (const goal of GOALS) g.goals[goal.id] = 0;   // milestone packs would blur the comparison
    const from = netWorth(g);
    for (const role of team) hire(g, role);
    for (let h = 1; h <= weeks * 168 && g.shop; h++) {
      step(g);
      if (!g.shop) break;
      for (const role of team) if (!g.shop.staff[role]) hire(g, role);
      if (h % 168 === 100) home += team.filter(r => !g.shop!.staff[r]?.here).length;
      if (h % 48 === 12) look(g);
    }
    if (g.bankruptAt !== undefined) broke++;
    gains.push((netWorth(g) - from) / weeks / 100);
  }
  const mean = gains.reduce((a, b) => a + b, 0) / games, error = Math.sqrt(gains.reduce((a, b) => a + (b - mean) ** 2, 0)) / games;
  if (!team.length) alone = mean;
  console.log(`${(team.length > 1 ? 'everyone' : team[0] ?? 'nobody').padEnd(9)} $${mean.toFixed(0)} a week ±${error.toFixed(0)}, ${(mean - alone).toFixed(0)} more after wages. Bankrupt ${broke} of ${games}. Weeks at home ${team.length ? Math.round((home / (team.length * weeks * games)) * 100) : 0}%`);
}
