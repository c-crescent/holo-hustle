import { useId, useState } from 'preact/hooks';
import { BY_ID } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { collect, type Game, type Item } from '../engine/game';
import { worth } from '../engine/grading';
import type { Shop } from '../engine/shop';
import {
  acceptSeller, bandOf, casePrice, caseRoom, counterSeller, declineSeller, fillCase, fitsCase, growCase, putInCase, setBuying, setCasePrice, takeFromCase, type Seller,
} from '../engine/singles';
import { Mark } from './Art';
import { Card } from './Slab';
import { Doubts } from './Offers';
import type { Selection } from './Detail';
import { money, parseMoney, timeLeft } from './format';
import { act, COLLECTED } from './store';
import { Guide, Tile } from './Tile';

const S = CONFIG.singles;
/** What prices in the shop can be set to, as a percentage of the market price. */
export const PERCENTS = [80, 90, 95, 100, 105, 110, 115, 120, 125, 130, 140, 150];
const band = (i: number) => i === 0 ? `Under ${money(S.bands[0].below).replace('.00', '')}` : S.bands[i].below === Infinity ? `${money(S.bands[i - 1].below).replace('.00', '')} and up` : `${money(S.bands[i - 1].below).replace('.00', '')} to ${money(S.bands[i].below).replace('.00', '')}`;

/** The display case: what is in it, and the rules for prices and for buying cards from people. */
export function Case({ g, s, sel, onPick }: { g: Game; s: Shop; sel: Selection | null; onPick: (x: Selection | null) => void }) {
  const c = s.counter, free = caseRoom(g), ready = fitsCase(g).length;
  return <>
    <p class="bulk wraps">
      <button class="primary" disabled={!free || !ready} onClick={() => act(fillCase(g), 'Your best cards are in the case.')}>Fill the case</button>
      <button class="secondary" aria-pressed={c.fills} title="Puts your most valuable cards in every morning, while there’s room" onClick={() => { c.fills = !c.fills; act(null, c.fills ? 'The case fills itself every morning.' : 'You fill the case yourself now.'); }}>Every morning</button>
      {c.places < S.mostPlaces && <button class="secondary" disabled={g.cash < S.growCost} onClick={() => act(growCase(g), `${S.growBy} more places.`)}>{S.growBy} more places for {money(S.growCost)}</button>}
      <span class="muted">{c.cards.length} of {c.places} places used</span>
    </p>
    <div class="rules">
      {c.prices.map((p, i) => <label key={i}>{band(i)}<select value={p} onChange={e => act(setCasePrice(g, i, Number(e.currentTarget.value)))}>
        {[...new Set([...PERCENTS, p])].sort((a, b) => a - b).map(x => <option key={x} value={x}>{x}%</option>)}</select></label>)}
      <label>Buy cheap cards<select value={c.buys} onChange={e => act(setBuying(g, Number(e.currentTarget.value)))}>
        {[0, 50, 55, 60, 65, 70, 75, 80].map(x => <option key={x} value={x}>{x ? `at ${x}%` : 'Never'}</option>)}</select></label>
    </div>
    {c.cards.length ? <ul class="tiles">{[...c.cards].sort((a, b) => worth(g, b) - worth(g, a)).map(x => <Tile key={x.id} x={x} on={sel?.kind === 'case' && sel.id === x.id} onClick={() => onPick({ kind: 'case', id: x.id, product: x.product })}
      badge={s.asks.some(a => a.item === x.id) ? 'Has an offer' : undefined} good price={money(casePrice(g, x))} compare={<span class="compare">{c.prices[bandOf(worth(g, x))]}%</span>} note={<Guide g={g} x={x} />} />)}</ul>
      : <p class="empty">The case is empty. Cards worth {money(S.least)} or more sell here without a fee, and people pay a little more than online.</p>}
    <p class="muted">All percentages are of the market price. People also bring cards in. Ones worth less than {money(S.talk)} follow your buying rule. For better ones and whole collections, they wait under Offers.</p>
  </>;
}

