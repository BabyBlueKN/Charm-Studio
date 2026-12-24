/**
 * Display mesh and exact volume straight from the planar faces a faceted solid was built from.
 * Every face is a flat polygon, so this mesh lies exactly on the B-rep (no deflection) and is
 * much faster than meshing thousands of faces through OCCT. Exports still tessellate the B-rep.
 * Face ids are the index in `faces` (the order the faces were added to the shell); nothing relies
 * on them matching OCCT's own face numbering.
 */
import earcut from 'earcut';
import type { P3, PolyFace } from '@charm-studio/contours';
import type { MeshData } from '../types';

type V3 = [number, number, number];
const sub = (a: P3, b: P3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Area-weighted normal of a face (Newell), holes included: its length is twice the face area. */
function newell(f: PolyFace): V3 {
  let x = 0, y = 0, z = 0;
  for (let k = -1; k < f.holes.length; k++) {
    const r = k < 0 ? f.outer : f.holes[k]!;
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[i + 1 < r.length ? i + 1 : 0]!;
      x += (a[1] - b[1]) * (a[2] + b[2]);
      y += (a[2] - b[2]) * (a[0] + b[0]);
      z += (a[0] - b[0]) * (a[1] + b[1]);
    }
  }
  return [x, y, z];
}

/** Exact enclosed volume (divergence theorem over the planar faces), mm³. */
export function polyVolume(faces: readonly PolyFace[]): number {
  let v = 0;
  for (const f of faces) {
    const n = newell(f);
    const p = f.outer[0]!;
    v += (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / 2;
  }
  return v / 3;
}

/**
 * Triangles for display. Convex triangles and quads (walls) are fanned; faces with holes or more
 * corners (tops, backing, lip) are triangulated in their own plane with earcut. Feature edges are
 * the edges between faces meeting at more than `sharpDeg` (the facets of a draft or fillet are
 * not drawn as lines).
 */
/**
 * earcut drops boundary vertices that are exactly collinear with their neighbours, but the adjacent
 * wall faces still end at them: the mesh would have T-junctions (open edges). Put each dropped
 * vertex back by splitting the triangle on the edge that skipped it: (p, n, x) becomes (p, v, x)
 * and (v, n, x). Rings are consecutive vertex runs from `base` with the given lengths.
 */
function restoreDropped(tri: number[], ringSizes: number[], base: number): void {
  const used = new Set(tri);
  let start = base;
  for (const size of ringSizes) {
    const ring = Array.from({ length: size }, (_, k) => start + k);
    start += size;
    if (ring.every((v) => used.has(v)) || !ring.some((v) => used.has(v))) continue;
    for (let k = 0; k < size; k++) {
      const v = ring[k]!;
      if (used.has(v)) continue;
      let pk = (k - 1 + size) % size, nk = (k + 1) % size;
      while (!used.has(ring[pk]!)) pk = (pk - 1 + size) % size;
      while (!used.has(ring[nk]!)) nk = (nk + 1) % size;
      const p = ring[pk]!, n = ring[nk]!;
      for (let t = 0; t < tri.length; t += 3) {
        const q = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
        const j = [0, 1, 2].find((i) => (q[i] === p && q[(i + 1) % 3] === n) || (q[i] === n && q[(i + 1) % 3] === p));
        if (j === undefined) continue;
        const a = q[j]!, b = q[(j + 1) % 3]!, x = q[(j + 2) % 3]!;
        tri.splice(t, 3, a, v, x);
        tri.push(v, b, x);
        used.add(v);
        break;
      }
    }
  }
}

/** An edge as one number: its first point times this, and its second. */
const EDGE = 2 ** 26;

/**
 * earcut may join two vertices with an edge that runs straight through a third (collinear outline
 * points): the triangles on either side then meet at a T-junction. Every interior edge must appear
 * once each way within the face; an edge that does not is split at the vertex lying on it, which
 * splits its triangle (p, n, x) into (p, v, x) and (v, n, x).
 */
function splitTJunctions(tri: number[], ringSizes: number[], base: number, at: (i: number) => P3): void {
  const ring = new Set<number>(), key = (a: number, b: number) => (a - base) * EDGE + b - base;
  let start = base;
  for (const size of ringSizes) {
    for (let k = 0; k < size; k++) {
      const a = start + k, b = start + ((k + 1) % size);
      ring.add(key(a, b)).add(key(b, a));
    }
    start += size;
  }
  for (let pass = 0; pass < 8; pass++) {
    const edges = new Set<number>();
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) edges.add(key(tri[t + k]!, tri[t + ((k + 1) % 3)]!));
    const open: [number, number][] = [];
    for (const e of edges) {
      const p = base + Math.floor(e / EDGE), n = base + (e % EDGE);
      if (!ring.has(e) && !edges.has(key(n, p))) open.push([p, n]);
    }
    if (!open.length) return;
    const candidates = [...new Set(open.flat())];
    let split = false;
    for (const [p, n] of open) {
      const P = at(p), N = at(n);
      const d = sub(N, P);
      const L = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      const v = candidates.find((c) => {
        if (c === p || c === n) return false;
        const w = sub(at(c), P);
        const t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / L;
        if (!(t > 1e-9 && t < 1 - 1e-9)) return false;
        const off: P3 = [w[0] - t * d[0], w[1] - t * d[1], w[2] - t * d[2]];
        return off[0] * off[0] + off[1] * off[1] + off[2] * off[2] <= 1e-10 * L;
      });
      if (v === undefined) continue;
      for (let t = 0; t < tri.length; t += 3) {
        const q = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
        const j = [0, 1, 2].find((i) => q[i] === p && q[(i + 1) % 3] === n);
        if (j === undefined) continue;
        const x = q[(j + 2) % 3]!;
        tri.splice(t, 3, p, v, x);
        tri.push(v, n, x);
        split = true;
        break;
      }
    }
    if (!split) return;
  }
}

