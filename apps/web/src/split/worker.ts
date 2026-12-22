import { coloursOf, bitmapOf, decode } from '../state/modelColours';
/**
 * Everything heavy about one opened model: reading the file, its colours, the check, the cuts and the saved files. One worker
 * holds one model; closing the model ends the worker, which also gives its memory back and makes late answers impossible.
 */
import * as Comlink from 'comlink';
import { zipSync } from 'fflate';
import { splitterDefaults } from '@charm-studio/defaults';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { readModel, safeFileName, writeBinaryStl, type ModelFile } from '@charm-studio/io';
import type { PegWorkerApi } from './pegs.worker';
import type { DivideSizes, DrawnArea } from './recipe';
import { type CleanSplit, painted, dividePart, enhance, growsInto, sealed, cleanSplit, engineBytes, colourGroups, type GroupNotes, cutColours, jointPicks, checkMesh, choiceShape, coloursOfPart, connect, Cutter, cutObject, findScars, findSpots, flatBase, guessBase, inRegion, joinsOf, likeOf, loadEngine, makeRoom, outlines, packChoice, paletteOf, partPicture, pegsToPrint, pegTestPiece, place, bestWayUp, suggestCut, withoutSpecks, type PlateBox, type SplitIdea, laid, layDown, type WayUp, rayHit, findRough, loopArea, placesAround, smoothArea, smoothSpots, spotAround, type SmoothSpot, triangleArea, regionsAt, regionTree, repairPart, tidyChoice, unpackChoice, volume, wayOut, type BaseHeights, type ConnectorKind, type Deeper, type NoConnector, type Engine, type MeshIssueKind, type Look, type ObjectStage, type PartPicture, type PegJoint, type Plane, type RegionTree, type Spot, spotOf, type TriMesh, type Vec3 } from '@charm-studio/mesh';

export interface Opened {
  triangles: number;
  coloured: boolean;
  /** The picture on its surface, when the whole model has one. Otherwise parts come with a colour for each point. */
  picture: ImageBitmap | null;
  /** The file has a picture for its surface that this browser cannot read, or that lies in another file. */
  pictureMissing: boolean;
  /** Its colours are in another file beside it. */
  coloursElsewhere: boolean;
  /** Size in the file's own units, as it lies there. */
  size: Vec3;
  up: 'y' | 'z';
  unitMm: number;
}
/** A part as it is printed: its filament, and those of its triangles where they differ (0 for its own). Both count from 1. */
export interface PaintedPart { name: string; filament: number; paint?: Uint8Array; positions: Float32Array; indices: Uint32Array }
export interface PartData { key: string; volumeMm3: number; min: Vec3; max: Vec3; picture: PartPicture }
export interface PlaceData extends Spot { id: number; positions: Float32Array; indices: Uint32Array }
/** `shown`: how many points of each fault can be shown on the model (at most 200). */
export interface Health { ready: boolean; bodies: number; issues: { kind: MeshIssueKind; count: number; shown: number }[] }
/** The places to cut, and how many places there were to choose from (0: not known). */
export interface Choice { at: Spot[]; of: number }
export interface CutData {
  /** Null when the exact cut has other places than the ones chosen from: then `places` has the exact ones, and nothing was cut. */
  parts: (PartData & { side: -1 | 0 | 1 })[] | null;
  places: PlaceData[];
  /** The exact places that were cut, null for all. */
  at: Spot[] | null;
  /** How far the cut moved so that it leaves no film, mm. */
  movedMm: number;
}
/** One thing that was clicked: the triangle, and how far the choice has grown from it, as a step from small to large. */
export interface Pick { triangle: number; step: number }
export interface ChoiceData {
  groups?: ReturnType<typeof colourGroups>;
  /** Of a split by colour: patches that come off with the part around them, and patches too small to be a part. */
  notes?: GroupNotes;
  tint?: Float32Array;
  picks: (Pick & { steps: number; wideMm: number })[];
  positions: Float32Array;
  indices: Uint32Array;
  /** The line around it, as pairs of points. */
  edge: Float32Array;
}
/** `only`: a ray that just adds, or just takes away; else a click does what fits. */
export type ChoiceChange = { ray: { from: Vec3; way: Vec3 }; only?: 'add' | 'drop' } /** An object is named by the triangle that was clicked. */
  | { grow: number; by: number } | { drop: number };
/** Filling and connecting after a split, as asked for (`cleanSplit`). */
export interface CleanAsk { fill: boolean; kind: ConnectorKind; gapMm: number; /** Which cleanup (`CLEANUP`): the one kept with the split. */ cleanup: number; /** A flat seat this thick for objects that lie in the surface; missing: none. */ seatMm?: number }
/** What filling and connecting did to one part. `supportMm3`: what it needs standing on its connector, or lying on its flat seat, an estimate; null without either. */
export interface PartClean { filled: boolean; connectors: { kind: 'plug' | 'bars' | 'peg'; areaMm2: number; depthMm: number; holeMm: number; share: number }[]; why: NoConnector | null; supportMm3: number | null; /** What points down when it stands on its connector, as `supportMm3` was estimated. */ down?: Vec3 | null; /** It got a flat seat to lie on. */ seat?: boolean }
export interface ObjectCutData {
  /** `out`: the way an object comes out, null when that is not clear. The rest is what was left. `clean`: only when it was asked for. */
  parts: (PartData & { chosen: boolean; out: Vec3 | null; clean?: PartClean })[];
  /** Something of the rest lies in front of what was chosen. Only known of a deeper cut. */
  blocked: boolean;
  /** Of filling and connecting: objects left as they were cut, as they lie in the surface; why nothing could be changed, in words. */
  unfilled?: number;
  /** How many of the objects that `unfilled` counts got a flat seat. */
  seated?: number;
  failed?: string | null;
  /** Of filling and connecting: a check newer than cleanup 1 held something back (`CleanSplit.safer`). */
  safer?: boolean;
  /** Of a split by colour: the colours that could not be cut out and stay with the rest, by their place in what was asked, and why. */
  /** Colours that could not be cut out: their place in the list asked for, why, and their colour as painted. */
  skipped?: { index: number; why: string }[];
}
/** `room`: the other parts that were changed, by the name they had. */
export interface RepairData { part: PartData; addedMm3: number; room: { from: string; part: PartData; removedMm3: number }[] }
/** One colour of the model. `share`: of its whole surface, `parts`: of the surface of each part. */
export interface Ink { hex: string; share: number; parts: Record<string, number> }
export interface BaseData { part: PartData; addedMm3: number; removedMm3: number }
/** `parts` are those with holes, `shapes` the pegs in the order of the joints, where they sit. `roomsMm3`: how much of each part is hollow. */
export interface PegData { parts: PartData[]; joints: PegJoint[]; shapes: TriMesh[]; roomsMm3: (number | null)[] }
type Mesh = TriMesh & { source: Int32Array };

