/**
 * Opens a printable gap where a separate thing (an arm, something held) touches the body. The thing moves as a whole: its shift runs out
 * smoothly to nothing where it stays attached, so it keeps its shape. The two open places are closed with one smooth skin, the thing's
 * a copy of the body's, shifted. All work is on a copy: a MeshError leaves the caller's model as it was.
 */
import { roundingOf } from './bodies';
import { crossings } from './crossings';
import { unit } from './jointFace';
import { neighboursOf, snapEdge } from './regions';
import { edges, volume } from './topology';
import { TriTree } from './tree';
import { madeLike, MeshError, type TriMesh, type Vec3 } from './types';

/** `smallGapDefaults` explains each. */
export interface SmallGapSizes {
  gapMm: number;
  marginMm: number;
  mostMm: number;
  wallMm: number;
  jointMm: number;
  thingBandMm: number;
  bodyBandMm: number;
  creaseMm: number;
  patchMm: number;
  coarseMm: number;
  fineMm: number;
  wayMm: number;
  bodyTension: number;
  thingTension: number;
  shiftTension: number;
  pushTension: number;
  turns: number;
  insideTimes: number;
  nearMm: number;
  flat: number;
  leastWeight: number;
  mostWeight: number;
  leastAreaMm2: number;
}

/** Mark adjacent faces on either side of the joint, or give an undirected edge by vertex number. */
export type GapAttachment = { triangles: Uint8Array } | { edge: readonly [number, number] };
export interface SmallGapResult {
  mesh: TriMesh & { source: Int32Array };
  /** The thing, with its new underside. */
  chosen: Uint8Array;
  /** Edges that stay joined, by the vertex numbers of the input, which the result keeps. */
  attachment: [number, number][];
  confidence: 'specified' | 'medium' | 'low';
  contacts: number;
  /** The furthest any place of the thing was shifted, apart from its new underside and rounded edge. */
  liftMm: number;
}

/** One edge of the outline, along the thing. `fan`: the corners of the thing's triangles at `a`. */
type Rim = { a: number; b: number; part: number; body: number; keep: boolean; fan: number[] };
const plus = (a: Vec3, b: Vec3, f = 1): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => plus(a, b, -1);
const scale = (a: Vec3, f: number): Vec3 => [a[0] * f, a[1] * f, a[2] * f];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const at = (list: ArrayLike<number>, i: number): Vec3 => [list[3 * i]!, list[3 * i + 1]!, list[3 * i + 2]!];
const normal = (a: Vec3, b: Vec3, c: Vec3) => cross(sub(b, a), sub(c, a));
const length = (v: Vec3) => Math.hypot(...v);
const middle = (a: Vec3, b: Vec3, c: Vec3) => scale(plus(plus(a, b), c), 1 / 3);
const corners = (m: TriMesh, t: number) => at(m.indices, t).map(v => at(m.positions, v)) as [Vec3, Vec3, Vec3];
const face = (m: TriMesh, t: number) => normal(...corners(m, t));
const edgeKey = (a: number, b: number) => Math.min(a, b) * 2 ** 26 + Math.max(a, b);
const after = (i: number) => i % 3 === 2 ? i - 2 : i + 1;
const thin = () => new MeshError('too-deep', 'The part or its attachment is too thin to print. Choose a thicker place to keep joined.');
const room = () => new MeshError('held', 'There is no room for an even gap here without touching another surface. Try a smaller gap or a different edge.');
const far = () => new MeshError('held', 'The part would have to move too far to come free here. Try a smaller gap or split it off instead.');
const rough = () => new MeshError('bad-pick', 'The surface folds back or bends too sharply to fill smoothly. Choose a clearer contact.');
const joint = () => new MeshError('falls-apart', 'The part would come loose or has no clear attachment. Mark where it should stay joined.');

function closed(m: TriMesh) {
  const e = edges(m.indices);
  if (e.shells !== 1 || e.open.length || e.flipped.length || e.nonManifold.length || !(volume(m) > 0))
    throw new MeshError('not-closed', 'This needs one closed solid with its outside facing out.');
}

/** The outline as closed lines. At a point it passes twice, each line keeps to one fan of the thing's triangles. */
function outlines({ indices: x, positions: p }: TriMesh, chosen: ArrayLike<number>, keep: (a: number, b: number, part: number, body: number) => boolean): Rim[][] {
  const near = neighboursOf(x, p.length / 3), seen = new Set<number>(), loops: Rim[][] = [];
  for (let start = 0; start < x.length; start++) {
    if (!chosen[Math.floor(start / 3)] || chosen[near[start]!] || seen.has(start)) continue;
    const loop: Rim[] = [];
    let i = start, fan: number[] = [];
    do {
      seen.add(i);
      const a = x[i]!, b = x[after(i)]!, part = Math.floor(i / 3), body = near[i]!;
      loop.push({ a, b, part, body, keep: keep(a, b, part, body), fan });
      fan = [i = after(i)];
      while (chosen[near[i]!]) {
        const t = 3 * near[i]!;
        fan.push(i = t + [0, 1, 2].find(k => x[t + k] === b)!);
      }
    } while (i !== start);
    loop[0]!.fan = fan;
    loops.push(loop);
  }
  return loops;
}

