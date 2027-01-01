/**
 * Text on the surface of a part (docs/design/TEXT_ON_MODEL.md). The part's triangles hold the letters, so everything that reads a mesh (the
 * view, printing, saving to a file, cutting it apart) needs to know nothing about them. Beside them the part keeps the texts themselves, to be
 * changed later, and the little that is needed to have the model back just as it was without any.
 */
import { newId } from '@charm-studio/core';
import { modelTextDefaults } from '@charm-studio/defaults';
import { fromBase64, toBase64 } from './imported';
import { meshSize, packed, triangles } from './mesh';
import { validateProfile, type ProfileRegion } from './profile';
import type { DocumentStore } from './store';
import { validateTextSpec, type TextSpec } from './text';
import type { Vec3 } from '@charm-studio/core';
import type { MeshNode, NodeId, PaintedColour, Project, SceneNode } from './types';

export interface ModelText {
  id: string;
  text: TextSpec;
  /** The name of a drawing that is here instead of words. Of `text` only the size counts then: the height of the drawing. */
  drawing?: string;
  /** The outlines the font gave, mm: x along the line, y up, 0, 0 at the place. */
  regions: ProfileRegion[];
  /** On the model without any text and the way it looks there, both in the part's own coordinates. */
  point: Vec3;
  normal: Vec3;
  turnDeg: number;
  raised: boolean;
  depthMm: number;
  /** Its colour: a number in `paint.colours` of the part. Null: the colours of the model under it. */
  ink: number | null;
  /** Laid on for a part that is shown mirrored. */
  mirrored?: boolean;
}

/** The model without its texts. Its points and triangles come first in the mesh; `drop` are the triangles that made way for letters. */
export interface PlainMesh {
  points: number;
  triangles: number;
  /** Four numbers for each: which triangle, and its three points. 32 bit, as base64. */
  drop: string;
  /** Their colours, when the model had some. */
  of?: string;
  /** How many of the part's colours are the model's own; 0 when it had none. */
  colours: number;
  /** Tells whether the triangles are still the ones the texts were made on. */
  sum: number;
  /** The part of the editor it was before the first text, itself first. It comes back when the last text goes. */
  was?: SceneNode[];
}
export interface MeshTexts {
  list: ModelText[];
  plain: PlainMesh;
  /** The part was stretched in one direction: the letters are to be made again in their own shape. */
  stretched?: true;
}

export type Ink = PaintedColour;
/** A text as it is asked for, with its colour itself. */
export type WantedText = Omit<ModelText, 'ink'> & { colour: Ink | null };

type Shape = Pick<MeshNode, 'positions' | 'indices'>;
const DIGITS = '0123456789abcdef';

