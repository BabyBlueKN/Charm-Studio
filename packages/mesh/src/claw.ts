/**
 * Cuts a claw off a foot: level, the way it points, above a shelf that stays on the foot (owner, 2026-12-22: "only cut a portion of it
 * out in the front, leaving everything else in place as support"). `offSole` (oneBody.ts) finds the claws.
 *
 * As first made (cleanup 6) a claw narrowed to its plug from all sides, as an eye does. But an eye prints standing on the end of its
 * plug, and a claw, longer than it is thick, prints as it is on the figure: lying on its underside. That rose from its front edge to the plug,
 * 0.2 to 0.35 mm on a real figure, so that little more than the edge lay on the plate.
 *
 * With `seat` (cleanup 9) the underside is flat, from the tip of the claw to the end of its plug, and a claw narrows only from the top
 * and from its two sides. Its edge over the shelf is taken as one half of a round thing whose other half lies in a mirror below the
 * shelf. All of it is made as a whole, and cut off level at the shelf, so that its sides come down upright there.
 *
 * The cut goes through the skin at 45 degrees to the way out, all along the edge: inwards behind it, down to the plug, and outwards in
 * front of it. So it stays on the edge where the skin runs across the way out, over the claw, as well as where it runs along it, beside
 * the claw; and the foot does not end thin as a feather there.
 *
 * The hole has the same room as for an inlay: the gap beside the slope and the plug, the end gap behind it. Under the claw the shelf is
 * sunk by the gap, but for a rim along its edge, on which the claw lies. Where the hole would come close to the edge, at a notch in it or
 * with a wide gap, the plug is drawn in, so that a wall of the foot stays beside it.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { isFatal, type Engine } from './engine';
import { cutInlay, rounded, type InlayCut, type InlaySizes, type PlugSizes, type Shape, type Shaping } from './inlay';
import { scoredAt, type Stand } from './oneBody';
import { connect } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface ClawSizes extends InlaySizes {
  /**
   * The claw has a flat underside and lies on a rim of the shelf `rimMm` wide; inside the rim the shelf is sunk by the gap, but only where
   * `floorMm` of the foot stay under it. At least `wallMm` of the foot stay between the hole of its plug and its edge. Missing: the claw
   * narrows from below as well, as before cleanup 9.
   */
  seat?: ClawSeat;
}
export interface ClawSeat { rimMm: number; floorMm: number; wallMm: number }

/** The edge is followed with at least so many points up and down over the claw, and made even by going over it so often: over about 1 mm with steps of 0.5 mm. */
export const LEAST_POINTS = 24;
const EVEN_ROUNDS = 8;
/** In front of its edge the cut spreads up to this far, mm. */
const SPREAD_MM = 0.2;
/** The way in is square to the edge as it runs over so many points to both sides. */
const KINK_POINTS = 2;
/** What has to hang together, or to leave no film between, reaches this far into each other, mm. */
const OVER_MM = 0.05;
/** The level the shelf is looked at lies this far over it, mm. */
const LEVEL_MM = 0.01;
/** The edge over the shelf goes round at least this much of what was chosen. */
const MOST_OF_IT = 0.9;

type Line = readonly Vec3[];
export const lengthOf = (line: Line): number => line.reduce((sum, q, i) => (i ? sum + Math.hypot(q[0] - line[i - 1]![0], q[1] - line[i - 1]![1], q[2] - line[i - 1]![2]) : 0), 0);
/** Of what a line goes round, as it is seen along the way out; more than 0 when it goes round with the inside on its left. */
const areaOf = (line: Line): number => line.reduce((sum, q, i) => { const o = line[(i + 1) % line.length]!; return sum + (q[0] * o[1] - o[0] * q[1]) / 2; }, 0);

