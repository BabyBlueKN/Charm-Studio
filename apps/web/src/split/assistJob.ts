/** What AI assist has to know of a plan, as the model's worker finds it: which part is where in a picture, and how much of each edge runs across plain skin. */
import { ownersOf, triangleArea, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { treeFor } from './planFixJob';
import { maskOf, near } from './planShape';

type Mesh = TriMesh & { source: Int32Array };
/** Which part each triangle is in, as it comes off: -1 the body. */
const owners = (mesh: Mesh, objects: readonly string[]): Int32Array => ownersOf(objects.map((o) => (o ? maskOf(mesh, o) : null)), mesh.source.length);

/** For each ray the triangle it meets and its part (-1: the body); null for nothing, or the face of a cut. */
export function assistSeen(mesh: Mesh, objects: readonly string[], rays: readonly { from: Vec3; way: Vec3 }[]): ({ triangle: number; part: number } | null)[] {
  const owner = owners(mesh, objects), tree = treeFor(mesh);
  return rays.map(({ from, way }) => { let t = -1, far = Infinity; tree.ray(from, way, (k, d) => { if (d > 0 && d < far) { far = d; t = k; } }); return t < 0 || mesh.source[t] === -1 ? null : { triangle: t, part: owner[t]! }; });
}

/** The mean of the color that most of the body has. `paint`: the color of each triangle by number, `rgbOf` as it is. */
export function assistBody(mesh: Mesh, objects: readonly string[], paint: Uint8Array | null, rgbOf: (t: number) => readonly [number, number, number] | null): number[] | null {
  const owner = owners(mesh, objects), sums = new Map<number, number[]>();
  for (let t = 0; t < owner.length; t++) {
    const c = owner[t]! < 0 && paint && paint[t] !== 255 ? rgbOf(t) : null;
    if (!c) continue;
    const s = sums.get(paint![t]!) ?? [0, 0, 0, 0], a = triangleArea(mesh.positions, mesh.indices, t);
    sums.set(paint![t]!, [s[0]! + a * c[0], s[1]! + a * c[1], s[2]! + a * c[2], s[3]! + a]);
  }
  const most = [...sums.values()].reduce<number[] | null>((a, b) => (a && a[3]! >= b[3]! ? a : b), null);
  return most && most[3]! > 0 ? most.slice(0, 3).map((v) => Math.round(v / most[3]!)) : null;
}

/**
 * For each part, and last for all of them, how many mm of its edge have one color on both sides and no fold. Each stretch counts once in the sum. The
 * skin is looked at over `aroundMm`, not from one triangle to the next: on a fine model a groove turns by little from each to the one beside it.
 */
export function assistSeams(mesh: Mesh, objects: readonly string[], paint: Uint8Array | null, { aroundMm, bendDeg }: { aroundMm: number; bendDeg: number }): number[] {
  const owner = owners(mesh, objects), beside = near(mesh), { positions: p, indices: x } = mesh, out = new Array<number>(objects.length + 1).fill(0), least = Math.cos((bendDeg * Math.PI) / 180);
  const at = (t: number, k: number): Vec3 => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; };
  /** The way the skin of one side looks near there, by its area. */
  const looks = (t: number, mid: Vec3): Vec3 => {
    const seen = new Set([t]), queue = [t], sum: Vec3 = [0, 0, 0];
    for (const c of queue) {
      const a = at(c, 0), b = at(c, 1), d = at(c, 2), u = b.map((v, i) => v - a[i]!), w = d.map((v, i) => v - a[i]!);
      sum[0] += u[1]! * w[2]! - u[2]! * w[1]!; sum[1] += u[2]! * w[0]! - u[0]! * w[2]!; sum[2] += u[0]! * w[1]! - u[1]! * w[0]!;
      for (let k = 0; k < 3; k++) {
        const o = beside[3 * c + k]!;
        if (o < 0 || seen.has(o) || owner[o] !== owner[t]) continue;
        seen.add(o);
        if (Math.hypot(...[0, 1, 2].map((i) => (at(o, 0)[i]! + at(o, 1)[i]! + at(o, 2)[i]!) / 3 - mid[i]!)) <= aroundMm) queue.push(o);
      }
    }
    const l = Math.hypot(...sum) || 1;
    return [sum[0] / l, sum[1] / l, sum[2] / l];
  };
  for (let t = 0; t < owner.length; t++) {
    for (let k = 0; k < 3; k++) {
      const o = beside[3 * t + k]!;
      if (o <= t || owner[o] === owner[t] || (paint && paint[o] !== paint[t])) continue;
      const a = at(t, k), b = at(t, (k + 1) % 3), mid = a.map((v, i) => (v + b[i]!) / 2) as Vec3, n = looks(t, mid), m = looks(o, mid);
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < least) continue;
      const mm = Math.hypot(...a.map((v, i) => v - b[i]!));
      for (const part of [owner[t]!, owner[o]!]) if (part >= 0) out[part]! += mm;
      out[objects.length]! += mm;
    }
  }
  return out;
}
