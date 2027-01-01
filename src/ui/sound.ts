/** Short sounds made in the browser, so there are no sound files. */
const KEY = 'holo-hustle:sound', TAPS = 'holo-hustle:taps';

/** When it starts and how long it takes in seconds, how loud it is (1 is normal), and where it slides to. */
interface Shape { at: number; long: number; loud: number; to: number }
type Part = Shape & ({ note: number } | { hiss: number });
/** A note, in semitones above A4. */
const tone = (note: number, at: number, long: number, loud = 1, to = note): Part => ({ note, at, long, loud, to });
/** Noise around a pitch in hertz, for paper, foil and knocks. */
const hiss = (hz: number, at: number, long: number, loud = 1, to = hz): Part => ({ hiss: hz, at, long, loud, to });

const FLICK = hiss(3200, 0, .07, 2.4, 1400);
/** From least to most important. When several happen at once, only the last of them in this list plays. */
export const SOUNDS = {
  tap: [hiss(1700, 0, .03, .9), tone(-2, 0, .035, .22)],
  done: [tone(0, 0, .07, .6), tone(3, .05, .1, .6)],
  event: [tone(-5, 0, .12), tone(0, .08, .16)],
  arrived: [hiss(260, 0, .12, 4), tone(-17, 0, .14, 1.3, -24), tone(0, .12, .18, .8)],
  ask: [tone(7, 0, .1), tone(3, .1, .2)],
  no: [hiss(320, 0, .06, 3), tone(-14, 0, .13, 1.2, -18)],
  flick: [FLICK],
  tear: [hiss(2200, 0, .3, 2.6, 6000), hiss(5200, .05, .04, 2), hiss(4300, .13, .04, 2), hiss(6000, .2, .05, 2)],
  paid: [tone(19, 0, .06, .45), tone(14, .06, .07, .5), tone(7, .12, .18, .7)],
  sold: [tone(3, 0, .1), tone(10, .07, .22)],
  graded: [tone(7, 0, .2), tone(10, .1, .32)],
  ten: [tone(7, 0, .2), tone(10, .1, .22), tone(15, .2, .28), tone(19, .3, .5)],
  holo: [FLICK, tone(3, 0, .3), tone(7, .06, .3), tone(10, .12, .34), tone(15, .18, .5)],
  secret: [FLICK, tone(3, 0, .3), tone(7, .07, .3), tone(10, .14, .34), tone(15, .21, .4), tone(19, .28, .5), tone(22, .35, .6), tone(27, .44, 1, .7), hiss(7500, .3, .8, .5, 9500)],
  bad: [tone(-5, 0, .16), tone(-9, .13, .3)],
  level: [tone(-2, 0, .14), tone(3, .11, .14), tone(7, .22, .14), tone(10, .33, .45)],
  broke: [tone(-2, 0, .2), tone(-5, .18, .2), tone(-9, .36, .22), tone(-14, .54, .7, 1.2, -16)],
} satisfies Record<string, Part[]>;
export type Sound = keyof typeof SOUNDS;
const ORDER = Object.keys(SOUNDS) as Sound[];
const rankOf = (s: Sound) => ORDER.indexOf(s);
/** Heard many times in a row, so they change a little in pitch. */
const VARIES: Sound[] = ['tap', 'flick'];

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, text: string) => { try { localStorage.setItem(key, text); } catch { /* kept until the page closes */ } };

/** "on" is the normal volume. Versions before 1.11 only knew "on" and "off". */
export type Volume = 'off' | 'quiet' | 'on';
const LOUD: Record<Volume, number> = { off: 0, quiet: .4, on: 1 };
const kept = read(KEY);
let level: Volume = kept === 'off' || kept === 'quiet' ? kept : 'on', taps = read(TAPS) !== 'off';

export const volume = () => level;
export function setVolume(next: Volume) { level = next; write(KEY, next); play('sold'); }
export const tapsOn = () => taps;
export function setTaps(next: boolean) { taps = next; write(TAPS, next ? 'on' : 'off'); }

let noise: AudioBuffer | undefined;
/** Puts one sound on the speakers, or on anything else that takes sound. */
export function render(ctx: BaseAudioContext, sound: Sound, loud = 1, bend = 1) {
  for (const part of SOUNDS[sound] as Part[]) {
    const at = ctx.currentTime + part.at + .01, end = at + part.long, gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(.07 * loud * part.loud, at + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, end);
    gain.connect(ctx.destination);
    let source: AudioScheduledSourceNode, pitch: AudioParam, hz: (x: number) => number;
    if ('note' in part) {
      const tone = source = ctx.createOscillator();
      tone.type = 'triangle';
      pitch = tone.frequency; hz = x => 440 * 2 ** (x / 12);
      tone.connect(gain);
    } else {
      if (!noise) {
        noise = ctx.createBuffer(1, 22050, 22050);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const hiss = source = ctx.createBufferSource(), band = ctx.createBiquadFilter();
      hiss.buffer = noise; hiss.loop = true;
      band.type = 'bandpass';
      pitch = band.frequency; hz = x => x;
      hiss.connect(band).connect(gain);
    }
    pitch.setValueAtTime(hz('note' in part ? part.note : part.hiss) * bend, at);
    pitch.exponentialRampToValueAtTime(hz(part.to) * bend, end);
    source.start(at); source.stop(end + .02);
  }
}

let ctx: AudioContext | undefined, lastTime = -Infinity, next: Sound | undefined;
/**
 * Sounds the player causes always play. Ones that `wait` keep some distance, so fast days don't rattle, but bad news and new levels always get through.
 * Everything asked for in one go counts as one moment, and only the most important of it plays.
 */
export function play(sound: Sound, wait = false) {
  const now = performance.now();
  if (level === 'off' || (sound === 'tap' && !taps) || typeof AudioContext === 'undefined') return;
  if (wait && rankOf(sound) < rankOf('bad') && now - lastTime < 1500) return;
  // Browsers only allow sound after the first click or key press.
  if (!navigator.userActivation?.hasBeenActive && navigator.userActivation) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  if (next) { if (rankOf(sound) > rankOf(next)) next = sound; return; }
  next = sound;
  setTimeout(() => {
    const chosen = next!;
    next = undefined;
    if (level === 'off') return;
    if (chosen !== 'tap') lastTime = performance.now();
    render(ctx!, chosen, LOUD[level], VARIES.includes(chosen) ? 2 ** ((Math.random() - .5) / 5) : 1);
  });
}

/** Menus, switches and the clock. Cards in a list stay silent. */
const TAPPED = 'nav button, .speeds button, .seg button, .fresh, button[aria-pressed]:not(.row, .shelf *, .haggle *), button[aria-expanded]';
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => { if ((e.target as Element).closest?.(TAPPED)) play('tap'); });
  document.addEventListener('change', e => { if ((e.target as Element).matches?.('select')) play('tap'); });
}