/** The longest stretch of an edge that rises over a level (the second number of a place goes down), with its two ends on it. Null when there is none. */
export function archOf(edge: Line, level: number): Vec3[] | null {
  const n = edge.length, over = edge.map((q) => q[1] < level - 1e-3), start = over.findIndex((v, i) => v && !over[(i + n - 1) % n]);
  let best: Vec3[] | null = null, most = 0;
  if (start < 0) return null;
  for (let i = 0; i < n; i++) {
    const first = i;
    while (i < n && over[(start + i) % n]) i++;
    if (i === first) continue;
    const stretch = Array.from({ length: i - first + 2 }, (_, k) => edge[(start + first - 1 + k + n) % n]!), long = lengthOf(stretch);
    if (long > most) [best, most] = [stretch, long];
  }
  return best;
}
/** A line in so many pieces of one length. */
export function evenly(line: Line, pieces: number): Vec3[] {
  const step = lengthOf(line) / pieces, out: Vec3[] = [line[0]!];
  for (let k = 1, done = 0; out.length < pieces;) {
    const a = line[k - 1]!, b = line[k]!, long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), f = (out.length * step - done) / long;
    if (f <= 1 || k === line.length - 1) out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
    else {
      done += long;
      k++;
    }
  }
  return [...out, line.at(-1)!];
}
/** A closed line without the teeth of the triangles. What its round shape lost by that is given back. */
export function evened(line: Line): Vec3[] {
  const n = line.length, once = (of: Line): Vec3[] => {
    let q = [...of];
    for (let round = 0; round < EVEN_ROUNDS; round++) q = q.map((v, i) => { const a = q[(i + n - 1) % n]!, b = q[(i + 1) % n]!; return [(a[0] + 2 * v[0] + b[0]) / 4, (a[1] + 2 * v[1] + b[1]) / 4, (a[2] + 2 * v[2] + b[2]) / 4]; });
    return q;
  };
  const even = once(line), lost = once(line.map((q, i): Vec3 => [q[0] - even[i]![0], q[1] - even[i]![1], q[2] - even[i]![2]]));
  return even.map((q, i) => [q[0] + lost[i]![0], q[1] + lost[i]![1], q[2] + lost[i]![2]]);
}
/** The edge of a claw over its shelf, evened, and going on below in a mirror. The inside is on its left. Null when the claw does not stand on the shelf with it. */
function ringOf(edge: Line, level: number, stepMm: number): Vec3[] | null {
  const arch = archOf(edge, level);
  if (!arch || Math.abs(areaOf(arch)) < MOST_OF_IT * Math.abs(areaOf(edge))) return null;
  const half = evenly(arch, Math.max(LEAST_POINTS, Math.round(lengthOf(arch) / stepMm))), ring = evened([...half, ...half.slice(1, -1).reverse().map(([a, b, h]): Vec3 => [a, 2 * level - b, h])]);
  return areaOf(ring) < 0 ? ring.reverse() : ring;
}

