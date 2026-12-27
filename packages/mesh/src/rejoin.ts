import { checkMesh } from './check';
import { prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { connect, edges, triangleArea } from './topology';
import { MeshError, type Vec3 } from './types';

/** Thinner than this on average, mm, a loose bit is a film between two surfaces that nearly lie on one another. */
const FILM_MM = 0.02;

/** Rounded to 32 bits, a sliver between two surfaces that lie on one another can be left as a shell without thickness: those go. */
function withoutFilms(m: Local): Local {
  const { shell, shells } = edges(m.indices), volumes = new Float64Array(shells), areas = new Float64Array(shells), p = m.positions, x = m.indices;
  if (shells < 2) return m;
  for (let t = 0; t < shell.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!] as const; }) as [Vec3, Vec3, Vec3];
    volumes[shell[t]!]! += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    areas[shell[t]!]! += triangleArea(p, x, t);
  }
  const stays = Array.from(volumes, (v, i) => 2 * Math.abs(v) > FILM_MM * areas[i]!), kept = [...shell.keys()].filter((t) => stays[shell[t]!]);
  return kept.length === shell.length ? m : connect({ positions: p, indices: Uint32Array.from(kept.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!])), source: Int32Array.from(kept, (t) => m.source[t]!) });
}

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
    const mesh = withoutFilms({ positions, indices, source: source.map((s) => (s < 0 ? -1 : whole.source[s]!)) });
    if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'Putting the parts back together did not pass its checks.');
    return mesh;
  });
}
