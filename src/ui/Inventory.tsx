import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { myAuctions } from '../engine/auctions';
import { BY_ID } from '../engine/catalog';
import {
  asset, atShare, bulkPrice, bulkRate, collect, fee, myListings, repriceMany, sellBulk, sellMany, slots, slotsUsed, spares, type Game, type Item,
} from '../engine/game';
import { banned } from '../engine/copies';
import { worth, type Priced } from '../engine/grading';
import { AuctionTile } from './Auctions';
import type { Selection } from './Detail';
import { ago, inDays, money } from './format';
import { act, COLLECTED } from './store';
import { Compare, Filters, Guide, Heading, isPack, RARITIES, SET_IDS, Tile } from './Tile';
import { keep, useKept } from './view';

interface Stack extends Priced { key: string; items: Item[]; waiting: boolean }
/** Everything owned, with copies of the same card together. Copies still in the post stay apart. */
function stacks(g: Game, items = g.items): Stack[] {
  const all = new Map<string, Stack>();
  for (const it of items) {
    const waiting = it.arrives > g.hour, key = `${it.product} ${it.grade ?? ''} ${it.by ?? ''} ${it.exposed ? 'fake' : it.copy !== undefined ? `copy${it.copy}` : ''} ${waiting ? it.id : ''}`;
    const s = all.get(key);
    if (s) s.items.push(it); else all.set(key, { key, product: it.product, ...(it.grade && { grade: it.grade, by: it.by }), ...(it.exposed && { exposed: true as const }), items: [it], waiting });
  }
  return [...all.values()];
}
const packsFirst = (a: Stack, b: Stack) => Number(isPack(b.product)) - Number(isPack(a.product));
const byValue = (g: Game) => (a: Stack, b: Stack) => worth(g, b) - worth(g, a);
const newest = (s: Stack) => s.items[s.items.length - 1].id;
const paid = (s: Stack) => Math.round(s.items.reduce((sum, x) => sum + x.cost, 0) / s.items.length);

const SORTS = {
  value: ['Most valuable', byValue],
  new: ['Newest', () => (a: Stack, b: Stack) => newest(b) - newest(a)],
  gain: ['Biggest gain', (g: Game) => (a: Stack, b: Stack) => worth(g, b) - paid(b) - worth(g, a) + paid(a)],
  copies: ['Most copies', () => (a: Stack, b: Stack) => b.items.length - a.items.length],
  name: ['Name', () => (a: Stack, b: Stack) => BY_ID.get(a.product)!.name.localeCompare(BY_ID.get(b.product)!.name)],
} as const;

type Props = { g: Game; sel: Selection | null; onPick: (s: Selection | null) => void; onGo: (tab: 'market' | 'cards' | 'selling') => void };

/** What you own, what you keep, and on phones what you sell, which has its own place in the menu on wider screens. */
function Parts({ g, on, onPart }: { g: Game; on: 'rest' | 'kept' | 'selling'; onPart: (part: 'rest' | 'kept' | 'selling') => void }) {
  const kept = g.items.filter(x => x.keep).length, all = [['rest', <>Cards<span class="more"> and packs</span></>, g.items.length - kept], ['kept', 'Collection', kept], ['selling', 'Selling', slotsUsed(g)]] as const;
  return <div class={`seg two stash ${on === 'selling' || !g.items.length ? 'small-only' : ''}`} role="group" aria-label="Parts of your inventory">{all.map(([id, label, n]) =>
    <button key={id} class={id === 'selling' ? 'small-only' : undefined} aria-pressed={on === id} onClick={() => onPart(id)}><span>{label} <small>{n}</small></span></button>)}</div>;
}

