/**
 * A connector as its sliders stand, before anything is made (CX-57): the cut face, the connector on it and its hole, as triangles, quick
 * enough to follow a slider. Only the outline of the cut is looked at, so it stops at the edge of the cut; what lies deeper in the parts is
 * measured when the connector is made (`pegParts`), which has the last word.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { centreOf, cosOf, evenSolids, highestLeaning, leaned, meshOf, pinSolids, placeOf, plugIn, plugSolids, withSections, type Keep, type TaperFace, type TaperShape } from './builtIn';
import type { Local } from './cut';
import { withSolids, type Engine } from './engine';
import { acrossOf, axisOf, placeFrom, sideOf, type Tilt } from './jointFace';
import { nextDrill } from './roundPin';
import { drillSolids, halfOutline, halfSolids, postHole, postSolid, turnOf, type PegJoint, type PegSizes, type Post } from './pegs';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/** The face two parts meet in, out of the part that has the connector, and the middle that places are counted from. */
export interface JoinFace extends TaperFace { middle: Vec3 }
interface Placed { /** To the right of the middle and up (`acrossOf`), mm. */ at: [number, number]; /** Leaning, all connectors of the joint alike (`Tilt`); missing: square to the cut. */ tiltDeg?: number; towardDeg?: number }
/** From where it stands on the face to its end, along it. */
export interface Reach { base: Vec3; tip: Vec3 }
const tiltOf = ({ tiltDeg, towardDeg = 0 }: Placed): Tilt | undefined => (tiltDeg ? { deg: tiltDeg, toward: towardDeg } : undefined);
/** Seen along a leaning connector its foot is as wide as upright, so on the face it is wider the way it leans. */
const widened = (tilt: Tilt | undefined) => ([x, y]: readonly [number, number]): [number, number] => { const s = ((tilt?.toward ?? 0) * Math.PI) / 180, e = [Math.cos(s), Math.sin(s)] as const, by = (x * e[0] + y * e[1]) * (1 / cosOf(tilt) - 1); return [x + by * e[0], y + by * e[1]]; };
/** All the numbers of a connector. `lineDeg`: which way two pins stand from each other, from right toward up. */
export type JoinAsk = Placed & (
  | { kind: 'none' }
  | { kind: 'peg'; widthMm: number; lengthMm: number; gapMm: number; turnDeg: number; /** Not square, as in splits from before. */ round?: boolean; /** Half round. */ half?: boolean; /** A loose one, as long into both parts. */ loose?: boolean; /** A round pin in a hole of a drill size, which `widthMm` is: `gapMm` is off the pin, not on to the hole. */ drill?: boolean; /** One that the part turns on. */ pivot?: boolean; /** Where more of them are, in splits that have several in a joint: then none is moved. */ also?: [number, number][] }
  | { kind: 'pin'; widthMm: number; lengthMm: number; gapMm: number; count: 1 | 2; betweenMm: number; lineDeg: number }
  | { kind: 'taper'; shape: TaperShape }
);
/**
 * `got`: the numbers as shown, `stopped`: its place is as near to the one asked for as the edge of the cut allows. `fits`: false where
 * it has no room on this face however small and wherever it is put; it is shown as asked for all the same, and a joint made so gets none.
 */
