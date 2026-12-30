/**
 * The piece that shows which gap fits (W-70b, docs/design/SPLIT_SIZES.md): a peg, a round pin and a taper, each on a small foot to hold it by,
 * and a block with a row of holes for each, one hole for every gap. Every connector and every hole is made by the very code that makes
 * those of a split (`postSolid`, `pinSolids`, `evenSolids`). It prints without support, so the pegs stand up and the holes open to the plate,
 * where the first layer narrows their mouths. In figures more joints lie on their side than so (docs/design/SPLIT_SIZES.md); the app says it. The gaps are written beside the holes, to be read from
 * the side they are tried from. Its outer sizes are whole numbers, so that it also takes the place of the piece for calipers.
 */
import type { Manifold } from 'manifold-3d';
import { evenSolids, pinSolids, withSections, type Pin } from './builtIn';
import { withSolids, type Engine } from './engine';
import { postHole, postSolid, type PegSizes, type Post } from './pegs';
import type { TriMesh, Vec3 } from './types';

export type FitKind = 'peg' | 'pin' | 'taper';
export interface FitPieceSizes {
  /** The block: so long for all the gaps together, and so high beside the holes for the peg, which go deeper. */
  longMm: number;
  highMm: number;
  pegHighMm: number;
  /** How deep each row is, front to back, with the row of numbers. */
  numbersMm: number;
  rowMm: Readonly<Record<FitKind, number>>;
  peg: { widthMm: number; lengthMm: number };
  pin: { widthMm: number; lengthMm: number };
  /** Across the row, and along it: longer than wide, so that it goes in only one way and looks like no peg. */
  taper: { sizeMm: readonly [number, number]; roundMm: number };
  /** What each connector stands on, square: a grip with a waist so deep all round, to pull it out again, and a groove on the side that goes toward the numbers. */
  foot: { wideMm: number; highMm: number; waistMm: number; markMm: number };
  /** The numbers: a digit is so wide and high, its lines so thick, cut so deep, and the point and the room between them. */
  digit: { wideMm: number; tallMm: number; lineMm: number; deepMm: number; apartMm: number };
}
export interface FitPiece {
  /** The block with the holes, open to the plate, and what goes into them, standing. Each by itself, on height 0. */
  block: TriMesh;
  plugs: Readonly<Record<FitKind, TriMesh>>;
  /** The middle of every hole on the underside of the block. */
  holes: { kind: FitKind; gapMm: number; at: Vec3 }[];
  sizeMm: Vec3;
}
export const FIT_KINDS: readonly FitKind[] = ['peg', 'pin', 'taper'];

const UP: Vec3 = [0, 0, 1], ACROSS: Vec3 = [1, 0, 0];
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };
/** Which of the seven lines of a digit are there: top, upper right, lower right, bottom, lower left, upper left, middle. */
const LINES: readonly string[] = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
/** The gap as it is written on the piece: hundredths behind a point, ".05". */
export const gapMark = (gapMm: number): string => `.${String(Math.round(100 * gapMm)).padStart(2, '0')}`;

/** Boxes [left, bottom, wide, tall] that write a mark, its middle at 0. */
export function strokes(mark: string, { wideMm, tallMm: t, lineMm: l, apartMm }: FitPieceSizes['digit']): [number, number, number, number][] {
  const wide = [...mark].map((c) => (c === '.' || c === '1' ? l : wideMm)), all = wide.reduce((a, b) => a + b, 0) + apartMm * (mark.length - 1), half = (t + l) / 2;
  let x = -all / 2;
  return [...mark].flatMap((c, i) => {
    const at = x, w = wide[i]!;
    x += wide[i]! + apartMm;
    if (c === '.') return [[at, -t / 2, l, l]];
    const boxes: [number, number, number, number][] = [[0, t - l, w, l], [w - l, half - l, l, half], [w - l, 0, l, half], [0, 0, w, l], [0, 0, l, half], [0, half - l, l, half], [0, half - l, w, l]];
    return boxes.filter((_, k) => LINES[Number(c)]![k] === '1').map(([bx, by, bw, bt]): [number, number, number, number] => [at + bx, by - t / 2, bw, bt]);
  });
}

