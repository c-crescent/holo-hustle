import { useId, useState } from 'preact/hooks';
import { BY_ID } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { type Game, type Listing } from '../engine/game';
import {
  acceptOffer, counterOffer, declineOffer, describe, makeOffer, offerItem, offerValue, patienceLeft, sellerTaste, type Offer,
} from '../engine/offers';
import { signs, type Traits } from '../engine/fakes';
import { worth, type Priced } from '../engine/grading';
import { Card } from './Slab';
import { inDays, money, parseMoney } from './format';
import { canCopy } from '../engine/copies';
import { Copies } from './Copies';
import { Signs } from './Inspect';
import { Heading } from './Tile';
import { useKept } from './view';
import { act, say } from './store';

const MOOD = ['Done haggling', 'Losing patience', 'Thinking it over', 'Friendly'];
const Mood = ({ left }: { left: number }) => (
  <span class="mood"><i aria-hidden="true">{[1, 2, 3].map(n => <u key={n} data-on={n <= left ? '' : undefined} />)}</i>{MOOD[left]}</span>
);

/** What the two rules can be set to, as a percentage of the market price. */
const BUY_AT = [75, 80, 85, 90, 95, 100], SELL_AT = [80, 90, 95, 100, 105, 110, 120];

export function Offers({ g }: { g: Game }) {
  const [part, setPart] = useKept<string>('offers.part', 'deals', ['deals', 'copies']), open = canCopy(g) || !!g.shady, copies = open && part === 'copies';
  const parts = open && <div class="seg two" role="group" aria-label="Kinds of deals"><button aria-pressed={!copies} onClick={() => setPart('deals')}>Offers</button><button aria-pressed={copies} onClick={() => setPart('copies')}>Copies</button></div>;
  if (copies) return <><Heading title="Copies" />{parts}<Copies g={g} /></>;
  return <>
    <Heading title="Offers" />
    {parts}
    <div class="autos">
      <label class="auto">Auto-buy at<select data-on={g.autoBuy ? '' : undefined} value={g.autoBuy} onChange={e => { g.autoBuy = Number(e.currentTarget.value); act(null); }}>
        <option value="0">Off</option>{BUY_AT.map(x => <option key={x} value={x}>≤ {x}%</option>)}</select></label>
      <label class="auto">Auto-sell at<select data-on={g.autoSell ? '' : undefined} value={g.autoSell} onChange={e => { g.autoSell = Number(e.currentTarget.value); act(null); }}>
        <option value="0">Off</option>{SELL_AT.map(x => <option key={x} value={x}>≥ {x}%</option>)}</select></label>
    </div>
    <p class="muted">Percent of the market price, for new cash offers under {money(CONFIG.offers.big)}. Swaps and bigger deals wait for you. No fees here.</p>
    <div class="scroll">{g.offers.length ? <ul class="deals">{[...g.offers].reverse().map(o => <Deal key={o.id} g={g} o={o} />)}</ul>
      : <p class="empty">No offers right now. People get in touch about cards worth $1 or more, whether they’re in your inventory or up for sale.</p>}</div>
  </>;
}

const Side = ({ g, title, cards, cash }: { g: Game; title: string; cards: Priced[]; cash: number }) => (
  <div class="deal-side"><h3>{title}</h3>
    <div>{cards.map((x, i) => { const p = BY_ID.get(x.product)!; return (
      <figure key={i}><Card p={p} x={x} /><figcaption>{p.name}{x.grade && `, grade\u00a0${x.grade}`}<span>Market {money(worth(g, x))}</span></figcaption></figure>
    ); })}
      {cash > 0 && <b class="cash">{money(cash)}</b>}</div>
  </div>
);

/** Which of a stranger's cards look wrong in the photos they sent, if any do. */
export function Doubts({ cards }: { cards: ({ product: string } & Partial<Traits>)[] }) {
  const odd = cards.filter((x): x is { product: string } & Traits => x.condition !== undefined && signs(x as Traits, true).length > 0);
  return <>{odd.map((x, i) => <div key={i} class="doubt"><b>{BY_ID.get(x.product)!.name}</b><Signs x={x} photos /></div>)}</>;
}

