/**
 * Where a thing carried or dropped on the 3D view goes (W-07, W-17). One plan is made from the
 * pointer, used both to draw the preview and to place the object, so the two always agree.
 *
 * Modes:
 * - auto: the surface under the pointer, whichever it is, else the build plate.
 * - selected: only the selected object, even when something is in front of it (the explicit target
 *   when Auto would pick the wrong one).
 * - workplane: the active workplane (the build plate when none is set).
 * - free: the exact point under the pointer, upright and off the grid.
 *
 * A surface kept by the user comes before every mode.
 *
 * Artwork on a stamp's artwork face becomes part of the stamp's picture and lies on its artwork
 * base (the manufacturing standard). On any other surface it is a raised solid of its own.
 */
import { mat4, vec3, type Vec3 } from '@charm-studio/core';
import { faceAxes, primitiveDefs, primitiveLocalBounds, rootOf, worldMatrix, type NodeId, type PrimitiveKind, type Project, type StampNode, type Transform, type Workplane } from '@charm-studio/document';
import { artworkPointFromWorld, stampOf, worldPointFromArtwork, type XY } from './artworkFrame';
import { fromFace, snapOnFace, standing, standOn, toFace, type Body, type FaceSnap, type SnapFace } from './faceSnap';

export type PlaceMode = 'auto' | 'selected' | 'workplane' | 'free';
export const PLACE_MODES: readonly { id: PlaceMode; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'On any surface you point at, else on the build plate' },
  { id: 'selected', label: 'Selected object', hint: 'Only on the selected object, even behind others' },
  { id: 'workplane', label: 'Workplane', hint: 'On the active workplane (the build plate when none is set)' },
  { id: 'free', label: 'Free', hint: 'At the exact point under the pointer, upright, off the grid' },
];

export interface Pointer { clientX: number; clientY: number }
export interface Hit { id: NodeId; point: Vec3; normal: Vec3; /** The surface's own normal, smooth over facets. */ smooth?: Vec3; vertex?: number }
/** The parts of the viewport a plan needs (a stub in tests). */
export interface Picker {
  pick(e: Pointer, includeHoles?: boolean, only?: NodeId | null, except?: NodeId | null): Hit | null;
  /** Every surface along the view ray, nearest first. */
  pickAll?(e: Pointer, only?: NodeId | null, except?: NodeId | null): Hit[];
  pickPlane(e: Pointer, origin: Vec3, normal: Vec3): Vec3 | null;
  /** Millimetres one screen pixel covers at a point; without it nothing limits how far a snap pulls. */
  mmPerPixel?(at: Vec3): number;
}

/** Slack for a pick on the display mesh, mm. */
const BASE_SLACK = 0.05;
const PLATE: Workplane = { origin: [0, 0, 0], normal: [0, 0, 1], xDir: [1, 0, 0] };

/**
 * A surface something can be put on. Kept (held with a key, or stepped to), it stays the target
 * while the pointer moves on; the shape then follows the pointer along that surface.
 */
export interface Surface {
  /** Names the face and its geometry and place; "plate" for the build plate. */
  key: string;
  /** Where the surface was met; null for the build plate. */
  hit: Hit | null;
}
export const PLATE_SURFACE: Surface = { key: 'plate', hit: null };

/** The object "Selected" aims at: the last selected one, by its top-level object. */
function selectedRoot(p: Project, selection: readonly NodeId[]): NodeId | null {
  const id = selection[selection.length - 1];
  return id && p.nodes[id] ? rootOf(p, id) : null;
}

/** A surface in plain words, from its outward direction. */
export function surfaceWord(normal: Vec3, flat = true): string {
  const z = vec3.normalize(normal)[2];
  if (!flat) return 'round side';
  if (z > 0.999) return 'top';
  if (z < -0.999) return 'underside';
  return Math.abs(z) < 0.02 ? 'side' : z > 0 ? 'slope' : 'sloped underside';
}

// ---------------------------------------------------------------- stamp artwork

/** The stamp whose artwork face was hit: its flat top, or raised artwork standing on it. */
export function artworkFaceAt(p: Project, hit: Hit): StampNode | null {
  const stamp = stampOf(p, hit.id);
  if (!stamp) return null;
  const inv = mat4.invertRigid(worldMatrix(p, stamp.id)), base = stamp.settings.backingMm;
  const z = mat4.transformPoint(inv, hit.point)[2], up = mat4.transformDirection(inv, hit.normal)[2];
  return z > base + BASE_SLACK || up > 0.5 ? stamp : null;
}

export type ArtTarget =
  | { ok: true; stamp: StampNode; at: XY; surface: Surface }
  | { ok: false; reason: string }
  /** Not a stamp's artwork face: the shape becomes a solid of its own there. */
  | { ok: false; solid: true };