export interface JoinShown { face: TriMesh; plug: TriMesh | null; hole: TriMesh | null; got: JoinAsk; stopped: boolean; fits: boolean; reach: Reach | null }

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The faces of cuts of a part that lie against another one, or across from it nearer than `nearMm`. */
function meeting({ positions: p, indices: x, source }: Local, other: Local, nearMm: number): TriMesh {
  const cut = (m: Local): Uint32Array => Uint32Array.from(m.indices.filter((_, i) => m.source[Math.floor(i / 3)]! === -1)), tree = new TriTree(other.positions, cut(other)), positions: number[] = [];
  source.forEach((from, t) => {
    if (from !== -1) return;
    const c = [0, 1, 2].map((k) => { const v = x[3 * t + k]!; return [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!] as Vec3; }) as [Vec3, Vec3, Vec3], mid = [0, 1, 2].map((k) => (c[0][k]! + c[1][k]! + c[2][k]!) / 3) as Vec3;
    if ([mid, ...c].every((q) => !(tree.nearest(q[0], q[1], q[2], nearMm, 0.99 * nearMm) < nearMm))) return;
    positions.push(...c[0], ...c[1], ...c[2]);
  });
  return { positions: Float32Array.from(positions), indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) };
}
/**
 * What there is to see where two parts meet: the faces of each, and the face as one outline, for a connector on the first. `way`: out of
 * the first, where a connector is there already; `middle`: that of their joint. No outline where they hardly look one way.
 */
export function joinFace(engine: Engine, on: Local, into: Local, nearMm: number, given: { way?: Vec3; middle?: Vec3 } = {}): { faces: [TriMesh, TriMesh]; face: JoinFace | null } {
  const faces: [TriMesh, TriMesh] = [meeting(on, into, nearMm), meeting(into, on, nearMm)], p = faces[0].positions, tris: { c: [Vec3, Vec3, Vec3]; n: Vec3; area: number }[] = [];
  for (let i = 0; i < p.length; i += 9) {
    const c = [0, 3, 6].map((k) => [p[i + k]!, p[i + k + 1]!, p[i + k + 2]!] as Vec3) as [Vec3, Vec3, Vec3], n = cross(along(c[1], c[0], -1), along(c[2], c[0], -1)), area = Math.hypot(...n) / 2;
    if (area > 0) tris.push({ c, n: unit(n), area });
  }
  const all = tris.reduce((s, t) => s + t.area, 0), sum = tris.reduce<Vec3>((s, t) => along(s, t.n, t.area), [0, 0, 0]);
  if (!all || (!given.way && Math.hypot(...sum) < 0.3 * all)) return { faces, face: null };
  const way = given.way ?? unit(sum), side = sideOf(way), v = cross(way, side), level = tris.filter((t) => dot(t.n, way) > 0.999);
  // The level floor of a cut with slanted walls, else all that looks that way.
  const flat = level.reduce((s, t) => s + t.area, 0) > 0.3 * all ? level : tris.filter((t) => dot(t.n, way) > 0.5), area = flat.reduce((s, t) => s + t.area, 0);
  if (!area) return { faces, face: null };
  const high = flat.reduce((s, t) => s + (t.area * t.c.reduce((h, q) => h + dot(q, way), 0)) / 3, 0) / area, middle = given.middle ?? flat.reduce<Vec3>((s, t) => t.c.reduce((m, q) => along(m, q, t.area / area / 3), s), [0, 0, 0]);
  const at = along(middle, way, high - dot(middle, way)), seen = (q: Vec3): [number, number] => { const d = along(q, at, -1); return [dot(d, side), dot(d, v)]; };
  const outline = withSections((keep) => {
    const list = flat.map((t) => t.c.map(seen)), whole = keep(new engine.CrossSection(list));
    // A hair wider and back closes the seams between the triangles.
    return keep(keep(keep(whole.offset(0.01, 'Miter')).offset(-0.01, 'Miter')).simplify(0.01)).toPolygons() as [number, number][][];
  });
  return { faces, face: outline.length ? { at, way, side, outline, middle } : null };
}