function contacts(mesh: TriMesh, chosen: Uint8Array, wallMm: number, pin?: GapAttachment) {
  const { positions: p } = mesh;
  if (pin && 'triangles' in pin && pin.triangles.length !== chosen.length) throw joint();
  const loops = outlines(mesh, chosen, (a, b, part, body) => !!pin && ('edge' in pin ? a !== b && pin.edge.includes(a) && pin.edge.includes(b) : !!(pin.triangles[part] || pin.triangles[body])));
  if (!loops.length) throw joint();
  // With several footprints an edge identifies the whole joint. Prefer the largest
  // footprint without a hint. A single outline has no reliable anatomical cue.
  const twiceArea = (l: Rim[]) => length(l.reduce<Vec3>((s, e) => plus(s, normal(at(p, l[0]!.a), at(p, e.a), at(p, e.b))), [0, 0, 0]));
  let confidence: SmallGapResult['confidence'] = 'specified';
  if (!pin) {
    loops.sort((a, b) => twiceArea(b) - twiceArea(a));
    const root = loops[0]!;
    confidence = loops.length > 1 && twiceArea(root) > 2 * twiceArea(loops[1]!) ? 'medium' : 'low';
    if (loops.length > 1) root.forEach(e => e.keep = true);
    else {
      const height = (e: Rim) => p[3 * e.a + 2]! + p[3 * e.b + 2]!;
      // On level outlines prefer an end over the long side of a limb.
      const mid = scale(root.reduce<Vec3>((s, e) => plus(s, at(p, e.a)), [0, 0, 0]), 1 / root.length);
      const radius = (e: Rim) => length(sub(scale(plus(at(p, e.a), at(p, e.b)), 0.5), mid));
      root.reduce((a, b) => height(a) === height(b) ? (radius(a) >= radius(b) ? a : b) : height(a) > height(b) ? a : b).keep = true;
    }
  }
  if (loops.length > 1 && pin && 'edge' in pin) for (const l of loops) if (l.some(e => e.keep)) l.forEach(e => e.keep = true);
  // A single picked edge can be much shorter than one printed line.
  // Include its immediate neighbours until the band has a usable inner edge.
  if (loops.length === 1) {
    const l = loops[0]!;
    const span = (e: Rim) => length(sub(at(p, e.a), at(p, e.b)));
    const begin = l.findIndex(e => e.keep);
    if (begin < 0) throw joint();
    let width = l.filter(e => e.keep).reduce((s, e) => s + span(e), 0);
    for (let i = 1; width < 2 * wallMm && i < l.length; i++) {
      const e = l[(begin + l.length + (i % 2 ? 1 : -1) * Math.ceil(i / 2)) % l.length]!;
      if (!e.keep) { width += span(e); e.keep = true; }
    }
    const runs = l.filter((e, i) => e.keep && !l[(i + 1) % l.length]!.keep).length;
    if (!runs) throw joint();
  } else {
    const kept = loops.filter(l => l.every(e => e.keep));
    if (kept.length && kept.every(l => {
      const perimeter = l.reduce((s, e) => s + length(sub(at(p, e.a), at(p, e.b))), 0);
      return 2 * twiceArea(l) < perimeter * wallMm;
    })) throw thin();
  }
  const attachment = loops.flat().filter(e => e.keep).map<[number, number]>(e => [e.a, e.b]);
  const open = loops.filter(l => l.some(e => !e.keep));
  if (!attachment.length || !open.length) throw joint();
  return { open, attachment, confidence };
}

