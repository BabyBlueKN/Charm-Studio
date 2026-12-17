/**
 * A flat, solid base for a figure: everything under it, such as feet below a dress, goes, and the space between its underside and the
 * plate is filled straight down. What can be seen from above keeps its shape.
 */
import type { Manifold } from 'manifold-3d';
import { pick } from './bodies';
import { checkMesh } from './check';
import { checkCut } from './gates';
import { concat, prepare, read, type Local, type Own } from './cut';
import { withSolids, type Engine } from './engine';
import { neighboursOf } from './regions';
import { connect, edges, triangleArea, volume, volumes } from './topology';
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
/** Faces of neighbouring columns may pass through each other by this much, from rounding: far less than a printer can show. */
const CROSSING_MM = 0.002;
/** A piece with new faces that is thinner than this on average is dust from the fill, or from the cut. */
const DUST_MM = 1e-4;
/** Triangles longer than the model divided by this are divided first: what is filled is decided for each. */
const FINE = 60;
/** The share of what stands on the plate that may stay open by mistake before the result is refused. */
const OPEN_SHARE = 0.01;
/** The map of the underside has this many cells along its longer side. */
const CELLS = 480;
/** And is looked at in this many heights, to find out from where the open air comes in from the side. */
const SLICES = 96;

/** A foot is at most this share of what is seen from below, and the hem at most this share of the height above the lowest point. */
const FOOT_SHARE = 0.08, FOOT_HIGH = 0.3;
/** How much higher than its lowest point a hem may rise, as a share of the height. */
const HEM_HIGH = 0.3;

