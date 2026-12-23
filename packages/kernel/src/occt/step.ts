/**
 * Exact solids from STEP files (W-26b): reading a file into parts, and the form in which a project keeps them.
 *
 * This OpenCascade build has STEPControl_Reader, which reads the shapes and turns every length unit into
 * millimetres, but not STEPCAFControl_Reader, so names and the unit's name come from the text of the file
 * (`readStepText`). A name is matched to its solid through the entity it was made from, never by order.
 */
import { cast, getOC, measureShapeVolumeProperties, type Shape3D } from 'replicad';
import { fromBase64, toBase64, type ImportedNode, type ImportedPart } from '@charm-studio/document';
import { readStepText, STEP_LIMITS, type StepText } from '@charm-studio/io';
import { countFaces, exactBounds, explore, type TopoShape } from './bounds';
import { isWasmFault } from './fault';

export interface StepFile {
  parts: ImportedPart[];
  /** What the file was drawn in, in words ("inches"); null when it does not say (then read as millimetres). */
  unit: string | null;
  /** Size of everything together, mm. */
  sizeMm: [number, number, number];
  faces: number;
  /** Surfaces that enclose nothing; they are left out. */
  loose: number;
  /** Parts that OpenCascade's own check finds faults in: they open, but later steps can fail on them. */
  faulty: number;
}

/** Said to the person who opens the file. */
class StepError extends Error {}

export const STEP_DAMAGED = 'This file is damaged or not complete.';
const TOO_LARGE = 'This file is too large or too complicated to open here.';
/** A stored solid may not unpack to more than this (a part with 1,200 faces needs 1.2 MB). */
const MAX_SOLID_BYTES = 512e6;

