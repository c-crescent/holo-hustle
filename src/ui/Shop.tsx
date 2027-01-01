import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { graceLeft, loanLimit, overdue, payOverdue } from '../engine/bank';
import { BY_ID, out, SETS } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { level, type Game } from '../engine/game';
import { worth } from '../engine/grading';
import {
  acceptAsk, addShelf, boxesAWeek, counterAsk, declineAsk, endLease, guideFor, isOpen, order, room, setHours, setPercent, setRepeat, setShelf, shelfPrice, setsFor, signLease, takeBox, wholesale,
  AD_KINDS, advertise, bills, lastDays, needs, orderAll, profit, setAllPercents, total, type Ask, type Kind, type Need, type Tally, type Shop as TheShop,
} from '../engine/shop';
import { Art } from './Art';
import { Bank } from './Bank';
import { Case, PERCENTS, SellerCard } from './Case';
import type { Selection } from './Detail';
import { Events } from './Events';
import { Floor } from './Floor';
import { clock, day, inDays, money, parseMoney, timeLeft } from './format';
import { Staff } from './Staff';
import { act } from './store';
import { Heading } from './Tile';
import { useKept } from './view';

const S = CONFIG.shop;
const PARTS = { shelves: 'Shelves', stock: 'Stock', case: 'Case', offers: 'Offers', events: 'Events', results: 'Results', lease: 'Manage' } as const;
type Part = keyof typeof PARTS;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Shop({ g, speed, sel, onPick, onFind }: { g: Game; speed: number; sel: Selection | null; onPick: (x: Selection | null) => void; onFind: (name: string) => void }) {
  const s = g.shop, [part, setPart] = useKept<Part>('shop.part', 'stock', Object.keys(PARTS)), [chosen, choose] = useState<number | null>(null);
  const tabs = useRef<HTMLDivElement>(null), moved = useRef(false);   // whether the player just picked a part
  const toShelf = (i: number) => { moved.current = false; choose(i); setPart('shelves'); };
  // On small screens the whole page scrolls, so picking a part brings it up to the top, where all of it can be seen.
  const go = (id: Part) => { moved.current = true; choose(null); setPart(id); };
  useLayoutEffect(() => {
    const bar = tabs.current, page = bar?.closest('.page'), on = bar?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!bar || !page || !on) return;
    bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
    if (moved.current && getComputedStyle(page).overflowY === 'auto') page.scrollTop += page.querySelector('.notice')!.getBoundingClientRect().bottom + 6 - page.getBoundingClientRect().top;
    moved.current = false;
  }, [part, !s]);
  if (!s) return <Pitch g={g} onSigned={() => setPart('stock')} />;
  const open = isOpen(g), waiting = s.asks.length + s.counter.sellers.length;
  return <>
    <Heading title="Your shop">
      <span class="muted"><b class={open ? 'up' : ''}>{s.owes ? 'Closed until the rent is paid' : open ? 'Open' : 'Closed'}</b>{!s.owes && (open ? ` until ${clock(s.closes)}` : `, opens at ${clock(s.opens)}`)}</span>
    </Heading>
    <Floor g={g} s={s} speed={speed} chosen={part === 'shelves' ? chosen : null} onShelf={toShelf} onCase={() => setPart('case')} />
    <Day s={s} g={g} />
    <Notice g={g} s={s} onPart={go} onShelf={toShelf} />
    <div class="stuck"><div class="seg parts" role="group" aria-label="Parts of your shop" ref={tabs}>{(Object.keys(PARTS) as Part[]).map(id => (
      <button key={id} aria-pressed={part === id} onClick={() => go(id)}>{PARTS[id]}{id === 'offers' && waiting > 0 && <> <b>{waiting}</b></>}</button>
    ))}</div></div>
    <div class="scroll part" key={part}>
      {part === 'shelves' && <Shelves g={g} s={s} chosen={chosen} />}
      {part === 'stock' && <Stock g={g} s={s} />}
      {part === 'case' && <Case g={g} s={s} sel={sel} onPick={onPick} />}
      {part === 'offers' && <Asks g={g} s={s} />}
      {part === 'events' && <Events g={g} s={s} onFind={onFind} />}
      {part === 'results' && <Results s={s} />}
      {part === 'lease' && <Lease g={g} s={s} />}
    </div>
  </>;
}

