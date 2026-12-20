import { unzipSync, strFromU8 } from 'fflate';
import { Matrix4 } from 'three';
import type { TriMesh } from '@charm-studio/mesh';
import { MODEL_LIMITS } from '@charm-studio/io';

export interface Shape extends TriMesh { name: string; rgb?: Uint8Array }
type Attr = Record<string, string>;
interface Resource { rgb: number[]; defaults: Attr; name: string; children: Attr[]; positions: number[]; indices: number[] }
const units = new Map(Object.entries({ micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }));
const root = '3d/3dmodel.model';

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

// Model settings supply the default spool for triangles without paint. Read only
// object/part identifiers and extruder numbers. Never import printer instructions.
function assignments(xml: string) {
  const slots = new Map<string, number>();
  let object = '', part = '';
  for (const tag of xml.matchAll(/<(\/?)(object|part|metadata)\b([^>]*)>/g)) {
    const [,end,kind,body] = tag;
    const id = end ? '' : /\bid\s*=\s*["'](\d+)["']/.exec(body!)?.[1] ?? '';
    if (kind === 'object') { object = id; part = ''; }
    else if (kind === 'part') part = id;
    else if (object && /\bkey\s*=\s*["']extruder["']/.test(body!)) {
      const n = Number(/\bvalue\s*=\s*["'](\d+)["']/.exec(body!)?.[1]);
      if (n > 0) slots.set(object + '/' + part,n);
    }
  }
  return slots;
}

/** Read model geometry and colours. No DOM in the worker, no external resource requests or entity expansion. */
export function read3mf(bytes: Uint8Array) {
  let ignored = false, size = 0;
  const files = unzipSync(bytes, { filter: f => {
    if (/^metadata\/.*\.(config|json|ini|gcode)$/i.test(f.name)) ignored = true;
    if (!/\.model$|^metadata\/(project|model)_settings\.config$/i.test(f.name)) return false;
    if ((size += f.originalSize) > MODEL_LIMITS.bytes) throw Error('The unpacked models are too large.');
    return true;
  } });
  let spools: string[] = [];
  const settings = Object.entries(files).find(([path]) => path.toLowerCase() === 'metadata/project_settings.config');
  if (settings) {
    try {
      const colours = JSON.parse(strFromU8(settings[1])).filament_colour;
      if (Array.isArray(colours)) spools = colours;
    } catch { ignored = true; }
  }
  const config = Object.entries(files).find(([path]) => path.toLowerCase() === 'metadata/model_settings.config');
  const assigned = assignments(config ? strFromU8(config[1]) : '');
  const models = new Map<string, { scale: number; objects: Map<string, Resource>; items: Attr[] }>();
  for (const [path, data] of Object.entries(files)) {
    if (!path.toLowerCase().endsWith('.model')) continue;
    const palettes = new Map<string, (number | undefined)[]>();
    let palette: (number | undefined)[] = [];
    const objects = new Map<string, Resource>(), items: Attr[] = [];
    let object: Resource | undefined, scale = 1, building = false;
    const xml = strFromU8(data);
    if (/<!DOCTYPE/i.test(xml)) throw Error('Unsupported 3MF document type.');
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
          object.positions.push(Number(point[1])*scale, Number(point[2])*scale, Number(point[3])*scale);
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
      if (tag === 'texture2d' || tag === 'compositematerials') ignored = true;
      if (tag === 'model') {
        scale = units.get(a.unit ?? 'millimeter') ?? 0;
        if (!scale) throw Error('Unknown 3MF unit.');
      } else if (tag === 'build') building = true;
      else if (tag === 'item' && building) items.push(a);
      else if (tag === 'object') {
        if (!a.id || objects.has(a.id)) throw Error('Missing or repeated 3MF object number.');
        object = { defaults: a, rgb: [], name: a.name?.replaceAll('&amp;', '&') || 'Part ' + a.id, positions: [], indices: [], children: [] };
        objects.set(a.id, object);
      } else if (tag === 'component') object?.children.push(a);
      else if (tag === 'vertex') object?.positions.push(Number(a.x)*scale, Number(a.y)*scale, Number(a.z)*scale);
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
        if (a.paint_color && a.paint_color !== '0') {
          const painted = rgb(spools[paintSlot(a.paint_color)-1]);
          if (painted === undefined) ignored = true;
          colour = painted ?? colour;
        }
        if (colour !== undefined) object.rgb[t] = colour;
      }
    }
    models.set(path.toLowerCase(), { scale, objects, items });
  }
  const main = models.get(root);
  if (!main?.items.length) throw Error('No build items in 3D/3dmodel.model.');
  const shapes: Shape[] = [];
  let ownColours = false;
  const slotsUsed = new Set<number>();
  let triangles = 0, vertices = 0, visits = 0;
  function visit(a: Attr, path: string, parent: Matrix4, depth: number, owner = a.objectid!) {
    if (++visits > 100000 || depth > 64) throw Error('Too many nested 3MF parts.');
    const transform = parent.clone().multiply(matrix(a.transform, models.get(path)!.scale));
    const target = a.path ? new URL(a.path, 'https://package.invalid/' + path).pathname.slice(1).toLowerCase() : path;
    const obj = models.get(target)?.objects.get(a.objectid!);
    if (!obj) throw Error('A 3MF component is missing.');
    for (const child of obj.children) visit(child, target, transform, depth+1, owner);
    if (!obj.indices.length) return;
    if ((vertices += obj.positions.length / 3) > 3 * MODEL_LIMITS.triangles) throw Error('Too many 3MF vertices.');
    if ((triangles += obj.indices.length / 3) > MODEL_LIMITS.triangles || shapes.length >= 10000) throw Error('Too many 3MF parts or triangles.');
    if (obj.indices.some(i => !Number.isInteger(i) || i < 0 || 3*i >= obj.positions.length)) throw Error('Invalid 3MF triangle.');
    const positions = new Float32Array(obj.positions.length), indices = Uint32Array.from(obj.indices);
    const m = transform.elements;
    for (let i = 0; i < positions.length; i += 3) {
      for (let d = 0; d < 3; d++) positions[i+d] = m[d]!*obj.positions[i]! + m[d+4]!*obj.positions[i+1]! + m[d+8]!*obj.positions[i+2]! + m[d+12]!;
    }
    const reflected = transform.determinant() < 0;
    if (reflected) indices.reverse();
    const shape: Shape = { name: obj.name, positions, indices };
    const slot = assigned.get(owner + '/' + a.objectid) ?? assigned.get(owner + '/') ?? 1;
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
  for (const item of main.items) visit(item, root, new Matrix4(), 0);
  // A file in one filament with nothing painted opens as before, without colours.
  if (!ownColours && slotsUsed.size < 2) for (const s of shapes) delete s.rgb;
  return { shapes, ignored };
}
