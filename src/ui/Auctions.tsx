import { useMemo, useState } from 'preact/hooks';
import { bid, canAuction, cancelAuction, held, leading, myBids, nextBid, startAuction, type Auction } from '../engine/auctions';
import { BY_ID } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { fee, feeRate, type Game, type Item } from '../engine/game';
import { worth } from '../engine/grading';
import type { Selection } from './Detail';
import { inDays, money, parseMoney, timeLeft } from './format';
import { act, say } from './store';
import { Compare, Filters, Guide, Heading, RARITIES, Refresh, SET_IDS, Tile } from './Tile';
import { useKept } from './view';

const share = (g: Game, a: Auction) => (a.price || a.start) / worth(g, a);
const SORTS = {
  soon: ['Ending soonest', () => (a: Auction, b: Auction) => a.ends - b.ends],
  new: ['Newest first', () => (a: Auction, b: Auction) => b.listed - a.listed || b.id - a.id],
  deal: ['Lowest against market', (g: Game) => (a: Auction, b: Auction) => share(g, a) - share(g, b)],
  high: ['Most valuable', (g: Game) => (a: Auction, b: Auction) => worth(g, b) - worth(g, a)],
} as const;
const bids = (a: Auction) => a.bids === 0 ? 'No bids' : a.bids === 1 ? '1 bid' : `${a.bids} bids`;

/** One auction in a list, from another seller or the player. */
export function AuctionTile({ g, a, on, off, onPick }: { g: Game; a: Auction; on: boolean; off?: boolean; onPick: (s: Selection) => void }) {
  const over = g.hour >= a.ends, win = leading(a), mine = a.mine !== undefined;
  return <Tile x={a} on={on} off={off} faded={over && !win} good={win}
    badge={over ? (win ? 'Won' : 'Ended') : win ? 'Winning' : mine ? 'Outbid' : undefined}
    onClick={() => onPick({ kind: 'auction', id: a.id, product: a.product })}
    sub={over ? 'Auction over' : `${a.item ? 'Auction, e' : 'E'}nds in ${timeLeft(a.ends - g.hour)}`}
    price={money(a.price || a.start)} compare={<Compare g={g} x={a} cents={a.price || a.start} />} note={<>{bids(a)}, <Guide g={g} x={a} small /></>} />;
}

export function Auctions({ g, sel, onPick, search, clear }: { g: Game; sel: Selection | null; onPick: (s: Selection) => void; search: string; clear: () => void }) {
  const [set, setSet] = useKept<string>('auctions.set', '', SET_IDS), [rarity, setRarity] = useKept<string>('auctions.rarity', '', RARITIES);
  const [sort, setSort] = useKept<keyof typeof SORTS>('auctions.sort', 'soon', Object.keys(SORTS));
  const [only, setOnly] = useKept<string>('auctions.only', '');
  const [loads, setLoads] = useState(0), words = search.trim().toLowerCase(), mine = myBids(g), hold = held(g);
  const matches = (a: Auction) => {
    const p = BY_ID.get(a.product)!;
    return !a.item && (!words || p.name.toLowerCase().includes(words)) && (!set || p.set === set) && (!rarity || p.rarity === rarity) && (!only || a.mine !== undefined);
  };
  // Like the market, the page holds still. Prices change in place, and new auctions wait for a refresh.
  const { shown, upTo } = useMemo(() => ({ shown: g.auctions.filter(matches).sort(SORTS[sort][1](g)), upTo: g.nextId }), [g, words, set, rarity, sort, only, loads]);
  const waiting = only ? 0 : g.auctions.filter(a => a.id >= upTo && matches(a)).length;
  return <>
    <div class="stuck"><Filters set={set} onSet={setSet} rarity={rarity} onRarity={setRarity} sort={sort} sorts={SORTS} onSort={setSort} also={only}>
      <button class="chip" aria-pressed={!!only} onClick={() => setOnly(only ? '' : 'mine')}>My bids{mine.length ? ` (${mine.length})` : ''}</button>
    </Filters></div>
    <div class="scroll">
      <Heading title={words ? `Auctions for “${search.trim()}”` : 'Auctions'}>
        {hold > 0 && <span class="muted held">{money(hold)} held for your bids</span>}
        <Refresh waiting={waiting} what="auctions" onClick={() => setLoads(n => n + 1)} />
      </Heading>
      {shown.length ? <ul class="tiles">{shown.map(a => <AuctionTile key={a.id} g={g} a={a} on={sel?.kind === 'auction' && sel.id === a.id} onPick={onPick} />)}</ul>
        : <p class="empty">{only && !mine.length ? 'You have no open bids.' : 'Nothing matches right now.'} New auctions start every morning. {(words || set || rarity || only) && <button class="link"
          onClick={() => { clear(); setSet(''); setRarity(''); setOnly(''); }}>Clear search and filters</button>}</p>}
    </div>
  </>;
}

