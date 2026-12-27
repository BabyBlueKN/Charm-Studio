/**
 * The skin under a text without its folds. Letters laid straight on a folded skirt sink into one fold and stand off the next, so they follow
 * this even surface instead (docs/design/TEXT_ON_MODEL.md). Round each place a bowl is fitted to the skin over about the size of a letter:
 * folds go, the curve of the body stays. How far the skin comes out over it and goes in under it is kept beside it.
 */
import type { FlatMap, TextSurface } from './textOnMap';
import type { Vec3 } from './types';

export type Rect = readonly [number, number, number, number];
export interface EvenSkin {
  /** A place on it, the ways the map goes there (per mm of map), and the way it looks. */
  at(u: number, v: number): { point: Vec3; u: Vec3; v: Vec3; n: Vec3 };
  /** So far the skin comes out over it (`up`) and goes in under it (`down`, less than 0) near a place, mm. Evened out themselves; never less than the skin does. */
  up(u: number, v: number): number;
  down(u: number, v: number): number;
  /** Measures `up` and `down` once more, for the map as it is now. */
  reach(s: TextSurface, map: FlatMap): void;
  /** Half of the depth of the folds: 19 of 20 points of the skin are within this, mm. */
  rough: number;
  /** Its points in rows along the map, for laying it flat; `known`: there is skin near the point. */
  grid: Grid;
}
export interface Grid { x0: number; y0: number; step: number; nx: number; ny: number; points: Float64Array; known: Uint8Array }

/** A value of a grid of `size` numbers per point between its points, along a smooth curve (Catmull-Rom), and how it changes there. */
export function between({ x0, y0, step, nx, ny }: Grid, f: Float64Array, size: number, u: number, v: number, d: number, out: Float64Array): void {
  const X = Math.max(0, Math.min(nx - 1.0001, (u - x0) / step)), Y = Math.max(0, Math.min(ny - 1.0001, (v - y0) / step)), i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j;
  const a0 = ((2 - a) * a - 1) * a / 2, a1 = ((3 * a - 5) * a * a + 2) / 2, a2 = ((4 - 3 * a) * a + 1) * a / 2, a3 = ((a - 1) * a * a) / 2, s0 = (-3 * a * a + 4 * a - 1) / 2, s1 = (9 * a * a - 10 * a) / 2, s2 = (-9 * a * a + 8 * a + 1) / 2, s3 = (3 * a * a - 2 * a) / 2;
  let z = 0, du = 0, dv = 0;
  for (let J = 0; J < 4; J++) {
    const row = j + J - 1, wb = J === 0 ? ((2 - b) * b - 1) * b / 2 : J === 1 ? ((3 * b - 5) * b * b + 2) / 2 : J === 2 ? ((4 - 3 * b) * b + 1) * b / 2 : ((b - 1) * b * b) / 2, sb = J === 0 ? (-3 * b * b + 4 * b - 1) / 2 : J === 1 ? (9 * b * b - 10 * b) / 2 : J === 2 ? (-9 * b * b + 8 * b + 1) / 2 : (3 * b * b - 2 * b) / 2;
    let h = 0, k = 0;
    for (let I = 0; I < 4; I++) { const c = i + I - 1, g = c >= 0 && c < nx && row >= 0 && row < ny ? f[size * (row * nx + c) + d]! : beyond(f, size, nx, ny, c, row, d); h += g * (I === 0 ? a0 : I === 1 ? a1 : I === 2 ? a2 : a3); k += g * (I === 0 ? s0 : I === 1 ? s1 : I === 2 ? s2 : s3); }
    z += h * wb; du += k * wb; dv += h * sb;
  }
  out[0] = z; out[1] = du / step; out[2] = dv / step;
}
/** Beyond the rim it goes straight on. */
function beyond(f: Float64Array, size: number, nx: number, ny: number, I: number, J: number, d: number): number {
  const ci = Math.max(0, Math.min(nx - 1, I)), cj = Math.max(0, Math.min(ny - 1, J)), mi = Math.max(0, Math.min(nx - 1, 2 * ci - I)), mj = Math.max(0, Math.min(ny - 1, 2 * cj - J));
  return 2 * f[size * (cj * nx + ci) + d]! - f[size * (mj * nx + mi) + d]!;
}

export const gridStep = (letterMm: number): number => Math.max(0.3, letterMm / 8);
/** How many points the even skin of a text has, to know before it is made. */
export const gridSize = ([x0, y0, x1, y1]: Rect, letterMm: number): number => ((x1 - x0) / gridStep(letterMm) + 2) * ((y1 - y0) / gridStep(letterMm) + 2);

