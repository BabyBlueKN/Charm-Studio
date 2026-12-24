/** Made-up models whose surface passes through itself (CX-62), closed and with their numbers known. */
import type { TriMesh, Vec3 } from '../src/index';
import { sphere } from './shapes';

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A closed tube along a way, `thick(s)` in radius at the share `s` of it, with a cap at both ends. */
export function tube(way: readonly Vec3[], thick: (s: number) => number, sides = 24): TriMesh {
  const positions: number[] = [], indices: number[] = [], n = way.length;
  let u: Vec3 = [0, 0, 0], last: Vec3 = [0, 0, 1];
  way.forEach((c, i) => {
    const t = unit(sub(way[Math.min(n - 1, i + 1)]!, way[Math.max(0, i - 1)]!));
    if (!i) u = unit(cross(t, Math.abs(t[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    const d = dot(u, t), side = unit([u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]]), v = cross(t, side), r = thick(i / (n - 1));
    u = side;
    last = t;
    for (let j = 0; j < sides; j++) { const a = (2 * Math.PI * (j + 0.31)) / sides; positions.push(...([0, 1, 2].map((k) => c[k]! + r * (Math.cos(a) * side[k]! + Math.sin(a) * v[k]!)) as Vec3)); }
  });
  void last;
  const at = (i: number, j: number): number => i * sides + (j % sides), ends = [positions.length / 3, positions.length / 3 + 1] as const;
  positions.push(...way[0]!, ...way[n - 1]!);
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < sides; j++) indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
  for (let j = 0; j < sides; j++) indices.push(ends[0], at(0, j + 1), at(0, j), ends[1], at(n - 1, j), at(n - 1, j + 1));
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** One body: a leg that goes up, over, and comes back as a finger straight through itself. */
export function fingerThroughLeg(finger = 2, sides = 32, steps = 160): TriMesh {
  const way: Vec3[] = [], parts: [number, (s: number) => Vec3][] = [
    [30, (s) => [0, 0, 30 * s]],
    [9 * Math.PI * 1.5, (s) => { const a = Math.PI * 1.5 * s; return [9 - 9 * Math.cos(a), 0, 30 + 9 * Math.sin(a)]; }],
    [22, (s) => [9 - 22 * s, 0, 21]],
  ], all = parts.reduce((l, [m]) => l + m, 0);
  parts.forEach(([mm, at], i) => { const n = Math.max(2, Math.round((steps * mm) / all)); for (let k = i ? 1 : 0; k <= n; k++) way.push(at(k / n)); });
  return tube(way, (s) => (s < 0.4 ? 6 : s > 0.65 ? finger : finger + (6 - finger) * (0.5 + 0.5 * Math.cos((Math.PI * (s - 0.4)) / 0.25))), sides);
}

/** A thin sheet, bent over so that its end goes through its beginning. */
export function foldedSheet(wall = 1.2, wide = 24, n = 90, m = 24): TriMesh {
  // The line of its middle, in the plane: a loop that crosses itself once.
  const line = Array.from({ length: n + 1 }, (_, i): [number, number] => { const s = (2.6 * i) / n - 1.3; return [16 * (s * s * s - s) * 1.2, 14 * (1 - s * s)]; });
  const edge = (i: number, side: number): [number, number] => { const a = line[Math.max(0, i - 1)]!, b = line[Math.min(n, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [line[i]![0] - (side * wall * (b[1] - a[1])) / (2 * l), line[i]![1] + (side * wall * (b[0] - a[0])) / (2 * l)]; };
  const positions: number[] = [], indices: number[] = [], at = (i: number, j: number, s: number): number => 2 * (i * (m + 1) + j) + s;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) for (const s of [0, 1]) { const [x, z] = edge(i, s ? 1 : -1); positions.push(x, (wide * j) / m - wide / 2, z); }
  const quad = (a: number, b: number, c: number, d: number): void => void indices.push(a, b, c, a, c, d);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { quad(at(i, j, 1), at(i + 1, j, 1), at(i + 1, j + 1, 1), at(i, j + 1, 1)); quad(at(i, j, 0), at(i, j + 1, 0), at(i + 1, j + 1, 0), at(i + 1, j, 0)); }
  for (let i = 0; i < n; i++) { quad(at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, 1), at(i, 0, 1)); quad(at(i, m, 0), at(i, m, 1), at(i + 1, m, 1), at(i + 1, m, 0)); }
  for (let j = 0; j < m; j++) { quad(at(0, j, 0), at(0, j, 1), at(0, j + 1, 1), at(0, j + 1, 0)); quad(at(n, j, 0), at(n, j + 1, 0), at(n, j + 1, 1), at(n, j, 1)); }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** A ball whose skin curls over itself near the top, inward (`way` 1) or outward (-1): a wave that breaks. */
export function curled(way: 1 | -1, strength = 1.7, r = 20, n = 90): TriMesh {
  const b = sphere(r, n), p = Float32Array.from(b.positions), k = 1.1;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!;
    if (p[i + 2]! < 0) continue;
    const w = strength * Math.exp(-(x * x) / 5 - (y * y) / 18);
    p[i] = x - (w * Math.sin(k * x)) / k;
    p[i + 2] = p[i + 2]! + (way * w * Math.cos(k * x)) / k;
  }
  return { positions: p, indices: b.indices };
}

/** A thin flat ear with a dent in its front that is deeper than the ear is thick. */
export function dentedEar(deep = 3): TriMesh {
  const b = sphere(15, 60), p = Float32Array.from(b.positions);
  for (let i = 0; i < p.length; i += 3) {
    const front = p[i + 2]! > 0;
    p[i + 2] = p[i + 2]! / 10;
    if (front) p[i + 2]! -= deep * Math.exp(-(p[i]! ** 2 + p[i + 1]! ** 2) / 12);
  }
  return { positions: p, indices: b.indices };
}

/** Numbers that are the same each time. */
export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A lumpy ball. */
export function lump(roll: () => number, r: number, c: Vec3, n: number): TriMesh {
  const b = sphere(r, n), p = Float32Array.from(b.positions), waves = Array.from({ length: 4 }, () => [unit([roll() - 0.5, roll() - 0.5, roll() - 0.5]), 1 + 4 * roll(), 6 * roll(), 0.09 * roll()] as const);
  for (let i = 0; i < p.length; i += 3) {
    const d = unit([p[i]!, p[i + 1]!, p[i + 2]!]), f = waves.reduce((s, [w, k, a, h]) => s + h * Math.sin(k * 3 * dot(w, d) + a), 1);
    for (let k = 0; k < 3; k++) p[i + k] = c[k]! + p[i + k]! * f;
  }
  return { positions: p, indices: b.indices };
}
/** A tube that wanders about and mostly runs into itself. */
export function wander(roll: () => number, thick: number, steps: number, sides: number): TriMesh {
  const way: Vec3[] = [[0, 0, 0]], turn: Vec3 = [roll() - 0.5, roll() - 0.5, roll() - 0.5];
  let d = unit([roll() - 0.5, roll() - 0.5, roll() - 0.5]);
  const step = thick * 0.35;
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < 3; k++) turn[k]! += 0.25 * (roll() - 0.5) - 0.02 * turn[k]!;
    const l = Math.max(1, Math.hypot(...turn) / 1), c = cross(turn.map((v) => v / l) as Vec3, d), at = way.at(-1)!;
    // Never tighter than its own thickness, so that it only runs into itself, and kept near the middle.
    d = unit([0, 1, 2].map((k) => d[k]! + 0.24 * c[k]! - 0.0012 * at[k]!) as Vec3);
    way.push([0, 1, 2].map((k) => at[k]! + step * d[k]!) as Vec3);
  }
  return tube(way, (s) => thick * (0.75 + 0.25 * Math.sin(9 * s)), sides);
}

/** One of many models that mostly run into themselves: lumps, wandering tubes, hollow balls, curls, and all of them in one file. */
export function anyModel(seed: number): TriMesh {
  const roll = dice(seed), kind = seed % 5, near = (r: number): Vec3 => [(roll() - 0.5) * 2 * r, (roll() - 0.5) * 2 * r, (roll() - 0.5) * 2 * r], some = (n: number, make: () => TriMesh): TriMesh => together(...Array.from({ length: n }, make));
  if (kind === 0) return some(2 + Math.floor(3 * roll()), () => lump(roll, 6 + 8 * roll(), near(9), 14 + Math.floor(22 * roll())));
  if (kind === 1) return wander(roll, 2.5 + 2 * roll(), 120 + Math.floor(120 * roll()), 10 + Math.floor(16 * roll()));
  if (kind === 2) return together(wander(roll, 2 + roll(), 90, 14), lump(roll, 8, near(4), 24));
  if (kind === 3) { const c = near(3), r = 12 + 4 * roll(), hollow = sphere(r - 2.5, 26, c), x = hollow.indices.slice(); for (let i = 0; i < x.length; i += 3) [x[i + 1], x[i + 2]] = [x[i + 2]!, x[i + 1]!]; return together(sphere(r, 30, c), { positions: hollow.positions, indices: x }, ...Array.from({ length: 1 + Math.floor(2 * roll()) }, () => lump(roll, 3 + 3 * roll(), near(14), 18))); }
  return together(curled(roll() < 0.5 ? 1 : -1, 1.3 + 0.7 * roll(), 14 + 8 * roll(), 60), lump(roll, 5, [12 + 4 * roll(), 6 * roll(), 5 * roll()], 20));
}
function together(...list: TriMesh[]): TriMesh {
  const positions = new Float32Array(list.reduce((n, m) => n + m.positions.length, 0)), indices = new Uint32Array(list.reduce((n, m) => n + m.indices.length, 0));
  let v = 0, i = 0;
  for (const m of list) { positions.set(m.positions, v); indices.set(m.indices.map((w) => w + v / 3), i); v += m.positions.length; i += m.indices.length; }
  return { positions, indices };
}
