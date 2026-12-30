import { useEffect, useRef, useState } from 'preact/hooks';
import { BY_ID } from '../engine/catalog';
import {
  bulkPrice, buy, collect, expectedDays, fee, feeRate, isMine, reprice, sell, sellBulk, spares, takeDown, type Game, type Item, type Listing,
} from '../engine/game';
import { Mark, PACK, TYPE } from './Art';
import { Chart } from './Chart';
import { CONFIG } from '../engine/config';
import { shiningIn } from '../engine/goals';
import { ago, day, inDays, money, parseMoney, RARITY } from './format';
import type { Auction } from '../engine/auctions';
import { worth, type Priced } from '../engine/grading';
import { offerItem } from '../engine/offers';
import { Bid, HowToSell, MyAuction } from './Auctions';
import { InCase, ToCase } from './Case';
import { Copy, Fake, Inspect } from './Inspect';
import { InNews } from './News';
import { Deal, Haggle } from './Offers';
import { Card } from './Slab';
import { act, COLLECTED, say, setSpeed, store } from './store';
import { Compare } from './Tile';

/** What the side panel shows: a listing, an auction, or something you own. */
export type Selection = { kind: 'listing' | 'item' | 'auction' | 'case'; id: number; product: string };

export function Detail({ g, sel, onSelect, onOpen }:
  { g: Game; sel: Selection; onSelect: (s: Selection | null) => void; onOpen: (itemId: number) => void }) {
  const p = BY_ID.get(sel.product)!, m = g.markets[sel.product];
  const listing = sel.kind === 'listing' ? g.listings.find(l => l.id === sel.id) : undefined;
  const item = sel.kind === 'item' ? g.items.find(i => i.id === sel.id) : undefined;
  const shown = sel.kind === 'case' ? g.shop?.counter.cards.find(i => i.id === sel.id) : undefined;
  // An auction leaves the list when it ends. Hold on to it, so the panel can still say how it went.
  const kept = useRef<Auction | undefined>(undefined);
  if (sel.kind === 'auction') kept.current = g.auctions.find(a => a.id === sel.id) ?? kept.current;
  const auction = kept.current, it = listing ?? item ?? shown ?? auction, x = { product: p.id, ...(it?.grade && { grade: it.grade, by: it.by }), ...(item?.exposed && { exposed: true as const }) };
  const offers = item || (listing && isMine(listing)) ? g.offers.filter(o => offerItem(g, o)?.product === p.id) : [];
  const copies = item ? g.items.filter(o => o.product === p.id).length : 0;
  const others = g.listings.filter(l => l.product === p.id && !isMine(l) && l.id !== sel.id).sort((a, b) => a.cents - b.cents);

  return (
    <aside class="detail" style={{ '--tone': PACK[p.rarity === 'pack' ? p.set : ''] ?? TYPE[p.type] }} aria-label={p.name}>
      <button class="close" onClick={() => onSelect(null)} aria-label="Close details">×</button>
      <div class="detail-head">
        <Card p={p} x={x} big />
        <div>
          <h2>{p.name}</h2>
          <p class="muted">{p.setName}{p.num ? ` ${p.num}` : ''}<br /><Mark r={p.rarity} /> {RARITY[p.rarity]}{copies > 1 && <><br />You have {copies}</>}</p>
          <InNews g={g} p={p} />
          <p class="guide"><span>{item?.exposed ? 'Worth' : 'Market price'}{x.grade && `, grade ${x.grade}`}</span><b>{money(worth(g, x))}</b></p>
        </div>
      </div>

      {offers.length > 0 && <section aria-label="Offers for this"><ul class="deals">{offers.map(o => <Deal key={o.id} g={g} o={o} />)}</ul></section>}
      {listing && isMine(listing) ? <Mine g={g} l={listing} onSelect={onSelect} />
        : listing ? <Buy g={g} l={listing} onSelect={onSelect} />
        : auction ? (auction.item ? <MyAuction g={g} a={auction} onSelect={onSelect} /> : <Bid key={auction.id} g={g} a={auction} />)
        : shown ? <InCase g={g} item={shown} onSelect={onSelect} />
        : item?.keep && item.arrives <= g.hour ? <Kept g={g} item={item} />
        : item?.exposed ? <Fake g={g} item={item} onGone={() => onSelect(null)} />
        : item ? <Sell g={g} item={item} onSelect={onSelect} onOpen={onOpen} />
        : <p class="gone">{sel.kind === 'listing' ? 'This one is gone. It sold or the listing ended.' : sel.kind === 'auction' ? 'This auction has ended.' : sel.kind === 'case' ? 'It isn’t in the case any more.' : 'You no longer have this.'}</p>}

      {item?.copy !== undefined && !item.exposed && !item.keep && item.arrives <= g.hour && <Copy g={g} item={item} onGone={() => onSelect(null)} />}
      {item && !(item.keep && item.arrives <= g.hour) && p.rarity !== 'pack' && <button class="secondary" onClick={() => { const says = item.keep ? 'It’s out of your collection.' : COLLECTED; act(collect(g, [item.id], !item.keep), says); }}>
        {item.keep ? 'Take it out of my collection' : 'Keep it in my collection'}</button>}
      {it && !item?.grading && <Inspect g={g} x={it} photos={listing ? !isMine(listing) : auction ? !auction.item : !!item && item.arrives > g.hour}
        item={item && item.arrives <= g.hour ? item : undefined} />}

      <Chart g={g} product={p.id} />

      <div class="facts">
        <section>
          <h3>Recent sales</h3>
          {m.sales.length ? <ul>{m.sales.slice(0, 5).map(([h, c, grade], i) => <li key={i}><b>{money(c)}{grade && <small> grade {grade}</small>}</b><span>{ago(g.hour - h)}</span></li>)}</ul>
            : <p class="muted">None yet</p>}
        </section>
        <section>
          <h3>Also for sale</h3>
          {others.length ? <ul>{others.slice(0, 5).map(l => <li key={l.id}>
            <button class="link" onClick={() => onSelect({ kind: 'listing', id: l.id, product: l.product })}>{money(l.cents)}</button><span>{l.grade ? `grade ${l.grade}, ` : ''}{l.seller}</span></li>)}</ul>
            : <p class="muted">No other copies</p>}
        </section>
      </div>
    </aside>
  );
}