export function Cards({ g, sel, onPick, search, clear, onOpen, onGo }: Props & { search: string; clear: () => void; onOpen: (itemIds: number[]) => void }) {
  const [set, setSet] = useKept<string>('cards.set', '', SET_IDS), [rarity, setRarity] = useKept<string>('cards.rarity', '', RARITIES);
  const [sort, setSort] = useKept<keyof typeof SORTS>('cards.sort', 'value', Object.keys(SORTS));
  const [part, setPart] = useKept<'rest' | 'kept'>('cards.part', 'rest', ['rest', 'kept']), kept = part === 'kept';
  const mine = g.items.filter(x => !!x.keep === kept), others = g.items.length - mine.length;
  // Ids of the cards being picked to list or keep together, or null when not picking.
  const [picked, setPicked] = useState<number[] | null>(null), [keeping, setKeeping] = useState(false);
  const words = search.trim().toLowerCase();
  const lists = (s: Stack) => !s.waiting && !s.exposed && !isPack(s.product), can = (s: Stack) => keeping ? !isPack(s.product) : lists(s);
  const all = stacks(g, mine), shown = all.filter(s => {
    const p = BY_ID.get(s.product)!;
    return (!words || p.name.toLowerCase().includes(words)) && (!set || p.set === set) && (!rarity || p.rarity === rarity);
  }).sort((a, b) => packsFirst(a, b) || SORTS[sort][1](g)(a, b) || byValue(g)(a, b));
  const chosen = picked ? g.items.filter(x => picked.includes(x.id)) : [];
  const total = mine.reduce((sum, it) => sum + asset(g, it), 0), extra = spares(g), free = Math.max(0, slots(g) - slotsUsed(g));
  // Each tap picks one more copy. After the last copy, the next tap clears them.
  const tap = (s: Stack) => {
    const ids = s.items.map(x => x.id), next = ids.find(id => !picked!.includes(id));
    setPicked(next === undefined ? picked!.filter(id => !ids.includes(id)) : [...picked!, next]);
  };
  const start = (keep: boolean) => { onPick(null); setKeeping(keep); setPicked([]); };
  const best = shown.filter(lists).sort(byValue(g)).flatMap(s => s.items.map(x => x.id)).slice(0, Math.max(0, free));

  return <>
    <Heading title={words ? `Inventory matching “${search.trim()}”` : 'Inventory'}>{g.items.length > 0 && <span class="muted">Worth {money(total)}</span>}</Heading>
    <Parts g={g} on={part} onPart={id => { onPick(null); setPicked(null); if (id === 'selling') onGo('selling'); else setPart(id); }} />
    <div class="stuck">{g.items.length > 0 && <Filters set={set} onSet={setSet} rarity={rarity} onRarity={setRarity} sort={sort} sorts={SORTS} onSort={setSort} also={part} />}</div>
    <div class="tools">{kept ? <p class="bulk">
      <button class="secondary" disabled={!g.items.some(x => !x.keep && !isPack(x.product))} onClick={() => { setPart('rest'); start(true); }}>Add cards</button>
      <span class="muted" title="Nothing sells the cards here or trades them away. If you go bankrupt, the bank takes everything else first.">Nothing here gets sold or traded.</span></p> : g.items.length > 0 && <p class="bulk">
      <OpenPacks ready={g.items.filter(x => isPack(x.product) && x.arrives <= g.hour).map(x => x.id)} onOpen={onOpen} />
      <button class="secondary" disabled={!all.some(lists)} onClick={() => start(false)}>List several</button>
      {extra.length > 1 && <button class="secondary two-lines" aria-label={`Sell all ${extra.length} commons and uncommons for ${money(bulkPrice(g, extra))}`} onClick={() => act(sellBulk(g, extra.map(x => x.id)))}>
        Sell all {extra.length}<span class="more"> commons and uncommons</span> for {money(bulkPrice(g, extra))}<small class="small-only">commons and uncommons, at {Math.round(bulkRate(g) * 100)}%</small></button>}
      {extra.length > 1 && <span class="muted more" title={`Selling them together is instant, at ${Math.round(bulkRate(g) * 100)}% of the market price and with no fee.`}>Instant, at {Math.round(bulkRate(g) * 100)}% of market with no fee.</span>}
    </p>}
    {picked && (keeping ? <Together label="Keep" n={chosen.length} hint="Tap cards to move into your collection."
      onDone={() => { setPicked(null); setPart('kept'); }} onGo={() => act(collect(g, chosen.map(x => x.id)), chosen.length === 1 ? COLLECTED : `${chosen.length} cards are in your collection.`)} />
    : <Together label="List" n={chosen.length} hint={`Tap cards to pick. ${free} ${free === 1 ? 'place' : 'places'} free.`} blocked={chosen.length > free && `Only ${free} ${free === 1 ? 'place' : 'places'} free.`}
      total={percent => chosen.reduce((sum, x) => { const c = atShare(g, x, percent); return sum + c - fee(g, c); }, 0)}
      onDone={() => setPicked(null)} onGo={percent => act(sellMany(g, chosen.map(x => x.id), percent), `${chosen.length === 1 ? '1 card is' : `${chosen.length} cards are`} up for sale.`)}>
      {best.length > 0 && <button class="secondary" onClick={() => setPicked(best)}>Pick the best {best.length}</button>}
    </Together>)}</div>
    <div class="scroll">{shown.length ? <ul class="tiles">{shown.map(s => {
      const n = s.items.length, took = picked ? s.items.filter(x => picked.includes(x.id)).length : 0, it = s.items[0];
      return <Tile key={s.key} x={s} off={!!picked && !can(s)} on={picked ? took > 0 : sel?.kind === 'item' && s.items.some(x => x.id === sel.id)}
        badge={took ? (n > 1 ? `${took} of ${n} picked` : 'Picked') : n > 1 ? `${n} copies` : undefined}
        sub={s.waiting ? `${it.grading ? 'Being graded' : 'In the post'}, ${inDays(it.arrives - g.hour)} left` : s.exposed ? 'A fake' : it.copy !== undefined ? 'A copy'  : isPack(s.product) ? 'Ready to open' : undefined}
        onClick={() => picked ? tap(s) : onPick({ kind: 'item', id: it.id, product: s.product })}
        price={money(worth(g, s))} note={`Paid ${money(paid(s))}${n > 1 ? ' each' : ''}`} />;
    })}</ul> : mine.length ? <p class="empty">Nothing in your inventory matches. <button class="link" onClick={() => { clear(); setSet(''); setRarity(''); }}>Clear search and filters</button></p>
      : kept ? <p class="empty">Your collection is empty. Add the cards you want to keep, and nothing will sell them.</p>
      : others ? <p class="empty">Everything you own is in your collection.</p>
      : <p class="empty">You have nothing in your inventory. Buy something from the market and it lands here. <button class="secondary" onClick={() => onGo('market')}>Go to the market</button></p>}</div>
  </>;
}

