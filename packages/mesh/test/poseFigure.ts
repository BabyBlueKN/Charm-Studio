/** A made-up figure for the tool Pose: a skirt, a chest, a neck and a round head, two arms that hang down with a hand beside the skirt, two legs with feet. 100 mm tall, z up. Nobody's model. */
import type { Engine, TriMesh, Vec3 } from '../src/index';

export interface PoseFigure extends TriMesh { colours: Vec3[] }
/** Places to click, by name: where a movement starts and what should move. */
export const PLACES: Record<'trouserHip' | 'trouserKnee' | 'trouserFoot' | 'chest' | 'skirt' | 'shoulder' | 'hand' | 'elbow' | 'hip' | 'foot' | 'knee' | 'neck' | 'crown' | 'nose' | 'otherHand' | 'hands' | 'forearm', Vec3> = { trouserHip: [6.6, -5.4, 26], trouserKnee: [6.6, -5.4, 13], trouserFoot: [6.6, -10.5, 4], chest: [9, -4, 58], skirt: [8, -15, 28],  shoulder: [16.5, -4.2, 58], hand: [25, -4.2, 33.5], elbow: [20.8, -3.7, 46], hip: [8, -5.4, 20], foot: [8, -10.5, 4], knee: [8, -5.4, 14], neck: [0, -4.6, 67], crown: [0, 0, 100], nose: [0, -17.2, 83], otherHand: [-25, -4.2, 33.5], hands: [-6, -26, 33.5], forearm: [12, -15, 33.5] } as const satisfies Record<string, Vec3>;

/** `stuck`: the right hand is grown together with the skirt, or the two `hands` with each other in front of it. `trousers`: no skirt, so that its hips show. `edgeMm`: how fine it is. */
export function poseFigure(engine: Engine, edgeMm = 1.2, stuck: boolean | 'hands' | 'trousers' = false): PoseFigure {
  const M = engine.Manifold, ball = (at: Vec3, r: number) => M.sphere(r, 64).translate(at), bar = (a: Vec3, b: Vec3, r: number, e = r) => M.hull([ball(a, r), ball(b, e)]);
  const bare = stuck === 'trousers', leg = bare ? 6.6 : 8;
  let all = (bare ? M.sphere(1, 96).scale([12.5, 8.5, 9]).translate([0, 0, 38]) : M.cylinder(26, 18, 8, 96).translate([0, 0, 20])).add(M.sphere(1, 96).scale([12, 8, 13]).translate([0, 0, 52])).add(M.cylinder(12, 4.6, 4.6, 64).translate([0, 0, 61]));
  all = all.add(ball([0, 0, 84], 16)).add(M.cylinder(3, 2.4, 0.4, 32).rotate([90, 0, 0]).translate([0, -15, 83])).add(M.sphere(1, 64).scale([17, 14, 17]).translate([0, 6, 85.5]));
  for (const s of [-1, 1]) {
    all = all.add(bar([s * 11, 0, 60], [s * 21, 0, 46], 3.8, 3.6)).add(bar([s * 21, 0, 46], [s * 25, 0, 36], 3.6, 3.2)).add(ball([s * 25, 0, 33.5], 4.2));
    all = all.add(M.cylinder(bare ? 36 : 24, 5.4, 5.4, 48).translate([s * leg, 0, 2])).add(M.sphere(1, 64).scale([5.8, 10, 5]).translate([s * leg, -3, 3])).add(M.sphere(1, 48).scale([1.6, 1.2, 2.4]).translate([s * 5.5, -14.8, 87]));
  }
  if (stuck === 'hands') all = all.add(bar([25, 0, 33.5], [0, -24, 33.5], 2.6)).add(bar([-25, 0, 33.5], [0, -24, 33.5], 2.6)).add(ball([0, -24, 33.5], 6));
  else if (stuck === true) all = all.add(bar([24, 0, 33], [12, 0, 33], 2.6));
  const g = all.trimByPlane([0, 0, 1], 0).simplify(0.05).refineToLength(edgeMm).getMesh(), p = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts), colours: Vec3[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!], skirt = !bare && z > 19.9 && z < 46.2 && Math.hypot(x, y) < 18.3 - (10 * (z - 20)) / 26, arm = !skirt && Math.abs(x) > 12.4 && z > 28 && z < 64;
    let c: Vec3 = [0.95, 0.78, 0.66];
    if (skirt && (z > 20.1 || Math.hypot(x, y) > 6.5)) c = [0.86, 0.32, 0.42];
    else if (bare && !arm && z > 7 && z < 46.2) c = [0.86, 0.32, 0.42];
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
/** The number of the color of each triangle. */
export function colourOf({ indices: x, colours }: PoseFigure): (triangle: number) => number {
  const names = new Map<string, number>();
  return (t) => { const k = colours[x[3 * t]!]!.join(), n = names.get(k); if (n !== undefined) return n; names.set(k, names.size); return names.size - 1; };
}

