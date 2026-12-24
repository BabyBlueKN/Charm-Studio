/**
 * Points on a grid of whole numbers, and what is said about them without rounding (CX-62): on which side of a triangle a point lies, and
 * where an edge or three triangles meet. Where two surfaces pass through each other, one wrong answer about a side leaves a hole, so each
 * is worked out in ordinary numbers first and in whole numbers of any length when that is too close to call.
 *
 * Each point is moved by a hair (a ten-millionth of the size of the model, about what the coordinates of a file are exact to), so that no
 * point lies exactly on a face it does not belong to. Only the questions are asked of the moved points; the model keeps its own.
 */
import type { Vec3 } from './types';

/** A corner that could not be told apart even so: with other hairs it can. */
export class TooClose extends Error {}

/** A point worked out, as three whole numbers over a fourth, above 0, and nearly the same in ordinary numbers. */
export interface ExactPoint { x: bigint; y: bigint; z: bigint; w: bigint; near: Vec3 }

const GRID_BITS = 32, HAIR_BITS = 7;
/** So exact are the ordinary numbers of a worked-out point, in steps of the grid. */
const NEAR = 2 ** -19;

export class Grid {
  /** Whole numbers, three for each point. */
  readonly q: Float64Array;
  /** Steps of the grid in one millimetre. */
  readonly scale: number;

  /** `lift`: how far each point is moved outward first, in hairs, so that of two faces in one plane one lies above the other everywhere. */
  constructor(p: Float32Array, seed: number, lift?: (v: number) => Vec3) {
    let most = 0;
    for (const v of p) most = Math.max(most, Math.abs(v));
    this.scale = 2 ** (GRID_BITS - 1 - Math.ceil(Math.log2(most || 1)));
    this.q = new Float64Array(p.length);
    const hair = 2 ** HAIR_BITS;
    let s = (seed * 0x9e3779b1) >>> 0;
    for (let v = 0; v < p.length / 3; v++) {
      const up = lift?.(v);
      for (let k = 0; k < 3; k++) {
        s = (s + 0x6d2b79f5) >>> 0;
        let r = Math.imul(s ^ (s >>> 15), s | 1);
        r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
        this.q[3 * v + k] = Math.round(p[3 * v + k]! * this.scale + (((r ^ (r >>> 14)) >>> 0) / 2 ** 31 - 1) * hair + (up ? up[k]! * hair : 0));
      }
    }
  }

  /** 1 when `d` lies behind the triangle `a`, `b`, `c` (inside, for a triangle that winds outward), -1 before it; 0 only for one of its corners. */
  side(a: number, b: number, c: number, d: number): -1 | 0 | 1 {
    if (d === a || d === b || d === c) return 0;
    const { q } = this, i = 3 * a, j = 3 * b, k = 3 * c, l = 3 * d;
    const dx = q[l]!, dy = q[l + 1]!, dz = q[l + 2]!, ax = q[i]! - dx, ay = q[i + 1]! - dy, az = q[i + 2]! - dz, bx = q[j]! - dx, by = q[j + 1]! - dy, bz = q[j + 2]! - dz, cx = q[k]! - dx, cy = q[k + 1]! - dy, cz = q[k + 2]! - dz;
    const m = by * cz, n = bz * cy, o = bx * cz, r = bz * cx, s = bx * cy, t = by * cx;
    const det = ax * (m - n) - ay * (o - r) + az * (s - t), sure = 1e-15 * (Math.abs(ax) * (Math.abs(m) + Math.abs(n)) + Math.abs(ay) * (Math.abs(o) + Math.abs(r)) + Math.abs(az) * (Math.abs(s) + Math.abs(t)));
    if (det > sure) return 1;
    if (det < -sure) return -1;
    const e = this.six(a, b, c, d);
    if (!e) throw new TooClose('Four points lie in one plane.');
    return e > 0n ? 1 : -1;
  }
  /** Six times the volume between a triangle and a point, exactly. Its sign is that of `side`. */
  six(a: number, b: number, c: number, d: number): bigint {
    const { q } = this, at = (v: number, k: number): bigint => BigInt(q[3 * v + k]! - q[3 * d + k]!);
    const ax = at(a, 0), ay = at(a, 1), az = at(a, 2), bx = at(b, 0), by = at(b, 1), bz = at(b, 2), cx = at(c, 0), cy = at(c, 1), cz = at(c, 2);
    return ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }

