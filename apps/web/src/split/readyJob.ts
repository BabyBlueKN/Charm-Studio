/** Get your model ready (CX-62), apart from the worker it runs in, so that it can be tested without one. */
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { flatFilled, isFatal, likeOf, loadEngine, lookOver, makeReady, mend, numbersBack, placesAround, spotOf, standsFlat, triangleArea, type LightenStage, type MendFinding, type MeshHealth, type ReadyDone, type ReadyJob, type ReadyLook, type ReadyPaint, type ReadySizes, type ThroughStage, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { guardOf, type Spared } from './keptDesk';
import type { PlaceData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** What the screen needs to know of a look: the places as surface to show in red. */
export interface Found extends Omit<ReadyLook, 'places' | 'faces'> { stands: boolean; /** Why it was not repaired, where that can be told; its places are those of `repair`. */ finding?: MendFinding['kind']; places: Partial<Record<ReadyJob, PlaceData[]>> }
/** What a repair did. `thin`: so many splinters had to stay where a hole was filled. */
export type Repaired = NonNullable<ReadyDone['repair']> & { thin?: number };
export interface LookAsk { mesh: Mesh; paint: ReadyPaint | null; sizes: ReadySizes; health?: MeshHealth; aroundMm: number; touchMm: number }
export interface MakeAsk { mesh: Mesh; /** Where its triangles have their colors from, when they have numbers of their own from a press before this one. */ lent?: ReadonlyMap<number, number>; paint: ReadyPaint | null; jobs: ReadyJob[]; sizes: ReadySizes; again?: ReadyDone; health?: MeshHealth; protect?: Spared }
/** So many points of one job are shown at most: more would only paint the whole model red. */
const MOST_SHOWN = 200;

/** Surface as its own triangles, each with its three points, to be shown over the model. */
function placeOf({ positions: q, indices: x }: TriMesh, triangles: readonly number[], id: number): PlaceData {
  const positions = new Float32Array(9 * triangles.length), centre: Vec3 = [0, 0, 0];
  let areaMm2 = 0;
  triangles.forEach((t, i) => {
    areaMm2 += triangleArea(q, x, t);
    for (let c = 0; c < 3; c++) { const v = 3 * x[3 * t + c]!; positions.set(q.subarray(v, v + 3), 9 * i + 3 * c); for (let k = 0; k < 3; k++) centre[k]! += q[v + k]! / (3 * triangles.length); }
  });
  const face = { positions, indices: Uint32Array.from({ length: 3 * triangles.length }, (_, i) => i) };
  return { id, ...spotOf({ centre, areaMm2, face }), ...face };
}

export async function lookJob({ mesh, paint, sizes, health, aroundMm, touchMm }: LookAsk): Promise<Found> {
  const engine = await loadEngine(wasmUrl), { places, faces, ...look } = lookOver(engine, mesh, paint, sizes, health), shown: Found['places'] = {};
  const finding = look.sound || look.mendable ? undefined : whyNot(() => mend(engine, mesh, sizes.mend, true, health)?.finding);
  if (finding) places.repair = spread(finding.at, aroundMm / 2);
  for (const [job, points] of Object.entries(places) as [ReadyJob, Vec3[]][]) shown[job] = job === 'loose' ? faces.map((f, i) => placeOf(f, Array.from({ length: f.indices.length / 3 }, (_, t) => t), i)) : placesAround(mesh, points.slice(0, MOST_SHOWN), aroundMm).map((t, i) => placeOf(mesh, t, i));
  return { ...look, stands: standsFlat(mesh, touchMm), places: shown, ...(finding && { finding: finding.kind }) };
}
/** So few of the points that all can be shown, but some of every stretch: the first ones alone would end in the middle of a long seam. */
function spread(points: readonly Vec3[], mm: number): Vec3[] {
  const out: Vec3[] = [];
  for (const q of points) if (!out.some((o) => Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]) < mm) && out.push(q) > MOST_SHOWN) return spread(points, 2 * mm);
  return out;
}
/** A shape the library refuses says nothing more; the library itself failing is not that. */
function whyNot(ask: () => MendFinding | undefined): MendFinding | undefined {
  try { return ask(); } catch (e) { if (isFatal(e)) throw e; return undefined; }
}
export async function makeJob({ mesh, lent, paint, jobs, sizes, again, health, protect }: MakeAsk, onStage?: (job: ReadyJob, pass?: number, stage?: LightenStage | ThroughStage) => void): Promise<ReturnType<typeof makeReady>> {
  // What was protected since then goes by the number it has now.
  const guard = protect && guardOf(mesh, protect), held = lent && guard?.faces(mesh), r = makeReady(await loadEngine(wasmUrl), lent ? numbersBack(mesh, lent, held) : mesh, paint, jobs, sizes, { onStage, again, health, guard });
  if (held && !r.before) { const all = new Map(r.lent); mesh.source.forEach((s, t) => { const q = likeOf(s), was = s < -1 && held[t] ? lent.get(q) : undefined; if (was !== undefined && !all.has(q)) all.set(q, was); }); r.lent = all; }
  // Counted on what comes out in the end: a splinter that another job took away is no longer there to be told.
  const thin = r.mesh && r.done.repair && sizes.mend.thin ? flatFilled(r.mesh, mesh, sizes.mend.thin).length : 0, repair: Repaired | undefined = r.done.repair;
  return thin && repair ? { ...r, done: { ...r.done, repair: { ...repair, thin } as Repaired } } : r;
}
