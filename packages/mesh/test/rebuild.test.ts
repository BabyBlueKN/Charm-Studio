/** A crumpled place taken out and grown again from what is round it (`rebuildArea`). */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, foldsOf, likeOf, loadEngine, loopArea, neighboursOf, netOf, rebuildArea, staysOf, type Engine, type Vec3 } from '../src';
import { close } from '../src/rebuild';
import { noise, slab } from './brushShapes';
import { box } from './shapes';

const sizes = splitterDefaults.rebuild;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const whole = (m: { positions: Float32Array; indices: Uint32Array }) => ({ positions: m.positions.slice(), indices: m.indices, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });
const ring = (x: number, y: number, r: number): { eye: Vec3; ways: Vec3[] } => ({ eye: [x, y, 60], ways: Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12; return [r * Math.cos(a), r * Math.sin(a), -60] as Vec3; }) });
/** A crumple within 3 mm of a place: points thrown about by far more than the triangles are large, so that the surface runs through itself. */
function crumple(p: Float32Array, top: number, x: number, y: number): void {
  for (let v = 0; v < top; v++) if (Math.hypot(p[3 * v]! - x, p[3 * v + 1]! - y) < 3) for (let k = 0; k < 3; k++) p[3 * v + k]! += (k === 2 ? 0.9 : 0.6) * noise(v, k, 5);
}
const crossed = (m: Parameters<typeof checkMesh>[1]): number => checkMesh(engine, m).issues.find((i) => i.kind === 'self-intersecting')?.count ?? 0;

