/**
 * A small part with a flat back (cleanup 27; owner, 2026-12-27: "the square peg should not have been under the flowers, the flowers should
 * have been flat since it's small parts"). A flower, a button or a leaf that is cut off along its own edge has a hidden face that rises and
 * falls, often much smaller than the part itself, and a peg under it lifts it off the plate. Here its back becomes one plane under nearly
 * all of it: what of the rest lies between is given to the part, what of the part lies under the plane is given to the rest, and the hollow
 * under petals that stand out is filled. All of that lies behind the part, seen from in front. Where the rest has room, the plane lies a
 * little below the lowest skin of the part, so that the back sits in a shallow seat of its own outline, with walls that lean in: it lines
 * up there, and goes on one way only unless it is round. Where a seat has no room the back is flat on a flat face, to be glued.
 *
 * The cut itself is that of `cutObject`, with the same checks: this file only says what is added to what it cuts with. What is filled is
 * no part of the model, and is added after the checks.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { read, type Own } from './cut';
import { withSolids, type Engine } from './engine';
import { howHeld, widest, type HoldSizes } from './howHeld';
import { alongLine, evenly, onward } from './inlay';
import { MeshError, type Vec3 } from './types';

export interface FlatBackSizes {
  /** How far the back lies below the part, mm: the first that the rest has room for. 0: no seat, flat on flat. */
  seatsMm: readonly number[];
  /** That is measured from where so much of what the part covers has come down: a bump on its back goes into the seat, and the part is no thicker for it. */
  seatFrom: number;
  /**
   * From cleanup 35, tried before all seats: the back lies flat where `to` of what the part covers has come down, and not below its lowest petal,
   * where the filling under all the others stood out behind them. What of the part is lower and lies on the rest becomes a pad of it, `inMm`
   * inside its edge, where nobody sees it; the rest of that is left out. Not given: only seats and backs below all of the part.
   */
  raise?: { to: number; inMm: number; /** From cleanup 36. Missing: as before that. */ clean?: CleanRaise };
  /** The walls of the seat lean in by this, degrees, over at most so much of their height, mm. */
  leanDeg: number; leanMm: number;
  /** The lower edge of the back is slanted at 45 degrees over this much, mm: petals keep their round look from the side, and the first layer has room to spread. */
  edgeMm: number;
  /** The walls stand this far inside what the part covers, seen from in front, mm: nothing of them shows there. */
  rimMm: number;
  /** Corners of the outline are rounded with this radius, mm. */
  roundMm: number;
  /** Room beside the walls and under the back, mm. */
  gapMm: number;
  endGapMm: number;
  /** A hollow under the part is filled at most this high above its lowest skin, mm. */
  fillMm: number;
  /** Or this share of the part's width, where that is more: the hollow under a flower grows with it. */
  fillShare: number;
  /**
   * Under the edge of a petal the wall goes in by this much for each mm down, so that it lies in the shadow from the side: the first that
   * leaves a back of `slopeShare` of the straight one. 1 is 45 degrees, the flattest that prints without support; 0 is straight down.
   */
  slopes: readonly number[];
  slopeShare: number;
  /** The slope ends where so much of what the part covers has come down: what is lower goes straight, for a larger back. */
  slopeTo: number;
  /**
   * A part that is flat in itself, so thin for its width, lies in its own plane and not square to its seam, up to so many degrees from that:
   * then less has to be filled under it, as was done by hand.
   */
  ownPlane: { thin: number; mostDeg: number };
  /** Material that stays behind the seat, mm. */
  behindMm: number;
  /** The least back that is worth it: so large, mm2, and such a share of what the part covers. */
  leastMm2: number;
  leastShare: number;
}
/**
 * A raised back with smooth walls and a smooth pad (cleanup 36), as the flowers were cut by hand: straight down from the petals' own outline a
 * little above the back, and not along the torn face that the cut by nearest skin leaves under them.
 */
