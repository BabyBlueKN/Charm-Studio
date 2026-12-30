/**
 * Shapes added to an opened model or taken away from it (R4). The skin of the model away from the join stays point for point, and every triangle
 * says which triangle of which shape it lies on, so that colours stay; the walls of a cut-out are the skin of the shape that made it.
 */
import { roundingOf } from './bodies';
import { checkMesh } from './check';
import { readTagged, solidOf, type Tag } from './cleanSplit';
import { crossingDepth, crossings } from './crossings';
import { withSolids, type Engine } from './engine';
import { connect, edges, volume } from './topology';
import { Groups } from './joinGroups';
import { MeshError, type TriMesh } from './types';

/** `join`: one body of all, less those that are holes. `cut`: the first less the others. `keep`: what the first shares with the others together. */
export type JoinWay = 'join' | 'cut' | 'keep';
export interface JoinShape extends TriMesh { name: string; hole?: boolean }
/** Per triangle: the shape it comes from, and its triangle there. */
export interface Joined { positions: Float32Array; indices: Uint32Array; shape: Uint32Array; triangle: Uint32Array; volumeMm3: number }

/** Shares of the smallest shape under which two volumes count as the same. */
const SAME = 1e-6;

/** Only whether its pieces are sound: where a surface crosses itself is not looked for. */
const pieces = (engine: Engine, mesh: TriMesh): ReturnType<typeof checkMesh> => checkMesh(engine, mesh, () => false);
/** Whether the surface runs through itself at a place where the shapes it was made of did not. */
function crossedAnew(made: Joined, shapes: readonly TriMesh[]): boolean {
  const { positions, indices, shape, triangle } = made, least = 4 * roundingOf(positions);
  return crossings(positions, indices).some(({ a, b, depthMm }) => {
    if (depthMm <= least) return false;
    if (shape[a] !== shape[b]) return true;
    const from = shapes[shape[a]!]!;
    return !crossingDepth(from.positions, from.indices, triangle[a]!, triangle[b]!);
  });
}

export function joinShapes(engine: Engine, shapes: readonly JoinShape[], way: JoinWay): Joined {
  if (shapes.length < 2) throw new MeshError('bad-pick', 'Choose two parts or more.');
  const starts: number[] = [];
  let next = 0;
  const own = shapes.map((s) => {
    const source = Int32Array.from({ length: s.indices.length / 3 }, (_, t) => next + t), mesh = connect({ positions: s.positions, indices: s.indices, source });
    starts.push(next);
    next += source.length;
    const e = edges(mesh.indices);
    if (!mesh.indices.length || e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('not-closed', `"${s.name}" has holes in its surface. Repair it first, then try again.`);
    // Two pieces that share space count twice there: what is made of them would not be one body.
    if (e.shells > 1 && pieces(engine, mesh).issues.some((i) => i.kind === 'overlapping-shells')) throw new MeshError('bad-pick', `"${s.name}" already has pieces that run into each other. Repair it first, then try again.`);
    return { mesh, mm3: volume(mesh), hole: s.hole === true };
  });
  if (way === 'join' && own.every((s) => s.hole)) throw new MeshError('bad-pick', 'All of these are holes. Make the part that stays solid.');
  const made = withSolids((keep): Joined => {
    const tags: Tag[] = [], solids = own.map((s, i) => {
      const solid = solidOf(engine, keep, s.mesh, tags);
      if (solid.status() !== 'NoError') throw new MeshError('not-closed', `"${shapes[i]!.name}" is not a closed shape. Repair it first, then try again.`);
      return solid;
    });
    const all = (of: typeof solids): (typeof solids)[number] => of.slice(1).reduce((a, b) => keep(a.add(b)), of[0]!);
    const adds = way === 'join' ? solids.filter((_, i) => !own[i]!.hole) : [solids[0]!], others = way === 'join' ? solids.filter((_, i) => own[i]!.hole) : solids.slice(1);
    const body = all(adds), made = !others.length ? body : keep(way === 'keep' ? body.intersect(all(others)) : body.subtract(all(others)));
    const least = Math.min(...own.map((s) => Math.abs(s.mm3))), before = body.volume(), after = made.volume(), same = Math.abs(before - after) <= SAME * least;
    if (!(after > SAME * least)) throw new MeshError('bad-pick', way === 'keep' ? 'These parts do not overlap. Move one into the other first.' : 'Nothing would be left. Choose the part that stays first.');
    if (others.length && way !== 'keep' && same) throw new MeshError('bad-pick', 'There is nothing to cut out here. Move the shape into the model first.');
    const mesh = readTagged(made, tags), e = edges(mesh.indices), shapeOf = (s: number): number => { let i = starts.length - 1; while (i >= 0 && starts[i]! > s) i--; return i; };
    if (e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('not-closed', 'The parts only just touch here. Move one of them a little and try again.');
    // Parts that stand apart would only look like one.
    if (adds.length > 1) {
      const which = own.flatMap((s, i) => (s.hole ? [] : [i])), whole = others.length ? readTagged(body, tags) : mesh, groups = new Groups(which);
      // What the skin of one piece is made of hangs together. A part that vanished in another has no skin left: it shares room with it.
      groups.byPieces(whole.indices, (t) => shapeOf(whole.source[t]!));
      for (const [i, a] of which.entries()) for (const [j, b] of which.entries()) if (i < j && !groups.same(a, b) && keep(adds[i]!.intersect(adds[j]!)).volume() > SAME * least) groups.join(a, b);
      const alone = groups.apart();
      if (alone) throw new MeshError('bad-pick', which.length > 2 && alone.length === 1 ? `"${shapes[alone[0]!]!.name}" does not touch the others. Move it to them first.` : 'These parts do not touch. Move them together first.');
    }
    const shape = new Uint32Array(mesh.source.length), triangle = new Uint32Array(mesh.source.length);
    mesh.source.forEach((s, t) => {
      const i = shapeOf(s);
      if (i < 0) throw new MeshError('not-closed', 'The parts could not be joined here. Move one of them a little and try again.');
      shape[t] = i;
      triangle[t] = s - starts[i]!;
    });
    return { positions: mesh.positions, indices: mesh.indices, shape, triangle, volumeMm3: after };
  });
  // All of it is looked at once more before it is given back, not only the edges.
  if (!pieces(engine, made).ready || crossedAnew(made, shapes)) throw new MeshError('not-closed', 'The surface would run through itself here, so nothing was changed. Move one of the parts a little and try again.');
  return made;
}
