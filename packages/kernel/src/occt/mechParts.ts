/** Exact solids of mechanical parts (W-86, docs/design/MECHANICAL.md). Threads are the cross-section of the profile, turned once for each pitch upward. */
import { draw, drawCircle, drawPolysides, drawRectangle, makeSolid, type Drawing, type Face, type Shape3D } from 'replicad';
import { boltMeasures, gripHollows, lyingAt, threadShape, validateMechanical, type BoltPart, type MechanicalPart, type NutPart, type ThreadShape } from '@charm-studio/document';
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
/** A piece of thread from height `from`, both ends flat. */
function twisted(t: ThreadShape, pitchMm: number, from: number, long: number): Shape3D {
  return (across(t).sketchOnPlane('XY').extrude(long, { twistAngle: (360 * long) / pitchMm }) as Shape3D).translate([0, 0, from]) as Shape3D;
}
/** What stands on the ends of a thread: solids that touch it there with a flat face wider than its core. They stay the caller's. */
interface Ends { low?: Shape3D | undefined; high?: Shape3D | undefined }
/**
 * A thread from height `from` to `to`; at `from` its ridge looks along X. All turns are alike, so one is made and the others are copies of it,
 * sewn together. Only the first and the last turn are joined to what stands there, so a long bolt takes hardly longer than a short one.
 * `trim`: done to each piece.
 */
export function threadSolid(t: ThreadShape, pitchMm: number, from: number, to: number, { low, high }: Ends = {}, trim?: (piece: Shape3D) => Shape3D): Shape3D {
  const made = new Set<Shape3D>(), keep = (s: Shape3D): Shape3D => { made.add(s); return s; };
  const piece = (at: number, long: number): Shape3D => { const p = keep(twisted(t, pitchMm, at, long)); return trim ? keep(trim(p)) : p; }, withEnd = (s: Shape3D, end?: Shape3D): Shape3D => (end ? keep(joined(s, end, 'fuse', false)) : s);
  let turns = Math.floor((to - from) / pitchMm + 1e-6), rest = to - from - turns * pitchMm;
  // A last piece thinner than a layer would be all edge: the last whole turn takes it along.
  if (rest < 1e-5) rest = 0; else if (rest < 0.3 * pitchMm && turns > 0) { turns--; rest += pitchMm; }
  const skin: Face[] = [];
  /** The faces of a piece but the flat ones at these heights, where the next piece goes on. */
  const add = (s: Shape3D, open: number[], up: readonly number[] = [0]): void => {
    for (const f of s.faces) {
      const box = f.boundingBox, [min, max] = box.bounds;
      box.delete();
      if (max[2] - min[2] > 1e-4 || !open.some((z) => Math.abs(min[2] - z) < 1e-3)) for (const z of up) skin.push((f.clone() as Face).translate([0, 0, z]) as unknown as Face);
      f.delete();
    }
  };
  try {
    const many = turns + (rest ? 1 : 0);
    if (many <= 1) { const all = withEnd(withEnd(piece(from, to - from), low), high); made.delete(all); return all; }
    const one = piece(from, pitchMm), second = from + pitchMm, last = rest ? to - rest : to - pitchMm;
    add(withEnd(one, low), [second]);
    // The tail begins where a turn is full, so its ridge looks along X there too.
    add(withEnd(rest ? piece(last, rest) : keep((one.clone() as Shape3D).translate([0, 0, last - from]) as Shape3D), high), [last]);
    if (many > 2) add(one, [from, second], Array.from({ length: many - 2 }, (_, i) => (i + 1) * pitchMm));
    return makeSolid(skin) as unknown as Shape3D;
  } finally {
    for (const f of skin) f.delete();
    for (const s of made) s.delete();
  }
}

/** Holds every solid that is made on the way, and frees all but the one that is handed on. */
class Bench {
  private made = new Set<Shape3D>();
  keep(s: Shape3D): Shape3D { this.made.add(s); return s; }
  turned(profile: P2[]): Shape3D { let pen = draw(profile[0]!); for (const p of profile.slice(1)) pen = pen.lineTo(p); return this.keep(pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D); }
  up(d: Drawing, from: number, to: number): Shape3D { return this.keep(d.sketchOnPlane('XY', from).extrude(to - from) as Shape3D); }
  /** Faces stay as they are: merging them would look at every turn of a thread. */
  with(a: Shape3D, b: Shape3D, how: 'fuse' | 'cut' | 'common' = 'fuse'): Shape3D { return this.keep(joined(a, b, how, false)); }
  done(s: Shape3D): Shape3D { this.made.delete(s); this.free(); return s; }
  free(): void { for (const s of this.made) s.delete(); this.made.clear(); }
}
/** Across the flats; two of them look along X, so that a lying bolt stands on one. */
const hexagon = (flats: number): Drawing => drawPolysides((flats * HEX) / 2, 6);
/** Round, with hollows for the fingers. */
function grip(wide: number): Drawing {
  const { many, r, at } = gripHollows(wide);
  let d = drawCircle(wide / 2);
  for (let i = 0; i < many; i++) d = d.cut(drawCircle(r).translate(at * Math.cos((TAU * (i + 0.5)) / many), at * Math.sin((TAU * (i + 0.5)) / many)));
  return d;
}

