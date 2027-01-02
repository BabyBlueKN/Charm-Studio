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
import { CrossingLoop, cutAlongLoop, roomIn, type CurveCut, type CurveCutSizes, type GrooveSizes } from './curveCut';
import type { Engine } from './engine';
import { isFatal } from './engine';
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

/** Cuts `mesh` along `line`; `way`: the way the part inside the line comes off. The first of `parts` is that part, whichever has the raised side. */
export function cutTaper(engine: Engine, mesh: TriMesh, line: readonly Vec3[], way: Vec3, on: 'part' | 'body', shape: EdgeTaperShape, sizes: EdgeTaperSizes): TaperCut {
  const { less, leastDeepMm, around, ...rest } = sizes, toward = on === 'part' ? way : (way.map((v) => -v) as Vec3);
  let first: unknown = null;
  // Straight up from the line at every depth first. The way outward can leave the line beside a notch, so it is only for what is refused otherwise (review of 2026-12-31).
  const deeps = [...new Set(less.map((share) => Math.max(leastDeepMm, share * shape.deepMm)))].filter((d, i, all) => all.slice(0, i).every((q) => d < q));
  // The groove can move the line into a fold, so test its projection independently.
  for (const groove of [null, ...(around ? [around] : [])]) for (const deepMm of deeps) {
    try {
      const cut = cutAlongLoop(engine, mesh, line, { ...rest, marginMm: deepMm, wallDeg: shape.leanDeg, gapMm: shape.gapMm }, toward, true, groove);
      if (on === 'part') return { ...cut, deepMm };
      const [raised, hollow] = cut.parts;
      return { ...cut, parts: [{ ...hollow, side: 1 }, { ...raised, side: -1 }], deepMm };
    } catch (e) {
      if (!(e instanceof MeshError) || isFatal(e)) throw e;
      first ??= e;
      if (e instanceof CrossingLoop) break;
    }
  }
  throw first;
}
