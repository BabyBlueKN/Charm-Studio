/**
 * Reads a 3D model made elsewhere: GLB, OBJ or STL. Nothing is changed on the way in: no scaling, no turning, no repair.
 * Files come from strangers, so every number that is used as a place in the file is checked, and a bad file gives a ModelFileError.
 */
export type ModelFormat = 'glb' | 'obj' | 'stl';

export interface ModelPicture { mime: string; bytes: Uint8Array }

export interface ModelMaterial {
  /** Red, green, blue from 0 to 1, linear light. Multiplies the picture. */
  colour: [number, number, number];
  /** Number in `pictures`. */
  picture?: number;
}

export interface ModelFile {
  format: ModelFormat;
  /** x, y, z for each point, in the file's own units. */
  positions: Float32Array;
  indices: Uint32Array;
  /** Place in the picture for each point, from the top left. */
  uv?: Float32Array;
  /** Colour for each point, 0 to 1, linear light. */
  colours?: Float32Array;
  /** For each triangle, the number of its material. */
  material: Uint16Array;
  materials: ModelMaterial[];
  pictures: ModelPicture[];
  /** Which way is up in this kind of file; OBJ and STL do not say. */
  up: 'y' | 'z';
  /** How many millimetres one unit is: 1000 in GLB (metres). OBJ and STL do not say; 1 is usual. */
  unitMm: number;
  /** Whether the file says anything about colours. */
  coloured: boolean;
}

export const MODEL_LIMITS = { bytes: 300e6, triangles: 4e6, pictureBytes: 100e6 } as const;

export class ModelFileError extends Error {
  override name = 'ModelFileError';
}
const bad = (why: string): never => {
  throw new ModelFileError(why);
};
const DAMAGED = 'This file is damaged or not complete.';

export function modelFormat(name: string): ModelFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return ext === 'glb' || ext === 'obj' || ext === 'stl' ? ext : null;
}

export function readModel(name: string, bytes: Uint8Array): ModelFile {
  const format = modelFormat(name) ?? bad('Choose a GLB, OBJ or STL file.');
  if (bytes.length > MODEL_LIMITS.bytes) bad(`This file is ${Math.round(bytes.length / 1e6)} MB. Files up to ${MODEL_LIMITS.bytes / 1e6} MB can be opened.`);
  let m: ModelFile;
  try {
    m = format === 'glb' ? readGlb(bytes) : format === 'obj' ? readObj(bytes) : readStl(bytes);
  } catch (e) {
    if (e instanceof ModelFileError) throw e;
    throw new ModelFileError(DAMAGED, { cause: e }); // reading past the end, broken JSON and the like
  }
  if (!m.indices.length) bad('There is no 3D shape in this file.');
  const points = m.positions.length / 3;
  for (const i of m.indices) if (i >= points) bad(DAMAGED);
  for (const v of m.positions) if (!Number.isFinite(v)) bad(DAMAGED);
  return m;
}

const tooMany = (triangles: number): void => {
  if (triangles > MODEL_LIMITS.triangles) bad(`This model has ${(triangles / 1e6).toFixed(1)} million triangles. Up to ${MODEL_LIMITS.triangles / 1e6} million can be opened.`);
};

/* ------------------------------------------------------------------ GLB */

interface Gltf {
  asset?: { version?: string };
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: { mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; extensions?: Record<string, unknown> }[] }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; sparse?: unknown }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  materials?: { pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number; texCoord?: number } } }[];
  textures?: { source?: number; extensions?: { EXT_texture_webp?: { source?: number } } }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  extensionsRequired?: string[];
}

/** Extensions that only change how the surface looks, so the shape is still right without them. */
const HARMLESS = /^KHR_materials_|^KHR_texture_transform$|^EXT_texture_webp$|^KHR_mesh_quantization$/;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READ: Record<number, { size: number; get: (v: DataView, o: number) => number; max: number }> = {
  5120: { size: 1, get: (v, o) => v.getInt8(o), max: 127 },
  5121: { size: 1, get: (v, o) => v.getUint8(o), max: 255 },
  5122: { size: 2, get: (v, o) => v.getInt16(o, true), max: 32767 },
  5123: { size: 2, get: (v, o) => v.getUint16(o, true), max: 65535 },
  5125: { size: 4, get: (v, o) => v.getUint32(o, true), max: 4294967295 },
  5126: { size: 4, get: (v, o) => v.getFloat32(o, true), max: 1 },
};

