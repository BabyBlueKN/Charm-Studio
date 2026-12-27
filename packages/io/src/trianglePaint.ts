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

type Share = readonly [number, number, number];
/** A piece of a painted triangle: its corners as shares of the triangle's three, and what it is painted with. */
export interface PaintPiece { corners: readonly [Share, Share, Share]; state: number }
const middle = (a: Share, b: Share): Share => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/**
 * Where the pieces lie. The two high bits of a digit that cuts name the corner to begin with, a. One cut goes from there to the middle of the
 * side across. Two leave the point at a whole; three leave a middle piece. The pieces are written with the last one first.
 */
export function paintPieces(text: string, most: number): PaintPiece[] | null {
  const out: PaintPiece[] = [], open: PaintPiece['corners'][] = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  const ok = walk(text, most, (d) => {
    const [p, q, r] = open.pop()!, s = d >> 2, [a, b, c] = s === 1 ? [q, r, p] : s === 2 ? [r, p, q] : [p, q, r], ab = middle(a, b), bc = middle(b, c), ca = middle(c, a), cuts = d & 3;
    // The last is taken first.
    open.push(...(cuts === 1 ? [[a, b, bc], [bc, c, a]] : cuts === 2 ? [[a, ab, ca], [ab, b, ca], [b, c, ca]] : [[a, ab, ca], [ab, b, bc], [bc, c, ca], [ab, bc, ca]]) as unknown as PaintPiece['corners'][]);
  }, (state) => { out.push({ corners: open.pop()!, state }); });
  return ok ? out : null;
}

/** How much of triangle `t` lies in `of`, both flat, as a share of `of`'s own measure. */
function overlap(t: readonly Share[], of: readonly Share[]): number {
  const side = (a: Share, b: Share, p: Share): number => (b[1] - a[1]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[1] - a[1]), way = Math.sign(side(of[0]!, of[1]!, of[2]!));
  let ring = [...t];
  for (let i = 0; i < 3 && ring.length; i++) {
    const a = of[i]!, b = of[(i + 1) % 3]!, next: Share[] = [];
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length]!, f = way * side(a, b, p), g = way * side(a, b, q);
      if (f >= 0) next.push(p);
      if (f * g < 0) { const w = f / (f - g); next.push([p[0] + w * (q[0] - p[0]), p[1] + w * (q[1] - p[1]), p[2] + w * (q[2] - p[2])]); }
    });
    ring = next;
  }
  let sum = 0;
  for (let i = 1; i + 1 < ring.length; i++) sum += Math.abs(side(ring[0]!, ring[i]!, ring[i + 1]!));
  return sum;
}

/**
 * The painting of a triangle on a smaller one that lies in it: `corners`, as shares of its three. Where a border runs through, it is cut again
 * until its sides are at most `leastMm`; `longMm` is its longest side. Empty when nothing there is painted.
 */
export function paintWithin(text: string, most: number, corners: PaintPiece['corners'], longMm: number, leastMm: number): string {
  const all = paintPieces(text, most);
  if (!all) throw new Error('This painting cannot be read.');
  const digits: number[] = [];
  const put = (t: PaintPiece['corners'], long: number, from: readonly PaintPiece[]): void => {
    const own = overlap(t, t), share = new Map<number, number>(), here = from.filter((p) => { const o = overlap(t, p.corners); if (o > 1e-6 * own) share.set(p.state, (share.get(p.state) ?? 0) + o); return o > 1e-6 * own; });
    if (share.size > 1 && long > leastMm) {
      const [a, b, c] = t, ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
      digits.push(3);
      for (const q of [[ab, bc, ca], [bc, c, ca], [ab, b, bc], [a, ab, ca]] as const) put(q, long / 2, here);
      return;
    }
    const state = [...share].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
    if (state < 3) digits.push(state << 2); else digits.push(12, state - 3);
  };
  put(corners, longMm, all);
  return digits.some((d) => d !== 0 && d !== 3) ? digits.reverse().map((d) => d.toString(16).toUpperCase()).join('') : '';
}
