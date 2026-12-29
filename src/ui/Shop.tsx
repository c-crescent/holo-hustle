import { useId, useState } from 'preact/hooks';
import { BY_ID, SETS } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import type { Game } from '../engine/game';
import {
  acceptAsk, addShelf, boxesAWeek, counterAsk, declineAsk, endLease, guideFor, isOpen, order, payRent, room, setHours, setPercent, setRepeat, setShelf, shelfPrice, signLease, takeBox, wholesale,
  type Ask, type Kind, type Shop as TheShop,
} from '../engine/shop';
import { Art } from './Art';
import { Floor } from './Floor';
import { clock, inDays, money, parseMoney, timeLeft } from './format';
import { act } from './store';
import { Heading } from './Tile';
import { useKept } from './view';

const S = CONFIG.shop;
const PERCENTS = [80, 90, 95, 100, 105, 110, 115, 120, 125, 130, 140, 150];
const PARTS = { shelves: 'Shelves', stock: 'Stock', offers: 'Offers', lease: 'Lease' } as const;
type Part = keyof typeof PARTS;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Shop({ g, speed }: { g: Game; speed: number }) {
  const s = g.shop, [part, setPart] = useKept<Part>('shop.part', 'stock', Object.keys(PARTS));
  if (!s) return <Pitch g={g} onSigned={() => setPart('stock')} />;
  const open = isOpen(g);
  return <>
    <Heading title="Your shop">
      <span class="muted"><b class={open ? 'up' : ''}>{s.owes ? 'Closed until the rent is paid' : open ? 'Open' : 'Closed'}</b>{!s.owes && (open ? ` until ${clock(s.closes)}` : `, opens at ${clock(s.opens)}`)}</span>
    </Heading>
    <Floor g={g} s={s} speed={speed} />
    <Day s={s} g={g} />
    <div class="seg parts" role="group" aria-label="Parts of your shop">{(Object.keys(PARTS) as Part[]).map(id => (
      <button key={id} aria-pressed={part === id} onClick={() => setPart(id)}>{PARTS[id]}{id === 'offers' && s.asks.length > 0 && <> <b>{s.asks.length}</b></>}</button>
    ))}</div>
    <div class="scroll" key={part}>
      {part === 'shelves' && <Shelves g={g} s={s} />}
      {part === 'stock' && <Stock g={g} s={s} />}
      {part === 'offers' && <Asks g={g} s={s} />}
      {part === 'lease' && <Lease g={g} s={s} />}
    </div>
  </>;
}

function Pitch({ g, onSigned }: { g: Game; onSigned: () => void }) {
  const cost = S.deposit + S.rent, short = cost - g.cash;
  return <>
    <Heading title="Open your own shop" />
    <div class="scroll"><div class="settings">
      <section>
        <p>There’s an empty shop to rent on the corner. You buy sealed boxes at {Math.round((1 - S.wholesale) * 100)}% below the guide price, choose what each shelf holds and what it costs, and customers come in while you carry on trading and opening packs. Nothing sold here has a fee.</p>
        <table class="terms"><tbody>
          <tr><th scope="row">Rent, paid every week</th><td>{money(S.rent)}</td></tr>
          <tr><th scope="row">Deposit, back when you leave</th><td>{money(S.deposit)}</td></tr>
          <tr><th scope="row">Lights and heating</th><td>{money(S.hourCost)} for each hour you’re open</td></tr>
        </tbody></table>
        <p>If you ever can’t pay the rent, the shop stays closed until you do. You won’t lose it.</p>
        <p class="buttons"><button class="primary" disabled={short > 0} onClick={() => { if (act(signLease(g), 'The shop is yours. Order your first boxes.')) onSigned(); }}>Sign the lease for {money(cost)}</button></p>
        {short > 0 && <p>You need {money(short)} more in cash.</p>}
      </section>
    </div></div>
  </>;
}

