import { useEffect, useLayoutEffect, useReducer, useRef } from 'preact/hooks';
import { SETS } from '../engine/catalog';
import type { Game } from '../engine/game';
import { CASE, isOpen, room, type Outcome, type Shop, type Visit } from '../engine/shop';
import { PACK } from './Art';
import { money } from './format';

type Point = [x: number, y: number];
const WIDTH = 800, HEIGHT = 312, SHELF = 156, DOOR: Point = [690, HEIGHT + 24];
/** Where each shelf stands: three along the back wall, then three in the middle. */
const PLACES: Point[] = [[160, 22], [344, 22], [528, 22], [160, 136], [344, 136], [528, 136]];
const CLOTHES = ['#e58a6f', '#6fb7e5', '#a58be0', '#e0c46a', '#7fcf9d', '#e08fb8', '#9fb0c4'], HAIR = ['#2d221c', '#6b4427', '#c79a56', '#191b22', '#8d3f25'];
const MOST = 8, PAY = 138;

const says = (v: Visit): string => ({ bought: `+${money(v.cents)}`, dear: 'Pricey', empty: 'None left', asked: 'Offer?' } as Record<Outcome, string>)[v.outcome];

/** The way through the shop: in at the door, along the aisles to the shelf, to the counter when buying, and out. */
function route(v: Visit, spot: number): Point[] {
  if (v.shelf === CASE) {
    const front = 262, stand: Point = [150, 106 + spot * 34];
    return [DOOR, [690, front], [160, front], stand, [PAY, 172], [160, front], [690, front], DOOR];
  }
  const at = PLACES[v.shelf] ?? PLACES[0], back = at[1] < 100, spread = (spot - 1) * 50;
  const stand: Point = [at[0] + SHELF / 2 + spread, at[1] + 78], aisle = 726 + (v.id % 3) * 14, front = 254 + (v.id % 3) * 9;
  const way: Point[] = back ? [DOOR, [aisle, front], [aisle, stand[1]], stand] : [DOOR, [690, front], [stand[0], front], stand];
  if (v.outcome !== 'bought' && v.outcome !== 'asked') return [...way, ...way.slice(0, -1).reverse()];
  return [...way, ...(back ? [[146, stand[1]] as Point] : [[stand[0], front] as Point, [146, front] as Point]), [PAY, 172], [PAY + 4, front], [690, front], DOOR];
}

