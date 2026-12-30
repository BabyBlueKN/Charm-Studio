/**
 * The test of the limits of "Check before saving": small samples with a number and a short label, each just on one side of a limit, so that a print shows whether it is right. Cones on a tip of so many mm², a
 * leg that begins in the air, a thin neck under a head, and a slim post, the last two once as usual and once with care. The cones may fall over, which is what they are for: they are printed last, each in a cell
 * of a rack, so that a loose one is not pushed into the others. Here are only the shapes and where they stand; how each prints is told to the project.
 */
import type { Manifold } from 'manifold-3d';
import { withSolids, type Engine } from './engine';
import { CAPITALS, NUMBERS, written } from './letters';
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
/** `at`: the middle of its box on the plate, from the middle of the plate. */
export interface RulePart extends RuleSample, TriMesh { number: number; at: [number, number] }
/** The tips are where they stand in the rack, and are printed with it after all others. */
export interface RulePiece { samples: RulePart[]; rack: TriMesh & { at: [number, number] } }

/** The label under its number: what it is, and what sets it apart. */
export const sampleLabel = ({ shape, size, way }: RuleSample): string[] => (shape === 'tip' ? [way === 'foot' ? 'FOOT' : 'TIP', String(size)] : shape === 'leg' ? ['LEG', String(size)] : [shape.toUpperCase(), ...(way === 'care' ? ['CARE'] : [])]);
/**
 * `tag`: the thin plate in front of each sample that its number and its label stand on. `tip`: how high a cone is, and from where on it is straight, 12 by 9 mm wide. `cell`: the room
 * round it; a cone that fell lies lower than the walls or leans on them, and is not hit again, as the nozzle is over it by then. `roomMm`: from the rack to the other
 * samples, more than the head of a printer needs round what is finished (74 mm at most in the profiles). `pitchMm`: from sample to sample.
 */
const R = { tag: { wideMm: 19, deepMm: 21.5, highMm: 1.2, raisedMm: 0.8 }, tip: { highMm: 18, fromMm: 12 }, cell: { wideMm: 18.6, deepMm: 16, footMm: 24, wallMm: 0.9, highMm: 9 }, roomMm: 76, pitchMm: 27 } as const;

/** All as they are to print, on height 0. */
export function rulePiece(engine: Engine): RulePiece {
  const M = engine.Manifold;
  return withSolids((own) => {
    const box = (x: number, y: number, z: number, X: number, Y: number, Z: number): Manifold => own(own(M.cube([X - x, Y - y, Z - z])).translate([x, y, z])), hull = (...all: Manifold[]): Manifold => own(M.hull(all)), round = (r: number, z: number, high: number): Manifold => own(own(M.cylinder(high, r, r, 48)).translate([0, 0, z]));
    const T = R.tag, K = R.cell;
    /** Number and label on a tag whose back edge is at y. */
    const told = (i: number, x: number, y: number): Manifold[] => { const word = (w: string, s: typeof NUMBERS, up: number): Manifold[] => written(M, own, w, s, [x, y - T.deepMm + up], T.highMm - 0.2, T.highMm + T.raisedMm); return [...word(String(i + 1), NUMBERS, 13), ...sampleLabel(RULE_SAMPLES[i]!).flatMap((w, k) => word(w, CAPITALS, 7.2 - 5.8 * k))]; };
    const meshed = (solids: Manifold[]): TriMesh & { box: { min: readonly number[]; max: readonly number[] } } => { const s = own(M.union(solids)), g = s.getMesh(), b = s.boundingBox(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), box: { min: [...b.min], max: [...b.max] } }; };
    /** On the plate, moved by x and y. */
    const put = ({ box: { min, max }, positions, indices }: ReturnType<typeof meshed>, x: number, y: number): TriMesh & { at: [number, number] } => ({ positions: positions.map((v, k) => v + (k % 3 === 0 ? x : k % 3 === 1 ? y : 0)), indices, at: [x + (min[0]! + max[0]!) / 2, y + (min[1]! + max[1]!) / 2] });
    const cells = RULE_SAMPLES.flatMap((s, i) => (s.shape === 'tip' ? [{ i, wide: s.way === 'foot' ? K.footMm : K.wideMm }] : [])), long = cells.reduce<number>((n, c) => n + c.wide + K.wallMm, K.wallMm), others = RULE_SAMPLES.length - cells.length;
    // From the front of the rack to the back of the others, with the middle of all in the middle of the plate.
    const deep = T.deepMm + K.deepMm + 2 * K.wallMm, back = 6.5, y0 = -(deep + R.roomMm + T.deepMm + 2 * back) / 2, cellY = y0 + T.deepMm + K.wallMm + K.deepMm / 2, rowY = y0 + deep + R.roomMm + T.deepMm + back;
    let left = -long / 2;
    const middles = new Map(cells.map(({ i, wide }) => { const x = left + K.wallMm + wide / 2; left += wide + K.wallMm; return [i, x]; }));
    const samples = RULE_SAMPLES.map((sample, i): RulePart => {
      const { shape, size } = sample, r = Math.sqrt(size / (24 * Math.sin(Math.PI / 24))), tag = (y: number): Manifold[] => [box(-T.wideMm / 2, y - T.deepMm, 0, T.wideMm / 2, y + 0.1, T.highMm), ...told(i, 0, y)];
      // A tip is straight for the first layer, so that it is as large as it says; the area of 48 corners is a little less than that of the round through them.
      const solids = shape === 'tip' ? [round(r, 0, 0.4), hull(round(r, 0.3, 0.1), box(-6, -4.5, R.tip.fromMm, 6, 4.5, R.tip.highMm)), ...written(M, own, String(i + 1), { ...NUMBERS, tallMm: 6.4 }, [0, -3.2], R.tip.highMm - 0.2, R.tip.highMm + 0.6)]
        // The slope under the arm holds itself; only the leg at its end begins in the air.
        : shape === 'leg' ? [box(-9, -4.5, 0, 0, 4.5, 18), hull(box(-1, -2, 5, 0, 2, 18), box(8, -2, 14, 8.1, 2, 18)), box(8, -2, 14 - size, 11, 2, 18), ...tag(-4.5)]
          : shape === 'neck' ? [box(-6, -6, 0, 6, 6, 3), round(size / 2, 2.9, 10.2), hull(round(size / 2, 13, 0.1), box(-6, -6, 17.5, 6, 6, 21)), ...tag(-6)]
            : [box(-8, -4.5, 0, 8, 4.5, T.highMm), box(-size / 2, -size / 2, 1, size / 2, size / 2, 27), ...tag(-4.5)];
      const cell = middles.get(i);
      return { ...sample, number: i + 1, ...put(meshed(solids), cell ?? (i - cells.length - (others - 1) / 2) * R.pitchMm, cell === undefined ? rowY : cellY) };
    });
    const walls = [-long / 2, ...cells.map(({ i, wide }) => middles.get(i)! + wide / 2)], yb = cellY - K.deepMm / 2 - K.wallMm, yt = cellY + K.deepMm / 2;
    const rack = put(meshed([
      box(-long / 2, y0, 0, long / 2, yb + 0.1, T.highMm), ...[yb, yt].map((y) => box(-long / 2, y, 0, long / 2, y + K.wallMm, K.highMm)), ...walls.map((x) => box(x, yb, 0, x + K.wallMm, yt + K.wallMm, K.highMm)),
      ...cells.flatMap(({ i }) => told(i, middles.get(i)!, yb)),
    ]), 0, 0);
    return { samples, rack };
  });
}
