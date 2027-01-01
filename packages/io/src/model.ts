/**
 * Reads a 3D model made elsewhere: GLB, OBJ or STL. Nothing is changed on the way in: no scaling, no turning, no repair.
 * Files come from strangers, so every number that is used as a place in the file is checked, and a bad file gives a ModelFileError.
 */
import { readSolid, type SolidPlace } from './solidPlaces';
import earcut from 'earcut';

export type ModelFormat = 'glb' | 'obj' | 'stl';

export interface ModelPicture { mime: string; bytes: Uint8Array }

/** Past its edge a picture begins again, its last dot goes on, or it goes back as in a mirror. */
export type PictureEdge = 'repeat' | 'clamp' | 'mirror';

export interface ModelMaterial {
  /** Red, green, blue from 0 to 1, linear light. Multiplies the picture. */
  colour: [number, number, number];
  /** Number in `pictures`. */
  picture?: number;
  /** What the picture does past its edges, across and down. Left out when it begins again both ways, as is usual. */
  edges?: readonly [PictureEdge, PictureEdge];
}

export interface ModelFile {
  trimmed?: boolean;
  objects?: { name: string; start: number }[];
  format: ModelFormat;
  /** x, y, z for each point, in the file's own units. */
  positions: Float32Array;
  indices: Uint32Array;
  /** Place in the picture for each point, from the top left. */
  uv?: Float32Array;
  /** OBJ can give the same point different UVs on adjacent faces. */
  cornerUv?: Float32Array;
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
  /** The colours are in a file beside this one. */
  coloursElsewhere?: boolean;
  /** What of the shape is missing here, in whole sentences. Left out when all of it was read. */
  leftOut?: string[];
  /** Round threads and inserts, in a file of ours: solid plastic. */
  solid?: SolidPlace[];
}

export const MODEL_LIMITS = { bytes: 300e6, triangles: 4e6, pictureBytes: 100e6 } as const;

export class ModelFileError extends Error {
  override name = 'ModelFileError';
}
const bad = (why: string): never => {
  throw new ModelFileError(why);
};
const DAMAGED = 'This file is damaged or not complete.';
/** What is told of a file that is only partly there. */
export const LEFT_OUT = {
  early: 'This file stops too early, so some of its shape may be missing.',
  colours: 'This STL file may have colors in a form that cannot be read for certain, so it opens without them. Its shape is complete.',
  curved: 'Curved surfaces in this file cannot be read and are left out. Save it as triangles to get them too.',
  damaged: (n: number): string => `${n === 1 ? '1 triangle in this file is damaged. It is' : `${n} triangles in this file are damaged. They are`} left out, so the shape may have holes.`,
} as const;
const leftOut = (...list: (string | false)[]): { leftOut?: string[] } => { const said = list.filter((s) => s !== false); return said.length ? { leftOut: said } : {}; };

export function modelFormat(name: string): ModelFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return ext === 'glb' || ext === 'obj' || ext === 'stl' ? ext : null;
}

/** OBJ and 3MF have global point lists. Keep point order and leave all face and corner data in place. */
export function keepUsedPoints(mesh: { positions: Float32Array; indices: Uint32Array; colours?: Float32Array }): boolean {
  const { positions, indices, colours } = mesh, map = new Uint32Array(positions.length / 3);
  let count = 0;
  for (const i of indices) if (!map[i]) { map[i] = 1; count++; }
  if (count === map.length) return false;
  const points = new Float32Array(3 * count), rgb = colours && new Float32Array(3 * count);
  let next = 0;
  for (let i = 0; i < map.length; i++) if (map[i]) {
    for (let k = 0; k < 3; k++) {
      points[3 * next + k] = positions[3 * i + k]!;
      if (rgb && colours) rgb[3 * next + k] = colours[3 * i + k]!;
    }
    map[i] = next++;
  }
  for (let j = 0; j < indices.length; j++) indices[j] = map[indices[j]!]!;
  mesh.positions = points;
  if (rgb) mesh.colours = rgb;
  return true;
}

