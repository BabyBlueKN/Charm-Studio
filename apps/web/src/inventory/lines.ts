/** Lines of words as they were read from a picture (W-71). Pure, and without the catalogue, for the worker that reads. */
export type Box = [left: number, top: number, right: number, bottom: number];
export interface Word { text: string; /** 0 to 100, as the reader says. */ sure: number; box: Box }
/** Words that stand together, and how much their line falls to the right. */
export interface Line { words: Word[]; slope: number }

/** From here on a word of the second reading counts, of 100. */
const SURE = 70;
/** What the second reading found where the first saw nothing: only words it is sure of, each beside the others of its own line. */
export function withMissed(first: readonly Line[], second: readonly Line[]): Line[] {
  const had = first.flatMap((l) => l.words).filter((w) => /[\p{L}\d]/u.test(w.text) && w.sure > 30).map((w) => w.box);
  const free = ([l, t, r, b]: Box): boolean => !had.some((h) => Math.min(r, h[2]) - Math.max(l, h[0]) > 0.2 * Math.min(r - l, h[2] - h[0]) && Math.min(b, h[3]) - Math.max(t, h[1]) > 0.2 * Math.min(b - t, h[3] - h[1]));
  return [...first, ...second.flatMap(({ words, slope }) => { const found = words.filter((w) => w.sure >= SURE && /[\p{L}\d]/u.test(w.text) && free(w.box)); return found.length ? [{ words: found, slope }] : []; })];
}