/**
 * Replace zero-area triangles (three collinear boundary points, which earcut emits as an ear) by
 * flipping the long edge with the neighbouring triangle: (a,b,c) with b on a-c and its neighbour
 * (a,c,x) become (a,b,x) and (b,c,x). Every vertex and boundary edge is kept, so the mesh stays
 * closed; only the face's interior diagonals change.
 */
function removeSlivers(tri: number[], at: (i: number) => P3): void {
  const len2 = (p: P3, q: P3) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  const isSliver = (t: number) => {
    const a = at(tri[t]!), b = at(tri[t + 1]!), c = at(tri[t + 2]!);
    const e1 = sub(b, a), e2 = sub(c, a);
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    // Height of the triangle under 0.00001 mm: it collapses to zero area in a float32 STL.
    const longest = Math.max(len2(a, b), len2(a, c), len2(b, c));
    return cx * cx + cy * cy + cz * cz <= 1e-10 * longest;
  };
  for (let pass = 0; pass < 4; pass++) {
    const slivers: number[] = [];
    for (let t = 0; t < tri.length; t += 3) if (isSliver(t)) slivers.push(t);
    if (!slivers.length) return;
    const edgeOf = new Map<number, number>(), key = (a: number, b: number) => a * EDGE + b;
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) edgeOf.set(key(tri[t + k]!, tri[t + ((k + 1) % 3)]!), t);
    let changed = false;
    for (const t of slivers) {
      if (!isSliver(t)) continue;
      // The vertex between the other two is opposite the longest edge.
      const v = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
      let k = 0, best = -1;
      for (let j = 0; j < 3; j++) {
        const d = len2(at(v[(j + 1) % 3]!), at(v[(j + 2) % 3]!));
        if (d > best) [best, k] = [d, j];
      }
      const b = v[k]!, c = v[(k + 1) % 3]!, a = v[(k + 2) % 3]!; // triangle (a, b, c) in order, b in the middle
      const n = edgeOf.get(key(a, c)); // the neighbour across the long edge runs a -> c
      if (n === undefined || n === t) continue;
      const w = [tri[n]!, tri[n + 1]!, tri[n + 2]!];
      const x = w.find((q) => q !== a && q !== c);
      if (x === undefined) continue;
      tri.splice(t, 3, a, b, x);
      tri.splice(n, 3, b, c, x);
      for (const s of [t, n]) for (let j = 0; j < 3; j++) edgeOf.set(key(tri[s + j]!, tri[s + ((j + 1) % 3)]!), s);
      changed = true;
    }
    if (!changed) return;
  }
}

/**
 * Triangles of recent faces (indices into the face's own rings, outer then holes), keyed by the
 * face's exact coordinates: an edit rebuilds the stamp's faces as new objects, but the faces of
 * unchanged pieces have the same points and so the same triangles. A key collision would need
 * two different faces with equal 64-bit hashes and equal point counts.
 */