// Minimum-area disc in 3D. Peel alternate ears on very long loops to bound
// the cubic solve. Fairing later frees the entire rim, including those ears.
function disc(points: Vec3[], target: number) {
  const rim = points.length, faces: Vec3[] = [];
  let ring = points.map((_, i) => i);
  while (ring.length > 800) {
    for (let i = 1; i < ring.length; i += 2) faces.push([ring[i - 1]!, ring[i]!, ring[(i + 1) % ring.length]!]);
    ring = ring.filter((_, i) => !(i % 2));
  }
  const n = ring.length, cost = new Float64Array(n * n), split = new Int32Array(n * n);
  const q = ring.map(i => points[i]!);
  for (let i = n - 3; i >= 0; i--) for (let j = i + 2; j < n; j++) {
    const a = q[i]!, [x, y, z] = sub(q[j]!, a);
    let best = Infinity;
    for (let k = i + 1; k < j; k++) {
      const b = q[k]!, u = b[0] - a[0], v = b[1] - a[1], w = b[2] - a[2];
      const area = Math.sqrt((y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2);
      const c = cost[i * n + k]! + cost[k * n + j]! + area;
      if (c < best) { best = c; split[i * n + j] = k; }
    }
    cost[i * n + j] = best;
  }
  const stack = [[0, n - 1]];
  while (stack.length) {
    const pair = stack.pop()!, i = pair[0]!, j = pair[1]!;
    if (j <= i + 1) continue;
    const k = split[i * n + j]!;
    faces.push([ring[i]!, ring[k]!, ring[j]!]);
    stack.push([i, k], [k, j]);
  }
  // Longest edges first. Flip short diagonals back in between passes to
  // avoid carrying slivers from the minimum-area solution into the solve.
  const edges = new Map<number, number>();
  const key = (a: number, b: number) => a * 2 ** 24 + b;
  function put(i: number, a: number, b: number, c: number) {
    faces[i] = [a, b, c];
    edges.set(key(a, b), i); edges.set(key(b, c), i); edges.set(key(c, a), i);
  }
  faces.forEach((f, i) => put(i, ...f));
  const span = (a: number, b: number) => length(sub(points[a]!, points[b]!));
  function inner() {
    const list: Vec3[] = [];
    for (const k of edges.keys()) {
      const a = Math.floor(k / 2 ** 24), b = k % 2 ** 24;
      if (a < b && edges.has(key(b, a))) list.push([a, b, span(a, b)]);
    }
    return list;
  }
  const third = (i: number, a: number, b: number) => faces[i]!.find(v => v !== a && v !== b)!;
  for (let pass = 0; pass < 16; pass++) {
    const long = inner().filter(([, b, d]) => d > target || b < rim).sort((a, b) => b[2] - a[2]);
    if (!long.length) break;
    if (points.length > 100000) throw rough();
    for (const [a, b] of long) {
      const i = edges.get(key(a, b))!, j = edges.get(key(b, a))!;
      const c = third(i, a, b), d = third(j, a, b);
      const m = points.push(scale(plus(points[a]!, points[b]!), 0.5)) - 1;
      edges.delete(key(a, b)); edges.delete(key(b, a));
      put(i, a, m, c); put(j, b, m, d); put(faces.length, m, b, c); put(faces.length, m, a, d);
    }
    for (let turn = 0; turn < 3; turn++) for (const [a, b, l] of inner()) {
      const i = edges.get(key(a, b)), j = edges.get(key(b, a));
      if (i === undefined || j === undefined) continue;
      const c = third(i, a, b), d = third(j, a, b);
      if ((c < rim && d < rim) || edges.has(key(c, d)) || edges.has(key(d, c)) || span(c, d) >= l) continue;
      const norm = (v: number) => normal(points[c]!, points[d]!, points[v]!);
      if (dot(norm(a), norm(b)) >= 0) continue;
      edges.delete(key(a, b)); edges.delete(key(b, a));
      put(i, c, d, b); put(j, d, c, a);
    }
  }
  // Balance valence before fairing so that dense ears cannot pull the fill into a spike.
  const degree = new Int32Array(points.length);
  for (const f of faces) for (const v of f) degree[v]!++;
  for (let turn = 0; turn < 8; turn++) for (const [a, b] of inner()) {
    const i = edges.get(key(a, b)), j = edges.get(key(b, a));
    if (i === undefined || j === undefined) continue;
    const c = third(i, a, b), d = third(j, a, b);
    if (c === d || (c < rim && d < rim) || edges.has(key(c, d)) || edges.has(key(d, c))) continue;
    const excess = (v: number) => degree[v]! - (v < rim ? 3 : 6);
    if (excess(a) + excess(b) - excess(c) - excess(d) <= 2) continue;
    degree[a]!--; degree[b]!--; degree[c]!++; degree[d]!++;
    edges.delete(key(a, b)); edges.delete(key(b, a));
    put(i, c, d, b); put(j, d, c, a);
  }
  return faces;
}

/**
 * Lays the open outline into the crease beside it. A colour often runs up or down the wall between the two by about a millimetre: cut there, the
 * body would keep a strip of the thing. `like`: the triangle whose colour each one takes, itself where the side stays.
 */
function creased(mesh: TriMesh, chosen: Uint8Array, attachment: [number, number][], bandMm: number, nearMm: number) {
  const { positions: p, indices: x } = mesh, count = chosen.length, near = neighboursOf(x, p.length / 3), like = Int32Array.from(chosen.keys());
  const joints = new TriTree(p, Uint32Array.from(attachment.flatMap(([a, b]) => [a, b, b]))), kept = new Set(attachment.map(([a, b]) => edgeKey(a, b)));
  const mids = new Float32Array(3 * count), sideCost = new Float32Array(3 * count), across = new Float32Array(3 * count).fill(Infinity), line: number[] = [], donors: number[] = [];
  let facing = new Float32Array(3 * count);
  for (let t = 0; t < count; t++) { mids.set(middle(...corners(mesh, t)), 3 * t); facing.set(unit(face(mesh, t)), 3 * t); }
  for (let turn = 0; turn < 2; turn++) facing = Float32Array.from(facing, (v, i) => v + near.subarray(i - i % 3, i - i % 3 + 3).reduce((s, u) => s + facing[3 * u + i % 3]!, 0));
  for (let i = 0; i < x.length; i++) {
    const t = Math.floor(i / 3), u = near[i]!, way = sub(at(mids, u), at(mids, t)), far = length(way) || 1, a = x[i]!, b = x[after(i)]!;
    const valley = Math.max(0, dot(sub(unit(at(facing, t)), unit(at(facing, u))), way)) / far / Math.max(far, nearMm);
    sideCost[i] = length(sub(at(p, a), at(p, b))) * (0.04 + Math.exp(-4 * Math.min(1.5, valley)));
    // Beside a joint, and at one, the outline stays.
    if (joints.nearest(...at(mids, t), bandMm) >= bandMm && joints.nearest(...at(mids, u), bandMm) >= bandMm) across[i] = far;
    if (chosen[t] && !chosen[u] && !kept.has(edgeKey(a, b))) { line.push(a, b, b); donors.push(t, u); }
  }
  const side = snapEdge({ neighbours: near, sideCost, across }, chosen, bandMm), lines = new TriTree(p, Uint32Array.from(line));
  side.forEach((v, t) => { if (v !== chosen[t]) like[t] = donors[2 * lines.nearestTriangle(...at(mids, t)) + (v ? 0 : 1)]!; });
  return { side, like };
}

/**
 * Halves the long edges of the thing, so that a shift can run out along it, and shorter ones on either side near the outline, where the skin is
 * bent. The shape stays. `sharp`: the outline has long edges, so it belongs to a plain shape with sharp edges, and nothing is bent.
 */
function finer(mesh: TriMesh, chosen: Uint8Array, kept: Set<number>, { coarseMm, fineMm, thingBandMm, bodyBandMm }: SmallGapSizes) {
  const pos = Array.from(mesh.positions), line: number[] = [], near = neighboursOf(mesh.indices, pos.length / 3);
  const span = (a: number, b: number) => length(sub(at(pos, a), at(pos, b)));
  mesh.indices.forEach((a, i) => { const b = mesh.indices[after(i)]!; if (chosen[Math.floor(i / 3)] && !chosen[near[i]!]) line.push(a, b, b); });
  const lines = new TriTree(mesh.positions, Uint32Array.from(line)), sharp = 3 * line.reduce((s, a, i) => i % 3 ? s : s + span(a, line[i + 1]!), 0) / line.length >= bodyBandMm;
  let list = Array.from(mesh.indices), from = Array.from(chosen.keys());
  for (;;) {
    const half = new Map<number, number>();
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!, b = list[after(i)]!, key = edgeKey(a, b), long = span(a, b), one = chosen[from[Math.floor(i / 3)]!], reach = (one ? thingBandMm : bodyBandMm) + long / 2;
      if (long <= fineMm || half.has(key)) continue;
      const mid = scale(plus(at(pos, a), at(pos, b)), 0.5);
      if (!(one && long > coarseMm) && (sharp || lines.nearest(...mid, reach) >= reach)) continue;
      const m = pos.push(...mid) / 3 - 1;
      half.set(key, m);
      if (kept.has(key)) kept.add(edgeKey(a, m)).add(edgeKey(m, b));
    }
    if (!half.size) return { positions: Float32Array.from(pos), indices: Uint32Array.from(list), from, sharp };
    const next: number[] = [], origin: number[] = [];
    const put = (f: Vec3, t: number) => {
      const k = [0, 1, 2].filter(k => half.has(edgeKey(f[k]!, f[after(k)]!))).sort((i, j) => span(f[j]!, f[after(j)]!) - span(f[i]!, f[after(i)]!))[0];
      if (k === undefined) { next.push(...f); origin.push(t); return; }
      const a = f[k]!, b = f[after(k)]!, c = f[after(after(k))]!, m = half.get(edgeKey(a, b))!;
      put([a, m, c], t); put([m, b, c], t);
    };
    from.forEach((t, i) => put(at(list, i), t));
    list = next; from = origin;
  }
}

