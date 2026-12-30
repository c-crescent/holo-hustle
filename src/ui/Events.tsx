import { useState } from 'preact/hooks';
import { BY_ID, nextPrint, nextSets, SETS } from '../engine/catalog';
import {
  cancel, cantPlan, EVENT_KINDS, forWish, grant, plan, planned, prizes, spare, today, turnout, type EventKind, type Regular,
} from '../engine/community';
import { CONFIG } from '../engine/config';
import { guidePrice, level, type Game } from '../engine/game';
import { describe } from '../engine/offers';
import type { Shop } from '../engine/shop';
import { Art } from './Art';
import { comes, day as dayOf, inDays, money, weekday } from './format';
import { act } from './store';

const E = CONFIG.events;
const ABOUT: Record<EventKind, string> = {
  trade: 'People bring cards to sell and look into your case. The best way to meet regulars.',
  party: 'A crowd comes in for a set that just came out or came back. Have plenty of it on the shelves.',
  cup: 'Players pay to enter and win packs from your stock.',
};

/** What happens in the next weeks, here and elsewhere. */
export function Coming({ g }: { g: Game }) {
  const now = today(g), next = nextSets(g);
  const all = [
    ...(g.cup ? [{ day: g.cup.day, title: g.cup.name, text: `${g.cup.type} cards are wanted before it` }] : []),
    ...(next.at - g.hour <= 45 * 24 ? [{ day: next.at / 24, title: comes(next.sets, next.at), text: next.sets.some(s => s.from === next.at) ? 'New cards start expensive' : 'Cards and packs get cheaper until then' }] : []),
    ...(g.shop?.club.plans ?? []).map(p => ({ day: p.day, title: E.kinds[p.kind].name, text: 'In your shop' })),
  ].sort((a, b) => a.day - b.day);
  return all.length ? <ul class="sales coming">{all.map(x => <li key={x.title + x.day}><span>{x.title}<small>{x.text}</small></span><b>{x.day === now ? 'Today' : inDays((x.day - now) * 24)}</b></li>)}</ul>
    : <p class="muted">Nothing planned in the next weeks.</p>;
}

export function Events({ g, s, onFind }: { g: Game; s: Shop; onFind: (name: string) => void }) {
  const now = today(g), days = Array.from({ length: E.ahead }, (_, i) => now + 1 + i);
  const [picked, pick] = useState(() => days.find(d => d % 7 === 5 && d - now > 2 && !planned(g, d)) ?? days[4]), [fee, setFee] = useState<number>(E.fees[1]);
  const day = Math.max(picked, now + 1), here = planned(g, day), people = (kind: EventKind) => Math.round(turnout(g, { kind, day, made: now, fee: kind === 'cup' ? fee : 0 }));
  return <div class="events">
    <section><h3>Calendar</h3>
      <ol class="month">{days.map(d => { const p = planned(g, d), sets = SETS.filter(s => nextPrint(s, d * 24 - 1) === d * 24), cup = g.cup?.day === d ? g.cup : undefined, what = [p && E.kinds[p.kind].name, sets.length > 0 && comes(sets, d * 24), cup?.name].filter(Boolean).join(', '); return <li key={d}>
        <button aria-pressed={d === day} data-plan={p ? '' : undefined} title={what || undefined} aria-label={`${weekday(d * 24)}, ${dayOf(d * 24)}${what ? `, ${what}` : ''}`} onClick={() => pick(d)}>
          <small>{weekday(d * 24)}</small><b>{dayOf(d * 24).split(' ')[1]}</b><span>{p ? 'Yours' : sets.length ? sets.some(s => s.from === d * 24) ? 'New set' : 'Set back' : cup ? 'Cup' : ''}</span></button></li>; })}</ol>
      <Coming g={g} />
      <p class="muted">Before a big tournament elsewhere, cards of one type get more expensive. They come down again after it.</p>
    </section>
    <section><h3>{weekday(day * 24)}, {dayOf(day * 24)}</h3>
      <ul class="ads">{EVENT_KINDS.map(kind => {
        const k = E.kinds[kind], locked = level(g) < k.level, no = cantPlan(g, kind, day), mine = here?.kind === kind, n = here && mine ? Math.round(turnout(g, here)) : people(kind);
        return <li key={kind} data-on={mine ? '' : undefined}>
          <p><b>{k.name}</b><span class="muted">{ABOUT[kind]} {mine ? `About ${n} people will come.` : no && !here ? no : `Costs ${money(k.cost)}. About ${n} people.`}{kind === 'cup' && !locked && ` Needs about ${prizes(n)} packs, and you have ${spare(s)}.`}</span></p>
          {mine ? <button class="chip" onClick={() => act(cancel(g, day), 'Called off.')}>Call it off</button>
            : <button class="chip" disabled={!!no || g.cash < k.cost} onClick={() => act(plan(g, kind, day, fee), `Planned for ${weekday(day * 24)}, ${dayOf(day * 24)}.`)}>{locked ? CONFIG.reputation[k.level].name : 'Plan it'}</button>}</li>;
      })}</ul>
      <p class="muted">{level(g) >= E.kinds.cup.level && <label class="auto">Tournament entry <select value={fee} disabled={here?.kind === 'cup'} onChange={e => setFee(Number(e.currentTarget.value))}>{E.fees.map(f => <option key={f} value={f}>{money(f)}</option>)}</select></label>}
        More people come on weekends, when they hear about it early, and when the last one was over a week ago.</p>
    </section>
    <section class="wide"><h3>Regulars <span class="muted">{s.club.regulars.length} of {E.mostRegulars[level(g)]}</span></h3>
      {s.club.regulars.length ? <ul class="regulars">{[...s.club.regulars].sort((a, b) => Number(!!b.wish) - Number(!!a.wish) || b.hearts - a.hearts || a.id - b.id).map(r => <Person key={r.id} g={g} r={r} onFind={onFind} />)}</ul>
        : <p class="muted">Nobody yet. Keep your shelves stocked and hold a trade night, and some people will keep coming back.</p>}
    </section>
  </div>;
}

function Person({ g, r, onFind }: { g: Game; r: Regular; onFind: (name: string) => void }) {
  const p = r.wish && BY_ID.get(r.wish.product)!, item = forWish(g, r), hearts = Math.round(r.hearts);
  return <li>
    <p class="deal-top"><b>{r.name}</b><span class="mood"><i aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <u key={n} data-on={n <= hearts ? '' : undefined} />)}</i>{['New here', 'New here', 'Comes by', 'Likes it here', 'Good friend', 'Best customer'][hearts]}</span></p>
    <p class="muted">{describe(r.taste)}. {r.visits === 1 ? '1 visit' : `${r.visits} visits`}.</p>
    {p && r.wish && <div class="wish"><span class={`frame ${p.rarity}`}><Art p={p} /></span>
      <p><b>Looking for {p.name}</b><span class="muted">{p.setName}. Pays {money(r.wish.cents)}, market {money(guidePrice(g, p.id))}. {inDays(r.wish.ends - g.hour)} left.</span></p>
      {item ? <button class="primary" onClick={() => { const says = `Sold to ${r.name} for ${money(r.wish!.cents)}.`; act(grant(g, r.id), says); }}>Sell yours</button>
        : <button class="secondary" onClick={() => onFind(p.name)}>Look for one</button>}</div>}
  </li>;
}
