import { checkMesh } from './check';
import { prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { MeshError } from './types';

/** Thinner than this on average, mm, a loose bit is a film between two surfaces that nearly lie on one another. */
const FILM_MM = 0.02;

/**
 * A model as it was before some of its cuts, with the room that the other cuts took out of it: what they left is not touched, and those that are put
 * right can be made again from here. `whole`: the part before the first cut that goes. `gaps`: each cut that stays, as the part it was made in and what
 * was left of that beside the piece that came off: all between the two is taken away, the piece as well as the play and the pocket round it.
 */
export function rejoin(engine: Engine, whole: Local, gaps: readonly { before: Local; left: readonly Local[] }[]): Local {
  return withSolids((own) => {
    const all = prepare(engine, whole, own), solid = (m: Local) => own(engine.Manifold.union(prepare(engine, m, own).bodies.map((b) => b.solid())));
    // Each keeps the numbers of the triangles it came with, so that colours and the parts of a plan are found on it again.
    const first = all.bodies.map((b) => b.solid()), rooms = gaps.map(({ before, left }) => (left.length ? own(solid(before).subtract(own(engine.Manifold.union(left.map(solid))))) : solid(before)));
    const cut = rooms.length ? own(own(engine.Manifold.union(first)).subtract(own(engine.Manifold.union(rooms)))) : own(engine.Manifold.union(first));
    const bits = cut.decompose().map(own).filter((m) => 2 * m.volume() > FILM_MM * m.surfaceArea()).sort((a, b) => b.volume() - a.volume());
    if (!bits.length) throw new MeshError('cut-failed', 'Nothing would be left to cut again.');
    // More than one lump: the pieces that stay hold the rest together, so all has to be cut again.
    if (bits.length > first.length) throw new MeshError('cut-failed', 'What is left would fall into loose pieces.');
    const { positions, indices, source } = read(bits.length === 1 ? bits[0]! : own(engine.Manifold.union(bits)), all.originalId);
    const mesh = { positions, indices, source: source.map((s) => (s < 0 ? -1 : whole.source[s]!)) };
    if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'Putting the parts back together did not pass its checks.');
    return mesh;
  });
}
