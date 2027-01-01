/**
 * A small thing that lies in the surface, an eye or a mouth, cut straight back as a plug (owner, 2026-12-21, as the KitCut add-on for
 * Blender cuts a region by its groove): along its own outline, made smooth, straight back along the way it faces to a set depth, with
 * a flat back. Its side walls are upright and its back is flat, so it prints face up standing on its back with nothing under its
 * face, and no face of the cut is ragged or stepped. The lower edge of its back is slanted at 45 degrees and the hole in the body has
 * the same slant: a tapered seat on the flat back, which centres the plug as it is pushed in.
 *
 * The hole is always deeper than the plug that goes into it (owner, 2026-12-21; the plug is glued in): its floor lies the end gap
 * under the back of the plug, and its slant and its upright walls stand back from those of the plug by the gap, as the hole of a
 * tapered seat does (`seatOf`). So the first layer of the back, which spreads on the plate, has room under it and beside it, and
 * cannot hold the face of the plug out of the surface. Only along the edge at the surface the two touch, so that no gap shows.
 *
 * With `PlugSizes` (cleanup 6, owner, 2026-12-21) the thing narrows first, from its outline at the surface at 45 degrees or steeper to
 * a smaller, rounded outline, and goes straight back from there: a plug with a flat end, on which it prints face up, nothing hanging
 * over. The hole follows it, deeper and wider by the same room. Where there is no place for that, it is cut as above.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { findBodies } from './bodies';
import { checkMesh } from './check';
import { cachedMeasure, concat, prepare, read, type Local, type Own } from './cut';
import { deepThick, leansOf, standing, type Seen, goDown, openUnder, standsOpen, stacked, startsInAir, hangsOut, type DeepSizes } from './deepBack';
import { isFatal, withSolids, type Engine } from './engine';
import { checkCut, refusal } from './gates';
import type { ObjectCut } from './object';
import { neighboursOf } from './regions';
import { withoutStrays } from './pinchLeft';
import { connect, edges, triangleArea, volume } from './topology';
import { TriTree } from './tree';
import { likeOf, madeLike, MeshError, type TriMesh, type Vec3 } from './types';

/** So many of the leans that look good are cut and checked before the back stays flat. */
const LEANS_CUT = 4;
export interface InlaySizes {
  /** How far the flat back lies behind the lowest point of the thing, mm: tried from the first to the last, the deepest that the body has room for. */
  depthsMm: readonly number[];
  /** The lower edge of the back is slanted over this much, mm. */
  taperMm: number;
  /** Points along the outline are this far apart, mm: teeth of the triangles smaller than that are smoothed away. */
  stepMm: number;
  /** Material that stays behind the hole, mm. */
  behindMm: number;
  /** Room between the walls of the plug and of its hole, upright and slanted, mm; and how far down from the surface the two touch. */
  gapMm: number;
  ledgeMm: number;
  /** The floor of the hole lies this far under the back of the plug, mm; never less than the gap. */
  endGapMm: number;
  /** The plug is at most this many times as high as its face is wide: what stands out further is no plug. */
  mostHigh: number;
  /**
   * How much skin that was not chosen may come with it, and how much of what was chosen may stay on the body: each as a share of the
   * area chosen. More, and the shape is not cut: it reached through the body to other skin, or left a piece standing. Missing: not
   * looked at, as before cleanup 8.
   */
  mostAstray?: number;
  /** How much of what was chosen may stay on the body, where that is more than `mostAstray`: a thing cut along another way than it faces leaves what is hidden along that way. */
  mostLeft?: number;
  /** A piece of it that would come loose, as a lip with a hollow behind it, comes along: that hollow is filled, straight back from what is seen of the piece. Only along another way than it faces. */
  behind?: boolean;
  /**
   * Walls of it that a print has no line for become `mm` wide where they lie along the edge of the shape, and end there elsewhere, seen layer by layer from
   * its back up: an edge that runs out thinner than that may go on for `highMm`. Only where `thin` finds the part too thin; missing: always.
   */
  leastWall?: { mm: number; highMm: number; layerMm: number; thin?: (part: TriMesh) => boolean };
  /** Cut along all that is seen of it from in front, its thin ends as well, and not along its own edge (cleanup 16, an eye with its lashes): see `silhouette`. */
  whole?: SilhouetteSizes;
  /** First with a deep flat back (cleanup 27), where the body has room for one: see deepBack.ts. */
  deep?: DeepSizes;
}
export interface SilhouetteSizes {
  /** So much is added all round, and notches up to twice `closeMm` wide are filled: a wall of skin so thin between two lashes does not print, mm. */
  addMm: number;
  closeMm: number;
  /** Points along the outline are this far apart, mm. */
  stepMm: number;
  /** What is narrower than twice this, a lash, has no part in the shape of the plug behind it, mm. */
  openMm: number;
  /** `mostAstray` for it: the skin between two lashes and the strip all round go along. */
  mostAstray: number;
  /** The width of the plug tried after all of `PlugSizes.shares`: an eye with lashes on a narrow side has no room for those. */
  lastShare: number;
}
/** A plug behind what is cut out (cleanup 6). */
export interface PlugSizes {
  /** How wide the plug is, as a share of the outline, and how far it goes straight back, mm: tried from the first to the last. */
  shares: readonly number[]; deepsMm: readonly number[];
  /** How round it is made: the waves of the outline fade the more of them go round it, those of about this number to a third. */
  waves: number;
  /** At least so wide, mm; and the plug starts at least this far under the lowest skin, mm. */
  leastMm: number; faceMm: number;
  /**
   * So much of the thing is left everywhere between its skin and the slope behind it, mm (cleanup 14). The slope began just under the edge,
   * and where the skin goes down into a groove inside the edge it ran out to nothing there, or came through. The wall goes further
   * straight down there first, with room beside it. Missing: the slope begins just under the edge.
   */
  skinMm?: number;
}
export interface InlayCut extends ObjectCut {
  /** What it was cut along on purpose, seen along `way`, where that is not its own edge: all that is seen of a thing with lashes from in front, before that is made calm, or what is seen of it along another way than it faces. */
  outline?: Vec3[];
  /** How far its plug goes straight back, mm; missing when it has the slanted edge instead. */
  plugMm?: number;
  /** What was filled behind pieces of it that would have come loose, mm3 (`InlaySizes.behind`). */
  behindMm3?: number;
  /** A thicker wall or what fills a hollow covers some of its own skin. Such faces look like the skin they cover (`madeLike`). */
  covers?: true;
  /** It has a deep flat back; `short`: less deep than it was to be, as the body has no more room. */
  deep?: { /** Its back leans by this, degrees; it stands on it with `up` away from the plate. */ leanDeg?: number; up?: Vec3; /** How much of its seen face lies nearly flat, on a flat back and on this one, shares. */ flatShares?: [number, number]; thickMm: number; short: boolean; /** What of its layers hangs out by more than 45 degrees, mm2. */ hangsMm2: number };
  /** The way out of the body: the plug prints with this up. */
  way: Vec3;
  /** Its flat back, mm2; how far that lies behind the lowest point of the face, mm; and the share of the outline's area that the back has. */
  areaMm2: number;
  depthMm: number;
  share: number;
}
/** What a thing with a shape of its own is cut with (`along.shapes`): places are given as (across, across, out), out being the way it comes out. */
export interface Shaping {
  engine: Engine;
  own: Own;
  /** Has a section deleted in the end. */
  keep: (section: CrossSection) => CrossSection;
  /** The edge of what was chosen, in order; how far in and how far out its skin goes. */
  edge: readonly Vec3[];
  low: number;
  top: number;
  /** The body it is cut from, where it is. */
  whole: Manifold;
  /** Room beside the walls and behind the back, mm. */
  gap: number;
  end: number;
  /** A section drawn from one height to another. */
  block: (from: number, to: number, of: CrossSection) => Manifold;
  /** All round a line: between one of its points and the next a hull of two sections, each given as (how far from there along `way`, how high). */
  swept: (profile: (i: number) => [number, number][], way: readonly [number, number][], line: readonly Vec3[]) => Manifold | null;
}
/** One shape to try: what comes off, the room that its hole has beside it, how high its flat back lies, and how far its plug goes straight back, mm. */
export interface Shape {
  solid: Manifold;
  rooms: () => (Manifold | null)[];
  floor: number;
  plugMm: number;
}