/** A short number for a long mesh (FNV-1a). */
export function meshSum({ positions, indices }: Shape): number {
  let h = 0x811c9dc5;
  for (const s of [positions, indices]) for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export interface Plain { positions: Float32Array; indices: Uint32Array; /** A colour digit per triangle; null when the model has none. */ of: string | null; colours: Ink[] }

/** The model without its texts. Null when its triangles were changed since: then the letters have become part of the model. */
export function plainMesh(node: MeshNode): Plain | null {
  const { positions, indices } = triangles(node), t = node.texts;
  if (!t) return { positions, indices, of: node.paint?.of ?? null, colours: node.paint?.colours.map((c) => ({ ...c })) ?? [] };
  const { points, triangles: count, drop, of, colours, sum } = t.plain, gone = new Uint32Array(fromBase64(drop).buffer);
  if (points * 3 > positions.length || count * 3 > indices.length || meshSum(node) !== sum) return null;
  const own = indices.slice(0, 3 * count), paint = colours ? [...node.paint!.of.slice(0, count)] : null;
  for (let i = 0; i < gone.length; i += 4) {
    own.set(gone.subarray(i + 1, i + 4), 3 * gone[i]!);
    if (paint) paint[gone[i]!] = of![i / 4]!;
  }
  return { positions: positions.slice(0, 3 * points), indices: own, of: paint && paint.join(''), colours: colours ? node.paint!.colours.slice(0, colours).map((c) => ({ ...c })) : [] };
}

/** The texts of a part with their colours. */
export const textsOf = (node: SceneNode | undefined): WantedText[] => node?.kind === 'mesh' && node.texts ? node.texts.list.map(({ ink, ...t }) => ({ ...t, colour: ink === null ? null : node.paint?.colours[ink] ?? null })) : [];

/** What cutting the letters gave (`makeTexts` of packages/mesh). */
export interface CutTexts { drop: Uint32Array; points: Float32Array; faces: Uint32Array; from: Uint32Array; text: Int32Array; /** For each text: how much of it lies on which triangle of the model. */ under: readonly ReadonlyMap<number, number>[] }
export type Texted = Shape & Pick<MeshNode, 'paint' | 'texts'>;

/** Model and letters in one. `body`: the colour of the part, for a model without colours of its own. `list`: the texts that were cut, in that order. */
export function bakeTexts(plain: Plain, cut: CutTexts, list: readonly WantedText[], body: Ink, was?: readonly SceneNode[]): Texted {
  const { drop, points, faces, from, text, under: on } = cut, count = plain.indices.length / 3, n = drop.length, more = faces.length / 3 - n;
  const positions = new Float32Array(plain.positions.length + points.length), indices = new Uint32Array(plain.indices.length + 3 * more);
  positions.set(plain.positions); positions.set(points, plain.positions.length);
  indices.set(plain.indices);
  for (let i = 0; i < n; i++) indices.set(faces.subarray(3 * i, 3 * i + 3), 3 * drop[i]!);
  indices.set(faces.subarray(3 * n), plain.indices.length);

  const colours = plain.of === null ? [{ ...body }] : plain.colours.map((c) => ({ ...c })), first = colours.length;
  let full = false;
  const inks = list.map(({ colour }) => {
    if (!colour) return null;
    const same = (c: Ink): boolean => c.filamentId === colour.filamentId && (colour.filamentId !== null || c.hex === colour.hex);
    let i = colours.findIndex((c, k) => k >= first && same(c));
    // A colour of its own, so that a new filament for the model leaves the text as it is. In a full palette it shares the model's.
    if (i < 0) i = colours.length < 16 ? colours.push({ ...colour }) - 1 : colours.findIndex(same);
    if (i < 0) full = true;
    return i;
  });
  if (full) throw new Error('A part can have 16 colors at most. Give this text a color that is there already.');
  const inked = inks.some((i) => i !== null), painted = plain.of !== null || inked;
  let of = '';
  if (painted) {
    // In the colour of the part a text takes the one there is most of under it: the painted line of a pleat would run on over the letters in shreds.
    const under = list.map(() => new Map<string, number>());
    if (plain.of !== null) on.forEach((m, k) => { for (const [t, mm2] of m) { const d = plain.of![t]!; under[k]!.set(d, (under[k]!.get(d) ?? 0) + mm2); } });
    const most = under.map((m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0]);
    const digits = (plain.of ?? '0'.repeat(count)).split(''), digit = (i: number): string => { const ink = text[i]! >= 0 ? inks[text[i]!]! : null; return ink === null ? (text[i]! >= 0 ? most[text[i]!] : undefined) ?? plain.of?.[from[i]!] ?? '0' : DIGITS[ink]!; };
    for (let i = 0; i < n; i++) digits[drop[i]!] = digit(i);
    for (let i = n; i < n + more; i++) digits.push(digit(i));
    of = digits.join('');
  }
  const gone = new Uint32Array(4 * n);
  for (let i = 0; i < n; i++) { gone[4 * i] = drop[i]!; gone.set(plain.indices.subarray(3 * drop[i]!, 3 * drop[i]! + 3), 4 * i + 1); }
  const shape = { positions: packed(positions), indices: packed(indices) };
  return {
    ...shape,
    ...(painted && { paint: { of, colours } }),
    texts: {
      list: list.map(({ colour: _, ...t }, i) => ({ ...t, ink: inks[i]! })),
      plain: { points: plain.positions.length / 3, triangles: count, drop: toBase64(new Uint8Array(gone.buffer)), ...(plain.of !== null && { of: Array.from(drop, (t) => plain.of![t]!).join('') }), colours: plain.of === null ? 0 : plain.colours.length, sum: meshSum(shape), ...(was?.length && { was: [...was] }) },
    },
  };
}

/** A part of the editor and all that is in it, to be kept beside its triangles. */
export function partAndInside(project: Project, id: NodeId): SceneNode[] {
  const n = project.nodes[id];
  return n ? [n, ...(n.kind === 'group' ? n.childIds.flatMap((c) => partAndInside(project, c)) : [])] : [];
}

/** Puts the texted triangles in place of what the part was: a mesh, or a part of the editor that becomes one. */
export function putTexts(store: DocumentStore, id: NodeId, texted: Texted, label: string, opts: { coalesceKey?: string; amendLast?: boolean } = {}): void {
  store.transact(label, (d) => {
    const n = d.nodes[id];
    if (!n || n.parentId !== null) throw new Error('This part is not there any more.');
    const { paint, texts, ...shape } = texted;
    if (n.kind === 'mesh') {
      Object.assign(n, shape);
      if (paint) n.paint = paint; else delete n.paint;
      if (texts) n.texts = texts; else delete n.texts;
      return;
    }
    for (const s of partAndInside(d as Project, id)) if (s.id !== id) delete d.nodes[s.id];
    const { support, brim, seam, ironing, name, transform, visible, locked, role, color, filamentId } = n;
    const next: MeshNode = { id, kind: 'mesh', parentId: null, name, transform, visible, locked, role, color, ...shape, ...(paint && { paint }), ...(texts && { texts }) };
    d.nodes[id] = Object.assign(next, Object.fromEntries(Object.entries({ support, brim, seam, ironing, filamentId }).filter(([, v]) => v !== undefined)));
  }, opts);
}

/** Takes all texts off a part. A part of the editor is itself again; a model has the triangles and colours it had. */
export function takeTextsOff(store: DocumentStore, id: NodeId, label = 'Delete text', opts: { coalesceKey?: string } = {}): void {
  const node = store.project.nodes[id];
  if (node?.kind !== 'mesh' || !node.texts) return;
  const plain = plainMesh(node), { was } = node.texts.plain;
  if (!plain) throw new Error('This model was changed after the text was made, so the text is part of it now.');
  store.transact(label, (d) => {
    const n = d.nodes[id] as MeshNode, { support, brim, seam, ironing, name, visible, locked, role, color, filamentId } = n, slots = new Set(d.printing.filaments.map((f) => f.id));
    // What was chosen for the body of a part that had one colour stays chosen.
    const body = node.texts!.plain.colours ? filamentId : n.paint?.colours[0]?.filamentId ?? filamentId;
    if (!was) {
      n.positions = packed(plain.positions); n.indices = packed(plain.indices);
      if (plain.of !== null) n.paint = { of: plain.of, colours: plain.colours }; else delete n.paint;
      if (body !== undefined) n.filamentId = body;
      delete n.texts;
      return;
    }
    // A copy of the part has a name of its own for everything inside it.
    const names = new Map(was.map((s, i) => [s.id, i ? (d.nodes[s.id] ? newId() : s.id) : id]));
    was.forEach((s, i) => {
      const own = structuredClone(s) as SceneNode;
      own.id = names.get(s.id)!;
      own.parentId = i ? names.get(s.parentId!)! : null;
      if (own.kind === 'group') own.childIds = own.childIds.map((c) => names.get(c)!);
      if (own.filamentId && !slots.has(own.filamentId)) own.filamentId = null;
      if (!i) Object.assign(own, { name, transform: structuredClone(node.transform), visible, locked, role, color }, Object.fromEntries(Object.entries({ support, brim, seam, ironing, filamentId: body }).filter(([, v]) => v !== undefined)));
      d.nodes[own.id] = own;
    });
  }, opts);
}

/**
 * The texts of a mesh that is made larger or smaller. The same in all directions: the letters grow with it, as long as each text is still one
 * that can be saved and changed. Otherwise they are to be made again. `was`: the part of the editor in its new size, when it has one.
 * Null when the mesh was changed after its texts: they are part of it now, and stay that.
 */
export function resizedTexts(node: MeshNode, f: Sides, shape: Shape, was?: readonly SceneNode[]): MeshTexts | null {
  const texts = node.texts!;
  if (meshSum(node) !== texts.plain.sum) return null;
  const moved = movedTexts(texts.list, f), grown = grownTexts(moved, f), { was: _, ...plain } = texts.plain;
  return { list: grown ?? moved, plain: { ...plain, sum: meshSum(shape), ...(was && { was: [...was] }) }, ...((!grown || texts.stretched) && { stretched: true as const }) };
}
type Sides = readonly [number, number, number];
/** Texts on a model that is stretched: their places go along, their letters do not. */
export function movedTexts<T extends { point: Vec3; normal: Vec3 }>(list: readonly T[], f: Sides): T[] {
  return list.map((t): T => {
    const point = t.point.map((v, d) => v * f[d]!) as Vec3, way = t.normal.map((v, d) => v / f[d]!), l = Math.hypot(...way);
    return { ...t, point, normal: way.map((v) => v / l) as Vec3 };
  });
}
/** The letters grown along with the model. Null when they cannot be. */
function grownTexts(moved: readonly ModelText[], f: Sides): ModelText[] | null {
  const even = Math.abs(f[0] - f[1]) < 1e-9 * f[0] && Math.abs(f[0] - f[2]) < 1e-9 * f[0], k = f[0], { capHeightMm: caps, depthMm: deep } = modelTextDefaults.limits, ring = (r: ProfileRegion['outer']): ProfileRegion['outer'] => r.map(([x, y]) => [x * k, y * k]);
  if (!even) return null;
  const grown = moved.map((t): ModelText => ({ ...t, depthMm: t.depthMm * k, regions: t.regions.map((g) => ({ outer: ring(g.outer), holes: g.holes.map(ring) })), text: { ...t.text, capHeightMm: t.text.capHeightMm * k, letterSpacingMm: t.text.letterSpacingMm * k } }));
  return grown.every((t) => t.text.capHeightMm <= caps[1] && t.text.capHeightMm >= caps[0] && t.depthMm <= deep[1] && t.depthMm >= deep[0] && !validateTextSpec(t.text) && !validateProfile(t.regions, 1)) ? grown : null;
}

/** The sizes a part was asked to have when its letters had to be made again, null along a side nobody changed. Beside the texts, not in the design: it only matters until they are made. */
const asked = new WeakMap<MeshTexts, Sizes>();
export type Sizes = readonly (number | null)[];
export const askedSize = (texts: MeshTexts | undefined): Sizes | null => (texts?.stretched && asked.get(texts)) || null;
export const askSize = (texts: MeshTexts, size: Sizes): void => void asked.set(texts, size);

/**
 * How much the model itself has to grow for the whole part to be `f` times as large, when raised letters on it keep their height: a block of 10
 * with letters of 1 is 22 as a block of 21. Exact where the letters stand on a flat side; `inSize` of the worker does the rest.
 */
export function bareFactors(node: MeshNode, f: Sides): Sides {
  const { list, plain, stretched, } = node.texts!;
  if (meshSum(node) !== plain.sum) return f;
  const moved = movedTexts(list, f), grown = grownTexts(moved, f);
  if (grown && !stretched) return f;
  const bare = plainMesh(node);
  if (!bare) return f;
  const p = bare.positions, now = meshSize(node), least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
  for (const i of bare.indices) for (let d = 0; d < 3; d++) {
    const v = p[3 * i + d]!;
    least[d] = Math.min(least[d]!, v);
    most[d] = Math.max(most[d]!, v);
  }
  return f.map((k, d) => {
    if (k === 1) return 1;
    // What can be the end of the part along this side: a place that grows along, and what stands on it and does not.
    const ends = [[least[d]!, 0], [most[d]!, 0], ...(grown ?? moved).flatMap((t, i) => (t.raised ? [[list[i]!.point[d]!, t.depthMm * t.normal[d]!]] : []))];
    let g = Infinity;
    for (const [u, c] of ends) for (const [v, e] of ends) if (u! > v!) g = Math.min(g, (now[d]! * k - (c! - e!)) / (u! - v!));
    if (!(g > 0)) throw new Error('The raised letters alone are higher than that. Choose a larger size, or make them lower.');
    return g;
  }) as unknown as Sides;
}

const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && v >= lo && v <= hi;
const vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => num(x, -1e6, 1e6));

