/**
 * The joints of a figure whose things are known (owner, 2026-12-31: "default to taper split when possible, I don't want flat cut with a visible
 * seam"): the lines along which it comes apart in two with one clean cut each, the flattest first. A head comes off at the collar before its face
 * comes off its hair: the line round a neck is nearly flat, while that round hair which also lies on the collar goes up, down and through the neck.
 *
 * Each triangle belongs to a thing, or to no one: the face an earlier cut left. Every way to part the things in two groups is looked at whose border
 * is one closed line; where that runs over the face of an earlier cut it goes straight across.
 */
import { edgeLoopOnSkin, type EdgeLoopSizes } from './edgeLoop';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface NaturalJointSizes {
  /** No more groups of things than this are looked at on one part, the smallest first. */
  mostGroups: number;
  line: EdgeLoopSizes;
  /** A border with less than this length, mm, between two things is none: they touch in a speck. */
  leastMm: number;
  /** A closed line shorter than this, mm, goes round a speck beside the border and is not counted. */
  leastRingMm: number;
  /** A line further off flat than this share of its width is not one a taper with a flat face belongs to. */
  mostUneven: number;
  /** What hangs over the skin near a line, a cuff over a wrist: looked for within `stripMm` of the line and up to `reachMm` above it; where more than `mostShare` of that strip lies under something, it is no lip. */
  lip: { stripMm: number; reachMm: number; mostShare: number };
}
export interface NaturalJoint {
  /** The things on the side that comes off: the smaller one. */
  members: number[];
  line: Vec3[];
  /** The way those come off: square to the line on average. */
  way: Vec3;
  /** The line out from under what hangs over that one (`outFromUnder`), for where no good cut follows the line itself. */
  clear?: { line: Vec3[]; way: Vec3 };
  /** They lie higher than what stays. */
  above: boolean;
  /** From the lowest to the highest place of the line, mm, and how wide it is. */
  unevenMm: number;
  wideMm: number;
}

/** Places of a thing smaller than `leastMm2`, slivers that a cut along an evened line left on the wrong side of it, go to what lies round them, in place. The largest place of each thing stays. */
export function withoutCrumbs({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, leastMm2: number): void {
  const seen = new Uint8Array(of.length), places: { thing: number; list: number[]; mm2: number }[] = [], most = new Map<number, number>();
  for (let s = 0; s < of.length; s++) {
    if (seen[s] || of[s]! < 0) continue;
    const place = { thing: of[s]!, list: [s], mm2: 0 };
    seen[s] = 1;
    for (const t of place.list) { place.mm2 += triangleArea(p, x, t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !seen[o] && of[o] === place.thing) { seen[o] = 1; place.list.push(o); } } }
    places.push(place);
    most.set(place.thing, Math.max(most.get(place.thing) ?? 0, place.mm2));
  }
  const largest = Math.max(0, ...most.values());
  for (const q of places.filter((v) => v.mm2 < leastMm2).sort((a, b) => a.mm2 - b.mm2)) {
    // A thing that is only a crumb here is none of this part either; a whole thing that is small is a small thing of its own.
    if (q.mm2 === most.get(q.thing) && largest < leastMm2) continue;
    const by = new Map<number, number>();
    for (const t of q.list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o] !== q.thing && of[o]! >= 0) by.set(of[o]!, (by.get(of[o]!) ?? 0) + 1); }
    const to = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    for (const t of q.list) of[t] = to;
  }
}

/**
 * Each place of a thing that lies in several, two shoes, as a thing of its own, from `leastMm2` of skin on: each has a joint of its own. Gives the thing
 * that each of the new ones is, those of before first.
 */
export function byPlace({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, count: number, leastMm2: number): { of: Int32Array; thing: number[] } {
  const out = Int32Array.from(of, (i) => (i < 0 ? i : -2)), thing = Array.from({ length: count }, (_, i) => i), had = new Set<number>(), places: { list: number[]; i: number; mm2: number }[] = [];
  for (let s = 0; s < of.length; s++) {
    if (out[s] !== -2) continue;
    const list = [s], i = of[s]!;
    let mm2 = 0;
    out[s] = i;
    for (const t of list) { mm2 += triangleArea(p, x, t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && out[o] === -2 && of[o] === i) { out[o] = i; list.push(o); } } }
    places.push({ list, i, mm2 });
  }
  for (const { list, i, mm2 } of places.sort((a, b) => b.mm2 - a.mm2)) {
    if (had.has(i) && mm2 >= leastMm2) { for (const t of list) out[t] = thing.length; thing.push(i); }
    had.add(i);
  }
  return { of: out, thing };
}

