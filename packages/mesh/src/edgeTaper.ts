/**
 * A joint that tapers in from the seam and then is flat (W-75; owner, 2026-12-28: "It should be taper in starting from the edge to make sure
 * no edge is uneven, then go flat"). Along any closed line on the skin: a drawn one, or the outline of a straight cut. The wall begins at
 * the line itself all the way round, goes in no further than a small share of the width, and ends in one flat face, on which the part can
 * lie on the plate. The outline of the cut itself centres the two and keeps them from turning, so it needs no peg.
 *
 * It is the cut of `cutAlongLoop` with other numbers: a floor further behind the line, a wall that leaves more of it flat, and the room on
 * the taper, with the flat faces nearly on each other. `on` says which of the two has the raised side: the part that comes off, or the body,
 * for which the same cut is made the other way round.
 */
import { cutAlongLoop, roomIn, type CurveCut, type CurveCutSizes, type GrooveSizes } from './curveCut';
import type { Engine } from './engine';
import { frameOf } from './pull';
import { isFatal, withSolids } from './engine';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

/** What a person can set. */
export interface EdgeTaperShape {
  /** The flat face lies this far behind the lowest place of the line, mm. */
  deepMm: number;
  /** The wall leans this far from upright at most, degrees. */
  leanDeg: number;
  /** Room beside the wall, square to it, mm. */
  gapMm: number;
}
export interface EdgeTaperSizes extends CurveCutSizes {
  /** Where the face has no room so deep, these shares of it are tried. */
  less: readonly number[];
  /** Never less deep than this, mm. */
  leastDeepMm: number;
  /**
   * So much of the hollow side stays behind the flat face at least, mm, measured on the finished part: the room in the joint is taken away after the
   * division was checked, and went through the outside of a figure that was thin there (2027-01-01). Missing, in cuts from before: not measured.
   */
  wallMm?: number;
  /** Saved cuts with a wall but no version used point samples. */
  wallCheck?: 2;
  /** No more of the taper itself than this, mm2, may be seen from outside beside the seam; where it would be, its wall leans in further. Missing, in cuts from before and in those of a planned figure: not looked at. */
  openMm2?: number;
  /**
   * Where something hangs over the line, a chin or hair over a collar, a cut straight up from the line goes through it, and the part "does not come
   * free" (owner, 2026-12-31: a neck had "no room" for a taper). Then the cut goes outward through the groove the line lies in. Missing, in cuts from
   * before: such a line has no taper.
   */
  around?: GrooveSizes;
}
export interface TaperCut extends CurveCut { /** How deep it is, where that is less than was asked for. */ deepMm: number }

/**
 * The taper and its flat face about as `cutTaper` will make them, at once: from the line inward, each point square to the line as seen
 * along the way. Where the line turns in sharply the wall of the cut is more even. Its flat face, and the whole of it as a surface.
 */
export function taperShown(line: readonly Vec3[], way: Vec3, on: 'part' | 'body', { deepMm, leanDeg }: EdgeTaperShape, { mostIn }: Pick<EdgeTaperSizes, 'mostIn'>): { floor: Vec3[]; point: Vec3; normal: Vec3; positions: Float32Array; indices: Uint32Array; /** Of the flat face, mm2, and the room the raised side takes, mm3, about. */ flatMm2: number; mm3: number } {
  const l = Math.hypot(...way) || 1, up = way.map((v) => ((on === 'part' ? 1 : -1) * v) / l) as Vec3, dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const w = cross(up, Math.abs(up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]), wide = Math.hypot(...w), u = w.map((v) => v / wide) as Vec3, v = cross(up, u), n = line.length;
  const flat = line.map((q): [number, number] => [dot(q, u), dot(q, v)]), high = line.map((q) => dot(q, up)), floorAt = Math.min(...high) - deepMm, most = mostIn * roomIn(flat), lean = Math.tan((leanDeg * Math.PI) / 180);
  const area = flat.reduce((s, q, i) => { const r = flat[(i + 1) % n]!; return s + (q[0] * r[1] - q[1] * r[0]) / 2; }, 0), side = Math.sign(area) || 1, near = Math.max(1, Math.round(n / 60));
  const floor = flat.map((q, i): Vec3 => {
    const a = flat[(i - near + n) % n]!, b = flat[(i + near) % n]!, t = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, by = (side * Math.min(most, lean * (high[i]! - floorAt))) / t, x = q[0] - by * (b[1] - a[1]), y = q[1] + by * (b[0] - a[0]);
    return [0, 1, 2].map((k) => x * u[k]! + y * v[k]! + floorAt * up[k]!) as Vec3;
  }), point = [0, 1, 2].map((k) => floor.reduce((s, q) => s + q[k]! / n, 0)) as Vec3;
  const inner = Math.abs(floor.reduce((s, q, i) => { const r = floor[(i + 1) % n]!; return s + (dot(q, u) * dot(r, v) - dot(q, v) * dot(r, u)) / 2; }, 0)), outer = Math.abs(area), deep = high.reduce((s, h) => s + h / n, 0) - floorAt;
  const positions = Float32Array.from([...line, ...floor, point].flat()), indices = Uint32Array.from({ length: n }, (_, i) => i).reduce<number[]>((all, i) => { const j = (i + 1) % n; all.push(i, n + i, n + j, i, n + j, j, n + i, 2 * n, n + j); return all; }, []);
  return { floor, point, normal: up, flatMm2: inner, mm3: ((outer + inner + Math.sqrt(outer * inner)) / 3) * deep, positions, indices: Uint32Array.from(side > 0 ? indices : indices.map((_, i) => indices[i - (i % 3) + (2 - (i % 3))]!)) };
}

