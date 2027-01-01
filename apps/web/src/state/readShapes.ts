/** Reads the shapes of a 3MF, STL, OBJ or GLB with their colours, standing on Z. */
import { MODEL_LIMITS, readModel, type ModelPicture, type SolidPlace } from '@charm-studio/io';
import type { FoundSettings } from '../printing/fromFile';
import type { FileSize } from '../split/recipe';
import { bounds } from './meshNodes';
import { coloursOf } from './modelColours';
import { read3mf, type Shape } from './read3mf';

/** `understand`: what the print settings of a 3MF say; without, they are left out. `slicer`: they are there. */
export async function readShapes(name: string, bytes: Uint8Array, companions: readonly File[], understand?: (file: ReturnType<typeof read3mf>) => Promise<FoundSettings | null>): Promise<{ shapes: Shape[]; ignored: boolean; /** What of the shapes is missing, in whole sentences. */ leftOut: string[]; settings?: FoundSettings | null; file?: FileSize; /** Where it prints solid round threads, in the units of the shapes. */ solid?: SolidPlace[]; slicer?: ReturnType<typeof read3mf>['slicer'] }> {
  if (/\.3mf$/i.test(name)) {
    const file = read3mf(bytes);
    const settings = (await understand?.(file)) ?? null;
    return { shapes: file.shapes, ignored: file.ignored || (file.configured && !settings), leftOut: file.leftOut, settings, slicer: file.slicer };
  }
  const images = new Map<string, ModelPicture>();
  let mtl = '';
  for (const file of companions) {
    if (/\.mtl$/i.test(file.name)) mtl += await file.text() + '\n';
    else {
      if (file.size > MODEL_LIMITS.pictureBytes) throw Error('Choose a picture under 100 MB.');
      images.set(file.name.toLowerCase(), { mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
  }
  const model = readModel(name, bytes, mtl, images);
  const size: FileSize = { size: bounds([{ name, positions: model.positions, indices: model.indices }]).size, up: model.up, unitMm: model.unitMm };
  let ignored = !!model.coloursElsewhere;
  const rgb = await coloursOf(model, () => { ignored = true; }, true);
  if (model.up === 'y') {
    // Y up, as in the 3D Splitter. Rotate into Z up without changing handedness.
    const p = model.positions;
    for (let i = 0; i < p.length; i += 3) {
      const y = p[i+1]!;
      p[i+1] = -p[i+2]!;
      p[i+2] = y;
    }
  }
  const objects = [{ name, start: 0 }, ...model.objects ?? []];
  if (objects.length > 10001) throw Error('Too many OBJ parts.');
  const shapes: Shape[] = [];
  for (const [i, obj] of objects.entries()) {
    const indices = model.indices.subarray(obj.start, objects[i+1]?.start);
    if (!indices.length) continue;
    const hadPicture = (model.cornerUv || model.uv) && model.pictures.length && model.material.subarray(obj.start / 3, (obj.start + indices.length) / 3).some((id) => {
      const picture = model.materials[id]?.picture;
      return picture !== undefined && !!model.pictures[picture]?.bytes.length;
    });
    const paint = rgb && { ...(hadPicture && { hadPicture: true as const }), rgb: rgb.subarray(obj.start, obj.start + indices.length) };
    if (indices.length === model.indices.length) shapes.push({ ...paint, name: obj.name, positions: model.positions, indices });
    else {
      // OBJ indices are global, even for faces after an object declaration.
      const positions: number[] = [], ids = new Map<number, number>();
      const local = indices.map(id => {
        if (!ids.has(id)) {
          ids.set(id, ids.size);
          positions.push(model.positions[3*id]!, model.positions[3*id+1]!, model.positions[3*id+2]!);
        }
        return ids.get(id)!;
      });
      shapes.push({ ...paint, name: obj.name, positions: Float32Array.from(positions), indices: local });
    }
  }
  const up = ([x, y, z]: SolidPlace['at']): SolidPlace['at'] => (model.up === 'y' ? [x, -z, y] : [x, y, z]);
  return { shapes, ignored, leftOut: model.leftOut ?? [], file: size, ...(model.solid && { solid: model.solid.map((s) => ({ ...s, at: up(s.at), n: up(s.n) })) }) };
}
