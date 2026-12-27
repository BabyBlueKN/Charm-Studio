import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, rejoin, type Engine, type TriMesh } from '../src/index';
import { edges, volume } from '../src/topology';
import { sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
let engine: Engine, ball: Local;
beforeAll(async () => { engine = await loadEngine(); const m = connect(sphere(20, 48)); ball = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; });
/** Cuts at a height along an axis: what lies beyond, and the rest. */
function cut(m: Local, axis: number, at: number): { piece: Local; left: Local } {
  const n = [0, 0, 0] as [number, number, number], point = [0, 0, 0] as [number, number, number];
  n[axis] = 1;
  point[axis] = at;
  const parts = cutAtPlane(engine, m, { normal: n, point }).parts.map((p) => ({ ...p.mesh, source: Int32Array.from(p.mesh.source!, (s) => (s < 0 ? -1 : m.source[s]!)) })) as Local[];
  parts.sort((a, b) => volume(a) - volume(b));
  return { piece: parts[0]!, left: parts[1]! };
}
const share = (m: Local): number => m.source.filter((s) => s >= 0).length / m.source.length;

describe('rejoin', () => {
  it('gives back what a cut took, and keeps the room of the cut that stays', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), again = rejoin(engine, ball, [{ before: top.left, left: [side.left] }]);
    expect(volume(again)).toBeCloseTo(volume(ball) - volume(side.piece), 1);
    expect(edges(again.indices).open).toHaveLength(0);
    expect(share(again)).toBeGreaterThan(0.6);
    // The skin tells the triangle of the model it was.
    again.source.forEach((s, t) => { if (s >= 0 && t % 37 === 0) for (let k = 0; k < 3; k++) expect(Math.hypot(...[0, 1, 2].map((j) => again.positions[3 * again.indices[3 * t + k]! + j]!))).toBeLessThan(20.001); });
  });
  it('takes cuts made one after another as one', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), back = cut(side.left, 1, 10), again = rejoin(engine, ball, [{ before: top.left, left: [side.left] }, { before: side.left, left: [back.left] }]);
    expect(volume(again)).toBeCloseTo(volume(ball) - volume(side.piece) - volume(back.piece), 1);
    expect(edges(again.indices).shells).toBe(1);
  });
  it('gives the whole back when nothing stays', () => { expect(volume(rejoin(engine, ball, []))).toBeCloseTo(volume(ball), 1); });
  it('takes a whole part out that came loose without a cut', () => {
    const top = cut(ball, 2, 12);
    expect(volume(rejoin(engine, ball, [{ before: top.piece, left: [] }]))).toBeCloseTo(volume(top.left), 1);
  });
  it('says no when what is left would fall apart', () => {
    const mid = cut(ball, 2, 6), slab = cut(mid.left, 2, -6);
    // The slab in the middle stays: top and bottom do not hang together.
    expect(() => rejoin(engine, ball, [{ before: slab.left, left: [] }])).toThrow(/loose pieces/);
  });
});
