import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { BY_ID } from '../engine/catalog';
import {
  atShare, bulkPrice, fee, guidePrice, myListings, repriceMany, sellBulk, sellMany, slots, spares, type Game, type Item,
} from '../engine/game';
import type { Selection } from './Detail';
import { ago, inDays, money } from './format';
import { act } from './store';
import { Compare, Filters, Guide, Heading, isPack, Tile } from './Tile';

export interface Stack { key: string; product: string; items: Item[]; waiting: boolean }
/** Everything owned, with copies of the same card together. Copies still in the post stay apart. */
export function stacks(g: Game): Stack[] {
  const all = new Map<string, Stack>();
  for (const it of g.items) {
    const waiting = it.arrives > g.hour, key = `${it.product}${waiting ? it.id : ''}`;
    const s = all.get(key);
    if (s) s.items.push(it); else all.set(key, { key, product: it.product, items: [it], waiting });
  }
  return [...all.values()].sort((a, b) => packsFirst(a, b) || byValue(g)(a, b));
}
const packsFirst = (a: Stack, b: Stack) => Number(isPack(b.product)) - Number(isPack(a.product));
const byValue = (g: Game) => (a: Stack, b: Stack) => guidePrice(g, b.product) - guidePrice(g, a.product);
const newest = (s: Stack) => s.items[s.items.length - 1].id;
const paid = (s: Stack) => Math.round(s.items.reduce((sum, x) => sum + x.cost, 0) / s.items.length);

const SORTS = {
  value: ['Most valuable', byValue],
  new: ['Newest first', () => (a: Stack, b: Stack) => newest(b) - newest(a)],
  gain: ['Biggest gain', (g: Game) => (a: Stack, b: Stack) => guidePrice(g, b.product) - paid(b) - guidePrice(g, a.product) + paid(a)],
  copies: ['Most copies', () => (a: Stack, b: Stack) => b.items.length - a.items.length],
  name: ['Name', () => (a: Stack, b: Stack) => BY_ID.get(a.product)!.name.localeCompare(BY_ID.get(b.product)!.name)],
} as const;

type Props = { g: Game; sel: Selection | null; onPick: (s: Selection | null) => void };

export function Cards({ g, sel, onPick, search, clear, onOpen }: Props & { search: string; clear: () => void; onOpen: (itemIds: number[]) => void }) {
  const [set, setSet] = useState(''), [rarity, setRarity] = useState(''), [sort, setSort] = useState<keyof typeof SORTS>('value');
  // Ids of the cards being picked to list together, or null when not picking.
  const [picked, setPicked] = useState<number[] | null>(null);
  const words = search.trim().toLowerCase();
  const can = (s: Stack) => !s.waiting && !isPack(s.product);
  const shown = stacks(g).filter(s => {
    const p = BY_ID.get(s.product)!;
    return (!words || p.name.toLowerCase().includes(words)) && (!set || p.set === set) && (!rarity || p.rarity === rarity);
  }).sort((a, b) => packsFirst(a, b) || SORTS[sort][1](g)(a, b));
  const chosen = picked ? g.items.filter(x => picked.includes(x.id)) : [];
  const total = g.items.reduce((sum, it) => sum + guidePrice(g, it.product), 0), extra = spares(g), free = slots(g) - myListings(g).length;
  // Each tap picks one more copy. After the last copy, the next tap clears them.
  const tap = (s: Stack) => {
    const ids = s.items.map(x => x.id), next = ids.find(id => !picked!.includes(id));
    setPicked(next === undefined ? picked!.filter(id => !ids.includes(id)) : [...picked!, next]);
  };
  const best = shown.filter(can).sort(byValue(g)).flatMap(s => s.items.map(x => x.id)).slice(0, Math.max(0, free));

  return <>
    <Heading title={words ? `Inventory matching “${search.trim()}”` : 'Inventory'}>{g.items.length > 0 && <span class="muted">Worth {money(total)}</span>}</Heading>
    <div class="stuck">{g.items.length > 0 && <Filters set={set} onSet={setSet} rarity={rarity} onRarity={setRarity} sort={sort} sorts={SORTS} onSort={setSort} />}</div>
    {picked && <Together label="List" n={chosen.length} hint={`Tap cards to pick them. You have ${free} selling ${free === 1 ? 'place' : 'places'} free.`} blocked={chosen.length > free}
      total={percent => chosen.reduce((sum, x) => { const c = atShare(g, x.product, percent); return sum + c - fee(c); }, 0)}
      onDone={() => setPicked(null)} onGo={percent => act(sellMany(g, chosen.map(x => x.id), percent), `${chosen.length === 1 ? '1 card is' : `${chosen.length} cards are`} up for sale.`)}>
      {best.length > 0 && <button class="secondary" onClick={() => setPicked(best)}>Pick the best {best.length}</button>}
    </Together>}
    {g.items.length > 0 && <p class="bulk">
      <OpenPacks ready={g.items.filter(x => isPack(x.product) && x.arrives <= g.hour).map(x => x.id)} onOpen={onOpen} />
      <button class="secondary" aria-pressed={!!picked} disabled={!stacks(g).some(can)} onClick={() => { onPick(null); setPicked(picked ? null : []); }}>List several</button>
      {extra.length > 1 && <button class="secondary" disabled={!!picked} onClick={() => act(sellBulk(g, extra.map(x => x.id)))}>
        Sell all {extra.length} commons and uncommons for {money(bulkPrice(g, extra))}</button>}
      {extra.length > 1 && <span class="muted" title="Selling them together is instant, at 75% of the guide price and with no fee.">Instant, at 75% of guide with no fee.</span>}
    </p>}
    <div class="scroll">{shown.length ? <ul class="tiles">{shown.map(s => {
      const n = s.items.length, took = picked ? s.items.filter(x => picked.includes(x.id)).length : 0, it = s.items[0];
      return <Tile key={s.key} product={s.product} off={!!picked && !can(s)} on={picked ? took > 0 : sel?.kind === 'item' && s.items.some(x => x.id === sel.id)}
        badge={took ? (n > 1 ? `${took} of ${n} picked` : 'Picked') : n > 1 ? `${n} copies` : undefined}
        sub={s.waiting ? `In the post, ${inDays(it.arrives - g.hour)} left` : isPack(s.product) ? 'Ready to open' : undefined}
        onClick={() => picked ? tap(s) : onPick({ kind: 'item', id: it.id, product: s.product })}
        price={money(guidePrice(g, s.product))} note={`Paid ${money(paid(s))}${n > 1 ? ' each' : ''}`} />;
    })}</ul> : g.items.length ? <p class="empty">Nothing in your inventory matches. <button class="link" onClick={() => { clear(); setSet(''); setRarity(''); }}>Clear search and filters</button></p>
      : <p class="empty">You have nothing in your inventory. Buy something from the market and it lands here.</p>}</div>
  </>;
}

