/**
 * Connectors that are part of one of the two parts, with a hole for them in the other: round pins, and a taper, which is the outline of
 * the cut itself, narrower and leaning in. Both only on a flat face. (The third kind, a loose peg, is in pegs.ts, which makes them all.)
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import type { Local, Own } from './cut';
import { withSolids, type Engine } from './engine';
import { acrossOf, apartOf, axisOf, faceOf, placeFrom, roundOf, sideOf, SKIN_MM, unit, type Joint, type Place, type Tilt } from './jointFace';
import { deepest, leanIn } from './leanIn';
import type { PlugShape } from './loopPlug';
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
/** The four numbers of a taper: how far it stands out, how much its sides lean in, how much of the face it covers (0 to 1), and the room on each side. The same as those of `loopPlug.ts`. */
export type TaperShape = PlugShape;
/** `heightMm`, `taperDeg` and `coverShare`: to begin with; the room is that of the pegs. */
export interface TaperSizes extends Omit<PlugShape, 'gapMm'> {
  /** What does not fit is made less wide and less high, by these shares. */
  less: readonly number[];
  /** Material that stays round its hole and behind it, mm. */
  wallMm: number;
  /** Its corners are rounded with this radius, and it is never narrower than `leastMm`, mm. */
  roundMm: number;
  leastMm: number;
  /** Its end is this wide at least, mm: where the walls would meet sooner it is made less high, but no less than `leastHighMm`. */
  endMm: number;
  leastHighMm: number;
  /** Nowhere is a wall further from its place than this, mm. */
  stepMm: number;
}
/** The face two parts meet in: a point on the face of the part with the taper, the way out of it, a way across, and its outlines seen so. */
export interface TaperFace { at: Vec3; way: Vec3; side: Vec3; outline: [number, number][][] }
/** A pin, by number of the part it is on and the part with its hole. `at`: on the face of its own part; `way`: out of that part. `lengthMm`: how far it goes into the other part. */
export interface Pin { on: number; into: number; at: Vec3; way: Vec3; widthMm: number; lengthMm: number; /** The two faces lie this far apart, mm. */ apartMm: number; tilt?: Tilt }
export interface Taper { on: number; into: number; /** Out of its part. */ way: Vec3; /** As it was made. */ shape: TaperShape; areaMm2: number; /** The two faces lie this far apart, mm. */ apartMm: number; face: TaperFace; /** Moved this far from its own place, as `outline` is seen. */ shift?: [number, number]; /** Its middle, from the middle of the joint (`acrossOf`). */ place?: [number, number]; tilt?: Tilt; /** Its walls all lean in alike, and its gap is square to them (peg layout 15). Missing: as made before that. */ even?: true }
/** Why there is no taper: its walls would meet too soon, or it would catch on the other part on its way out. */
export type NoTaper = 'sharp' | 'caught';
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
  /** Whether hardly anything of a part is in a solid. */
  clear: (part: number, solid: Manifold) => boolean;
  gapMm: number;
  endGapMm: number;
  mouthMm: number;
}
/** The middle of the joint, and the place chosen by hand: to the right of it and up (`acrossOf`), mm. */
export interface AtHand { middle: Vec3; at?: readonly [number, number] }
/** From the place asked for (1) back toward the one known to fit (0): the first step that fits, then a little further out again. Null when none does. */
export function furthestOut<T>(farMm: number, tryAt: (t: number) => T | null): T | null {
  const steps = Math.min(24, Math.max(1, Math.ceil(farMm / 0.5)));
  for (let i = steps; i > 0; i--) {
    let best = tryAt(i / steps);
    if (!best) continue;
    for (let k = 0, lo = i / steps, hi = (i + 1) / steps; k < 3 && i < steps; k++) {
      const mid = (lo + hi) / 2, more = tryAt(mid);
      if (more) { best = more; lo = mid; } else hi = mid;
    }
    return best;
  }
  return null;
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
export function pinsIn(engine: Engine, own: Own, room: Omit<Room, 'clear'>, on: number, sizes: PinSizes, hand: { widthMm?: number; lengthMm?: number; count?: 1 | 2; betweenMm?: number; place?: AtHand } = {}): Pin[] {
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
  const deepFor = (l: number): [number, number] => (first ? [sizes.rootMm, l + endGapMm] : [l + endGapMm, sizes.rootMm]);
  const placesFor = (w: number, l: number, spare = 0): Place[] => joint.fitting(w / 2 + gapMm + mouthMm + spare, deepFor(l), sizes.wallMm);
  // By hand many sizes are tried: a width that has no place at its shortest has none at all.
  const none = new Map<number, boolean>(), skip = (w: number): boolean => { if (longs.length < 5) return false; if (!none.has(w)) none.set(w, !placesFor(w, Math.min(...longs)).length); return none.get(w)!; };
  /** The distance and the place chosen by hand, as near as they fit. */
  const settle = (pins: Pin[], places: readonly Place[], w: number, l: number): Pin[] => {
    const { betweenMm, place } = hand;
    if (betweenMm === undefined && !place?.at) return pins;
    const p = places[0]!, q = places[1] ?? p, far = apartOf(p, q), way = far ? [(q.u - p.u) / far, (q.v - p.v) / far] as const : [0, 0] as const, middle = { u: (p.u + q.u) / 2, v: (p.v + q.v) / 2 };
    const at = (m: { u: number; v: number }, d: number): Pin[] | null => {
      const out: Pin[] = [];
      for (const s of far ? [-0.5, 0.5] : [0]) {
        const one = joint.placeAt(m.u + s * d * way[0], m.v + s * d * way[1], w / 2 + gapMm + mouthMm, deepFor(l), sizes.wallMm), pin = one && pinAt(one, w, l);
        if (!pin || !whole(pin)) return null;
        out.push(pin);
      }
      return out;
    };
    let now = pins, d = far;
    if (far && betweenMm !== undefined) {
      // Never so near that the wall between the two holes gets too thin.
      const want = Math.max(betweenMm, w + 2 * (gapMm + mouthMm) + sizes.wallMm), got = furthestOut(Math.abs(want - far), (t) => { const to = far + t * (want - far), made = at(middle, to); return made && { made, to }; });
      if (got) ({ made: now, to: d } = got);
    }
    if (place?.at) {
      const { right, up } = acrossOf(joint.way), to = joint.seen(along(along(place.middle, right, place.at[0]), up, place.at[1])), du = to.u - middle.u, dv = to.v - middle.v;
      now = furthestOut(Math.hypot(du, dv), (t) => at({ u: middle.u + t * du, v: middle.v + t * dv }, d)) ?? now;
    }
    return now;
  };
  if (hand.count !== 1) for (const widthMm of widths) for (const lengthMm of longs) for (const spare of [sizes.spareMm, 0]) {
    if (skip(widthMm)) continue;
    let fit = placesFor(widthMm, lengthMm, spare);
    for (let n = 0; n < TRIES && fit.length > 1; n++) {
      const two = bestTwo(fit, line, sizes.offLine);
      if (!two || apartOf(...two) < sizes.apart * widthMm) break;
      const pins = two.map((p) => pinAt(p, widthMm, lengthMm)), bad = two.find((_, i) => !whole(pins[i]!));
      if (!bad) return settle(pins, two, widthMm, lengthMm);
      fit = fit.filter((q) => apartOf(bad, q) > 0.25 * widthMm);
    }
  }
  for (const widthMm of widths) for (const lengthMm of longs) {
    if (skip(widthMm)) continue;
    let fit = placesFor(widthMm, lengthMm).sort((p, q) => joint.fromMiddle(p) - joint.fromMiddle(q));
    for (let n = 0; n < TRIES && fit.length; n++) {
      const best = fit[0]!, pin = pinAt(best, widthMm, lengthMm);
      if (whole(pin)) return settle([pin], [best], widthMm, lengthMm);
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

/**
 * The outline both parts have where they meet in one plane, narrower and leaning in, as a plug on one part and a hole in the other.
 * What was asked for by hand is made smaller until it fits. Null where there is no such face or no room. `even`: see `Taper.even`.
 */
export function taperIn(engine: Engine, own: Own, room: Room, on: number, sizes: TaperSizes, solids: (i: number) => Manifold[], face: { at: Vec3; way: Vec3; areaMm2: number; apartMm: number }, hand: Partial<TaperShape> = {}, byHand?: AtHand, even = true): (Taper & Solids) | NoTaper | null {
  return withSections((keep) => {
    const first = room.pair[0] === on, into = first ? room.pair[1] : room.pair[0], way = first ? face.way : along([0, 0, 0], face.way, -1), at = first ? face.at : along(face.at, face.way, face.apartMm), { apartMm } = face;
    const seen = { at, way, side: sideOf(way) }, back = placeOf(seen), v = cross(way, seen.side), o = at, [u, w] = [seen.side, way];
    // Seen with the face of its own part at height 0 and the other part above it.
    const flat = [u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, -dot(o, u), -dot(o, v), -dot(o, w), 1] as Matrix;
    const cut = (i: number, h: number): CrossSection => keep(engine.CrossSection.union(solids(i).map((q) => keep(own(q.transform(flat)).slice(h)))));
    const all = largest(keep(cut(on, -0.05).intersect(cut(into, apartMm + 0.05))), keep);
    // Not one plane, or only a little of the joint in it.
    if (!all || all.area() < 0.6 * face.areaMm2) return null;
    const want: TaperShape = { heightMm: hand.heightMm ?? sizes.heightMm, taperDeg: hand.taperDeg ?? sizes.taperDeg, coverShare: hand.coverShare ?? sizes.coverShare, gapMm: hand.gapMm ?? room.gapMm };
    let why: NoTaper | null = null;
    for (const lessWide of sizes.less) for (const lessHigh of sizes.less) {
      const shape = { ...want, coverShare: want.coverShare * lessWide, heightMm: want.heightMm * lessHigh }, start = plugIn(all, shape.coverShare, sizes, keep);
      if (!start) return why;
      if (even) {
        shape.heightMm = Math.min(shape.heightMm, highest(start, shape.taperDeg, apartMm, sizes, keep));
        if (shape.heightMm < Math.min(sizes.leastHighMm, want.heightMm * lessHigh)) { why ??= 'sharp'; continue; }
      }
      const deep = shape.heightMm + room.endGapMm + sizes.wallMm - 0.05, place = (m: Manifold): Manifold => own(m.transform(back));
      // Its own place, from the middle of the joint, and how far it is to be moved from there.
      const [cx, cy] = centreOf(start.toPolygons()), point = (dx: number, dy: number): Vec3 => along(along(at, seen.side, cx + dx), v, cy + dy), mine = byHand && placeFrom(byHand.middle, point(0, 0), way), { right, up } = acrossOf(way);
      const move = mine && byHand.at ? along(along([0, 0, 0], right, byHand.at[0] - mine[0]), up, byHand.at[1] - mine[1]) : null, dx = move ? dot(move, seen.side) : 0, dy = move ? dot(move, v) : 0;
      const tryAt = (t: number): (Taper & Solids) | null => {
        const plug = t ? keep(start.translate([t * dx, t * dy])) : start, wide = keep(plug.offset((even ? shape.gapMm / Math.cos((shape.taperDeg * Math.PI) / 180) : shape.gapMm) + sizes.wallMm - 0.05, 'Round'));
        // Past the edge of the cut, seen flat: that needs no solids.
        if (t && keep(wide.subtract(all)).area() > 0.01) return null;
        if (!room.inside(on, place(own(own(plug.extrude(0.95)).translate([0, 0, -1])))) || !room.inside(into, place(own(own(wide.extrude(deep)).translate([0, 0, apartMm + 0.05]))))) return null;
        // On its way out it goes through what lies behind its foot: that has to be its own part, or nothing.
        if (even && !room.clear(into, place(own(own(plug.extrude(apartMm + shape.heightMm - 0.05)).translate([0, 0, -apartMm - shape.heightMm]))))) { why = 'caught'; return null; }
        const { add, hole } = even ? evenSolids(engine, own, plug, shape, apartMm, room.endGapMm, sizes, keep) : taperSolids(own, plug, shape, apartMm, room.endGapMm, keep);
        return { on, into, way, shape, ...(even && { even }), areaMm2: plug.area(), apartMm, face: { ...seen, outline: all.toPolygons() }, ...(t && { shift: [t * dx, t * dy] as [number, number] }), ...(byHand && { place: placeFrom(byHand.middle, point(t * dx, t * dy), way) }), add: place(add), hole: place(hole) };
      };
      const made = (move && furthestOut(Math.hypot(dx, dy), tryAt)) ?? tryAt(0);
      if (made) return made;
    }
    return why;
  });
}
/** The face of a cut that is not made yet: its line, seen square to the plane it lies in or near. `way`: out of the part that gets the plug. */
export function taperFace(line: readonly Vec3[], at: Vec3, normal: Vec3): TaperFace {
  const l = Math.hypot(...normal) || 1, way: Vec3 = [normal[0] / l, normal[1] / l, normal[2] / l], side = sideOf(way), v = cross(way, side);
  const seen = line.map((p): [number, number] => { const d = along(p, at, -1); return [dot(d, side), dot(d, v)]; }), turns = seen.reduce((s, a, i) => { const b = seen[(i + 1) % seen.length]!; return s + a[0] * b[1] - a[1] * b[0]; }, 0);
  // The way round that the library counts as filled.
  return { at, way, side, outline: [turns < 0 ? seen.reverse() : seen] };
}
/** The face of a joint and the plug on it, as triangles, without making the parts: quick enough to follow a slider. Null when the plug would be too small. */
/**
 * Leans a solid that was made upright on a face at `at`: heights over the face go along its axis instead. What lies flat on the face stays
 * so, wider by as much as the lean takes off, so that seen along the axis it keeps its shape: a gap is the same all round, and nothing is
 * left open between the foot and the face. Upright it is as high as it is long; whatever has to reach a height over the face is made
 * longer by `1 / cos` first.
 */
export function leaned(own: Own, solid: Manifold, at: Vec3, way: Vec3, tilt: Tilt | undefined): Manifold {
  if (!tilt?.deg) return solid;
  const a = axisOf({ way, tilt }), c = dot(a, way), f = unit(along(a, way, -c)), e = cross(way, f);
  const m = [0, 1, 2].map((r) => [0, 1, 2].map((k) => a[r]! * way[k]! + (f[r]! * f[k]!) / c + e[r]! * e[k]!)), move = [0, 1, 2].map((r) => at[r]! - m[r]!.reduce((s, v, k) => s + v * at[k]!, 0));
  return own(solid.transform([m[0]![0]!, m[1]![0]!, m[2]![0]!, 0, m[0]![1]!, m[1]![1]!, m[2]![1]!, 0, m[0]![2]!, m[1]![2]!, m[2]![2]!, 0, move[0]!, move[1]!, move[2]!, 1]));
}
export const cosOf = (tilt: Tilt | undefined): number => Math.cos(((tilt?.deg ?? 0) * Math.PI) / 180);
/** Which way it leans, on the face as it is seen flat, degrees. */
function turnTo(face: Pick<TaperFace, 'way' | 'side'>, tilt: Tilt): number {
  const a = axisOf({ way: face.way, tilt }), f = unit(along(a, face.way, -dot(a, face.way)));
  return (Math.atan2(dot(f, cross(face.way, face.side)), dot(f, face.side)) * 180) / Math.PI;
}
/** An outline on the face as it is seen along the axis: narrower the way it leans. `leaned` makes it as wide as it was again. */
function seenAlong(c: CrossSection, face: Pick<TaperFace, 'way' | 'side'>, tilt: Tilt | undefined, keep: Keep): CrossSection {
  if (!tilt?.deg) return c;
  const turn = turnTo(face, tilt);
  return keep(keep(keep(c.rotate(-turn)).scale([cosOf(tilt), 1])).rotate(turn));
}
/** A plug with this foot and its hole, leaning by `tilt`, in place. `foot`, `room`: what has to be free for them, each with the wall, in its own part and in the other. */
export function plugSolids(engine: Engine, own: Own, foot: CrossSection, face: Pick<TaperFace, 'at' | 'way' | 'side'>, shape: TaperShape, apartMm: number, endGapMm: number, sizes: Pick<TaperSizes, 'wallMm' | 'stepMm'>, tilt: Tilt | undefined, even: boolean, keep: Keep): Solids & { foot: Manifold; room: Manifold } {
  const back = placeOf(face), plug = seenAlong(foot, face, tilt, keep), far = apartMm / cosOf(tilt), put = (m: Manifold): Manifold => leaned(own, own(m.transform(back)), face.at, face.way, tilt), { add, hole } = even ? evenSolids(engine, own, plug, shape, far, endGapMm, sizes, keep, face, tilt) : taperSolids(own, plug, shape, far, endGapMm, keep);
  const { wallMm } = sizes, wide = keep((even ? holeOf(plug, shape, keep, face, tilt) : keep(plug.offset(shape.gapMm, 'Round'))).offset(wallMm - 0.05, 'Round')), deep = shape.heightMm + endGapMm + wallMm - 0.05;
  return { add: put(add), hole: put(hole), foot: put(own(own(plug.extrude(0.95)).translate([0, 0, -1]))), room: put(own(own(wide.extrude(deep)).translate([0, 0, far + 0.05]))) };
}
/** How high a taper with this foot can be, mm, until its end gets too narrow. */
export function highest(foot: CrossSection, taperDeg: number, apartMm: number, { endMm }: Pick<TaperSizes, 'endMm'>, keep: Keep): number {
  const lean = Math.tan((taperDeg * Math.PI) / 180);
  return lean < 1e-6 ? Infinity : Math.max(0, (deepest(foot, keep) - endMm / 2) / lean - apartMm);
}
/** The same for one that leans: seen along its axis its foot is narrower. */
export const highestLeaning = (foot: CrossSection, face: Pick<TaperFace, 'way' | 'side'>, taperDeg: number, apartMm: number, tilt: Tilt | undefined, sizes: Pick<TaperSizes, 'endMm'>, keep: Keep): number => highest(seenAlong(foot, face, tilt, keep), taperDeg, apartMm / cosOf(tilt), sizes, keep);
/**
 * The outline of the hole for a plug with this outline, at the same height: every wall moved out until it is `gapMm` away, square to it.
 * Upright that is the gap over the cosine of the taper. When the two are leant over (`leaned`) the walls on one side get steeper and
 * those on the other flatter, so there it is a little more on one side than on the other: with the lean along x, a wall that looks to
 * (x, y) moves by the gap times the root of 1 + t2 + t2 T2 - 2 x t T, where t and T are the tangents of the taper and of the lean. An
 * ellipse that is moved along x is that to within 2 %.
 */
function holeOf(plug: CrossSection, { taperDeg, gapMm }: TaperShape, keep: Keep, face?: Pick<TaperFace, 'way' | 'side'>, tilt?: Tilt): CrossSection {
  const t = Math.tan((taperDeg * Math.PI) / 180), T = Math.tan(((tilt?.deg ?? 0) * Math.PI) / 180), all = 1 + t * t + (t * T) ** 2, [near, far] = [-1, 1].map((x) => Math.sqrt(all - 2 * x * t * T)) as [number, number], r = Math.sqrt(all), k = (near + far) / 2 / r;
  if (!face || !tilt?.deg) return keep(plug.offset(gapMm * r, 'Miter', 10));
  const turn = turnTo(face, tilt);
  return keep(keep(keep(keep(keep(plug.rotate(-turn)).scale([1 / k, 1])).offset(gapMm * r, 'Miter', 10)).scale([k, 1])).translate([-(gapMm * (near - far)) / 2, 0]).rotate(turn));
}
/** A plug whose walls all lean in alike, a millimetre into its own part, and its hole, as they stand on height 0 (`leanIn`). `face`, `tilt`: how it is leant over afterwards. */
export function evenSolids(engine: Engine, own: Own, plug: CrossSection, shape: TaperShape, apartMm: number, endGapMm: number, { stepMm }: Pick<TaperSizes, 'stepMm'>, keep: Keep, face?: Pick<TaperFace, 'way' | 'side'>, tilt?: Tilt): Solids {
  const lean = Math.tan((shape.taperDeg * Math.PI) / 180), far = apartMm + shape.heightMm;
  return { add: leanIn(engine, own, plug, lean, 1, far, stepMm, keep), hole: leanIn(engine, own, holeOf(plug, shape, keep, face, tilt), lean, 0.5, far + endGapMm, stepMm, keep) };
}
/** The foot of a taper that was made, on its face. */
export function footOf(engine: Engine, { face, shape, shift }: Pick<Taper, 'face' | 'shape' | 'shift'>, sizes: TaperSizes, keep: Keep): CrossSection | null {
  const start = plugIn(keep(new engine.CrossSection(face.outline)), shape.coverShare, sizes, keep);
  return start && shift ? keep(start.translate([...shift])) : start;
}
export function taperShow(engine: Engine, face: TaperFace, shape: TaperShape, sizes: TaperSizes, apartMm: number, endGapMm: number, shift?: readonly [number, number], tilt?: Tilt, even = false): { face: TriMesh; plug: TriMesh; hole: TriMesh } | null {
  return withSolids((own) => withSections((keep) => {
    const all = keep(new engine.CrossSection(face.outline)), start = plugIn(all, shape.coverShare, sizes, keep), back = placeOf(face), plug = start && shift ? keep(start.translate([...shift])) : start;
    if (!plug) return null;
    if (tilt?.deg) {
      const s = plugSolids(engine, own, plug, face, shape, apartMm, endGapMm, sizes, tilt, even, keep);
      return { face: meshOf(own(own(all.extrude(0.02)).transform(back))), plug: meshOf(s.add), hole: meshOf(own(s.hole.trimByPlane(face.way, dot(face.at, face.way) + apartMm))) };
    }
    const { add, hole } = even ? evenSolids(engine, own, plug, shape, apartMm, endGapMm, sizes, keep) : taperSolids(own, plug, shape, apartMm, endGapMm, keep);
    return { face: meshOf(own(own(all.extrude(0.02)).transform(back))), plug: meshOf(own(add.transform(back))), hole: meshOf(own(own(hole.trimByPlane([0, 0, 1], apartMm)).transform(back))) };
  }));
}
/** The middle of the area of an outline with its holes. */
export function centreOf(outline: readonly (readonly (readonly [number, number])[])[]): [number, number] {
  let area = 0, x = 0, y = 0;
  for (const l of outline) l.forEach((a, i) => { const b = l[(i + 1) % l.length]!, c = a[0] * b[1] - a[1] * b[0]; area += c; x += c * (a[0] + b[0]); y += c * (a[1] + b[1]); });
  return Math.abs(area) < 1e-9 ? [0, 0] : [x / (3 * area), y / (3 * area)];
}
type Matrix = Parameters<Manifold['transform']>[0];
export type Keep = (c: CrossSection) => CrossSection;
/** Outlines are freed by themselves. A set: the library gives the same one back where there was nothing to do. */
export function withSections<T>(work: (keep: Keep) => T): T {
  const flat = new Set<CrossSection>();
  try {
    return work((c) => (flat.add(c), c));
  } finally {
    flat.forEach((c) => c.delete());
  }
}
export function placeOf({ at: o, way: w, side: u }: Pick<TaperFace, 'at' | 'way' | 'side'>): Matrix {
  return [...u, 0, ...cross(w, u), 0, ...w, 0, ...o, 1] as Matrix;
}
export const largest = (c: CrossSection, keep: Keep): CrossSection | undefined => c.decompose().map(keep).sort((a, b) => b.area() - a.area())[0];
export const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };
/** The outline moved in until it covers `share` of the face, without its thin tongues and with its corners rounded. */
export function plugIn(all: CrossSection, share: number, { roundMm, leastMm }: TaperSizes, keep: Keep): CrossSection | null {
  const { min, max } = all.bounds(), want = share * all.area();
  const at = (by: number): CrossSection | undefined => { const c = keep(all.offset(-by - roundMm, 'Round')); return c.isEmpty() ? undefined : largest(keep(c.offset(roundMm, 'Round')), keep); };
  let lo = 0, hi = Math.min(max[0] - min[0], max[1] - min[1]) / 2;
  for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if ((at(mid)?.area() ?? 0) > want) lo = mid; else hi = mid; }
  const plug = at(hi) ?? at(lo);
  if (!plug) return null;
  const { min: a, max: b } = plug.bounds();
  return Math.min(b[0] - a[0], b[1] - a[1]) < leastMm ? null : keep(plug.simplify(0.02));
}
/** As a taper was made before peg layout 15: narrower toward the middle of its outline. Only to make kept ones again. */
export function taperSolids(own: Own, plug: CrossSection, { heightMm, taperDeg, gapMm }: TaperShape, apartMm: number, endGapMm: number, keep: Keep): Solids {
  const lean = Math.tan((taperDeg * Math.PI) / 180), hole = keep(plug.offset(gapMm, 'Round'));
  /** Up to `to`, narrower upward. */
  const block = (c: CrossSection, to: number): Manifold => {
    const { min, max } = c.bounds(), mid: [number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2], by = [0, 1].map((k) => Math.max(0.3, 1 - (2 * to * lean) / (max[k]! - min[k]!))) as [number, number];
    return own(own(keep(c.translate([-mid[0], -mid[1]])).extrude(to, 0, 0, by)).translate([...mid, 0]));
  };
  const foot = (c: CrossSection, down: number): Manifold => own(own(c.extrude(down + 0.01)).translate([0, 0, -down]));
  return { add: own(foot(plug, 1).add(block(plug, apartMm + heightMm))), hole: own(foot(hole, 0.5).add(block(hole, apartMm + heightMm + endGapMm))) };
}
