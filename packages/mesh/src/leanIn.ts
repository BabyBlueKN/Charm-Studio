/**
 * An outline that stands up with walls that all lean in by the same angle, each from its own edge: the outer line moves in and the line
 * round an opening moves out, so every height lies inside the one below it and the solid can always be pulled out of a hole of its shape.
 * (Scaling an outline toward its middle, as before peg layout 15, leans the walls of an opening the wrong way and the others unevenly.)
 *
 * Going up, each corner is followed on its way in, and an edge that has shrunk to nothing is left out from there on: one flat wall for each
 * edge, exact. Where two lines of the outline meet, as at a narrow waist, a thin layer (`stepMm` across) is filled between the outline
 * before and after, and it goes on from there: no wall is off by more than that.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import type { Own } from './cut';
import type { Engine } from './engine';

type Point = [number, number];
type Keep = (c: CrossSection) => CrossSection;
const SHARP = 10;
/** Points nearer to each other than this are one, mm: in the outline as it is given, and in what is worked out from it. */
const SHORT_MM = 2e-3, SAME_MM = 1e-7;
/** The end of a notch is rounded with this radius, mm, in steps of so many degrees at most; it has to be less than the least gap. */
const NOTCH = { mm: 0.03, deg: 7.5 };

/** `outline` moved in by `by` mm, or out where that is less than 0, with sharp corners. */
export const movedIn = (outline: CrossSection, by: number, keep: Keep): CrossSection => keep(outline.offset(-by, 'Miter', SHARP));

/**
 * The end of every notch rounded, finely. Where two rounded corners meet they leave a notch that is as thin as a needle, and with a sharp
 * end its walls would run on into the solid many times faster than all others: in the hole as a blade that grows into the plug.
 */
function rounded(loops: readonly Point[][]): Point[][] {
  return loops.map((l) => l.flatMap((p, i): Point[] => {
    const a = l[(i + l.length - 1) % l.length]!, b = l[(i + 1) % l.length]!, u = [p[0] - a[0], p[1] - a[1]] as const, v = [b[0] - p[0], b[1] - p[1]] as const, long = Math.hypot(...u), next = Math.hypot(...v);
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]), steps = Math.ceil((-turn * 180) / Math.PI / NOTCH.deg);
    if (steps < 2) return [p];
    // From one edge to the other along a circle that touches both.
    const half = Math.tan(-turn / 2), off = Math.min(NOTCH.mm * half, 0.4 * long, 0.4 * next), r = off / half, from: Point = [p[0] - (u[0] * off) / long, p[1] - (u[1] * off) / long], side = [u[1] / long, -u[0] / long] as const, c = [from[0] + r * side[0], from[1] + r * side[1]] as const;
    return Array.from({ length: steps + 1 }, (_, k): Point => { const t = (turn * k) / steps, x = from[0] - c[0], y = from[1] - c[1]; return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)]; });
  }));
}

/** How far an outline can be moved in, mm, until nothing of it is left. */
export function deepest(outline: CrossSection, keep: Keep): number {
  const { min, max } = outline.bounds();
  let lo = 0, hi = Math.min(max[0] - min[0], max[1] - min[1]) / 2 + 0.01;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (movedIn(outline, mid, keep).isEmpty()) hi = mid; else lo = mid; }
  return lo;
}

/** A place where corners begin or end, by its number among the points of the solid. */
interface Corner { x: number; y: number; /** How far in the outline was when it began, mm. */ from: number; /** Where it goes for every mm further. */ by: Point; node: number }
/** An edge of the outline with its wall: the points up its two sides, and the corner it begins at. */
interface Edge { way: Point; left: number[]; right: number[]; corner: Corner; next: Edge; last: Edge }

/** What comes first is taken first. */
class Soonest<T> {
  private readonly all: [number, T][] = [];
  put(at: number, what: T): void {
    const a = this.all;
    let i = a.push([at, what]) - 1;
    for (let up = (i - 1) >> 1; i > 0 && a[up]![0] > a[i]![0]; i = up, up = (i - 1) >> 1) [a[up], a[i]] = [a[i]!, a[up]!];
  }
  take(): [number, T] | undefined {
    const a = this.all, first = a[0], last = a.pop();
    if (!a.length || !last) return first;
    a[0] = last;
    for (let i = 0; ;) {
      let least = i;
      for (const k of [2 * i + 1, 2 * i + 2]) if (k < a.length && a[k]![0] < a[least]![0]) least = k;
      if (least === i) return first;
      [a[i], a[least]] = [a[least]!, a[i]!];
      i = least;
    }
  }
}

