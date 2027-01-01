import { useEffect, useState } from 'preact/hooks';
import { BY_ID, isHolo, type Product, type Rarity } from '../engine/catalog';
import { bulkPrice, guidePrice, sellBulk, spares, type Game, type Item } from '../engine/game';
import { Art, Mark, picture } from './Art';
import { money, RARITY } from './format';
import { play } from './sound';
import { act } from './store';

/** The rarest cards, which get the longer chime. */
const TOP: Rarity[] = ['illustration', 'ultra', 'secret'];

/** Shows the cards from a pack one at a time, then together. Several packs go straight to their best cards. */
export function Reveal({ g, packs, paid, onOpen, onClose }:
  { g: Game; packs: Item[][]; paid: number; onOpen: (itemIds: number[]) => void; onClose: () => void }) {
  const cards = packs.flat(), many = packs.length > 1;
  const [at, setAt] = useState(many ? cards.length : 0);
  const products = cards.map(c => BY_ID.get(c.product)!), done = at >= cards.length;
  const lucky = (p: Product) => isHolo(p.rarity);
  const worth = cards.reduce((sum, c) => sum + guidePrice(g, c.product), 0);
  const extra = spares(g).filter(x => cards.some(c => c.id === x.id));
  const waiting = g.items.filter(x => BY_ID.get(x.product)!.rarity === 'pack' && x.arrives <= g.hour);

  // Fetch the pictures ahead of time, so each card is there when it turns over.
  useEffect(() => { if (!many) for (const p of products) if (p.art) new Image().src = picture(p, true)!; }, []);
  const shown = done ? many ? products : [] : [products[at]];
  useEffect(() => {
    if (!shown.length) return;
    const sound = shown.some(p => TOP.includes(p.rarity)) ? 'secret' : shown.some(lucky) ? 'holo' : 'flick';
    // The first one waits until the foil is torn.
    const timer = setTimeout(() => play(sound), at === 0 || many ? 350 : 0);
    return () => clearTimeout(timer);
  }, [at]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done ? onClose() : setAt(cards.length); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [done, onClose]);

  // For several packs, show everything rare or better, best first.
  const best = many ? products.filter(p => p.rarity !== 'common' && p.rarity !== 'uncommon').sort((a, b) => guidePrice(g, b.id) - guidePrice(g, a.id)) : products;
  if (done) return (
    <div class="veil"><div class="reveal" role="dialog" aria-modal="true" aria-label="Pack opened">
      <h2>{many ? `Your ${packs.length} packs are` : 'Your pack is'} worth {money(worth)}</h2>
      <p>You paid {money(paid)}. {many ? 'These are the rares. All the cards are' : 'The cards are'} in your inventory.</p>
      <ul class="pulls">{best.map((p, i) => (
        <li key={i}><div class={`frame ${p.rarity}`}><Art p={p} /></div><Mark r={p.rarity} alone /> {money(guidePrice(g, p.id))}</li>
      ))}</ul>
      {extra.length > 0 ? <button class="secondary" onClick={() => act(sellBulk(g, extra.map(x => x.id)))}>
        Sell the {extra.length} commons and uncommons for {money(bulkPrice(g, extra))}</button>
        : <p>Commons and uncommons sold{g.keepOne && ', except one of each'}. {many ? 'The rares are' : `Your ${products[products.length - 1].name} is`} in your inventory.</p>}
      <div class="reveal-buttons">
        {waiting.length > 0 && <button class="secondary" onClick={() => onOpen([waiting[0].id])}>Open another ({waiting.length} left)</button>}
        <button class="primary" ref={focus} onClick={onClose}>Done</button>
      </div>
    </div></div>
  );

  const p = products[at];
  return (
    <div class="veil"><div class="reveal" role="dialog" aria-modal="true" aria-label="Opening a pack">
      <p>Card {at + 1} of {cards.length}</p>
      <div key={at} class={`frame reveal-card ${p.rarity}`}><Art p={p} big /></div>
      <div aria-live="polite">
        <h2>{p.name}</h2>
        <p><Mark r={p.rarity} /> {RARITY[p.rarity]}, market price {money(guidePrice(g, p.id))}</p>
      </div>
      <button class="primary" ref={focus} onClick={() => setAt(at + 1)}>{at + 1 < cards.length ? 'Next card' : 'See all cards'}</button>
      <button class="link" style={{ visibility: at + 1 < cards.length ? 'visible' : 'hidden' }} onClick={() => setAt(cards.length)}>Skip to the end</button>
    </div></div>
  );
}

/** Moves keyboard focus to the main button when it first appears. */
const focus = (el: HTMLButtonElement | null) => el?.focus();