let engine: Promise<Engine> | null = null;
/** The parts with holes for pegs and rooms inside, and the pegs, as long as they belong to the parts in view. */
let pegged: { parts: Map<string, Mesh>; joints: PegJoint[] } | null = null;
let pegging: { end(): void } | null = null;
function dropPegs(): void {
  pegging?.end();
  pegging = pegged = null;
}
let file: ModelFile | null = null;
let look: Look | undefined;
let missing = false;
/** The one picture of the model as it came, until its colours are asked for. */
let onlyPicture: { bytes: Uint8Array; mime: string } | null = null;
/** Red, green and blue of every triangle of the file. */
let triangleColours: Promise<Uint8Array | null> | null = null;
/** The file's triangles at their place in mm: what colours are looked up in. */
let placed: TriMesh | null = null;
const parts = new Map<string, Mesh>();

const ready = (): Promise<Engine> => (engine ??= loadEngine(wasmUrl));

/** What helps when a split is too large: a straight cut, which is never refused, or a model with fewer triangles (not a smaller size). */
const SMALLER = 'Try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail.';
/** The library is full: only ending its worker gives the memory back, and closing the model does that. */
export const FULL = 'The Splitter has used all the memory the browser gives it. Save your work, then close the model and open it again.';
export type HeavyStep = keyof typeof splitterDefaults.memory.bytesPerTriangle | 'enhance';
/**
 * Refuses a step before it starts, in words, when the cutting library would need more memory than is safe in a browser: the page would
 * close, or the library fail half way (CX-35g). `heldBytes`: what the library holds now; `triangles`: of the part. No solid lives from
 * one step to the next, so a step reuses what the library holds and makes it larger only by what it needs beyond that (a split by
 * colour done again, or a split at the joints after it, left the library as large as it was: worker.memory.test.ts). Enhance is
 * refused only when the library is already full: it needs next to nothing of it.
 */
export function roomFor(heldBytes: number, triangles: number, step: HeavyStep): void {
  const { mostBytes, bytesPerTriangle } = splitterDefaults.memory;
  if (heldBytes > mostBytes) throw new Error(FULL);
  if (step === 'enhance' || bytesPerTriangle[step] * triangles <= mostBytes) return;
  throw new Error(`${step === 'colour' ? 'This model is too large to split by colour' : step === 'divide' ? 'This part is too large to divide' : 'This part is too large to split off this way'} in the browser. ${SMALLER}`);
}

const part = (key: string): Mesh => {
  const m = parts.get(key);
  if (!m) throw new Error('This part is no longer there.');
  return m;
};

/** The part being looked at, kept ready: moving the cut then only costs the cut. */
let cutter: { mesh: Mesh; tool: Cutter } | null = null;
function dropCutter(): void {
  cutter?.tool.dispose();
  cutter = null;
}
async function cutterOf(key: string): Promise<Cutter> {
  const engine = await ready(), mesh = part(key);
  if (cutter?.mesh === mesh) return cutter.tool;
  dropCutter();
  const tool = new Cutter(engine, mesh);
  cutter = { mesh, tool };
  return tool;
}

