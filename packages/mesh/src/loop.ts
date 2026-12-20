/**
 * What a loop drawn on the screen goes around: the triangles of a part that are seen inside it, as from the eye. Hidden ones, behind the
 * part or turned away, are not chosen; so a loop around a place under an ear takes that place and not the back of the head.
 */
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): Vec3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

/**
 * `eye`: where the view is from, in the part's own place. `ways`: from the eye through each point of the loop, in order. Gives a 1 for each
 * triangle whose middle is seen inside the loop. The loop closes itself from its last point to its first.
 */
export function insideLoop(mesh: TriMesh, eye: Vec3, ways: readonly Vec3[], tree?: TriTree): Uint8Array {
  const { positions: p, indices: x } = mesh, n = x.length / 3, out = new Uint8Array(n);
  if (ways.length < 3) return out;
  // Seen on a screen across the middle of the loop: a point there for each way, and for the middle of each triangle.
  const c = unit(ways.reduce<number[]>((s, w) => { const u = unit(w); return [s[0]! + u[0], s[1]! + u[1], s[2]! + u[2]]; }, [0, 0, 0]));
  const side = Math.abs(c[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(c, side)), v = cross(c, u);
  const flat = (d: readonly number[]): [number, number] | null => {
    const along = dot(d, c);
    return along > 1e-9 ? [dot(d, u) / along, dot(d, v) / along] : null;
  };
  const loop = ways.map(flat).filter((q): q is [number, number] => !!q);
  if (loop.length < 3) return out;
  const inside = ([px, py]: [number, number]): boolean => {
    let yes = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [xi, yi] = loop[i]!, [xj, yj] = loop[j]!;
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) yes = !yes;
    }
    return yes;
  };
  const near = tree ?? new TriTree(p, x), held: number[] = [];
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!;
    const m: Vec3 = [(p[a]! + p[b]! + p[k]!) / 3, (p[a + 1]! + p[b + 1]! + p[k + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[k + 2]!) / 3];
    const d: Vec3 = [m[0] - eye[0], m[1] - eye[1], m[2] - eye[2]], q = flat(d);
    if (!q || !inside(q)) continue;
    // Turned towards the eye.
    const normal = cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[k]! - p[a]!, p[k + 1]! - p[a + 1]!, p[k + 2]! - p[a + 2]!]);
    if (dot(normal, d) >= 0) {
      held.push(t);
      continue;
    }
    // Nothing else in front of it.
    const far = Math.hypot(...d), way = unit(d), slack = 0.02 + 1e-4 * far;
    let hidden = false;
    near.ray(eye, way, (other, distance) => { if (other !== t && distance < far - slack) hidden = true; }, far);
    if (!hidden) out[t] = 1;
    else held.push(t);
  }
  // A pit of a rough place hides behind its own rim, or a side of it is turned away. Inside the loop and with two of the three triangles beside it chosen, it is part of the place.
  const edge = new Map<string, number[]>();
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, key = a < b ? `${a},${b}` : `${b},${a}`;
    (edge.get(key) ?? edge.set(key, []).get(key)!).push(t);
  }
  const next = (t: number): number[] => [0, 1, 2].flatMap((k) => { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; return edge.get(a < b ? `${a},${b}` : `${b},${a}`)!.filter((o) => o !== t); });
  for (let round = 0, more = true; more && round < 8; round++) {
    more = false;
    for (const t of held) {
      if (out[t] || next(t).filter((o) => out[o]).length < 2) continue;
      out[t] = 1;
      more = true;
    }
  }
  return out;
}
