import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import type { Product } from '../engine/catalog';
import { companyOf } from '../engine/grading';
import { Art } from './Art';

type Graded = { grade?: number; by?: string };

/**
 * The part of a label that shows the grade, 60 by 60. Each company has its own shape, colour and lettering,
 * so the number alone tells who gave it: a glowing lantern, a stitched pocket or a northern star.
 */
const BADGES: Record<string, (grade: number, id: string) => ComponentChildren> = {
  lantern: (n, id) => <>
    <radialGradient id={id}><stop offset=".35" stop-color="#fff3b0" /><stop offset="1" stop-color="#ffb020" /></radialGradient>
    <circle cx="30" cy="32" r="28" fill="#ffc94d" opacity=".28" /><path d="M20 9V4h20v5" fill="none" stroke="#ffd97a" stroke-width="4" stroke-linejoin="round" />
    <circle cx="30" cy="32" r="23.5" fill={`url(#${id})`} />
    <text x="30" y={n > 9 ? 43 : 45} text-anchor="middle" font-size={n > 9 ? 31 : 37} font-weight="900" letter-spacing={n > 9 ? -2 : 0} fill="#1a1846">{n}</text>
  </>,
  pocket: (n) => <>
    <path d="M5 6H55V37L30 57 5 37Z" fill="#fff4d6" stroke="#5a2408" stroke-width="3" stroke-linejoin="round" />
    <path d="M10.5 11.5H49.5V34.5L30 50 10.5 34.5Z" fill="none" stroke="#e8590c" stroke-width="2" stroke-dasharray="4 3" />
    <text x="29" y={n > 9 ? 39 : 41} text-anchor="middle" font-size={n > 9 ? 28 : 34} font-weight="900" font-style="italic" letter-spacing={n > 9 ? -2 : 0} fill="#5a2408">{n}</text>
  </>,
  north: (n) => <>
    <path d="M30 0L37 13 47 13 47 23 60 30 47 37 47 47 37 47 30 60 23 47 13 47 13 37 0 30 13 23 13 13 23 13Z" fill="#f4fbff" />
    <text x="30" y={n > 9 ? 40 : 42} text-anchor="middle" font-size={n > 9 ? 29 : 35} font-family="Georgia,'Times New Roman',serif" font-weight="400" letter-spacing={n > 9 ? -2 : 0} fill="#123c46">{n}</text>
  </>,
};
/** The two lines on the label, its colours and the colour of its writing. */
const LABELS: Record<string, { lines: [string, string]; from: string; to: string; ink: string }> = {
  lantern: { lines: ['Lanternfish', 'Grading'], from: '#1a1846', to: '#322a78', ink: '#ffe08a' },
  pocket: { lines: ['Pocket', 'Slabs'], from: '#ff8a3d', to: '#ffa94d', ink: '#4a1d06' },
  north: { lines: ['Northlight', 'Authentic'], from: '#0d7a78', to: '#5b4aa8', ink: '#effcff' },
};

/** A grade the way its company writes it. */
export function Badge({ x }: { x: Graded }) {
  const id = useId(), by = companyOf(x);
  return <svg class="badge" viewBox="0 0 60 60" role="img" aria-label={`Grade ${x.grade}, ${by.name}`}>{BADGES[by.id](x.grade!, id)}</svg>;
}

/** A card, in a sealed plastic case with a label once a company has graded it. Both take up the same space. */
export function Card({ p, x, big = false, class: name = '', children }: { p: Product; x?: Graded; big?: boolean; class?: string; children?: ComponentChildren }) {
  const id = useId();
  if (!x?.grade) return <span class={`frame ${p.rarity} ${name}`}><Art p={p} big={big} />{children}</span>;
  const by = companyOf(x), { lines, from, to, ink } = LABELS[by.id], fill = (end: string) => <linearGradient id={id + end} x2="1" y2=".4"><stop stop-color={from} /><stop offset="1" stop-color={to} /></linearGradient>;
  return <span class={`frame slab ${name}`} data-by={by.id}>
    <span class="well"><span class={`shine ${p.rarity}`}><Art p={p} big={big} /></span></span>
    <svg class="label" viewBox="0 0 225 66" aria-hidden="true">{fill('l')}
      <rect width="225" height="66" rx="7" fill={`url(#${id}l)`} />
      <text x="13" y="30" font-size="23" font-weight="800" letter-spacing="-.3" fill={ink}>{lines[0]}</text><text x="13" y="53" font-size="19" font-weight="500" fill={ink}>{lines[1]}</text>
      <g transform="translate(160 3)">{BADGES[by.id](x.grade, `${id}a`)}</g></svg>
    <svg class="label small" viewBox="0 0 225 140" aria-hidden="true">{fill('s')}
      <rect width="225" height="140" rx="12" fill={`url(#${id}s)`} /><g transform="translate(45 3) scale(2.24)">{BADGES[by.id](x.grade, `${id}b`)}</g></svg>
    <span class="hide">Grade {x.grade}, {by.name}</span>{children}
  </span>;
}