/** The objects on the part being looked at. Worked out once, the first time one is asked for. */
/** The colour of each triangle of a part, from the file: two corners of the same paint win at a hard edge. */
function localColours(mesh: Mesh, rgb: Uint8Array): Uint8Array {
  const local = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((s, t) => {
    const from = Math.max(s, likeOf(s));
    if (from < 0) return;
    local.set(rgb.subarray(3 * from, 3 * from + 3), 3 * t);
    // Two vertices of the same paint win. Averaging across a hard
    // boundary invents a thin stripe of an entirely new colour.
    if (look && 'colours' in look) {
      const { colours } = look, { indices } = file!;
      for (let j = 0; j < 3; j++) {
        const a = 3 * indices[3 * from + j]!, b = 3 * indices[3 * from + (j + 1) % 3]!;
        if (colours[a] === colours[b] && colours[a + 1] === colours[b + 1] && colours[a + 2] === colours[b + 2]) {
          local.set(colours.subarray(a, a + 3), 3 * t);
          break;
        }
      }
    }
  });
  return local;
}
/** Where the check found each kind of fault, as it was opened. */
let found = new Map<MeshIssueKind, Vec3[]>();
interface Objects { mesh: Mesh; tree: RegionTree; /** Regions with their edge made smooth, as they were asked for. */ tidy: Map<number, Uint8Array> }
let objects: Objects | null = null;
async function objectsOf(key: string): Promise<Objects> {
  const mesh = part(key);
  if (objects?.mesh === mesh) return objects;
  objects = null;
  const colours = await (triangleColours ??= coloursByTriangle()), cut = mesh.source.includes(-1);
  let own: Uint8Array | undefined;
  if (colours || cut) {
    own = new Uint8Array(3 * mesh.source.length).fill(204);
    // Faces made by a cut get a colour that nothing else has, so that they are a thing of their own.
    mesh.source.forEach((s, t) => own!.set(s === -1 ? [255, 0, 255] : colours ? colours.subarray(3 * Math.max(s, likeOf(s)), 3 * Math.max(s, likeOf(s)) + 3) : [204, 204, 204], 3 * t));
  }
  return (objects = { mesh, tree: regionTree(mesh, own), tidy: new Map() });
}
async function coloursByTriangle(): Promise<Uint8Array | null> {
  const { indices } = file!, n = indices.length / 3, out = new Uint8Array(3 * n);
  if (!look) return null;
  if ('colours' in look) {
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) out[3 * t + k] = Math.round((look.colours[3 * indices[3 * t]! + k]! + look.colours[3 * indices[3 * t + 1]! + k]! + look.colours[3 * indices[3 * t + 2]! + k]!) / 3);
    return out;
  }
  const image = onlyPicture && (await decode(onlyPicture.bytes, onlyPicture.mime)), { uv } = look;
  onlyPicture = null;
  if (!image) return null;
  const { width: w, height: h, data } = image;
  // The middle, and halfway from there to each corner.
  const at = [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]] as const;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [2 * indices[3 * t]!, 2 * indices[3 * t + 1]!, 2 * indices[3 * t + 2]!] as const, sum = [0, 0, 0];
    for (const [i, j, k] of at) {
      const u = i * uv[a]! + j * uv[b]! + k * uv[c]!, v = i * uv[a + 1]! + j * uv[b + 1]! + k * uv[c + 1]!;
      const px = 4 * (Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * w + Math.min(w - 1, Math.floor((u - Math.floor(u)) * w)));
      for (let q = 0; q < 3; q++) sum[q]! += data[px + q]! / 4;
    }
    out.set(sum, 3 * t);
  }
  return out;
}
/** The triangles that some picks stand for. Through the text that is kept, so that what is shown is what is cut, now and later. */
function chosenBy({ mesh, tree, tidy }: Objects, picks: readonly Pick[]): { text: string; on: Uint8Array } {
  const both = new Uint8Array(mesh.source.length), add = (to: Uint8Array, from: Uint8Array): void => from.forEach((v, t) => { if (v) to[t] = 1; });
  for (const p of picks) add(both, inRegion(tree, regionOf(tree, p)));
  // Each on its own too: beside a head of hair, an eye would be taken for a speck.
  const all = picks.length > 1 ? tidyChoice(tree, both) : both;
  for (const p of picks) {
    const r = regionOf(tree, p), own = tidy.get(r) ?? tidyChoice(tree, inRegion(tree, r));
    tidy.set(r, own);
    if (picks.length === 1) all.set(own);
    else add(all, own);
  }
  const text = packChoice(mesh, all);
  return { text, on: unpackChoice(mesh, text, tree.neighbours) };
}
const regionOf = (tree: RegionTree, { triangle, step }: Pick): number => regionsAt(tree, triangle).regions[step]!;
function widthOf({ positions: p, indices: x }: Mesh, on: Uint8Array): number {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  on.forEach((yes, t) => {
    if (yes) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
      const v = p[3 * x[3 * t + c]! + k]!;
      min[k] = Math.min(min[k]!, v);
      max[k] = Math.max(max[k]!, v);
    }
  });
  return Math.max(...max.map((v, k) => v - min[k]!));
}

/** A part put on the plate: turned by the rows of `turn`, then moved. */
export type Lay = ReturnType<typeof layDown>;
export interface PartWay { now: WayUp; best: WayUp; stands: Lay; turned: Lay }
/** Worked out once for each shape. */
const waysOf = new WeakMap<TriMesh, PartWay>();
const placeOf = (p: { id: number; areaMm2: number; centre: Vec3; face: TriMesh }): PlaceData => ({ id: p.id, ...spotOf(p), positions: p.face.positions, indices: p.face.indices });
function bounds(p: Float32Array): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    if (p[i]! < min[k]!) min[k] = p[i]!;
    if (p[i]! > max[k]!) max[k] = p[i]!;
  }
  return { min, max };
}

function dataOf(key: string, m = part(key)): PartData {
  return { key, volumeMm3: volume(m), ...bounds(m.positions), picture: partPicture(m, placed!, look) };
}
const buffersOf = ({ picture: p }: PartData): Transferable[] => [p.positions, p.normals, p.indices, p.cut.positions, p.cut.indices, ...(p.colours ? [p.colours] : []), ...(p.uv ? [p.uv] : [])].map((a) => a.buffer as ArrayBuffer);

/** Most files have one picture for everything: then the graphics card can show it as it is, sharper than a colour for each point. */
async function onePicture(m: ModelFile): Promise<ImageBitmap | null> {
  const first = m.materials[0]?.picture, p = first === undefined ? undefined : m.pictures[first];
  if (!m.uv || m.colours || !p?.bytes.length || m.materials.some((x) => x.picture !== first || x.colour.some((c) => Math.abs(c - 1) > 0.01))) return null;
  try {
    const b = await bitmapOf(p.bytes, p.mime), shrink = 4096 / Math.max(b.width, b.height);
    if (shrink >= 1) return b;
    const resizeWidth = Math.max(1, Math.round(b.width * shrink)), resizeHeight = Math.max(1, Math.round(b.height * shrink));
    b.close();
    return await bitmapOf(p.bytes, p.mime, { resizeWidth, resizeHeight, resizeQuality: 'high' });
  } catch {
    return null;
  }
}

/** The parts of a split as they are handed on, with what filling and connecting did to each (`c`, when it was asked for). */
function handOn(key: string, list: readonly { mesh: Mesh; chosen: boolean }[], c: CleanSplit | null): ObjectCutData['parts'] {
  return list.map((p, i) => {
    const name = `${key}.${i + 1}`, done = c?.parts[i];
    parts.set(name, p.mesh);
    return {
      ...dataOf(name), chosen: p.chosen, out: wayOut(p.mesh),
      ...(done && { clean: { filled: done.filled, connectors: done.connectors.map(({ kind, areaMm2, depthMm, holeMm, share }) => ({ kind, areaMm2, depthMm, holeMm, share })), why: done.why, supportMm3: done.supportMm3, down: done.down, ...(done.seat && { seat: true }) } }),
    };
  });
}

