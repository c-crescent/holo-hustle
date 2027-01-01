import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { myBids } from '../engine/auctions';
import { BY_ID, nextSets, out, replaced, type Rarity } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { buyPacks, guidePrice, isMine, openPack, rank, slotsUsed, type Game, type Item, type Listing } from '../engine/game';
import { owned } from '../engine/goals';
import { worth } from '../engine/grading';
import { Art, Mark } from './Art';
import { Auctions } from './Auctions';
import { Backup } from './Backup';
import { Bankrupt, Fortune, ThrownOut } from './Bank';
import { isOver } from '../engine/copies';
import { Cards, OpenPacks, Selling } from './Inventory';
import { Detail, type Selection } from './Detail';
import { comes, inDays, money, packCount, parseMoney, RARITY } from './format';
import { canLease } from '../engine/shop';
import { Icon, type IconName } from './Icon';
import { Offers } from './Offers';
import { Progress } from './Progress';
import { Player } from './Player';
import { Reveal } from './Reveal';
import { Shop } from './Shop';
import { Card } from './Slab';
import { setTaps, setVolume, tapsOn, volume, type Volume } from './sound';
import { act, playHere, restart, setSpeed, store, useStore } from './store';
import { Compare, Filters, Guide, Heading, isPack, RARITIES, Refresh, SET_IDS, Tile } from './Tile';
import { Hints, resetHints, Today } from './Today';
import { isAbout, readTopic, type Topic } from '../engine/news';
import { cardsOf, News, NewsButton } from './News';
import { keep, resetView, useBack, useKept } from './view';

type Tab = 'market' | 'news' | 'auctions' | 'offers' | 'cards' | 'selling' | 'shop' | 'progress' | 'settings';
type Pick = (s: Selection | null) => void;
type Open = (itemIds: number[]) => void;