export function readModel(name: string, bytes: Uint8Array, mtl = '', images: ReadonlyMap<string, ModelPicture> = new Map(), legacyObj = false): ModelFile {
  const format = modelFormat(name) ?? bad('Choose a GLB, OBJ or STL file.');
  if (bytes.length > MODEL_LIMITS.bytes) bad(`This file is ${Math.round(bytes.length / 1e6)} MB. Files up to ${MODEL_LIMITS.bytes / 1e6} MB can be opened.`);
  let m: ModelFile;
  try {
    m = format === 'glb' ? readGlb(bytes) : format === 'obj' ? readObj(bytes, mtl, images) : readStl(bytes);
  } catch (e) {
    if (e instanceof ModelFileError) throw e;
    throw new ModelFileError(DAMAGED, { cause: e }); // reading past the end, broken JSON and the like
  }
  if (!m.indices.length) bad('There is no 3D shape in this file.');
  const points = m.positions.length / 3;
  for (const i of m.indices) if (i >= points) bad(DAMAGED);
  for (const v of m.positions) if (!Number.isFinite(v)) bad(DAMAGED);
  // GLB already filters each primitive. STL stores three points per face.
  if (format === 'obj' && !legacyObj && keepUsedPoints(m)) m.trimmed = true;
  return m;
}

const tooMany = (triangles: number): void => {
  if (triangles > MODEL_LIMITS.triangles) bad(`This model has ${(triangles / 1e6).toFixed(1)} million triangles. Up to ${MODEL_LIMITS.triangles / 1e6} million can be opened.`);
};

/* ------------------------------------------------------------------ GLB */

interface GltfNode { mesh?: number; skin?: number; weights?: number[]; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; extensions?: Record<string, unknown> }
interface Primitive { attributes: Record<string, number>; targets?: Record<string, number>[]; indices?: number; material?: number; mode?: number; extensions?: Record<string, unknown> }
interface TextureUse { index: number; texCoord?: number; extensions?: { KHR_texture_transform?: { offset?: number[]; rotation?: number; scale?: number[]; texCoord?: number } } }
interface Gltf {
  asset?: { version?: string };
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { primitives: Primitive[]; weights?: number[] }[];
  skins?: { joints: number[]; inverseBindMatrices?: number }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; sparse?: unknown }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  materials?: {
    pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: TextureUse };
    extensions?: { KHR_materials_pbrSpecularGlossiness?: { diffuseFactor?: number[]; diffuseTexture?: TextureUse } };
  }[];
  samplers?: { wrapS?: number; wrapT?: number }[];
  textures?: { source?: number; sampler?: number; extensions?: { EXT_texture_webp?: { source?: number } } }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  extensionsRequired?: string[];
}

/** Extensions that only change how the surface looks, so the shape is still right without them. */
const HARMLESS = /^KHR_materials_|^KHR_texture_transform$|^EXT_texture_webp$|^KHR_mesh_quantization$/;
const EDGE: Record<number, PictureEdge> = { 33071: 'clamp', 33648: 'mirror' };
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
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

const determinant = (m: M4): number => m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[4]! * (m[1]! * m[10]! - m[2]! * m[9]!) + m[8]! * (m[1]! * m[6]! - m[2]! * m[5]!);