export interface CleanRaise {
  /** The wall goes straight down over this much, mm; higher up it goes in at 45 degrees as it goes down. */
  wallMm: number;
  /** Teeth and clefts of the wall narrower than twice this are evened out, mm. */
  evenMm: number;
  /** Necks and shreds of the pad narrower than twice this go, mm, and islands of it smaller than this, mm2. */
  padEvenMm: number; padLeastMm2: number;
}
/** What was made: the way the part comes off, how deep its seat is (0: none), and how large its back is and what the part covers. */
export interface FlatBack { way: Vec3; /** Two ways across it, and it. */ frame: [Vec3, Vec3, Vec3]; seatMm: number; /** The share of its back that sits in the rest so deep; the rest of it hangs over a dip. */ sits: number; /** How far the wall under its edge goes in for each mm down. */ slope: number; backMm2: number; footMm2: number }
/** What is added to the cutter, for the part and for the rest with its room; and the height along `way` under which nothing is the part's. */
export interface FlatShaft { plug: Manifold; room: Manifold; floor: number; /** The same for the hole in the rest. */ under: number; /** What the hollows under it are filled with. */ fill: Manifold | null; /** Triangles of the model on what of the rest is cut away for it: hidden behind it. */ hidden: number[]; /** The same on what of the part lies below a raised back. */ lower?: number[]; /** All of the part below a raised back, and what of that is no pad: on neither part. */ below?: Manifold; gone?: Manifold; /** The seat is cut with even walls (`CleanRaise`): chips of the rest that come loose there go. */ clean?: true; made: FlatBack }

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The plane that the skin of a part lies in, as the way off it on the side of `near`, and how thick the part is there for its width. */
export function planeOf(m: { positions: ArrayLike<number>; indices: ArrayLike<number>; source: Int32Array }, near: Vec3): { way: Vec3; thin: number } {
  const c = [0, 0, 0], spread = [0, 0, 0, 0, 0, 0], at: { weight: number; p: Vec3 }[] = [];
  let all = 0;
  m.source.forEach((from, t) => {
    if (from < 0) return;
    const [a, b, d] = [0, 1, 2].map((j) => [0, 1, 2].map((k) => m.positions[3 * m.indices[3 * t + j]! + k]!)) as [Vec3, Vec3, Vec3], area = Math.hypot(...cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]])) / 2, mid = a.map((v, k) => (v + b[k]! + d[k]!) / 3) as Vec3;
    all += area;
    mid.forEach((v, k) => { c[k]! += area * v; });
    // What a triangle as a whole adds, whatever its size: nine parts at its middle, and one at each corner.
    at.push({ weight: (9 * area) / 12, p: mid }, ...[a, b, d].map((p) => ({ weight: area / 12, p })));
  });
  for (const { weight, p } of at) {
    const d = p.map((v, k) => v - c[k]! / all);
    [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].forEach(([i, j], n) => { spread[n]! += (weight * d[i!]! * d[j!]!) / all; });
  }
  // The way it is spread least, found by turning `near` towards it again and again.
  const [xx, xy, xz, yy, yz, zz] = spread as [number, number, number, number, number, number], sum = xx + yy + zz, turn = (v: Vec3): Vec3 => [xx * v[0] + xy * v[1] + xz * v[2], xy * v[0] + yy * v[1] + yz * v[2], xz * v[0] + yz * v[1] + zz * v[2]];
  let way = near;
  for (let i = 0; i < TURNS; i++) { const to = turn(way); way = unit(way.map((v, k) => sum * v - to[k]!) as Vec3); }
  const thick = Math.max(0, dot(way, turn(way)));
  return { way: dot(way, near) < 0 ? (way.map((v) => -v) as Vec3) : way, thin: Math.sqrt(thick / Math.max(1e-9, sum - thick)) };
}
const TURNS = 200;
type Ring = [number, number][];
const areaOf = (r: readonly (readonly [number, number])[]): number => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/** What lies under the part is looked at in layers this high, mm. */
const LAYER_MM = 0.15;
/** With a hole larger than this share of what it covers a part is a ring. */
const RING_SHARE = 0.03;
/** Points along the outline of the back are this far apart, mm. */
const STEP_MM = 0.3;
/** Two points of a narrower outline are at least this far apart, as a share of an even step: none goes back behind the one before it. */
const LEAST_STEP = 0.02;
/** An outline of less than this is rounding, mm2. */
const CRUMB_MM2 = 0.02;
/** Teeth and necks of a sloped wall narrower than twice this are evened out, mm. */
const EVEN_MM = 0.1;
/** Points of such a line that are nearer to it than this are left out, mm. */
const FINE_MM = 0.005;
/**
 * A closed line `by` further in (less than 0: out), with a point for each of its points: the nearest there, one after the other round it, so
 * that a wall can be drawn between the two. Null where it would fall into pieces or vanish.
 */
