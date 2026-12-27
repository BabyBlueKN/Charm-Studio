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
import { toTriangle, TriTree } from './tree';
import { likeOf, madeLike, MeshError, type TriMesh, type Vec3 } from './types';

/** `smallGapDefaults` explains each. */
export interface SmallGapSizes {
  gapMm: number;
  marginMm: number;
  mostMm: number;
  bendMm: number;
  wallMm: number;
  jointMm: number;
  thingBandMm: number;
  thingShare: number;
  bodyBandMm: number;
  creaseMm: number;
  creaseLeast: number;
  creaseSharp: number;
  creaseMost: number;
  stripShare: number;
  patchMm: number;
  coarseMm: number;
  fineMm: number;
  wayMm: number;
  bodyTension: number;
  filmTension: number;
  thingTension: number;
  shiftTension: number;
  pushTension: number;
  turns: number;
  insideTimes: number;
  nearMm: number;
  flat: number;
  plane: number;
  leastWeight: number;
  mostWeight: number;
  leastAreaMm2: number;
  fold: number;
  mostTriangles: number;
  mostRim: number;
  mostPatch: number;
}
export interface SmallGapOptions {
  /** Red, green and blue per triangle of the original. Without them every triangle counts as a colour of its own, and fewer edges are turned beside the gap. */
  colours?: ArrayLike<number>;
  /** Called again and again. What it throws stops the work; the model stays as it was. */
  tick?: () => void;
}