/** The face seen flat: a place on it, and what is drawn there. */
function seenFlat(face: JoinFace) {
  const { right, up } = acrossOf(face.way), v = cross(face.way, face.side), d = along(face.middle, face.at, -1), m = [dot(d, face.side), dot(d, v)] as const;
  const r = [dot(right, face.side), dot(right, v)] as const, u = [dot(up, face.side), dot(up, v)] as const;
  return {
    r, u,
    flat: ([a, b]: readonly [number, number]): [number, number] => [m[0] + a * r[0] + b * u[0], m[1] + a * r[1] + b * u[1]],
    back: ([x, y]: readonly [number, number]): [number, number] => [(x - m[0]) * r[0] + (y - m[1]) * r[1], (x - m[0]) * u[0] + (y - m[1]) * u[1]],
    solid: ([x, y]: readonly [number, number]): Vec3 => along(along(face.at, face.side, x), v, y),
  };
}
type Seen = ReturnType<typeof seenFlat>;
/** Seen from the other side an outline runs the other way round; as the engine wants it. */
const turned = (l: [number, number][]): [number, number][] => (l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]!; return s + a[0] * b[1] - a[1] * b[0]; }, 0) < 0 ? l.reverse() : l);
const round = (c: readonly [number, number], r: number): [number, number][] => Array.from({ length: 24 }, (_, i) => [c[0] + r * Math.cos((i * Math.PI) / 12), c[1] + r * Math.sin((i * Math.PI) / 12)]);
const offLine = (at: readonly [number, number], betweenMm: number, lineDeg: number, s: number): [number, number] => { const t = (lineDeg * Math.PI) / 180; return [at[0] + s * betweenMm * Math.cos(t), at[1] + s * betweenMm * Math.sin(t)]; };
/** Where its foot stands on the face. */
function foot(ask: JoinAsk, all: CrossSection, see: Seen, sizes: PegSizes, engine: Engine, keep: Keep): CrossSection | null {
  if (ask.kind === 'none') return null;
  if (ask.kind === 'taper') {
    const plug = sizes.taper && plugIn(all, ask.shape.coverShare, sizes.taper, keep);
    if (!plug) return null;
    const c = centreOf(plug.toPolygons() as [number, number][][]), to = see.flat(ask.at);
    return keep(plug.translate([to[0] - c[0], to[1] - c[1]]));
  }
  const wide = widened(tiltOf(ask)), rounded = (c: readonly [number, number]): [number, number][] => turned(round([0, 0], ask.widthMm / 2).map(wide).map(([x, y]) => see.flat([c[0] + x, c[1] + y])));
  if (ask.kind === 'pin') return keep(new engine.CrossSection((ask.count === 2 ? [-0.5, 0.5] : [0]).map((s) => rounded(offLine(ask.at, ask.betweenMm, ask.lineDeg, s)))));
  if (ask.round) return keep(new engine.CrossSection([rounded(ask.at)]));
  if (ask.half) {
    // Up on the face may be to the left or to the right of the way along it: the arc is on the side `shaped` has it on.
    const a = (ask.turnDeg * Math.PI) / 180, hand = Math.sign(see.r[0] * see.u[1] - see.r[1] * see.u[0]);
    return keep(new engine.CrossSection([turned(halfOutline(ask.widthMm).map(([x, y]) => wide([x * Math.cos(a) - hand * y * Math.sin(a), x * Math.sin(a) + hand * y * Math.cos(a)])).map(([x, y]) => see.flat([ask.at[0] + x, ask.at[1] + y])))]));
  }
  const h = ask.widthMm / 2, c = h - sizes.edge * ask.widthMm, t = (ask.turnDeg * Math.PI) / 180;
  return keep(new engine.CrossSection([turned(([[h, c], [c, h], [-c, h], [-h, c], [-h, -c], [-c, -h], [c, -h], [h, -c]] as const).map(([x, y]) => wide([x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)])).map(([x, y]) => see.flat([ask.at[0] + x, ask.at[1] + y])))]));
}
const gapOf = (ask: JoinAsk): number => (ask.kind === 'none' ? 0 : ask.kind === 'taper' ? ask.shape.gapMm : ask.gapMm);
/** What stays free round it: the gap, the wider mouth of its hole, and a wall. */
const roomOf = (ask: JoinAsk, s: PegSizes): number => ask.kind === 'peg' && ask.drill && s.loose?.round ? ask.pivot ? s.loose.round.pivot.wallMm : s.loose.wallMm + (nextDrill(ask.widthMm, s.loose.round) - ask.widthMm) / 2 : gapOf(ask) + (ask.kind === 'taper' ? (s.taper?.wallMm ?? s.wallMm) - 0.05 : s.mouthMm + (ask.kind === 'pin' ? (s.pin?.wallMm ?? s.wallMm) : s.wallMm));

