import { BY_ID } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import type { Game, Item } from '../engine/game';
import { canGrade, look, sendToGrade, worth } from '../engine/grading';
import { inDays, money } from './format';
import { act } from './store';

const G = CONFIG.grading;
const range = (from: number, to: number) => from === to ? `a grade ${from}` : `a grade ${from}${to - from > 1 ? ' to' : ' or'} ${to}`;

/** What the player can see of a card's condition, what a grade could make it worth, and the way to get one. */
export function Inspect({ g, x, photos = false, item }: {
  g: Game; x: { product: string; condition: number; grade?: number }; photos?: boolean; /** Set when it is in hand, so it can be sent off. */ item?: Item;
}) {
  if (BY_ID.get(x.product)!.rarity === 'pack') return null;
  if (x.grade) return <section class="inspect" aria-label="Condition"><h3>Condition</h3>
    <p class="slab"><b>{x.grade}</b><span>Graded by {G.company}<small>An ungraded copy is worth {money(worth(g, { product: x.product }))}</small></span></p></section>;
  const { from, to, areas } = look(x.condition, photos), now = worth(g, x);
  const grades = Array.from({ length: to - from + 1 }, (_, i) => to - i);
  return <section class="inspect" aria-label="Condition">
    <h3>Condition</h3>
    <ul class="areas">{areas.map(a => <li key={a.name}><span>{a.name}</span>
      <i aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <u key={n} data-on={a.score !== null && n <= a.score ? '' : undefined} />)}</i><small>{a.says}</small></li>)}</ul>
    <p>Looks like {range(from, to)}{photos ? ', judging by the photos' : ''}.</p>
    <ul class="grades">{grades.map(n => { const value = worth(g, { product: x.product, grade: n }); return (
      <li key={n}><span>As a grade {n}</span><b class={value > now ? 'up' : ''}>{money(value)}</b></li>); })}</ul>
    {item && (canGrade(g) ? <>
      <button class="secondary" disabled={g.cash < G.fee} onClick={() => act(sendToGrade(g, item.id), `Sent to ${G.company}. It’s back in ${inDays(G.days * 24)}.`)}>Get it graded for {money(G.fee)}</button>
      <p class="muted">{G.company} sends it back after {inDays(G.days * 24)}. {worth(g, { product: x.product, grade: to }) - G.fee > now
        ? `Ungraded, it’s worth ${money(now)}.` : 'Even the best grade it could get wouldn’t cover the fee.'}</p>
    </> : <p class="muted">Getting cards graded opens at the {CONFIG.reputation[G.level].name} level.</p>)}
  </section>;
}