/** The split of `cutOut`, once there is room for it. */
async function splitPart(engine: Engine, key: string, mesh: Mesh, object: string | string[], deeper: Deeper | null, limit: number | undefined, clean: CleanAsk | null, smoothSeam: boolean, onStage?: (stage: ObjectStage, attempt: number) => void): Promise<ObjectCutData> {
  const skipped: { index: number; why: string }[] = [];
  const cut = Array.isArray(object) ? { parts: cutColours(engine, mesh, object, onStage, skipped, smoothSeam), blocked: false } : cutObject(engine, mesh, unpackChoice(mesh, object), onStage, deeper);
  // From here the parts are what is kept and shown: each triangle counts as what it is shown as (after a smooth seam).
  const r = { ...cut, parts: cut.parts.map((p) => ({ ...p, mesh: painted(p.mesh) })) };
  if (limit && r.parts.length > limit) throw new Error('This would make too many parts. Take away an object or raise the part limit.');
  const { repair: { aroundMm }, pegs: { widthsMm, endGapMm }, wayUp: { overhangDeg } } = splitterDefaults;
  const c = clean && cleanSplit(engine, mesh, r.parts, { fill: clean.fill, kind: clean.kind, gapMm: clean.gapMm, cleanup: clean.cleanup, endGapMm, aroundMm, widthsMm, overhangDeg, ...splitterDefaults.clean.sizes, ...(clean.seatMm && { seat: true, seatMm: clean.seatMm }) }, await (triangleColours ??= coloursByTriangle()));
  const made = handOn(key, c?.parts ?? r.parts, c);
  // A colour that stays with the rest is named, in the page, by the colour the list showed for it: the numbers of the parts change.
  return Comlink.transfer({ parts: made, blocked: r.blocked, ...(c && { unfilled: c.unfilled, seated: c.seated, failed: c.failed, safer: c.safer }), ...(skipped.length && { skipped }) }, made.flatMap(buffersOf));
}

