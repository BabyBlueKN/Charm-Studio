import type { Manifold } from 'manifold-3d';
import { findBodies } from './bodies';
import { checkMesh } from './check';
import { prepare, type Local, type Own } from './cut';
import { withSolids, type Engine } from './engine';
import { connect, edges } from './topology';
import { MeshError, type Vec3 } from './types';

/** Thinner than this on average, mm, a loose bit is a film between two surfaces that nearly lie on one another. */
const FILM_MM = 0.02;

/**
 * The triangles of the shells that have a thickness. The two sides of a cut lie on one another, but for the rounding, so that taking one from the
 * other leaves thousands of films: the cutting library goes through its stack when it has to take those apart itself (figure of 400,000 triangles).
 */
function thick(p: ArrayLike<number>, x: Uint32Array): number[] | null {
  const { shell, shells } = edges(x), volumes = new Float64Array(shells), areas = new Float64Array(shells);
  if (shells < 2) return null;
  const at = (t: number, k: number): Vec3 => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; };
  for (let t = 0; t < shell.length; t++) {
    const a = at(t, 0), b = at(t, 1), c = at(t, 2), u = b.map((v, k) => v - a[k]!) as Vec3, w = c.map((v, k) => v - a[k]!) as Vec3;
    const n: Vec3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    volumes[shell[t]!]! += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
    areas[shell[t]!]! += Math.hypot(...n) / 2;
  }
  const kept: number[] = [];
  for (let t = 0; t < shell.length; t++) if (2 * Math.abs(volumes[shell[t]!]!) > FILM_MM * areas[shell[t]!]!) kept.push(t);
  return kept.length === shell.length ? null : kept;
}
const cornersOf = (x: Uint32Array, kept: readonly number[]): Uint32Array => { const out = new Uint32Array(3 * kept.length); kept.forEach((t, i) => out.set(x.subarray(3 * t, 3 * t + 3), 3 * i)); return out; };

/** Rounded to 32 bits, a sliver between two surfaces that lie on one another can be left as a shell without thickness: those go. */
function withoutFilms(m: Local): Local {
  const kept = thick(m.positions, m.indices);
  return kept ? connect({ positions: m.positions, indices: cornersOf(m.indices, kept), source: Int32Array.from(kept, (t) => m.source[t]!) }) : m;
}
/** What was cut away between a part and what is left of it, without the films along the cut. Null when that is nothing. */
function roomOf(engine: Engine, cut: Manifold, own: Own): Manifold | null {
  const { vertProperties: p, triVerts: x } = cut.getMesh64(), kept = thick(p, x);
  if (!kept) return x.length ? cut : null;
  if (!kept.length) return null;
  const indices = cornersOf(x, kept), at = new Int32Array(p.length / 3).fill(-1), corners: number[] = [];
  for (let i = 0; i < indices.length; i++) { const v = indices[i]!; if (at[v]! < 0) { at[v] = corners.length / 3; corners.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); } indices[i] = at[v]!; }
  return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(corners), triVerts: indices })));
}

interface Gap { before: Local; left: readonly Local[] }
/** Cuts made one after another, each in what the last one left, are one: from the part before the first to what the last one left. */
function inOne(gaps: readonly Gap[]): Gap[] {
  const out: Gap[] = [];
  for (const g of gaps) {
    const i = out.findIndex((o) => o.left.includes(g.before));
    if (i < 0) out.push(g);
    else out[i] = { before: out[i]!.before, left: [...out[i]!.left.filter((m) => m !== g.before), ...g.left] };
  }
  return out;
}

/**
 * A model as it was before some of its cuts, with the room that the other cuts took out of it: what they left is not touched, and those that are put
 * right can be made again from here. `whole`: the part before the first cut that goes. `gaps`: each cut that stays, as the part it was made in and what
 * was left of that beside the piece that came off: all between the two is taken away, the piece as well as the play and the pocket round it.
 */
export function rejoin(engine: Engine, whole: Local, gaps: readonly Gap[]): Local {
  return withSolids((own) => {
    const all = prepare(engine, whole, own), solid = (m: Local) => own(engine.Manifold.union(prepare(engine, m, own).bodies.map((b) => b.solid())));
    // It keeps the numbers of the triangles it came with, so that colours and the parts of a plan are found on it again.
    let cut = own(engine.Manifold.union(all.bodies.map((b) => b.solid())));
    for (const { before, left } of inOne(gaps)) {
      const room = left.length ? roomOf(engine, own(solid(before).subtract(own(engine.Manifold.union(left.map(solid))))), own) : solid(before);
      if (room) cut = own(cut.subtract(room));
    }
    const read = rawOf(cut, all.originalId), mesh = withoutFilms({ ...read, source: read.source.map((s) => (s < 0 ? -1 : whole.source[s]!)) });
    if (!mesh.indices.length) throw new MeshError('cut-failed', 'Nothing would be left to cut again.');
    const health = checkMesh(engine, mesh);
    if (!health.ready) throw new MeshError('cut-failed', 'Putting the parts back together did not pass its checks.');
    // More than one lump: the pieces that stay hold the rest together, so all has to be cut again.
    if (findBodies(mesh, edges(mesh.indices)).bodies.length > all.bodies.length) throw new MeshError('cut-failed', 'What is left would fall into loose pieces.');
    return mesh;
  });
}
/** As the cutting library has it, without the films; only then are corners that rounding brings together made one. */
function rawOf(solid: Manifold, originalId: number): Local {
  const m = solid.getMesh64(), source = new Int32Array(m.triVerts.length / 3).fill(-1), kept = thick(m.vertProperties, m.triVerts);
  for (let r = 0; r < m.runOriginalID.length; r++) if (m.runOriginalID[r] === originalId) for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) source[t] = m.faceID[t]!;
  return connect({ positions: Float32Array.from(m.vertProperties), indices: kept ? cornersOf(m.triVerts, kept) : m.triVerts, source: kept ? Int32Array.from(kept, (t) => source[t]!) : source });
}