/** Where artwork goes on a stamp, when the surface aimed at is a stamp's artwork face. */
export function artTarget(vp: Picker, e: Pointer, p: Project, selection: readonly NodeId[], mode: PlaceMode, kept: Surface | null = null): ArtTarget {
  const onto = (stamp: StampNode, at: XY, hit: Hit): ArtTarget => (stamp.locked ? { ok: false, reason: `${stamp.name} is locked` } : { ok: true, stamp, at, surface: { key: `art|${stamp.id}`, hit } });
  // Through the pointer onto that stamp's artwork base itself, whatever is in front of it.
  const through = (stamp: StampNode): { at: XY; hit: Hit } | null => {
    const origin = worldPointFromArtwork(p, stamp, [0, 0]);
    const normal = vec3.normalize(vec3.sub(worldPointFromArtwork(p, stamp, [0, 0], 1), origin));
    const point = vp.pickPlane(e, origin, normal), t = point && artworkPointFromWorld(p, stamp.id, point);
    return t && { at: t.at, hit: { id: stamp.id, point: point!, normal } };
  };
  if (kept) {
    const stamp = kept.hit && artworkFaceAt(p, kept.hit);
    if (!stamp) return { ok: false, solid: true };
    const t = through(stamp) ?? { at: artworkPointFromWorld(p, stamp.id, kept.hit!.point)!.at };
    // Off the stamp it stays at the nearest point of its outline.
    return onto(stamp, insideOutline(stamp, t.at) ? t.at : nearestOnOutline(stamp, t.at), kept.hit!);
  }
  if (mode === 'selected') {
    const root = selectedRoot(p, selection), stamp = root ? p.nodes[root] : undefined;
    const t = stamp?.kind === 'stamp' ? through(stamp) : null;
    return t && stamp?.kind === 'stamp' && insideOutline(stamp, t.at) ? onto(stamp, t.at, t.hit) : { ok: false, solid: true };
  }
  // Raised artwork is above the base, and counts as the base beneath it (the artwork always lies on it).
  const hit = vp.pick(e, false), stamp = hit && artworkFaceAt(p, hit);
  return stamp ? onto(stamp, artworkPointFromWorld(p, stamp.id, hit.point)!.at, hit) : { ok: false, solid: true };
}

