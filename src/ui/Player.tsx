import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CONFIG } from '../engine/config';
import { debt } from '../engine/bank';
import { held } from '../engine/auctions';
import { netWorth, rank, unlocks, type Game } from '../engine/game';
import { clock, day, weekAndYear, weekday, money, packCount } from './format';
import { play } from './sound';
import { setSpeed } from './store';

const SPEEDS = [1, 3, 8];
const dollars = (cents: number) => `${cents < 0 ? '−' : ''}$${Math.round(Math.abs(cents) / 100).toLocaleString('en-US')}`;

// Whether the player last moved around with Tab. Browsers can't tell us once a key has been pressed.
let tabbing = false;
addEventListener('pointerdown', () => { tabbing = false; }, true);
addEventListener('keydown', e => { if (e.key === 'Tab') tabbing = true; }, true);

/** The bar along the bottom: money, the game clock and the reputation level. */
export function Player({ g, speed }: { g: Game; speed: number }) {
  const [last, setLast] = useState(1);
  useEffect(() => { if (speed) setLast(speed); }, [speed]);
  useLayoutEffect(() => {   // ready as soon as the page shows
    const onKey = (e: KeyboardEvent) => {
      const at = document.activeElement as HTMLElement | null, pick = SPEEDS[Number(e.key) - 1];
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.key !== ' ' && !pick)) return;
      // Leave typing alone, and Space on a control reached with Tab, where it presses that control.
      if (at?.matches('input, textarea') || (tabbing && at?.matches(pick ? 'select' : 'button, select, a')) || document.querySelector('.veil')) return;
      at?.blur();   // or Space would also press the last thing clicked
      e.preventDefault();
      setSpeed(pick ?? (speed ? 0 : last));
      play('tap');
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [speed, last]);
  const worth = netWorth(g), target = g.wonAt === null ? CONFIG.goal : CONFIG.fortune, goal = worth < target;
  return (
    <footer class="player">
      <div class="purse">
        <span>Cash + inventory{held(g) > 0 && <i> and bids</i>}{debt(g) > 0 && <i> − debt</i>}{goal && <small> / goal</small>}</span>
        <p><b>{g.cash < 100_000 ? money(g.cash) : dollars(g.cash)}</b> + {dollars(worth - g.cash)}{goal && <small> / {target >= 1_000_000 ? `$${target / 100_000}k` : dollars(target)}</small>}</p>
      </div>
      <div class="speeds" role="group" aria-label="Game clock">
        <span class="date"><i class="weekday">{weekday(g.hour)}, </i>{day(g.hour)}<i class="more">, {weekAndYear(g.hour)}</i> <b>{clock(g.hour)}</b></span>
        <button class="play" aria-label={speed ? 'Pause' : 'Play'} aria-keyshortcuts="Space" title={`${speed ? 'Pause' : 'Play'} (Space)`} onClick={() => setSpeed(speed ? 0 : last)}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={speed ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'} /></svg>
        </button>
        <span class="rates">{SPEEDS.map((s, i) => <button key={s} aria-keyshortcuts={`${i + 1}`} title={`Speed ${s}× (${i + 1})`} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>)}</span>
      </div>
      <Rank g={g} />
    </footer>
  );
}

/** The reputation level. Pointing at it, or tapping it, shows what it gives and what the next one brings. */
function Rank({ g }: { g: Game }) {
  const { lv, now, next } = rank(g), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current!.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away);
    addEventListener('keydown', away);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', away); };
  }, [open]);
  const mouse = (to: boolean) => (e: PointerEvent) => { if (e.pointerType === 'mouse') setOpen(to); };
  const gives = (l: typeof now) => `${packCount(l.packs)} of each set a week and ${l.slots} selling places`;
  const opens = (lv: number) => unlocks(lv).length ? ` It also opens ${unlocks(lv).join(' and ')}.` : '';
  return <div class="rank" role="group" aria-label="Reputation" ref={box} onPointerEnter={mouse(true)} onPointerLeave={mouse(false)}>
    <button aria-expanded={open} onBlur={() => setOpen(false)} onClick={e => { if ((e as unknown as PointerEvent).pointerType !== 'mouse') setOpen(!open); }}>
      <b>{now.name}</b><span>{next ? `Sell ${money(next.sold - g.sold)} more for ${next.name}` : `Level ${lv + 1}, the top level for now`}</span>
    </button>
    {open && <div class="about" role="status">
      <p class="small-only">You have {money(g.cash)} in cash and {dollars(netWorth(g) - g.cash)} in inventory{held(g) > 0 && ' and bids'}{debt(g) > 0 && ', less your debt'}.</p>
      <p class="level"><b>{now.name}</b> <span>Level {lv + 1}</span></p>
      <p>You get {gives(now)}.</p>
      <p>{next ? `Sell ${money(next.sold - g.sold)} more to become ${next.name}, with ${gives(next)}.${opens(lv + 1)}` : 'This is the top level for now.'}</p>
    </div>}
  </div>;
}
