/**
 * A small part with a flat back (cleanup 19; owner, 2026-12-27: "the square peg should not have been under the flowers, the flowers should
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
import type { Engine } from './engine';
import { alongLine, evenly, onward } from './inlay';
import { MeshError, type Vec3 } from './types';

export interface FlatBackSizes {
  /** How far the back lies below the lowest edge of the part, mm: the first that the rest has room for. 0: no seat, flat on flat. */
  seatsMm: readonly number[];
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
  /** Material that stays behind the seat, mm. */
  behindMm: number;
  /** The least back that is worth it: so large, mm2, and such a share of what the part covers. */
  leastMm2: number;
  leastShare: number;
}
/** What counts as a small part. All of it has to be so. */
export interface SmallSizes {
  /** What it covers, seen along the way it comes off, at most, mm2, and how high it stands, mm. */
  mostFootMm2: number;
  mostHighMm: number;
  /** It is at most this many times as high as what it covers is wide: an arm is not, however thin. */
  mostSlender: number;
  /** Its share of the volume of the model, at most. */
  mostShare: number;
}
export interface PartSize { footMm2: number; highMm: number; share: number }
export const isSmall = ({ footMm2, highMm, share }: PartSize, s: SmallSizes): boolean =>
  footMm2 > 0 && footMm2 <= s.mostFootMm2 && highMm <= s.mostHighMm && highMm <= s.mostSlender * Math.sqrt(footMm2) && share <= s.mostShare;

/** What was made: the way the part comes off, how deep its seat is (0: none), and how large its back is and what the part covers. */
export interface FlatBack { way: Vec3; /** Two ways across it, and it. */ frame: [Vec3, Vec3, Vec3]; seatMm: number; /** The share of its back that sits in the rest so deep; the rest of it hangs over a dip. */ sits: number; backMm2: number; footMm2: number }
/** What is added to the cutter, for the part and for the rest with its room; and the height along `way` under which nothing is the part's. */
export interface FlatShaft { plug: Manifold; room: Manifold; floor: number; /** The same for the hole in the rest. */ under: number; /** What the hollows under it are filled with. */ fill: Manifold | null; /** Triangles of the model on what of the rest is cut away for it: hidden behind it. */ hidden: number[]; made: FlatBack }

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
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
/**
 * A closed line `by` further in (less than 0: out), with a point for each of its points: the nearest there, one after the other round it, so
 * that a wall can be drawn between the two. Null where it would fall into pieces or vanish.
 */
export function movedIn(engine: Engine, ring: Ring, by: number): Ring | null {
  if (!by) return ring;
  const from = new engine.CrossSection([ring]), to = from.offset(-by, 'Round');
  try {
    const line = to.toPolygons() as Ring[];
    if (line.length !== 1 || areaOf(line[0]!) <= 0) return null;
    const [l] = line as [Ring], n = l.length, spots = onward(ring.map((q) => alongLine(l, q)), n), least = (LEAST_STEP * n) / ring.length, end = spots[0]! + n;
    for (let i = 1; i < spots.length; i++) spots[i] = Math.max(spots[i]!, spots[i - 1]! + least);
    // Pushed on past the place it began at: all go back a little, the last ones first.
    for (let i = spots.length - 1, most = end - least; i > 0 && spots[i]! > most; i--, most -= least) spots[i] = most;
    return spots.map((s) => { const i = Math.floor(s), f = s - i, a = l[((i % n) + n) % n]!, b = l[(((i + 1) % n) + n) % n]!; return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]; });
  } finally {
    from.delete();
    to.delete();
  }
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
 * The seat for what the cutter takes off a body. `small`: refused when what comes off is no small part. Throws where there is no such back;
 * then the part is to be cut another way.
 */
