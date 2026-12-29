/** Short sounds made in the browser, so there are no sound files. */
const KEY = 'holo-hustle:sound';
/** Each note is [semitones above A4, start in seconds, length in seconds]. */
const SOUNDS = {
  sold: [[3, 0, .1], [10, .07, .22]],
  ask: [[7, 0, .1], [3, .1, .2]],
  arrived: [[-5, 0, .12], [0, .08, .16]],
  turn: [[-9, 0, .05]],
  holo: [[3, 0, .3], [7, .06, .3], [10, .12, .34], [15, .18, .5]],
  level: [[-2, 0, .14], [3, .11, .14], [7, .22, .14], [10, .33, .45]],
  bad: [[-5, 0, .16], [-9, .13, .3]],
} satisfies Record<string, [number, number, number][]>;
export type Sound = keyof typeof SOUNDS;

let on = true, ctx: AudioContext | undefined, lastTime = 0;
try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* stays on */ }

export const soundOn = () => on;
export function setSound(next: boolean) {
  on = next;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* kept until the page closes */ }
  if (on) play('sold');
}

/** Sounds the player causes always play. The ones that `wait` keep some distance, so fast days don't rattle. */
export function play(sound: Sound, wait = false) {
  const now = performance.now();
  if (!on || typeof AudioContext === 'undefined' || (wait && now - lastTime < 1500)) return;
  // Browsers only allow sound after the first click or key press.
  if (!navigator.userActivation?.hasBeenActive && navigator.userActivation) return;
  lastTime = now;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  for (const [note, from, long] of SOUNDS[sound]) {
    const tone = ctx.createOscillator(), loud = ctx.createGain(), at = ctx.currentTime + from + .01;
    tone.type = 'triangle';
    tone.frequency.value = 440 * 2 ** (note / 12);
    loud.gain.setValueAtTime(0, at);
    loud.gain.linearRampToValueAtTime(.07, at + .008);
    loud.gain.exponentialRampToValueAtTime(.0001, at + long);
    tone.connect(loud).connect(ctx.destination);
    tone.start(at); tone.stop(at + long + .02);
  }
}