export function Selling({ g, sel, onPick, onGo }: Props) {
  const mine = myListings(g), auctions = myAuctions(g), [picked, setPicked] = useState<number[] | null>(null);
  const chosen = picked ? mine.filter(l => picked.includes(l.id)) : [];
  return <>
    <Heading title="Selling"><span class="muted">{banned(g) ? `You can’t sell here for ${inDays(g.shady!.until - g.hour)}` : `${slotsUsed(g)} of ${slots(g)} places used`}</span></Heading>
    <Parts g={g} on="selling" onPart={id => { if (id === 'selling') return; keep('cards.part', id); onPick(null); onGo('cards'); }} />
    <div class="tools">{mine.length + auctions.length > 0 && <p class="bulk"><button class="secondary" disabled={mine.length < 2} onClick={() => { onPick(null); setPicked([]); }}>Change several prices</button></p>}
    {picked && <Together label="Reprice" n={chosen.length} hint="Tap the ones to change."
      total={percent => chosen.reduce((sum, l) => { const c = atShare(g, l, percent); return sum + c - fee(g, c); }, 0)}
      onDone={() => setPicked(null)} onGo={percent => act(repriceMany(g, chosen.map(l => l.id), percent), 'Prices changed.')}>
      {chosen.length < mine.length && <button class="secondary" onClick={() => setPicked(mine.map(l => l.id))}>Pick all {mine.length}</button>}
    </Together>}</div>
    <div class="scroll">{mine.length + auctions.length ? <ul class="tiles">{mine.map(l => (
      <Tile key={l.id} x={l} on={picked ? picked.includes(l.id) : sel?.kind === 'listing' && sel.id === l.id} sub={`Listed ${ago(g.hour - l.listed)}`}
        badge={picked?.includes(l.id) ? 'Picked' : undefined}
        onClick={() => picked ? setPicked(picked.includes(l.id) ? picked.filter(id => id !== l.id) : [...picked, l.id]) : onPick({ kind: 'listing', id: l.id, product: l.product })}
        price={money(l.cents)} note={<Guide g={g} x={l} />} compare={<Compare g={g} x={l} cents={l.cents} />} />
    ))}{auctions.map(a => <AuctionTile key={a.id} g={g} a={a} off={!!picked} on={sel?.kind === 'auction' && sel.id === a.id} onPick={onPick} />)}</ul> : <p class="empty">You aren’t selling anything. Open your inventory, choose one and set a price. <button class="secondary" onClick={() => onGo('cards')}>Open your inventory</button></p>}</div>
  </>;
}

/** The bar for pricing several cards at once, as a share of each one's guide price.
 * It opens over the buttons that led to it, so the list stays where it is. */
function Together({ label, n, hint, blocked = false, total, onGo, onDone, children }: {
  label: string; n: number; hint: string; /** Why the picked cards can't go ahead, if they can't. */ blocked?: string | false; /** What they bring in. Without it, there is no price to choose. */ total?: (percent: number) => number;
  onGo: (percent: number) => boolean; onDone: () => void; children?: ComponentChildren;
}) {
  const [percent, setPercent] = useState(100);
  return <div class="together" role="group" aria-label={`${label} several`}>
    <button class="primary" disabled={!n || !!blocked} onClick={() => { if (onGo(percent)) onDone(); }}>{label} {n || ''}</button>
    {total && <select id="share" aria-label="Price each at" value={percent} onChange={e => setPercent(Number(e.currentTarget.value))}>
      {[70, 80, 90, 95, 100, 105, 110, 125, 150].map(x => <option key={x} value={x}>at {x}% of market</option>)}</select>}
    <p class="muted" aria-live="polite">{blocked ? `${n} picked. ${blocked}` : n ? total ? `${n} picked, ${money(total(percent))} after fees` : `${n} picked` : hint}</p>
    {children}
    <button class="close" aria-label="Cancel" title="Cancel" onClick={onDone}>×</button>
  </div>;
}

export const OpenPacks = ({ ready, onOpen }: { ready: number[]; onOpen: (itemIds: number[]) => void }) => ready.length === 0 ? null : <span class="buttons">
  <button class="primary" onClick={() => onOpen([ready[0]])}>Open a pack</button>
  {ready.length > 1 && <button class="secondary" onClick={() => onOpen(ready)}>Open all {ready.length}</button>}
</span>;