const areaOf = (loops: readonly Point[][]): number => loops.reduce((s, l) => l.reduce((t, a, i) => { const b = l[(i + 1) % l.length]!; return t + (a[0] * b[1] - a[1] * b[0]) / 2; }, s), 0);
const roundOf = (loops: readonly Point[][]): number => loops.reduce((s, l) => l.reduce((t, a, i) => { const b = l[(i + 1) % l.length]!; return t + Math.hypot(b[0] - a[0], b[1] - a[1]); }, s), 0);
/** Without points on top of each other. */
const tidy = (loops: readonly (readonly (readonly number[])[])[], sameMm = SAME_MM): Point[][] => loops.map((l) => l.filter((p, i) => { const q = l[(i + 1) % l.length]!; return Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!) > sameMm; }).map((p): Point => [p[0]!, p[1]!])).filter((l) => l.length > 2);
const placed = (c: Corner, at: number): Point => [c.x + (at - c.from) * c.by[0], c.y + (at - c.from) * c.by[1]];
/** The material lies to the left of every line, that of an opening too. */
const goes = (a: Point, b: Point): Point => { const c = Math.max(1e-6, 1 + a[0] * b[0] + a[1] * b[1]); return [-(a[1] + b[1]) / c, (a[0] + b[0]) / c]; };

/**
 * The outline moved in by `to` mm, followed corner by corner: where an edge has shrunk to nothing its two corners go on as one. `point`: keeps a
 * point at a distance in, and gives its number. The walls are flat, and there is one for each edge. What is not seen here is that two lines
 * further along the outline meet; the area tells (`leanIn`).
 */
function follow(loops: readonly Point[][], starts: readonly number[][], to: number, point: (p: Point, at: number) => number): { loops: Point[][]; nodes: number[][]; walls: number[][] } {
  const done: Edge[] = [], out: Point[][] = [], nodes: number[][] = [];
  loops.forEach((l, k) => {
    const n = l.length, all = l.map((p, i): Edge => { const q = l[(i + 1) % n]!, d = Math.hypot(q[0] - p[0], q[1] - p[1]); return { way: [(q[0] - p[0]) / d, (q[1] - p[1]) / d], left: [starts[k]![i]!], right: [starts[k]![(i + 1) % n]!] } as unknown as Edge; });
    all.forEach((e, i) => { e.next = all[(i + 1) % n]!; e.last = all[(i + n - 1) % n]!; const p = l[i]!; e.corner = { x: p[0], y: p[1], from: 0, by: goes(e.last.way, e.way), node: starts[k]![i]! }; });
    done.push(...all);
    const live = new Set(all), queue = new Soonest<Edge>(), when = new Map<Edge, number>();
    const gone = (e: Edge): number => {
      const a = e.corner, b = e.next.corner, [ax, ay] = placed(a, 0), [bx, by] = placed(b, 0), long = (bx - ax) * e.way[0] + (by - ay) * e.way[1], less = (a.by[0] - b.by[0]) * e.way[0] + (a.by[1] - b.by[1]) * e.way[1];
      return less > 1e-9 ? long / less : Infinity;
    };
    const wait = (e: Edge): void => { const t = gone(e); when.set(e, t); if (t < to) queue.put(t, e); };
    all.forEach(wait);
    for (let now = 0; live.size > 2;) {
      const first = queue.take();
      if (!first) break;
      const [at, e] = first;
      // Gone already, or worked out anew since.
      if (!live.has(e) || when.get(e) !== at) continue;
      now = Math.max(now, at);
      const before = e.last, after = e.next, p = placed(e.corner, now), node = point(p, now);
      e.left.push(node); e.right.push(node); before.right.push(node); after.left.push(node);
      before.next = after; after.last = before;
      after.corner = { x: p[0], y: p[1], from: now, by: goes(before.way, after.way), node };
      live.delete(e);
      wait(before); wait(after);
      // Two edges left lie on each other: nothing is between them any more.
      if (live.size === 2) {
        const other = after === before.last ? before : after.next, q = placed(other.corner, now), far = point(q, now);
        other.left.push(far); other.last.right.push(far);
        live.clear();
      }
    }
    if (!live.size) return;
    const loop: Point[] = [], ids: number[] = [];
    let e = [...live][0]!;
    const start = e;
    do { const p = placed(e.corner, to), node = point(p, to); loop.push(p); ids.push(node); e.left.push(node); e.last.right.push(node); e = e.next; } while (e !== start);
    out.push(loop); nodes.push(ids);
  });
  // Round each wall: its foot, up on the right and down on the left.
  return { loops: out, nodes, walls: done.map((e) => { const up = [...e.right], down = [...e.left].reverse(); return up.at(-1) === down[0] ? [...up, ...down.slice(1)] : [...up, ...down]; }) };
}