/**
 * Solves (L² + tension L) x = 0, L the difference from the neighbours, for the first `free` of `vertices`; the others keep their values.
 * The second L takes in the slope of the skin outside. Where `hold` is set, x is drawn to `goal`.
 */
function settle(values: Float32Array | Float64Array, { vertices, links, weights, areas, free }: Net, tension: number, hold?: Uint8Array, goal?: Float64Array) {
  const n = vertices.length, tmp = new Float64Array(n), out = new Float64Array(n);
  const lap = (x: Float64Array, y: Float64Array, count: number) => {
    for (let i = 0; i < count; i++) {
      const row = links[i]!, pull = weights[i]!, here = x[i]!;
      let v = 0;
      for (let j = 0; j < row.length; j++) v += pull[j]! * (here - x[row[j]!]!);
      y[i] = v;
    }
  };
  const apply = (x: Float64Array) => {
    lap(x, tmp, n);
    for (let i = 0; i < n; i++) tmp[i]! = tmp[i]! / areas[i]! + tension * x[i]!;
    lap(tmp, out, free);
    if (hold) for (let i = 0; i < free; i++) if (hold[i]) out[i]! += stiff[i]! * x[i]!;
  };
  const stiff = weights.slice(0, free).map((w, i) => { const all = w.reduce((a, b) => a + b, 0); return all * all / areas[i]! + w.reduce((s, b, j) => s + b * b / areas[links[i]![j]!]!, 0) + tension * all; });
  for (let axis = 0; axis < 3; axis++) {
    const x = Float64Array.from(vertices, v => values[3 * v + axis]!), r = new Float64Array(n), d = new Float64Array(n);
    const pre = (i: number) => r[i]! / stiff[i]! / (hold?.[i] ? 2 : 1);
    let rr = 0;
    apply(x);
    for (let i = 0; i < free; i++) {
      r[i] = (hold?.[i] ? stiff[i]! * goal![3 * i + axis]! : 0) - out[i]!; d[i] = pre(i); rr += r[i]! * d[i]!;
    }
    const stop = rr * 1e-8;
    for (let pass = 0; pass < 2500 && rr > stop; pass++) {
      apply(d);
      let denom = 0, next = 0;
      for (let i = 0; i < free; i++) denom += d[i]! * out[i]!;
      for (let i = 0; i < free; i++) { x[i]! += rr / denom * d[i]!; r[i]! -= rr / denom * out[i]!; next += r[i]! * pre(i); }
      for (let i = 0; i < free; i++) d[i] = pre(i) + next / rr * d[i]!;
      rr = next;
    }
    for (let i = 0; i < free; i++) values[3 * vertices[i]! + axis] = x[i]!;
  }
}
/** `weights`: the usual cotangents, so that small triangles beside large ones are not drawn over them. */
type Net = { vertices: number[]; links: number[][]; weights: number[][]; areas: number[]; free: number };