export function Selling({ g, sel, onPick }: Props) {
  const mine = myListings(g), [picked, setPicked] = useState<number[] | null>(null);
  const chosen = picked ? mine.filter(l => picked.includes(l.id)) : [];
  return <>
    <Heading title="Selling"><span class="muted">{mine.length} of {slots(g)} places used</span></Heading>
    {mine.length > 0 && <p class="bulk"><button class="secondary" aria-pressed={!!picked} disabled={mine.length < 2 && !picked} onClick={() => { onPick(null); setPicked(picked ? null : []); }}>Change several prices</button></p>}
    {picked && <Together label="Reprice" n={chosen.length} hint="Tap the ones to change."
      total={percent => chosen.reduce((sum, l) => { const c = atShare(g, l.product, percent); return sum + c - fee(c); }, 0)}
      onDone={() => setPicked(null)} onGo={percent => act(repriceMany(g, chosen.map(l => l.id), percent), 'Prices changed.')}>
      {chosen.length < mine.length && <button class="secondary" onClick={() => setPicked(mine.map(l => l.id))}>Pick all {mine.length}</button>}
    </Together>}
    <div class="scroll">{mine.length ? <ul class="tiles">{mine.map(l => (
      <Tile key={l.id} product={l.product} on={picked ? picked.includes(l.id) : sel?.kind === 'listing' && sel.id === l.id} sub={`Listed ${ago(g.hour - l.listed)}`}
        badge={picked?.includes(l.id) ? 'Picked' : undefined}
        onClick={() => picked ? setPicked(picked.includes(l.id) ? picked.filter(id => id !== l.id) : [...picked, l.id]) : onPick({ kind: 'listing', id: l.id, product: l.product })}
        price={money(l.cents)} note={<Guide g={g} product={l.product} />} compare={<Compare g={g} product={l.product} cents={l.cents} />} />
    ))}</ul> : <p class="empty">You aren’t selling anything. Open your inventory, choose one and set a price.</p>}</div>
  </>;
}

/** The bar for pricing several cards at once, as a share of each one's guide price. It floats over the list, which stays where it is. */
function Together({ label, n, hint, blocked = false, total, onGo, onDone, children }: {
  label: string; n: number; hint: string; blocked?: boolean; total: (percent: number) => number;
  onGo: (percent: number) => boolean; onDone: () => void; children?: ComponentChildren;
}) {
  const [percent, setPercent] = useState(100);
  return <div class="together" role="group" aria-label={`${label} several`}>
    <label class="auto">Price each at <select id="share" value={percent} onChange={e => setPercent(Number(e.currentTarget.value))}>
      {[70, 80, 90, 95, 100, 105, 110, 125, 150].map(x => <option key={x} value={x}>{x}% of guide</option>)}</select></label>
    <p class="muted" aria-live="polite">{blocked ? 'That’s more than you have places for. ' : ''}{n ? `${n} picked. You keep ${money(total(percent))} after fees if ${n === 1 ? 'it sells' : 'all sell'}.` : hint}</p>
    <p class="buttons">
      <button class="primary" disabled={!n || blocked} onClick={() => { if (onGo(percent)) onDone(); }}>{label} {n || ''}</button>
      {children}
    </p>
    <button class="close" aria-label="Cancel" title="Cancel" onClick={onDone}>×</button>
  </div>;
}

export const OpenPacks = ({ ready, onOpen }: { ready: number[]; onOpen: (itemIds: number[]) => void }) => ready.length === 0 ? null : <span class="buttons">
  <button class="primary" onClick={() => onOpen([ready[0]])}>Open a pack</button>
  {ready.length > 1 && <button class="secondary" onClick={() => onOpen(ready)}>Open all {ready.length}</button>}
</span>;
