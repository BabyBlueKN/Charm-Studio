import type { Manifold } from 'manifold-3d';
import { connect, type Engine, type TriMesh, type Vec3 } from '../src';

/**
 * A head made for tests: a block that looks along -y, with an open mouth, two teeth hanging from its roof and two standing on its
 * floor. The chin falls back. The upper lip stands out over the mouth and hangs down in front of it, as on a real figure.
 */
const DEEP = 16, WIDE = 14, TEETH: Vec3[] = [[-8, 4, 0], [8, 4, 0], [-4, 4, 1], [4, 4, 1]];
/** The floor of the mouth rises to its back and its roof comes down to it. */
const floorAt = (y: number): number => 11.5 + (6.5 / DEEP) * y, roofAt = (y: number): number => 26.5 - (6.5 / DEEP) * y;
/** How far the teeth reach: the upper ones down to about 19, the lower ones up to about 19. */
const TOOTH = 6.5;

/** `lipZ`: how far down the upper lip hangs. At 24.5 it hides the top of the mouth from in front; at 21 half of it from everywhere. */
export function mouthHead(engine: Engine, lipZ = 24.5): Manifold {
  const M = engine.Manifold, box = (x: [number, number], y: [number, number], z: [number, number]): Manifold => M.cube([x[1] - x[0], y[1] - y[0], z[1] - z[0]]).translate([x[0], y[0], z[0]]);
  const both = (y: number, wide: number): Vec3[] => [-1, 1].flatMap((s): Vec3[] => [[s * wide, y, floorAt(y)], [s * wide, y, roofAt(y)]]), slope = Math.tan(Math.PI / 6);
  const mouth = M.hull([...both(-1, WIDE), ...both(DEEP, 10)]), chin = M.hull([-21, 21].flatMap((x): Vec3[] => [[x, -1, 11.5 + slope], [x, -1, -1], [x, 12.5 / slope, -1]]));
  const tooth = ([x, y, up]: Vec3): Manifold => (up ? M.cylinder(TOOTH, 2, 0.4, 16).translate([x, y, floorAt(y) - 0.5]) : M.cylinder(TOOTH, 0.4, 2, 16).translate([x, y, roofAt(y) + 0.5 - TOOTH]));
  return TEETH.reduce((all, t) => all.add(tooth(t)), box([-20, 20], [0, 40], [0, 40]).subtract(mouth).subtract(chin).add(box([-20, 20], [-6, 0], [lipZ, 34]))).refineToLength(1);
}
/** A head 40 mm wide, its front at y 0, with a wide open mouth: a pocket `deep` mm deep that rises behind the upper lip, so that most of it is walls that face each other. `ditch`: with a hollow behind the front of its opening, so that its lower lip stands free. */
export function pocketHead(engine: Engine, deep: number, ditch = false): Manifold {
  const M = engine.Manifold, front: Vec3[] = [[-6, 0, 20], [6, 0, 20], [-5, 0, 13], [5, 0, 13], [0, 0, 10]];
  const hollow = M.hull([...front, ...front.map(([x, , z]): Vec3 => [x, -1, z]), [-4, deep, 23], [4, deep, 23], [0, deep, 22.5]]);
  const head = M.cube([40, 40, 40]).translate([-20, 0, 0]).subtract(hollow);
  return (ditch ? head.subtract(M.cube([16, 3, 12.4]).translate([-8, 1.2, 9.1])) : head).refineToLength(0.8);
}
/** And the front of its lower lip, as when a seam was made smooth across it. */
export const onRidge = ([x, y, z]: Vec3): boolean => y < 0.01 && Math.abs(x) < 4 && z > 9.9 && z < 14;
export const inPocket = ([x, y, z]: Vec3): boolean => y > 0.01 && y < 30 && Math.abs(x) < 8.1 && z > 9 && z < 24;
/** Whether a place on its skin is the inside of the mouth, teeth and all; a tooth, clear of its root; or the lip in front. */
export const inMouth = ([x, y, z]: Vec3): boolean => y > 0.01 && y < DEEP + 0.01 && Math.abs(x) < WIDE + 0.01 && z < roofAt(y) + 0.05 && z > floorAt(y) - 0.05;
export const onTooth = ([x, y, z]: Vec3): boolean => TEETH.some((t) => Math.hypot(x - t[0], y - t[1]) < 1.7 && (t[2] ? z > floorAt(t[1]) + 1.2 && z < 20 : z < roofAt(t[1]) - 1.2 && z > 18));
export const onLip = ([, y]: Vec3): boolean => y < -0.01;

export type Whole = TriMesh & { source: Int32Array };
/** A solid as the model that a split starts from. */
export function modelOf(m: Manifold): Whole {
  const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) };
}
export const middleOf = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + m.positions[3 * m.indices[3 * t + q]! + k]! / 3, 0)) as Vec3;
export const pickOn = (m: TriMesh, on: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(on(middleOf(m, t))));
