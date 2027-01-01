/**
 * A limb that comes out of something of another colour, an arm out of a shell or a sleeve, is best cut where it goes in: the seam lies
 * along the edge of the colour, where a line is expected anyway, and no stub of the limb is left standing on the body. A flat cut at the
 * narrowest place lies out in the open instead.
 *
 * From the joint the limb's own colour is followed onto the body. Where another colour begins the edge is given; where the colour goes
 * on (the skin of a shoulder that runs on to the neck between two halves of a shell) it is closed off along the shortest line across,
 * found as the smallest cut between the joint and what lies out of reach, a line near the joint counting a little less than one far
 * from it. Only when most of the edge then lies along a change of colour is it a better place than the flat cut.
 *
 * A tail that comes out from under a shell is of the body's colour, and the rim of the shell lies over its root: there only the part
 * of the edge under the rim lies at a change of colour, and the rest is the shortest line across the tail's own colour under it. That
 * is still where the tail goes in, so less of a tail's edge has to lie along a change of colour (`tailColourShare`); cut flat further
 * out instead, its root would stay on the shell.
 *
 * `limbLoop` gives the line to cut along and the way the limb comes off. A limb that lies against what it comes out of, a curled tail
 * against the back of a shell, has its edge in a groove: its skin leans out over the line nearly all round, and a cut closed straight
 * above the line would go through the limb itself. Such a limb is cut on outward through the groove, as the rim of a shell is.
 *
 * Where the edge was closed across the limb's own colour, that colour goes on beyond it. When it soon ends (the root of a tail that
 * runs on under the rim of a shell and ends in a cap there, not in the body), what lies beyond is the limb's root, and it comes off
 * with the limb as a foot: the cut takes what lies inside points round the root with the piece (`cutAlongLoop`, `foot`). A colour
 * that goes on over the body is no root, and stays.
 */
import { SmallestCut } from './minCut';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { planeOf } from './seam';
import type { TriMesh, Vec3 } from './types';
import type { Limb } from './limbs';
import { edgeLoop, wayOffLoop, type EdgeLoop, type EdgeLoopSizes } from './edgeLoop';
import { smoothOutline, withoutHoles } from './partPlan';

export interface LimbEdgeSizes {
  /** How far from the middle of the joint the limb's colour is followed onto the body, in times the radius of the joint. */
  reach: number;
  /** Of the edge that comes of it, at least this share lies along a change of colour. Less, and the limb is cut flat. */
  leastColourShare: number;
  /** What is taken of the body with the limb has at most this many times the skin of the limb. */
  mostStub: number;
  /** A line across the limb's own colour counts this much more at the end of the reach than at the joint. */
  farther: number;
  /** Teeth in the edge smaller than this are smoothed away, mm. */
  outlineMm: number;
}

export interface LimbLoopSizes extends LimbEdgeSizes {
  /** Of the edge of a tail at least this share lies along a change of colour, in place of `leastColourShare`: the rim of a shell lies over a part of its root only. */
  tailColourShare: number;
  /** The line that is made of the edge. */
  loop: EdgeLoopSizes;
  /** A limb whose skin leans out over more than this share of the line lies in a groove there, and is cut on outward through it. */
  grooveShare: number;
  /** What the limb's colour goes on for beyond its edge is its root when it has at most this many times the skin of the limb; more is the body. */
  rootMost: number;
  /** How many points are kept round a root, and how far outside its skin they lie, mm. */
  rootPoints: number;
  rootOutMm: number;
  /** The foot ends at the plane through the line where the root's colour ends, this far beyond it: a share of the root's size (the side of a square with as much skin). */
  rootLift: number;
  /** Skin of another colour inside the foot, of this much or more, mm2, is left out by a plane before it, when that costs at most `rootSpare` of the root's own skin; at most `rootPlanes` planes. */
  rootOtherMm2: number;
  rootSpare: number;
  rootPlanes: number;
  /** A foot fitted plane by plane is taken when it has at most this share of the wrong skin; skin of the root counts this many times that of others in it. */
  rootBetter: number;
  rootDear: number;
}

