/**
 * Simple solids to put made-up figures together from (figures.ts), and the mesh of them: one skin, or one closed piece for each solid, colored
 * per triangle the way a picture made by a computer paints it, with uneven color borders and a little shade. For each triangle it is known what
 * it truly belongs to.
 */
import type { Engine } from '../src/index';
import { connect, triangleArea } from '../src/topology';
import { neighboursOf } from '../src/regions';
import type { TriMesh, Vec3 } from '../src/types';

export type Rgb = readonly [number, number, number];
/** `f`: how deep inside a place lies, about, mm; less than 0 outside. `lo`, `hi`: nothing of it lies beyond. */
export interface Solid { f: (p: Vec3) => number; lo: Vec3; hi: Vec3 }
/** One thing of a figure. `paint`: other colors on it that belong to it, the first that fits counts. */
export interface Bit { name: string; solid: Solid; rgb: Rgb; paint?: readonly { rgb: Rgb; on: (p: Vec3) => boolean }[] }
export interface Made {
  mesh: TriMesh & { source: Int32Array };
  /** What the triangles can belong to, and for each of them which. */
  names: string[]; truth: Uint8Array;
  rgb: Uint8Array;
  /** 1 where the skin is seen; 0 inside another piece. */
  seen: Uint8Array;
}

const each = (f: (k: 0 | 1 | 2) => number): Vec3 => [f(0), f(1), f(2)];
/** Near enough to it to ask how deep: also just beyond its edge, where its own flat faces lie. */
const inside = ({ lo, hi }: Solid, p: Vec3): boolean => p[0] > lo[0] - 1 && p[1] > lo[1] - 1 && p[2] > lo[2] - 1 && p[0] < hi[0] + 1 && p[1] < hi[1] + 1 && p[2] < hi[2] + 1;

/** An egg, by its half widths. */
export function ball(c: Vec3, r: Vec3 | number): Solid {
  const q: Vec3 = typeof r === 'number' ? [r, r, r] : r, least = Math.min(...q);
  return { f: (p) => least * (1 - Math.hypot((p[0] - c[0]) / q[0], (p[1] - c[1]) / q[1], (p[2] - c[2]) / q[2])), lo: each((k) => c[k] - q[k]), hi: each((k) => c[k] + q[k]) };
}
/** A rod with round ends, `r` thick at `a` and `r2` at `b`. */
export function rod(a: Vec3, b: Vec3, r: number, r2 = r): Solid {
  const d = each((k) => b[k] - a[k]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  return {
    f: (p) => { const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l)); return r + t * (r2 - r) - Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1], p[2] - a[2] - t * d[2]); },
    lo: each((k) => Math.min(a[k] - r, b[k] - r2)), hi: each((k) => Math.max(a[k] + r, b[k] + r2)),
  };
}
/** Rods along these places, one thickness for each. */
export const along = (line: readonly Vec3[], r: readonly number[]): Solid => any(...line.slice(1).map((b, i) => rod(line[i]!, b, r[i]!, r[i + 1]!)));
/** A block by its half sizes, its edges as round as `round`. */
export function block(c: Vec3, half: Vec3, round = 1): Solid {
  return { f: (p) => { const q = each((k) => Math.abs(p[k] - c[k]) - half[k] + round); return round - Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) - Math.min(0, Math.max(...q)); }, lo: each((k) => c[k] - half[k]), hi: each((k) => c[k] + half[k]) };
}
/** Turned round an upright axis, through these corners (how far out, how high). `deep`: from front to back so many times as far. */
export function turned(line: readonly (readonly [number, number])[], [x, y] = [0, 0], deep = 1): Solid {
  const [low, high] = [line[0]![1], line.at(-1)![1]], r = Math.max(...line.map((q) => q[0]));
  return {
    f: (p) => {
      const z = Math.max(low, Math.min(high, p[2])), i = Math.max(0, Math.min(line.length - 2, line.findIndex((_, j) => j + 1 < line.length && z <= line[j + 1]![1]))), [a, b] = [line[i]!, line[i + 1]!], out = (b[0] - a[0]) / (b[1] - a[1] || 1);
      return Math.min((a[0] + (z - a[1]) * out - Math.hypot(p[0] - x, (p[1] - y) / deep)) / Math.hypot(1, out), p[2] - low, high - p[2]);
    },
    lo: [x - r, y - r * deep, low], hi: [x + r, y + r * deep, high],
  };
}
/** A ring round the axis `way` (0, 1, 2), `r` from its middle to the middle of its wall, `wall` half as thick as that. */
export function ring(c: Vec3, r: number, wall: number, way: 0 | 1 | 2 = 2): Solid {
  const [a, b] = [0, 1, 2].filter((k) => k !== way) as [0 | 1 | 2, 0 | 1 | 2];
  return { f: (p) => wall - Math.hypot(Math.hypot(p[a] - c[a], p[b] - c[b]) - r, p[way] - c[way]), lo: each((k) => c[k] - (k === way ? wall : r + wall)), hi: each((k) => c[k] + (k === way ? wall : r + wall)) };
}
/** A round plate or a wheel across the axis `way`, `half` as thick as that. */
export function disc(c: Vec3, r: number, half: number, way: 0 | 1 | 2 = 2): Solid {
  const [a, b] = [0, 1, 2].filter((k) => k !== way) as [0 | 1 | 2, 0 | 1 | 2];
  return { f: (p) => Math.min(r - Math.hypot(p[a] - c[a], p[b] - c[b]), half - Math.abs(p[way] - c[way])), lo: each((k) => c[k] - (k === way ? half : r)), hi: each((k) => c[k] + (k === way ? half : r)) };
}