const SOLID = 0, CLOSED = 1, OPEN = 2;
interface Under {
  /** The lowest height over each cell, the floor itself where the model is solid there, Infinity beside the model. */
  z: Float32Array;
  /** Where the model is solid at the floor. */
  solid: Uint8Array;
  /** From here up to what is above it the room over a cell is closed all around: the highest way out to the side. */
  out: Float32Array;
  /** At each height over each cell: solid, air that is closed in, or air that reaches the side. */
  air: Int8Array;
  from: number;
  thick: number;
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
  const cell = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / CELLS || 1, w = Math.ceil((hi[0]! - lo[0]!) / cell) + 2, h = Math.ceil((hi[1]! - lo[1]!) / cell) + 2;
  // Beside the corners of the model, so that no edge runs exactly through the middle of a row of cells.
  lo[0]! -= 0.3719 * cell;
  lo[1]! -= 0.6143 * cell;
  const z = new Float32Array(w * h).fill(Infinity), ends = new Int16Array(w * h), solid = new Uint8Array(w * h), n = w * h;
  const [low, high] = heights({ positions: p, indices: x }), from = Math.max(low, floor), thick = (high - from) / SLICES || 1, tops = new Int8Array(n * SLICES);
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!] as const;
    const ax = (p[a]! - lo[0]!) / cell, ay = (p[a + 1]! - lo[1]!) / cell, bx = (p[b]! - lo[0]!) / cell, by = (p[b + 1]! - lo[1]!) / cell, cx = (p[c]! - lo[0]!) / cell, cy = (p[c + 1]! - lo[1]!) / cell;
    const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!d || Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) <= floor) continue; // a wall, or out of the way
    for (let j = Math.ceil(Math.min(ay, by, cy)); j <= Math.max(ay, by, cy); j++) for (let i = Math.ceil(Math.min(ax, bx, cx)); i <= Math.max(ax, bx, cx); i++) {
      const u = ((bx - i) * (cy - j) - (by - j) * (cx - i)) / d, v = ((cx - i) * (ay - j) - (cy - j) * (ax - i)) / d, s = 1 - u - v;
      if (u < 0 || v < 0 || s < 0) continue;
      const at = u * p[a + 2]! + v * p[b + 2]! + s * p[c + 2]!;
      if (at <= floor) continue;
      const side = d > 0 ? 1 : -1, slice = Math.min(SLICES - 1, Math.ceil((at - from) / thick - 0.5) - 1);
      ends[j * w + i]! += side;
      // How much more surface looks up than down above each height: one more where the model is solid.
      if (slice >= 0) tops[slice * n + j * w + i]! += side;
      if (d < 0 && at < z[j * w + i]!) z[j * w + i] = at;
    }
  }
  // More tops than undersides above the floor: the floor is inside the model there.
  ends.forEach((n, i) => {
    if (n <= 0) return;
    solid[i] = 1;
    z[i] = floor;
  });
  // Height by height from the top: the air that reaches in from the side.
  const out = Float32Array.from(z, (v) => (v === Infinity ? Infinity : -Infinity)), above = new Int16Array(n), seen = new Int16Array(n).fill(-1), stack: number[] = [];
  for (let s = SLICES - 1; s >= 0; s--) {
    const height = from + (s + 0.5) * thick, reach = (i: number): void => {
      if (seen[i] === s || above[i]! > 0) return;
      seen[i] = s;
      stack.push(i);
    };
    for (let i = 0; i < n; i++) {
      above[i]! += tops[s * n + i]!;
      tops[s * n + i] = above[i]! > 0 ? SOLID : CLOSED;
    }
    for (let i = 0; i < w; i++) {
      reach(i);
      reach(n - 1 - i);
    }
    for (let j = 0; j < n; j += w) {
      reach(j);
      reach(j + w - 1);
    }
    while (stack.length) {
      const i = stack.pop()!;
      tops[s * n + i] = OPEN;
      // Up to the ceiling itself when the air comes in right below it.
      if (height < z[i]! && out[i] === -Infinity) out[i] = z[i]! - height <= thick ? z[i]! : height;
      if (i % w) reach(i - 1);
      if (i % w < w - 1) reach(i + 1);
      if (i >= w) reach(i - w);
      if (i + w < n) reach(i + w);
    }
  }
  // Nearer to the floor than the lowest height: as good as open.
  for (let i = 0; i < n; i++) if (out[i] === -Infinity) out[i] = solid[i] || z[i]! - from > thick / 2 ? from : z[i]!;
  return { z, solid, out, air: tops, from, thick, w, h, cell, lo };
}
const beside = (i: number, w: number, n: number): number[] => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w < n ? i + w : -1];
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
  // Islands without a step in height. A small one that is lower than all around it, and not at the edge of the figure, stands under it: a foot.
  const foot = new Uint8Array(z.length), seen = new Uint8Array(z.length);
  for (const start of under) {
    if (seen[start]) continue;
    const island = [start];
    let step = 0, edge = false;
    seen[start] = 1;
    for (let i = 0; i < island.length && !(edge && island.length > FOOT_SHARE * under.length); i++) for (const n of beside(island[i]!, w, z.length)) {
      if (n < 0 || z[n] === Infinity) edge = true;
      else if (Math.abs(z[n]! - z[island[i]!]!) > 3 * cell) step += z[n]! - z[island[i]!]!;
      else if (!seen[n]) {
        seen[n] = 1;
        island.push(n);
      }
    }
    if (step > 0 && !edge && island.length <= FOOT_SHARE * under.length) for (const i of island) foot[i] = 1;
  }
  const body = under.filter((i) => !foot[i]), lows = body.map((i) => z[i]!).sort((a, b) => a - b), rest = body.map((i) => out[i]!).sort((a, b) => a - b);
  if (!rest.length) return { at: low, upTo: low };
  const at = lows[Math.floor(0.001 * lows.length)]!;
  // So high up it is no hem, but the edge of the hair or of a table. Then nothing is cut away unless the user says so.
  if (at - low > FOOT_HIGH * (high - low)) return { at: low, upTo: low };
  // From the bottom up, until a good part of the figure has been met and nothing more comes for a while.
  const pause = 0.04 * (high - low);
  let i = Math.floor(0.1 * rest.length);
  while (i + 1 < rest.length) {
    const next = Math.min(rest.length - 1, i + Math.max(1, Math.ceil(0.005 * rest.length)));
    if (rest[next]! - rest[i]! > pause) break;
    i = next;
  }
  const upTo = rest[i]! + 0.5 * pause;
  // Edges that high up are no hem: a table top, or arms. Then only closed hollows are filled, until the user says otherwise.
  return { at, upTo: upTo - at <= HEM_HIGH * (high - low) ? Math.max(at, upTo) : at };
}

