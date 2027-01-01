import type { GridPart } from './gridCut';
import { checkMesh } from './check';
import { concat, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { connect, edges, triangleArea, volume } from './topology';
import { TriTree } from './tree';
import { MeshError } from './types';

export interface HollowSizes {
  /** Material left everywhere between the room inside and the outside. */
  wallMm: number;
  /** Solid from the lowest point of the part up to here. */
  solidMm: number;
  /** Rooms smaller than this stay filled. */
  leastMm3: number;
  /** Under a wide flat lid the roof is made of ridges this far apart, with ribs between them. */
  ridgeMm: number;
  /** So much more behind the faces of a cut (source -1), for what is taken off them afterwards: the room behind a seam (jointRoom.ts). */
  behindMm?: number;
  railRoots?: GridPart['railRoots'];
}
export interface HollowResult { mesh: Local; hollowMm3: number; rooms: number }

/** How many cells the space is looked at in. More is finer and slower. */
const CELLS = 3e6;
/** A wall may be this much thinner than asked: rounding. */
const OFF_MM = 0.02;

/**
 * Makes closed room inside a part. The skin stays exactly as it is. The room keeps the wall on all sides, ends above the solid bottom, and
 * has a roof that leans 45 degrees and rests on the walls, so that it prints without supports inside when the part stands as it does here.
 * Null when there is no room worth it.
 */
export function hollowPart(engine: Engine, part: Local, { wallMm, solidMm, leastMm3, ridgeMm, behindMm = 0, railRoots }: HollowSizes): HollowResult | null {
  if (!(wallMm > 0) || !(solidMm >= 0)) throw new MeshError('level', 'The wall of a hollow part needs a thickness.');
  const grid = gridOf(part, wallMm), inside = insideOf(part, grid), tree = new TriTree(part.positions, part.indices), far = distances(part, grid, tree, wallMm, inside), floor = grid.low[2] + solidMm;
  const cut = behindMm > 0 ? hiddenOf(part) : null, cutTree = cut && new TriTree(cut.positions, cut.indices);
  if (cut) distances(cut, grid, cutTree!, wallMm + behindMm, inside).forEach((d, i) => { far[i] = Math.min(far[i]!, d - behindMm); });
  // Keep a full wall behind each sliding rail, even when its head is wide enough to hollow.
  for (const { axis, at, out } of railRoots ?? []) {
    const stride = axis === 0 ? 1 : grid.n[0];
    for (let i = 0; i < far.length; i++) {
      const x = grid.from[axis]! + (Math.floor(i / stride) % grid.n[axis]!) * grid.h;
      far[i] = Math.min(far[i]!, out * (at - x));
    }
  }
  let more = 0.25 * grid.h;
  const shells = firstOf(part);
  for (let round = 0; round < 6; round++) {
    const made = withSolids((own) => {
      const field = roomOf(grid, far, inside, wallMm + more, floor, ridgeMm);
      if (!field) return null;
      const solid = own(engine.Manifold.levelSet(field.at, { min: field.min, max: field.max }, 1.6 * grid.h)), rooms = solid.decompose().map(own).filter((r) => r.volume() >= leastMm3);
      return rooms.map((r): Local => {
        // With fewer triangles, unless that lets the surface pass through itself.
        const mesh = (q: typeof r): Local => {
          const m = q.getMesh();
          return connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source: new Int32Array(m.triVerts.length / 3).fill(-1) });
        }, light = mesh(own(r.simplify(0.015 * grid.h)));
        return checkMesh(engine, light).issues.length ? mesh(r) : light;
      });
    });
    if (!made?.length) return null;
    const room = concat(made), other = new TriTree(room.positions, room.indices), short = Math.max(wallMm - thinnest(part, tree, room, other, wallMm, grid.h), cut ? wallMm + behindMm - thinnest(cut, cutTree!, room, other, wallMm + behindMm, grid.h) : 0);
    // Nothing of the skin may be in the room either: a hollow much thinner than a cell can be missed by all of them.
    const lost = shells.some((v) => within(other, part.positions, v));
    if (short > OFF_MM || lost) {
      more += Math.max(short, 0) + (lost ? 0.5 : 0.05) * grid.h;
      continue;
    }
    // The skin was sound before and no triangle of it changes, and the room nowhere comes near it or around it: so only the room itself is checked.
    const hollowMm3 = volume(room), sound = checkMesh(engine, room);
    if (!sound.ready || !(hollowMm3 < volume(part))) break;
    for (let i = 0; i < room.indices.length; i += 3) [room.indices[i + 1], room.indices[i + 2]] = [room.indices[i + 2]!, room.indices[i + 1]!];
    return { mesh: concat([part, room]), hollowMm3, rooms: made.length };
  }
  throw new MeshError('cut-failed', 'The part could not be made hollow: the result did not pass its checks. The part is unchanged.');
}

