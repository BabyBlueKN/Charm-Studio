/** Make lighter (CX-45d), apart from the worker it runs in, so that it can be tested without one. */
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { lighten, loadEngine, type Lightened, type LightenSizes, type LightenStage, type MeshHealth, type Paint, type TriMesh } from '@charm-studio/mesh';

export interface LightenAsk { mesh: TriMesh & { source: Int32Array }; paint: Paint | null; sizes: LightenSizes; health?: MeshHealth }
export async function lightenJob({ mesh, paint, sizes, health }: LightenAsk, onStage?: (pass: number, stage: LightenStage) => void): Promise<Lightened> {
  return lighten(await loadEngine(wasmUrl), mesh, paint, sizes, health, onStage);
}
