import { useEffect, useState } from 'preact/hooks';
import { CONFIG } from '../engine/config';
import { netWorth, rank, type Game } from '../engine/game';
import { fullDay, money } from './format';
import { setSpeed } from './store';

/** The bar along the bottom: money, the game clock and progress to the next reputation level. */
export function Player({ g, speed }: { g: Game; speed: number }) {
  const [last, setLast] = useState(1);
  useEffect(() => { if (speed) setLast(speed); }, [speed]);
  const worth = netWorth(g), { now, next, share } = rank(g);
  const left = next ? `Sell ${money(next.sold - g.sold)} more for ${next.name}` : 'Top level';
  return (
    <footer class="player">
      <div class="purse"><span>Cash</span><b>{money(g.cash)}</b></div>
      <div class="deck">
        <div class="speeds" role="group" aria-label="Game clock">
          <span class="date">{fullDay(g.hour)}</span>
          <button class="play" aria-label={speed ? 'Pause' : 'Play'} onClick={() => setSpeed(speed ? 0 : last)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={speed ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'} /></svg>
          </button>
          <span class="rates">{[1, 3, 8].map(s => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>)}</span>
        </div>
        <div class="rank">
          <span>{now.name}</span>
          <div class="goal" role="progressbar" aria-label="Progress to the next reputation level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(share)}
            aria-valuetext={left}><i style={{ width: `${share}%` }} /></div>
          <span>{left}</span>
        </div>
      </div>
      <div class="purse worth"><span>Cash and cards</span><b>{money(worth)}{worth < CONFIG.goal && <small> of {money(CONFIG.goal).replace('.00', '')}</small>}</b></div>
    </footer>
  );
}
