/** Exact solids of mechanical parts (W-86, docs/design/MECHANICAL.md). Threads are the cross-section of the profile, turned once for each pitch upward. */
import { draw, drawCircle, drawPolysides, drawRectangle, type Drawing, type Shape3D } from 'replicad';
import { lyingAt, threadShape, validateMechanical, type BoltPart, type MechanicalPart, type NutPart, type ThreadShape } from '@charm-studio/document';
import { joined } from './joining';

const TAU = 2 * Math.PI, HEX = 2 / Math.sqrt(3);
type P2 = [number, number];

/** The cross-section: two arcs, and flanks whose radius grows evenly with the angle, as curves that follow that to 0.001 mm. */
function across(t: ThreadShape): Drawing {
  const at = (r: number, a: number): P2 => [r * Math.cos(TAU * a), r * Math.sin(TAU * a)], start = -t.crest / 2;
  let a = start, pen = draw(at(t.outer, a)).threePointsArcTo(at(t.outer, a + t.crest), at(t.outer, a + t.crest / 2));
  a += t.crest;
  const flank = (r0: number, r1: number, last: boolean): void => {
    const parts = 3, step = t.flank / parts, grow = (r1 - r0) / t.flank, way = (r: number, b: number): P2 => { const c = Math.cos(TAU * b), s = Math.sin(TAU * b); return [grow * c - r * TAU * s, grow * s + r * TAU * c]; };
    for (let i = 0; i < parts; i++) {
      const b0 = a + i * step, b1 = b0 + step, q0 = r0 + grow * i * step, q1 = q0 + grow * step, A = at(q0, b0), B = at(q1, b1), u = way(q0, b0), v = way(q1, b1);
      pen = pen.cubicBezierCurveTo(last && i === parts - 1 ? at(t.outer, start) : B, [A[0] + (u[0] * step) / 3, A[1] + (u[1] * step) / 3], [B[0] - (v[0] * step) / 3, B[1] - (v[1] * step) / 3]);
    }
    a += t.flank;
  };
  flank(t.outer, t.inner, false);
  pen = pen.threePointsArcTo(at(t.inner, a + t.root), at(t.inner, a + t.root / 2));
  a += t.root;
  flank(t.inner, t.outer, true);
  return pen.close();
}
/** A thread from height `from` to `to`, both ends flat. `phase`: which way its ridge looks at height 0, in turns. */
export function threadSolid(t: ThreadShape, pitchMm: number, from: number, to: number): Shape3D {
  const s = across(t).sketchOnPlane('XY').extrude(to - from, { twistAngle: (360 * (to - from)) / pitchMm }) as Shape3D;
  return s.rotate((360 * from) / pitchMm, [0, 0, 0], [0, 0, 1]).translate([0, 0, from]) as Shape3D;
}

/** Holds every solid that is made on the way, and frees all but the one that is handed on. */
class Bench {
  private made = new Set<Shape3D>();
  keep(s: Shape3D): Shape3D { this.made.add(s); return s; }
  turned(profile: P2[]): Shape3D { let pen = draw(profile[0]!); for (const p of profile.slice(1)) pen = pen.lineTo(p); return this.keep(pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D); }
  up(d: Drawing, from: number, to: number): Shape3D { return this.keep(d.sketchOnPlane('XY', from).extrude(to - from) as Shape3D); }
  with(a: Shape3D, b: Shape3D, how: 'fuse' | 'cut' | 'common' = 'fuse'): Shape3D { return this.keep(joined(a, b, how)); }
  done(s: Shape3D): Shape3D { this.made.delete(s); this.free(); return s; }
  free(): void { for (const s of this.made) s.delete(); this.made.clear(); }
}
/** Across the flats; two of them look along Y, so that a lying bolt stands on one. */
const hexagon = (flats: number): Drawing => drawPolysides((flats * HEX) / 2, 6);
/** Round, with hollows for the fingers. */
function grip(wide: number): Drawing {
  const many = Math.max(6, Math.round((Math.PI * wide) / 6)), r = Math.min(1.6, wide / 14);
  let d = drawCircle(wide / 2);
  for (let i = 0; i < many; i++) d = d.cut(drawCircle(r).translate((wide / 2 + r * 0.35) * Math.cos((TAU * (i + 0.5)) / many), (wide / 2 + r * 0.35) * Math.sin((TAU * (i + 0.5)) / many)));
  return d;
}

