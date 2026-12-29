import { useEffect, useState } from 'preact/hooks';
import { CONFIG } from '../engine/config';
import { newGame, step, type Game, type Refusal } from '../engine/game';

const KEY = 'holo-hustle:save';
const freshSeed = () => Math.floor(Math.random() * 2 ** 31);

function load(): Game {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved?.version === 1) return saved;
  } catch { /* no storage, or a damaged save: start over */ }
  return newGame(freshSeed());
}
function save() {
  try {
    // Listings that never end carry Infinity, which JSON turns into null. See isMine for why that is safe.
    localStorage.setItem(KEY, JSON.stringify(store.game));
  } catch { /* the game still works without saving */ }
}

export const store = {
  game: load(),
  speed: 0,
  message: '',
};

const listeners = new Set<() => void>();
export const changed = () => listeners.forEach(f => f());

/** Re-renders the component whenever the game changes. */
export function useStore() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set(n => n + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return store;
}

let messageTimer = 0;
export function say(message: string) {
  store.message = message;
  clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => { store.message = ''; changed(); }, 3500);
  changed();
}

/** Runs a player action, shows why if it was refused, and saves. Returns true if it worked. */
export function act(result: Refusal, done?: string): boolean {
  if (result ?? done) say((result ?? done)!);
  save(); changed();
  return result === null;
}

export function setSpeed(speed: number) { store.speed = speed; changed(); }
export function restart() { store.game = newGame(freshSeed()); store.speed = 0; save(); changed(); }

let last = performance.now(), owed = 0, unsaved = 0;
setInterval(() => {
  const now = performance.now();
  const passed = Math.min(500, now - last);   // a sleeping tab doesn't fast-forward the game
  last = now;
  if (!store.speed || document.hidden) return;
  owed += (passed * store.speed * 24) / CONFIG.msPerDay;
  if (owed < 1) return;
  const before = store.game.log[0], won = store.game.wonAt;
  for (; owed >= 1; owed--) step(store.game);
  const top = store.game.log[0];
  if (top !== before && top.kind === 'sold') say(top.text);
  if (won === null && store.game.wonAt !== null) store.speed = 0;
  if ((unsaved += passed) > 1000) { unsaved = 0; save(); }
  changed();
}, 50);
addEventListener('pagehide', save);
