import { useId, useState } from 'preact/hooks';
import { BY_ID, SETS, TYPES, type Product, type Rarity } from '../engine/catalog';
import { RARITY } from './format';

export const TYPE = Object.fromEntries(TYPES.map(t => [t.name, t.color])), PACK = Object.fromEntries(SETS.map(s => [s.id, s.color]));

// Images that failed once this session, so lists don't keep retrying them.
const failed = new Set<string>();

/** Where a card’s picture is. TCGdex links come in two sizes, other links are used as they are. */
export const picture = (p: Product | undefined, big: boolean) => !p?.art ? null : /\.(webp|png|jpe?g|svg)$/i.test(p.art) ? p.art : `${p.art}/${big ? 'high' : 'low'}.webp`;

/** The card's picture, loaded by link. Falls back to a plain drawn card when there is none. */
export function Art({ p, big = false }: { p: Product; big?: boolean }) {
  const url = picture(p, big);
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

/** The small sign for how rare a card is. The shapes differ, so nobody has to tell colours apart. */
export function Mark({ r, alone = false }: { r: Rarity; /** There is no word next to it. */ alone?: boolean }) {
  if (r === 'pack') return null;
  const star = 'M6 .8l1.6 3.4 3.7.5-2.7 2.6.7 3.7L6 9.2 2.7 11l.7-3.7L.7 4.7l3.7-.5z', outline = r === 'rare' || r === 'illustration';
  const small = (at: string) => <path d={star} transform={`translate(${at}) scale(.52)`} />;
  return <svg class="mark" viewBox="0 0 12 12" width="12" height="12" role="img" aria-label={RARITY[r]} aria-hidden={!alone} fill={outline ? 'none' : 'currentColor'} stroke="currentColor" stroke-width={outline ? 1.3 : 0} stroke-linejoin="round">
    <title>{RARITY[r]}</title>{r === 'common' ? <circle cx="6" cy="6" r="3.6" />
      : r === 'double' ? <>{small('-.2 3')}{small('6 3')}</>
      : r === 'ultra' ? <>{small('2.9 -.3')}{small('-.2 5.8')}{small('6 5.8')}</>
      : r === 'illustration' ? <><rect x="1" y="1" width="10" height="10" rx="1.5" /><path d={star} transform="translate(2.7 2.6) scale(.55)" fill="currentColor" stroke="none" /></>
      : <path d={r === 'uncommon' ? 'M6 .8L11.2 6 6 11.2.8 6z' : r === 'secret' ? 'M.6 2.6L3.6 5.4 6 1l2.4 4.4 3-2.8L10.3 10.6H1.7z' : r === 'shining' ? 'M6 0L7 4.2 10.2 1.8 7.8 5 12 6 7.8 7 10.2 10.2 7 7.8 6 12 5 7.8 1.8 10.2 4.2 7 0 6 4.2 5 1.8 1.8 5 4.2z' : star} />}</svg>;
}

/** Each wrapper shows a card from the set, cut to its picture, under the set’s logo. */
function Pack({ p }: { p: Product }) {
  const [, retry] = useState(0), id = useId();
  const { color: c, logo, cover } = SETS.find(s => s.id === p.set)!, art = picture(BY_ID.get(cover), true), teeth = Array.from({ length: 13 }, (_, i) => i * 19);
  const drawn = !art || failed.has(art), named = !logo || failed.has(logo);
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
            <image href={art} x="-41" y="74" width="327" height="450" onError={fail(art)} />
            <rect y="129" width="245" height="44" fill={`url(#${id}f)`} />
          </g>}
        {named ? <text x="122" y="104" text-anchor="middle" font-size="36" font-weight="700" fill="#fff">{p.setName}</text>
          : <image href={logo} x="20" y="45" width="205" height="98" onError={fail(logo)} />}
        <path d="M0 0H247V38H0ZM0 299H247V337H0Z" fill="#fff" opacity=".28" />
        <path d="M0 38H247M0 299H247" stroke="#000" opacity=".25" />
        <rect width="247" height="337" fill={`url(#${id}s)`} />
      </g>
    </svg>
  );
}