export interface LimbLoop {
  /** The limb with what of the body comes off with it. */
  edge: LimbEdge;
  /** The line to cut along, round the limb where it goes in. */
  loop: EdgeLoop;
  /** The way the limb comes off: its flat floor lies across it. */
  way: Vec3;
  /** How much of the line the skin of the limb leans out over, 0 to 1. */
  awayShare: number;
  /** The line lies in a groove between the limb and what it lies against: the cut goes on outward through it, in place of a collar and a lid over the line. */
  groove: boolean;
  /** The limb's root beyond the line, in its own colour, when it has one: 1 for each of its triangles, and its skin, mm2. */
  root: Uint8Array | null;
  rootMm2: number;
  /** Points round the root: what lies inside what they span, and is joined to the limb, comes off with the limb. */
  foot: Vec3[] | null;
}

/**
 * Where a limb is cut off along the edge of the colour it goes into: the line, the way it comes off, and whether through a groove.
 * Null when it has no such edge, or the edge gives no line; the limb is then cut flat.
 */
export function limbLoop(mesh: TriMesh, paint: Uint8Array, limb: Pick<Limb, 'kind' | 'triangles' | 'plane' | 'neckMm2'>, sizes: LimbLoopSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): LimbLoop | null {
  const edge = limbAtColour(mesh, paint, limb, limb.kind === 'tail' ? { ...sizes, leastColourShare: Math.min(sizes.leastColourShare, sizes.tailColourShare) } : sizes, near);
  const loop = edge && edgeLoop(mesh, edge.triangles, sizes.loop, null, null, near);
  if (!edge || !loop) return null;
  const { way, awayShare } = wayOffLoop(mesh, loop, edge.triangles, limb.plane.normal, sizes.loop), root = edge.openMm > 0 ? rootOf(mesh, paint, limb.triangles, edge.triangles, sizes, near) : null;
  return { edge, loop, way, awayShare, groove: awayShare > sizes.grooveShare, root: root?.triangles ?? null, rootMm2: root?.areaMm2 ?? 0, foot: root?.points ?? null };
}

/**
 * Of what points span, the side of a plane its normal points to, from `atMm` along the normal on: the points on that side, and those
 * where the lines between two points go through the plane (of these the farthest each way in the plane, `FOOT_RIM` ways). Null when
 * too little is left to span anything.
 */
const FOOT_RIM = 48;
const unit3 = (q: Vec3): Vec3 => { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l]; };

export function footAbove(points: readonly Vec3[], normal: Vec3, atMm: number): Vec3[] | null {
  const h = points.map((q) => q[0] * normal[0] + q[1] * normal[1] + q[2] * normal[2] - atMm), kept: Vec3[] = points.filter((_, i) => h[i]! >= 0);
  if (kept.length === points.length) return [...points];
  const through: Vec3[] = [];
  for (let i = 0; i < points.length; i++) if (h[i]! >= 0) for (let j = 0; j < points.length; j++) if (h[j]! < 0) {
    const s = h[i]! / (h[i]! - h[j]!), a = points[i]!, b = points[j]!;
    through.push([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), a[2] + s * (b[2] - a[2])]);
  }
  if (through.length) {
    const l = Math.hypot(...normal) || 1, w = normal.map((v) => v / l) as Vec3, side: Vec3 = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = unit3([w[1] * side[2] - w[2] * side[1], w[2] * side[0] - w[0] * side[2], w[0] * side[1] - w[1] * side[0]]), v: Vec3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const rim = new Set<number>();
    for (let k = 0; k < FOOT_RIM; k++) {
      const c = Math.cos((2 * Math.PI * k) / FOOT_RIM), s = Math.sin((2 * Math.PI * k) / FOOT_RIM), d: Vec3 = [c * u[0] + s * v[0], c * u[1] + s * v[1], c * u[2] + s * v[2]];
      let far = -Infinity, at = 0;
      through.forEach((q, i) => { const g = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (g > far) [far, at] = [g, i]; });
      rim.add(at);
    }
    for (const i of rim) kept.push(through[i]!);
  }
  return kept.length >= 4 ? kept : null;
}