export function fitPiece(engine: Engine, gapsMm: readonly number[], sizes: PegSizes, F: FitPieceSizes): FitPiece {
  const { pin, taper, post } = sizes;
  if (!pin || !taper || !post) throw new Error('The sizes of the connectors are missing.');
  const wide = F.longMm / gapsMm.length, deep = F.numbersMm + F.rowMm.peg + F.rowMm.pin + F.rowMm.taper;
  const middle: Record<FitKind, number> = { peg: F.numbersMm + F.rowMm.peg / 2, pin: F.numbersMm + F.rowMm.peg + F.rowMm.pin / 2, taper: deep - F.rowMm.taper / 2 };
  const holes: FitPiece['holes'] = FIT_KINDS.flatMap((kind) => gapsMm.map((gapMm, i) => ({ kind, gapMm, at: [(i + 0.5) * wide, middle[kind], 0] as Vec3 })));
  const postAt = (at: Vec3): Post => ({ on: 0, into: 1, at, way: UP, side: ACROSS, widthMm: F.peg.widthMm, lengthMm: F.peg.lengthMm, apartMm: 0, pointed: true });
  const pinAt = (at: Vec3): Pin => ({ on: 0, into: 1, at, way: UP, widthMm: F.pin.widthMm, lengthMm: F.pin.lengthMm, apartMm: 0 });
  return withSolids((own) => withSections((keep) => {
    const [a, b] = F.taper.sizeMm, r = F.taper.roundMm, outline = keep(keep(engine.CrossSection.square([a - 2 * r, b - 2 * r], true)).offset(r, 'Round'));
    const taperOf = (gapMm: number) => evenSolids(engine, own, outline, { heightMm: taper.heightMm, taperDeg: taper.taperDeg, coverShare: taper.coverShare, gapMm }, 0, Math.max(sizes.endGapMm, gapMm), taper, keep);
    const holeOf = ({ kind, gapMm, at }: FitPiece['holes'][number]): Manifold => {
      const room = { gapMm, endGapMm: Math.max(sizes.endGapMm, gapMm), mouthMm: sizes.mouthMm };
      return kind === 'peg' ? own(postHole(engine, postAt(at), { ...sizes, ...room })) : kind === 'pin' ? pinSolids(engine, own, pinAt(at), pin, room).hole : own(taperOf(gapMm).hole.translate(at));
    };
    // Read from below, with the row of numbers on top: what is up there is nearer to the front here.
    const { deepMm } = F.digit, numbers = gapsMm.flatMap((g, i) => strokes(gapMark(g), F.digit).map(([x, y, w, t]) => own(own(engine.Manifold.cube([w, t, deepMm + 1])).translate([(i + 0.5) * wide + x, F.numbersMm / 2 - y - t, -1]))));
    const plate = own(engine.Manifold.cube([F.longMm, deep, F.highMm])), raised = own(own(engine.Manifold.cube([F.longMm, F.rowMm.peg, F.pegHighMm])).translate([0, F.numbersMm, 0]));
    const block = own(own(plate.add(raised)).subtract(own(engine.Manifold.union([...holes.map(holeOf), ...numbers]))));
    const { wideMm: f, highMm: h, waistMm: w, markMm: m } = F.foot, top: Vec3 = [f / 2, f / 2, h];
    // The waist slopes at 45 degrees both ways, so that it prints without support.
    const ring = (by: number, z: number): Vec3[] => [[by, by, z], [f - by, by, z], [f - by, f - by, z], [by, f - by, z]], half = (from: number, to: number): Manifold => own(engine.Manifold.hull([...ring(0, from), ...ring(0, h / 2 + (from < to ? -w : w)), ...ring(w, h / 2 + (from < to ? 0.01 : -0.01))]));
    const foot = own(own(half(0, h).add(half(h, 0))).subtract(own(own(engine.Manifold.cube([m, m, h + 2])).translate([(f - m) / 2, -0.01, -1]))));
    const on = (s: Manifold): TriMesh => meshOf(own(foot.add(s)));
    return {
      block: meshOf(block), holes, sizeMm: [F.longMm, deep, F.pegHighMm] as Vec3,
      plugs: { peg: on(own(postSolid(engine, postAt(top), post.rootMm, sizes.edge))), pin: on(pinSolids(engine, own, pinAt(top), pin, { ...sizes, gapMm: 0 }).add), taper: on(own(taperOf(0).add.translate(top))) },
    };
  }));
}