/** Mark adjacent faces on either side of the joint, or give an undirected edge by vertex number. */
export type GapAttachment = { triangles: Uint8Array } | { edge: readonly [number, number] };
export interface SmallGapResult {
  mesh: TriMesh & { source: Int32Array };
  /** The thing, with its new underside. */
  chosen: Uint8Array;
  /** Edges that stay joined, by vertex numbers of the result. It keeps those of the input; a point put on a long edge comes after them. */
  attachment: [number, number][];
  confidence: 'specified' | 'medium' | 'low';
  contacts: number;
  /** The furthest any place of the thing was shifted, apart from its new underside and rounded edge. */
  liftMm: number;
  /** The furthest any point moved, its rounded edge and the skin beside it included. */
  movedMm: number;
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
/** Of lists of any length: `Math.max(...list)` runs out of room on a long one. */
const largest = (list: Iterable<number>) => { let most = -Infinity; for (const v of list) most = Math.max(most, v); return most; };
const after = (i: number) => i % 3 === 2 ? i - 2 : i + 1;
const thin = () => new MeshError('too-deep', 'The part, or the body behind it, is too thin to print here. Choose another piece or a thicker place to keep joined.');
const room = () => new MeshError('held', 'There is no room for an even gap here without touching another surface. Try a smaller gap or a different edge.');
const far = () => new MeshError('held', 'The part would have to move too far to come free here. Try a smaller gap or split it off instead.');
const rough = () => new MeshError('bad-pick', 'The surface folds back or bends too sharply to fill smoothly. Choose a clearer contact.');
const covered = () => new MeshError('falls-apart', 'The place that stays joined takes up a whole contact, so nothing would come free there. Mark a smaller one.');
const large = () => new MeshError('bad-pick', 'This would become too many triangles to work on here. Simplify the model or choose a smaller piece.');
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

type Solid = TriMesh & { source: Int32Array };
/** The joint would take the whole of a long edge, so the thing is to be divided first. `guess`: the edge the joint was guessed from. */
type Coarse = { guess?: [number, number]; confidence: SmallGapResult['confidence'] };

function contacts(mesh: TriMesh, chosen: Uint8Array, wallMm: number, coarseMm: number, eps: number, pin?: GapAttachment): Coarse | { open: Rim[][]; attachment: [number, number][]; confidence: SmallGapResult['confidence'] } {
  const { positions: p } = mesh;
  const loops = outlines(mesh, chosen, (a, b, part, body) => !!pin && ('edge' in pin ? a !== b && pin.edge.includes(a) && pin.edge.includes(b) : !!(pin.triangles[part] || pin.triangles[body])));
  if (!loops.length) throw joint();
  // With several footprints an edge identifies the whole joint. Prefer the largest
  // footprint without a hint. A single outline has no reliable anatomical cue.
  const twiceArea = (l: Rim[]) => length(l.reduce<Vec3>((s, e) => plus(s, normal(at(p, l[0]!.a), at(p, e.a), at(p, e.b))), [0, 0, 0]));
  let confidence: SmallGapResult['confidence'] = 'specified';
  if (!pin) {
    // Of equal ones the first counts; the model comes sorted by place.
    const sized = loops.map(l => ({ l, area: twiceArea(l) })), most = largest(sized.map(s => s.area)), root0 = sized.find(s => s.area >= most - eps * Math.sqrt(most))!.l;
    loops.splice(0, loops.length, root0, ...sized.filter(s => s.l !== root0).sort((a, b) => b.area - a.area).map(s => s.l));
    const root = loops[0]!;
    confidence = loops.length > 1 && twiceArea(root) > 2 * twiceArea(loops[1]!) ? 'medium' : 'low';
    if (loops.length > 1) root.forEach(e => e.keep = true);
    else {
      const height = (e: Rim) => p[3 * e.a + 2]! + p[3 * e.b + 2]!, half = (e: Rim) => scale(plus(at(p, e.a), at(p, e.b)), 0.5);
      // On level outlines prefer an end over the long side of a limb.
      const mid = scale(root.reduce<Vec3>((s, e) => plus(s, at(p, e.a)), [0, 0, 0]), 1 / root.length);
      const radius = (e: Rim) => length(sub(half(e), mid)), best = (list: Rim[], of: (e: Rim) => number) => { const most = largest(list.map(of)); return list.filter(e => of(e) >= most - 2 * eps); };
      best(best(root, height), radius)[0]!.keep = true;
    }
  }
  if (loops.length > 1 && pin && 'edge' in pin) for (const l of loops) if (l.some(e => e.keep)) l.forEach(e => e.keep = true);
  // A single picked edge can be much shorter than one printed line.
  // Include its immediate neighbours until the band has a usable inner edge.
  if (loops.length === 1) {
    const l = loops[0]!;
    const span = (e: Rim) => length(sub(at(p, e.a), at(p, e.b)));
    const held = l.filter(e => e.keep);
    if (!held.length) throw joint();
    const begin = l.indexOf(held[0]!);
    let width = held.reduce((s, e) => s + span(e), 0);
    for (let i = 1; 2 * wallMm - width > eps && i < l.length; i++) {
      const e = l[(begin + l.length + (i % 2 ? 1 : -1) * Math.ceil(i / 2)) % l.length]!;
      if (e.keep) continue;
      if (span(e) > coarseMm) return { ...(!pin && { guess: [l[begin]!.a, l[begin]!.b] }), confidence };
      width += span(e); e.keep = true;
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
// `spare`: so many triangles may still be added. Room is asked for before each growth.
function disc(points: Vec3[], target: number, { mostRim, mostPatch }: SmallGapSizes, spare: number, tick: () => void) {
  const rim = points.length, faces: Vec3[] = [];
  // The skin of both sides: `rim - 2` triangles each, and two more for each point inside.
  const reserve = (all: number) => { if (all > mostPatch || 2 * (rim - 2 + 2 * (all - rim)) > spare) throw large(); };
  reserve(rim);
  let ring = points.map((_, i) => i);
  while (ring.length > mostRim) {
    for (let i = 1; i < ring.length; i += 2) faces.push([ring[i - 1]!, ring[i]!, ring[(i + 1) % ring.length]!]);
    ring = ring.filter((_, i) => !(i % 2));
  }
  const n = ring.length, cost = new Float64Array(n * n), split = new Int32Array(n * n);
  const q = ring.map(i => points[i]!);
  for (let i = n - 3; i >= 0; i--) for (let j = i + 2; j < n; j++) {
    if (j === i + 2) tick();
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
    reserve(points.length + long.length);
    tick();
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
  for (let turn = 0; turn < 8; turn++, tick()) for (const [a, b] of inner()) {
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
function creased(mesh: TriMesh, chosen: Uint8Array, attachment: [number, number][], { creaseMm, nearMm, creaseLeast, creaseSharp, creaseMost, stripShare }: SmallGapSizes) {
  const { positions: p, indices: x } = mesh, count = chosen.length, near = neighboursOf(x, p.length / 3), like = Int32Array.from(chosen.keys());
  const joints = new TriTree(p, Uint32Array.from(attachment.flatMap(([a, b]) => [a, b, b]))), kept = new Set(attachment.map(([a, b]) => edgeKey(a, b)));
  const mids = new Float32Array(3 * count), sideCost = new Float32Array(3 * count), across = new Float32Array(3 * count).fill(Infinity), rims: number[] = [];
  const known = new Uint8Array(count), mid = (t: number) => { if (!known[t]) { known[t] = 1; mids.set(middle(...corners(mesh, t)), 3 * t); } return at(mids, t); };
  // Only what the outline can reach.
  const reach = new Map<number, number>();
  for (let i = 0; i < x.length; i++) {
    const t = Math.floor(i / 3), u = near[i]!;
    if (chosen[t] && !chosen[u]) { reach.set(t, 0).set(u, 0); if (!kept.has(edgeKey(x[i]!, x[after(i)]!))) rims.push(i); }
  }
  const queue = [...reach.keys()];
  for (let k = 0; k < queue.length; k++) for (const u of at(near, queue[k]!)) {
    const d = reach.get(queue[k]!)! + length(sub(mid(u), mid(queue[k]!)));
    if (d <= creaseMm && d < (reach.get(u) ?? Infinity)) { reach.set(u, d); queue.push(u); }
  }
  // The way each faces, evened over its neighbours twice.
  let facing = new Map<number, Vec3>();
  const wide = new Set(reach.keys());
  for (let ring = 0; ring < 3; ring++) for (const t of [...wide]) for (const u of at(near, t)) wide.add(u);
  for (const t of wide) facing.set(t, unit(face(mesh, t)));
  for (let turn = 0; turn < 2; turn++) { const was = facing; facing = new Map([...was].map(([t, v]) => [t, at(near, t).reduce<Vec3>((s, u) => plus(s, was.get(u) ?? [0, 0, 0]), v)])); }
  // A narrow strip between two runs of the outline, such as the body between two fingers, belongs to neither: its middle stays.
  const runs = outlines(mesh, chosen, () => false).flatMap((l, loop) => { let along = 0; return l.map(e => ({ ...e, loop, along: along += length(sub(at(p, e.a), at(p, e.b))) })).map(e => ({ ...e, all: along })); });
  const lines = new TriTree(p, Uint32Array.from(runs.flatMap(e => [e.a, e.b, e.b])));
  const between = (q: Vec3) => {
    const [d, i] = lines.near(...q), one = runs[i]!, far = stripShare * d;
    let other = false;
    lines.query(q[0] - far, q[1] - far, q[2] - far, q[0] + far, q[1] + far, q[2] + far, j => {
      const e = runs[j]!, off = Math.abs(one.along - e.along);
      if (other || e.loop === one.loop && Math.min(off, one.all - off) <= 4 * creaseMm) return;
      if (toTriangle(p, 3 * e.a, 3 * e.b, 3 * e.b, ...q) <= far * far) other = true;
    });
    return other;
  };
  // Beside a joint, and at one, the outline stays.
  const free = new Map([...reach.keys()].map(t => [t, joints.nearest(...mid(t), creaseMm) >= creaseMm && !between(mid(t))]));
  for (const t of reach.keys()) for (let i = 3 * t; i < 3 * t + 3; i++) {
    const u = near[i]!, way = sub(mid(u), mid(t)), far = length(way) || 1;
    const valley = Math.max(0, dot(sub(unit(facing.get(t)!), unit(facing.get(u)!)), way)) / far / Math.max(far, nearMm);
    sideCost[i] = length(sub(at(p, x[i]!), at(p, x[after(i)]!))) * (creaseLeast + Math.exp(-creaseSharp * Math.min(creaseMost, valley)));
    if (free.get(t) && free.get(u)) across[i] = far;
  }
  const side = snapEdge({ neighbours: near, sideCost, across }, chosen, creaseMm), done = new Uint8Array(count), rimsAt = new Map<number, number[]>();
  for (const i of rims) for (const t of [Math.floor(i / 3), near[i]!]) (rimsAt.get(t) ?? rimsAt.set(t, []).get(t)!).push(i);
  // Each connected piece that changed sides takes its colours from the outline at that piece, never from another contact nearby.
  for (const seed of reach.keys()) {
    if (side[seed] === chosen[seed] || done[seed]) continue;
    const piece = [seed];
    done[seed] = 1;
    for (let k = 0; k < piece.length; k++) for (const u of at(near, piece[k]!)) if (!done[u] && side[u] !== chosen[u] && chosen[u] === chosen[seed]) { done[u] = 1; piece.push(u); }
    const donors = [...new Set(piece.flatMap(t => rimsAt.get(t) ?? []))];
    if (!donors.length) { for (const t of piece) side[t] = chosen[t]!; continue; }
    const lines = new TriTree(p, Uint32Array.from(donors.flatMap(i => [x[i]!, x[after(i)]!, x[after(i)]!])));
    for (const t of piece) { const i = donors[lines.nearestTriangle(...mid(t))]!; like[t] = side[t] ? Math.floor(i / 3) : near[i]!; }
  }
  return { side, like };
}

/**
 * Halves the long edges of the thing, so that a shift can run out along it, and shorter ones on either side near the outline, where the skin is
 * bent. The shape stays. Of a `sharp` shape nothing is bent.
 */
function finer(mesh: TriMesh, chosen: Uint8Array, kept: Set<number>, sharp: boolean, { coarseMm, fineMm, thingBandMm, bodyBandMm, mostTriangles }: SmallGapSizes, tick: () => void) {
  const pos = Array.from(mesh.positions), line: number[] = [], near = neighboursOf(mesh.indices, pos.length / 3);
  const span = (a: number, b: number) => length(sub(at(pos, a), at(pos, b)));
  mesh.indices.forEach((a, i) => { const b = mesh.indices[after(i)]!; if (chosen[Math.floor(i / 3)] && !chosen[near[i]!]) line.push(a, b, b); });
  const lines = new TriTree(mesh.positions, Uint32Array.from(line));
  let list = Array.from(mesh.indices), from = Array.from(chosen.keys()), fresh: Uint8Array | undefined, ever = new Uint8Array(from.length);
  for (;;) {
    tick();
    const half = new Map<number, number>();
    for (let i = 0; i < list.length; i++) {
      if (i % 30000 === 0) tick();
      // What was not divided has been judged before; the body's edges are looked at from one side.
      if (fresh && !fresh[Math.floor(i / 3)] || list[i]! > list[after(i)]! && !chosen[from[Math.floor(i / 3)]!]) continue;
      const a = list[i]!, b = list[after(i)]!, key = edgeKey(a, b), long = span(a, b), one = chosen[from[Math.floor(i / 3)]!]!, reach = (one ? thingBandMm : bodyBandMm) + long / 2;
      if (long <= fineMm || half.has(key)) continue;
      const mid = scale(plus(at(pos, a), at(pos, b)), 0.5);
      if (!(one && long > coarseMm) && (sharp || lines.nearest(...mid, reach) >= reach)) continue;
      const m = pos.push(...mid) / 3 - 1;
      half.set(key, m);
      // Each halved edge adds two triangles.
      if (list.length / 3 + 2 * half.size > mostTriangles) throw large();
      if (kept.has(key)) kept.add(edgeKey(a, m)).add(edgeKey(m, b));
    }
    if (!half.size) return { positions: Float32Array.from(pos), indices: Uint32Array.from(list), from, halved: Array.from(ever.keys()).filter(t => ever[t]) };
    const next: number[] = [], origin: number[] = [], made = new Uint8Array(list.length / 3 + 2 * half.size), grown = new Uint8Array(made.length);
    const put = (f: Vec3, t: number, cut = 0, once = cut) => {
      const k = [0, 1, 2].filter(k => half.has(edgeKey(f[k]!, f[after(k)]!))).sort((i, j) => span(f[j]!, f[after(j)]!) - span(f[i]!, f[after(i)]!))[0];
      if (k === undefined) { made[origin.length] = cut; grown[origin.length] = once; next.push(f[0], f[1], f[2]); origin.push(t); return; }
      const a = f[k]!, b = f[after(k)]!, c = f[after(after(k))]!, m = half.get(edgeKey(a, b))!;
      put([a, m, c], t, 1); put([m, b, c], t, 1);
    };
    from.forEach((t, i) => put(at(list, i), t, 0, ever[i]));
    list = next; from = origin; fresh = made; ever = grown;
  }
}

/**
 * Solves (L² + tension L) x = 0, L the difference from the neighbours, for the first `free` of `vertices`; the others keep their values.
 * The second L takes in the slope of the skin outside. Where `hold` is set, x is drawn to `goal`.
 */
function settle(values: Float32Array | Float64Array, { vertices, first, links, weights, areas, free }: Net, tension: number, tick: () => void, hold?: Uint8Array, goal?: Float64Array) {
  const n = vertices.length, list = () => new Float64Array(3 * n), tmp = list(), out = list(), x = list(), r = list(), d = list(), stiff = new Float64Array(free);
  // The three axes go together; each keeps its own steps.
  const lap = (x: Float64Array, y: Float64Array, count: number) => {
    for (let i = 0, j = 0; i < count; i++) {
      const x0 = x[3 * i]!, x1 = x[3 * i + 1]!, x2 = x[3 * i + 2]!, end = first[i + 1]!;
      let a = 0, b = 0, c = 0;
      for (; j < end; j++) {
        const u = 3 * links[j]!, w = weights[j]!;
        a += w * (x0 - x[u]!); b += w * (x1 - x[u + 1]!); c += w * (x2 - x[u + 2]!);
      }
      y[3 * i] = a; y[3 * i + 1] = b; y[3 * i + 2] = c;
    }
  };
  const apply = (x: Float64Array) => {
    lap(x, tmp, n);
    for (let i = 0, k = 0; i < n; i++) for (const end = k + 3, a = 1 / areas[i]!; k < end; k++) tmp[k] = tmp[k]! * a + tension * x[k]!;
    lap(tmp, out, free);
    if (hold) for (let i = 0; i < free; i++) if (hold[i]) for (let k = 3 * i; k < 3 * i + 3; k++) out[k]! += stiff[i]! * x[k]!;
  };
  for (let i = 0; i < free; i++) {
    let all = 0, rest = 0;
    for (let j = first[i]!; j < first[i + 1]!; j++) { all += weights[j]!; rest += weights[j]! ** 2 / areas[links[j]!]!; }
    stiff[i] = all * all / areas[i]! + rest + tension * all || 1;
  }
  vertices.forEach((v, i) => { for (let k = 0; k < 3; k++) x[3 * i + k] = values[3 * v + k]!; });
  apply(x);
  const ease = stiff.map((s, i) => 1 / s / (hold?.[i] ? 2 : 1)), rr = new Float64Array(3), stop = new Float64Array(3);
  for (let i = 0; i < free; i++) for (let k = 0; k < 3; k++) {
    const j = 3 * i + k;
    r[j] = (hold?.[i] ? stiff[i]! * goal![j]! : 0) - out[j]!; d[j] = r[j]! * ease[i]!; rr[k]! += r[j]! * d[j]!;
  }
  for (let k = 0; k < 3; k++) stop[k] = rr[k]! * 1e-8;
  for (let pass = 0; pass < 2500 && rr.some((v, k) => v > stop[k]!); pass++) {
    if (pass % 50 === 0) tick();
    apply(d);
    for (let k = 0; k < 3; k++) {
      let denom = 0, next = 0;
      for (let j = k; j < 3 * free; j += 3) denom += d[j]! * out[j]!;
      // An axis that is done stands still.
      const a = rr[k]! > stop[k]! ? rr[k]! / denom : 0;
      if (!a) continue;
      for (let i = 0, j = k; i < free; i++, j += 3) { x[j]! += a * d[j]!; const v = r[j]! -= a * out[j]!; next += v * v * ease[i]!; }
      const turn = next / rr[k]!;
      rr[k] = next;
      for (let i = 0, j = k; i < free; i++, j += 3) d[j] = r[j]! * ease[i]! + turn * d[j]!;
    }
  }
  for (let i = 0; i < free; i++) for (let k = 0; k < 3; k++) values[3 * vertices[i]! + k] = x[3 * i + k]!;
}
/** `weights`: the usual cotangents, so that small triangles beside large ones are not drawn over them. */
type Net = { vertices: number[]; first: Int32Array; links: Int32Array; weights: Float64Array; areas: Float64Array; free: number };

/** Whether two triangles are shown in one colour. */
function painter({ source, shown }: Pick<TriMesh, 'source' | 'shown'>, colours?: ArrayLike<number>) {
  const paint = (t: number) => { const s = (shown ?? source)![t]!; return s < 0 ? likeOf(s) : s; };
  return (t: number, u: number) => { const a = paint(t), b = paint(u); return a === b || !!colours && a >= 0 && b >= 0 && [0, 1, 2].every(k => colours[3 * a + k] === colours[3 * b + k]); };
}
/** Triangle `t` and `u` got other corners: they no longer lie on the triangles they came from. */
function remade({ source, shown }: TriMesh, t: number, u: number) {
  for (const list of [source!, shown]) if (list && list[t] !== list[u]) for (const f of [t, u]) if (list[f]! >= 0) list[f] = madeLike(list[f]!);
}

/** A sliver that lies folded onto its neighbour opens when the edge between them is turned, if both new ones then face as the skin round them. None is turned twice (`done`). */
function unfolded(out: TriMesh, side: Uint8Array, near: Int32Array, bad: ReadonlySet<number>, linked: (a: number, b: number) => boolean, done: Set<number>, colours?: ArrayLike<number>) {
  const { positions: p, indices: x } = out, same = painter(out, colours), before = done.size;
  for (const t of bad) for (let i = 3 * t; i < 3 * t + 3; i++) {
    const u = near[i]!, a = x[i]!, b = x[after(i)]!;
    if (!bad.has(u) || side[t] !== side[u] || !same(t, u) || [t, u, ...at(near, t), ...at(near, u)].some(f => done.has(f)) || dot(face(out, t), face(out, u)) >= 0) continue;
    const c = x[after(after(i))]!, d = at(x, u).find(v => v !== a && v !== b)!, round = [...at(near, t), ...at(near, u)].filter(f => f !== t && f !== u).reduce<Vec3>((s, f) => plus(s, unit(face(out, f))), [0, 0, 0]);
    const now: [Vec3, Vec3] = [[c, d, b], [d, c, a]];
    if (linked(c, d) || now.some(f => dot(normal(at(p, f[0]), at(p, f[1]), at(p, f[2])), round) <= 0)) continue;
    x.set(now[0], 3 * t); x.set(now[1], 3 * u);
    remade(out, t, u);
    done.add(t).add(u);
    break;
  }
  return done.size > before;
}

/**
 * Turns the shared edge of two nearly flat neighbours wherever that makes better triangles, among those that touch `band`. Long thin triangles
 * across a bend show as teeth. Colours stay: only neighbours of the same one take part.
 */
function turned({ positions: p, indices: x, source, shown }: TriMesh, side: Uint8Array, band: { has(v: number): boolean }, flat: number, colours?: ArrayLike<number>) {
  const same = painter({ source, shown }, colours);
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
      if (a > b || !band.has(a) && !band.has(b) || u === undefined || !side[u] || !same(t, u)) continue;
      const c = at(x, t).find(v => v !== a && v !== b)!, d = at(x, u).find(v => v !== a && v !== b)!;
      if (corner.has(name(c, d)) || corner.has(name(d, c))) continue;
      const was = [at(x, t), at(x, u)] as const, now: [Vec3, Vec3] = [[c, d, b], [d, c, a]], ways = [...was, ...now].map(way);
      if (Math.min(...now.map(good)) <= 1.01 * Math.min(...was.map(good)) || ways.some(v => dot(v, ways[0]!) < flat)) continue;
      corner.delete(name(a, b)); corner.delete(name(b, a));
      put(t, now[0]); put(u, now[1]);
      remade({ positions: p, indices: x, source, shown }, t, u);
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
function closeSides(mesh: TriMesh & { from: number[] }, input: Solid, chosen: Uint8Array, like: Int32Array, open: Rim[][], sizes: SmallGapSizes, tick: () => void) {
  const pos = Array.from(mesh.positions), idx = Array.from(mesh.indices), side = mesh.from.map(t => chosen[t]!), count = side.length;
  // `source` stays where a triangle lies; one that changed sides is shown as its new side.
  const made = (i: number) => i >= 0 ? madeLike(i) : i, own = input.shown ?? input.source, moved = like.some((u, t) => u !== t);
  const source = mesh.from.map(t => input.source[t]!), shown = input.shown || moved ? mesh.from.map(t => like[t] === t ? own[t]! : made(own[like[t]!]!)) : undefined;
  const cuts: Rim[][] = [], patch: number[] = [], lips: number[] = [], pairs: [number, number][] = [], rim = new Set<number>(), hinge: number[] = [];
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
  for (const [number, line] of cuts.entries()) {
    const cut = line.at(-1)!.b === line[0]!.a ? line : narrowest(pos, line, sizes.creaseMm);
    for (const e of line) if (!cut.includes(e)) hinge.push(e.a, e.b, e.b);
    const ids = cut.map(e => e.a), a = ids[0]!, b = cut.at(-1)!.b, whole = a === b;
    const spans = cut.map(e => length(sub(at(pos, e.a), at(pos, e.b))));
    const target = Math.max(sizes.patchMm, 2 * spans.reduce((s, l) => s + l) / cut.length);
    if (!whole) {
      const way = sub(at(pos, a), at(pos, b)), steps = Math.max(1, Math.ceil(length(way) / target));
      ids.push(b);
      for (let i = 1; i < steps; i++) ids.push(pos.push(...plus(at(pos, b), way, i / steps)) / 3 - 1);
      for (let i = cut.length; i < ids.length; i++) hinge.push(ids[i]!, ids[(i + 1) % ids.length]!, ids[i]!);
    }
    if (ids.length < 3) throw rough();
    const points = ids.map(v => at(pos, v)), faces = disc(points, target, sizes, sizes.mostTriangles - side.length, tick);
    const other = ids.map((v, i) => {
      if (!whole && !(i > 0 && i < cut.length)) return v;
      const w = pos.push(...at(pos, v)) / 3 - 1;
      for (const c of cut[i]!.fan) idx[c] = w;
      rim.add(v);
      pairs.push([v, w]);
      return w;
    });
    cut.forEach((_, i) => { for (const list of [ids, other]) { const a = list[i]!, b = list[(i + 1) % list.length]!; lips.push(a, b, b); } });
    for (const q of points.slice(ids.length)) {
      const v = pos.push(...q, ...q) / 3 - 2;
      ids.push(v); other.push(v + 1); pairs.push([v, v + 1]);
    }
    const donors = new TriTree(mesh.positions, Uint32Array.from(cut.flatMap(e => [e.a, e.b, e.b])));
    for (const [a, b, c] of faces) {
      const e = cut[donors.nearestTriangle(...middle(points[a]!, points[b]!, points[c]!))]!;
      idx.push(ids[a]!, ids[b]!, ids[c]!, other[c]!, other[b]!, other[a]!);
      side.push(0, 1); patch.push(number, number);
      for (const t of [e.body, e.part]) { source.push(made(source[t]!)); shown?.push(made(shown[t]!)); }
    }
  }
  const out = { positions: Float32Array.from(pos), indices: Uint32Array.from(idx), source: Int32Array.from(source), ...(shown && { shown: Int32Array.from(shown) }) };
  return { out, side: Uint8Array.from(side), count, pairs, rim, hinge, lips, patch };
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

/** The part of a mesh whose triangles come within `mm` of the box round the points that pass `inside`; `ids` are their numbers in the whole. */
function nearby({ positions: p, indices: x }: TriMesh, inside: ArrayLike<number>, mm: number, take: (t: number) => boolean = () => true) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ids: number[] = [];
  for (let i = 0; i < p.length; i++) if (inside[Math.floor(i / 3)]) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]! - mm); hi[i % 3] = Math.max(hi[i % 3]!, p[i]! + mm); }
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    let near = take(t);
    for (let k = 0; near && k < 3; k++) near = Math.min(p[a + k]!, p[b + k]!, p[c + k]!) <= hi[k]! && Math.max(p[a + k]!, p[b + k]!, p[c + k]!) >= lo[k]!;
    if (near) ids.push(t);
  }
  const indices = new Uint32Array(3 * ids.length);
  ids.forEach((t, i) => indices.set(x.subarray(3 * t, 3 * t + 3), 3 * i));
  return { ids, indices, tree: new TriTree(p, indices) };
}
type Nearby = ReturnType<typeof nearby>;

/** Pairs of triangles that run through each other in `out` and did not in `input`, or not as deep. */
function crossed(input: TriMesh, count: number, { positions: p }: TriMesh, changed: Uint8Array, { ids, indices, tree }: Nearby, rounding: number, tick: () => void) {
  const met = crossings(p, indices, i => { if (i % 5000 === 0) tick(); return !!changed[ids[i]!]; }, Infinity, tree).filter(c => c.depthMm > rounding).map(c => ({ ...c, a: ids[c.a]!, b: ids[c.b]! }));
  const old = [...new Set(met.flatMap(c => [c.a, c.b]))].filter(t => t < count);
  const was = new Map(crossings(input.positions, Uint32Array.from(old.flatMap(t => at(input.indices, t)))).map(c => [edgeKey(old[c.a]!, old[c.b]!), c.depthMm]));
  return met.filter(c => !(was.get(edgeKey(c.a, c.b))! >= c.depthMm - rounding)).flatMap(c => [c.a, c.b]);
}

/** Triangles that lie folded onto a neighbour or have no height left, and did not before. `was`: the same triangles before anything moved. */
function folded({ positions: p, indices: x }: TriMesh, was: TriMesh, count: number, near: Int32Array, changed: Uint8Array, fold: number, rounding: number) {
  const bad = new Set<number>(), old = 3 * count;
  const flat = (m: TriMesh, t: number) => { const q = corners(m, t); return length(normal(...q)) <= rounding * Math.max(...q.map((a, k) => length(sub(a, q[after(k)]!)))); };
  const over = (m: TriMesh, t: number, u: number) => dot(unit(face(m, t)), unit(face(m, u))) < -fold;
  changed.forEach((yes, t) => {
    if (!yes) return;
    if (flat({ positions: p, indices: x }, t)) { if (3 * t >= old || !flat(was, t)) bad.add(t); return; }
    for (let i = 3 * t; i < 3 * t + 3; i++) {
      const u = near[i]!;
      if (flat({ positions: p, indices: x }, u) || !over({ positions: p, indices: x }, t, u)) continue;
      if (3 * t < old && 3 * u < old && at(was.indices, t).filter(v => at(was.indices, u).includes(v)).length === 2 && over(was, t, u)) continue;
      bad.add(t).add(u);
    }
  });
  return bad;
}

/** Whether every changed triangle has only corners with one fan of triangles round them. */
function fans(x: Uint32Array, near: Int32Array, changed: Uint8Array, points: number) {
  const left = new Int32Array(points), seen = new Uint8Array(points);
  for (const v of x) left[v]!++;
  return x.every((v, start) => {
    if (!changed[Math.floor(start / 3)] || seen[v]) return true;
    seen[v] = 1;
    let i = start;
    do { left[v]!--; const t = 3 * near[i]!; i = t + [0, 1, 2].find(k => x[t + k] === v)!; } while (i !== start);
    return !left[v];
  });
}

/** Whether skin that `counts` lies straight behind any point of triangle `t`, less than `most` away through the material. Exact: the other triangles are cut to what lies behind this one. */
function behind(m: TriMesh, t: number, { ids, tree }: Nearby, most: number, eps: number, counts: (u: number, spot: Vec3, facing: number, depth: number) => boolean) {
  const q = corners(m, t), n = unit(face(m, t)), own = at(m.indices, t), deep = (w: Vec3) => dot(sub(q[0], w), n);
  const within = [...q.map((a, k) => { const out = cross(n, unit(sub(q[after(k)]!, a))); return (w: Vec3) => dot(sub(w, a), out) - eps; }), (w: Vec3) => deep(w) - eps];
  const box = [...q, ...q.map(a => plus(a, n, -most))], lo = [0, 1, 2].map(k => Math.min(...box.map(a => a[k]!))), hi = [0, 1, 2].map(k => Math.max(...box.map(a => a[k]!)));
  let met = false;
  tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, i => {
    const u = ids[i]!, way = face(m, u);
    if (met || dot(way, n) >= 0 || at(m.indices, u).some(v => own.includes(v))) return;
    let part: Vec3[] = corners(m, u);
    for (const inside of within) {
      const far = part.map(inside);
      part = part.flatMap((a, k) => {
        const l = (k + 1) % part.length, f = far[k]!, g = far[l]!, edge = f > 0 !== g > 0 ? [plus(a, sub(part[l]!, a), f / (f - g))] : [];
        return f > 0 ? [a, ...edge] : edge;
      });
    }
    if (!part.length) return;
    const facing = dot(unit(way), n);
    met = [...part, scale(part.reduce((a, b) => plus(a, b)), 1 / part.length)].some(w => deep(w) < most && counts(u, plus(w, n, deep(w)), facing, deep(w)));
  });
  return met;
}

/** Refuses material thinner than `wallMm` behind any changed skin, unless it was as thin before. */
function thick(out: TriMesh, was: TriMesh, side: Uint8Array, old: number, patch: number[], changed: Uint8Array, { wallMm, marginMm, flat }: SmallGapSizes, roots: TriTree, lips: number[], now: Nearby, eps: number, tick: () => void) {
  const edge = new TriTree(out.positions, Uint32Array.from(lips)), away = (q: Vec3) => Math.min(edge.nearest(...q), roots.nearest(...q)), inner: number[] = [];
  patch.forEach((c, i) => { inner[c] = Math.max(inner[c] ?? 0, away(middle(...corners(out, old + i)))); });
  for (let t = 0; t < side.length; t++) {
    if (t % 5000 === 0) tick();
    if (!changed[t]) continue;
    // Right at its edge every skin is thin. A contact too narrow to have more than edge is measured in its middle, and there only
    // against skin that faces the other way: that is a plate, and skin at a slant is the edge again. So it is for all old skin, from half a wall off the edge.
    const fresh = t >= old, own = fresh ? Math.min(wallMm, inner[patch[t - old]!]! / 2) : wallMm / 2;
    if (behind(out, t, now, wallMm, eps, (u, q, facing, depth) => {
      const far = away(q);
      return side[u] === side[t] && (fresh && far >= wallMm || facing < -flat && far >= (u < old ? own : wallMm)) && (fresh || u >= old || apart(was, corners(was, t), u, depth + marginMm));
    })) throw thin();
  }
}

/** Refuses too little air away from the joint. */
function airy(out: TriMesh, side: Uint8Array, { gapMm, marginMm, jointMm }: SmallGapSizes, roots: TriTree, { ids, tree }: Nearby, tick: () => void) {
  // Where the edge of the joint's surroundings runs through a triangle, only the pieces inside them are left out; the smallest ones on that edge count whole.
  const clear = (points: Vec3[]): void => {
    const off = points.map(q => roots.nearest(...q, jointMm)), spans = points.map((q, k) => length(sub(q, points[after(k)]!))), long = Math.max(...spans);
    if (Math.max(...off) + long < jointMm) return;
    if (Math.min(...off) < jointMm && long > marginMm / 2) {
      const k = spans.indexOf(long), a = points[k]!, b = points[after(k)]!, c = points[after(after(k))]!, m = scale(plus(a, b), 0.5);
      clear([a, m, c]); clear([m, b, c]);
      return;
    }
    const lo = [0, 1, 2].map(k => Math.min(...points.map(q => q[k]!)) - gapMm), hi = [0, 1, 2].map(k => Math.max(...points.map(q => q[k]!)) + gapMm);
    tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, u => { if (!side[ids[u]!] && !apart(out, points, ids[u]!, gapMm)) throw room(); });
  };
  for (let t = 0; t < side.length; t++) { if (side[t]) clear(corners(out, t)); if (t % 5000 === 0) tick(); }
}

/** Each length in its own units: a gap finer than the coordinates can tell apart is a matter of where the model lies, not of room. */
function sound(sizes: SmallGapSizes, eps: number) {
  const { turns, mostTriangles, mostRim, mostPatch, flat, plane, fold, leastWeight, mostWeight, fineMm, coarseMm, marginMm, gapMm } = sizes;
  if (!Object.values(sizes).every(v => Number.isFinite(v) && v > 0) || ![turns, mostTriangles, mostRim, mostPatch].every(Number.isInteger) || mostRim < 3 || flat >= 1 || plane >= 1 || fold >= 1 || leastWeight > mostWeight || fineMm > coarseMm)
    throw new MeshError('bad-pick', 'These sizes for the gap do not fit together.');
  if (Math.min(marginMm, gapMm, fineMm / 4) <= eps) throw new MeshError('bad-pick', 'The model lies too far from the origin for a gap this fine. Move it to the middle first.');
}

/** The numbers 0 to `n`, sorted; equal ones stay as they are. */
const sorted = (n: number, by: (a: number, b: number) => number) => Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => by(a, b) || a - b);

/**
 * Open contacts without changing the input or changing any split plan. Use in a worker. The work is done on a copy sorted by where
 * everything lies, so the order of the triangles and points of the model makes no difference; the result has the order of the input again.
 */
export function smallGaps(mesh: TriMesh, chosen: Uint8Array, sizes: SmallGapSizes, pin?: GapAttachment, options: SmallGapOptions = {}): SmallGapResult {
  const { positions: p, indices: x } = mesh, count = x.length / 3, points = p.length / 3;
  if (chosen.length !== count || mesh.source && mesh.source.length !== count || mesh.shown && mesh.shown.length !== count ||
    p.length % 3 || !p.every(Number.isFinite) || x.some(i => i >= points)) throw new MeshError('bad-pick', 'Choose faces on one closed model.');
  if (pin && 'triangles' in pin && pin.triangles.length !== count) throw joint();
  if (count > sizes.mostTriangles) throw large();
  /** By the first of three numbers, then the second, then the third. */
  const triple = (list: ArrayLike<number>) => (a: number, b: number) => list[3 * a]! - list[3 * b]! || list[3 * a + 1]! - list[3 * b + 1]! || list[3 * a + 2]! - list[3 * b + 2]!;
  const byPoint = sorted(points, triple(p)), rank = new Uint32Array(points);
  byPoint.forEach((v, i) => { rank[v] = i; });
  const turned = x.map((_, i) => { const t = i - i % 3, f = [rank[x[t]!]!, rank[x[t + 1]!]!, rank[x[t + 2]!]!]; return f[(f.indexOf(Math.min(...f)) + i % 3) % 3]!; });
  const order = sorted(count, triple(turned));
  const triples = <T extends Float32Array | Uint32Array>(list: T, by: Uint32Array) => list.map((_, i) => list[3 * by[Math.floor(i / 3)]! + i % 3]!) as T;
  const { mesh: out, chosen: side, ...rest } = opened({ positions: triples(p, byPoint), indices: triples(turned, order), source: Int32Array.from(order, t => mesh.source ? mesh.source[t]! : t), ...(mesh.shown && { shown: Int32Array.from(order, t => mesh.shown![t]!) }) },
    Uint8Array.from(order, t => chosen[t]!), sizes, pin && ('edge' in pin ? { edge: [rank[pin.edge[0]] ?? -1, rank[pin.edge[1]] ?? -1] } : { triangles: Uint8Array.from(order, t => pin.triangles[t]!) }), options);
  const name = (v: number) => v < points ? byPoint[v]! : v, home = Uint32Array.from(side, (_, t) => t < rest.from.length ? order[rest.from[t]!]! : count), back = sorted(side.length, (a, b) => home[a]! - home[b]!);
  const positions = triples(out.positions, Uint32Array.from({ length: out.positions.length / 3 }, (_, v) => v < points ? rank[v]! : v));
  const { from: _, attachment, ...told } = rest;
  return { ...told, mesh: { positions, indices: triples(out.indices.map(name), back), source: Int32Array.from(back, t => out.source[t]!), ...(out.shown && { shown: Int32Array.from(back, t => out.shown![t]!) }) },
    chosen: Uint8Array.from(back, t => side[t]!), attachment: attachment.map(([a, b]) => [name(a), name(b)]) };
}

/** `smallGaps` on a model in its fixed order. `from`: the triangle each one of the result was before; the new skin comes after them. */
function opened(mesh: Solid, chosen: Uint8Array, sizes: SmallGapSizes, pin?: GapAttachment, { colours, tick = () => {} }: SmallGapOptions = {}): SmallGapResult & { from: number[] } {
  const { positions: p0 } = mesh, { gapMm, marginMm, wallMm, jointMm } = sizes;
  const rounding = roundingOf(p0), eps = 4 * rounding;
  sound(sizes, eps);
  closed(mesh);
  tick();
  let confidence: SmallGapResult['confidence'] | undefined;
  let base = mesh, first0: number[] | undefined, on = chosen, pinned = pin, found: ReturnType<typeof contacts> = contacts(base, on, wallMm, sizes.coarseMm, eps, pinned);
  // An outline with long edges belongs to a plain shape with sharp edges: it lies where it should, and nothing is bent.
  const line = outlines(base, on, () => false).flat(), sharp = line.reduce((s, { a, b }) => s + length(sub(at(p0, a), at(p0, b))), 0) >= sizes.bodyBandMm * line.length;
  if (!('open' in found)) {
    const { positions, indices, from } = finer(base, on, new Set(), sharp, sizes, tick), all = (list: ArrayLike<number>) => from.map(t => list[t]!);
    first0 = from;
    base = { positions, indices, source: Int32Array.from(all(base.source)), ...(base.shown && { shown: Int32Array.from(all(base.shown)) }) };
    on = Uint8Array.from(all(on));
    if (found.guess) { pinned = { edge: found.guess }; confidence = found.confidence; }
    else if (pinned && 'triangles' in pinned) pinned = { triangles: Uint8Array.from(all(pinned.triangles)) };
    found = contacts(base, on, wallMm, Infinity, eps, pinned);
    if (!('open' in found)) throw joint();
  }
  // A small contact right beside the joint would get too little air, so it stays joined as well.
  const { attachment } = found, held = new TriTree(base.positions, Uint32Array.from(attachment.flatMap(([a, b]) => [a, b, b]))), want = gapMm + marginMm, full = jointMm * (1 - Math.sqrt(marginMm / want));
  const beyond = found.open.filter(l => l.some(e => held.nearest(...at(base.positions, e.a), full) >= full));
  if (!beyond.length) throw covered();
  for (const l of found.open) if (!beyond.includes(l)) for (const e of l) attachment.push([e.a, e.b]);
  const { side: thingSide, like } = sharp ? { side: on, like: Int32Array.from(on.keys()) } : creased(base, on, attachment, sizes);
  tick();
  const kept = new Set(attachment.map(([a, b]) => edgeKey(a, b))), fine = finer(base, thingSide, kept, sharp, sizes, tick);
  const open = outlines(fine, fine.from.map(t => thingSide[t]!), (a, b) => kept.has(edgeKey(a, b))).filter(l => l.some(e => !e.keep));
  const { out, side, count: old, pairs, rim, hinge, lips, patch } = closeSides(fine, base, thingSide, like, open, sizes, tick);
  const p = out.positions, x = out.indices, n = p.length / 3, before = p.slice();
  // Halving a coarse shape leaves slivers in its plane, which the shift would fold.
  turned(out, side, new Set(fine.halved.flatMap(t => side[t] ? at(x, t) : [])), sizes.plane, colours);
  const started = { positions: before, indices: x.slice() };
  const shape = edges(x);
  if (shape.shells !== 1) throw joint();
  if (shape.open.length || shape.flipped.length || shape.nonManifold.length) throw rough();
  tick();

  // The corners at each vertex, and the net of springs round a set of vertices with two rings outside it.
  const first = new Int32Array(n), next = new Int32Array(x.length), mine = new Uint8Array(n), theirs = new Uint8Array(n);
  const linkCorners = () => { first.fill(-1); x.forEach((v, i) => { next[i] = first[v]!; first[v] = i; (side[Math.floor(i / 3)] ? mine : theirs)[v] = 1; }); };
  linkCorners();
  const round = (v: number) => { const list: number[] = []; for (let i = first[v]!; i >= 0; i = next[i]!) list.push(x[after(i)]!); return list; };
  const net = (inside: Iterable<number>, one: number): Net => {
    const vertices = [...inside], free = vertices.length, starts = [0], links: number[] = [], weights: number[] = [], areas: number[] = [], local = new Map(vertices.map((v, i) => [v, i]));
    const cotangent = (a: Vec3, b: Vec3, c: Vec3) => dot(sub(b, a), sub(c, a)) / (length(normal(a, b, c)) || 1e-12);
    for (let ring = 0; ring < 2; ring++) for (let i = areas.length, end = vertices.length; i < end; i++) {
      const row = new Map<number, number>(), v = vertices[i]!;
      let area = 0;
      for (let j = first[v]!; j >= 0; j = next[j]!) if (side[Math.floor(j / 3)] === one) {
        const u = x[after(j)]!, w = x[after(after(j))]!, [a, b, c] = [at(p, v), at(p, u), at(p, w)];
        row.set(u, (row.get(u) ?? 0) + cotangent(c, a, b) / 2).set(w, (row.get(w) ?? 0) + cotangent(b, c, a) / 2);
        area += length(normal(a, b, c)) / 6;
      }
      for (const [u, w] of row) {
        if (!local.has(u)) local.set(u, vertices.push(u) - 1);
        links.push(local.get(u)!); weights.push(Math.min(sizes.mostWeight, Math.max(sizes.leastWeight, w)));
      }
      starts.push(links.length); areas.push(Math.max(area, sizes.leastAreaMm2));
    }
    while (areas.length < vertices.length) { starts.push(links.length); areas.push(1); }
    return { vertices, first: Int32Array.from(starts), links: Int32Array.from(links), weights: Float64Array.from(weights), areas: Float64Array.from(areas), free };
  };
  /** Vertices of one side within `mm` along the skin of a fine outline. A coarse outline is meant to be sharp and stays. */
  const beside = (seeds: (readonly [vertex: number, begin: number])[], one: number, mm: number, wall: Set<number>) => {
    const far = new Map(seeds), queue = [...far.keys()];
    for (let k = 0; k < queue.length; k++) for (const u of round(queue[k]!)) {
      const d = far.get(queue[k]!)! + length(sub(at(p, u), at(p, queue[k]!)));
      if (d < mm && d < (far.get(u) ?? Infinity) && mine[u] === one && !wall.has(u)) { far.set(u, d); queue.push(u); }
    }
    return far;
  };
  const roots = new TriTree(p, Uint32Array.from([...attachment.flatMap(([a, b]) => [a, b, b]), ...hinge])), fixed = new Set([...attachment.flat(), ...[...kept].flatMap(k => [Math.floor(k / 2 ** 26), k % 2 ** 26]), ...hinge]);
  const smoothRim = sharp ? [] : pairs.filter(([v]) => rim.has(v)), skin = pairs.filter(([v]) => !rim.has(v)).map(([v]) => v);

  // The new skin starts as taut as a soap film, so that nothing slides within a plane later. That is where its points are measured from, and in a sharp shape where the body's stay.
  const both = () => { for (const [v, w] of pairs) p.copyWithin(3 * w, 3 * v, 3 * v + 3); };
  settle(p, net(skin, 0), sizes.filmTension, tick);
  both();
  before.set(p);
  // The body: its new skin and a narrow band round the outline settle together, everything further out stays.
  const strip = beside(smoothRim.map(([v]) => [v, 0]), 0, sizes.bodyBandMm, fixed);
  if (!sharp) settle(p, net(new Set([...skin, ...strip.keys()]), 0), sizes.bodyTension, tick);
  both();
  // What the thing can come near on its way.
  const { ids: bodyFaces, tree: body } = nearby(out, mine, sizes.mostMm + sizes.insideTimes * want, t => !side[t]);
  const out1 = new Float64Array(3 * n);
  for (const t of bodyFaces) { const f = face(out, t); for (const v of at(x, t)) for (let k = 0; k < 3; k++) out1[3 * v + k]! += f[k]!; }

  // The thing: the way off the body at each place of the contact, evened over its surroundings, then carried along the whole thing.
  const ease = (v: number) => { const f = roots.nearest(...at(p, v), jointMm) / jointMm; return f < 1 ? f * (2 - f) : 1; };
  const widest: number[] = [];
  patch.forEach((c, i) => { for (const v of at(x, old + i)) widest[c] = Math.max(widest[c] ?? 0, ease(v)); });
  if (widest.some(e => e * want < gapMm)) throw covered();
  // The way changes slowly, so the new skin counts by cells of a sixth of the distance it is evened over. Beyond three times that it counts nothing.
  const cells = new Map<string, { mid: Vec3; way: Vec3; many: number }>(), blocks = new Map<string, { mid: Vec3; way: Vec3 }[]>();
  const block = (q: Vec3) => q.map(v => Math.floor(v / sizes.wayMm / 3)) as Vec3;
  for (let t = old; t < side.length; t += 2) {
    const mid = middle(...corners(out, t)), key = mid.map(v => Math.round(6 * v / sizes.wayMm)).join(), cell = cells.get(key) ?? { mid: [0, 0, 0], way: [0, 0, 0], many: 0 };
    cells.set(key, { mid: plus(cell.mid, mid), way: plus(cell.way, face(out, t)), many: cell.many + 1 });
  }
  for (const { mid, way, many } of cells.values()) { const m = scale(mid, 1 / many), key = block(m).join(); (blocks.get(key) ?? blocks.set(key, []).get(key)!).push({ mid: m, way }); }
  const shift = new Float64Array(3 * n), goal = new Set(pairs.map(([, w]) => w)), near27 = new Map<string, { mid: Vec3; way: Vec3 }[]>();
  const patches = (q: Vec3) => {
    const c = block(q), key = c.join(), known = near27.get(key);
    if (known) return known;
    const list = Array.from({ length: 27 }, (_, i) => blocks.get([c[0] + i % 3 - 1, c[1] + Math.floor(i / 3) % 3 - 1, c[2] + Math.floor(i / 9) - 1].join()) ?? []).flat();
    near27.set(key, list);
    return list;
  };
  for (const w of goal) {
    const q = at(p, w);
    shift.set(scale(unit(patches(q).reduce<Vec3>((s, { mid, way }) => plus(s, way, Math.exp(-((length(sub(q, mid)) / sizes.wayMm) ** 2))), [0, 0, 0])), want * ease(w)), 3 * w);
  }
  const thing = Array.from(mine.keys()).filter(v => mine[v] && !theirs[v] && !fixed.has(v));
  settle(shift, net(thing.filter(v => !goal.has(v)), 1), sizes.shiftTension, tick);
  const move = (by: Float64Array) => { for (const v of thing) for (let k = 0; k < 3; k++) p[3 * v + k]! += by[3 * v + k]!; };
  move(shift);
  // Its new edge is rounded.
  // Under a narrow thing only a share of its width is, or the rounding would hollow it out.
  const lip = new TriTree(before, Uint32Array.from(lips)), inner: number[] = [], share = new Map<number, number>();
  patch.forEach((c, i) => { inner[c] = Math.max(inner[c] ?? 0, lip.nearest(...middle(...corners(started, old + i)))); });
  patch.forEach((c, i) => { for (const v of at(x, old + i)) share.set(v, Math.max(0, sizes.thingBandMm - sizes.thingShare * inner[c]!)); });
  const band = beside(smoothRim.map(([, w]) => [w, share.get(w)!]), 1, sizes.thingBandMm, fixed);
  for (const [v, d] of band) if (d > sizes.thingBandMm * ease(v)) band.delete(v);
  turned(out, side, band, sizes.flat, colours);
  linkCorners();
  settle(p, net(band.keys(), 1), sizes.thingTension, tick);
  /** What moved or is new, and all that is near it. */
  const region = () => {
    const moved = new Uint8Array(n), changed = new Uint8Array(side.length);
    for (let i = 0; i < p.length; i++) if (p[i] !== before[i]) moved[Math.floor(i / 3)] = 1;
    for (let i = 0; i < x.length; i++) if (moved[x[i]!] || i >= 3 * old || x[i] !== started.indices[i]) changed[Math.floor(i / 3)] = 1;
    // New skin counts even where it did not move.
    for (let i = 3 * old; i < x.length; i++) moved[x[i]!] = 1;
    return { changed, around: nearby(out, moved, Math.max(want, wallMm)) };
  };
  const solid = ({ changed, around } = region()) => thick(out, started, side, old, patch, changed, sizes, roots, lips, around, rounding, tick);
  // A thin place first shows as one without room.
  const stuck = () => { solid(); return room(); };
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
    if (most >= last) throw stuck();
    last = most;
    settle(step, whole, sizes.pushTension, tick, hold, by);
    move(step);
  }
  if (!p.every(Number.isFinite)) throw rough();
  const way = (v: number) => length(sub(at(p, v), at(before, v))), furthest = (list: Iterable<number>) => { let most = 0; for (const v of list) most = Math.max(most, way(v)); return most; };
  if (furthest(thing.filter(v => !band.has(v) && !goal.has(v))) > sizes.mostMm) throw far();
  // Where the new edge runs into a joint the skin can fold by a few thousandths; its corners are drawn to the middle of their neighbours.
  const loose = new Set([...strip.keys(), ...skin, ...goal, ...band.keys()]);
  const flipped = new Set<number>();
  let near = neighboursOf(x, n), now = region();
  for (let turn = 0; ; now = region()) {
    tick();
    const through = crossed(started, old, out, now.changed, now.around, rounding, tick), bad = new Set([...through, ...folded(out, started, old, near, now.changed, sizes.fold, rounding)]);
    if (!bad.size) break;
    // Only once nothing runs through anything: until then the points have to give way first. This takes no turn, and ends as no triangle is turned twice.
    if (!through.length && unfolded(out, side, near, bad, (a, b) => round(a).includes(b) || round(b).includes(a), flipped, colours)) { near = neighboursOf(x, n); linkCorners(); continue; }
    const still = new Set([...bad].flatMap(t => at(x, t)).filter(v => loose.has(v)));
    if (turn >= sizes.turns || !still.size) throw stuck();
    // Each time one ring wider: a sliver between points that stay only opens when what is round it gives way.
    for (let ring = 0; ring < turn; ring++) for (const v of [...still]) for (const u of round(v)) if (loose.has(u)) still.add(u);
    for (let sweep = 0; sweep <= turn; sweep++) for (const v of still) { const q = round(v); p.set(scale(q.reduce<Vec3>((s, u) => plus(s, at(p, u)), [0, 0, 0]), 1 / q.length), 3 * v); }
    turn++;
  }
  // All that changed is judged once more as it is now.
  if (!fans(x, near, now.changed, n)) throw rough();
  const free = new Set<number>(), other = nearby(out, mine, want, t => !side[t]).tree;
  patch.forEach((c, i) => { if (!free.has(c) && side[old + i] && other.nearest(...middle(...corners(out, old + i)), gapMm) >= gapMm) free.add(c); });
  const many = largest(patch) + 1;
  if (free.size < many) throw covered();
  solid(now);
  airy(out, side, sizes, roots, now.around, tick);
  const liftMm = furthest(thing.filter(v => !band.has(v) && !goal.has(v))), movedMm = furthest(Array(n).keys());
  if (liftMm > sizes.mostMm || movedMm > sizes.bendMm) throw far();
  return { mesh: out, chosen: side, attachment, confidence: confidence ?? found.confidence, contacts: many, liftMm, movedMm, from: first0 ? fine.from.map(t => first0![t]!) : fine.from };
}