/** Bidding on someone's auction. */
export function Bid({ g, a }: { g: Game; a: Auction }) {
  const win = leading(a), least = win ? a.mine! + 1 : nextBid(a);
  const [text, setText] = useState((nextBid(a) / 100).toFixed(2));
  if (g.hour >= a.ends) return <div class="action"><p><b>{win ? `You won it for ${money(a.price)}.` : a.bids ? `It sold for ${money(a.price)}.` : 'It ended without bids.'}</b></p>
    {win && <p class="muted">It’s on its way to you.</p>}</div>;
  const cents = parseMoney(text), can = g.cash + (win ? a.mine! : 0);
  return <form class="action" onSubmit={e => {
    e.preventDefault();
    if (cents === null || !act(bid(g, a.id, cents))) return;
    say(leading(a) ? `You’re winning at ${money(a.price)}.` : `${a.leader} had already bid more. It’s at ${money(a.price)} now.`);
    if (!leading(a)) setText((nextBid(a) / 100).toFixed(2));
  }}>
    <p class="guide now"><span>{a.bids ? 'Current bid' : 'Starting price'}</span><b>{money(a.price || a.start)}</b></p>
    <label for="bid">{win ? 'Raise your highest bid' : 'Your highest bid'}</label>
    <div class="price-row">
      <input id="bid" inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="primary" disabled={cents === null || cents < least || cents > can}>{win ? 'Raise' : 'Place bid'}</button>
    </div>
    <p class={win ? 'up' : 'muted'} aria-live="polite">{win ? `You’re winning. Your highest bid is ${money(a.mine!)}.`
      : a.mine !== undefined ? `${a.leader} outbid you.` : a.bids ? `${bids(a)}. ${a.leader} is winning.` : 'Nobody has bid yet.'} Ends in {timeLeft(a.ends - g.hour)}.</p>
    <p class="muted">{cents !== null && cents > can ? 'You don’t have that much cash.' : cents !== null && cents < least && !win ? `Bid at least ${money(least)}.`
      : 'The site bids for you, only as much as it takes. The full amount is held while you’re winning.'}</p>
  </form>;
}

/** The player's own auction while it runs. */
export function MyAuction({ g, a, onSelect }: { g: Game; a: Auction; onSelect: (s: Selection | null) => void }) {
  if (g.hour >= a.ends) return <div class="action"><p><b>{a.bids ? `It sold for ${money(a.price)}.` : 'Nobody bid, so it’s back in your inventory.'}</b></p></div>;
  return <div class="action">
    <p class="guide now"><span>{a.bids ? 'Current bid' : 'Starting price'}</span><b>{money(a.price || a.start)}</b></p>
    <p class="muted">{a.bids ? `${bids(a)}. ${a.leader} is winning. You keep ${money(a.price - fee(g, a.price))} after the fee.` : 'Nobody has bid yet.'} Ends in {timeLeft(a.ends - g.hour)}. Many people wait for the last hours.</p>
    {!a.bids && <button class="secondary" onClick={() => {
      if (act(cancelAuction(g, a.id), 'Back in your inventory.')) onSelect({ kind: 'item', id: a.item!.id, product: a.product });
    }}>Cancel the auction</button>}
  </div>;
}

/** Choosing between a fixed price and an auction. The fixed-price form comes in as a child. */
export function HowToSell({ g, item, onSelect, children }: { g: Game; item: Item; onSelect: (s: Selection | null) => void; children: preact.ComponentChildren }) {
  const [how, setHow] = useKept<string>('sell.how', 'list', ['list', 'auction']), open = canAuction(g), auction = open && how === 'auction';
  const locked = open ? undefined : `Opens at the ${CONFIG.reputation[CONFIG.auctions.level].name} level`;
  return <div class="action">
    <div class="seg" role="group" aria-label="How to sell">
      <button aria-pressed={!auction} onClick={() => setHow('list')}>Fixed price</button>
      <button aria-pressed={auction} disabled={!open} title={locked} onClick={() => setHow('auction')}>Auction</button>
    </div>
    {auction ? <AuctionForm key={item.id} g={g} item={item} onSelect={onSelect} /> : children}
    {locked && <p class="muted">Selling by auction o{locked.slice(1)}.</p>}
  </div>;
}

function AuctionForm({ g, item, onSelect }: { g: Game; item: Item; onSelect: (s: Selection | null) => void }) {
  const [text, setText] = useState(() => (Math.max(5, Math.round(worth(g, item) * 0.4)) / 100).toFixed(2));
  const [days, setDays] = useKept<string>('sell.days', '3', CONFIG.auctions.lengths.map(String)), cents = parseMoney(text);
  return <form class="action" onSubmit={e => {
    e.preventDefault();
    if (cents !== null && act(startAuction(g, item.id, cents, Number(days)), 'Your auction has started.'))
      onSelect({ kind: 'auction', id: g.auctions[g.auctions.length - 1].id, product: item.product });
  }}>
    <label for="price">Starting price</label>
    <div class="price-row">
      <input id="price" inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="primary" disabled={cents === null}>Start auction</button>
    </div>
    <label class="auto">Runs for <select id="days" value={days} onChange={e => setDays(e.currentTarget.value)}>
      {CONFIG.auctions.lengths.map(d => <option key={d} value={d}>{inDays(d * 24)}</option>)}</select></label>
    <p class="muted">{cents === null ? 'Enter a price such as 4.50.' : cents > worth(g, item) * 0.8
      ? 'A start this high scares people off, and it may not sell.' : 'A low start and a longer auction draw more bidders. It sells to the highest one, whatever they bid.'} The fee is {Math.round(feeRate(g) * 100)}%.</p>
  </form>;
}
