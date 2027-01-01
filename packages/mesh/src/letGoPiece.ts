/**
 * The test of supports that are to let go: small samples with a number on top, four strands of hair on a leg and a flat ceiling between two legs, each held in one of the ways. Thin ribs are made with the
 * project (packages/bambu3mf/src/fan.ts) and the usual support by the slicer; the wavy walls, the straight ribs and the lid are made here, as a body that stands below the sample.
 * How large things are: `letGoDefaults` (packages/defaults). Printed once so far: its four flat samples (see there).
 */
import type { Manifold } from 'manifold-3d';
import { withSolids, type Engine } from './engine';
import { strokes } from './fitPiece';
import type { TriMesh } from './types';

/**
 * `tree`: the slicer's own. `points`: our thin ribs with a few points that hold. `teeth`: a wavy wall with small teeth that hold. `wave`: the same with an empty layer and nothing that holds. `touch`: the same up
 * to the part. `bridge`: straight ribs with an empty layer, and the first lines of the part across them. `free`: nothing below, thick slow lines. `usual`: nothing below. `lid`: a closed, ironed top with an empty layer.
 */
export type LetGoWay = 'tree' | 'points' | 'teeth' | 'wave' | 'touch' | 'bridge' | 'free' | 'usual' | 'lid';
export type LetGoShape = 'strands' | 'flat';
/** The samples, number 1 first. */
export const LET_GO: readonly { shape: LetGoShape; way: LetGoWay }[] = [
  { shape: 'strands', way: 'tree' }, { shape: 'strands', way: 'points' }, { shape: 'strands', way: 'teeth' }, { shape: 'strands', way: 'wave' }, { shape: 'strands', way: 'touch' },
  { shape: 'flat', way: 'bridge' }, { shape: 'flat', way: 'free' }, { shape: 'flat', way: 'usual' }, { shape: 'flat', way: 'lid' },
];
export interface LetGoSample extends TriMesh { number: number; shape: LetGoShape; way: LetGoWay; /** 1 for each triangle that looks down. */ hidden: Uint8Array; /** What stands below it, where it is made here. */ below?: TriMesh }

export interface LetGoSizes {
  /** How high the underside lies. */
  highMm: number;
  digit: Parameters<typeof strokes>[1] & { deepMm: number };
  /** Strands side by side on one leg, each a little into the next. */
  strands: { count: number; radiusMm: number; overlapMm: number; longMm: number; legMm: number; thickMm: number };
  /** A ceiling between two legs; ribs below it stand `everyMm` apart, tied by a wall `tieMm` high; a lid keeps `lidAwayMm` from the legs. */
  flat: { spanMm: number; wideMm: number; legMm: number; thickMm: number; everyMm: number; tieMm: number; lidAwayMm: number };
  /**
   * The walls: their foot, how far they keep from the leg, how often the wave goes to and fro, and the teeth that touch the sample. The foot follows every `footSteps`th step only: it is wide, and short pieces
   * of it would stand out at the bends. `gapMm` is kept upward and `sideMm` sideways: below a round strand the steps of wall and sample came within 0.14 mm of each other with room upward alone.
   */
  wall: { thickMm: number; gapMm: number; sideMm: number; footMm: number; footHighMm: number; awayMm: number; waves: number; stepsPerWave: number; footSteps: number; teeth: number; toothLongMm: number; toothThickMm: number };
}