/** Whether it lies in the outline with this much room round it. Round pins are simply drawn wider by it. */
function free(ask: JoinAsk, room: number, all: CrossSection, see: Seen, sizes: PegSizes, engine: Engine, keep: Keep): boolean {
  const plain = ask.kind === 'pin' && !ask.tiltDeg, f = foot(plain ? { ...ask, widthMm: ask.widthMm + 2 * room } : ask, all, see, sizes, engine, keep);
  return !!f && keep((plain ? f : keep(f.offset(room, 'Round'))).subtract(all)).area() < 0.02;
}

/**
 * The numbers as near to those asked for as the outline of the cut allows: first narrower, then nearer to the middle. `known`: numbers it
 * was made with already; they fit, also where the cut is a little too small for the full room round it.
 */
function within(ask: JoinAsk, known: JoinAsk | null, all: CrossSection, see: Seen, sizes: PegSizes, engine: Engine, keep: Keep): { got: JoinAsk; stopped: boolean; fits: boolean } {
  if (ask.kind === 'none') return { got: ask, stopped: false, fits: true };
  const lies = (q: JoinAsk, room: number): boolean => free(q, room, all, see, sizes, engine, keep);
  let less = 0;
  if (known && known.kind === ask.kind) while (less < 1 && !lies(known, (1 - less) * roomOf(known, sizes))) less += 0.25;
  const fits = (q: JoinAsk): boolean => lies(q, (1 - less) * roomOf(q, sizes)), homes: [number, number][] = [...(known ? [known.at] : []), [0, 0]];
  const smaller = function* (): Generator<JoinAsk> {
    yield ask;
    if (ask.kind === 'taper') for (let s = ask.shape.coverShare - 0.02; s > 0.05; s -= 0.02) yield { ...ask, shape: { ...ask.shape, coverShare: s } };
    if (ask.kind === 'peg' && ask.drill && sizes.loose?.round) for (const w of [...sizes.loose.round.drillsMm].reverse()) { if (w < ask.widthMm - 1e-6) yield { ...ask, widthMm: w }; }
    else if (ask.kind === 'peg') for (let w = ask.widthMm - 0.5; w >= 1; w -= 0.5) yield { ...ask, widthMm: w };
    if (ask.kind === 'pin') {
      if (ask.count === 2) for (let d = ask.betweenMm - 0.5; d > ask.widthMm + 1; d -= 0.5) yield { ...ask, betweenMm: d };
      for (let w = ask.widthMm - 0.5; w >= 1; w -= 0.5) yield { ...ask, widthMm: w, betweenMm: Math.min(ask.betweenMm, 3 * w) };
    }
  };
  for (const q of smaller()) {
    if (fits(q)) return { got: q, stopped: false, fits: true };
    const home = homes.find((at) => fits({ ...q, at }));
    if (!home) continue;
    let lo = 0, hi = 1;
    const at = (t: number): [number, number] => [home[0] + t * (q.at[0] - home[0]), home[1] + t * (q.at[1] - home[1])];
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (fits({ ...q, at: at(mid) })) lo = mid; else hi = mid; }
    return { got: { ...q, at: at(lo) }, stopped: true, fits: true };
  }
  return { got: ask, stopped: false, fits: false };
}

