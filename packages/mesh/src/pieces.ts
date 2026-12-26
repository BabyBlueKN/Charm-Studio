/**
 * The pieces of a solid that hang together, read from its surface. To take a solid apart (`decompose`) the cutting library copies the whole
 * of it once for every crumb: a large figure with a hundred crumbs beside it needs gigabytes, more than the library can have.
 */
import type { Manifold } from 'manifold-3d';
import { edges, volumes } from './topology';

export interface Pieces { mm3: Float64Array; /** The piece of each triangle. */ shell: Int32Array; positions: Float64Array; indices: Uint32Array }

export function piecesOf(solid: Manifold): Pieces {
  const m = solid.getMesh64(), n = m.numProp, count = m.vertProperties.length / n, positions = new Float64Array(3 * count), indices = Uint32Array.from(m.triVerts), same = new Uint32Array(count);
  for (let v = 0; v < count; v++) {
    same[v] = v;
    for (let k = 0; k < 3; k++) positions[3 * v + k] = m.vertProperties[n * v + k]!;
  }
  // A corner that lies on the skin of two solids is in the list once for each.
  m.mergeFromVert?.forEach((v, i) => { same[v] = m.mergeToVert![i]!; });
  for (let i = 0; i < indices.length; i++) indices[i] = same[indices[i]!]!;
  const { shell, shells } = edges(indices);
  return { mm3: volumes({ positions: positions as unknown as Float32Array, indices }, shell, shells), shell, positions, indices };
}

/** For each piece of `now` the piece of `was` that it is left of: `now` is `was` with something taken away. */
export function leftOf(was: Pieces, now: Pieces): Int32Array {
  const of = new Int32Array(now.mm3.length).fill(-1), key = (p: Float64Array, v: number): string => `${p[3 * v]},${p[3 * v + 1]},${p[3 * v + 2]}`;
  if (was.mm3.length < 2) return of.fill(0);
  const boxes = ({ mm3, shell, positions: p, indices }: Pieces): Float64Array => {
    const b = new Float64Array(6 * mm3.length).fill(Infinity);
    indices.forEach((v, i) => { for (let k = 0; k < 3; k++) for (const [j, sign] of [[k, 1], [k + 3, -1]] as const) { const o = 6 * shell[(i / 3) | 0]! + j; b[o] = Math.min(b[o]!, sign * p[3 * v + k]!); } });
    return b;
  }, a = boxes(was), ROUND = 1e-6;
  /** The smallest solid piece of `was` round piece `s` of these boxes; -1 when none is. */
  const round = (b: Float64Array, s: number): number => {
    let it = -1;
    was.mm3.forEach((mm3, w) => { if (mm3 > 0 && (it < 0 || mm3 < was.mm3[it]!) && [0, 1, 2, 3, 4, 5].every((k) => a[6 * w + k]! <= b[6 * s + k]! + ROUND)) it = w; });
    return it;
  };
  // The skin of a hollow is that of the piece it lies in.
  const owner = Int32Array.from(was.mm3, (mm3, w) => (mm3 > 0 ? w : round(a, w)));
  // What is not cut keeps its corners exactly. One where two pieces touch says nothing.
  const at = new Map<string, number>();
  was.indices.forEach((v, i) => { const q = key(was.positions, v), w = owner[was.shell[(i / 3) | 0]!]!, had = at.get(q); at.set(q, had === undefined || had === w ? w : -1); });
  let open = of.length;
  for (let i = 0; i < now.indices.length && open; i++) {
    const s = now.shell[(i / 3) | 0]!;
    if (of[s]! >= 0) continue;
    const from = at.get(key(now.positions, now.indices[i]!));
    if (from !== undefined && from >= 0) {
      of[s] = from;
      open--;
    }
  }
  if (!open) return of;
  // A slice out of the middle has only new corners: it belongs to the smallest piece round it.
  const b = boxes(now);
  of.forEach((from, s) => { if (from < 0) of[s] = round(b, s); });
  return of;
}

/** How much of `was` hangs on nothing any more in `now`: of each of its pieces all that is left but the largest. */
export function cameLoose(was: Pieces, now: Pieces): number {
  const most = new Map<number, number>();
  let all = 0;
  leftOf(was, now).forEach((from, s) => {
    // A closed hollow is no piece, and nothing that could fall off.
    if (now.mm3[s]! <= 0) return;
    all += now.mm3[s]!;
    most.set(from, Math.max(most.get(from) ?? 0, now.mm3[s]!));
  });
  return all - [...most.values()].reduce((a, b) => a + b, 0);
}