/** The narrowest place of a joint: the smallest flat cut through its middle line, mm2, at `levels` places between the shares 0 and 1. */
export function narrowest(positions: Float32Array, { indices: x }: TriMesh, shares: Float32Array, levels = 12): number {
  const at = (v: number): Vec3 => [positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!], dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  /** Where a number that each point has is nothing: a piece of line in each triangle it goes through, with the two sides it crosses. */
  const lines = (of: (v: number) => number, among: readonly number[]): { a: Vec3; b: Vec3; from: string; to: string }[] => {
    const out: { a: Vec3; b: Vec3; from: string; to: string }[] = [];
    for (const t of among) {
      const e: [Vec3, string, boolean][] = [];
      for (let k = 0; k < 3; k++) {
        const v = x[t + k]!, w = x[t + ((k + 1) % 3)]!, i = of(v), j = of(w);
        if (i > 0 === j > 0) continue;
        const f = i / (i - j), P = at(v), Q = at(w);
        e.push([[P[0] + f * (Q[0] - P[0]), P[1] + f * (Q[1] - P[1]), P[2] + f * (Q[2] - P[2])], Math.min(v, w) + ' ' + Math.max(v, w), i > 0]);
      }
      if (e.length === 2) { const [p, q] = e[0]![2] ? [e[1]!, e[0]!] : [e[0]!, e[1]!]; out.push({ a: p[0], b: q[0], from: p[1], to: q[1] }); }
    }
    return out;
  };
  let least = Infinity;
  const all = Array.from({ length: x.length / 3 }, (_, t) => 3 * t);
  for (let i = 1; i < levels; i++) {
    const ring = lines((v) => shares[v]! - i / levels, all), way: Vec3 = [0, 0, 0], mid: Vec3 = [0, 0, 0];
    for (const { a, b } of ring) { const c = cross(a, b); for (let d = 0; d < 3; d++) { way[d]! += c[d]!; mid[d]! += (a[d]! + b[d]!) / 2 / ring.length; } }
    const l = Math.hypot(...way), round = 2.5 * Math.sqrt(l / 2 / Math.PI), near = all.filter((t) => { const q = at(x[t]!); return Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]) < round + 3; });
    for (let w = 0; w < 120; w++) {
      const z = 1 - (2 * w + 1) / 120, r = Math.sqrt(1 - z * z), g = w * Math.PI * (3 - Math.sqrt(5)), n: Vec3 = [r * Math.cos(g), r * Math.sin(g), z];
      if (dot(n, way) / l < 0.7) continue;
      // Only the outline that goes round the middle.
      const next = new Map(lines((v) => dot(at(v), n) - dot(mid, n), near).map((c) => [c.from, c])), side: Vec3 = Math.abs(n[0]) < 0.8 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]), up = cross(n, side);
      while (next.size) {
        let c = next.values().next().value, turns = 0, area = 0;
        while (c) {
          next.delete(c.from);
          const p = [0, 1, 2].map((d) => c!.a[d]! - mid[d]!) as Vec3, q = [0, 1, 2].map((d) => c!.b[d]! - mid[d]!) as Vec3, [px, py, qx, qy] = [dot(p, side), dot(p, up), dot(q, side), dot(q, up)];
          turns += Math.atan2(px * qy - py * qx, px * qx + py * qy);
          area += dot(cross(p, q), n) / 2;
          c = next.get(c.to);
        }
        if (Math.abs(turns) > 6) least = Math.min(least, Math.abs(area));
      }
    }
  }
  return least;
}
