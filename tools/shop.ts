/** Shows what the player's own shop earns under different play styles. Usage: npm run shop [-- style ['no news']] */
import { BY_ID } from '../src/engine/catalog';
import { CONFIG } from '../src/engine/config';
import { grant, plan, today, type EventKind } from '../src/engine/community';
import { buy, buyPacks, guidePrice, level, myListings, netWorth, newGame, openPack, reprice, sell, sellBulk, slots, slotsUsed, spares, step, type Game } from '../src/engine/game';
import { GOALS } from '../src/engine/goals';
import { worth } from '../src/engine/grading';
import { borrow, loanLimit } from '../src/engine/bank';
import { acceptSeller, counterSeller, fillCase, fitsCase, growCase } from '../src/engine/singles';
import { addShelf, advertise, type AdKind, counterAsk, setPercent, setRepeat, signLease, takeBox } from '../src/engine/shop';

interface Style {
  name: string; shop: boolean; repeat?: number; percent?: number; shelves?: number; haggles?: boolean;
  /** Takes boxes home to open: when selling places are free, or always. */
  home?: 'spare' | 'all';
  packs: boolean; everyDays: number;
  /** Runs the display case, and pays this percentage for cards people bring. */ singles?: number;
  /** Advertises like this whenever nothing else runs. */ ad?: AdKind; /** Plans an event every week, and finds the cards regulars ask for. */ events?: 'plans' | 'all'; /** Borrows all the bank gives, on the first day. */ borrows?: boolean; /** Starting cash, if not $1,000. */ cash?: number;
}
const STYLES: Style[] = [
  { name: 'no shop, opens the packs from the local game shop', shop: false, packs: true, everyDays: 1 },
  { name: 'relaxed: first settings, 1 box a week, looks every 2 days', shop: true, repeat: 1, packs: true, everyDays: 2 },
  { name: 'absent: signs the lease and never orders anything', shop: true, repeat: 0, packs: true, everyDays: 2 },
  { name: 'shop only: 2 boxes a week, opens nothing', shop: true, repeat: 2, packs: false, everyDays: 1 },
  { name: 'careful: 6 shelves, all boxes, answers offers', shop: true, repeat: 3, shelves: 6, haggles: true, packs: true, everyDays: 1 },
  { name: 'cheap: careful at 100% of the guide', shop: true, repeat: 3, percent: 100, shelves: 6, haggles: true, packs: true, everyDays: 1 },
  { name: 'dear: careful at 145% of the guide', shop: true, repeat: 3, percent: 145, shelves: 6, haggles: true, packs: true, everyDays: 1 },
  { name: 'both: careful, and opens a box when selling places are free', shop: true, repeat: 3, shelves: 6, haggles: true, home: 'spare', packs: true, everyDays: 1 },
  { name: 'opener: takes a box home whenever that is allowed', shop: true, repeat: 3, home: 'all', packs: true, everyDays: 1 },
  ...(['flyers', 'magazine', 'sale'] as AdKind[]).map((ad): Style => ({ name: `careful, always with: ${ad}`, shop: true, repeat: 3, shelves: 6, haggles: true, ad, packs: true, everyDays: 1 })),
  { name: 'relaxed with singles, buying at 60%', shop: true, repeat: 1, singles: 60, packs: true, everyDays: 2 },
  { name: 'careful with singles, buying at 60%', shop: true, repeat: 3, shelves: 6, haggles: true, singles: 60, packs: true, everyDays: 1 },
  { name: 'careful with singles, buying at 75%', shop: true, repeat: 3, shelves: 6, haggles: true, singles: 75, packs: true, everyDays: 1 },
  { name: 'events only: careful with singles, plans a weekly event', shop: true, repeat: 3, shelves: 6, haggles: true, singles: 60, events: 'plans', packs: true, everyDays: 1 },
  { name: 'community: careful with singles, plans events and serves regulars', shop: true, repeat: 3, shelves: 6, haggles: true, singles: 60, events: 'all', packs: true, everyDays: 1 },
  { name: 'relaxed community: relaxed with singles, plans events and serves regulars', shop: true, repeat: 1, singles: 60, events: 'all', packs: true, everyDays: 2 },
  { name: 'flyers with empty shelves', shop: true, repeat: 0, ad: 'flyers', packs: true, everyDays: 1 },
  { name: 'relaxed, starting with $400', shop: true, repeat: 1, packs: true, everyDays: 2, cash: 40_000 },
  { name: 'relaxed, starting with $400 and a full loan', shop: true, repeat: 1, borrows: true, packs: true, everyDays: 2, cash: 40_000 },
  { name: 'reckless: borrows everything, never stocks the shop, opens nothing', shop: true, repeat: 0, borrows: true, packs: false, everyDays: 1, cash: 40_000 },
  { name: 'dear and in debt: 150% of the guide with a full loan', shop: true, repeat: 1, percent: 150, borrows: true, packs: false, everyDays: 1, cash: 40_000 },
];