/** A taper no higher than its walls let it be before they meet. */
function noSharper(made: ReturnType<typeof within>, face: JoinFace, apartMm: number, all: CrossSection, see: Seen, sizes: PegSizes, engine: Engine, keep: Keep): ReturnType<typeof within> {
  const { got } = made, f = got.kind === 'taper' && sizes.taper && foot(got, all, see, sizes, engine, keep);
  if (got.kind !== 'taper' || !f) return made;
  const { shape } = got, most = highestLeaning(f, face, shape.taperDeg, apartMm, tiltOf(got), sizes.taper!, keep), heightMm = Math.min(shape.heightMm, most);
  // Too low for a taper: seen as asked for all the same, as what has no room is.
  return heightMm < Math.min(shape.heightMm, sizes.taper!.leastHighMm) ? { ...made, fits: false } : { ...made, got: { ...got, shape: { ...shape, heightMm } } };
}

/** The connector with these numbers, for the view. `apartMm`: how far the two faces lie apart. */
export function joinShow(engine: Engine, face: JoinFace, ask: JoinAsk, given: PegSizes, apartMm: number, known: JoinAsk | null = null): JoinShown {
  return withSolids((own) => withSections((keep) => {
    const see = seenFlat(face), all = keep(new engine.CrossSection(face.outline)), { got, stopped, fits } = noSharper(within(ask, known, all, see, given, engine, keep), face, apartMm, all, see, given, engine, keep), back = placeOf(face), sizes = { ...given, gapMm: gapOf(got), endGapMm: Math.max(given.endGapMm, gapOf(got)) };
    const cut = (s: Manifold): TriMesh => meshOf(own(s.trimByPlane(face.way, dot(face.at, face.way) + apartMm))), shown = (plug: TriMesh | null, hole: TriMesh | null): JoinShown => ({ face: meshOf(own(own(all.extrude(0.02)).transform(back))), plug, hole, got, stopped, fits, reach: got.kind === 'none' ? null : reachFrom(see.solid(see.flat(got.kind === 'pin' && got.count === 2 ? offLine(got.at, got.betweenMm, got.lineDeg, -0.5) : got.at)), face.way, got, apartMm) });
    const tilt = tiltOf(got), far = apartMm / cosOf(tilt);
    if (got.kind === 'taper') {
      const f = foot(got, all, see, sizes, engine, keep);
      if (f && tilt) { const s = plugSolids(engine, own, f, face, got.shape, apartMm, given.endGapMm, given.taper!, tilt, true, keep); return shown(meshOf(s.add), cut(s.hole)); }
      const s = f && evenSolids(engine, own, f, got.shape, apartMm, given.endGapMm, given.taper!, keep);
      return s ? shown(meshOf(own(s.add.transform(back))), cut(own(s.hole.transform(back)))) : shown(null, null);
    }
    if (got.kind === 'pin' && sizes.pin) {
      const made = (got.count === 2 ? [-0.5, 0.5] : [0]).map((s) => {
        const at = see.solid(see.flat(offLine(got.at, got.betweenMm, got.lineDeg, s))), { add, hole } = pinSolids(engine, own, { on: 0, into: 1, at, way: face.way, widthMm: got.widthMm, lengthMm: got.lengthMm, apartMm: far }, sizes.pin!, sizes);
        return { add: leaned(own, add, at, face.way, tilt), hole: leaned(own, hole, at, face.way, tilt) };
      });
      return shown(meshOf(own(engine.Manifold.union(made.map((m) => m.add)))), cut(own(engine.Manifold.union(made.map((m) => m.hole)))));
    }
    if (got.kind === 'peg') {
      const { right, up } = acrossOf(face.way), t = (got.turnDeg * Math.PI) / 180, side = along(along([0, 0, 0], right, Math.cos(t)), up, Math.sin(t));
      const many = (one: (at: Vec3) => { add: Manifold; hole: Manifold }): JoinShown => {
        const list = [got.at, ...(got.also ?? [])].map((q) => see.solid(see.flat(q))).map((at) => { const { add, hole } = one(at); return { add: leaned(own, add, at, face.way, tilt), hole: leaned(own, hole, at, face.way, tilt) }; }), hole = own(engine.Manifold.union(list.map((s) => s.hole)));
        return shown(meshOf(own(engine.Manifold.union(list.map((s) => s.add)))), got.loose ? meshOf(hole) : cut(hole));
      };
      const p: Omit<Post, 'at'> = { on: 0, into: 1, way: face.way, side, widthMm: got.widthMm, lengthMm: got.lengthMm, apartMm: far, pointed: true };
      if (got.drill && sizes.loose?.round) return many((at) => drillSolids(engine, own, { at: along(at, face.way, far / 2), way: face.way, side, widthMm: got.widthMm, lengthMm: 2 * got.lengthMm + far, roomMm: got.gapMm, ...(far && { apartMm: far }) }, sizes));
      if (got.round) {
        const pin = { ...sizes.pin!, tipMm: 0.1 * got.widthMm, rootMm: got.loose ? got.lengthMm : sizes.pin!.rootMm };
        return many((at) => pinSolids(engine, own, { ...p, at }, pin, sizes));
      }
      if (got.half) return many((at) => halfSolids(engine, own, { at: along(at, face.way, far / 2), way: face.way, side, widthMm: got.widthMm, lengthMm: 2 * got.lengthMm + far, ...(far && { apartMm: far }) }, sizes));
      return many((at) => ({ add: own(postSolid(engine, { ...p, at }, got.loose ? got.lengthMm : (sizes.post?.rootMm ?? 0), sizes.edge)), hole: own(postHole(engine, { ...p, at }, sizes)) }));
    }
    return shown(null, null);
  }));
}

