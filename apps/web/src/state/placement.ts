/**
 * Where a thing dropped on the 3D view goes (W-07). One plan is made from the pointer, used both to
 * draw the preview while dragging and to place the object on the drop, so the two always agree.
 *
 * Modes:
 * - auto: the face under the pointer, else the build plate.
 * - selected: only the selected object, even when something is in front of it (the explicit target
 *   when Auto would pick the wrong one).
 * - workplane: the active workplane (the build plate when none is set).
 * - free: the exact point under the pointer, upright and off the grid.
 *
 * Stamp artwork always sits on a stamp's artwork base (the manufacturing standard), so for it
 * "selected" means the selected stamp and the other modes mean the stamp under the pointer.
 */
import { mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { primitiveDefs, primitiveLocalBounds, restOnFace, rootOf, transformToMatrix, workplaneTransform, type NodeId, type PrimitiveKind, type Project, type StampNode, type Transform, type Workplane } from '@charm-studio/document';
import { artworkPointFromWorld, worldPointFromArtwork, type XY } from './artworkFrame';

export type PlaceMode = 'auto' | 'selected' | 'workplane' | 'free';
export const PLACE_MODES: readonly { id: PlaceMode; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'On the face under the pointer, else on the build plate' },
  { id: 'selected', label: 'Selected object', hint: 'Only on the selected object, even behind others' },
  { id: 'workplane', label: 'Workplane', hint: 'On the active workplane (the build plate when none is set)' },
  { id: 'free', label: 'Free', hint: 'At the exact point under the pointer, upright, off the grid' },
];

export interface Pointer { clientX: number; clientY: number }
export interface Hit { id: NodeId; point: Vec3; normal: Vec3 }
/** The parts of the viewport a plan needs (a stub in tests). */
export interface Picker {
  pick(e: Pointer, includeHoles?: boolean, only?: NodeId | null): Hit | null;
  pickPlane(e: Pointer, origin: Vec3, normal: Vec3): Vec3 | null;
}

const PLATE: Workplane = { origin: [0, 0, 0], normal: [0, 0, 1], xDir: [1, 0, 0] };

/** The object "Selected" aims at: the last selected one, by its top-level object. */
function selectedRoot(p: Project, selection: readonly NodeId[]): NodeId | null {
  const id = selection[selection.length - 1];
  return id && p.nodes[id] ? rootOf(p, id) : null;
}

// ---------------------------------------------------------------- stamp artwork

export type ArtTarget = { ok: true; stamp: StampNode; at: XY } | { ok: false; reason: string };

export function artTarget(vp: Picker, e: Pointer, p: Project, selection: readonly NodeId[], mode: PlaceMode): ArtTarget {
  let t: { stamp: StampNode; at: XY } | null;
  if (mode === 'selected') {
    const root = selectedRoot(p, selection);
    const stamp = root ? p.nodes[root] : undefined;
    if (stamp?.kind !== 'stamp') return { ok: false, reason: 'Select a stamp first, or place with Auto' };
    // Through the pointer onto that stamp's artwork base itself, whatever is in front of it.
    const origin = worldPointFromArtwork(p, stamp, [0, 0]);
    const normal = vec3.normalize(vec3.sub(worldPointFromArtwork(p, stamp, [0, 0], 1), origin));
    const point = vp.pickPlane(e, origin, normal);
    t = point ? artworkPointFromWorld(p, stamp.id, point) : null;
    if (!t || !insideOutline(stamp, t.at)) return { ok: false, reason: `Drop on ${stamp.name}` };
  } else {
    const hit = vp.pick(e, false);
    t = hit ? artworkPointFromWorld(p, hit.id, hit.point) : null;
    if (!t) return { ok: false, reason: 'Drop on a stamp' };
  }
  return t.stamp.locked ? { ok: false, reason: `${t.stamp.name} is locked` } : { ok: true, ...t };
}

/** Whether an artwork point is inside the stamp's outline (even-odd over every ring). */
export function insideOutline(stamp: StampNode, [x, y]: XY): boolean {
  let inside = false;
  for (const g of stamp.artwork.silhouette) {
    for (const r of [g.outer, ...g.holes]) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[i]!, b = r[j]!;
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
    }
  }
  return inside;
}

// ---------------------------------------------------------------- basic shapes

export type ShapePlan =
  /** On a face: the kernel resolves the exact face before the object is made. */
  | { ok: true; on: 'face'; hit: Hit; label: string }
  | { ok: true; on: 'plane'; transform: Transform; label: string }
  | { ok: false; reason: string };

export interface ShapeOptions {
  mode: PlaceMode;
  /** Gap between the surface and the object, along the surface's normal (mm). */
  offsetMm: number;
  /** Grid step for points on a plane; null = off (Snap off, or Alt held). */
  snapMm: number | null;
}

export function shapePlan(vp: Picker, e: Pointer, p: Project, selection: readonly NodeId[], kind: PrimitiveKind, o: ShapeOptions): ShapePlan {
  const name = (id: NodeId) => p.nodes[rootOf(p, id)]?.name ?? 'object';
  if (o.mode === 'selected') {
    const root = selectedRoot(p, selection);
    if (!root) return { ok: false, reason: 'Select an object first, or place with Auto' };
    const hit = vp.pick(e, false, root);
    return hit ? { ok: true, on: 'face', hit, label: name(hit.id) } : { ok: false, reason: `Drop on ${name(root)}` };
  }
  const hit = o.mode === 'workplane' ? null : vp.pick(e, false);
  if (hit && o.mode === 'auto') return { ok: true, on: 'face', hit, label: name(hit.id) };
  if (o.mode === 'free') {
    const at = hit?.point ?? vp.pickPlane(e, PLATE.origin, PLATE.normal);
    if (!at) return { ok: false, reason: 'Drop on the plate or an object' };
    return { ok: true, on: 'plane', transform: restOnFace([at[0], at[1], at[2] + o.offsetMm], [0, 0, 1], localBounds(kind), [false, false, false]), label: 'free' };
  }
  // Auto over empty space is the build plate; Workplane is the active workplane.
  const wp = o.mode === 'workplane' ? p.settings.workplane ?? PLATE : PLATE;
  const at = vp.pickPlane(e, wp.origin, wp.normal);
  if (!at) return { ok: false, reason: 'Drop on the plate' };
  const x = vec3.normalize(wp.xDir), y = vec3.cross(vec3.normalize(wp.normal), x), d = vec3.sub(at, wp.origin);
  const snap = (v: number) => (o.snapMm ? Math.round(v / o.snapMm) * o.snapMm : v);
  return {
    ok: true, on: 'plane', label: wp === PLATE ? 'build plate' : 'workplane',
    transform: workplaneTransform(wp, [snap(vec3.dot(d, x)), snap(vec3.dot(d, y)), o.offsetMm]),
  };
}

const localBounds = (kind: PrimitiveKind): Aabb => primitiveLocalBounds(kind, primitiveDefs[kind].defaults);

/** The footprint of a new shape at `t`: its base rectangle in world space. */
export function footprint(kind: PrimitiveKind, t: Transform): Vec3[] {
  const b = localBounds(kind), m = transformToMatrix(t), z = b.min[2];
  return ([[b.min[0], b.min[1], z], [b.max[0], b.min[1], z], [b.max[0], b.max[1], z], [b.min[0], b.max[1], z]] as Vec3[]).map((q) => mat4.transformPoint(m, q));
}
