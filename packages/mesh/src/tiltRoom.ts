/**
 * What a connector that leans leaves beside it, measured on its hole as it is made: to every side of the part, and to every other hole. The
 * solids with a wall round them that upright ones are laid out by (`free` in pegs.ts) leave out the pointed end of a hole, have more than
 * the wall at their corners, and look at each connector of a joint by itself.
 */
import type { Manifold } from 'manifold-3d';
import type { Engine } from './engine';
import type { Vec3 } from './types';

type Own = <T extends Manifold>(m: T) => T;
/** A hole in a part, or the foot of what is made onto it, cut off at the face of the joint: that face looks along `way` out of the other part, at `from`. `whole`: a hole with its wider mouth. `rim`: a hole that goes on through the face, in both parts, which may rise by `high` either way there. */
export interface Beneath { part: number; way: Vec3; from: number; bare: Manifold; whole?: Manifold; rim?: { solid: Manifold; at: number; high: number; openMm: number } }
/** The ball is made of so many pieces round it; `ASIDE`: the sine of a little more than half of one from corner to corner. */
const ROUND = 16, ASIDE = 0.36;

/** A solid without hollows, with a wall as thick everywhere round it: all that is nearer to it than `wallMm`. */
export function wallRound(engine: Engine, own: Own, solid: Manifold, wallMm: number): Manifold {
  if (solid.isEmpty()) return solid;
  // The ball has flat sides: made larger so that these are as far out as asked, and its corners 0.02 mm further.
  const list = ({ vertProperties: p, numProp: n }: { vertProperties: Float32Array; numProp: number }): Vec3[] => Array.from({ length: p.length / n }, (_, v) => [p[v * n]!, p[v * n + 1]!, p[v * n + 2]!]), corners = list(solid.getMesh()), ball = list(own(engine.Manifold.sphere(wallMm / Math.cos(Math.PI / ROUND), ROUND)).getMesh());
  return own(engine.Manifold.hull(ball.flatMap((q) => {
    // Only corners that are the outermost about that way can end up outside: with all of them this takes a hundred times as long.
    const l = Math.hypot(...q), far = corners.map((c) => (c[0] * q[0] + c[1] * q[1] + c[2] * q[2]) / l), most = Math.max(...far), top = corners[far.indexOf(most)]!;
    return corners.flatMap((c, k): Vec3[] => (most - far[k]! <= ASIDE * Math.hypot(c[0] - top[0], c[1] - top[1], c[2] - top[2]) + 1e-6 ? [[c[0] + q[0], c[1] + q[1], c[2] + q[2]]] : []));
  })));
}

/** The least room of each hole to the next ones of its joint and to `others` in the same part, up to `mostMm`; feet count as `mostMm`. */
export function holesBetween(made: readonly Beneath[], others: (part: number) => readonly Manifold[], mostMm: number): number[] {
  return made.map((h, i) => (h.whole ? [...made.filter((q, k) => k > i && q.part === h.part).flatMap((q) => q.whole ?? []), ...others(h.part)].reduce((least, q) => (least > 0 ? Math.min(least, h.whole!.minGap(q, mostMm)) : 0), mostMm) : mostMm));
}