/**
 * Turns the shared edge of two nearly flat neighbours wherever that makes better triangles, among those that touch `band`. Long thin triangles
 * across a bend show as teeth. Colours stay: only neighbours of the same one take part.
 */
function turned({ positions: p, indices: x, source, shown }: TriMesh, side: Uint8Array, band: ReadonlyMap<number, number>, flat: number) {
  const corner = new Map<number, number>(), name = (a: number, b: number) => a * 2 ** 26 + b;
  const put = (t: number, f: Vec3) => { x.set(f, 3 * t); for (let k = 0; k < 3; k++) corner.set(name(f[k]!, f[after(k)]!), t); };
  const all = Array.from(side.keys()), mine = all.filter(t => side[t] && at(x, t).some(v => band.has(v))), close = new Set(mine.flatMap(t => at(x, t)));
  for (const t of all) if (at(x, t).some(v => close.has(v))) put(t, at(x, t));
  // The least angle of a triangle, as a height over the longest edge.
  const good = (f: Vec3) => { const q = f.map(v => at(p, v)) as [Vec3, Vec3, Vec3]; return length(normal(...q)) / Math.max(...q.map((a, k) => dot(sub(a, q[after(k)]!), sub(a, q[after(k)]!)))); };
  const way = (f: Vec3) => unit(normal(at(p, f[0]), at(p, f[1]), at(p, f[2])));
  for (let turn = 0, any = true; any && turn < 8; turn++) {
    any = false;
    for (const t of mine) for (let i = 3 * t; i < 3 * t + 3; i++) {
      const a = x[i]!, b = x[after(i)]!, u = corner.get(name(b, a));
      if (a > b || !band.has(a) && !band.has(b) || u === undefined || !side[u] || shown?.[t] !== shown?.[u]) continue;
      const c = at(x, t).find(v => v !== a && v !== b)!, d = at(x, u).find(v => v !== a && v !== b)!;
      if (corner.has(name(c, d)) || corner.has(name(d, c))) continue;
      const was = [at(x, t), at(x, u)] as const, now: [Vec3, Vec3] = [[c, d, b], [d, c, a]], ways = [...was, ...now].map(way);
      if (Math.min(...now.map(good)) <= 1.01 * Math.min(...was.map(good)) || ways.some(v => dot(v, ways[0]!) < flat)) continue;
      corner.delete(name(a, b)); corner.delete(name(b, a));
      put(t, now[0]); put(u, now[1]);
      for (const list of [source!, shown]) if (list) for (const f of [t, u]) if (list[f]! >= 0) list[f] = madeLike(list[f]!);
      any = true;
    }
  }
}

/** An open line without its ends, up to `reachMm` of each: what joins the rest is the shortest way across, so that the line leaves it squarely. */
function narrowest(pos: number[], line: Rim[], reachMm: number) {
  const ends = (list: number[]) => { let gone = 0; return list.filter((v, i) => (gone += i ? length(sub(at(pos, v), at(pos, list[i - 1]!))) : 0) <= reachMm); };
  const points = [...line.map(e => e.a), line.at(-1)!.b], half = Math.floor(points.length / 3);
  let best = Infinity, from = 0, to = line.length;
  ends(points.slice(0, half)).forEach((a, i) => ends(points.slice(-half || points.length).reverse()).forEach((b, j) => {
    const d = length(sub(at(pos, a), at(pos, b)));
    if (d < best) { best = d; from = i; to = line.length - j; }
  }));
  return line.slice(from, to);
}

/** Cuts the thing off along the open lines and closes both sides with the same skin. A line that is open only in part closes straight across. */
function closeSides(mesh: TriMesh & { from: number[] }, input: TriMesh, chosen: Uint8Array, like: Int32Array, open: Rim[][], patchMm: number, reachMm: number) {
  const pos = Array.from(mesh.positions), idx = Array.from(mesh.indices), side = mesh.from.map(t => chosen[t]!), count = side.length;
  const made = (i: number) => i >= 0 ? madeLike(i) : i, taken = (list: ArrayLike<number>) => mesh.from.map(t => like[t] === t ? list[t]! : made(list[like[t]!]!));
  const source = taken(input.source ?? Array.from(chosen.keys())), shown = input.shown && taken(input.shown);
  const cuts: Rim[][] = [], pairs: [number, number][] = [], rim = new Set<number>(), hinge: number[] = [];
  for (const loop of open) {
    const start = loop.findIndex((e, i) => !e.keep && loop[(i + loop.length - 1) % loop.length]!.keep);
    if (start < 0) { cuts.push(loop); continue; }
    let cut: Rim[] = [];
    for (let i = 0; i < loop.length; i++) {
      const e = loop[(start + i) % loop.length]!;
      if (!e.keep) cut.push(e);
      else if (cut.length) { cuts.push(cut); cut = []; }
    }
    if (cut.length) cuts.push(cut);
  }
  for (const line of cuts) {
    const cut = line.at(-1)!.b === line[0]!.a ? line : narrowest(pos, line, reachMm);
    for (const e of line) if (!cut.includes(e)) hinge.push(e.a, e.b, e.b);
    const ids = cut.map(e => e.a), a = ids[0]!, b = cut.at(-1)!.b, whole = a === b;
    const spans = cut.map(e => length(sub(at(pos, e.a), at(pos, e.b))));
    const target = Math.max(patchMm, 2 * spans.reduce((s, l) => s + l) / cut.length);
    if (!whole) {
      const way = sub(at(pos, a), at(pos, b)), steps = Math.max(1, Math.ceil(length(way) / target));
      ids.push(b);
      for (let i = 1; i < steps; i++) ids.push(pos.push(...plus(at(pos, b), way, i / steps)) / 3 - 1);
      for (let i = cut.length; i < ids.length; i++) hinge.push(ids[i]!, ids[(i + 1) % ids.length]!, ids[i]!);
    }
    if (ids.length < 3) throw rough();
    const points = ids.map(v => at(pos, v)), faces = disc(points, target);
    const other = ids.map((v, i) => {
      if (!whole && !(i > 0 && i < cut.length)) return v;
      const w = pos.push(...at(pos, v)) / 3 - 1;
      for (const c of cut[i]!.fan) idx[c] = w;
      rim.add(v);
      pairs.push([v, w]);
      return w;
    });
    for (const q of points.slice(ids.length)) {
      const v = pos.push(...q, ...q) / 3 - 2;
      ids.push(v); other.push(v + 1); pairs.push([v, v + 1]);
    }
    const donors = new TriTree(mesh.positions, Uint32Array.from(cut.flatMap(e => [e.a, e.b, e.b])));
    for (const [a, b, c] of faces) {
      const e = cut[donors.nearestTriangle(...middle(points[a]!, points[b]!, points[c]!))]!;
      idx.push(ids[a]!, ids[b]!, ids[c]!, other[c]!, other[b]!, other[a]!);
      side.push(0, 1);
      for (const t of [e.body, e.part]) { source.push(made(source[t]!)); shown?.push(made(shown[t]!)); }
    }
  }
  const out = { positions: Float32Array.from(pos), indices: Uint32Array.from(idx), source: Int32Array.from(source), ...(shown && { shown: Int32Array.from(shown) }) };
  return { out, side: Uint8Array.from(side), count, pairs, rim, hinge, contacts: cuts.length };
}