function ownPlace(node: GltfNode): M4 {
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number], [a, b, c] = (node.scale ?? [1, 1, 1]) as [number, number, number], t = node.translation ?? [0, 0, 0];
  return node.matrix ?? [
    a * (1 - 2 * (y * y + z * z)), a * 2 * (x * y + z * w), a * 2 * (x * z - y * w), 0,
    b * 2 * (x * y - z * w), b * (1 - 2 * (x * x + z * z)), b * 2 * (y * z + x * w), 0,
    c * 2 * (x * z + y * w), c * 2 * (y * z - x * w), c * (1 - 2 * (x * x + y * y)), 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}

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

  /** A number of the file that says where something is, or how much of it. Anything else could ask for more memory than there is. */
  const whole = (n: unknown): number => (Number.isSafeInteger(n) && (n as number) >= 0 ? (n as number) : bad(DAMAGED));
  const part = (n: number | undefined): { bytes: Uint8Array; stride?: number } => {
    const b = g.bufferViews?.[n ?? -1] ?? bad(DAMAGED);
    const from = whole(b.byteOffset ?? 0), end = from + whole(b.byteLength), stride = whole(b.byteStride ?? 0);
    if (b.buffer !== 0 || end > bin.length) bad(DAMAGED);
    return { bytes: bin.subarray(from, end), ...(stride ? { stride } : {}) };
  };
  const numbers = (n: number, width: number, places = false): { values: Float32Array | Uint32Array; width: number; count: number } => {
    const a = g.accessors?.[n] ?? bad(DAMAGED), own = WIDTH[a.type] ?? bad(DAMAGED), read = READ[a.componentType] ?? bad(DAMAGED);
    if (a.sparse || a.bufferView === undefined) bad('This GLB file is stored in a way that cannot be read yet. Save it again from another program.');
    const each = own * read.size, count = whole(a.count), from = whole(a.byteOffset ?? 0), { bytes: b, stride = each } = part(a.bufferView);
    // One lies behind the other, so all that is read is in the file: a small file cannot ask for a large list.
    if (own < width || stride < each || (count && from + (count - 1) * stride + each > b.length)) bad(DAMAGED);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = places ? new Uint32Array(count) : new Float32Array(count * own);
    // A whole number stands for a share of its highest value. The lowest signed one lies a step below -1 (-128 of 127) and stands for -1 as well
    // (glTF 2.0, 3.6.2.5): read as it is, a model that uses it came out 0.8 % too long on that side, without a word.
    const scale = a.normalized ? 1 / read.max : 1, least = a.normalized && a.componentType !== 5126 ? -1 : -Infinity;
    for (let i = 0; i < count; i++) for (let k = 0; k < (places ? 1 : own); k++) out[places ? i : i * own + k] = Math.max(least, read.get(v, from + i * stride + k * read.size) * scale);
    return { values: out, width: own, count };
  };

  // Where every node is. A node has one parent at most, so a file cannot make this go round in circles or grow without end.
  const nodes = g.nodes ?? [], parent = new Int32Array(nodes.length).fill(-1), places: (M4 | undefined)[] = [];
  nodes.forEach((node, n) => {
    for (const k of node.children ?? []) {
      if (!nodes[k] || parent[k] !== -1 || k === n) bad(DAMAGED);
      parent[k] = n;
    }
  });
  const placeOf = (n: number): M4 => {
    const chain: number[] = [];
    for (let i = n; i >= 0 && !places[i]; i = parent[i]!) if (chain.push(i) > nodes.length) bad(DAMAGED);
    for (const i of chain.reverse()) places[i] = parent[i]! < 0 ? ownPlace(nodes[i]!) : times(places[parent[i]!]!, ownPlace(nodes[i]!));
    return places[n]!;
  };
  // The nodes of the scene; without a scene, all of them.
  const uses: { mesh: number; at: M4; node?: GltfNode }[] = [], todo = (g.scenes?.[g.scene ?? 0]?.nodes ?? nodes.flatMap((_, n) => (parent[n]! < 0 ? [n] : []))).slice();
  for (let n = todo.pop(), seen = new Set<number>(); n !== undefined; n = todo.pop()) {
    const node = nodes[n] ?? bad(DAMAGED);
    if (seen.has(n)) bad(DAMAGED);
    seen.add(n);
    if (node.extensions?.['EXT_mesh_gpu_instancing']) bad('This GLB file holds copies of its parts in a way that cannot be read yet. Save it again with real copies.');
    if (node.mesh !== undefined) uses.push({ mesh: node.mesh, at: placeOf(n), node });
    todo.push(...(node.children ?? []).slice().reverse());
  }
  if (!nodes.length) g.meshes?.forEach((_, mesh) => uses.push({ mesh, at: IDENTITY }));

  /** Points bent by a skeleton or set to a form, as the file says they are at rest. Null when there is nothing of the kind. */
  const posed = (p: Primitive, node: GltfNode | undefined, formed: readonly number[] | undefined, pos: Numbers): { points: Float32Array; mirrored?: Float64Array } | null => {
    let points: Float32Array | null = null;
    formed?.forEach((weight, k) => {
      const target = p.targets?.[k]?.['POSITION'];
      if (!weight || target === undefined) return;
      const move = numbers(target, 3);
      if (move.count !== pos.count) bad(DAMAGED);
      points ??= threes(pos);
      for (let i = 0; i < points.length; i++) points[i]! += weight * move.values[i]!;
    });
    if (node?.skin === undefined) return points && { points };
    const skin = g.skins?.[node.skin] ?? bad(DAMAGED), still = skin.inverseBindMatrices === undefined ? null : numbers(skin.inverseBindMatrices, 16);
    if (still && still.count < skin.joints.length) bad(DAMAGED);
    const bones = skin.joints.map((j, n) => times(nodes[j] ? placeOf(j) : bad(DAMAGED), still ? Array.from(still.values.subarray(16 * n, 16 * n + 16)) : IDENTITY));
    const flips = bones.map((m) => (determinant(m) < 0 ? -1 : 1));
    // Summed in 64 bits: copies of one corner may name their bones in another order, and still have to end in the same place.
    const from = points ?? threes(pos), sums = new Float64Array(from.length), total = new Float64Array(pos.count), mirrored = new Float64Array(pos.count);
    for (let set = 0; p.attributes[`JOINTS_${set}`] !== undefined; set++) {
      const joints = numbers(p.attributes[`JOINTS_${set}`]!, 4), weights = numbers(p.attributes[`WEIGHTS_${set}`] ?? -1, 4);
      if (joints.count !== pos.count || weights.count !== pos.count) bad(DAMAGED);
      for (let i = 0; i < 4 * pos.count; i++) {
        const w = weights.values[i]!, v = i >> 2;
        if (!w) continue;
        const m = bones[joints.values[i]!] ?? bad(DAMAGED);
        total[v]! += w;
        mirrored[v]! += w * flips[joints.values[i]!]!;
        for (let k = 0; k < 3; k++) sums[3 * v + k]! += w * (m[k]! * from[3 * v]! + m[4 + k]! * from[3 * v + 1]! + m[8 + k]! * from[3 * v + 2]! + m[12 + k]!);
      }
    }
    // Weights add up to one; packed ones only nearly. A point without any stays where it is.
    return { points: Float32Array.from(sums, (s, i) => (total[Math.floor(i / 3)] ? s / total[Math.floor(i / 3)]! : from[i]!)), mirrored };
  };

  const out = new Collector();
  let coloured = false, damaged = 0;
  for (const { mesh, at: own, node } of uses) {
    const shape = g.meshes?.[mesh] ?? bad(DAMAGED);
    for (const p of shape.primitives) {
      const mode = p.mode ?? 4;
      if (mode < 4) continue; // points and lines have no surface
      if (p.extensions?.['KHR_draco_mesh_compression']) bad('This GLB file is compressed (Draco). Save it without compression.');
      const pos = numbers(p.attributes['POSITION'] ?? -1, 3), bent = posed(p, node, node?.weights ?? shape.weights, pos);
      // A skeleton says where the points are; the place of the node itself does not count then.
      const at = node?.skin === undefined ? own : IDENTITY;
      const list = p.indices === undefined ? Uint32Array.from({ length: pos.count }, (_, i) => i) : (numbers(p.indices, 1, true).values as Uint32Array);
      if (mode === 4 && list.length % 3) damaged++;
      const tri = mode === 4 ? list.subarray(0, list.length - (list.length % 3)) : fan(list, mode);
      tooMany(out.triangles + tri.length / 3);
      const look = g.materials?.[p.material ?? -1], old = look?.extensions?.KHR_materials_pbrSpecularGlossiness;
      const factor = old ? old.diffuseFactor : look?.pbrMetallicRoughness?.baseColorFactor, picture = old ? old.diffuseTexture : look?.pbrMetallicRoughness?.baseColorTexture;
      const shift = picture?.extensions?.KHR_texture_transform, uv = picture ? p.attributes[`TEXCOORD_${shift?.texCoord ?? picture.texCoord ?? 0}`] : undefined, rgb = p.attributes['COLOR_0'];
      if (factor || picture || rgb !== undefined) coloured = true;
      // Seen in a mirror a surface turns inside out: its triangles are turned back.
      const flip = bent?.mirrored, mirrored = flip ? (a: number, b: number, c: number) => flip[a]! + flip[b]! + flip[c]! < 0 : determinant(at) < 0 ? () => true : null;
      const texture = picture && uv !== undefined ? g.textures?.[picture.index] : undefined;
      const source = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source, { wrapS, wrapT } = g.samplers?.[texture?.sampler ?? -1] ?? {}, edges = [EDGE[wrapS ?? 0] ?? 'repeat', EDGE[wrapT ?? 0] ?? 'repeat'] as const;
      out.add({
        positions: bent ? moved(bent.points, 3, at) : moved(pos.values as Float32Array, pos.width, at),
        indices: mirrored ? turned(tri, mirrored) : tri,
        ...(uv !== undefined ? { uv: shifted(pairs(numbers(uv, 2)), shift) } : {}),
        ...(rgb !== undefined ? { colours: threes(numbers(rgb, 3)) } : {}),
        material: { colour: (factor?.slice(0, 3) ?? [1, 1, 1]) as [number, number, number], ...(source !== undefined ? { picture: source, ...(edges.some((e) => e !== 'repeat') ? { edges } : {}) } : {}) },
      });
    }
  }
  const pictures = (g.images ?? []).map((i): ModelPicture => {
    // A picture may be written into the text itself. One kept in a file of its own cannot be reached from here; the shape still can.
    if (i.bufferView === undefined) return (i.uri && written(i.uri)) || { mime: '', bytes: new Uint8Array() };
    const b = part(i.bufferView).bytes;
    if (b.length > MODEL_LIMITS.pictureBytes) bad('A picture in this file is too large.');
    return { mime: i.mimeType ?? 'image/png', bytes: b.slice() };
  });
  const solid = readSolid(g.asset);
  return { format: 'glb', ...out.done(), pictures, up: 'y', unitMm: 1000, coloured, ...(solid.length && { solid }), ...leftOut(damaged > 0 && LEFT_OUT.damaged(damaged)) };
}

