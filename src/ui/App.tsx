import { useMemo, useState } from 'preact/hooks';
import { BY_ID, SETS, type Rarity } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { guidePrice, isMine, myListings, netWorth, openPack, type Game, type Item } from '../engine/game';
import { Art } from './Art';
import { Reveal } from './Reveal';
import { Detail, type Selection } from './Detail';
import { ago, day, fullDay, inDays, money, RARITY } from './format';
import { Backup } from './Backup';
import { act, playHere, restart, setSpeed, useStore } from './store';

type Tab = 'market' | 'cards' | 'selling' | 'history';
type Pick = (s: Selection) => void;
const SPEEDS: [number, string][] = [[0, 'Pause'], [1, '1×'], [3, '3×'], [8, '8×']];

export function App() {
  const { game: g, speed, message, elsewhere } = useStore();
  const [tab, setTab] = useState<Tab>('market');
  const [sel, setSel] = useState<Selection | null>(null);
  const [asking, setAsking] = useState(false);
  const [seenWin, setSeenWin] = useState(g.wonAt !== null);
  const [pulled, setPulled] = useState<{ cards: Item[]; paid: number; speed: number } | null>(null);
  // The clock waits while a pack is being opened, then carries on at the speed it had.
  const open = (itemId: number) => {
    const paid = g.items.find(x => x.id === itemId)?.cost ?? 0, cards = openPack(g, itemId);
    if (typeof cards === 'string') return void act(cards);
    act(null);
    setPulled({ cards, paid, speed: pulled?.speed ?? speed });
    setSpeed(0); setSel(null); setTab('cards');
  };
  const worth = netWorth(g), selling = myListings(g);
  const tabs: [Tab, string][] = [
    ['market', 'Marketplace'], ['cards', `My cards (${g.items.length})`],
    ['selling', `Selling (${selling.length}/${CONFIG.listingSlots})`], ['history', 'History'],
  ];

  return <>
    <header>
      <div class="bar">
        <h1>Holo Hustle</h1>
        <div class="clock">
          <span class="date">{fullDay(g.hour)}</span>
          <div class="speeds" role="group" aria-label="Game speed">
            {SPEEDS.map(([s, label]) => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{label}</button>)}
          </div>
        </div>
        <div class="purse">
          <p><span>Cash</span><b>{money(g.cash)}</b></p>
          <p><span>Cash and cards</span><b>{money(worth)}</b></p>
          <div class="goal" role="progressbar" aria-label="Progress to $1,000" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round((worth / CONFIG.goal) * 100))}>
            <i style={{ width: `${Math.min(100, (worth / CONFIG.goal) * 100)}%` }} />
          </div>
        </div>
      </div>
      <nav>{tabs.map(([id, label]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>)}</nav>
    </header>

    <main class={sel ? 'split' : ''}>
      <div class="list">
        {!g.log.some(e => e.kind === 'sold') && g.hour < 24 * 60 && <p class="tip">
          <b>Turn $100 into $1,000.</b> Find something priced below its guide price, buy it, wait for it to arrive, then sell it for more.
          Every sale costs you a 10% fee. You can also buy sealed packs and open them. {speed === 0 && 'The clock is paused, so take your time and press 1× to start.'}
        </p>}
        {tab === 'market' && <Market g={g} sel={sel} onPick={setSel} />}
        {tab === 'cards' && <Cards g={g} sel={sel} onPick={setSel} />}
        {tab === 'selling' && <Selling g={g} sel={sel} onPick={setSel} />}
        {tab === 'history' && <History g={g} />}
        <footer>
          <p>An unofficial fan game, not affiliated with Nintendo, The Pokémon Company or Wizards of the Coast. Card art loads from <a href="https://tcgdex.dev">TCGdex</a>. Prices are invented, based on today’s values from <a href="https://tcgcsv.com">TCGCSV</a>.</p>
          {asking
            ? <p>Lose this game and start again? <button class="link" onClick={() => { restart(); setSel(null); setTab('market'); setAsking(false); setSeenWin(false); }}>Yes, start again</button> <button class="link" onClick={() => setAsking(false)}>Keep playing</button></p>
            : <button class="link" onClick={() => setAsking(true)}>Start a new game</button>}
          <Backup onRestored={() => { setSel(null); setTab('market'); setSeenWin(true); }} />
        </footer>
      </div>
      {sel && <Detail key={`${sel.kind}${sel.id}`} g={g} sel={sel} onSelect={setSel} onOpen={open} />}
    </main>
    {!elsewhere && pulled && <Reveal key={pulled.cards[0].id} g={g} {...pulled} onOpen={open}
      onClose={() => { setPulled(null); setSpeed(pulled.speed); }} />}

    <div class="toast" role="status" data-on={message ? '' : undefined}>{message}</div>
    {elsewhere && <div class="veil"><div class="win" role="dialog" aria-modal="true" aria-label="Open in another tab">
      <h2>Playing in another tab</h2>
      <p>This tab is paused, so the two games can’t overwrite each other.</p>
      <button class="primary" autofocus onClick={() => { playHere(); setSel(null); }}>Play here instead</button>
    </div></div>}
    {!elsewhere && !pulled && g.wonAt !== null && !seenWin && <div class="veil"><div class="win" role="dialog" aria-modal="true" aria-label="Goal reached">
      <h2>You made it to $1,000</h2>
      <p>It took you {inDays(g.wonAt)}, from {day(0)}, 1999 to {fullDay(g.wonAt)}. A shop of your own comes in a later version.</p>
      <button class="primary" autofocus onClick={() => setSeenWin(true)}>Keep playing</button>
    </div></div>}
  </>;
}

