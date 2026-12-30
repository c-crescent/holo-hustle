import { useEffect, useReducer, useRef } from 'preact/hooks';
import { leading, myBids } from '../engine/auctions';
import { graceLeft, overdue } from '../engine/bank';
import { canCopy } from '../engine/copies';
import { BY_ID, out } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { level, myListings, rank, slots, slotsUsed, week, type Game } from '../engine/game';
import { Coming } from './Events';
import { ago, inDays, money, packCount } from './format';
import { GoalRow, nextGoals } from './Progress';
import { NewsToday } from './News';
import { StaffToday } from './Staff';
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
export function Today({ g, onGo, onOpen }: { g: Game; onGo: (tab: Go) => void; onOpen: (itemIds: number[]) => void }) {
  const bids = myBids(g), packs = ready(g), sales = g.log.filter(e => e.kind === 'sold' || e.kind === 'case').slice(0, 6), left = Object.values(g.store).reduce((a, b) => a + b, 0);
  return <aside class="detail today" aria-label="Your day">
    <section><h2>Your day</h2>
      <ul class="todo">
        <li><span>{g.offers.length ? `${g.offers.length} ${g.offers.length === 1 ? 'offer' : 'offers'} waiting` : 'No offers waiting'}</span>
          {g.offers.length > 0 && <button class="chip" onClick={() => onGo('offers')}>Answer</button>}</li>
        <li><span>{packs.length ? `${packs.length} ${packs.length === 1 ? 'pack' : 'packs'} to open` : 'No packs to open'}</span>
          {packs.length > 0 && <button class="chip" onClick={() => onOpen(packs.map(x => x.id))}>Open</button>}</li>
        <li><span>{bids.length ? `Winning ${bids.filter(leading).length} of ${bids.length} ${bids.length === 1 ? 'auction' : 'auctions'}` : 'No open bids'}</span><button class="chip" onClick={() => onGo('auctions')}>See<span class="hide"> auctions</span></button></li>
        <li><span>{slotsUsed(g)} of {slots(g)} selling places used</span><button class="chip" onClick={() => onGo('selling')}>See<span class="hide"> what you sell</span></button></li>
        {g.shop && <li><span>{overdue(g) ? `Bills unpaid, ${inDays(graceLeft(g) ?? 0)} until you go bankrupt` : `${g.shop.today.buyers} of ${g.shop.today.visitors} customers bought today`}<small>Rent in {inDays(g.shop.rentDue - g.hour)}</small></span><button class="chip" onClick={() => onGo('shop')}>See<span class="hide"> your shop</span></button></li>}
        <li><span>{packCount(rank(g).now.packs, 'new ')} of each set in {inDays(168 - (g.hour % 168))}<small>{left} still in the shop</small></span></li>
      </ul></section>
    <StaffToday g={g} />
    {nextGoals(g, 2).length > 0 && <section><h3>Next milestones</h3><ul class="goals">{nextGoals(g, 2).map(goal => <GoalRow key={goal.id} g={g} goal={goal} />)}</ul></section>}
    <NewsToday g={g} onGo={() => onGo('news')} />
    <section><h3>Coming up</h3><Coming g={g} /></section>
    <section><h3>Your weeks</h3><Weeks g={g} /></section>
    <section><h3>Latest sales</h3>
      {sales.length ? <ul class="sales">{sales.map((e, i) => <li key={i}><span>{e.text.replace('Sold ', '')}<small>{ago(g.hour - e.hour)}</small></span><b class="up">+{money(e.cents)}</b></li>)}</ul>
        : <p class="muted">Nothing sold yet.</p>}</section>
  </aside>;
}

