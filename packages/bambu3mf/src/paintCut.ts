/**
 * What was painted on a part ("support here", "no support here"), for our own support: the painted triangles are cut into their pieces, so that the ribs and the cradle
 * see a face that is painted in part as it is. The text of a triangle is read as in io/trianglePaint.ts, which this package may not depend on.
 */
import type { Mesh } from './writer';

export type SupportMarks = ReadonlyMap<number, string>;
/** 0: not painted, 1: support here, 2: none here. */
type State = 0 | 1 | 2;
type Share = readonly [number, number, number];
type Corners = readonly [Share, Share, Share];
export interface PaintedCut {
  mesh: Pick<Mesh, 'positions' | 'indices'> & { paint?: Uint8Array };
  /** Of each piece: whether support may touch it, being hidden and not painted against it; whether it shows and may have the slicer's; what it is painted with. */
  hidden: Uint8Array;
  shows: Uint8Array;
  state: Uint8Array;
  /** Of each piece: its triangle, and which piece of it, -1 for all of it. */
  of: Int32Array;
  leaf: Int32Array;
}
const middle = (a: Share, b: Share): Share => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** The digits of a text from its end, each with the state it paints a piece with, or null where it cuts. */
function* digits(mark: string): Generator<{ d: number; state: State | null }> {
  for (let i = mark.length - 1; i >= 0; i--) { const d = parseInt(mark[i]!, 16); yield { d, state: d & 3 ? null : ((d >> 2) as State) }; }
}
function piecesOf(mark: string): { corners: Corners; state: State }[] {
  const out: { corners: Corners; state: State }[] = [], open: Corners[] = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  for (const { d, state } of digits(mark)) {
    const [p, q, r] = open.pop()!;
    if (state !== null) { out.push({ corners: [p, q, r], state }); continue; }
    const s = d >> 2, [a, b, c] = s === 1 ? [q, r, p] : s === 2 ? [r, p, q] : [p, q, r], ab = middle(a, b), bc = middle(b, c), ca = middle(c, a), cuts = d & 3;
    const parts: Corners[] = cuts === 1 ? [[a, b, bc], [bc, c, a]] : cuts === 2 ? [[a, ab, ca], [ab, b, ca], [b, c, ca]] : [[a, ab, ca], [ab, b, bc], [bc, c, ca], [ab, bc, ca]];
    open.push(...parts);
  }
  return out;
}
/** Whether any of it asks for support. */
export const asksHere = (marks: SupportMarks | undefined): boolean => !!marks && [...new Set(marks.values())].some((m) => [...digits(m)].some((x) => x.state === 1));

export function cutPainted({ positions, indices, paint }: Pick<Mesh, 'positions' | 'indices'> & { paint?: ArrayLike<number> }, hidden: ArrayLike<number>, marks: SupportMarks): PaintedCut {
  const p = Array.from(positions), x: number[] = [], of: number[] = [], leaf: number[] = [], state: State[] = [];
  for (let t = 0; t < indices.length / 3; t++) {
    const c = [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!], mark = marks.get(t), pieces = mark ? piecesOf(mark) : [];
    if (pieces.every((q) => q.state === pieces[0]!.state)) { x.push(...c); of.push(t); leaf.push(-1); state.push(pieces[0]?.state ?? 0); continue; }
    pieces.forEach((q, k) => {
      for (const s of q.corners) { x.push(p.length / 3); for (let a = 0; a < 3; a++) p.push(s[0] * positions[3 * c[0]! + a]! + s[1] * positions[3 * c[1]! + a]! + s[2] * positions[3 * c[2]! + a]!); }
      of.push(t); leaf.push(k); state.push(q.state);
    });
  }
  return {
    mesh: { positions: Float64Array.from(p), indices: Uint32Array.from(x), ...(paint && { paint: Uint8Array.from(of, (t) => paint[t]!) }) },
    hidden: Uint8Array.from(of, (t, q) => (hidden[t] && state[q] !== 2 ? 1 : 0)), shows: Uint8Array.from(of, (t, q) => (!hidden[t] && state[q] !== 2 ? 1 : 0)),
    state: Uint8Array.from(state), of: Int32Array.from(of), leaf: Int32Array.from(leaf),
  };
}
/** The painting, with none from the slicer on the pieces that ours holds. */
export function paintedHeld(marks: SupportMarks, { of, leaf }: PaintedCut, held: readonly number[]): Map<number, string> {
  const out = new Map(marks), some = new Map<number, Set<number>>();
  for (const q of held) {
    if (leaf[q] === -1) out.set(of[q]!, '8');
    else { const s = some.get(of[q]!) ?? new Set(); s.add(leaf[q]!); some.set(of[q]!, s); }
  }
  for (const [t, leaves] of some) {
    let k = 0;
    out.set(t, [...digits(marks.get(t)!)].map(({ d, state }) => (state === null ? d : leaves.has(k++) ? 8 : d)).reverse().map((d) => d.toString(16).toUpperCase()).join(''));
  }
  return out;
}
/**
 * Whether so much is painted green, looks down and is not held by ours that the slicer has to: more than `leftMm2`, or more than a share of the green, so that a small spot counts too.
 * Seen from the plate. What lies on the plate needs none.
 */
export function greenLeft({ mesh: { positions: p, indices: x }, state }: PaintedCut, held: readonly number[], { leftMm2, leftShare, onPlateMm }: { leftMm2: number; leftShare: number; onPlateMm: number }): boolean {
  const ours = new Set(held);
  let low = Infinity, all = 0, left = 0;
  for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!);
  state.forEach((s, q) => {
    if (s !== 1) return;
    const [a, b, c] = [3 * x[3 * q]!, 3 * x[3 * q + 1]!, 3 * x[3 * q + 2]!], down = ((p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!)) / 2;
    if (down <= 0 || Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) <= low + onPlateMm) return;
    all += down;
    if (!ours.has(q)) left += down;
  });
  return left > Math.min(leftMm2, leftShare * all);
}
/** Whether a point on the part lies where none may come, or so near to it, mm. */
export function onRed({ mesh: { positions: p, indices: x }, state }: PaintedCut, [X, Y, Z]: readonly [number, number, number], near: number): boolean {
  return state.some((s, q) => {
    if (s !== 2) return false;
    const [a, b, c] = [3 * x[3 * q]!, 3 * x[3 * q + 1]!, 3 * x[3 * q + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!), w = [X - p[a]!, Y - p[a + 1]!, Z - p[a + 2]!];
    const dot = (e: number[], f: number[]): number => e[0]! * f[0]! + e[1]! * f[1]! + e[2]! * f[2]!, uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), D = uu * vv - uv * uv;
    if (D < 1e-12) return false;
    const i = (vv * wu - uv * wv) / D, j = (uu * wv - uv * wu) / D, off = [0, 1, 2].map((k) => w[k]! - i * u[k]! - j * v[k]!), slack = near / Math.sqrt(Math.min(uu, vv));
    return dot(off, off) <= near * near && i >= -slack && j >= -slack && i + j <= 1 + slack;
  });
}