/** From `downMm` under height 0, straight up to it, and from there `upMm` further with walls that lean in by `lean` mm for every mm. It ends lower where nothing is left. */
export function leanIn(engine: Engine, own: Own, outline: CrossSection, lean: number, downMm: number, upMm: number, stepMm: number, keep: Keep): Manifold {
  const points: number[] = [], faces: number[] = [], put = (p: Point, z: number): number => points.push(p[0], p[1], z) / 3 - 1;
  const cap = (loops: readonly Point[][], nodes: readonly number[][], up: boolean): void => { const which = nodes.flat(); for (const t of engine.triangulate(loops as Point[][])) faces.push(which[t[0]!]!, which[t[up ? 1 : 2]!]!, which[t[up ? 2 : 1]!]!); };
  const straight = (loops: readonly Point[][], low: readonly number[][], high: readonly number[][]): void => loops.forEach((l, k) => l.forEach((_, i) => { const j = (i + 1) % l.length, [a, b, c, d] = [low[k]![i]!, low[k]![j]!, high[k]![j]!, high[k]![i]!]; faces.push(a, b, c, a, c, d); }));
  const level = (loops: readonly Point[][], z: number): number[][] => loops.map((l) => l.map((p) => put(p, z)));
  let loops = tidy(rounded(tidy(outline.toPolygons(), SHORT_MM))), at = level(loops, -downMm);
  cap(loops, at, false);
  const foot = level(loops, 0);
  straight(loops, at, foot);
  at = foot;
  // Straight up there is nothing to round, but it does no harm.
  if (lean < 1e-6) { const end = level(loops, upMm); straight(loops, at, end); at = end; }
  else for (let done = 0, all = upMm * lean; done < all - 1e-6 && loops.length;) {
    const base = keep(new engine.CrossSection(loops)), ids = loops.map((l, k) => l.map((_, i) => at[k]![i]!)), nothing = (): number => 0;
    // As far as no two lines have met: then the area is that of the outline moved in.
    const sound = (to: number): boolean => {
      const got = follow(loops, ids, to, nothing).loops, real = tidy(movedIn(base, to, keep).toPolygons());
      return real.length === got.length && Math.abs(areaOf(real) - areaOf(got)) < 1e-7 * (1 + roundOf(got));
    };
    let to = all - done;
    if (!sound(to)) {
      let low = 0, high = to;
      while (high - low > stepMm / 4) { const mid = (low + high) / 2; if (sound(mid)) low = mid; else high = mid; }
      to = low;
    }
    if (to > 0) {
      const from = done, next = follow(loops, ids, to, (p, d) => put(p, (from + d) / lean));
      for (const w of next.walls) wall(engine, w, points, faces);
      done += to; loops = next.loops; at = next.nodes;
      if (done >= all - 1e-6 || !loops.length) break;
    }
    // Across the place where they meet, a thin layer between the two outlines: seen from above, a ring with the inner one as an opening.
    const by = Math.min(all - done, stepMm), inner = tidy(movedIn(keep(new engine.CrossSection(loops)), by, keep).toPolygons());
    done += by;
    const top = level(inner, done / lean), back = <T>(l: readonly T[]): T[] => [...l].reverse();
    cap([...loops, ...inner.map(back)], [...at, ...top.map(back)], true);
    loops = inner; at = top;
  }
  if (loops.length) cap(loops, at, true);
  return own(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(points), triVerts: Uint32Array.from(faces) })));
}

/** The triangles of a flat wall. `round`: its points, from the right end of its foot up and round to the left one. */
function wall(engine: Engine, round: readonly number[], points: readonly number[], faces: number[]): void {
  if (round.length < 3) return;
  const at = (n: number): [number, number, number] => [points[3 * n]!, points[3 * n + 1]!, points[3 * n + 2]!], a = at(round.at(-1)!), b = at(round[0]!), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, way = [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as const;
  if (round.length === 3) return void faces.push(round[2]!, round[0]!, round[1]!);
  const seen = round.map((n): Point => { const p = at(n); return [(p[0] - a[0]) * way[0] + (p[1] - a[1]) * way[1], p[2] - a[2]]; });
  for (const t of engine.triangulate([seen])) faces.push(round[t[0]!]!, round[t[1]!]!, round[t[2]!]!);
}
