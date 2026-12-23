/**
 * Painting inside one triangle, as Bambu Studio and OrcaSlicer write it (W-26e): a text of hexadecimal digits, read
 * from its end. A digit whose two low bits are 0 is a piece painted whole: its two high bits say with what, and 3
 * there means "3 plus the next digit". Any other digit cuts the triangle into two, three or four pieces, which follow.
 * The text belongs to the order of the triangle's three points. Learned from files the installed Bambu Studio saved.
 */

export const PAINT_LIMITS = {
  /** Characters for one triangle. */
  one: 200_000,
  /** Characters for a whole file. */
  all: 60_000_000,
  /** How often a piece can be cut again. A plate of 256 mm cut down to 0.01 mm takes 15. */
  deep: 30,
} as const;

const digit = (text: string, i: number): number => {
  const c = text.charCodeAt(i);
  return c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1;
};

/** Calls `leaf` for every piece with what it is painted with and its share of the triangle. False when the text is not whole and right. */
function walk(text: string, most: number, cut: (d: number) => void, leaf: (state: number, share: number) => void): boolean {
  if (!text || text.length > PAINT_LIMITS.one) return false;
  /** Pieces still to come on each level. */
  const open = [1];
  let i = text.length - 1;
  while (open.length) {
    if (!open[open.length - 1]) { open.pop(); continue; }
    open[open.length - 1]!--;
    const d = digit(text, i--);
    if (d < 0) return false;
    const pieces = d & 3;
    if (pieces) {
      if (open.length > PAINT_LIMITS.deep || (d >> 2) > 2) return false;
      cut(d);
      open.push(pieces + 1);
      continue;
    }
    let state = d >> 2;
    if (state === 3) {
      const more = digit(text, i--);
      // 15 there would mean yet another digit: more filaments than can be painted here.
      if (more < 0 || more === 15) return false;
      state += more;
    }
    if (state > most) return false;
    leaf(state, 4 ** (1 - open.length));
  }
  return i === -1;
}

/** What the pieces of a triangle are painted with, the largest share first; 0 is not painted. Null when the text is damaged or names more than `most`. */
export function paintStates(text: string, most: number): number[] | null {
  const share = new Map<number, number>();
  if (!walk(text, most, () => undefined, (s, a) => share.set(s, (share.get(s) ?? 0) + a))) return null;
  return [...share].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([s]) => s);
}

/** The same painting with other numbers. `to[state]` is the new number; the text must have been checked. */
export function renumberPaint(text: string, to: readonly number[]): string {
  const out: number[] = [];
  const ok = walk(text, 17, (d) => out.push(d), (s) => { const n = to[s]!; if (n < 3) out.push(n << 2); else out.push(12, n - 3); });
  if (!ok || out.some((d) => !(d >= 0 && d < 16))) throw new Error('This painting cannot be read.');
  return out.reverse().map((d) => d.toString(16).toUpperCase()).join('');
}
