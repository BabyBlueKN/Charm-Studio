import { unzipSync, strFromU8 } from 'fflate';
import { Matrix4 } from 'three';
import type { TriMesh } from '@charm-studio/mesh';
import { keepUsedPoints, isSlicerSettingsFile, LEFT_OUT, MODEL_LIMITS, PAINT_LIMITS, paintStates, readSlicerSettings, SLICER_LIMITS, xmlPlain, type SlicerObject } from '@charm-studio/io';
import { MOST_MARKS, type MarkKind, type Marks } from './marks';

/** Where a shape was in the file, for the print settings that belong to it. */
export interface ShapeOrigin {
  /** Place in the build list, from 0: one object standing on a plate. */
  item: number;
  /** Object number, and which standing copy of that object it is. */
  object: string;
  copy: number;
  /** Part number in the object, its kind (a helper shape is not printed) and whether the object is printed. */
  part: string;
  kind: string;
  printable: boolean;
  /** Filament of the part, from 1. */
  slot: number;
  /** Filament each triangle is painted with, 0 for the part's own. Left out when nothing is painted. */
  slots?: Uint8Array;
  /** What the slicer painted on the triangles, as the file writes it. Colours: only triangles that are painted in more than one. */
  marks?: Partial<Record<MarkKind, Marks>>;
  /** How the file turns and resizes the object, so copies that look the same can be told from others. */
  turn: string;
  /** The same as numbers: where the three axes of the object go. */
  matrix: readonly number[];
  /** The file mirrors this part, so the three points of each triangle are in the other order here. */
  mirrored?: true;
  /** A repair changed triangles that were painted in pieces, so that painting is gone. */
  marksLost?: true;
}
/** `origin`: where the points are measured from, mm. Points far from 0 lose digits, and equal corners stop being equal for a slicer. */
export interface Shape extends TriMesh { hadPicture?: true; /** Small text or artwork of a design (`isDrawn`). */ drawn?: true; name: string; rgb?: Uint8Array; from?: ShapeOrigin; origin?: readonly [number, number, number] }
/** Painting that is about printing, not colour. */
export type PaintedFor = 'support' | 'seam' | 'fuzzy';
/** A helper shape changes or blocks other parts in the slicer. It is not something to print. */
export const isHelper = (s: Shape): boolean => !!s.from && s.from.kind !== 'normal_part';
type Attr = Record<string, string>;
interface Resource { rgb: number[]; slots: number[]; marks: Partial<Record<MarkKind, Marks>>; defaults: Attr; name: string; children: Attr[]; positions: number[]; indices: number[] }
const units = new Map(Object.entries({ micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }));
const usual = '3d/3dmodel.model', RELS = '_rels/.rels';

