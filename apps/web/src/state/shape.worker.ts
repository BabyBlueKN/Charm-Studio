import { coloursOf } from './modelColours';
import { matchPaint } from './meshPaint';
import type { OwnedFilament } from '../printing/ownedFilaments';
import { createProject, type Project } from '@charm-studio/document';
import { MODEL_LIMITS, readModel, type ModelPicture } from '@charm-studio/io';
import { checkMesh, connect, loadEngine, volume, type Engine } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { addMeshNodes, bounds } from './meshNodes';
import { marksAfterRepair } from './marks';
import { read3mf, type Shape } from './read3mf';
import { defaultRecipe, sizeSource, type FileSize } from '../split/recipe';
import type { FileSettingsView, FoundSettings } from '../printing/fromFile';

/**
 * `size`: of all parts as they stand, in the units of the file. `unitMm`: what one of them is by the kind of the file, null when it does not say.
 * `unit`: what one is taken as, the size the 3D Splitter gives the same file. `guess`: that is not the size in the file. `fixed`: the file has true sizes.
 */
export interface Preview { size: [number, number, number]; unitMm: number | null; unit: number; guess: boolean; fixed: boolean; ignored: boolean; repairs: number; broken: number; count: number; pending: boolean; followup?: boolean; settings?: FileSettingsView }
/** What the user chose. `settings`: use the print settings of the file, with the code that was turned on by its id. */
export interface Choice { unit: number; fix: boolean; settings: { code: string[] } | null }
export type Reply = { preview: Preview } | { project: Project } | { error: string } | { checked: string };
let original: Shape[] = [], repaired: Shape[] = [], name = '', pending = false;
let found: FoundSettings | null = null;
const send = (message: Reply) => self.postMessage(message);

/** Print settings of a 3MF in plain words; null when there are none or they cannot be understood. The shapes never depend on them. */
async function understand(file: ReturnType<typeof read3mf>): Promise<FoundSettings | null> {
  if (!file.slicer) return null;
  try {
    const [{ bambuCatalog }, { vendorData }, { bambuPresets }, { vendorPresets }, { mergeVendors }, m] = await Promise.all([
      import('@charm-studio/catalog/bambu'), import('@charm-studio/catalog/vendors'), import('@charm-studio/catalog/presets'), import('@charm-studio/catalog/vendor-presets'), import('@charm-studio/catalog'), import('../printing/fromFile'),
    ]);
    return m.understandSettings(file.slicer, file, mergeVendors(bambuCatalog, vendorData), bambuPresets, vendorPresets);
  } catch (e) {
    console.warn('The print settings of this file could not be read.', e);
    return null;
  }
}

async function read(name: string, bytes: Uint8Array, companions: File[]): Promise<{ shapes: Shape[]; ignored: boolean; settings?: FoundSettings | null; file?: FileSize }> {
  if (/\.3mf$/i.test(name)) {
    const file = read3mf(bytes);
    const settings = await understand(file);
    return { shapes: file.shapes, ignored: file.ignored || (file.configured && !settings), settings };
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
    const paint = rgb && { rgb: rgb.subarray(obj.start, obj.start + indices.length) };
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
  return { shapes, ignored, file: size };
}

function repair(engine: Engine, mesh: ReturnType<typeof connect>, duplicates: boolean, shape: Shape): Shape {
  let faceID = Uint32Array.from(mesh.source);
  let indices = mesh.indices.slice();
  if (duplicates) {
    const seen = new Set<string>();
    let length = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const key = indices.slice(i,i+3).sort().join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      faceID[length/3] = faceID[i/3]!;
      indices.copyWithin(length, i, i+3);
      length += 3;
    }
    indices = indices.slice(0,length);
    faceID = faceID.slice(0,length/3);
  }
  if (volume({ positions: mesh.positions, indices }) < 0) { indices.reverse(); faceID.reverse(); }
  const input = new engine.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: indices, faceID });
  const solid = new engine.Manifold(input.merge());
  try {
    const out = solid.getMesh();
    const fixed: Shape = { name: shape.name, positions: out.vertProperties.slice(), indices: out.triVerts.slice(), ...(shape.from && { from: shape.from }) };
    if (shape.origin) fixed.origin = shape.origin;
    if (shape.from?.marks) fixed.from = { ...shape.from, ...marksAfterRepair(shape, fixed, out.faceID) };
    const painted = shape.from?.slots;
    if (painted) {
      const slots = new Uint8Array(fixed.indices.length / 3);
      for (let t = 0; t < slots.length; t++) {
        const from = out.faceID[t];
        if (from === undefined || from >= painted.length) throw Error('Repair lost the original colours.');
        slots[t] = painted[from]!;
      }
      fixed.from = { ...fixed.from!, slots };
    }
    if (shape.rgb) {
      fixed.rgb = new Uint8Array(fixed.indices.length);
      for (let t = 0; t < fixed.indices.length/3; t++) {
        const from = out.faceID[t];
        if (from === undefined || from*3 >= shape.rgb.length) throw Error('Repair lost the original colours.');
        for (let k = 0; k < 3; k++) fixed.rgb[3*t+k] = shape.rgb[3*from+k]!;
      }
    }
    return fixed;
  } finally { solid.delete(); }
}