/** In a card's details: into the case, or back out. */
export function ToCase({ g, item, onSelect }: { g: Game; item: Item; onSelect: (s: Selection | null) => void }) {
  if (!g.shop || item.arrives > g.hour || BY_ID.get(item.product)!.rarity === 'pack') return null;
  const free = caseRoom(g);
  return <button class="secondary" disabled={!free} onClick={() => { if (act(putInCase(g, [item.id]), 'It’s in your display case.')) onSelect({ kind: 'case', id: item.id, product: item.product }); }}>
    {free ? `Put it in your shop for ${money(casePrice(g, item))}` : 'Your display case is full'}</button>;
}
export function InCase({ g, item, onSelect }: { g: Game; item: Item; onSelect: (s: Selection | null) => void }) {
  return <div class="action">
    <p class="guide now"><span>In your display case for</span><b>{money(casePrice(g, item))}</b></p>
    <p class="muted">You paid {money(item.cost)}. The price follows your rule for cards worth this much.</p>
    <button class="secondary" onClick={() => { if (act(takeFromCase(g, item.id), 'Back in your inventory.')) onSelect({ kind: 'item', id: item.id, product: item.product }); }}>Take it out of the case</button>
    <button class="secondary" onClick={() => { if (act(takeFromCase(g, item.id) ?? collect(g, [item.id]), COLLECTED)) onSelect({ kind: 'item', id: item.id, product: item.product }); }}>Keep it in my collection</button>
  </div>;
}

/** Someone who wants to sell a card or a collection. */
export function SellerCard({ g, x }: { g: Game; x: Seller }) {
  const [text, setText] = useState<string | null>(null), id = useId(), cents = text === null ? null : parseMoney(text), rest = x.cards.length - x.shown;
  const shown = x.cards.slice(0, x.shown), sum = shown.reduce((n, c) => n + worth(g, c), 0), one = x.cards.length === 1;
  return <li class="deal">
    <p class="deal-top"><b>{x.from}</b><span class="muted">Leaves in {timeLeft(x.ends - g.hour)}</span></p>
    <p class="said">{x.said}</p>
    <ul class="shown">{shown.map((c, i) => { const p = BY_ID.get(c.product)!; return <li key={i} title={p.name}><Card p={p} x={c} /><small><Mark r={p.rarity} alone /> {money(worth(g, c))}</small></li>; })}
      {rest > 0 && <li class="rest"><b>+{rest}</b><small>unseen</small></li>}</ul>
    <Doubts cards={shown} />
    {text === null ? <p><b class="cash">{money(x.cash)}</b> <span class="muted">{one ? `market ${money(sum)}` : `for all ${x.cards.length}. These ${x.shown} are worth ${money(sum)}.`}</span></p>
      : <label class="gain" for={id}><b>What you’d pay</b></label>}
    {text === null ? <p class="buttons">
      <button class="primary" disabled={x.cash > g.cash} onClick={() => act(acceptSeller(g, x.id), one ? 'It’s in your inventory.' : `${x.cards.length} cards are in your inventory.`)}>{x.cash > g.cash ? 'Not enough cash' : 'Buy'}</button>
      <button class="secondary" onClick={() => setText((x.cash / 100).toFixed(2))}>Counter</button>
      <button class="secondary" onClick={() => act(declineSeller(g, x.id))}>Decline</button>
    </p> : <form class="price-row counter" onSubmit={e => {
      e.preventDefault();
      if (cents === null) return;
      const reply = counterSeller(g, x.id, cents);
      act(null, reply.said, reply.done ? undefined : 'no');
      if (!reply.done) setText(null);
    }}>
      <input id={id} inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="primary" disabled={cents === null}>Offer</button>
      <button type="button" class="secondary" onClick={() => setText(null)}>Cancel</button>
    </form>}
  </li>;
}
