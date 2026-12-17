/**
 * A flat, solid base for a figure: everything under it, such as feet below a dress, goes, and the space between its underside and the
 * plate is filled straight down. What can be seen from above keeps its shape.
 */
import { findBodies, pick } from './bodies';
import { checkCut } from './gates';
import { prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { neighboursOf } from './regions';
import { connect, edges, volume, volumes } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh } from './types';

/** Heights in the model's own numbers, mm. */
export interface BaseHeights {
  /** The new flat bottom. */
  at: number;
  /**
   * What is open to the side higher than this is left alone: the air under an arm, or under hair that hangs free. A hollow that is closed
   * all around is filled to its top, however high that is.
   */
  upTo: number;
}
export interface BaseResult {
  mesh: Local;
  volumeMm3: number;
  addedMm3: number;
  removedMm3: number;
  /** Where the bottom really is: a little higher than asked when a flat face lies right there. */
  atMm: number;
}

/** Steeper than this counts as a wall, not as something that looks down. */
const LOOKS_DOWN = 1e-3;
/** A loose piece smaller than this is dust from the fill. */
const SPECK_MM3 = 1;
/** Faces of neighbouring columns may pass through each other by this much, from rounding: far less than a printer can show. */
const CROSSING_MM = 0.005;
/** The map of the underside has this many cells along its longer side. */
const CELLS = 320;

interface Under {
  /** The lowest height over each cell, Infinity beside the model. */
  z: Float32Array;
  /** From here up the room under the cell is closed all around: the height of the highest way out to the side. */
  out: Float32Array;
  w: number;
  h: number;
  cell: number;
  lo: number[];
}
/** What is seen when looking up from below, from `floor` on: what ends lower, such as the sole of a foot, is not in the way. */
function underside({ positions: p, indices: x }: TriMesh, floor = -Infinity): Under {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 2; k++) {
    lo[k] = Math.min(lo[k]!, p[i + k]!);
    hi[k] = Math.max(hi[k]!, p[i + k]!);
  }
  const cell = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / CELLS || 1, w = Math.ceil((hi[0]! - lo[0]!) / cell) + 1, h = Math.ceil((hi[1]! - lo[1]!) / cell) + 1;
  const z = new Float32Array(w * h).fill(Infinity);
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!] as const;
    const ax = (p[a]! - lo[0]!) / cell, ay = (p[a + 1]! - lo[1]!) / cell, bx = (p[b]! - lo[0]!) / cell, by = (p[b + 1]! - lo[1]!) / cell, cx = (p[c]! - lo[0]!) / cell, cy = (p[c + 1]! - lo[1]!) / cell;
    const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!(d < 0) || Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) <= floor) continue; // looks up, or is a wall
    for (let j = Math.ceil(Math.min(ay, by, cy)); j <= Math.max(ay, by, cy); j++) for (let i = Math.ceil(Math.min(ax, bx, cx)); i <= Math.max(ax, bx, cx); i++) {
      const u = ((bx - i) * (cy - j) - (by - j) * (cx - i)) / d, v = ((cx - i) * (ay - j) - (cy - j) * (ax - i)) / d, s = 1 - u - v;
      if (u < 0 || v < 0 || s < 0) continue;
      const at = u * p[a + 2]! + v * p[b + 2]! + s * p[c + 2]!;
      if (at < z[j * w + i]!) z[j * w + i] = at;
    }
  }
  return { z, out: waysOut(z, w), w, h, cell, lo };
}
const beside = (i: number, w: number, n: number): number[] => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w < n ? i + w : -1];
/** The way out from a cell is as high as the lowest spot on it, and the best way counts. From the outside in, highest first. */
function waysOut(z: Float32Array, w: number): Float32Array {
  let lo = Infinity, hi = -Infinity;
  for (const v of z) if (v < Infinity) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  // In steps of height, rounded down: exact enough, and each spot is passed once.
  const STEPS = 2048, step = (hi - lo) / STEPS || 1, level = new Int16Array(z.length).fill(-1), waiting: number[][] = Array.from({ length: STEPS + 1 }, () => []);
  const reach = (i: number, from: number): void => {
    const l = Math.min(from, z[i] === Infinity ? STEPS : Math.floor((z[i]! - lo) / step));
    if (l <= level[i]!) return;
    level[i] = l;
    waiting[l]!.push(i);
  };
  for (let i = 0; i < z.length; i++) if (i < w || i >= z.length - w || i % w === 0 || i % w === w - 1) reach(i, STEPS);
  for (let l = STEPS; l >= 0; l--) while (waiting[l]!.length) {
    const i = waiting[l]!.pop()!;
    if (level[i] === l) for (const n of beside(i, w, z.length)) if (n >= 0) reach(n, l);
  }
  return Float32Array.from(level, (l) => lo + l * step);
}

