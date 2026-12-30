/** Vertex welding, edge pairing and shells. */
import type { TriMesh } from './types';

/** Joins vertices with bit-identical coordinates and drops triangles that collapse. Moves nothing. */
/** So far a point is moved where a surface touches itself, mm: far more than rounding, far less than a printer shows. */
const APART_MM = 2e-3;
/**
 * A solid whose surface touches itself along an edge is closed by its numbers, and no longer once it is saved: a file keeps only where
 * points are, so there four triangles share an edge. The points that lie at one place there are moved a hair apart, each toward the
 * triangles it belongs to. The same mesh when there is nothing to do or it does not help.
 */
export function unpinched<M extends TriMesh>(mesh: M): M {
  let now = mesh;
  for (let round = 0; round < 4; round++) {
    // Nearly always there is nothing to do, and that is soon told.
    if (!pinched(now)) return now;
    const { positions: p, indices: x } = now, at = new Map<string, number[]>(), name = (v: number): string => `${p[3 * v]! + 0},${p[3 * v + 1]! + 0},${p[3 * v + 2]! + 0}`, place = new Int32Array(p.length / 3);
    for (let v = 0; v < place.length; v++) { const key = name(v), list = at.get(key); if (list) { list.push(v); place[v] = place[list[0]!]!; } else { at.set(key, [v]); place[v] = v; } }
    const uses = new Map<number, number>(), bad = new Set<number>(), n = place.length;
    for (let i = 0; i < x.length; i++) {
      const a = place[x[i]!]!, b = place[x[i % 3 === 2 ? i - 2 : i + 1]!]!;
      if (a === b) { bad.add(a); continue; }
      const key = Math.min(a, b) * n + Math.max(a, b), many = (uses.get(key) ?? 0) + 1;
      uses.set(key, many);
      if (many > 2) bad.add(a).add(b);
    }
    if (!bad.size) return now;
    // Toward the middle of the triangles around it; two that belong to the same triangles go different ways by being moved differently far.
    const move = new Map<number, [number, number, number]>();
    for (const list of at.values()) if (list.length > 1 && bad.has(place[list[0]!]!)) for (const v of list) move.set(v, [0, 0, 0]);
    if (!move.size) return mesh;
    for (let t = 0; t < x.length; t += 3) for (let k = 0; k < 3; k++) {
      const m = move.get(x[t + k]!);
      if (m) for (let c = 0; c < 3; c++) m[c]! += p[3 * x[t]! + c]! + p[3 * x[t + 1]! + c]! + p[3 * x[t + 2]! + c]! - 3 * p[3 * x[t + k]! + c]!;
    }
    const positions = Float32Array.from(p);
    let i = 0;
    for (const [v, m] of move) { const l = Math.hypot(...m) || 1, by = (APART_MM * (1 + (i++ % 3) / 2)) / l; for (let c = 0; c < 3; c++) positions[3 * v + c]! += by * m[c]!; }
    now = { ...now, positions };
  }
  return now;
}

