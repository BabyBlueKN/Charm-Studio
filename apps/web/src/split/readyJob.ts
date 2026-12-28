/** Get your model ready (CX-62), apart from the worker it runs in, so that it can be tested without one. */
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { loadEngine, lookOver, makeReady, placesAround, spotOf, standsFlat, triangleArea, type LightenStage, type MeshHealth, type ReadyDone, type ReadyJob, type ReadyLook, type ReadyPaint, type ReadySizes, type ThroughStage, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { guardOf, type Spared } from './keptDesk';
import type { PlaceData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** What the screen needs to know of a look: the places as surface to show in red. */
export interface Found extends Omit<ReadyLook, 'places' | 'faces'> { stands: boolean; places: Partial<Record<ReadyJob, PlaceData[]>> }
export interface LookAsk { mesh: Mesh; paint: ReadyPaint | null; sizes: ReadySizes; health?: MeshHealth; aroundMm: number; touchMm: number }
export interface MakeAsk { mesh: Mesh; paint: ReadyPaint | null; jobs: ReadyJob[]; sizes: ReadySizes; again?: ReadyDone; health?: MeshHealth; protect?: Spared }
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
  const { places, faces, ...look } = lookOver(await loadEngine(wasmUrl), mesh, paint, sizes, health), shown: Found['places'] = {};
  for (const [job, points] of Object.entries(places) as [ReadyJob, Vec3[]][]) shown[job] = job === 'loose' ? faces.map((f, i) => placeOf(f, Array.from({ length: f.indices.length / 3 }, (_, t) => t), i)) : placesAround(mesh, points.slice(0, MOST_SHOWN), aroundMm).map((t, i) => placeOf(mesh, t, i));
  return { ...look, stands: standsFlat(mesh, touchMm), places: shown };
}
export async function makeJob({ mesh, paint, jobs, sizes, again, health, protect }: MakeAsk, onStage?: (job: ReadyJob, pass?: number, stage?: LightenStage | ThroughStage) => void): Promise<ReturnType<typeof makeReady>> {
  return makeReady(await loadEngine(wasmUrl), mesh, paint, jobs, sizes, { onStage, again, health, guard: protect && guardOf(mesh, protect) });
}
