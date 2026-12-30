import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BY_ID, out, SETS, type Rarity } from '../engine/catalog';
import { fee, trend, type Game } from '../engine/game';
import { worth, type Priced } from '../engine/grading';
import { Mark } from './Art';
import { money, RARITY } from './format';
import { Icon } from './Icon';
import { Card } from './Slab';
import { store } from './store';

export const isPack = (product: string) => BY_ID.get(product)!.rarity === 'pack';

export const Heading = ({ title, children }: { title: string; children?: ComponentChildren }) => <div class="heading"><h2>{title}</h2>{children}</div>;

const TREND = { up: ['▲', 'rising'], down: ['▼', 'falling'] } as const;
/** The guide price, with an arrow when it has moved over the last few weeks. */
export function Guide({ g, x, small = false }: { g: Game; x: Priced; small?: boolean }) {
  const t = trend(g, x.product);
  return <>{small ? 'market' : 'Market'} {money(worth(g, x))}{t && <i class={`trend ${t}`} role="img" aria-label={TREND[t][1]} title={`Market price ${TREND[t][1]} this month`}>{TREND[t][0]}</i>}</>;
}

/** How a price compares with the guide. Green means it would still pay after the fee if sold on at the guide price. */
export function Compare({ g, x, cents, long = false }: { g: Game; x: Priced; cents: number; long?: boolean }) {
  const guide = worth(g, x), off = Math.round((1 - cents / guide) * 100);
  return <span class={`compare ${cents < guide - fee(g, guide) ? 'up' : ''}`}>{off === 0 ? 'At market' : `${Math.abs(off)}% ${off > 0 ? 'below' : 'above'}${long ? ' market' : ''}`}</span>;
}

/** Brings in what is new. It lights up when there is something. */
export const Refresh = ({ waiting, what, onClick }: { waiting: number; what: string; onClick: () => void }) => (
  <button class="fresh" data-lit={waiting ? '' : undefined} aria-label={waiting ? `Refresh, ${waiting} new` : 'Refresh'}
    title={waiting ? `${waiting} new ${what}` : `New ${what} come in every morning`} onClick={onClick}><Icon name="refresh" />Refresh</button>
);

export function Tile({ x, on, gone, off, faded, good, badge, price, note, sub, compare, onClick }: {
  x: Priced; on: boolean; /** Dimmed, but still opens. */ faded?: boolean; /** Makes the label stand out. */ good?: boolean; gone?: boolean; /** Can’t be picked right now. */ off?: boolean; badge?: string; price: string; note: ComponentChildren; sub?: string; compare?: ComponentChildren; onClick: () => void;
}) {
  const p = BY_ID.get(x.product)!;
  return <li><button class="row" aria-pressed={on} data-gone={gone || off || faded ? '' : undefined} disabled={off} onClick={onClick}>
    <Card p={p} x={x}>{(gone || badge) && <em data-good={good ? '' : undefined}>{gone ? 'Gone' : badge}</em>}</Card>
    <b class="name">{p.name}</b>
    <span class="sub"><Mark r={p.rarity} />{sub ?? (p.rarity === 'pack' ? 'Sealed pack' : `${p.setName}, ${RARITY[p.rarity].toLowerCase()}`)}</span>
    <span class="cost"><b>{price}</b>{compare}</span>
    <span class="note">{note}</span>
  </button></li>;
}

export const SET_IDS = SETS.map(s => s.id), RARITIES = (Object.keys(RARITY) as Rarity[]).filter(r => r !== 'pack');
/** The row of set, rarity and sorting choices above a list of cards. */
export function Filters<S extends string>({ set, onSet, rarity, onRarity, sort, sorts, onSort, also, more = 0, lead, children }: {
  set: string; onSet: (id: string) => void; rarity: string; onRarity: (r: string) => void;
  sort: S; sorts: Record<S, readonly [string, ...unknown[]]>; onSort: (s: S) => void; /** Any other choice that changes the list. */ also?: string;
  /** Comes before the lists. */ lead?: ComponentChildren; /** More filters. Phones keep them behind a button. */ children?: ComponentChildren; /** How many of those are in use. */ more?: number;
}) {
  const { sets } = out(store.game), bar = useRef<HTMLDivElement>(null), first = useRef(true), [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !bar.current!.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away);
    addEventListener('keydown', away);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', away); };
  }, [open]);
  // A new choice makes a new list, so go back to its start if the player had scrolled into the old one.
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    const page = bar.current!.closest('.page')!, scroll = page.querySelector('.scroll')!, tiles = page.querySelector('.tiles');
    if (!tiles) return;
    const inner = getComputedStyle(scroll).overflowY === 'auto', from = inner ? scroll.getBoundingClientRect().top : bar.current!.getBoundingClientRect().bottom;
    const past = tiles.getBoundingClientRect().top - from;
    if (past < 0) (inner ? scroll : page).scrollTop += past;
  }, [set, rarity, sort, also]);
  return <div class="filters" ref={bar}>
    {lead}
    <select id="set" data-on={set ? '' : undefined} aria-label="Set" value={set} onChange={e => onSet(e.currentTarget.value)}>
      <option value="">Set</option>
      {[...new Set(sets.map(s => s.year))].map(y => <optgroup key={y} label={`${y}`}>{sets.filter(s => s.year === y).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
    </select>
    <select id="rarity" data-on={rarity ? '' : undefined} aria-label="Rarity" value={rarity} onChange={e => onRarity(e.currentTarget.value)}>
      <option value="">Rarity</option>{RARITIES.map(r => <option key={r} value={r}>{RARITY[r]}</option>)}
    </select>
    <select id="sort" aria-label="Sort by" value={sort} onChange={e => onSort(e.currentTarget.value as S)}>
      {(Object.keys(sorts) as S[]).map(k => <option key={k} value={k}>{sorts[k][0]}</option>)}
    </select>
    {children && <button class="chip small-only" data-on={more ? '' : undefined} aria-expanded={open} aria-label={more ? `More filters, ${more} in use` : 'More filters'} onClick={() => setOpen(!open)}><Icon name="filter" /></button>}
    {children && <div class="extra" data-open={open ? '' : undefined}>{children}</div>}
  </div>;
}