/** Only for replay of steps saved with the original wall check. */
const WALL_STEP_MM = 0.5, WALL_STEPS = 4000, SPOT_MM2 = 0.3, THROUGH_MM = 0.05, EDGE_MM = 1.5, RIM_MM = 0.3;
/**
 * How much of the hollow side is left behind the flat face of a cut, mm, where that is thinnest; 0 where the joint goes through it, and no more than `enough`
 * is looked for. Square to the flat face: beside it the wall always runs out to nothing at the seam, as a taper does. Where the skin leans in under the edge of
 * the flat face, it runs out a little further in: that is an edge and no thin wall while it is no wider than `EDGE_MM`, which Check before printing
 * takes for an edge as well, nor than half the way to the middle of a small face. (The elbow of a figure had 0.1 mm there on 2 of its 190 mm2, and was refused for it at first.)
 */
function sampledWallBehind({ parts: [raised, hollow], plane: { normal, point }, floorGapMm }: CurveCut, enough: number): number {
  const { positions: p, indices: x, source } = raised.mesh, tree = new TriTree(hollow.mesh.positions, hollow.mesh.indices), down = normal.map((v) => -v) as Vec3, above = floorGapMm + 0.01, reach = above + floorGapMm + enough;
  const corner = (t: number, k: number): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }, high = (q: Vec3): number => q.reduce((s, v, i) => s + (v - point[i]!) * normal[i]!, 0);
  const floor = Array.from(source, (s, t) => (s < 0 && [0, 1, 2].every((k) => Math.abs(high(corner(t, k))) < 1e-3) ? t : -1)).filter((t) => t >= 0).map((t) => {
    const a = corner(t, 0), u = corner(t, 1).map((v, i) => v - a[i]!) as Vec3, w = corner(t, 2).map((v, i) => v - a[i]!) as Vec3;
    return { a, u, w, mm2: Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2 };
  }), all = floor.reduce((s, f) => s + f.mm2, 0), each = Math.max(WALL_STEP_MM ** 2, all / WALL_STEPS), found: { mm: number; mm2: number; in: number }[] = [];
  // The edge of the flat face: the sides that only one of its triangles has.
  const sides = new Map<string, [Vec3, Vec3]>(), named = (q: Vec3): string => q.map((v) => Math.round(v * 1e4)).join();
  for (const { a, u, w } of floor) {
    const c = [a, a.map((v, i) => v + u[i]!) as Vec3, a.map((v, i) => v + w[i]!) as Vec3];
    for (let i = 0; i < 3; i++) { const [q, o] = [c[i]!, c[(i + 1) % 3]!], back = `${named(o)}|${named(q)}`; if (!sides.delete(back)) sides.set(`${named(q)}|${named(o)}`, [q, o]); }
  }
  const edge = [...sides.values()], inside = (q: Vec3): number => edge.reduce((least, [a, b]) => Math.min(least, fromSide(q, a, b)), Infinity);
  let middle = 0;
  // Points spread evenly over the area, whatever the triangles: one for every `each` of it, in a pattern without rows inside a large triangle.
  let over = each / 2, k = 0;
  for (const { a, u, w, mm2 } of floor) for (over += mm2; over >= each; over -= each) {
    k++;
    let s = (k * 0.7548776662466927) % 1, t = (k * 0.5698402909980532) % 1;
    if (s + t > 1) [s, t] = [1 - s, 1 - t];
    const at = a.map((v, i) => v + s * u[i]! + t * w[i]!) as Vec3, from = at.map((v, i) => v + 0.01 * normal[i]!) as Vec3, met: [number, number][] = [], far = inside(at);
    middle = Math.max(middle, far);
    tree.ray(from, down, (_, mm, side) => { met.push([mm, side]); }, reach);
    met.sort((m, n) => m[0] - n[0]);
    // Into the hollow side just behind the flat face, and out of it again. Not met there: the joint has gone through it.
    const [into, out] = met, left = !into ? 0 : into[1] > 0 ? Math.max(0, into[0] - above) : into[0] > above + 0.01 ? 0 : out ? out[0] - into[0] : enough;
    if (left < enough) found.push({ mm: left, mm2: each, in: far });
  }
  // Gone through the skin counts nearer to the edge, but for the rim itself.
  const edgeMm = Math.min(EDGE_MM, middle / 2), rimMm = Math.min(RIM_MM, edgeMm), walls = found.filter((f) => f.in > (f.mm < THROUGH_MM ? rimMm : edgeMm)).sort((m, n) => m.mm - n.mm);
  let mm2 = 0;
  for (const f of walls) if ((mm2 += f.mm2) >= SPOT_MM2) return f.mm;
  return enough;
}

