/**
 * A band round a part, cut off as a ring of its own: the bead of another colour round the edge of a shell, with a groove where the two meet (CX-64).
 *
 * The line between the two goes round a whole side of the part, far from flat, and the part is solid behind it: no face lies across
 * it (`loopPlug` leaves the part, `cutAlongLoop` finds no floor). So the middle keeps all that lies behind it, as a plug that goes
 * through the ring: from the line the cut goes straight in, against the way the middle looks, for `edgeMm`, then inward at 45 degrees
 * for `lipMm`, and on through the part leaning inward by `leanDeg`, so that the skin of the band that curls under, toward what the
 * part is seated on, comes off with the ring. The ring is all that lies outside that wall. It goes on from behind, lies on the lip,
 * and is held between the middle and whatever the part is seated on; nothing of the wall hangs over anything else of it.
 *
 * A line between two colours runs into every groove that ends at it. The cut passes straight over such a place (`evenLine`): what lies
 * further than `offMm` from the line evened out over `straightMm` is left out. The colour beside the seam is put right after the cut.
 *
 * Above the line the cut goes on outward for `sheetMm` the way the groove opens there (`opensAt`), so that it leaves the skin in the
 * air between the two sides, and straight up from there.
 *
 * The hole of the ring is wider than the plug by the gap, square to the wall; only in a strip `ledgeMm` under the line the two touch,
 * so the seam on the skin stays where the line is and shows no gap. The middle is not changed by this, and the cut is checked as the
 * two fit exactly, before the hole is made wider.
 *
 * NOT TESTED in print: no fit is proven.
 */