/** One customer. The browser moves them, so the page itself has nothing to redraw. */
function Person({ v, spot, speed, onGone }: { v: Visit; /** Where they stand at the shelf: left, middle or right. */ spot: number; speed: number; onGone: () => void }) {
  const body = useRef<SVGGElement>(null), turn = useRef<SVGGElement>(null), word = useRef<SVGGElement>(null), moves = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const way = route(v, spot), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    // People stop at the shelf, and at the counter if they go there. Stops count as extra distance.
    const stops: number[] = way.map((_, i) => i === 3 ? 260 : i > 3 && way[i][0] === PAY ? 160 : 0);
    const walk = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1]));
    const all = walk.reduce((a, b) => a + b, 0) + stops.reduce((a, b) => a + b, 0), place: Keyframe[] = [], angle: Keyframe[] = [];
    let gone = 0, shelf = 0;
    way.forEach((p, i) => {
      if (i) gone += walk[i - 1];
      const to = way[i + 1], transform = `translate(${p[0]}px,${p[1]}px)`, before = angle.at(-1)?.transform ?? 'rotate(0deg)';
      if (i === 3) shelf = gone / all;
      place.push({ transform, offset: Math.min(1, gone / all) });
      if (stops[i]) {
        const facing = i === 3 && v.shelf !== CASE ? 'rotate(0deg)' : 'rotate(-90deg)';
        angle.push({ transform: before, offset: gone / all }, { transform: facing, offset: Math.min(1, gone / all + 0.02) });
        gone += stops[i];
        place.push({ transform, offset: Math.min(1, gone / all) });
        angle.push({ transform: facing, offset: Math.min(1, gone / all) });
      }
      if (to) angle.push({ transform: `rotate(${Math.round((Math.atan2(to[0] - p[0], p[1] - to[1]) * 180) / Math.PI)}deg)`, offset: Math.min(1, gone / all) });
    });
    const time = { duration: all * 2.6, fill: 'both' as const }, here = `translate(${way[3][0]}px,${way[3][1]}px)`;
    const last = place[place.length - 1]; last.offset = 1;
    moves.current = [
      body.current!.animate(still ? [{ transform: here, opacity: 0 }, { transform: here, opacity: 1, offset: 0.2 }, { transform: here, opacity: 1, offset: 0.8 }, { transform: here, opacity: 0 }] : place, time),
      turn.current!.animate(still ? [{ transform: 'rotate(0deg)' }, { transform: 'rotate(0deg)' }] : angle, time),
      word.current!.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: shelf }, { opacity: 1, offset: shelf + 0.03 }, { opacity: 1, offset: Math.min(0.97, shelf + 0.3) }, { opacity: 0, offset: 1 }], time),
    ];
    moves.current[0].onfinish = onGone;
    return () => moves.current.forEach(m => m.cancel());
  }, []);
  // Everyone stands still while the clock is paused. At high speed they hurry, but not so much that you can't follow.
  useLayoutEffect(() => moves.current.forEach(m => { if (speed) { m.updatePlaybackRate(Math.sqrt(speed)); m.play(); } else m.pause(); }), [speed]);
  return <g ref={body} class="person">
    <g ref={turn}>
      <ellipse rx="17" ry="10" fill={CLOTHES[v.id % CLOTHES.length]} /><circle cy="-1" r="8.5" fill={HAIR[v.id % HAIR.length]} />
    </g>
    <g ref={word}><text y={spot === 1 ? -44 : -20} text-anchor="middle" class={v.outcome}>{says(v)}</text></g>
  </g>;
}