/** The wall of the slant passes this far outside the outline, so that nothing is left standing beside it, mm. */
const OUT_MM = 0.05;
/** Between two points of the outline the wall of the hole runs straight, inside the round it follows, by up to this: the gap is cut that much wider, so that it is nowhere less than was asked for, mm. */
const CHORD_MM = 0.01;
/** A piece thinner than this on the whole is a film of rounding, mm. */
const FILM_MM = 0.02;
export function remapSelection(source: Int32Array, chosen: Uint8Array): Uint8Array {
  const mine = new Uint8Array(source.length);
  for (let i = 0; i < source.length; i++) mine[i] = chosen[source[i]!]!;
  return mine;
}

const real = (solid: Manifold): boolean => solid.volume() > 0 && 2 * solid.volume() > FILM_MM * solid.surfaceArea();
/** A crumb smaller than this that the room around a plug cuts loose, mm3, goes with that room: about a millimetre of one printed line. */
const CRUMB_MM3 = 0.1;
/** Cutting off a thin wall goes so far beyond it, mm, that no film stays; and a place of a layer smaller than this, mm2, is left as it is. */
const LAYER_MM = 0.2, FINE_MM = 0.005, PAST_MM = 0.02, SPECK_MM2 = 0.01, STRIP_MM = 0.25, GAP_STEPS = 4;
/** The room beside the slant and the room under the middle of the back lie over each other by this much, mm. */
const OVER_MM = 0.3;