/**
 * Where the base of a figure probably goes: flat at the lowest edge of the dress, without the feet that stand under it, and filled as high
 * as its underside reaches.
 */
export function guessBase(mesh: TriMesh): BaseHeights {
  const { z, out, w, cell } = underside(mesh), under = [...z.keys()].filter((i) => z[i]! < Infinity);
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) {
    low = Math.min(low, mesh.positions[i]!);
    high = Math.max(high, mesh.positions[i]!);
  }
  if (!under.length) return { at: low, upTo: low };
  // What hangs together with the edge of the figure without a step in height is its underside. Anything else that is lower than what is around it stands under the figure: a foot.
  const own = new Uint8Array(z.length), stack = under.filter((i) => beside(i, w, z.length).some((n) => n < 0 || z[n] === Infinity));
  for (const i of stack) own[i] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    for (const n of beside(i, w, z.length)) if (n >= 0 && !own[n] && Math.abs(z[n]! - z[i]!) <= 3 * cell) {
      own[n] = 1;
      stack.push(n);
    }
  }
  const foot = new Uint8Array(z.length), seen = own.slice();
  for (const start of under) {
    if (seen[start]) continue;
    const group = [start];
    let step = 0;
    seen[start] = 1;
    for (let i = 0; i < group.length; i++) for (const n of beside(group[i]!, w, z.length)) {
      if (own[n]) step += z[n]! - z[group[i]!]!;
      else if (!seen[n]) {
        seen[n] = 1;
        group.push(n);
      }
    }
    if (step > 0) for (const i of group) foot[i] = 1;
  }
  const body = under.filter((i) => !foot[i]), lows = body.map((i) => z[i]!).sort((a, b) => a - b), rest = body.map((i) => out[i]!).sort((a, b) => a - b);
  if (!rest.length) return { at: low, upTo: low };
  // From the bottom up, until a good part of the figure has been met and nothing more comes for a while.
  const pause = 0.04 * (high - low);
  let i = Math.floor(0.25 * rest.length);
  while (i + 1 < rest.length) {
    const next = Math.min(rest.length - 1, i + Math.max(1, Math.ceil(0.005 * rest.length)));
    if (rest[next]! - rest[i]! > pause) break;
    i = next;
  }
  return { at: lows[Math.floor(0.001 * lows.length)]!, upTo: Math.min(high, rest[i]! + 0.5 * pause) };
}

/** Gives a model a flat, solid base. Throws instead of returning something that fails its checks. */
export function flatBase(engine: Engine, mesh: TriMesh, { at, upTo }: BaseHeights): BaseResult {
  const model = connect(mesh), { positions: p, indices: x } = model, count = x.length / 3;
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < p.length; i += 3) {
    low = Math.min(low, p[i]!);
    high = Math.max(high, p[i]!);
  }
  if (!(at >= low - 1e-3 && at < high)) throw new MeshError('misses-model', 'The flat bottom has to be between the lowest and the highest point of the model.');
  if (!(upTo >= at)) throw new MeshError('bad-pick', 'The fill has to end above the flat bottom.');
  const floor = Math.max(at, low + 0.02), before = volume(model);

  return withSolids((own) => {
    const { bodies, originalId } = prepare(engine, model, own);
    const fills = columns(model, count, floor, upTo).map((f) => own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: f.positions, triVerts: f.indices }))));
    const all = own(engine.Manifold.union([...bodies.map((b) => b.solid()), ...fills]));
    for (const shift of [0, 0.02, 0.034, 0.06]) {
      const height = floor + shift, out = tidy(read(own(all.trimByPlane([0, 0, 1], height)), originalId));
      if (!out.indices.length) break;
      const e = edges(out.indices), found = findBodies(out, e);
      // Against itself: is it closed, sound, and free of surfaces that pass through each other?
      const gates = checkCut({ positions: out.positions, indices: out.indices }, [{ ...out, source: out.source.map((s, t) => (s < 0 ? -1 : t)) }], null, false);
      if (e.open.length || e.nonManifold.length || e.flipped.length || found.insideOut.length || found.flat.length || gates.deepestCrossingMm > CROSSING_MM) continue;
      const under = own(own(engine.Manifold.union(bodies.map((b) => b.solid()))).trimByPlane([0, 0, -1], -height)).volume(), after = volume(out);
      return { mesh: { ...out, source: out.source.map((s) => (s < 0 ? -1 : model.source[s]!)) }, volumeMm3: after, removedMm3: under, addedMm3: Math.max(0, after - (before - under)), atMm: height };
    }
    throw new MeshError('cut-failed', 'The flat base did not pass its checks. Move the bottom a little and try again.');
  });
}

