/** A made-up figure for the tool Pose: a skirt, a chest, a neck and a round head, two arms that hang down with a hand beside the skirt, two legs with feet. 100 mm tall, z up. Nobody's model. */
import type { Engine, TriMesh, Vec3 } from '../src/index';

export interface PoseFigure extends TriMesh { colours: Vec3[] }
/** Places to click, by name: where a movement starts and what should move. */
export const PLACES = { shoulder: [16.5, -4.2, 58], hand: [25, -4.2, 33.5], elbow: [20.8, -3.7, 46], hip: [8, -5.4, 20], foot: [8, -10.5, 4], knee: [8, -5.4, 14], neck: [0, -4.6, 67], crown: [0, 0, 100], nose: [0, -17.2, 83], otherHand: [-25, -4.2, 33.5], hands: [-6, -26, 33.5], forearm: [12, -15, 33.5] } as const satisfies Record<string, Vec3>;

/** `stuck`: the right hand is grown together with the skirt, or the two `hands` with each other in front of it. `edgeMm`: how fine it is. */
export function poseFigure(engine: Engine, edgeMm = 1.2, stuck: boolean | 'hands' = false): PoseFigure {
  const M = engine.Manifold, ball = (at: Vec3, r: number) => M.sphere(r, 64).translate(at), bar = (a: Vec3, b: Vec3, r: number, e = r) => M.hull([ball(a, r), ball(b, e)]);
  let all = M.cylinder(26, 18, 8, 96).translate([0, 0, 20]).add(M.sphere(1, 96).scale([12, 8, 13]).translate([0, 0, 52])).add(M.cylinder(12, 4.6, 4.6, 64).translate([0, 0, 61]));
  all = all.add(ball([0, 0, 84], 16)).add(M.cylinder(3, 2.4, 0.4, 32).rotate([90, 0, 0]).translate([0, -15, 83])).add(M.sphere(1, 64).scale([17, 14, 17]).translate([0, 6, 85.5]));
  for (const s of [-1, 1]) {
    all = all.add(bar([s * 11, 0, 60], [s * 21, 0, 46], 3.8, 3.6)).add(bar([s * 21, 0, 46], [s * 25, 0, 36], 3.6, 3.2)).add(ball([s * 25, 0, 33.5], 4.2));
    all = all.add(M.cylinder(24, 5.4, 5.4, 48).translate([s * 8, 0, 2])).add(M.sphere(1, 64).scale([5.8, 10, 5]).translate([s * 8, -3, 3])).add(M.sphere(1, 48).scale([1.6, 1.2, 2.4]).translate([s * 5.5, -14.8, 87]));
  }
  if (stuck === 'hands') all = all.add(bar([25, 0, 33.5], [0, -24, 33.5], 2.6)).add(bar([-25, 0, 33.5], [0, -24, 33.5], 2.6)).add(ball([0, -24, 33.5], 6));
  else if (stuck) all = all.add(bar([24, 0, 33], [12, 0, 33], 2.6));
  const g = all.trimByPlane([0, 0, 1], 0).simplify(0.05).refineToLength(edgeMm).getMesh(), p = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts), colours: Vec3[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!], skirt = z > 19.9 && z < 46.2 && Math.hypot(x, y) < 18.3 - (10 * (z - 20)) / 26, arm = !skirt && Math.abs(x) > 12.4 && z > 28 && z < 64;
    let c: Vec3 = [0.95, 0.78, 0.66];
    if (skirt && (z > 20.1 || Math.hypot(x, y) > 6.5)) c = [0.86, 0.32, 0.42];
    else if (!arm && z >= 46.2 && z < 62) c = [0.32, 0.55, 0.85];
    else if (arm && z > 50) c = [0.32, 0.55, 0.85];
    else if (z < 7) c = [0.35, 0.3, 0.5];
    else if (Math.hypot(x, y, z - 84) > 16.02 && y > -10 && z > 68.5) c = [0.45, 0.27, 0.15];
    else if (y < -11 && Math.hypot((x - Math.sign(x) * 5.5) / 1.6, (z - 87) / 2.4) < 1.05) c = [0.1, 0.1, 0.12];
    colours.push(c);
  }
  return { positions: p, indices, colours };
}
/** The triangle nearest to a place, as a click gives it. */
export function clicked({ positions: p, indices: x }: TriMesh, at: Vec3): { triangle: number; at: Vec3 } {
  let best = 0, far = Infinity, on: Vec3 = at;
  for (let t = 0; t < x.length / 3; t++) {
    const m = [0, 1, 2].map((d) => (p[3 * x[3 * t]! + d]! + p[3 * x[3 * t + 1]! + d]! + p[3 * x[3 * t + 2]! + d]!) / 3) as Vec3, l = Math.hypot(m[0] - at[0], m[1] - at[1], m[2] - at[2]);
    if (l < far) { far = l; best = t; on = m; }
  }
  return { triangle: best, at: on };
}