/** How the day is going, and what the last one says about the prices. */
function Day({ g, s }: { g: Game; s: TheShop }) {
  const live = s.today.costs > 0, t = live ? s.today : s.yesterday ?? s.today;
  return <dl class="day">
    <div><dt>{live ? 'Customers today' : 'Last day’s customers'}</dt><dd>{t.visitors}</dd></div>
    <div><dt>Bought</dt><dd>{t.buyers}</dd></div>
    <div><dt>Too expensive</dt><dd>{t.dear}</dd></div>
    <div><dt>Sold out</dt><dd>{t.empty}</dd></div>
    <div><dt>Sales</dt><dd>{money(t.sales)}</dd></div>
    {s.owes ? <div><dt>Rent you owe</dt><dd><button class="chip" disabled={!g.cash} onClick={() => act(payRent(g))}>Pay {money(Math.min(g.cash, s.owes))}</button></dd></div>
      : <div><dt>Rent in {inDays(s.rentDue - g.hour)}</dt><dd>{money(S.rent)}</dd></div>}
  </dl>;
}

function Shelves({ g, s }: { g: Game; s: TheShop }) {
  const both = { pack: 'packs', box: 'boxes' } as const;
  return <>
    <ul class="racks">{s.shelves.map((x, i) => <li key={i}>
      <b class="no">{i + 1}</b>
      <select aria-label={`What shelf ${i + 1} holds`} value={`${x.set} ${x.kind}`} onChange={e => { const [set, kind] = e.currentTarget.value.split(' '); act(setShelf(g, i, set, kind as Kind)); }}>
        {(['pack', 'box'] as Kind[]).map(kind => <optgroup key={kind} label={kind === 'pack' ? 'Packs' : 'Boxes'}>
          {SETS.map(o => <option key={o.id} value={`${o.id} ${kind}`}>{o.name} {both[kind]}</option>)}</optgroup>)}
      </select>
      <span class="fill"><i style={{ width: `${Math.min(100, (x.left / room(x.kind)) * 100)}%` }} /><span>{x.left} of {room(x.kind)}</span></span>
      <select aria-label={`Price on shelf ${i + 1}`} value={x.percent} onChange={e => act(setPercent(g, i, Number(e.currentTarget.value)))}>
        {[...new Set([...PERCENTS, x.percent])].sort((a, b) => a - b).map(p => <option key={p} value={p}>{money(shelfPrice(g, { ...x, percent: p }))}, {p}% of guide</option>)}
      </select>
      <span class="muted">Guide {money(guideFor(g, x.set, x.kind))}, costs you {money(Math.round(wholesale(g, x.set) / (x.kind === 'box' ? 1 : S.packsPerBox)))}</span>
    </li>)}</ul>
    <p class="store-foot"><span class="muted">Prices follow the guide by themselves. Shelves refill from the stock room when you open. More kinds of stock bring in more people.</span>
      {s.shelves.length < S.mostShelves && <button class="secondary" disabled={g.cash < S.shelfCost} onClick={() => act(addShelf(g), 'Your new shelf is in.')}>Add a shelf for {money(S.shelfCost)}</button>}</p>
  </>;
}

function Stock({ g, s }: { g: Game; s: TheShop }) {
  return <>
    <ul class="racks stock">{SETS.map(o => {
      const cost = wholesale(g, o.id), coming = s.orders.filter(x => x.set === o.id), next = coming.length ? Math.min(...coming.map(x => x.arrives)) - g.hour : 0;
      return <li key={o.id}>
        <div class="frame"><Art p={BY_ID.get(`${o.id}-pack`)!} /></div>
        <p><b>{o.name} boxes</b><span class="muted">{money(cost)}, {s.supply[o.id]} left</span></p>
        <p><b>{s.back[o.id]} in the back{s.loose[o.id] > 0 && `, ${plural(s.loose[o.id], 'pack')}`}</b><span class="muted">{coming.length ? `${coming.length} more in ${timeLeft(next)}` : 'None on the way'}</span></p>
        <select aria-label={`Weekly order of ${o.name}`} value={Math.min(s.repeat[o.id], boxesAWeek(g))} onChange={e => act(setRepeat(g, o.id, Number(e.currentTarget.value)))}>
          {Array.from({ length: boxesAWeek(g) + 1 }, (_, n) => <option key={n} value={n}>{n ? `${n} every week` : 'No weekly order'}</option>)}</select>
            <button class="chip" disabled={!s.supply[o.id] || cost > g.cash} aria-label={`Order a box of ${o.name}`} onClick={() => act(order(g, o.id), 'Ordered. It comes to the shop.')}>Order 1</button>
            <button class="chip" disabled={!s.back[o.id] || s.taken >= S.homeAWeek} title={s.taken >= S.homeAWeek ? 'You already took one home this week' : 'To open yourself'} aria-label={`Take a box of ${o.name} home`} onClick={() => act(takeBox(g, o.id), `${S.packsPerBox} packs are in your inventory.`)}>Take home</button>
      </li>;
    })}</ul>
    <p class="store-foot"><span class="muted">A box holds {S.packsPerBox} packs. The distributor gets new ones on Mondays, and weekly orders go out then, if you have the cash and can still pay the rent. You can take one box a week home to open.</span></p>
  </>;
}