/** The faces of the cuts alone; null when there are none. */
function hiddenOf({ positions, indices, source }: Local): Local | null {
  const x: number[] = [];
  source.forEach((s, t) => { if (s < 0) x.push(indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!); });
  return x.length ? { positions, indices: Uint32Array.from(x), source: new Int32Array(x.length / 3).fill(-1) } : null;
}

interface Grid { h: number; low: [number, number, number]; from: [number, number, number]; n: [number, number, number] }

function gridOf({ positions: p }: Local, wallMm: number): Grid {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
  }
  const size = hi.map((v, k) => v - lo[k]!), h = Math.max(Math.min(wallMm / 3, 0.8), Math.cbrt((size[0]! * size[1]! * size[2]!) / CELLS));
  const n = size.map((v) => Math.ceil(v / h) + 3) as [number, number, number];
  // A little off, so that no edge of the model runs exactly through the middle of cells.
  return { h, low: lo, from: lo.map((v, k) => v - h * (1 + [0.01371, 0.02297, 0.00713][k]!)) as [number, number, number], n };
}

/** For every cell, whether its middle is inside the part: the skin is counted along upright lines. */
function insideOf({ positions: p, indices: x }: Local, { h, from, n: [nx, ny, nz] }: Grid): Uint8Array {
  const inside = new Uint8Array(nx * ny * nz), lines: number[][] = Array.from({ length: nx * ny }, () => []);
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!], ax = p[a]!, ay = p[a + 1]!, bx = p[b]! - ax, by = p[b + 1]! - ay, cx = p[c]! - ax, cy = p[c + 1]! - ay, det = bx * cy - by * cx;
    if (!det) continue;
    const i0 = Math.ceil((Math.min(ax, ax + bx, ax + cx) - from[0]) / h), i1 = Math.floor((Math.max(ax, ax + bx, ax + cx) - from[0]) / h), j0 = Math.ceil((Math.min(ay, ay + by, ay + cy) - from[1]) / h), j1 = Math.floor((Math.max(ay, ay + by, ay + cy) - from[1]) / h);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = from[0] + i * h - ax, v = from[1] + j * h - ay, s = (u * cy - v * cx) / det, r = (bx * v - by * u) / det;
      if (s >= 0 && r >= 0 && s + r <= 1) lines[j * nx + i]!.push(p[a + 2]! + s * (p[b + 2]! - p[a + 2]!) + r * (p[c + 2]! - p[a + 2]!), det > 0 ? -1 : 1);
    }
  }
  lines.forEach((l, at) => {
    const hits = Array.from({ length: l.length / 2 }, (_, i) => [l[2 * i]!, l[2 * i + 1]!] as const).sort((a, b) => a[0] - b[0]);
    // A line that hits an edge may count wrong: it then stays solid.
    if (hits.reduce((s, q) => s + q[1], 0)) return;
    let wound = 0;
    hits.forEach(([z, s], i) => {
      wound += s;
      if (wound > 0 && i + 1 < hits.length) for (let k = Math.ceil((z - from[2]) / h), end = Math.min(nz - 1, (hits[i + 1]![0] - from[2]) / h); k <= end; k++) inside[k * nx * ny + at] = 1;
    });
  });
  return inside;
}

const between = (p: Float32Array, q: number, r: number): number => Math.hypot(p[r]! - p[q]!, p[r + 1]! - p[q + 1]!, p[r + 2]! - p[q + 2]!);
/**
 * Points spread over a triangle, about `step` apart: in rows across its shortest side. Many long thin ones beside each other share them:
 * `left` carries what is left over from one to the next.
 */