/** A picture as a `data:` address. Null when it is something else or cannot be read. */
function written(uri: string): ModelPicture | null {
  const m = /^data:([^;,]{0,100})((?:;[^;,]{0,100}){0,10}),/i.exec(uri);
  if (!m) return null;
  if (uri.length > 1.4 * MODEL_LIMITS.pictureBytes) bad('A picture in this file is too large.');
  try {
    const data = decodeURIComponent(uri.slice(m[0].length)), text = /;base64$/i.test(m[2]!) ? atob(data) : data;
    return { mime: m[1] || 'image/png', bytes: Uint8Array.from(text, (c) => c.charCodeAt(0)) };
  } catch {
    return null;
  }
}

/** `KHR_texture_transform`: sized, then turned, then moved. */
function shifted(uv: Float32Array, t: { offset?: number[]; rotation?: number; scale?: number[] } | undefined): Float32Array {
  if (!t) return uv;
  const [ox, oy] = (t.offset ?? [0, 0]) as [number, number], [sx, sy] = (t.scale ?? [1, 1]) as [number, number], c = Math.cos(t.rotation ?? 0), s = Math.sin(t.rotation ?? 0);
  for (let i = 0; i < uv.length; i += 2) {
    const u = uv[i]! * sx, v = uv[i + 1]! * sy;
    uv[i] = ox + c * u + s * v;
    uv[i + 1] = oy - s * u + c * v;
  }
  return uv;
}