type M4 = readonly number[];
const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const times = (a: M4, b: M4): M4 => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[(i % 4) + 4 * k]! * b[4 * (i >> 2) + k]!, 0));

function readGlb(bytes: Uint8Array): ModelFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) bad('This is not a GLB file.');
  if (view.getUint32(4, true) !== 2) bad('This GLB file is of an old kind. Save it again as glTF 2.0.');
  let json: Gltf | undefined, bin: Uint8Array = new Uint8Array();
  for (let o = 12; o + 8 <= bytes.length; ) {
    const length = view.getUint32(o, true), kind = view.getUint32(o + 4, true);
    if (o + 8 + length > bytes.length) bad(DAMAGED);
    const chunk = bytes.subarray(o + 8, o + 8 + length);
    if (kind === 0x4e4f534a) json ??= JSON.parse(new TextDecoder().decode(chunk)) as Gltf;
    else if (kind === 0x004e4942 && !bin.length) bin = chunk;
    o += 8 + length + ((4 - (length % 4)) % 4);
  }
  const g = json ?? bad(DAMAGED);
  const missing = (g.extensionsRequired ?? []).filter((e) => !HARMLESS.test(e));
  if (missing.length) bad(`This GLB file is packed in a way that cannot be read yet (${missing.join(', ')}). Save it without compression.`);

  const part = (n: number | undefined): { bytes: Uint8Array; stride?: number } => {
    const b = g.bufferViews?.[n ?? -1] ?? bad(DAMAGED);
    const from = b.byteOffset ?? 0;
    if (b.buffer !== 0 || from < 0 || from + b.byteLength > bin.length) bad(DAMAGED);
    return { bytes: bin.subarray(from, from + b.byteLength), ...(b.byteStride ? { stride: b.byteStride } : {}) };
  };
  const numbers = (n: number, width: number, whole = false): { values: Float32Array | Uint32Array; width: number; count: number } => {
    const a = g.accessors?.[n] ?? bad(DAMAGED), own = WIDTH[a.type] ?? bad(DAMAGED), read = READ[a.componentType] ?? bad(DAMAGED);
    if (a.sparse || a.bufferView === undefined) bad('This GLB file is stored in a way that cannot be read yet. Save it again from another program.');
    if (own < width || !(a.count >= 0)) bad(DAMAGED);
    const { bytes: b, stride = own * read.size } = part(a.bufferView), from = a.byteOffset ?? 0;
    if (a.count && from + (a.count - 1) * stride + own * read.size > b.length) bad(DAMAGED);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = whole ? new Uint32Array(a.count) : new Float32Array(a.count * own);
    const scale = a.normalized ? 1 / read.max : 1;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < (whole ? 1 : own); k++) out[whole ? i : i * own + k] = read.get(v, from + i * stride + k * read.size) * scale;
    return { values: out, width: own, count: a.count };
  };

  // Every use of a mesh by a node of the scene, with its place.
  const uses: { mesh: number; at: M4 }[] = [];
  const visit = (n: number, above: M4, path: readonly number[]): void => {
    const node = g.nodes?.[n] ?? bad(DAMAGED);
    if (path.includes(n) || path.length > 200 || uses.length > 20000) bad(DAMAGED);
    const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number], [a, b, c] = (node.scale ?? [1, 1, 1]) as [number, number, number], t = node.translation ?? [0, 0, 0];
    const own: M4 = node.matrix ?? [
      a * (1 - 2 * (y * y + z * z)), a * 2 * (x * y + z * w), a * 2 * (x * z - y * w), 0,
      b * 2 * (x * y - z * w), b * (1 - 2 * (x * x + z * z)), b * 2 * (y * z + x * w), 0,
      c * 2 * (x * z + y * w), c * 2 * (y * z - x * w), c * (1 - 2 * (x * x + y * y)), 0,
      t[0]!, t[1]!, t[2]!, 1,
    ];
    const at = times(above, own);
    if (node.mesh !== undefined) uses.push({ mesh: node.mesh, at });
    for (const k of node.children ?? []) visit(k, at, [...path, n]);
  };
  const scene = g.scenes?.[g.scene ?? 0];
  if (scene) for (const n of scene.nodes ?? []) visit(n, IDENTITY, []);
  else g.meshes?.forEach((_, mesh) => uses.push({ mesh, at: IDENTITY }));

  const out = new Collector();
  let coloured = false;
  for (const { mesh, at } of uses) {
    for (const p of (g.meshes?.[mesh] ?? bad(DAMAGED)).primitives) {
      const mode = p.mode ?? 4;
      if (mode < 4) continue; // points and lines have no surface
      if (p.extensions?.['KHR_draco_mesh_compression']) bad('This GLB file is compressed (Draco). Save it without compression.');
      const pos = numbers(p.attributes['POSITION'] ?? -1, 3);
      const list = p.indices === undefined ? Uint32Array.from({ length: pos.count }, (_, i) => i) : (numbers(p.indices, 1, true).values as Uint32Array);
      const tri = mode === 4 ? list.subarray(0, list.length - (list.length % 3)) : fan(list, mode);
      tooMany(out.triangles + tri.length / 3);
      const material = g.materials?.[p.material ?? -1]?.pbrMetallicRoughness, picture = material?.baseColorTexture;
      const uv = picture ? p.attributes[`TEXCOORD_${picture.texCoord ?? 0}`] : undefined, rgb = p.attributes['COLOR_0'];
      if (material?.baseColorFactor || picture || rgb !== undefined) coloured = true;
      const mirrored = at[0]! * (at[5]! * at[10]! - at[6]! * at[9]!) - at[4]! * (at[1]! * at[10]! - at[2]! * at[9]!) + at[8]! * (at[1]! * at[6]! - at[2]! * at[5]!) < 0;
      const texture = picture && uv !== undefined ? g.textures?.[picture.index] : undefined;
      const source = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source;
      out.add({
        positions: moved(pos.values as Float32Array, pos.width, at),
        indices: mirrored ? turned(tri) : tri,
        ...(uv !== undefined ? { uv: pairs(numbers(uv, 2)) } : {}),
        ...(rgb !== undefined ? { colours: threes(numbers(rgb, 3)) } : {}),
        material: { colour: (material?.baseColorFactor?.slice(0, 3) ?? [1, 1, 1]) as [number, number, number], ...(source !== undefined ? { picture: source } : {}) },
      });
    }
  }
  const pictures = (g.images ?? []).map((i): ModelPicture => {
    // A picture kept in a file of its own cannot be reached from here; the shape still can.
    if (i.bufferView === undefined) return { mime: '', bytes: new Uint8Array() };
    const b = part(i.bufferView).bytes;
    if (b.length > MODEL_LIMITS.pictureBytes) bad('A picture in this file is too large.');
    return { mime: i.mimeType ?? 'image/png', bytes: b.slice() };
  });
  return { format: 'glb', ...out.done(), pictures, up: 'y', unitMm: 1000, coloured };
}