async function inspect() {
  const engine = await loadEngine(wasmUrl);
  let broken = 0, repairs = 0;
  repaired = original.map(shape => {
    try {
      const mesh = connect(shape);
      const issues = checkMesh(engine, mesh).issues;
      if (!issues.length && mesh.indices.length === shape.indices.length) return shape;
      const fixed = repair(engine, mesh, issues.some(i => i.kind === 'duplicates'), shape);
      if (fixed.indices.length && !checkMesh(engine, fixed).issues.length) {
        repairs++;
        return fixed;
      }
    } catch { /* Keep the file's triangles if Manifold cannot make a solid. */ }
    broken++;
    return shape;
  });
  return { broken, repairs };
}

let owned: OwnedFilament[] = [];
async function open({file, companions, list}: {file: File; companions: File[]; list: OwnedFilament[]}) {
  owned = list;
  found = null;
  if (file.size > MODEL_LIMITS.bytes) throw Error('This file is larger than 300 MB.');
  name = file.name;
  if (companions.reduce((n,f) => n+f.size,file.size) > MODEL_LIMITS.bytes) throw Error('Choose files under 300 MB in total.');
  const { shapes, ignored, settings, file: said } = await read(name, new Uint8Array(await file.arrayBuffer()), companions);
  original = shapes;
  found = settings ?? null;
  const { size } = bounds(shapes), high = said ? said.size[said.up === 'y' ? 1 : 2] : 0;
  // The size the 3D Splitter gives the same file. Something without a height keeps its numbers.
  const unit = !said ? 1 : high > 0 ? defaultRecipe(said).tallMm / high : said.unitMm, glb = /\.glb$/i.test(name);
  pending = shapes.reduce((sum,s) => sum+s.indices.length,0) > 900000;
  const health = pending ? { repairs: 0, broken: 0 } : await inspect();
  send({ preview: { size, unitMm: !said ? 1 : glb ? said.unitMm : null, unit, guess: !!said && high > 0 && sizeSource(said).from !== 'file', fixed: !said, ignored, count: shapes.length, pending, ...health, ...(found && { settings: found.view }) } });
}

async function place({ unit, fix, settings }: Choice) {
  const shapes = fix ? repaired : original;
  const project = createProject(name.slice(0,200));
  const used = settings && found?.view.usable ? found : null;
  // With the filaments of the file there is nothing to match.
  const paints = used?.filaments?.length ? new Map<Shape, never>() : await matchPaint(project, shapes, owned);
  const made = addMeshNodes(project, shapes, original, name, unit, paints);
  if (used) {
    const [{ applyFileSettings }, { bambuCatalog }] = await Promise.all([import('../printing/fromFile'), import('@charm-studio/catalog/bambu')]);
    applyFileSettings(project, name, used, made, new Set(settings!.code), bambuCatalog);
  }
  send({ project });
  if (pending) {
    const { broken, repairs } = await inspect();
    pending = false;
    if (repairs) {
      send({ preview: { size: bounds(original).size, unitMm: 1, unit, guess: false, count: shapes.length, fixed: true, ignored: false, repairs, broken, pending, followup: true } });
      return;
    }
    send({ checked: broken ? 'The original mesh has faults and may not print well.' : 'The mesh check found no open or crossing surfaces.' });
  }
}

self.onmessage = ({ data }: MessageEvent<Parameters<typeof open>[0] | Choice>) => {
  void ('file' in data ? open(data) : place(data)).catch(e => send({ error: e instanceof Error ? e.message : String(e) }));
};