type Go = 'market' | 'news' | 'auctions' | 'cards' | 'offers' | 'selling' | 'shop';
interface Hint { id: string; when: (g: Game, speed: number) => boolean; title: string; text: string; go?: [string, Go] }
/** Shown one at a time, at the moment each one helps. The first that fits wins. */
const HINTS: Hint[] = [
  { id: 'start', when: g => g.log.length === 0, title: 'Turn $100 into $1,000',
    text: 'Buy a pack from the local game shop and open it. Packs pay off on average, though not every time. You can also buy cards priced below their market price and sell them for more.', go: ['See the shop', 'market'] },
  { id: 'open', when: g => g.packsOpened === 0 && ready(g).length > 0, title: 'Your first pack is ready',
    text: 'The last card is the rare one. In about 1 pack in 3 it’s a holo, or something even better.', go: ['Go to your inventory', 'cards'] },
  { id: 'level', when: g => level(g) > 0, title: 'Your reputation went up',
    text: 'Everything you sell counts. Each level brings more packs of every set and more selling places. Point at your level in the bottom bar, or tap it, to see what comes next.' },
  { id: 'auction', when: g => level(g) >= CONFIG.auctions.level, title: 'You can sell by auction now',
    text: 'Pick a card and choose Auction instead of a fixed price. Bidders decide what it goes for. You can bid on other people’s auctions too.', go: ['See the auctions', 'auctions'] },
  { id: 'grade', when: g => level(g) >= CONFIG.grading.level, title: 'You can get cards graded now',
    text: 'Open a card to see its condition, pick a company, and compare what each grade would make it worth. A top grade can triple the price of a holo. A low one isn’t worth the fee.', go: ['Go to your inventory', 'cards'] },
  { id: 'fakes', when: g => g.log.some(e => e.kind === 'fake') || g.auctions.some(a => a.fake !== undefined), title: 'Watch out for fakes',
    text: 'Some strangers pass on fakes in auctions and trades. Look at the condition of a card before you pay, and be careful when the price is too good. Packs and ordinary listings are always real.', go: ['See the auctions', 'auctions'] },
  { id: 'newset', when: g => g.log.some(e => e.kind === 'set'), title: 'A new set is out',
    text: 'New cards start expensive and settle within a few weeks, so pull them early and sell them early. Old and recent sets come out side by side, and shops only stock the three newest of each.', go: ['See the shop', 'market'] },
  { id: 'retired', when: g => out(g).retired.length > 0 && g.log.some(e => e.kind === 'set'), title: 'A set is out of print',
    text: 'Shops no longer have packs of the oldest sets. Sealed ones only turn up in online listings now, and they slowly become more valuable. Every set comes back one day, and gets cheaper before it does.', go: ['See the listings', 'market'] },
  { id: 'copies', when: g => canCopy(g), title: 'Someone offers you copies',
    text: 'A stranger can make copies of valuable cards, to pass off as real. You never need them to do well, and getting caught can cost you everything. They’re under Offers if you’re curious.' },
  { id: 'shop', when: g => !g.shop && level(g) >= CONFIG.shop.level, title: 'You can rent a shop now',
    text: 'Customers buy sealed packs from your shelves while you carry on trading. It has a weekly rent, so keep it stocked.', go: ['See the shop to rent', 'shop'] },
  { id: 'staff', when: g => !!g.shop && g.shop.days.length >= 2 && !Object.keys(g.shop.staff).length && g.cash >= 50_000, title: 'You can hire people for your shop',
    text: 'A clerk, a buyer, an event host and a seller can each take work off your hands. You set their limits under Manage, and can let them go at any time.', go: ['Go to your shop', 'shop'] },
  { id: 'events', when: g => !!g.shop && g.shop.days.length >= 7, title: 'Plan something in your shop',
    text: 'A trade night brings in cards, buyers and people who become regulars. Plan it for a weekend, a few days ahead. You’ll find the calendar under Events.', go: ['Go to your shop', 'shop'] },
  { id: 'cup', when: g => !!g.cup, title: 'A big tournament is coming',
    text: 'Everyone wants cards of one type before it. Their prices climb for about two weeks, then come down again. Your day and your progress show what’s coming up.' },
  { id: 'news', when: g => !!g.news?.length, title: 'Cards are in the news',
    text: 'A story makes people want some cards more or less, and prices follow for about two weeks. Buy early, or sell while everyone wants them.', go: ['Read the news', 'news'] },
  { id: 'stock', when: g => !!g.shop && !g.shop.orders.length && !g.shop.shelves.some(x => x.left) && !Object.values(g.shop.back).some(Boolean), title: 'Your shelves are empty',
    text: 'Order a box of each set under Stock, and choose a weekly order so the shop keeps going by itself.', go: ['Go to your shop', 'shop'] },
  { id: 'offer', when: g => g.offers.length > 0, title: 'Someone made you an offer',
    text: 'Offers have no fee. Accept, decline or ask for more, but people lose patience if you push too far. Auto-buy and auto-sell can settle small ones for you.', go: ['See offers', 'offers'] },
  { id: 'sell', when: g => g.sold === 0 && !myListings(g).length && g.items.some(x => x.arrives <= g.hour && !isPack(x.product)), title: 'Make your first sale',
    text: 'Commons and uncommons can be sold together at once. A rare earns more if you list it near its market price and wait. Listings cost a 10% fee when they sell.', go: ['Go to your inventory', 'cards'] },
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
  read = '';
  shown = { id: '', tab: '' };
  try { localStorage.removeItem(KEY); } catch { /* see above */ }
}

/** The hint the player has had time to read. Phones show it as one line from then on. */
let read = '', shown = { id: '', tab: '' };
export function Hints({ g, speed, tab, onGo }: { g: Game; speed: number; tab: string; onGo: (tab: Go) => void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0), held = useRef<{ hint?: Hint; tab?: string }>({});
  if (tab === 'offers' && g.offers.length && !seen.has('offer')) dismiss('offer');
  // While the clock runs, a new hint waits for the next page, so nothing pops up under the pointer.
  if (speed === 0 || held.current.tab !== tab) held.current = { tab, hint: HINTS.find(h => !seen.has(h.id) && h.when(g, speed)) };
  const hint = held.current.hint;
  const box = useRef<HTMLDivElement>(null), id = !hint || seen.has(hint.id) || !hint.when(g, speed) || tab === 'settings' ? undefined : hint.id;
  useEffect(() => {
    const page = box.current?.closest('.page');
    if (!id || !page) return;
    const from = page.scrollTop, onScroll = () => { if (read !== id && Math.abs(page.scrollTop - from) > 40) { read = id; redraw(0); } };
    page.addEventListener('scroll', onScroll, { passive: true });
    return () => { page.removeEventListener('scroll', onScroll); };
  }, [id]);
  if (!hint || !id) return null;
  if (shown.id === id && shown.tab !== tab) read = id;
  shown = { id, tab };
  return <div class="tip" role="note" ref={box} data-brief={read === id ? '' : undefined}>
    {read === id && <button class="unfold small-only" aria-label={`Read the hint: ${hint.title}`} onClick={() => { read = ''; redraw(0); }} />}
    <h2>{hint.title}</h2><p>{hint.text}</p>
    {hint.go && hint.go[1] !== tab && <button class="secondary" onClick={() => onGo(hint.go![1])}>{hint.go[0]}</button>}
    <button class="close" aria-label="Dismiss this hint" onClick={() => { dismiss(hint.id); held.current = {}; redraw(0); }}>×</button>
  </div>;
}
