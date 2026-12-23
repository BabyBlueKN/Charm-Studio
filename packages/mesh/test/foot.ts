/** A made-up foot whose three claws and whose sole have a colour of their own, as on a figure in one colour (tests of claws in this package and in the app). */
import { connect, type Engine, type TriMesh, type Vec3 } from '../src';

export type Foot = TriMesh & { source: Int32Array };
export const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;

/**
 * An oval foot on the ground (z = 0) under a leg, its front at -y, and a claw at each of `turns`, degrees from straight ahead: 6 wide, 4.5
 * high and pointed forward. `white`: the claws from a little in front of the toe on, along the triangles and so with teeth, and the sole.
 */
export function clawedFoot(engine: Engine, turns: readonly number[] = [-32, 0, 32]): { mesh: Foot; white: Uint8Array } {
  const M = engine.Manifold, [a, b, c] = [14, 18, 12] as const, claw = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    return M.sphere(1, 64).scale([3, 8, 4.5]).rotate([0, 0, deg]).translate([0.93 * a * Math.sin(t), -0.93 * b * Math.cos(t), 0]);
  };
  const solid = M.union([M.sphere(1, 96).scale([a, b, c]), M.cylinder(35, 8, 8, 64).translate([0, 2, 5]), ...turns.map(claw)]).trimByPlane([0, 0, 1], 0).refineToLength(0.8), g = solid.getMesh();
  const m = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), mesh = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, i) => i) };
  const white = Uint8Array.from(mesh.source, (_, t) => {
    const [x, y, z] = middle(mesh, t);
    return Number(z < 1e-3 || (z < 6 && Math.hypot(x / a, y / b, z / c) > 1.02));
  });
  return { mesh, white };
}
