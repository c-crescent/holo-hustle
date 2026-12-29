import { useEffect, useState } from 'preact/hooks';
import { CONFIG } from '../engine/config';
import { netWorth, type Game } from '../engine/game';
import { fullDay, money } from './format';
import { setSpeed } from './store';

/** The bar along the bottom: money, the game clock and progress to the goal. */
export function Player({ g, speed }: { g: Game; speed: number }) {
  const [last, setLast] = useState(1);
  useEffect(() => { if (speed) setLast(speed); }, [speed]);
  const worth = netWorth(g), share = Math.min(100, (worth / CONFIG.goal) * 100);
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
        <div class="goal" role="progressbar" aria-label="Progress to $1,000" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)}>
          <i style={{ width: `${share}%` }} />
        </div>
      </div>
      <div class="purse worth"><span>Cash and cards</span><b>{money(worth)}</b></div>
    </footer>
  );
}