function Pitch({ g, onSigned }: { g: Game; onSigned: () => void }) {
  const cost = S.deposit + S.rent, short = cost - g.cash, first = out(g).stocked.reduce((sum, o) => sum + wholesale(g, o.id), 0), after = g.cash - cost - first - S.rent;
  return <>
    <Heading title="Open your own shop" />
    <div class="scroll"><div class="settings">
      <section>
        <p>There’s an empty shop to rent on the corner. You buy sealed boxes at {Math.round((1 - S.wholesale) * 100)}% below the market price, choose what each shelf holds and what it costs, and customers come in while you carry on trading and opening packs. Nothing sold here has a fee.</p>
        <table class="terms"><tbody>
          <tr><th scope="row">Rent, paid every week</th><td>{money(S.rent)}</td></tr>
          <tr><th scope="row">Deposit, back when you leave</th><td>{money(S.deposit)}</td></tr>
          <tr><th scope="row">Lights and heating</th><td>{money(S.hourCost)} for each hour you’re open</td></tr>
        </tbody></table>
        <p>If you can’t pay a bill, the shop closes until you do. After {CONFIG.loans.graceDays} days with unpaid bills you go bankrupt and lose it.</p>
        <p class="buttons"><button class="primary" disabled={short > 0} onClick={() => { if (act(signLease(g), 'The shop is yours. Order your first boxes.')) onSigned(); }}>Sign the lease for {money(cost)}</button></p>
        <p>{short > 0 ? `You need ${money(short)} more in cash.` : after < 0 ? `A box of each set costs ${money(first)} more, so you’d be ${money(-after)} short of the first boxes and the next rent. Save up a little, or take a loan.` : `You’d still have enough for a box of each set, ${money(first)}, and the next rent.`}</p>
      </section>
      {loanLimit(g) > 0 && <Bank g={g} />}
    </div></div>
  </>;
}

/** How the day is going, and what the last one says about the prices. */
function Day({ g, s }: { g: Game; s: TheShop }) {
  const live = s.today.costs > 0, t = live ? s.today : s.days.at(-1) ?? s.today;
  return <dl class="day">
    <div><dt>{live ? 'Customers today' : 'Last day’s customers'}</dt><dd>{t.visitors}</dd></div>
    <div><dt>Bought</dt><dd>{t.buyers}</dd></div>
    <div><dt>Too expensive</dt><dd>{t.dear}</dd></div>
    <div><dt>Sold out</dt><dd>{t.empty}</dd></div>
    <div><dt>Sales</dt><dd>{money(t.sales)}</dd></div>
    {s.owes ? <div><dt>Rent you owe</dt><dd>{money(s.owes)}</dd></div>
      : <div><dt>Rent in {inDays(s.rentDue - g.hour)}</dt><dd>{money(S.rent)}</dd></div>}
  </dl>;
}

