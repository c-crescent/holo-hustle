import { BY_ID } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import { signs, throwAway, type Traits } from '../engine/fakes';
import type { Game, Item } from '../engine/game';
import { canGrade, canRush, companyOf, look, sendToGrade, worth } from '../engine/grading';
import { inDays, money } from './format';
import { Badge } from './Slab';
import { act } from './store';
import { useKept } from './view';

const G = CONFIG.grading;
const range = (from: number, to: number) => from === to ? `a grade ${from}` : `a grade ${from}${to - from > 1 ? ' to' : ' or'} ${to}`;

/** Anything that looks wrong with a card that could be a fake. */
export function Signs({ x, photos, known = false }: { x: Traits; photos: boolean; /** No need to say that it is a fake. */ known?: boolean }) {
  if (x.fake === undefined || x.grade) return null;
  const found = signs(x, photos), sure = found.some(s => s.sure);
  return <p class="signs" data-found={found.length ? '' : undefined}>{found.length ? <>
    {found.map(s => <b key={s.says}>{s.says}.</b>)}{' '}
    {known ? '' : sure ? 'It’s almost certainly a fake.' : 'It could be a fake, though some real cards look like this.'}
  </> : photos ? 'Nothing looks wrong in the photos.' : 'Nothing looks wrong, so it’s most likely real.'}</p>;
}

/** What the player can see of a card's condition, what a grade could make it worth, and the way to get one. */
export function Inspect({ g, x, photos = false, item }: {
  g: Game; x: { product: string; exposed?: true } & Traits; photos?: boolean; /** Set when it is in hand, so it can be sent off. */ item?: Item;
}) {
  const [by, setBy] = useKept<string>('grade.by', G.companies[0].id, G.companies.map(c => c.id)), [speed, setSpeed] = useKept<string>('grade.speed', 'normal', ['normal', 'fast']);
  if (BY_ID.get(x.product)!.rarity === 'pack' || x.exposed || x.copy !== undefined) return null;
  if (x.grade) return <section class="inspect" aria-label="Condition"><h3>Condition</h3>
    <p class="graded"><Badge x={x} /><span>Graded by {companyOf(x).name}<small>An ungraded copy is worth {money(worth(g, { product: x.product }))}</small></span></p></section>;
  const open = canGrade(g), rush = canRush(g), who = open ? companyOf({ by }) : G.companies[0], fast = rush && speed === 'fast', { fee, days } = fast ? who.fast : who;
  const { from, to, areas } = look(x.condition, photos), get = look(x.condition, photos, who), now = worth(g, x);
  const grades = Array.from({ length: get.to - get.from + 1 }, (_, i) => get.to - i);
  return <section class="inspect" aria-label="Condition">
    <h3>Condition</h3>
    <ul class="areas">{areas.map(a => <li key={a.name}><span>{a.name}</span>
      <i aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <u key={n} data-on={a.score !== null && n <= a.score ? '' : undefined} />)}</i><small>{a.says}</small></li>)}</ul>
    <Signs x={x} photos={photos} />
    <p>Looks like {range(from, to)}{photos ? ', judging by the photos' : ''}.</p>
    {item && open && <>
      <h3>Grading</h3>
      <div class="who">
        <select id="company" aria-label="Grading company" value={who.id} onChange={e => setBy(e.currentTarget.value)}>
          {G.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <div class="seg" role="group" aria-label="How fast">
          <button aria-pressed={!fast} onClick={() => setSpeed('normal')}>{inDays(who.days * 24)}</button>
          <button aria-pressed={fast} disabled={!rush} title={rush ? undefined : `Opens at the ${CONFIG.reputation[G.fastLevel].name} level`} onClick={() => setSpeed('fast')}>{inDays(who.fast.days * 24)}</button>
        </div>
      </div>
      <p class="muted">{who.says}</p>
      <button class="secondary" disabled={g.cash < fee} onClick={() => act(sendToGrade(g, item.id, who.id, fast), `Sent to ${who.name}. It’s back in ${inDays(days * 24)}.`)}>Get it graded for {money(fee)}</button>
    </>}
    <ul class="grades">{grades.map(n => { const value = worth(g, { product: x.product, grade: n, by: who.id }); return (
      <li key={n}><span><Badge x={{ grade: n, by: who.id }} />As a grade {n}</span><b class={value > now ? 'up' : ''}>{money(value)}</b></li>); })}</ul>
    {item && (open ? <p class="muted">{worth(g, { product: x.product, grade: get.to, by: who.id }) - fee > now
      ? `Ungraded, it’s worth ${money(now)}.` : 'Even the best grade it could get wouldn’t cover the fee.'}</p>
      : <p class="muted">Getting cards graded opens at the {CONFIG.reputation[G.level].name} level.</p>)}
  </section>;
}

/** A fake the player owns. It is worth nothing, but they may like it as a curiosity. */
/** A reminder that this one is a copy the player ordered. */
export const Copy = ({ g, item, onGone }: { g: Game; item: Item; onGone: () => void }) => <div class="action">
  <p><b>This is a copy you ordered.</b> About 1 in {Math.round(1 / CONFIG.copies.qualities[item.copy!].noticed)} buyers will notice, and it can’t be graded.</p>
  <button class="secondary" onClick={() => { if (act(throwAway(g, item.id), 'Thrown away.')) onGone(); }}>Throw it away</button>
</div>;

export const Fake = ({ g, item, onGone }: { g: Game; item: Item; onGone: () => void }) => <div class="action">
  <p><b>This is a fake.</b> Nobody will buy it, trade for it or grade it. You paid {money(item.cost)}.</p>
  {signs(item, false).length > 0 && <Signs x={item} photos={false} known />}
  <p class="muted">You can keep it as a curiosity.</p>
  <button class="secondary" onClick={() => { if (act(throwAway(g, item.id), 'Thrown away.')) onGone(); }}>Throw it away</button>
</div>;
