import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, rejoin as join, type Engine, type TriMesh } from '../src/index';
import { edges, volume } from '../src/topology';
import { TriTree } from '../src/tree';
import { sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
let engine: Engine, ball: Local;
const SIZES = { hairMm: 0.0005, onMm: 0.002, filmRoundings: 16, crumbMm3: 1e-3, offMm3: 0.05, offMm2: 5 };
const rejoin = (e: Engine, whole: Local, gaps: { before: Local; left: Local[] }[]): Local => { const r = join(e, whole, gaps, SIZES); if (!r.mesh) throw new Error(r.why); return r.mesh; };
beforeAll(async () => { engine = await loadEngine(); const m = connect(sphere(20, 48)); ball = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; });
/** Cuts at a height along an axis: what lies beyond, and the rest. */
function cut(m: Local, axis: number, at: number): { piece: Local; left: Local } {
  const n = [0, 0, 0] as [number, number, number], point = [0, 0, 0] as [number, number, number];
  n[axis] = 1;
  point[axis] = at;
  const parts = cutAtPlane(engine, m, { normal: n, point }).parts.map((p) => p.mesh) as Local[];
  parts.sort((a, b) => volume(a) - volume(b));
  return { piece: parts[0]!, left: parts[1]! };
}
const share = (m: Local): number => m.source.filter((s) => s >= 0).length / m.source.length;

describe('rejoin', () => {
  it('gives back what a cut took, and keeps the room of the cut that stays', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), again = rejoin(engine, ball, [{ before: top.left, left: [side.left] }]);
    expect(volume(again)).toBeCloseTo(volume(ball) - volume(side.piece), 0);
    expect(edges(again.indices).open).toHaveLength(0);
    expect(share(again)).toBeGreaterThan(0.6);
    // The skin tells the triangle of the model it was.
    again.source.forEach((s, t) => { if (s >= 0 && t % 37 === 0) for (let k = 0; k < 3; k++) expect(Math.hypot(...[0, 1, 2].map((j) => again.positions[3 * again.indices[3 * t + k]! + j]!))).toBeLessThan(20.001); });
  });
  it('takes cuts made one after another as one', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), back = cut(side.left, 1, 10), again = rejoin(engine, ball, [{ before: top.left, left: [side.left] }, { before: side.left, left: [back.left] }]);
    expect(volume(again)).toBeCloseTo(volume(ball) - volume(side.piece) - volume(back.piece), 0);
    expect(edges(again.indices).shells).toBe(1);
  });
  it('gives the whole back when nothing stays', () => { expect(volume(rejoin(engine, ball, []))).toBeCloseTo(volume(ball), 1); });
  it('takes a whole part out that came loose without a cut', () => {
    const top = cut(ball, 2, 12);
    expect(volume(rejoin(engine, ball, [{ before: top.piece, left: [] }]))).toBeCloseTo(volume(top.left), 0);
  });
  it('keeps real skin, however thin, and does not leave it in the room of a cut that stays', () => {
    // A sheet of a hundredth of a mm that lies loose above the ball: a part of the model, 5 × 5 mm.
    const [x, z, h] = [2.5, 25, 0.01], at = [[-x, -x, z], [x, -x, z], [x, x, z], [-x, x, z], [-x, -x, z + h], [x, -x, z + h], [x, x, z + h], [-x, x, z + h]], f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    const more = connect({ positions: Float32Array.from([...ball.positions, ...at.flat()]), indices: Uint32Array.from([...ball.indices, ...f.map((v) => v + ball.positions.length / 3)]) }), both: Local = { ...more, source: Int32Array.from({ length: more.indices.length / 3 }, (_, t) => t) };
    // It came off in the cut that stays: none of its 0.25 mm³ may be left on the body.
    const bare = rejoin(engine, both, [{ before: both, left: [ball] }]);
    expect(edges(bare.indices).shells).toBe(1);
    expect(volume(bare)).toBeCloseTo(volume(ball), 2);
    // It stayed with the body: it is there.
    const low = cut(ball, 2, -12), kept = rejoin(engine, both, [{ before: ball, left: [low.left] }]);
    expect(edges(kept.indices).shells).toBe(2);
    expect(volume(kept)).toBeCloseTo(volume(both) - volume(low.piece), 0);
  });
  it('leaves no flaps without thickness where the skin of a part that was taken out lay', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), back = cut(side.left, 1, 10), { positions: p, indices: x } = rejoin(engine, ball, [{ before: top.left, left: [side.left] }, { before: side.left, left: [back.left] }]), tree = new TriTree(p, x);
    let flaps = 0;
    for (let t = 0; t < x.length / 3; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; }) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], long = Math.hypot(...n);
      let near = Infinity;
      if (long > 1e-9) tree.ray(a.map((v, k) => (v + b[k]! + c[k]!) / 3), n.map((v) => -v / long), (o, far) => { if (o !== t && far >= 0) near = Math.min(near, far); }, 1);
      if (near < 1e-3) flaps += long / 2;
    }
    expect(flaps).toBeLessThan(0.05);
  });
  it('gives the very same mesh when it is asked again, and another when a cut that stays is another', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), other = cut(top.left, 0, 9);
    const first = rejoin(engine, ball, [{ before: top.left, left: [side.left] }]), copy = (m: Local): Local => ({ positions: m.positions.slice(), indices: m.indices.slice(), source: m.source.slice() });
    expect(rejoin(engine, ball, [{ before: top.left, left: [side.left] }])).toEqual(first);
    // Worked out anew from copies, nothing of the first time is used.
    expect(rejoin(engine, copy(ball), [{ before: copy(top.left), left: [copy(side.left)] }])).toEqual(first);
    expect(volume(rejoin(engine, ball, [{ before: top.left, left: [other.left] }]))).toBeLessThan(volume(first) - 10);
  });
  it('says no when what is left would fall apart', () => {
    const mid = cut(ball, 2, 6), slab = cut(mid.left, 2, -6);
    // The slab in the middle stays: top and bottom do not hang together.
    expect(() => rejoin(engine, ball, [{ before: slab.left, left: [] }])).toThrow('loose');
  });
});