import earcut from 'earcut';
import type { Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import { evenly, opensAt } from './curveCut';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { checkCut, type GateReport } from './gates';
import { connect, volume } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface BandCutSizes {
  /** From the line the wall goes straight in for this far, mm: the edge of the middle is this thick at least. */
  edgeMm: number;
  /** Then inward at 45 degrees for this far, mm: the lip the ring lies on. */
  lipMm: number;
  /** Under the lip the wall leans inward by this, degrees from the way. */
  leanDeg: number;
  /** The line is evened out over this length, mm, and its points further than `offMm` from that are left out: it passes straight over the end of a groove. */
  straightMm: number;
  offMm: number;
  /** Above the line the cut goes outward this far the way the groove opens, mm; it rises by `riseDeg` from flat at least. */
  sheetMm: number;
  riseDeg: number;
  /** Which way the groove opens is read from the skin within this far of the line, mm, and evened out over `evenMm` along it. */
  bandMm: number;
  evenMm: number;
  /** Room between the wall of the plug and the hole of the ring, square to the wall, mm. */
  gapMm: number;
  /** Under the line the two walls touch for this far, mm. */
  ledgeMm: number;
  /** The line is followed in steps of this length, mm, and in no more than `mostSteps`. */
  stepMm: number;
  mostSteps: number;
  /** The seam may lie this far from the line, mm. */
  nearMm: number;
  /** No more than this share of the line may have no seam within `nearMm`: where it goes over the face of an earlier cut there is no skin. */
  farShare: number;
  /** A ring smaller than this share of the part, or a middle smaller than it, is no cut. */
  leastShare: number;
}

export const BAND_CUT_SIZES: BandCutSizes = { edgeMm: 1.2, lipMm: 1.5, leanDeg: 25, straightMm: 12, offMm: 0.6, sheetMm: 3, riseDeg: 30, bandMm: 2, evenMm: 3, gapMm: 0.15, ledgeMm: 0.2, stepMm: 1, mostSteps: 480, nearMm: 1.5, farShare: 0.15, leastShare: 0.005 };

export interface BandCutPart { mesh: TriMesh & { source: Int32Array }; volumeMm3: number; /** 1: the ring that came off; -1: the middle. */ side: 1 | -1 }
export interface BandCut {
  /** The ring, then the middle. */
  parts: [BandCutPart, BandCutPart];
  /** The way the middle looks; the ring goes on against it... from behind. */
  way: Vec3;
  /** How far the seam on the skin lies from the line, at most, mm. */
  seamOffMm: number;
  /** Of the two as they fit exactly, before the hole was made wider. */
  gates: GateReport;
  /** Specks of the ring that hang on nothing once its hole is wider, left away, mm3. */
  lostMm3: number;
}

/** What is left over smaller than this is no part, mm3; a speck smaller than a printer lays down is left away (as in `curveCut`). */
const CRUMB_MM3 = 1e-3, SPECK_MM3 = 0.05;
/** The tool reaches this far beyond the part above and below, mm. */
const BEYOND_MM = 1;
/** The wall leans in no further than this share of the way from the line to its middle, seen along the way. */
const MOST_IN = 0.35;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * How far the points of the line lie from the seam the cut left on the skin of a part, at most among those that have it within `nearMm`,
 * and the share of them that have not. (The cut goes through the whole part, so it meets the skin behind the band as well: that is not asked.)
 */
function seamAlong({ positions: p, indices: x, source }: Local, line: readonly Vec3[], shown: (triangle: number) => boolean, nearMm: number): { most: number; farShare: number } {
  const skin = new Uint8Array(p.length / 3), seam: number[] = [];
  for (let t = 0; t < source.length; t++) if (source[t]! >= 0 && shown(source[t]!)) for (let k = 0; k < 3; k++) skin[x[3 * t + k]!] = 1;
  for (let t = 0; t < source.length; t++) if (source[t]! < 0) for (let k = 0; k < 3; k++) { const c = x[3 * t + k]!; if (skin[c] === 1) { skin[c] = 2; seam.push(c); } }
  let most = 0, far = 0;
  for (const q of line) {
    let least = Infinity;
    for (const c of seam) least = Math.min(least, (p[3 * c]! - q[0]) ** 2 + (p[3 * c + 1]! - q[1]) ** 2 + (p[3 * c + 2]! - q[2]) ** 2);
    if (Math.sqrt(least) > nearMm) far++;
    else most = Math.max(most, Math.sqrt(least));
  }
  return { most, farShare: far / line.length };
}

/** A closed solid through rings of as many points each, the first and the last flat across `w` and closed with a lid. */
function loft(engine: Engine, rings: Vec3[][], u: Vec3, v: Vec3): Manifold {
  const n = rings[0]!.length, p = new Float64Array(3 * n * rings.length), x: number[] = [];
  rings.forEach((ring, j) => ring.forEach((q, i) => p.set(q, 3 * (j * n + i))));
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n;
    x.push(a, c, b, b, c, d);
  }
  const lid = (j: number, flip: boolean): void => {
    const found = earcut(rings[j]!.flatMap((q) => [dot(q, u), dot(q, v)]));
    for (let t = 0; t < found.length; t += 3) x.push(j * n + found[t]!, j * n + found[t + (flip ? 2 : 1)]!, j * n + found[t + (flip ? 1 : 2)]!);
  };
  lid(0, false);
  lid(rings.length - 1, true);
  return new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: p, triVerts: Uint32Array.from(x) }));
}

/**
 * A closed line with what stands out of it taken back. Each point is held against the line evened out over `straightMm`; an evened
 * line lies inside every bend, so what counts is how much further off a point lies than the points round it do (the middle one of
 * them, each way). More than `offMm`, and the point goes to where the points round it would have it: the line passes over the end of
 * a groove as it runs beside it. Three times, as the evened line is pulled toward such a place at first. A point just under `offMm` stays
 * where it is, beside one that went, so in the end each such place is bridged by one smooth curve, from a third of `straightMm` before it
 * to as far behind it, in the directions the line has there: a step in the line would go down the whole wall of the cut.
 */