/** The shop seen from above. */
export function Floor({ g, s, speed, chosen, onShelf, onCase }: { g: Game; s: Shop; speed: number; chosen: number | null; onShelf: (i: number) => void; onCase: () => void }) {
  const inside = useRef<{ v: Visit; spot: number }[]>([]), newest = useRef(s.visits.at(-1)?.id ?? 0), [, redraw] = useReducer((n: number) => n + 1, 0), open = isOpen(g);
  useEffect(() => {
    const came = s.visits.filter(v => v.id > newest.current);
    if (!came.length) return;
    newest.current = came[came.length - 1].id;
    for (const v of came) if (inside.current.length < MOST) {
      const taken = inside.current.filter(o => o.v.shelf === v.shelf).map(o => o.spot);
      inside.current = [...inside.current, { v, spot: [0, 2, 1].find(n => !taken.includes(n)) ?? v.id % 3 }];
    }   // on a busy day at high speed, some are only counted
    redraw(0);
  });
  return <svg class="floor" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={`Your shop from above, ${open ? 'open' : 'closed'}. ${s.shelves.length} shelves.`}>
    <defs><pattern id="boards" width="80" height="26" patternUnits="userSpaceOnUse"><path d="M0 .5H80M0 13.5H80M22 0V13M62 13V26" stroke="#000" stroke-opacity=".22" fill="none" /></pattern></defs>
    <rect width={WIDTH} height={HEIGHT} rx="12" fill="#3a3029" /><rect width={WIDTH} height={HEIGHT} rx="12" fill="url(#boards)" />
    <rect x="640" y={HEIGHT - 26} width="100" height="26" rx="4" fill="#5b2f38" />
    <path d={`M640 ${HEIGHT - 3}H6V6H794V${HEIGHT - 3}H740`} fill="none" stroke="#14161a" stroke-width="12" />
    <rect x="600" y="226" width="150" height="54" rx="6" fill="#33455a" opacity=".55" /><rect x="608" y="233" width="134" height="40" rx="4" fill="none" stroke="#8fe3ff" stroke-opacity=".25" stroke-width="2" />
    {[[34, 38], [768, 200]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="13" fill="#5a4030" />{[0, 72, 144, 216, 288].map(a => <ellipse key={a} cx={x} cy={y - 10} rx="6" ry="12" fill="#4f8a5b" transform={`rotate(${a} ${x} ${y})`} />)}</g>)}
    <g><rect x="38" y="92" width="52" height="150" rx="8" fill="#7a5a3f" /><rect x="43" y="97" width="42" height="140" rx="5" fill="#8f6c4d" />
      <rect x="50" y="154" width="28" height="24" rx="4" fill="#20242b" /><rect x="54" y="158" width="20" height="8" rx="2" fill={open ? '#6cd0ff' : '#3a424d'} />
      <rect x="50" y="108" width="26" height="34" rx="3" fill="#cfe6f2" opacity=".5" /></g>
    <g class="stand" role="button" tabIndex={0} aria-label={`Display case, ${s.counter.cards.length} cards`} onClick={onCase} onKeyDown={e => { if (e.key === 'Enter') onCase(); }}><title>Display case, {s.counter.cards.length} cards</title>
      <rect class="edge" x="92" y="96" width="26" height="142" rx="4" fill="#20303a" />
      {Array.from({ length: Math.min(20, Math.ceil((s.counter.cards.length / s.counter.places) * 20)) }, (_, k) => <rect key={k} x={96 + (k % 2) * 10} y={101 + Math.floor(k / 2) * 13.4} width="8" height="11" rx="1.5" fill={['#f0c95a', '#8fc7e8', '#e59a7c', '#9fd6a8'][k % 4]} />)}
      <rect x="92" y="96" width="26" height="142" rx="4" fill="#cfeeff" opacity=".16" /></g>
    {open && <g transform="translate(24 166) rotate(90)"><ellipse rx="15" ry="9" fill="#f4f6f8" /><circle r="8" fill="#4a2f22" /></g>}
    {s.shelves.map((x, i) => {
      const [left, top] = PLACES[i], full = x.left / room(x.kind), n = x.kind === 'box' ? 4 : 12, shown = Math.ceil(full * n), step = (SHELF - 16) / n;
      const label = `Shelf ${i + 1}, ${SETS.find(o => o.id === x.set)!.name} ${x.kind === 'box' ? 'boxes' : 'packs'}, ${x.left} left`;
      return <g key={i} class="stand" role="button" tabIndex={0} aria-label={label} data-on={chosen === i ? '' : undefined} transform={`translate(${left} ${top})`}
        onClick={() => onShelf(i)} onKeyDown={e => { if (e.key === 'Enter') onShelf(i); }}>
        <title>{label}</title><rect x="-10" y="-10" width={SHELF + 20} height="80" fill="transparent" />
        <rect class="edge" width={SHELF} height="46" rx="6" fill={x.left ? "#20242b" : "#5a3324"} /><rect x="4" y="4" width={SHELF - 8} height="38" rx="4" fill="#2c3138" />
        {Array.from({ length: shown }, (_, k) => <rect key={k} x={8 + k * step} y="8" width={step - 2} height="30" rx="2" fill={PACK[x.set]} stroke="#fff" stroke-opacity=".25" />)}
        <text class="shelf-name" x={SHELF / 2} y="62" text-anchor="middle">{i + 1}. {SETS.find(o => o.id === x.set)!.name}</text>
        <text class="shelf-count" x={SHELF / 2} y="31" text-anchor="middle">{x.left || 'Empty'}</text>
      </g>;
    })}
    {!open && <rect class="night" width={WIDTH} height={HEIGHT} rx="12" fill="#070a12" opacity=".5" />}
    {inside.current.map(({ v, spot }) => <Person key={v.id} v={v} spot={spot} speed={speed} onGone={() => { inside.current = inside.current.filter(o => o.v.id !== v.id); redraw(0); }} />)}
  </svg>;
}