/**
 * In floor coordinates the recess ends at z = 0. Subtract the finished part from
 * the required wall. The highest point of any missing material gives the least
 * thickness, even for a bore much smaller than a triangle of the floor.
 */
function wallBehind(engine: Engine, { floor, parts: [, hollow], plane: { normal, point }, floorGapMm }: CurveCut, enough: number): number {
  const [u, v, n] = frameOf(normal), dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const x = dot(point, u), y = dot(point, v), z = dot(point, n) - floorGapMm;
  const sections: InstanceType<Engine['CrossSection']>[] = [];
  const inset = (mm: number) => {
    const section = face.offset(-mm, 'Round', 2, 64);
    sections.push(section);
    return section;
  };
  // The tool floor faces down, so its outline winds clockwise as seen from above.
  const face = new engine.CrossSection([floor.map((q): [number, number] => [dot(q, u) - x, dot(q, v) - y]).reverse()]);
  sections.push(face);
  try {
    if (face.isEmpty()) return 0;
    // On a small face the edge may take at most half the distance to the middle.
    let edge = EDGE_MM;
    if (inset(2 * edge).isEmpty()) {
      let lo = 0, hi = 2 * edge;
      while (hi - lo > 0.001) {
        const mid = (lo + hi) / 2;
        if (inset(mid).isEmpty()) hi = mid;
        else lo = mid;
      }
      edge = lo / 2;
    }
    return withSolids((own) => {
      const { positions, indices } = hollow.mesh;
      const part = own(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices })));
      const local = own(part.transform([u[0], v[0], n[0], 0, u[1], v[1], n[1], 0, u[2], v[2], n[2], 0, -x, -y, -z, 1]));
      // Start just inside the surface to avoid counting float rounding on the floor.
      const layer = (margin: number, depth: number) => own(own(inset(margin).extrude(depth - 0.0001)).translate([0, 0, -depth]));
      const core = layer(edge, enough);
      // A breakthrough counts closer to the rim than a thin, sloping edge does.
      const required = edge > RIM_MM ? own(core.add(layer(RIM_MM, THROUGH_MM))) : core;
      const missing = own(required.subtract(local));
      return missing.isEmpty() ? enough : Math.max(0, -missing.boundingBox().max[2]);
    });
  } finally {
    for (const section of sections) section.delete();
  }
}