function act(g: Game, s: Style): void {
  if (g.shop) {
    if (s.singles) {
      g.shop.counter.buys = s.singles;
      if (g.shop.counter.places < 60 && g.cash > 40_000 && fitsCase(g).length > 6) growCase(g);
      for (const x of [...g.shop.counter.sellers]) {
        const shown = x.cards.slice(0, x.shown).reduce((sum, c) => sum + guidePrice(g, c.product), 0), guess = shown + (x.cards.length - x.shown) * 85;
        if (x.cash < guess * 0.7) acceptSeller(g, x.id); else counterSeller(g, x.id, Math.round(guess * 0.68));
      }
    }
    if (s.events) {
      const day = today(g) + 5;
      if (day % 7 > 3) for (const kind of ['party', level(g) >= 4 && Math.floor(day / 7) % 2 ? 'cup' : 'trade', 'trade'] as EventKind[])
        if (!g.shop.club.plans.some(p => Math.abs(p.day - day) < 6) && plan(g, kind, day) === null) break;
    }
    if (s.events === 'all') for (const r of g.shop.club.regulars) if (r.wish) {
      grant(g, r.id);
      const wish = r.wish, l = wish && g.listings.filter(x => x.product === wish.product && !x.item && x.cents <= wish.cents * 0.95).sort((a, b) => a.cents - b.cents)[0];
      if (l && !g.items.some(x => x.product === wish!.product)) buy(g, l.id);
    }
    if (s.ad && !g.shop.ad) advertise(g, s.ad);
    if (s.home) for (const set of Object.keys(g.shop.back))
      while (g.shop.back[set] && g.shop.taken < CONFIG.shop.homeAWeek && (s.home === 'all' || slotsUsed(g) + g.items.length < slots(g) / 2)) takeBox(g, set);
    if (s.shelves && g.shop.shelves.length < s.shelves && g.cash > 30_000) addShelf(g);
    if (s.percent) for (let i = 0; i < g.shop.shelves.length; i++) setPercent(g, i, s.percent);
    if (s.haggles) for (const a of [...g.shop.asks]) counterAsk(g, a.id, Math.round(a.cash * 1.05));
  }
  if (s.packs) for (const set of Object.keys(g.store)) buyPacks(g, set, Math.min(g.store[set], Math.floor(g.cash / guidePrice(g, `${set}-pack`))));
  for (const x of [...g.items]) if (BY_ID.get(x.product)!.rarity === 'pack') openPack(g, x.id);
  sellBulk(g, spares(g).map(x => x.id));
  if (s.singles) fillCase(g);
  const wanted = new Set(s.events === 'all' ? g.shop?.club.regulars.map(r => r.wish?.product) : []);
  for (const x of [...g.items].sort((a, b) => worth(g, b) - worth(g, a))) if (x.arrives <= g.hour && !wanted.has(x.product)) sell(g, x.id, worth(g, x));
  for (const l of myListings(g)) if (g.hour - l.listed > 240) reprice(g, l.id, Math.round(worth(g, l) * 0.92));
}

const RUNS = 24, WEEKS = [8, 26];
if (process.argv[3] === 'no news') CONFIG.news.from = Infinity;
const usd = (cents: number) => `$${(cents / 100).toFixed(0)}`;
for (const s of STYLES.filter(x => x.name.includes(process.argv[2] ?? ''))) {
  const gain: number[][] = WEEKS.map(() => []), total = { visitors: 0, buyers: 0, dear: 0, empty: 0 };
  let late = 0, days = 0, broke = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const g = newGame(seed * 7919);
    g.cash = s.cash ?? 100_000; g.sold = CONFIG.reputation[CONFIG.shop.level].sold;
    if (s.borrows) borrow(g, loanLimit(g));
    if (s.shop) { signLease(g); for (const set of Object.keys(g.shop!.repeat)) setRepeat(g, set, s.repeat ?? 0); }
    const from = netWorth(g);
    for (const goal of GOALS) g.goals[goal.id] = 0;   // milestone packs would blur the comparison
    for (let h = 1; h <= WEEKS[1] * 168; h++) {
      step(g);
      if (h % (24 * s.everyDays) === 12) act(g, s);
      const t = h % 24 === 22 ? g.shop?.days.at(-1) : null;
      if (t) { days++; total.visitors += t.visitors; total.buyers += t.buyers; total.dear += t.dear; total.empty += t.empty; }
      if (g.log.slice(0, 6).some(e => e.kind === 'late' && e.hour === g.hour)) late++;
      WEEKS.forEach((w, i) => { if (h === w * 168) gain[i].push((netWorth(g) - from) / w); });
    }
    if (g.bankruptAt !== undefined) broke++;
  }
  for (const xs of gain) xs.sort((a, b) => a - b);
  console.log(s.name);
  console.log(`  gains a week: ${WEEKS.map((w, i) => `${usd(gain[i][RUNS / 2])} over ${w} weeks (worst ${usd(gain[i][0])})`).join(', ')}`);
  if (broke) console.log(`  went bankrupt in ${broke} of ${RUNS} games`);
  if (days) console.log(`  a day: ${Object.entries(total).map(([k, n]) => `${(n / days).toFixed(1)} ${k}`).join(', ')}. Rent was late ${late} times in ${RUNS} games`);
}