function sprinkle(p: Float32Array, x: Uint32Array, t: number, step: number, left: { n: number }, take: (x: number, y: number, z: number) => void): void {
  let a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
  let ab = between(p, a, b), bc = between(p, b, c), ca = between(p, c, a);
  // Turned so that b-c is the shortest side and a the far corner.
  if (ab <= bc && ab <= ca) [a, b, c, ab, bc, ca] = [c, a, b, ca, ab, bc];
  else if (ca <= bc && ca <= ab) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
  const rows = Math.max(1, Math.ceil(Math.max(ab, ca) / step));
  for (let i = 0; i < rows; i++) {
    const s = (i + 0.5) / rows, share = (s * bc) / step;
    let n = Math.ceil(share);
    if (share < 1) {
      left.n += rows > 2 ? share : 1;
      if (left.n < 1) continue;
      left.n = Math.max(0, left.n - 1);
      n = 1;
    }
    for (let j = 0; j < n; j++) {
      const r = (s * (j + 0.5)) / n, q = s - r;
      take(p[a]! * (1 - s) + p[b]! * q + p[c]! * r, p[a + 1]! * (1 - s) + p[b + 1]! * q + p[c + 1]! * r, p[a + 2]! * (1 - s) + p[b + 2]! * q + p[c + 2]! * r);
    }
  }
}

/** For every cell, how far its middle is from the skin: exact where the wall ends, up to a cell too much elsewhere. */
function distances({ positions: p, indices: x }: Local, { h, from, n }: Grid, tree: TriTree, wall: number, inside: Uint8Array): Float32Array {
  const [nx, ny, nz] = n, all = nx * ny * nz, near = new Int32Array(all).fill(-1), points: number[] = [], how = new Float32Array(all).fill(Infinity);
  const left = { n: 0 };
  for (let t = 0; t < x.length; t += 3) sprinkle(p, x, t, h, left, (q0, q1, q2) => {
    const w0 = Math.round((q0 - from[0]) / h), w1 = Math.round((q1 - from[1]) / h), w2 = Math.round((q2 - from[2]) / h), at = (w2 * ny + w1) * nx + w0, d = Math.hypot(q0 - from[0] - w0 * h, q1 - from[1] - w1 * h, q2 - from[2] - w2 * h);
    if (d >= how[at]!) return;
    how[at] = d;
    if (near[at]! < 0) {
      near[at] = points.length;
      points.push(q0, q1, q2);
    } else {
      points[near[at]!] = q0;
      points[near[at]! + 1] = q1;
      points[near[at]! + 2] = q2;
    }
  });
  // The nearest filled cell for every cell, one direction after the other (Felzenszwalb and Huttenlocher).
  const square = new Float64Array(all).fill(1e12);
  for (let i = 0; i < all; i++) if (near[i]! >= 0) square[i] = 0;
  const most = Math.max(nx, ny, nz), g = new Float64Array(most), id = new Int32Array(most), low = new Int32Array(most), edge = new Float64Array(most + 1);
  for (const [count, step, starts] of [[nx, 1, (f: (s: number) => void) => { for (let s = 0; s < all; s += nx) f(s); }], [ny, nx, (f: (s: number) => void) => { for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) f(k * nx * ny + i); }], [nz, nx * ny, (f: (s: number) => void) => { for (let s = 0; s < nx * ny; s++) f(s); }]] as const) {
    starts((start) => {
      for (let q = 0; q < count; q++) {
        g[q] = square[start + q * step]!;
        id[q] = near[start + q * step]!;
      }
      let k = 0;
      low[0] = 0;
      edge[0] = -Infinity;
      edge[1] = Infinity;
      for (let q = 1; q < count; q++) {
        const meets = (v: number): number => (g[q]! + q * q - g[v]! - v * v) / (2 * q - 2 * v);
        while (meets(low[k]!) <= edge[k]!) k--;
        const s = meets(low[k]!);
        low[++k] = q;
        edge[k] = s;
        edge[k + 1] = Infinity;
      }
      k = 0;
      for (let q = 0; q < count; q++) {
        while (edge[k + 1]! < q) k++;
        const v = low[k]!;
        square[start + q * step] = (q - v) ** 2 + g[v]!;
        near[start + q * step] = id[v]!;
      }
    });
  }
  for (let k = 0, at = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, at++) {
    const o = near[at]!, a = from[0] + i * h, b = from[1] + j * h, c = from[2] + k * h, d = o < 0 ? 0 : Math.hypot(a - points[o]!, b - points[o + 1]!, c - points[o + 2]!);
    how[at] = inside[at] && d > wall - 1.5 * h && d < wall + 3 * h ? tree.nearest(a, b, c, d + 1e-3) : d;
  }
  return how;
}