/** A bolt standing on its head, or on one end. `trim`: done to every piece of it, before they are joined. */
function bolt(b: Bench, p: BoltPart, trim: ((s: Shape3D) => Shape3D) | undefined): Shape3D {
  // The thread ends in a short plain tip, which finds the hole and holds the bolt straight; a rod has one at both ends.
  const { t, plainMm: r, head, from, end, tip, slope, rod } = boltMeasures(p), cut = (s: Shape3D): Shape3D => (trim ? b.keep(trim(s)) : s);
  const top = cut(b.turned([[0, end - tip], [t.inner, end - tip], [t.inner, end - slope], [t.inner - slope, end], [0, end]]));
  if (rod) return b.keep(threadSolid(t, p.pitchMm, tip, end - tip, { high: top, low: cut(b.turned([[0, 0], [t.inner - slope, 0], [t.inner, slope], [t.inner, tip], [0, tip]])) }, trim));
  const plain = from > head + 1e-6, w = p.headMm / 2;
  let h: Shape3D | null = plain ? b.turned([[0, head], [r, head], [r, from], [0, from]]) : null;
  if (p.head !== 'none') {
    let on: Shape3D;
    if (p.head === 'hex') on = b.up(hexagon(p.headMm), 0, head);
    else if (p.head === 'thumb') on = b.up(grip(p.headMm), 0, head);
    else if (p.head === 'socket') on = b.turned([[0, 0], [w - 0.4, 0], [w, 0.4], [w, head], [0, head]]);
    else if (p.head === 'flat') on = b.turned([[0, 0], [w, 0], [p.wideMm / 2, head], [0, head]]);
    else {
      // A dome: part of a ball, as wide and as high as the head.
      const R = (w * w + head * head) / (2 * head), a = Math.asin(w / R) / 2;
      on = b.keep(draw([0, 0]).threePointsArcTo([w, head], [R * Math.sin(a), R * (1 - Math.cos(a))]).lineTo([0, head]).close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D);
    }
    h = h ? b.with(h, on) : on;
  }
  h = h && cut(h);
  // A key that reaches through a flat head goes into the bolt too, so it is cut last.
  const key = p.head !== 'none' && p.keyMm > 0 && p.keyDeepMm > 0 ? b.up(hexagon(p.keyMm), -1, p.keyDeepMm) : null, early = key && p.keyDeepMm < from - 0.05;
  if (h && early) h = b.with(h, key, 'cut');
  const s = b.keep(threadSolid(t, p.pitchMm, from, end - tip, { high: top, ...(h && { low: h }) }, trim));
  return key && !early ? b.with(s, key, 'cut') : s;
}
function lying(b: Bench, p: BoltPart): Shape3D {
  const low = lyingAt(p), big = 4 * Math.max(p.headMm, p.wideMm), long = boltMeasures(p).end;
  // What will be under the flat side goes first, from each piece, while the bolt still stands.
  const off = b.keep(drawRectangle(big, 2 * big).sketchOnPlane('XY', -big).extrude(2 * long + 2 * big).translate([low + big / 2, 0, 0]) as Shape3D);
  const s = bolt(b, p, (piece) => joined(piece, off, 'cut', false));
  // On its side: what was up looks along X, and the flat side comes to lie on the plate.
  return b.keep(s.clone().rotate(90, [0, 0, 0], [0, 1, 0]).translate([-long / 2, 0, low]) as Shape3D);
}
function nut(b: Bench, p: NutPart): Shape3D {
  const t = threadShape(p.wideMm, p.pitchMm, p.roomMm), deep = Math.min(0.5 * p.pitchMm, p.highMm / 5), r = t.outer + 0.05, o = 0.02;
  // At both ends a mouth that opens a little, so that the first layer on the plate may spread; the thread runs from the step in one to the step in the other.
  const low = b.turned([[0, -o], [r + deep / 2, -o], [r + deep / 2, 0], [r, deep], [0, deep]]), high = b.turned([[0, p.highMm - deep], [r, p.highMm - deep], [r + deep / 2, p.highMm], [r + deep / 2, p.highMm + o], [0, p.highMm + o]]);
  const body = b.up(p.shape === 'hex' ? hexagon(p.acrossMm) : p.shape === 'square' ? drawRectangle(p.acrossMm, p.acrossMm) : grip(p.acrossMm), 0, p.highMm);
  return b.with(b.with(b.with(body, low, 'cut'), high, 'cut'), b.keep(threadSolid(t, p.pitchMm, deep, p.highMm - deep)), 'cut');
}

/** The same with its thread the other way round. For a part that is mirrored afterwards: then it is an ordinary thread again. */
export const otherWay = (s: Shape3D): Shape3D => s.mirror('XZ', [0, 0, 0]) as Shape3D;

/** The part in its own frame: in the middle of X and Y, standing on Z 0 the way it prints. `mirrored`: it will be, so its thread is made the other way round. All else of it is alike on both sides of XZ. */
export function buildMechanical(p: MechanicalPart, mirrored = false): Shape3D {
  const s = asMade(p);
  return mirrored && p.type !== 'washer' ? otherWay(s) : s;
}
function asMade(p: MechanicalPart): Shape3D {
  const wrong = validateMechanical(p);
  if (wrong) throw new Error(wrong);
  const b = new Bench();
  try {
    if (p.type === 'washer') return drawCircle(p.outerMm / 2).cut(drawCircle(p.innerMm / 2)).sketchOnPlane('XY').extrude(p.highMm) as Shape3D;
    if (p.type === 'nut') return b.done(nut(b, p));
    if (p.lying) return b.done(lying(b, p));
    const s = bolt(b, p, undefined), { under } = boltMeasures(p);
    return b.done(under ? b.keep(s.clone().translate([0, 0, -under]) as Shape3D) : s);
  } finally {
    b.free();
  }
}