export function evenLine(line: readonly Vec3[], stepMm: number, most: number, straightMm: number, offMm: number): Vec3[] {
  let points = evenly(line, stepMm, most);
  const went = new Uint8Array(points.length), n = points.length, rounds = Math.max(1, Math.round((straightMm / stepMm) ** 2 / 2)), reach = Math.max(2, Math.round(straightMm / stepMm));
  for (let round = 0; round < 3 && straightMm > 0; round++) {
    let even = points, moved = 0;
    for (let r = 0; r < rounds; r++) even = even.map((q, i) => [0, 1, 2].map((k) => (even[(i + n - 1) % n]![k]! + 2 * q[k]! + even[(i + 1) % n]![k]!) / 4) as Vec3);
    const off = points.map((q, i) => [q[0] - even[i]![0], q[1] - even[i]![1], q[2] - even[i]![2]]);
    points = points.map((q, i): Vec3 => {
      const usual = [0, 1, 2].map((k) => { const round: number[] = []; for (let j = -reach; j <= reach; j++) round.push(off[(i + j + n * reach) % n]![k]!); return round.sort((x, y) => x - y)[reach]!; });
      if (Math.hypot(off[i]![0]! - usual[0]!, off[i]![1]! - usual[1]!, off[i]![2]! - usual[2]!) <= offMm) return q;
      moved++;
      went[i] = 1;
      return [even[i]![0] + usual[0]!, even[i]![1] + usual[1]!, even[i]![2] + usual[2]!];
    });
    if (!moved) break;
  }
  return bridged(points, went, Math.max(1, Math.round(straightMm / stepMm / 3)));
}

/** The stretches of a closed line marked in `went`, and `beside` points on each side of them, each as one smooth curve between what is left (Hermite, as long at its ends as an arc between the two directions has it). A stretch of more than a third of the line stays as it is. */
function bridged(points: readonly Vec3[], went: Uint8Array, beside: number): Vec3[] {
  const n = points.length, mark = went.map((_, i) => { for (let j = -beside; j <= beside; j++) if (went[(i + j + n) % n]) return 1; return 0; }), out = [...points], at = (i: number): Vec3 => points[((i % n) + n) % n]!;
  for (let i = 0; i < n; i++) {
    if (!mark[i] || mark[(i + n - 1) % n]) continue;
    let count = 1;
    while (count < n && mark[(i + count) % n]) count++;
    if (count > n / 3) continue;
    const a = at(i - 1), b = at(i + count), from = at(i - 1 - beside), to = at(i + count + beside);
    const d0 = unit([a[0] - from[0], a[1] - from[1], a[2] - from[2]]), d1 = unit([to[0] - b[0], to[1] - b[1], to[2] - b[2]]);
    const long = (2 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) / (1 + Math.sqrt(Math.max(0, 1 + dot(d0, d1)) / 2));
    for (let k = 0; k < count; k++) {
      const t = (k + 1) / (count + 1), t2 = t * t, t3 = t2 * t, p = 2 * t3 - 3 * t2 + 1, q = 3 * t2 - 2 * t3, r = (t3 - 2 * t2 + t) * long, s = (t3 - t2) * long;
      out[(i + k) % n] = [0, 1, 2].map((c) => p * a[c]! + q * b[c]! + r * d0[c]! + s * d1[c]!) as Vec3;
    }
  }
  return out;
}

/**
 * Cuts the band outside a closed line on the skin of a part off as a ring. `way`: the way the middle looks, out of the part; the ring
 * is what lies outside the line seen along it. Throws a `MeshError` where no ring comes off.
 */
