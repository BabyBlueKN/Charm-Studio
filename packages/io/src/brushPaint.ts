/**
 * Painting with a round brush inside the triangles of a part, in the text of `trianglePaint.ts`. Only cuts into four are written, each side at its middle: a triangle at the
 * edge of the brush is cut until its pieces are small, one that lies in it whole is painted whole.
 */
import { PAINT_LIMITS } from './trianglePaint';

type P = readonly [number, number, number];
/** What a piece is painted with, or its four pieces: the middle one, then those at the third, the second and the first corner. */
type Quad = number | readonly [Quad, Quad, Quad, Quad];

/** Null for a text with other cuts. */
function read(text: string): Quad | null {
  let i = text.length - 1;
  const next = (deep: number): Quad | null => {
    const d = i >= 0 ? parseInt(text[i--]!, 16) : NaN, cuts = d & 3;
    if (!(d >= 0) || deep > PAINT_LIMITS.deep) return null;
    if (cuts === 3) { const out: Quad[] = []; for (let k = 0; k < 4; k++) { const q = next(deep + 1); if (q === null) return null; out.push(q); } return out as unknown as Quad; }
    return cuts || d >> 2 === 3 ? null : d >> 2;
  };
  const q = next(0);
  return i === -1 ? q : null;
}
function write(q: Quad): string {
  if (q === 0) return '';
  const out: number[] = [], put = (p: Quad): void => { if (typeof p === 'number') out.push(p << 2); else { out.push(3); p.forEach(put); } };
  put(q);
  return out.reverse().map((d) => d.toString(16).toUpperCase()).join('');
}
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], far = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far a point is from a side. */
function toSide(p: P, a: P, b: P): number { const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1))); return far(p, [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]); }
/** How far a point is from a triangle. */
function toTriangle(p: P, a: P, b: P, c: P): number {
  const u = sub(b, a), v = sub(c, a), n: P = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...n);
  const inside = long > 0 && ([[a, b], [b, c], [c, a]] as const).every(([s, t]) => { const e = sub(t, s), w = sub(p, s); return (e[1] * w[2] - e[2] * w[1]) * n[0] + (e[2] * w[0] - e[0] * w[2]) * n[1] + (e[0] * w[1] - e[1] * w[0]) * n[2] >= 0; });
  return inside ? Math.abs(dot(sub(p, a), n)) / long : Math.min(toSide(p, a, b), toSide(p, b, c), toSide(p, c, a));
}

/**
 * The painting of a triangle after a dab: all of it that is nearer to `at` than `radiusMm` gets `state` (0 takes the painting away, 1 and 2 are the two marks). Pieces are cut
 * down to `leastMm`. Empty when nothing of it is painted.
 */
export function paintDab(text: string | undefined, [a, b, c]: readonly [P, P, P], at: P, radiusMm: number, state: 0 | 1 | 2, leastMm: number): string {
  const was = text ? read(text) : 0;
  if (was === null) throw new Error('This painting cannot be read.');
  const go = (q: Quad, a: P, b: P, c: P): Quad => {
    if (q === state || toTriangle(at, a, b, c) >= radiusMm) return q;
    if (Math.max(far(at, a), far(at, b), far(at, c)) <= radiusMm) return state;
    if (Math.max(far(a, b), far(b, c), far(c, a)) <= leastMm) return far(at, [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]) < radiusMm ? state : q;
    const [m, k, j, i] = typeof q === 'number' ? [q, q, q, q] : q, ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    const next = [go(m, ab, bc, ca), go(k, bc, c, ca), go(j, ab, b, bc), go(i, a, ab, ca)] as const;
    return typeof next[0] === 'number' && next.every((p) => p === next[0]) ? next[0] : next;
  };
  return write(go(was, a, b, c));
}
