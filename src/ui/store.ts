import { useEffect, useState } from 'preact/hooks';
import { CONFIG } from '../engine/config';
import { isOver } from '../engine/copies';
import { checkGoals } from '../engine/goals';
import { level, newGame, rank, slots, step, unlocks, week, type Entry, type Game, type Refusal } from '../engine/game';
import { restore, serialize } from '../engine/save';
import { money, packCount } from './format';
import { play, type Sound } from './sound';

const KEY = 'holo-hustle:save', DAMAGED = 'holo-hustle:damaged-save';
const freshSeed = () => Math.floor(Math.random() * 2 ** 31);

/** Browser storage can be missing or full. The game still works, it just can't save. */
const storage = {
  read(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  write(key: string, text: string) { try { localStorage.setItem(key, text); return true; } catch { return false; } },
};

/** The save this page started from. */
let loaded: string | null = null;
function load(): { game: Game; message: string } {
  const text = loaded = storage.read(KEY);
  const game = text === null ? null : restore(text);
  if (game) { checkGoals(game); return { game, message: '' }; }
  if (text !== null) storage.write(DAMAGED, text);   // kept, in case it can be rescued by hand
  return { game: newGame(freshSeed()), message: text === null ? '' : 'Your saved game was damaged, so this is a new one.' };
}

export const store = { ...load(), speed: 0, elsewhere: false };

let lastSave = 0, warned = false;
function save() {
  if (store.elsewhere) return;
  lastSave = performance.now();
  if (storage.write(KEY, serialize(store.game)) || warned) return;
  warned = true;
  say('This browser can’t save your game. Download a backup in Settings before you close it.');
}

// Another tab saved, so that one is in charge now. This tab stops until the player picks it.
addEventListener('storage', e => {
  // A reload can hear of the save the page made just before it. That is the one it loaded, so nobody else is playing.
  if (e.key !== KEY || e.newValue === null || e.newValue === loaded) return;
  store.elsewhere = true; store.speed = 0;
  changed();
});
export function playHere() {
  store.game = load().game; store.elsewhere = false; settle();
  save(); changed();
}

export const backupText = () => serialize(store.game);
/** Replaces the current game with a backup. Returns false and changes nothing if it can't be read. */
export function useBackup(text: string): boolean {
  const game = restore(text);
  if (!game) return false;
  store.game = game; store.speed = 0; settle();
  save(); changed();
  return true;
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach(f => f());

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
  messageTimer = window.setTimeout(() => { store.message = ''; changed(); }, 6000);
  changed();
}

if (store.message) say(store.message);   // starts the timer for a message from loading

/** What each entry in the history sounds like. The ones left out are silent when they happen by themselves. */
function soundOf(e: Entry): Sound | undefined {
  switch (e.kind) {
    case 'bought': return 'paid';
    case 'sold': case 'won': return 'sold';
    case 'traded': return e.cents < 0 ? 'paid' : 'sold';
    case 'opened': return 'tear';
    case 'arrived': case 'delivered': return 'arrived';
    case 'set': case 'event': case 'cup': case 'regular': return 'event';
    case 'graded': return e.text.endsWith(' grade 10') ? 'ten' : 'graded';
    case 'outbid': case 'returned': case 'shady': case 'fake': case 'late': return 'bad';
    case 'bankrupt': return 'broke';
    case 'milestone': case 'goal': return 'level';
  }
}
let heard = store.game.log[0];
/** Plays what is new in the history, once. Returns false if none of it has a sound. */
function hear(wait: boolean): boolean {
  let any = false;
  for (const e of store.game.log) {
    if (e === heard) break;
    const sound = soundOf(e);
    if (sound) { play(sound, wait); any = true; }
  }
  heard = store.game.log[0];
  return any;
}

let levelSeen = level(store.game);
/** Celebrates a new reputation level, whichever way it was earned. */
function announce() {
  const now = level(store.game);
  if (now > levelSeen) { play('level'); say(`Reputation level ${now + 1}! ${packCount(rank(store.game).now.packs)} of each set a week and ${slots(store.game)} selling places.${unlocks(now).length ? ` New: ${unlocks(now).join(' and ')}.` : ''}`); }
  levelSeen = now;
}

let milestone = store.game.log[0];
/** After another game was loaded: what already happened in it stays quiet. */
function settle() { levelSeen = level(store.game); heard = milestone = store.game.log[0]; }

/** Runs a player action, shows why if it was refused, and saves. Returns true if it worked. `sound` is for actions that don't show in the history. */
export function act(result: Refusal, done?: string, sound?: Sound): boolean {
  if (result ?? done) say((result ?? done)!);
  checkGoals(store.game);
  const top = store.game.log[0];
  if (top?.kind === 'milestone' && top !== milestone) say(top.text);
  milestone = top;
  if (result !== null) play('no');
  else if (sound) play(sound);
  if (!hear(false) && result === null && !sound) play(done ? 'done' : 'tap');
  announce();
  save(); changed();
  return result === null;
}

export function setSpeed(speed: number) { store.speed = speed; changed(); }
export function restart() { store.game = newGame(freshSeed()); store.speed = 0; settle(); save(); changed(); }

/** Things that happen by themselves and are worth a message. */
const NEWS = ['sold', 'arrived', 'won', 'outbid', 'returned', 'shady', 'event', 'regular', 'cup', 'set', 'fake', 'graded', 'delivered', 'late', 'milestone'];
let drawn = 0, drawing = 0;
/** Updates the screen and measures how long that takes. */
function draw() {
  const from = performance.now();
  changed();
  setTimeout(() => { drawn = performance.now(); drawing = drawn - from; });
}
let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now();
  const passed = Math.min(500, now - last);   // a sleeping tab doesn't fast-forward the game
  last = now;
  if (!store.speed || document.hidden) return;
  owed += (passed * store.speed * 24) / CONFIG.msPerDay;
  if (owed < 1) return;
  const newest = store.game.offers.at(-1)?.id ?? 0, before = store.game.log[0], won = store.game.wonAt, { fortune } = store.game.goals, broke = store.game.bankruptAt, weeks = Math.floor(store.game.hour / 168);
  for (; owed >= 1; owed--) step(store.game);
  const top = store.game.log[0];
  if (top !== before && NEWS.includes(top.kind)) say(top.text);
  const offer = store.game.offers.at(-1);
  if (offer && offer.id > newest) play('ask', true);
  if (offer && offer.id > newest) say(offer.item === undefined ? 'Someone has something to sell you.' : 'You have a new offer.');
  if (Math.floor(store.game.hour / 168) > weeks) {
    const last = week(store.game, 1);
    say(`New packs are in. Last week: ${money(last.in)} in, ${money(last.out)} out.`);
  }
  hear(true);
  announce();
  if ((won === null && store.game.wonAt !== null) || store.game.goals.fortune !== fortune || store.game.bankruptAt !== broke || isOver(store.game)) store.speed = 0;
  if (now - lastSave > 1000) save();
  // A long list on a slow phone redraws less often, so taps still get through.
  if (!store.speed || now - drawn >= drawing * 3) draw();
}, 50);
addEventListener('pagehide', save);

/** What the game says when a card goes into the player's collection. */
export const COLLECTED = 'It’s in your collection now.';