/** What of a section, given as (how far in, how high), lies no higher than `top`. */
function upTo(section: [number, number][], top: number): [number, number][] {
  const out: [number, number][] = [];
  section.forEach((a, i) => {
    const b = section[(i + 1) % section.length]!;
    if (a[1] <= top) out.push(a);
    if (a[1] <= top !== b[1] <= top) out.push([a[0] + ((top - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), top]);
  });
  return out.length < 3 ? [] : out;
}

/** The outline made smaller and rounder about its middle, point for point: a sum of waves round it, of which the finer ones fade. */
export function rounded(ring: readonly Vec3[], share: number, waves: number): [number, number][] {
  const n = ring.length, most = Math.min(8, Math.floor(n / 3)), out = ring.map((): [number, number] => [0, 0]);
  for (let k = -most; k <= most; k++) {
    let re = 0, im = 0;
    ring.forEach(([a, b], i) => { const t = (-2 * Math.PI * k * i) / n, c = Math.cos(t), s = Math.sin(t); re += (a * c - b * s) / n; im += (a * s + b * c) / n; });
    // Its place as it is, its width and its length by the share alone.
    const keep = k === 0 ? 1 : share * Math.exp(-(((Math.abs(k) - 1) / waves) ** 2));
    out.forEach((q, i) => { const t = (2 * Math.PI * k * i) / n, c = Math.cos(t), s = Math.sin(t); q[0] += keep * (re * c - im * s); q[1] += keep * (re * s + im * c); });
  }
  return out;
}

/** The skin inside the edge is looked at in steps of this, mm, over this share of the slope: beyond that the plug itself is under it. */
const SKIN_STEP_MM = 0.1, SLOPE_SHARE = 0.8;
/** Times the start of the slope is looked for again at most. */
const SKIN_ROUNDS = 12;
/** The way an outline runs is taken this far to both sides for a plug, mm. */
const KINK_MM = 2;
/** A plug lies at least so far inside its outline, square to it, mm. */
const LEAST_SQUARE = 0.15;
/** The outline of a thing with lashes is made calmer where it lies this near to that of the thing without them, mm, in so many rounds. */
const CALM_MM = 0.15, CALM_ROUNDS = 10;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The place on a closed line nearest to `q`: how far along, counted in its points. */
export function alongLine(line: readonly (readonly number[])[], q: readonly number[]): number {
  let best = 0, least = Infinity;
  line.forEach((a, i) => {
    const b = line[(i + 1) % line.length]!, dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, f = Math.max(0, Math.min(1, ((q[0]! - a[0]!) * dx + (q[1]! - a[1]!) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(q[0]! - a[0]! - f * dx, q[1]! - a[1]! - f * dy);
    if (d < least) [least, best] = [d, i + f];
  });
  return best;
}
/** Places round a closed line of `count` points, one after the other: none goes back behind the one before it. */
export function onward(spots: readonly number[], count: number): number[] {
  let last = spots[0]!;
  const end = last + count;
  return spots.map((s) => (last = Math.min(end, last + Math.max(0, ((((s - last) % count) + count * 1.5) % count) - count / 2))));
}
/** A closed line in `count` even steps. */
export function evenly(line: readonly (readonly [number, number])[], count: number): [number, number][] {
  const long = line.map((a, i) => { const b = line[(i + 1) % line.length]!; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), all = long.reduce((a, b) => a + b, 0);
  let k = 0, done = 0;
  return Array.from({ length: count }, (_, i) => {
    const want = (i * all) / count;
    while (k < line.length - 1 && done + long[k]! < want) done += long[k++]!;
    const a = line[k]!, b = line[(k + 1) % line.length]!, f = long[k]! ? (want - done) / long[k]! : 0;
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
  });
}
/** The largest outline of a section. */
function largest(section: CrossSection): [number, number][] {
  const size = (l: readonly (readonly number[])[]): number => l.reduce((s, q, i) => { const o = l[(i + 1) % l.length]!; return s + q[0]! * o[1]! - o[0]! * q[1]!; }, 0);
  return (section.toPolygons() as [number, number][][]).sort((a, b) => size(b) - size(a))[0] ?? [];
}
/**
 * What is seen of the triangles, given flat, from in front. The edge of an eye runs up the side of a lash and down the other, under its
 * overhang: cut along that, smoothed, the tips stayed on the face. `body`: the same without what is narrow, the lashes.
 */
function silhouette(engine: Engine, triangles: [number, number][][], sizes: SilhouetteSizes): { edge: [number, number][]; body: [number, number][] } {
  const made: CrossSection[] = [], keep = (s: CrossSection): CrossSection => { made.push(s); return s; };
  try {
    const seen = keep(new engine.CrossSection(triangles)), wide = keep(keep(seen.offset(sizes.addMm + sizes.closeMm, 'Round')).offset(-sizes.closeMm, 'Round')), edge = largest(wide);
    if (edge.length < 3) return { edge: [], body: [] };
    const whole = keep(new engine.CrossSection([edge])), body = largest(keep(keep(whole.offset(-sizes.openMm, 'Round')).offset(sizes.openMm, 'Round')));
    return { edge, body };
  } finally {
    for (const s of made) s.delete();
  }
}

/** The longest edge of what is chosen, as corners of the model in order. Null when it has none. */
export function outlineOf({ positions: p, indices: x }: TriMesh, chosen: Uint8Array): Vec3[] | null {
  const near = neighboursOf(x, p.length / 3), next = new Map<number, number[]>();
  for (let t = 0; t < chosen.length; t++) if (chosen[t]) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && chosen[o]) continue;
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
    next.set(a, [...(next.get(a) ?? []), b]);
  }
  let best: Vec3[] | null = null, most = 0;
  for (const start of [...next.keys()]) {
    const loop: number[] = [];
    let v = start;
    for (let to = next.get(v)?.pop(); to !== undefined; to = next.get(v)?.pop()) {
      loop.push(v);
      v = to;
      if (v === start) break;
    }
    if (v !== start || loop.length < 3) continue;
    const points = loop.map((i): Vec3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]);
    let long = 0;
    points.forEach((q, i) => { const o = points[(i + 1) % points.length]!; long += Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); });
    if (long > most) [best, most] = [points, long];
  }
  return best;
}

/** A closed line in points `STRIP_MM` apart. */
function spaced(ring: readonly (readonly [number, number])[]): [number, number][] {
  return ring.flatMap(([a, b], i) => {
    const [c, d] = ring[(i + 1) % ring.length]!, n = Math.max(1, Math.round(Math.hypot(c - a, d - b) / STRIP_MM));
    return Array.from({ length: n }, (_, k): [number, number] => [a + ((c - a) * k) / n, b + ((d - b) * k) / n]);
  });
}
function within(ring: readonly (readonly [number, number])[], [x, y]: readonly [number, number]): boolean {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i]!, [c, d] = ring[j]!;
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) is = !is;
  }
  return is;
}
/** A wall `mm` wide along the edge (`ring`, counterclockwise) of what stands there, where it `isThin`: from `floor` up to where what stands ends beside the edge, so that its top runs as smoothly as that does. It goes on a little to where that is thick enough, and sinks into it. */
function strip(engine: Engine, own: Own, stood: readonly Manifold[], ring: readonly [number, number][], isThin: (at: [number, number]) => boolean, mm: number, floor: number, top: number): Manifold[] {
  const n = ring.length, trees = stood.map((m) => { const q = m.getMesh(), p = new Float32Array((3 * q.vertProperties.length) / q.numProp); for (let i = 0; i < p.length; i++) p[i] = q.vertProperties[Math.floor(i / 3) * q.numProp + (i % 3)]!; return new TriTree(p, q.triVerts); });
  const inward = ring.map((_, i): [number, number] => { const a = ring[(i + n - 1) % n]!, b = ring[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; });
  const beside = (i: number, by: number): [number, number] => [ring[i]![0] + by * inward[i]![0], ring[i]![1] + by * inward[i]![1]];
  const marks = ring.map((_, i) => isThin(beside(i, PAST_MM))), past = (i: number): number | undefined => [0, 1, 2].find((k) => marks[(i + n - k) % n] || marks[(i + k) % n]);
  const raw = ring.map((_, i) => {
    if (past(i) === undefined) return -Infinity;
    let high = -Infinity;
    for (const by of [1, 2, 4]) for (const tree of trees) tree.ray([...beside(i, by * PAST_MM), top + 1], [0, 0, -1], (_, s) => { high = Math.max(high, top + 1 - s); });
    return high;
  });
  // Where next to nothing stands, for up to 2 mm, it goes on as high as it is beside that. A dip no deeper than the wall is wide stays.
  const over = (of: number[], pick: (...all: number[]) => number): number[] => of.map((h, i) => (h === -Infinity ? h : pick(...Array.from({ length: 2 * GAP_STEPS + 1 }, (_, k) => of[(i + k + n - GAP_STEPS) % n]!).filter((v) => v !== -Infinity))));
  const even = raw.map((h, i) => (h === -Infinity ? h : [raw[(i + n - 1) % n]!, h, raw[(i + 1) % n]!].sort((a, b) => a - b)[1]!)), level = over(over(even, Math.max), Math.min);
  const high = even.map((h, i) => (level[i]! - h > mm ? level[i]! : h) - ((past(i) ?? 0) * STRIP_MM) / 2);
  return ring.flatMap((_, i) => {
    const o = (i + 1) % n;
    if (!(Math.min(high[i]!, high[o]!) > floor + PAST_MM)) return [];
    return [own(engine.Manifold.hull([i, o].flatMap((k) => [beside(k, -mm), beside(k, mm + 2 * PAST_MM)].flatMap(([a, b]): Vec3[] => [[a, b, floor], [a, b, high[k]! - PAST_MM]]))))];
  });
}
/**
 * A plug as it prints, from its back up, looked at layer by layer. With `behind` all that lies under something of it is filled, so that a lip with a
 * hollow behind it hangs on to the rest: seen along the way out nothing changes. With `leastWall`, what is narrower than `mm` in a layer goes, unless
 * something wide enough lies under it within `highMm`, as under a rounded edge. But a wall along the edge of the shape, as the roof of a mouth under the
 * lip that hides its edge, becomes `mm` thick, inward: it shows, and without it there would be a gap. `turned`: across, across and out as places of the model. `fills` gets
 * the numbers of what was put there or taken away, by which the faces that this made are known again. Null when more than crumbs would come loose.
 */
function layered(engine: Engine, own: Own, solids: readonly Manifold[], shape: Manifold, turned: Parameters<Manifold['transform']>[0], floor: number, top: number, { behind, leastWall }: { behind?: boolean | undefined; leastWall?: InlaySizes['leastWall'] }, fills?: Set<number>): Manifold | null {
  const t = turned, stood = solids.map((m) => own(m.transform([t[0], t[4], t[8], 0, t[1], t[5], t[9], 0, t[2], t[6], t[10], 0, 0, 0, 0, 1]))), high = leastWall?.layerMm ?? LAYER_MM, count = Math.ceil((top - floor) / high), sections: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (sections.push(c), c);
  const slab = (c: CrossSection, from: number, to: number): Manifold => own(own(c.extrude(to - from)).translate([0, 0, from])), one = (all: Manifold[]): Manifold => own(own(engine.Manifold.union(all)).transform(turned)), known = (all: Manifold[]): Manifold => { const m = own(one(all).asOriginal()); fills?.add(m.originalID()); return m; }, put = (all: Manifold[]): Manifold => own(known(all).intersect(shape));
  try {
    const layers = Array.from({ length: count }, (_, k) => stood.map((m) => keep(m.slice(floor + (k + 0.5) * high))).reduce((a, c) => keep(a.add(c)))).map((c) => keep(c.simplify(FINE_MM))), adds: Manifold[] = [];
    // From the top down: what lies over a layer, up to the middle of the next one, where that was looked at.
    if (behind) for (let k = count - 2, over = layers[count - 1]!; k >= 0; k--) {
      const hollow = keep(over.subtract(layers[k]!));
      if (hollow.area() > SPECK_MM2) adds.push(slab(keep(keep(hollow.offset(high, 'Miter', 2)).intersect(over)), floor + k * high, floor + (k + 1.5) * high));
      layers[k] = over = keep(keep(layers[k]!.add(over)).simplify(FINE_MM));
    }
    const whole = adds.length || solids.length > 1 ? own(engine.Manifold.union([...solids, ...(adds.length ? [put(adds)] : [])])) : solids[0]!, goes: Manifold[] = [];
    let walls: Manifold[] = [];
    if (leastWall) {
      const { mm, highMm } = leastWall, wide = layers.map((c) => keep(keep(c.offset(-mm / 2, 'Miter', 2)).offset(mm / 2 + PAST_MM, 'Miter', 2))), below = Math.round(highMm / high), beside: { thin: CrossSection; k: number }[] = [], room = own(shape.transform([t[0], t[4], t[8], 0, t[1], t[5], t[9], 0, t[2], t[6], t[10], 0, 0, 0, 0, 1]));
      layers.forEach((layer, k) => {
        const stays = wide.slice(Math.max(0, k - below), k + 1).reduce((a, c) => keep(a.add(c))), thin = keep(layer.subtract(stays)).decompose().map(keep).filter((c) => c.area() > SPECK_MM2);
        if (!thin.length) return;
        const edge = keep(room.slice(floor + (k + 0.5) * high)), rim = keep(edge.subtract(keep(edge.offset(-mm - PAST_MM, 'Miter', 2))));
        for (const part of thin) {
          if (keep(part.intersect(rim)).area() > part.area() / 2) beside.push({ thin: part, k });
          // A slanted wall reaches further within its layer than in the middle of it: all beside what stays goes, so that no thread of it is left.
          else goes.push(slab(keep(keep(part.offset(mm, 'Miter', 2)).subtract(keep(stays.offset(-PAST_MM, 'Miter', 2)))), floor + k * high, floor + (k + 1) * high + 1e-3));
        }
      });
      if (beside.length) {
        const at = beside[beside.length - 1]!.k, near = keep(keep(engine.CrossSection.union(beside.map((q) => q.thin))).offset(STRIP_MM / 2, 'Miter', 2)).toPolygons() as [number, number][][];
        const edge = (keep(room.slice(floor + (at + 0.5) * high)).toPolygons() as [number, number][][]).sort((a, b) => b.length - a.length)[0]!;
        walls = strip(engine, own, stood, spaced(edge), (q) => near.reduce((is, ring) => is !== within(ring, q), false), mm, floor, top);
      }
    }
    const cut = goes.length ? own(whole.subtract(known(goes))) : whole, left = (walls.length ? own(cut.add(put(walls))) : cut).decompose().map(own).sort((a, b) => b.volume() - a.volume());
    return left.slice(1).some((q) => q.volume() > CRUMB_MM3) ? null : left[0] ?? null;
  } finally {
    for (const c of sections) c.delete();
  }
}

/**
 * Cuts what is chosen out as a plug (see the top of this file). Throws when it is no thing that lies in the surface (it faces every
 * way, or stands out too far), when the body has no room behind it, or when a part would fail its checks: then nothing is cut.
 * `chosen`: 1 for each triangle of `mesh` that the plug is to have. `along`: the way it comes out, for a thing that stands out as a
 * claw does; without it, the way its skin faces, and it has to lie in the surface. With an outline as well, it is cut along that, as it
 * is seen along the way out, and not along its own edge (`cutInlayAlong`). With `shapes` it is cut as one of these (`cutStanding`).
 * `whole`: along all that is seen of it along that way (`InlaySizes.whole`).
 */
export function cutInlay(engine: Engine, mesh: TriMesh, chosen: Uint8Array, sizes: InlaySizes, plug: PlugSizes | null = null, along: { way: Vec3; whole?: boolean; outline?: Vec3[]; shapes?: (tools: Shaping) => Iterable<Shape> } | null = null): InlayCut {
  const model = connect({ positions: mesh.positions, indices: mesh.indices }), mine = remapSelection(model.source, chosen), { positions: p, indices: x } = model;
  if (!mine.includes(1)) throw new MeshError('bad-pick', 'Choose something to cut off.');
  // The way it faces, taken over all of it.
  const sum: Vec3 = [0, 0, 0];
  let all = 0, faces = 0;
  const seenFrom: Vec3[] = [];
  for (let t = 0; t < mine.length; t++) {
    if (!mine[t]) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) sum[k]! += n[k]! / 2;
    all += Math.hypot(...n) / 2;
    if (sizes.deep) seenFrom.push(n);
  }
  const facing = Math.hypot(...sum), way = along?.way, shapes = along?.shapes, seen = !!along?.outline || !!shapes, raw = along?.outline ?? outlineOf(model, mine);
  if ((!way && !(facing > 0.3 * all)) || !raw) throw new MeshError('bad-pick', 'What was chosen faces every way: it does not lie in the surface, so it cannot be cut straight back.');
  const w: Vec3 = way ?? [sum[0] / facing, sum[1] / facing, sum[2] / facing], e: Vec3 = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], c: Vec3 = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]], lc = Math.hypot(...c);
  const u: Vec3 = [c[0] / lc, c[1] / lc, c[2] / lc], v: Vec3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  for (const n of seenFrom) faces += Math.max(0, dot(n, w)) / 2;
  let low = Infinity, top = -Infinity;
  for (let t = 0; t < mine.length; t++) if (mine[t]) for (let k = 0; k < 3; k++) {
    const i = 3 * x[3 * t + k]!, h = p[i]! * w[0] + p[i + 1]! * w[1] + p[i + 2]! * w[2];
    [low, top] = [Math.min(low, h), Math.max(top, h)];
  }
  // The outline seen along the way out: across, across, and how high the skin lies there. Evenly spaced, its teeth smoothed away.
  const entire = sizes.whole && (!along || along.whole) ? silhouette(engine, [...mine.keys()].filter((t) => mine[t]).map((t) => {
    const c = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }), l = c.map((q): [number, number] => [dot(q, u), dot(q, v)]);
    return (l[1]![0] - l[0]![0]) * (l[2]![1] - l[0]![1]) < (l[2]![0] - l[0]![0]) * (l[1]![1] - l[0]![1]) ? l.reverse() : l;
  }), sizes.whole) : null, stepMm = entire ? sizes.whole!.stepMm : sizes.stepMm;
  if (entire && entire.body.length < 3) throw new MeshError('bad-pick', 'What was chosen is too narrow to be cut straight back.');
  let front: TriTree | null = null;
  /** How low the skin that faces out lies there: under a lash that hangs over, the skin of the face. */
  const skinAt = ([a, b]: readonly [number, number]): number => {
    let least = Infinity;
    (front ??= new TriTree(p, x)).ray([a * u[0] + b * v[0] + (top + 1) * w[0], a * u[1] + b * v[1] + (top + 1) * w[1], a * u[2] + b * v[2] + (top + 1) * w[2]], [-w[0], -w[1], -w[2]], (_, mm) => { least = Math.min(least, top + 1 - mm); }, top - low + 1.5);
    return least;
  };
  const evenEdge = entire && evenly(entire.edge, Math.max(12, Math.round(entire.edge.reduce((s, q, i) => { const o = entire.edge[(i + 1) % entire.edge.length]!; return s + Math.hypot(o[0] - q[0], o[1] - q[1]); }, 0) / stepMm)));
  const flat = evenEdge ? evenEdge.map((q): Vec3 => { const h = skinAt(q); return [q[0], q[1], Number.isFinite(h) ? h : low]; }) : raw.map((q): Vec3 => [dot(q, u), dot(q, v), dot(q, w)]), lengths = flat.map((q, i) => { const o = flat[(i + 1) % flat.length]!; return Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); });
  const long = lengths.reduce((a, b) => a + b, 0), count = Math.max(12, Math.round(long / stepMm));
  let ring: Vec3[] = [];
  for (let i = 0, k = 0, done = 0; i < count; i++) {
    const want = (i * long) / count;
    while (k < flat.length - 1 && done + lengths[k]! < want) done += lengths[k++]!;
    const a = flat[k]!, b = flat[(k + 1) % flat.length]!, f = lengths[k]! ? (want - done) / lengths[k]! : 0;
    ring.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
  }
  for (let round = 0; round < (entire ? 1 : 2); round++) ring = ring.map((q, i) => { const a = ring[(i + count - 1) % count]!, b = ring[(i + 1) % count]!; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4, (a[2] + 2 * q[2] + b[2]) / 4]; });
  // Along the thing itself, away from its lashes, the line is made calmer: it follows the edge of a picture, triangle by triangle.
  if (entire) {
    const calm = ring.map((q) => { const s = alongLine(entire.body, q), a = entire.body[Math.floor(s) % entire.body.length]!, b = entire.body[(Math.floor(s) + 1) % entire.body.length]!, f = s - Math.floor(s); return Math.hypot(q[0] - a[0] - f * (b[0] - a[0]), q[1] - a[1] - f * (b[1] - a[1])) < CALM_MM; });
    for (let round = 0; round < CALM_ROUNDS; round++) ring = ring.map((q, i) => { if (!calm[i]) return q; const a = ring[(i + count - 1) % count]!, b = ring[(i + 1) % count]!; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4, (a[2] + 2 * q[2] + b[2]) / 4]; });
  }
  let turn = 0;
  ring.forEach((q, i) => { const o = ring[(i + 1) % count]!; turn += q[0] * o[1] - o[0] * q[1]; });
  if (turn < 0) ring.reverse();
  const faceMm2 = Math.abs(turn) / 2;
  if (!(faceMm2 > 0) || (!way && top - low > sizes.mostHigh * Math.sqrt(faceMm2))) throw new MeshError('bad-pick', 'What was chosen stands out too far to be cut straight back.');
  // The way in from each point: square to the outline as it runs there, which goes round with the inside on its left.
  const into = ring.map((_, i): [number, number] => {
    const a = ring[(i + count - 1) % count]!, b = ring[(i + 1) % count]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  const world = (a: number, b: number, h: number): Vec3 => [a * u[0] + b * v[0] + h * w[0], a * u[1] + b * v[1] + h * w[1], a * u[2] + b * v[2] + h * w[2]];
  // How low the skin of what was chosen lies at a place, seen along the way out; far up where there is none.
  let skins: TriTree | null = null;
  const skinUnder = (a: number, b: number): number => {
    let least = Infinity;
    (skins ??= new TriTree(p, x)).ray(world(a, b, top + 1), [-w[0], -w[1], -w[2]], (t, mm) => { if (mine[t]) least = Math.min(least, top + 1 - mm); }, top - low + 2);
    return least;
  };
  const turned = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0];

  return withSolids((outer) => {
    const sections: CrossSection[] = [];
    let own = outer;
    /** What one try makes is let go as soon as it is done: it gives back meshes only. The copies of a large body from a dozen tries filled the whole library (4 GB). */
    const trying = <T>(job: () => T): T => withSolids((mineOnly) => {
      const was = own;
      own = mineOnly;
      try {
        return job();
      } finally {
        own = was;
      }
    });
    try {
      const { originalId, bodies } = prepare(engine, model, own), outline = new engine.CrossSection([ring.map(([a, b]): [number, number] => [a, b])]);
      sections.push(outline);
      const block = (from: number, to: number, of: CrossSection = outline): Manifold => own(own(own(of.extrude(to - from)).translate([0, 0, from])).transform(turned));
      // Never less room under the back than beside it.
      const gap = sizes.gapMm > 0 ? sizes.gapMm + CHORD_MM : 0, end = Math.max(sizes.endGapMm, sizes.gapMm, 0);
      // Pieces between one point of the outline and the next, each a hull of two sections given as (how far in from the outline, how high).
      const swept = (profile: (i: number) => [number, number][], way: readonly [number, number][] = into, line: readonly Vec3[] = ring): Manifold | null => {
        const pieces: Manifold[] = [], at = (i: number): Vec3[] => profile(i).map(([by, h]) => world(line[i]![0] + by * way[i]![0], line[i]![1] + by * way[i]![1], h));
        for (let i = 0; i < line.length; i++) {
          const a = at(i), b = at((i + 1) % line.length);
          if (!a.length || !b.length) continue;
          try {
            const piece = own(engine.Manifold.hull([...a, ...b]));
            if (piece.volume() > 0) pieces.push(piece);
          } catch (err) {
            if (isFatal(err)) throw err;
            /* two sections at one place */
          }
        }
        return pieces.length ? own(engine.Manifold.union(pieces)) : null;
      };
      const has = (m: Local): number => { let n = 0; for (const s of m.source) if (s >= 0 && mine[s]) n++; return n; };
      const home = bodies.map((b, i) => ({ i, n: has(b.part) })).sort((a, b) => b.n - a.n)[0]!.i, whole = bodies[home]!.solid();
      let last: MeshError = new MeshError('too-deep', 'The body has no room behind what was chosen for a plug.');
      /** The two parts for a shape to take out, and the room its hole has beside it; null when that does not come out sound. */
      const settle = (shape: Manifold, roomBeside: () => (Manifold | null)[], floor: number, more: { depthMm: number; plugMm?: number; deep?: InlayCut['deep'] }, finish?: (piece: Manifold) => Manifold | null): InlayCut | null => trying(() => {
        const taken = own(whole.intersect(shape)).decompose().map(own).map((solid) => ({ solid, mesh: read(solid, originalId) })).sort((a, b) => has(b.mesh) - has(a.mesh));
        if (!taken.length || !has(taken[0]!.mesh)) return null;
        // It has to be what was chosen, and no more: a narrow plug goes deep, and its shape can come out through skin beside it, the jaw
        // over a mouth, or stop short of what stands up from it, the claws of a sole.
        const mostAstray = entire ? sizes.whole!.mostAstray : sizes.mostAstray;
        if (mostAstray !== undefined) {
          const q = taken[0]!.mesh;
          let kept = 0, others = 0;
          for (let t = 0; t < q.source.length; t++) {
            if (q.source[t]! < 0) continue;
            if (mine[q.source[t]!]) kept += triangleArea(q.positions, q.indices, t);
            else others += triangleArea(q.positions, q.indices, t);
          }
          if (others > mostAstray * all || all - kept > (sizes.mostLeft ?? sizes.mostAstray ?? mostAstray) * all) {
            last = new MeshError('cut-failed', 'Cut straight back, it would take skin with it that was not chosen, or leave some of what was chosen on the body.');
            return null;
          }
        }
        const piece = taken[0]!;
        // Along another way than it faces, nothing else of the body may lie in the shape: it would lie in front of the flat back, in the way.
        const matters = (m: Manifold): boolean => real(m) && (!shapes || m.volume() > CRUMB_MM3);
        // But a piece of what was chosen, as a lip with a hollow behind it, can come along once that hollow is filled (`behind`).
        const loose = seen ? taken.slice(1).filter((q) => matters(q.solid)) : [];
        if (loose.length && !(sizes.behind && loose.every((q) => has(q.mesh)))) {
          last = new MeshError('cut-failed', 'Cut along the way it comes out, something of the body is still in its way.');
          return null;
        }
        // The rest is then what the shape leaves, not what the piece leaves: along such a way a wall can run along the skin, and taking
        // the piece away again would leave faces lying on each other there.
        const size = cachedMeasure(volume);
        const rest = own(whole.subtract(seen ? shape : piece.solid)).decompose().map(own).map((solid) => ({ solid, mesh: read(solid, originalId) })).filter((q) => q.mesh.indices.length).sort((a, b) => size(b.mesh) - size(a.mesh));
        if (!rest.length) return null;
        // Where a wall runs along the skin it shaves a film off the body: that is checked with the rest and then left out. Anything
        // more than a film that would come loose is a fault.
        if (seen && rest.slice(1).some((q) => matters(q.solid))) {
          last = new MeshError('cut-failed', 'Cut along the way it comes out, a piece of the body would come loose.');
          return null;
        }
        const others = bodies.filter((_, i) => i !== home).map((o) => o.part), films = seen ? [...taken.slice(1), ...rest.slice(1)] : rest.slice(1);
        // First as the two fit exactly, which is checked like any cut; then the hole is made deeper than the plug, and wider beside its walls.
        const exact = [{ mesh: piece.mesh, chosen: true }, { mesh: concat([rest[0]!.mesh, ...others]), chosen: false }, ...films.map((q) => ({ mesh: q.mesh, chosen: false }))];
        let gates = checkCut(model, exact.map((q) => q.mesh), null, false), flake = false;
        // A place pinched by a cut before leaves a flake without thickness, and hardly any skin, that no cut can pass with.
        if (!seen && gates.failed.join() === 'thickness') {
          flake = true;
          for (const q of exact) q.mesh = withoutStrays(q.mesh);
          gates = checkCut(model, exact.map((q) => q.mesh), null, false);
        }
        // A film can be too thin to be a body at all. It is left out, so that is no fault as long as the two parts have none.
        const thin = (m: Local): number => findBodies(m, edges(m.indices)).flat.length, onlyFilms = !!seen && gates.failed.join() === 'thickness' && !thin(exact[0]!.mesh) && !thin(exact[1]!.mesh);
        if (!gates.passed && !onlyFilms) {
          last = refusal(model, exact.map((q) => q.mesh), gates, '');
          return null;
        }
        const rooms = roomBeside().filter((m): m is Manifold => !!m), room = rooms.length ? own(engine.Manifold.union(rooms)) : null;
        const holed = room ? own(rest[0]!.solid.subtract(room)).decompose().map(own).filter((q) => !(seen || entire) || (real(q) && q.volume() > CRUMB_MM3)).sort((a, b) => b.volume() - a.volume()) : [];
        if (room && holed.length !== 1 && (seen || entire)) {
          last = new MeshError('cut-failed', 'Cut along the way it comes out, a piece of the body would come loose.');
          return null;
        }
        const dug = room ? (seen || entire ? read(holed[0]!, originalId) : read(own(rest[0]!.solid.subtract(room)), originalId)) : rest[0]!.mesh, body = flake ? withoutStrays(dug) : dug;
        if (room && !checkMesh(engine, body).ready) {
          last = new MeshError('cut-failed', 'The hole for the plug did not pass its checks.');
          return null;
        }
        exact[1] = { mesh: concat([body, ...others]), chosen: false };
        let areaMm2 = 0, behindMm3 = 0;
        const over = new Set<number>();
        // What was put before its own skin, a thicker wall or what fills a hollow, looks like the skin it covers.
        const skins = Array.from(mine.keys()).filter((t) => mine[t]);
        let skin: TriTree | null = null;
        const dressed = (solid: Manifold): Local => {
          const m = read(solid, originalId, over), { positions: q, indices: y } = m;
          const made = m.source.map((v) => (v === -2 ? 1 : 0)), beside = neighboursOf(y, q.length / 3), at = (e: number): Vec3 => [q[3 * y[e]!]!, q[3 * y[e]! + 1]!, q[3 * y[e]! + 2]!];
          for (let from = 0; from < made.length; from++) {
            if (!made[from]) continue;
            const list = [from];
            made[from] = 0;
            for (const t of list) for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!; if (o >= 0 && made[o]) { made[o] = 0; list.push(o); } }
            // Threads of it where it only just reaches the cut are a part of the cut, and so is what lies in its back.
            const thread = list.reduce((sum, t) => sum + triangleArea(q, y, t), 0) < SPECK_MM2;
            for (const t of list) {
              const [a, b, c] = [at(3 * t), at(3 * t + 1), at(3 * t + 2)], back = [a, b, c].every((e) => Math.abs(e[0] * w[0] + e[1] * w[1] + e[2] * w[2] - floor) < 0.01);
              m.source[t] = thread || back ? -1 : madeLike(skins[(skin ??= new TriTree(p, Uint32Array.from(skins.flatMap((o) => [x[3 * o]!, x[3 * o + 1]!, x[3 * o + 2]!])))).nearestTriangle((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3)]!);
            }
          }
          return m;
        };
        if (seen && (sizes.behind || sizes.leastWall)) {
          const all = [piece.solid, ...loose.map((q) => q.solid)], wall = sizes.leastWall, filled = sizes.behind ? layered(engine, own, all, shape, turned, floor, top, { behind: true }, over) : piece.solid;
          let made = filled, one = made && dressed(made);
          if (one && wall && (wall.thin?.(one) ?? true)) one = (made = layered(engine, own, all, shape, turned, floor, top, { behind: sizes.behind, leastWall: wall }, over)) && dressed(made);
          if (!one || !checkMesh(engine, one).ready) {
            last = new MeshError('cut-failed', 'What is thick enough of it to print is not one piece.');
            return null;
          }
          behindMm3 = sizes.behind ? filled!.volume() - piece.solid.volume() - loose.reduce((a, q) => a + q.solid.volume(), 0) : 0;
          exact[0] = { mesh: one, chosen: true };
        }
        // What is filled under it is no part of the model, so it comes after the checks of the cut.
        const done = finish?.(piece.solid);
        if (finish) {
          if (!done) return null;
          exact[0] = { mesh: read(done, originalId), chosen: true };
          if (!checkMesh(engine, exact[0].mesh).ready) {
            last = new MeshError('cut-failed', 'The deep back did not pass its checks.');
            return null;
          }
        }
        const q = exact[0]!.mesh;
        for (let t = 0; t < q.source.length; t++) if (q.source[t]! < 0 && [0, 1, 2].every((k) => { const i = 3 * q.indices[3 * t + k]!; return Math.abs(q.positions[i]! * w[0] + q.positions[i + 1]! * w[1] + q.positions[i + 2]! * w[2] - floor) < 0.01; })) areaMm2 += triangleArea(q.positions, q.indices, t);
        const source = mesh.source;
        return {
          parts: (seen ? exact.slice(0, 2) : exact).map(({ mesh: m, chosen: yes }) => ({ mesh: { ...m, source: m.source.map((s) => { if (s === -1) return -1; const at = model.source[Math.max(s, likeOf(s))]!, of = source ? source[at]! : at; return s >= 0 || of < 0 ? of : madeLike(of); }) }, volumeMm3: volume(m), chosen: yes })),
          gates, blocked: false, way: w, ...(entire && { outline: entire.edge.map(([a, b]) => world(a, b, low)) }), areaMm2, ...(behindMm3 > CRUMB_MM3 && { behindMm3 }), ...(over.size && { covers: true as const }), ...more, share: areaMm2 / faceMm2,
        };
      });
      if (shapes) {
        const keep = (s: CrossSection): CrossSection => { sections.push(s); return s; };
        for (const { solid, rooms, floor, plugMm } of shapes({ engine, own, keep, edge: flat, low, top, whole, gap, end, block, swept })) {
          const cut = settle(solid, rooms, floor, { depthMm: low - floor, plugMm });
          if (cut) return cut;
        }
        throw last;
      }
      const deep = sizes.deep, keep = (s: CrossSection): CrossSection => { sections.push(s); return s; };
      let edged = 0;
      raw.forEach((q, i) => { const o = raw[(i + 1) % raw.length]!; edged += (dot(q, u) * dot(o, v) - dot(o, u) * dot(q, v)) / 2; });
      if (deep && Math.abs(edged) >= deep.edgeShare * faces) {
        const back0 = [u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0], full = deepThick(faceMm2, deep), room = Math.max(deep.endGapMm, 0), here = own(whole.transform(back0));
        // Where the room stops under the skin. Without the numbers of the body: what it leaves in the pocket is hidden, and would count as skin with them.
        const lowered = (): Manifold => own(own(here.asOriginal()).translate([0, 0, -sizes.ledgeMm]));
        const lined = outline.toPolygons().flat() as [number, number][], hangsMm2 = deep.hangsMm2 ?? 0.1;
        const seenFace: Seen = [...mine].flatMap((yes, t) => {
          if (!yes) return [];
          const [a, b, c] = [0, 1, 2].map((k) => { const i = 3 * model.indices[3 * t + k]!; return [model.positions[i]!, model.positions[i + 1]!, model.positions[i + 2]!]; }) as [Vec3, Vec3, Vec3], n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), l = Math.hypot(...n);
          return l > 0 && dot(n, w) > 0.3 * l ? [{ n: [dot(n, u) / l, dot(n, v) / l, dot(n, w) / l] as const, mm2: l / 2 }] : [];
        });
        /** The same with a back that leans: the way out stays, and the floor of the socket leans with it. */
        const leaned = (share: number, floor: number, closes: number, flatOne: { footMm2: number; hangsMm2: number } | null): InlayCut | null => {
          const lean = deep.lean!, high = low - deep.faceMm, across = Math.max(...lined.map((q) => Math.hypot(q[0] - lined[0]![0], q[1] - lined[0]![1]))) * 1.2, under = Math.min(floor, high) - across * Math.tan((Math.max(...lean.degs) * Math.PI) / 180) - 0.5;
          const slabs = goDown(closes, under, closes, outline, deep, keep), column = own(stacked(engine, slabs, 0, own, keep).add(own(own(outline.extrude(top + 1 - closes + 0.01)).translate([0, 0, closes - 0.01]))));
          const taken = own(here.intersect(column)).decompose().map(own).sort((a, b) => b.volume() - a.volume())[0];
          if (!taken) return null;
          const open = openUnder(engine, taken, under, deep, own, keep), long = open ? own(taken.add(open)) : taken, half = slabs.filter((q) => q.to <= (floor + closes) / 2 + 1e-6);
          const wide = stacked(engine, slabs, deep.gapMm, own, keep), foot = stacked(engine, slabs, deep.gapMm + deep.spreadMm, own, keep), round = stacked(engine, half.length ? half : slabs.slice(-1), deep.gapMm + deep.wallMm, own, keep), above = own(own(keep(outline.offset(deep.gapMm, 'Round', 2, 16)).extrude(top - closes + 0.01)).translate([0, 0, closes - 0.01]));
          let left = LEANS_CUT;
          for (const q of leansOf(long, lined, high, floor, seenFace, flatOne?.footMm2 ?? 0, Math.max(hangsMm2, flatOne?.hangsMm2 ?? 0), lean, own, keep)) {
            // Enough of the body behind its floor and round its deeper half.
            const wall = own(round.trimByPlane(q.up, q.at - room - deep.wallMm));
            if (!(own(here.intersect(wall)).volume() >= 0.985 * wall.volume())) continue;
            const back = [-q.up[0], -q.up[1], -q.up[2]] as Vec3, made: NonNullable<InlayCut['deep']> = { thickMm: top - floor, short: share < deep.tries[0]!, hangsMm2: q.hangsMm2, leanDeg: q.deg, up: [0, 1, 2].map((k) => q.up[0] * u[k]! + q.up[1] * v[k]! + q.up[2] * w[k]!) as Vec3, flatShares: [q.flatBefore, q.flatShare] };
            const cut = settle(own(own(column.trimByPlane(q.up, q.at)).transform(turned)), () => {
              const beside = [own(wide.trimByPlane(q.up, q.at - room)), above, own(own(foot.trimByPlane(q.up, q.at - room)).trimByPlane(back, -(q.at + deep.spreadHighMm)))];
              return [own(own(own(engine.Manifold.union(beside)).intersect(lowered())).transform(turned))];
            }, floor, { depthMm: low - floor, deep: made }, (piece) => {
              const all = open ? own(piece.add(own(own(open.trimByPlane(q.up, q.at)).transform(turned)))) : piece, stands = standing(own(all.transform(back0)), q.up, own);
              if (startsInAir(stands, keep).length) {
                last = new MeshError('cut-failed', 'Something of it would begin in the air.');
                return null;
              }
              return all;
            });
            if (cut) {
              const mm2 = keep(standing(own(long.trimByPlane(q.up, q.at)), q.up, own).slice(q.at + 0.01)).area();
              return { ...cut, areaMm2: mm2, share: mm2 / faceMm2 };
            }
            if (!--left) break;
          }
          return null;
        };
        for (const share of deep.tries) {
          let inAir = false;
          const floor = Math.min(top - share * full, low - deep.faceMm), closes = low - sizes.ledgeMm, slabs = goDown(closes, floor, closes, outline, deep, keep), last1 = slabs.at(-1)!, half = slabs.filter((q) => q.to <= (floor + closes) / 2 + 1e-6);
          // Enough of the body behind the socket, and round its deeper half.
          const behind = own(own(keep(last1.at.offset(deep.gapMm, 'Round', 2, 16)).extrude(room + deep.wallMm)).translate([0, 0, floor - room - deep.wallMm])), round = stacked(engine, half.length ? half : [last1], deep.gapMm + deep.wallMm, own, keep);
          if ([behind, round].some((q) => !(own(here.intersect(q)).volume() >= 0.985 * q.volume()))) continue;
          const plugged = own(own(stacked(engine, slabs, 0, own, keep).add(own(own(outline.extrude(top + 1 - closes + 0.01)).translate([0, 0, closes - 0.01])))).transform(turned));
          const made: NonNullable<InlayCut['deep']> = { thickMm: top - floor, short: share < deep.tries[0]!, hangsMm2: 0 };
          const cut = settle(plugged, () => {
            const beside = [stacked(engine, slabs, deep.gapMm, own, keep), own(own(keep(outline.offset(deep.gapMm, 'Round', 2, 16)).extrude(top - closes + 0.01)).translate([0, 0, closes - 0.01])), own(own(keep(last1.at.offset(deep.gapMm + deep.spreadMm, 'Round', 2, 16)).extrude(room + deep.spreadHighMm)).translate([0, 0, floor - room]))];
            // Only where the body goes on above it by the ledge: the seen edge stays as it is.
            return [own(own(own(engine.Manifold.union(beside)).intersect(lowered())).transform(turned))];
          }, floor, { depthMm: low - floor, deep: made }, (piece) => {
            const mine = own(piece.transform(back0)), open = openUnder(engine, mine, floor, deep, own, keep), all = open ? own(mine.add(open)) : mine;
            if (open && standsOpen(open, mine, here, deep.openShare, own)) {
              last = new MeshError('cut-failed', 'Its back would stand in the open beside the body.');
              return null;
            }
            if (startsInAir(all, keep).length) {
              inAir = true;
              last = new MeshError('cut-failed', 'Something of it would begin in the air.');
              return null;
            }
            made.hangsMm2 = hangsOut(all, keep);
            return open ? own(piece.add(own(open.transform(turned)))) : piece;
          });
          // A flat back is the rule. It leans only when asked to, for the sake of its face.
          const leaning = deep.lean && (cut || inAir) ? leaned(share, floor, closes, cut ? { footMm2: cut.areaMm2, hangsMm2: made.hangsMm2 } : null) : null;
          if (leaning ?? cut) return leaning ?? cut!;
        }
      }
      // The way in as the outline runs over a longer stretch: one small tooth in it, as eyes of real models have, does not turn it round.
      const wide = Math.max(1, Math.round(KINK_MM / stepMm)), inward = ring.map((_, i): [number, number] => {
        const a = ring[(i + count - wide) % count]!, b = ring[(i + wide) % count]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        return [-dy / l, dx / l];
      });
      // First with a plug behind it: narrower ones before wider ones, longer ones before shorter ones; and all with enough left between skin and slope before any without.
      const thick = plug?.skinMm ? [plug.skinMm, 0] : [0];
      // Behind a thing with lashes the plug has the shape of the thing without them; each point goes to the place of the plug behind the nearest one.
      const bodyLine = entire && evenly(entire.body, count), spots = bodyLine && onward(ring.map((q) => alongLine(bodyLine, q)), count);
      const neckOf = (share: number): [number, number][] => {
        if (!bodyLine) return rounded(ring, share, plug!.waves);
        const line = rounded(bodyLine.map((q): Vec3 => [q[0], q[1], 0]), share, plug!.waves);
        return spots!.map((s) => { const i = Math.floor(s) % count, a = line[i]!, b = line[(i + 1) % count]!, f = s - Math.floor(s); return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]; });
      };
      for (const [skinMm, share] of thick.flatMap((mm) => (plug ? [...plug.shares, ...(entire ? [sizes.whole!.lastShare] : [])] : []).map((q) => [mm, q] as const))) {
        const neck = neckOf(share), by = neck.map((q, i) => Math.hypot(q[0] - ring[i]![0], q[1] - ring[i]![1])), way = neck.map((q, i): [number, number] => [(q[0] - ring[i]![0]) / (by[i]! || 1), (q[1] - ring[i]![1]) / (by[i]! || 1)]);
        // How far in it goes square to the outline: a plug that does not lie well inside it is none.
        const square = neck.map((q, i) => (q[0] - ring[i]![0]) * inward[i]![0] + (q[1] - ring[i]![1]) * inward[i]![1]).map((d) => (entire ? Math.max(d, LEAST_SQUARE) : d));
        const round = new engine.CrossSection([neck]), well = outline.offset(-0.2, 'Round'), wider = round.offset(gap, 'Round'), thin = round.offset(-plug!.leastMm / 2, 'Round');
        sections.push(round, well, wider, thin);
        const outside = round.subtract(well);
        sections.push(outside);
        if (Math.min(...square) < LEAST_SQUARE || outside.area() > 1e-3 || thin.isEmpty() || round.numContour() !== 1) continue;
        // Where the slope begins at each point, just under the strip where the two touch; and where it ends, all round at one height: 45 degrees or steeper.
        const start = ring.map((q) => q[2] - sizes.ledgeMm), necked = (at: readonly number[]): number => Math.min(low - plug!.faceMm, ...at.map((h, i) => h - by[i]!));
        let from = start, neckAt = necked(from);
        if (skinMm) {
          const inside = ring.map((q, i) => { const n = Math.floor((SLOPE_SHARE * by[i]!) / SKIN_STEP_MM); return Array.from({ length: n + 1 }, (_, k): [number, number] => { const d = k * SKIN_STEP_MM; return [d, skinUnder(q[0] + d * way[i]![0], q[1] + d * way[i]![1])]; }); });
          // Lower at one point can take the end of the slope lower all round, and that the slope at the others: done when nothing moves.
          for (let round = 0; round < SKIN_ROUNDS; round++) {
            const to = start.map((h, i) => inside[i]!.reduce((least, [d, skin]) => { const f = d / by[i]!; return Math.min(least, (skin - skinMm * Math.hypot(1, (from[i]! - neckAt) / by[i]!) - f * neckAt) / (1 - f)); }, h));
            // The neighbours come down with a point, so that the edge of the slope has no steps.
            const eased = to.map((h, i) => Math.max(neckAt + by[i]! * 0.5, Math.min(h, (to[(i + count - 1) % count]! + to[(i + 1) % count]!) / 2))), moved = Math.max(...eased.map((h, i) => Math.abs(h - from[i]!)));
            from = eased;
            neckAt = necked(from);
            if (moved < 0.01) break;
          }
        }
        for (const plugMm of plug!.deepsMm) {
          const floor = neckAt - plugMm, under = floor - end, behind = block(under - sizes.behindMm, neckAt, wider);
          if (!(own(whole.intersect(behind)).volume() >= 0.995 * behind.volume())) continue;
          const steep = from.map((h, i) => (h - neckAt) / by[i]!), slant = swept((i) => [[-OUT_MM, from[i]! + OUT_MM * steep[i]!], [by[i]!, neckAt], [by[i]!, floor - 0.01], [-OUT_MM, floor - 0.01]], way);
          if (!slant) continue;
          // The slope of the hole lies as far under that of the plug as gives the gap square to it. The room reaches a little into the plug,
          // so that no film of the body is left where the two would only meet.
          const cut = settle(own(block(floor, top + 1).subtract(slant)), () => [
            gap > 0 ? swept((i) => { const drop = gap * Math.hypot(1, (from[i]! - neckAt) / square[i]!); return [[0, from[i]! + OUT_MM], [by[i]!, neckAt + OUT_MM], [by[i]!, neckAt - drop], [0, from[i]! - drop]]; }, way) : null,
            end > 0 ? block(under, neckAt, wider) : null,
            // Beside the wall that goes further straight down than the strip where the two touch.
            gap > 0 && from !== start ? swept((i) => {
              const foot = from[i]! - gap * Math.hypot(1, (from[i]! - neckAt) / square[i]!), above = start[i]! - gap;
              return start[i]! - from[i]! > OUT_MM ? [[OUT_MM, foot], [0, foot], [-gap, Math.min(above, foot + (gap * (from[i]! - neckAt)) / square[i]!)], [-gap, above], [0, start[i]!], [OUT_MM, start[i]!]] : [];
            }, into) : null,
          ], floor, { depthMm: low - floor, plugMm });
          if (cut) return { ...cut, fallbacks: [
            ...(plug!.skinMm && !skinMm ? ['The plug only fit without the extra skin thickness.'] : []),
            ...(share !== plug!.shares[0] ? ['A wider plug was needed.'] : []),
            ...(plugMm !== plug!.deepsMm[0] ? ['A shallower plug was needed.'] : []),
          ] };
        }
      }
      for (const depthMm of sizes.depthsMm) {
        const floor = low - depthMm, taper = Math.min(sizes.taperMm, depthMm / 2);
        // Room behind it: the body must be whole under the floor of the hole, which lies the end gap under the back of the plug.
        const behind = block(floor - end - sizes.behindMm, floor);
        if (!(own(whole.intersect(behind)).volume() >= 0.995 * behind.volume())) continue;
        const slant = swept(() => [[-OUT_MM, floor + taper + OUT_MM], [taper + 0.01, floor - 0.01], [-OUT_MM, floor - 0.01]]);
        const shape = slant ? own(block(floor, top + 1).subtract(slant)) : block(floor, top + 1);
        const cut = settle(shape, () => {
          // Beside the upright walls, up to where the two touch at the surface.
          const beside = gap > 0 ? swept((i) => (ring[i]![2] - sizes.ledgeMm > floor + taper + 0.05 ? [[0.01, floor + taper], [-gap, floor + taper], [-gap, ring[i]![2] - sizes.ledgeMm], [0.01, ring[i]![2] - sizes.ledgeMm]] : [])) : null;
          // Beside the slant and under the back: the slant of the hole lies the gap outside that of the plug, square to it, and goes on
          // down to the floor of the hole. `reach`: how far in from the outline that floor begins, or the back of the plug when that is further.
          const under = floor - end, drop = gap * Math.SQRT2, reach = Math.max(taper, taper - drop + end) + OVER_MM;
          const lower = end > 0 ? swept((i) => upTo([[-gap, floor + taper + 0.01], [-gap, floor + taper - drop + gap], [taper - drop + end, under], [reach, under], [reach, floor + 0.01], [0.01, floor + taper + 0.01]], ring[i]![2] - sizes.ledgeMm)) : null;
          const inner = end > 0 ? outline.offset(OVER_MM / 2 - reach, 'Round') : null;
          if (inner) sections.push(inner);
          const middle = inner && !inner.isEmpty() ? block(under, floor + 0.01, inner) : null;
          return [beside, lower, middle];
        }, floor, { depthMm });
        if (cut) return plug ? { ...cut, fallbacks: ['The plug did not fit. A tapered back was used.'] } : cut;
      }
      throw last;
    } finally {
      for (const s of sections) s.delete();
    }
  });
}
