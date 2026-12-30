/**
 * The test of the limits of "Check before saving": small samples with a number, each just on one side of a limit, so that a print shows whether it is right. Cones on a tip of so many mm², a leg that begins
 * in the air, a thin neck under a head, and a slim post, the last two once as usual and once with care. Here are only the shapes; how each prints is told to the project.
 */
import type { Manifold } from 'manifold-3d';
import { withSolids, type Engine } from './engine';
import { strokes } from './fitPiece';
import type { TriMesh } from './types';

export type RuleShape = 'tip' | 'leg' | 'neck' | 'post';
/** `size`: what a tip touches the plate with, mm²; how long a leg is before it joins, how wide a neck or a post is, mm. `way`: with a joined foot, or with care, else as it is. */
export interface RuleSample { shape: RuleShape; size: number; way: 'plain' | 'foot' | 'care' }
/** The samples, number 1 first. The tips lie round the 1.6 mm² under which prints have failed, the legs round the 1 mm from which a leg is named. */
export const RULE_SAMPLES: readonly RuleSample[] = [
  { shape: 'tip', size: 0.8, way: 'plain' }, { shape: 'tip', size: 1.5, way: 'plain' }, { shape: 'tip', size: 3, way: 'plain' }, { shape: 'tip', size: 0.8, way: 'foot' },
  { shape: 'leg', size: 0.6, way: 'plain' }, { shape: 'leg', size: 3, way: 'plain' },
  { shape: 'neck', size: 4, way: 'plain' }, { shape: 'neck', size: 4, way: 'care' },
  { shape: 'post', size: 4, way: 'plain' }, { shape: 'post', size: 4, way: 'care' },
];
export interface RulePart extends RuleSample, TriMesh { number: number }

const DIGIT = { wideMm: 3.6, tallMm: 6.4, lineMm: 0.9, deepMm: 0.6, apartMm: 0.9 };
/** All as they are to print, on height 0. */
export function rulePiece(engine: Engine): RulePart[] {
  const M = engine.Manifold;
  return withSolids((own) => RULE_SAMPLES.map((sample, i) => {
    const { shape, size } = sample, box = (x: number, y: number, z: number, X: number, Y: number, Z: number): Manifold => own(own(M.cube([X - x, Y - y, Z - z])).translate([x, y, z])), hull = (...all: Manifold[]): Manifold => own(M.hull(all));
    const round = (r: number, z: number, high: number): Manifold => own(own(M.cylinder(high, r, r, 48)).translate([0, 0, z])), number = (x: number, z: number): Manifold[] => strokes(String(i + 1), DIGIT).map(([a, b, w, t]) => box(x + a, b, z - 0.2, x + a + w, b + t, z + DIGIT.deepMm));
    // The area of 48 corners is a little less than that of the round through them.
    const tip = Math.sqrt(size / (24 * Math.sin(Math.PI / 24)));
    // Straight for the first layer, so that it is as large as it says.
    const solids = shape === 'tip' ? [round(tip, 0, 0.4), hull(round(tip, 0.3, 0.1), box(-6, -4.5, 14, 6, 4.5, 24)), ...number(0, 24)]
      // The slope under the arm holds itself; only the leg at its end begins in the air.
      : shape === 'leg' ? [box(-9, -4.5, 0, 0, 4.5, 18), hull(box(-1, -2, 5, 0, 2, 18), box(8, -2, 14, 8.1, 2, 18)), box(8, -2, 14 - size, 11, 2, 18), ...number(-4.5, 18)]
        : shape === 'neck' ? [box(-6, -6, 0, 6, 6, 3), round(size / 2, 2.9, 10.2), hull(round(size / 2, 13, 0.1), box(-6, -6, 17.5, 6, 6, 24)), ...number(0, 24)]
          : [box(-2 - size, -4.5, 0, 10, 4.5, 1.2), box(-1 - size, -size / 2, 1, -1, size / 2, 30), ...number(4.5, 1.2)];
    const g = own(M.union(solids)).getMesh();
    return { ...sample, number: i + 1, positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) };
  }));
}
