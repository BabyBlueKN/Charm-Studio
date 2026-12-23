/**
 * Connectors that are part of one of the two parts, with a hole for them in the other: round pins, and a taper, which is the outline of
 * the cut itself, narrower and leaning in. Both only on a flat face. (The third kind, a loose peg, is in pegs.ts, which makes them all.)
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import type { Local, Own } from './cut';
import type { Engine } from './engine';
import { apartOf, faceOf, roundOf, sideOf, SKIN_MM, type Joint, type Place } from './jointFace';
import type { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface PinSizes {
  /** How wide it may be, the widest that fits first, and how far it sticks out, the longest first, mm. */
  widthsMm: readonly number[];
  longMm: readonly number[];
  /** Its tip slopes in at 45 degrees over this length, and so does the end of its hole, mm. */
  tipMm: number;
  /** It starts this far inside its own part, mm. */
  rootMm: number;
  /** Material that stays round its hole and beside its foot: no pin comes nearer to the skin or to another cut, mm. */
  wallMm: number;
  /** This much more on the sides where there is room for it, so that what is beside it, as the peg of the next joint, has room as well, mm. */
  spareMm: number;
  /** Two pins stand at least this many times their width apart. */
  apart: number;
  /** Each mm off the long middle line of the joint counts as this many mm nearer to the other pin. */
  offLine: number;
  /** The face may rise and fall this much under a pin, and faces this near each other meet, mm. */
  flatMm: number;
  nearMm: number;
}
export interface TaperSizes {
  /** How far inside the outline of the cut it starts, the widest first, and how far it goes in, the deepest first, mm. */
  insetsMm: readonly number[];
  deepMm: readonly number[];
  /** Its sides lean in by this, degrees. */
  leanDeg: number;
  wallMm: number;
  leastMm2: number;
}
/** A pin, by number of the part it is on and the part with its hole. `at`: on the face of its own part; `way`: out of that part. `lengthMm`: how far it goes into the other part. */
export interface Pin { on: number; into: number; at: Vec3; way: Vec3; widthMm: number; lengthMm: number; /** The two faces lie this far apart, mm. */ apartMm: number }
export interface Taper { on: number; into: number; /** Out of its part. */ way: Vec3; lengthMm: number; insetMm: number }
/** What a connector is as solids: what is added to its part, and what is taken from the other. */
export interface Solids { add: Manifold; hole: Manifold }

const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** What the search needs to know of the parts. `inside`: whether all of a solid lies in a part, clear of the holes and pins made before. */
export interface Room {
  parts: readonly Local[];
  /** The two parts of the joint. */
  pair: readonly [number, number];
  trees: (i: number) => TriTree;
  taken: readonly TriMesh[][];
  inside: (part: number, solid: Manifold) => boolean;
  gapMm: number;
  endGapMm: number;
  mouthMm: number;
}

/** A round solid with a sloped end: `tip` long, as narrow at the end as that makes it. */
function pointed(engine: Engine, own: Own, at: Vec3, way: Vec3, radius: number, from: number, to: number, tip: number): Manifold {
  const side = sideOf(way), body = own(roundOf(engine, at, way, side, radius, from, to - tip)), end = own(roundOf(engine, at, way, side, radius - tip, to - 0.01, to));
  return own(engine.Manifold.hull([body, end]));
}
export function pinSolids(engine: Engine, own: Own, p: Pin, s: PinSizes, { gapMm, endGapMm, mouthMm }: Pick<Room, 'gapMm' | 'endGapMm' | 'mouthMm'>): Solids {
  const r = p.widthMm / 2, far = p.apartMm + p.lengthMm, mouth = r + gapMm;
  // The hole starts a little before the face, which may rise there, and is wider at its mouth, as the first layer spreads.
  const before = p.apartMm - s.flatMm - 0.5, hole = pointed(engine, own, p.at, p.way, mouth, before, far + endGapMm, s.tipMm), side = sideOf(p.way);
  const wide = own(roundOf(engine, p.at, p.way, side, mouth + mouthMm, before, p.apartMm + SKIN_MM)), narrow = own(roundOf(engine, p.at, p.way, side, mouth, p.apartMm + mouthMm, p.apartMm + mouthMm + 0.01));
  return { add: pointed(engine, own, p.at, p.way, r, -s.rootMm, far, s.tipMm), hole: own(hole.add(own(engine.Manifold.hull([wide, narrow])))) };
}

