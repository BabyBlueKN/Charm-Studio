import { expect, it } from 'vitest';
import { TriTree } from '../src/tree';

/** The same numbers at every run, -1 to 1. */
function dice(seed: number): () => number { let s = seed; return () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (2 * s) / 0x7fffffff - 1; }; }

it('a line of sight and a ray find what a look at every triangle finds', () => {
  const r = dice(9), n = 600, pos = new Float32Array(9 * n), idx = Uint32Array.from({ length: 3 * n }, (_, i) => i);
  for (let t = 0; t < n; t++) {
    const at = [20 * r(), 20 * r(), 20 * r()];
    // Every fifth lies level: its box has no height, and some rays run within it.
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) pos[9 * t + 3 * c + k] = k === 2 && t % 5 === 0 ? Math.round(at[2]!) : at[k]! + 4 * r();
  }
  const tree = new TriTree(pos, idx), one = Array.from({ length: n }, (_, t) => new TriTree(pos, idx.slice(3 * t, 3 * t + 3)));
  let met = 0, clear = 0;
  for (let i = 0; i < 400; i++) {
    const p = [25 * r(), 25 * r(), i % 4 ? 25 * r() : Math.round(20 * r())], way = [20 * r(), i % 3 ? 20 * r() : 0, i % 4 ? 20 * r() : 0], q = p.map((v, k) => v + way[k]!);
    const blocked = one.some((o) => o.blocks(p, q));
    expect(tree.blocks(p, q)).toBe(blocked);
    if (blocked) met++; else clear++;
    const all: string[] = [], each: string[] = [];
    tree.ray(p, way, (t, s, side) => { all.push(`${t} ${s} ${side}`); });
    one.forEach((o, t) => o.ray(p, way, (_, s, side) => { each.push(`${t} ${s} ${side}`); }));
    expect(all.sort()).toEqual(each.sort());
  }
  expect(Math.min(met, clear)).toBeGreaterThan(50);
});
it('looks no further once it has enough', () => {
  const tree = new TriTree(Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1]), Uint32Array.from([0, 1, 2, 3, 4, 5]));
  let seen = 0;
  tree.ray([0.2, 0.2, -1], [0, 0, 1], () => { seen++; });
  expect(seen).toBe(2);
  tree.ray([0.2, 0.2, -1], [0, 0, 1], () => { seen++; }, Infinity, () => true);
  expect(seen).toBe(3);
});
