/**
 * A straight cut whose seam was moved a little at one side: the face stays the plane, but near the moved stretch it rises or falls to the line, so that
 * the flat back and its peg stay where they were. The tool is all that lies above that face; how a body is cut with it is in `cut.ts`.
 */
import type { Manifold } from 'manifold-3d';
import type { Engine } from './engine';
import { MeshError, type Vec3 } from './types';

/** `line`: the whole seam, closed; where it lies on the plane the cut is the plane. `stepMm`: how fine the bent part of the face is. It is level again `slope` times as far from the line as the line is from the plane, `leastMm` at least. */
export interface Bend { line: readonly Vec3[]; stepMm: number; slope: number; leastMm: number }

/** Nearer to the plane than this, the line counts as on it, mm. */
const ON_MM = 0.02;
/** Fine steps along each side of the bent part at most. */
const MOST = 260;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The height of the face over the plane at a place of it, and where that is not nothing. `normal` has length 1. */
export function bentHeight(normal: Vec3, offset: number, { line, slope, leastMm }: Bend): { at(u: number, v: number): number; u: Vec3; v: Vec3; from: [number, number]; to: [number, number] } | null {
  const aside: Vec3 = Math.abs(normal[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], c = cross(normal, aside), l = Math.hypot(...c), u = c.map((k) => k / l) as Vec3, v = cross(normal, u);
  const n = line.length, U = line.map((q) => dot(q, u)), V = line.map((q) => dot(q, v)), H = line.map((q) => { const h = dot(q, normal) - offset; return Math.abs(h) <= ON_MM ? 0 : h; });
  const most = Math.max(...H.map(Math.abs));
  if (n < 3 || !(most > 0)) return null;
  const wide = Math.max(leastMm, slope * most), from: [number, number] = [Infinity, Infinity], to: [number, number] = [-Infinity, -Infinity];
  for (let i = 0; i < n; i++) if (H[i] || H[(i + 1) % n] || H[(i + n - 1) % n]) { from[0] = Math.min(from[0], U[i]! - wide); from[1] = Math.min(from[1], V[i]! - wide); to[0] = Math.max(to[0], U[i]! + wide); to[1] = Math.max(to[1], V[i]! + wide); }
  const at = (a: number, b: number): number => {
    if (a <= from[0] || b <= from[1] || a >= to[0] || b >= to[1]) return 0;
    // Every stretch of the line pulls the face to its own height, the nearer the more: on the line it is the line, and where the seam stayed it is the plane.
    let sum = 0, all = 0, near = Infinity;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, x = U[j]! - U[i]!, y = V[j]! - V[i]!, long = x * x + y * y;
      if (!(long > 0)) continue;
      const f = Math.max(0, Math.min(1, ((a - U[i]!) * x + (b - V[i]!) * y) / long)), d2 = (a - U[i]! - f * x) ** 2 + (b - V[i]! - f * y) ** 2, h = H[i]! + f * (H[j]! - H[i]!);
      if (d2 < 1e-12) return h;
      const w = Math.sqrt(long) / (d2 * d2);
      sum += w * h;
      all += w;
      if (H[i] || H[j]) near = Math.min(near, d2);
    }
    const t = Math.sqrt(near) / wide;
    return t >= 1 || !(all > 0) ? 0 : (sum / all) * (1 - t * t * (3 - 2 * t));
  };
  return { at, u, v, from, to };
}

/** All that lies above the bent face, as far as `positions` reach. Null when the line lies on the plane. */
export function bentTool(engine: Engine, positions: ArrayLike<number>, normal: Vec3, offset: number, bend: Bend): Manifold | null {
  const face = bentHeight(normal, offset, bend);
  if (!face) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const p: Vec3 = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    [dot(p, face.u), dot(p, face.v), dot(p, normal) - offset].forEach((d, k) => { lo[k] = Math.min(lo[k]!, d); hi[k] = Math.max(hi[k]!, d); });
  }
  const rows = (k: 0 | 1): number[] => {
    const a = face.from[k], b = face.to[k], count = Math.min(MOST, Math.max(2, Math.ceil((b - a) / bend.stepMm)));
    return [Math.min(lo[k]!, a) - 5, ...Array.from({ length: count + 1 }, (_, i) => a + ((b - a) * i) / count), Math.max(hi[k]!, b) + 5];
  };
  const us = rows(0), vs = rows(1), nu = us.length, nv = vs.length, grid = nu * nv, top = Math.max(hi[2]!, 0, ...bend.line.map((q) => dot(q, normal) - offset)) + 5;
  const pos = new Float64Array(6 * grid), tris: number[] = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const g = i * nv + j, h = face.at(us[i]!, vs[j]!);
    for (let k = 0; k < 3; k++) {
      const flat = us[i]! * face.u[k]! + vs[j]! * face.v[k]! + offset * normal[k]!;
      pos[3 * g + k] = flat + h * normal[k]!;
      pos[3 * (grid + g) + k] = flat + top * normal[k]!;
    }
  }
  // Seen along the normal, u, v and the normal are a right-handed frame: the lower side faces down, the upper one up.
  for (let i = 0; i + 1 < nu; i++) for (let j = 0; j + 1 < nv; j++) {
    const a = i * nv + j, b = a + nv, c = b + 1, d = a + 1;
    tris.push(a, c, b, a, d, c, grid + a, grid + b, grid + c, grid + a, grid + c, grid + d);
  }
  const wall = (a: number, b: number): void => { tris.push(a, b, grid + b, a, grid + b, grid + a); };
  for (let i = 0; i + 1 < nu; i++) { wall(i * nv, (i + 1) * nv); wall((i + 1) * nv + nv - 1, i * nv + nv - 1); }
  for (let j = 0; j + 1 < nv; j++) { wall((nu - 1) * nv + j, (nu - 1) * nv + j + 1); wall(j + 1, j); }
  const tool = new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: pos, triVerts: Uint32Array.from(tris) }));
  if (tool.status() !== 'NoError' || !(tool.volume() > 0)) { tool.delete(); throw new MeshError('cut-failed', 'The face could not be bent to this line.'); }
  return tool;
}