export const any = (...list: Solid[]): Solid => ({ f: (p) => { let v = -3; for (const s of list) if (inside(s, p)) v = Math.max(v, s.f(p)); return v; }, lo: each((k) => Math.min(...list.map((s) => s.lo[k]))), hi: each((k) => Math.max(...list.map((s) => s.hi[k]))) });
export const without = (s: Solid, ...gone: Solid[]): Solid => ({ ...s, f: (p) => Math.min(s.f(p), ...gone.map((g) => (inside({ ...g, lo: each((k) => g.lo[k] - 2), hi: each((k) => g.hi[k] + 2) }, p) ? -g.f(p) : 9))) });
/** What of it lies where `f` is over 0. */
export const where = (s: Solid, f: Solid['f']): Solid => ({ ...s, f: (p) => Math.min(s.f(p), f(p)) });
/** Turned by so many degrees round the axis `way` through `c`, by the right hand. */
export function spun(s: Solid, way: 0 | 1 | 2, deg: number, c: Vec3): Solid {
  const a = ((way + 1) % 3) as 0 | 1 | 2, b = ((way + 2) % 3) as 0 | 1 | 2, [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const go = (p: Vec3, sign: number): Vec3 => { const q: Vec3 = [...p], u = p[a] - c[a], v = p[b] - c[b]; q[a] = c[a] + u * cos - sign * v * sin; q[b] = c[b] + sign * u * sin + v * cos; return q; };
  const corners = Array.from({ length: 8 }, (_, i) => go(each((k) => ((i >> k) & 1 ? s.hi[k] : s.lo[k])), 1));
  return { f: (p) => s.f(go(p, -1)), lo: each((k) => Math.min(...corners.map((q) => q[k]))), hi: each((k) => Math.max(...corners.map((q) => q[k]))) };
}
export const moved = (s: Solid, d: Vec3): Solid => ({ f: (p) => s.f(each((k) => p[k] - d[k])), lo: each((k) => s.lo[k] + d[k]), hi: each((k) => s.hi[k] + d[k]) });
/** The same on the other side, left for right. */
export const mirrored = (s: Solid): Solid => ({ f: (p) => s.f([-p[0], p[1], p[2]]), lo: [-s.hi[0], s.lo[1], s.lo[2]], hi: [-s.lo[0], s.hi[1], s.hi[2]] });

/** Even noise between -1 and 1 that changes over about `size` mm. */
export function noise(p: Vec3, size: number, seed: number): number {
  const q = p.map((v) => v / size), i = q.map(Math.floor), f = q.map((v, k) => { const t = v - i[k]!; return t * t * (3 - 2 * t); });
  const at = (a: number, b: number, c: number): number => { let h = (Math.imul(i[0]! + a, 374761393) ^ Math.imul(i[1]! + b, 668265263) ^ Math.imul(i[2]! + c, 2147483647) ^ Math.imul(seed + 1, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
  let sum = 0;
  for (let k = 0; k < 8; k++) sum += at(k & 1, (k >> 1) & 1, k >> 2) * (k & 1 ? f[0]! : 1 - f[0]!) * (k & 2 ? f[1]! : 1 - f[1]!) * (k & 4 ? f[2]! : 1 - f[2]!);
  return sum;
}

/** The skin of a shape as triangles much alike, standing on 0; places that touch in one point draw apart, and hollows shut in are gone. */
function skinOf(engine: Engine, f: (p: Vec3) => number, lo: Vec3, hi: Vec3, edgeMm: number): TriMesh {
  const box = { min: [lo[0] - 1.137, lo[1] - 1.208, Math.max(0, lo[2] - 1.093)] as Vec3, max: each((k) => hi[k] + 1) };
  // Flat faces get small triangles as well: a color on them has to end somewhere.
  const g = engine.Manifold.levelSet((p) => f(p as Vec3), box, edgeMm, 0, 0.002).simplify(0.01).refineToLength(1.6 * edgeMm).getMesh(), spots = Float32Array.from(g.vertProperties), at = new Map<string, number>(), twice = new Set<number>();
  for (let v = 0; v < spots.length / 3; v++) { const key = [0, 1, 2].map((k) => Math.round(spots[3 * v + k]! * 200)).join(); if (at.has(key)) { twice.add(v); twice.add(at.get(key)!); } else at.set(key, v); }
  const pull = new Map<number, number[]>();
  g.triVerts.forEach((v, i) => { if (!twice.has(v)) return; const q = pull.get(v) ?? [0, 0, 0, 0]; for (let j = 0; j < 3; j++) { const o = g.triVerts[i - (i % 3) + j]!; for (let k = 0; k < 3; k++) q[k]! += g.vertProperties[3 * o + k]!; q[3]!++; } pull.set(v, q); });
  for (const [v, q] of pull) for (let k = 0; k < 3; k++) spots[3 * v + k]! += 0.15 * (q[k]! / q[3]! - spots[3 * v + k]!);
  const raw = connect({ positions: spots, indices: Uint32Array.from(g.triVerts) }), all = raw.indices.length / 3, side = neighboursOf(raw.indices, raw.positions.length / 3), of = new Int32Array(all).fill(-1), size: number[] = [];
  for (let t = 0; t < all; t++) if (of[t]! < 0) { const list = [t]; of[t] = size.length; for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const o = side[3 * list[i]! + k]!; if (o >= 0 && of[o]! < 0) { of[o] = size.length; list.push(o); } } size.push(list.length); }
  const skin = size.indexOf(Math.max(...size));
  return connect({ positions: raw.positions, indices: raw.indices.filter((_, i) => of[Math.floor(i / 3)] === skin) });
}

/** `pieces`: each solid stays a closed piece of its own, also where it lies in another one. `raggedMm`: how far a color runs over its border. */
export function meshOfBits(engine: Engine, bits: readonly Bit[], { edgeMm = 1, pieces = false, raggedMm = 0.5 } = {}): Made {
  const names = [...new Set(bits.map((b) => b.name))], deepest = (p: Vec3): { bit: Bit; f: number } => {
    let f = -3, bit = bits[0]!;
    for (const b of bits) if (inside(b.solid, p)) { const v = b.solid.f(p); if (v > f) [f, bit] = [v, b]; }
    return { bit, f };
  };
  const lo = each((k) => Math.min(...bits.map((b) => b.solid.lo[k]))), hi = each((k) => Math.max(...bits.map((b) => b.solid.hi[k])));
  const list = pieces ? bits.map((b) => ({ own: b as Bit | null, mesh: skinOf(engine, b.solid.f, b.solid.lo, b.solid.hi, edgeMm) })) : [{ own: null, mesh: skinOf(engine, (p) => deepest(p).f, lo, hi, edgeMm) }];
  const n = list.reduce((s, l) => s + l.mesh.indices.length / 3, 0), positions = new Float32Array(list.reduce((s, l) => s + l.mesh.positions.length, 0)), indices = new Uint32Array(3 * n), truth = new Uint8Array(n), seen = new Uint8Array(n).fill(1), rgb = new Uint8Array(3 * n);
  let v = 0, t = 0;
  for (const { own, mesh: { positions: p, indices: x } } of list) {
    positions.set(p, v);
    for (let i = 0; i < x.length / 3; i++, t++) {
      const c = [0, 1, 2].map((j) => each((k) => p[3 * x[3 * i + j]! + k]!)) as [Vec3, Vec3, Vec3], mid = each((k) => (c[0][k] + c[1][k] + c[2][k]) / 3), way = each((k) => { const a = ((k + 1) % 3) as 0, b = ((k + 2) % 3) as 0; return (c[1][a] - c[0][a]) * (c[2][b] - c[0][b]) - (c[1][b] - c[0][b]) * (c[2][a] - c[0][a]); });
      for (let j = 0; j < 3; j++) indices[3 * t + j] = x[3 * i + j]! + v / 3;
      const bit = own ?? deepest(mid).bit, astray = each((k) => mid[k] + raggedMm * noise(mid, 2.2, 11 + k)), beyond = deepest(astray), painted = own ?? (beyond.f > -3 ? beyond.bit : bit);
      truth[t] = names.indexOf(bit.name);
      if (own && bits.some((b) => b !== own && inside(b.solid, mid) && b.solid.f(mid) > 0.05)) seen[t] = 0;
      const paint = painted.paint?.find((q) => q.on(astray))?.rgb ?? painted.rgb, light = 0.94 + (0.05 * way[2]) / (2 * triangleArea(p, x, i) || 1) + 0.03 * noise(mid, 9, 3);
      for (let k = 0; k < 3; k++) rgb[3 * t + k] = Math.max(0, Math.min(255, Math.round(paint[k]! * light)));
    }
    v += p.length;
  }
  return { mesh: { positions, indices, source: Int32Array.from({ length: n }, (_, i) => i) }, names, truth, rgb, seen };
}