function bolt(b: Bench, p: BoltPart): Shape3D {
  const t = threadShape(p.wideMm, p.pitchMm, -p.roomMm), r = p.wideMm / 2 - p.roomMm, head = p.head === 'none' ? 0 : p.headHighMm, end = p.head === 'flat' ? p.lengthMm : head + p.lengthMm, from = p.threadMm === null ? head : Math.max(head, end - p.threadMm), slope = Math.min(p.pitchMm, (end - from) / 3);
  let s = b.keep(threadSolid(t, p.pitchMm, from, end));
  // The tip gets a slope, so that it finds its way in; a rod gets one at both ends.
  const ring = (z: number, up: 1 | -1): Shape3D => b.turned([[t.outer - slope, z + up * 0.01], [t.outer - slope, z], [t.outer + 0.5, z - up * (slope + 0.5)], [t.outer + 0.5, z + up * 0.01]]);
  s = b.with(s, ring(end, 1), 'cut');
  if (p.head === 'none' && p.threadMm === null) return b.with(s, ring(0, -1), 'cut');
  if (from > head + 1e-6 || p.head === 'none') s = b.with(s, b.turned([[0, head], [r, head], [r, from], [0, from]]));
  if (p.head === 'none') return s;
  const w = p.headMm / 2;
  let h: Shape3D;
  if (p.head === 'hex') h = b.up(hexagon(p.headMm), 0, head);
  else if (p.head === 'thumb') h = b.up(grip(p.headMm), 0, head);
  else if (p.head === 'socket') h = b.turned([[0, 0], [w - 0.4, 0], [w, 0.4], [w, head], [0, head]]);
  else if (p.head === 'flat') h = b.turned([[0, 0], [w, 0], [r, head * ((w - r) / (w - p.wideMm / 2))], [0, head * ((w - r) / (w - p.wideMm / 2))]]);
  else {
    // A dome: part of a ball, as wide and as high as the head.
    const R = (w * w + head * head) / (2 * head), a = Math.asin(w / R) / 2;
    h = b.keep(draw([0, 0]).threePointsArcTo([w, head], [R * Math.sin(a), R * (1 - Math.cos(a))]).lineTo([0, head]).close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D);
  }
  s = b.with(s, h);
  if (p.keyMm > 0 && p.keyDeepMm > 0) s = b.with(s, b.up(hexagon(p.keyMm), -1, p.keyDeepMm), 'cut');
  return s;
}
function lying(b: Bench, p: BoltPart, s: Shape3D): Shape3D {
  const low = lyingAt(p), big = 4 * Math.max(p.headMm, p.wideMm), long = p.lengthMm + p.headHighMm;
  // On its side: what was up looks along X, and the middle comes to where the flat side is on the plate.
  const flat = b.keep(s.clone().rotate(90, [0, 0, 0], [0, 1, 0]).translate([-long / 2, 0, low]) as Shape3D);
  return b.with(flat, b.keep(drawRectangle(2 * long + big, big).sketchOnPlane('XY', -big).extrude(big) as Shape3D), 'cut');
}
function nut(b: Bench, p: NutPart): Shape3D {
  const t = threadShape(p.wideMm, p.pitchMm, p.roomMm), r = t.outer + 0.2, o = 0.01;
  let s = b.up(p.shape === 'hex' ? hexagon(p.acrossMm) : p.shape === 'square' ? drawRectangle(p.acrossMm, p.acrossMm) : grip(p.acrossMm), 0, p.highMm);
  s = b.with(s, b.keep(threadSolid(t, p.pitchMm, -p.pitchMm / 4, p.highMm + p.pitchMm / 4)), 'cut');
  // Both mouths open a little, so that a thread that was printed on the plate and spread still takes the bolt.
  const deep = Math.min(r - t.inner, p.highMm / 3);
  s = b.with(s, b.turned([[0, -o], [r, -o], [r, 0], [r - deep, deep], [0, deep]]), 'cut');
  return b.with(s, b.turned([[0, p.highMm + o], [r, p.highMm + o], [r, p.highMm], [r - deep, p.highMm - deep], [0, p.highMm - deep]]), 'cut');
}

/** The part in its own frame: in the middle of X and Y, standing on Z 0 the way it prints. */
export function buildMechanical(p: MechanicalPart): Shape3D {
  const wrong = validateMechanical(p);
  if (wrong) throw new Error(wrong);
  const b = new Bench();
  try {
    if (p.type === 'washer') return drawCircle(p.outerMm / 2).cut(drawCircle(p.innerMm / 2)).sketchOnPlane('XY').extrude(p.highMm) as Shape3D;
    if (p.type === 'nut') return b.done(nut(b, p));
    const s = bolt(b, p);
    return b.done(p.lying ? lying(b, p, s) : s);
  } finally {
    b.free();
  }
}