function Buy({ g, l, onSelect }: { g: Game; l: Listing; onSelect: (s: Selection | null) => void }) {
  const short = l.cents - g.cash;
  // The clock waits while the player puts an offer together. Null means they aren't.
  const [paused, setPaused] = useState<number | null>(null);
  const resume = () => { if (paused) setSpeed(paused); setPaused(null); };
  useEffect(() => () => { if (paused) setSpeed(paused); }, [paused]);
  if (paused !== null) return <Haggle g={g} l={l} onClose={resume} onDone={() => {
    const it = g.items[g.items.length - 1];
    onSelect({ kind: 'item', id: it.id, product: it.product });
  }} />;
  const go = () => {
    if (act(buy(g, l.id))) {
      const it = g.items[g.items.length - 1];
      say(`Bought. It arrives in ${inDays(it.arrives - g.hour)}.`);
      onSelect({ kind: 'item', id: it.id, product: it.product });
    }
  };
  return (
    <div class="action">
      <button class="primary" disabled={short > 0} onClick={go}>Buy for {money(l.cents)}</button>
      <button class="secondary" onClick={() => { setPaused(store.speed); setSpeed(0); }}>Make an offer</button>
      <p><Compare g={g} x={l} cents={l.cents} long /></p>
      <p class="muted">{short > 0 ? `You need ${money(short)} more.` : `Sold by ${l.seller}. Ends in ${inDays(l.ends - g.hour)}.`}</p>
    </div>
  );
}

