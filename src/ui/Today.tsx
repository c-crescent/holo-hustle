import { useReducer, useRef } from 'preact/hooks';
import { BY_ID } from '../engine/catalog';
import { level, myListings, rank, slots, week, type Game } from '../engine/game';
import { ago, inDays, money } from './format';
import { isPack } from './Tile';

const ready = (g: Game) => g.items.filter(x => isPack(x.product) && x.arrives <= g.hour);

/** Money in, money out and the best pull, for this week and the one before. */
export function Weeks({ g }: { g: Game }) {
  const now = week(g), last = g.hour >= 168 ? week(g, 1) : null;
  const best = (w: typeof now) => w.best ? `${BY_ID.get(w.best)!.name}, ${money(w.value)}` : 'No packs opened';
  return <table class="weeks">
    <thead><tr><td /><th scope="col">This week</th>{last && <th scope="col">Last week</th>}</tr></thead>
    <tbody>
      <tr><th scope="row">Money in</th><td>{money(now.in)}</td>{last && <td>{money(last.in)}</td>}</tr>
      <tr><th scope="row">Money out</th><td>{money(now.out)}</td>{last && <td>{money(last.out)}</td>}</tr>
      <tr><th scope="row">Best pull</th><td>{best(now)}</td>{last && <td>{best(last)}</td>}</tr>
    </tbody>
  </table>;
}

/** Fills the side panel on wide screens while no card is open, so opening one never moves the page. */
export function Today({ g, onGo, onOpen }: { g: Game; onGo: (tab: 'offers' | 'selling') => void; onOpen: (itemIds: number[]) => void }) {
  const packs = ready(g), sales = g.log.filter(e => e.kind === 'sold').slice(0, 6), left = Object.values(g.store).reduce((a, b) => a + b, 0);
  return <aside class="detail today" aria-label="Your day">
    <section><h2>Your day</h2>
      <ul class="todo">
        <li><span>{g.offers.length ? `${g.offers.length} ${g.offers.length === 1 ? 'offer' : 'offers'} waiting` : 'No offers waiting'}</span>
          {g.offers.length > 0 && <button class="chip" onClick={() => onGo('offers')}>Answer</button>}</li>
        <li><span>{packs.length ? `${packs.length} ${packs.length === 1 ? 'pack' : 'packs'} to open` : 'No packs to open'}</span>
          {packs.length > 0 && <button class="chip" onClick={() => onOpen(packs.map(x => x.id))}>Open</button>}</li>
        <li><span>{myListings(g).length} of {slots(g)} selling places used</span><button class="chip" onClick={() => onGo('selling')}>See</button></li>
        <li><span>{rank(g).now.packs} new packs of each set in {inDays(168 - (g.hour % 168))}<small>{left} still in the shop</small></span></li>
      </ul></section>
    <section><h3>Your weeks</h3><Weeks g={g} /></section>
    <section><h3>Latest sales</h3>
      {sales.length ? <ul class="sales">{sales.map((e, i) => <li key={i}><span>{e.text.replace('Sold ', '')}<small>{ago(g.hour - e.hour)}</small></span><b class="up">+{money(e.cents)}</b></li>)}</ul>
        : <p class="muted">Nothing sold yet.</p>}</section>
  </aside>;
}

type Go = 'market' | 'cards' | 'offers' | 'selling';
interface Hint { id: string; when: (g: Game, speed: number) => boolean; title: string; text: string; go?: [string, Go] }
/** Shown one at a time, at the moment each one helps. The first that fits wins. */
const HINTS: Hint[] = [
  { id: 'start', when: g => g.log.length === 0, title: 'Turn $100 into $1,000',
    text: 'Buy a pack from the local game shop and open it. Packs pay off on average, though not every time. You can also buy cards priced below their guide price and sell them for more.', go: ['See the shop', 'market'] },
  { id: 'open', when: g => g.packsOpened === 0 && ready(g).length > 0, title: 'Your first pack is ready',
    text: 'It holds 11 cards. The last one is the rare, and about 1 in 3 is a holo.', go: ['Go to your inventory', 'cards'] },
  { id: 'level', when: g => level(g) > 0, title: 'Your reputation went up',
    text: 'Everything you sell counts. Each level brings more packs of every set and more selling places. Point at your level in the bottom bar, or tap it, to see what comes next.' },
  { id: 'offer', when: g => g.offers.length > 0, title: 'Someone made you an offer',
    text: 'Offers have no fee. Accept, decline or ask for more, but people lose patience if you push too far.', go: ['See offers', 'offers'] },
  { id: 'sell', when: g => g.sold === 0 && !myListings(g).length && g.items.some(x => x.arrives <= g.hour && !isPack(x.product)), title: 'Make your first sale',
    text: 'Commons and uncommons can be sold together at once. A rare earns more if you list it near its guide price and wait. Listings cost a 10% fee when they sell.', go: ['Go to your inventory', 'cards'] },
  { id: 'play', when: (g, speed) => speed === 0 && g.sold === 0 && (myListings(g).length > 0 || g.items.some(x => x.arrives > g.hour)), title: 'Press play to let the days pass',
    text: 'Buyers and the post only move while the clock runs. You can pause at any time.' },
];
const KEY = 'holo-hustle:hints';
const seen = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } })());
function dismiss(id: string) {
  seen.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch { /* the hint comes back next time */ }
}
/** For a new game, so its player gets the hints again. */
export function resetHints() {
  seen.clear();
  try { localStorage.removeItem(KEY); } catch { /* see above */ }
}

export function Hints({ g, speed, tab, onGo }: { g: Game; speed: number; tab: string; onGo: (tab: Go) => void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0), held = useRef<{ hint?: Hint; tab?: string }>({});
  if (tab === 'offers' && g.offers.length && !seen.has('offer')) dismiss('offer');
  // While the clock runs, a new hint waits for the next page, so the list never jumps under the pointer.
  if (speed === 0 || held.current.tab !== tab) held.current = { tab, hint: HINTS.find(h => !seen.has(h.id) && h.when(g, speed)) };
  const hint = held.current.hint;
  if (!hint || seen.has(hint.id) || !hint.when(g, speed) || tab === 'settings') return null;
  return <div class="tip" role="note">
    <h2>{hint.title}</h2><p>{hint.text}</p>
    {hint.go && hint.go[1] !== tab && <button class="secondary" onClick={() => onGo(hint.go![1])}>{hint.go[0]}</button>}
    <button class="close" aria-label="Dismiss this hint" onClick={() => { dismiss(hint.id); held.current = {}; redraw(0); }}>×</button>
  </div>;
}