export function movedIn(engine: Engine, ring: Ring, by: number): Ring | null {
  if (!by) return ring;
  const from = new engine.CrossSection([ring]), to = from.offset(-by, 'Round');
  try {
    const line = (to.toPolygons() as Ring[]).filter((l) => Math.abs(areaOf(l)) > CRUMB_MM2);
    if (line.length !== 1 || areaOf(line[0]!) <= 0) return null;
    return onto(ring, line[0]!);
  } finally {
    from.delete();
    to.delete();
  }
}
/** For each point of a closed line the nearest on another inside or round it, one after the other round that. */
function onto(ring: Ring, l: Ring): Ring {
  const n = l.length, spots = onward(ring.map((q) => alongLine(l, q)), n), least = (LEAST_STEP * n) / ring.length, end = spots[0]! + n;
  for (let i = 1; i < spots.length; i++) spots[i] = Math.max(spots[i]!, spots[i - 1]! + least);
  // Pushed on past the place it began at: all go back a little, the last ones first.
  for (let i = spots.length - 1, most = end - least; i > 0 && spots[i]! > most; i--, most -= least) spots[i] = most;
  return spots.map((s) => { const i = Math.floor(s), f = s - i, a = l[((i % n) + n) % n]!, b = l[(((i + 1) % n) + n) % n]!; return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]; });
}
/** A solid between lines of as many points at different heights, the lowest first. */
function loft(engine: Engine, own: Own, rings: readonly { ring: Ring; at: number }[]): Manifold {
  const n = rings[0]!.ring.length, points = rings.flatMap(({ ring, at }) => ring.flatMap(([a, b]) => [a, b, at])), tris: number[] = [], last = (rings.length - 1) * n;
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) {
    const a = r * n + i, b = r * n + ((i + 1) % n);
    tris.push(a, b, b + n, a, b + n, a + n);
  }
  for (const [a, b, c] of engine.triangulate([rings[0]!.ring])) tris.push(a!, c!, b!);
  for (const [a, b, c] of engine.triangulate([rings.at(-1)!.ring])) tris.push(last + a!, last + b!, last + c!);
  return own(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(points), triVerts: Uint32Array.from(tris) })));
}

/**
 * The walls under the edge of a part that go in as they go down, as an outline at each height, the lowest first, with a point for each of
 * `ring`; `wide` is the same with its room. `over`: at each height what of the part reaches down to it or lower; the last is all that it covers.
 * Each outline is the one above it, further in, and what of the part is there already: so nothing hangs over by more than the slope.
 */
function flare(engine: Engine, ring: Ring, over: readonly { h: number; at: CrossSection }[], slope: number, gapMm: number): { h: number; ring: Ring; wide: Ring }[] | null {
  const mine: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (mine.push(c), c), main = (c: CrossSection): Ring | null => (c.toPolygons() as Ring[]).sort((a, b) => areaOf(b) - areaOf(a))[0] ?? null;
  // Every rounding adds points, so they are thinned out again. Without teeth and thin necks, and never wider than what is above it.
  const even = (c: CrossSection, by: number): CrossSection => keep(keep(keep(keep(c.offset(by, 'Round')).offset(-2 * by, 'Round')).offset(by, 'Round')).simplify(FINE_MM));
  try {
    const first = movedIn(engine, ring, -gapMm);
    if (!first) return null;
    let now = keep(new engine.CrossSection([ring])), line = ring, wide = first;
    const out = [{ h: over.at(-1)!.h, ring, wide }];
    for (let i = over.length - 2; i >= 0; i--) {
      now = keep(even(keep(keep(now.offset(-slope * (over[i + 1]!.h - over[i]!.h), 'Round')).add(over[i]!.at)), EVEN_MM).intersect(now));
      const next = main(now), room = next && main(keep(keep(new engine.CrossSection([next])).offset(gapMm, 'Round')));
      if (!next || !room) return null;
      now = keep(new engine.CrossSection([next]));
      [line, wide] = [onto(line, next), onto(wide, room)];
      out.unshift({ h: over[i]!.h, ring: line, wide });
    }
    return out;
  } finally {
    mine.forEach((c) => c.delete());
  }
}