/** Whether more than two triangles meet along an edge, or one has an edge of no length, with all points at one place taken as one. */
function pinched({ positions: p, indices: x }: TriMesh): boolean {
  const n = p.length / 3, bits = new Int32Array(p.length), place = new Uint32Array(n);
  new Float32Array(bits.buffer).set(p);
  for (let i = 0; i < bits.length; i++) if (bits[i] === -2147483648) bits[i] = 0; // -0 equals 0
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  for (let i = 0; i < n; i++) {
    const a = bits[3 * i]!, b = bits[3 * i + 1]!, c = bits[3 * i + 2]!;
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x45d9f3b);
    h = (h ^ (h >>> 13)) & (size - 1);
    for (;;) {
      const v = table[h]!;
      if (v < 0) { table[h] = place[i] = i; break; }
      if (bits[3 * v] === a && bits[3 * v + 1] === b && bits[3 * v + 2] === c) { place[i] = v; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const { start, by, high } = byLower(x, n, place), of = new Uint32Array(n).fill(0xffffffff), many = new Uint32Array(n);
  for (let v = 0; v < n; v++) for (let i = v ? start[v - 1]! : 0; i < start[v]!; i++) {
    const to = high[by[i]!]!;
    if (to === v) return true;
    if (of[to] !== v) { of[to] = v; many[to] = 0; }
    if (++many[to]! > 2) return true;
  }
  return false;
}

/** The half-edges by their lower point, in the order they come: what belongs together lies together, and a large model needs no table that is all over the memory. `start`: where the ones of a point end in `by`. */
function byLower(indices: Uint32Array, points: number, place?: Uint32Array): { low: Uint32Array; high: Uint32Array; start: Uint32Array; by: Uint32Array } {
  const half = indices.length, low = new Uint32Array(half), high = new Uint32Array(half), start = new Uint32Array(points + 1), by = new Uint32Array(half);
  for (let h = 0; h < half; h += 3) {
    let a = indices[h]!, b = indices[h + 1]!, c = indices[h + 2]!;
    if (place) { a = place[a]!; b = place[b]!; c = place[c]!; }
    if (a < b) { low[h] = a; high[h] = b; } else { low[h] = b; high[h] = a; }
    if (b < c) { low[h + 1] = b; high[h + 1] = c; } else { low[h + 1] = c; high[h + 1] = b; }
    if (c < a) { low[h + 2] = c; high[h + 2] = a; } else { low[h + 2] = a; high[h + 2] = c; }
    start[low[h]!]!++;
    start[low[h + 1]!]!++;
    start[low[h + 2]!]!++;
  }
  for (let v = 0, sum = 0; v <= points; v++) { const many = start[v]!; start[v] = sum; sum += many; }
  for (let h = 0; h < half; h++) by[start[low[h]!]!++] = h;
  return { low, high, start, by };
}

/** Points at one place as one: for each its number, counted as they first come, and the first point of each number. */
export function placesOf(p: Float32Array): { of: Uint32Array; first: Uint32Array } {
  const n = p.length / 3;
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), of = new Uint32Array(n), first = new Uint32Array(n), bits = new Int32Array(p.length);
  new Float32Array(bits.buffer).set(p);
  for (let i = 0; i < bits.length; i++) if (bits[i] === -2147483648) bits[i] = 0; // -0 equals 0
  let count = 0;
  for (let i = 0; i < n; i++) {
    const x = bits[3 * i]!, y = bits[3 * i + 1]!, z = bits[3 * i + 2]!;
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x45d9f3b);
    h = (h ^ (h >>> 13)) & (size - 1);
    for (;;) {
      const v = table[h]!;
      if (v < 0) {
        table[h] = count;
        first[count] = i;
        of[i] = count++;
        break;
      }
      const o = 3 * first[v]!;
      if (bits[o] === x && bits[o + 1] === y && bits[o + 2] === z) {
        of[i] = v;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  return { of, first: first.slice(0, count) };
}
/** Those points themselves. */
export function pointsAt(p: Float32Array, first: Uint32Array): Float32Array {
  const out = new Float32Array(3 * first.length);
  first.forEach((i, v) => { out[3 * v] = p[3 * i]!; out[3 * v + 1] = p[3 * i + 1]!; out[3 * v + 2] = p[3 * i + 2]!; });
  return out;
}

export function weld(mesh: TriMesh): TriMesh & { source: Int32Array } {
  const { positions: p, indices } = mesh, { of: remap, first } = placesOf(p);
  const tri = new Uint32Array(indices.length);
  const source = new Int32Array(indices.length / 3);
  let t = 0;
  for (let f = 0; f < indices.length / 3; f++) {
    const a = remap[indices[3 * f]!]!, b = remap[indices[3 * f + 1]!]!, c = remap[indices[3 * f + 2]!]!;
    if (a === b || b === c || a === c) continue;
    tri[3 * t] = a;
    tri[3 * t + 1] = b;
    tri[3 * t + 2] = c;
    source[t++] = mesh.source ? mesh.source[f]! : f;
  }
  return { positions: pointsAt(p, first), indices: tri.slice(0, t * 3), source: source.slice(0, t) };
}

/**
 * The mesh with its points joined, ready for checking or cutting. Different points can share a spot (bodies touching along an
 * edge, or corners rounded together); when joining them would damage a closed model, its own connections are kept.
 */
export function connect(mesh: TriMesh): TriMesh & { source: Int32Array } {
  const welded = weld(mesh);
  if (!isClosed(welded.indices) && isClosed(mesh.indices)) {
    return { positions: mesh.positions, indices: mesh.indices, source: mesh.source ?? Int32Array.from({ length: mesh.indices.length / 3 }, (_, t) => t) };
  }
  return welded;
}

function isClosed(indices: Uint32Array): boolean {
  const e = edges(indices);
  return !e.open.length && !e.nonManifold.length && !e.flipped.length;
}

export interface Edges {
  /** Triangle and corner (3 * triangle + corner) of one example per faulty edge. */
  open: number[];
  nonManifold: number[];
  flipped: number[];
  /** Shell number per triangle, connected across edges. */
  shell: Int32Array;
  shells: number;
}

export function edges(indices: Uint32Array): Edges {
  const half = indices.length, tris = half / 3;
  let points = 0;
  for (let h = 0; h < half; h++) if (indices[h]! >= points) points = indices[h]! + 1;
  const { low, high, by } = byLower(indices, points);
  const forward = new Uint8Array(half), back = new Uint8Array(half);
  const parent = new Int32Array(tris);
  for (let i = 0; i < tris; i++) parent[i] = i;
  const root = (x: number): number => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]!]!;
    return x;
  };
  // For the lower point at hand: the first half-edge to each other point.
  const of = new Uint32Array(points).fill(0xffffffff), first = new Uint32Array(points);
  for (let i = 0; i < half; i++) {
    const h = by[i]!, lo = low[h]!, hi = high[h]!;
    if (of[hi] !== lo) {
      of[hi] = lo;
      first[hi] = h;
      forward[h] = 1;
      continue;
    }
    const g = first[hi]!;
    if (indices[g] === indices[h]) {
      if (forward[g]! < 255) forward[g]!++;
    } else if (back[g]! < 255) back[g]!++;
    const x = root((h / 3) | 0), y = root((g / 3) | 0);
    if (x !== y) parent[x] = y;
  }
  const out: Edges = { open: [], nonManifold: [], flipped: [], shell: new Int32Array(tris), shells: 0 };
  for (let h = 0; h < half; h++) {
    if (!forward[h]) continue;
    const f = forward[h]!, b = back[h]!;
    if (f + b === 1) out.open.push(h);
    else if (f + b > 2) out.nonManifold.push(h);
    else if (f !== 1) out.flipped.push(h);
  }
  const id = new Int32Array(tris).fill(-1);
  for (let t = 0; t < tris; t++) {
    const r = root(t);
    if (id[r]! < 0) id[r] = out.shells++;
    out.shell[t] = id[r]!;
  }
  return out;
}

