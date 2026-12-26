/** Prepare a connected, indexed skin. All work is on a copy. The caller keeps the input on MeshError. */
import { roundingOf } from './bodies';
import { crossings } from './crossings';
import { unit } from './jointFace';
import { neighboursOf } from './regions';
import { edges, volume } from './topology';
import { TriTree, toTriangle } from './tree';
import { madeLike, MeshError, type TriMesh, type Vec3 } from './types';

export interface SmallGapSizes {
  gapMm: number;
  wallMm: number;
  variationMm: number;
  blendMm: number;
  maxTurnDeg: number;
  patchMm: number;
  detailBandMm: number;
  bodyBandMm: number;
  jointMm: number;
  tension: number;
  narrowBandMm: number;
  reachMm: number;
  falloff: number;
}

/** Mark adjacent faces on either side of the joint, or give an undirected edge by vertex number. */
export type GapAttachment = { triangles: Uint8Array } | { edge: readonly [number, number] };
export interface SmallGapResult {
  mesh: TriMesh & { source: Int32Array };
  /** Includes the underside and the joining wall. */
  chosen: Uint8Array;
  attachment: [number, number][];
  confidence: 'specified' | 'medium' | 'low';
  contacts: number;
  /** Common lift for simple caps, maximum accumulated inward correction for fair fills. */
  liftMm: number;
  /** Only available for an explicitly requested diagnostic preview. */
  warnings?: { unchangedCrossings: number; thinSamples: number };
}

type Rim = { a: number; b: number; part: number; body: number; keep: boolean };
const plus = (a: Vec3, b: Vec3, f = 1): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => plus(a, b, -1);
const scale = (a: Vec3, f: number): Vec3 => [a[0] * f, a[1] * f, a[2] * f];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const at = (p: ArrayLike<number>, i: number): Vec3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
const normal = (a: Vec3, b: Vec3, c: Vec3) => cross(sub(b, a), sub(c, a));
function face(m: TriMesh, t: number): Vec3 {
  const [a, b, c] = at(m.indices, t);
  return normal(at(m.positions, a), at(m.positions, b), at(m.positions, c));
}
const length = (v: Vec3) => Math.hypot(...v);
const thin = () => new MeshError('too-deep', 'The part or its attachment is too thin to print. Choose a thicker place to keep joined.');
const room = () => new MeshError('held', 'There is no room for an even gap here without touching another surface. Try a smaller gap or a different edge.');
const rough = () => new MeshError('bad-pick', 'The surface folds back or bends too sharply to fill smoothly. Choose a clearer contact.');
const joint = () => new MeshError('falls-apart', 'The part would come loose or has no clear attachment. Mark where it should stay joined.');

function closed(m: TriMesh) {
  const e = edges(m.indices);
  if (e.shells !== 1 || e.open.length || e.flipped.length || e.nonManifold.length || !(volume(m) > 0))
    throw new MeshError('not-closed', 'This needs one closed solid with its outside facing out.');
}