async function through(bytes: Uint8Array, by: CompressionStream | DecompressionStream, max = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(by as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    size += r.value.length;
    if (size > max) {
      await reader.cancel();
      throw new StepError(TOO_LARGE);
    }
    chunks.push(r.value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

let files = 0;
/** Hand bytes to OpenCascade, which reads only files. */
function withFile<T>(bytes: Uint8Array | null, use: (path: string) => T): T {
  const fs = getOC().FS, path = `/charm-${++files}`;
  try {
    if (bytes) fs.writeFile(path, bytes);
    return use(path);
  } finally {
    try {
      fs.unlink(path);
    } catch {
      /* never written */
    }
  }
}

async function packSolid(solid: Shape3D): Promise<string> {
  const oc = getOC();
  const bytes = withFile(null, (path) => {
    const range = new oc.Message_ProgressRange();
    try {
      if (!oc.BinTools.Write(solid.wrapped, path, range)) throw new StepError(TOO_LARGE);
      return oc.FS.readFile(path) as Uint8Array;
    } finally {
      range.delete();
    }
  });
  return toBase64(await through(bytes, new CompressionStream('deflate-raw')));
}

/** The solid of an opened part, at its chosen size. The caller owns it. */
export async function loadImported(n: Pick<ImportedNode, 'shape' | 'scale'>): Promise<Shape3D> {
  const oc = getOC();
  const broken = 'The shape stored for this part is damaged. Open its file again.';
  let bytes: Uint8Array;
  try {
    bytes = await through(fromBase64(n.shape), new DecompressionStream('deflate-raw'), MAX_SOLID_BYTES);
  } catch (e) {
    throw new Error(broken, { cause: e });
  }
  const solid = withFile(bytes, (path) => {
    const raw = new oc.TopoDS_Shape(), range = new oc.Message_ProgressRange();
    try {
      if (!oc.BinTools.Read(raw, path, range) || raw.IsNull() || raw.ShapeType() !== oc.TopAbs_ShapeEnum.TopAbs_SOLID) throw new Error(broken);
      return cast(raw) as Shape3D;
    } finally {
      raw.delete();
      range.delete();
    }
  });
  return n.scale === 1 ? solid : (solid.scale(n.scale) as Shape3D);
}

function volumeOf(s: Shape3D): number {
  const v = measureShapeVolumeProperties(s);
  try {
    return v.volume;
  } finally {
    v.delete();
  }
}

function isSound(shape: TopoShape): boolean {
  const c = new (getOC().BRepCheck_Analyzer)(shape, true, false, false);
  try {
    return c.IsValid();
  } finally {
    c.delete();
  }
}

/** Name each solid by the entity in the file it was made from; '' where the file has no name for it. */
function namesOf(reader: InstanceType<ReturnType<typeof getOC>['STEPControl_Reader']>, solids: readonly Shape3D[], names: Map<number, string>): string[] {
  const said = [...new Set(names.values())];
  if (said.length === 0) return solids.map(() => '');
  if (solids.length === 1 && said.length === 1) return said;
  const model = reader.StepModel(), made: { name: string; shape: TopoShape }[] = [];
  const oc = getOC(), range = new oc.Message_ProgressRange();
  try {
    for (let i = 1, n = model.NbEntities(), left = names.size; i <= n && left > 0; i++) {
      const entity = model.Value(i);
      try {
        const name = names.get(model.IdentLabel(entity));
        if (!name) continue;
        left--;
        // Already read with the whole file: this only hands out the same solid, without its place.
        const before = reader.NbShapes();
        if (reader.TransferEntity(entity, range) && reader.NbShapes() > before) made.push({ name, shape: reader.Shape(reader.NbShapes()) });
      } finally {
        entity.delete();
      }
    }
    // The same solid can be placed many times (screws), and the order is mostly that of the file.
    let from = 0;
    return solids.map((s) => {
      for (let k = 0; k < made.length; k++) {
        const at = (from + k) % made.length;
        if (made[at]!.shape.IsPartner(s.wrapped)) {
          from = at + 1;
          return made[at]!.name;
        }
      }
      return '';
    });
  } finally {
    for (const m of made) m.shape.delete();
    range.delete();
    model.delete();
  }
}

/** What the text says, after a look at whether it is a STEP file at all (the kernel finds out whether it is whole). The text itself can go before the shapes are read. */
function textOf(bytes: Uint8Array): StepText {
  const source = new TextDecoder().decode(bytes);
  if (!source.trim()) throw new StepError('This file is empty.');
  // Comments may stand before the first word. They are taken out first: one pattern for both takes forever on a file full of comments.
  if (!/^\s*ISO-10303-21\s*;/.test(source.slice(0, 20000).replace(/^\uFEFF/, '').replace(/\/\*[\s\S]*?\*\//g, ''))) throw new StepError('This is not a STEP file, or it is damaged.');
  return readStepText(source);
}

/** Read a STEP file into parts: placed on the plate as a whole, in the middle, each with its origin in the middle of its base. */
export async function readStep(bytes: Uint8Array, fileName: string): Promise<StepFile> {
  if (bytes.length > STEP_LIMITS.bytes) throw new StepError(`This file is ${Math.round(bytes.length / 1e6)} MB. STEP files up to ${STEP_LIMITS.bytes / 1e6} MB can be opened.`);
  const { unit, names, elsewhere } = textOf(bytes);
  const oc = getOC();
  const reader = new oc.STEPControl_Reader(), range = new oc.Message_ProgressRange();
  const solids: Shape3D[] = [];
  let whole: TopoShape | null = null;
  try {
    const done = withFile(bytes, (path) => reader.ReadFile(path)) === oc.IFSelect_ReturnStatus.IFSelect_RetDone;
    if (!done) throw new StepError(STEP_DAMAGED);
    if (elsewhere) throw new StepError('This file only points to other files that hold the shapes. Save it again as one STEP file and open that.');
    reader.TransferRoots(range);
    whole = reader.OneShape();
    let loose = 0;
    if (!whole.IsNull()) {
      for (const s of explore(whole, 'solid')) {
        if (solids.length >= STEP_LIMITS.parts) throw new StepError(`This file has more than ${STEP_LIMITS.parts} parts. Save fewer parts in one file.`);
        const solid = cast(s) as Shape3D;
        if (volumeOf(solid) > 1e-9) solids.push(solid);
        else {
          solid.delete();
          loose++;
        }
      }
      for (const _face of explore(whole, 'face', 'solid')) loose++;
    }
    if (!solids.length) throw new StepError(loose ? 'This file has only surfaces, not a solid part. In the program it came from, close the shape or make it solid, then save it again.' : 'There is no 3D shape in this file.');

    const labels = namesOf(reader, solids, names);
    const boxes = solids.map((s) => exactBounds(s.wrapped));
    const min = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k]!))), max = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k]!)));
    const origin = [(min[0]! + max[0]!) / 2, (min[1]! + max[1]!) / 2, min[2]!];
    const file = fileName.slice(-260), base = fileName.replace(/\.[^.]*$/, '').trim() || 'Part';
    const parts: ImportedPart[] = [];
    let faces = 0, faulty = 0;
    for (const [i, box] of boxes.entries()) {
      faces += countFaces(solids[i]!.wrapped);
      if (!isSound(solids[i]!.wrapped)) faulty++;
      const at = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.min[2]] as const;
      solids[i] = solids[i]!.translate([-at[0], -at[1], -at[2]]) as Shape3D;
      parts.push({
        name: labels[i] || (solids.length === 1 ? base : `${base.slice(0, 100)} part ${i + 1}`),
        shape: await packSolid(solids[i]!), source: { fileName: file, unit },
        position: [at[0] - origin[0]!, at[1] - origin[1]!, at[2] - origin[2]!],
      });
    }
    return { parts, unit, sizeMm: [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!], faces, loose, faulty };
  } catch (e) {
    if (isWasmFault(e)) throw new StepError(TOO_LARGE, { cause: e });
    throw e instanceof StepError ? e : new StepError(STEP_DAMAGED, { cause: e });
  } finally {
    for (const s of solids) s.delete();
    whole?.delete();
    range.delete();
    reader.delete();
  }
}
