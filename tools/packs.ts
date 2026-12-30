/** What opening a pack earns after fees, if commons go in bulk and the rare sells at guide. Usage: npm run packs */
import { SETS } from '../src/engine/catalog';
import { bulkPrice, fee, guidePrice, newGame, openPack, spares, step } from '../src/engine/game';

const RUNS = 8, PACKS = 400;
const games = Array.from({ length: RUNS }, (_, i) => newGame((i + 1) * 104729));
for (const year of [0, 1, 2]) {
  if (year) for (const g of games) for (let h = 0; h < 8760; h++) step(g);
  for (const set of SETS) {
    const back: number[] = [], prices: number[] = [];
    for (const now of games) {
      const g = structuredClone(now), product = `${set.id}-pack`, price = guidePrice(g, product);
      prices.push(price);
      g.packsOpened = 99;
      for (let i = 0; i < PACKS; i++) {
        const id = g.nextId++;
        g.items = [{ id, product, condition: 1, cost: price, arrives: 0 }];
        const cards = openPack(g, id);
        if (typeof cards === 'string') throw new Error(cards);
        const top = guidePrice(g, cards[cards.length - 1].product);
        back.push((bulkPrice(g, spares(g, cards)) + top - fee(g, top)) / price - 1);
      }
    }
    const days = Array.from({ length: back.length / 5 }, (_, i) => back.slice(i * 5, i * 5 + 5).reduce((a, b) => a + b) / 5).sort((a, b) => a - b);
    back.sort((a, b) => a - b);
    const pc = (x: number) => `${x > 0 ? '+' : ''}${Math.round(x * 100)}%`, at = (q: number) => pc(back[Math.floor(q * back.length)]);
    console.log(`year ${year} ${set.name.padEnd(20)} pack $${(prices.reduce((a, b) => a + b) / RUNS / 100).toFixed(2)}`,
      `average ${pc(back.reduce((a, b) => a + b) / back.length)}, worst tenth ${at(0.1)}, middle ${at(0.5)}, best tenth ${at(0.9)}, best 1% ${at(0.99)}.`,
      `Five packs: worst tenth ${pc(days[Math.floor(days.length * 0.1)])}, middle ${pc(days[days.length >> 1])}`);
  }
}