function contacts(mesh: TriMesh, chosen: Uint8Array, wallMm: number, pin?: GapAttachment) {
  const { indices: x, positions: p } = mesh, near = neighboursOf(x, p.length / 3);
  const next = new Map<number, Rim>();
  const start = chosen.findIndex(Boolean);
  if (start < 0 || (pin && 'triangles' in pin && pin.triangles.length !== chosen.length)) throw joint();
  for (let part = 0; part < chosen.length; part++) {
    if (!chosen[part]) continue;
    for (let k = 0; k < 3; ++k) {
      const i = 3 * part + k, body = near[i]!;
      if (chosen[body]) continue;
      const a = x[i]!, b = x[3 * part + (k + 1) % 3]!;
      if (next.has(a)) throw rough();
      const keep = !pin ? false : 'edge' in pin ? (pin.edge.includes(a) && pin.edge.includes(b)) : !!(pin.triangles[part] || pin.triangles[body]);
      next.set(a, { a, b, part, body, keep });
    }
  }
  if (!next.size) throw joint();
  const loops: Rim[][] = [];
  while (next.size) {
    const first = next.keys().next().value!, loop: Rim[] = [];
    let v = first;
    do {
      const e = next.get(v);
      if (!e) throw rough();
      next.delete(v);
      loop.push(e);
      v = e.b;
    } while (v !== first);
    loops.push(loop);
  }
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

// Follow the neighbouring tangent planes towards the centre. For a quadratic
// section the centre height is halfway between the rim and its extrapolation.
// An inner ring follows that same parabola. No existing body vertex moves.
type Skin = { a: number; b: number; c: number; edge: Rim };
type Wall = { a: number; b: number; edge: Rim };
function patch(mesh: TriMesh, loop: Rim[], sizes: SmallGapSizes, pos: number[], skin: Skin[], walls: Wall[]) {
  const point = (i: number) => at(pos, i);
  const insert = (q: Vec3) => pos.push(...q) / 3 - 1;
  const mid = scale(loop.reduce<Vec3>((s, e) => plus(s, point(e.a)), [0, 0, 0]), 1 / loop.length);
  const axis = unit(loop.reduce<Vec3>((s, e) => plus(s, normal(mid, point(e.a), point(e.b))), [0, 0, 0]));
  const cosine = Math.cos(sizes.maxTurnDeg * Math.PI / 180);
  let sum = 0, perimeter = 0, inset = 0, kept = 0;
  const heights = loop.map(e => {
    const a = point(e.a), b = point(e.b), n = unit(face(mesh, e.body)), d = dot(axis, n);
    const span = length(sub(b, a)), radius = dot(normal(mid, a, b), axis) / span;
    if (!(radius > 0 && d >= cosine)) throw rough();
    if (e.keep) {
      kept += span;
      inset = Math.max(inset, sizes.wallMm / radius);
    }
    const h = dot(sub(a, mid), axis) + dot(sub(a, mid), n) / d / 2;
    sum += span * h;
    perimeter += span;
    return h;
  });
  if (kept && (inset > 0.5 || kept * (1 - inset) < sizes.wallMm)) throw thin();
  const f = inset || 0.5, centre = insert(plus(mid, axis, sum / perimeter));
  const inner = loop.map((e, i) => {
    const a = point(e.a), h = (heights[i]! + heights[(i + loop.length - 1) % loop.length]!) / 2;
    const q = plus(a, sub(point(centre), a), f);
    return insert(plus(q, axis, f * (1 - f) * (2 * h - sum / perimeter - dot(sub(a, mid), axis))));
  });
  for (const [i, edge] of loop.entries()) {
    const { a, b } = edge, j = (i + 1) % loop.length, u = inner[i]!, v = inner[j]!;
    const add = (a: number, b: number, c: number) => {
      const n = unit(normal(point(a), point(b), point(c)));
      if (dot(n, axis) < cosine || dot(n, unit(face(mesh, edge.body))) < cosine) throw rough();
      skin.push({ a, b, c, edge });
    };
    add(u, v, centre);
    if (!edge.keep) {
      add(a, b, v);
      add(a, v, u);
    } else {
      // Extrude only the band under the requested arc, including its ends.
      walls.push({ a, b, edge }, { a: v, b: u, edge });
      if (!loop[j]!.keep) walls.push({ a: b, b: v, edge });
      if (!loop[(i + loop.length - 1) % loop.length]!.keep) walls.push({ a: u, b: a, edge });
    }
  }
  return axis;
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

/** Open contacts without changing the input or changing any split plan. Use in a worker. */
export function smallGaps(mesh: TriMesh, chosen: Uint8Array, sizes: SmallGapSizes, pin?: GapAttachment, mode: 'apply' | 'diagnostic-preview' = 'apply'): SmallGapResult {
  const { positions: p, indices: x } = mesh, count = x.length / 3;
  const { gapMm, wallMm, variationMm, blendMm, maxTurnDeg } = sizes, eps = 4 * roundingOf(p);
  if (chosen.length !== count || mesh.source && mesh.source.length !== count || mesh.shown && mesh.shown.length !== count ||
    p.length % 3 || !p.every(Number.isFinite) || x.some(i => i >= p.length / 3)) throw new MeshError('bad-pick', 'Choose faces on one closed model.');
  if (![gapMm, wallMm, variationMm, blendMm, maxTurnDeg].every(Number.isFinite) || !(gapMm > eps && wallMm > eps && blendMm > eps && variationMm >= 0 && maxTurnDeg > 0 && maxTurnDeg < 90)) throw room();
  if (![sizes.patchMm, sizes.detailBandMm, sizes.bodyBandMm, sizes.narrowBandMm, sizes.jointMm, sizes.reachMm, sizes.falloff, sizes.tension].every(v => Number.isFinite(v) && v > 0)) throw room();
  closed(mesh);
  const { open, attachment, confidence } = contacts(mesh, chosen, wallMm, pin);
  const loopsNeedHinge = (loop: Rim[], count: number) => {
    const runs = loop.filter((e, i) => !e.keep && loop[(i + loop.length - 1) % loop.length]!.keep).length;
    return runs > 1 || (count > 1 && runs > 0);
  };
  // Keep the analytic continuation on simple, sparse rims. It preserves the
  // original surrounding vertices and gives an exact constant gap on planes.
  if (!open.some(l => l.length > 64 || loopsNeedHinge(l, open.length))) {
    try {
      return simpleGaps(mesh, chosen, sizes, open, attachment, confidence);
    } catch (error) {
      if (!(error instanceof MeshError) || error.code !== 'bad-pick') throw error;
    }
  }
  return fairGaps(mesh, chosen, sizes, open, attachment, confidence, mode === 'diagnostic-preview');
}

function simpleGaps(mesh: TriMesh, chosen: Uint8Array, sizes: SmallGapSizes, open: Rim[][], attachment: [number, number][], confidence: SmallGapResult['confidence']): SmallGapResult {
  const { positions: p, indices: x } = mesh, count = x.length / 3;
  const { gapMm, wallMm, variationMm, blendMm, maxTurnDeg } = sizes, eps = 4 * roundingOf(p);
  const pos = Array.from(p), skin: Skin[] = [], walls: Wall[] = [];
  const axes = open.map(loop => patch(mesh, loop, sizes, pos, skin, walls));
  // Also bound turns inside the fill, particularly where the radial sectors meet.
  const patchIndices = Uint32Array.from(skin.flatMap(({ a, b, c }) => [a, b, c]));
  const neighbours = neighboursOf(patchIndices, pos.length / 3);
  const normals = skin.map(({ a, b, c }) => unit(normal(at(pos, a), at(pos, b), at(pos, c))));
  const cosine = Math.cos(maxTurnDeg * Math.PI / 180);
  neighbours.forEach((u, i) => {
    if (u >= 0 && dot(normals[Math.floor(i / 3)]!, normals[u]!) < cosine) throw rough();
  });
  const way = unit(axes.reduce((s, n) => plus(s, n)));
  let liftMm = gapMm;
  for (const n of normals) {
    const slope = dot(n, way);
    if (!(slope > 0)) throw room();
    liftMm = Math.max(liftMm, gapMm / slope);
  }
  if (liftMm > gapMm + variationMm + eps) throw room();

  const pinned = new Set<number>(), twin = new Map<number, number>();
  if (!walls.length) for (const [a] of attachment) pinned.add(a);
  const duplicate = (v: number) => {
    if (!twin.has(v)) twin.set(v, pos.push(...plus(at(pos, v), way, liftMm)) / 3 - 1);
    return twin.get(v)!;
  };
  for (const { a, b, c } of skin) { duplicate(a); duplicate(b); duplicate(c); }
  for (const { a, b } of walls) { duplicate(a); duplicate(b); }

  // Degenerate triangles index the fixed line segments for nearest distance.
  // Ease the displacement at a fixed root instead of stretching one row of faces.
  const rootLine = pinned.size ? new TriTree(p, Uint32Array.from(attachment.flatMap(([a, b]) => [a, b, b]))) : undefined;
  const transition = new Set(pinned);
  const indices = Array.from(x), moved = new Set<number>();
  chosen.forEach((yes, t) => {
    if (!yes) return;
    for (let k = 3 * t; k < 3 * t + 3; k++) {
      const v = x[k]!;
      if (twin.has(v)) indices[k] = twin.get(v)!;
      else if (!pinned.has(v) && !moved.has(v)) {
        moved.add(v);
        const d = rootLine?.nearest(...at(p, v), blendMm) ?? Infinity;
        const f = Math.min(1, d / blendMm);
        if (f < 1) transition.add(v);
        for (let j = 0; j < 3; j++) pos[3 * v + j]! += way[j]! * liftMm * f * f * (3 - 2 * f);
      }
    }
  });
  // A vertex shared without a boundary edge would drag unselected skin.
  for (let i = 0; i < x.length; i++) if (!chosen[Math.floor(i / 3)] && moved.has(x[i]!)) throw rough();
  const source = Array.from({ length: count }, (_, t) => mesh.source?.[t] ?? t);
  const shown = mesh.shown && Array.from(mesh.shown), side = Array.from(chosen, Number);
  const append = (a: number, b: number, c: number, t: number, part: boolean) => {
    indices.push(a, b, c);
    const colour = (i: number) => i >= 0 ? madeLike(i) : i;
    source.push(colour(source[t]!));
    if (shown) shown.push(colour(shown[t]!));
    side.push(Number(part));
  };
  for (const { a, b, c, edge } of skin) {
    append(a, b, c, edge.body, false);
    append(duplicate(c), duplicate(b), duplicate(a), edge.part, true);
  }
  const wallStart = source.length;
  for (const { a, b, edge } of walls) {
    append(a, b, duplicate(b), edge.part, true);
    append(a, duplicate(b), duplicate(a), edge.part, true);
  }
  const out = {
    positions: Float32Array.from(pos), indices: Uint32Array.from(indices), source: Int32Array.from(source),
    ...(shown && { shown: Int32Array.from(shown) })
  };
  closed(out);
  const tree = new TriTree(out.positions, out.indices);
  if (crossings(out.positions, out.indices, undefined, 1, tree).length) throw room();
  const gap = gapMm - eps;
  for (let t = 0; t < source.length; t++) {
    const n = face(out, t);
    if (!length(n) || (t < count && dot(n, face(mesh, t)) <= 0)) throw room();
    if (t < count && !side[t]) continue;
    const ids = at(out.indices, t), points = ids.map(i => at(out.positions, i));
    if (t >= count && t < wallStart && side[t]) {
      // Shoot into both solids from the middle of each new triangle.
      const q = scale(plus(plus(points[0]!, points[1]!), points[2]!), 1 / 3);
      for (const sign of [-1, 1]) {
        const start = sign > 0 ? q : plus(q, way, -liftMm);
        let exit = Infinity;
        tree.ray(start, scale(way, sign), (_, d, s) => {
          if (s === 1 && d > eps) exit = Math.min(exit, d);
        });
        if (!Number.isFinite(exit) || exit < wallMm - eps) throw thin();
      }
    }
    const a = points[0]!, b = points[1]!, c = points[2]!;
    const lo = (k: number) => Math.min(a[k]!, b[k]!, c[k]!) - gap;
    const hi = (k: number) => Math.max(a[k]!, b[k]!, c[k]!) + gap;
    tree.query(lo(0), lo(1), lo(2), hi(0), hi(1), hi(2), u => {
      if (u === t) return;
      const facing = side[t] && !side[u] && t < wallStart;
      // Keep made surfaces, including the ends of the bridge, clear of
      // unrelated folds even at coplanar contacts missed by crossing tests.
      if (!facing && t < count) return;
      const other = at(out.indices, u);
      const root = t < count && u < count && ids.some(i => transition.has(i));
      if ((!facing || root) && other.some(i => ids.includes(i))) return;
      if (!apart(out, points, u, facing && !root ? gap : eps)) throw room();
    });
  }
  return { mesh: out, chosen: Uint8Array.from(side), attachment, confidence, contacts: open.length, liftMm };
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
    if (!long.length) return faces;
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
  return faces;
}

// Solve (L^2 + tension L)x = 0 with fixed skin two rings out. The second
// application of L includes the boundary residual, so the neighbouring
// slope participates even when all the original rim points are free.
function settle(pos: Float32Array, vertices: number[], links: number[][], free: number, tension: number) {
  const n = vertices.length;
  const lap = (x: Float64Array, y: Float64Array, count: number) => {
    for (let i = 0; i < count; i++) {
      const row = links[i]!;
      let v = row.length * x[i]!;
      for (let j = 0; j < row.length; j++) v -= x[row[j]!]!;
      y[i] = v;
    }
  };
  const tmp = new Float64Array(n), out = new Float64Array(n);
  const apply = (x: Float64Array) => {
    lap(x, tmp, n); lap(tmp, out, free);
    for (let i = 0; i < free; i++) out[i]! += tension * tmp[i]!;
  };
  const pre = links.map(row => 1 / (row.length * (row.length + 1 + tension)));
  for (let axis = 0; axis < 3; axis++) {
    const x = Float64Array.from(vertices, v => pos[3 * v + axis]!);
    apply(x);
    const r = new Float64Array(n), d = new Float64Array(n);
    let rr = 0;
    for (let i = 0; i < free; i++) {
      r[i] = -out[i]!; d[i] = r[i]! * pre[i]!; rr += r[i]! * d[i]!;
    }
    const stop = rr * 1e-10;
    for (let pass = 0; pass < 1500 && rr > stop; pass++) {
      apply(d);
      let denom = 0;
      for (let i = 0; i < free; i++) denom += d[i]! * out[i]!;
      const step = rr / denom;
      let next = 0;
      for (let i = 0; i < free; i++) {
        x[i]! += step * d[i]!; r[i]! -= step * out[i]!;
        next += r[i]! * r[i]! * pre[i]!;
      }
      for (let i = 0; i < free; i++) d[i] = r[i]! * pre[i]! + next / rr * d[i]!;
      rr = next;
    }
    for (let i = 0; i < free; i++) pos[3 * vertices[i]! + axis] = x[i]!;
  }
}

function closeSides(mesh: TriMesh, chosen: Uint8Array, s: SmallGapSizes, open: Rim[][], attachment: [number, number][]) {
  const pos = Array.from(mesh.positions), idx = Array.from(mesh.indices);
  const side = Array.from(chosen), source = side.map((_, t) => mesh.source?.[t] ?? t), shown = mesh.shown && Array.from(mesh.shown);
  const fixed = new Set(attachment.flat()), twin = new Map<number, number>(), seeds: number[] = [];
  // Split mixed outlines into open arcs. Each arc closes along a shared
  // chain between its two fixed endpoints. The marked arcs stay welded.
  const cuts: Rim[][] = [];
  for (const loop of open) {
    if (!loop.some(e => e.keep)) { cuts.push(loop); continue; }
    for (let i = 0; i < loop.length; i++) {
      if (loop[i]!.keep || !loop[(i + loop.length - 1) % loop.length]!.keep) continue;
      const cut: Rim[] = [];
      for (let j = i; !loop[j % loop.length]!.keep; j++) cut.push(loop[j % loop.length]!);
      cuts.push(cut);
    }
  }
  for (const cut of cuts) {
    const ids = cut.map(e => e.a);
    const target = Math.max(s.patchMm, 2 * cut.reduce((sum, e) => sum + length(sub(at(pos, e.a), at(pos, e.b))), 0) / cut.length);
    if (cut.at(-1)!.b !== ids[0]) {
      const b = cut.at(-1)!.b, a = ids[0]!, span = sub(at(pos, a), at(pos, b));
      const steps = Math.ceil(length(span) / target);
      ids.push(b);
      for (let i = 1; i < steps; i++) {
        const v = pos.push(...plus(at(pos, b), span, i / steps)) / 3 - 1;
        ids.push(v); fixed.add(v);
      }
    }
    if (ids.length < 3) throw rough();
    const points = ids.map(v => at(pos, v)), faces = disc(points, target);
    const other = ids.map(v => {
      if (fixed.has(v)) return v;
      const w = pos.push(...at(pos, v)) / 3 - 1;
      seeds.push(v, w); twin.set(v, w);
      return w;
    });
    const donors = new TriTree(mesh.positions, Uint32Array.from(cut.flatMap(e => [e.a, e.b, e.b])));
    for (let i = ids.length; i < points.length; i++) for (const list of [ids, other]) {
      const v = pos.push(...points[i]!) / 3 - 1;
      list.push(v); seeds.push(v);
    }
    for (const [a, b, c] of faces) {
      const mid = scale(plus(plus(points[a]!, points[b]!), points[c]!), 1 / 3);
      const e = cut[donors.nearestTriangle(...mid)]!;
      idx.push(ids[a]!, ids[b]!, ids[c]!, other[c]!, other[b]!, other[a]!);
      side.push(0, 1);
      const colour = (i: number) => i >= 0 ? madeLike(i) : i;
      for (const t of [e.body, e.part]) {
        source.push(colour(source[t]!));
        if (shown) shown.push(colour(shown[t]!));
      }
    }
  }
  for (let i = 0; i < mesh.indices.length; i++) if (chosen[Math.floor(i / 3)]) idx[i] = twin.get(idx[i]!) ?? idx[i]!;
  const out = { positions: Float32Array.from(pos), indices: Uint32Array.from(idx), source: Int32Array.from(source), ...(shown && { shown: Int32Array.from(shown) }) };
  closed(out);
  return { out, side, seeds, fixed, contacts: cuts.length };
}

type ClosedSides = ReturnType<typeof closeSides>;

// Build a local graph in solve order: new skin and rim, blend band,
// nearby detail that needs clearance, then two rings of fixed neighbours.
function neighbourhood({ out, side, seeds, fixed }: ClosedSides, s: SmallGapSizes, narrow: boolean) {
  const idx = out.indices, p = out.positions, n = p.length / 3;
  const first = new Int32Array(n).fill(-1), next = new Int32Array(idx.length), mine = new Uint8Array(n);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i]!;
    next[i] = first[v]!; first[v] = i;
    if (side[Math.floor(i / 3)]) mine[v] = 1;
  }
  const to = (i: number) => idx[i % 3 === 2 ? i - 2 : i + 1]!;
  const band = (v: number) => mine[v] ? s.detailBandMm : narrow ? s.narrowBandMm : s.bodyBandMm;
  const dist = new Float64Array(n).fill(Infinity), queue = seeds.slice();
  for (const v of seeds) dist[v] = 0;
  for (let k = 0; k < queue.length; k++) {
    const v = queue[k]!;
    for (let j = first[v]!; j >= 0; j = next[j]!) {
      const u = to(j), d = dist[v]! + length(sub(at(p, u), at(p, v)));
      if (d < dist[u]! && d < Math.min(s.reachMm, band(u) + (narrow ? 0 : s.detailBandMm)) && !fixed.has(u)) {
        dist[u] = d; queue.push(u);
      }
    }
  }
  const region = Array.from(new Set(queue));
  const verts = region.filter(v => dist[v]! < band(v)), fair = verts.length;
  for (const v of region) if (dist[v]! >= band(v)) verts.push(v);
  const near = new Set<number>();
  const extra = new Set<number>();
  const want = s.gapMm + s.variationMm;
  const all = new TriTree(p, out.indices);
  for (let v = 0; v < n; v++) if (mine[v] && !fixed.has(v) && !Number.isFinite(dist[v]!)) {
    const [x, y, z] = at(p, v);
    all.query(x - want, y - want, z - want, x + want, y + want, z + want, t => {
      if (!side[t]) { near.add(t); extra.add(v); }
    });
  }
  for (const v of extra) verts.push(v);
  const free = verts.length;
  const local = new Int32Array(n).fill(-1);
  verts.forEach((v, i) => local[v] = i);
  const links: number[][] = [];
  for (let ring = 0; ring < 2; ring++) {
    const end = verts.length;
    for (let i = links.length; i < end; i++) {
      const row: number[] = [];
      for (let j = first[verts[i]!]!; j >= 0; j = next[j]!) {
        const u = to(j);
        if (local[u] === -1) local[u] = verts.push(u) - 1;
        row.push(local[u]!);
      }
      links.push(row);
    }
  }
  while (links.length < verts.length) links.push([]);

  const bands = [[], []] as number[][];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!;
    if (near.has(i / 3) || [a, b, c].some(v => local[v]! >= 0)) bands[side[i / 3]!]!.push(a, b, c);
  }
  const triangles = bands.map(b => Uint32Array.from(b));
  return { verts, links, local, free, fair, triangles, first, next, mine, band, dist, want };
}

