/**
 * A tapered seat for a part that lies in the surface: an eye, an area of colour (owner, 2026-12-20 and 2026-12-21). From the finished edge
 * of the part its side walls go inward and down at about 45 degrees, as under the head of a countersunk screw, to a flat end; where the
 * body has room behind that, the walls then go straight down as a plug. So the part is thick enough to print, stands on its flat end
 * face up with nothing under its face, and the hole in the body does not show beside it: the two touch along the edge.
 *
 * The part is made new from the model and its own skin: how the cut ran through the inside before does not matter here.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import type { Local, Own } from './cut';
import { isFatal, type Engine } from './engine';
import type { Vec3 } from './types';

export interface SeatSizes {
  /** How far the side walls lean from upright, degrees: 45 prints without support. */
  wallDeg: number;
  /** How deep the slanted walls go below the lowest point of the face before the end, or before they turn straight, mm. */
  taperMm: number;
  /** The thinnest that the middle of a part may be, mm: a part with less room behind it gets no seat. */
  leastMm: number;
  /** The flat end is at least this share of the face, and at least `endMm2`: else the walls are made shorter. */
  endShare: number;
  endMm2: number;
  /** Automatic gives a seat to what lies flat in the surface: its skin rises and falls by less than this times the size of its face. */
  flat: number;
}
export interface SeatAsk extends SeatSizes {
  /** Room between the part and the body: beside the walls, around the plug and under the end, mm. */
  gapMm: number;
  endGapMm: number;
  /** Along the edge the two touch for this far, mm. */
  ledgeMm: number;
  /** How long the plug under the flat end is where there is room, mm. */
  deepMm: number;
  /** Material that stays behind the hole, mm. */
  behindMm: number;
}
export interface Seat {
  /** What the part is now, and what the body loses. */
  part: Manifold;
  hole: Manifold;
  /** All that lies above its walls and its end, and a little under them: what the object had deeper than that goes back to the body. */
  above: Manifold;
  /** The way out of the body. */
  way: Vec3;
  /** Its end: the section it stands on, mm2, and how far that lies below the lowest point of the face, mm. */
  areaMm2: number;
  depthMm: number;
  holeMm: number;
  /** Of that, the straight plug under the slanted walls, mm: 0 with a flat end only. */
  plugMm: number;
  share: number;
}

/** The slanted wall passes this far above the edge, so that it leaves through the skin just inside it and never beside it, mm. */
const RAISE_MM = 0.05;
/** Along the edge the body stands back by this much: the two touch, and rounding cannot make them share space, mm. */
const HAIR_MM = 0.01;
/** What an object had deeper than its seat goes back to the body from this far under its walls, mm: less than the gap, so the hole is cut after. */
const LOWER_MM = 0.1;
/** Points along the edge are no further apart than this, mm. */
const STEP_MM = 1;
/** A corner that turns in is rounded in steps of this many degrees. */
const FAN_DEG = 15;

/** How much the skin of something rises and falls along the way it faces, against the size of its face: small for what lies in the surface. */
export function flatness(mesh: Local): { way: Vec3; ratio: number } | null {
  const f = frameOf(mesh);
  if (!f) return null;
  let low = Infinity, high = -Infinity, area = 0;
  const { positions: p, indices: x, source } = mesh, [u, v, w] = f;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! < 0) continue;
    const q = [0, 1, 2].map((k) => { const i = 3 * x[3 * t + k]!; return [p[i]! * u[0] + p[i + 1]! * u[1] + p[i + 2]! * u[2], p[i]! * v[0] + p[i + 1]! * v[1] + p[i + 2]! * v[2], p[i]! * w[0] + p[i + 1]! * w[1] + p[i + 2]! * w[2]]; });
    for (const c of q) [low, high] = [Math.min(low, c[2]!), Math.max(high, c[2]!)];
    area += Math.max(0, (q[1]![0]! - q[0]![0]!) * (q[2]![1]! - q[0]![1]!) - (q[1]![1]! - q[0]![1]!) * (q[2]![0]! - q[0]![0]!)) / 2;
  }
  return area > 0 ? { way: w, ratio: (high - low) / Math.sqrt(area) } : null;
}

/** Across, across and out: the way the skin of an object faces, taken over all of it. Null without skin, or when it faces every way alike. */
function frameOf({ positions: p, indices: x, source }: Local): [Vec3, Vec3, Vec3] | null {
  const sum: Vec3 = [0, 0, 0];
  let all = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! < 0) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) sum[k]! += n[k]!;
    all += Math.hypot(...n);
  }
  const l = Math.hypot(...sum);
  if (!(l > 0.3 * all)) return null;
  const w = sum.map((q) => q / l) as Vec3, least = w.map(Math.abs).indexOf(Math.min(...w.map(Math.abs))), e = [0, 1, 2].map((k) => Number(k === least)) as Vec3;
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const n = cross(w, e), ln = Math.hypot(...n), u = n.map((q) => q / ln) as Vec3;
  return [u, cross(w, u), w];
}