export function flatShaft(engine: Engine, own: Own, whole: Manifold, cutter: Manifold, originalId: number, s: FlatBackSizes, small: SmallSizes): FlatShaft {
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
    const w = unit(sum), u = unit(cross(Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], w)), v = cross(w, u), on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
    const cover: Ring[] = [];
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
      if (from >= 0 && area) cover.push(area > 0 ? q : q.reverse());
    });
    const seen = keep(new engine.CrossSection(cover)), footMm2 = seen.area();
    if (!isSmall({ footMm2, highMm: top - low, share: piece.volume() / whole.volume() }, small)) throw new MeshError('bad-pick', 'This is no small part.');
    // What it covers, a little inside the edge, with round corners: the hole, with its room, stays behind the part as well.
    const inside = keep(keep(seen.offset(-s.rimMm - s.roundMm, 'Round')).offset(s.roundMm, 'Round')), rings = inside.toPolygons().map((r) => r as Ring).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a))), outline = rings[0];
    // A ring goes round something of the rest.
    if (rings.some((r) => areaOf(r) < -RING_SHARE * footMm2)) throw new MeshError('bad-pick', 'It goes round something of the rest.');
    if (!outline || outline.length < 3) throw new MeshError('bad-pick', 'Its back would be too narrow.');
    const long = outline.reduce((s, a, i) => { const b = outline[(i + 1) % outline.length]!; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0), base = evenly(outline, Math.max(12, Math.round(long / STEP_MM))), turned = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0], put = (m: Manifold): Manifold => own(m.transform(turned));
    // All of the plug is taken off the rest, so what is filled may lie over what the part has there already.
    // All that lies under the part, as high as it is filled: layer by layer what of the part is over it, for petals that lie over each other.
    const level = own(piece.transform([u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, 0, 0, 0, 1])), under = Array.from({ length: Math.ceil(s.fillMm / LAYER_MM) }, (_, i) => low + (i + 1) * LAYER_MM).flatMap((h) => {
      const over = own(level.trimByPlane([0, 0, 1], h));
      return over.volume() > 0 ? [{ h, seen: keep(keep(over.project()).offset(-0.02, 'Round')) }] : [];
    });
    const shadow = (floor: number): Manifold => put(own(engine.Manifold.union(under.map(({ h, seen }) => own(own(seen.extrude(h - floor)).translate([0, 0, floor]))))));
    let why = 'The rest has no room behind it for a flat back.';
    for (const seatMm of s.seatsMm) for (const [leanDeg, edgeMm] of [[s.leanDeg, s.edgeMm], [0, 0]] as const) {
      const floor = low - seatMm, start = high + ABOVE_MM, edge = Math.min(edgeMm, (start - floor) / 2), high1 = Math.min(s.leanMm, start - floor - edge), lean = Math.tan((leanDeg * Math.PI) / 180) * high1, at = (by: number): Ring | null => movedIn(engine, base, by);
      const gap = s.gapMm, end = seatMm ? Math.max(s.endGapMm, s.gapMm) : 0, [knee, back, hole, bottom] = [at(lean), at(lean + edge), at(-gap), at(lean + edge - gap)], hip = at(lean - gap);
      if (!knee || !back || !hole || !bottom || !hip) continue;
      const backMm2 = areaOf(back);
      if (backMm2 < s.leastMm2 || backMm2 < s.leastShare * footMm2) { why = 'Its back would be too small to stand on.'; continue; }
      // The plane itself is cut once for all, so it begins a little lower.
      const plug = put(loft(engine, own, [{ ring: back, at: floor - UNDER_MM }, { ring: back, at: floor }, ...(edge ? [{ ring: knee, at: floor + edge }] : []), ...(lean && high1 < start - floor - edge ? [{ ring: base, at: floor + edge + high1 }] : []), { ring: base, at: start }]));
      // What of the rest stands in front of it would be taken along.
      const column = put(loft(engine, own, [{ ring: base, at: floor }, { ring: base, at: Math.max(top, high) + 1 }]));
      if (own(left.intersect(column)).decompose().map(own).some((q) => q.volume() > 0.05 && reachOf(q, w) > high + 0.1)) throw new MeshError('too-deep', 'Something of the rest lies over it.');
      // The hole goes down as steep as the part does, with its room beside that.
      const walls = [...(edge ? [{ ring: hip, at: floor + edge }] : []), ...(lean && high1 < start - floor - edge ? [{ ring: hole, at: floor + edge + high1 }] : []), { ring: hole, at: start }], room = put(loft(engine, own, [{ ring: bottom, at: floor - end - UNDER_MM }, { ring: bottom, at: floor }, ...walls]));
      // Behind the hole there is enough of the rest left. Where the rest does not reach up to the hole there was nothing before either.
      const cut = own(whole.intersect(own(room.trimByPlane(w, floor - end)))), behind = own(own(cut.translate(w.map((v) => -s.behindMm * v) as Vec3)).subtract(room));
      if (own(behind.subtract(whole)).volume() > Math.max(0.05, 0.02 * behind.volume())) { why = 'The rest has no room behind it for a flat back.'; continue; }
      const sunk = seatMm ? own(own(plug.trimByPlane(w, floor)).trimByPlane([-w[0], -w[1], -w[2]], -low)) : null, sits = sunk ? own(sunk.intersect(whole)).volume() / sunk.volume() : 0;
      const clean = own(plug.trimByPlane(w, floor)), fill = own(clean.intersect(shadow(floor)));
      const hidden = [...new Set(read(own(left.intersect(room)), originalId).source)].filter((t) => t >= 0);
      return { plug, room, floor, under: floor - end, fill: fill.volume() > 1e-3 ? fill : null, hidden, made: { way: w, frame: [u, v, w], seatMm, sits, backMm2, footMm2 } };
    }
    throw new MeshError('too-deep', why);
  } finally {
    flat.forEach((c) => c.delete());
  }
}
/** The plug ends this far over the highest place behind the part, and begins this far under its plane, mm. */
const ABOVE_MM = 0.02, UNDER_MM = 0.05;
/** How far a solid reaches along `w`. */
const reachOf = (m: Manifold, w: Vec3): number => { const { vertProperties: q, numProp } = m.getMesh(); let d = -Infinity; for (let i = 0; i < q.length; i += numProp) d = Math.max(d, q[i]! * w[0] + q[i + 1]! * w[1] + q[i + 2]! * w[2]); return d; };
