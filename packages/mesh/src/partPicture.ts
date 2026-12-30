/**
 * A small picture of some skin of a model, seen straight on with nothing before it (CX-84): what a part looks like, and what it would look like in one
 * colour, side by side. Drawn here by the triangle, so that no view on the screen has to move for it.
 */
import type { Local } from './cut';
import { middleAt } from './onlyThese';
import { neighboursOf } from './regions';
import type { Vec3 } from './types';

export interface SmallPicture { width: number; height: number; /** Red, green, blue, and 0 where there is nothing. */ data: Uint8ClampedArray<ArrayBuffer> }

/** The skin round it is shown this far, mm: a shoe with the hem over it. */
const ROUND_MM = 2.5;
/** Room at the rim, as a share of the picture. */
const RIM = 0.06;
/** What is lit from the side is this dark at the least. */
const DARKEST = 0.45;

/** `way`: from where it is seen, away from it. `colour`: of each triangle, 0 to 255. One picture for each of `colours`. */
export function partPictures(mesh: Local, triangles: readonly number[], way: Vec3, colours: readonly ((t: number) => ArrayLike<number>)[], width: number, height: number, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): SmallPicture[] {
  const { positions: p, indices: x } = mesh, off = new Map<number, number>(triangles.map((t) => [t, 0])), list = [...off.keys()];
  const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: ArrayLike<number>, b: Vec3): number => a[0]! * b[0] + a[1]! * b[1] + a[2]! * b[2];
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0) continue;
    const a = middleAt(mesh, t), b = middleAt(mesh, o), d = off.get(t)! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (d <= ROUND_MM && !off.has(o)) { off.set(o, d); list.push(o); }
  }
  const to = unit(way), right = unit(cross(Math.abs(to[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1], to)), up = cross(to, right), light = unit([0, 1, 2].map((k) => to[k]! + 0.5 * up[k]! - 0.4 * right[k]!) as Vec3);
  const corner = (t: number, j: number): Vec3 => { const v = 3 * x[3 * t + j]!, q = [p[v]!, p[v + 1]!, p[v + 2]!]; return [dot(q, right), dot(q, up), dot(q, to)]; };
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const t of triangles) for (let j = 0; j < 3; j++) { const c = corner(t, j); for (const k of [0, 1]) { lo[k] = Math.min(lo[k]!, c[k]!); hi[k] = Math.max(hi[k]!, c[k]!); } }
  const scale = (1 - 2 * RIM) * Math.min(width / (hi[0]! - lo[0]! || 1), height / (hi[1]! - lo[1]! || 1)), cx = (lo[0]! + hi[0]!) / 2, cy = (lo[1]! + hi[1]!) / 2;
  const depth = new Float32Array(width * height).fill(-Infinity), on = new Int32Array(width * height).fill(-1), shade = new Float32Array(width * height);
  for (const t of list) {
    const [a, b, c] = [0, 1, 2].map((j) => { const q = corner(t, j); return [width / 2 + scale * (q[0] - cx), height / 2 - scale * (q[1] - cy), q[2]] as const; }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
    const whole = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (!whole) continue;
    const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!, n = unit(cross([p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!], [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!])), lit = DARKEST + (1 - DARKEST) * Math.max(0, dot(n, light));
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)); y <= Math.min(height - 1, Math.max(a[1], b[1], c[1]) - 0.5); y++) for (let X = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)); X <= Math.min(width - 1, Math.max(a[0], b[0], c[0]) - 0.5); X++) {
      const u = ((b[1] - c[1]) * (X + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / whole, v = ((c[1] - a[1]) * (X + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / whole, z = u * a[2] + v * b[2] + (1 - u - v) * c[2], at = y * width + X;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && z > depth[at]!) { depth[at] = z; on[at] = t; shade[at] = lit; }
    }
  }
  return colours.map((colour) => {
    const data = new Uint8ClampedArray(4 * width * height);
    on.forEach((t, i) => { if (t < 0) return; const c = colour(t); for (let k = 0; k < 3; k++) data[4 * i + k] = shade[i]! * c[k]!; data[4 * i + 3] = 255; });
    return { width, height, data };
  });
}