// Fair each side independently. Spread the deficit along the skin before
// offsetting inward along averaged normals. Only the final, full-mesh
// triangle check establishes clearance, including between sampled vertices.
function separate(sides: ClosedSides, s: SmallGapSizes, narrow: boolean, roots: TriTree) {
  const { out } = sides, p = out.positions;
  const { verts, links, local, free, fair, triangles, first, next, mine, band, dist, want } = neighbourhood(sides, s, narrow);
  settle(p, verts, links, fair, s.tension);
  const ease = verts.map(v => Math.min(1, roots.nearest(...at(p, v), s.blendMm) / s.blendMm));
  const smooth = (values: Float64Array, rounds: number, taper = false) => {
    const next = values.slice();
    for (let k = 0; k < rounds; k++) {
      for (let i = 0; i < free; i++) {
        const row = links[i]!;
        let sum = 0;
        for (const j of row) sum += values[j]!;
        const v = verts[i]!;
        const weight = taper ? Math.min(1, Math.max(0, 1 + (band(v) - dist[v]!) / s.detailBandMm)) : 1;
        next[i] = values[i]! + weight * (sum / row.length - values[i]!) / 2;
      }
      values.set(next);
    }
  };
  for (let axis = 0; axis < 3; axis++) {
    const values = Float64Array.from(verts, v => p[v * 3 + axis]!);
    smooth(values, narrow ? 8 : 26, true);
    for (let i = 0; i < free; i++) p[3 * verts[i]! + axis] = values[i]!;
  }
  const total = new Float64Array(free);
  let liftMm = 0;
  for (let turn = 0; turn < 10; turn++) {
    const trees = triangles.map(x => new TriTree(p, x));
    const need = new Float64Array(verts.length);
    let max = 0;
    for (let i = 0; i < free; i++) {
      const v = verts[i]!, d = trees[1 - mine[v]!]!.nearest(...at(p, v), want);
      need[i] = Math.max(0, want * ease[i]! - d);
      max = Math.max(max, need[i]!);
    }
    if (!max || max < s.variationMm / 3) break;
    const normals = [0, 1, 2].map(() => new Float64Array(verts.length));
    for (let i = 0; i < free; i++) {
      const v = verts[i]!;
      for (let j = first[v]!; j >= 0; j = next[j]!) {
        const f = face(out, Math.floor(j / 3));
        for (let k = 0; k < 3; k++) normals[k]![i]! += f[k]!;
      }
    }
    for (const axis of normals) smooth(axis, 12);
    for (let step = 0; step < 20; step++) for (let i = 0; i < free; i++) {
      const v = verts[i]!;
      for (const j of links[i]!) if (j < free && need[j]! > need[i]!) {
        need[i] = Math.max(need[i]!, need[j]! - length(sub(at(p, v), at(p, verts[j]!))) * s.falloff);
      }
    }
    smooth(need, 16);
    for (let i = 0; i < free; i++) {
      const v = verts[i]!, dir = unit([normals[0]![i]!, normals[1]![i]!, normals[2]![i]!]);
      const offset = need[i]! * ease[i]! * 0.65;
      p.set(plus(at(p, v), dir, -offset), 3 * v);
      total[i]! += offset;
      liftMm = Math.max(liftMm, total[i]!);
    }
  }
  // Relax local folds on one side only. Never weld the two skins back together.
  for (let pass = 0; pass < 6; pass++) {
    const affected = new Set<number>();
    for (const x of triangles) {
      for (const { a, b } of crossings(p, x, undefined, 500)) {
        for (const t of [a, b]) for (const v of at(x, t)) {
          if (local[v]! >= 0 && local[v]! < free) affected.add(local[v]!);
        }
      }
    }
    if (!affected.size) break;
    for (let k = 0; k < 4; k++) for (const i of Array.from(affected)) for (const j of links[i]!) if (j < free) affected.add(j);
    for (let k = 0; k < 10; k++) for (const i of affected) {
      const row = links[i]!, v = verts[i]!;
      for (let a = 0; a < 3; a++) {
        let sum = 0;
        for (const j of row) sum += p[3 * verts[j]! + a]!;
        p[3 * v + a] = (p[3 * v + a]! + sum / row.length) / 2;
      }
    }
  }
  return liftMm;
}

