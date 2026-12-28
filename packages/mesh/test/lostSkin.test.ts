import { beforeAll, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/engine';
import { lostSkin, type TriMesh } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const cube = (): TriMesh & { source: Int32Array } => { const solid = engine.Manifold.cube([10, 10, 10]), q = solid.getMesh(); solid.delete(); return { positions: Float32Array.from(q.vertProperties), indices: Uint32Array.from(q.triVerts), source: Int32Array.from({ length: q.triVerts.length / 3 }, (_, t) => t) }; };
const only = (m: ReturnType<typeof cube>, keep: (t: number) => boolean) => { const at = [...m.source.keys()].filter(keep); return { mesh: { positions: m.positions, indices: Uint32Array.from(at.flatMap((t) => [...m.indices.subarray(3 * t, 3 * t + 3)])), source: Int32Array.from(at, (t) => m.source[t]!) } }; };

it('counts what is on none of the parts', () => {
  const m = cube();
  expect(lostSkin(m, [only(m, (t) => t < 6), only(m, (t) => t >= 6)])).toBe(0);
  // Two of twelve halves of a side of 100 mm2 are nowhere.
  expect(lostSkin(m, [only(m, (t) => t < 5), only(m, (t) => t > 6)])).toBeCloseTo(100, 4);
});
it('leaves out what nobody sees', () => {
  const m = cube();
  expect(lostSkin(m, [only(m, (t) => t > 1)], Uint8Array.from(m.source, (t) => Number(t !== 0)))).toBeCloseTo(50, 4);
});
it('counts what is missing of a triangle that an earlier line divided, also where a hidden piece of it is still there', () => {
  const m = cube();
  // The first two, 50 mm2 each, are pieces of the same one.
  m.source[1] = 0;
  const hidden = Uint8Array.from(m.source, (_, t) => Number(t !== 1));
  const without = { mesh: { positions: m.positions, indices: m.indices.slice(3), source: m.source.slice(1) } };
  expect(lostSkin(m, [without], hidden)).toBeCloseTo(50, 4);
  expect(lostSkin(m, [without])).toBeCloseTo(50, 4);
  expect(lostSkin(m, [{ mesh: m }], hidden)).toBe(0);
});
