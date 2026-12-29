import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { BY_ID, SETS, type Rarity } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { bulkPrice, buyPacks, guidePrice, isMine, level, myListings, openPack, packsPerWeek, sellBulk, slots, spares, type Game, type Item, type Listing } from '../engine/game';
import { Art } from './Art';
import { Backup } from './Backup';
import { Detail, type Selection } from './Detail';
import { ago, day, fullDay, inDays, money, RARITY } from './format';
import { Icon, type IconName } from './Icon';
import { Offers } from './Offers';
import { Player } from './Player';
import { Reveal } from './Reveal';
import { act, playHere, restart, setSpeed, useStore } from './store';

type Tab = 'market' | 'offers' | 'cards' | 'selling' | 'history' | 'settings';
type Pick = (s: Selection) => void;
type Open = (itemIds: number[]) => void;

const isPack = (product: string) => BY_ID.get(product)!.rarity === 'pack';
/** Everything owned: packs first, then the most valuable cards. */
const binder = (g: Game) => [...g.items].sort((a, b) =>
  Number(isPack(b.product)) - Number(isPack(a.product)) || guidePrice(g, b.product) - guidePrice(g, a.product));
const where = (g: Game, it: Item) =>
  it.arrives > g.hour ? `In the post, arrives ${day(it.arrives)}` : isPack(it.product) ? 'Ready to open' : 'In your binder';

