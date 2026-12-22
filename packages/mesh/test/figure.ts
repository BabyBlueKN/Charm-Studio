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
 */
export function paintedFigure(engine: Engine, edgeMm: number, look: 'plain' | 'limbs' = 'plain'): string {
  const M = engine.Manifold;
  let all = M.sphere(1, 128).scale([32, 26, 36]).add(M.sphere(22, 128).translate([0, -4, 62])).add(M.cylinder(14, 10, 10, 64).translate([0, -2, 32]));
  for (const s of [-1, 1]) {
    all = all.add(M.cylinder(30, 7, 6, 48).rotate([0, 90 * s, 0]).translate([26 * s, -4, 18])).add(M.sphere(7, 48).translate([56 * s, -4, 18]));
    all = all.add(M.cylinder(26, 9, 8, 48).rotate([180, 0, 0]).translate([16 * s, -6, -22])).add(M.sphere(9, 48).translate([16 * s, -6, -48]));
  }
  all = all.add(M.cylinder(30, 6, 3, 48).rotate([-70, 0, 0]).translate([0, 20, -10]));
  const g = all.refineToLength(edgeMm).getMesh(), p = g.vertProperties, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, outside = Math.hypot(x / 32, y / 26, z / 36) > 0.9;
    let c = [0.3, 0.55, 0.85];
    if (z > -30 && z < 30 && y > 4 && outside) c = Math.abs(z) < 1.2 ? [0.95, 0.9, 0.7] : [0.55, 0.35, 0.15];
    if (z > -26 && z < 26 && y < -16 && outside) c = [0.95, 0.9, 0.7];
    if (look === 'plain' && (Math.abs(x) > 40 || z < -36)) c = [0.35, 0.7, 0.3];
    if (look === 'plain' && z > 76) c = [0.2, 0.3, 0.6];
    if (look === 'limbs' && y < -18 && Math.abs(x) < 6 && Math.abs(z - 55) < 1.4) c = [0.8, 0.15, 0.15];
    for (const s of [-1, 1]) {
      const d = Math.hypot(x - 9 * s, z - 66);
      if (y < -18 && d < 5) c = d < 2.2 ? [0.05, 0.05, 0.05] : [1, 1, 1];
    }
    lines.push(`v ${x.toFixed(3)} ${z.toFixed(3)} ${(-y).toFixed(3)} ${c.join(' ')}`);
  }
  for (let t = 0; t < g.triVerts.length; t += 3) lines.push(`f ${g.triVerts[t]! + 1} ${g.triVerts[t + 1]! + 1} ${g.triVerts[t + 2]! + 1}`);
  return lines.join('\n');
}