const faceTriangles = new Map<string, Int32Array>();
function remember(k: string, tri: Int32Array): void {
  if (faceTriangles.size >= 4096) faceTriangles.delete(faceTriangles.keys().next().value!);
  faceTriangles.set(k, tri);
}
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
function faceKey(rings: readonly (readonly P3[])[]): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  let n = 0;
  for (const r of rings) {
    h1 = Math.imul(h1 ^ r.length, 16777619);
    for (const p of r)
      for (let c = 0; c < 3; c++) {
        f64[0] = p[c]!;
        const lo = u32[0]!, hi = u32[1]!;
        h1 = Math.imul(Math.imul(h1 ^ lo, 16777619) ^ hi, 16777619);
        h2 = Math.imul(Math.imul(h2 ^ hi, 2246822507) ^ lo, 3266489909) ^ (h1 >>> 15);
        n++;
      }
  }
  return `${n}:${h1 >>> 0}:${h2 >>> 0}`;
}

/** The corner of a flat quad that points inward, or -1. */
function inwardCorner(q: readonly P3[], u: V3): number {
  for (let i = 0; i < 4; i++) {
    const a = sub(q[i]!, q[(i + 3) % 4]!), b = sub(q[(i + 1) % 4]!, q[i]!);
    if ((a[1] * b[2] - a[2] * b[1]) * u[0] + (a[2] * b[0] - a[0] * b[2]) * u[1] + (a[0] * b[1] - a[1] * b[0]) * u[2] < -1e-9) return i;
  }
  return -1;
}

type Border = { a: P3; b: P3; normal: V3 };
type Patch = { mesh: MeshData; border: Border[] };
const patches = new WeakMap<PolyFace, { faces: PolyFace[]; patch?: Patch }>();

/** Immutable wall and crown faces stay together through seat and groove construction. */
export function registerRelief(faces: PolyFace[]) {
  if (faces.length && !patches.has(faces[0]!)) patches.set(faces[0]!, { faces });
}

function meshPatch(faces: readonly PolyFace[], sharpDeg: number): Patch {
  const border: Border[] = [];
  return { mesh: triangulate(faces, sharpDeg, border), border };
}

export function polyMesh(faces: readonly PolyFace[], sharpDeg = 25): MeshData {
  if (sharpDeg !== 25 || !faces.some(f => patches.has(f))) return triangulate(faces, sharpDeg);
  const parts: Patch[] = [];
  let start = 0;
  for (let i = 0; i < faces.length; i++) {
    const entry = patches.get(faces[i]!);
    if (!entry || !entry.faces.every((f, j) => faces[i + j] === f)) continue;
    if (start < i) parts.push(meshPatch(faces.slice(start, i), sharpDeg));
    parts.push(entry.patch ??= meshPatch(entry.faces, sharpDeg));
    i += entry.faces.length - 1;
    start = i + 1;
  }
  if (start < faces.length) parts.push(meshPatch(faces.slice(start), sharpDeg));

  // Join in original face order. Compare open edges in double precision before
  // conversion to display coordinates, including seams against nested floors.
  const length = (key: 'positions' | 'indices' | 'faceGroups') => parts.reduce((n, p) => n + p.mesh[key].length, 0);
  const positions = new Float32Array(length('positions')), normals = new Float32Array(positions.length);
  const indices = new Uint32Array(length('indices')), faceGroups = new Uint32Array(length('faceGroups'));
  const open = new Map<string, Border>(), lines: number[] = [];
  const cos = Math.cos(sharpDeg * Math.PI / 180);
  let v = 0, t = 0, g = 0;
  for (const { mesh, border } of parts) {
    positions.set(mesh.positions, v);
    normals.set(mesh.normals, v);
    for (let i = 0; i < mesh.indices.length; i++) indices[t + i] = mesh.indices[i]! + v / 3;
    for (let i = 0; i < mesh.faceGroups.length; i += 3) {
      faceGroups[g + i] = mesh.faceGroups[i]! + t;
      faceGroups[g + i + 1] = mesh.faceGroups[i + 1]!;
      faceGroups[g + i + 2] = mesh.faceGroups[i + 2]! + g / 3;
    }
    v += mesh.positions.length;
    t += mesh.indices.length;
    g += mesh.faceGroups.length;
    for (const x of mesh.edges) lines.push(x);
    for (const edge of border) {
      const { a, b, normal: n } = edge;
      const x = a.join(), y = b.join(), key = x < y ? x + '/' + y : y + '/' + x;
      const other = open.get(key);
      if (!other) { open.set(key, edge); continue; }
      open.delete(key);
      const m = other.normal;
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < cos) lines.push(...a, ...b);
    }
  }
  for (const { a, b } of open.values()) lines.push(...a, ...b);
  return { positions, normals, indices, faceGroups, edges: new Float32Array(lines) };
}