/** About what a connector gets by itself on a cut that is not made yet, for the sliders to start from. Worked out exactly with the cut. */
export function joinStart(engine: Engine, face: JoinFace, kind: 'peg' | 'pin' | 'taper' | 'dowel' | 'none', sizes: PegSizes): JoinAsk {
  return withSections((keep): JoinAsk => {
    const see = seenFlat(face), all = keep(new engine.CrossSection(face.outline)), at: [number, number] = [0, 0], points = face.outline.flat().map(see.back), wide = (deg: number): number => { const t = (deg * Math.PI) / 180, on = points.map(([x, y]) => x * Math.cos(t) + y * Math.sin(t)); return Math.max(...on) - Math.min(...on); };
    const fit = (ask: JoinAsk): JoinAsk => within(ask, null, all, see, sizes, engine, keep).got, degs = Array.from({ length: 18 }, (_, i) => -90 + 10 * i), long = degs.reduce((m, d) => (wide(d) > wide(m) + 1e-6 ? d : m));
    if (kind === 'taper' && sizes.taper) {
      const { heightMm, taperDeg, coverShare } = sizes.taper, plug = plugIn(all, coverShare, sizes.taper, keep);
      return { kind, shape: { heightMm, taperDeg, coverShare, gapMm: sizes.gapMm }, at: plug ? see.back(centreOf(plug.toPolygons() as [number, number][][])) : at };
    }
    if (kind === 'pin' && sizes.pin) {
      const { widthsMm, longMm, apart } = sizes.pin, lineDeg = long, one = (widthMm: number): JoinAsk => ({ kind, widthMm, lengthMm: Math.min(widthMm, longMm[0]!), gapMm: sizes.gapMm, count: 1, betweenMm: 0, lineDeg, at });
      // Half way across the cut too: through a ring it lies in two pieces, and `at` is in one of them.
      const mean = (k: 0 | 1): number => (Math.min(...points.map((p) => p[k])) + Math.max(...points.map((p) => p[k]))) / 2, homes: [number, number][] = [at, [mean(0), mean(1)]];
      for (const w of widthsMm) for (const betweenMm of Array.from({ length: 60 }, (_, i) => ((60 - i) / 60) * wide(long)).filter((d) => d >= apart * w)) for (const home of homes) {
        const ask: JoinAsk = { ...(one(w) as JoinAsk & { kind: 'pin' }), count: 2, betweenMm, at: home };
        if (free(ask, roomOf(ask, sizes), all, see, sizes, engine, keep)) return ask;
      }
      return fit(one(widthsMm[0]!));
    }
    if (kind === 'dowel' && sizes.loose?.round) {
      const R = sizes.loose.round, got = fit({ kind: 'peg', round: true, loose: true, drill: true, widthMm: R.ownMm[0]!, lengthMm: R.leastDeepMm, gapMm: R.fit.roomMm, turnDeg: 0, at });
      return got.kind === 'peg' ? { ...got, lengthMm: Math.min(R.mostDeepMm, R.deep[0]! * got.widthMm) } : got;
    }
    if (kind === 'peg' && sizes.plain) {
      const widthMm = Math.max(sizes.big?.leastMm ?? 3, Math.min(sizes.plain.mostMm, Math.floor(2 * sizes.plain.share * Math.min(...degs.map(wide))) / 2)), turn = long - 90 * Math.round(long / 90), got = fit({ kind, widthMm, lengthMm: widthMm, gapMm: sizes.gapMm, turnDeg: turn, at });
      return got.kind === 'peg' ? { ...got, lengthMm: Math.min(got.widthMm, sizes.plain.mostDeepMm) } : got;
    }
    return { kind: 'none', at };
  });
}

