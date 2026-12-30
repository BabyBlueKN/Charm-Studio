/** A large painted figure for measuring the memory of a split (CX-35g). Made here, never an owner's file. */
import type { Engine } from '../src/index';

/**
 * A figure standing up (z): body, head on a neck, arms with hands, legs with feet, a tail; blue skin, a brown shell with a cream band,
 * a cream belly, green hands and feet, a dark cap, and two eyes, white with a black pupil. `edgeMm` sets how fine it is: 0.48 gives
 * 378,000 triangles, 0.33 gives 697,000. As an OBJ with a colour at each point, y up.
 *
 * `limbs` (CX-35h) paints it more like a turtle figure: arms, legs, tail and head in the blue of the skin, so that after a split by
 * colour the blue part is the body with its limbs, which a split at the joints then cuts off; no green and no cap, and a red mouth
 * under the eyes. 6 colours. The same shape and triangles as without it.
 *
 * `body` (2026-12-22): all orange but for a cream belly, the eyes, a flame at the end of its tail and grey feet: flat soles, each with
 * three claws standing out in front.
 */
export function paintedFigure(engine: Engine, edgeMm: number, look: Look = 'plain'): string {
  const { points: p, colours, triangles } = figureMesh(engine, edgeMm, look), lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]!.toFixed(3)} ${p[i + 2]!.toFixed(3)} ${(-p[i + 1]!).toFixed(3)} ${colours[i / 3]!.join(' ')}`);
  for (let t = 0; t < triangles.length; t += 3) lines.push(`f ${triangles[t]! + 1} ${triangles[t + 1]! + 1} ${triangles[t + 2]! + 1}`);
  return lines.join('\n');
}

type Look = 'plain' | 'limbs' | 'body';
/** The same as numbers, z up: a colour for each point. */
export function figureMesh(engine: Engine, edgeMm: number, look: Look): { points: Float32Array; colours: number[][]; triangles: Uint32Array } {
  const M = engine.Manifold;
  let all = M.sphere(1, 128).scale([32, 26, 36]).add(M.sphere(22, 128).translate([0, -4, 62])).add(M.cylinder(14, 10, 10, 64).translate([0, -2, 32]));
  for (const s of [-1, 1]) {
    all = all.add(M.cylinder(30, 7, 6, 48).rotate([0, 90 * s, 0]).translate([26 * s, -4, 18])).add(M.sphere(7, 48).translate([56 * s, -4, 18]));
    all = all.add(M.cylinder(26, 9, 8, 48).rotate([180, 0, 0]).translate([16 * s, -6, -22])).add(M.sphere(9, 48).translate([16 * s, -6, -48]));
  }
  all = all.add(M.cylinder(30, 6, 3, 48).rotate([-70, 0, 0]).translate([0, 20, -10]));
  if (look === 'body') {
    all = all.add(M.sphere(1, 64).scale([8, 8, 12]).translate([0, 52, 7]));
    for (const s of [-1, 1]) {
      all = all.add(M.sphere(1, 96).scale([11, 14, 9]).translate([16 * s, -10, -52]));
      for (const d of [-7, 0, 7]) all = all.add(M.sphere(1, 48).scale([2, 6, 4.5]).translate([16 * s + d, 0.08 * d * d - 23, -52.5]));
    }
    all = all.trimByPlane([0, 0, 1], -54);
  }
  const g = all.refineToLength(edgeMm).getMesh(), p = g.vertProperties, colours: number[][] = [];
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, outside = Math.hypot(x / 32, y / 26, z / 36) > 0.9;
    let c = [0.3, 0.55, 0.85];
    if (z > -30 && z < 30 && y > 4 && outside) c = Math.abs(z) < 1.2 ? [0.95, 0.9, 0.7] : [0.55, 0.35, 0.15];
    if (z > -26 && z < 26 && y < -16 && outside) c = [0.95, 0.9, 0.7];
    if (look === 'plain' && (Math.abs(x) > 40 || z < -36)) c = [0.35, 0.7, 0.3];
    if (look === 'plain' && z > 76) c = [0.2, 0.3, 0.6];
    if (look === 'limbs' && y < -18 && Math.abs(x) < 6 && Math.abs(z - 55) < 1.4) c = [0.8, 0.15, 0.15];
    if (look === 'body') {
      c = [0.9, 0.45, 0.2];
      if (z > -26 && z < 26 && y < -16 && outside && Math.abs(x) < 20) c = [0.95, 0.9, 0.7];
      if (y > 44.5) c = [0.95, 0.8, 0.1];
      if (z < -53.99 || (z < -49 && [-1, 1].some((s) => [-7, 0, 7].some((d) => ((x - 16 * s - d) / 2) ** 2 + ((y + 23 - 0.08 * d * d) / 6) ** 2 + ((z + 52.5) / 4.5) ** 2 < 1.05)))) c = [0.7, 0.7, 0.7];
    }
    for (const s of [-1, 1]) {
      const d = Math.hypot(x - 9 * s, z - 66);
      if (y < -18 && d < 5) c = d < 2.2 ? [0.05, 0.05, 0.05] : [1, 1, 1];
    }
    colours.push(c);
  }
  return { points: p, colours, triangles: g.triVerts };
}

