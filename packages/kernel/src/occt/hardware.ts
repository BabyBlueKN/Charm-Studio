/**
 * Holes for hardware in exact parts (W-86, docs/design/MECHANICAL.md): the profile of `holeProfile` turned about the line the screw goes along,
 * with a nut's pocket beside it, cut out exactly. Round walls stay true cylinders and cones, in a STEP file too.
 */
import { basicFaceExtrusion, makeFace, makeLine, makePolygon, revolution, Vector, assembleWire, type Edge, type Shape3D } from 'replicad';
import { vec3, type Vec3 } from '@charm-studio/core';
import { holeFrame, holeProfile, mouthMm, nutShape, type HardwareHole } from '@charm-studio/document';
import { exactBounds } from './bounds';
import { joined, volumeOf } from './joining';

/** So far the tool stands out of the face, and out of the side a nut slides in from, mm. */
const OUT_MM = 0.05;
const SKIN_MM = 0.02;
export const HOLE_BESIDE = 'This hole is beside the part now. Move it onto the part, or delete it.';

type Frame = ReturnType<typeof holeFrame> & { at: Vec3 };
const place = (f: Frame, x: number, y: number, z: number): Vec3 => vec3.add(f.at, vec3.add(vec3.scale(f.x, x), vec3.add(vec3.scale(f.y, y), vec3.scale(f.n, z))));
const within = <T extends { delete(): void }, R>(made: T, use: (t: T) => R): R => { try { return use(made); } finally { made.delete(); } };

/** A solid turned about the axis of the hole, from radius and height. */
function turned(f: Frame, profile: readonly (readonly [number, number])[]): Shape3D {
  const edges: Edge[] = profile.map(([r, z], i) => { const [s, y] = profile[(i + 1) % profile.length]!; return makeLine(place(f, r, 0, z), place(f, s, 0, y)); });
  try {
    return within(assembleWire(edges), (wire) => within(makeFace(wire), (face) => revolution(face, f.at, f.n, 360)));
  } finally {
    for (const e of edges) e.delete();
  }
}
/** A straight solid across the axis, from height `bottom` to `top`. */
function prism(f: Frame, ring: readonly (readonly [number, number])[], top: number, bottom: number): Shape3D {
  return within(makePolygon(ring.map(([x, y]) => place(f, x, y, bottom))), (face) => within(new Vector(vec3.scale(f.n, top - bottom)), (v) => basicFaceExtrusion(face, v) as Shape3D));
}

/** What of the part a try-out solid meets, piece by piece: least and most along `axis`, measured from the point. */
function meets(shape: Shape3D, tool: Shape3D, f: Frame, axis: Vec3): [number, number][] {
  return within(joined(shape, tool, 'common', false), (met) => met.solids.map((s) => within(s, () => {
    // Exact in the direction asked for: the bounds of the piece turned so that `axis` is up.
    const ends = along(s as unknown as Shape3D, axis), zero = vec3.dot(f.at, axis);
    return [ends[0] - zero, ends[1] - zero] as [number, number];
  })));
}
/** Least and most of a shape along a direction. */
function along(shape: Shape3D, axis: Vec3): [number, number] {
  const up: Vec3 = [0, 0, 1], turn = vec3.cross(axis, up), size = Math.hypot(...turn), deg = (Math.atan2(size, vec3.dot(axis, up)) * 180) / Math.PI;
  const c = shape.clone() as Shape3D, t = deg < 1e-9 ? c : (c.rotate(deg, [0, 0, 0], size > 1e-12 ? vec3.scale(turn, 1 / size) : [1, 0, 0]) as Shape3D);
  return within(t, () => { const b = exactBounds(t.wrapped); return [b.min[2], b.max[2]]; });
}

/** Where the line of the hole goes into the part nearest to its point. A part that was made taller or lower keeps its hole on its face. */
function onFace(shape: Shape3D, f: Frame, reach: number): Vec3 {
  return within(makeLine(place(f, 0, 0, reach), place(f, 0, 0, -reach)), (line) => within(joined(shape, line as unknown as Shape3D, 'common', false), (met) => {
    let best: number | null = null;
    for (const e of met.edges) within(e, () => {
      const top = Math.max(...[e.startPoint, e.endPoint].map((v) => within(v, () => vec3.dot(vec3.sub(v.toTuple() as Vec3, f.at), f.n))));
      if (best === null || Math.abs(top) < Math.abs(best)) best = top;
    });
    if (best === null) throw new Error(HOLE_BESIDE);
    return Math.abs(best) < 1e-5 ? f.at : place(f, 0, 0, best);
  }));
}

/** The part with the hole; `shape` stays the caller's. */
export function cutHardware(shape: Shape3D, h: HardwareHole): Shape3D {
  const b = exactBounds(shape.wrapped), size = Math.hypot(...b.max.map((v, d) => v - b.min[d]!)), f: Frame = { ...holeFrame(h), at: h.point };
  const far = size + Math.hypot(...h.point.map((v, d) => v - (b.min[d]! + b.max[d]!) / 2));
  f.at = onFace(shape, f, 2 * far);
  const m = mouthMm(h);
  // On a hollow face the material rises beside the point; the tool reaches as far out as that, not into what is across a gap.
  const rises = within(turned(f, [[0, m], [m, m], [m, -SKIN_MM], [0, -SKIN_MM]]), (probe) => meets(shape, probe, f, f.n)), up = Math.max(0, ...rises.filter(([lo]) => lo < -SKIN_MM / 2).map(([, hi]) => hi)) + OUT_MM;
  const tools = [turned(f, holeProfile(h, up, 2 * far))];
  try {
    const long = nutShape(h, up, 2 * far);
    if (long) {
      // A nut slides in from the nearest outside; what lies beyond that stays whole.
      const ends = h.nutFrom === 'side' ? within(prism(f, long.ring, long.top, long.bottom), (probe) => meets(shape, probe, f, f.x)).filter(([lo]) => lo < m).map(([, hi]) => hi) : [], n = nutShape(h, up, (ends.length ? Math.max(...ends) : m) + OUT_MM)!;
      tools.push(prism(f, n.ring, n.top, n.bottom));
    }
    const before = volumeOf(shape);
    let now = shape;
    for (const t of tools) { const next = joined(now, t, 'cut'); if (now !== shape) now.delete(); now = next; }
    if (!(before - volumeOf(now) > 1e-6)) { now.delete(); throw new Error(HOLE_BESIDE); }
    return now;
  } finally {
    for (const t of tools) t.delete();
  }
}
