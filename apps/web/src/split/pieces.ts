import type { TriMesh } from '@charm-studio/mesh';

/** Smaller than this is a crumb, not a piece to put on, mm³. */
const CRUMB_MM3 = 0.5;

/** In how many loose pieces a part is: the areas of one colour can lie apart. A room inside a piece is not one, and neither is a crumb. */
export function piecesOf({ positions: p, indices: x }: Pick<TriMesh, 'positions' | 'indices'>): number {
  const up = Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
  const root = (a: number): number => {
    let r = a;
    while (up[r] !== r) r = up[r] = up[up[r]!]!;
    return r;
  };
  for (let t = 0; t < x.length; t += 3) {
    const a = root(x[t]!);
    up[root(x[t + 1]!)] = a;
    up[root(x[t + 2]!)] = a;
  }
  const volume = new Map<number, number>();
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!], r = root(x[t]!);
    volume.set(r, (volume.get(r) ?? 0) + (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) / 6);
  }
  return Math.max(1, [...volume.values()].filter((v) => v >= CRUMB_MM3).length);
}