export function App() {
  const { game: g, speed, message, elsewhere } = useStore();
  const [tab, setTab] = useState<Tab>('market');
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Selection | null>(null);
  const [seenWin, setSeenWin] = useState(g.wonAt !== null);
  const [pulled, setPulled] = useState<{ packs: Item[][]; paid: number; speed: number } | null>(null);
  // The clock waits while a pack is being opened, then carries on at the speed it had.
  const open = (itemIds: number[]) => {
    const paid = g.items.reduce((sum, x) => sum + (itemIds.includes(x.id) ? x.cost : 0), 0);
    const packs = itemIds.map(id => openPack(g, id)).filter(cards => typeof cards !== 'string');
    if (!packs.length) return void act('You don’t have that pack any more.');
    act(null);
    setPulled({ packs, paid, speed: pulled?.speed ?? speed });
    setSpeed(0); setSel(null); setTab('cards');
  };
  // Opening or closing the details can change how many cards fit in a row. Keep the chosen one in view.
  useLayoutEffect(() => document.querySelector('.list .row[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }), [sel]);
  const tabs: [Tab, string, IconName, number?][] = [
    ['market', 'Market', 'market'], ['offers', 'Offers', 'offers', g.offers.length], ['cards', 'My cards', 'cards', g.items.length],
    ['selling', 'Selling', 'tag', myListings(g).length], ['history', 'History', 'clock'], ['settings', 'Settings', 'gear'],
  ];

  return <>
    <div class="app" data-detail={sel ? '' : undefined}>
      <div class="side">
        <h1>Holo Hustle</h1>
        <nav>{tabs.map(([id, label, icon, count]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} title={label} onClick={() => setTab(id)}>
            <Icon name={icon} /><span>{label}</span>{!!count && <> <b>{count}</b></>}
          </button>
        ))}</nav>
        <Reputation g={g} />
        <section class="shelf" aria-label="Your binder">
          <h2>Your binder</h2>
          {g.items.length ? <ul>{binder(g).slice(0, 30).map(it => <li key={it.id}>
            <button aria-pressed={sel?.kind === 'item' && sel.id === it.id} onClick={() => setSel({ kind: 'item', id: it.id, product: it.product })}>
              <span class="mini"><Art p={BY_ID.get(it.product)!} /></span>
              <span><b>{BY_ID.get(it.product)!.name}</b><small>{it.arrives > g.hour ? 'In the post' : isPack(it.product) ? 'Ready to open' : money(guidePrice(g, it.product))}</small></span>
            </button></li>)}</ul> : <p>What you buy lands here.</p>}
        </section>
        <p class="legal">Unofficial fan game. See Settings.</p>
      </div>

      <main>
        <div class="top">
          <label class="search"><Icon name="search" />
            <input id="search" type="search" placeholder="Search for a card" aria-label="Search the market" value={search}
              onInput={e => { setSearch(e.currentTarget.value); setTab('market'); }} />
          </label>
        </div>
        <div class="page list">
          {tab === 'market' && <Market g={g} sel={sel} onPick={setSel} search={search} clear={() => setSearch('')} onOpen={open} />}
          {tab === 'offers' && <Offers g={g} />}
          {tab === 'cards' && <Cards g={g} sel={sel} onPick={setSel} onOpen={open} />}
          {tab === 'selling' && <Selling g={g} sel={sel} onPick={setSel} />}
          {tab === 'history' && <History g={g} />}
          {tab === 'settings' && <Settings onReset={won => { setSel(null); setSearch(''); setTab('market'); setSeenWin(won); }} />}
        </div>
      </main>

      {sel && <Detail key={`${sel.kind}${sel.id}`} g={g} sel={sel} onSelect={setSel} onOpen={id => open([id])} />}
      <Player g={g} speed={speed} />
    </div>

    {!elsewhere && pulled && <Reveal key={pulled.packs[0][0].id} g={g} {...pulled} onOpen={open}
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
  new: ['Newest first', (a: Listing, b: Listing) => b.listed - a.listed || b.id - a.id],
  low: ['Lowest price', (a: Listing, b: Listing) => a.cents - b.cents],
  high: ['Highest price', (a: Listing, b: Listing) => b.cents - a.cents],
  name: ['Name', (a: Listing, b: Listing) => BY_ID.get(a.product)!.name.localeCompare(BY_ID.get(b.product)!.name)],
} as const;

function Market({ g, sel, onPick, search, clear, onOpen }:
  { g: Game; sel: Selection | null; onPick: Pick; search: string; clear: () => void; onOpen: Open }) {
  const [set, setSet] = useState(''), [rarity, setRarity] = useState('');
  const [sort, setSort] = useState<keyof typeof SORTS>('new'), [afford, setAfford] = useState(false);
  const [loads, setLoads] = useState(0);
  const words = search.trim().toLowerCase(), plain = !words && !set && !rarity && !afford;
  const matches = (l: Listing) => {
    const p = BY_ID.get(l.product)!;
    return !isMine(l) && (!words || p.name.toLowerCase().includes(words)) && (!set || p.set === set)
      && (!rarity || p.rarity === rarity) && (!afford || l.cents <= g.cash);
  };
  // The page holds still while the clock runs, so nothing moves under the pointer.
  // New listings wait behind a button, and ones that are gone stay in place, dimmed.
  const { shown, upTo } = useMemo(
    () => ({ shown: g.listings.filter(matches).sort(SORTS[sort][1]), upTo: g.nextId }),
    [g, words, set, rarity, sort, afford, loads]);
  const live = new Set(g.listings), waiting = g.listings.filter(l => l.id >= upTo && matches(l)).length;
  const tile = (l: Listing) => (
    <Tile key={l.id} on={sel?.kind === 'listing' && sel.id === l.id} product={l.product} gone={!live.has(l)}
      badge={g.hour - l.listed < 12 ? 'New' : undefined} onClick={() => onPick({ kind: 'listing', id: l.id, product: l.product })}
      price={money(l.cents)} note={`Guide ${money(guidePrice(g, l.product))}`} />
  );

  return <>
    <div class="filters">
      <div class="chips" role="group" aria-label="Set">
        {[{ id: '', name: 'All sets' }, ...SETS].map(s => <button key={s.id} class="chip" aria-pressed={set === s.id} onClick={() => setSet(s.id)}>{s.name}</button>)}
      </div>
      <select id="rarity" aria-label="Rarity" value={rarity} onChange={e => setRarity(e.currentTarget.value)}>
        <option value="">Any rarity</option>{(Object.keys(RARITY) as Rarity[]).filter(r => r !== 'pack').map(r => <option key={r} value={r}>{RARITY[r]}</option>)}
      </select>
      <select id="sort" aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as keyof typeof SORTS)}>
        {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
      </select>
      <button class="chip" aria-pressed={afford} onClick={() => setAfford(!afford)}>I can afford</button>
    </div>
    {!g.log.some(e => e.kind === 'sold') && g.hour < 24 * 60 && <div class="tip">
      <h2>Turn $100 into $1,000</h2>
      <p>Buy packs, open them and sell the cards, which pays off on average. Or find a listing priced below its guide price and sell it for more.
        Every sale costs you a 10% fee. The clock starts when you press play.</p>
    </div>}
    {!words && !rarity && <PackStore g={g} set={set} onOpen={onOpen} />}
    <Heading title={words ? `Results for “${search.trim()}”` : rarity ? `${RARITY[rarity as Rarity]} cards` : 'All listings'}>
      <button class="fresh" disabled={!waiting} onClick={() => setLoads(n => n + 1)}>{waiting ? `Show ${waiting} new` : 'Up to date'}</button>
    </Heading>
    {shown.length ? <ul class="tiles">{shown.map(tile)}</ul>
      : <p class="empty">Nothing matches right now. New listings appear all day. {!plain && <button class="link"
        onClick={() => { clear(); setSet(''); setRarity(''); setAfford(false); }}>Clear search and filters</button>}</p>}
  </>;
}

/** The current level, and what the next one takes and brings. */
function Reputation({ g }: { g: Game }) {
  const lv = level(g), now = CONFIG.reputation[lv], next = CONFIG.reputation[lv + 1];
  const share = next ? ((g.sold - now.sold) / (next.sold - now.sold)) * 100 : 100;
  return <section class="rep" aria-label="Reputation">
    <p><b>{now.name}</b><span>Level {lv + 1}</span></p>
    <div class="goal" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(share)}><i style={{ width: `${share}%` }} /></div>
    <small>{next ? `Sell ${money(next.sold - g.sold)} more for ${packsPerWeek(lv + 1)} packs a week and ${next.slots} selling places.` : `${packsPerWeek(lv)} packs a week and ${now.slots} selling places. This is the top level for now.`}</small>
  </section>;
}