function fan(list: Uint32Array, mode: number): Uint32Array {
  const out: number[] = [];
  for (let i = 2; i < list.length; i++) {
    if (mode === 6) out.push(list[0]!, list[i - 1]!, list[i]!);
    else out.push(list[i - 2]!, list[i - (i % 2 ? 0 : 1)]!, list[i - (i % 2 ? 1 : 0)]!);
  }
  return Uint32Array.from(out);
}
function turned(list: Uint32Array, which: (a: number, b: number, c: number) => boolean): Uint32Array {
  const out = list.slice();
  for (let i = 0; i < out.length; i += 3) if (which(out[i]!, out[i + 1]!, out[i + 2]!)) [out[i + 1], out[i + 2]] = [out[i + 2]!, out[i + 1]!];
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
  /** Keeps only the points a piece uses: many pieces of a file may share one long list. */
  add(p: Piece): void {
    const count = p.positions.length / 3, at = new Int32Array(count).fill(-1), used: number[] = [];
    const indices = p.indices.map((v) => {
      if (v >= count) bad(DAMAGED);
      if (at[v]! < 0) at[v] = used.push(v) - 1;
      return at[v]!;
    });
    const some = (list: Float32Array, n: number): Float32Array => {
      const out = new Float32Array(used.length * n);
      used.forEach((v, i) => { for (let k = 0; k < n; k++) out[n * i + k] = list[n * v + k]!; });
      return out;
    };
    this.pieces.push(used.length === count ? p : { ...p, indices, positions: some(p.positions, 3), ...(p.uv ? { uv: some(p.uv, 2) } : {}), ...(p.colours ? { colours: some(p.colours, 3) } : {}) });
    this.triangles += indices.length / 3;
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

/** Resolve only materials supplied alongside the OBJ. Never fetch external files. */
function readObj(bytes: Uint8Array, mtl: string, images: ReadonlyMap<string, ModelPicture>): ModelFile {
  const library: ModelMaterial[] = [{ colour: [1, 1, 1] }];
  const names = new Map<string, number>(), faces: number[] = [];
  const pictures: ModelPicture[] = [], coords: number[] = [], corners: number[] = [];
  let current = '', active = 0, missing = false;
  for (const line of mtl.split(/\r?\n/)) {
    const [key, ...words] = line.split('#')[0]!.trim().split(/\s+/);
    if (key === 'newmtl') {
      current = words.join(' ');
      if (library.length >= 65536) bad(DAMAGED);
      names.set(current, library.length);
      library.push({ colour: [1,1,1] });
    }
    const material = library[names.get(current) ?? -1];
    if (!material) continue;
    if (key === 'Kd' && words.length >= 3 && words.slice(0,3).every(x => Number.isFinite(Number(x)))) {
      material.colour = [Number(words[0]), Number(words[1]), Number(words[2])];
    } else if (key === 'map_Kd') {
      const image = images.get(words.join(' ').split(/[\\/]/).pop()!.toLowerCase());
      if (!image) missing = true;
      else {
        if (!pictures.includes(image)) pictures.push(image);
        material.picture = pictures.indexOf(image);
      }
    }
  }
  const text = new TextDecoder().decode(bytes);
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const objects: { name: string; start: number }[] = [];
  let materials = false, damaged = 0, curved = false;
  for (let from = 0; from < text.length; ) {
    let to = text.indexOf('\n', from);
    if (to < 0) to = text.length;
    while (text.charCodeAt(from) === 32 || text.charCodeAt(from) === 9) from++;
    const c = text.charCodeAt(from), next = text.charCodeAt(from + 1);
    if ((c === 118 || c === 102) && (next === 32 || next === 9)) {
      let line = text.slice(from + 2, to);
      // A line that goes on in the next one. Only here: a comment or a name may end in a backslash too.
      for (let more = /\\\r?$/; more.test(line) && !line.includes('#') && to < text.length; ) {
        const start = to + 1;
        to = text.indexOf('\n', start);
        if (to < 0) to = text.length;
        line = `${line.replace(more, ' ')}${text.slice(start, to)}`;
      }
      if (line.includes('#')) line = line.slice(0, line.indexOf('#'));
      const w = line.trim().split(/\s+/);
      if (c === 118) {
        positions.push(Number(w[0]), Number(w[1]), Number(w[2]));
        const rgb = w.length >= 6 ? [Number(w[3]), Number(w[4]), Number(w[5])] : [];
        if (rgb.length && rgb.every(Number.isFinite)) {
          while (colours.length < positions.length - 3) colours.push(1);
          colours.push(...rgb.map(toLinear));
        }
      } else {
        const points = positions.length / 3;
        const at = w.map((s) => {
          const n = parseInt(s, 10), i = n < 0 ? points + n : n - 1;
          return i >= 0 && Number.isInteger(i) ? i : bad(DAMAGED);
        });
        if (at.length < 3) damaged++;
        const triangles = polygon(at, positions);
        if (pictures.length) {
          const uv = new Map(at.map((id,k) => {
            const n = Number(w[k]!.split('/')[1]);
            return [id,n < 0 ? coords.length/2+n : n-1];
          }));
          for (const id of triangles) {
            const offset = 2*uv.get(id)!;
            if (!Number.isFinite(coords[offset]) || !Number.isFinite(coords[offset+1])) {
              if (library[active]?.picture !== undefined) missing = true;
              corners.push(0,0);
            } else corners.push(coords[offset]!,coords[offset+1]!);
          }
        }
        for (const i of triangles) indices.push(i);
        while (faces.length < indices.length / 3) faces.push(active);
        if (indices.length > 3 * MODEL_LIMITS.triangles) tooMany(indices.length / 3);
      }
    } else if (pictures.length && c === 118 && next === 116) {
      const [u,v] = text.slice(from+2,to).trim().split(/\s+/).map(Number);
      coords.push(u!,1-v!);
    } else if (c === 111 && (next === 32 || next === 9)) {
      objects.push({ name: text.slice(from + 2, to).trim(), start: indices.length });
    } else if (c === 115 && /^surf\s/.test(text.slice(from, from + 5))) {
      curved = true;
    } else if (c === 117 && text.startsWith('usemtl', from)) {
      active = names.get(text.slice(from+6,to).split('#')[0]!.trim()) ?? 0;
      missing ||= !active;
      materials ||= !!active;
    }
    from = to + 1;
  }
  while (colours.length && colours.length < positions.length) colours.push(1);
  return {
    format: 'obj', objects, positions: Float32Array.from(positions), indices: Uint32Array.from(indices), material: Uint16Array.from(faces), materials: library,
    pictures, ...(corners.length ? { cornerUv: Float32Array.from(corners) } : {}), up: 'y', unitMm: 1, coloured: materials || colours.length > 0, coloursElsewhere: missing, ...(colours.length ? { colours: Float32Array.from(colours) } : {}),
    ...leftOut(damaged > 0 && LEFT_OUT.damaged(damaged), curved && LEFT_OUT.curved),
  };
}

/** Triangles of a face. One with a notch is not simply a fan: that would fold over itself. */
function polygon(at: number[], p: number[]): number[] {
  const simple = at.slice(2).flatMap((c, k) => [at[0]!, at[k + 1]!, c]);
  if (at.length < 4 || at.some((i) => 3 * i >= p.length)) return simple;
  const n = [0, 0, 0];
  at.forEach((i, k) => {
    const j = at[(k + 1) % at.length]!;
    for (let d = 0; d < 3; d++) n[d]! += p[3 * i + ((d + 1) % 3)]! * p[3 * j + ((d + 2) % 3)]! - p[3 * i + ((d + 2) % 3)]! * p[3 * j + ((d + 1) % 3)]!;
  });
  // Seen along the axis the face looks at most, with its outside towards us.
  const size = n.map(Math.abs), axis = size.indexOf(Math.max(...size)), [u, v] = n[axis]! < 0 ? [(axis + 2) % 3, (axis + 1) % 3] : [(axis + 1) % 3, (axis + 2) % 3];
  const flat = at.flatMap((i) => [p[3 * i + u]!, p[3 * i + v]!]);
  const turn = (a: number, b: number, c: number): number => (flat[2 * b]! - flat[2 * a]!) * (flat[2 * c + 1]! - flat[2 * a + 1]!) - (flat[2 * b + 1]! - flat[2 * a + 1]!) * (flat[2 * c]! - flat[2 * a]!);
  if (at.every((_, k) => turn(k, (k + 1) % at.length, (k + 2) % at.length) >= 0)) return simple;
  const list = earcut(flat);
  if (list.length !== 3 * (at.length - 2)) return simple;
  for (let t = 0; t < list.length; t += 3) if (turn(list[t]!, list[t + 1]!, list[t + 2]!) < 0) [list[t + 1], list[t + 2]] = [list[t + 2]!, list[t + 1]!];
  return list.map((k) => at[k]!);
}
const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/* ------------------------------------------------------------------ STL */

/** A triangle without a colour beside ones that have one: as grey as a model without any. */
const PLAIN = toLinear(0.8);
/**
 * The colours of a binary STL, in the two bytes behind each triangle, five bits each. The format has no colours of its own, so there are two ways:
 * VisCAM and SolidView put blue lowest, and the highest bit says that it counts; Magics says "COLOR=" at the beginning, with a colour for all
 * triangles that have the highest bit, and puts red lowest; with nothing behind any triangle all have that one. Null: there are none. `unsure`: something else is there, and it is not taken for a colour.
 */
function stlColours(view: DataView, count: number): { material: Uint16Array; materials: ModelMaterial[] } | 'unsure' | null {
  const head = new TextDecoder('latin1').decode(new Uint8Array(view.buffer, view.byteOffset, 80)), all = head.slice(0, 76).indexOf('COLOR=') + 6, magics = all > 5;
  const at = (i: number): number => view.getUint16(84 + 50 * i + 48, true);
  let signed = 0, bare = 0;
  for (let i = 0; i < count; i++) { const v = at(i); if (v & 0x8000) signed++; else if (v) bare++; }
  if (!magics && (!signed || bare)) return signed ? 'unsure' : null;
  const rest = magics ? [0, 1, 2].map((k) => toLinear(view.getUint8(all + k) / 255)) : [PLAIN, PLAIN, PLAIN];
  const materials: ModelMaterial[] = [], known = new Map<number, number>(), material = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    const v = at(i), own = magics ? !(v & 0x8000) && signed + bare > 0 : !!(v & 0x8000), key = own ? v & 0x7fff : -1;
    let n = known.get(key);
    if (n === undefined) {
      const [low, middle, high] = [0, 5, 10].map((b) => toLinear(((v >> b) & 31) / 31)) as [number, number, number];
      known.set(key, (n = materials.push({ colour: own ? (magics ? [low, middle, high] : [high, middle, low]) : (rest as [number, number, number]) }) - 1));
    }
    material[i] = n;
  }
  return { material, materials };
}

function readStl(bytes: Uint8Array): ModelFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.length >= 84 ? view.getUint32(80, true) : -1, more = bytes.length - 84 - count * 50;
  let positions: Float32Array, damaged = 0, ended = true, colours: ReturnType<typeof stlColours> = null;
  // The length decides: files with numbers sometimes begin with the word "solid" too, and some end with a few bytes more.
  const words = /^\s*solid[^]*?\b(facet|endsolid)\b/i.test(new TextDecoder().decode(bytes.subarray(0, 2000)));
  if (count >= 0 && (more === 0 || !words)) {
    if (more < 0 || more >= 50) bad('This STL file is not complete, or is damaged: the number of triangles in it is not the number it says.');
    tooMany(count);
    positions = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) positions[9 * i + k] = view.getFloat32(84 + 50 * i + 12 + 4 * k, true);
    colours = stlColours(view, count);
  } else {
    const list: number[] = [];
    // Facet by facet, so that one that lost a point does not take those of the next.
    let own: number[] = [];
    const close = (): void => {
      let whole = 0;
      for (; whole + 9 <= own.length; whole += 9) { const nine = own.slice(whole, whole + 9); if (nine.every(Number.isFinite)) for (const v of nine) list.push(v); else damaged++; }
      if (whole < own.length) damaged++;
      own = [];
    };
    for (const m of new TextDecoder().decode(bytes).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)|\b(?:end)?(?:facet|solid)\b/gi)) {
      if (m[1] !== undefined) { own.push(Number(m[1]), Number(m[2]), Number(m[3])); ended = false; continue; }
      close();
      if (/^endsolid$/i.test(m[0])) ended = true;
    }
    // What was cut off with the end of the file is told once, not as damage too.
    const before = damaged;
    close();
    if (!ended) damaged = before;
    if (!list.length) bad('This is not a complete STL file.');
    tooMany(list.length / 9);
    positions = Float32Array.from(list);
  }
  const painted = colours !== 'unsure' && colours;
  return {
    format: 'stl', positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), ...(painted || { material: new Uint16Array(positions.length / 9), materials: [{ colour: [1, 1, 1] }] }),
    pictures: [], up: 'z', unitMm: 1, coloured: !!painted, ...leftOut(colours === 'unsure' && LEFT_OUT.colours, !ended && LEFT_OUT.early, damaged > 0 && LEFT_OUT.damaged(damaged)),
  };
}
