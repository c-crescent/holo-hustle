import { useState } from 'preact/hooks';
import { guidePrice, type Game } from '../engine/game';
import { longAgo, money } from './format';

const W = 320, H = 130, L = 48, R = 8, T = 10, B = 22;

/** Guide price over the last year: one line, with the exact value on hover or arrow keys. */
export function Chart({ g, product }: { g: Game; product: string }) {
  const [at, setAt] = useState<number | null>(null);
  const weeks = g.markets[product].history.slice(-52), sinceWeek = ((g.hour % 168) + 168) % 168;
  const points = weeks.map((cents, i) => ({ cents, hour: g.hour - sinceWeek - (weeks.length - 1 - i) * 168 }));
  if (sinceWeek) points.push({ cents: guidePrice(g, product), hour: g.hour });

  const values = points.map(p => p.cents), lo = Math.min(...values) * 0.95, hi = Math.max(...values) * 1.05;
  const h0 = points[0].hour, h1 = points[points.length - 1].hour;
  const x = (h: number) => L + ((h - h0) / (h1 - h0)) * (W - L - R);
  const y = (c: number) => T + (1 - (c - lo) / (hi - lo)) * (H - T - B);
  const ticks = [lo + (hi - lo) * 0.1, lo + (hi - lo) * 0.9];
  const shown = at === null ? null : points[Math.min(at, points.length - 1)];

  const move = (e: PointerEvent) => {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const share = (((e.clientX - box.left) / box.width) * W - L) / (W - L - R);
    setAt(Math.round(Math.min(1, Math.max(0, share)) * (points.length - 1)));
  };
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (d) { e.preventDefault(); setAt(Math.min(points.length - 1, Math.max(0, (at ?? points.length - 1) + d))); }
  };

  return (
    <figure class="chart">
      <figcaption>{shown ? <><b>{money(shown.cents)}</b> {longAgo(g.hour - shown.hour)}</> : 'Market price'}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" onPointerMove={move} onPointerLeave={() => setAt(null)} onKeyDown={key}
        aria-label={`Market price from ${money(values[0])} ${longAgo(g.hour - h0)} to ${money(values[values.length - 1])} ${longAgo(g.hour - h1)}`}>
        {ticks.map(t => <g key={t}>
          <line class="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
          <text x={L - 6} y={y(t) + 4} text-anchor="end">{money(Math.round(t))}</text>
        </g>)}
        <text x={L} y={H - 5}>{longAgo(g.hour - h0)}</text>
        <text x={W - R} y={H - 5} text-anchor="end">{longAgo(g.hour - h1)}</text>
        <polyline class="line" points={points.map(p => `${x(p.hour)},${y(p.cents)}`).join(' ')} />
        {shown && <>
          <line class="cross" x1={x(shown.hour)} x2={x(shown.hour)} y1={T} y2={H - B} />
          <circle class="dot" cx={x(shown.hour)} cy={y(shown.cents)} r="4.5" />
        </>}
      </svg>
    </figure>
  );
}
