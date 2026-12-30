/**
 * Support of our own that was made before somebody painted "no support here": it loses its places below that. Below, seen from the plate, and a little beside it, nothing is left from the
 * plate up; and what then stands on nothing goes too.
 */
import { withSolids, type Engine } from './engine';
import { connected } from './shellWay';
import { edges } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface ClearSizes { /** Room beside it, seen from above. */ besideMm: number; firstLayerMm: number }
type Tri = readonly [Vec3, Vec3, Vec3];
const LOT = 512;

/**
 * `support`, and the `part` as it lies over it; `red`: what was painted, as pieces of the part's skin. The same support where nothing of it stands below red; null: nothing of it is left.
 */
export function clearBelow(engine: Engine, support: TriMesh, part: Pick<TriMesh, 'positions' | 'indices'>, red: readonly Tri[], sizes: ClearSizes): TriMesh | null {
  const tree = new TriTree(part.positions, part.indices);
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < support.positions.length; i += 3) low = Math.min(low, support.positions[i]!);
  // What looks down and can be seen from the plate: behind something else nothing of ours comes to it.
  const seen = ([x, y, z]: Vec3): boolean => { let first = Infinity; tree.ray([x, y, low - 1], [0, 0, 1], (_, d) => { if (d < first) first = d; }); return !(first + low - 1 < z - 0.5); };
  const open = ([a, b, c]: Tri): boolean => { const n = Math.max(3, Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])))); for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) if (seen([0, 1, 2].map((k) => a[k]! + (i * (b[k]! - a[k]!) + j * (c[k]! - a[k]!)) / n) as Vec3)) return true; return false; };
  const flat = red.filter(([a, b, c]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < -1e-9).filter(open);
  if (!flat.length) return support;
  for (const t of flat) for (const v of t) high = Math.max(high, v[2]);
  return withSolids((own) => {
    const used: { delete(): void }[] = [], keep = <C extends { delete(): void }>(c: C): C => { used.push(c); return c; };
    try {
      const { CrossSection } = engine, lots = [];
      for (let i = 0; i < flat.length; i += LOT) lots.push(keep(new CrossSection(flat.slice(i, i + LOT).map(([a, b, c]) => [[a[0], a[1]], [c[0], c[1]], [b[0], b[1]]] as [number, number][]))));
      const wide = keep(keep(CrossSection.union(lots)).offset(sizes.besideMm, 'Round', 2, 24)), way = own(own(wide.extrude(high - low + 2)).translate([0, 0, low - 1]));
      const whole = own(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(support.positions), triVerts: Uint32Array.from(support.indices) })));
      if (whole.isEmpty() || own(whole.intersect(way)).volume() < 1e-3) return support;
      const stands = own(whole.subtract(way)).decompose().map(own).filter((m) => m.volume() > 0.05 && m.boundingBox().min[2] < low + sizes.firstLayerMm);
      if (!stands.length) return null;
      const { positions, indices } = connected(own(engine.Manifold.union(stands))), e = edges(indices);
      return e.open.length || e.nonManifold.length || e.flipped.length ? null : { positions, indices };
    } finally { for (const c of used) c.delete(); }
  });
}