/**
 * Two pins far apart along the long middle line of the joint, so that they line the parts up and these cannot turn; one in the middle
 * where only one fits. `wide`, `long`: chosen by hand, then the largest that fits. Nothing when there is no flat face with room.
 */
export function pinsIn(engine: Engine, own: Own, room: Room, on: number, sizes: PinSizes, hand: { widthMm?: number; lengthMm?: number } = {}): Pin[] {
  const { pair, gapMm, endGapMm, mouthMm } = room, down = (from: number): number[] => Array.from({ length: Math.max(1, Math.floor((from - 2) / 0.5) + 1) }, (_, i) => from - 0.5 * i);
  const widths = hand.widthMm !== undefined ? down(hand.widthMm) : sizes.widthsMm, longs = hand.lengthMm !== undefined ? down(hand.lengthMm) : sizes.longMm;
  const across = Math.max(...widths) / 2 + gapMm + mouthMm + sizes.wallMm, joint = faceOf(room.parts, pair, room.trees, room.taken, sizes, { across: across + sizes.spareMm + 2, deep: Math.max(...longs) + endGapMm + sizes.wallMm + 1 });
  if (!joint?.flatEnough) return [];
  const first = pair[0] === on, line = joint.longLine();
  const pinAt = (p: Place, widthMm: number, lengthMm: number): Pin => ({ on, into: first ? pair[1] : pair[0], at: joint.point(p, first ? -p.level[0] : p.level[1]), way: first ? joint.way : along([0, 0, 0], joint.way, -1), widthMm, lengthMm, apartMm: Math.max(0, p.level[0] + p.level[1]) });
  /** The exact check: its foot in its own part and its hole in the other, each with the wall round it. */
  const whole = (p: Pin): boolean => {
    const r = p.widthMm / 2 + sizes.wallMm, side = sideOf(p.way), start = sizes.flatMm + SKIN_MM;
    return room.inside(p.on, own(roundOf(engine, p.at, p.way, side, r, -sizes.rootMm - sizes.wallMm, -start))) && room.inside(p.into, own(roundOf(engine, p.at, p.way, side, r + gapMm, p.apartMm + start, p.apartMm + p.lengthMm + endGapMm + sizes.wallMm)));
  };
  const placesFor = (w: number, l: number, spare = 0): Place[] => joint.fitting(w / 2 + gapMm + mouthMm + spare, first ? [sizes.rootMm, l + endGapMm] : [l + endGapMm, sizes.rootMm], sizes.wallMm);
  for (const widthMm of widths) for (const lengthMm of longs) for (const spare of [sizes.spareMm, 0]) {
    let fit = placesFor(widthMm, lengthMm, spare);
    for (let n = 0; n < TRIES && fit.length > 1; n++) {
      const two = bestTwo(fit, line, sizes.offLine);
      if (!two || apartOf(...two) < sizes.apart * widthMm) break;
      const pins = two.map((p) => pinAt(p, widthMm, lengthMm)), bad = two.find((_, i) => !whole(pins[i]!));
      if (!bad) return pins;
      fit = fit.filter((q) => apartOf(bad, q) > 0.25 * widthMm);
    }
  }
  for (const widthMm of widths) for (const lengthMm of longs) {
    let fit = placesFor(widthMm, lengthMm).sort((p, q) => joint.fromMiddle(p) - joint.fromMiddle(q));
    for (let n = 0; n < TRIES && fit.length; n++) {
      const best = fit[0]!, pin = pinAt(best, widthMm, lengthMm);
      if (whole(pin)) return [pin];
      fit = fit.filter((q) => apartOf(best, q) > 0.25 * widthMm);
    }
  }
  return [];
}
const TRIES = 6;
/** The two places furthest apart along a line, less what they lie beside it. */
function bestTwo(fit: readonly Place[], line: ReturnType<Joint['longLine']>, offLine: number): [Place, Place] | null {
  const on = fit.map((p) => ({ p, t: (p.u - line.u) * line.du + (p.v - line.v) * line.dv, off: Math.abs((p.v - line.v) * line.du - (p.u - line.u) * line.dv) * offLine }));
  // Each end by itself: what one is worth does not hang on the other.
  const best = (sign: 1 | -1): (typeof on)[number] => on.reduce((m, q) => (sign * q.t - q.off > sign * m.t - m.off + 1e-9 ? q : m)), a = best(-1), b = best(1);
  return a === b ? null : [a.p, b.p];
}