/** The one thing that most needs doing, always in the same place, with a button that does it or leads there. */
function Notice({ g, s, onPart, onShelf }: { g: Game; s: TheShop; onPart: (p: Part) => void; onShelf: (i: number) => void }) {
  const all = needs(g), n = all[0], name = (set: string) => SETS.find(o => o.id === set)!.name;
  const says = (x: Need): string => {
    if (x.kind === 'owed') return `You owe ${money(overdue(g))}. You go bankrupt in ${inDays(graceLeft(g) ?? 0)}.`;
    if (x.kind === 'rent') return `Bills of ${money(bills(g, 72))} are due within 3 days, and you’re ${money(bills(g, 72) - g.cash)} short.`;
    if (x.kind === 'asks') return s.asks.length + s.counter.sellers.length === 1 ? 'Someone is waiting to make a deal.' : `${s.asks.length + s.counter.sellers.length} people are waiting to make a deal.`;
    if (x.kind === 'wish') { const r = s.club.regulars.find(o => o.id === x.regular)!; return `${r.name} wants your ${BY_ID.get(r.wish!.product)!.name} for ${money(r.wish!.cents)}.`; }
    if (x.kind === 'prizes') return `The tournament on ${day(x.day * 24)} needs about ${x.packs} packs for prizes.`;
    return x.kind === 'empty' ? `Shelf ${x.shelf + 1} is empty, and no ${name(x.set)} boxes are on the way.` : `Shelf ${x.shelf + 1} will be empty soon, and no ${name(x.set)} boxes are on the way.`;
  };
  const button = (label: string, go: () => void, off = false) => <button class="chip" disabled={off} onClick={go}>{label}</button>;
  const box = (set: string, shelf: number) => !s.supply[set] ? button('Change the shelf', () => onShelf(shelf))
    : button(`Order 1 for ${money(wholesale(g, set))}`, () => act(order(g, set), 'Ordered. It comes to the shop.'), wholesale(g, set) > g.cash);
  return <div class="notice" data-kind={n?.kind}><p>{n ? says(n) : 'Nothing needs your attention.'}{all.length > 1 && <span class="muted more"> {all.length - 1} more to look at.</span>}</p>
    {n?.kind === 'owed' && button(`Pay ${money(Math.min(g.cash, overdue(g)))}`, () => act(payOverdue(g)), !g.cash)}
    {n?.kind === 'asks' && button('See offers', () => onPart('offers'))}
    {n?.kind === 'wish' && button('See regulars', () => onPart('events'))}
    {n?.kind === 'prizes' && button('See stock', () => onPart('stock'))}
    {(n?.kind === 'empty' || n?.kind === 'low') && box(n.set, n.shelf)}
  </div>;
}

/** The last week against the one before, and what to make of it. */
function Results({ s }: { s: TheShop }) {
  if (!s.days.length) return <p class="empty">Results appear here after your first full day.</p>;
  const now = total(lastDays(s, 7)), before = s.days.length > 7 ? total(lastDays(s, 7, 7)) : null;
  const rows: [string, (t: Tally) => number][] = [['Sales', t => t.sales], ['What that stock cost you', t => -t.goods], ['Lights and heating', t => -t.costs], ['Rent', t => -t.rent], ['Advertising', t => -t.ads], ['Wages', t => -t.wages]];
  const left = now.dear + now.empty, most = Math.max(1, ...s.days.map(d => d.sales));
  const why = !now.visitors ? 'Nobody came in. Full shelves and longer hours bring people.'
    : now.empty > now.dear && now.empty > now.visitors * 0.15 ? `${now.empty} of ${now.visitors} people found nothing they wanted on the shelves. More boxes would help.`
    : now.dear > now.visitors * 0.5 ? `${now.dear} of ${now.visitors} people found it too expensive. Lower prices would sell more.`
    : now.dear < now.visitors * 0.15 && left < now.visitors * 0.3 ? `Only ${now.dear} of ${now.visitors} people found it too expensive. You could try higher prices.`
    : `${now.buyers} of ${now.visitors} people bought something, and ${now.dear} found it too expensive.`;
  const items = Object.entries(now.by).sort((a, b) => b[1].sold - a[1].sold);
  return <div class="results">
    <section><h3>Profit and loss</h3><table class="sums">
      <thead><tr><td /><th scope="col">Last {s.days.length < 7 ? plural(s.days.length, 'day') : '7 days'}</th>{before && <th scope="col">Before that</th>}</tr></thead>
      <tbody>{rows.filter(([label]) => (label !== 'Advertising' || now.ads || before?.ads) && (label !== 'Wages' || now.wages || before?.wages)).map(([label, f]) => <tr key={label}><th scope="row">{label}</th><td>{money(f(now))}</td>{before && <td>{money(f(before))}</td>}</tr>)}</tbody>
      <tfoot><tr><th scope="row">{profit(now) < 0 ? 'Loss' : 'Profit'}</th><td class={profit(now) > 0 ? 'up' : ''}>{money(Math.abs(profit(now)))}</td>{before && <td>{money(profit(before))}</td>}</tr></tfoot>
    </table><p class="muted">{why}</p></section>
    <section><h3>What sold</h3>{items.length ? <table class="sums">
      <thead><tr><td /><th scope="col">Sold</th><th scope="col">Too expensive</th></tr></thead>
      <tbody>{items.map(([key, x]) => { const [set, kind] = key.split(' '); return <tr key={key}><th scope="row">{set === 'single' ? 'Single cards' : `${SETS.find(o => o.id === set)?.name} ${kind === 'box' ? 'boxes' : 'packs'}`}</th><td>{x.sold}</td><td>{x.dear}</td></tr>; })}</tbody>
    </table> : <p class="muted">Nothing yet.</p>}
      <h3>Sales each day</h3>
      <ol class="bars" aria-label="Sales on each of the last days">{s.days.map((d, i) => { const label = `${i === s.days.length - 1 ? 'Last day' : `${s.days.length - 1 - i} ${s.days.length - 2 - i ? 'days' : 'day'} earlier`}: ${money(d.sales)} from ${plural(d.buyers, 'customer')}`;
        return <li key={i} title={label}><span class="hide">{label}</span><i style={{ height: `${Math.max(2, (d.sales / most) * 100)}%` }} /></li>; })}</ol>
      <p class="muted">The tallest is {money(most)}.</p></section>
  </div>;
}