/** The skin of a limb's root beyond its edge: what its colour goes on for there, when that is little. Null when there is none, or the colour goes on over the body. */
function rootSkin(mesh: TriMesh, paint: Uint8Array, limb: Uint8Array, taken: Uint8Array, rootMost: number, near: Int32Array): { triangles: Uint8Array; areaMm2: number; list: number[] } | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, by = new Map<number, number>();
  let limbMm2 = 0;
  for (let t = 0; t < n; t++) if (limb[t]) { const a = triangleArea(p, x, t); limbMm2 += a; if (paint[t] !== 255) by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + a); }
  let colour = -1, most = 0;
  for (const [c, a] of by) if (a > most) [colour, most] = [c, a];
  if (colour < 0) return null;
  // From the edge on, through the limb's colour; given up as soon as it is more than a root.
  const triangles = new Uint8Array(n), todo: number[] = [];
  let areaMm2 = 0;
  const take = (t: number): void => {
    if (t < 0 || taken[t] || triangles[t] || paint[t] !== colour) return;
    triangles[t] = 1;
    areaMm2 += triangleArea(p, x, t);
    todo.push(t);
  };
  for (let t = 0; t < n; t++) if (taken[t] && paint[t] === colour) for (let k = 0; k < 3; k++) take(near[3 * t + k]!);
  for (let i = 0; i < todo.length; i++) {
    if (areaMm2 > rootMost * limbMm2) return null;
    for (let k = 0; k < 3; k++) take(near[3 * todo[i]! + k]!);
  }
  return todo.length < 4 || areaMm2 > rootMost * limbMm2 ? null : { triangles, areaMm2, list: todo };
}
/**
 * All of a tail that is to be seen, for a click on it: out to where another colour begins, and with its root beyond the shortest line
 * across, where its colour soon ends (under the rim of a shell, against a belly). Null where `limbAtColour` gives nothing.
 */
export function wholeTail(mesh: TriMesh, paint: Uint8Array, limb: Pick<Limb, 'triangles' | 'plane' | 'neckMm2'>, sizes: LimbEdgeSizes & Pick<LimbLoopSizes, 'tailColourShare' | 'rootMost'>, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): Uint8Array | null {
  const edge = limbAtColour(mesh, paint, limb, { ...sizes, leastColourShare: Math.min(sizes.leastColourShare, sizes.tailColourShare) }, near), root = edge && edge.openMm > 0 ? rootSkin(mesh, paint, limb.triangles, edge.triangles, sizes.rootMost, near) : null;
  if (!edge || !root) return edge?.triangles ?? null;
  return edge.triangles.map((v, t) => v || root.triangles[t]!);
}

