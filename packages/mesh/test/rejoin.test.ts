import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, rejoin as join, type Engine, type TriMesh } from '../src/index';
import { intact } from '../src/rejoin';
import { edges, volume } from '../src/topology';
import { TriTree } from '../src/tree';
import { sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
let engine: Engine, ball: Local;
const SIZES = { hairMm: 0.0005, onMm: 0.002, filmRoundings: 16, offMm3: 0.05, offMm2: 5, sampleMm: 0.2, edgeMm: 0.002 };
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
  it('counts skin by where it lies, also where a cut calls it its own, and still finds what is there twice', () => {
    const top = cut(ball, 2, 12), side = cut(top.left, 0, 11), usual = rejoin(engine, ball, [{ before: top.left, left: [side.left] }]), { positions: p, indices: x, source } = side.left;
    // Some 100 mm² of the outside marked as faces of the cut, as a cut leaves it that lays its face on the skin.
    let mm2 = 0;
    const marked: Local = { ...side.left, source: source.map((s, t) => {
      const [a, b, c] = [0, 1, 2].map((k) => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; }) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
      if (s < 0 || mm2 > 100) return s;
      mm2 += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
      return -1;
    }) };
    expect(mm2).toBeGreaterThan(20 * SIZES.offMm2);
    const again = rejoin(engine, ball, [{ before: top.left, left: [marked] }]);
    expect(volume(again)).toBeCloseTo(volume(usual), 2);
    expect(share(again)).toBeCloseTo(share(usual), 2);
    // The piece that came off and all that was left of the part before: the cap is there twice, and that is no body.
    expect(join(engine, ball, [{ before: side.left, left: [top.left] }], SIZES).mesh).toBeNull();
  });
  it('says no when what is left would fall apart', () => {
    const mid = cut(ball, 2, 6), slab = cut(mid.left, 2, -6);
    // The slab in the middle stays: top and bottom do not hang together.
    expect(() => rejoin(engine, ball, [{ before: slab.left, left: [] }])).toThrow('loose');
  });
  /** The ball `k` times as large, with loose boxes in it: at a corner, so and so wide. */
  const figure = (k: number, boxes: { at: [number, number, number]; size: [number, number, number] }[]): { all: Local; bare: Local } => {
    const p = Array.from(ball.positions, (v) => k * v), x = Array.from(ball.indices), f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    const named = (q: number[], i: number[]): Local => { const m = connect({ positions: Float32Array.from(q), indices: Uint32Array.from(i) }); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; }, bare = named(p, x);
    for (const { at, size } of boxes) { const v = p.length / 3; for (const [a, b, c] of [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]) p.push(at[0] + a! * size[0], at[1] + b! * size[1], at[2] + c! * size[2]); x.push(...f.map((i) => i + v)); }
    return { all: named(p, x), bare };
  };
  /** The volume of each shell, the smallest first. */
  const shellsOf = (m: Local): number[] => { const { shell, shells } = edges(m.indices); return Array.from({ length: shells }, (_, s) => volume({ positions: m.positions, indices: Uint32Array.from(shell.length ? Array.from(m.indices).filter((_v, i) => shell[Math.floor(i / 3)] === s) : []) })).sort((a, b) => a - b); };
  it.each([[60, 1.5], [1500, 37.5]])('loses nothing that was loose in the model, however small or thin, on a figure of %i mm', (_, k) => {
    for (const size of [[0.09, 0.09, 0.09], [1.4, 1.4, 0.004], [1.4, 1.4, 0.01], [0.3, 0.02, 0.02]] as [number, number, number][]) {
      const { all, bare } = figure(k, [{ at: [k * 24, 0, 0], size }]), low = cut(bare, 2, -12 * k), again = rejoin(engine, all, [{ before: bare, left: [low.left] }]), [least] = shellsOf(again), [was] = shellsOf(all);
      expect(edges(again.indices).shells, size.join()).toBe(2);
      expect(least! / was!).toBeCloseTo(1, 5);
    }
  });
  it.each([[60, 1.5], [1500, 37.5]])('does not shave what lies right over a part that stays: all of it or a refusal, on a figure of %i mm', (_, k) => {
    // Right over the top of a cap that stays, a tenth of a thousandth away: the sheet is not of that cut.
    const { all, bare } = figure(k, [{ at: [-0.5, -0.5, k * 20 + 0.0001], size: [1, 1, 0.01] }]), top = cut(bare, 2, 12 * k), r = join(engine, all, [{ before: bare, left: [top.left] }], SIZES);
    // The places of a figure of 1500 mm are a ten thousandth of a mm apart, as far as the sheet is from the ball: there five millionths may go.
    if (r.mesh) expect(shellsOf(r.mesh)[0]! / shellsOf(all)[0]!).toBeCloseTo(1, k === 1.5 ? 6 : 5);
    else expect(r.why).toBe('unsound');
  });
  /** A box as a part of a model, each triangle with its number. */
  const box = (at: number[], size: number[]): Local => { const p = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].flatMap((c) => c.map((v, k) => at[k]! + v * size[k]!)), x = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]; return { ...connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) }), source: Int32Array.from({ length: 12 }, (_, t) => t) }; };
  const together = (a: Local, b: Local, inside = false): Local => { const x = Array.from(b.indices, (v) => v + a.positions.length / 3); if (inside) for (let i = 0; i < x.length; i += 3) [x[i + 1], x[i + 2]] = [x[i + 2]!, x[i + 1]!]; const m = connect({ positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...x]) }); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; };
  it('lets nothing on the outside move by more than 0.002 mm', () => {
    const whole = box([-10, -10, 0], [20, 20, 20]), as = (height: number, source = (t: number) => t): Local => { const m = box([-10, -10, 0], [20, 20, height]); return { ...m, source: m.source.map(source) }; }, faces = (t: number): number => (t === 2 || t === 3 ? -1 : t);
    expect(intact(whole, as(20), [], SIZES)).toBe(true);
    expect(intact(whole, as(20 - 0.0018, faces), [], SIZES)).toBe(true);
    expect(intact(whole, as(20 - 0.0023, faces), [], SIZES)).toBe(false);
    // A strip along an edge: as wide as that.
    const strip = (mm: number): Local => { const m = box([-10, -10, 0], [20 - mm, 20, 20]); return { ...m, source: m.source.map((t) => (t === 6 || t === 7 ? -1 : t)) }; };
    expect(intact(whole, strip(0.0018), [], SIZES)).toBe(true);
    expect(intact(whole, strip(0.0025), [], SIZES)).toBe(false);
  });
  it('a sheet right over a flat side stays where it is within that limit', () => {
    // A block with a flat top, cut off with a hair of room round it, and a sheet a tenth of a thousandth over it.
    const block = box([-10, -10, 0], [20, 20, 20]), both = together(block, box([-1, -1, 20.0001], [2, 2, 0.1])), top = cut(block, 2, 12), r = join(engine, both, [{ before: block, left: [top.left] }], SIZES);
    if (!r.mesh) return expect(r.why).toBe('unsound');
    expect(edges(r.mesh.indices).shells).toBe(2);
    let low = Infinity, high = 0;
    for (let i = 0; i < r.mesh.positions.length; i += 3) { const z = r.mesh.positions[i + 2]!; if (z > 15) { low = Math.min(low, z); high = Math.max(high, z); } }
    expect(Math.abs(low - 20.0001)).toBeLessThan(0.002);
    expect(Math.abs(high - 20.1001)).toBeLessThan(0.002);
  });
  it('keeps the thin edge over a pocket also where the skin at its rim counts as a face of the cut', () => {
    // A pocket in the top of a block. On its left it runs on under the top, at 3 degrees. The top is called the cut's own, as where its colour was taken from beside it.
    const block = box([-10, -10, 0], [20, 20, 20]), tree = new TriTree(block.positions, block.indices);
    const side = new engine.CrossSection([[[-2, 18], [5, 18], [5, 21], [0, 21], [0, 20], [-2, 19.9]]]), room = side.extrude(8).rotate([90, 0, 0]).translate([0, 4, 0]), full = engine.Manifold.cube([20, 20, 20]).translate([-10, -10, 0]), solid = full.subtract(room), g = solid.getMesh(), m = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
    const left: Local = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => { const q = [0, 1, 2].map((k) => Array.from(m.positions.subarray(3 * m.indices[3 * t + k]!, 3 * m.indices[3 * t + k]! + 3))); return [0, 1, 2].some((k) => q.every((c) => c[k] === q[0]![k]) && (k === 2 ? [0, 20] : [-10, 10]).includes(q[0]![k]!)) ? tree.nearestTriangle(...(([0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3)) as [number, number, number])) : -1; }).map((w) => (w === 2 || w === 3 ? -2 - w : w)) };
    const again = rejoin(engine, block, [{ before: block, left: [left] }]);
    expect(volume(again)).toBeCloseTo(volume(left), 1);
    // Refused when more than 0.002 mm of the edge is shaved off (`intact`).
    expect(edges(again.indices).shells).toBe(1);
    for (const o of [side, room, full, solid]) o.delete();
  });
  it('keeps a real hollow inside a part', () => {
    const block = box([-10, -10, 0], [20, 20, 20]), hollow = together(block, box([-3, -3, 2], [6, 6, 6]), true), top = cut(hollow, 2, 14), side = cut(top.left, 0, 8), again = rejoin(engine, hollow, [{ before: top.left, left: [side.left] }]);
    expect(volume(hollow)).toBeCloseTo(8000 - 216, 2);
    expect(edges(again.indices).shells).toBe(2);
    expect(volume(again)).toBeCloseTo(8000 - 216 - volume(side.piece), 0);
  });
});