/** A triangle flatter than this (mm) says nothing about which way the surface faces. */
const NEEDLE = 0.005;

/**
 * The normals by which edges are drawn. A needle triangle of a few thousandths of a millimetre takes
 * the normal of the face across its longest side: its own is rounding noise, and drew short loose
 * strokes on a smooth slope, or broke the line of a real corner into dots.
 */
function needleNormals(faces: readonly PolyFace[], normals: V3[], pairs: readonly { a: P3; b: P3; f: number; g: number }[]): V3[] {
  const long = new Map<number, number>();
  faces.forEach((f, i) => {
    if (f.holes.length || f.outer.length !== 3) return;
    const [a, b, c] = f.outer as [P3, P3, P3], n = newell(f), far = (p: P3, q: P3) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    // Most are plainly none; the exact lengths are for those that may be one.
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] > 1.001 * NEEDLE * NEEDLE * Math.max(far(a, b), far(b, c), far(c, a))) return;
    const l = Math.max(...[sub(a, b), sub(b, c), sub(c, a)].map((e) => Math.hypot(...e)));
    if (Math.hypot(...n) < NEEDLE * l) long.set(i, l);
  });
  if (!long.size) return normals;
  const across = new Map<number, number>();
  for (const { a, b, f, g } of pairs) {
    if (!long.has(f) && !long.has(g)) continue;
    const l = Math.hypot(...sub(a, b));
    for (const [x, y] of [[f, g], [g, f]] as const) if (long.get(x) === l) across.set(x, y);
  }
  return normals.map((n, i) => {
    let k = i;
    for (let step = 0; step < 8 && across.has(k); step++) k = across.get(k)!;
    return across.has(k) ? n : normals[k]!;
  });
}