/** Gives a model a flat, solid base. Throws instead of returning something that fails its checks. */
export function flatBase(engine: Engine, mesh: TriMesh, { at, upTo }: BaseHeights): BaseResult {
  const given = connect(mesh), [low, high] = heights(given), before = volume(given);
  if (!(at >= low - 1e-3 && at < high)) throw new MeshError('misses-model', 'The flat bottom has to be between the lowest and the highest point of the model.');
  if (!(upTo >= at)) throw new MeshError('bad-pick', 'The fill has to end above the flat bottom.');

  return withSolids((own) => {
    const model = fine(engine, given, own), { bodies, originalId } = prepare(engine, model, own), bodyOf = new Int32Array(model.source.length);
    bodies.forEach(({ part }, b) => part.source.forEach((t) => { bodyOf[t] = b; }));
    // A little off the lowest point: a flat face right there would leave a film.
    const floor = Math.max(at, low + Math.min(0.02, 0.001 * (high - low)));
    const fills: Manifold[][] = bodies.map(() => []);
    for (const f of columns(model, floor, upTo)) fills[bodyOf[f.triangle]!]!.push(own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: f.positions, triVerts: f.indices }))));
    // Each body on its own, so that pieces that only touch, such as an inlay and the plate around it, stay apart.
    const taken: Manifold[] = [], whole = bodies.map((b, i) => {
      if (!fills[i]!.length) return null;
      let fill = own(engine.Manifold.union(fills[i]!));
      if (bodies.length > 1) {
        const near = bodies.filter((o) => o !== b && meet(fill, o.solid())).map((o) => o.solid()).concat(taken);
        if (near.length) fill = own(fill.subtract(own(engine.Manifold.union(near))));
        taken.push(fill);
      }
      return own(b.solid().add(fill));
    });
    let open = false;
    for (const shift of [0, 0.02, 0.034, 0.06]) {
      const height = floor + shift, parts: Local[] = [];
      let removed = 0;
      bodies.forEach((b, i) => {
        const [from, to] = heights(b.part);
        if (from < height) removed += to <= height ? b.volume : own(b.solid().trimByPlane([0, 0, -1], -height)).volume();
        if (to <= height) return;
        if (!whole[i] && from >= height) return void parts.push(b.part);
        const cut = tidy(read(own((whole[i] ?? b.solid()).trimByPlane([0, 0, 1], height)), originalId), () => {
          // What the cut alone leaves of this body: nothing smaller than its smallest piece is worth keeping.
          const pieces = own(b.solid().trimByPlane([0, 0, 1], height)).decompose().map((q) => own(q).volume());
          return 0.5 * Math.min(...pieces.filter((v) => v > 1e-6 * b.volume));
        });
        if (cut.indices.length) parts.push(cut);
      });
      if (!parts.length) break;
      const out = concat(parts);
      // Against itself: is it closed, sound, and free of surfaces that pass through each other?
      const gates = checkCut({ positions: out.positions, indices: out.indices }, [{ ...out, source: out.source.map((s, t) => (s < 0 ? -1 : t)) }], null, false);
      if (!checkMesh(engine, out).ready || gates.flatShells || gates.deepestCrossingMm > CROSSING_MM) continue;
      if (!filled(out, height, upTo)) {
        open = true;
        continue;
      }
      const after = volume(out);
      return { mesh: { ...out, source: out.source.map((s) => (s < 0 ? -1 : given.source[model.source[s]!]!)) }, volumeMm3: after, removedMm3: removed, addedMm3: Math.max(0, after - (before - removed)), atMm: height };
    }
    throw new MeshError('cut-failed', open ? 'Some of the space under the model could not be filled. Nothing was changed. Try another height.' : 'The flat base did not pass its checks. Nothing was changed. Move the bottom a little and try again.');
  });
}

function heights({ positions: p }: TriMesh): [number, number] {
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < p.length; i += 3) {
    low = Math.min(low, p[i]!);
    high = Math.max(high, p[i]!);
  }
  return [low, high];
}
const meet = (a: Manifold, b: Manifold): boolean => {
  const p = a.boundingBox(), q = b.boundingBox();
  return [0, 1, 2].every((k) => p.min[k]! <= q.max[k]! && q.min[k]! <= p.max[k]!);
};

/** The same surface without large triangles. `source` names the triangles of the mesh that was given. */
function fine(engine: Engine, mesh: Local, own: Own): Local {
  const { positions: p, indices: x } = mesh, all = { ...mesh, source: Int32Array.from(mesh.source, (_, t) => t) };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
  }
  const most = Math.max(...hi.map((v, k) => v - lo[k]!)) / FINE;
  const large = x.some((v, i) => {
    const a = 3 * v, b = 3 * x[i - (i % 3) + ((i + 1) % 3)]!;
    return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!) > most;
  });
  if (!large) return all;
  const { bodies, originalId } = prepare(engine, mesh, own);
  return concat(bodies.map((b) => read(own(b.solid().refineToLength(most)), originalId)));
}

/** Without what the fill left over: spaces it closed off, which are filled too, and pieces of it that hang on nothing. */
function tidy(mesh: Local, smallest: () => number): Local {
  const { shell, shells } = edges(mesh.indices), size = volumes(mesh, shell, shells), area = new Float64Array(shells), made = new Float64Array(shells);
  mesh.source.forEach((s, t) => {
    const a = triangleArea(mesh.positions, mesh.indices, t);
    area[shell[t]!]! += a;
    if (s < 0) made[shell[t]!]! += a;
  });
  const least = size.filter((v) => v > 0).length > 1 ? smallest() : 0;
  const keep = [...size.keys()].filter((s) => !made[s] || (made[s]! < 0.98 * area[s]! && size[s]! > DUST_MM * area[s]! && size[s]! >= least));
  if (keep.length === shells) return mesh;
  const left = pick(mesh, shell, keep);
  return { ...left, source: left.source.map((t) => mesh.source[t]!) };
}