interface Field { at: (p: readonly [number, number, number]) => number; min: [number, number, number]; max: [number, number, number] }

/**
 * The room as a field that is positive inside it. Made from the top down, one layer of cells after the other: the room grows by a cell a layer,
 * so its roof leans 45 degrees. All that is printed has to lie on something printed before: where a piece of the roof would begin in the air,
 * a rib or pillar stays below it, down to the floor.
 */
function roomOf({ h, from, n: [nx, ny, nz] }: Grid, far: Float32Array, inside: Uint8Array, wall: number, floor: number, ridgeMm: number): Field | null {
  const flat = nx * ny, room = new Uint8Array(flat * nz), reach = Math.max(8, ridgeMm / 2 / h), first = Math.max(1, Math.ceil((floor - from[2]) / h - 0.5));
  const min = [nx, ny, nz], max = [-1, -1, -1], open = new Uint8Array(flat), rib = new Uint8Array(flat), list = new Int32Array(flat), held: number[] = [], around = [-nx - 1, -nx, -nx + 1, -1, 0, 1, nx - 1, nx, nx + 1];
  for (let k = nz - 2; k >= first; k--) {
    const here = k * flat, above = here + flat, corners = k % 2 === 0;
    // Cells that hold the surface itself are counted in: the field below sets the exact place.
    for (let at = 0; at < flat; at++) open[at] = inside[here + at] && far[here + at]! > wall - 0.5 * h && !rib[at] ? 1 : 0;
    for (let at = nx + 1; at < flat - nx - 1; at++) {
      if (!open[at]) continue;
      const a = above + at;
      if (room[a] || room[a - 1] || room[a + 1] || room[a - nx] || room[a + nx] || (corners && (room[a - nx - 1] || room[a - nx + 1] || room[a + nx - 1] || room[a + nx + 1]))) room[here + at] = 1;
    }
    // Where a room can begin: along the middle line of a place that has none yet, and on lines beside its rim when it is wide.
    let rim: Float32Array | null = null;
    for (let start = 0; start < flat; start++) {
      if (open[start] !== 1) continue;
      let count = 1, has = false, deep = start;
      list[0] = start;
      open[start] = 2;
      for (let q = 0; q < count; q++) {
        const at = list[q]!;
        if (room[here + at]) has = true;
        for (const o of [at - 1, at + 1, at - nx, at + nx]) if (open[o] === 1) {
          open[o] = 2;
          list[count++] = o;
        }
      }
      if (has) continue;
      const d = (rim ??= toRim(open, nx));
      for (let q = 0; q < count; q++) {
        const at = list[q]!, v = d[at]!, lap = v % (2 * reach);
        if (v > d[deep]!) deep = at;
        const ridge = [1, nx].some((o) => 2 * v - d[at - o]! - d[at + o]! > 0.7);
        if (v > reach - 0.6 && Math.abs(lap - reach) <= 0.6) room[here + at] = 1;
        else if (ridge && lap > 2 && lap < reach) room[here + at] = 1;
      }
      room[here + deep] = 1;
    }
    held.length = 0;
    for (let at = nx + 1; at < flat - nx - 1; at++) if (!room[above + at] && room[here + at] && around.every((o) => room[here + at + o])) held.push(at);
    // Once begun, a rib goes on as wide down to the floor.
    for (const at of held) for (const o of around) {
      room[here + at + o] = 0;
      rib[at + o] = 1;
    }
    // A slit between two ribs is of no use, and would not print.
    if (held.length) for (let at = 2 * nx; at < flat - 2 * nx; at++) if (!rib[at] && [1, nx].some((o) => (rib[at - o] || rib[at - 2 * o]) && (rib[at + o] || rib[at + 2 * o]))) {
      room[here + at] = 0;
      rib[at] = 1;
    }
    for (let at = 0; at < flat; at++) if (room[here + at]) for (const [q, v] of [at % nx, Math.floor(at / nx), k].entries()) {
      min[q] = Math.min(min[q]!, v);
      max[q] = Math.max(max[q]!, v);
    }
  }
  if (max[0]! < 0) return null;
  // Softened over the neighbouring cells, so that the steps of the roof become slopes.
  let soft = Float32Array.from(room);
  for (const step of [1, nx, flat]) {
    const was = soft;
    soft = was.slice();
    for (let i = step; i < was.length - step; i++) soft[i] = (was[i - step]! + 2 * was[i]! + was[i + step]!) / 4;
  }
  const value = (at: number): number => Math.min((soft[at]! - 0.5) * 2 * h, inside[at] ? far[at]! - wall : -far[at]! - wall);
  const lo = min.map((v, q) => from[q]! + (v - 2) * h) as [number, number, number], hi = max.map((v, q) => from[q]! + (v + 2) * h) as [number, number, number];
  return {
    min: lo, max: hi,
    at: ([x, y, z]) => {
      const u = (x - from[0]) / h, v = (y - from[1]) / h, w = (z - from[2]) / h, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w);
      if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2) return -h;
      const s = u - i, t = v - j, r = w - k, at = (k * ny + j) * nx + i, line = (o: number): number => value(o) * (1 - s) + value(o + 1) * s, face = (o: number): number => line(o) * (1 - t) + line(o + nx) * t;
      return Math.min(face(at) * (1 - r) + face(at + flat) * r, z - floor);
    },
  };
}