/** The root of a limb beyond its edge, and points round it: the root lies inside what they span. Null when it has none. */
function rootOf(mesh: TriMesh, paint: Uint8Array, limb: Uint8Array, taken: Uint8Array, sizes: Pick<LimbLoopSizes, 'rootMost' | 'rootPoints' | 'rootOutMm' | 'rootLift' | 'rootPlanes' | 'rootOtherMm2' | 'rootSpare' | 'rootBetter' | 'rootDear'>, near: Int32Array): { triangles: Uint8Array; areaMm2: number; points: Vec3[] } | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, skin = rootSkin(mesh, paint, limb, taken, sizes.rootMost, near);
  if (!skin) return null;
  const { triangles, areaMm2, list: todo } = skin;
  // The root's farthest point each way, ways spread evenly over the ball, and a little beyond it: no skin of the root is left outside.
  const count = Math.max(8, Math.round(sizes.rootPoints)), golden = Math.PI * (3 - Math.sqrt(5)), points: Vec3[] = [], seen = new Set<number>();
  for (let i = 0; i < count; i++) {
    const z = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - z * z), d: Vec3 = [r * Math.cos(golden * i), r * Math.sin(golden * i), z];
    let far = -Infinity, at = -1;
    for (const t of todo) for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!, h = p[3 * v]! * d[0] + p[3 * v + 1]! * d[1] + p[3 * v + 2]! * d[2];
      if (h > far) [far, at] = [h, v];
    }
    if (!seen.has(at)) seen.add(at);
    points.push([p[3 * at]! + sizes.rootOutMm * d[0], p[3 * at + 1]! + sizes.rootOutMm * d[1], p[3 * at + 2]! + sizes.rootOutMm * d[2]]);
  }
  if (seen.size < 4) return null;
  // Where the root ends on the skin, the sides it has to anything but the limb, it lies against what it grew out of: the foot ends
  // at the plane through that line.
  const ends: Vec3[] = [];
  for (const t of todo) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && (triangles[o] || taken[o])) continue;
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    ends.push([(p[a]! + p[b]!) / 2, (p[a + 1]! + p[b + 1]!) / 2, (p[a + 2]! + p[b + 2]!) / 2]);
  }
  if (ends.length < 6) return { triangles, areaMm2, points };
  const { plane } = planeOf(ends);
  let sum = 0;
  for (const t of todo) for (let k = 0; k < 3; k++) { const v = 3 * x[3 * t + k]!; sum += ((p[v]! - plane.point[0]) * plane.normal[0] + (p[v + 1]! - plane.point[1]) * plane.normal[1] + (p[v + 2]! - plane.point[2]) * plane.normal[2]) * triangleArea(p, x, t); }
  // The side the root lies on.
  const side = (sum > 0 ? plane.normal : plane.normal.map((v) => -v)) as Vec3, cut = footAbove(points, side, side[0] * plane.point[0] + side[1] * plane.point[1] + side[2] * plane.point[2] - sizes.rootLift * Math.sqrt(areaMm2));
  if (!cut) return null;
  // The foot takes the root, not its neighbours: where skin of another colour lies inside what the points span (the rim of the shell
  // over the root), the foot ends at a plane before that skin, as long as that costs little of the root's own skin.
  const ways: Vec3[] = Array.from({ length: count }, (_, i): Vec3 => { const z = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - z * z); return [r * Math.cos(golden * i), r * Math.sin(golden * i), z]; });
  const mid = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3, at = (q: Vec3, d: Vec3): number => q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
  const middle: Vec3 = [0, 0, 0];
  for (const t of todo) { const c = mid(t), a = triangleArea(p, x, t) / areaMm2; for (let k = 0; k < 3; k++) middle[k]! += a * c[k]!; }
  // Skin near the root that is not the limb's: only that can lie inside.
  let reach = 0;
  for (const q of points) reach = Math.max(reach, Math.hypot(q[0] - middle[0], q[1] - middle[1], q[2] - middle[2]));
  const others: number[] = [];
  for (let t = 0; t < n; t++) if (!triangles[t] && !taken[t] && paint[t] !== 255) { const c = mid(t); if (Math.hypot(c[0] - middle[0], c[1] - middle[1], c[2] - middle[2]) <= reach) others.push(t); }
  const insideOf = (q: readonly Vec3[]): ((c: Vec3) => boolean) => { const most = ways.map((d) => Math.max(...q.map((v) => at(v, d)))); return (c) => ways.every((d, i) => at(c, d) <= most[i]!); };
  let foot = cut;
  const tried = new Set<number>();
  for (let pass = 0; pass < sizes.rootPlanes; pass++) {
    const inside = insideOf(foot);
    const groups = new Map<number, { area: number; sum: Vec3; list: number[] }>();
    for (const t of others) {
      if (tried.has(paint[t]!)) continue;
      const c = mid(t);
      if (!inside(c)) continue;
      const a = triangleArea(p, x, t), g = groups.get(paint[t]!) ?? { area: 0, sum: [0, 0, 0] as Vec3, list: [] };
      g.area += a; g.list.push(t);
      for (let k = 0; k < 3; k++) g.sum[k]! += a * c[k]!;
      groups.set(paint[t]!, g);
    }
    const [key, group] = [...groups].sort((a, b) => b[1].area - a[1].area)[0] ?? [];
    if (key === undefined || !group || group.area < sizes.rootOtherMm2) break;
    tried.add(key);
    const to: Vec3 = [group.sum[0] / group.area - middle[0], group.sum[1] / group.area - middle[1], group.sum[2] / group.area - middle[2]], l = Math.hypot(...to);
    if (!(l > 1e-6)) continue;
    const d: Vec3 = [to[0] / l, to[1] / l, to[2] / l], stop = Math.min(...group.list.map((t) => Math.min(...[0, 1, 2].map((k) => { const v = 3 * x[3 * t + k]!; return p[v]! * d[0] + p[v + 1]! * d[1] + p[v + 2]! * d[2]; }))));
    let lost = 0;
    for (const t of todo) if (at(mid(t), d) > stop) lost += triangleArea(p, x, t);
    if (lost > sizes.rootSpare * areaMm2) continue;
    const less = footAbove(foot, d.map((v) => -v) as Vec3, -stop);
    if (!less) break;
    foot = less;
  }
  // That plane runs askew where the root ends against several things at once (the belly in front of it, the rim of a shell beside it),
  // and a strip of the root then stays on the body in its own color, to be seen. So the foot is also fitted from all that the points
  // span: plane by plane, each time the one that leaves out the most skin of others for the least of the root. It is taken when it
  // leaves no more of the root on the body and takes no more of others along, and both together are less by `rootBetter` at least.
  const size = (list: readonly number[]): number => list.reduce((sum, t) => sum + triangleArea(p, x, t), 0);
  const astray = (q: readonly Vec3[]): { left: number[]; taken: number[] } => { const inside = insideOf(q); return { left: todo.filter((t) => !inside(mid(t))), taken: others.filter((t) => inside(mid(t))) }; };
  let fitted: readonly Vec3[] = points, now = astray(fitted);
  for (let pass = 0; pass < sizes.rootPlanes; pass++) {
    const out = new Set(now.left), along = [...now.taken.map((t) => [t, 1] as const), ...todo.filter((t) => !out.has(t)).map((t) => [t, -sizes.rootDear] as const)].map(([t, sign]) => ({ c: mid(t), worth: sign * triangleArea(p, x, t) }));
    let gain = sizes.rootOtherMm2, d: Vec3 | null = null, stop = 0;
    for (const w of ways) {
      let sum = 0;
      for (const q of along.map(({ c, worth }) => ({ h: at(c, w), worth })).sort((a, b) => b.h - a.h)) { sum += q.worth; if (sum > gain) [gain, d, stop] = [sum, w, q.h]; }
    }
    const less = d && footAbove(fitted, d.map((v) => -v) as Vec3, -stop + 1e-4);
    if (!less) break;
    fitted = less;
    now = astray(fitted);
  }
  const was = astray(foot), [left, along, leftWas, alongWas] = [size(now.left), size(now.taken), size(was.left), size(was.taken)];
  return { triangles, areaMm2, points: left <= leftWas && along <= alongWas && left + along <= sizes.rootBetter * (leftWas + alongWas) ? [...fitted] : foot };
}