function Shelves({ g, s, chosen }: { g: Game; s: TheShop; chosen: number | null }) {
  const week = total(lastDays(s, 7)), same = s.shelves.every(x => x.percent === s.shelves[0].percent) ? s.shelves[0].percent : '';
  useLayoutEffect(() => { if (chosen !== null) document.querySelector('.racks [data-on]')?.scrollIntoView({ block: 'nearest' }); }, [chosen]);
  const both = { pack: 'packs', box: 'boxes' } as const;
  return <>
    <ul class="racks">{s.shelves.map((x, i) => <li key={i} data-on={chosen === i ? '' : undefined}>
      <b class="no">{i + 1}</b>
      <select aria-label={`What shelf ${i + 1} holds`} value={`${x.set} ${x.kind}`} onChange={e => { const [set, kind] = e.currentTarget.value.split(' '); act(setShelf(g, i, set, kind as Kind)); }}>
        {(['pack', 'box'] as Kind[]).map(kind => <optgroup key={kind} label={kind === 'pack' ? 'Packs' : 'Boxes'}>
          {setsFor(g, s).map(o => <option key={o.id} value={`${o.id} ${kind}`}>{o.name} {both[kind]}</option>)}</optgroup>)}
      </select>
      <span class="fill"><i style={{ width: `${Math.min(100, (x.left / room(x.kind)) * 100)}%` }} /><span>{x.left} of {room(x.kind)}</span></span>
      <select aria-label={`Price on shelf ${i + 1}`} value={x.percent} onChange={e => act(setPercent(g, i, Number(e.currentTarget.value)))}>
        {[...new Set([...PERCENTS, x.percent])].sort((a, b) => a - b).map(p => <option key={p} value={p}>{money(shelfPrice(g, { ...x, percent: p }))}, {p}% of market</option>)}
      </select>
      <span class="muted"><span>You paid {money(Math.round(wholesale(g, x.set) / (x.kind === 'box' ? 1 : S.packsPerBox)))}</span><span title="In the last 7 days">{week.by[`${x.set} ${x.kind}`]?.sold ?? 0} sold, {week.by[`${x.set} ${x.kind}`]?.dear ?? 0} said no</span></span>
    </li>)}</ul>
    <p class="store-foot"><label class="auto">Price every shelf <select value={same} onChange={e => act(setAllPercents(g, Number(e.currentTarget.value)), 'Prices changed.')}>
        {same === '' && <option value="">separately</option>}{[...new Set([...PERCENTS, ...(same === '' ? [] : [same])])].sort((a, b) => a - b).map(p => <option key={p} value={p}>at {p}% of market</option>)}</select></label>
      {s.shelves.length < S.mostShelves && <button class="secondary" disabled={g.cash < S.shelfCost} onClick={() => act(addShelf(g), 'Your new shelf is in.')}>Add a shelf for {money(S.shelfCost)}</button>}</p>
    <p class="muted">Prices follow the market by themselves. Sold and turned down are for the last 7 days. Shelves refill from the stock room when you open, and more kinds of stock bring in more people.</p>
  </>;
}