/** `s.slot` holds the numbers of the points of the map. */
export function evenSkin(s: TextSurface, map: FlatMap, rect: Rect, letterMm: number): EvenSkin {
  const step = gridStep(letterMm), [x0, y0] = rect, nx = Math.max(4, Math.ceil((rect[2] - x0) / step) + 1), ny = Math.max(4, Math.ceil((rect[3] - y0) / step) + 1), p = s.positions, uv = map.uv;
  // The skin in small squares first: how much of it lies there, and where its middle is in the map and in space.
  const sum = new Float64Array(6 * nx * ny), cell = (u: number, v: number): number => { const i = Math.round((u - x0) / step), j = Math.round((v - y0) / step); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  for (const t of map.faces) {
    const v = [3 * t, 3 * t + 1, 3 * t + 2].map((k) => s.first[s.indices[k]!]!), q = v.map((o) => 2 * s.slot[o]!), a = 3 * v[0]!, b = 3 * v[1]!, c = 3 * v[2]!;
    const u = (uv[q[0]!]! + uv[q[1]!]! + uv[q[2]!]!) / 3, w = (uv[q[0]! + 1]! + uv[q[1]! + 1]! + uv[q[2]! + 1]!) / 3, k = 6 * cell(u, w);
    if (k < 0) continue;
    const size = Math.max(1e-9, Math.abs((uv[q[1]!]! - uv[q[0]!]!) * (uv[q[2]! + 1]! - uv[q[0]! + 1]!) - (uv[q[1]! + 1]! - uv[q[0]! + 1]!) * (uv[q[2]!]! - uv[q[0]!]!)));
    sum[k]! += size; sum[k + 1]! += size * u; sum[k + 2]! += size * w;
    for (let d = 0; d < 3; d++) sum[k + 3 + d]! += (size * (p[a + d]! + p[b + d]! + p[c + d]!)) / 3;
  }
  const wide = 0.55 * letterMm, far = Math.ceil((2.3 * wide) / step), f = new Float64Array(6), grid = new Float64Array(3 * nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const M = new Float64Array(36), R = new Float64Array(18), u0 = x0 + i * step, v0 = y0 + j * step;
    for (let b = Math.max(0, j - far); b <= Math.min(ny - 1, j + far); b++) for (let a = Math.max(0, i - far); a <= Math.min(nx - 1, i + far); a++) {
      const k = 6 * (b * nx + a), m = sum[k]!;
      if (!m) continue;
      const u = (sum[k + 1]! / m - u0) / wide, v = (sum[k + 2]! / m - v0) / wide, w = m * Math.exp(-(u * u + v * v) / 2);
      f[0] = 1; f[1] = u; f[2] = v; f[3] = u * u; f[4] = u * v; f[5] = v * v;
      for (let r = 0; r < 6; r++) { const wr = w * f[r]!; for (let c = r; c < 6; c++) M[6 * r + c]! += wr * f[c]!; for (let d = 0; d < 3; d++) R[3 * r + d]! += (wr * sum[k + 3 + d]!) / m; }
    }
    solve(M, R);
    for (let d = 0; d < 3; d++) grid[3 * (j * nx + i) + d] = R[d]!;
  }
  const known = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (sum[6 * (j * nx + i)]) for (let b = Math.max(0, j - 2); b <= Math.min(ny - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(nx - 1, i + 2); a++) known[b * nx + a] = 1;
  return skinOf({ x0, y0, step, nx, ny, points: grid, known }, s, map, letterMm);
}

/** The even skin through the points of a grid. */
export function skinOf(grid: Grid, s: TextSurface, map: FlatMap, letterMm: number): EvenSkin {
  const { x0, y0, step, nx, ny } = grid, p = s.positions, cell = (u: number, v: number): number => { const i = Math.round((u - x0) / step), j = Math.round((v - y0) / step); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const x = new Float64Array(3), y = new Float64Array(3), z = new Float64Array(3);
  const at = (u: number, v: number): ReturnType<EvenSkin['at']> => {
    between(grid, grid.points, 3, u, v, 0, x); between(grid, grid.points, 3, u, v, 1, y); between(grid, grid.points, 3, u, v, 2, z);
    const a: Vec3 = [x[1]!, y[1]!, z[1]!], b: Vec3 = [x[2]!, y[2]!, z[2]!], n: Vec3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1;
    return { point: [x[0]!, y[0]!, z[0]!], u: a, v: b, n: [n[0] / l, n[1] / l, n[2] / l] };
  };
  let high: Float64Array = new Float64Array(0), low = high;
  const heights = (m: FlatMap): Float64Array => Float64Array.from(m.points, (v, i) => {
    const u = m.uv[2 * i]!, w = m.uv[2 * i + 1]!;
    if (cell(u, w) < 0) return NaN;
    const e = at(u, w);
    return (p[3 * v]! - e.point[0]) * e.n[0] + (p[3 * v + 1]! - e.point[1]) * e.n[1] + (p[3 * v + 2]! - e.point[2]) * e.n[2];
  });
  // The furthest out and in within half a letter, and the mean of that within a bit less: so it stays outside the skin everywhere, and even.
  const reach: EvenSkin['reach'] = (_s, m) => {
    const h = heights(m), n = Math.max(2, Math.round((0.5 * letterMm) / step)), up = new Float64Array(nx * ny).fill(-Infinity), down = new Float64Array(nx * ny).fill(Infinity);
    h.forEach((z, i) => { const k = cell(m.uv[2 * i]!, m.uv[2 * i + 1]!); if (k >= 0 && !Number.isNaN(z)) { up[k] = Math.max(up[k]!, z); down[k] = Math.min(down[k]!, z); } });
    const over = (f: Float64Array, r: number, start: number, pick: (a: number, b: number) => number, mean: boolean): Float64Array => {
      let from = f;
      for (const across of [true, false]) {
        const to = new Float64Array(nx * ny);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          let z = start, c = 0;
          for (let k = -r; k <= r; k++) { const a = across ? i + k : i, b = across ? j : j + k; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; z = pick(z, from[b * nx + a]!); c++; }
          to[j * nx + i] = mean ? z / c : z;
        }
        from = to;
      }
      return from;
    };
    const add = (a: number, b: number): number => a + b, clean = (f: Float64Array): Float64Array => f.map((z) => (Number.isFinite(z) ? z : 0));
    high = over(clean(over(up, n, -Infinity, Math.max, false)), n - 1, 0, add, true);
    low = over(clean(over(down, n, Infinity, Math.min, false)), n - 1, 0, add, true);
  };
  const flat = (f: Float64Array, u: number, v: number): number => {
    const X = Math.max(0, Math.min(nx - 1.0001, (u - x0) / step)), Y = Math.max(0, Math.min(ny - 1.0001, (v - y0) / step)), i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, k = j * nx + i;
    return (1 - b) * ((1 - a) * f[k]! + a * f[k + 1]!) + b * ((1 - a) * f[k + nx]! + a * f[k + nx + 1]!);
  };
  const all = heights(map).filter((z) => !Number.isNaN(z)).map(Math.abs).sort();
  return { at, reach, grid, up: (u, v) => flat(high, u, v), down: (u, v) => flat(low, u, v), rough: all.length ? all[Math.floor(0.95 * (all.length - 1))]! : 0 };
}

/** How far places are off one smooth bowl through all of them, mm: 19 of 20 are within this. x, y along the surface and z square to it, three numbers per place. */
export function offBowl(q: Float64Array): number {
  const n = q.length / 3, M = new Float64Array(36), R = new Float64Array(18);
  let wide = 1e-9;
  for (let i = 0; i < n; i++) wide = Math.max(wide, Math.abs(q[3 * i]!), Math.abs(q[3 * i + 1]!));
  const row = (i: number): number[] => { const x = q[3 * i]! / wide, y = q[3 * i + 1]! / wide; return [1, x, y, x * x, x * y, y * y]; };
  for (let i = 0; i < n; i++) { const f = row(i); for (let r = 0; r < 6; r++) { for (let c = r; c < 6; c++) M[6 * r + c]! += f[r]! * f[c]!; R[3 * r]! += f[r]! * q[3 * i + 2]!; } }
  solve(M, R);
  // `solve` gives the first one ready and leaves the others over what stood on the diagonal.
  const k = [0, 1, 2, 3, 4, 5].map((r) => (r ? (M[7 * r] ? R[3 * r]! / M[7 * r]! : 0) : R[0]!)), off = Float64Array.from({ length: n }, (_, i) => Math.abs(row(i).reduce((a, f, r) => a + f * k[r]!, 0) - q[3 * i + 2]!)).sort();
  return n ? off[Math.floor(0.95 * (n - 1))]! : 0;
}

/** Solves six equations for three right sides at once; `M` is symmetric, only its upper half is filled. What cannot be told is taken as nothing. */
function solve(M: Float64Array, R: Float64Array): void {
  for (let r = 0; r < 6; r++) for (let c = 0; c < r; c++) M[6 * r + c] = M[6 * c + r]!;
  const small = 1e-7 * (M[0]! || 1);
  for (let r = 1; r < 6; r++) M[7 * r]! += small;
  for (let c = 0; c < 6; c++) {
    const d = M[7 * c]!;
    if (!(Math.abs(d) > 1e-30)) continue;
    for (let r = 0; r < 6; r++) {
      if (r === c) continue;
      const f = M[6 * r + c]! / d;
      if (!f) continue;
      for (let k = c; k < 6; k++) M[6 * r + k]! -= f * M[6 * c + k]!;
      for (let k = 0; k < 3; k++) R[3 * r + k]! -= f * R[3 * c + k]!;
    }
  }
  for (let k = 0; k < 3; k++) R[k] = M[0] ? R[k]! / M[0]! : 0;
}