function PackStore({ g, set, onOpen }: { g: Game; set: string; onOpen: Open }) {
  const sets = SETS.filter(s => !set || s.id === set);
  const ready = g.items.filter(x => isPack(x.product) && x.arrives <= g.hour).map(x => x.id);
  return <>
    <Heading title="Pack store"><span class="muted">Next delivery in {inDays(168 - (g.hour % 168))}</span></Heading>
    <ul class="store">{sets.map(s => {
      const product = `${s.id}-pack`, each = guidePrice(g, product), left = g.store[s.id] ?? 0, can = Math.min(left, Math.floor(g.cash / each));
      const buy = (n: number) => act(buyPacks(g, s.id, n), n > 1 ? `Bought ${n} packs.` : 'Bought 1 pack.');
      return <li key={s.id} data-out={left ? undefined : ''}>
        <div class="frame"><Art p={BY_ID.get(product)!} /></div>
        <div><h3>{s.name}</h3><p><b>{money(each)}</b> <span class="muted">{left ? `${left} left` : 'Sold out'}</span></p>
          <p class="buttons"><button class="chip" disabled={can < 1} aria-label={`Buy 1 ${s.name} pack`} onClick={() => buy(1)}>Buy 1</button>
            {can > 1 && <button class="chip" aria-label={`Buy ${can} ${s.name} packs`} onClick={() => buy(can)}>Buy {can}</button>}</p></div>
      </li>;
    })}</ul>
    <p class="store-foot"><span class="muted">{packsPerWeek(level(g))} packs a week. Deliveries grow with your reputation.</span>
      <OpenPacks ready={ready} onOpen={onOpen} /></p>
  </>;
}

const OpenPacks = ({ ready, onOpen }: { ready: number[]; onOpen: Open }) => ready.length === 0 ? null : <span class="buttons">
  <button class="primary" onClick={() => onOpen([ready[0]])}>Open a pack</button>
  {ready.length > 1 && <button class="secondary" onClick={() => onOpen(ready)}>Open all {ready.length}</button>}
</span>;

const Heading = ({ title, children }: { title: string; children?: ComponentChildren }) => <div class="heading"><h2>{title}</h2>{children}</div>;

function Tile({ product, on, gone, badge, price, note, sub, onClick }:
  { product: string; on: boolean; gone?: boolean; badge?: string; price: string; note: string; sub?: string; onClick: () => void }) {
  const p = BY_ID.get(product)!;
  return <li><button class="row" aria-pressed={on} data-gone={gone ? '' : undefined} onClick={onClick}>
    <span class={`frame ${p.rarity}`}><Art p={p} />{(gone || badge) && <em>{gone ? 'Gone' : badge}</em>}</span>
    <b class="name">{p.name}</b>
    <span class="sub">{sub ?? (p.rarity === 'pack' ? 'Sealed pack' : `${p.setName}, ${RARITY[p.rarity].toLowerCase()}`)}</span>
    <span class="cost"><b>{price}</b><span>{note}</span></span>
  </button></li>;
}