/** The outline both parts have where they meet in one plane, narrower and leaning in, as a plug on one part and a hole in the other. Null where there is no such face or no room. */
export function taperIn(...given: Parameters<typeof taperOf> extends [...infer A, unknown] ? A : never): (Taper & Solids) | null {
  // A set: the library gives the same section back where there was nothing to do.
  const flat = new Set<CrossSection>();
  try {
    return taperOf(...given, (c) => (flat.add(c), c));
  } finally {
    flat.forEach((c) => c.delete());
  }
}
function taperOf(engine: Engine, own: Own, room: Room, on: number, sizes: TaperSizes, solids: (i: number) => Manifold[], face: { at: Vec3; way: Vec3; areaMm2: number }, hand: { lengthMm?: number }, keep: (c: CrossSection) => CrossSection): (Taper & Solids) | null {
  const into = room.pair[0] === on ? room.pair[1] : room.pair[0], w = room.pair[0] === on ? face.way : along([0, 0, 0], face.way, -1), u = sideOf(w), v = cross(w, u), o = face.at;
  // Seen with the face at height 0 and the other part above it.
  const flat = [u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, -dot(o, u), -dot(o, v), -dot(o, w), 1] as Parameters<Manifold['transform']>[0], back = [...u, 0, ...v, 0, ...w, 0, ...o, 1] as Parameters<Manifold['transform']>[0];
  const cut = (i: number, h: number): CrossSection => keep(engine.CrossSection.union(solids(i).map((s) => keep(own(s.transform(flat)).slice(h)))));
  const shared = keep(cut(on, -0.05).intersect(cut(into, 0.05))), all = shared.decompose().map(keep).sort((a, b) => b.area() - a.area())[0];
  // Not one plane, or only a little of the joint in it.
  if (!all || all.area() < 0.6 * face.areaMm2) return null;
  const lean = Math.tan((sizes.leanDeg * Math.PI) / 180);
  /** `c` from `from` to `to`, narrower upward, as if it were as wide as it is at height 0. */
  const block = (c: CrossSection, to: number): Manifold => {
    const { min, max } = c.bounds(), mid: [number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2], less = 2 * to * lean, by = [0, 1].map((k) => Math.max(0.3, 1 - less / (max[k]! - min[k]!))) as [number, number];
    return own(own(keep(c.translate([-mid[0], -mid[1]])).extrude(to, 0, 0, by)).translate([...mid, 0]));
  };
  const place = (m: Manifold): Manifold => own(m.transform(back));
  for (const insetMm of sizes.insetsMm) {
    // Out and in again, so that thin tongues of the outline are left out.
    const base = keep(keep(all.offset(-insetMm - 0.5, 'Round')).offset(0.5, 'Round')), plug = base.isEmpty() ? null : keep(keep(base.decompose().map(keep).sort((a, b) => b.area() - a.area())[0]!).simplify(0.02));
    if (!plug || plug.area() < sizes.leastMm2) return null;
    for (const lengthMm of hand.lengthMm !== undefined ? [hand.lengthMm, ...sizes.deepMm.filter((d) => d < hand.lengthMm!)] : sizes.deepMm) {
      const hole = keep(plug.offset(room.gapMm, 'Round')), walls = place(own(own(keep(hole.offset(sizes.wallMm - 0.05, 'Round')).extrude(lengthMm + room.endGapMm + sizes.wallMm - 0.05)).translate([0, 0, 0.05])));
      const root = own(own(plug.extrude(1)).translate([0, 0, -1]));
      if (!room.inside(on, place(own(own(plug.extrude(0.95)).translate([0, 0, -1])))) || !room.inside(into, walls)) continue;
      return { on, into, way: w, lengthMm, insetMm, add: place(own(root.add(block(plug, lengthMm)))), hole: place(own(block(hole, lengthMm + room.endGapMm).add(own(own(hole.extrude(0.5)).translate([0, 0, -0.5]))))) };
    }
  }
  return null;
}