function triangulate(faces: readonly PolyFace[], sharpDeg: number, border?: Border[]): MeshData {
  let points = 0;
  for (const f of faces) { points += f.outer.length; for (const h of f.holes) points += h.length; }
  const pos = new Float64Array(3 * points), nrm = new Float32Array(3 * points), idx: number[] = [], groups = new Uint32Array(3 * faces.length);
  let filled = 0;
  const unitNormals: V3[] = [];
  faces.forEach((f, faceId) => {
    const n = newell(f);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const u: V3 = [n[0] / l, n[1] / l, n[2] / l];
    unitNormals.push(u);
    const base = filled / 3;
    const start = idx.length;
    const rings = [f.outer, ...f.holes];
    for (const r of rings)
      for (const p of r) {
        pos[filled] = p[0]; pos[filled + 1] = p[1]; pos[filled + 2] = p[2];
        nrm[filled] = u[0]; nrm[filled + 1] = u[1]; nrm[filled + 2] = u[2];
        filled += 3;
      }
    const fk = f.holes.length === 0 && f.outer.length <= 4 ? null : faceKey(rings);
    const known = fk === null ? undefined : faceTriangles.get(fk);
    if (fk === null) {
      // A quad with a corner that points inward is fanned from that corner, or a triangle would fold over.
      const c = f.outer.length, from = c === 4 ? Math.max(0, inwardCorner(f.outer, u)) : 0;
      for (let i = 1; i + 1 < c; i++) idx.push(base + from, base + ((from + i) % c), base + ((from + i + 1) % c));
    } else if (known) {
      for (let t = 0; t < known.length; t++) idx.push(base + known[t]!);
    } else {
      // Project onto the plane's dominant axis; triangles are re-oriented to the face normal below.
      const ax = Math.abs(u[0]) >= Math.abs(u[1]) && Math.abs(u[0]) >= Math.abs(u[2]) ? 0 : Math.abs(u[1]) >= Math.abs(u[2]) ? 1 : 2;
      const [i0, i1] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
      const flat: number[] = [], holes: number[] = [];
      for (const r of rings) {
        if (r !== f.outer) holes.push(flat.length / 2);
        for (const p of r) flat.push(p[i0 as 0 | 1 | 2], p[i1 as 0 | 1 | 2]);
      }
      let tri = Array.from(earcut(flat, holes, 2), (t) => base + t);
      // earcut skips polygons it finds degenerate (draft slivers under 0.002 mm wide): a face with
      // no triangles leaves its neighbours' edges unpaired. A hole-free face then gets a fan, whose
      // thin triangles keep every edge paired; slivers are flipped away below where possible.
      const expected = f.outer.length - 2 + f.holes.reduce((n, h) => n + h.length + 2, 0);
      if (tri.length / 3 < expected && f.holes.length === 0) {
        tri = [];
        for (let i = 1; i + 1 < f.outer.length; i++) tri.push(base, base + i, base + i + 1);
      }
      const at = (i: number): P3 => [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
      const area = (a: number, b: number, c: number) => {
        const e1 = sub(at(b), at(a)), e2 = sub(at(c), at(a));
        return (e1[1] * e2[2] - e1[2] * e2[1]) * u[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * u[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * u[2];
      };
      // earcut winds one face consistently, either way round: orient the whole face like its normal.
      // (Per triangle, a zero-area triangle's sign is noise and broke the mesh's edge pairing.)
      let total = 0;
      for (let t = 0; t < tri.length; t += 3) total += area(tri[t]!, tri[t + 1]!, tri[t + 2]!);
      if (total < 0) for (let t = 0; t < tri.length; t += 3) [tri[t + 1], tri[t + 2]] = [tri[t + 2]!, tri[t + 1]!];
      restoreDropped(tri, rings.map((r) => r.length), base);
      splitTJunctions(tri, rings.map((r) => r.length), base, at);
      removeSlivers(tri, at);
      idx.push(...tri);
      remember(fk, Int32Array.from(tri, (t) => t - base));
    }
    groups.set([start, idx.length - start, faceId], 3 * faceId);
  });
  // Feature edges: each undirected edge with the faces on both sides. Points are matched exactly
  // (as the old string keys did) through numeric ids, so an edge key is one number.
  // All in rows of numbers: a stamp has a hundred thousand points here, at every step of a slider.
  const most = points, bits = Math.max(4, 32 - Math.clz32(most * 2)), place = new Int32Array(1 << bits).fill(-1), same = new Int32Array(most), xyz = new Float64Array(3 * most);
  let nextId = 0;
  const idOf = (p: P3): number => {
    // Hash of the exact coordinates (−0 and 0 are one point, as in the string keys).
    const h = Math.imul(Math.imul((p[0] * 1e6) | 0, 73856093) ^ Math.imul((p[1] * 1e6) | 0, 19349663) ^ Math.imul((p[2] * 1e6) | 0, 83492791), 0x9e3779b1) >>> (32 - bits);
    for (let i = place[h]!; i >= 0; i = same[i]!) if (xyz[3 * i] === p[0] && xyz[3 * i + 1] === p[1] && xyz[3 * i + 2] === p[2]) return i;
    xyz[3 * nextId] = p[0];
    xyz[3 * nextId + 1] = p[1];
    xyz[3 * nextId + 2] = p[2];
    same[nextId] = place[h]!;
    place[h] = nextId;
    return nextId++;
  };
  // Edges with one face so far, in the order they came, found by the lower number of their two points.
  const seen: ({ a: P3; b: P3; f: number } | null)[] = [], first = new Int32Array(most).fill(-1), after: number[] = [], higher: number[] = [];
  const pairs: { a: P3; b: P3; f: number; g: number }[] = [];
  const lines: number[] = [];
  const cosSharp = Math.cos((sharpDeg * Math.PI) / 180);
  faces.forEach((f, fi) => {
    for (const r of [f.outer, ...f.holes]) {
      const rid = r.map(idOf);
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!, b = r[(i + 1) % r.length]!;
        const ia = rid[i]!, ib = rid[(i + 1) % r.length]!;
        const low = ia < ib ? ia : ib, high = ia < ib ? ib : ia;
        let k = first[low]!;
        while (k >= 0 && (higher[k] !== high || !seen[k])) k = after[k]!;
        if (k < 0) {
          after.push(first[low]!);
          first[low] = seen.length;
          higher.push(high);
          seen.push({ a, b, f: fi });
          continue;
        }
        pairs.push({ a, b, f: seen[k]!.f, g: fi });
        seen[k] = null;
      }
    }
  });
  const facing = needleNormals(faces, unitNormals, pairs);
  for (const { a, b, f, g } of pairs) {
    const n1 = facing[f]!, n2 = facing[g]!;
    if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < cosSharp) lines.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }
  for (const e of seen) {
    if (!e) continue;
    if (border) border.push({ a: e.a, b: e.b, normal: facing[e.f]! });
    else lines.push(e.a[0], e.a[1], e.a[2], e.b[0], e.b[1], e.b[2]); // open edges (none in a closed solid)
  }
  return {
    positions: new Float32Array(pos),
    normals: nrm,
    indices: new Uint32Array(idx),
    faceGroups: groups,
    edges: new Float32Array(lines),
  };
}