const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
export function letGoPiece(engine: Engine, D: LetGoSizes): LetGoSample[] {
  const M = engine.Manifold, H = D.highMm, S = D.strands, F = D.flat, W = D.wall;
  return withSolids((own) => LET_GO.map(({ shape, way }, i) => {
    const box = (x: number, y: number, z: number, X: number, Y: number, Z: number): Manifold => own(own(M.cube([X - x, Y - y, Z - z])).translate([x, y, z]));
    const number = (x: number, y: number, z: number): Manifold[] => strokes(String(i + 1), D.digit).map(([a, b, w, t]) => box(x + a, y + b, z - 0.2, x + a + w, y + b + t, z + D.digit.deepMm));
    const wide = S.radiusMm * 2 * S.count - S.overlapMm * (S.count - 1), middles = Array.from({ length: S.count }, (_, k) => S.radiusMm + k * (2 * S.radiusMm - S.overlapMm)), top = shape === 'strands' ? H + S.thickMm : H + F.thickMm;
    const solids = shape === 'strands'
      ? [box(0, 0, 0, S.legMm, wide, top), box(0, S.radiusMm / 4, H + S.radiusMm, S.longMm, wide - S.radiusMm / 4, top), ...number(S.longMm * 0.6, wide / 2, top),
        ...middles.map((y) => own(own(own(M.cylinder(S.longMm - S.legMm / 2, S.radiusMm, S.radiusMm, 48)).rotate([0, 90, 0])).translate([S.legMm / 2, y, H + S.radiusMm])))]
      : [box(0, 0, 0, F.legMm, F.wideMm, top), box(F.legMm + F.spanMm, 0, 0, 2 * F.legMm + F.spanMm, F.wideMm, top), box(0, 0, H, 2 * F.legMm + F.spanMm, F.wideMm, top), ...number(F.legMm + F.spanMm / 2, F.wideMm / 2, top)];
    const body = meshOf(own(M.union(solids))), { positions, indices } = body;
    const hidden = Uint8Array.from({ length: indices.length / 3 }, (_, q) => { const [a, b, c] = [0, 1, 2].map((k) => 3 * indices[3 * q + k]!) as [number, number, number]; return Number((positions[b]! - positions[a]!) * (positions[c + 1]! - positions[a + 1]!) < (positions[b + 1]! - positions[a + 1]!) * (positions[c]! - positions[a]!)); });

    // A line of the nozzle along the way: short blocks, each a little longer than its piece of the way, so that they are one body.
    const strip = (line: readonly (readonly [number, number])[], wide: number, high: number): Manifold[] => line.slice(1).map((q, k) => {
      const p = line[k]!, long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return own(own(own(M.cube([long + 0.04, wide, high])).translate([-0.02, -wide / 2, 0])).rotate([0, 0, (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI])).translate([p[0], p[1], 0]);
    }).map(own);
    const standing = (line: readonly (readonly [number, number])[], high: number): Manifold[] => [...strip(line, W.thickMm, high), ...strip(line.filter((_, k) => line.length < 9 || k % W.footSteps === 0), W.footMm, W.footHighMm)];
    // One wave from edge to edge below the strands: it crosses each of them many times, at changing angles.
    const from = S.legMm + W.awayMm, to = S.longMm - 1, steps = W.waves * W.stepsPerWave, wave = Array.from({ length: steps + 1 }, (_, k): [number, number] => [from + (k / steps) * (to - from), wide / 2 - (wide / 2 - 0.3) * Math.cos((k / W.stepsPerWave) * 2 * Math.PI)]);
    let below: Manifold | null = null;
    if (way === 'touch') below = own(M.union(standing(wave, H)));
    else if (way === 'teeth' || way === 'wave') {
      // How high the strands lie over a place, and how high a wall may stand there: `gapMm` below the lowest of them within `sideMm`.
      const under = (y: number): number => Math.min(H + S.radiusMm, ...middles.map((m) => (Math.abs(y - m) < S.radiusMm ? H + S.radiusMm - Math.sqrt(S.radiusMm ** 2 - (y - m) ** 2) : Infinity)));
      const room = (y: number): number => (middles.some((m) => Math.abs(y - m) <= W.sideMm) ? H : Math.min(under(y - W.sideMm), under(y + W.sideMm))) - W.gapMm;
      // A tooth where the wave passes the lowest line of a strand: in turn on each strand, spread along it, so that they break one after the other.
      const teeth = way === 'teeth' ? Array.from({ length: W.teeth }, (_, t): [number, number] => {
        const y = middles[t % middles.length]!, want = from + ((t + 0.5) / W.teeth) * (to - from);
        return [wave.slice(1).flatMap((q, k) => { const p = wave[k]!; return (p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1] ? [p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])] : []; }).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)), y];
      }) : [];
      // Each short piece of the wall is flat across and as high as the lowest room over it: cut by the round strands it would end in slivers thinner than a line. A tooth is a stretch of the wall
      // itself, two lines wide from the foot up into the sample: a small block on top of the wall is left out by the slicer.
      const pieces = wave.slice(1).map((q, k) => {
        const p = wave[k]!, long = Math.hypot(q[0] - p[0], q[1] - p[1]), tooth = teeth.some(([x, y]) => Math.hypot((p[0] + q[0]) / 2 - x, (p[1] + q[1]) / 2 - y) <= W.toothLongMm / 2), wide = tooth ? W.toothThickMm : W.thickMm;
        const high = tooth ? H + S.radiusMm / 4 : Math.min(...[0, 0.25, 0.5, 0.75, 1].flatMap((t) => [-1, 0, 1].map((o) => room(p[1] + t * (q[1] - p[1]) + (o * (W.thickMm / 2) * (q[0] - p[0])) / long))));
        return own(own(own(M.cube([long + 0.04, wide, high])).translate([-0.02, -wide / 2, 0])).rotate([0, 0, (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI])).translate([p[0], p[1], 0]);
      }).map(own);
      const all = own(M.union([...pieces, ...strip(wave.filter((_, k) => k % W.footSteps === 0), W.footMm, W.footHighMm)]));
      below = way === 'teeth' ? own(all.subtract(own(M.union(solids)))) : all;
    } else if (way === 'bridge') {
      const n = Math.round(F.spanMm / F.everyMm) - 1, xs = Array.from({ length: n }, (_, k) => F.legMm + ((k + 1) * F.spanMm) / (n + 1)), y = F.wideMm / 2;
      below = own(M.union([...xs.flatMap((x) => standing([[x, 0], [x, F.wideMm]], H - W.gapMm)), ...standing([[xs[0]!, y], [xs.at(-1)!, y]], F.tieMm)]));
    } else if (way === 'lid') below = box(F.legMm + F.lidAwayMm, 0, 0, F.legMm + F.spanMm - F.lidAwayMm, F.wideMm, H - W.gapMm);
    return { number: i + 1, shape, way, positions, indices, hidden, ...(below && { below: meshOf(below) }) };
  }));
}