const SORTS = {
  new: ['Newest first', (a: Row, b: Row) => b.l.listed - a.l.listed || b.l.id - a.l.id],
  low: ['Lowest price', (a: Row, b: Row) => a.l.cents - b.l.cents],
  high: ['Highest price', (a: Row, b: Row) => b.l.cents - a.l.cents],
  name: ['Name', (a: Row, b: Row) => a.name.localeCompare(b.name)],
} as const;
type Row = { l: Game['listings'][number]; name: string };

function Market({ g, sel, onPick }: { g: Game; sel: Selection | null; onPick: Pick }) {
  const [text, setText] = useState(''), [set, setSet] = useState(''), [rarity, setRarity] = useState('');
  const [sort, setSort] = useState<keyof typeof SORTS>('new'), [afford, setAfford] = useState(false);
  const words = useMemo(() => text.trim().toLowerCase(), [text]);
  const rows = g.listings
    .map(l => ({ l, p: BY_ID.get(l.product)!, name: BY_ID.get(l.product)!.name }))
    .filter(({ l, p }) => !isMine(l) && (!words || p.name.toLowerCase().includes(words)) && (!set || p.set === set)
      && (!rarity || p.rarity === rarity) && (!afford || l.cents <= g.cash))
    .sort(SORTS[sort][1]);
  return <>
    <div class="filters">
      <input id="search" type="search" placeholder="Search listings" aria-label="Search listings" value={text} onInput={e => setText(e.currentTarget.value)} />
      <select id="set" aria-label="Set" value={set} onChange={e => setSet(e.currentTarget.value)}>
        <option value="">All sets</option>{SETS.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <select id="rarity" aria-label="Rarity" value={rarity} onChange={e => setRarity(e.currentTarget.value)}>
        <option value="">Cards and packs</option>{(Object.keys(RARITY) as Rarity[]).map(r => <option key={r} value={r}>{RARITY[r]}</option>)}
      </select>
      <select id="sort" aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as keyof typeof SORTS)}>
        {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
      </select>
      <label class="check"><input id="afford" type="checkbox" checked={afford} onChange={e => setAfford(e.currentTarget.checked)} /> I can afford</label>
    </div>
    {rows.length ? <ul class="rows">{rows.map(({ l, p }) => (
      <RowButton key={l.id} on={sel?.kind === 'listing' && sel.id === l.id} product={p.id}
        fresh={g.hour - l.listed < 12} onClick={() => onPick({ kind: 'listing', id: l.id, product: l.product })}
        sub={`${l.seller}, listed ${ago(g.hour - l.listed)}`} price={money(l.cents)} note={`Guide ${money(guidePrice(g, p.id))}`} />
    ))}</ul> : <p class="empty">Nothing matches. New listings appear all day, so check back or clear a filter.</p>}
  </>;
}

function RowButton({ product, on, fresh, sub, price, note, onClick }:
  { product: string; on: boolean; fresh?: boolean; sub: string; price: string; note: string; onClick: () => void }) {
  const p = BY_ID.get(product)!;
  return <li><button class="row" aria-pressed={on} onClick={onClick}>
    <span class={`thumb ${p.rarity}`}><Art p={p} /></span>
    <span class="what"><b>{p.name}</b>{fresh && <em>New</em>}<span>{p.rarity === 'pack' ? 'Sealed pack' : `${p.setName}, ${RARITY[p.rarity].toLowerCase()}`}</span><span class="sub">{sub}</span></span>
    <span class="cost"><b>{price}</b><span>{note}</span></span>
  </button></li>;
}

function Cards({ g, sel, onPick }: { g: Game; sel: Selection | null; onPick: Pick }) {
  if (!g.items.length) return <p class="empty">You have nothing in your binder. Buy something from the marketplace and it lands here.</p>;
  const items = [...g.items].sort((a, b) => guidePrice(g, b.product) - guidePrice(g, a.product));
  return <ul class="rows">{items.map(it => (
    <RowButton key={it.id} product={it.product} on={sel?.kind === 'item' && sel.id === it.id}
      onClick={() => onPick({ kind: 'item', id: it.id, product: it.product })}
      sub={it.arrives > g.hour ? `In the post, arrives ${day(it.arrives)}` : BY_ID.get(it.product)!.rarity === 'pack' ? 'Ready to open' : 'In your binder'}
      price={money(guidePrice(g, it.product))} note={`You paid ${money(it.cost)}`} />
  ))}</ul>;
}

function Selling({ g, sel, onPick }: { g: Game; sel: Selection | null; onPick: Pick }) {
  const mine = myListings(g);
  if (!mine.length) return <p class="empty">You aren’t selling anything. Open “My cards”, choose one and set a price.</p>;
  return <ul class="rows">{mine.map(l => (
    <RowButton key={l.id} product={l.product} on={sel?.kind === 'listing' && sel.id === l.id}
      onClick={() => onPick({ kind: 'listing', id: l.id, product: l.product })}
      sub={`Listed ${ago(g.hour - l.listed)}, you paid ${money(l.item!.cost)}`} price={money(l.cents)} note={`Guide ${money(guidePrice(g, l.product))}`} />
  ))}</ul>;
}

function History({ g }: { g: Game }) {
  if (!g.log.length) return <p class="empty">Your purchases, deliveries and sales will be listed here.</p>;
  return <ul class="log">{g.log.map((e, i) => (
    <li key={g.log.length - i}><span>{day(e.hour)}</span><span>{e.text}</span><b>{e.cents ? (e.cents > 0 ? '+' : '') + money(e.cents) : ''}</b></li>
  ))}</ul>;
}