/** Structure of the texts of a mesh from a file. `wasOk` looks at the part it was before. */
export function validateMeshTexts(node: MeshNode, wasOk: (nodes: SceneNode[]) => boolean): string | null {
  const t = node.texts as unknown as MeshTexts, bad = 'The text on a model is damaged';
  if (typeof t !== 'object' || t === null || !Array.isArray(t.list) || !t.list.length || t.list.length > 1000 || typeof t.plain !== 'object' || t.plain === null) return bad;
  const p = t.plain, whole = (v: unknown, hi: number): boolean => Number.isInteger(v) && num(v, 0, hi), points = node.positions.length / 16, count = node.indices.length / 16;
  if (!whole(p.points, points) || !whole(p.triangles, count) || !whole(p.colours, node.paint?.colours.length ?? 0) || !whole(p.sum, 0xffffffff) || typeof p.drop !== 'string') return bad;
  if (t.stretched !== undefined && t.stretched !== true) return bad;
  let gone: Uint32Array;
  try { gone = new Uint32Array(fromBase64(p.drop).buffer); } catch { return bad; }
  if (gone.length % 4 || gone.some((v, i) => v >= (i % 4 ? p.points : p.triangles))) return bad;
  if (p.colours ? typeof p.of !== 'string' || p.of.length !== gone.length / 4 || [...p.of].some((c) => !(DIGITS.indexOf(c) >= 0 && DIGITS.indexOf(c) < p.colours)) : p.of !== undefined) return bad;
  for (const x of t.list) {
    if (typeof x !== 'object' || x === null || typeof x.id !== 'string' || !x.id || x.id.length > 100 || !vec(x.point) || !vec(x.normal) || !(Math.abs(Math.hypot(...x.normal) - 1) < 1e-3) || !num(x.turnDeg, -360, 360) || typeof x.raised !== 'boolean' || !num(x.depthMm, 0.001, 1000)) return bad;
    if (x.drawing !== undefined && (typeof x.drawing !== 'string' || !x.drawing || x.drawing.length > 200)) return bad;
    if ((x.mirrored !== undefined && typeof x.mirrored !== 'boolean') || !(x.ink === null || (node.paint && whole(x.ink, node.paint.colours.length - 1)))) return bad;
    const e = validateTextSpec(x.text) ?? validateProfile(x.regions, 1);
    if (e) return e;
  }
  // Without the part from before the text still works; only the way back to that part is gone.
  if (p.was !== undefined && !(Array.isArray(p.was) && p.was.length && wasOk(p.was))) delete p.was;
  return null;
}