function fan(list: Uint32Array, mode: number): Uint32Array {
  const out: number[] = [];
  for (let i = 2; i < list.length; i++) {
    if (mode === 6) out.push(list[0]!, list[i - 1]!, list[i]!);
    else out.push(list[i - 2]!, list[i - (i % 2 ? 0 : 1)]!, list[i - (i % 2 ? 1 : 0)]!);
  }
  return Uint32Array.from(out);
}
function turned(list: Uint32Array): Uint32Array {
  const out = list.slice();
  for (let i = 0; i < out.length; i += 3) [out[i + 1], out[i + 2]] = [out[i + 2]!, out[i + 1]!];
  return out;
}
function moved(v: Float32Array, width: number, m: M4): Float32Array {
  const n = v.length / width, out = new Float32Array(n * 3), same = m.every((x, i) => x === IDENTITY[i]);
  for (let i = 0; i < n; i++) {
    const x = v[i * width]!, y = v[i * width + 1]!, z = v[i * width + 2]!;
    for (let k = 0; k < 3; k++) out[3 * i + k] = same ? v[i * width + k]! : m[k]! * x + m[4 + k]! * y + m[8 + k]! * z + m[12 + k]!;
  }
  return out;
}
type Numbers = { values: Float32Array | Uint32Array; width: number; count: number };
const take = (n: number) => ({ values, width, count }: Numbers): Float32Array => {
  const out = new Float32Array(count * n);
  for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) out[n * i + k] = values[width * i + k]!;
  return out;
};
const pairs = take(2), threes = take(3);

interface Piece { positions: Float32Array; indices: Uint32Array; uv?: Float32Array; colours?: Float32Array; material: ModelMaterial }