export function Deal({ g, o }: { g: Game; o: Offer }) {
  const [text, setText] = useState<string | null>(null), id = useId();
  const item = offerItem(g, o), selling = o.item === undefined, short = -o.cash > g.cash;
  if (!selling && !item) return null;
  const cents = text === null ? null : parseMoney(text);
  const gain = offerValue(g, o) - (item ? worth(g, item) : 0);
  const ask = (e: Event) => {
    e.preventDefault();
    if (cents === null) return;
    const reply = counterOffer(g, o.id, selling ? -cents : cents);
    act(null, reply.done ? 'Deal.' : reply.said, reply.done ? undefined : 'no');
    if (!reply.done) setText(null);
  };
  return <li class="deal">
    <p class="deal-top"><b>{o.from}</b><Mood left={o.patience} /><span class="muted">Ends in {inDays(o.ends - g.hour)}</span></p>
    <p class="said">{o.said}</p>
    <div class="swap">
      <Side g={g} title="You give" cards={item ? [item] : []} cash={Math.max(0, -o.cash)} />
      <Side g={g} title="You get" cards={o.cards.map(product => ({ product }))} cash={Math.max(0, o.cash)} />
    </div>
    <Doubts cards={o.cards.map((product, i) => ({ product, ...o.looks?.[i] }))} />
    {text === null ? <p class={`gain ${gain >= 0 ? 'up' : 'muted'}`}>{gain === 0 ? 'Even at market prices' : `${money(Math.abs(gain))} ${gain > 0 ? 'better' : 'worse'} than market prices`}</p>
      : <label class="gain" for={id}><b>{selling ? 'Cash you’d pay' : o.cards.length ? 'Cash you want on top' : 'Cash you want'}</b></label>}
    {text === null ? <p class="buttons">
      <button class="primary" disabled={short} onClick={() => act(acceptOffer(g, o.id), 'Deal.')}>{short ? 'Not enough cash' : 'Accept'}</button>
      <button class="secondary" onClick={() => setText((Math.abs(o.cash) / 100).toFixed(2))}>Counter</button>
      <button class="secondary" onClick={() => act(declineOffer(g, o.id))}>Decline</button>
    </p> : <form class="price-row counter" onSubmit={ask}>
      <input id={id} inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="primary" disabled={cents === null}>Ask</button>
      <button type="button" class="secondary" onClick={() => setText(null)}>Cancel</button>
    </form>}
  </li>;
}

/** Haggling over a stranger's listing. Its two buttons take the exact place of the two that led here. */
export function Haggle({ g, l, onDone, onClose }: { g: Game; l: Listing; onDone: () => void; onClose: () => void }) {
  const [text, setText] = useState((Math.round(l.cents * 0.9) / 100).toFixed(2));
  const [picked, setPicked] = useState<number[]>([]);
  const [reply, setReply] = useState<{ said: string; more?: number } | null>(null);
  const taste = sellerTaste(g, l), left = patienceLeft(g, l), cents = text.trim() ? parseMoney(text) : 0;
  const mine = g.items.filter(x => x.arrives <= g.hour && !x.exposed && !x.keep).sort((a, b) => worth(g, b) - worth(g, a)).slice(0, 40);
  const cards = mine.filter(x => picked.includes(x.id)), total = (cents ?? 0) + cards.reduce((sum, x) => sum + worth(g, x), 0);
  const send = (cash: number) => {
    const r = makeOffer(g, l.id, cash, cards.map(x => x.id));
    act(null, undefined, r.done ? undefined : 'no');
    if (r.done) { say(`Deal. It arrives in ${inDays(g.items[g.items.length - 1].arrives - g.hour)}.`); onDone(); } else setReply(r);
  };
  return <form class="action" onSubmit={e => { e.preventDefault(); if (cents !== null) send(cents); }}>
    <button class={reply?.more !== undefined ? 'secondary' : 'primary'} disabled={left <= 0 || cents === null || cents > g.cash || total === 0}>Send offer</button>
    <button type="button" class="secondary" onClick={onClose}>Back</button>
    <div class="action haggle">
    <p class="deal-top"><b>{l.seller}</b><Mood left={left} /></p>
    <p class="said" aria-live="polite">{reply ? reply.said : `${describe(taste)}. Pays extra for those.`}</p>
    {left > 0 && <>
      {reply?.more !== undefined && cents !== null && cents + reply.more <= g.cash
        && <button type="button" class="primary" onClick={() => send(cents + reply.more!)}>Agree to {money(cents + reply.more)}{cards.length ? ' and your cards' : ''}</button>}
      <label for="offer">Cash</label>
      <input id="offer" inputMode="decimal" autocomplete="off" value={text} onInput={e => { setText(e.currentTarget.value); setReply(null); }} />
      {mine.length > 0 && <fieldset><legend>Add cards</legend><div class="picks">{mine.map(x => { const p = BY_ID.get(x.product)!; return (
        <button type="button" key={x.id} aria-pressed={picked.includes(x.id)} title={p.name} aria-label={`${p.name}${x.grade ? `, grade ${x.grade}` : ''}, market ${money(worth(g, x))}`}
          onClick={() => { setReply(null); setPicked(picked.includes(x.id) ? picked.filter(i => i !== x.id) : [...picked, x.id]); }}>
          <Card p={p} x={x} /><span>{money(worth(g, x))}</span></button>
      ); })}</div></fieldset>}
      <p class="muted">{cents === null ? 'Enter an amount such as 4.50.' : cents > g.cash ? 'You don’t have that much cash.'
        : `Your offer is worth ${money(total)} at market prices. They ask ${money(l.cents)}.`}</p>
    </>}
    </div>
  </form>;
}