function Asks({ g, s }: { g: Game; s: TheShop }) {
  return s.asks.length ? <ul class="deals">{[...s.asks].reverse().map(a => <AskCard key={a.id} g={g} a={a} s={s} />)}</ul>
    : <p class="empty">Nobody is waiting. Someone who wants a whole box but finds it too expensive may leave you an offer. For that, put boxes on a shelf.</p>;
}

function AskCard({ g, a, s }: { g: Game; a: Ask; s: TheShop }) {
  const [text, setText] = useState<string | null>(null), id = useId(), cents = text === null ? null : parseMoney(text), set = SETS.find(o => o.id === a.set)!.name;
  const has = s.back[a.set] > 0 || s.shelves.some(x => x.set === a.set && x.kind === 'box' && x.left > 0), gain = a.cash - wholesale(g, a.set);
  return <li class="deal">
    <p class="deal-top"><b>{a.from}</b><span class="muted">Leaves in {timeLeft(a.ends - g.hour)}</span></p>
    <p class="said">{a.said}</p>
    <p><b class="cash">{money(a.cash)}</b> <span class="muted">for a box of {set}, guide {money(guideFor(g, a.set, 'box'))}</span></p>
    {text === null ? <p class={`gain ${gain >= 0 ? 'up' : 'muted'}`}>{money(Math.abs(gain))} {gain >= 0 ? 'more' : 'less'} than a box costs you</p> : <label class="gain" for={id}><b>Cash you want</b></label>}
    {text === null ? <p class="buttons">
      <button class="primary" disabled={!has} onClick={() => act(acceptAsk(g, a.id), 'Deal.')}>{has ? 'Accept' : 'No box left'}</button>
      <button class="secondary" disabled={!has} onClick={() => setText((a.cash / 100).toFixed(2))}>Counter</button>
      <button class="secondary" onClick={() => act(declineAsk(g, a.id))}>Decline</button>
    </p> : <form class="price-row counter" onSubmit={e => {
      e.preventDefault();
      if (cents === null) return;
      const reply = counterAsk(g, a.id, cents);
      act(null, reply.said);
      if (!reply.done) setText(null);
    }}>
      <input id={id} inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="primary" disabled={cents === null}>Ask</button>
      <button type="button" class="secondary" onClick={() => setText(null)}>Cancel</button>
    </form>}
  </li>;
}

function Lease({ g, s }: { g: Game; s: TheShop }) {
  const [asking, setAsking] = useState(false);
  const hours = (label: string, value: number, all: number[], pick: (h: number) => void) => <select aria-label={label} value={value} onChange={e => pick(Number(e.currentTarget.value))}>{all.map(h => <option key={h} value={h}>{clock(h)}</option>)}</select>;
  return <div class="settings">
    <section><h3>Opening hours</h3>
      <p class="auto">From {hours('Opens at', s.opens, S.openFrom, h => act(setHours(g, h, s.closes)))} to {hours('Closes at', s.closes, S.openTo, h => act(setHours(g, s.opens, h)))}</p>
      <p>Each hour costs {money(S.hourCost)}. Afternoons and weekends are the busiest.</p></section>
    <section><h3>Lease</h3>
      <p>Rent is {money(S.rent)} a week. Your {money(S.deposit)} deposit comes back when you leave.</p>
      {asking ? <><p>Give up the shop? All your stock comes home as packs, and you can sign a new lease later.</p><p class="buttons"><button class="primary" onClick={() => { if (!act(endLease(g), 'You gave up the shop.')) setAsking(false); }}>Yes, give it up</button>
        <button class="secondary" onClick={() => setAsking(false)}>Keep the shop</button></p></>
        : <p class="buttons"><button class="secondary" onClick={() => setAsking(true)}>Give up the shop</button></p>}
    </section>
  </div>;
}