function PriceForm({ g, x, start, label, cost, onSubmit }:
  { g: Game; x: Priced; start: number; label: string; cost: number; onSubmit: (cents: number) => void }) {
  const [text, setText] = useState((start / 100).toFixed(2));
  useEffect(() => setText((start / 100).toFixed(2)), [start]);
  const cents = parseMoney(text), days = cents ? expectedDays(g, x, cents) : 0;
  return (
    <form class="action" onSubmit={e => { e.preventDefault(); if (cents !== null) onSubmit(cents); }}>
      <label for="price">Your price</label>
      <div class="price-row">
        <input id="price" inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
        <button class="primary" disabled={cents === null}>{label}</button>
      </div>
      <p class="muted">{cents === null ? 'Enter a price such as 4.50.' : <>
        You keep {money(cents - fee(g, cents))} after the {Math.round(feeRate(g) * 100)}% fee, {cents - fee(g, cents) >= cost ? 'a profit' : 'a loss'} of {money(Math.abs(cents - fee(g, cents) - cost))}.{' '}
        {days > 45 ? 'It may never sell at this price.' : `At the market price shown, it should sell in about ${inDays(days * 24)}.`}
      </>}</p>
    </form>
  );
}

function Sell({ g, item, onSelect, onOpen }:
  { g: Game; item: Item; onSelect: (s: Selection | null) => void; onOpen: (itemId: number) => void }) {
  // The first suggestion stays put while the clock runs, so it never changes under the player's hands.
  const [start] = useState(() => worth(g, item));
  if (item.arrives > g.hour)
    return <div class="action"><p><b>{item.grading ? 'Being graded.' : 'In the post.'}</b> {inDays(item.arrives - g.hour)} left, it {item.grading ? 'comes back' : 'arrives'} on {day(item.arrives)}. {item.grading ? 'With the grading fee, you’ve' : 'You'} paid {money(item.cost)}.</p></div>;
  const form = <HowToSell g={g} item={item} onSelect={onSelect}><PriceForm key={item.id} g={g} x={item} start={start} cost={item.cost} label="Put up for sale" onSubmit={cents => {
    if (act(sell(g, item.id, cents), 'It’s up for sale.')) {
      const l = g.listings[g.listings.length - 1];
      onSelect({ kind: 'listing', id: l.id, product: l.product });
    }
  }} /></HowToSell>;
  if (spares(g, [item]).length) return <>
    {form}
    <ToCase g={g} item={item} onSelect={onSelect} />
    <button class="secondary" onClick={() => act(sellBulk(g, [item.id]), 'Sold.')}>Sell right now for {money(bulkPrice(g, [item]))}</button>
  </>;
  if (BY_ID.get(item.product)!.rarity !== 'pack') return <>{form}<ToCase g={g} item={item} onSelect={onSelect} /></>;
  return <>
    <div class="action">
      <button class="primary" onClick={() => onOpen(item.id)}>Open this pack</button>
      <p class="muted">11 cards: 7 common, 3 uncommon and 1 rare. About 1 pack in 3 has a holo.{shiningIn(BY_ID.get(item.product)!.set).length > 0 && ` About 1 in ${Math.round(1 / CONFIG.pack.shiningChance)} has a shining card instead.`}</p>
    </div>
    <h3>Or sell it sealed</h3>
    {form}
  </>;
}

/** A card in the player's own collection. There is nothing here that sells it. */
const Kept = ({ g, item }: { g: Game; item: Item }) => <div class="action">
  <p><b>In your collection.</b> Nothing sells this card or trades it away. You paid {money(item.cost)}.{item.exposed && ' It’s a fake, so it’s only worth something to you.'}</p>
  <button class="secondary" onClick={() => act(collect(g, [item.id], false), 'It’s out of your collection.')}>Take it out of my collection</button>
</div>;

function Mine({ g, l, onSelect }: { g: Game; l: Listing; onSelect: (s: Selection | null) => void }) {
  return <>
    <PriceForm key={l.id} g={g} x={l} start={l.cents} cost={l.item!.cost} label="Change price"
      onSubmit={cents => act(reprice(g, l.id, cents), 'Price changed.')} />
    <button class="secondary" onClick={() => {
      if (act(takeDown(g, l.id), 'Back in your inventory.')) onSelect({ kind: 'item', id: l.item!.id, product: l.product });
    }}>Take it down</button>
    {BY_ID.get(l.product)!.rarity !== 'pack' && <button class="secondary" onClick={() => {
      if (act(takeDown(g, l.id) ?? collect(g, [l.item!.id]), COLLECTED)) onSelect({ kind: 'item', id: l.item!.id, product: l.product });
    }}>Keep it in my collection</button>}
  </>;
}