function Stock({ g, s }: { g: Game; s: TheShop }) {
  const rest = out(g).stocked.reduce((sum, o) => sum + s.supply[o.id] * wholesale(g, o.id), 0);
  return <>
    <ul class="racks stock">{setsFor(g, s).map(o => {
      const cost = wholesale(g, o.id), coming = s.orders.filter(x => x.set === o.id), next = coming.length ? Math.min(...coming.map(x => x.arrives)) - g.hour : 0;
      return <li key={o.id}>
        <div class="frame"><Art p={BY_ID.get(`${o.id}-pack`)!} /></div>
        <p><b>{o.name} boxes</b><span class="muted">{out(g).stocked.includes(o) ? `${money(cost)}, ${s.supply[o.id]} left` : 'Out of print'}</span></p>
        <p><b>{s.back[o.id]} in the back{s.loose[o.id] > 0 && `, ${plural(s.loose[o.id], 'pack')}`}</b><span class="muted">{coming.length ? `${coming.length} more in ${timeLeft(next)}` : 'None on the way'}</span></p>
        <select aria-label={`Weekly order of ${o.name}`} value={Math.min(s.repeat[o.id], boxesAWeek(g))} onChange={e => act(setRepeat(g, o.id, Number(e.currentTarget.value)))}>
          {Array.from({ length: boxesAWeek(g) + 1 }, (_, n) => <option key={n} value={n}>{n ? `${n} every week` : 'No weekly order'}</option>)}</select>
            <button class="chip" disabled={!s.supply[o.id] || cost > g.cash} aria-label={`Order a box of ${o.name}`} onClick={() => act(order(g, o.id), 'Ordered. It comes to the shop.')}>Order 1</button>
            <button class="chip" disabled={!s.back[o.id] || s.taken >= S.homeAWeek} title={s.taken >= S.homeAWeek ? 'You already took one home this week' : 'To open yourself'} aria-label={`Take a box of ${o.name} home`} onClick={() => act(takeBox(g, o.id), `${S.packsPerBox} packs are in your inventory.`)}>Take home</button>
      </li>;
    })}</ul>
    {boxesAWeek(g) * out(g).stocked.length > 1 && <p class="store-foot"><button class="secondary" disabled={!rest} onClick={() => act(orderAll(g), 'Ordered. They come to the shop.')}>{rest ? `Order everything left for ${money(rest)}` : 'You ordered everything for this week'}</button></p>}
    <p class="store-foot"><span class="muted">A box holds {S.packsPerBox} packs. The distributor gets new ones on Mondays, and weekly orders go out then, if you have the cash and can still pay the rent. You can take one box a week home to open.</span></p>
  </>;
}

function Asks({ g, s }: { g: Game; s: TheShop }) {
  return s.asks.length + s.counter.sellers.length ? <ul class="deals">{[...s.counter.sellers].reverse().map(x => <SellerCard key={x.id} g={g} x={x} />)}{[...s.asks].reverse().map(a => <AskCard key={a.id} g={g} a={a} s={s} />)}</ul>
    : <p class="empty">Nobody is waiting. People come here with good cards or whole collections to sell, and to haggle over boxes and expensive singles.</p>;
}

