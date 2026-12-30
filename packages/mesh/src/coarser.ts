/** A coarser copy of a part, only to look at: all points in a cube of `cellMm` become one, in their middle, and triangles that lose a corner go. Closed as before, so that inside and outside stay what they are. */
import type { TriMesh } from './types';

export function coarser(mesh: TriMesh, cellMm: number, hidden: Uint8Array | null = null): TriMesh & { hidden: Uint8Array | null } {
  const { positions: p, indices: x } = mesh, lo = [Infinity, Infinity, Infinity], cells = new Map<number, number>(), of = new Uint32Array(p.length / 3), sum: number[] = [], count: number[] = [];
  for (let i = 0; i < p.length; i++) lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
  for (let v = 0; v < of.length; v++) {
    const [a, b, c] = [0, 1, 2].map((k) => Math.floor((p[3 * v + k]! - lo[k]!) / cellMm)) as [number, number, number], key = (a * 131072 + b) * 131072 + c;
    let q = cells.get(key);
    if (q === undefined) { q = count.length; cells.set(key, q); sum.push(0, 0, 0); count.push(0); }
    of[v] = q;
    count[q]!++;
    for (let k = 0; k < 3; k++) sum[3 * q + k]! += p[3 * v + k]!;
  }
  const indices: number[] = [], under: number[] = [];
  for (let t = 0; t < x.length; t += 3) {
    const a = of[x[t]!]!, b = of[x[t + 1]!]!, c = of[x[t + 2]!]!;
    if (a === b || b === c || a === c) continue;
    indices.push(a, b, c);
    if (hidden) under.push(hidden[t / 3]!);
  }
  return { positions: Float32Array.from(sum, (v, i) => v / count[Math.floor(i / 3)]!), indices: Uint32Array.from(indices), hidden: hidden && Uint8Array.from(under) };
}