/** Whether nothing that should be filled is still open when the result is looked at from below. */
function filled(mesh: TriMesh, height: number, upTo: number): boolean {
  const under = underside(mesh, height + 1e-3), { z, solid, w, cell, lo } = under;
  let open = 0, all = 0;
  z.forEach((v, i) => {
    if (solid[i]) all++;
    else if (v < Infinity && v > height + cell && closedIn(under, lo[0]! + (i % w) * cell, lo[1]! + Math.floor(i / w) * cell, upTo - 2 * cell, v)) open++;
  });
  return open <= Math.max(8, OPEN_SHARE * all);
}

/** Whether the room under a spot is to be filled. */
const closedIn = (under: Under, x: number, y: number, upTo: number, height: number): boolean => height <= upTo || wayOutAt(under, x, y, height) <= upTo;
/** The highest way out to the side from the room right under a spot, looked up in the cells around it. The spot itself where nothing is known. */
function wayOutAt({ air, from, thick, w, h, cell, lo }: Under, x: number, y: number, height: number): number {
  const i = Math.max(0, Math.min(w - 2, Math.floor((x - lo[0]!) / cell))), j = Math.max(0, Math.min(h - 2, Math.floor((y - lo[1]!) / cell))), top = Math.min(SLICES - 1, Math.floor((height - from) / thick - 0.5));
  let way = -Infinity, known = false;
  for (const c of [j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1]) {
    let s = top;
    // On a slope the cell can lie in the model where the spot does not.
    while (s >= 0 && s > top - 3 && air[s * w * h + c] === SOLID) s--;
    if (s < 0 || air[s * w * h + c] === SOLID) continue;
    known = true;
    while (s >= 0 && air[s * w * h + c] === CLOSED) s--;
    if (s >= 0 && air[s * w * h + c] === OPEN) way = Math.max(way, from + (s + 0.5) * thick);
  }
  return known ? way : height;
}

/** Solids from each part of the surface that can be seen from below, straight down past the floor. */
function columns({ positions: p, indices: x }: TriMesh, floor: number, upTo: number): { positions: Float64Array; indices: Uint32Array; triangle: number }[] {
  const count = x.length / 3, tree = new TriTree(p, x), down = new Uint8Array(count), open = new Uint8Array(count), flat = new Float64Array(count), under = underside({ positions: p, indices: x }, floor);
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as const;
    const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    const nx = u[1]! * v[2]! - u[2]! * v[1]!, ny = u[2]! * v[0]! - u[0]! * v[2]!, nz = u[0]! * v[1]! - u[1]! * v[0]!;
    if (!(nz < -LOOKS_DOWN * Math.hypot(nx, ny, nz)) || Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) <= floor) continue;
    const mid = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3);
    let clear = true;
    tree.ray(mid, [0, 0, -1], (o, d) => { if (o !== t && d > 1e-3 && mid[2]! - d > floor) clear = false; });
    if (!closedIn(under, mid[0]!, mid[1]!, upTo, mid[2]!)) continue;
    down[t] = 1;
    open[t] = clear ? 1 : 0;
    flat[t] = -nz / 2;
  }
  const next = neighboursOf(x, p.length / 3), patch = new Int32Array(count).fill(-1), work: number[][] = [];
  for (let s = 0; s < count; s++) {
    if (!down[s] || patch[s]! >= 0) continue;
    const tris = [s];
    patch[s] = 0;
    let area = 0, seen = 0;
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]!;
      area += flat[t]!;
      if (open[t]) seen += flat[t]!;
      for (let k = 0; k < 3; k++) {
        const n = next[3 * t + k]!;
        if (n >= 0 && down[n] && patch[n]! < 0) {
          patch[n] = 0;
          tris.push(n);
        }
      }
    }
    // Mostly seen: all of it, which gives a clean edge. Mostly behind something else: what is seen, and a little more, so that no slit stays beside what is in front.
    let use = tris;
    if (seen < area / 2) {
      const near = new Set(tris.filter((t) => open[t]));
      for (let ring = 0; ring < 2; ring++) for (const t of [...near]) for (let k = 0; k < 3; k++) if (next[3 * t + k]! >= 0 && down[next[3 * t + k]!]) near.add(next[3 * t + k]!);
      use = [...near];
    }
    if (use.length) work.push(use);
  }
  // Seen from below a patch may lie over itself, as a ruffle does. Its column would pass through itself, so it is taken in pieces.
  const pieces: number[][] = [];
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
  return pieces.map((tris) => ({ ...column(p, x, tris, next, patch, floor), triangle: tris[0]! }));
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