/** So far from the line the thin edge beside the taper may run out, mm, as skin and wall meet there; the wall that lies open beyond it is counted. Where that is too much the wall leans by this much instead, degrees. */
const OPEN_FROM_MM = 1, OPEN_STEP_MM2 = 0.04, LEAN_MORE_DEG = 60;
/** On a short line less of it is let pass, mm2 for every mm: 0.7 mm2 is nothing round a waist, and a hole in the front of a foot whose line is 18 mm long (2027-01-01). Three times as much from half as
 * far from the line on, which is all there is of a joint 1 mm deep, and only for joints up to twice as deep as `OPEN_FROM_MM`: a deeper one has enough wall further in to be judged by, and a good arm was refused for it. Good joints had up to 0.04 mm2 for every mm there, those that were seen 0.08 and more. */
const OPEN_PER_MM = 0.02;
/**
 * How much of the taper of a cut lies open to the outside, mm2, further than `fromMm` from its line: where the skin leans in nearly as the wall does, what is left of the
 * hollow side between them is thinner than the room beside the wall, and was gone: at the elbow of a figure 7 mm2 of the joint were seen from outside (2027-01-01). On ten
 * lines on figures the good joints had up to 1.8 mm2.
 */
function openBeside({ parts: [raised, hollow], plane: { normal, point } }: CurveCut, line: readonly Vec3[], gapMm: number, fromMm = OPEN_FROM_MM): number {
  const { positions: p, indices: x, source } = raised.mesh, tree = new TriTree(hollow.mesh.positions, hollow.mesh.indices), walls: { a: Vec3; u: Vec3; w: Vec3; out: Vec3; mm2: number }[] = [];
  for (let t = 0; t < source.length; t++) {
    if (source[t]! >= 0) continue;
    const [a, b, c] = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3];
    if ([a, b, c].every((q) => Math.abs(q.reduce((v, e, i) => v + (e - point[i]!) * normal[i]!, 0)) < 1e-3)) continue;
    const u = b.map((v, i) => v - a[i]!) as Vec3, w = c.map((v, i) => v - a[i]!) as Vec3, out: Vec3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], twice = Math.hypot(...out);
    if (twice > 0) walls.push({ a, u, w, out: out.map((v) => v / twice) as Vec3, mm2: twice / 2 });
  }
  const each = Math.max(OPEN_STEP_MM2, walls.reduce((s, f) => s + f.mm2, 0) / WALL_STEPS);
  let over = each / 2, k = 0, open = 0;
  for (const { a, u, w, out, mm2 } of walls) for (over += mm2; over >= each; over -= each) {
    k++;
    let s = (k * 0.7548776662466927) % 1, t = (k * 0.5698402909980532) % 1, met = false;
    if (s + t > 1) [s, t] = [1 - s, 1 - t];
    const at = a.map((v, i) => v + s * u[i]! + t * w[i]!) as Vec3;
    tree.ray(at.map((v, i) => v + 0.002 * out[i]!) as Vec3, out, () => { met = true; }, gapMm + 0.1);
    if (!met && line.every((q, i) => fromSide(at, q, line[(i + 1) % line.length]!) > fromMm)) open += each;
  }
  return open;
}
function fromSide(q: Vec3, a: Vec3, b: Vec3): number {
  const u = b.map((v, i) => v - a[i]!), long = u.reduce((s, v) => s + v * v, 0) || 1, h = Math.max(0, Math.min(1, u.reduce((s, v, i) => s + v * (q[i]! - a[i]!), 0) / long));
  return Math.hypot(...u.map((v, i) => a[i]! + h * v - q[i]!));
}

/** Where a line turns by more than this at a point between two straight runs, it is a corner of the figure. */
const CORNER_COS = Math.cos(Math.PI / 6);
/** The corners of a line between straight runs of at least `longMm` each, as of a box. A line that follows the triangles of a figure has short runs, and none. */
function cornersOf(line: readonly Vec3[], longMm: number): number[] {
  const n = line.length, way = line.map((q, i) => line[(i + 1) % n]!.map((v, k) => v - q[k]!) as Vec3), long = way.map((v) => Math.hypot(...v));
  return line.flatMap((_, i) => { const h = (i - 1 + n) % n; return long[h]! >= longMm && long[i]! >= longMm && way[h]!.reduce((s, v, k) => s + v * way[i]![k]!, 0) < CORNER_COS * long[h]! * long[i]! ? [i] : []; });
}