/** Puts the pieces of a file into one list of points and triangles. */
class Collector {
  private pieces: Piece[] = [];
  triangles = 0;
  add(p: Piece): void {
    this.pieces.push(p);
    this.triangles += p.indices.length / 3;
  }
  done(): Pick<ModelFile, 'positions' | 'indices' | 'uv' | 'colours' | 'material' | 'materials'> {
    const sum = (f: (p: Piece) => number): number => this.pieces.reduce((n, p) => n + f(p), 0);
    if (this.pieces.length > 65535) bad('This file has too many separate pieces.');
    const points = sum((p) => p.positions.length / 3), anyUv = this.pieces.some((p) => p.uv), anyColour = this.pieces.some((p) => p.colours);
    const positions = new Float32Array(points * 3), indices = new Uint32Array(this.triangles * 3), material = new Uint16Array(this.triangles);
    const uv = anyUv ? new Float32Array(points * 2) : undefined, colours = anyColour ? new Float32Array(points * 3).fill(1) : undefined;
    let v = 0, t = 0;
    this.pieces.forEach((p, n) => {
      const count = p.positions.length / 3;
      positions.set(p.positions, 3 * v);
      if (p.uv) uv!.set(p.uv.subarray(0, 2 * count), 2 * v);
      if (p.colours) colours!.set(p.colours.subarray(0, 3 * count), 3 * v);
      for (let i = 0; i < p.indices.length; i++) {
        if (p.indices[i]! >= count) bad(DAMAGED);
        indices[3 * t + i] = p.indices[i]! + v;
      }
      material.fill(n, t, t + p.indices.length / 3);
      v += count;
      t += p.indices.length / 3;
    });
    return { positions, indices, material, materials: this.pieces.map((p) => p.material), ...(uv ? { uv } : {}), ...(colours ? { colours } : {}) };
  }
}

/* ------------------------------------------------------------------ OBJ */

/** Shape, and colours written beside the points. Colours in a separate MTL file are not read. */
function readObj(bytes: Uint8Array): ModelFile {
  const text = new TextDecoder().decode(bytes);
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  for (let from = 0; from < text.length; ) {
    let to = text.indexOf('\n', from);
    if (to < 0) to = text.length;
    const c = text.charCodeAt(from), next = text.charCodeAt(from + 1);
    if ((c === 118 || c === 102) && (next === 32 || next === 9)) {
      const w = text.slice(from + 2, to).trim().split(/\s+/);
      if (c === 118) {
        positions.push(Number(w[0]), Number(w[1]), Number(w[2]));
        if (w.length >= 6) {
          while (colours.length < positions.length - 3) colours.push(1);
          for (let k = 3; k < 6; k++) colours.push(toLinear(Number(w[k])));
        }
      } else {
        const points = positions.length / 3;
        const at = w.map((s) => {
          const n = parseInt(s, 10), i = n < 0 ? points + n : n - 1;
          return i >= 0 && Number.isInteger(i) ? i : bad(DAMAGED);
        });
        for (let k = 2; k < at.length; k++) indices.push(at[0]!, at[k - 1]!, at[k]!);
        if (indices.length > 3 * MODEL_LIMITS.triangles) tooMany(indices.length / 3);
      }
    }
    from = to + 1;
  }
  while (colours.length && colours.length < positions.length) colours.push(1);
  return {
    format: 'obj', positions: Float32Array.from(positions), indices: Uint32Array.from(indices), material: new Uint16Array(indices.length / 3), materials: [{ colour: [1, 1, 1] }],
    pictures: [], up: 'y', unitMm: 1, coloured: colours.length > 0, ...(colours.length ? { colours: Float32Array.from(colours) } : {}),
  };
}
const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/* ------------------------------------------------------------------ STL */

function readStl(bytes: Uint8Array): ModelFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.length >= 84 ? view.getUint32(80, true) : -1;
  let positions: Float32Array;
  // The length decides: files with numbers sometimes begin with the word "solid" too.
  if (count >= 0 && bytes.length >= 84 + count * 50 && (bytes.length === 84 + count * 50 || !/^\s*solid/.test(new TextDecoder().decode(bytes.subarray(0, 80))))) {
    tooMany(count);
    positions = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) positions[9 * i + k] = view.getFloat32(84 + 50 * i + 12 + 4 * k, true);
  } else {
    const list: number[] = [];
    for (const m of new TextDecoder().decode(bytes).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) list.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (!list.length || list.length % 9) bad('This is not a complete STL file.');
    tooMany(list.length / 9);
    positions = Float32Array.from(list);
  }
  return {
    format: 'stl', positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), material: new Uint16Array(positions.length / 9), materials: [{ colour: [1, 1, 1] }],
    pictures: [], up: 'z', unitMm: 1, coloured: false,
  };
}