function AskCard({ g, a, s }: { g: Game; a: Ask; s: TheShop }) {
  const [text, setText] = useState<string | null>(null), id = useId(), cents = text === null ? null : parseMoney(text), set = SETS.find(o => o.id === a.set)!.name;
  const item = s.counter.cards.find(x => x.id === a.item), cost = item ? item.cost : wholesale(g, a.set);
  const has = a.item !== undefined ? !!item : s.back[a.set] > 0 || s.shelves.some(x => x.set === a.set && x.kind === 'box' && x.left > 0), gain = a.cash - cost;
  return <li class="deal">
    <p class="deal-top"><b>{a.from}</b><span class="muted">Leaves in {timeLeft(a.ends - g.hour)}</span></p>
    <p class="said">{a.said}</p>
    <p><b class="cash">{money(a.cash)}</b> <span class="muted">for {item ? `${BY_ID.get(item.product)!.name}${item.grade ? `, grade ${item.grade}` : ''}` : `a box of ${set}`}, market {money(item ? worth(g, item) : guideFor(g, a.set, 'box'))}</span></p>
    {text === null ? <p class={`gain ${gain >= 0 ? 'up' : 'muted'}`}>{money(Math.abs(gain))} {gain >= 0 ? 'more' : 'less'} than {item ? 'you paid' : 'a box costs you'}</p> : <label class="gain" for={id}><b>Cash you want</b></label>}
    {text === null ? <p class="buttons">
      <button class="primary" disabled={!has} onClick={() => act(acceptAsk(g, a.id), 'Deal.')}>{has ? 'Accept' : 'Sold already'}</button>
      <button class="secondary" disabled={!has} onClick={() => setText((a.cash / 100).toFixed(2))}>Counter</button>
      <button class="secondary" onClick={() => act(declineAsk(g, a.id))}>Decline</button>
    </p> : <form class="price-row counter" onSubmit={e => {
      e.preventDefault();
      if (cents === null) return;
      const reply = counterAsk(g, a.id, cents);
      act(null, reply.said, reply.done ? undefined : 'no');
      if (!reply.done) setText(null);
    }}>
      <input id={id} inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="primary" disabled={cents === null}>Ask</button>
      <button type="button" class="secondary" onClick={() => setText(null)}>Cancel</button>
    </form>}
  </li>;
}

const ADS = { flyers: 'More people come in.', magazine: 'Many more people come in, and more of them want a whole box.', sale: `Every price is ${Math.round((1 - CONFIG.ads.sale.price) * 100)}% lower, and a crowd comes in.` };
function Lease({ g, s }: { g: Game; s: TheShop }) {
  const [asking, setAsking] = useState(false);
  const hours = (label: string, value: number, all: number[], pick: (h: number) => void) => <select aria-label={label} value={value} onChange={e => pick(Number(e.currentTarget.value))}>{all.map(h => <option key={h} value={h}>{clock(h)}</option>)}</select>;
  return <div class="settings">
    <Staff g={g} s={s} />
    <section><h3>Opening hours</h3>
      <p class="auto">From {hours('Opens at', s.opens, S.openFrom, h => act(setHours(g, h, s.closes)))} to {hours('Closes at', s.closes, S.openTo, h => act(setHours(g, s.opens, h)))}</p>
      <p>Each hour costs {money(S.hourCost)}. Afternoons and weekends are the busiest.</p></section>
    <section><h3>Advertising</h3>
      <ul class="ads">{AD_KINDS.map(kind => { const a = CONFIG.ads[kind], runs = s.ad?.kind === kind, locked = level(g) < a.level; return <li key={kind} data-on={runs ? '' : undefined}>
        <p><b>{a.name}</b><span class="muted">{ADS[kind]} {money(a.cost)} for {a.days} days.</span></p>
        <button class="chip" disabled={!!s.ad || locked || g.cash < a.cost} title={locked ? `Opens at the ${CONFIG.reputation[a.level].name} level` : s.ad ? 'One campaign at a time' : undefined} onClick={() => act(advertise(g, kind), `${a.name} started.`)}>{runs ? `${timeLeft(s.ad!.ends - g.hour)} left` : locked ? CONFIG.reputation[a.level].name : 'Start'}</button></li>; })}</ul>
      <p>One campaign runs at a time. People who find nothing on the shelves were money wasted.</p></section>
    <Bank g={g} />
    <section><h3>Lease</h3>
      <p>Rent is {money(S.rent)} a week. Your {money(S.deposit)} deposit comes back when you leave{s.owes ? ', less the rent you owe' : ''}.</p>
      {asking ? <><p>Give up the shop? All your stock comes home as packs, and you can sign a new lease later.</p><p class="buttons"><button class="primary" onClick={() => { if (!act(endLease(g), 'You gave up the shop.')) setAsking(false); }}>Yes, give it up</button>
        <button class="secondary" onClick={() => setAsking(false)}>Keep the shop</button></p></>
        : <p class="buttons"><button class="secondary" onClick={() => setAsking(true)}>Give up the shop</button></p>}
    </section>
  </div>;
}