/** A lower bound from projections. Any separating direction proves clearance
 * for the whole pair, including edge interiors. If neither face normal works,
 * check vertex-face, vertex-edge and skew edge-edge closest features. */
function apart(m: TriMesh, a: Vec3[], t: number, gap: number) {
  const p = m.positions, ids = at(m.indices, t), b = ids.map(v => at(p, v));
  const separates = (n: Vec3) => {
    const d = length(n) * gap;
    if (!d) return false;
    const x = dot(n, a[0]!), y = dot(n, a[1]!), z = dot(n, a[2]!);
    const u = dot(n, b[0]!), v = dot(n, b[1]!), w = dot(n, b[2]!);
    return Math.max(x, y, z) + d <= Math.min(u, v, w) || Math.max(u, v, w) + d <= Math.min(x, y, z);
  };
  if (separates(normal(a[0]!, a[1]!, a[2]!)) || separates(normal(b[0]!, b[1]!, b[2]!))) return true;
  for (let i = 0; i < 3; i++) {
    const u = sub(a[(i + 1) % 3]!, a[i]!);
    for (let j = 0; j < 3; j++) {
      const v = sub(b[(j + 1) % 3]!, b[j]!), d = sub(a[i]!, b[j]!);
      if (separates(d) || separates(cross(u, v)) || separates(cross(u, cross(d, u))) || separates(cross(v, cross(d, v)))) return true;
    }
  }
  return false;
}

/** Pairs of triangles that run through each other in `out` and did not in `input`. */
function crossed(input: TriMesh, { positions: p, indices: x }: TriMesh, old: number, tree: TriTree) {
  const changed = (t: number) => t >= old || at(x, t).some((v, k) => v !== input.indices[3 * t + k] || at(p, v).some((c, j) => c !== input.positions[3 * v + j]));
  const met = crossings(p, x, changed, Infinity, tree).filter(c => c.depthMm > roundingOf(p));
  const was = met.length ? new Set(crossings(input.positions, input.indices, t => met.some(c => c.a === t || c.b === t)).map(({ a, b }) => edgeKey(a, b))) : undefined;
  return met.filter(({ a, b }) => !was!.has(edgeKey(a, b)));
}

/** Refuses whatever is not printable: a thin place under the new skin, or too little air away from the joint. */
function check(out: TriMesh, side: Uint8Array, old: number, { gapMm, wallMm, jointMm }: SmallGapSizes, roots: TriTree, rim: number[], tree: TriTree) {
  const { positions: p, indices: x } = out;
  const edge = new TriTree(p, Uint32Array.from(rim.flatMap(v => [v, v, v])));
  for (let t = 0; t < side.length; t++) {
    const points = corners(out, t), way = unit(normal(...points)), mid = middle(...points);
    if (t >= old) {
      if (!length(way)) throw rough();
      // Right at its edge every skin is thin.
      if (Math.min(edge.nearest(...mid, wallMm), roots.nearest(...mid, wallMm)) >= wallMm) tree.ray(mid, scale(way, -1), (u, d, sign) => {
        // A sliver may look at its own neighbour; that is the same skin, not a wall.
        if (sign === 1 && d < wallMm && !at(x, u).some(v => at(x, t).includes(v))) throw thin();
      }, wallMm);
    }
    if (!side[t] || points.some(q => roots.nearest(...q, jointMm) < jointMm)) continue;
    const lo = [0, 1, 2].map(k => Math.min(...points.map(q => q[k]!)) - gapMm), hi = [0, 1, 2].map(k => Math.max(...points.map(q => q[k]!)) + gapMm);
    tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, u => { if (!side[u] && !apart(out, points, u, gapMm)) throw room(); });
  }
}