  corner(v: number): ExactPoint {
    const x = this.q[3 * v]!, y = this.q[3 * v + 1]!, z = this.q[3 * v + 2]!;
    return { x: BigInt(x), y: BigInt(y), z: BigInt(z), w: 1n, near: [x, y, z] };
  }
  /** Where the line from `p` to `r` goes through the plane of a triangle, and how far along, from 0 to 1. */
  through(p: number, r: number, a: number, b: number, c: number): { point: ExactPoint; along: number } {
    const s = this.six(a, b, c, p), t = this.six(a, b, c, r), { q } = this, of = (k: number): bigint => BigInt(q[3 * r + k]!) * s - BigInt(q[3 * p + k]!) * t;
    return { point: over(of(0), of(1), of(2), s - t), along: ratio(s, s - t) };
  }
  /** Where the planes of three triangles meet. */
  meet(planes: readonly (readonly [number, number, number])[]): ExactPoint {
    const [f, g, h] = planes.map(([a, b, c]) => {
      const { q } = this, at = (v: number, k: number): bigint => BigInt(q[3 * v + k]! - q[3 * a + k]!), u = [at(b, 0), at(b, 1), at(b, 2)] as const, v = [at(c, 0), at(c, 1), at(c, 2)] as const;
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
      return { n, d: n[0] * BigInt(q[3 * a]!) + n[1] * BigInt(q[3 * a + 1]!) + n[2] * BigInt(q[3 * a + 2]!) };
    }) as [Flat, Flat, Flat];
    const gh = crossed(g.n, h.n), hf = crossed(h.n, f.n), fg = crossed(f.n, g.n), w = f.n[0] * gh[0] + f.n[1] * gh[1] + f.n[2] * gh[2], of = (k: 0 | 1 | 2): bigint => f.d * gh[k] + g.d * hf[k] + h.d * fg[k];
    return over(of(0), of(1), of(2), w);
  }
  /** On which side of a triangle a worked-out point lies, as `side`; 0 when it lies on its plane. */
  sideOf(a: number, b: number, c: number, { x, y, z, w }: ExactPoint): number {
    const { q } = this, at = (v: number, k: number): bigint => BigInt(q[3 * v + k]! - q[3 * a + k]!), u = [at(b, 0), at(b, 1), at(b, 2)] as const, v = [at(c, 0), at(c, 1), at(c, 2)] as const, n = crossed(u, v);
    const s = n[0] * (x - BigInt(q[3 * a]!) * w) + n[1] * (y - BigInt(q[3 * a + 1]!) * w) + n[2] * (z - BigInt(q[3 * a + 2]!) * w);
    return s < 0n ? 1 : s > 0n ? -1 : 0;
  }
}

type Big3 = readonly [bigint, bigint, bigint];
interface Flat { n: Big3; d: bigint }
const crossed = (a: Big3, b: Big3): Big3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** One whole number over another, right to about 2 ** -20 (and more for small ones). */
function ratio(x: bigint, w: bigint): number {
  return Number((x << 52n) / w) / 2 ** 52;
}
const near = (x: bigint, w: bigint): number => Number((x << 20n) / w) / 2 ** 20;
function over(x: bigint, y: bigint, z: bigint, w: bigint): ExactPoint {
  if (!w) throw new TooClose('Planes that should meet do not.');
  if (w < 0n) { x = -x; y = -y; z = -z; w = -w; }
  return { x, y, z, w, near: [near(x, w), near(y, w), near(z, w)] };
}

/** The two axes a flat piece is looked at along, so that it is seen from outside: counter-clockwise stays so. */
export type Look = readonly [0 | 1 | 2, 0 | 1 | 2];
export function lookAt(grid: Grid, a: number, b: number, c: number): Look {
  const { q } = grid, u = [0, 1, 2].map((k) => q[3 * b + k]! - q[3 * a + k]!), v = [0, 1, 2].map((k) => q[3 * c + k]! - q[3 * a + k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!].map(Math.abs);
  const most = n[0]! >= n[1]! && n[0]! >= n[2]! ? 0 : n[1]! >= n[2]! ? 1 : 2, look = ([[1, 2], [2, 0], [0, 1]] as const)[most]!, s = turn(look, grid.corner(a), grid.corner(b), grid.corner(c));
  if (!s) throw new TooClose('A triangle has no area.');
  return s > 0 ? look : [look[1], look[0]];
}
const part = (p: ExactPoint, k: 0 | 1 | 2): bigint => (k === 0 ? p.x : k === 1 ? p.y : p.z);
/** 1 when three points of one plane turn left, -1 right, 0 when they lie on one line, exactly. */
export function turn([i, j]: Look, a: ExactPoint, b: ExactPoint, c: ExactPoint): -1 | 0 | 1 {
  const x = a.near[i] - c.near[i], y = b.near[j] - c.near[j], u = a.near[j] - c.near[j], v = b.near[i] - c.near[i], l = x * y, r = u * v, det = l - r;
  const sure = 2 * NEAR * (Math.abs(x) + Math.abs(y) + Math.abs(u) + Math.abs(v)) + 4 * NEAR * NEAR + 1e-15 * (Math.abs(l) + Math.abs(r));
  if (det > sure) return 1;
  if (det < -sure) return -1;
  const au = part(a, i), av = part(a, j), bu = part(b, i), bv = part(b, j), cu = part(c, i), cv = part(c, j), e = au * (bv * c.w - cv * b.w) - av * (bu * c.w - cu * b.w) + a.w * (bu * cv - cu * bv);
  return e > 0n ? 1 : e < 0n ? -1 : 0;
}
/** Sorts points of one line in its direction, from `from` to `to`. */
export function alongLine<T>(items: T[], of: (item: T) => ExactPoint, from: ExactPoint, to: ExactPoint): T[] {
  const d = ([0, 1, 2] as const).map((k) => to.near[k] - from.near[k]), k = Math.abs(d[0]!) >= Math.abs(d[1]!) && Math.abs(d[0]!) >= Math.abs(d[2]!) ? 0 : Math.abs(d[1]!) >= Math.abs(d[2]!) ? 1 : 2, before = (p: ExactPoint, r: ExactPoint): number => {
    const far = p.near[k] - r.near[k];
    if (Math.abs(far) > 4 * NEAR) return far;
    const e = part(p, k) * r.w - part(r, k) * p.w;
    if (!e) throw new TooClose('Two points of a line are one.');
    return e > 0n ? 1 : -1;
  }, way = before(to, from) > 0 ? 1 : -1;
  return items.sort((p, r) => way * before(of(p), of(r)));
}
