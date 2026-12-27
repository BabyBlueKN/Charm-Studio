import type { Engine, TriMesh, Vec3 } from '../src';
import { connect, neighboursOf, TriTree } from '../src';

/** The same numbers for the same seed. */
export const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/**
 * A bar on a plate, held at one end, of random size, place and fineness, some with a pit from below or above that ends under the contact and
 * some with a post beside the bar. `thinMm`: the least material straight under or over the contact, `besideMm`: how near the post is, both from the sizes alone.
 * `open`: a slanted pit breaks out beside the bar and ends right there, so what is under it is the point of a wedge, not a wall; its `thinMm` says nothing.
 */
export function gapCase({ Manifold: { cube } }: Engine, seed: number) {
  const next = random(seed), between = (a: number, b: number) => a + (b - a) * next(), pick = <T>(...list: T[]) => list[Math.floor(next() * list.length)]!;
  const long = between(8, 14), wide = between(1.2, 5), high = next() < 0.1 ? between(0.4, 1.1) : between(1.2, 4), plate = next() < 0.1 ? between(0.4, 1.1) : between(1.2, 4), kind = pick('plain', 'pit', 'pit', 'pit', 'post');
  let body = cube([long + between(2, 8), wide + between(2, 8), plate], true).translate([0, 0, -plate / 2]).add(cube([long, wide, high], true).translate([0, 0, high / 2]));
  let thinMm = Math.min(plate, high), besideMm = Infinity, open = false, pit: object | undefined;
  if (kind === 'pit') {
    // The tip of the pit is a corner, an edge or a flat end; it lies anywhere under the contact, up to its very edge, well beyond the joint.
    const size = pick(0.05, 0.1, 0.4, 1), turn = pick(0, 0, between(5, 45)), under = next() < 0.6, left = between(0.05, 1.2), from = under ? plate : high;
    const drill = cube([size, size, 20], true).translate([0, 0, -10]).rotate([turn, 0, 0]), reach = drill.boundingBox().max[2];
    const x = between(-long / 2 + 4, long / 2 - size), y = between(-wide / 2, wide / 2) * Math.max(0, 1 - size / wide) * 0.98;
    if (left < from - 0.05) {
      const tip = drill.trimByPlane([0, 0, 1], -Math.max(3, from)).translate([x, y, -left - reach]);
      body = body.subtract(under ? tip : tip.mirror([0, 0, 1]));
      thinMm = Math.min(thinMm, left);
      open = turn > 0 && !under && wide / 2 - (y + size / 2 * Math.cos(turn * Math.PI / 180)) < 0.1;
      pit = { size, turn, under, x, y };
    }
  }
  if (kind === 'post') {
    besideMm = between(0.05, 1);
    const size = pick(0.05, 0.3, 1), x = between(-long / 2 + 4, long / 2 - size), y = wide / 2 + besideMm + size / 2;
    body = body.add(cube([size, size, high + 1], true).translate([x, y, (high + 1) / 2 - 0.5]));
    const plateEnd = cube([size + 1, besideMm + size + 1, plate], true).translate([x, wide / 2 + (besideMm + size) / 2, -plate / 2]);
    body = body.add(plateEnd);
  }
  const fine = pick(0, 0.3, 0.6), angle = pick(0, between(0, 360)), solid = (fine ? body.refineToLength(fine) : body), raw = solid.getMesh();
  const mesh = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts }), p = mesh.positions, x = mesh.indices, eps = 1e-4;
  const all = (t: number, ok: (q: Vec3) => boolean, how: 'every' | 'some' = 'every') => [0, 1, 2][how](k => ok(Array.from(p.slice(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)) as Vec3));
  const inBar = ([a, b]: Vec3) => Math.abs(a) <= long / 2 + eps && Math.abs(b) <= wide / 2 + eps;
  const chosen = Uint8Array.from(mesh.source, (_, t) => Number(all(t, q => inBar(q) && q[2] > -eps) && all(t, q => q[2] > eps, 'some')));
  // A tip that ends above z = 0 belongs to the bar, one that ends below it to the plate.
  const stays = chosen.map((yes, t) => Number(yes && all(t, q => q[0] < -long / 2 + eps)));
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  for (let i = 0; i < p.length; i += 3) { const [a, b] = [p[i]!, p[i + 1]!]; p[i] = c * a - s * b; p[i + 1] = s * a + c * b; }
  return { mesh, chosen, stays, thinMm, besideMm, open, told: { seed, kind, long, wide, high, plate, fine, thinMm, besideMm, pit } };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const corner = (m: TriMesh, t: number, k: number) => Array.from(m.positions.slice(3 * m.indices[3 * t + k]!, 3 * m.indices[3 * t + k]! + 3)) as Vec3;