/** Open contacts without changing the input or changing any split plan. Use in a worker. */
export function smallGaps(mesh: TriMesh, chosen: Uint8Array, sizes: SmallGapSizes, pin?: GapAttachment): SmallGapResult {
  const { positions: p0, indices: x0 } = mesh, count = x0.length / 3, { gapMm, marginMm, wallMm, jointMm } = sizes, eps = 4 * roundingOf(p0);
  if (chosen.length !== count || mesh.source && mesh.source.length !== count || mesh.shown && mesh.shown.length !== count ||
    p0.length % 3 || !p0.every(Number.isFinite) || x0.some(i => i >= p0.length / 3)) throw new MeshError('bad-pick', 'Choose faces on one closed model.');
  if (!Object.values(sizes).every(v => Number.isFinite(v) && v > eps)) throw room();
  closed(mesh);
  const { attachment, confidence } = contacts(mesh, chosen, wallMm, pin);
  const { side: thingSide, like } = creased(mesh, chosen, attachment, sizes.creaseMm, sizes.nearMm);
  const kept = new Set(attachment.map(([a, b]) => edgeKey(a, b))), fine = finer(mesh, thingSide, kept, sizes);
  const open = outlines(fine, fine.from.map(t => thingSide[t]!), (a, b) => kept.has(edgeKey(a, b))).filter(l => l.some(e => !e.keep));
  const { out, side, count: old, pairs, rim, hinge, contacts: opened } = closeSides(fine, mesh, thingSide, like, open, sizes.patchMm, sizes.creaseMm);
  const p = out.positions, x = out.indices, n = p.length / 3, before = p.slice();
  const shape = edges(x);
  if (shape.shells !== 1) throw joint();
  if (shape.open.length || shape.flipped.length || shape.nonManifold.length) throw rough();

  // The corners at each vertex, and the net of springs round a set of vertices with two rings outside it.
  const first = new Int32Array(n), next = new Int32Array(x.length), mine = new Uint8Array(n);
  const linkCorners = () => { first.fill(-1); x.forEach((v, i) => { next[i] = first[v]!; first[v] = i; if (side[Math.floor(i / 3)]) mine[v] = 1; }); };
  linkCorners();
  const round = (v: number) => { const list: number[] = []; for (let i = first[v]!; i >= 0; i = next[i]!) list.push(x[after(i)]!); return list; };
  const net = (inside: Iterable<number>, one: number): Net => {
    const vertices = [...inside], free = vertices.length, links: number[][] = [], weights: number[][] = [], areas: number[] = [], local = new Map(vertices.map((v, i) => [v, i]));
    const cotangent = (a: Vec3, b: Vec3, c: Vec3) => dot(sub(b, a), sub(c, a)) / (length(normal(a, b, c)) || 1e-12);
    for (let ring = 0; ring < 2; ring++) for (let i = links.length, end = vertices.length; i < end; i++) {
      const row = new Map<number, number>(), v = vertices[i]!;
      let area = 0;
      for (let j = first[v]!; j >= 0; j = next[j]!) if (side[Math.floor(j / 3)] === one) {
        const u = x[after(j)]!, w = x[after(after(j))]!, [a, b, c] = [at(p, v), at(p, u), at(p, w)];
        row.set(u, (row.get(u) ?? 0) + cotangent(c, a, b) / 2).set(w, (row.get(w) ?? 0) + cotangent(b, c, a) / 2);
        area += length(normal(a, b, c)) / 6;
      }
      for (const u of row.keys()) if (!local.has(u)) local.set(u, vertices.push(u) - 1);
      links.push([...row.keys()].map(u => local.get(u)!)); weights.push([...row.values()].map(w => Math.min(sizes.mostWeight, Math.max(sizes.leastWeight, w)))); areas.push(Math.max(area, sizes.leastAreaMm2));
    }
    while (links.length < vertices.length) { links.push([]); weights.push([]); areas.push(1); }
    return { vertices, links, weights, areas, free };
  };
  /** Vertices of one side within `mm` along the skin of a fine outline. A coarse outline is meant to be sharp and stays. */
  const beside = (seeds: number[], one: number, mm: number, wall: Set<number>) => {
    const far = new Map(seeds.map(v => [v, 0])), queue = [...seeds];
    for (let k = 0; k < queue.length; k++) for (const u of round(queue[k]!)) {
      const d = far.get(queue[k]!)! + length(sub(at(p, u), at(p, queue[k]!)));
      if (d < mm && d < (far.get(u) ?? Infinity) && mine[u] === one && !wall.has(u)) { far.set(u, d); queue.push(u); }
    }
    return far;
  };
  const roots = new TriTree(p, Uint32Array.from([...attachment.flatMap(([a, b]) => [a, b, b]), ...hinge])), fixed = new Set([...attachment.flat(), ...[...kept].flatMap(k => [Math.floor(k / 2 ** 26), k % 2 ** 26]), ...hinge]);
  const smoothRim = fine.sharp ? [] : pairs.filter(([v]) => rim.has(v)), skin = pairs.filter(([v]) => !rim.has(v)).map(([v]) => v);

  // The body: its new skin and a narrow band round the outline settle together, everything further out stays.
  const strip = beside(smoothRim.map(([v]) => v), 0, sizes.bodyBandMm, fixed);
  settle(p, net(new Set([...skin, ...strip.keys()]), 0), fine.sharp ? sizes.pushTension : sizes.bodyTension);
  for (const [v, w] of pairs) p.copyWithin(3 * w, 3 * v, 3 * v + 3);
  const bodyFaces = Array.from(side.keys()).filter(t => !side[t]), body = new TriTree(p, Uint32Array.from(bodyFaces.flatMap(t => at(x, t))));
  const out1 = new Float64Array(3 * n);
  for (const t of bodyFaces) { const f = face(out, t); for (const v of at(x, t)) for (let k = 0; k < 3; k++) out1[3 * v + k]! += f[k]!; }

  // The thing: the way off the body at each place of the contact, evened over its surroundings, then carried along the whole thing.
  const want = gapMm + marginMm, ease = (v: number) => { const f = roots.nearest(...at(p, v), jointMm) / jointMm; return f < 1 ? f * (2 - f) : 1; };
  // The way changes slowly, so the new skin counts by cells of a sixth of the distance it is evened over.
  const cells = new Map<string, { mid: Vec3; way: Vec3; many: number }>();
  for (let t = old; t < side.length; t += 2) {
    const mid = middle(...corners(out, t)), key = mid.map(v => Math.round(6 * v / sizes.wayMm)).join(), cell = cells.get(key) ?? { mid: [0, 0, 0], way: [0, 0, 0], many: 0 };
    cells.set(key, { mid: plus(cell.mid, mid), way: plus(cell.way, face(out, t)), many: cell.many + 1 });
  }
  const patches = [...cells.values()].map(({ mid, way, many }) => ({ mid: scale(mid, 1 / many), way }));
  const shift = new Float64Array(3 * n), goal = new Set(pairs.map(([, w]) => w));
  for (const w of goal) {
    const q = at(p, w);
    shift.set(scale(unit(patches.reduce<Vec3>((s, { mid, way }) => plus(s, way, Math.exp(-((length(sub(q, mid)) / sizes.wayMm) ** 2)) + 1e-9), [0, 0, 0])), want * ease(w)), 3 * w);
  }
  const thing = Array.from(mine.keys()).filter(v => mine[v] && !fixed.has(v));
  settle(shift, net(thing.filter(v => !goal.has(v)), 1), sizes.shiftTension);
  const move = (by: Float64Array) => { for (const v of thing) for (let k = 0; k < 3; k++) p[3 * v + k]! += by[3 * v + k]!; };
  move(shift);
  // Its new edge is rounded.
  const band = beside(smoothRim.map(([, w]) => w), 1, sizes.thingBandMm, fixed);
  for (const [v, d] of band) if (d > sizes.thingBandMm * ease(v)) band.delete(v);
  turned(out, side, band, sizes.flat);
  linkCorners();
  settle(p, net(band.keys(), 1), sizes.thingTension);
  // Where it is still too near, it is shifted further, smoothly as well.
  const whole = net(thing, 1);
  for (let turn = 0, last = Infinity; turn < sizes.turns; turn++) {
    const hold = new Uint8Array(thing.length), by = new Float64Array(3 * thing.length), step = new Float64Array(3 * n);
    let most = 0;
    thing.forEach((v, i) => {
      const q = at(p, v), wide = want * ease(v), [d, t] = body.near(...q, goal.has(v) || band.has(v) ? sizes.insideTimes * want : wide);
      if (t < 0 || ease(v) < 1 && !goal.has(v) && !band.has(v)) return;
      // The way out at the nearest place, evened over its corners: a single sliver of the new skin can face backwards.
      const ids = at(x, bodyFaces[t]!), way = unit(ids.reduce<Vec3>((s, u) => plus(s, unit(at(out1, u))), [0, 0, 0]));
      const own = face(out, bodyFaces[t]!), inside = dot(sub(q, at(p, ids[0]!)), own) * dot(own, way) < 0, lack = wide - (inside ? -d : d);
      if (lack <= 0) return;
      hold[i] = 1; by.set(scale(way, lack), 3 * i); most = Math.max(most, lack);
    });
    if (most < marginMm / 2) break;
    // Pushes that do not get smaller lead nowhere: something is in the way on the other side.
    if (most >= last) throw room();
    last = most;
    settle(step, whole, sizes.pushTension, hold, by);
    move(step);
  }
  if (!p.every(Number.isFinite)) throw rough();
  const liftMm = thing.reduce((s, v) => band.has(v) || goal.has(v) ? s : Math.max(s, length(sub(at(p, v), at(before, v)))), 0);
  if (liftMm > sizes.mostMm) throw far();
  // Where the new edge runs into a joint the skin can fold by a few thousandths; its corners are drawn to the middle of their neighbours.
  const loose = new Set([...strip.keys(), ...skin, ...goal, ...band.keys()]);
  let tree = new TriTree(p, x);
  for (let turn = 0; ; turn++) {
    const met = crossed(fine, out, old, tree), still = new Set(met.flatMap(({ a, b }) => [...at(x, a), ...at(x, b)]).filter(v => loose.has(v)));
    if (!met.length) break;
    if (turn === sizes.turns || !still.size) throw room();
    for (const [v, q] of [...still].map(v => [v, round(v)] as const)) p.set(scale(q.reduce<Vec3>((s, u) => plus(s, at(p, u)), [0, 0, 0]), 1 / q.length), 3 * v);
    tree = new TriTree(p, x);
  }
  check(out, side, old, sizes, roots, pairs.filter(([v]) => rim.has(v)).flat(), tree);
  return { mesh: out, chosen: side, attachment, confidence, contacts: opened, liftMm };
}