/** A clean wall is made in steps this high, mm: far less than a printed layer. With 0.1 its edge on the hair looked like a comb. */
const CLEAN_STEP_MM = 0.05;
/** The walls lie this far inside the outline of what is above them, mm, as in the cuts by hand: flush with a petal they showed at its edge. */
const WITHIN_MM = 0.03;
/** Two steps lie over each other by this much, mm. */
const LAP_MM = 0.002;
/**
 * The walls under a raised back (`CleanRaise`), step by step from the highest place behind the part down to the plane: each step is the one above
 * it, straight down or further in, and what of the part is there anyway. So nothing hangs over by more than that, and the torn face of the cut
 * under a petal goes behind an even wall. All in the frame of the back.
 */
function cleanWalls(engine: Engine, own: Own, level: Manifold, inside: CrossSection, { from, to, top, edgeMm, gapMm }: { from: number; to: number; top: number; edgeMm: number; gapMm: number }, s: CleanRaise): { plug: Manifold; room: Manifold; /** All that lies over the back. */ column: Manifold; backMm2: number } {
  const flat: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (flat.push(c), c), many = Math.ceil((to - from) / CLEAN_STEP_MM), at = (i: number): number => Math.min(to, from + i * CLEAN_STEP_MM);
  const even = (c: CrossSection): CrossSection => keep(keep(keep(keep(c.offset(s.evenMm, 'Round')).offset(-2 * s.evenMm, 'Round')).offset(s.evenMm, 'Round')).simplify(FINE_MM));
  try {
    const plugs: Manifold[] = [], rooms: Manifold[] = [], slab = (c: CrossSection, i: number, list: Manifold[]): void => { if (c.area() > CRUMB_MM2) list.push(own(own(c.extrude(at(i + 1) - at(i) + LAP_MM)).translate([0, 0, at(i)]))); };
    let now = keep(keep(own(level.trimByPlane([0, 0, 1], to)).project()).intersect(inside)), above = keep(level.slice(to)), back = now;
    for (let i = many - 1; i >= 0; i--) {
      const here = keep(level.slice(at(i))), there = keep(keep(here.intersect(above)).intersect(inside)), up = at(i) - from;
      above = here;
      // Never beside the part, seen from in front, nor out of its front by what two steps lie over each other: a cleft between two petals stays open.
      const over = keep(keep(own(level.trimByPlane([0, 0, 1], at(i + 1) + 2 * LAP_MM)).project()).offset(-WITHIN_MM, 'Round'));
      now = keep(keep(even(keep((up < s.wallMm ? now : keep(now.offset(-CLEAN_STEP_MM, 'Round'))).add(there))).intersect(inside)).intersect(over));
      // The lower edge is slanted, as that of every flat back.
      const step = up < edgeMm ? keep(now.offset(up - edgeMm, 'Round')) : now;
      slab(step, i, plugs);
      slab(keep(step.offset(gapMm, 'Round')), i, rooms);
      back = step;
    }
    if (!plugs.length) throw new MeshError('too-deep', 'Its back would be too small to stand on.');
    // The plane itself is cut once for all, so both begin a little lower.
    const joined = (list: Manifold[], c: CrossSection): Manifold => own(engine.Manifold.union([own(own(c.extrude(UNDER_MM + LAP_MM)).translate([0, 0, from - UNDER_MM])), ...list]));
    return { plug: joined(plugs, back), room: joined(rooms, keep(back.offset(gapMm, 'Round'))), column: own(own(back.extrude(top - from)).translate([0, 0, from])), backMm2: back.area() };
  } finally {
    flat.forEach((c) => c.delete());
  }
}
/** The outline of a pad without shreds, necks and small islands; the largest stays. */
function cleanPad(keep: (c: CrossSection) => CrossSection, lies: CrossSection, { padEvenMm, padLeastMm2 }: CleanRaise): CrossSection | null {
  for (const by of [padEvenMm, padEvenMm / 2]) {
    const all = keep(keep(keep(lies.offset(-by, 'Round')).offset(by, 'Round')).simplify(FINE_MM)).decompose().map(keep).sort((a, b) => b.area() - a.area());
    if (all.length) return all.filter((c) => c.area() >= padLeastMm2).reduce((a, b) => keep(a.add(b)), all[0]!);
  }
  return null;
}