/** The slow, plain way to look at a finished model: every pair of triangles, and many places of the thing. Says what is wrong, or nothing. */
export function plainFault(mesh: TriMesh, side: Uint8Array, gapMm: number, jointMm: number): string | undefined {
  const n = side.length, tri = Array.from({ length: n }, (_, t) => [0, 1, 2].map(k => corner(mesh, t, k)) as [Vec3, Vec3, Vec3]);
  const lo = tri.map(q => [0, 1, 2].map(k => Math.min(...q.map(v => v[k]!)))), hi = tri.map(q => [0, 1, 2].map(k => Math.max(...q.map(v => v[k]!))));
  const order = Array.from(tri.keys()).sort((t, u) => lo[t]![0]! - lo[u]![0]!), pairs: [number, number][] = [];
  order.forEach((t, i) => { for (let j = i + 1; j < n && lo[order[j]!]![0]! <= hi[t]![0]!; j++) { const u = order[j]!; if (lo[t]![1]! <= hi[u]![1]! && lo[u]![1]! <= hi[t]![1]! && lo[t]![2]! <= hi[u]![2]! && lo[u]![2]! <= hi[t]![2]!) pairs.push([t, u], [u, t]); } });
  // Joined where a triangle of the thing has one of the body beside it.
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), ends = Array.from(near.keys()).filter(i => side[Math.floor(i / 3)] && !side[near[i]!]).flatMap(i => [mesh.indices[i]!, mesh.indices[i % 3 === 2 ? i - 2 : i + 1]!]);
  const joint = new TriTree(mesh.positions, Uint32Array.from(ends.flatMap((v, i) => i % 2 ? [v, v] : [v]))), body = new TriTree(mesh.positions, mesh.indices.filter((_, i) => !side[Math.floor(i / 3)]));
  for (const [t, u] of pairs) {
    if ([0, 1, 2].some(k => [0, 1, 2].some(l => mesh.indices[3 * t + k] === mesh.indices[3 * u + l]))) continue;
    const [a, b, c] = tri[u]!, m = cross(sub(b, a), sub(c, a)), size = Math.hypot(...m);
    for (let k = 0; k < 3; k++) {
      const p = tri[t]![k]!, q = tri[t]![(k + 1) % 3]!, f = dot(sub(p, a), m) / size, g = dot(sub(q, a), m) / size;
      if (!(f > 1e-4 && g < -1e-4 || f < -1e-4 && g > 1e-4)) continue;
      const w = [0, 1, 2].map(i => p[i]! + (q[i]! - p[i]!) * f / (f - g)) as Vec3;
      // Its border counts too. On the joint itself corners of one lie on sides of the other.
      if (joint.nearest(...w) > 1e-3 && [[a, b], [b, c], [c, a]].every(([v, z]) => dot(cross(sub(z!, v!), sub(w, v!)), m) / size >= 0)) return `triangles ${t} and ${u} cross at ${w}`;
    }
  }
  for (let t = 0; t < n; t++) if (side[t]) {
    const [a, b, c] = tri[t]!, steps = Math.min(40, Math.ceil(Math.max(...[sub(a, b), sub(b, c), sub(c, a)].map(v => Math.hypot(...v))) / 0.1));
    for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
      const q = [0, 1, 2].map(k => a[k]! + (b[k]! - a[k]!) * i / steps + (c[k]! - a[k]!) * j / steps) as Vec3;
      if (joint.nearest(...q) > jointMm + 1e-3 && body.nearest(...q, gapMm) < gapMm - 1e-3) return `air of ${body.nearest(...q)} at ${q}`;
    }
  }
  const corners = new Map<number, number[]>();
  mesh.indices.forEach((v, i) => corners.set(v, [...corners.get(v) ?? [], Math.floor(i / 3)]));
  for (const [v, list] of corners) {
    const fan = new Set([list[0]!]);
    for (const t of fan) for (let k = 0; k < 3; k++) if (list.includes(near[3 * t + k]!)) fan.add(near[3 * t + k]!);
    if (fan.size < list.length) return `point ${v} has two fans`;
  }
}