interface LyingSizes {
  wallMm: number; depthMm: number; segments: number; boresMm: readonly number[];
}

/** Looking into the holes along Y. Both probes lie on their flat face. The square roof is a short
 * bridge, the curved roofs close over still shorter spans. Top marks read from the entry side. */
export function lyingFitPiece(engine: Engine, gaps: readonly number[], sizes: PegSizes, F: FitPieceSizes & { lying: LyingSizes }) {
  const { post } = sizes;
  if (!post) throw new Error('The peg sizes are missing.');
  const { wallMm: wall, depthMm: depth, segments, boresMm } = F.lying;
  const width = F.peg.widthMm, radius = F.pin.widthMm / 2, max = Math.max(...gaps);
  const squareZ = wall + max + width / 2, flatZ = squareZ + width / 2 + 2 * max + wall;
  const height = flatZ + radius + max + wall + F.digit.deepMm;
  const boreZ = wall + Math.max(...boresMm) / 2;
  return withSolids((own) => withSections((keep) => {
    const postAt = (at: Vec3): Post => ({ ...F.peg, on: 0, into: 1, at, way: [0, 1, 0], side: ACROSS, apartMm: 0, pointed: true });
    const half = keep(new engine.CrossSection([Array.from({ length: segments / 2 + 1 }, (_, i): [number, number] => {
      const angle = i * 2 * Math.PI / segments;
      return [radius * Math.cos(angle), radius * Math.sin(angle)];
    })]));
    const along = (section: typeof half, length: number, x: number, z: number) =>
      own(own(own(section.extrude(length)).rotate([90, 0, 0])).translate([x, length, z]));
    const rail = (values: readonly number[], h: number, filament: boolean) => {
      const pitch = F.longMm / gaps.length, cuts = values.flatMap((v, i) => {
        const x = pitch * (i + 0.5), mark = filament ? v.toFixed(1) : gapMark(v);
        const numbers = strokes(mark, F.digit).map(([left, bottom, w, t]) =>
          own(own(engine.Manifold.cube([w, t, F.digit.deepMm])).translate([x + left, depth / 2 + bottom, h - F.digit.deepMm])));
        return filament
          ? [...numbers, along(keep(engine.CrossSection.circle(v / 2, segments)), depth, x, boreZ)]
          : [...numbers, own(postHole(engine, postAt([x, 0, squareZ]), { ...sizes, gapMm: v, endGapMm: Math.max(sizes.endGapMm, v) })),
            along(keep(half.offset(v, 'Round', 2, segments)), depth, x, flatZ)];
      });
      return meshOf(own(own(engine.Manifold.cube([pitch * values.length, depth, h])).subtract(own(engine.Manifold.union(cuts)))));
    };
    const grip = own(engine.Manifold.cube([F.foot.wideMm, depth, width])), centre = F.foot.wideMm / 2;
    const peg = own(postSolid(engine, postAt([centre, depth, width / 2]), post.rootMm, sizes.edge));
    const pin = own(along(half, F.pin.lengthMm, centre, 0).translate([0, depth, 0]));
    return {
      block: rail(gaps, height, false), filament: rail(boresMm, 2 * boreZ + F.digit.deepMm, true),
      peg: meshOf(own(grip.add(peg))), pin: meshOf(own(grip.add(pin))),
    };
  }));
}
