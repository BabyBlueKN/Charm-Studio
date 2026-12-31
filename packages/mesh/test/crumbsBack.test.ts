import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { crumbsBack, loadEngine, sealed, type Engine } from '../src/index';
import { withSolids } from '../src/engine';
import { readTagged, solidOf } from '../src/cleanSplit';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
type Box = [number, number, number, number, number, number];
/** A block 20 mm long, wide and high, and what of it lies in `cutter`, or beside it: skin has the number of the triangle of the block, faces of the cut -1. */
function cut(cutters: Box[]) {
  return withSolids((own) => {
    const m = own(engine.Manifold.cube([20, 20, 20])).getMesh(), indices = Uint32Array.from(m.triVerts), block = { positions: Float32Array.from(m.vertProperties), indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => t) };
    const tags: Parameters<typeof solidOf>[3] = [], whole = solidOf(engine, own, block, tags);
    let left: Manifold = whole;
    const parts = cutters.map(([x, y, z, a, b, c]) => { const tool = own(own(engine.Manifold.cube([a, b, c])).translate([x, y, z])), piece = own(left.intersect(tool)); left = own(left.subtract(tool)); return piece; });
    return { block, pieces: [...parts, left].map((s, i) => ({ mesh: readTagged(s, tags), volumeMm3: s.volume(), chosen: i === 0 })) };
  });
}
const area = ({ positions: p, indices: x, source }: { positions: Float32Array; indices: Uint32Array; source: Int32Array }, yes: (s: number) => boolean): number => source.reduce((sum, s, t) => {
  if (!yes(s)) return sum;
  const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => p[3 * x[3 * t + k]! + j]!)) as [number[], number[], number[]], u = b.map((v, j) => v - a[j]!), w = c.map((v, j) => v - a[j]!);
  return sum + Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
}, 0);
const skin = (mesh: Parameters<typeof area>[0]): number => area(mesh, (s) => s >= 0);

it('joins a crumb whose skin shows to the part it lies on, as one closed solid with nothing of the skin missing', () => {
  // The upper half is taken off; a crumb of 2 mm lies at the edge between them, mostly against the upper one.
  const { block, pieces: [crumb, upper, lower] } = cut([[0, 0, 9.5, 2, 2, 2], [-1, -1, 10, 22, 22, 11]]);
  const parts = [{ ...upper!, chosen: true }, lower!], made = crumbsBack(engine, parts, [crumb!], skin, D.crumbsBack)!;
  expect(made).toHaveLength(2);
  expect(made[0]!.volumeMm3).toBeCloseTo(upper!.volumeMm3 + crumb!.volumeMm3, 3);
  expect(made[1]).toBe(lower);
  expect(sealed(made[0]!.mesh)).toBe(true);
  expect(made.reduce((sum, p) => sum + skin(p.mesh), 0)).toBeCloseTo(skin(block), 2);
  // Every triangle still says which one of the file it is of.
  for (let s = 0; s < block.source.length; s++) expect(made.reduce((sum, p) => sum + area(p.mesh, (q) => q === s), 0)).toBeCloseTo(200, 2);
});
it('leaves out a crumb that nobody sees, one that hangs on nothing, and one that hangs by next to nothing', () => {
  const { pieces: [crumb, upper, lower] } = cut([[0, 0, 9.5, 2, 2, 2], [-1, -1, 10, 22, 22, 11]]), parts = [{ ...upper!, chosen: true }, lower!];
  expect(crumbsBack(engine, parts, [crumb!], () => 0.1, D.crumbsBack)).toBeNull();
  const away = { ...crumb!, mesh: { ...crumb!.mesh, positions: crumb!.mesh.positions.map((v) => v - 30) } };
  expect(crumbsBack(engine, parts, [away], skin, D.crumbsBack)).toBeNull();
  expect(crumbsBack(engine, parts, [crumb!], skin, { ...D.crumbsBack, heldShare: 5 })).toBeNull();
});
it('hands on the colours a part is shown with', () => {
  const { pieces: [crumb, upper, lower] } = cut([[0, 0, 9.5, 2, 2, 2], [-1, -1, 10, 22, 22, 11]]), as = (p: typeof crumb, by: number) => ({ ...p!, mesh: { ...p!.mesh, shown: p!.mesh.source.map((s) => (s < 0 ? -1 : s + by)) } });
  const [made] = crumbsBack(engine, [as(upper, 100), as(lower, 200)], [as(crumb, 300)], skin, D.crumbsBack)!, { source, shown } = made!.mesh as { source: Int32Array; shown: Int32Array };
  expect(source.every((s, t) => (s < 0 ? shown[t] === -1 : shown[t] === s + 100 || shown[t] === s + 300))).toBe(true);
  expect(shown.some((v) => v >= 300)).toBe(true);
});