const decoded = (path: string): string => { try { return decodeURIComponent(path); } catch { return path; } };
/** Where a part of the package is, by what another one says of it. Its name may be written as an address, `Caf%C3%A9`, there or in the package. */
const pathFrom = (said: string, from: string): string => decoded(new URL(xmlPlain(said).replace(/[?#]/g, encodeURIComponent), 'https://package.invalid/' + from.split('/').map(encodeURIComponent).join('/')).pathname.slice(1)).toLowerCase();
const MOST_NAMED = 5;

/** The name of the model that a package opens with: the one that its first list names (Open Packaging Conventions), or the usual one where that names none that is there. */
function rootOf(bytes: Uint8Array): string {
  let list: Uint8Array | undefined;
  const there = new Set<string>();
  unzipSync(bytes, { filter: (f) => { if (there.size < 100000) there.add(decoded(f.name).toLowerCase()); return f.name.toLowerCase() === RELS && f.originalSize <= 1e5; } });
  for (const data of Object.values(unzipSync(bytes, { filter: (f) => f.name.toLowerCase() === RELS && f.originalSize <= 1e5 }))) list ??= data;
  for (const [, body] of strFromU8(list ?? new Uint8Array()).matchAll(/<(?:[\w.-]+:)?Relationship\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g)) {
    const said = (name: string): string => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(body!); return m?.[1] ?? m?.[2] ?? ''; };
    if (!/\/3dmodel$/i.test(said('Type')) || /^external$/i.test(said('TargetMode'))) continue;
    const path = pathFrom(said('Target'), '');
    if (there.has(path)) return path;
  }
  return usual;
}
/** A number as the file writes it. Nothing at all is not 0. */
const numberOf = (text: string | undefined): number => (text?.trim() ? Number(text) : NaN);
const NO_NUMBER = 'A point in this file is not a number, or is far too large. The file is damaged, so it cannot be opened.';

function matrix(transform: string | undefined, scale: number) {
  if (transform === undefined) return new Matrix4();
  const a = transform.trim().split(/\s+/).map(Number);
  if (a.length !== 12 || !a.every(Number.isFinite)) throw Error('Invalid 3MF transform.');
  return new Matrix4().fromArray([...a.slice(0,3),0,...a.slice(3,6),0,...a.slice(6,9),0,...a.slice(9).map(x => scale*x),1]);
}

function rgb(hex?: string): number | undefined {
  if (typeof hex === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) return parseInt(hex.slice(1,7), 16);
}

// Whole-triangle marks, inverse of the Bambu writer's paintMark.
function paintSlot(mark: string) {
  return mark === '4' ? 1 : mark === '8' ? 2 : /^[0-9a-d]c$/i.test(mark) ? parseInt(mark[0]!,16)+3 : 0;
}

const MARKS: readonly [attribute: string, kind: MarkKind][] = [['paint_color', 'colour'], ['paint_supports', 'support'], ['paint_seam', 'seam'], ['paint_fuzzy_skin', 'fuzzy']];

/** Model settings supply the spool of a part, or else of its object, for triangles without paint. */
function slotOf(objects: ReadonlyMap<string, SlicerObject>, object: string, part: string): number {
  const o = objects.get(object);
  for (const s of [o?.parts.get(part)?.settings, o?.settings]) {
    const n = Number(s?.get('extruder'));
    if (Number.isInteger(n) && n > 0) return n;
  }
  return 1;
}

/** Read model geometry and colours. No DOM in the worker, no external resource requests or entity expansion. */
export function read3mf(bytes: Uint8Array) {
  let ignored = false, size = 0, early = false, bars = false;
  /** Parts without a shape, by name. */
  const empty = new Set<string>();
  const root = rootOf(bytes), paths: string[] = [], settings = new Map<string, Uint8Array | 'large'>();
  const files = unzipSync(bytes, { filter: f => {
    if (paths.length < 100000) paths.push(f.name);
    if (isSlicerSettingsFile(f.name)) {
      // Too much to read: the shapes still open, and the user is told.
      if (f.originalSize > SLICER_LIMITS.fileBytes) { settings.set(f.name, 'large'); return false; }
    } else if (!/\.model$/i.test(f.name) && decoded(f.name).toLowerCase() !== root) return false;
    if ((size += f.originalSize) > MODEL_LIMITS.bytes) throw Error('The unpacked models are too large.');
    return true;
  } });
  let spools: string[] = [];
  for (const [path, data] of Object.entries(files)) if (isSlicerSettingsFile(path)) settings.set(path, data);
  const mainFile = Object.entries(files).find(([path]) => decoded(path).toLowerCase() === root);
  const app = mainFile && /<metadata\s+name="Application"\s*>([^<]{0,100})</.exec(strFromU8(mainFile[1].subarray(0, 20000)))?.[1];
  const slicer = readSlicerSettings(settings, paths, app);
  const colours = slicer?.project.get('filament_colour');
  if (Array.isArray(colours)) spools = colours;
  const painted = new Set<PaintedFor>();
  let finePaint = false, surface = false, written = 0;
  /** Kinds of painting with places that cannot be read. */
  const damaged = new Set<MarkKind>();
  const known = new Map<string, number[] | null>();
  /** What the pieces of a painted triangle have, the largest first; null when that cannot be read. */
  const statesOf = (kind: MarkKind, mark: string): number[] | null => {
    if ((written += mark.length) > PAINT_LIMITS.all) return null;
    const key = `${MOST_MARKS[kind]}${mark}`;
    let s = known.get(key);
    if (s === undefined) {
      s = paintStates(mark, MOST_MARKS[kind]);
      if (mark.length < 100 && known.size < 100000) known.set(key, s);
    }
    return s;
  };
  const models = new Map<string, { scale: number; objects: Map<string, Resource>; items: Attr[] }>();
  for (const [path, data] of Object.entries(files)) {
    if (!path.toLowerCase().endsWith('.model') && decoded(path).toLowerCase() !== root) continue;
    const palettes = new Map<string, (number | undefined)[]>();
    let palette: (number | undefined)[] = [];
    const objects = new Map<string, Resource>(), items: Attr[] = [];
    let object: Resource | undefined, scale = 1, building = false;
    const xml = strFromU8(data);
    if (/<!DOCTYPE/i.test(xml)) throw Error('Unsupported 3MF document type.');
    if (!/<\/(?:[\w.-]+:)?model\s*>/.test(xml.slice(-2000))) early = true;
    for (const match of xml.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)(?:[\w.-]+:)?([\w.-]+)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g)) {
      const [,end,tag,body] = match;
      if (!tag) continue;
      if (end) {
        if (tag === 'object') object = undefined;
        if (tag === 'build') building = false;
        continue;
      }
      // The common three-attribute forms dominate large packages. Avoid an attribute
      // dictionary and three iterator results per point or triangle.
      if (tag === 'vertex' && object) {
        const point = /^\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"\s*\/?$/.exec(body!);
        if (point) {
          object.positions.push(numberOf(point[1])*scale, numberOf(point[2])*scale, numberOf(point[3])*scale);
          continue;
        }
      } else if (tag === 'triangle' && object) {
        const face = /^\s+v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"\s*\/?$/.exec(body!);
        if (face && !object.defaults.pid) {
          object.indices.push(Number(face[1]), Number(face[2]), Number(face[3]));
          continue;
        }
      }
      const a: Attr = Object.create(null);
      for (const m of body!.matchAll(/(?:[\w.-]+:)?([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[m[1]!] = m[2] ?? m[3]!;
      if (tag === 'basematerials' || tag === 'colorgroup') palettes.set(a.id!, palette = []);
      if (tag === 'base' || tag === 'color') palette.push(rgb(a.displaycolor ?? a.color));
      if (tag === 'beamlattice') bars = true;
      if (tag === 'texture2d' || tag === 'compositematerials') ignored = true;
      if (tag === 'model') {
        scale = units.get(a.unit ?? 'millimeter') ?? 0;
        if (!scale) throw Error('Unknown 3MF unit.');
      } else if (tag === 'build') building = true;
      else if (tag === 'item' && building) items.push(a);
      else if (tag === 'object') {
        if (!a.id || objects.has(a.id)) throw Error('Missing or repeated 3MF object number.');
        object = { defaults: a, rgb: [], slots: [], marks: {}, name: xmlPlain(a.name ?? ''), positions: [], indices: [], children: [] };
        objects.set(a.id, object);
      } else if (tag === 'component') object?.children.push(a);
      else if (tag === 'vertex') object?.positions.push(numberOf(a.x)*scale, numberOf(a.y)*scale, numberOf(a.z)*scale);
      else if (tag === 'triangle' && object) {
        const t = object.indices.length / 3;
        object.indices.push(Number(a.v1), Number(a.v2), Number(a.v3));
        const pid = a.pid ?? object.defaults.pid, group = palettes.get(pid!);
        const index = Number(a.p1 ?? object.defaults.pindex ?? 0);
        let colour = group?.[index];
        if (colour !== undefined && (a.p2 || a.p3)) {
          const b = group?.[Number(a.p2 ?? index)], c = group?.[Number(a.p3 ?? index)];
          if (b === undefined || c === undefined) ignored = true;
          else {
            const first = colour;
            const channel = (k: number) => Math.round(((first >> k & 255) + (b >> k & 255) + (c >> k & 255))/3);
            colour = channel(16)<<16 | channel(8)<<8 | channel(0);
          }
        }
        if (pid && colour === undefined) ignored = true;
        if (colour !== undefined) surface = true;
        if (a.paint_color && a.paint_color !== '0') {
          let slot = paintSlot(a.paint_color);
          if (!slot) {
            // Painted in pieces: shown in the colour that most of it has.
            const states = statesOf('colour', a.paint_color);
            if (!states) damaged.add('colour');
            else if (states.length > 1) finePaint = true;
            slot = states?.[0] ?? 0;
          }
          const spool = rgb(spools[slot-1]);
          if (slot && spool === undefined) ignored = true;
          colour = spool ?? colour;
          object.slots[t] = slot;
        }
        for (const [attribute, kind] of MARKS) {
          const mark = a[attribute];
          if (!mark || mark === '0') continue;
          const states = statesOf(kind, mark);
          if (!states) { damaged.add(kind); continue; }
          if (kind === 'colour') { if (states.length < 2) continue; }
          else if (states[0] === 0 && states.length === 1) continue;
          else painted.add(kind);
          (object.marks[kind] ??= new Map()).set(t, mark.toUpperCase());
        }
        if (colour !== undefined) object.rgb[t] = colour;
      }
    }
    models.set(decoded(path).toLowerCase(), { scale, objects, items });
  }
  const main = models.get(root);
  if (!main?.items.length) throw Error('There is nothing to print in the model of this file.');
  const shapes: Shape[] = [];
  let ownColours = false;
  const slotsUsed = new Set<number>();
  let triangles = 0, vertices = 0, visits = 0;
  function visit(a: Attr, path: string, parent: Matrix4, depth: number, from: Pick<ShapeOrigin, 'item' | 'object' | 'copy' | 'printable' | 'turn' | 'matrix'>, origin: readonly [number, number, number]) {
    if (++visits > 100000 || depth > 64) throw Error('Too many nested 3MF parts.');
    const transform = parent.clone().multiply(matrix(a.transform, models.get(path)!.scale));
    const target = a.path ? pathFrom(a.path, path) : path;
    const obj = models.get(target)?.objects.get(a.objectid!);
    if (!obj) throw Error('A 3MF component is missing.');
    for (const child of obj.children) visit(child, target, transform, depth+1, from, origin);
    // Bambu Studio and OrcaSlicer keep the names beside the shapes.
    const said = slicer?.objects.get(from.object), named = said?.parts.get(a.objectid!)?.settings.get('name') ?? said?.settings.get('name'), called = obj.name || (typeof named === 'string' && named.trim()) || 'Part ' + a.objectid;
    if (!obj.indices.length) {
      if (!obj.children.length) empty.add(called);
      return;
    }
    if ((vertices += obj.positions.length / 3) > 3 * MODEL_LIMITS.triangles) throw Error('Too many 3MF vertices.');
    if ((triangles += obj.indices.length / 3) > MODEL_LIMITS.triangles || shapes.length >= 10000) throw Error('Too many 3MF parts or triangles.');
    if (obj.indices.some(i => !Number.isInteger(i) || i < 0 || 3*i >= obj.positions.length)) throw Error('Invalid 3MF triangle.');
    const positions = new Float32Array(obj.positions.length), indices = Uint32Array.from(obj.indices);
    const m = transform.elements;
    for (let i = 0; i < positions.length; i += 3) {
      for (let d = 0; d < 3; d++) positions[i+d] = m[d]!*obj.positions[i]! + m[d+4]!*obj.positions[i+1]! + m[d+8]!*obj.positions[i+2]! + m[d+12]!;
    }
    // Also a number that is too large for a shape has no end in it. Such a point would put the whole model out of sight.
    if (!positions.every(Number.isFinite) || !origin.every((v) => Number.isFinite(Math.fround(v)))) throw Error(NO_NUMBER);
    const reflected = transform.determinant() < 0;
    if (reflected) indices.reverse();
    const shape: Shape = { name: called, positions, indices, origin };
    keepUsedPoints(shape);
    const slot = slotOf(slicer?.objects ?? new Map(), from.object, a.objectid!);
    shape.from = { ...from, part: a.objectid!, kind: slicer?.objects.get(from.object)?.parts.get(a.objectid!)?.kind ?? 'normal_part', slot };
    if (obj.slots.some(Boolean)) {
      const slots = shape.from.slots = new Uint8Array(indices.length / 3);
      for (let t = 0; t < slots.length; t++) slots[reflected ? slots.length - 1 - t : t] = obj.slots[t] ?? 0;
    }
    for (const [kind, marks] of Object.entries(obj.marks) as [MarkKind, Marks][]) (shape.from.marks ??= {})[kind] = reflected ? new Map([...marks].map(([t, m]) => [indices.length / 3 - 1 - t, m])) : marks;
    if (reflected) shape.from.mirrored = true;
    const fallback = rgb(spools[slot-1]);
    if (obj.rgb.length) ownColours = true;
    slotsUsed.add(slot);
    if (obj.rgb.length || fallback !== undefined) {
      const out = new Uint8Array(indices.length);
      for (let t = 0; t < indices.length/3; t++) {
        const colour = obj.rgb[t] ?? fallback ?? 0xcccccc;
        const offset = reflected ? indices.length - 3*t - 3 : 3*t;
        out[offset] = colour >> 16;
        out[offset+1] = colour >> 8;
        out[offset+2] = colour;
      }
      shape.rgb = out;
    }
    shapes.push(shape);
  }
  const copies = new Map<string, number>();
  for (const [i, item] of main.items.entries()) {
    const object = item.objectid!, copy = copies.get(object) ?? 0;
    copies.set(object, copy + 1);
    // The points of an object are measured from its own middle, as in the file.
    const placed = matrix(item.transform, main.scale).elements, [x, y, z] = placed.slice(12, 15) as [number, number, number];
    const turned = [...placed.slice(0, 3), ...placed.slice(4, 7), ...placed.slice(8, 11)];
    visit(item, root, new Matrix4().makeTranslation(-x, -y, -z), 0, { item: i, object, copy, printable: item.printable !== '0' && item.printable !== 'false', turn: turned.map((v) => v.toFixed(6)).join(' '), matrix: turned }, [x, y, z]);
  }
  if (!shapes.length) throw Error('There is no 3D shape in this file.');
  const skipped = new Set(shapes.filter((s) => s.from?.printable === false).map((s) => s.from!.item)).size;
  const list = [...empty], leftOut: string[] = [
    ...(skipped ? [skipped === 1 ? '1 copy is hidden and left out of printing.' : `${skipped} copies are hidden and left out of printing.`] : []),
    ...(list.length ? [`${list.length === 1 ? '1 part of this file has no shape in it and is' : `${list.length} parts of this file have no shape in them and are`} left out: ${list.slice(0, MOST_NAMED).join(', ')}${list.length > MOST_NAMED ? ` and ${list.length - MOST_NAMED} more` : ''}.`] : []),
    ...(early ? [LEFT_OUT.early] : []), ...(bars ? ['Thin bars (a beam lattice) in this file cannot be read and are left out.'] : []),
  ];
  // A file in one filament with nothing painted opens as before, without colours.
  if (!ownColours && slotsUsed.size < 2) for (const s of shapes) delete s.rgb;
  /** The package has files with settings, whether or not they could be read. */
  const configured = paths.some((p) => /^metadata\/.*\.(config|json|ini|gcode)$/i.test(p));
  return { shapes, ignored, /** What of the shapes is missing, in whole sentences. */ leftOut, configured, slicer, painted, finePaint, damaged, ownColours: surface };
}
