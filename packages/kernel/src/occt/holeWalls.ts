/**
 * How much plastic is left beside a hole for hardware in an exact part, and under its end (W-86). Measured on the solid itself without that
 * hole, face by face: each face is cut down to the space the wall would need, and its exact least distance to the hole counts. No triangles
 * and no tried directions, so a groove as narrow as a hair is found too.
 */
import { cast, makeCircle, makeFace, makeLine, assembleWire, getOC, type Face, type Shape3D } from 'replicad';
import { vec3, type Vec3 } from '@charm-studio/core';
import { holeFrame, type HardwareHole, type HoleAsk } from '@charm-studio/document';
import { boxOf, explore, type TopoShape } from './bounds';
import { onFace, place, turned, within, type Frame } from './hardware';
import { joined } from './joining';

export interface ExactWalls { /** Beside each ring of what was asked; null: at least as much as wanted. 0 or less: open to the side. */ besideMm: (number | null)[]; underMm: number | null }

/** A face that looks less than 60 degrees away from the way the hole opens is the face it is in, going round; the opposite is where it comes out. */
const SAME = 0.5;
/** Along the axis nothing is beside. */
const FLAT = 0.95;
type Near = { mm: number; at: Vec3 };

/** The least distance between a shape and an edge or face, and where on the shape. */
function nearest(shape: { wrapped: unknown }, to: { wrapped: unknown }): Near | null {
  const d = new (getOC().BRepExtrema_DistShapeShape)();
  try {
    d.LoadS1(shape.wrapped as never);
    d.LoadS2(to.wrapped as never);
    if (!d.Perform() || !d.IsDone() || d.NbSolution() < 1) return null;
    const p = d.PointOnShape1(1);
    try { return { mm: d.Value(), at: [p.X(), p.Y(), p.Z()] }; } finally { p.delete(); }
  } finally { d.delete(); }
}

/** `shape`: the part with everything but this hole; it stays the caller's. */
export function exactWalls(shape: Shape3D, h: HardwareHole, ask: HoleAsk): ExactWalls {
  const reach = boxOf(shape.wrapped as TopoShape, false)!, size = Math.hypot(reach[3] - reach[0], reach[4] - reach[1], reach[5] - reach[2]), f: Frame = { ...holeFrame(h), at: h.point };
  f.at = onFace(shape, f, 2 * size + Math.hypot(...h.point));
  const deepest = Math.max(...ask.rings.map((r) => r.to), (ask.depthMm ?? ask.seat?.deepMm ?? 0) + ask.floorMm), widest = Math.max(ask.outMm, ...ask.rings.map((r) => r.r)) + ask.wantMm;
  // Only faces that can lie in the room of the hole.
  const lo = [0, 1, 2].map((d) => Math.min(f.at[d]!, f.at[d]! - deepest * f.n[d]!) - widest * Math.sqrt(1 - f.n[d]! ** 2) - 0.01), hi = [0, 1, 2].map((d) => Math.max(f.at[d]!, f.at[d]! - deepest * f.n[d]!) + widest * Math.sqrt(1 - f.n[d]! ** 2) + 0.01);
  const faces: Face[] = [];
  for (const t of explore(shape.wrapped as TopoShape, 'face')) { const b = boxOf(t, false); if (b && [0, 1, 2].every((d) => b[d]! <= hi[d]! && b[d + 3]! >= lo[d]!)) faces.push(cast(getOC().TopoDS.Face(t) as never) as unknown as Face); }
  /** How much a face looks the way the hole opens, at a place on it. */
  const looks = (face: Face, at: Vec3): number => within(face.normalAt(at), (v) => vec3.dot(vec3.normalize(v.toTuple() as Vec3), f.n));
  /** The part of a face in the space round the axis from `inner` to `outer`, between two depths, and there its least distance to `to`. */
  const inside = (face: Face, inner: number, outer: number, from: number, till: number, to: { wrapped: unknown }): Near | null =>
    within(turned(f, [[inner, -from], [outer, -from], [outer, -till], [inner, -till]]), (room) => within(joined(face as unknown as Shape3D, room, 'common', false), (met) => { let any = false; for (const _ of explore(met.wrapped as TopoShape, 'face')) { any = true; break; } return any ? nearest(met, to) : null; }));
  const axis = <R,>(from: number, till: number, use: (line: { wrapped: unknown }) => R): R => within(makeLine(place(f, 0, 0, -from), place(f, 0, 0, -till)), use);
  /** Flat across the axis at a depth, wide enough for everything asked: the distance to it is a depth. */
  const level = <R,>(deep: number, use: (flat: { wrapped: unknown }) => R): R => within(makeCircle(2 * widest, place(f, 0, 0, -deep), f.n), (e) => within(assembleWire([e]), (w) => within(makeFace(w), use)));
  /** How deep the part ends between two radii, looked for from `from` to `till`. */
  const ends = (inner: number, outer: number, from: number, till: number): number => Math.min(Infinity, ...level(from, (flat) => faces.flatMap((face) => { const q = inside(face, inner, outer, from, till, flat); return q && looks(face, q.at) < -0.02 ? [from + q.mm] : []; })));
  const beside = (ring: HoleAsk['rings'][number]): number | null => {
    const outer = ring.r + ask.wantMm;
    // Through everything: only as far as this wall goes, not what is across a gap.
    const till = ask.depthMm === null ? Math.min(ring.to, ends(0, ring.r + 0.05, ring.from, ring.to)) : ring.to;
    if (till - ring.from < 1e-4) return null;
    let least = Infinity;
    for (const face of faces) {
      const near = axis(ring.from, till, (line) => nearest(face, line));
      if (!near || near.mm >= outer) continue;
      const from = (deep: number): Near | null => axis(deep, till, (line) => inside(face, 0, outer, deep, till, line));
      let at = from(ring.from);
      const side = (q: Near): number => looks(face, q.at);
      if (at && side(at) >= SAME && face.geomType !== 'PLANE') {
        // A round top falls away beside the hole: what counts begins where it is steep enough to be a side.
        let a = ring.from, b = till;
        const steep = (deep: number): Near | null => { const q = from(deep); return q && side(q) < SAME ? q : null; };
        for (let i = 1, step = (till - ring.from) / 6; i < 6; i++) { const deep = ring.from + i * step, q = from(deep); if (!q) { at = null; break; } if (side(q) < SAME) { b = deep; at = q; break; } a = deep; at = null; }
        if (at) for (let i = 0; i < 5; i++) { const mid = (a + b) / 2, q = steep(mid); if (q) { b = mid; at = q; } else a = mid; }
      }
      if (!at) continue;
      const s = side(at);
      if (s >= SAME || s <= (ask.depthMm === null ? -SAME : -FLAT)) continue;
      least = Math.min(least, at.mm - ring.r);
    }
    return least < ask.wantMm ? least : null;
  };
  try {
    const besideMm = ask.rings.map(beside), out = widest;
    const under = ask.depthMm !== null ? ends(0, ask.endMm * 0.98, ask.depthMm / 2, ask.depthMm + ask.floorMm) - ask.depthMm : ask.seat ? ends(Math.max(0, ask.seat.r - 0.02), Math.min(out, ask.seat.r + 0.02), ask.seat.deepMm - ask.seat.openMm, ask.seat.deepMm + ask.floorMm) - ask.seat.deepMm : Infinity;
    return { besideMm, underMm: under < ask.floorMm ? under : null };
  } finally { for (const face of faces) face.delete(); }
}