describe('a crumpled place', () => {
  const dome = (x: number, y: number): number => -0.02 * (x * x + y * y), m = slab(dome), part = whole(m);
  crumple(part.positions, m.top, 0.5, 0);
  // Two colours that meet at x = 1, and a crumb of a third in the crumple.
  const kindOf = Int32Array.from(part.source, (t) => { const x = m.positions[3 * m.indices[3 * t]!]!, y = m.positions[3 * m.indices[3 * t]! + 1]!; return Math.hypot(x, y) < 0.8 ? 2 : x > 1 ? 1 : 0; }), rgb = [[200, 40, 40], [40, 60, 200], [20, 20, 20]], colours = Uint8Array.from([...kindOf].flatMap((k) => rgb[k]!));
  it('is as smooth as what is round it, runs through itself nowhere, and has only the colours that come to it', () => {
    expect(crossed(part)).toBeGreaterThan(20);
    const { mesh, newTriangles } = rebuildArea(engine, part, { sizes, loop: ring(0.5, 0, 4) }, colours, (s) => kindOf[s]!);
    expect(newTriangles).toBeGreaterThan(100);
    expect(checkMesh(engine, mesh).ready).toBe(true);
    expect(crossed(mesh)).toBe(0);
    let most = 0;
    for (let v = 0; v < mesh.positions.length; v += 3) { const [x, y, z] = [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!]; if (z > -12 && Math.hypot(x, y) < 9) most = Math.max(most, Math.abs(z - dome(x, y))); }
    expect(most).toBeLessThan(0.05);
    mesh.source.forEach((s, t) => {
      if (s >= 0) return;
      const x = [0, 1, 2].reduce((n, k) => n + mesh.positions[3 * mesh.indices[3 * t + k]!]! / 3, 0), k = kindOf[likeOf(s)]!;
      expect(k).not.toBe(2);
      if (Math.abs(x - 1) > 0.9) expect(k).toBe(x > 1 ? 1 : 0);
    });
    // What lies further away is not touched.
    const far = (q: Float32Array): string[] => { const out: string[] = []; for (let v = 0; v < q.length; v += 3) if (Math.hypot(q[v]! - 0.5, q[v + 1]!) > 8) out.push(q.slice(v, v + 3).join()); return out.sort(); };
    expect(far(mesh.positions)).toEqual(far(part.positions));
  });
  it('comes out the same each time', () => {
    const go = () => rebuildArea(engine, part, { sizes, loop: ring(0.5, 0, 4) }, colours, (s) => kindOf[s]!).mesh;
    expect(go()).toEqual(go());
  });
});
it('leaves a fold beside it sharp', () => {
  const roof = (x: number): number => -0.7 * Math.abs(x), m = slab(roof), part = whole(m), stay = staysOf(m, neighboursOf(m.indices, m.positions.length / 3), foldsOf(m, netOf(m), splitterDefaults.folds), null);
  crumple(part.positions, m.top, 4.6, 0);
  const crest = (q: Float32Array): number => { let z = Infinity; for (let v = 0; v < q.length; v += 3) if (Math.abs(q[v]!) < 0.15 && Math.abs(q[v + 1]!) < 4 && q[v + 2]! > -10) z = Math.min(z, q[v + 2]!); return z; };
  const { mesh } = rebuildArea(engine, part, { sizes, loop: ring(4.6, 0, 3.6), stay });
  expect(crest(mesh.positions)).toBe(crest(m.positions));
  let most = 0;
  for (let v = 0; v < mesh.positions.length; v += 3) { const [x, y, z] = [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!]; if (z > -12 && x > 0.3 && Math.hypot(x - 4.6, y) < 5) most = Math.max(most, Math.abs(z - roof(x))); }
  expect(most).toBeLessThan(0.08);
});
it('leaves a fold that runs across the loop, and takes the side with more of it', () => {
  const roof = (x: number): number => -0.7 * Math.abs(x), m = slab(roof), part = whole(m), stay = staysOf(m, neighboursOf(m.indices, m.positions.length / 3), foldsOf(m, netOf(m), splitterDefaults.folds), null);
  const dent = (x: number, y: number): number => { const d = Math.hypot(x - 2.6, y) / 1.4; return d < 1 ? -0.8 * (1 - d * d) ** 2 : 0; };
  for (let v = 0; v < m.top; v++) part.positions[3 * v + 2]! += dent(m.positions[3 * v]!, m.positions[3 * v + 1]!);
  const { mesh } = rebuildArea(engine, part, { sizes, loop: ring(2, 0, 3), stay }), at = (q: Float32Array, f: (x: number) => boolean): string[] => { const out: string[] = []; for (let v = 0; v < q.length; v += 3) if (f(q[v]!) && q[v + 2]! > -15) out.push(q.slice(v, v + 3).join()); return out.sort(); };
  // Points may come in on its sides, as triangles are divided; none of its own moves.
  const now = new Set(at(mesh.positions, () => true));
  expect(at(m.positions, (x) => x < 0.15).filter((q) => !now.has(q))).toEqual([]);
  let most = 0;
  for (let v = 0; v < mesh.positions.length; v += 3) { const [x, y, z] = [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!]; if (z > -12 && x > 0.3 && Math.hypot(x - 2.6, y) < 2) most = Math.max(most, Math.abs(z - roof(x))); }
  expect(most).toBeLessThan(0.08);
});
it('takes no colour from beyond a line of colours it ends at', () => {
  const m = slab(() => 0), part = whole(m), kindOf = Int32Array.from(part.source, (t) => ([0, 1, 2].reduce((n, k) => n + m.positions[3 * m.indices[3 * t + k]!]!, 0) > 0 && m.indices[3 * t]! < m.top ? 1 : 0)), colours = Uint8Array.from([...kindOf].flatMap((k) => (k ? [70, 120, 200] : [240, 220, 180])));
  const folds = foldsOf(m, netOf(m), splitterDefaults.folds, kindOf), stay = staysOf(m, neighboursOf(m.indices, m.positions.length / 3), folds, null), folded = Uint8Array.from(folds.held, (h) => (h === 1 ? 1 : 0));
  const { mesh } = rebuildArea(engine, part, { sizes, loop: ring(2, 0, 3.5), stay, folded }, colours, (s) => kindOf[s]!), made = [...mesh.source].filter((s) => s < 0).map((s) => kindOf[likeOf(s)]);
  expect(made.length).toBeGreaterThan(50);
  expect(made).not.toContain(0);
});
it('leaves what is in front of the place alone', () => {
  // A plank over the slab, a millimetre above it, that reaches a little into the loop.
  const m = slab(() => 0), b = box(8, 8, 2), n = m.positions.length / 3, part = whole({ positions: Float32Array.from([...m.positions, ...Array.from(b.positions, (v, i) => v + [6, 0, 3][i % 3]!)]), indices: Uint32Array.from([...m.indices, ...Array.from(b.indices, (v) => v + n)]) });
  const { mesh } = rebuildArea(engine, part, { sizes, loop: ring(0, 0, 3) });
  const planks = (q: Float32Array): string[] => { const out = new Set<string>(); for (let v = 0; v < q.length; v += 3) if (q[v + 2]! > 1) out.add(q.slice(v, v + 3).join()); return [...out].sort(); };
  expect(planks(mesh.positions)).toEqual(planks(part.positions));
});
it('says so when the place goes all the way round, and when nothing is under the loop', () => {
  const bar = whole(box(4, 4, 40));
  expect(() => rebuildArea(engine, bar, { sizes, loop: { eye: [60, 0, 0], ways: [[-60, -30, 30], [-60, 30, 30], [-60, 30, -30], [-60, -30, -30]] } })).toThrow();
  expect(() => rebuildArea(engine, bar, { sizes, loop: ring(50, 50, 2) })).toThrow('surface of the model itself');
});
it('closes a ring with the least area', () => {
  const p = Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0.2, 0]), area = (f: readonly number[][]): number => f.reduce((n, [a, b, c]) => n + ((p[3 * b!]! - p[3 * a!]!) * (p[3 * c! + 1]! - p[3 * a! + 1]!) - (p[3 * b! + 1]! - p[3 * a! + 1]!) * (p[3 * c!]! - p[3 * a!]!)) / 2, 0);
  const f = close(p, [0, 4, 1, 2, 3], sizes.mostRim);
  expect(f).toHaveLength(3);
  expect(area(f)).toBeCloseTo(0.9, 5);
});
it('tells of a fold that runs into the place and goes on outside it, and not of one that runs across or lies within', () => {
  // A groove along y that begins in the middle; and one all the way; and a short one.
  const told = (from: number, to: number): number => {
    const m = slab((x, y) => (y > from && y < to ? -0.8 * Math.max(0, 1 - Math.abs(x) / 0.6) : 0)), part = whole(m), stay = staysOf(m, neighboursOf(m.indices, m.positions.length / 3), foldsOf(m, netOf(m), splitterDefaults.folds), null);
    return loopArea(part, ring(0, 0, 4), stay, sizes)!.foldsIn!;
  };
  expect(told(0, 99)).toBe(1);
  expect(told(-99, 99)).toBe(0);
  expect(told(-99, -99)).toBe(0);
});
it('carries a groove that runs through the place on in it, and lets one that ends there fade without a hole', () => {
  // 0.8 mm deep and about 2 mm wide, along y; the second one ends at y = 0.
  const deep = (x: number): number => -0.8 * Math.exp(-((x / 0.9) ** 2)), ends = (y: number): number => { const f = Math.min(1, Math.max(0, (y + 2) / 4)); return f * f * (3 - 2 * f); };
  for (const [shape, through] of [[(x: number) => deep(x), true], [(x: number, y: number) => deep(x) * ends(y), false]] as const) {
    const m = slab(shape), part = whole(m);
    crumple(part.positions, m.top, 0, 0);
    const { mesh } = rebuildArea(engine, part, { sizes, loop: ring(0, 0, 4) }), at = (x: number, y: number): number => { let z = NaN, least = 0.35; for (let v = 0; v < mesh.positions.length; v += 3) { const d = Math.hypot(mesh.positions[v]! - x, mesh.positions[v + 1]! - y); if (d < least && mesh.positions[v + 2]! > -5) { least = d; z = mesh.positions[v + 2]!; } } return z; };
    expect(checkMesh(engine, mesh).ready).toBe(true);
    const along = [5, 4, 3, 2, 1, 0, -1, -2, -3, -4, -5].map((y) => at(0, y));
    // Not carried on it was closed within its own width: 0.08 mm were left of it in the middle.
    if (through) for (const z of along) expect(z).toBeLessThan(-0.3);
    // Never deeper again on the way out than it was before.
    else along.slice(1).forEach((z, i) => expect(z).toBeGreaterThan(along[i]! - 0.12));
    expect(Math.abs(at(3, 0))).toBeLessThan(0.15);
  }
});
