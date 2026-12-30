/** Exact solids of gears (W-86, docs/design/MECHANICAL.md): the outline of `gearOutline`, straight up or turned on its way up. */
import { addHolesInFace, draw, drawCircle, drawRectangle, makeCircle, assembleWire, makeFace, makeSolid, type Drawing, type Face, type Shape3D } from 'replicad';
import { gearMeasures, gearOutline, rackLean, type GearPart, type Outline } from '@charm-studio/document';
import type { Bench } from './bench';

const DEG = 180 / Math.PI;
function drawing(o: Outline): Drawing {
  let pen = draw(o.at);
  for (const q of o.pieces) pen = q.via ? pen.threePointsArcTo(q.to, q.via) : q.c1 ? pen.cubicBezierCurveTo(q.to, q.c1, q.c2!) : pen.lineTo(q.to);
  return pen.close();
}
/** The sides of a solid, and its flat ends at two heights; they are the caller's. */
function parted(s: Shape3D, low: number, high: number): { sides: Face[]; low: Face; high: Face } {
  const sides: Face[] = [], ends: (Face | undefined)[] = [];
  for (const f of s.faces) {
    const box = f.boundingBox, [min, max] = box.bounds, at = max[2] - min[2] > 1e-4 ? -1 : [low, high].findIndex((z) => Math.abs(min[2] - z) < 1e-3);
    box.delete();
    if (at < 0) sides.push(f); else ends[at] = f;
  }
  if (!ends[0] || !ends[1]) throw new Error('The ends of a gear were not found.');
  return { sides, low: ends[0], high: ends[1] };
}
/** Sewn, because joining solids looks at every face of every tooth, which takes minutes. */
function sewn(b: Bench, faces: Face[]): Shape3D {
  try { return b.keep(makeSolid(faces) as unknown as Shape3D); } finally { for (const f of new Set(faces)) f.delete(); }
}
/** The toothed body, or for a ring what is taken out of it. */
function toothed(b: Bench, p: GearPart): Shape3D {
  const across = drawing(gearOutline(p)), { twist } = gearMeasures(p), half = p.wideMm / 2;
  if (p.slant === 'straight') return b.up(across, 0, p.wideMm);
  const rack = p.form === 'rack', piece = (long: number): Shape3D => {
    const lean = rackLean(p, long);
    return b.keep((rack ? across.sketchOnPlane('XY').extrude(Math.hypot(long, lean), { extrusionDirection: [lean, 0, long] }) : across.sketchOnPlane('XY').extrude(long, { twistAngle: twist * DEG })) as Shape3D);
  };
  if (p.slant === 'slanted') return piece(p.wideMm);
  const one = piece(half), low = parted(one, 0, half), high = parted(b.keep(one.clone().mirror('XY', [0, 0, half]) as Shape3D), half, p.wideMm);
  low.high.delete(); high.low.delete();
  return sewn(b, [...low.sides, low.low, ...high.sides, high.high]);
}
/** The hole for the shaft, across. */
function shaftHole(p: GearPart): Drawing {
  const r = p.holeMm / 2, o = drawCircle(r);
  if (p.hole === 'flat') return o.cut(drawRectangle(2 * r, 4 * r).translate(p.flatMm - r + r, 0));
  if (p.hole === 'key') { const far = r + p.keyDeepMm; return o.fuse(drawRectangle(far, p.keyMm).translate(far / 2, 0)); }
  return o;
}
export function buildGear(b: Bench, p: GearPart): Shape3D {
  const teeth = toothed(b, p);
  if (p.form === 'rack') return teeth;
  if (p.form === 'ring') {
    const r = gearMeasures(p).foot + p.rimMm, inside = parted(teeth, 0, p.wideMm), rim = parted(b.up(drawCircle(r), 0, p.wideMm), 0, p.wideMm);
    // Each end is a round face with the outline of the teeth taken out.
    const end = (z: number, f: Face): Face => { const e = makeCircle(r, [0, 0, z]), w = assembleWire([e]), hole = f.outerWire(), plain = makeFace(w), face = addHolesInFace(plain, [hole]); for (const q of [e, w, hole, plain]) q.delete(); return face; };
    const ends = [end(0, inside.low), end(p.wideMm, inside.high)];
    for (const f of [inside.low, inside.high, rim.low, rim.high]) f.delete();
    return sewn(b, [...inside.sides, ...rim.sides, ...ends]);
  }
  const high = p.wideMm + p.hubHighMm;
  let s = p.hubHighMm > 0 ? b.with(teeth, b.up(drawCircle(p.hubMm / 2), p.wideMm, high)) : teeth;
  if (p.hole !== 'none') s = b.with(s, b.up(shaftHole(p), -1, high + 1), 'cut');
  // The screw comes from the side of the flat or the key, where it holds best.
  if (p.screwMm > 0) s = b.with(s, b.keep(drawCircle(p.screwMm / 2).sketchOnPlane('YZ').extrude(p.hubMm).translate([0, 0, p.wideMm + p.hubHighMm / 2]) as Shape3D), 'cut');
  return s;
}