/** `outline` with the middle that places are counted from: that of a cut that is not made yet, as `joinFace` has it for one that is. */
export function withMiddle(face: TaperFace): JoinFace {
  const [x, y] = centreOf(face.outline), v = cross(face.way, face.side);
  return { ...face, middle: along(along(face.at, face.side, x), v, y) };
}
/** How far the face reaches from its middle, to the left and right, and down and up. */
export function reachOf(face: JoinFace): [[number, number], [number, number]] {
  const see = seenFlat(face), on = face.outline.flat().map(see.back), ends = (k: 0 | 1): [number, number] => [Math.min(...on.map((p) => p[k])), Math.max(...on.map((p) => p[k]))];
  return [ends(0), ends(1)];
}
/** A joint as it was made, in the numbers of its sliders. `on`: the part with the connector, `into`: the one with the hole. `way`: out of the first. */
export interface JoinMade { on: number; into: number; way?: Vec3; apartMm: number; ask: JoinAsk; reach?: Reach; /** Where it leans: the way the second part goes off the first, along the connector. */ axis?: Vec3 }
/** The axis of a connector, from its foot at `at` to its end. */
function reachFrom(at: Vec3, way: Vec3, ask: Exclude<JoinAsk, { kind: 'none' }>, apartMm: number): Reach {
  const tilt = tiltOf(ask), long = apartMm / cosOf(tilt) + (ask.kind === 'taper' ? ask.shape.heightMm : ask.lengthMm);
  return { base: at, tip: along(at, axisOf({ way, tilt }), long) };
}
export function joinMade(joint: PegJoint, given: Pick<PegSizes, 'gapMm'>): JoinMade {
  const m = straightMade(joint, given), { tilt, square, place, centre } = joint;
  if (m.ask.kind === 'none' || !m.way) return m;
  // A loose peg that leans is turned as a whole: its numbers are those from before that.
  const way = tilt && square && m.ask.kind === 'peg' && m.ask.loose ? square : m.way, ask = { ...m.ask, ...(tilt && place && { at: place.at, ...(place.turnDeg !== undefined && { turnDeg: place.turnDeg }) }), ...(tilt && { tiltDeg: tilt.deg, towardDeg: tilt.toward }) };
  const { right, up } = acrossOf(way), at = along(along(centre, right, ask.at[0]), up, ask.at[1]), on = joint.posts?.[0]?.at ?? joint.pins?.[0]?.at ?? joint.taper?.face.at ?? joint.pegs[0]?.at ?? at;
  return { ...m, way, ask, reach: reachFrom(joint.pins?.[1] ? on : along(at, way, dot(along(on, at, -1), way)), way, ask, m.apartMm), ...(tilt && { axis: axisOf({ way, tilt }) }) };
}
/**
 * Whether a connector of a part that is printed with `down` below hangs over by more than `overhangDeg` from upright when it leans, and
 * did not without. `side`: along a flat side of a square one.
 */
