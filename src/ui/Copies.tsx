import { useState } from 'preact/hooks';
import { BY_ID, out } from '../engine/catalog';
import { banned, copiesLeft, copyable, copyCost, orderCopy } from '../engine/copies';
import { CONFIG } from '../engine/config';
import { guidePrice, type Game } from '../engine/game';
import { Art } from './Art';
import { inDays, money } from './format';
import { act } from './store';

const K = CONFIG.copies;
/** Ordering copies, and how close the player is to trouble. */
export function Copies({ g }: { g: Game }) {
  const cards = out(g).products.filter(p => copyable(g, p.id)).sort((a, b) => guidePrice(g, b.id) - guidePrice(g, a.id));
  const [chosen, choose] = useState(''), [quality, setQuality] = useState(1);
  const p = BY_ID.get(cards.some(c => c.id === chosen) ? chosen : cards[0]?.id), s = g.shady, left = copiesLeft(g), q = K.qualities[quality], level = s?.suspicion ?? 0, last = (s?.bans ?? 0) >= K.bans.length;
  if (!p) return <p class="empty">No card is worth copying right now.</p>;
  const cost = copyCost(g, p.id, quality);
  return <div class="scroll"><div class="settings copies">
    <section>
      <h3>Suspicion</h3>
      <span class="meter" data-hot={level >= K.banAt * 0.6 ? '' : undefined} role="img" aria-label={`Suspicion ${Math.round(level)} of ${K.banAt}`}><i style={{ width: `${Math.min(100, (level / K.banAt) * 100)}%` }} /></span>
      <p><b>{banned(g) ? `You can’t sell on the marketplace for ${inDays(s!.until - g.hour)}.` : level < 1 ? 'Nobody suspects you.' : level < K.banAt * 0.6 ? 'Some people are talking.' : 'The marketplace is watching you.'}</b></p>
      <p>{last ? 'When the bar is full again, the marketplace throws you out for good and the game is over.' : `When the bar is full, you can’t sell on the marketplace for ${K.bans[s?.bans ?? 0]} days. The ${K.bans.length + 1}rd time ends the game.`} It empties slowly while nobody catches you.</p>
    </section>
    <section>
      <h3>Order a copy</h3>
      <p>Someone here makes copies of cards. You could sell or trade one as real. If the buyer notices, they get their money back, you lose reputation, and people get suspicious.</p>
      <div class="copy"><span class={`frame ${p.rarity}`}><Art p={p} /></span><div>
        <label>Card<select id="copy" value={p.id} onChange={e => choose(e.currentTarget.value)}>{cards.map(c => <option key={c.id} value={c.id}>{c.name}, {c.setName}, {money(guidePrice(g, c.id))}</option>)}</select></label>
        <div class="seg three" role="group" aria-label="Quality">{K.qualities.map((x, i) => <button key={x.name} aria-pressed={i === quality} onClick={() => setQuality(i)}>{x.name}</button>)}</div>
        <p class="muted">Ready in {inDays(q.days * 24)}. About 1 in {Math.round(1 / q.noticed)} buyers will notice. {left ? `${left} of ${K.aWeek} left this week.` : 'They make no more for you this week.'}</p>
        <button class="secondary" disabled={!left || cost > g.cash} onClick={() => act(orderCopy(g, p.id, quality), 'Ordered. It comes in the post.')}>Order it for {money(cost)}</button>
      </div></div>
    </section>
  </div></div>;
}