/** Signed volume per shell (divergence theorem). Meaningful only for closed shells. */
export function volumes(mesh: TriMesh, shell?: Int32Array, shells = 1): Float64Array {
  const { positions: p, indices: x } = mesh;
  const out = new Float64Array(shells);
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    out[shell ? shell[t]! : 0]! +=
      (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
        p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
        p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) /
      6;
  }
  return out;
}

export const volume = (mesh: TriMesh): number => volumes(mesh)[0]!;

export function triangleArea(p: Float32Array, x: Uint32Array, t: number): number {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
  const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
}

/** Distance from vertex offset `v` of `q` to triangle `t`. */
export function distance(q: ArrayLike<number>, v: number, p: Float32Array, x: Uint32Array, t: number): number {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
  const px = q[v]!, py = q[v + 1]!, pz = q[v + 2]!;
  const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  const wx = px - p[a]!, wy = py - p[a + 1]!, wz = pz - p[a + 2]!;
  if (!wx && !wy && !wz) return 0;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n2 = nx * nx + ny * ny + nz * nz;
  if (n2 > 0) {
    const g = ((wy * vz - wz * vy) * nx + (wz * vx - wx * vz) * ny + (wx * vy - wy * vx) * nz) / n2;
    const h = ((uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz) / n2;
    if (g >= 0 && h >= 0 && g + h <= 1) return Math.abs(wx * nx + wy * ny + wz * nz) / Math.sqrt(n2);
  }
  const toEdge = (i: number, j: number): number => {
    const dx = p[j]! - p[i]!, dy = p[j + 1]! - p[i + 1]!, dz = p[j + 2]! - p[i + 2]!;
    const ex = px - p[i]!, ey = py - p[i + 1]!, ez = pz - p[i + 2]!;
    const l = dx * dx + dy * dy + dz * dz;
    const s = l ? Math.max(0, Math.min(1, (ex * dx + ey * dy + ez * dz) / l)) : 0;
    return Math.hypot(ex - s * dx, ey - s * dy, ez - s * dz);
  };
  return Math.min(toEdge(a, b), toEdge(b, c), toEdge(c, a));
}
