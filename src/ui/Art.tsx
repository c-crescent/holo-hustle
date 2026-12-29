import { useState } from 'preact/hooks';
import type { Product } from '../engine/catalog';

export const TYPE: Record<string, string> = {
  Grass: '#4c8c3f', Fire: '#d4502a', Water: '#2f79b5', Lightning: '#d9a514', Psychic: '#8a4f9e',
  Fighting: '#a0603a', Colorless: '#8b8579', Trainer: '#55657a', Energy: '#3f4552',
};
export const PACK: Record<string, string> = { base1: '#c9442f', base2: '#3b7d46', base3: '#3a6f94' };

// Images that failed once this session, so lists don't keep retrying them.
const failed = new Set<string>();

/** The card's picture, loaded by link. Falls back to a plain drawn card when there is none. */
export function Art({ p, big = false }: { p: Product; big?: boolean }) {
  const url = p.art && `${p.art}/${big ? 'high' : 'low'}.webp`;
  const [, retry] = useState(0);
  if (p.rarity === 'pack') return <Pack p={p} />;
  if (url && !failed.has(url))
    return <img class="art" src={url} alt={big ? `${p.name}, ${p.setName}` : ''} loading={big ? 'eager' : 'lazy'} width="245" height="337"
      onError={() => { failed.add(url); retry(n => n + 1); }} />;
  return (
    <svg class="art" viewBox="0 0 245 337" role="img" aria-label={`${p.name}, ${p.setName}`}>
      <rect width="245" height="337" rx="12" fill={TYPE[p.type] ?? TYPE.Colorless} />
      <rect x="14" y="14" width="217" height="309" rx="6" fill="#fff" opacity=".93" />
      <rect x="26" y="66" width="193" height="140" rx="4" fill={TYPE[p.type] ?? TYPE.Colorless} opacity=".25" />
      <text x="122" y="150" text-anchor="middle" font-size="46" font-weight="700" fill={TYPE[p.type]}>{p.num}</text>
      <text x="122" y="48" text-anchor="middle" font-size={Math.min(24, 320 / p.name.length)} font-weight="700" fill="#1f2430">{p.name}</text>
      <text x="122" y="240" text-anchor="middle" font-size="18" fill="#1f2430">{p.type}</text>
      <text x="122" y="304" text-anchor="middle" font-size="16" fill="#1f2430">{p.setName}</text>
    </svg>
  );
}

function Pack({ p }: { p: Product }) {
  const c = PACK[p.set], teeth = Array.from({ length: 13 }, (_, i) => i * 19);
  return (
    <svg class="art" viewBox="0 0 245 337" role="img" aria-label={p.name}>
      <path d={`M0 16${teeth.map(x => `L${x + 9} 6L${x + 19} 16`).join('')}V321${[...teeth].reverse().map(x => `L${x + 9} 331L${x} 321`).join('')}Z`} fill={c} />
      <rect y="16" width="247" height="26" fill="#fff" opacity=".28" />
      <rect y="295" width="247" height="26" fill="#fff" opacity=".28" />
      <path d="M0 230L245 90V150L0 290Z" fill="#fff" opacity=".18" />
      <path d="M30 42H62L30 295H12Z" fill="#fff" opacity=".22" />
      <rect x="66" y="96" width="112" height="112" rx="10" transform="rotate(-8 122 152)" fill="#fff" />
      <path d="M122 112l11 28 30 2-23 19 8 29-26-16-26 16 8-29-23-19 30-2z" fill={c} />
      <text x="122" y="262" text-anchor="middle" font-size="27" font-weight="700" fill="#fff">{p.setName}</text>
    </svg>
  );
}
