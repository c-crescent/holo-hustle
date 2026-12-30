import { useState } from 'preact/hooks';

const KEY = 'holo-hustle:view';
let view: Record<string, unknown> = {};
try { view = { ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* start with nothing chosen */ }
function store() {
  try { localStorage.setItem(KEY, JSON.stringify(view)); } catch { /* kept until the page closes */ }
}

/** Like useState for a search, filter or sorting choice, but kept when the player leaves the page or closes the game. */
export function useKept<T extends string>(key: string, start: T, allowed?: readonly string[]): [T, (value: T) => void] {
  const [value, set] = useState<T>(() => {
    const old = view[key];
    return typeof old === 'string' && (!allowed || allowed.includes(old)) ? old as T : start;
  });
  return [value, next => { view[key] = next; store(); set(next); }];
}

/** Reads or changes such a choice from another page. */
export const kept = (key: string) => view[key];
export function keep(key: string, value: string): void { view[key] = value; store(); }

/** For a new or loaded game, which starts with nothing filtered. */
export function resetView() {
  view = {};
  store();
}