export function slantHangs(joint: PegJoint, down: (part: number) => Vec3, overhangDeg: number): boolean {
  const c = joint.posts?.[0] ?? joint.pins?.[0] ?? joint.taper;
  if (!joint.tilt || !c) return false;
  const d = down(c.on), over = (axis: Vec3): number => {
    const flat = along(d, axis, -dot(d, axis)), s = Math.hypot(...flat);
    const square = joint.posts?.[0]?.side;
    if (!square || s < 1e-6) return s;
    const u = unit(along(square, axis, -dot(square, axis))), v = cross(axis, u), n = (q: Vec3): number => Math.abs(dot(q, d));
    return Math.max(n(u), n(v));
  }, most = Math.sin((overhangDeg * Math.PI) / 180);
  return over(axisOf(c)) > most + 1e-6 && over(c.way) <= most + 1e-6;
}
function straightMade({ parts: [a, b], centre, pegs, posts, pins, taper, gapMm }: PegJoint, given: Pick<PegSizes, 'gapMm'>): JoinMade {
  const also = (list: readonly { at: Vec3; way: Vec3 }[]) => (list.length > 1 ? { also: list.slice(1).map((p) => placeFrom(centre, p.at, p.way)) } : {});
  const gap = gapMm ?? given.gapMm, post = posts?.[0], peg = pegs[0], pin = pins?.[0], second = pins?.[1];
  if (post) return { on: post.on, into: post.into, way: post.way, apartMm: post.apartMm, ask: { kind: 'peg', widthMm: post.widthMm, lengthMm: post.lengthMm, gapMm: gap, turnDeg: turnOf(post.side, post.way), at: placeFrom(centre, post.at, post.way), ...also(posts!) } };
  if (peg) return { on: a, into: b, way: peg.way, apartMm: peg.apartMm ?? 0, ask: { kind: 'peg', loose: true, ...(peg.shape === 'half' ? { half: true } : peg.shape && peg.shape !== 'square' && { round: true }), ...(peg.drill && { drill: true }), ...(peg.pivot && { pivot: true }), widthMm: peg.widthMm, lengthMm: (peg.lengthMm - (peg.apartMm ?? 0)) / 2, gapMm: peg.roomMm ?? gap, turnDeg: turnOf(peg.side, peg.way), at: placeFrom(centre, peg.at, peg.way), ...also(pegs) } };
  if (pin) {
    const p = placeFrom(centre, pin.at, pin.way), q = second ? placeFrom(centre, second.at, pin.way) : p, d: [number, number] = [q[0] - p[0], q[1] - p[1]];
    return { on: pin.on, into: pin.into, way: pin.way, apartMm: pin.apartMm, ask: { kind: 'pin', widthMm: pin.widthMm, lengthMm: pin.lengthMm, gapMm: gap, count: second ? 2 : 1, betweenMm: Math.hypot(...d), lineDeg: (Math.atan2(d[1], d[0]) * 180) / Math.PI, at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] } };
  }
  if (taper) return { on: taper.on, into: taper.into, way: taper.way, apartMm: taper.apartMm, ask: { kind: 'taper', shape: taper.shape, at: taper.place ?? [0, 0] } };
  return { on: a, into: b, apartMm: 0, ask: { kind: 'none', at: [0, 0] } };
}