export function App() {
  const { game: g, speed, message, elsewhere } = useStore();
  const [tab, setTab] = useState<Tab>('market');
  // Each list keeps its own search. On the other pages the box is empty, and typing in it searches the market.
  const [marketSearch, searchMarket] = useKept<string>('market.search', ''), [cardSearch, searchCards] = useKept<string>('cards.search', ''), [auctionSearch, searchAuctions] = useKept<string>('auctions.search', '');
  const [search, find, where] = tab === 'cards' ? [cardSearch, searchCards, 'your inventory'] as const : tab === 'auctions' ? [auctionSearch, searchAuctions, 'auctions'] as const
    : [tab === 'market' ? marketSearch : '', (text: string) => { searchMarket(text); setTab('market'); }, 'the market'] as const;
  const [bidsOnly, setBidsOnly] = useKept<string>('auctions.only', '');
  const [sel, setSel] = useState<Selection | null>(null);
  // The phone's back button closes the details first, then returns to the market, and only then leaves the game.
  useBack(!!sel || tab !== 'market', () => { if (sel) setSel(null); else setTab('market'); return !!sel && tab !== 'market'; });
  const [seenWin, setSeenWin] = useState(g.wonAt !== null);
  // Dialogs for things that already happened before the page opened stay away.
  const [seenFortune, setSeenFortune] = useState(g.goals.fortune !== undefined), [seenBroke, setSeenBroke] = useState(g.bankruptAt);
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
  const anew = () => { restart(); resetHints(); setSel(null); resetView(); setBidsOnly(''); setTab('market'); setSeenWin(false); setSeenFortune(false); setSeenBroke(undefined); };
  // Opening or closing the details can change how many cards fit in a row. Keep the chosen one in view.
  useLayoutEffect(() => document.querySelector('.list .row[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }), [sel]);
  const posted = g.items.filter(x => x.arrives > g.hour).sort((a, b) => a.arrives - b.arrives);
  const shop = !!g.shop || canLease(g), bids = myBids(g).length;
  const tabs: [Tab, string, IconName, number?][] = [
    ['market', 'Market', 'market'], ['auctions', 'Auctions', 'gavel', bids], ['offers', 'Offers', 'offers', g.offers.length], ['cards', 'Inventory', 'cards', g.items.length],
    ['selling', 'Selling', 'tag', slotsUsed(g)], ...(shop ? [['shop', 'Shop', 'shop', g.shop && g.shop.asks.length + g.shop.counter.sellers.length] as [Tab, string, IconName, number?]] : []), ['progress', 'Progress', 'flag'], ['settings', 'Settings', 'gear'],
  ];

  return <>
    <div class="app" data-detail={sel ? '' : undefined}>
      <div class="side">
        <h1>Holo Hustle</h1>
        <nav data-shop={shop ? '' : undefined}>{tabs.map(([id, label, icon, count]) => (
          <button key={id} aria-current={(tab === 'news' ? 'market' : tab) === id ? 'page' : undefined} data-tab={id} title={label} onClick={() => setTab(id)}>
            <Icon name={icon} /><span>{label}</span>{!!count && <> <b>{count}</b></>}
          </button>
        ))}</nav>
        <section class="shelf" aria-label="Shipping">
          <h2>Shipping</h2>
          {posted.length ? <ul>{posted.map(it => <li key={it.id}>
            <button aria-pressed={sel?.kind === 'item' && sel.id === it.id} onClick={() => setSel({ kind: 'item', id: it.id, product: it.product })}>
              <span><Card p={BY_ID.get(it.product)!} x={it} /></span>
              <span><b>{BY_ID.get(it.product)!.name}</b><small>{it.grading ? 'Being graded, ' : ''}{inDays(it.arrives - g.hour)} left</small></span>
            </button></li>)}</ul> : <p>Nothing on its way. What you buy online shows here until it arrives.</p>}
        </section>
        <p class="legal">Unofficial fan game. See Settings.</p>
      </div>

      <main>
        {tab !== 'shop' && <div class="top" data-elsewhere={['offers', 'selling', 'progress', 'settings'].includes(tab) ? '' : undefined}>
          <label class="search"><Icon name="search" />
            <input id="search" type="search" placeholder={tab === 'cards' ? 'Search your inventory' : tab === 'auctions' ? 'Search auctions' : 'Search for a card'} aria-label={`Search ${where}`} value={search}
              onInput={e => find(e.currentTarget.value)} />
          </label>
          {(tab === 'market' || tab === 'news') && <NewsButton g={g} on={tab === 'news'} onClick={() => setTab(tab === 'news' ? 'market' : 'news')} />}
          {tab === 'auctions' && <button class="fresh" aria-pressed={!!bidsOnly} onClick={() => setBidsOnly(bidsOnly ? '' : 'mine')}><Icon name="gavel" />My bids{bids ? ` (${bids})` : ''}</button>}
        </div>}
        <div class="page list" key={tab}>
          <Hints g={g} speed={speed} tab={tab} onGo={setTab} />
          {tab === 'market' && <Market g={g} sel={sel} onPick={setSel} search={search} clear={() => searchMarket('')} onOpen={open} />}
          {tab === 'news' && <News g={g} onShow={t => { showInMarket(t); searchMarket(''); setTab('market'); }} />}
          {tab === 'auctions' && <Auctions g={g} sel={sel} onPick={setSel} search={search} only={!!bidsOnly} clear={() => { searchAuctions(''); setBidsOnly(''); }} />}
          {tab === 'offers' && <Offers g={g} />}
          {tab === 'cards' && <Cards g={g} sel={sel} onPick={setSel} search={search} clear={() => searchCards('')} onOpen={open} onGo={setTab} />}
          {tab === 'selling' && <Selling g={g} sel={sel} onPick={setSel} onGo={setTab} />}
          {tab === 'shop' && <Shop g={g} speed={speed} sel={sel} onPick={setSel} onFind={name => { searchMarket(name); setTab('market'); }} />}
          {tab === 'progress' && <Progress g={g} onFind={name => { searchMarket(name); setTab('market'); }} onSettings={() => setTab('settings')} />}
          {tab === 'settings' && <Settings onBack={() => setTab('progress')} onReset={won => { if (!won) resetHints(); setSel(null); searchMarket(''); searchCards(''); searchAuctions(''); resetView(); setBidsOnly(''); setTab('market'); setSeenWin(won); setSeenFortune(won); setSeenBroke(store.game.bankruptAt); }} />}
        </div>
      </main>

      {sel && <div class="scrim" onClick={() => setSel(null)} />}
      {sel && <Detail key={`${sel.kind}${sel.id}`} g={g} sel={sel} onSelect={setSel} onOpen={id => open([id])} />}
      {!sel && <Today g={g} onGo={setTab} onOpen={open} />}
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
    {!elsewhere && !pulled && g.goals.fortune !== undefined && !seenFortune && seenWin && <Fortune g={g} onClose={() => setSeenFortune(true)} />}
    {!elsewhere && !pulled && g.bankruptAt !== undefined && g.bankruptAt !== seenBroke && <Bankrupt g={g} onClose={() => setSeenBroke(g.bankruptAt)}
      onNew={anew} />}
    {!elsewhere && isOver(g) && <ThrownOut g={g} onNew={anew} />}
    {!elsewhere && !pulled && g.wonAt !== null && !seenWin && <div class="veil"><div class="win" role="dialog" aria-modal="true" aria-label="Goal reached">
      <h2>You made it to $1,000</h2>
      <p>It took you {inDays(g.wonAt)}. {g.shop ? 'Your shop is only getting started.' : canLease(g) ? 'You’re well known enough to rent your own shop now.' : `Next, a shop of your own. You can rent one as a ${CONFIG.reputation[CONFIG.shop.level].name}.`}</p>
      <button class="primary" autofocus onClick={() => setSeenWin(true)}>Keep playing</button>
    </div></div>}
  </>;
}

const share = (g: Game, l: Listing) => l.cents / worth(g, l);
const SORTS = {
  new: ['Newest', () => (a: Listing, b: Listing) => b.listed - a.listed || b.id - a.id],
  deal: ['Best deal', (g: Game) => (a: Listing, b: Listing) => share(g, a) - share(g, b)],
  low: ['Lowest price', () => (a: Listing, b: Listing) => a.cents - b.cents],
  high: ['Highest price', () => (a: Listing, b: Listing) => b.cents - a.cents],
  name: ['Name', () => (a: Listing, b: Listing) => BY_ID.get(a.product)!.name.localeCompare(BY_ID.get(b.product)!.name)],
} as const;

/** Sets the market's filters to the cards of one story. */
function showInMarket(t: Topic) {
  for (const key of ['set', 'rarity', 'low', 'high', 'only']) keep(`market.${key}`, '');
  keep('market.about', t.about === 'all' ? '' : `${t.about}:${t.key}`);
}

function Market({ g, sel, onPick, search, clear, onOpen }:
  { g: Game; sel: Selection | null; onPick: Pick; search: string; clear: () => void; onOpen: Open }) {
  const [set, setSet] = useKept<string>('market.set', '', SET_IDS), [rarity, setRarity] = useKept<string>('market.rarity', '', RARITIES);
  const [sort, setSort] = useKept<keyof typeof SORTS>('market.sort', 'new', Object.keys(SORTS));
  const [only, setOnly] = useKept<string>('market.only', '');
  const [low, setLow] = useKept<string>('market.low', ''), [high, setHigh] = useKept<string>('market.high', '');
  // Cards of one story, chosen on the news page.
  const [about, setAbout] = useKept<string>('market.about', ''), topic = readTopic(...about.split(':', 2) as [string, string]);
  // An empty or half-typed price is no limit.
  const min = parseMoney(low) ?? 0, max = parseMoney(high) ?? Infinity;
  const [loads, setLoads] = useState(0);
  const words = search.trim().toLowerCase(), plain = !words && !set && !rarity && !min && max === Infinity && !only && !topic;
  const have = only ? owned(g) : null;
  const matches = (l: Listing) => {
    const p = BY_ID.get(l.product)!;
    return !isMine(l) && !have?.has(l.product) && (!topic || isAbout(topic, p)) && (!words || p.name.toLowerCase().includes(words)) && (!set || p.set === set)
      && (!rarity || p.rarity === rarity) && l.cents >= min && l.cents <= max;
  };
  // The page holds still while the clock runs, so nothing moves under the pointer.
  // New listings wait behind a button, and ones that are gone stay in place, dimmed.
  const { shown, upTo } = useMemo(
    () => ({ shown: g.listings.filter(matches).sort(SORTS[sort][1](g)), upTo: g.nextId }),
    [g, words, set, rarity, sort, min, max, only, about, loads]);
  const live = new Set(g.listings), waiting = g.listings.filter(l => l.id >= upTo && matches(l)).length;
  const tile = (l: Listing) => (
    <Tile key={l.id} on={sel?.kind === 'listing' && sel.id === l.id} x={l} gone={!live.has(l)}
      badge={g.hour - l.listed < 24 ? 'New' : undefined} onClick={() => onPick({ kind: 'listing', id: l.id, product: l.product })}
      price={money(l.cents)} note={<Guide g={g} x={l} />} compare={<Compare g={g} x={l} cents={l.cents} />} />
  );

  return <>
    <div class="stuck"><Filters set={set} onSet={setSet} rarity={rarity} onRarity={setRarity} sort={sort} sorts={SORTS} onSort={setSort} also={`${min}-${max}-${only}-${about}`} more={[low || high, only].filter(Boolean).length}
      lead={topic && <button class="chip topic" aria-pressed title="Show all cards again" onClick={() => setAbout('')}>{cardsOf(topic)} ×</button>}>
      <span class="range" role="group" aria-label="Price">
        <span>$</span><input id="low" inputMode="decimal" autocomplete="off" placeholder="Min" aria-label="Lowest price" value={low} onInput={e => setLow(e.currentTarget.value)} />
        <span>to $</span><input id="high" inputMode="decimal" autocomplete="off" placeholder="Max" aria-label="Highest price" value={high} onInput={e => setHigh(e.currentTarget.value)} />
      </span>
      <button class="chip" aria-pressed={!!only} title="Cards you don’t have in your inventory" onClick={() => setOnly(only ? '' : 'missing')}>Missing from my sets</button>
    </Filters></div>
    <div class="scroll">
    {!words && !rarity && (!topic || topic.about === 'set') && <PackStore g={g} set={topic?.key ?? set} onOpen={onOpen} />}
    <Heading title={words ? `Results for “${search.trim()}”` : rarity ? `${RARITY[rarity as Rarity]} cards` : 'Online listings'}>
      <Refresh waiting={waiting} what="listings" onClick={() => setLoads(n => n + 1)} />
    </Heading>
    {shown.length ? <ul class="tiles">{shown.map(tile)}</ul>
      : <p class="empty">{min > max ? 'The lowest price is above the highest.' : 'Nothing matches right now.'} New listings come in every morning. {!plain && <button class="link"
        onClick={() => { clear(); setSet(''); setRarity(''); setLow(''); setHigh(''); setOnly(''); setAbout(''); }}>Clear search and filters</button>}</p>}
    </div>
  </>;
}

function PackStore({ g, set, onOpen }: { g: Game; set: string; onOpen: Open }) {
  const next = nextSets(g), leaves = next.sets.flatMap(s => replaced(s, next.at) ?? []);
  const sets = out(g).stocked.filter(s => !set || s.id === set);
  const ready = g.items.filter(x => isPack(x.product) && x.arrives <= g.hour).map(x => x.id);
  return <>
    <Heading title="Local game shop"><span class="muted">Next restock in {inDays(168 - (g.hour % 168))}</span></Heading>
    <ul class="store">{sets.map(s => {
      const product = `${s.id}-pack`, each = guidePrice(g, product), left = g.store[s.id] ?? 0, can = Math.min(left, Math.floor(g.cash / each));
      const buy = (n: number) => act(buyPacks(g, s.id, n), n > 1 ? `Bought ${n} packs.` : 'Bought 1 pack.');
      return <li key={s.id} data-out={left ? undefined : ''}>
        <div class="frame"><Art p={BY_ID.get(product)!} /></div>
        <div><h3>{s.name}</h3><p class="muted year">{s.year}</p><p><b>{money(each)}</b> <span class="muted">{left ? `${left} left` : 'Sold out'}</span></p>
          <p class="buttons"><button class="chip" disabled={can < 1} aria-label={`Buy 1 ${s.name} pack`} onClick={() => buy(1)}>Buy 1</button>
            {can > 1 && <button class="chip" aria-label={`Buy ${can} ${s.name} packs`} onClick={() => buy(can)}>Buy {can}</button>}</p></div>
      </li>;
    })}</ul>
    <p class="store-foot"><span class="muted">{packCount(rank(g).now.packs)} of each set a week. Take them home right away. Restocks grow with your reputation.{next.at - g.hour <= 24 * 45 && <> {comes(next.sets, next.at)} in {inDays(next.at - g.hour)}{leaves.length > 0 && `, and ${leaves.map(s => s.name).join(' and ')} ${leaves.length > 1 ? 'leave' : 'leaves'} the shop then`}.</>}</span>
      <OpenPacks ready={ready} onOpen={onOpen} /></p>
  </>;
}

const VOLUMES: Record<Volume, string> = { off: 'Off', quiet: 'Quiet', on: 'Normal' };

function Settings({ onReset, onBack }: { onReset: (won: boolean) => void; onBack: () => void }) {
  const [asking, setAsking] = useState(false), [loud, setLoud] = useState(volume()), [taps, setTapping] = useState(tapsOn());
  return <div class="scroll"><div class="settings">
    <Heading title="Settings"><button class="chip small-only" onClick={onBack}>Back to Progress</button></Heading>
    <section><Backup onRestored={() => onReset(true)} /></section>
    <section>
      <h3>Start over</h3>
      {asking
        ? <><p>Lose this game and start again?</p><p class="buttons"><button class="primary" onClick={() => { restart(); onReset(false); }}>Yes, start again</button>
          <button class="secondary" onClick={() => setAsking(false)}>Keep playing</button></p></>
        : <p class="buttons"><button class="secondary" onClick={() => setAsking(true)}>Start a new game</button></p>}
    </section>
    <section>
      <h3>Sound</h3>
      <div class="buttons" role="group" aria-label="Volume">{(Object.keys(VOLUMES) as Volume[]).map(v => <button key={v} class="chip" aria-pressed={loud === v} onClick={() => { setVolume(v); setLoud(v); }}>{VOLUMES[v]}</button>)}</div>
      <p class="buttons"><button class="chip" aria-pressed={taps} disabled={loud === 'off'} onClick={() => { setTaps(!taps); setTapping(!taps); }}>{taps ? 'Menu taps are on' : 'Menu taps are off'}</button></p>
    </section>
    <section>
      <h3>Rarity signs</h3>
      <ul class="signs">{RARITIES.map(r => <li key={r}><Mark r={r} /> {RARITY[r]}</li>)}</ul>
    </section>
    <section>
      <h3>Keyboard shortcuts</h3>
      <p>Space plays or pauses the clock. 1, 2 and 3 set the speed to 1×, 3× and 8×. / goes to the search box. The arrow keys move between cards, Enter opens one and Escape closes it.</p>
    </section>
    <section>
      <h3>About</h3>
      <p>Holo Hustle is free and <a href="https://github.com/c-crescent/holo-hustle">open source</a>. It is an unofficial fan game, not affiliated with Nintendo, The Pokémon Company or Wizards of the Coast.</p>
      <p>Card art loads from <a href="https://tcgdex.dev">TCGdex</a> and <a href="https://pokemontcg.io">pokemontcg.io</a>. Prices are invented, based on today’s values from <a href="https://tcgcsv.com">TCGCSV</a>.</p>
    </section>
  </div></div>;
}