/** The part of the outlines above `from`, and the last of them on up to `top`. */
const upTo = (top: number, rings: { ring: Ring; at: number }[], from: number): { ring: Ring; at: number }[] => { const over = rings.filter((q) => q.at > from + 1e-3 && q.at < top - 1e-3); return [...over, { ring: rings.at(-1)!.ring, at: top }]; };
/**
 * The seat for what the cutter takes off a body. `small`: refused when what comes off is no small part. Throws where there is no such back;
 * then the part is to be cut another way.
 */
export function flatShaft(engine: Engine, own: Own, whole: Manifold, cutter: Manifold, originalId: number, s: FlatBackSizes, small: HoldSizes, inPlane = false): FlatShaft {
  // Only what is given back stays: the two halves of a large body from every try would fill the library.
  return withSolids((brief) => {
    const made = shaftIn(engine, brief, whole, cutter, originalId, s, small, inPlane), kept = (m: Manifold): Manifold => own(m.translate([0, 0, 0]));
    return { ...made, plug: kept(made.plug), room: kept(made.room), fill: made.fill && kept(made.fill), ...(made.below && { below: kept(made.below) }), ...(made.gone && { gone: kept(made.gone) }) };
  });
}
function shaftIn(engine: Engine, own: Own, whole: Manifold, cutter: Manifold, originalId: number, s: FlatBackSizes, small: HoldSizes, inPlane: boolean): FlatShaft {
  const [taken, left] = whole.split(cutter).map(own) as [Manifold, Manifold], flat: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (flat.push(c), c);
  try {
    const all = taken.decompose().map(own).sort((a, b) => b.volume() - a.volume()), piece = all[0];
    if (!piece || all.slice(1).some((q) => q.volume() > Math.min(1, 0.02 * piece.volume()))) throw new MeshError('bad-pick', 'What was chosen is not one piece.');
    const mesh = read(piece, originalId), { positions: p, indices: x } = mesh, sum: Vec3 = [0, 0, 0];
    const corner = (i: number): Vec3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
    // It comes off square to the edge it was cut along: the way its hidden face looks away from.
    mesh.source.forEach((from, t) => {
      if (from >= 0) return;
      const [a, b, c] = [0, 1, 2].map((k) => corner(x[3 * t + k]!)) as [Vec3, Vec3, Vec3], n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      for (let k = 0; k < 3; k++) sum[k]! -= n[k]!;
    });
    if (!(Math.hypot(...sum) > 0)) throw new MeshError('bad-pick', 'What was chosen is held from all around.');
    const seam = unit(sum), plane = inPlane ? planeOf(mesh, seam) : null, w = plane && plane.thin <= s.ownPlane.thin && dot(plane.way, seam) >= Math.cos((s.ownPlane.mostDeg * Math.PI) / 180) ? plane.way : seam, u = unit(cross(Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], w)), v = cross(w, u), on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
    const cover: Ring[] = [], faced: Ring[] = [];
    let low = Infinity, high = -Infinity, top = -Infinity;
    mesh.source.forEach((from, t) => {
      const c = [0, 1, 2].map((k) => x[3 * t + k]!), q = c.map((i): [number, number] => [on(i, u), on(i, v)]), area = areaOf(q);
      for (const i of c) {
        const h = on(i, w);
        if (from >= 0) low = Math.min(low, h);
        // Its hidden face, and what of its skin looks back.
        if (from < 0 || area < 0) high = Math.max(high, h);
        top = Math.max(top, h);
      }
      if (area) (from >= 0 ? cover : faced).push(area > 0 ? q : q.reverse());
    });
    const seen = keep(new engine.CrossSection(cover)), footMm2 = seen.area();
    const acrossMm = widest(cover.flat()), fillMm = Math.max(s.fillMm, s.fillShare * acrossMm);
    // Wider than small, what is cut and filled for it lies open beside it (a band under a bun, a glove on a body): that one tapers, then is flat.
    if (acrossMm > small.smallMm || !howHeld({ footMm2, acrossMm, highMm: top - low, mm3: piece.volume(), share: piece.volume() / whole.volume() }, small).flat) throw new MeshError('bad-pick', 'This is no small part.');
    // What it covers, a little inside the edge, with round corners: the hole, with its room, stays behind the part as well.
    const inside = keep(keep(seen.offset(-s.rimMm - s.roundMm, 'Round')).offset(s.roundMm, 'Round')), rings = inside.toPolygons().map((r) => r as Ring).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a))), outline = rings[0];
    // A ring goes round something of the rest.
    if (rings.some((r) => areaOf(r) < -RING_SHARE * footMm2)) throw new MeshError('bad-pick', 'It goes round something of the rest.');
    if (!outline || outline.length < 3) throw new MeshError('bad-pick', 'Its back would be too narrow.');
    const inSteps = (line: Ring): Ring => evenly(line, Math.max(12, Math.round(line.reduce((s, a, i) => { const b = line[(i + 1) % line.length]!; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0) / STEP_MM))), turned = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0], put = (m: Manifold): Manifold => own(m.transform(turned));
    // All of the plug is taken off the rest, so what is filled may lie over what the part has there already.
    // All that lies under the part, as high as it is filled: layer by layer what of the part is over it, for petals that lie over each other.
    const level = own(piece.transform([u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, 0, 0, 0, 1])), under = Array.from({ length: Math.ceil(fillMm / LAYER_MM) }, (_, i) => low + (i + 1) * LAYER_MM).flatMap((h) => {
      const over = own(level.trimByPlane([0, 0, 1], h));
      return over.volume() > 0 ? [{ h, seen: keep(keep(over.project()).offset(-0.02, 'Round')) }] : [];
    });
    const shadow = (floor: number): Manifold => put(own(engine.Manifold.union(under.filter(({ h }) => h > floor + 1e-3).map(({ h, seen }) => own(own(seen.extrude(h - floor)).translate([0, 0, floor]))))));
    // What of the part reaches down to each of those heights, for walls that go in under its edge.
    const heights = [0, ...under.map(({ h }) => h - low)].map((d) => low + d), layers = heights.map((h, i) => {
      const down = i ? own(level.trimByPlane([0, 0, -1], -h)) : null;
      return { h, at: i === heights.length - 1 ? inside : keep(down && down.volume() > 0 ? keep(down.project()).intersect(inside) : new engine.CrossSection([])) };
    }), downTo = (share: number): typeof layers => layers.filter(({ at }, i) => i === layers.length - 1 || at.area() >= share * footMm2), foot = downTo(s.seatFrom)[0]!.h, base0 = s.raise ? downTo(s.raise.to)[0]!.h : low, over = downTo(s.slopeTo).filter(({ h }) => h >= base0);
    const straight = inSteps(outline), ways: { slope: number; base: Ring; walls: NonNullable<ReturnType<typeof flare>> }[] = [];
    for (const slope of s.slopes) {
      const walls = slope && over.length > 1 ? flare(engine, straight, over, slope, s.gapMm) : [], base = walls?.[0]?.ring ?? straight;
      if (walls && (!slope || (walls.length && areaOf(base) >= s.slopeShare * areaOf(straight)))) ways.push({ slope, base, walls });
    }
    let why = 'The rest has no room behind it for a flat back.';
    const clean = s.raise?.clean && base0 > low ? cleanWalls(engine, own, level, inside, { from: base0, to: Math.max(high, base0 + s.raise.clean.wallMm) + ABOVE_MM, top: Math.max(top, high) + 1, edgeMm: s.edgeMm, gapMm: s.gapMm }, s.raise.clean) : null;
    // Only what lies about the part is looked at: each try against all of a figure of a million triangles took a second.
    const wide = outline.reduce((b, [a, c]) => [Math.min(b[0]!, a), Math.min(b[1]!, c), Math.max(b[2]!, a), Math.max(b[3]!, c)], [Infinity, Infinity, -Infinity, -Infinity]), under1 = low - Math.max(...s.seatsMm) - s.endGapMm - s.gapMm - s.behindMm - ABOUT_MM;
    const about = put(own(own(engine.Manifold.cube([wide[2]! - wide[0]! + 2 * ABOUT_MM, wide[3]! - wide[1]! + 2 * ABOUT_MM, Math.max(top, high) + ABOUT_MM - under1])).translate([wide[0]! - ABOUT_MM, wide[1]! - ABOUT_MM, under1]))), [near, beside] = [whole, left].map((m) => own(m.intersect(about))) as [Manifold, Manifold];
    // Of the part below a raised back, what lies on the rest stays as a pad: under its cut face, a little inside its edge and without thin necks.
    const lower = s.raise && base0 > low ? own(piece.trimByPlane(w.map((v) => -v) as Vec3, -base0)) : null;
    const lies = lower && keep(keep(new engine.CrossSection(faced)).intersect(keep(seen.offset(-s.raise!.inMm, 'Round')))), padAt = lies && (s.raise!.clean ? cleanPad(keep, lies, s.raise!.clean) : keep(keep(lies.offset(-PAD_MM, 'Round')).offset(PAD_MM, 'Round')));
    const pad = padAt && own(lower!.intersect(put(own(own(padAt.extrude(base0 - low + 2 * ABOVE_MM)).translate([0, 0, low - ABOVE_MM])))));
    if (clean && lower) {
      const { backMm2 } = clean, plug = put(clean.plug), column = put(clean.column), gone = pad ? own(lower.subtract(pad)) : lower;
      if (backMm2 < s.leastMm2 || backMm2 < s.leastShare * footMm2) throw new MeshError('too-deep', 'Its back would be too small to stand on.');
      if (own(beside.intersect(column)).decompose().map(own).some((q) => q.volume() > 0.05 && reachOf(q, w) > high + 0.1)) throw new MeshError('too-deep', 'Something of the rest lies over it.');
      const room = put(clean.room), hidden = [...new Set(read(own(beside.intersect(room)), originalId).source)].filter((t) => t >= 0);
      return { plug, room: gone.volume() > 1e-3 ? own(room.add(gone)) : room, lower: [...new Set(read(lower, originalId).source)].filter((t) => t >= 0), below: lower, gone, floor: base0, under: base0, fill: plug, hidden, clean: true, made: { way: w, frame: [u, v, w], seatMm: 0, sits: 0, slope: 1, backMm2, footMm2 } };
    }
    for (const seatMm of s.raise ? [0] : s.seatsMm) for (const { slope, base, walls: sloped } of ways) for (const [leanDeg, edgeMm] of [[s.leanDeg, s.edgeMm], [0, 0]] as const) {
      // Walls that go in higher up have to reach their narrowest place in the seat.
      const floor = seatMm ? Math.min(base0, foot - seatMm) : base0, start = high + ABOVE_MM, most = sloped.length ? base0 - floor : Infinity, edge = Math.min(edgeMm, (start - floor) / 2, most), high1 = Math.min(s.leanMm, start - floor - edge, most - edge), lean = Math.tan((leanDeg * Math.PI) / 180) * high1, at = (by: number): Ring | null => movedIn(engine, base, by);
      const gap = s.gapMm, end = seatMm ? Math.max(s.endGapMm, s.gapMm) : 0, [knee, back, hole, bottom] = [at(lean), at(lean + edge), at(-gap), at(lean + edge - gap)], hip = at(lean - gap);
      if (!knee || !back || !hole || !bottom || !hip) continue;
      const backMm2 = areaOf(back);
      if (backMm2 < s.leastMm2 || backMm2 < s.leastShare * footMm2) { why = 'Its back would be too small to stand on.'; continue; }
      // The hole goes down as steep as the part does, with its room beside that.
      const walls = [...(edge ? [{ ring: hip, at: floor + edge }] : []), ...(lean && high1 < start - floor - edge ? [{ ring: hole, at: floor + edge + high1 }] : [])], up = [...walls, { ring: hole, at: start }], seatRings = [{ ring: bottom, at: floor - end - UNDER_MM }, { ring: bottom, at: floor }], seat = put(loft(engine, own, [...seatRings, ...up])), room = sloped.length ? put(loft(engine, own, [...seatRings, ...walls, ...upTo(start, sloped.map(({ h, wide }) => ({ ring: wide, at: h })), floor + edge + high1)])) : seat;
      // Behind the hole there is enough of the rest left. Where the rest does not reach up to the hole there was nothing before either. A raised
      // back goes no deeper than the part did, and what it cuts of the rest are the undersides of petals, with air behind them.
      const cut = own(near.intersect(own(seat.trimByPlane(w, floor - end)))), behind = own(own(cut.translate(w.map((v) => -s.behindMm * v) as Vec3)).subtract(seat));
      if (!lower && own(behind.subtract(near)).volume() > Math.max(0.05, 0.02 * behind.volume())) { why = 'The rest has no room behind it for a flat back.'; continue; }
      // The plane itself is cut once for all, so it begins a little lower.
      const plug = put(loft(engine, own, [{ ring: back, at: floor - UNDER_MM }, { ring: back, at: floor }, ...(edge ? [{ ring: knee, at: floor + edge }] : []), ...(lean && high1 < start - floor - edge ? [{ ring: base, at: floor + edge + high1 }] : []), ...(sloped.length ? upTo(start, sloped.map(({ h, ring }) => ({ ring, at: h })), floor + edge + high1) : [{ ring: base, at: start }])]));
      // What of the rest stands in front of it would be taken along.
      const column = put(loft(engine, own, [{ ring: base, at: floor }, { ring: base, at: Math.max(top, high) + 1 }]));
      if (own(beside.intersect(column)).decompose().map(own).some((q) => q.volume() > 0.05 && reachOf(q, w) > high + 0.1)) throw new MeshError('too-deep', 'Something of the rest lies over it.');
      const sunk = seatMm ? own(own(plug.trimByPlane(w, floor)).trimByPlane([-w[0], -w[1], -w[2]], -foot)) : null, sits = sunk ? own(sunk.intersect(near)).volume() / sunk.volume() : 0;
      // A raised back has open air under it: there the filling begins where the plane does.
      const from = lower ? floor - UNDER_MM : floor, fill = own(own(plug.trimByPlane(w, from)).intersect(shadow(from)));
      const gone = lower && pad ? own(lower.subtract(pad)) : null;
      const hidden = [...new Set(read(own(beside.intersect(room)), originalId).source)].filter((t) => t >= 0);
      return { plug, room: gone && gone.volume() > 1e-3 ? own(room.add(gone)) : room, ...(lower && { lower: [...new Set(read(lower, originalId).source)].filter((t) => t >= 0) }), ...(lower && { below: lower }), ...(gone && { gone }), floor, under: floor - end, fill: fill.volume() > 1e-3 ? fill : null, hidden, made: { way: w, frame: [u, v, w], seatMm, sits, slope, backMm2, footMm2 } };
    }
    throw new MeshError('too-deep', why);
  } finally {
    flat.forEach((c) => c.delete());
  }
}
/** So far round a small part the rest is looked at, mm. */
const ABOUT_MM = 4;
/** The plug ends this far over the highest place behind the part, and begins this far under its plane, mm. */
const ABOVE_MM = 0.02, UNDER_MM = 0.05;
/** A pad narrower than twice this is none, mm. */
const PAD_MM = 0.4;
/** How far a solid reaches along `w`. */
const reachOf = (m: Manifold, w: Vec3): number => { const { vertProperties: q, numProp } = m.getMesh(); let d = -Infinity; for (let i = 0; i < q.length; i += numProp) d = Math.max(d, q[i]! * w[0] + q[i + 1]! * w[1] + q[i + 2]! * w[2]); return d; };
