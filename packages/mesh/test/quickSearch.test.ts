import { describe, expect, it } from 'vitest';
import { others } from '../src/evenOut';
import { PointTree } from '../src/nearPoint';
import { TriTree } from '../src/tree';
import type { TriMesh } from '../src/types';

const drawn = (seed: number): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** The layout as it was worked out before, node by node from the top, a list of its own for each. What is found first of two equally near depends on it. */
function laidOut(pos: Float32Array, idx: Uint32Array): { bounds: number[]; a: number[]; n: number[]; order: number[] } {
  const count = idx.length / 3, spans = Array.from({ length: count }, (_, t) => [0, 1, 2].map((k) => { const v = [0, 1, 2].map((c) => pos[3 * idx[3 * t + c]! + k]!); return [Math.min(...v), Math.max(...v)] as const; }));
  const mid = spans.map((s) => s.map(([lo, hi]) => Math.fround((lo + hi) / 2))), order = spans.map((_, t) => t), a = [0], n = [0], bounds: number[] = [], work = [[0, 0, count]];
  while (work.length) {
    const [node, start, end] = work.pop() as [number, number, number], mine = order.slice(start, end);
    for (let k = 0; k < 3; k++) { bounds[6 * node + k] = Math.min(...mine.map((t) => spans[t]![k]![0])); bounds[6 * node + 3 + k] = Math.max(...mine.map((t) => spans[t]![k]![1])); }
    a[node] = start;
    n[node] = end - start;
    if (end - start <= 8) continue;
    const from = [0, 1, 2].map((k) => Math.min(...mine.map((t) => mid[t]![k]!))), to = [0, 1, 2].map((k) => Math.max(...mine.map((t) => mid[t]![k]!)));
    let axis = 0;
    for (let k = 1; k < 3; k++) if (to[k]! - from[k]! > to[axis]! - from[axis]!) axis = k;
    const cut = (from[axis]! + to[axis]!) / 2;
    let i = start, j = end;
    while (i < j) { if (mid[order[i]!]![axis]! < cut) i++; else { j--; [order[i], order[j]] = [order[j]!, order[i]!]; } }
    if (i === start || i === end) i = (start + end) >> 1;
    a[node] = n.length;
    n[node] = 0;
    work.push([n.length, start, i], [n.length + 1, i, end]);
    n.push(0, 0);
  }
  return { bounds, a, n, order };
}

describe('searches that were made quicker find the same as before', () => {
  it('a tree over triangles is laid out the same, wherever they lie', () => {
    const r = drawn(7);
    for (const count of [0, 1, 8, 9, 40, 700]) for (const place of [() => r() * 90 - 45, () => Math.floor(r() * 4) - 2, () => 3, () => (r() < 0.5 ? -0 : 0)]) {
      const p = Float32Array.from({ length: 9 * count }, place), x = Uint32Array.from({ length: 3 * count }, (_, i) => i), was = laidOut(p, x), is = new TriTree(p, x) as unknown as Record<'bounds' | 'a' | 'n' | 'order', ArrayLike<number>>;
      for (const k of ['bounds', 'a', 'n', 'order'] as const) expect(Array.from(is[k]), `${count} ${k}`).toEqual(was[k]);
    }
  });

  it('the nearest point is the first of those equally near, and one known before stays unless another is nearer', () => {
    const r = drawn(11);
    for (const place of [() => r() * 20, () => Math.floor(r() * 5), () => 1]) for (const count of [1, 8, 9, 300]) {
      const points = Array.from({ length: count }, () => [place(), place(), place()]), tree = new PointTree(points);
      for (let q = 0; q < 200; q++) {
        const at = [place() + (q % 2), place(), place()], far = points.map((p) => Math.hypot(p[0]! - at[0]!, p[1]! - at[1]!, p[2]! - at[2]!)), least = Math.min(...far), known = Math.floor(r() * count);
        expect(tree.nearest(at)).toBe(far.indexOf(least));
        expect(tree.nearest(at, [known, far[known]!])).toBe(far[known] === least ? known : far.indexOf(least));
      }
    }
  });

  it('triangles that only one of two meshes has are told by their three places, in the way they go round', () => {
    // As it was done before: points and triangles told by their names, each triangle from the first of its lowest points on.
    const slow = (a: TriMesh, b: TriMesh): [number[], number[]] => {
      const ids = new Map<string, number>(), number = (m: TriMesh): number[] => Array.from({ length: m.positions.length / 3 }, (_, v) => { const key = `${m.positions[3 * v]},${m.positions[3 * v + 1]},${m.positions[3 * v + 2]}`; if (!ids.has(key)) ids.set(key, ids.size); return ids.get(key)!; });
      const keys = (m: TriMesh, n: number[]): string[] => Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = [0, 1, 2].map((k) => n[m.indices[3 * t + k]!]!), k = c.indexOf(Math.min(...c)); return [c[k], c[(k + 1) % 3], c[(k + 2) % 3]].join(); }), [na, nb] = [number(a), number(b)], [ka, kb] = [keys(a, na), keys(b, nb)];
      return [ka.flatMap((k, t) => (kb.includes(k) ? [] : [t])), kb.flatMap((k, t) => (ka.includes(k) ? [] : [t]))];
    };
    const r = drawn(5), mesh = (points: number, faces: number): TriMesh => ({ positions: Float32Array.from({ length: 3 * points }, () => (r() < 0.3 ? -0 : Math.floor(r() * 3) - 1)), indices: Uint32Array.from({ length: 3 * faces }, () => Math.floor(r() * points)) });
    for (const [points, faces] of [[4, 6], [12, 40], [60, 500]] as const) for (let k = 0; k < 20; k++) {
      const a = mesh(points, faces), b = mesh(points, faces);
      expect(others(a, b)).toEqual(slow(a, b));
    }
    const one: TriMesh = { positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: Uint32Array.from([0, 1, 2]) };
    expect(others(one, { ...one, indices: Uint32Array.from([1, 2, 0]) })).toEqual([[], []]);
    expect(others(one, { ...one, indices: Uint32Array.from([0, 2, 1]) })).toEqual([[0], [0]]);
    expect(others(one, { positions: new Float32Array(0), indices: new Uint32Array(0) })).toEqual([[0], []]);
  });
});