/** How many cells each open cell is from the rim of its place, corners counted as 1.4. */
function toRim(open: Uint8Array, nx: number): Float32Array {
  const d = new Float32Array(open.length), n = open.length;
  for (let at = nx + 1; at < n; at++) if (open[at]) d[at] = Math.min(d[at - 1]! + 1, d[at - nx]! + 1, d[at - nx - 1]! + Math.SQRT2, d[at - nx + 1]! + Math.SQRT2);
  for (let at = n - nx - 2; at >= 0; at--) if (open[at]) d[at] = Math.min(d[at]!, d[at + 1]! + 1, d[at + nx]! + 1, d[at + nx + 1]! + Math.SQRT2, d[at + nx - 1]! + Math.SQRT2);
  return d;
}

/** A corner of every closed shell. */
function firstOf({ indices }: Local): number[] {
  const { shell, shells } = edges(indices), out = new Array<number>(shells).fill(-1);
  for (let t = 0; t < shell.length; t++) if (out[shell[t]!]! < 0) out[shell[t]!] = indices[3 * t]!;
  return out;
}
/** Whether a corner lies inside the room. */
function within(room: TriTree, p: Float32Array, v: number): boolean {
  let wound = 0;
  room.ray([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], [0.5377, 0.3319, 0.7751], (_, __, side) => { wound += side; });
  return wound !== 0;
}

/** The least distance between the room and the skin, looked for up to `wall`, from both sides. */
function thinnest(part: Local, skin: TriTree, room: Local, other: TriTree, wall: number, h: number): number {
  let least = wall;
  for (const [{ positions: p, indices: x }, tree] of [[room, skin], [part, other]] as const) {
    const look = (a: number, b: number, c: number): void => { least = Math.min(least, tree.nearest(a, b, c, least)); };
    for (let i = 0; i < p.length; i += 3) look(p[i]!, p[i + 1]!, p[i + 2]!);
    const left = { n: 0 }, also = { n: 0 };
    for (let t = 0; t < x.length; t += 3) {
      const q = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!] as const;
      // The corners are enough for small ones.
      if (Math.max(between(p, q[0], q[1]), between(p, q[1], q[2]), between(p, q[2], q[0])) < 0.6 * h) continue;
      const twice = 2 * triangleArea(p, x, t / 3);
      sprinkle(p, x, t, h, left, look);
      // Along long edges, each of which belongs to two triangles; fewer where the triangle is a thin one among many.
      for (const [a, b] of [[q[0], q[1]], [q[1], q[2]], [q[2], q[0]]] as const) {
        const long = between(p, a, b), n = Math.ceil(long / h), share = Math.min(1, twice / long / h);
        for (let i = 1; i < n; i++) {
          also.n += share;
          if (also.n < 1) continue;
          also.n -= 1;
          look(p[a]! + (i / n) * (p[b]! - p[a]!), p[a + 1]! + (i / n) * (p[b + 1]! - p[a + 1]!), p[a + 2]! + (i / n) * (p[b + 2]! - p[a + 2]!));
        }
      }
    }
  }
  return least;
}