function Cards({ g, sel, onPick, onOpen }: { g: Game; sel: Selection | null; onPick: Pick; onOpen: Open }) {
  const total = g.items.reduce((sum, it) => sum + guidePrice(g, it.product), 0);
  const extra = spares(g);
  return <>
    <Heading title="My cards">{g.items.length > 0 && <span class="muted">Worth {money(total)}</span>}</Heading>
    <p class="bulk"><OpenPacks ready={g.items.filter(x => isPack(x.product) && x.arrives <= g.hour).map(x => x.id)} onOpen={onOpen} /></p>
    {extra.length > 1 && <p class="bulk"><button class="secondary" onClick={() => act(sellBulk(g, extra.map(x => x.id)))}>
      Sell all {extra.length} commons and uncommons for {money(bulkPrice(g, extra))}</button>
      <span class="muted">Sells at once for 75% of the guide price, with no fee.</span></p>}
    {g.items.length ? <ul class="tiles">{binder(g).map(it => (
      <Tile key={it.id} product={it.product} on={sel?.kind === 'item' && sel.id === it.id} sub={where(g, it)}
        onClick={() => onPick({ kind: 'item', id: it.id, product: it.product })}
        price={money(guidePrice(g, it.product))} note={`You paid ${money(it.cost)}`} />
    ))}</ul> : <p class="empty">You have nothing in your binder. Buy something from the market and it lands here.</p>}
  </>;
}

function Selling({ g, sel, onPick }: { g: Game; sel: Selection | null; onPick: Pick }) {
  const mine = myListings(g);
  return <>
    <Heading title="Selling"><span class="muted">{mine.length} of {slots(g)} places used</span></Heading>
    <Reputation g={g} />
    {mine.length ? <ul class="tiles">{mine.map(l => (
      <Tile key={l.id} product={l.product} on={sel?.kind === 'listing' && sel.id === l.id} sub={`Listed ${ago(g.hour - l.listed)}`}
        onClick={() => onPick({ kind: 'listing', id: l.id, product: l.product })}
        price={money(l.cents)} note={`Guide ${money(guidePrice(g, l.product))}`} />
    ))}</ul> : <p class="empty">You aren’t selling anything. Open “My cards”, choose one and set a price.</p>}
  </>;
}

function History({ g }: { g: Game }) {
  return <>
    <Heading title="History" />
    {g.log.length ? <ul class="log">{g.log.map((e, i) => (
      <li key={g.log.length - i}><span>{day(e.hour)}</span><span>{e.text}</span><b class={e.cents > 0 ? 'up' : ''}>{e.cents ? (e.cents > 0 ? '+' : '') + money(e.cents) : ''}</b></li>
    ))}</ul> : <p class="empty">Your purchases, deliveries and sales will be listed here.</p>}
  </>;
}

function Settings({ onReset }: { onReset: (won: boolean) => void }) {
  const [asking, setAsking] = useState(false);
  return <div class="settings">
    <Heading title="Settings" />
    <section><Backup onRestored={() => onReset(true)} /></section>
    <section>
      <h3>Start over</h3>
      {asking
        ? <><p>Lose this game and start again?</p><p class="buttons"><button class="primary" onClick={() => { restart(); onReset(false); }}>Yes, start again</button>
          <button class="secondary" onClick={() => setAsking(false)}>Keep playing</button></p></>
        : <p class="buttons"><button class="secondary" onClick={() => setAsking(true)}>Start a new game</button></p>}
    </section>
    <section>
      <h3>About</h3>
      <p>Holo Hustle is free and <a href="https://github.com/c-crescent/holo-hustle">open source</a>. It is an unofficial fan game, not affiliated with Nintendo, The Pokémon Company or Wizards of the Coast.</p>
      <p>Card art loads from <a href="https://tcgdex.dev">TCGdex</a>. Prices are invented, based on today’s values from <a href="https://tcgcsv.com">TCGCSV</a>.</p>
    </section>
  </div>;
}
