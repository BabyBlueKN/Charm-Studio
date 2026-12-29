/**
 * How often a part changes its filament when it lies another way (W-70d): colors that lie above each other are printed one after another, and colors
 * beside each other by turns on every layer. Only a count, to find out which way is worth a full estimate.
 */
import type { PartMesh } from './project';

/** What its new x, y and z are of, as `layDown` gives it. */
export type Turn = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
/** `hidden`: faces that do not count, as they take a color that shows at their height anyway (`withHiddenColours`). */
type Painted = Pick<PartMesh, 'positions' | 'indices' | 'paint'> & { filament: number; hidden?: ArrayLike<number> };

/** From how something lies to how it lies otherwise: `to` after undoing `from`. */
export const turnFrom = (from: Turn, to: Turn): Turn => to.map((row) => from.map((was) => row[0] * was[0] + row[1] * was[1] + row[2] * was[2])) as unknown as Turn;
/** The same points turned, the lowest at 0. */
export function turnedPoints(p: ArrayLike<number>, turn: Turn): Float32Array {
  const out = new Float32Array(p.length);
  let low = Infinity;
  for (let i = 0; i < out.length; i += 3) {
    for (let k = 0; k < 3; k++) out[i + k] = p[i]! * turn[k]![0] + p[i + 1]! * turn[k]![1] + p[i + 2]! * turn[k]![2];
    low = Math.min(low, out[i + 2]!);
  }
  for (let i = 2; i < out.length; i += 3) out[i]! -= low;
  return out;
}
/** Changes of filament in a part alone, in layers of `layerMm`, as it lies after `turn`. A layer begins with what the one below ended with. */
export function changesOf({ positions: p, indices: t, paint, filament, hidden }: Painted, layerMm: number, turn: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]): number {
  const up = turn[2], n = p.length / 3, z = new Float32Array(n);
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < n; i++) { const v = (z[i] = p[3 * i]! * up[0] + p[3 * i + 1]! * up[1] + p[3 * i + 2]! * up[2]); low = Math.min(low, v); high = Math.max(high, v); }
  const layers = new Uint32Array(Math.max(1, Math.round((high - low) / layerMm)));
  for (let q = 0; q < t.length; q += 3) {
    if (hidden?.[q / 3]) continue;
    const a = z[t[q]!]!, b = z[t[q + 1]!]!, c = z[t[q + 2]!]!, bit = 1 << (paint?.[q / 3] || filament);
    // Where the middle of a layer crosses it. What lies level counts for the layer it is in.
    const from = Math.min(layers.length - 1, Math.max(0, Math.ceil((Math.min(a, b, c) - low) / layerMm - 0.5))), to = Math.min(layers.length - 1, Math.floor((Math.max(a, b, c) - low) / layerMm - 0.5));
    for (let k = from; k <= Math.max(from, to); k++) layers[k]! |= bit;
  }
  let changes = 0, before = 0;
  for (const u of layers) {
    if (!u) continue;
    let count = 0;
    for (let rest = u; rest; rest &= rest - 1) count++;
    changes += count - 1 + (before && !(u & before) ? 1 : 0);
    // With several, any but the one it began with can be the last.
    before = u;
  }
  return changes;
}
