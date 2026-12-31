/** A made-up pair of arms whose hands lie on each other and have grown together, 60 mm wide, z up, the front towards -y. Nobody's model. */
import type { Manifold } from 'manifold-3d';
import type { Engine, TriMesh, Vec3 } from '../src/index';

export interface Clasped extends TriMesh {
  /** Each hand with its forearm as it was before they grew together: the one on top, which is the figure's right one, and the other. */
  alone: [TriMesh, TriMesh];
  /** The middle of each wrist, and the way up its arm. */
  wrists: { centre: Vec3; up: Vec3 }[];
}
export const CLICKS: Record<'back' | 'finger' | 'under' | 'edge', Vec3> = { back: [-1.5, -20, 26], finger: [4, -20, 21], under: [-5, -13, 21], edge: [-4, -17, 24] };

const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };

/** `gloves`: no body, so that the two are held together by the hands alone. `edgeMm`: about how long the sides of its triangles are. */
export function claspedFigure(engine: Engine, gloves = false, edgeMm = 0.6): Clasped {
  const M = engine.Manifold, ball = (at: Vec3, r: number) => M.sphere(r, 40).translate(at), bar = (a: Vec3, b: Vec3, r: number, e = r) => M.hull([ball(a, r), ball(b, e)]);
  // One hand that hangs down from its wrist at the origin, its back to the front.
  let hand = M.sphere(1, 64).scale([3.4, 1.3, 4]).translate([0, 0, -4]).add(bar([0, 0, 0.4], [0, 0, 16], 1.9, 3));
  [-2.4, -0.8, 0.8, 2.4].forEach((x, i) => { const long = [3, 4, 3.8, 2.8][i]!; hand = hand.add(M.hull([ball([x, 0, -5.5], 0.95), ball([x * 1.05, 0.3, -7 - long * 0.5], 0.95), ball([x * 1.05, 1, -7 - long], 0.85)])); });
  hand = hand.add(M.hull([ball([2.4, 0.2, -2.4], 1), ball([4, 0.6, -4.6], 0.95), ball([4.3, 1, -6.4], 0.85)]));
  const lean = 38, r = (lean * Math.PI) / 180, on: Vec3 = [-3.6, -17.5, 29], under: Vec3 = [3.6, -14.9, 28];
  // The figure's right hand lies on its left one.
  const right = hand.rotate([-18, 0, 0]).rotate([0, -lean, 0]).translate(on), left = hand.mirror([1, 0, 0]).rotate([-18, 0, 0]).rotate([0, lean, 0]).translate(under);
  const upOf = (s: number): Vec3 => { const t = (18 * Math.PI) / 180, y = Math.sin(t), z = Math.cos(t); return [s * z * Math.sin(r), y, z * Math.cos(r)]; };
  let all = right.add(left);
  if (!gloves) for (const [s, w] of [[-1, on], [1, under]] as const) { const u = upOf(s), elbow = w.map((v, d) => v + 15.5 * u[d]!) as Vec3; all = all.add(bar(elbow, [s * 14, 0, 56], 3, 3.6)).add(bar([s * 14, 0, 56], [0, 0, 56], 3.6, 6)); }
  if (!gloves) all = all.add(M.sphere(1, 64).scale([11, 7, 14]).translate([0, 2, 50]));
  const out = meshOf(all.simplify(0.02).refineToLength(edgeMm));
  return { ...out, alone: [meshOf(right), meshOf(left)], wrists: [{ centre: on, up: upOf(-1) }, { centre: under, up: upOf(1) }] };
}