/** Without the dust where columns meet: spaces closed off by the fill, which are filled too, and specks it left. Loose bodies and hollows of the model stay. */
function tidy(mesh: Local): Local {
  const { shell, shells } = edges(mesh.indices), size = volumes(mesh, shell, shells), made = new Uint8Array(shells);
  mesh.source.forEach((s, t) => { if (s < 0) made[shell[t]!] = 1; });
  const keep = [...size.keys()].filter((s) => !made[s] || size[s]! >= SPECK_MM3);
  if (keep.length === shells) return mesh;
  const left = pick(mesh, shell, keep);
  return { ...left, source: left.source.map((t) => mesh.source[t]!) };
}

/** Whether the room under a spot is to be filled. */
function below({ z, out, w, cell, lo }: Under, x: number, y: number, height: number, upTo: number): boolean {
  if (height <= upTo) return true;
  const i = Math.round((y - lo[1]!) / cell) * w + Math.round((x - lo[0]!) / cell);
  // The ceiling of a hollow that is closed all around, not something else high above it.
  return out[i]! <= upTo && height - z[i]! < 3 * cell;
}

/** Solids from each part of the surface that can be seen from below, straight down past the floor. */
function columns({ positions: p, indices: x }: TriMesh, count: number, floor: number, upTo: number): { positions: Float64Array; indices: Uint32Array }[] {
  const down = new Uint8Array(count), flat = new Float64Array(count), under = underside({ positions: p, indices: x }, floor);
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as const;
    const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    const nx = u[1]! * v[2]! - u[2]! * v[1]!, ny = u[2]! * v[0]! - u[0]! * v[2]!, nz = u[0]! * v[1]! - u[1]! * v[0]!;
    const top = Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!), mid = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
    if (nz < -LOOKS_DOWN * Math.hypot(nx, ny, nz) && top > floor && below(under, (p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, mid, upTo)) {
      down[t] = 1;
      flat[t] = -nz / 2;
    }
  }
  const next = neighboursOf(x, p.length / 3), tree = new TriTree(p, x), patch = new Int32Array(count).fill(-1), out: { tris: number[]; area: number }[] = [];
  for (let s = 0; s < count; s++) {
    if (!down[s] || patch[s]! >= 0) continue;
    const tris = [s], id = out.length;
    patch[s] = id;
    let area = 0, seen = 0;
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]!, from = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3);
      let clear = true;
      tree.ray(from, [0, 0, -1], (u, d) => { if (u !== t && d > 1e-3 && from[2]! - d > floor) clear = false; });
      area += flat[t]!;
      if (clear) seen += flat[t]!;
      for (let k = 0; k < 3; k++) {
        const n = next[3 * t + k]!;
        if (n >= 0 && down[n] && patch[n]! < 0) {
          patch[n] = id;
          tris.push(n);
        }
      }
    }
    out.push({ tris, area: seen >= area / 2 ? area : 0 });
  }
  // Seen from below a patch may lie over itself, as a ruffle does. Its column would pass through itself, so it is taken in pieces.
  const pieces: number[][] = [], work = out.filter((q) => q.area > 0).map((q) => q.tris);
  patch.fill(-1);
  while (work.length) {
    const tris = work.pop()!, id = pieces.length;
    for (const t of tris) patch[t] = id;
    if (tris.length === 1 || !overlaps(p, x, tris, next, patch, id)) {
      pieces.push(tris);
      continue;
    }
    for (const t of tris) patch[t] = -1;
    work.push(...halves(p, x, tris));
  }
  return pieces.map((tris) => column(p, x, tris, next, patch, floor));
}

/** Two halves along the longest side, the height included: that takes layers apart. */
function halves(p: Float32Array, x: Uint32Array, tris: number[]): [number[], number[]] {
  const mid = tris.map((t) => [0, 1, 2].map((k) => p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!));
  const wide = [0, 1, 2].map((k) => mid.reduce((m, v) => Math.max(m, v[k]!), -Infinity) - mid.reduce((m, v) => Math.min(m, v[k]!), Infinity)), k = wide.indexOf(Math.max(...wide));
  const order = tris.map((_, i) => i).sort((a, b) => mid[a]![k]! - mid[b]![k]!), half = order.length >> 1;
  return [order.slice(0, half).map((i) => tris[i]!), order.slice(half).map((i) => tris[i]!)];
}

/**
 * Whether a patch covers any spot twice when seen from below. All of it looks down, so it can only do that where its edge crosses itself,
 * or where one part of it lies wholly over another.
 */