/** The best plane through a closed line: square to the area it goes round. */
function lies(line: readonly Vec3[]): { way: Vec3; area: number; unevenMm: number } {
  const n = line.length, c = [0, 1, 2].map((k) => line.reduce((s, q) => s + q[k]! / n, 0)) as Vec3, a: Vec3 = [0, 0, 0];
  line.forEach((q, i) => { const r = line[(i + 1) % n]!, u = q.map((v, k) => v - c[k]!), w = r.map((v, k) => v - c[k]!); a[0] += (u[1]! * w[2]! - u[2]! * w[1]!) / 2; a[1] += (u[2]! * w[0]! - u[0]! * w[2]!) / 2; a[2] += (u[0]! * w[1]! - u[1]! * w[0]!) / 2; });
  const area = Math.hypot(...a), way = a.map((v) => v / (area || 1)) as Vec3, high = line.map((q) => q.reduce((s, v, k) => s + (v - c[k]!) * way[k]!, 0));
  return { way, area, unevenMm: Math.max(...high) - Math.min(...high) };
}

/**
 * What is left of `on` without the skin near its edge that lies under a lip of the rest: a wrist goes into its cuff, and the cuff hangs over it. Coming
 * off along `way`, the part would take the lip along or catch under it. Cut where the lip is seen to end, the strip under it stays behind, out of sight.
 * Null where nothing hangs over it, or over so much that it is no lip.
 */
function outFromUnder({ positions: p, indices: x }: TriMesh, near: Int32Array, on: Uint8Array, way: Vec3, { lip }: Pick<NaturalJointSizes, 'lip'>): Uint8Array | null {
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  // From the edge inward over the skin, as far as a lip hangs at most.
  const far = new Map<number, number>();
  let front: number[] = [];
  for (let t = 0; t < on.length; t++) if (on[t] && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && !on[o]; })) { far.set(t, 0); front.push(t); }
  while (front.length) {
    const next: number[] = [];
    for (const t of front) { const a = middle(t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || !on[o]) continue; const b = middle(o), d = far.get(t)! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d <= lip.stripMm && d < (far.get(o) ?? Infinity) - 1e-9) { far.set(o, d); next.push(o); } } }
    front = next;
  }
  const tree = new TriTree(p, x), left = on.slice();
  let hid = 0, all = 0, off = 0;
  for (const t of far.keys()) {
    const a = triangleArea(p, x, t), q = middle(t);
    let over = false;
    all += a;
    tree.ray(q, way, (o, mm, side) => { if (side < 0 && mm > 1e-4 && !on[o]) over = true; }, lip.reachMm, () => over);
    if (over) { left[t] = 0; hid += a; off++; }
  }
  return off && hid < lip.mostShare * all ? left : null;
}

/**
 * Every way to part the things in two groups that each hang together, each told by its group without the thing that touches most others: that group hangs together
 * without it, so only such groups are grown, the smallest first, `most` at most. Of a body with limbs those are few, where all groups there are double with each thing.
 */
export function groupsBeside(things: readonly number[], touches: (thing: number) => readonly number[], most: number): Set<number>[] {
  const hub = things.reduce((a, b) => (touches(b).length > touches(a).length ? b : a)), groups = things.filter((i) => i !== hub).map((i) => new Set([i])), had = new Set(groups.map((g) => [...g].join()));
  for (const group of groups) for (const i of group) for (const j of touches(i)) {
    if (j === hub || group.has(j) || groups.length >= most) continue;
    const next = new Set([...group, j].sort((a, b) => a - b)), key = [...next].join();
    if (!had.has(key)) { had.add(key); groups.push(next); }
  }
  return groups;
}