/**
 * The seat of an object with the skin of `mesh` (its triangles with a source), cut from `model`. `fits`: whether the body has the room
 * that a hole takes, with material behind it; `near` is the model around the object. Null when the object does not lie flat enough for a seat, or the body has no room for one.
 */
export function seatOf(engine: Engine, own: Own, keep: (c: CrossSection) => CrossSection, model: Manifold, mesh: Local, ask: SeatAsk, fits: (hole: Manifold, near: Manifold, way: Vec3) => boolean): Seat | null {
  const frame = frameOf(mesh);
  if (!frame) return null;
  const [u, v, w] = frame, { positions: p, indices: x, source } = mesh;
  // The skin, seen along the way out: across, across, and how high.
  const skin: number[] = [], outlines: [number, number][][] = [];
  let low = Infinity, top = -Infinity;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! < 0) continue;
    const q = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]! * u[0] + p[i + 1]! * u[1] + p[i + 2]! * u[2], p[i]! * v[0] + p[i + 1]! * v[1] + p[i + 2]! * v[2], p[i]! * w[0] + p[i + 1]! * w[1] + p[i + 2]! * w[2]]; });
    for (const c of q) {
      skin.push(...c);
      [low, top] = [Math.min(low, c[2]), Math.max(top, c[2])];
    }
    const area = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0]), flat = q.map((c): [number, number] => [c[0], c[1]]);
    if (area) outlines.push(area > 0 ? flat : flat.reverse());
  }
  if (!outlines.length) return null;
  const face = keep(keep(new engine.CrossSection(outlines)).simplify(0.01)), all = face.area();
  if (face.isEmpty() || !(all > 0)) return null;
  const heightAt = (a: number, b: number): number | null => {
    let best: number | null = null;
    for (let i = 0; i < skin.length; i += 9) {
      const ax = skin[i]!, ay = skin[i + 1]!, ux = skin[i + 3]! - ax, uy = skin[i + 4]! - ay, vx = skin[i + 6]! - ax, vy = skin[i + 7]! - ay, d = ux * vy - uy * vx;
      if (!d) continue;
      const g = ((a - ax) * vy - (b - ay) * vx) / d, h = (ux * (b - ay) - uy * (a - ax)) / d;
      if (g < -1e-6 || h < -1e-6 || g + h > 1 + 1e-6) continue;
      const z = skin[i + 2]! + g * (skin[i + 5]! - skin[i + 2]!) + h * (skin[i + 8]! - skin[i + 2]!);
      if (best === null || z > best) best = z;
    }
    return best;
  };
  /** Where the outline was made simpler it may lie a hair beside the skin: then the skin nearest to it. */
  const nearest = (a: number, b: number): number => {
    let best = Infinity, z = low;
    for (let i = 0; i < skin.length; i += 3) {
      const d = (skin[i]! - a) ** 2 + (skin[i + 1]! - b) ** 2;
      if (d < best) [best, z] = [d, skin[i + 2]!];
    }
    return z;
  };

  // Along the edge: points with the way in from there, and how high the skin lies. A corner that turns in gets the ways between, too.
  const lean = Math.tan((ask.wallDeg * Math.PI) / 180), end = Math.max(ask.endGapMm, ask.gapMm);
  const deepest = low - ask.taperMm - ask.deepMm - end - 1, out = 0.05, touch = Math.max(ask.ledgeMm, 0.05);
  type Point = { at: [number, number]; into: [number, number]; h: number };
  const runs: Point[][] = [];
  for (const outline of face.toPolygons()) {
    const n = outline.length, into = outline.map(([ax, ay], i): [number, number] => {
      const [bx, by] = outline[(i + 1) % n]!, l = Math.hypot(bx - ax, by - ay) || 1;
      return [-(by - ay) / l, (bx - ax) / l];
    });
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % n]!, l = Math.hypot(bx - ax, by - ay), mine = into[i]!, before = into[(i + n - 1) % n]!;
      const hOf = (a: number, b: number, d: [number, number]): number => heightAt(a + 0.01 * d[0], b + 0.01 * d[1]) ?? heightAt(a, b) ?? nearest(a, b);
      // The corner: where the edge turns in, the walls of its two sides leave a wedge between them.
      const turn = before[0] * mine[1] - before[1] * mine[0], angle = Math.atan2(turn, before[0] * mine[0] + before[1] * mine[1]);
      if (angle < -1e-4) {
        const steps = Math.max(1, Math.ceil((-angle * 180) / Math.PI / FAN_DEG)), h = hOf(ax, ay, [(before[0] + mine[0]) / 2, (before[1] + mine[1]) / 2]);
        runs.push(Array.from({ length: steps + 1 }, (_, k) => {
          const a = (angle * k) / steps, c = Math.cos(a), s = Math.sin(a);
          return { at: [ax, ay], into: [c * before[0] - s * before[1], s * before[0] + c * before[1]], h };
        }));
      }
      if (!l) return;
      const pieces = Math.max(1, Math.ceil(l / STEP_MM));
      runs.push(Array.from({ length: pieces + 1 }, (_, k) => {
        const a = ax + ((bx - ax) * k) / pieces, b = ay + ((by - ay) * k) / pieces;
        return { at: [a, b], into: mine, h: hOf(a, b, mine) };
      }));
    });
  }
  // In each section: how far in, how high. The part loses what lies under its wall. The body keeps what lies under the same wall along
  // the edge, where the two touch, and under a wall that is lower by the gap further in.
  // Where the edge lies higher than its lowest point the wall is steeper, so that all of it ends on the one flat end: a part that follows
  // a curve of the body is thicker there, and still stands flat. `slope`: how much the wall falls for each mm inward.
  type Profile = (h: number, slope: number) => [number, number][];
  const wall: Profile = (h, slope) => [[-out, h + RAISE_MM + slope * out], [(h + RAISE_MM - deepest) / slope, deepest], [-out, deepest]];
  const edge: Profile = (h, slope) => [[-out, h + RAISE_MM - HAIR_MM + slope * out], [touch, h + RAISE_MM - HAIR_MM - slope * touch], [touch, deepest], [-out, deepest]];
  const under: Profile = (h, slope) => [[-1.2, h - LOWER_MM + slope * 1.2], [(h - LOWER_MM - deepest) / slope, deepest], [-1.2, deepest]];
  const back: Profile = (h, slope) => { const drop = ask.gapMm * Math.hypot(1, slope); return [[touch - 0.01, h + RAISE_MM - drop - slope * (touch - 0.01)], [(h + RAISE_MM - drop - deepest) / slope, deepest], [touch - 0.01, deepest]]; };
  const swept = (profile: Profile, floor: number, taper: number): Manifold | null => {
    const pieces: Manifold[] = [], section = ({ at, into, h }: Point): Vec3[] => profile(h, Math.max(1, (h + RAISE_MM - floor) / taper) / lean).map(([by, z]): Vec3 => [at[0] + by * into[0], at[1] + by * into[1], z]);
    for (const run of runs) for (let i = 0; i + 1 < run.length; i++) {
      try {
        const piece = own(engine.Manifold.hull([...section(run[i]!), ...section(run[i + 1]!)]));
        if (piece.volume() > 0) pieces.push(piece);
      } catch (e) {
        if (isFatal(e)) throw e;
        /* two sections at one place */
      }
    }
    return pieces.length ? own(engine.Manifold.union(pieces)) : null;
  };
  const world = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0];
  const block = (c: CrossSection, from: number, to: number): Manifold => own(own(c.extrude(to - from)).translate([0, 0, from]));
  // Only the model around the object is looked at: so each try is quick, however large the model is.
  const near = own(model.intersect(own(block(keep(face.offset(1, 'Round')), deepest - ask.behindMm - 1, top + 1).transform(world))));
  if (near.isEmpty()) return null;

  // The deepest that the body has room for: with a plug under the slanted walls, then without, then with shorter walls.
  const depths = [...new Set([ask.taperMm, (ask.taperMm + ask.leastMm) / 2, ask.leastMm])].filter((d) => d >= ask.leastMm && d <= ask.taperMm);
  for (const taper of depths) {
    const floor = low - taper, walls = swept(wall, floor, taper), kept = [swept(edge, floor, taper), swept(back, floor, taper)].filter((m): m is Manifold => !!m);
    if (!walls || !kept.length) return null;
    const stays = own(engine.Manifold.union(kept)), cone = own(block(face, floor, top + 1).subtract(walls)), flat = keep(cone.slice(floor + 0.01));
    if (flat.isEmpty() || flat.area() < Math.max(ask.endMm2, ask.endShare * all)) continue;
    for (const plugMm of ask.deepMm > 0 ? [ask.deepMm, 0] : [0]) {
      // The plug carries the end of the slanted walls straight on, so nothing of the part hangs over; its hole is wider by the gap.
      const stem = plugMm ? flat : null;
      const room = own(block(face, floor - end, top + 1).subtract(stays)), hollow = stem ? own(room.add(block(keep(stem.offset(ask.gapMm, 'Round')), floor - plugMm - end, floor + 0.01))) : room;
      const hole = own(hollow.transform(world));
      if (!fits(own(near.intersect(hole)), near, w)) continue;
      const shape = stem ? own(cone.add(block(stem, floor - plugMm, floor + 0.01))) : cone;
      const bodies = own(near.intersect(own(shape.transform(world)))).decompose().map(own).sort((a, b) => b.volume() - a.volume());
      if (!bodies.length || !(bodies[0]!.volume() > 0)) continue;
      const areaMm2 = flat.area();
      const lower = swept(under, floor, taper);
      if (!lower) continue;
      const above = own(own(block(keep(face.offset(1, 'Round')), floor - plugMm - LOWER_MM, top + 1).subtract(lower)).transform(world));
      return { part: bodies[0]!, hole, above, way: w, areaMm2, depthMm: taper + plugMm, holeMm: taper + plugMm + end, plugMm, share: areaMm2 / all };
    }
  }
  return null;
}