function fairGaps(mesh: TriMesh, chosen: Uint8Array, s: SmallGapSizes, open: Rim[][], attachment: [number, number][], confidence: SmallGapResult['confidence'], diagnosticPreview: boolean, narrow = false): SmallGapResult {
  const sides = closeSides(mesh, chosen, s, open, attachment);
  const { out, side, contacts } = sides, p = out.positions;
  const roots = new TriTree(p, Uint32Array.from(attachment.flatMap(([a, b]) => [a, b, b])));
  const liftMm = separate(sides, s, narrow, roots);
  if (!p.every(Number.isFinite)) throw rough();
  const tree = new TriTree(p, out.indices);
  closed(out);
  // A pair can be reported as inherited only when all six original corners
  // and their indices are identical. Edited crossings always fail.
  const unchanged = (t: number) => t < chosen.length && at(out.indices, t).every((v, k) =>
    v === mesh.indices[3 * t + k] && at(p, v).every((x, j) => x === mesh.positions[3 * v + j]));
  const cross = crossings(p, out.indices, undefined, Infinity, tree);
  if (cross.some(({ a, b }) => !unchanged(a) || !unchanged(b))) {
    if (!narrow) return fairGaps(mesh, chosen, s, open, attachment, confidence, diagnosticPreview, true);
    throw room();
  }
  if (cross.length && !diagnosticPreview)
    throw new MeshError('not-closed', 'The original model has crossing faces outside the edit. Fix those faces first.');
  let thinCount = 0;
  for (let t = chosen.length; t < side.length; t++) {
    const [a, b, c] = at(out.indices, t);
    const q = scale(plus(plus(at(p, a), at(p, b)), at(p, c)), 1 / 3);
    let exit = Infinity;
    tree.ray(q, scale(unit(face(out, t)), -1), (_, d, s) => { if (s === 1) exit = Math.min(exit, d) });
    if (exit < s.wallMm || !Number.isFinite(exit)) thinCount++;
  }
  if (thinCount && !diagnosticPreview) throw thin();
  for (let t = 0; t < side.length; t++) if (!length(face(out, t))) throw rough();
  // Certify each near pair by separation, or by containment of the whole
  // detail triangle in one convex tube around an attachment segment.
  // Subdivide ambiguous triangles. At the depth limit fail conservatively.
  function clearAtJoint(points: Vec3[], u: number, depth: number): boolean {
    if (apart(out, points, u, s.gapMm)) return true;
    const a = points[0]!, b = points[1]!, c = points[2]!;
    const centre = scale(plus(plus(a, b), c), 1 / 3);
    const root = roots.nearestTriangle(...centre, s.jointMm);
    if (root >= 0) {
      const [v, w] = attachment[root]!;
      if (points.every(q => toTriangle(p, 3 * v, 3 * w, 3 * w, ...q) < s.jointMm ** 2)) return true;
    }
    if (depth >= 6) return false;
    const ab = scale(plus(a, b), 0.5), bc = scale(plus(b, c), 0.5), ca = scale(plus(c, a), 0.5);
    return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]].every(part => clearAtJoint(part, u, depth + 1));
  }
  for (let t = 0; t < side.length; t++) if (side[t]) {
    const ids = at(out.indices, t), points = ids.map(i => at(p, i));
    const lo = (k: number) => Math.min(...points.map(q => q[k]!)) - s.gapMm;
    const hi = (k: number) => Math.max(...points.map(q => q[k]!)) + s.gapMm;
    tree.query(lo(0), lo(1), lo(2), hi(0), hi(1), hi(2), u => {
      if (!side[u] && !clearAtJoint(points, u, 0)) throw room();
    });
  }
  const warnings = diagnosticPreview ? { unchangedCrossings: cross.length, thinSamples: thinCount } : undefined;
  return { mesh: out, chosen: Uint8Array.from(side), attachment, confidence, contacts, liftMm, warnings };
}