/** Cuts `mesh` along `line`; `way`: the way the part inside the line comes off. The first of `parts` is that part, whichever has the raised side. */
export function cutTaper(engine: Engine, mesh: TriMesh, line: readonly Vec3[], way: Vec3, on: 'part' | 'body', shape: EdgeTaperShape, sizes: EdgeTaperSizes): TaperCut {
  const { less, leastDeepMm, around, wallMm, openMm2, ...rest } = sizes, toward = on === 'part' ? way : (way.map((v) => -v) as Vec3);
  let first: unknown = null, thin: unknown = null, thinAs: number | null = null;
  // Straight up from the line at every depth first. The way outward can leave the line beside a notch, so it is only for what is refused otherwise (review of 2026-12-31).
  const deeps = [...new Set(less.map((share) => Math.max(leastDeepMm, share * shape.deepMm)))].filter((d, i, all) => all.slice(0, i).every((q) => d < q));
  const mostOpen = openMm2 === undefined ? Infinity : Math.min(openMm2, OPEN_PER_MM * line.reduce((s, q, i) => s + Math.hypot(...q.map((v, k) => v - line[(i + 1) % line.length]![k]!)), 0));
  // In even steps along the line first, as every cut before was made; then from corner to corner, where a step past a corner of a box left the two joined there.
  // Only for cuts that measure the wall: a step that was kept before is made again in the way it was made, or its parts would differ (review of 2027-01-01).
  const corners = wallMm === undefined ? [] : cornersOf(line, sizes.stepMm), ways: [GrooveSizes | null, readonly number[] | null][] = [[null, null], ...(corners.length ? [[null, corners] as [null, number[]]] : []), ...(around ? [[around, null] as [GrooveSizes, null]] : [])];
  for (const [as, deepMm, groove, kept] of ways.flatMap(([g, c], as) => deeps.map((d): [number, number, GrooveSizes | null, readonly number[] | null] => [as, d, g, c]))) {
    // The line itself can be cut, and only a wall is missing: less deep it may be there, but any other way it is the same wall.
    if (thinAs !== null && as !== thinAs) break;
    try {
      const made = (leanDeg: number): CurveCut => cutAlongLoop(engine, mesh, line, { ...rest, marginMm: deepMm, wallDeg: leanDeg, gapMm: shape.gapMm }, toward, true, groove, null, null, kept && { corners: kept });
      let cut = made(shape.leanDeg);
      // Beside the taper as well nothing of it may be seen from outside. A wall that leans in further leaves more there; half as much is let pass of it, half as far from the line:
      // at the elbow of a figure a strip of 1 mm was still seen at 2 mm deep, and hardly any at 1.5 mm.
      if (openMm2 !== undefined && (openBeside(cut, line, shape.gapMm) > mostOpen || (shape.deepMm <= 2 * OPEN_FROM_MM && openBeside(cut, line, shape.gapMm, OPEN_FROM_MM / 2) > 3 * mostOpen))) {
        thinAs = as;
        if (shape.leanDeg < LEAN_MORE_DEG) cut = made(LEAN_MORE_DEG);
        if (shape.leanDeg >= LEAN_MORE_DEG || openBeside(cut, line, shape.gapMm, OPEN_FROM_MM / 2) > Math.min(openMm2 / 2, mostOpen)) throw (thin = new MeshError('cut-failed', 'The part is too thin beside this line: the joint would be seen from outside.'));
      }
      if (wallMm !== undefined) {
        const left = sizes.wallCheck === 2 ? wallBehind(engine, cut, wallMm) : sampledWallBehind(cut, wallMm);
        if (left < wallMm - 1e-3) {
          thinAs = as;
          throw (thin = new MeshError('cut-failed', left >= THROUGH_MM ? `The part is too thin behind this line: only ${(Math.floor(10 * left) / 10).toFixed(1)} mm would be left behind the joint, and it needs ${wallMm} mm.` : 'The part is too thin behind this line: the joint would come out on the other side.'));
        }
      }
      if (on === 'part') return { ...cut, deepMm };
      const [raised, hollow] = cut.parts;
      return { ...cut, parts: [{ ...hollow, side: 1 }, { ...raised, side: -1 }], deepMm };
    } catch (e) {
      if (!(e instanceof MeshError) || isFatal(e)) throw e;
      first ??= e;
    }
  }
  throw thin ?? first;
}
