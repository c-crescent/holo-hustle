import { useEffect, useRef, useState } from 'preact/hooks';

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

const MARK = 'holo-hustle';
/** Lets the browser's back button undo a step inside the game. While `inside` is true there is one extra entry in the
 * history. Going back calls `back`, which returns true if there is still another step to undo. */
export function useBack(inside: boolean, back: () => boolean) {
  const step = useRef(back), marked = useRef(history.state === MARK), leaving = useRef(false), started = useRef(false);
  step.current = back;
  const mark = () => { try { history.pushState(MARK, ''); marked.current = true; } catch { /* the back button leaves the game, as it would without this */ } };
  useEffect(() => {
    const onPop = () => {
      marked.current = history.state === MARK;
      if (leaving.current) { leaving.current = false; return; }
      if (!marked.current && step.current()) mark();
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    // After a reload the entry may still be there. Keep it for the next step, because going back now could stop another reload.
    if (!started.current) { started.current = true; if (!inside) return; }
    // Wait a moment, because one tap can leave a page and open another.
    const wait = setTimeout(() => {
      if (inside && !marked.current) mark();
      else if (!inside && marked.current) { leaving.current = true; marked.current = false; history.back(); }
    }, 50);
    return () => clearTimeout(wait);
  }, [inside]);
}
