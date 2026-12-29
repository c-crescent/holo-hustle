import { useId, useState } from 'preact/hooks';
import type { Product } from '../engine/catalog';

export const TYPE: Record<string, string> = {
  Grass: '#4c8c3f', Fire: '#d4502a', Water: '#2f79b5', Lightning: '#d9a514', Psychic: '#8a4f9e',
  Fighting: '#a0603a', Colorless: '#8b8579', Trainer: '#55657a', Energy: '#3f4552',
};
export const PACK: Record<string, string> = { base1: '#c9442f', base2: '#3b7d46', base3: '#3a6f94', base4: '#2f7f8c', base5: '#4a3a52', gym1: '#b9822b', gym2: '#93304a', neo1: '#5a6fb8' };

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

// Each wrapper shows a Pokémon from the set, cut from its card, under the set's logo.
const TCGDEX = 'https://assets.tcgdex.net/en', DEX = `${TCGDEX}/base`;
const WRAP: Record<string, { art: string; logo: string; y: number; h: number }> = {
  base1: { art: `${DEX}/base1/4/high.webp`, logo: `${DEX}/base1/logo.png`, y: 50, h: 88 },
  base2: { art: `${DEX}/base2/10/high.webp`, logo: `${DEX}/base2/logo.png`, y: 44, h: 98 },
  base3: { art: `${DEX}/base3/1/high.webp`, logo: `${DEX}/base3/logo.png`, y: 42, h: 104 },
  base4: { art: `${DEX}/base4/4/high.webp`, logo: `${DEX}/base4/logo.png`, y: 46, h: 96 },
  base5: { art: `${DEX}/base5/4/high.webp`, logo: `${DEX}/base5/logo.png`, y: 46, h: 96 },
  gym1: { art: `${TCGDEX}/gym/gym1/9/high.webp`, logo: `${TCGDEX}/gym/gym1/logo.png`, y: 46, h: 96 },
  gym2: { art: `${TCGDEX}/gym/gym2/2/high.webp`, logo: `${TCGDEX}/gym/gym2/logo.png`, y: 46, h: 96 },
  neo1: { art: `${TCGDEX}/neo/neo1/9/high.webp`, logo: `${TCGDEX}/neo/neo1/logo.png`, y: 46, h: 96 },
};

function Pack({ p }: { p: Product }) {
  const [, retry] = useState(0), id = useId();
  const c = PACK[p.set], w = WRAP[p.set], teeth = Array.from({ length: 13 }, (_, i) => i * 19);
  const drawn = !w || failed.has(w.art), named = !w || failed.has(w.logo);
  const fail = (url: string) => () => { failed.add(url); retry(n => n + 1); };
  return (
    <svg class="art" viewBox="0 0 245 337" role="img" aria-label={p.name}>
      <defs>
        <clipPath id={`${id}w`}><path d={`M0 16${teeth.map(x => `L${x + 9} 6L${x + 19} 16`).join('')}V321${[...teeth].reverse().map(x => `L${x + 9} 331L${x} 321`).join('')}Z`} /></clipPath>
        <clipPath id={`${id}a`}><rect y="130" width="245" height="165" /></clipPath>
        <linearGradient id={`${id}f`} x2="0" y2="1"><stop offset=".08" stop-color={c} /><stop offset="1" stop-color={c} stop-opacity="0" /></linearGradient>
        <linearGradient id={`${id}s`}>
          <stop stop-color="#000" stop-opacity=".35" /><stop offset=".12" stop-color="#fff" stop-opacity=".3" /><stop offset=".24" stop-color="#fff" stop-opacity="0" />
          <stop offset=".8" stop-color="#fff" stop-opacity="0" /><stop offset=".9" stop-color="#fff" stop-opacity=".22" /><stop offset="1" stop-color="#000" stop-opacity=".35" />
        </linearGradient>
      </defs>
      <g clip-path={`url(#${id}w)`}>
        <rect width="247" height="337" fill={c} />
        {drawn ? <path d="M122 142l17 43 46 3-35 29 12 45-40-25-40 25 12-45-35-29 46-3z" fill="#fff" />
          : <g clip-path={`url(#${id}a)`}>
            <image href={w.art} x="-41" y="74" width="327" height="450" onError={fail(w.art)} />
            <rect y="129" width="245" height="44" fill={`url(#${id}f)`} />
          </g>}
        {named ? <text x="122" y="104" text-anchor="middle" font-size="36" font-weight="700" fill="#fff">{p.setName}</text>
          : <image href={w.logo} x="20" y={w.y} width="205" height={w.h} onError={fail(w.logo)} />}
        <path d="M0 0H247V38H0ZM0 299H247V337H0Z" fill="#fff" opacity=".28" />
        <path d="M0 38H247M0 299H247" stroke="#000" opacity=".25" />
        <rect width="247" height="337" fill={`url(#${id}s)`} />
      </g>
    </svg>
  );
}