/** The point of the stamp's outline nearest to an artwork point. */
export function nearestOnOutline(stamp: StampNode, [x, y]: XY): XY {
  let best: XY = [x, y], d = Infinity;
  for (const g of stamp.artwork.silhouette) g.outer.forEach((a, i) => {
    const b = g.outer[(i + 1) % g.outer.length]!, ux = b[0] - a[0], uy = b[1] - a[1], l = ux * ux + uy * uy;
    const t = l ? Math.min(1, Math.max(0, ((x - a[0]) * ux + (y - a[1]) * uy) / l)) : 0;
    const q: XY = [a[0] + t * ux, a[1] + t * uy], r = Math.hypot(q[0] - x, q[1] - y);
    if (r < d) [best, d] = [q, r];
  });
  return best;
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

// ---------------------------------------------------------------- solids

/**
 * New objects the user put somewhere themselves. The print plate's "find a free spot for what was
 * just added" leaves them alone: a shape put on another one's face overlaps it seen from above.
 */
export const handPlaced = new Set<NodeId>();

export type ShapePlan =
  | {
      ok: true;
      /** On a face the kernel confirms the exact face before anything is placed. */
      on: 'face' | 'plane';
      hit: Hit | null;
      face: SnapFace;
      /** The point of the surface the pointer is at. */
      point: Vec3;
      /** The pointer on the surface before snapping, and where the snap put it (the face's frame). */
      raw: XY;
      snap: FaceSnap;
      /** World point of the middle of the base. */
      at: Vec3;
      transform: Transform;
      label: string;
      /** The surface it goes on, to keep it; none in free placement. */
      surface?: Surface;
    }
  | { ok: false; reason: string };
export type PlacedPlan = Extract<ShapePlan, { ok: true }>;

export interface ShapeOptions {
  mode: PlaceMode;
  /** Gap between the surface and the object, along the surface's normal (mm). */
  offsetMm: number;
  /** Grid step; null when the grid is off. */
  snapMm: number | null;
  /** Nothing snaps (Alt held). */
  off?: boolean;
  /** How far a snap pulls, screen pixels. */
  snapPx?: number;
}

/** What is being placed: a shape standing on its base, or an object that is already in the project. */
export interface Placing {
  body: Body;
  /** The object itself, which is never its own target. */
  except?: NodeId;
  /** Only on the build plate, the way up it is (printed parts of a cookie set). */
  plateOnly?: boolean;
}

/** A new basic shape, upright. */
export const newShape = (kind: PrimitiveKind): Placing => ({ body: standing(primitiveLocalBounds(kind, primitiveDefs[kind].defaults)) });

/** What is known about the faces of the objects in view. */
export interface Faces {
  of?: (hit: Hit) => SnapFace | null;
  key?: (hit: Hit) => string | undefined;
}

/** A plain surface: a grid from its origin and nothing else to snap to. */
const surface = (origin: Vec3, axes: SnapFace['axes']): SnapFace => ({ planar: false, origin, axes, half: [0, 0], loops: [], points: [], object: null });
const planeOf = (wp: Workplane): SnapFace => {
  const n = vec3.normalize(wp.normal), x = vec3.normalize(wp.xDir);
  return surface(wp.origin, { x, y: vec3.cross(n, x), n });
};

/**
 * Plan where a solid goes. `faces.of` describes the face that was hit (its grid, edges and middle);
 * without it the shape rests where the pointer is.
 */
export function shapePlan(vp: Picker, e: Pointer, p: Project, selection: readonly NodeId[], what: Placing, o: ShapeOptions, faces: Faces = {}, kept: Surface | null = null): ShapePlan {
  const name = (id: NodeId) => p.nodes[rootOf(p, id)]?.name ?? 'object';
  const onFace = (hit: Hit, point = hit.point, key = faces.key?.(hit)): ShapePlan => {
    const face = faces.of?.(hit) ?? surface(hit.point, faceAxes(hit.smooth ?? hit.normal));
    const label = `the ${surfaceWord(hit.smooth ?? hit.normal, face.planar || !faces.of)} of ${name(hit.id)}`;
    return { ...placeOn(vp, hit, face, point, what.body, o, label), ...(key ? { surface: { key, hit } } : {}) };
  };
  if (kept?.hit && !what.plateOnly) {
    const face = faces.of?.(kept.hit);
    if (face?.planar) {
      // Along the kept face's plane, and never off the face.
      const q = vp.pickPlane(e, face.origin, face.axes.n), at = toFace(face, q ?? kept.hit.point);
      const on = fromFace(face, [0, 1].map((a) => Math.min(face.half[a]!, Math.max(-face.half[a]!, at[a]!))) as XY);
      return onFace(kept.hit, on, kept.key);
    }
    // A round face is followed while the pointer is over it, then it stays at the last point.
    const from = kept.hit.point, gap = (h: Hit) => vec3.length(vec3.sub(h.point, from));
    const again = vp.pickAll?.(e, kept.hit.id, what.except).filter((h) => faces.key?.(h) === kept.key).sort((a, b) => gap(a) - gap(b))[0];
    if (again) kept.hit = again;
    return onFace(kept.hit, kept.hit.point, kept.key);
  }
  if (!what.plateOnly && !kept) {
    if (o.mode === 'selected') {
      const root = selectedRoot(p, selection);
      if (!root || root === what.except) return { ok: false, reason: what.except ? 'Set "Drop on" to Auto to move this' : 'Select an object first, or set "Drop on" to Auto' };
      const hit = vp.pick(e, false, root, what.except);
      return hit ? onFace(hit) : { ok: false, reason: `Point at ${name(root)}` };
    }
    const hit = o.mode === 'workplane' ? null : vp.pick(e, false, null, what.except);
    if (hit && o.mode === 'auto') return onFace(hit);
    if (o.mode === 'free') {
      const at = hit?.point ?? vp.pickPlane(e, PLATE.origin, PLATE.normal);
      return at ? placeOn(vp, null, surface(at, faceAxes([0, 0, 1])), at, what.body, { ...o, off: true }, 'free') : { ok: false, reason: 'Point at the build surface or an object' };
    }
  }
  // Over empty space it is the build plate; "Workplane" is the active workplane.
  const wp = o.mode === 'workplane' && !what.plateOnly && !kept ? p.settings.workplane ?? PLATE : PLATE;
  const at = vp.pickPlane(e, wp.origin, wp.normal);
  if (!at) return { ok: false, reason: 'Point at the build surface' };
  return { ...placeOn(vp, null, planeOf(wp), at, what.body, o, wp === PLATE ? 'the build surface' : 'the workplane'), ...(wp === PLATE ? { surface: PLATE_SURFACE } : {}) };
}

/** Snap and stand a body on a face at the pointer's point on it. */
export function placeOn(vp: Pick<Picker, 'mmPerPixel'>, hit: Hit | null, face: SnapFace, point: Vec3, body: Body, o: ShapeOptions, label: string): PlacedPlan {
  // A curved face touches the shape at the pointer, not at the face's middle: move the frame there.
  const at0 = face.planar ? face : { ...face, origin: vec3.add(face.origin, vec3.scale(face.axes.n, vec3.dot(vec3.sub(point, face.origin), face.axes.n))) };
  const raw = toFace(at0, point);
  const mm = vp.mmPerPixel?.(point);
  const snap = snapOnFace(at0, body, raw, { gridMm: o.snapMm, toleranceMm: mm === undefined || o.snapPx === undefined ? Infinity : mm * o.snapPx, off: o.off ?? false });
  return { ok: true, on: hit ? 'face' : 'plane', hit, face: at0, point, raw, snap, label, at: fromFace(at0, snap.at, o.offsetMm), transform: standOn(at0, body, snap.at, o.offsetMm) };
}