/** The shapes a claw is tried as, narrower plugs before wider ones and longer ones before shorter ones. `at`: how high its shelf is. */
function* clawShapes({ own, keep, edge, low, top, whole, gap, end, block, swept, engine }: Shaping, sizes: InlaySizes, seat: ClawSeat, plug: PlugSizes, at: number): Generator<Shape> {
  // Along a level way the second number of a place goes straight down.
  const ring = ringOf(edge, -at, sizes.stepMm);
  if (!ring) return;
  const n = ring.length, flat = (m: Manifold, height = at): Manifold => own(m.trimByPlane([0, 0, 1], height)), wide = 2 * Math.max(...ring.map((q) => Math.hypot(q[0], q[1]))) + 1;
  const inside = keep(keep(new engine.CrossSection([ring.map(([a, b]): [number, number] => [a, b])])).offset(-seat.wallMm / 2, 'Round')), over = keep(engine.CrossSection.square([2 * wide, wide]).translate([-wide, -at - wide]));
  const into = ring.map((_, i): [number, number] => {
    const a = ring[(i + n - KINK_POINTS) % n]!, b = ring[(i + KINK_POINTS) % n]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  // Where the claw may lie in the shelf: not on the rim, nor where the foot is thin.
  let bed: CrossSection | null = null;
  const sunk = (taken: readonly Manifold[]): Manifold | null => {
    bed ??= keep(keep(keep(whole.slice(at + LEVEL_MM)).offset(-seat.rimMm, 'Round')).intersect(keep(whole.slice(at - gap - seat.floorMm))));
    const all = taken.map((m) => keep(m.slice(at + LEVEL_MM))).reduce((a, b) => keep(a.add(b))), open = keep(keep(keep(all.intersect(bed)).offset(-OVER_MM, 'Round')).offset(OVER_MM, 'Round'));
    return open.isEmpty() ? null : own(own(open.extrude(gap + LEVEL_MM)).translate([0, 0, at - gap]));
  };
  // How far in a place lies, square to the edge.
  const inFrom = (q: readonly number[], i: number): number => (q[0]! - ring[i]![0]) * into[i]![0] + (q[1]! - ring[i]![1]) * into[i]![1];
  for (const share of plug.shares) {
    const neck = rounded(ring, share, plug.waves).map((q, i): [number, number] => { const lack = Math.max(0, gap + seat.wallMm - inFrom(q, i)); return [q[0] + lack * into[i]![0], q[1] + lack * into[i]![1]]; }), by = neck.map((q, i) => Math.hypot(q[0] - ring[i]![0], q[1] - ring[i]![1])), way = neck.map((q, i): [number, number] => [(q[0] - ring[i]![0]) / (by[i]! || 1), (q[1] - ring[i]![1]) / (by[i]! || 1)]);
    const square = neck.map(inFrom), round = keep(new engine.CrossSection([neck])), wider = keep(round.offset(gap, 'Round'));
    if (round.numContour() !== 1 || keep(wider.subtract(inside)).area() > 1e-3 || keep(keep(round.intersect(over)).offset(-plug.leastMm / 2, 'Round')).isEmpty()) continue;
    // Behind the edge at 45 degrees to the plug, which begins at another depth at each point, and is whole from this one on.
    const from = Math.min(low - plug.faceMm, ...ring.map((q, i) => q[2] - by[i]!));
    for (const plugMm of plug.deepsMm) {
      const floor = from - plugMm, under = floor - end, behind = flat(block(under - sizes.behindMm, from, wider), at - gap);
      if (!(own(whole.intersect(behind)).volume() >= 0.995 * behind.volume())) continue;
      const front = swept((i) => { const h = ring[i]![2], b = by[i]!; return [[b + OVER_MM, h - b], [b, h - b], [-SPREAD_MM, h + SPREAD_MM], [-SPREAD_MM, top + 1], [b + OVER_MM, top + 1]]; }, way, ring);
      if (!front) continue;
      const solid = flat(own(front.add(block(floor, top + 1, round))));
      yield {
        solid, floor, plugMm,
        rooms: () => {
          // The slope of the hole lies so far behind that of the claw as gives the gap square to it, from where the two no longer touch to the wall of the hole.
          const beside = gap > 0 ? swept((i) => {
            const h = ring[i]![2], b = by[i]!, drop = gap * Math.hypot(1, b / square[i]!), first = sizes.ledgeMm, last = b - (gap * b) / square[i]! + OVER_MM;
            return last > first ? [[first, h - first + OVER_MM], [first, h - first - drop], [last, h - last - drop], [last, h - last + OVER_MM]] : [];
          }, way, ring) : null;
          const rooms = [beside, end > 0 ? block(under, top + 1, wider) : null].filter((m): m is Manifold => !!m).map((m) => flat(m));
          return gap > 0 ? [...rooms, sunk([solid, ...rooms])] : rooms;
        },
      };
    }
  }
}

/**
 * Cuts off a thing that stands on the ground in front of a sole, a claw of a foot (see the top of this file): the way `stand` says, and
 * only what is above its height, where the model is first given a straight edge. The foot keeps the rest as a shelf under it. Where a
 * claw with a flat underside finds no room for its plug it gets straight walls, whose underside is flat but for a slanted edge at its
 * back, and only then one that narrows from all sides.
 */
export function cutStanding(engine: Engine, mesh: TriMesh, chosen: Uint8Array, { seat, ...sizes }: ClawSizes, plug: PlugSizes | null, stand: Stand): InlayCut {
  const model = connect({ positions: mesh.positions, indices: mesh.indices }), { mesh: scored, from } = scoredAt(model, stand.at), { positions: p, indices: x } = scored, { way } = stand;
  const above = Uint8Array.from(from, (t, k) => (chosen[model.source[t]!] && p[3 * x[3 * k]! + 2]! + p[3 * x[3 * k + 1]! + 2]! + p[3 * x[3 * k + 2]! + 2]! > 3 * stand.at ? 1 : 0));
  const on = { ...scored, source: Int32Array.from(from, (t) => (mesh.source ? mesh.source[model.source[t]!]! : model.source[t]!)) };
  const cut = (by: InlaySizes, with_: PlugSizes | null, shapes?: (tools: Shaping) => Iterable<Shape>): InlayCut => cutInlay(engine, on, above, by, with_, { way, ...(shapes && { shapes }) });
  if (!seat || !plug) return cut(sizes, plug);
  const { mostAstray: _, mostLeft: __, ...older } = sizes;
  for (const attempt of [() => cut(sizes, plug, (tools) => clawShapes(tools, sizes, seat, plug, Math.fround(stand.at))), () => cut(older, null)]) {
    try {
      return attempt();
    } catch (e) {
      if (isFatal(e)) throw e;
    }
  }
  return cut(older, plug);
}