/** `of`: the thing of each triangle, -1 for the face of an earlier cut. `small`: things that stay on what they lie on. */
export function naturalJoints(mesh: TriMesh, near: Int32Array, of: Int32Array, small: readonly boolean[], sizes: NaturalJointSizes): NaturalJoint[] {
  const { positions: p, indices: x } = mesh, count = small.length, skin = new Float64Array(count), beside = Array.from({ length: count }, () => new Map<number, number>());
  const long = (t: number, k: number): number => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };
  for (let t = 0; t < of.length; t++) { const i = of[t]!; if (i < 0) continue; skin[i]! += triangleArea(p, x, t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!, j = o < 0 ? -1 : of[o]!; if (j >= 0 && j !== i) beside[i]!.set(j, (beside[i]!.get(j) ?? 0) + long(t, k)); } }
  // What is small goes with what it lies on.
  const on = small.map((_, i) => i);
  small.forEach((yes, i) => { if (yes) { const to = [...beside[i]!].filter(([j]) => !small[j]).sort((a, b) => b[1] - a[1])[0]?.[0]; if (to !== undefined) on[i] = to; } });
  const things = on.map((_, i) => i).filter((i) => on[i] === i && skin[i]! > 0), its = (i: number): number[] => on.flatMap((to, k) => (to === i && skin[k]! > 0 ? [k] : []));
  if (things.length < 2) return [];
  const touch = new Map(things.map((i) => [i, new Map<number, number>()]));
  for (const i of things) for (const k of its(i)) for (const [j, l] of beside[k]!) { const to = on[j]!; if (to !== i && touch.has(to)) touch.get(i)!.set(to, (touch.get(i)!.get(to) ?? 0) + l); }
  // The sides of triangles between two things, or between one and the face of an earlier cut.
  const sides: { a: number; b: number; i: number; j: number }[] = [];
  for (let t = 0; t < of.length; t++) { const i = of[t]! < 0 ? -1 : on[of[t]!]!; if (i < 0) continue; for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!, j = o < 0 || of[o]! < 0 ? -1 : on[of[o]!]!; if (j !== i) sides.push({ a: x[3 * t + k]!, b: x[3 * t + ((k + 1) % 3)]!, i, j }); } }
  const whole = (group: ReadonlySet<number>): boolean => { const first = [...group][0]!, seen = new Set([first]); for (const i of seen) for (const [j, l] of touch.get(i)!) if (group.has(j) && l >= sizes.leastMm) seen.add(j); return seen.size === group.size; };
  /** How many closed lines go round these, not counting those that lie on the face of an earlier cut all along. */
  const lines = (group: ReadonlySet<number>): number => {
    const next = new Map<number, { to: number; real: boolean }[]>(), far = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    for (const s of sides) if (group.has(s.i) && !(s.j >= 0 && group.has(s.j))) { const l = next.get(s.a); if (l) l.push({ to: s.b, real: s.j >= 0 }); else next.set(s.a, [{ to: s.b, real: s.j >= 0 }]); }
    let found = 0;
    for (const start of next.keys()) while (next.get(start)!.length) { let v = start, real = false, mm = 0; do { const side = next.get(v)?.pop(); if (!side) break; real ||= side.real; mm += far(v, side.to); v = side.to; } while (v !== start); if (real && mm >= sizes.leastRingMm) found++; }
    return found;
  };
  const groups = groupsBeside(things, (i) => [...touch.get(i)!].flatMap(([j, l]) => (l >= sizes.leastMm ? [j] : [])), sizes.mostGroups);
  const high = skin.map(() => 0);
  for (let t = 0; t < of.length; t++) if (of[t]! >= 0) high[of[t]!]! += triangleArea(p, x, t) * p[3 * x[3 * t]! + 2]!;
  const level = (list: readonly number[]): number => list.reduce((s, i) => s + high[i]!, 0) / (list.reduce((s, i) => s + skin[i]!, 0) || 1);
  const gone = Uint8Array.from(of, (i) => Number(i < 0)), cut = gone.includes(1) ? gone : null, out: NaturalJoint[] = [];
  for (const group of groups) {
    const others = new Set(things.filter((i) => !group.has(i)));
    if (!whole(group) || !whole(others) || lines(group) !== 1) continue;
    const mm2 = (g: ReadonlySet<number>): number => [...g].reduce((s, i) => s + its(i).reduce((a, k) => a + skin[k]!, 0), 0), off = mm2(group) <= mm2(others) ? group : others, members = [...off].flatMap(its).sort((a, b) => a - b), has = new Set(members);
    const mask = Uint8Array.from(of, (i) => Number(has.has(i))), loop = edgeLoopOnSkin(mesh, mask, sizes.line, cut, near);
    if (!loop) continue;
    const { way, area, unevenMm } = lies(loop.points), wideMm = 2 * Math.sqrt(area / Math.PI);
    // The edge goes round with the area on its left, so that seen from outside it turns the way its skin looks.
    if (unevenMm > sizes.mostUneven * wideMm) continue;
    const clear = outFromUnder(mesh, near, mask, way, sizes), edge = clear && edgeLoopOnSkin(mesh, clear, sizes.line, cut, near), bare = edge && lies(edge.points);
    out.push({ members, ...(bare && bare.area >= 0.5 * area && { clear: { line: edge.points, way: bare.way } }), line: loop.points, way, above: level(members) > level(things.flatMap(its).filter((i) => !has.has(i))), unevenMm, wideMm });
  }
  return out.sort((a, b) => a.unevenMm / a.wideMm - b.unevenMm / b.wideMm);
}
