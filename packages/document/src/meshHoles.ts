/**
 * Holes for hardware in an opened model (W-86, docs/design/MECHANICAL.md). As with a text on a model the triangles have the holes in them, so
 * everything that reads a mesh needs to know nothing about them, and beside them the part keeps the holes themselves and the little that is
 * needed to have the model back without any.
 *
 * Texts and holes do not know of each other: whichever was put on later sees the earlier as part of the model, and takes it along. When the
 * later ones are taken off, the triangles are the ones from before again, and the earlier ones can be changed again.
 */
import { packed } from './mesh';
import { validateHole, type HardwareHole } from './mechanical';
import { bakeTexts, meshSum, plainMesh, type CutTexts, type Ink, type Plain, type PlainMesh } from './modelText';
import { fromBase64 } from './imported';
import type { DocumentStore } from './store';
import { isMirrored } from './transform';
import type { Vec3 } from '@charm-studio/core';
import type { MeshNode, NodeId, SceneNode } from './types';

export type MeshHole = HardwareHole & { id: string };
export interface MeshHoles {
  list: MeshHole[];
  plain: PlainMesh;
  /** The part was made larger or smaller: a hole for an M3 screw is to be one again. */
  stretched?: true;
  /** Its threads run the other way round, because the model is mirrored: seen on the plate they are ordinary ones. */
  left?: true;
}
export type Holed = Pick<MeshNode, 'positions' | 'indices' | 'paint' | 'holes'>;

/** A mesh as if its holes were its texts, for what is the same for both. */
export const asTexted = (n: MeshNode): MeshNode => { const { texts: _, holes, ...bare } = n; return holes ? { ...bare, texts: { list: [], plain: holes.plain } } : bare; };

/** The model without its holes. Null when its triangles were changed since: then the holes have become part of the model. */
export const withoutHoles = (n: MeshNode): Plain | null => plainMesh(asTexted(n));

/** The holes of an opened model that can still be changed. */
export function holesOf(n: SceneNode | undefined): MeshHole[] {
  if (n?.kind !== 'mesh' || !n.holes) return [];
  // Adding up a large model takes a while, and the view asks often. A part in a design never changes in place.
  let list = living.get(n);
  if (!list) living.set(n, list = meshSum(n) === n.holes.plain.sum ? n.holes.list : []);
  return list;
}
const living = new WeakMap<MeshNode, MeshHole[]>();

/** Model and holes in one. `cut`: what `cutHoles` of packages/mesh gave. */
export function bakeHoles(plain: Plain, cut: Omit<CutTexts, 'under'>, list: readonly MeshHole[], body: Ink, left = false): Holed {
  const { texts, ...shape } = bakeTexts(plain, { ...cut, under: [] }, [], body);
  return { ...shape, holes: { list: list.map((h) => ({ ...h })), plain: texts!.plain, ...(left && { left: true as const }) } };
}

/** Whether the model was mirrored, by itself or with its group, after its threads were cut: they are to be made again, or no ordinary bolt goes in. */
export function threadsTurned(nodes: Readonly<Record<NodeId, SceneNode>>, n: SceneNode): n is MeshNode & { holes: MeshHoles } {
  return n.kind === 'mesh' && !!n.holes?.list.some((h) => h.type === 'threaded') && !!n.holes.left !== isMirrored(nodes, n.id);
}

/** Puts the triangles with the holes in place of what the model was. */
export function putHoles(store: DocumentStore, id: NodeId, made: Holed, label: string, opts: { coalesceKey?: string; amendLast?: boolean } = {}): void {
  store.transact(label, (d) => {
    const n = d.nodes[id];
    if (n?.kind !== 'mesh') throw new Error('This part is not there any more.');
    n.positions = made.positions; n.indices = made.indices; n.holes = made.holes;
    if (made.paint) n.paint = made.paint; else delete n.paint;
  }, opts);
}

/** Takes all holes out of a model: it has the triangles and colours it had. */
export function takeHolesOut(store: DocumentStore, id: NodeId, label = 'Delete hole'): void {
  const node = store.project.nodes[id];
  if (node?.kind !== 'mesh' || !node.holes) return;
  const plain = withoutHoles(node);
  if (!plain) throw new Error('This model was changed after the hole was made, so the hole is part of it now.');
  store.transact(label, (d) => {
    const n = d.nodes[id] as MeshNode;
    n.positions = packed(plain.positions); n.indices = packed(plain.indices);
    if (plain.of !== null) n.paint = { of: plain.of, colours: plain.colours }; else delete n.paint;
    delete n.holes;
  });
}

/** The holes of a mesh that is made larger or smaller: they move along and are to be made again in their own size. Null when they are part of the model. */
export function resizedHoles(node: MeshNode, f: readonly [number, number, number], shape: Pick<MeshNode, 'positions' | 'indices'>): MeshHoles | null {
  const { list, plain, left } = node.holes!;
  if (meshSum(node) !== plain.sum) return null;
  return {
    list: list.map((h) => { const way = h.normal.map((v, d) => v / f[d]!), l = Math.hypot(...way); return { ...h, point: h.point.map((v, d) => v * f[d]!) as Vec3, normal: way.map((v) => v / l) as Vec3 }; }),
    plain: { ...plain, sum: meshSum(shape) }, stretched: true, ...(left && { left }),
  };
}

/** Whether what a file says about the holes of a mesh can be used. Without it the model is the same, its holes are part of it. */
export function soundHoles(node: MeshNode): boolean {
  const h = node.holes as unknown as MeshHoles;
  if (typeof h !== 'object' || h === null || !Array.isArray(h.list) || !h.list.length || h.list.length > 1000 || typeof h.plain !== 'object' || h.plain === null || (h.stretched !== undefined && h.stretched !== true) || (h.left !== undefined && h.left !== true)) return false;
  const p = h.plain, whole = (v: unknown, hi: number): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= hi, count = node.indices.length / 16;
  if (!whole(p.points, node.positions.length / 16) || !whole(p.triangles, count) || !whole(p.colours, node.paint?.colours.length ?? 0) || !whole(p.sum, 0xffffffff) || typeof p.drop !== 'string' || p.was !== undefined) return false;
  let gone: Uint32Array;
  try { gone = new Uint32Array(fromBase64(p.drop).buffer); } catch { return false; }
  if (gone.length % 4 || gone.some((v, i) => v >= (i % 4 ? p.points : p.triangles))) return false;
  if (p.colours ? typeof p.of !== 'string' || p.of.length !== gone.length / 4 || [...p.of].some((c) => { const k = '0123456789abcdef'.indexOf(c); return k < 0 || k >= p.colours; }) : p.of !== undefined) return false;
  const ids = new Set(h.list.map((x) => x?.id));
  return ids.size === h.list.length && h.list.every((x) => typeof x.id === 'string' && !!x.id && x.id.length <= 100 && validateHole(x) === null);
}