export function cutBand(engine: Engine, mesh: TriMesh, loop: readonly Vec3[], way: Vec3, sizes: BandCutSizes = BAND_CUT_SIZES): BandCut {
  const drawn = loop.filter((q, i) => Math.hypot(...q.map((c, k) => c - loop[(i + 1) % loop.length]![k]!)) > 1e-6);
  if (drawn.length < 6 || !drawn.every((q) => q.every(Number.isFinite)) || !(Math.hypot(...way) > 0)) throw new MeshError('bad-pick', 'The line round the band is not a closed line.');
  const w = unit(way), u = unit(cross(w, Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(w, u);
  let points = evenLine(drawn, sizes.stepMm, sizes.mostSteps, sizes.straightMm, sizes.offMm);
  const flat = (q: Vec3): [number, number] => [dot(q, u), dot(q, v)];
  // Counter-clockwise seen against the way: then inward is to the left.
  if (points.reduce((s, q, i) => { const [a, b] = flat(q), [c, d] = flat(points[(i + 1) % points.length]!); return s + a * d - b * c; }, 0) < 0) points = [...points].reverse();
  const n = points.length, model = connect(mesh), shown = (triangle: number): boolean => model.source[triangle] !== -1;
  return withSolids((own) => {
    const { originalId, bodies } = prepare(engine, model, own);
    const near = new TriTree(model.positions, model.indices).nearestTriangle(...points[0]!), home = bodies.find((b) => b.part.source.includes(near)) ?? bodies[0]!;
    if (!(home.volume > 0)) throw new MeshError('bad-pick', 'This line lies on a hollow space, not on the part.');
    // Inward across the line, seen along the way, evened out.
    let inward = points.map((_, i): Vec3 => { const [a, b] = flat(points[(i + n - 1) % n]!), [c, d] = flat(points[(i + 1) % n]!), l = Math.hypot(c - a, d - b) || 1; return [0, 1, 2].map((k) => (-(d - b) * u[k]! + (c - a) * v[k]!) / l) as Vec3; });
    const evened = (list: Vec3[], rounds: number): Vec3[] => { for (let r = 0; r < rounds; r++) list = list.map((m, i) => unit([0, 1, 2].map((k) => list[(i + n - 1) % n]![k]! + 2 * m[k]! + list[(i + 1) % n]![k]!) as Vec3)); return list; };
    inward = evened(inward, 4);
    // The sheet above the line: the way the groove opens, never inward, and rising.
    const least = Math.tan((sizes.riseDeg * Math.PI) / 180), rounds = Math.max(1, Math.round(sizes.evenMm / sizes.stepMm)) * 2;
    const opens = evened(opensAt(home.part, points, sizes.bandMm, (t) => shown(t)).map((d, i): Vec3 => {
      const out = Math.max(0, -dot(d, inward[i]!)), up = Math.max(dot(d, w), least * out, 0.05);
      return unit([0, 1, 2].map((k) => up * w[k]! - out * inward[i]![k]!) as Vec3);
    }), rounds);
    let top = -Infinity, bottom = Infinity;
    for (let i = 0; i < home.part.positions.length; i += 3) { const h = home.part.positions[i]! * w[0] + home.part.positions[i + 1]! * w[1] + home.part.positions[i + 2]! * w[2]; top = Math.max(top, h); bottom = Math.min(bottom, h); }
    top += sizes.sheetMm + BEYOND_MM;
    bottom -= BEYOND_MM + sizes.edgeMm + sizes.lipMm;
    // Under the lip the wall leans inward down to where the part ends, and goes straight on from there.
    const lean = Math.tan((Math.min(Math.max(sizes.leanDeg, 0), 40) * Math.PI) / 180), cos = Math.cos(Math.atan(lean));
    // No further in than a share of the way to the middle, so that the wall never meets itself.
    const centre = points.reduce((m, q) => [m[0]! + dot(q, u) / n, m[1]! + dot(q, v) / n], [0, 0]), room = MOST_IN * Math.min(...points.map((q) => Math.hypot(dot(q, u) - centre[0]!, dot(q, v) - centre[1]!)));
    const deep = (i: number): number => Math.min(dot(points[i]!, w) - (sizes.edgeMm + sizes.lipMm) - (bottom + BEYOND_MM / 2), Math.max(room - sizes.lipMm, 0) / Math.max(lean, 1e-6));
    /** A point of the wall: so far inward of point `i` of the line and so far above it. */
    const at = (i: number, r: number, h: number): Vec3 => [0, 1, 2].map((k) => points[i]![k]! + r * inward[i]![k]! + h * w[k]!) as Vec3;
    const level = (ring: Vec3[], h: number): Vec3[] => ring.map((q) => { const d = h - dot(q, w); return [0, 1, 2].map((k) => q[k]! + d * w[k]!) as Vec3; });
    const ringOf = (profile: [number, number][]): Vec3[][] => {
      const sheet = points.map((q, i) => [0, 1, 2].map((k) => q[k]! + sizes.sheetMm * opens[i]![k]!) as Vec3), rings = [level(sheet, top), sheet, ...profile.map(([r, h]) => points.map((_, i) => at(i, r, h)))];
      const [r0, h0] = profile.at(-1)!, leaned = points.map((_, i) => at(i, r0 + lean * Math.max(deep(i), 0), h0 - Math.max(deep(i), 0)));
      return [...rings, leaned, level(leaned, bottom)];
    };
    const e = sizes.edgeMm, s = sizes.lipMm, g = Math.max(sizes.gapMm, 0), ledge = Math.min(sizes.ledgeMm, e / 2), drop = (g * (Math.SQRT2 - 1 / cos)) / (1 - lean);
    const tool = own(loft(engine, ringOf([[0, 0], [0, -e], [s, -e - s]]), u, v));
    if (!(tool.volume() > 0)) throw new MeshError('cut-failed', 'The line round the band turns too sharply to cut along it.');
    const pieces = (m: Manifold): Manifold[] => m.decompose().map(own).sort((a, b) => b.volume() - a.volume());
    const [inside, outside] = home.solid().split(tool).map(own) as [Manifold, Manifold], within = pieces(inside), beside = pieces(outside);
    const none = new MeshError('cut-failed', 'No band comes off along this line: there is nothing of the part outside it, or nothing inside.');
    if (!within.length || !beside.length) throw none;
    // The middle is one piece; what else lies inside the wall and hangs on the ring goes with the ring.
    const middle = within[0]!, rings = pieces(own(engine.Manifold.union([...within.slice(1), ...beside])));
    if (!rings.length || rings[0]!.volume() < sizes.leastShare * home.volume || middle.volume() < sizes.leastShare * home.volume) throw none;
    if (rings.some((q, i) => i > 0 && q.volume() > CRUMB_MM3)) {
      // What does not hang on the ring hangs on the middle, or the band is in pieces.
      const all = pieces(own(engine.Manifold.union([middle, ...rings.slice(1)])));
      if (all.some((q, i) => i > 0 && q.volume() > CRUMB_MM3)) throw new MeshError('cut-failed', 'The band would come off in several pieces: something else goes through it.');
      return finish(all[0]!, rings[0]!);
    }
    return finish(middle, rings[0]!);

    function finish(mid: Manifold, ring: Manifold): BandCut {
      const others = bodies.filter((b) => b !== home).map((b) => b.part), kept = read(mid, originalId), exact = read(ring, originalId);
      const gates = checkCut(model, [exact, concat([kept, ...others])], null, false);
      if (!gates.passed) throw new MeshError('cut-failed', `The cut did not pass its checks (${gates.failed.join(', ')}).`);
      const { most: seamOffMm, farShare } = seamAlong(exact, points, (t) => shown(t), sizes.nearMm);
      if (!(farShare <= sizes.farShare)) throw new MeshError('cut-failed', 'The cut cannot follow this line: the skin is not cut along it. Is the line on the skin, in the groove between the two?');
      let holed = exact, lostMm3 = 0;
      if (g > 0) {
        const room = own(loft(engine, ringOf([[0, 0], [0, -ledge], [-g, -ledge - g], [-g, -e - g * (Math.SQRT2 - 1)], [s + drop - g * Math.SQRT2, -e - s - drop]]), u, v)), left = pieces(own(ring.subtract(room)));
        lostMm3 = left.slice(1).reduce((sum, q) => sum + q.volume(), 0);
        if (!left.length || left.some((q, i) => i > 0 && q.volume() > SPECK_MM3)) throw new MeshError('cut-failed', 'The hole of the ring could not be made wider than what goes through it.');
        holed = read(left[0]!, originalId);
        if (!checkMesh(engine, holed).ready) throw new MeshError('cut-failed', 'The hole of the ring could not be made wider than what goes through it.');
      }
      const part = (m: Local, side: 1 | -1): BandCutPart => ({ mesh: { ...m, source: m.source.map((q) => (q < 0 ? -1 : model.source[q]!)) }, volumeMm3: volume(m), side });
      return { parts: [part(holed, 1), part(concat([kept, ...others]), -1)], way: w, seamOffMm, gates, lostMm3 };
    }
  });
}