function overlaps(p: Float32Array, x: Uint32Array, tris: number[], next: Int32Array, patch: Int32Array, id: number): boolean {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const v = 3 * x[3 * t + k]!;
    x0 = Math.min(x0, p[v]!);
    x1 = Math.max(x1, p[v]!);
    y0 = Math.min(y0, p[v + 1]!);
    y1 = Math.max(y1, p[v + 1]!);
  }
  const wide = Math.max(x1 - x0, y1 - y0), n = Math.max(1, Math.min(1200, Math.ceil(2 * Math.sqrt(tris.length)))), size = wide / n || 1, w = Math.floor((x1 - x0) / size) + 1, h = Math.floor((y1 - y0) / size) + 1;
  const taken = new Uint8Array(w * h), edge: number[] = [];
  const col = (v: number): number => (v - x0) / size, row = (v: number): number => (v - y0) / size;
  for (const t of tris) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as const;
    for (let k = 0; k < 3; k++) if (next[3 * t + k]! < 0 || patch[next[3 * t + k]!] !== id) edge.push(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!);
    const ax = col(p[a]!), ay = row(p[a + 1]!), bx = col(p[b]!), by = row(p[b + 1]!), cx = col(p[c]!), cy = row(p[c + 1]!), d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    for (let j = Math.ceil(Math.min(ay, by, cy) - 0.5); j + 0.5 <= Math.max(ay, by, cy); j++) for (let i = Math.ceil(Math.min(ax, bx, cx) - 0.5); i + 0.5 <= Math.max(ax, bx, cx); i++) {
      const X = i + 0.5, Y = j + 0.5, u = ((bx - X) * (cy - Y) - (by - Y) * (cx - X)) / d, v = ((cx - X) * (ay - Y) - (cy - Y) * (ax - X)) / d;
      if (u <= 1e-6 || v <= 1e-6 || 1 - u - v <= 1e-6) continue;
      if (taken[j * w + i]) return true;
      taken[j * w + i] = 1;
    }
  }
  const at = new Map<number, number[]>(), side = (a: number, b: number, c: number): number => (p[3 * b]! - p[3 * a]!) * (p[3 * c + 1]! - p[3 * a + 1]!) - (p[3 * b + 1]! - p[3 * a + 1]!) * (p[3 * c]! - p[3 * a]!);
  for (let e = 0; e < edge.length; e += 2) {
    const a = edge[e]!, b = edge[e + 1]!;
    for (let j = Math.floor(row(Math.min(p[3 * a + 1]!, p[3 * b + 1]!))); j <= row(Math.max(p[3 * a + 1]!, p[3 * b + 1]!)); j++) for (let i = Math.floor(col(Math.min(p[3 * a]!, p[3 * b]!))); i <= col(Math.max(p[3 * a]!, p[3 * b]!)); i++) {
      const list = at.get(j * w + i);
      if (!list) at.set(j * w + i, [e]);
      else {
        for (const o of list) {
          const c = edge[o]!, d = edge[o + 1]!;
          if (a === c || a === d || b === c || b === d) continue;
          if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) return true;
        }
        list.push(e);
      }
    }
  }
  return false;
}

function column(p: Float32Array, x: Uint32Array, tris: number[], next: Int32Array, patch: Int32Array, floor: number): { positions: Float64Array; indices: Uint32Array } {
  // Where a patch touches itself in a single point, each side gets a corner of its own.
  const slot = new Map(tris.map((t, i) => [t, i])), id = patch[tris[0]!]!, root = Array.from({ length: 3 * tris.length }, (_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]!]!;
    return i;
  };
  const edge: [number, number][] = [];
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const n = next[3 * t + k]!, a = 3 * i + k, b = 3 * i + ((k + 1) % 3);
      if (n < 0 || patch[n] !== id) {
        edge.push([a, b]);
        continue;
      }
      const j = 3 * slot.get(n)!;
      for (const c of [a, b]) for (let q = 0; q < 3; q++) if (x[3 * n + q] === x[3 * t + (c % 3)]) root[find(c)] = find(j + q);
    }
  });
  const number = new Map<number, number>(), points: number[] = [];
  let bottom = floor;
  for (const t of tris) for (let k = 0; k < 3; k++) bottom = Math.min(bottom, p[3 * x[3 * t + k]! + 2]!);
  const corner = (c: number): number => {
    const r = find(c);
    let n = number.get(r);
    if (n === undefined) {
      const v = 3 * x[3 * tris[Math.floor(r / 3)]! + (r % 3)]!;
      number.set(r, (n = number.size));
      points.push(p[v]!, p[v + 1]!, p[v + 2]!, p[v]!, p[v + 1]!, bottom - 1);
    }
    return 2 * n;
  };
  const out: number[] = [];
  tris.forEach((_, i) => {
    const [a, b, c] = [corner(3 * i), corner(3 * i + 1), corner(3 * i + 2)] as const;
    out.push(a, c, b, a + 1, b + 1, c + 1);
  });
  for (const [i, j] of edge) {
    const a = corner(i), b = corner(j);
    out.push(a, b, b + 1, a, b + 1, a + 1);
  }
  return { positions: Float64Array.from(points), indices: Uint32Array.from(out) };
}
