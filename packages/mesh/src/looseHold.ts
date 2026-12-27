/**
 * A part and support of our own that only touches it, as two bodies (W-65, "Supports that leave no marks"). Where the part itself stands on the plate it is often thinner than a
 * line, and lives by the foot of the support around it. As two objects their lines would run across each other there, which Bambu Studio refuses to slice (2 of 6 real parts). So
 * the foot right around that spot stays one with the part; everything above it only touches.
 */
import { prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { connected, tidy } from './shellWay';
import { edges } from './topology';
import type { TriMesh } from './types';

export interface LooseFoot { /** How far around the place where the part stands the foot is its own. */ aroundMm: number; /** How high: the pad of the support. */ padMm: number; firstLayerMm: number }
export interface LooseHold { /** With its foot. */ mesh: Local; support: TriMesh; footMm2: number }

/** `part` and `support` as they lie on the plate. Null: they cannot be told apart cleanly, so the support has to stay one with the part. */
export function looseHold(engine: Engine, part: Local, support: TriMesh, sizes: LooseFoot): LooseHold | null {
  return withSolids((own) => {
    const made = prepare(engine, part, own);
    if (made.bodies.length !== 1) return null;
    const whole = made.bodies[0]!.solid(), held = own(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(support.positions), triVerts: Uint32Array.from(support.indices) })));
    if (held.isEmpty()) return null;
    const spot = whole.slice(sizes.firstLayerMm / 2), wide = spot.offset(sizes.aroundMm, 'Round');
    try {
      const below = own(own(wide.extrude(sizes.padMm + 1)).translate([0, 0, -1])), foot = own(held.intersect(below));
      // What stands only on that foot belongs to it.
      const above = own(held.subtract(below)).decompose().map(own), stands = above.filter((m) => m.boundingBox().min[2] < sizes.firstLayerMm), rest = own(engine.Manifold.union(stands)), stays = own(engine.Manifold.union([foot, ...above.filter((m) => !stands.includes(m))]));
      if (rest.isEmpty()) return null;
      const joined = stays.isEmpty() ? whole : own(engine.Manifold.union([whole, stays])), mesh = tidy(read(joined, made.originalId)), alone = connected(rest);
      const one = edges(mesh.indices), two = edges(alone.indices);
      if ([one, two].some((e) => e.open.length || e.nonManifold.length || e.flipped.length) || one.shells !== 1) return null;
      return { mesh: { ...mesh, source: mesh.source.map((q) => (q < 0 ? -1 : part.source[q]!)) }, support: { positions: alone.positions, indices: alone.indices }, footMm2: foot.isEmpty() ? 0 : foot.volume() / sizes.padMm };
    } finally { spot.delete(); wide.delete(); }
  });
}