export interface LimbEdge {
  /** 1 for each triangle of the limb with what of the body comes off with it. */
  triangles: Uint8Array;
  /** How much of its edge lies along a change of colour, and how much through the limb's own colour, mm. */
  colourMm: number;
  openMm: number;
  /** Skin of the body that comes off with the limb, mm2. */
  stubMm2: number;
}

/**
 * The limb with its stub, out to where another colour begins on the body; null when there is no such edge near the joint (a limb of the
 * colour of the body, or one whose joint lies at a change of colour already) and the flat cut stays. `paint`: a colour for each
 * triangle, 255 for none.
 */
export function limbAtColour(mesh: TriMesh, paint: Uint8Array, limb: Pick<Limb, 'triangles' | 'plane' | 'neckMm2'>, sizes: LimbEdgeSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): LimbEdge | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, on = limb.triangles;
  const side = (t: number, k: number): number => {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    return Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
  };
  // The colour of the limb where it joins the body, and how much of the joint lies at a change of colour as it is.
  const ring = new Map<number, number>();
  let around = 0, changes = 0;
  for (let t = 0; t < n; t++) {
    if (!on[t] || paint[t] === 255) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || on[o]) continue;
      const l = side(t, k);
      ring.set(paint[t]!, (ring.get(paint[t]!) ?? 0) + l);
      around += l;
      if (paint[o] !== 255 && paint[o] !== paint[t]) changes += l;
    }
  }
  let colour = -1, most = 0;
  for (const [c, l] of ring) if (l > most) [colour, most] = [c, l];
  // The joint lies at a change of colour as it is: the flat cut is hidden there already.
  if (colour < 0 || changes >= sizes.leastColourShare * around) return null;
  const reachMm = sizes.reach * Math.sqrt(limb.neckMm2 / Math.PI), from = limb.plane.point;
  const far = (t: number): number => {
    let d = 0;
    for (let k = 0; k < 3; k++) {
      let m = 0;
      for (let j = 0; j < 3; j++) m += p[3 * x[3 * t + j]! + k]! / 3;
      d += (m - from[k]!) ** 2;
    }
    return Math.sqrt(d);
  };
  // What of the body has the limb's colour, joined to the limb and within reach: numbered, in the order found.
  const node = new Int32Array(n).fill(-1), list: number[] = [], dist: number[] = [];
  const take = (t: number): void => {
    if (node[t]! >= 0 || on[t] || paint[t] !== colour) return;
    const d = far(t);
    if (d > reachMm) return;
    node[t] = list.length;
    list.push(t);
    dist.push(d);
  };
  for (let t = 0; t < n; t++) if (on[t]) for (let k = 0; k < 3; k++) { const q = near[3 * t + k]!; if (q >= 0) take(q); }
  for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const q = near[3 * list[i]! + k]!; if (q >= 0) take(q); }
  if (!list.length) return null;
  // The smallest cut between the limb and what lies out of reach. What it costs to cut between two triangles: the length of their edge.
  const net = new SmallestCut(list.length, 2 * list.length);
  const weight = (d: number): number => 1 + (sizes.farther * d) / reachMm;
  list.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const q = near[3 * t + k]!;
      if (q < 0) continue;
      if (on[q]) net.tie(i, Infinity, 0);
      else if (node[q]! >= 0) { if (node[q]! > i) { const c = side(t, k) * weight((dist[i]! + dist[node[q]!]!) / 2); net.join(i, node[q]!, c, c); } }
      else if (paint[q] === colour) net.tie(i, 0, side(t, k) * weight(reachMm));
    }
  });
  const mine = net.run(), raw = on.slice();
  list.forEach((t, i) => { if (mine[i]) raw[t] = 1; });
  // Judged as the cut found it: smoothing moves the edge a little off the line where the colours meet, and it is still that line.
  let colourMm = 0, openMm = 0, stubMm2 = 0, limbMm2 = 0;
  for (let t = 0; t < n; t++) {
    if (!raw[t]) continue;
    const a = triangleArea(p, x, t);
    if (on[t]) limbMm2 += a;
    else stubMm2 += a;
    for (let k = 0; k < 3; k++) {
      const q = near[3 * t + k]!;
      if (q < 0 || raw[q]) continue;
      if (paint[q] !== paint[t] && paint[q] !== 255 && paint[t] !== 255) colourMm += side(t, k);
      else openMm += side(t, k);
    }
  }
  if (!stubMm2 || colourMm < sizes.leastColourShare * (colourMm + openMm) || stubMm2 > sizes.mostStub * limbMm2) return null;
  const out = withoutHoles(mesh, smoothOutline(mesh, raw, sizes.outlineMm, near), near);
  // Smoothing must not let go of the limb itself.
  on.forEach((v, t) => { if (v) out[t] = 1; });
  return { triangles: out, colourMm, openMm, stubMm2 };
}
