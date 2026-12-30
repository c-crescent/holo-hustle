// Checks for reading parts of a save, where anything can be missing or damaged.
export const isObject = (x: unknown): x is Record<string, any> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** A whole number that isn't negative. */
export const whole = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
export const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
