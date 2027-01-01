/** Which clips someone has seen: the first time a tool is chosen its clip comes by itself, after that only when the tool is pointed at. */
const KEY = 'charm-studio:clips-seen';
let now: Set<string> | null = null;
const all = (): Set<string> => {
  if (now) return now;
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    now = new Set(Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);
  } catch { now = new Set(); }
  return now;
};
export const isSeen = (name: string): boolean => all().has(name);
const keep = (): void => { try { localStorage.setItem(KEY, JSON.stringify([...all()])); } catch { /* it comes once more then */ } };
export function setSeen(name: string): void {
  if (isSeen(name)) return;
  all().add(name);
  keep();
}
/** It was taken away before one could look at it: it comes once more. */
export function unSee(name: string): void {
  if (all().delete(name)) keep();
}