const api = {
  async open(name: string, data: ArrayBuffer): Promise<Opened> {
    const m = readModel(name, new Uint8Array(data));
    missing = false;
    const picture = await onePicture(m), colours = picture ? undefined : await coloursOf(m, () => { missing = true; });
    const one = picture && m.pictures[m.materials[0]!.picture!]!;
    onlyPicture = one && { bytes: one.bytes.slice(), mime: one.mime };
    triangleColours = objects = null;
    look = picture ? { uv: m.uv! } : colours && { colours };
    file = { ...m, pictures: [] };
    const { min, max } = bounds(m.positions);
    const opened: Opened = { triangles: m.indices.length / 3, coloured: m.coloured, picture, pictureMissing: missing, coloursElsewhere: !!m.coloursElsewhere, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], up: m.up, unitMm: m.unitMm };
    return Comlink.transfer(opened, picture ? [picture] : []);
  },

  /** Puts the whole model at its place and size. Parts made before are gone. */
  settle(scale: number, turns: number): PartData {
    if (!file) throw new Error('No model is open.');
    dropCutter();
    objects = null;
    parts.clear();
    placed = { positions: place(file.positions, { scale, turns }), indices: file.indices };
    parts.set('0', connect(placed));
    const d = dataOf('0');
    return Comlink.transfer(d, buffersOf(d));
  },

  async check(): Promise<Health> {
    const h = checkMesh(await ready(), part('0'));
    found = new Map(h.issues.map((i) => [i.kind, i.at]));
    return { ready: h.ready, bodies: h.shells, issues: h.issues.map(({ kind, count, at }) => ({ kind, count, shown: at.length })) };
  },
  /** Rough places of the model as it was opened, worst first, each as its triangles and as a place to show. */
  rough(): { places: PlaceData[]; triangles: number[][]; roughMm: number[] } {
    const mesh = part('0'), { positions: q, indices: x } = mesh, list = findRough(mesh);
    return {
      triangles: list.map((r) => r.triangles),
      roughMm: list.map((r) => r.roughMm),
      places: list.map((r, id) => {
        const positions = new Float32Array(9 * r.triangles.length);
        r.triangles.forEach((t, i) => { for (let c = 0; c < 3; c++) { const v = 3 * x[3 * t + c]!; positions.set(q.subarray(v, v + 3), 9 * i + 3 * c); } });
        return placeOf({ id, centre: r.centre, areaMm2: r.areaMm2, face: { positions, indices: Uint32Array.from({ length: 3 * r.triangles.length }, (_, i) => i) } });
      }),
    };
  },
  /** Where the check found one kind of fault on the model as it was opened: the surface around each point, near points as one place. */
  marks(kind: MeshIssueKind, aroundMm: number): PlaceData[] {
    const mesh = part('0'), { positions: q, indices: x } = mesh;
    return placesAround(mesh, found.get(kind) ?? [], aroundMm).map((triangles, id) => {
      const positions = new Float32Array(9 * triangles.length), centre: Vec3 = [0, 0, 0];
      triangles.forEach((t, i) => { for (let c = 0; c < 3; c++) { const v = 3 * x[3 * t + c]!; positions.set(q.subarray(v, v + 3), 9 * i + 3 * c); for (let k = 0; k < 3; k++) centre[k]! += q[v + k]! / (3 * triangles.length); } });
      return placeOf({ id, centre, areaMm2: triangles.reduce((n, t) => n + triangleArea(q, x, t), 0), face: { positions, indices: Uint32Array.from({ length: 3 * triangles.length }, (_, i) => i) } });
    });
  },

  /** The places the plane goes through, largest first: quick, to follow the slider. The cut looks for itself. */
  places(key: string, { normal, point }: Plane): PlaceData[] {
    return outlines(part(key), normal, normal[0] * point[0] + normal[1] * point[1] + normal[2] * point[2]).map((p, id) => placeOf({ ...p, id }));
  },

  /** Cuts one part. The new parts are called after it: 0.1, 0.2 and so on, largest first. */
  async cut(key: string, plane: Plane, choice: Choice | null): Promise<CutData> {
    const tool = await cutterOf(key), exact = tool.places(plane);
    const spots = exact.map(spotOf), chosen = choice && (choice.of && choice.of !== exact.length ? null : findSpots(choice.at, spots));
    if (choice && !chosen) return { parts: null, places: exact.map(placeOf), at: null, movedMm: 0 };
    const r = tool.cut(plane, chosen ?? undefined);
    dropCutter();
    const made = r.parts.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.mesh as Mesh);
      return { ...dataOf(name), side: p.side };
    });
    return Comlink.transfer({ parts: made, places: [], at: chosen && chosen.map((id) => spots[id]!), movedMm: r.planeMovedMm }, made.flatMap(buffersOf));
  },

  /** Finds the objects on a part, so that the first click is answered at once. */
  async prepare(key: string): Promise<void> {
    await objectsOf(key);
  },

  async byColour(key: string, limit: number): Promise<ChoiceData> {
    const mesh = part(key), rgb = await (triangleColours ??= coloursByTriangle());
    if (!rgb) throw new Error('This model has no colours. Try splitting at joints.');
    const local = localColours(mesh, rgb);
    const { project, filaments } = splitterDefaults;
    const notes: GroupNotes = { nested: 0, merged: 0, whole: 0 }, groups = colourGroups(mesh, local, Math.min(limit, filaments.most), project.leastPatchMm2, project.nozzleMm, splitterDefaults.clean.part, notes);
    if (groups.length < 2) throw new Error('Only one colour covers enough of this part. Try splitting at joints.');
    const positions = new Float32Array(mesh.indices.length * 3), tint = new Float32Array(positions.length);
    const indices = mesh.indices.map((v, i) => {
      positions.set(mesh.positions.subarray(3 * v, 3 * v + 3), 3 * i);
      return i;
    });
    for (const group of groups) {
      const linear = group.rgb.map((v) => (v / 255) ** 2.2);
      unpackChoice(mesh, group.object).forEach((yes, t) => {
        if (yes) for (let i = 0; i < 3; i++) tint.set(linear, 9 * t + 3 * i);
      });
    }
    return Comlink.transfer({ groups, notes, tint, positions, indices, edge: new Float32Array(), picks: [] }, [positions.buffer, indices.buffer, tint.buffer]);
  },

  /** Colour parts joined as one part (the owner's review of a split by colour): one mask with the triangles of all of them. */
  joinMasks(key: string, masks: string[]): string {
    const mesh = part(key), all = new Uint8Array(mesh.source.length);
    for (const m of masks) unpackChoice(mesh, m).forEach((yes, t) => { if (yes) all[t] = 1; });
    return packChoice(mesh, all);
  },

  /** Changes what is chosen on a part. A click on something chosen takes it away again. */
  async choose(key: string, before: Pick[], change: ChoiceChange | { joints: number }): Promise<ChoiceData> {
    const known = await objectsOf(key), { mesh, tree } = known;
    let picks = before.map(({ triangle, step }) => ({ triangle, step }));
    if ('joints' in change) {
      picks = jointPicks(mesh, tree, change.joints);
      if (!picks.length) throw new Error('No narrow joints stood out. Click an object to choose it yourself.');
    } else if ('drop' in change) picks = picks.filter((p) => p.triangle !== change.drop);
    else if ('grow' in change) {
      const p = picks.find((q) => q.triangle === change.grow);
      if (p) p.step = Math.max(0, Math.min(regionsAt(tree, p.triangle).regions.length - 1, p.step + change.by));
    } else {
      const triangle = rayHit(mesh, change.ray.from, change.ray.way);
      if (triangle >= 0 && mesh.source[triangle] === -1) throw new Error('That is a face made by a cut. Click on the surface of the model itself.');
      if (triangle >= 0 && picks.length && chosenBy(known, picks).on[triangle]) {
        const own = picks.filter((p) => inRegion(tree, regionOf(tree, p))[triangle]);
        // A spot that only came along, such as a shine, stands for the thing clicked last.
        if (change.only !== 'add') picks = picks.filter((p) => (own.length ? !own.includes(p) : p !== picks.at(-1)));
      } else if (triangle >= 0 && change.only !== 'drop') {
        const p = { triangle, step: regionsAt(tree, triangle).best }, on = inRegion(tree, regionOf(tree, p));
        // What lies within the new thing is part of it.
        picks = [...picks.filter((q) => !inRegion(tree, regionOf(tree, q)).every((v, t) => !v || on[t])), p];
      }
    }
    const { on } = chosenBy(known, picks);
    if (picks.length && !on.includes(1)) throw new Error('That is too small to be split off. Choose something larger.');
    if (picks.length && !mesh.source.some((s, t) => s >= 0 && on[t])) throw new Error('That surface was made new by a repair and is no object of its own. Click beside it.');
    const shape = choiceShape(mesh, tree.neighbours, on);
    const list = picks.map((p) => ({ ...p, steps: regionsAt(tree, p.triangle).regions.length, wideMm: widthOf(mesh, inRegion(tree, regionOf(tree, p))) }));
    return Comlink.transfer({ picks: list, ...shape }, [shape.positions.buffer as ArrayBuffer, shape.indices.buffer as ArrayBuffer, shape.edge.buffer as ArrayBuffer]);
  },

  /** How wide the thing around a triangle is at each of its steps, from small to large, mm. */
  async widths(key: string, triangle: number): Promise<number[]> {
    const { mesh, tree } = await objectsOf(key);
    return regionsAt(tree, triangle).regions.map((_, step) => widthOf(mesh, inRegion(tree, regionOf(tree, { triangle, step }))));
  },

  /** What is chosen, as the text that is kept with the model. */
  async choiceText(key: string, picks: Pick[]): Promise<string> {
    return chosenBy(await objectsOf(key), picks).text;
  },

  /** Splits off what was chosen along its own edge. The new parts are called like those of a straight cut: what was chosen first. */
  /** `clean`: after the split, fill what was hidden and give each object a connector; null for the parts as they were cut. */
  /** `smoothSeam`: of a split by colour, the seams follow a smooth line through each painted edge, as kept with the step. */
  async cutOut(key: string, object: string | string[], deeper: Deeper | null, limit: number | undefined, clean: CleanAsk | null, smoothSeam: boolean, onStage?: (stage: ObjectStage, attempt: number) => void): Promise<ObjectCutData> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    roomFor(engineBytes(engine), mesh.indices.length / 3, Array.isArray(object) ? 'colour' : 'object');
    return splitPart(engine, key, mesh, object, deeper, limit, clean, smoothSeam, onStage);
  },

  /**
   * One part in two pieces along a line drawn across it (CX-36): the cut goes straight in along `along`, the way it was looked at. The
   * smaller piece is the one chosen and gets the connectors across the new face. Called like the parts of a split.
   */
  /** `sizes`: those of a saved step, so it is made again the same; without them the ones of now, given back with the parts. */
  async divide(key: string, line: Vec3[], along: Vec3, kind: ConnectorKind, gapMm: number, sizes?: DivideSizes): Promise<ObjectCutData & { sizes: DivideSizes }> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    roomFor(engineBytes(engine), mesh.indices.length / 3, 'divide');
    const { repair: { aroundMm }, pegs: { widthsMm, endGapMm }, wayUp: { overhangDeg } } = splitterDefaults;
    const used: DivideSizes = sizes ?? { endGapMm, aroundMm, widthsMm: [...widthsMm], overhangDeg, ...splitterDefaults.clean.sizes, insetsMm: [...splitterDefaults.clean.sizes.insetsMm] };
    // The kind and the room around it as chosen, whatever else the sizes say.
    const c = dividePart(engine, mesh, line, along, { fill: false, ...used, kind, gapMm });
    if (c.parts.some((p) => !checkMesh(engine, p.mesh).ready)) throw new Error('Divided there, a piece would not be a closed solid, so nothing was cut. Draw the line a little elsewhere.');
    const made = handOn(key, c.parts, c);
    return Comlink.transfer({ parts: made, blocked: false, unfilled: c.unfilled, failed: c.failed, sizes: used }, made.flatMap(buffersOf));
  },

  /** Enhance (CX-36): finer triangles and a smooth surface, sharp edges and colours kept. Called like the first part of a cut. */
  /** `others`: the other parts, which it may not grow into. */
  async enhance(key: string, sizes: { creaseDeg: number; smoothDeg: number; maxLevels: number; fits: number; levels?: number }, others: string[]): Promise<{ part: PartData; before: number; after: number; levels: number }> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    roomFor(engineBytes(engine), mesh.indices.length / 3, 'enhance');
    const r = enhance(mesh, { ...sizes, maxTriangles: splitterDefaults.enhance.maxTriangles });
    if (!r.mesh && r.reason === 'unsafe') throw new Error('This part could not be enhanced without its surface folding or passing through itself, so nothing was changed. It may already be smooth enough, or have very thin places.');
    if (!r.mesh) throw new Error(`Enhancing would give this part ${r.after.toLocaleString('en')} triangles, more than the ${splitterDefaults.enhance.maxTriangles.toLocaleString('en')} it may have. Cut it into smaller parts first, then enhance each.`);
    // Sound means no fault that the part did not have before, not only that it can be cut.
    const was = new Set(checkMesh(engine, mesh).issues.map((i) => i.kind)), health = checkMesh(engine, r.mesh);
    // A file keeps only where each corner is: two points at one place become one. The part must stay closed when saved, as it was.
    if (!health.ready || health.issues.some((i) => !was.has(i.kind)) || (sealed(mesh) && !sealed(r.mesh))) throw new Error('Enhancing did not give a sound part, so nothing was changed.');
    if (others.length && growsInto(engine, mesh, r.mesh, others.map(part))) throw new Error('Enhanced, this part would grow into a part next to it, so nothing was changed. Enhance the model before cutting it, or this part alone after splitting it off.');
    parts.set(`${key}.1`, r.mesh as Mesh);
    const d = dataOf(`${key}.1`);
    return Comlink.transfer({ part: d, before: r.before, after: r.after, levels: r.levels }, buffersOf(d));
  },

  /** The few colours of the model, and how much of each part has them. Null when the file has no colours. */
  async inks(keys: string[], most: number): Promise<Ink[] | null> {
    const rgb = await (triangleColours ??= coloursByTriangle());
    if (!rgb || !placed) return null;
    const p = paletteOf(placed, rgb, most), of = keys.map((k) => { const m = part(k); return coloursOfPart(m, (t) => Math.max(m.source[t]!, likeOf(m.source[t]!)), p); });
    return p.colours.map((c, i) => ({ hex: `#${c.rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`, share: c.share, parts: Object.fromEntries(keys.map((k, j) => [k, of[j]![i]!])) }));
  },

  /** Which parts were joined, and where. */
  links(keys: string[]): { between: [string, string]; at: Vec3 }[] {
    return joinsOf(keys.map(part)).map((j) => ({ between: j.parts.map((i) => keys[i]!) as [string, string], at: j.centre }));
  },

  /** Where a flat base probably goes: above the feet, at the edge of the dress. */
  baseOf(key: string): BaseHeights {
    return guessBase(part(key));
  },

  /** Gives a part a flat, solid base. It is called like the first part of a cut. */
  async base(key: string, heights: BaseHeights): Promise<BaseData> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    const r = flatBase(engine, mesh, heights), name = `${key}.1`;
    parts.set(name, r.mesh);
    const d = dataOf(name);
    return Comlink.transfer({ part: d, addedMm3: r.addedMm3, removedMm3: r.removedMm3 }, buffersOf(d));
  },

  /** Where something was cut off a part, the largest place first. `floors`: the part stands on them. `kept`: those and what rises from them. */
  scars(key: string): { places: PlaceData[]; floors: number[]; kept: number[] } {
    const list = findScars(part(key));
    return { places: list.map((s, id) => placeOf({ ...s, id })), floors: list.flatMap((s, id) => (s.floor ? [id] : [])), kept: list.flatMap((s, id) => (s.base ? [id] : [])) };
  },

  /** The spots to be made smooth, as they lie on the part, with one more where a ray meets it. */
  spots(key: string, before: SmoothSpot[], click: { from: Vec3; way: Vec3; radiusMm: number } | null): { spots: SmoothSpot[]; places: PlaceData[] } {
    const mesh = part(key), spots = before.map(({ triangle, radiusMm }) => ({ triangle, radiusMm }));
    if (click) {
      const triangle = rayHit(mesh, click.from, click.way);
      if (triangle >= 0 && mesh.source[triangle] === -1) throw new Error('That is a face made by a cut. Click on the surface of the model itself.');
      if (triangle >= 0) spots.push({ triangle, radiusMm: click.radiusMm });
    }
    return { spots, places: spots.map((s, id) => {
      const { centre, triangles } = spotAround(mesh, s), positions = new Float32Array(9 * triangles.length);
      triangles.forEach((t, i) => { for (let c = 0; c < 3; c++) positions.set(mesh.positions.subarray(3 * mesh.indices[3 * t + c]!, 3 * mesh.indices[3 * t + c]! + 3), 9 * i + 3 * c); });
      return placeOf({ id, centre, areaMm2: triangles.reduce((n, t) => n + triangleArea(mesh.positions, mesh.indices, t), 0), face: { positions, indices: Uint32Array.from({ length: 3 * triangles.length }, (_, i) => i) } });
    }) };
  },
  /** What a loop drawn on a part goes around, as one place. */
  area(key: string, { eye, ways }: DrawnArea): { places: PlaceData[] } {
    // The same choice as the smoothing makes, on the finer surface: what is shown is what is made smooth.
    const shown = loopArea(part(key), { eye, ways });
    if (!shown) throw new Error('The loop goes around nothing of the model. Draw it around a place on the surface.');
    return { places: [placeOf({ id: 0, centre: shown.centre, areaMm2: shown.areaMm2, face: { positions: shown.positions, indices: shown.indices } })] };
  },
  /** Makes spots of a part smooth, or the place a loop was drawn around. It is called like the first part of a cut. */
  async smooth(key: string, spots: SmoothSpot[], keepColours: boolean, area?: DrawnArea, triangles?: number[]): Promise<{ part: PartData; addedMm3: number }> {
    const engine = await ready(), mesh = part(key), colours = await (triangleColours ??= coloursByTriangle());
    dropCutter(); // its memory is needed
    // A saved step that names triangles the part does not have was saved for another part: nothing is changed.
    if (triangles?.some((t) => t >= mesh.source.length)) throw new Error('This step does not fit the part any more, so nothing was made smooth.');
    const chosen = triangles && new Uint8Array(mesh.source.length);
    for (const t of triangles ?? []) chosen![t] = 1;
    // A drawn loop is given as it is: the surface is made finer first and chosen again under the loop, so it stays inside it.
    const r = chosen ? smoothArea(engine, mesh, { chosen, keepColours }, colours) : area ? smoothArea(engine, mesh, { loop: area, keepColours }, colours) : smoothSpots(engine, mesh, { spots, keepColours }, colours);
    parts.set(`${key}.1`, r.mesh);
    const d = dataOf(`${key}.1`);
    return Comlink.transfer({ part: d, addedMm3: r.addedMm3 }, buffersOf(d));
  },

  /** Makes a part whole where something was cut off it. `others`: the parts that make room for it. All are called like the first part of a cut. */
  async repair(key: string, places: number[], aroundMm: number, others: string[]): Promise<RepairData> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    const r = repairPart(engine, mesh, { aroundMm, places }, await (triangleColours ??= coloursByTriangle()));
    // All of it is worked out before any part is changed.
    const room = others.flatMap((k) => {
      const made = makeRoom(engine, part(k), r.mesh);
      return made ? [{ from: k, ...made }] : [];
    });
    if (room.some((m) => m.lost > 0)) throw new Error('A whole piece of another part lies inside the new surface. Turn off “Make room in the other parts” to repair only this one.');
    if (room.some((m) => m.loose > 0)) throw new Error('Making room would cut another part into loose pieces. Turn off “Make room in the other parts” to repair only this one.');
    parts.set(`${key}.1`, r.mesh);
    for (const m of room) parts.set(`${m.from}.1`, m.mesh);
    const d = dataOf(`${key}.1`), changed = room.map((m) => ({ from: m.from, part: dataOf(`${m.from}.1`), removedMm3: m.removedMm3 }));
    return Comlink.transfer({ part: d, addedMm3: r.addedMm3, room: changed }, [...buffersOf(d), ...changed.flatMap((m) => buffersOf(m.part))]);
  },

  /** How many bytes the cutting library holds now: it never gets less while the worker lives. */
  async memory(): Promise<number> {
    return engineBytes(await ready());
  },

  forget(keys: string[]): void {
    for (const k of keys) parts.delete(k);
  },

  /** Finds and makes the pegs between parts (with a gap) and the rooms inside, beside this worker. Null when they were asked for again, or turned off, before they were ready. */
  async pegs(keys: string[], gapMm: number | null, hollow: ({ wallMm: number; solidMm: number } | null)[]): Promise<PegData | null> {
    dropPegs();
    const list = keys.map(part), worker = new Worker(new URL('./pegs.worker.ts', import.meta.url), { type: 'module', name: 'pegs' });
    let end!: () => void, fails!: (e: Error) => void;
    const stopped = new Promise<null>((resolve, reject) => {
      end = () => resolve(null);
      fails = reject;
    }), mine = (pegging = { end });
    worker.onerror = () => fails(new Error('The parts could not be finished, perhaps because that needs more memory than this browser gives.'));
    try {
      const r = await Promise.race([Comlink.wrap<PegWorkerApi>(worker)
        .make(list, gapMm === null ? null : { ...splitterDefaults.pegs, gapMm }, hollow.map((h) => h && { ...splitterDefaults.hollow, ...h })), stopped]);
      if (!r || pegging !== mine) return null;
      pegged = { parts: new Map(keys.map((k, i) => [k, r.parts[i]!])), joints: r.joints };
      const changed = new Set(r.joints.filter((j) => j.pegs.length).flatMap((j) => j.parts)), made = [...changed].map((i) => dataOf(keys[i]!, r.holed[i]!));
      return Comlink.transfer({ parts: made, joints: r.joints, shapes: r.shapes, roomsMm3: r.roomsMm3 }, [...made.flatMap(buffersOf), ...r.shapes.flatMap((s) => [s.positions.buffer as ArrayBuffer, s.indices.buffer as ArrayBuffer])]);
    } finally {
      worker.terminate();
      if (pegging === mine) pegging = null;
    }
  },
  noPegs: dropPegs,
  /** A block with a hole for each gap, and two pegs to try in them. */
  async testPiece(): Promise<{ name: string; bytes: Uint8Array }> {
    const { testGapsMm, ...sizes } = splitterDefaults.pegs, bytes = writeBinaryStl([pegTestPiece(await ready(), testGapsMm, sizes)]);
    return Comlink.transfer({ name: 'Peg test piece.stl', bytes }, [bytes.buffer as ArrayBuffer]);
  },

  /** The cut that would help a part most, or null. */
  async suggest(key: string, plate: PlateBox): Promise<{ idea: SplitIdea | null; fits: boolean }> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    return suggestCut(engine, mesh, plate, { ...splitterDefaults.wayUp, ...splitterDefaults.autoSplit }, await (triangleColours ??= coloursByTriangle()));
  },
  /** The way each part needs least support, beside the way it stands. `finished`: with its holes and rooms. */
  ways(keys: string[], finished: boolean): PartWay[] {
    return keys.map((key) => {
      const mesh = (finished && pegged?.parts.get(key)) || part(key), known = waysOf.get(mesh);
      if (known) return known;
      const { now, best } = bestWayUp(mesh, splitterDefaults.wayUp), w = { now, best, stands: layDown(mesh.positions, now.down), turned: layDown(mesh.positions, best.down) };
      waysOf.set(mesh, w);
      return w;
    });
  },
  /**
   * The parts with a filament each, and for `painted` also one for every triangle. `to`: the filament of each colour that `inks` gives for `most`,
   * counted from 1. Faces made by a cut get the part's own.
   */
  async painted(list: { key: string; name: string; lay?: Lay }[], finished: boolean, most: number, to: number[], painted: boolean): Promise<PaintedPart[]> {
    if (finished && !list.every(({ key }) => pegged?.parts.has(key))) throw new Error('The parts are not finished yet. Try again.');
    const rgb = await (triangleColours ??= coloursByTriangle());
    if (!rgb || !placed) throw new Error('This file has no colours.');
    const { of } = paletteOf(placed, rgb, most), D = splitterDefaults.project;
    let largest = { area: -1, filament: 1 };
    const out = list.map(({ key, name, lay }): PaintedPart => {
      const mesh = finished ? pegged!.parts.get(key)! : part(key), n = mesh.indices.length / 3, paint = new Uint8Array(n), area = new Map<number, number>();
      for (let t = 0; t < n; t++) {
        const s = Math.max(mesh.source[t]!, likeOf(mesh.source[t]!));
        if (s < 0) continue;
        const f = to[of[s]!];
        if (!f) throw new Error('The colours have changed. Try again.');
        paint[t] = f;
        area.set(f, (area.get(f) ?? 0) + triangleArea(mesh.positions, mesh.indices, t));
      }
      const [filament, most] = [...area].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [1, 0];
      if (most > largest.area) largest = { area: most, filament };
      if (painted) {
        paint.forEach((f, t) => { if (!f) paint[t] = filament; });
        withoutSpecks(mesh, paint, D.leastPatchMm2);
        paint.forEach((f, t) => { if (f === filament) paint[t] = 0; });
      }
      return { name, filament, ...(painted && paint.some(Boolean) && { paint }), positions: lay ? laid(mesh.positions, lay) : mesh.positions.slice(), indices: mesh.indices.slice() };
    });
    const pegs = finished && list.length > 1 ? pegged!.joints.flatMap((j) => j.pegs) : [];
    if (pegs.length) {
      const m = pegsToPrint(await ready(), pegs, splitterDefaults.pegs);
      out.push({ name: `Pegs (${pegs.length})`, filament: largest.filament, positions: m.positions, indices: m.indices });
    }
    return Comlink.transfer(out, out.flatMap((p) => [p.positions, p.indices, ...(p.paint ? [p.paint] : [])].map((a) => a.buffer as ArrayBuffer)));
  },
  /** One STL for one part, else a ZIP with an STL for each, and one with all pegs. In millimetres, at the size shown. */
  async save(list: { key: string; name: string; lay?: Lay }[], title: string, finished: boolean): Promise<{ name: string; bytes: Uint8Array }> {
    if (finished && !list.every(({ key }) => pegged?.parts.has(key))) throw new Error('The parts are not finished yet. Try again.');
    const pegs = finished && list.length > 1 ? pegged!.joints.flatMap((j) => j.pegs) : [];
    const used = new Set<string>(), freeName = (base: string): string => {
      let free = `${base}.stl`;
      for (let i = 2; used.has(free.toLowerCase()); i++) free = `${base} ${i}.stl`;
      used.add(free.toLowerCase());
      return free;
    };
    const files = list.map(({ key, name, lay }) => {
      const mesh = finished ? pegged!.parts.get(key)! : part(key);
      return { name: freeName(safeFileName(name, '')), bytes: writeBinaryStl([lay ? { ...mesh, positions: laid(mesh.positions, lay) } : mesh]) };
    });
    if (pegs.length) files.push({ name: freeName(`Pegs (${pegs.length})`), bytes: writeBinaryStl([pegsToPrint(await ready(), pegs, splitterDefaults.pegs)]) });
    const out = files.length === 1 ? files[0]! : { name: safeFileName(`${title} parts`, '.zip'), bytes: zipSync(Object.fromEntries(files.map((f) => [f.name, f.bytes])), { level: 1 }) };
    return Comlink.transfer(out, [out.bytes.buffer as ArrayBuffer]);
  },
};

export type ModelWorkerApi = typeof api;
Comlink.expose(api);
